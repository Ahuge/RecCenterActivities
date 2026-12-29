import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ageMatches } from './ages.mjs';
import { getEventsForDate } from './calendar.mjs';
import { isDropIn } from './filters.mjs';
import { joinInfo } from './join.mjs';
import { overlapsWindow } from './parsers.mjs';
import nvrc from './providers/nvrc.mjs';
import { runProviders } from './providers/runtime.mjs';
import { ruleApplies } from './rules.mjs';
import { audienceOf, SPORTS_URL, parseFees, parseRegistrationNeed, readSports, toSportsEvent } from './sports.mjs';

// Saved from nvrc.ca on 2026-12-29: nine sessions of the Sports drop-in
// schedule, and the details line of each session's program page.
const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const calendar = fixture('nvrc-sports-calendar.html');
const programs = JSON.parse(fixture('nvrc-sports-programs.json'));
const fetchText = async (url) => {
  if (!programs[url]) throw new Error('HTTP 404');
  return { text: programs[url] };
};
const read = (options) => readSports(calendar, { fetchText, sourceId: 'nvrc-drop-in-sports', ...options });

const onPage = (specialEvents, date) => getEventsForDate(new Date(`${date}T12:00:00`), {
  sessions: [], swimSessions: [], specialEvents, specialUrls: {}, standingRules: [], ruleExceptions: {},
  gymUrls: {}, register: (e) => e, ruleApplies,
}).filter((e) => e.type === 'sports');

test('lists sports from at least three centres with the source dates, times, ages and fees', async () => {
  const { listed, events, failed } = await read();
  assert.equal(listed, 9);
  assert.deepEqual(failed, []);
  assert.ok(new Set(events.map((e) => e.title.split(' — ')[1])).size >= 3);
  const [pickleball] = onPage(events, '2027-01-04').filter((e) => e.title === 'Pickleball 16yrs+ — Harry Jerome');
  assert.equal(pickleball.start, '06:00');
  assert.equal(pickleball.end, '08:00');
  assert.deepEqual(pickleball.ages, { min: 192, max: null });
  assert.match(pickleball.venue, /^Harry Jerome Community Recreation Centre · .* · NVRC lists \$6\.02, \$8\.19$/);
  assert.match(pickleball.url, /^https:\/\/www\.nvrc\.ca\/programs-memberships\/find-program\/pickleball-16yrs-harry-jerome/);
  assert.equal(events.find((e) => e.title.startsWith('$3 Badminton 50yrs+')).ages.min, 600);
});

test('adult filter shows drop-in sports; baby and preschool filters hide them', async () => {
  const { events } = await read();
  const adult = events.filter((e) => ageMatches(e, 'adult'));
  // Only the 10-17 volleyball has no adult ages.
  assert.deepEqual(events.filter((e) => !adult.includes(e)).map((e) => e.title), ['Volleyball 10-17yrs — Lynn Creek']);
  for (const group of ['under1', 'toddler', 'preschool']) assert.deepEqual(events.filter((e) => ageMatches(e, group)), []);
});

test('evening sessions stay for adults; child-only sessions keep the daytime window', async () => {
  const { events } = await read();
  assert.ok(events.some((e) => e.start >= '17:00' && e.title.startsWith('Basketball 19yrs+')));
  // NVRC lists this one for ages 11-16, on a weekday evening.
  assert.ok(!events.some((e) => e.title.includes('Volleyball Youth 11-16yrs')));
  assert.equal(audienceOf({ min: 120, max: 215 }), 'family');
  assert.equal(audienceOf({ min: 192, max: null }), 'adult');
  const evening = { start: '18:00', end: '20:00' };
  assert.equal(overlapsWindow(evening), false);
  assert.equal(overlapsWindow(evening, 'adult'), true);
});

test('a known session is not fetched again; an unreadable new one waits for a later run', async () => {
  const { events: previous } = await read();
  const offline = async () => { throw new Error('HTTP 503'); };
  const again = await read({ previous, fetchText: offline });
  assert.deepEqual(again.events, previous);
  // The one left out by the time window is not in `previous`, so it is retried.
  assert.equal(again.failed.length, 1);
  const none = await read({ fetchText: offline });
  assert.deepEqual(none.events, []);
  assert.equal(none.failed.length, 9);
});

test('keeps every listed fee and takes none when the page gives none', () => {
  assert.equal(parseFees('Fees: $0.00, $3.00 Age Range: 16+'), '$0.00, $3.00');
  assert.equal(parseFees('Fees: $6.02, $6.02, $8.19 Age Range: 19+'), '$6.02, $8.19');
  assert.equal(parseFees('Age Range: 19+'), null);
});

test('a session whose page asks for booking ahead is not offered as drop-in', () => {
  const join = JSON.parse(readFileSync(new URL('../data/join.json', import.meta.url), 'utf8'));
  const session = { title: 'Basketball 19yrs+', date: '2027-01-05', start: '17:45', end: '19:45', location: 'John Braithwaite Community Centre', url: 'u' };
  const dropIn = (description) => isDropIn(toSportsEvent(session, { ages: { min: 228, max: null }, registration: parseRegistrationNeed(description) }, 'x'), join);
  for (const text of ['Participants Must register in advance.', 'required in this registered drop-in.', 'only show up for bookings that you have booked in your name', 'Please read registration note']) assert.equal(dropIn(text), false, text);
  // The site's own menu says "Registration & Login" on every page.
  assert.equal(dropIn('Registration & Login. Student rate available, please call 604-987-7529 to register.'), true);
});

test('the NVRC provider records the sports, and an unchanged read leaves the file order alone', async () => {
  const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
  const events = { sessions: [], swimSessions: [], specialEvents: [] };
  const run = () => runProviders([nvrc], {
    sources: { pages: [{ id: 'nvrc-drop-in-sports', name: 'Sports', url: SPORTS_URL, parser: 'nvrc-sports', provider: 'nvrc', skipHash: true }] },
    events, camps: { camps: [], teen: [] }, venues: data('venues.json').venues, exceptions: {}, standingRules: [], previousChecks: {},
    today: new Date('2026-12-29T12:00:00'), todayStr: '2026-12-29',
    fetch: async (url) => ({ ...(url === SPORTS_URL ? { text: calendar } : await fetchText(url)), contentType: 'text/html' }),
  });
  const first = await run();
  assert.equal(first.checks[0].reconciled, true);
  assert.ok(events.specialEvents.length > 0 && events.specialEvents.every((e) => e.source === 'nvrc' && e.type === 'sports'));
  // Another provider's activity added after them must stay after them.
  events.specialEvents.push({ source: 'seniors', title: 'Later', date: '2027-01-04' });
  const before = [...events.specialEvents];
  assert.deepEqual((await run()).changes, []);
  assert.deepEqual(events.specialEvents, before);
});

test('every sports session on the page has join details', () => {
  const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url), 'utf8'));
  const join = data('join.json');
  for (const e of data('events.json').specialEvents.filter((e) => e.type === 'sports')) {
    assert.equal(joinInfo(e, join)[0].name, 'NVRC drop-in sports', e.title);
  }
});
