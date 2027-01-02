// School breaks and holidays (data/seasons.json) and the dated source notes
// (data/dated-notes.json). Pure and dependency-free, so build.mjs inlines it
// into the page like calendar.mjs.

export const PERIOD_KINDS = ['school-break', 'stat-holiday', 'pro-d', 'summer'];

// How far ahead the break section appears, unless seasons.json says.
const SHOW_DAYS_BEFORE = 21;

function addDays(ds, n) {
  const [y, m, d] = ds.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/* The period the break section is about: the one running today, else the next
   one starting soon enough, else null. `areas` narrows to the chosen areas;
   on a tie the home area wins. */
export function shownPeriod({ periods = [], showDaysBefore = SHOW_DAYS_BEFORE }, today, areas = [], homeArea = '') {
  const horizon = addDays(today, showDaysBefore);
  return periods
    .filter((p) => p.end >= today && p.start <= horizon && (!areas.length || areas.includes(p.area)))
    .sort((a, b) => a.start.localeCompare(b.start) || (b.area === homeArea) - (a.area === homeArea))[0] ?? null;
}

// Published closures and cancellations (data/notices.json) that touch a period.
export function noticesDuring(notices, period) {
  return notices.filter((n) => n.from <= period.end && n.to >= period.start)
    .sort((a, b) => a.from.localeCompare(b.from));
}

// The days rec centres are shut altogether.
export const closedDays = ({ periods = [] }) => periods.flatMap((p) => p.recCentresClosed ?? []);

// The notes still current for one translation key, in the page's language.
export function liveNotes({ notes = [] }, key, today, lang) {
  return notes.filter((n) => n.at === key && today <= n.until).map((n) => n.text[lang] ?? n.text.en);
}
