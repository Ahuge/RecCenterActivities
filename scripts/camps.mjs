// Day camps and youth centre drop-ins (data/camps.json) on the page. A camp is
// one registered program over a range of dates, not a weekly session. Pure, and
// inlined into the page by the build; its only dependency is scripts/i18n.mjs.

import { fmtDate, fmtDateRange } from './i18n.mjs';

// "Mar 22–25, 2027" in English: each language's own way of writing a range.
export function dateRange(dates) {
  const from = dates[0], to = dates.at(-1);
  if (from === to) return fmtDate(from);
  return fmtDateRange(from, to);
}

const CAMP_STATUS = { open: 'camps.status.open', waitlist: 'camps.status.waitlist', closed: 'camps.status.closed' };

// The same shape as an offer in data/join.json (scripts/join.mjs). The page's
// own wording is carried as translation keys, so a saved pick follows the
// language switch.
function campOffer(item, type, labelKey, noteKey = '') {
  return {
    price: item.price,
    type,
    booking: { labelKey, url: item.url },
    noteKey,
    source: item.url,
    assistance: 'nvrc',
    manual: [],
  };
}

const centreOf = (venue) => venue.replace(/ (Community )?(Recreation )?(Centre|Complex)$/, '');

export function campEventsOn(ds, camps) {
  return camps.filter((c) => c.dates.includes(ds)).map((c) => ({
    // A camp is picked whole, under its first day. Share links read the date
    // out of the id (scripts/share.mjs).
    id: `camp-${c.dates[0]}-${c.id}`,
    pickDate: c.dates[0],
    dates: c.dates,
    dateStr: ds,
    title: c.title,
    venue: c.venue,
    centre: centreOf(c.venue),
    start: c.start,
    end: c.end,
    dayNumber: c.dates.indexOf(ds) + 1,
    dayCount: c.dates.length,
    ages: c.ages,
    adultParticipates: false,
    type: 'camp',
    kind: 'Day camp',
    source: 'nvrc',
    url: c.url,
    sourceId: 'nvrc-camps',
    auto: true,
    offer: campOffer(c, 'registration', 'camps.register', CAMP_STATUS[c.status]),
  }));
}

// A camp as one calendar entry per day it still has to run, from `today`.
// `eventOn(ds)` is that day as the page has it now: cancelled or closed days
// are left out. Anything else is its own single entry.
export function calendarEntries(event, today, eventOn) {
  if (!event.dates) return [event];
  return event.dates.filter((ds) => ds >= today)
    .map((ds) => eventOn(ds))
    .filter((e) => e && !e.state)
    .map((e) => ({ ...e, id: `${e.id}-${e.dateStr}` }));
}

// A registered swim course (data/camps.json `lessons`), on each day it runs.
// Like a camp, it is picked whole under its first day.
export function lessonEventsOn(ds, lessons) {
  return lessons.filter((c) => c.dates.includes(ds)).map((c) => ({
    id: `lesson-${c.dates[0]}-${c.id}`,
    pickDate: c.dates[0],
    dates: c.dates,
    dateStr: ds,
    title: c.title,
    venue: `${c.venue} · Advance registration required`,
    centre: centreOf(c.venue),
    start: c.start,
    end: c.end,
    ages: c.ages,
    adultParticipates: /parent participation|parent (?:and|&) tot/i.test(c.title),
    type: 'swim',
    kind: 'Swim lesson',
    source: 'nvrc',
    url: c.url,
    sourceId: 'nvrc-swim-lessons',
    // Too many a day for the graph and the start view: listed on their own.
    course: true,
    auto: true,
    offer: campOffer(c, 'registration', 'camps.register', CAMP_STATUS[c.status]),
  }));
}

// A registered adult fitness course (data/camps.json `fitness`), picked and
// listed as a swim course is.
export function fitnessEventsOn(ds, courses) {
  return lessonEventsOn(ds, courses).map((e) => ({
    ...e,
    id: e.id.replace(/^lesson-/, 'fitness-'),
    type: 'fitness-course',
    kind: 'Fitness course',
    sourceId: 'nvrc-fitness-courses',
  }));
}

export function teenEventsOn(ds, sessions) {
  return sessions.filter((s) => s.date === ds).map((s) => ({
    dateStr: ds,
    title: s.title,
    venue: s.venue,
    centre: centreOf(s.venue),
    start: s.start,
    end: s.end,
    ages: s.ages,
    grades: s.grades ?? undefined,
    adultParticipates: false,
    type: 'teen',
    kind: 'Teen drop-in',
    source: 'nvrc',
    url: s.url,
    sourceId: 'nvrc-youth-centres',
    auto: true,
    offer: campOffer(s, 'drop-in', 'camps.listing'),
  }));
}

// Which school break a camp falls in, going by its first date. `season` names
// the heading (camps.break.<season> in site/i18n).
function breakOf(ds) {
  const month = Number(ds.slice(5, 7)), year = Number(ds.slice(0, 4));
  const winter = (y) => ({ season: 'winter', year: `${y}–${String(y + 1).slice(2)}` });
  if (month === 12) return winter(year);
  if (month === 1 && Number(ds.slice(8)) <= 10) return winter(year - 1);
  if (month === 3) return { season: 'spring', year };
  if (month === 7 || month === 8) return { season: 'summer', year };
  return { season: 'other', year, month: ds.slice(0, 7) };
}

// Camps not yet over, grouped by break, soonest first.
export function campBreaks(camps, today) {
  const groups = new Map();
  const upcoming = camps.filter((c) => c.dates.at(-1) >= today).sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.title.localeCompare(b.title));
  for (const c of upcoming) {
    const { season, year, month = '' } = breakOf(c.dates[0]);
    const key = `${season}-${month || year}`;
    if (!groups.has(key)) groups.set(key, { key, season, year, from: c.dates[0], camps: [] });
    groups.get(key).camps.push(c);
  }
  return [...groups.values()].map((g) => ({
    ...g,
    range: dateRange([g.from, g.camps.map((c) => c.dates.at(-1)).sort().at(-1)]),
    // Whether anything takes a 13-year-old or older.
    teens: g.camps.some((c) => c.ages.max === null || c.ages.max >= 13 * 12),
  }));
}

// The next summer with no camp listed, or null.
export function unpublishedSummer(camps, today) {
  const year = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) > 8 ? 1 : 0);
  const listed = camps.some((c) => c.dates.some((d) => d >= `${year}-07-01` && d <= `${year}-08-31`));
  return listed ? null : year;
}
