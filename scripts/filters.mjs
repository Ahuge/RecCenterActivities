// The "more" filters: day of week, time of day, free, drop-in only and
// indoor/outdoor. Pure, shared with the tests; the build inlines it (see
// scripts/rules.mjs). It uses joinOfferIds and priceOn from scripts/join.mjs.
//
// The rule throughout: an activity passes a filter only when what is published
// says so. Anything not published is left out, never assumed.

import { joinOfferIds, priceOn } from './join.mjs';

export const TIMES = ['morning', 'afternoon', 'evening'];
export const SETTINGS = ['indoor', 'outdoor'];
export const NO_EXTRA_FILTERS = { days: [], times: [], free: false, dropin: false, setting: [] };

// By the published start: before noon, noon to 5 pm, 5 pm or later.
export function timeOfDay(start) {
  if (!/^\d\d:\d\d$/.test(start ?? '')) return '';
  if (start < '12:00') return 'morning';
  return start < '17:00' ? 'afternoon' : 'evening';
}

// The venue line's " · " separated facts, as the provider published them.
const facts = (activity) => String(activity.venue ?? '').split(' · ');

// Camps and teen drop-ins carry their own offer (scripts/camps.mjs).
const offersFor = (activity, join) => (activity.offer ? [activity.offer] : joinOfferIds(activity.title, join).map((id) => join.offers[id]));

const FREE_PRICE = /^(?:Free(?: \(.*\))?|No fee)$/;
const FREE_FACT = /^Free(?: drop-in|\. Registration required\.?|, pre-register(?: with .*)?)?$/i;

/* Free only when every offer the activity covers publishes it as free. Where
   the price "varies by program", the activity's own line has to say so, and a
   program that needs a (possibly paid) membership does not count. */
export function isFree(activity, join) {
  const offers = offersFor(activity, join);
  return offers.length > 0 && offers.every((offer) => {
    const price = priceOn(offer, activity.dateStr ?? activity.priceDate) ?? '';
    if (FREE_PRICE.test(price)) return true;
    if (!price.startsWith('Varies by program')) return false;
    const own = facts(activity);
    return own.some((f) => FREE_FACT.test(f)) && !own.some((f) => f.includes('$') || /membership required/i.test(f));
  });
}

const NEEDS_REGISTRATION = /pre-?register|registration|registered/i;
const SAYS_DROP_IN = /\bdrop-ins? welcome\b|\bdrop-in\b(?! spaces)/i;

/* No booking ahead. Some providers still ask for a form on the first visit. */
export function isDropIn(activity, join) {
  const offers = offersFor(activity, join);
  if (!offers.length || NEEDS_REGISTRATION.test(`${activity.title} · ${activity.venue ?? ''}`)) return false;
  if (facts(activity).some((f) => SAYS_DROP_IN.test(f))) return true;
  return offers.every((offer) => offer?.type === 'drop-in' || (offer?.type === 'either' && !String(priceOn(offer, activity.dateStr)).startsWith('Varies')));
}

/* "indoor" or "outdoor" from the offer's quoted source, else ''. */
export function settingOf(activity, join) {
  const values = new Set(offersFor(activity, join).map((offer) => offer?.setting?.value ?? ''));
  return values.size === 1 ? [...values][0] : '';
}

/* The settings some source states, so the page offers no filter that can
   never match. */
export function statedSettings(join) {
  return SETTINGS.filter((s) => Object.values(join.offers).some((offer) => offer.setting?.value === s));
}

/* activity: { title, venue, start, dateStr }. A card with no date of its own
   passes `priceDate` instead, and so never matches a day. */
export function extraFiltersMatch(activity, filters, join) {
  const { days, times, free, dropin, setting } = filters;
  if (days.length) {
    if (!activity.dateStr) return false;
    const [y, m, d] = activity.dateStr.split('-').map(Number);
    if (!days.includes(new Date(y, m - 1, d).getDay())) return false;
  }
  if (times.length && !times.includes(timeOfDay(activity.start))) return false;
  if (free && !isFree(activity, join)) return false;
  if (dropin && !isDropIn(activity, join)) return false;
  return !setting?.length || [setting].flat().includes(settingOf(activity, join));
}

/* What is chosen for one filter: a value or a list; "any", "all" and empty
   all mean nothing is. */
export const chosen = (value) => [value ?? []].flat().filter((v) => v !== '' && v !== 'any' && v !== 'all');

/* How many filters are on: each kind counts once, however many values. */
export function activeFilterCount({ age, type, adult = false, source, area, days, times, free = false, dropin = false, setting }) {
  return [...[age, type, source, area, days, times, setting].map((v) => chosen(v).length), adult, free, dropin].filter(Boolean).length;
}
