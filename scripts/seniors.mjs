// Seniors' (55+) program sources. Pure parsers, no I/O: scripts/scrape.mjs
// fetches, these read, and scripts/seniors.test.mjs tests them.
//
// Each parser returns dated sessions in one shape; toSeniorEvent() is for them;
// reconcileDated() also serves scripts/sports.mjs. (Issue #23 will add a provider interface;
// this is what it would wrap.)
import { CANCELLED_RE } from './freshness.mjs';
import { nvrcCalendarEvents } from './parsers.mjs';

// A program is for seniors when its published minimum age is at least this.
const SENIOR_MIN_YEARS = 50;
// Exercise programs are listed as fitness classes.
const EXERCISE_RE = /\b(yoga|fitness|line danc\w*|pacers|keep well|exercise|osteofit|tai chi)\b/i;
const ARTS_RE = /\b(art|arts|craft\w*|quilt\w*|paint\w*|sing\w*|choir|music\w*|weav\w*|knit\w*|pottery|ukulele)\b/i;

export const isExercise = (title) => EXERCISE_RE.test(title);
export const seniorKind = (title) => (isExercise(title) ? 'Fitness class' : ARTS_RE.test(title) ? 'Arts' : 'Social');

const decode = (s) => s
  .replace(/&#0?39;|&#x27;/gi, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ')
  .replace(/&#8211;|&#8212;/g, '-').replace(/&amp;|&#038;/g, '&');

// NVRC's drop-in calendar, filtered to one schedule (e.g. Parkgate Society's).
export function parseNvrcDropIns(html) {
  const sessions = [];
  for (const e of nvrcCalendarEvents(html)) {
    const raw = String(e.title ?? '');
    const field = (re) => decode(raw.match(re)?.[1] ?? '').trim();
    const title = field(/<strong>([^<]+)<\/strong>/);
    const date = String(e.start ?? '').slice(0, 10);
    const start = String(e.start ?? '').slice(11, 16);
    const end = String(e.end ?? '').slice(11, 16);
    if (!title || !e.url || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d\d:\d\d$/.test(start) || !/^\d\d:\d\d$/.test(end)) continue;
    sessions.push({
      title, date, start, end,
      location: field(/event-location">([^<]+)</),
      room: field(/event-facility">([^<]+)</),
      url: new URL(e.url, 'https://www.nvrc.ca').href,
      ...(CANCELLED_RE.test(raw) && { cancelled: true }),
    });
  }
  return sessions;
}

// An NVRC program page: the published age range, fee and membership rule.
export function parseNvrcProgram(plain) {
  const age = plain.match(/Age Range:\s*(\d+)\s*(\+|to\s*(\d+)|-\s*(\d+))/i);
  const max = age?.[3] ?? age?.[4];
  return {
    ages: age ? { min: Number(age[1]) * 12, max: max ? Number(max) * 12 + 11 : null } : null,
    fee: plain.match(/Fees:\s*(\$\d+(?:\.\d\d)?)/)?.[1] ?? null,
    membership: /must (?:hold|have)[^.]*membership/i.test(plain),
  };
}

export const isSeniorAges = (ages) => !!ages && ages.min >= SENIOR_MIN_YEARS * 12;

// "programs for seniors aged 55 and up" on Capilano's seniors page.
export function parseCapilanoSeniorAge(plain) {
  const m = plain.match(/seniors aged (\d+) and (?:up|over)/i);
  return m ? { min: Number(m[1]) * 12, max: null } : null;
}

const clock = (t) => `${t.slice(0, 2)}:${t.slice(2)}`;
const minutes = (s) => {
  const m = s.match(/(\d{1,2}):(\d\d)\s*([AP])M/i);
  return m ? ((Number(m[1]) % 12) + (m[3].toUpperCase() === 'P' ? 12 : 0)) * 60 + Number(m[2]) : null;
};

// The Events Calendar's iCal feed. Its times are labelled America/Toronto but
// are the local Vancouver times the event text gives, so they are read as is.
export function parseIcs(text) {
  const sessions = [];
  const unfolded = text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  for (const block of unfolded.split('BEGIN:VEVENT').slice(1)) {
    const value = (name) => (block.match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, 'm'))?.[1] ?? '')
      .replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1').trim();
    const from = value('DTSTART').match(/^(\d{4})(\d\d)(\d\d)T(\d{4})/);
    const to = value('DTEND').match(/T(\d{4})/);
    const title = decode(value('SUMMARY'));
    if (!from || !to || !title) continue;
    const description = decode(value('DESCRIPTION'));
    const line = (label) => description.match(new RegExp(`^${label}:\\s*(.+)$`, 'm'))?.[1].trim() ?? null;
    const start = clock(from[4]), end = clock(to[1]);
    // Say so when the event's own text gives different hours.
    const written = line('Time');
    const said = written?.split(/\s+to\s+/i).map(minutes);
    const asMinutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    const differs = said?.length === 2 && said.every((m) => m !== null) && (said[0] !== asMinutes(start) || said[1] !== asMinutes(end));
    sessions.push({
      title, date: `${from[1]}-${from[2]}-${from[3]}`, start, end,
      location: line('Location') ?? decode(value('LOCATION')),
      cost: line('Cost'),
      ...(differs && { timeNote: `The listing text says ${written.replace(/\.$/, '')}; confirm the time` }),
      url: value('URL'),
      ...(CANCELLED_RE.test(title) && { cancelled: true }),
    });
  }
  return sessions;
}

export function toSeniorEvent(s, { host, sourceId, ages, venue }) {
  return {
    title: `${s.title} — ${host}`,
    date: s.date,
    start: s.start,
    end: s.end,
    // Feeds repeat weekly entries straight through holidays.
    venue: [...venue, /-(01-01|12-25)$/.test(s.date) && 'Listed on a holiday; confirm before going'].filter(Boolean).join(' · '),
    ages,
    adultParticipates: false,
    kind: seniorKind(s.title),
    source: 'seniors',
    sourceId,
    url: s.url,
    auto: true,
    ...(s.cancelled && { cancelled: true }),
  };
}

// Replace one source's dated events with what it lists now. Past ones are
// dropped; ones after the listing's last date are kept. A capped feed can cut
// its last day short (partialLastDay), so nothing is removed from that day.
export function reconcileDated(events, found, { sourceId, today, partialLastDay = false }) {
  const key = (e) => `${e.title}|${e.date}|${e.start}`;
  const fresh = new Map(found.filter((e) => e.date >= today).map((e) => [key(e), e]));
  const last = [...fresh.values()].map((e) => e.date).sort().at(-1) ?? null;
  const listed = (e) => last !== null && (partialLastDay ? e.date < last : e.date <= last);
  const kept = events.filter((e) => e.sourceId !== sourceId || (e.date >= today && !listed(e) && !fresh.has(key(e))));
  const added = [...fresh.values()].sort((a, b) => key(a).localeCompare(key(b)));
  return { events: [...kept, ...added], through: last };
}
