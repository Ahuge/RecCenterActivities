// Venue accessibility: matching calendar events to the venues in
// data/venues.json and rendering what each venue publishes. Pure: no DOM, no
// network. The build inlines this module into site/app.js (stripping the
// exports, like scripts/calendar.mjs), so the page and the tests share it.
// The build drops the imports below and inlines their modules first. Page
// wording is translated; what a venue publishes is shown in English.

import { tr } from './i18n.mjs';
import { directionsHtml, distanceLabel, sortByDistance } from './nearby.mjs';

/* Program names that say they are adaptive. Only the source's own wording
   counts; nothing is inferred from what a program sounds like. */
export function isAdaptiveTitle(title) {
  return /\b(adapted|adaptive|accessible|sensory)\b/i.test(title ?? '');
}

/* The venue a calendar event is at, or null. The venue line is tried before
   the title (a title can name the organiser rather than the place), and the
   longest match wins, so "Parkgate Library" is not read as "Parkgate". */
export function venueFor(event, venues) {
  if (event.venueIds?.length) return venues.find((v) => v.id === event.venueIds[0]) ?? null;
  for (const text of [event.venue, event.title]) {
    let best = null, length = 0;
    for (const venue of venues) {
      for (const m of venue.match) {
        if (m.length > length && (text ?? '').includes(m)) { best = venue; length = m.length; }
      }
    }
    if (best) return best;
  }
  return null;
}

export const VENUE_FIELDS = ['access', 'changeRooms', 'other', 'programs'];

const inEnglish = (html) => `lang="en" dir="ltr">${html}`;

function venueLocationHtml(v, sources, esc) {
  if (!v.location) return v.locationNote ? `<p class="venue-unknown" ${inEnglish(esc(v.locationNote))}</p>` : '';
  const source = sources[v.location.source];
  const link = `<a href="${esc(source.url)}" target="_blank" rel="noopener"><bdi lang="en">${esc(source.title)}</bdi> ↗</a>`;
  return `<p ${inEnglish(esc(v.location.address))}</p><p class="venue-go">${directionsHtml(v.location, v.name, esc)}</p><p class="venue-src">${tr('venue.addressFrom', { link })}</p>`;
}

/* One titled list of published items with its source links. An empty list
   renders as unknown: not finding a feature never means it is absent. */
function venueFieldHtml(label, items, sources, esc) {
  if (!items.length) return `<h3>${esc(label)}</h3><p class="venue-unknown">${tr('venue.unknown')}</p>`;
  const links = [...new Set(items.map((i) => i.source))]
    .map((id) => `<a href="${esc(sources[id].url)}" target="_blank" rel="noopener"><bdi lang="en">${esc(sources[id].title)}</bdi> ↗</a>`)
    .join(' · ');
  return `<h3>${esc(label)}</h3><ul lang="en" dir="ltr">${items.map((i) => `<li>${esc(i.text ?? i.name)}</li>`).join('')}</ul><p class="venue-src">${tr('venue.sourceLine', { links })}</p>`;
}

/* With `here` ({ lat, lon }) the cards run nearest first and say how far.
   actionsHtml(venue) is the page's own buttons for a card. */
export function venuesHtml(data, esc, here = null, actionsHtml = () => '') {
  // A placeholder stands for no one place, so it has no card.
  const cards = sortByDistance(data.venues.filter((v) => !v.placeholder), here, (v) => v.location).map((v) => {
    const status = VENUE_FIELDS.filter((key) => key !== 'other')
      .map((key) => tr(v[key].length ? 'venue.published' : 'venue.unknownShort', { what: tr(`venue.${key}Short`) }))
      .join(' · ');
    const body = VENUE_FIELDS.map((key) => venueFieldHtml(tr(`venue.${key}`), v[key], data.sources, esc)).join('');
    const far = distanceLabel(v.location, here);
    return `<details class="venue" id="venue-${esc(v.id)}"><summary><strong><bdi lang="en">${esc(v.name)}</bdi></strong>${far ? `<span class="venue-far">${esc(far)}</span>` : ''}<span>${esc(status)}</span></summary>${actionsHtml(v)}${venueLocationHtml(v, data.sources, esc)}${body}</details>`;
  }).join('');
  const general = venueFieldHtml(tr('venue.support'), data.general.support, data.sources, esc)
    + venueFieldHtml(tr('venue.generalPrograms'), data.general.programs, data.sources, esc);
  return `${cards}<div class="venue venue-general"><strong>${tr('venue.across')}</strong>${general}</div>`;
}
