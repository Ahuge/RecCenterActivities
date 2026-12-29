// Distance sorting and map links for venues (data/venues.json). Pure: no DOM,
// no network. The visitor's position is only ever an argument to the distance
// functions; the link builders do not take it, so it cannot end up in a URL.
// The build inlines this module into site/app.js, like scripts/venues.mjs.

import { tr } from './i18n.mjs';

/* Straight-line (great circle) distance in km between two { lat, lon }. */
export function distanceKm(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/* Nearest first. `locate` returns an item's { lat, lon } or null; items with
   no location go last. Ties and unlocated items keep their original order.
   With no position, the list is returned in its original order. */
export function sortByDistance(items, here, locate) {
  if (!here) return [...items];
  const km = (item) => {
    const at = locate(item);
    return at ? distanceKm(here, at) : Number.MAX_VALUE;
  };
  return items.map((item) => [km(item), item]).sort((a, b) => a[0] - b[0]).map((pair) => pair[1]);
}

export function formatDistance(km) {
  if (km < 1) return tr('distance.m', { n: Math.max(1, Math.round(km * 10)) * 100 });
  return tr('distance.km', { n: km < 10 ? km.toFixed(1) : Math.round(km) });
}

/* How far a venue's location is, in words, or '' when not sorting. */
export function distanceLabel(location, here) {
  if (!here) return '';
  return location ? tr('distance.away', { distance: formatDistance(distanceKm(here, location)) }) : tr('distance.unknown');
}

export function mapUrl(location) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.address)}`;
}

/* No origin: the maps app asks for, or works out, the starting point itself. */
export function transitUrl(location) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location.address)}&travelmode=transit`;
}

export function directionsHtml(location, name, esc) {
  const link = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(tr('map.label', { text, name }))}">${text} ↗</a>`;
  return `${link(mapUrl(location), tr('map.map'))} · ${link(transitUrl(location), tr('map.transit'))}`;
}
