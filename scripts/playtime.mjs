// Parent Participation Playtime, read from NVRC's "Indoor Playtime" booking
// calendar, which lists every centre's sessions. It keeps the weekly sessions
// in data/events.json in step (skipped dates, different end times), and lists
// as dated activities any session that no weekly one covers. Pure apart from
// `request`, the scraper's fetcher.
import { fetchDropIns, parseDropIn } from './nvrc-youth.mjs';
import { iso } from './parsers.mjs';

const LABEL = 'Parent Participation Playtime';
const weekday = (ds) => new Date(`${ds}T12:00:00`).getDay();
const slotKey = (centre, day, start) => `${centre}|${day}|${start}`;

export function parsePlaytime(row, widgetId) {
  const session = parseDropIn(row, widgetId);
  if (!session) return null;
  return {
    ...session,
    centre: session.venue.replace(/ Community (Recreation )?Centre$/, ''),
    url: session.url.replace(/&occurrenceDate=\d+$/, ''),
    // The words the price parser reads (scripts/join-parsers.mjs).
    text: `${session.title}\n${row.Details ?? ''}`,
  };
}

// Every playtime session listed. A row that cannot be read fails the whole
// read: its absence would look like a session NVRC no longer lists.
export async function fetchPlaytime(request, options) {
  let unread = 0;
  const found = await fetchDropIns(request, options, (row, widgetId) => {
    if (!/playtime/i.test(row.EventName ?? '')) return null;
    const session = parsePlaytime(row, widgetId);
    if (!session) unread++;
    return session;
  });
  if (unread) throw new Error(`${unread} playtime row(s) could not be read; kept the last list`);
  if (!found.length) throw new Error('nothing parsed; kept the last list');
  return found;
}

// A holiday session already typed into events.json for this date, centre and
// start stands as it is, and the listed one is not published a second time.
const typedIn = (events, s, sourceId) => events.some((e) => e.source === 'nvrc' && e.sourceId !== sourceId
  && e.kind === 'Gym playtime' && e.date === s.date && e.start === s.start
  && /playtime/i.test(e.title) && e.title.includes(s.centre));

// Bring one weekly session in step with what is listed. `horizon` is the last
// date the listing has anything for this centre on this weekday; past it,
// nothing is known.
function reconcileSlot(session, rows, horizon, todayStr) {
  const listed = new Set(rows.map((r) => r.date));
  if (session.only) {
    if (rows.length) session.only = [...listed].sort();
  } else {
    const skip = new Set((session.skip ?? []).filter((ds) => ds >= todayStr && !listed.has(ds)));
    // From tomorrow: today's session leaves the list once it is under way.
    const day = new Date(`${todayStr}T12:00:00`);
    for (day.setDate(day.getDate() + 1); iso(day) <= horizon; day.setDate(day.getDate() + 1)) {
      if (day.getDay() === session.day && !listed.has(iso(day))) skip.add(iso(day));
    }
    if (skip.size) session.skip = [...skip].sort();
    else delete session.skip;
  }
  const ends = { ...session.endOverrides };
  for (const r of rows) {
    if (r.end === session.end) delete ends[r.date];
    else ends[r.date] = r.end;
  }
  if (Object.keys(ends).length) session.endOverrides = Object.fromEntries(Object.entries(ends).sort());
  else delete session.endOverrides;
}

// Update `events` from the listing. `wired` holds the keys of weekly sessions
// read some other way (data/sources.json `nvrc`), which are left alone.
export function applyPlaytime(events, listed, { wired, sourceId, todayStr }) {
  const changes = [];
  const checks = [];
  const open = listed.filter((s) => !typedIn(events.specialEvents, s, sourceId));
  for (const session of events.sessions) {
    const key = slotKey(session.centre, session.day, session.start);
    if (wired.has(key)) continue;
    const rows = open.filter((r) => slotKey(r.centre, weekday(r.date), r.start) === key);
    const horizon = listed.filter((r) => r.centre === session.centre && weekday(r.date) === session.day).map((r) => r.date).sort().at(-1);
    const label = `NVRC ${session.centre} (day ${session.day}, ${session.start})`;
    const dates = [...new Set(rows.map((r) => r.date))].sort();
    const check = { id: `nvrc-${session.centre}-${session.day}-${session.start}`, name: label, kind: 'perfectmind', status: 'ok', observedSessions: rows.length, observedDates: dates };
    checks.push(check);
    if (!horizon) { check.note = 'Not in the playtime listing; left unchanged.'; continue; }
    const before = JSON.stringify([session.only, session.skip, session.endOverrides]);
    reconcileSlot(session, rows, horizon, todayStr);
    const after = JSON.stringify([session.only, session.skip, session.endOverrides]);
    if (after !== before) changes.push(`${label}: only/skip/end times ${before} -> ${after} (listing through ${horizon})`);
    check.reconciled = true;
    check.through = horizon;
    if (rows.length) check.url = rows.at(-1).url;
  }

  const weekly = new Set(events.sessions.map((s) => slotKey(s.centre, s.day, s.start)));
  const previous = events.specialEvents.filter((e) => e.sourceId === sourceId);
  const extra = open.filter((r) => r.date >= todayStr && !weekly.has(slotKey(r.centre, weekday(r.date), r.start))).map((r) => ({
    title: `${r.centre} — ${LABEL}`,
    date: r.date,
    start: r.start,
    end: r.end,
    venue: r.venue,
    ages: r.ages,
    adultParticipates: true,
    kind: 'Gym playtime',
    source: 'nvrc',
    sourceId,
    url: r.url,
    auto: true,
  }));
  // Today's may only have left the list because it has started.
  const key = (e) => `${e.title}|${e.date}|${e.start}`;
  const fresh = new Set(extra.map(key));
  const next = [...previous.filter((e) => e.date === todayStr && !fresh.has(key(e))), ...extra];
  const sorted = (list) => JSON.stringify(list.map((e) => JSON.stringify(e)).sort());
  if (sorted(next) !== sorted(previous)) {
    events.specialEvents = [...events.specialEvents.filter((e) => e.sourceId !== sourceId), ...next];
    changes.push(`NVRC playtime: ${next.length} session(s) outside the weekly list`);
  }
  return { checks, changes };
}
