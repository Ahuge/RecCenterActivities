import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ageMatches } from './ages.mjs';
import { getEventsForDate } from './calendar.mjs';
import { fitnessEventsOn } from './camps.mjs';
import { extraFiltersMatch, NO_EXTRA_FILTERS } from './filters.mjs';
import { FITNESS_URL, fetchCourses, readFitness } from './fitness.mjs';
import { joinInfo } from './join.mjs';
import { ruleApplies } from './rules.mjs';
import { typeMatches } from './types.mjs';

// The fitness schedule's markup, with classes copied from nvrc.ca on
// 2027-01-02 (times, places, ages and fees as listed that day).
const entry = (title, date, start, end, location, room, slug) => ({
  title: `<strong>${title}</strong><span class="event-location">${location}</span><span class="event-facility">${room}</span>`,
  start: `${date}T${start}:00`,
  end: `${date}T${end}:00`,
  url: `/programs-memberships/find-program/${slug}`,
});
const DELBROOK = 'Delbrook Community Recreation Centre';
const ENTRIES = [
  entry('Yo-Flow', '2027-01-02', '07:30', '08:30', DELBROOK, 'Maple Room', 'yo-flow'),
  entry('Zumba Evening', '2027-01-02', '19:00', '20:00', DELBROOK, 'Maple Room', 'evening'),
  entry('Aquafit Deep', '2027-01-02', '09:00', '10:00', DELBROOK, 'Pool', 'aquafit'),
  entry('Walking Group West Van Seawall', '2027-01-05', '12:30', '14:30', 'Offsite Location (See Facility)', '', 'walk'),
];
const calendar = `<script type="application/json" data-drupal-selector="drupal-settings-json">${JSON.stringify({ fullCalendarView: [{ calendar_options: JSON.stringify({ events: ENTRIES }) }] })}</script>`;
const PAGES = {
  'yo-flow': 'Fees: $0.00, $0.00, $4.84, $5.86, $5.86, $7.80 Age Range: 13+ Meets: Maple Room',
  evening: 'Age Range: 13+ Meets: Maple Room',
  walk: 'Age Range: 19 to 99 Meets: Multiple Trails',
};
const fetchText = async (url) => {
  const text = PAGES[url.split('/').at(-1)];
  if (!text) throw new Error(`unexpected ${url}`);
  return { text };
};
const read = () => readFitness(calendar, { fetchText, sourceId: 'nvrc-fitness', today: '2027-01-02' });

test('drop-in classes keep the source ages, fees and times, and leave aquafit to the pools', async () => {
  assert.match(FITNESS_URL, /activity=563/);
  const { events, failed } = await read();
  assert.deepEqual(failed, []);
  assert.deepEqual(events.map((e) => e.title), ['Yo-Flow — Delbrook', 'Zumba Evening — Delbrook', 'Walking Group West Van Seawall — Offsite Location (See Facility)']);
  const [yoga, evening, walk] = events;
  assert.deepEqual(yoga.ages, { min: 156, max: null });
  const [info] = joinInfo({ ...yoga, dateStr: yoga.date }, { offers: {}, match: [] });
  assert.equal(info.price, 'NVRC lists $0.00, $4.84, $5.86, $7.80');
  assert.equal(info.way, 'drop-in');
  assert.equal(evening.offer.price, null);
  assert.deepEqual(walk.venueIds, ['nvrc-offsite']);
});

const onDay = async (date) => getEventsForDate(new Date(`${date}T12:00:00`), {
  sessions: [], swimSessions: [], specialEvents: (await read()).events, specialUrls: {}, standingRules: [], ruleExceptions: {},
  gymUrls: {}, register: (e) => e, ruleApplies,
});

test('fitness classes show under adults and seniors and narrow by time of day', async () => {
  const day = await onDay('2027-01-02');
  assert.equal(day.length, 2);
  for (const e of day) {
    assert.ok(ageMatches(e, 'adult') && ageMatches(e, 'senior'), e.title);
    assert.ok(typeMatches(e, ['fitness']), e.title);
  }
  const at = (times) => day.filter((e) => extraFiltersMatch({ ...e, dateStr: '2027-01-02' }, { ...NO_EXTRA_FILTERS, times }, { offers: {}, match: [] })).map((e) => e.start);
  assert.deepEqual(at([]), ['07:30', '19:00']);
  // Daytime is morning and afternoon.
  assert.deepEqual(at(['morning', 'afternoon']), ['07:30']);
  assert.deepEqual(at(['evening']), ['19:00']);
});

// A booking catalogue with one course per calendar.
const row = (id, name, price) => ({
  EventId: id, CourseId: id, EventName: name, Location: DELBROOK, MinAge: 55, PriceRange: price, BookButtonText: 'Book Now',
  Occurrences: [{ StartDate: `/Date(${Date.parse('2027-01-05T12:00:00-07:00')})/` }], FormattedStartTime: '09:30 AM', FormattedEndTime: '10:30 AM',
});
const ROWS = { yoga: [row('1', 'Yoga Yin', '$105.36')], social: [row('2', 'Keep Well', 'No fee'), row('3', 'Holiday Lunch', '$10.00')] };
const request = async (url, _timeout, _retries, options) => {
  if (!options) return { text: '<input name="__RequestVerificationToken" type="hidden" value="t">' };
  const body = new URLSearchParams(options.body);
  if (url.endsWith('/Services')) return { text: JSON.stringify([{ Id: 's' }]) };
  return { text: JSON.stringify({ courses: body.get('page') === '0' ? ROWS[body.get('calendarId')] : [] }) };
};

test('courses keep the listed price; "No fee" is not a price, and only exercise is taken from a mixed calendar', async () => {
  const courses = await fetchCourses(request, { widgetId: 'w', calendars: ['yoga'], mixed: ['social'] });
  assert.deepEqual(courses.map((c) => [c.title, c.price]), [['Keep Well', null], ['Yoga Yin', '$105.36']]);
  const [keepWell] = fitnessEventsOn('2027-01-05', courses);
  assert.equal(keepWell.id, 'fitness-2027-01-05-2');
  assert.equal(keepWell.course, true);
  assert.ok(ageMatches(keepWell, 'senior') && typeMatches(keepWell, ['fitness']));
  assert.equal(joinInfo(keepWell, { offers: {}, match: [] })[0].way, 'registration');
});
