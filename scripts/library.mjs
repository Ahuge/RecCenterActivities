// Libraries' programs for adults and seniors. Pure parsers, no I/O: the
// libraries provider fetches, these read, scripts/library.test.mjs tests them.
import { CANCELLED_RE } from './freshness.mjs';
import { MONTHS, to24 } from './parsers.mjs';

const ORIGIN = 'https://www.nvcl.ca';
// The City Library's own event types (the numbers in its calendar links).
const CHILD_TYPES = [5, 145, 146]; // Children, Teens, Tweens
const ADULT_TYPES = [6, 38, 39, 51, 52, 88, 136, 143, 144, 147];
// The same three as they appear on a calendar card, to skip reading the page.
const CHILD_LABEL = /^(Children|Teens|Tweens)\b/;

const decode = (s) => s
  .replace(/&#(82\d\d);/g, (_, n) => String.fromCharCode(Number(n))).replace(/&nbsp;/g, ' ').replace(/&#0?39;|&#x27;|&rsquo;/gi, '’').replace(/&quot;/g, '"')
  .replace(/&ndash;|&#8211;/g, '–').replace(/&mdash;|&#8212;/g, '—').replace(/&amp;|&#038;/g, '&');
// The calendar double-escapes some text ("Authors &amp;amp; writers").
const text = (html) => decode(decode(String(html ?? '').replace(/<[^>]+>/g, ' '))).replace(/\s+/g, ' ').trim();
const mainOf = (html) => html.slice(html.indexOf('<main'), html.indexOf('</main>'));
const clock = (s) => to24(s.toUpperCase());

/* The cards of one page of nvcl.ca/calendar, and the highest page it links. */
export function parseNvclCalendar(html) {
  const main = mainOf(html);
  const events = [];
  let date = null;
  for (const chunk of main.split(/(?=<h2\s+id=|<div class="eventinstance-card)/)) {
    if (chunk.startsWith('<h2')) {
      // Ids vary ("today", or with the day's special hours), so read the text.
      // A heading without a date leaves its cards out rather than misdating them.
      const [, month, day, year] = text(chunk.split('</h2>')[0]).match(/day, ([A-Z][a-z]+) (\d{1,2}), (\d{4})/) ?? [];
      date = month in MONTHS ? `${year}-${String(MONTHS[month] + 1).padStart(2, '0')}-${day.padStart(2, '0')}` : null;
      continue;
    }
    const link = chunk.match(/href="(\/events\/[^"]+)"\s+class="link-black"\s*>([\s\S]*?)<\/a>/);
    const when = text(chunk.match(/class="text-grey">([\s\S]*?)<\/span>/)?.[1]);
    const times = when.match(/(\d{1,2}:\d\d [ap]m)\s+to\s+(\d{1,2}:\d\d [ap]m)/i);
    if (!date || !link || !times) continue;
    events.push({
      title: text(link[2]),
      url: new URL(link[1], ORIGIN).href,
      date,
      start: clock(times[1]),
      end: clock(times[2]),
      // "@ Third floor program room | or Online via Zoom"
      room: when.split('@')[1]?.trim().replace(/\s*\|\s*/g, ', ') ?? '',
      label: text(chunk.match(/title="Event type: ([^"]+)"/)?.[1]),
      ...(CANCELLED_RE.test(`${text(link[2])} ${when}`) && { cancelled: true }),
    });
  }
  const pages = [...main.matchAll(/href="\?page=(\d+)"/g)].map((m) => Number(m[1]));
  return { events, lastPage: Math.max(0, ...pages) };
}

export const isChildCard = (card) => CHILD_LABEL.test(card.label);

/* An event's own page: its event types and description. */
export function parseNvclEvent(html) {
  const main = mainOf(html);
  const at = main.indexOf('class="event-overview');
  const head = at < 0 ? main : main.slice(0, at);
  // The page goes on to list other dates and other events.
  const body = at < 0 ? '' : main.slice(main.indexOf('>', at) + 1);
  return {
    types: [...head.matchAll(/\/calendar\?event_type\[(\d+)\]/g)].map((m) => Number(m[1])),
    description: text(body).split(/ Calendar Share Print | Other Dates | Next Events /)[0],
  };
}

export const isAdultProgram = ({ types }) => types.some((t) => ADULT_TYPES.includes(t)) && !types.some((t) => CHILD_TYPES.includes(t));

// Only wording that states who may come; any other number is not an age.
const AGE_WORDING = [
  /\bseniors \((\d{2})\+\)/i,
  /\badults and teens (\d{1,2})\+/i,
  /\bavailable to people (\d{1,2}) and older\b/i,
];

export function publishedAges(description) {
  const years = AGE_WORDING.map((re) => description.match(re)?.[1]).find(Boolean);
  return { min: years ? Number(years) * 12 : null, max: null };
}

// The wording on the page decides the kind. The page's activity-type filter
// goes by `kind` (scripts/types.mjs).
const KINDS = [
  [/book club/i, 'Book club', 'clubs'],
  [/screening|\bfilms?\b|\bmovie\b/i, 'Film screening', 'talks'],
  [/english corner|conversation circle|learning circle|language training/i, 'Language practice', 'classes'],
  [/writing group|knitters/i, 'Club', 'clubs'],
  [/device clinic|tech(nology)? help|\b(iphone|ipad|android) (and ipad )?help/i, 'Tech help', 'tech-help'],
  [/workshop|training|\bclass\b|^learn |writing for/i, 'Class', 'classes'],
  [/gathering|reads\b|\btalk\b|info session/i, 'Talk', 'talks'],
];

export function libraryKind(title, description = '') {
  const [, kind, type] = KINDS.find(([re]) => re.test(title))
    ?? (/\bthis (hybrid )?(class|workshop)\b/i.test(description) ? [null, 'Class', 'classes'] : [null, 'Library program', 'programs']);
  return { kind, type };
}

function booking(description) {
  if (/registration is not required|no registration (is )?required/i.test(description)) return 'Drop-in';
  if (/registration is required|you must register|registration for each session is required/i.test(description)) return 'Registration required';
  if (/registration is (recommended|encouraged)/i.test(description)) return 'Registration recommended';
  return /\bdrop-in program\b|\bis drop-in\b/i.test(description) ? 'Drop-in' : '';
}

export function toLibraryEvent(card, page, sourceId) {
  const inLibrary = /\b(floor|collaboratory|board room)\b/i.test(card.room);
  const online = /^online\b/i.test(card.room);
  const place = inLibrary ? ['North Vancouver City Library', card.room] : [card.room || 'Place not listed'];
  return {
    title: `${card.title} — City Library`,
    date: card.date,
    start: card.start,
    end: card.end,
    venue: [...place, booking(page.description)].filter(Boolean).join(' · '),
    ...(online && { venueIds: ['library-online'] }),
    ages: publishedAges(page.description),
    adultParticipates: false,
    // Listed for grown-ups, so child age filters leave it out (scripts/ages.mjs).
    audience: 'adult',
    ...libraryKind(card.title, page.description),
    sourceId,
    url: card.url,
    auto: true,
    ...(card.cancelled && { cancelled: true }),
  };
}

// West Vancouver Memorial Library's events calendar (WordPress, The Events
// Calendar) publishes JSON, with an "Audiences" field such as "Teens|Adults".
export const WVML_API = 'https://westvanlibrary.ca/wp-json/tribe/events/v1/events';
const WVML = 'West Vancouver Memorial Library';
// The same rule as the City Library's: for adults or seniors, and not listed
// for anyone younger.
const WVML_GROWN_UP = /^(Adults|Seniors)$/;
const WVML_YOUNGER = /^(Early Years|Kids|Tweens|Teens|All Ages)$/;

export function isWvmlAdultProgram(event) {
  const audiences = String(event.custom_fields?._ecp_custom_4?.value ?? '').split('|').map((a) => a.trim());
  return audiences.some((a) => WVML_GROWN_UP.test(a)) && !audiences.some((a) => WVML_YOUNGER.test(a));
}

// An event has one venue, a list of them, or none. A room of the library comes
// with no address of its own; a place elsewhere has one.
function wvmlPlace(event) {
  const venues = [event.venue ?? []].flat();
  const names = venues.map((v) => text(v.venue)).filter(Boolean);
  if (event.is_virtual) return { venue: 'Online', venueIds: ['library-online'] };
  const away = venues.find((v) => v.address && !v.address.startsWith('1950 Marine'));
  if (away) {
    // "North Vancouver CIty" is how one of them is typed.
    const north = /north vancouver/i.test(away.city ?? '');
    return { venue: names.join(', '), venueIds: [north ? 'library-offsite' : 'westvan-library-offsite'] };
  }
  return { venue: [WVML, ...names].join(', ') };
}

/* One API event as an activity, or null for one without a start and a later end
   on a single day (all-day notices and exhibitions; validate-data.mjs refuses a
   zero length). Times are the library's own local ones. */
export function toWvmlEvent(event, sourceId) {
  const from = String(event.start_date ?? '').match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)/);
  const to = String(event.end_date ?? '').match(/^(\d{4}-\d\d-\d\d) (\d\d:\d\d)/);
  if (event.all_day || !from || !to || from[1] !== to[1] || from[2] >= to[2]) return null;
  const title = text(event.title);
  const description = text(event.description);
  const categories = (event.categories ?? []).map((c) => text(c.name));
  const { venue, venueIds } = wvmlPlace(event);
  const kind = categories.includes('Digital Skills') ? { kind: 'Tech help', type: 'tech-help' } : libraryKind(title, description);
  return {
    title: `${title} — West Vancouver Library`,
    date: from[1],
    start: from[2],
    end: to[2],
    venue: [venue, text(event.cost), booking(description)].filter(Boolean).join(' · '),
    ...(venueIds && { venueIds }),
    ages: publishedAges(description),
    adultParticipates: false,
    audience: 'adult',
    ...kind,
    sourceId,
    url: event.url,
    auto: true,
    ...(CANCELLED_RE.test(title) && { cancelled: true }),
  };
}
