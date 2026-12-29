// Saved picks, shared by the page and the tests. The build inlines this file
// into the page script (stripping the exports), so keep it dependency-free.

const text = (v) => (typeof v === 'string' ? v : '');
const bound = (v) => v === null || (Number.isInteger(v) && v >= 0);
const validAges = (a) => !!a && bound(a.min) && bound(a.max);

/* Turn a stored or imported pick into the current shape, or null when it is
   not a pick at all. Picks saved before age ranges existed have no `ages`:
   they are filled from today's event with the same id (`current` is that
   date's events), and left without ages when the event is gone. */
export function upgradePick(raw, current = []) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;
  if (typeof raw.dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.dateStr)) return null;
  const pick = {
    id: raw.id,
    dateStr: raw.dateStr,
    title: raw.title,
    venue: text(raw.venue),
    timeLabel: text(raw.timeLabel),
    kind: text(raw.kind),
    source: text(raw.source),
    url: text(raw.url),
  };
  // Needed for the class booking link; picks saved earlier have none.
  if (/^\d{2}:\d{2}$/.test(raw.start)) pick.start = raw.start;
  // With the start, lets the page word the time in the current language after
  // the activity has left the schedule. A source's own wording is kept as is.
  if (/^\d{2}:\d{2}$/.test(raw.end)) pick.end = raw.end;
  if (raw.unclearTimes === true) pick.unclearTimes = true;
  const known = current.find((e) => e.id === raw.id) ?? raw;
  if (validAges(known.ages)) {
    pick.ages = { min: known.ages.min, max: known.ages.max };
    pick.adultParticipates = known.adultParticipates === true;
  }
  return pick;
}
