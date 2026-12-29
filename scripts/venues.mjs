// Venue accessibility: matching calendar events to the venues in
// data/venues.json and rendering what each venue publishes. Pure: no DOM, no
// network. The build inlines this module into site/app.js (stripping the
// exports, like scripts/calendar.mjs), so the page and the tests share it.

/* Program names that say they are adaptive. Only the source's own wording
   counts; nothing is inferred from what a program sounds like. */
export function isAdaptiveTitle(title) {
  return /\b(adapted|adaptive|accessible|sensory)\b/i.test(title ?? '');
}

/* The venue a calendar event is at, or null. The venue line is tried before
   the title (a title can name the organiser rather than the place), and the
   longest match wins, so "Parkgate Library" is not read as "Parkgate". */
export function venueFor(event, venues) {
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

export const VENUE_FIELDS = [
  { key: 'access', label: 'Wheelchair and step-free access', short: 'Access' },
  { key: 'changeRooms', label: 'Family or universal change room', short: 'Family change room' },
  { key: 'other', label: 'Other accessibility details', short: 'Other details' },
  { key: 'programs', label: 'Adaptive programs', short: 'Adaptive programs' },
];

const UNKNOWN_TEXT = 'Unknown. We found nothing published; ask the venue.';

/* One titled list of published items with its source links. An empty list
   renders as unknown: not finding a feature never means it is absent. */
function venueFieldHtml(label, items, sources, esc) {
  if (!items.length) return `<h3>${esc(label)}</h3><p class="venue-unknown">${UNKNOWN_TEXT}</p>`;
  const links = [...new Set(items.map((i) => i.source))]
    .map((id) => `<a href="${esc(sources[id].url)}" target="_blank" rel="noopener">${esc(sources[id].title)} ↗</a>`)
    .join(' · ');
  return `<h3>${esc(label)}</h3><ul>${items.map((i) => `<li>${esc(i.text ?? i.name)}</li>`).join('')}</ul><p class="venue-src">Source: ${links}</p>`;
}

export function venuesHtml(data, esc) {
  const cards = data.venues.map((v) => {
    const status = VENUE_FIELDS.filter((f) => f.key !== 'other')
      .map((f) => `${f.short}: ${v[f.key].length ? 'details published' : 'unknown'}`)
      .join(' · ');
    const body = VENUE_FIELDS.map((f) => venueFieldHtml(f.label, v[f.key], data.sources, esc)).join('');
    return `<details class="venue" id="venue-${esc(v.id)}"><summary><strong>${esc(v.name)}</strong><span>${esc(status)}</span></summary>${body}</details>`;
  }).join('');
  const general = venueFieldHtml('Support workers and caregivers', data.general.support, data.sources, esc)
    + venueFieldHtml('Adaptive programs listed without a venue', data.general.programs, data.sources, esc);
  return `${cards}<div class="venue venue-general"><strong>Across NVRC</strong>${general}</div>`;
}
