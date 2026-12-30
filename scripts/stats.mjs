// Cookieless usage counts (GoatCounter): what is counted, as event names, and
// the address each one is sent to. Pure: no DOM, no network. The build inlines
// this file into the page script (stripping the exports); its dependency is
// scripts/types.mjs. Only the fixed words and ids below ever leave the page:
// never a title, a venue, a pick, a location or the page's address.
import { typesOf } from './types.mjs';

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/* True when the browser asks not to be tracked (Do Not Track, or its
   successor Global Privacy Control). Nothing is counted then. */
export function trackingRefused(nav = {}, win = {}) {
  return nav.globalPrivacyControl === true || [nav.doNotTrack, nav.msDoNotTrack, win.doNotTrack].some((v) => v === '1' || v === 'yes');
}

/* The GoatCounter pixel address for one page load or event. `code` is the
   site's GoatCounter name (data/site.json). */
export function countUrl(code, path, event) {
  return `https://${code}.goatcounter.com/count?${new URLSearchParams({ p: path, ...(event && { e: 'true' }) })}`;
}

/* The events for a change of filters: each value newly chosen. Switching a
   toggle off is not counted. The area has its own chip handler. */
export function filterEvents(before, after) {
  const events = [];
  for (const key of ['age', 'type', 'source', 'setting']) {
    if (after[key] !== before[key] && after[key]) events.push(`filter/${key}/${after[key]}`);
  }
  for (const key of ['adult', 'free', 'dropin']) {
    if (after[key] && !before[key]) events.push(`filter/${key}`);
  }
  for (const d of after.days) if (!before.days.includes(d)) events.push(`filter/day/${WEEKDAYS[d]}`);
  for (const t of after.times) if (!before.times.includes(t)) events.push(`filter/time/${t}`);
  return events;
}

/* `save/swim`, `book/programs`: by activity type, never by activity. */
export function activityEvents(action, activity) {
  return typesOf(activity).map((type) => `${action}/${type}`);
}
