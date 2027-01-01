import assert from 'node:assert/strict';
import test from 'node:test';
import { ageMatches } from './ages.mjs';
import { lessonEventsOn } from './camps.mjs';
import { parseAges } from './nvrc-youth.mjs';
import { pageAges, POOL_TITLE_RE, readSwims, swimLabel, titleAges } from './swimming.mjs';

const TODAY = '2027-01-04';
const event = (title, date, start, end, slug) => ({
  title: `<div class="event-title"><strong>${title}</strong></div><div class="event-location">Harry Jerome Community Recreation Centre</div><div class="event-facility">Leisure Pool</div>`,
  start: `${date}T${start}:00`, end: `${date}T${end}:00`, url: `/programs-memberships/find-program/${slug}`,
});
const schedule = (events) => `<script data-drupal-selector="drupal-settings-json">${JSON.stringify({ fullCalendarView: [{ calendar_options: JSON.stringify({ events }) }] })}</script>`;
const PAGES = {
  public: 'Age Range: 0+ Meets: Leisure Pool',
  early: 'Age Range: 0+',
  aquafit: 'Fees: $0.00, $4.94, $7.96 Age Range: 13 to 99 Meets',
  tots: 'for parents or caregivers with children ages 6 to 36 months, Age Range: 19 to 99',
};
const fetchText = async (url) => {
  const page = PAGES[url.split('/').pop()];
  if (!page) throw new Error('HTTP 500');
  return { text: `<p>${page}</p>` };
};
const read = (events, options = {}) => readSwims(schedule(events), { fetchText, sourceId: 'nvrc-swims', today: TODAY, ...options });

test('an age in the session name wins over the program page', () => {
  assert.deepEqual(titleAges('Adult 19yrs+ Swim'), { min: 228, max: null });
  assert.deepEqual(titleAges('Youth Swim 8-14yrs'), { min: 96, max: 179 });
  assert.deepEqual(titleAges('$2 Women\'s Only Swim 12yrs+'), { min: 144, max: null });
  assert.deepEqual(titleAges('Adult / Early Years (0-6years) Swim'), { min: 0, max: 83, adultParticipates: true, adultsToo: true });
  assert.equal(titleAges('Lane Swim'), null);
});

test('page ages: 99 is open ended, and parent and tot takes the children\'s months', () => {
  assert.deepEqual(pageAges(PAGES.aquafit), { min: 156, max: null });
  assert.deepEqual(pageAges(PAGES.tots), { min: 6, max: 36, adultParticipates: true });
  assert.equal(pageAges('no age here'), null);
});

test('published typos and times are taken out of session names', () => {
  assert.equal(swimLabel('$2 Pubic Swim'), '$2 Public Swim');
  assert.equal(swimLabel('Water Waking'), 'Water Walking');
  assert.equal(swimLabel('Lane Swim 6:30--8:00pm'), 'Lane Swim');
});

test('sessions at any hour are listed with their own ages and fees', async () => {
  const { sessions, failed } = await read([
    event('Public Swim', '2027-01-04', '20:00', '21:45', 'public'),
    event('Adult/Early Years (0-6yrs) Swim', '2027-01-04', '05:30', '07:00', 'early'),
    event('Aquafit Deep', '2027-01-05', '09:00', '10:00', 'aquafit'),
    event('Public Swim', '2027-01-03', '09:00', '10:00', 'public'),
  ]);
  assert.deepEqual(failed, []);
  assert.deepEqual(sessions.map((s) => [s.label, s.start, s.ages.min, s.ages.max]), [
    ['Public Swim', '20:00', 0, null],
    ['Adult/Early Years (0-6yrs) Swim', '05:30', 0, 83],
    ['Aquafit Deep', '09:00', 156, null],
  ]);
  assert.match(sessions[2].note, /NVRC lists \$0\.00, \$4\.94, \$7\.96/);
  const early = sessions[1];
  for (const group of ['early', 'adult', 'senior']) assert.ok(ageMatches(early, group), group);
  assert.ok(!ageMatches(early, 'teen'));
});

test('only pool sessions are taken from the fitness schedule', async () => {
  const { sessions } = await read([
    event('Yoga', '2027-01-04', '09:00', '10:00', 'public'),
    event('Aquafit Deep', '2027-01-04', '09:00', '10:00', 'aquafit'),
  ], { only: POOL_TITLE_RE });
  assert.deepEqual(sessions.map((s) => s.label), ['Aquafit Deep']);
});

test('a page is read once, and one that failed is tried again', async () => {
  const events = [event('Aquafit Deep', '2027-01-04', '09:00', '10:00', 'aquafit'), event('Lane Swim', '2027-01-04', '09:00', '10:00', 'missing')];
  const first = await read(events);
  assert.equal(first.failed.length, 1);
  assert.deepEqual(first.sessions[1].ages, { min: null, max: null });
  const asked = [];
  const again = await read(events, { previous: first.sessions, fetchText: async (url) => { asked.push(url); return fetchText(url); } });
  assert.deepEqual(asked.map((u) => u.split('/').pop()), ['missing']);
  assert.deepEqual(again.sessions[0], first.sessions[0]);
});

test('a new date has the page read again, and a failed read keeps the last one', async () => {
  const on = (date) => event('Aquafit Deep', date, '09:00', '10:00', 'aquafit');
  const first = await read([on('2027-01-04')]);
  const asked = [];
  const next = await read([on('2027-01-04'), on('2027-01-11')], {
    previous: first.sessions,
    fetchText: async (url) => { asked.push(url); throw new Error('HTTP 503'); },
  });
  assert.equal(asked.length, 1);
  assert.equal(next.failed.length, 1);
  assert.deepEqual(next.sessions.map((s) => [s.fees, s.ages, s.unread]), Array(2).fill([first.sessions[0].fees, first.sessions[0].ages, undefined]));
});

test('course ages given in months alone are kept', () => {
  assert.deepEqual(parseAges({ MinAge: null, MinAgeMonths: 6, MaxAge: null, MaxAgeMonths: 18 }), { min: 6, max: 18 });
  assert.deepEqual(parseAges({ MinAge: null, MaxAge: null }), { min: null, max: null });
});

test('a swim course says it needs registration and carries its own price', () => {
  const course = { id: '1', title: 'Swim Parent Participation 1 Guppies 6-18mos', venue: 'Delbrook Community Recreation Centre', dates: [TODAY, '2027-01-11'], start: '09:00', end: '09:30', ages: { min: 6, max: 18 }, price: '$45.35', status: 'waitlist', url: 'https://example.org/' };
  const [lesson] = lessonEventsOn('2027-01-11', [course]);
  assert.equal(lesson.id, `lesson-${TODAY}-1`);
  assert.equal(lesson.adultParticipates, true);
  assert.match(lesson.venue, /Advance registration required/);
  assert.deepEqual([lesson.offer.type, lesson.offer.price], ['registration', '$45.35']);
});
