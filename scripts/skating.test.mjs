import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getEventsForDate } from './calendar.mjs';
import { isFree } from './filters.mjs';
import { joinInfo } from './join.mjs';
import { PROVIDERS } from './providers/index.mjs';
import { runProviders } from './providers/runtime.mjs';
import { fetchSkates, replaceSkates } from './skating.mjs';
import { venueFor } from './venues.mjs';

const data = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
// Rows saved from NVRC's Skate Schedules calendar on 2026-12-29, fields trimmed.
const saved = readFileSync(new URL('./fixtures/nvrc-skate-classes.json', import.meta.url), 'utf8');
const { venues } = data('venues.json');
const join = data('join.json');

const catalogue = readFileSync(new URL('./fixtures/nvrc-catalogue.json', import.meta.url), 'utf8');
const answering = (classes) => async (url, _timeout, _retries, init) => {
  if (!init) return { text: '<input name="__RequestVerificationToken" type="hidden" value="t">', cookies: [] };
  return { text: url.includes('GetCategoriesDataV2') ? catalogue : classes };
};
const read = () => fetchSkates(answering(saved), { widgetId: 'w', calendars: ['c'] });

test('each arena skate keeps its type, date, times and the age the source gives', async () => {
  const got = (await read()).map((s) => [s.title, s.date, s.start, s.end, s.ages.min, s.ages.max, s.adultParticipates]);
  assert.deepEqual(got, [
    ['Public Skate — Harry Jerome', '2026-12-29', '13:45', '15:15', 24, 1199, false],
    ['Public Skate — Karen Magnussen', '2026-12-30', '13:45', '15:15', 0, null, false],
    ['Adult Skate 19yrs+ — Karen Magnussen', '2027-01-04', '11:00', '12:15', 228, null, false],
    ['$2 Parent Participation Skate — Harry Jerome', '2027-01-06', '09:00', '10:30', 0, 83, true],
    ['$2 Family Skate — Karen Magnussen', '2027-01-06', '15:45', '17:15', 0, null, false],
    ['Early Years/ Family Skate 0-6yrs Skate — Karen Magnussen', '2027-01-07', '09:30', '10:30', 0, 83, true],
    ['Family Lap Skate — Canlan Sports', '2027-01-14', '16:00', '17:35', 0, null, false],
    ['Adult Skate — Canlan Sports', '2027-01-14', '18:45', '19:35', 228, null, false],
  ]);
});

test('every skate has a venue with an address and a price that is not "free"', async () => {
  for (const s of await read()) {
    assert.ok(venueFor(s, venues)?.location, s.title);
    const activity = { title: s.title, venue: s.venue, dateStr: s.date };
    const [info] = joinInfo(activity, join);
    assert.match(info.price, s.title.startsWith('$2') ? /^\$2$/ : /^Day visit: adult \$/, s.title);
    assert.equal(isFree(activity, join), false, s.title);
  }
});

test('a new read replaces the listed skates, drops past ones and leaves the rest', async () => {
  const other = { title: 'Something else', date: '2026-01-01' };
  const old = { title: 'Gone', date: '2027-01-05', sourceId: 'nvrc-skating' };
  const next = replaceSkates([other, old], await read(), { sourceId: 'nvrc-skating', today: '2027-01-07' });
  assert.deepEqual(next.map((e) => e.title), ['Something else', 'Early Years/ Family Skate 0-6yrs Skate — Karen Magnussen', 'Family Lap Skate — Canlan Sports', 'Adult Skate — Canlan Sports']);
  assert.ok(next.slice(1).every((e) => e.type === 'skating' && e.kind === 'Skating' && e.source === 'nvrc'));
});

test('the scrape publishes skates to the calendar, and a failed or empty read keeps them', async () => {
  const source = data('sources.json').nvrcBooking.find((b) => b.list === 'skating');
  const events = { specialEvents: [], sessions: [], swimSessions: [] };
  const run = async (request) => (await runProviders(PROVIDERS, {
    sources: { nvrc: [], pages: [], nvrcBooking: [source] }, events, camps: { camps: [], teen: [] }, venues, exceptions: {}, standingRules: [], previousChecks: {},
    today: new Date('2026-12-29T12:00:00'), todayStr: '2026-12-29', request, fetch: request,
  })).checks[0];

  const check = await run(answering(saved));
  assert.deepEqual([check.status, check.observedSessions, check.through], ['ok', 8, '2027-01-14']);
  const [skate] = getEventsForDate(new Date(2026, 11, 29), { sessions: [], swimSessions: [], specialEvents: events.specialEvents, specialUrls: {}, standingRules: [], register: (e) => e });
  assert.deepEqual([skate.title, skate.type, skate.sourceId, skate.auto], ['Public Skate — Harry Jerome', 'skating', 'nvrc-skating', true]);

  const kept = structuredClone(events.specialEvents);
  for (const request of [answering('{"classes":[]}'), answering('<html>blocked</html>')]) {
    assert.equal((await run(request)).status, 'error');
    assert.deepEqual(events.specialEvents, kept);
  }
});
