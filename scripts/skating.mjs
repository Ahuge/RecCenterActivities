// Public, family, parent-and-tot and adult skates at the arenas in NVRC's
// "Skate Schedules" booking calendar, the same list scripts/nvrc-youth.mjs reads
// for youth drop-ins. Pure apart from `request`, the scraper's fetcher.
import { CANCELLED_RE } from './freshness.mjs';
import { fetchDropIns, parseDropIn } from './nvrc-youth.mjs';

// NVRC names a session "<skate type> <arena> <weekday> <hours>".
const ARENA_AND_WHEN = /\s+(Harry Jerome|Karen Magnussen|Canlan Sports)\b.*$/;

// The age band: the listing's restriction, else the one in the title
// ("0-6yrs"). "No age restriction" is what NVRC's program pages print as "0+".
function skateAges(row, type, ages) {
  if (!row.NoAgeRestriction) return ages;
  const band = /\b(\d+)\s*-\s*(\d+)\s*yrs\b/i.exec(type);
  if (band) return { min: Number(band[1]) * 12, max: Number(band[2]) * 12 + 11 };
  const from = /\b(\d+)\s*(?:yrs\s*)?\+/i.exec(type);
  return { min: from ? Number(from[1]) * 12 : 0, max: null };
}

export function parseSkate(row, widgetId) {
  const session = parseDropIn(row, widgetId);
  if (!session) return null;
  const arena = ARENA_AND_WHEN.exec(session.title);
  // An arena not named above keeps NVRC's full title and its location name.
  const type = arena ? session.title.slice(0, arena.index) : session.title;
  const centre = arena?.[1] ?? session.venue.replace(/ Community (Recreation )?Centre$/, '');
  return {
    title: `${type} — ${centre}`,
    date: session.date,
    start: session.start,
    end: session.end,
    venue: [session.venue, String(row.Facility ?? '').trim()].filter(Boolean).join(' · '),
    ages: skateAges(row, type, session.ages),
    // Only where NVRC's name for the session says an adult takes part.
    adultParticipates: /parent|early years|\btot\b/i.test(type),
    url: session.url,
    ...(CANCELLED_RE.test(session.title) && { cancelled: true }),
  };
}

export const fetchSkates = (request, options) => fetchDropIns(request, options, parseSkate);

// The whole events list with this source's skates replaced by what it lists
// now, from today on. The scrape sorts the list by date and time afterwards.
export function replaceSkates(events, skates, { sourceId, today }) {
  const fresh = skates.filter((s) => s.date >= today)
    .map((s) => ({ ...s, kind: 'Skating', type: 'skating', source: 'nvrc', sourceId, auto: true }));
  return [...events.filter((e) => e.sourceId !== sourceId), ...fresh];
}
