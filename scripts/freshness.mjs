// How current each activity is, which ones are cancelled or closed, and the
// "Report a mistake" link. Pure (no DOM, no I/O): the scraper, the tests and
// the page share it; the build inlines it like scripts/calendar.mjs.

import { fmtDate, tr } from './i18n.mjs';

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
  // A class page that lists no dates, or a date parser that read nothing,
  // confirms nothing about the source's activities.
  delete rec.noDates;
  if (check.noDates || check.observedSessions === 0) rec.noDates = true;
  if (check.reconciled) {
    rec.lastVerified = today;
    rec.through = check.through;
  }
  return rec;
}

function daysBetween(from, to) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

// { state, warn, text } for an activity on ev.dateStr. ev.sourceId names a
// record in status; ev.auto means the scraper reconciles this activity's dates.
// states: verified, unposted, unconfirmed, manual, stale, blocked, error, unknown.
export function freshness(ev, status, today) {
  const rec = ev.sourceId ? status[ev.sourceId] : null;
  const say = (state, text) => ({ state, text, warn: ['stale', 'blocked', 'error', 'unconfirmed'].includes(state) });
  if (!rec) return say('unknown', tr('fresh.noRecord'));
  const checked = (ev.auto && rec.lastVerified) || null;
  const known = [checked, rec.handVerified].filter(Boolean).sort().at(-1);
  if (rec.status !== 'ok') {
    const why = tr(rec.status === 'blocked' ? 'fresh.blocked' : 'fresh.error');
    return say(rec.status === 'blocked' ? 'blocked' : 'error', known ? tr('fresh.lastVerified', { why, date: fmtDate(known) }) : tr('fresh.noDate', { why }));
  }
  if (rec.noDates) return say('unconfirmed', tr(known ? 'fresh.unconfirmedLast' : 'fresh.unconfirmed', { date: fmtDate(rec.lastRead), last: known ? fmtDate(known) : '' }));
  if (checked) {
    if (daysBetween(checked, today) > STALE_DAYS) return say('stale', tr('fresh.stale', { date: fmtDate(checked) }));
    if (rec.through && ev.dateStr > rec.through) return say('unposted', tr('fresh.unposted', { date: fmtDate(checked) }));
    return say('verified', tr('fresh.verified', { date: fmtDate(checked) }));
  }
  const hand = rec.handVerified ? tr('fresh.handChecked', { date: fmtDate(rec.handVerified) }) : tr('fresh.handUnknown');
  if (!rec.lastRead) return say('unknown', tr('fresh.neverRead', { hand }));
  const date = fmtDate(rec.lastRead);
  if (daysBetween(rec.lastRead, today) > STALE_DAYS) return say('stale', tr('fresh.staleRead', { date, hand }));
  if (ev.auto) return say('manual', tr(rec.handVerified ? 'fresh.unmatchedHand' : 'fresh.unmatched', { date, checked: rec.handVerified ? fmtDate(rec.handVerified) : '' }));
  return say('manual', tr('fresh.manual', { hand, date }));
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

export const stateLabel = (state) => tr(`state.${state}`);

// A prefilled public GitHub issue: no email address anywhere.
export function reportUrl(ev, pageUrl = '') {
  const what = ev ? `${ev.title} (${ev.dateStr})` : 'this page';
  // The questions follow the page's language; the field names stay English for
  // whoever fixes the mistake.
  const lines = [tr('report.what'), '', '', tr('report.where'), '', '', '---'];
  if (ev) lines.push(`Activity: ${ev.title}`, `Date: ${ev.dateStr}`, `Time: ${ev.start ?? ''}–${ev.end ?? ''}`, `Venue: ${ev.venue ?? ''}`);
  if (pageUrl) lines.push(`Page: ${pageUrl}`);
  lines.push('', tr('report.public'));
  return `${REPORT_URL}?${new URLSearchParams({ title: `Mistake: ${what}`, body: lines.join('\n') })}`;
}
