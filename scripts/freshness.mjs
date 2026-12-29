// How current each activity is, which ones are cancelled or closed, and the
// "Report a mistake" link. Pure (no DOM, no I/O): the scraper, the tests and
// the page share it; the build inlines it like scripts/calendar.mjs.

// The scraper runs daily, so anything older than this has missed several runs.
export const STALE_DAYS = 3;
export const REPORT_URL = 'https://github.com/Ahuge/RecCenterActivities/issues/new';
export const CANCELLED_RE = /\bcancel(?:s|led|ed|lation)?\b/i;

// A fetch failure that is the source refusing us, not a passing fault.
export function failureStatus(message) {
  return /^blocked:|^HTTP (401|403|451)\b/.test(String(message)) ? 'blocked' : 'error';
}

// The committed record for one source after a run. lastRead is the last
// successful fetch; lastVerified is the last run that reconciled dates against
// it (through = the latest date the source listed). A failure keeps both.
export function nextSourceRecord(prev, check, today) {
  const rec = { ...prev, status: check.status === 'ok' ? 'ok' : failureStatus(check.error) };
  if (check.hash !== undefined) rec.hash = check.hash;
  if (check.status !== 'ok') return rec;
  rec.lastRead = today;
  // A class page that lists no dates confirms nothing about the class.
  delete rec.noDates;
  if (check.observedSessions === 0) rec.noDates = true;
  if (check.reconciled) {
    rec.lastVerified = today;
    rec.through = check.through;
  }
  return rec;
}

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

export function shortDate(ds) {
  const [y, m, d] = ds.split('-').map(Number);
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${d}, ${y}`;
}

// { state, warn, text } for an activity on ev.dateStr. ev.sourceId names a
// record in status; ev.auto means the scraper reconciles this activity's dates.
// states: verified, unposted, unconfirmed, manual, stale, blocked, error, unknown.
export function freshness(ev, status, today) {
  const rec = ev.sourceId ? status[ev.sourceId] : null;
  const say = (state, text) => ({ state, text, warn: ['stale', 'blocked', 'error', 'unconfirmed'].includes(state) });
  if (!rec) return say('unknown', 'Entered by hand; verification date not recorded');
  const checked = (ev.auto && rec.lastVerified) || null;
  const known = [checked, rec.handVerified].filter(Boolean).sort().at(-1);
  if (rec.status !== 'ok') {
    const why = rec.status === 'blocked' ? 'Source blocked our check' : 'Source could not be read';
    return say(rec.status === 'blocked' ? 'blocked' : 'error', `${why}; ${known ? `last verified ${shortDate(known)}` : 'verification date not recorded'}`);
  }
  if (ev.auto && rec.noDates) return say('unconfirmed', `Not confirmed: no dates could be read from the source on ${shortDate(rec.lastRead)}${known ? `; last verified ${shortDate(known)}` : ''}`);
  if (checked) {
    if (daysBetween(checked, today) > STALE_DAYS) return say('stale', `May be out of date; last verified ${shortDate(checked)}`);
    if (rec.through && ev.dateStr > rec.through) return say('unposted', `This date was not on the source's schedule yet (checked ${shortDate(checked)})`);
    return say('verified', `Verified ${shortDate(checked)}`);
  }
  const hand = rec.handVerified ? `last checked by hand ${shortDate(rec.handVerified)}` : 'hand-check date not recorded';
  if (!rec.lastRead) return say('unknown', `Entered by hand; ${hand}`);
  if (daysBetween(rec.lastRead, today) > STALE_DAYS) return say('stale', `May be out of date; source last read ${shortDate(rec.lastRead)}, ${hand}`);
  if (ev.auto) return say('manual', `Dates not confirmed by the daily check${rec.handVerified ? `, ${hand}` : ''}; source page read ${shortDate(rec.lastRead)}`);
  return say('manual', `Entered by hand, ${hand}; source page read ${shortDate(rec.lastRead)}`);
}

// Published closures and cancellations (data/notices.json) in force on a date.
export function noticesOn(notices, ds) {
  return notices.filter((n) => ds >= n.from && ds <= n.to);
}

// Every key in notice.match must match; a list matches any one of its values.
export function noticeApplies(notice, ev) {
  const m = notice.match ?? {};
  if (!Object.keys(m).length) return false;
  return (!m.ruleIds || m.ruleIds.includes(ev.ruleId))
    && (!m.centres || m.centres.includes(ev.centre))
    && (!m.labels || m.labels.includes(ev.label));
}

export const STATE_LABELS = { cancelled: 'Cancelled', closed: 'Closed', unlisted: 'Not listed by source' };

// A prefilled public GitHub issue: no email address anywhere.
export function reportUrl(ev, pageUrl = '') {
  const what = ev ? `${ev.title} (${ev.dateStr})` : 'this page';
  const lines = ['What is wrong?', '', '', 'Where did you see the correct information?', '', '', '---'];
  if (ev) lines.push(`Activity: ${ev.title}`, `Date: ${ev.dateStr}`, `Time: ${ev.start ?? ''}–${ev.end ?? ''}`, `Venue: ${ev.venue ?? ''}`);
  if (pageUrl) lines.push(`Page: ${pageUrl}`);
  lines.push('', 'This report is public. Please do not include personal details.');
  return `${REPORT_URL}?${new URLSearchParams({ title: `Mistake: ${what}`, body: lines.join('\n') })}`;
}
