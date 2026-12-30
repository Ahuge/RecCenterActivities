import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getEventsForDate } from './calendar.mjs';
import { campEventsOn, teenEventsOn } from './camps.mjs';
import { activeFilterCount, extraFiltersMatch, isDropIn, isFree, NO_EXTRA_FILTERS, settingOf, statedSettings, timeOfDay } from './filters.mjs';
import { noticeApplies } from './freshness.mjs';
import { priceOn } from './join.mjs';
import { ruleApplies } from './rules.mjs';
import { filtersFromQuery, startingQuery, viewLink, withFilters } from './share.mjs';

const offer = (price, type, setting) => ({ price, type, ...(setting && { setting: { value: setting } }) });
const JOIN = {
  offers: {
    free: offer('Free', 'drop-in', 'indoor'),
    park: offer('Free', 'drop-in', 'outdoor'),
    paid: offer('$2', 'drop-in'),
    disagree: offer('Sources disagree: the guide says free; the page says $3', 'drop-in'),
    unpublished: offer(null, 'registration'),
    varies: offer('Varies by program; shown with each activity', 'drop-in'),
    either: offer('Varies by program; shown with each activity', 'either'),
    dated: offer([{ to: '2027-01-03', text: 'Free' }, { from: '2027-01-04', text: '$5' }], null),
  },
  match: ['free', 'park', 'paid', 'disagree', 'unpublished', 'varies', 'either', 'dated'].map((id) => ({ title: `[${id}]`, offer: id }))
    .concat({ title: '[mixed]', offer: ['free', 'paid'] }),
};
// Saturday 2027-01-02.
const at = (id, more = {}) => ({ title: `Thing [${id}]`, venue: 'Hall', dateStr: '2027-01-02', start: '09:00', ...more });
const only = (filters) => ({ ...NO_EXTRA_FILTERS, ...filters });

test('free needs a published free price', () => {
  assert.equal(isFree(at('free'), JOIN), true);
  for (const id of ['paid', 'disagree', 'unpublished', 'mixed', 'unknown']) assert.equal(isFree(at(id), JOIN), false, id);
  // The venue line saying "Free" does not stand in for an unpublished price.
  assert.equal(isFree(at('unpublished', { venue: 'Library · Free' }), JOIN), false);
  assert.equal(isFree(at('dated'), JOIN), true);
  assert.equal(isFree(at('dated', { dateStr: '2027-01-09' }), JOIN), false);
});

test('a price that varies by program is read from the activity, and membership is not free', () => {
  const free = (venue) => isFree(at('varies', { venue }), JOIN);
  assert.equal(free('Room · Free'), true);
  assert.equal(free('Room · Free drop-in'), true);
  assert.equal(free('Room · Free, pre-register'), true);
  assert.equal(free('Room · Free. Registration required.'), true);
  assert.equal(free('Room'), false);
  assert.equal(free('Room · Free · Membership required'), false);
  assert.equal(free('Room · $5.00'), false);
  assert.equal(free('Room · Free play with toys'), false);
  assert.equal(free('Room · By Donation'), false);
});

test('drop-in only leaves out anything that needs registering', () => {
  assert.equal(isDropIn(at('paid'), JOIN), true);
  assert.equal(isDropIn(at('unpublished'), JOIN), false);
  assert.equal(isDropIn(at('unknown'), JOIN), false);
  assert.equal(isDropIn(at('free', { venue: 'Room · Free, pre-register' }), JOIN), false);
  assert.equal(isDropIn(at('free', { venue: 'Room · Registered' }), JOIN), false);
  assert.equal(isDropIn(at('unpublished', { venue: 'Room · $4 drop-in' }), JOIN), true);
  assert.equal(isDropIn(at('unpublished', { venue: 'Registration full, limited drop-in spaces' }), JOIN), false);
  assert.equal(isDropIn(at('either', { venue: 'Room · By Donation – Drop-ins welcome!' }), JOIN), true);
  assert.equal(isDropIn(at('either', { venue: 'Room · $5.00' }), JOIN), false);
});

test('indoor and outdoor only where a source says', () => {
  assert.equal(settingOf(at('free'), JOIN), 'indoor');
  assert.equal(settingOf(at('paid'), JOIN), '');
  assert.equal(settingOf(at('mixed'), JOIN), '');
  assert.deepEqual(statedSettings(JOIN), ['indoor', 'outdoor']);
});

test('time of day goes by the start time', () => {
  assert.deepEqual(['11:59', '12:00', '16:59', '17:00', undefined].map(timeOfDay), ['morning', 'afternoon', 'afternoon', 'evening', '']);
});

test('each filter alone, then combined', () => {
  const items = [at('free'), at('paid', { start: '13:00' }), at('park', { start: '18:00', dateStr: '2027-01-04' }), { title: 'Card [free]', priceDate: '2027-01-02' }];
  const match = (filters) => items.map((a) => Number(extraFiltersMatch(a, only(filters), JOIN))).join('');
  assert.equal(match({}), '1111');
  assert.equal(match({ days: [6] }), '1100');
  assert.equal(match({ days: [1, 6] }), '1110');
  assert.equal(match({ times: ['morning'] }), '1000');
  assert.equal(match({ times: ['afternoon', 'evening'] }), '0110');
  assert.equal(match({ free: true }), '1011');
  assert.equal(match({ dropin: true }), '1111');
  assert.equal(match({ setting: 'indoor' }), '1001');
  assert.equal(match({ setting: 'outdoor' }), '0010');
  assert.equal(match({ days: [6], times: ['morning'], free: true, dropin: true, setting: 'indoor' }), '1000');
  assert.equal(match({ days: [1], free: true, times: ['evening'] }), '0010');
  assert.equal(match({ days: [1], times: ['morning'] }), '0000');
});

