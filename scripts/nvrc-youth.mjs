// Day camps and youth centre drop-ins from NVRC's booking system (PerfectMind)
// and the registration dates on nvrc.ca. The booking pages load their lists
// from JSON endpoints, so this asks those the way the page does: open the
// calendar page (cookies and anti-forgery token), then POST. Parsing is pure;
// the network comes in as `request`, the scraper's fetcher.
import { stripHtml, to24, vancouverDateString } from './parsers.mjs';

const BASE = 'https://nvrc.perfectmind.com/23734/Clients/';
// A guard against a list that never ends; a term of drop-ins is about 14 pages.
const MAX_PAGES = 40;

export function parseAges(row) {
  const none = (years, months) => years == null && !months;
  if (row.NoAgeRestriction || (none(row.MinAge, row.MinAgeMonths) && none(row.MaxAge, row.MaxAgeMonths))) return { min: null, max: null };
  // A baby class states months alone ("6-18mos").
  const min = none(row.MinAge, row.MinAgeMonths) ? null : (row.MinAge ?? 0) * 12 + (row.MinAgeMonths ?? 0);
  // "12 y 12m" is the whole of the thirteenth year (see scripts/ages.mjs).
  const max = row.MaxAge == null ? (row.MaxAgeMonths || null) : row.MaxAge * 12 + Math.min(row.MaxAgeMonths ?? 11, 11);
  return { min, max };
}

// "/Date(1798444800000)/", midnight in Vancouver on the day it names.
function occurrenceDate(o) {
  const ms = Number(/\d+/.exec(o.StartDate ?? '')?.[0]);
  return ms ? vancouverDateString(new Date(ms)) : null;
}

const price = (row) => String(row.PriceRange ?? '').trim() || null;
const STATUS = { 'Book Now': 'open', Waitlist: 'waitlist', Closed: 'closed' };

export function parseCourse(row, widgetId) {
  const dates = [...new Set((row.Occurrences ?? []).map(occurrenceDate).filter(Boolean))].sort();
  const start = to24(row.FormattedStartTime ?? '');
  const end = to24(row.FormattedEndTime ?? '');
  if (!row.EventId || !row.EventName || !dates.length || !row.Location || !start || !end || start >= end) return null;
  return {
    id: String(row.CourseId || row.EventId),
    title: row.EventName.trim(),
    venue: row.Location,
    dates,
    start,
    end,
    ages: parseAges(row),
    price: price(row),
    status: STATUS[row.BookButtonText] ?? null,
    url: `${BASE}BookMe4LandingPages/CoursesLandingPage?widgetId=${widgetId}&courseId=${row.EventId}`,
  };
}

export function parseDropIn(row, widgetId) {
  const d = String(row.OccurrenceDate ?? '');
  const start = to24(row.FormattedStartTime ?? '');
  const end = to24(row.FormattedEndTime ?? '');
  const title = String(row.EventName ?? '').trim();
  if (!row.EventId || !title || !/^\d{8}$/.test(d) || !row.Location || !start || !end || start >= end) return null;
  // Youth centres publish school grades, not ages. Keep their words.
  const grades = /\(Grades? ([^)]+)\)/i.exec(title)?.[1];
  // Youth Nights carry their price in the title; the fee field says "No fee".
  const titled = /^\$\d+(\.\d\d)?/.exec(title)?.[0];
  return {
    title,
    venue: row.Location,
    date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`,
    start,
    end,
    grades: grades ? `Grades ${grades}` : null,
    ages: parseAges(row),
    price: titled ?? price(row),
    url: `${BASE}BookMe4LandingPages/Class?widgetId=${widgetId}&classId=${row.EventId}&occurrenceDate=${d}`,
  };
}

// The "Program registration dates" section of nvrc.ca, in NVRC's words.
export function parseRegistration(html) {
  const text = stripHtml(html).replace(/\s+/g, ' ');
  const m = /Program registration dates\s+(.+?)\s+How to register for a program/i.exec(text);
  return m ? m[1].replace(/\s*Browse our programs in our online registration system\s*\./i, '').trim() : null;
}

async function openCalendar(request, page, widgetId, calendarId) {
  const url = `${BASE}BookMe4BookingPages/${page}?widgetId=${widgetId}&calendarId=${calendarId}`;
  const { text, cookies = [] } = await request(url);
  const token = /__RequestVerificationToken" type="hidden" value="([^"]+)/.exec(text)?.[1];
  if (!token) throw new Error(`no anti-forgery token on ${url}`);
  const cookie = cookies.map((c) => c.split(';')[0]).join('; ');
  return async (path, fields) => {
    const body = new URLSearchParams({ __RequestVerificationToken: token, calendarId, widgetId, ...fields });
    const res = await request(`${BASE}${path}`, 30000, 2, {
      method: 'POST',
      body: body.toString(),
      headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    });
    return JSON.parse(res.text);
  };
}

function list(value, what) {
  if (!Array.isArray(value)) throw new Error(`unexpected ${what} response`);
  return value;
}

export async function fetchCamps(request, { widgetId, calendars }) {
  const camps = new Map();
  for (const calendarId of calendars) {
    const post = await openCalendar(request, 'BookingCoursesPage', widgetId, calendarId);
    for (const service of list(await post('BookMe4BookingPages/Services', {}), 'services')) {
      for (let page = 0; ; page++) {
        // A list cut short must not replace the last full one.
        if (page === MAX_PAGES) throw new Error('courses list did not end');
        const reply = await post('BookMe4BookingPagesV2/CoursesV2', {
          bookingMode: '0',
          page: String(page),
          'values[0][Name]': 'Services',
          'values[0][Value]': service.Id,
          'values[0][ValueKind]': 'Program',
          'values[0][Value2]': '',
        });
        const rows = list(reply.courses, 'courses').map((r) => parseCourse(r, widgetId)).filter(Boolean);
        const fresh = rows.filter((c) => !camps.has(c.id));
        for (const c of fresh) camps.set(c.id, c);
        if (!fresh.length) break;
      }
    }
  }
  return [...camps.values()].sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

// `parse` reads one row; scripts/skating.mjs brings its own.
export async function fetchDropIns(request, { widgetId, calendars }, parse = parseDropIn) {
  const found = new Map();
  for (const calendarId of calendars) {
    const post = await openCalendar(request, 'Classes', widgetId, calendarId);
    let after = '';
    for (let page = 0; ; page++) {
      if (page === MAX_PAGES) throw new Error('classes list did not end');
      const reply = await post('BookMe4BookingPagesV2/ClassesV2', { page: String(page), ...(after && { after }) });
      for (const row of list(reply.classes, 'classes')) {
        const s = parse(row, widgetId);
        // The same session is sometimes listed twice under two ids.
        const key = s && `${s.date}|${s.start}|${s.title}`;
        if (s && !found.has(key)) found.set(key, s);
      }
      after = String(reply.nextKey ?? '');
      if (!after || after.startsWith('0001')) break;
    }
  }
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
}
