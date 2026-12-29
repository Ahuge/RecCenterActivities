// How to join an activity: price, drop-in or registration, booking link.
// Data is data/join.json. Pure, and inlined into the page by the build, so
// keep it dependency-free (see scripts/rules.mjs).

const JOIN_TYPES = { 'drop-in': 'Drop-in', registration: 'Registration required', either: 'Drop-in or register ahead' };
const NOT_PUBLISHED = 'not published';
const NOT_CHECKED = 'not checked';

// The offer ids for a title, or [] when join.json does not cover it.
export function joinOfferIds(title, join) {
  const plain = String(title ?? '').replaceAll('&amp;', '&');
  const hit = join.match.find((m) => plain.includes(m.title));
  return hit ? [hit.offer].flat() : [];
}

function missing(offer, field) {
  return !offer || offer.unchecked?.includes(field) ? NOT_CHECKED : NOT_PUBLISHED;
}

// The class page for a weekly NVRC session, up to the last date it listed;
// later dates are a new term with a new page.
function classPage(activity, join) {
  if (!activity.start || !activity.dateStr) return '';
  const [y, m, d] = activity.dateStr.split('-').map(Number);
  const centre = activity.title.split(' — ')[0];
  const page = join.classPages?.[`${centre}|${new Date(y, m - 1, d).getDay()}|${activity.start}`];
  return page && activity.dateStr <= page.through ? page.url : '';
}

const FIELD_NAMES = { price: 'price', type: 'how to join', booking: 'booking link' };
function shortDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  return `${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]} ${d}, ${y}`;
}
// Where the facts came from: read by the daily scrape, or entered by hand.
function provenance(offer, join) {
  if (!offer) return '';
  const date = shortDate(offer.checked ?? join.checked);
  if (offer.unreadable) return `The source could not be read on the last check. Last checked ${date}.`;
  // Before the first scrape there is no list: everything was entered by hand.
  const manual = offer.manual ?? Object.keys(FIELD_NAMES).filter((f) => !offer.unchecked?.includes(f));
  if (!manual.length) return offer.unchecked?.length ? '' : 'Read from the source by the daily check.';
  return `Not read automatically: ${manual.map((f) => FIELD_NAMES[f]).join(', ')} (checked ${date}).`;
}

function describe(offer, activity, join) {
  let price = offer?.price;
  const dated = Array.isArray(price);
  if (dated) price = price.find((p) => (!p.from || activity.dateStr >= p.from) && (!p.to || activity.dateStr <= p.to))?.text;
  let booking = offer?.booking ?? null;
  const own = offer?.classPages ? classPage(activity, join) : '';
  if (own) booking = { label: 'NVRC class page', url: own };
  return {
    name: offer?.name ?? '',
    // Dated rates that do not reach this date say nothing about it.
    price: price || (dated ? NOT_CHECKED : missing(offer, 'price')),
    type: JOIN_TYPES[offer?.type] ?? missing(offer, 'type'),
    booking,
    bookingMissing: booking ? '' : missing(offer, 'booking'),
    note: offer?.note ?? '',
    source: offer?.source ?? '',
    also: offer?.also ?? '',
    assistance: offer?.assistance ?? '',
    provenance: provenance(offer, join),
  };
}

// One entry per offer the activity covers (always at least one, so every
// activity says something). activity: { title, dateStr, start, offer? }.
export function joinInfo(activity, join) {
  // Camps and teen drop-ins carry their own offer (scripts/camps.mjs).
  if (activity.offer) return [describe(activity.offer, activity, join)];
  const ids = joinOfferIds(activity.title, join);
  return (ids.length ? ids : ['']).map((id) => describe(join.offers[id], activity, join));
}

// The same facts as plain text lines, for the downloaded plan.
export function joinText(info) {
  return info.map((i) => [
    info.length > 1 ? `${i.name}:` : '',
    `Price: ${i.price}.`,
    `How to join: ${i.type}.`,
    `Booking link: ${i.booking ? i.booking.url : i.bookingMissing}`,
    i.provenance,
  ].filter(Boolean).join(' '));
}
