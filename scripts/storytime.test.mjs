// City Library Baby Storytime is read from the library calendar, and an event
// address that now lands on the calendar counts as not read (issue #47).
// Run: node --test scripts/storytime.test.mjs  (or: npm test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { nextSourceRecord } from './freshness.mjs';
import { createFetcher, lostToCalendar } from './lib/utils.mjs';
import { PROVIDERS } from './providers/index.mjs';
import { runProviders } from './providers/runtime.mjs';

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const source = data('sources').pages.find((p) => p.id === 'nvcl-baby-storytime');
const { rules } = data('standing-rules');
const TODAY = '2026-12-29';

// The parts of a calendar page the parser reads.
const day = (date, ...cards) => `<h2 id="d">${date}</h2>${cards.join('')}`;
const card = (slug, title, time = '10:15 am to 10:45 am') => `<div class="eventinstance-card"><a href="/events/${slug}" class="link-black">${title}</a><span class="text-grey">${time}</span></div>`;
const calendar = (days, pages = '') => `<main>${days.join('')}${pages}</main>`;

async function read(replies, { page = source, finalUrl } = {}) {
  const exceptions = {};
  const { checks } = await runProviders(PROVIDERS.filter((p) => p.id === 'libraries'), {
    sources: { pages: [page] }, events: { specialEvents: [] }, exceptions, standingRules: rules, venues: [],
    today: new Date(`${TODAY}T12:00:00`), todayStr: TODAY, previousChecks: {},
    fetch: async (url) => {
      if (!(url in replies)) throw new Error(`unexpected ${url}`);
      return { url: finalUrl ?? url, text: replies[url], contentType: 'text/html' };
    },
  });
  return { check: checks[0], off: exceptions.babyStorytime };
}

test('dates come from every calendar page; a Friday it skips or cancels is an exception', async () => {
  const { check, off } = await read({
    [source.url]: calendar([
      day('Friday, January 15, 2027', card('baby-storytime-95', 'Baby storytime'), card('baby-storytime-104', 'Baby storytime')),
      day('Friday, January 22, 2027', card('toddler-storytime-1', 'Toddler storytime')),
    ], '<a href="?page=1">2</a>'),
    [`${source.url}?page=1`]: calendar([
      day('Friday, January 29, 2027', card('baby-storytime-97', 'CANCELLED: Baby storytime')),
      day('Friday, February 5, 2027', card('baby-storytime-98', 'Baby storytime')),
    ]),
  });
  assert.equal(check.reconciled, true, JSON.stringify(check));
  assert.equal(check.through, '2027-02-05');
  // Jan 1 and 8 are already left out by the rule itself.
  assert.deepEqual(off, { off: ['2027-01-22'], cancelled: ['2027-01-29'], coverage: `${TODAY}..2027-02-05` });
});

test('one sitting cancelled leaves the day on', async () => {
  const { off } = await read({
    [source.url]: calendar([day('Friday, January 15, 2027', card('a', 'CANCELLED: Baby storytime'), card('b', 'Baby storytime'))]),
  });
  assert.deepEqual([off.off, off.cancelled], [[], []]);
});

test('a calendar with no Baby storytime flags the source', async () => {
  const { check } = await read({ [source.url]: calendar([day('Friday, January 15, 2027', card('t', 'Toddler storytime'))]) });
  assert.equal(nextSourceRecord({}, check, TODAY).noDates, true);
});

test('an event address redirected to the calendar is not read', async () => {
  const gone = 'https://www.nvcl.ca/events/baby-storytime-305';
  const { check } = await read({ [gone]: '<main>Events</main>' }, { page: { ...source, url: gone }, finalUrl: 'https://www.nvcl.ca/calendar' });
  assert.equal(check.status, 'error');
  assert.match(check.error, /redirected to https:\/\/www\.nvcl\.ca\/calendar/);
  const rec = nextSourceRecord({ lastRead: '2026-12-28' }, check, TODAY);
  assert.deepEqual([rec.status, rec.lastRead], ['error', '2026-12-28']);
});

test('only an event page landing on the calendar counts, and the fetcher reports where it landed', async () => {
  const to = 'https://www.nvcl.ca/calendar';
  assert.equal(lostToCalendar('https://www.nvcl.ca/events/a', to), true);
  assert.equal(lostToCalendar(to, to), false);
  assert.equal(lostToCalendar('https://www.nvcl.ca/events/a', 'https://www.nvcl.ca/events/b'), false);
  assert.equal(lostToCalendar('https://other.test/events/a', 'https://other.test/calendar'), false);
  const fetchText = createFetcher({
    log: () => {},
    fetch: async (url) => (url.endsWith('/events/a') ? new Response('', { status: 301, headers: { location: '/calendar' } })
      : new Response('', { status: url.endsWith('/robots.txt') ? 404 : 200 })),
  });
  assert.equal((await fetchText('https://www.nvcl.ca/events/a')).url, to);
});
