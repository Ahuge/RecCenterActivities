// How to join an activity: price, drop-in or registration, booking link.
// Data is data/join.json. Pure, and inlined into the page by the build, so
// keep it dependency-free (see scripts/rules.mjs).

const JOIN_TYPES = { 'drop-in': 'Drop-in', registration: 'Registration required', either: 'Drop-in or register ahead' };
const NOT_PUBLISHED = 'not published';
const NOT_CHECKED = 'not checked';

// NVRC gym sessions have their own class page. A class gets a new ID each
// term and data/sources.json appends it, so the last ID is the newest.
export function sessionBookingUrls(sources) {
  const out = {};
  for (const s of sources.nvrc ?? []) {
    const id = s.perfectMindClassIds?.at(-1);
    if (id) out[`${s.centre}|${s.day}|${s.start}`] = `https://nvrc.perfectmind.com/23734/Clients/BookMe4LandingPages/CoursesLandingPage?widgetId=a28b2c65-61af-407f-80d1-eaa58f30a94a&embed=False&courseId=${id}`;
  }
  return out;
}

// The offer ids for a title, or [] when join.json does not cover it.
export function joinOfferIds(title, join) {
  const plain = String(title ?? '').replaceAll('&amp;', '&');
  const hit = join.match.find((m) => plain.includes(m.title));
  return hit ? [hit.offer].flat() : [];
}

function missing(offer, field) {
  return !offer || offer.unchecked?.includes(field) ? NOT_CHECKED : NOT_PUBLISHED;
}

function sessionUrl(activity, sessionUrls) {
  if (!activity.start || !activity.dateStr) return '';
  const [y, m, d] = activity.dateStr.split('-').map(Number);
  const centre = activity.title.split(' — ')[0];
  return sessionUrls[`${centre}|${new Date(y, m - 1, d).getDay()}|${activity.start}`] ?? '';
}

function describe(offer, activity, sessionUrls) {
  let price = offer?.price;
  if (Array.isArray(price)) {
    price = price.find((p) => (!p.from || activity.dateStr >= p.from) && (!p.to || activity.dateStr <= p.to))?.text;
  }
  let booking = offer?.booking ?? null;
  // Class pages are per term: past the verified date, use the general page.
  const own = activity.dateStr <= offer?.sessionBookingThrough ? sessionUrl(activity, sessionUrls) : '';
  if (own) booking = { label: 'NVRC class page', url: own };
  return {
    name: offer?.name ?? '',
    price: price || missing(offer, 'price'),
    type: JOIN_TYPES[offer?.type] ?? missing(offer, 'type'),
    booking,
    bookingMissing: booking ? '' : missing(offer, 'booking'),
    note: offer?.note ?? '',
    source: offer?.source ?? '',
    also: offer?.also ?? '',
    assistance: offer?.assistance ?? '',
  };
}

// One entry per offer the activity covers (always at least one, so every
// activity says something). activity: { title, dateStr, start }.
export function joinInfo(activity, join, sessionUrls = {}) {
  const ids = joinOfferIds(activity.title, join);
  return (ids.length ? ids : ['']).map((id) => describe(join.offers[id], activity, sessionUrls));
}

// The same facts as plain text lines, for the downloaded plan.
export function joinText(info) {
  return info.map((i) => [
    info.length > 1 ? `${i.name}:` : '',
    `Price: ${i.price}.`,
    `How to join: ${i.type}.`,
    `Booking link: ${i.booking ? i.booking.url : i.bookingMissing}`,
  ].filter(Boolean).join(' '));
}
