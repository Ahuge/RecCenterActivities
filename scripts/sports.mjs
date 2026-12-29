// NVRC drop-in sports: the "Sports" drop-in schedule for every centre, with
// ages and fees from each session's own program page. No I/O of its own:
// scripts/scrape.mjs passes in the fetcher, scripts/sports.test.mjs saved pages.
import { overlapsWindow, stripHtml } from './parsers.mjs';
import { parseNvrcDropIns, parseNvrcProgram } from './seniors.mjs';

export const SPORTS_URL = 'https://www.nvrc.ca/drop-in-schedules?activity=579&location=All&service=All';

// Every fee the program page lists. It does not say which applies to whom, so
// none is picked over another.
export function parseFees(plain) {
  const list = plain.match(/Fees:\s*((?:\$\d+(?:\.\d\d)?[,\s]*)+)/)?.[1].match(/\$\d+(?:\.\d\d)?/g);
  return list ? [...new Set(list)].join(', ') : null;
}

// The age in NVRC's title ("19yrs+", "10-17yrs"), for a page that states none.
function titleAges(title) {
  const range = title.match(/\b(\d+)\s*-\s*(\d+)\s*yrs\b/i);
  if (range) return { min: Number(range[1]) * 12, max: Number(range[2]) * 12 + 11 };
  const from = title.match(/\b(\d+)\s*(?:yrs\s*)?\+/i);
  return from ? { min: Number(from[1]) * 12, max: null } : { min: null, max: null };
}

// Which time window applies (parsers.mjs): sessions open to adults run at any
// hour; ones that are only for children keep the daytime window.
export const audienceOf = (ages) => (ages.max === null || ages.max >= 19 * 12 ? 'adult' : 'family');

export function toSportsEvent(s, { ages, fees }, sourceId) {
  const centre = s.location.replace(/ Community (Recreation )?Centre$/, '');
  return {
    title: `${s.title} — ${centre}`,
    date: s.date,
    start: s.start,
    end: s.end,
    venue: [s.location, s.room, fees && `NVRC lists ${fees}`].filter(Boolean).join(' · '),
    ages,
    adultParticipates: false,
    kind: 'Drop-in sport',
    type: 'sports',
    source: 'nvrc',
    sourceId,
    url: s.url,
    auto: true,
    ...(fees && { fees }),
    ...(s.cancelled && { cancelled: true }),
  };
}

// The sessions the schedule page lists, as events. Each session has its own
// program page, so one already in `previous` (same page and date) keeps its
// ages and fees and only new ones are fetched. A page that cannot be read
// leaves its session out until a later run.
export async function readSports(html, { fetchText, previous = [], sourceId }) {
  const listed = parseNvrcDropIns(html);
  const known = new Map(previous.map((e) => [`${e.url}|${e.date}`, e]));
  const failed = [];
  const events = await Promise.all(listed.map(async (s) => {
    let program = known.get(`${s.url}|${s.date}`);
    if (!program) {
      try {
        const plain = stripHtml((await fetchText(s.url)).text);
        program = { ages: parseNvrcProgram(plain).ages ?? titleAges(s.title), fees: parseFees(plain) };
      } catch (err) {
        failed.push(`${s.url}: ${err.message ?? err}`);
        return null;
      }
    }
    return overlapsWindow(s, audienceOf(program.ages)) ? toSportsEvent(s, program, sourceId) : null;
  }));
  return { listed: listed.length, events: events.filter(Boolean), failed };
}
