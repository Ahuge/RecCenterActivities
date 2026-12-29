// Day camps and youth centre drop-ins (data/camps.json) on the page. A camp is
// one registered program over a range of dates, not a weekly session. Pure, and
// inlined into the page by the build, so keep it dependency-free.

const CAMP_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const dayOf = (ds) => `${CAMP_MONTHS[Number(ds.slice(5, 7)) - 1]} ${Number(ds.slice(8))}`;

// "Mar 22–25, 2027", or both ends in full when it crosses a month or year.
export function dateRange(dates) {
  const from = dates[0], to = dates.at(-1);
  if (from === to) return `${dayOf(from)}, ${from.slice(0, 4)}`;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${dayOf(from)}–${Number(to.slice(8))}, ${from.slice(0, 4)}`;
  if (from.slice(0, 4) === to.slice(0, 4)) return `${dayOf(from)} – ${dayOf(to)}, ${from.slice(0, 4)}`;
  return `${dayOf(from)}, ${from.slice(0, 4)} – ${dayOf(to)}, ${to.slice(0, 4)}`;
}

const CAMP_STATUS = { open: 'Spots open when last checked.', waitlist: 'Full when last checked: waitlist only.', closed: 'Registration closed when last checked.' };

// The same shape as an offer in data/join.json (scripts/join.mjs).
function campOffer(item, type, label, note) {
  return {
    price: item.price,
    type,
    booking: { label, url: item.url },
    note,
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
    range: dateRange(c.dates),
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
    offer: campOffer(c, 'registration', 'Register with NVRC', CAMP_STATUS[c.status] ?? ''),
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
    offer: campOffer(s, 'drop-in', 'NVRC listing', ''),
  }));
}

// Which school break a camp falls in, going by its first date.
function breakName(ds) {
  const month = Number(ds.slice(5, 7)), year = Number(ds.slice(0, 4));
  if (month === 12) return `Winter break ${year}–${String(year + 1).slice(2)}`;
  if (month === 1 && Number(ds.slice(8)) <= 10) return `Winter break ${year - 1}–${String(year).slice(2)}`;
  if (month === 3) return `Spring break ${year}`;
  if (month === 7 || month === 8) return `Summer ${year}`;
  return `Other days off, ${CAMP_MONTHS[month - 1]} ${year}`;
}

// Camps not yet over, grouped by break, soonest first.
export function campBreaks(camps, today) {
  const groups = new Map();
  const upcoming = camps.filter((c) => c.dates.at(-1) >= today).sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.title.localeCompare(b.title));
  for (const c of upcoming) {
    const name = breakName(c.dates[0]);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(c);
  }
  return [...groups].map(([name, list]) => ({
    name,
    camps: list,
    range: dateRange([list[0].dates[0], list.map((c) => c.dates.at(-1)).sort().at(-1)]),
    // Whether anything takes a 13-year-old or older.
    teens: list.some((c) => c.ages.max === null || c.ages.max >= 13 * 12),
  }));
}

// The next summer with no camp listed, or null.
export function unpublishedSummer(camps, today) {
  const year = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) > 8 ? 1 : 0);
  const listed = camps.some((c) => c.dates.some((d) => d >= `${year}-07-01` && d <= `${year}-08-31`));
  return listed ? null : year;
}
