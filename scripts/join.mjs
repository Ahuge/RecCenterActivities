// How to join an activity: price, drop-in or registration, booking link.
// Data is data/join.json. Pure, and inlined into the page by the build; its
// only dependency is scripts/i18n.mjs (see scripts/rules.mjs).

import { fmtDate, tr } from './i18n.mjs';

const JOIN_TYPES = { 'drop-in': 'join.dropIn', registration: 'join.registration', either: 'join.either' };

// The offer ids for a title, or [] when join.json does not cover it.
export function joinOfferIds(title, join) {
  const plain = String(title ?? '').replaceAll('&amp;', '&');
  const hit = join.match.find((m) => plain.includes(m.title));
  return hit ? [hit.offer].flat() : [];
}

function missing(offer, field) {
  return tr(!offer || offer.unchecked?.includes(field) ? 'join.notChecked' : 'join.notPublished');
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

const FIELDS = ['price', 'type', 'booking'];
// Where the facts came from: read by the daily scrape, or entered by hand.
function provenance(offer, join) {
  if (!offer) return '';
  const date = fmtDate(offer.checked ?? join.checked);
  if (offer.unreadable) return tr('join.unreadable', { date });
  // Before the first scrape there is no list: everything was entered by hand.
  const manual = offer.manual ?? FIELDS.filter((f) => !offer.unchecked?.includes(f));
  if (!manual.length) return offer.unchecked?.length ? '' : tr('join.read');
  return tr('join.manual', { fields: manual.map((f) => tr(`join.field.${f}`)).join(tr('join.listSeparator')), date });
}

function describe(offer, activity, join) {
  let price = offer?.price;
  const dated = Array.isArray(price);
  if (dated) price = price.find((p) => (!p.from || activity.dateStr >= p.from) && (!p.to || activity.dateStr <= p.to))?.text;
  let booking = offer?.booking ?? null;
  // Camps and teen drop-ins name the page's own wording by key.
  if (booking?.labelKey) booking = { label: tr(booking.labelKey), url: booking.url, translated: true };
  const own = offer?.classPages ? classPage(activity, join) : '';
  if (own) booking = { label: tr('join.classPage'), url: own, translated: true };
  return {
    name: offer?.name ?? '',
    // Dated rates that do not reach this date say nothing about it.
    price: price || (dated ? tr('join.notChecked') : missing(offer, 'price')),
    type: JOIN_TYPES[offer?.type] ? tr(JOIN_TYPES[offer.type]) : missing(offer, 'type'),
    booking,
    bookingMissing: booking ? '' : missing(offer, 'booking'),
    note: offer?.noteKey ? tr(offer.noteKey) : offer?.note ?? '',
    // The page's own wording, not the provider's: not to be marked as English.
    noteTranslated: !!offer?.noteKey,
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
    `${tr('join.price', { value: i.price })}.`,
    `${tr('join.how', { value: i.type })}.`,
    tr('join.booking', { value: i.booking ? i.booking.url : i.bookingMissing }),
    i.provenance,
  ].filter(Boolean).join(' '));
}
