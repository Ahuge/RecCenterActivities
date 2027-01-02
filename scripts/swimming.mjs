// NVRC pool drop-ins: the swim schedule for every pool, and the aquafit and
// masters sessions on the fitness schedule, with ages (and any fees) from each
// session's own program page. No I/O of its own: the NVRC provider passes in
// the fetcher, scripts/swimming.test.mjs saved pages.
import { stripHtml } from './parsers.mjs';
import { parseNvrcDropIns, parseNvrcProgram } from './seniors.mjs';
import { parseFees, parseRegistrationNeed } from './sports.mjs';

export const SWIM_SCHEDULE_URL = 'https://www.nvrc.ca/drop-in-schedules?activity=512&location=All&service=All';

// The fitness schedule mixes pool sessions with studio classes.
export const POOL_TITLE_RE = /aquafit|masters swim/i;

const YEARS = (n) => n * 12;

// An age NVRC states in the session's name. The program page says "0+" even for
// these, so the name wins.
export function titleAges(title) {
  // "Adult / Early Years (0-6years)": grown-ups, and children with one.
  const early = title.match(/early years\s*\(0-(\d+)\s*(?:yrs|years)\)/i);
  if (early) return { min: 0, max: YEARS(Number(early[1])) + 11, adultParticipates: true, adultsToo: true };
  const range = title.match(/\b(\d+)\s*-\s*(\d+)\s*yrs\b/i);
  if (range) return { min: YEARS(Number(range[1])), max: YEARS(Number(range[2])) + 11 };
  const from = title.match(/\b(\d+)\s*yrs?\s*\+/i);
  return from ? { min: YEARS(Number(from[1])), max: null } : null;
}

// The ages on a program page; "13 to 99" is an open upper end. A parent and
// tot class lists the parent's age, so the children's months are read from its
// description.
export function pageAges(plain) {
  const tots = plain.match(/children ages (\d+) to (\d+) months/i);
  if (tots) return { min: Number(tots[1]), max: Number(tots[2]), adultParticipates: true };
  const { ages } = parseNvrcProgram(plain);
  if (!ages) return null;
  return { min: ages.min, max: ages.max !== null && ages.max >= YEARS(99) ? null : ages.max };
}

// Two typos NVRC has published ("Pubic Swim", "Water Waking"), and a time left
// in a name ("Lane Swim 6:30--8:00pm").
export const swimLabel = (title) => title
  .replace('Pubic Swim', 'Public Swim')
  .replace('Water Waking', 'Water Walking')
  .replace(/\s+\d{1,2}:\d\d\s*(?:[ap]m)?\s*-+\s*\d{1,2}:\d\d\s*[ap]m\s*$/i, '');

export function toSwimSession(s, program, sourceId) {
  const label = swimLabel(s.title);
  const stated = titleAges(s.title);
  const { min = null, max = null, adultParticipates = false, adultsToo = false } = stated ?? program.ages ?? {};
  // NVRC's booking system offers "Book Now" for a Leisure Lane, which the
  // program page does not mention.
  const registration = program.registration ?? (label === 'Leisure Lane' ? 'Registration: NVRC offers online booking, check whether you must reserve' : null);
  const note = [s.room, adultsToo && 'Adults, and early years children with an adult', registration, program.fees && `NVRC lists ${program.fees}`].filter(Boolean).join(' · ');
  return {
    centre: s.location.replace(/ Community (Recreation )?Centre$/, ''),
    full: s.location,
    label,
    dates: [s.date],
    start: s.start,
    end: s.end,
    ages: { min, max },
    adultParticipates,
    ...(adultsToo && { adultsToo }),
    ...(note && { note }),
    url: s.url,
    sourceId,
    // The program page's fees and booking wording; `unread` has it fetched again.
    ...(program.fees && { fees: program.fees }),
    ...(registration && { registration }),
    ...(!program.read && { unread: true }),
    ...(s.cancelled && { cancelled: true }),
  };
}

// The sessions a schedule page lists from `today` on. NVRC keeps one program
// page for a weekly slot, so a page is fetched again when it lists a date not in
// `previous`, and a changed fee or age is picked up. A page that cannot be read
// keeps what `previous` had; with nothing there, its session is listed with only
// the age its name states, and is tried again next run.
export async function readSwims(html, { fetchText, previous = [], sourceId, today, only = null }) {
  const listed = parseNvrcDropIns(html).filter((s) => s.date >= today && (!only || only.test(s.title)));
  // Where the name states the age, it wins again over these in toSwimSession.
  const pages = new Map(previous.filter((s) => !s.unread).map((s) => [s.url, {
    read: true,
    ages: { ...s.ages, adultParticipates: s.adultParticipates },
    fees: s.fees ?? null,
    registration: s.registration ?? null,
  }]));
  const known = new Set(previous.filter((s) => !s.unread).map((s) => `${s.url}|${s.dates[0]}`));
  const failed = [];
  const read = async (url) => {
    try {
      const plain = stripHtml((await fetchText(url)).text);
      return { read: true, ages: pageAges(plain), fees: parseFees(plain), registration: parseRegistrationNeed(plain) };
    } catch (err) {
      failed.push(`${url}: ${err.message ?? err}`);
      return { read: false, ages: null, fees: null, registration: null };
    }
  };
  const wanted = new Set(listed.filter((s) => !known.has(`${s.url}|${s.date}`)).map((s) => s.url));
  await Promise.all([...wanted].map(async (url) => {
    const program = await read(url);
    if (program.read || !pages.has(url)) pages.set(url, program);
  }));
  return { sessions: listed.map((s) => toSwimSession(s, pages.get(s.url), sourceId)), failed };
}

// A fixed order, whichever schedule was read first, so a scrape that changed
// nothing leaves events.json as it was.
export function sortSwims(sessions) {
  const key = (s) => `${s.dates?.[0] ?? ''}|${s.start}|${s.centre}|${s.label}|${s.end}|${s.url}|${s.note ?? ''}`;
  return [...sessions].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
}
