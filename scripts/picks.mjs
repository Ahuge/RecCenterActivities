// Saved picks, shared by the page and the tests. The build inlines this file
// into the page script (stripping the exports), so keep it dependency-free.

const text = (v) => (typeof v === 'string' ? v : '');
// An imported file must not be able to ask for any string on the page.
const offerKey = (v) => (/^(camps|community)\.[\w.]+$/.test(v) ? v : '');
const OFFER_FIELDS = ['price', 'type', 'booking'];
const bound = (v) => v === null || (Number.isInteger(v) && v >= 0);
const validAges = (a) => !!a && bound(a.min) && bound(a.max);

/* Turn a stored or imported pick into the current shape, or null when it is
   not a pick at all. Picks saved before age ranges existed have no `ages`:
   they are filled from today's event with the same id (`current` is that
   date's events), and left without ages when the event is gone. */
export function upgradePick(raw, current = []) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.title !== 'string') return null;
  if (typeof raw.dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw.dateStr)) return null;
  // A camp is picked whole, under its first day.
  const first = /^\d{4}-\d{2}-\d{2}$/.test(raw.pickDate) ? raw.pickDate : raw.dateStr;
  const pick = {
    id: raw.id,
    dateStr: first,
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
    if (known.audience === 'adult') pick.audience = 'adult';
  }
  const last = known.dates?.at?.(-1) ?? raw.endDate;
  if (/^\d{4}-\d{2}-\d{2}$/.test(last)) pick.endDate = last;
  if (text(known.grades)) pick.grades = known.grades;
  // Camps and teen drop-ins carry their own price and booking link.
  const offer = known.offer;
  if (offer) {
    pick.offer = {
      price: text(offer.price) || null,
      type: text(offer.type),
      noteKey: offerKey(offer.noteKey),
      source: text(offer.source),
      assistance: text(offer.assistance),
      booking: offer.booking ? { labelKey: offerKey(offer.booking.labelKey), url: text(offer.booking.url) } : null,
      manual: [],
      ...(Array.isArray(offer.unchecked) && { unchecked: offer.unchecked.filter((f) => OFFER_FIELDS.includes(f)) }),
    };
  }
  return pick;
}
