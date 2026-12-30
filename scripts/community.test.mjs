import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getEventsForDate } from './calendar.mjs';
import { parseTrumbaFeed, publishedAges, publishedPrice, sitemapEventsHash } from './community.mjs';
import { byDateAndStart } from './parsers.mjs';
import { isDropIn, isFree } from './filters.mjs';
import { upgradePick } from './picks.mjs';
import community from './providers/community.mjs';
import { runProviders } from './providers/runtime.mjs';
import { ruleApplies } from './rules.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const item = (over = {}) => ({
  title: 'Community Market', location: 'The Pipe Shop<br />115 Victory Ship Way', locationType: 'In-Person',
  description: 'A market.<br />Free entry, pets welcome.', startDateTime: '2027-02-07T11:00:00', endDateTime: '2027-02-07T19:00:00',
  allDay: false, dateTimeFormatted: 'Sunday, February 7, 2027, 11am&nbsp;&ndash;&nbsp;7pm&nbsp;PCT', canceled: false,
  permaLinkUrl: 'https://www.cnv.org/e?id=1', webLink: '<a href="https://organiser.example/a">organiser</a>', ...over,
});
const parse = (...items) => parseTrumbaFeed(JSON.stringify(items), { sourceId: 'cnv-community-events' });

test('an event keeps the source’s date, times and place', () => {
  const [e] = parse(item());
  assert.deepEqual([e.date, e.start, e.end, e.venue], ['2027-02-07', '11:00', '19:00', 'The Pipe Shop, 115 Victory Ship Way · Free']);
  assert.equal(e.offer.price, 'Free');
  assert.equal(e.offer.booking.url, 'https://organiser.example/a');
  assert.ok(isFree(e, { offers: {}, match: [] }));
  assert.ok(!isDropIn(e, { offers: {}, match: [] }));
});

test('free only when the listing says the event is free', () => {
  for (const said of ['Free entry, pets welcome.', 'This is a free, friendly market.', 'Admission is free.', 'Cost: Free']) assert.equal(publishedPrice(said), 'Free', said);
  for (const said of [
    'Those who bring their own skates can skate for free! Helmets are always free; rentals $8.',
    'Free admission for members.', 'Free entry with museum admission.', 'Feel free to drop by.', 'A free-spirited evening.', 'This is a barrier-free event.', 'A scent free event.', 'Stay for a free coffee.',
    'Free admission. Workshop tickets sold separately.', 'A night of music.',
  ]) assert.notEqual(publishedPrice(said), 'Free', said);
  assert.equal(publishedPrice('Pay-What-You-Can'), 'Pay what you can');
  const [e] = parse(item({ description: 'A night of music.', webLink: '' }));
  assert.deepEqual([e.offer.price, e.offer.booking, e.offer.unchecked], [null, null, ['price', 'type', 'booking']]);
});

test('ages come only from the listing’s own lines', () => {
  assert.deepEqual(publishedAges('Audience: All Ages'), { min: 0, max: null });
  assert.deepEqual(publishedAges('Audience: 5 and under'), { min: null, max: 71 });
  assert.deepEqual(publishedAges('Recommended for ages 18+'), { min: 216, max: null });
  assert.deepEqual(publishedAges('For students in Grades 7 to 11'), { min: null, max: null });
});

test('all-day events have no invented times; long runs and online events are left out', () => {
  const allDay = (start, end) => item({ allDay: true, startDateTime: `${start}T00:00:00`, endDateTime: `${end}T00:00:00` });
  const days = parse(allDay('2027-07-01', '2027-07-03'));
  assert.deepEqual(days.map((e) => [e.date, e.start, e.timeLabel]), [['2027-07-01', undefined, 'All day'], ['2027-07-02', undefined, 'All day']]);
  assert.deepEqual(parse(allDay('2026-11-12', '2027-01-04'), item({ locationType: 'Online' })), []);
  // No end time published.
  const [open] = parse(item({ endDateTime: '2027-02-07T11:00:00' }));
  assert.deepEqual([open.start, open.end, open.timeLabel], ['11:00', undefined, 'Sunday, February 7, 2027, 11am – 7pm']);
});

test('the provider publishes the feed, keeps it when empty, and watches the District sitemap', async () => {
  const sources = { pages: read('sources').pages.filter((p) => p.provider === 'community') };
  const events = { specialEvents: [] };
  let feed = JSON.stringify([item({ location: 'Somewhere new' })]);
  const env = {
    sources, events, exceptions: {}, standingRules: [], venues: read('venues').venues, todayStr: '2026-12-29',
    previousChecks: { 'dnv-events': { hash: 'old' } },
    fetch: async (url) => ({ text: url.includes('dnv.org') ? '<loc>https://www.dnv.org/events/a</loc>' : feed, contentType: 'application/json' }),
  };
  const { checks, changes } = await runProviders([community], env);
  assert.deepEqual(checks.map((c) => [c.status, c.parserError]), [['ok', undefined], ['ok', undefined]]);
  assert.equal(events.specialEvents[0].venueIds[0], 'community-offsite');
  assert.equal(checks[0].through, '2027-02-07');
  assert.equal(changes.filter((c) => c.includes('District')).length, 1);

  // The page gets the event's own offer, and a saved pick keeps it.
  const [shown] = getEventsForDate(new Date('2027-02-07T12:00:00'), { sessions: [], swimSessions: [], specialEvents: events.specialEvents, specialUrls: {}, standingRules: [], ruleExceptions: {}, gymUrls: {}, register: (e) => ({ id: 'x', ...e }), ruleApplies });
  assert.equal(shown.offer.price, 'Free');
  assert.equal(upgradePick(shown).offer.booking.labelKey, 'community.more');

  feed = '[]';
  const again = await runProviders([community], env);
  assert.equal(events.specialEvents.length, 1);
  assert.equal(again.checks[0].noDates, true);
});

test('only event pages count towards the District fingerprint', () => {
  const page = (path) => `<url><loc>https://www.dnv.org/${path}</loc></url>`;
  assert.equal(sitemapEventsHash(page('events/a') + page('news/b')), sitemapEventsHash(page('events/a')));
  assert.equal(sitemapEventsHash(page('news/b')), null);
});

test('the scrape can sort an all-day event beside timed ones', () => {
  const timed = { date: '2027-07-01', start: '10:00' };
  const allDay = { date: '2027-07-01' };
  for (const list of [[timed, allDay], [allDay, timed]]) assert.deepEqual(list.sort(byDateAndStart), [allDay, timed]);
});
