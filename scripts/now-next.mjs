// What is on now and what is still to come today (issue #11). Pure: no DOM, no
// network. Dependency-free, so build.mjs inlines it into the page like
// calendar.mjs.

/* Whether an address opens on the start view. A shared day (?day=) or a link to
   a part of the page (#calendar, #plan=…) goes to the full page; #today always
   comes back to the start. */
export function isStartView(search, hash) {
  if (hash === '#today') return true;
  return !hash && !new URLSearchParams(search).has('day');
}

/* The date and minute of day in North Vancouver for an instant, whatever time
   zone the visitor's device is set to. */
export function vancouverClock(instant) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Vancouver', hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(instant);
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return { dateStr: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/* Split one day's events (from getEventsForDate, already narrowed to the
   visitor's choice) at `minutes` past midnight:
     now        started and not yet ended (an event is over at its end time)
     next       starts later today, earliest first
     checkTimes is marked unclearTimes (its rule publishes its own time text)
                or lacks a start or end, so start/end cannot
                say whether it is running (several sittings, or hours that
                differ by centre); the page should show these as published
   Finished events are dropped, as are cancelled, closed and unlisted ones
   (those carry a `state`). Empty now and next means nothing timed is left. */
export function nowAndNext(events, minutes) {
  const now = [], next = [], checkTimes = [];
  for (const e of events) {
    if (e.state) continue;
    if (e.unclearTimes || !e.start || !e.end) checkTimes.push(e);
    else if (toMinutes(e.start) > minutes) next.push(e);
    else if (toMinutes(e.end) > minutes) now.push(e);
  }
  next.sort((a, b) => toMinutes(a.start) - toMinutes(b.start));
  return { now, next, checkTimes };
}