test('each kind of filter counts once', () => {
  assert.equal(activeFilterCount({}), 0);
  assert.equal(activeFilterCount({ age: 'early', type: 'swim', adult: true, source: 'nvrc', days: [0, 6], times: ['evening'], free: true, dropin: true, setting: 'indoor' }), 9);
});

test('the filters travel in the URL and read back', () => {
  const filters = { age: 'any', type: 'all', adult: false, source: 'all', days: [0, 6], times: ['morning', 'evening'], free: true, dropin: true, setting: 'indoor' };
  const link = viewLink('https://example.org/', filters);
  assert.equal(link, 'https://example.org/?days=0,6&time=morning,evening&free=1&dropin=1&setting=indoor');
  assert.deepEqual(filtersFromQuery(new URL(link).search, [], []), filters);
  assert.deepEqual(filtersFromQuery('?days=7,x,&time=night&free=yes&setting=roof', [], []), { age: 'any', type: 'all', adult: false, source: 'all', ...NO_EXTRA_FILTERS });
  assert.equal(filtersFromQuery('?setting=outdoor', [], [], [], ['indoor']).setting, '');
  // Changing filters keeps the day and language and drops what was turned off.
  assert.equal(withFilters('https://example.org/?day=20270102&free=1&lang=zh#x', { ...NO_EXTRA_FILTERS, days: [1] }), 'https://example.org/?day=20270102&lang=zh&days=1#x');
});

test('a link with filters wins over the saved ones', () => {
  assert.equal(startingQuery('?day=20270102', '?free=1'), '?free=1');
  assert.equal(startingQuery('?dropin=1', '?free=1'), '?dropin=1');
  assert.equal(startingQuery('', undefined), '');
});

test('camps and teen drop-ins are filtered by the offer they carry', () => {
  const camp = (price) => campEventsOn('2027-03-22', [{ id: '1', title: 'Camp', venue: 'Hall', dates: ['2027-03-22'], start: '09:00', end: '15:00', price }])[0];
  const teen = (price) => teenEventsOn('2027-03-22', [{ title: 'Youth night', venue: 'Hall', date: '2027-03-22', start: '18:00', end: '20:00', price }])[0];
  assert.equal(isFree(camp('$100.62'), JOIN), false);
  assert.equal(isFree(camp(null), JOIN), false);
  assert.equal(isFree(teen('No fee'), JOIN), true);
  assert.equal(isFree(teen('$6'), JOIN), false);
  assert.equal(isDropIn(camp('$100.62'), JOIN), false);
  assert.equal(isDropIn(teen('$6'), JOIN), true);
  assert.equal(extraFiltersMatch(teen('No fee'), only({ times: ['evening'], free: true, dropin: true }), JOIN), true);
});

test('the area is one more filter in the link and the count', () => {
  const link = viewLink('https://x/', { area: 'west-vancouver', free: true });
  assert.equal(filtersFromQuery(new URL(link).search, [], [], ['west-vancouver']).area, 'west-vancouver');
  assert.equal(startingQuery('?area=all', '?free=1'), '?area=all');
  assert.equal(withFilters('https://x/?area=west-vancouver&day=20270322', NO_EXTRA_FILTERS), 'https://x/?day=20270322');
  assert.equal(activeFilterCount({ area: 'west-vancouver' }), 1);
  assert.equal(activeFilterCount({ area: 'all' }), 0);
});

/* The real schedule, so a new price wording cannot slip into "free". */
test('nothing in the real data is "free" without a published free price', () => {
  const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
  const events = read('events.json'), join = read('join.json'), camps = read('camps.json');
  const ctx = { sessions: events.sessions, swimSessions: events.swimSessions, specialEvents: events.specialEvents, specialUrls: events.specialUrls, standingRules: read('standing-rules.json').rules, ruleExceptions: read('rule-exceptions.json'), gymUrls: events.gymUrls, gymFallbackUrl: '', swimUrl: '', register: (e) => e, ruleApplies, notices: [], noticeApplies, camps: camps.camps, teen: camps.teen, campEventsOn, teenEventsOn };
  const all = [];
  for (let i = 0; i < 90; i++) all.push(...getEventsForDate(new Date(2026, 11, 20 + i), ctx));
  const free = all.filter((e) => isFree(e, join));
  assert.ok(free.length > 0);
  for (const e of free) {
    // Camps say "No fee"; community listings, "Free".
    if (e.offer) { assert.match(e.offer.price, /^(No fee|Free)$/, e.title); continue; }
    const offers = join.match.find((m) => e.title.includes(m.title));
    const prices = [offers.offer].flat().map((id) => priceOn(join.offers[id], e.dateStr));
    for (const price of prices) assert.ok(price?.startsWith('Free') || (price?.startsWith('Varies') && /\bfree\b/i.test(e.venue)), `${e.title}: ${price} / ${e.venue}`);
  }
  // Paid gym playtime and swims never are.
  assert.equal(free.filter((e) => e.kind === 'Gym playtime' || e.kind === 'Pool swim').length, 0);
});

test('every setting in join.json quotes where it came from', () => {
  const join = JSON.parse(readFileSync(new URL('../data/join.json', import.meta.url), 'utf8'));
  for (const [id, o] of Object.entries(join.offers)) {
    if (!o.setting) continue;
    assert.ok(['indoor', 'outdoor'].includes(o.setting.value), id);
    assert.ok(o.setting.source.startsWith('https://') && /indoor|outdoor/i.test(o.setting.quote), id);
  }
});
