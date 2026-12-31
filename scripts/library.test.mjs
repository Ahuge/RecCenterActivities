import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ageMatches } from './ages.mjs';
import { getEventsForDate } from './calendar.mjs';
import { isAdultProgram, isChildCard, isWvmlAdultProgram, libraryKind, parseNvclCalendar, parseNvclEvent, publishedAges, toLibraryEvent, toWvmlEvent } from './library.mjs';
import { byDateAndStart } from './parsers.mjs';
import { PROVIDERS } from './providers/index.mjs';
import { runProviders } from './providers/runtime.mjs';
import { ruleApplies } from './rules.mjs';
import { venueFor } from './venues.mjs';

const fixture = (name) => readFileSync(new URL(`./fixtures/nvcl-${name}.html`, import.meta.url), 'utf8');
const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const calendar = parseNvclCalendar(fixture('calendar'));
const card = (start) => calendar.events.find((e) => e.title.startsWith(start));

test('reads the dated cards of the City Library calendar', () => {
  assert.equal(calendar.lastPage, 1);
  const { url, ...english } = card('English Corner (in person)');
  assert.match(url, /^https:\/\/www\.nvcl\.ca\/events\/english-corner-person/);
  assert.deepEqual(english, { title: 'English Corner (in person) —January 2027', date: '2027-01-05', start: '19:00', end: '20:30', room: 'Third floor program room', label: 'Immigrants and newcomers' });
  assert.equal(isChildCard(card('Tween Advisory Group')), true);
  assert.equal(isChildCard(card('Silent writing group')), false);
});

test('dates cards under special-hours and "today" headings', () => {
  // The id of this heading carries the day's special hours.
  assert.equal(card('Open door community hub').date, '2026-12-30');
  const today = '<main><h2 id="today"><span>Today:</span> Tuesday, December 29, 2026</h2><div class="eventinstance-card"><a href="/events/x" class="link-black">X</a><span class="text-grey">Tue, Dec 29 | 1:00 pm to 2:00 pm</span></div></main>';
  assert.equal(parseNvclCalendar(today).events[0].date, '2026-12-29');
});

test('takes ages only from wording that states them', () => {
  const ages = (name) => publishedAges(parseNvclEvent(fixture(name)).description);
  assert.deepEqual(ages('learn-to-knit'), { min: 192, max: null });
  assert.deepEqual(ages('seniors-circle'), { min: 660, max: null });
  assert.deepEqual(ages('english-corner'), { min: null, max: null });
  assert.deepEqual(ages('adult-book-club'), { min: null, max: null });
  assert.deepEqual(publishedAges('Room for 20+ people, see page 55 and up'), { min: null, max: null });
});

test('children’s and teens’ programs are not adult programs', () => {
  assert.equal(isAdultProgram(parseNvclEvent(fixture('english-corner'))), true);
  assert.equal(isAdultProgram({ types: [144, 5] }), false);
  assert.equal(isAdultProgram({ types: [145] }), false);
  assert.equal(isAdultProgram({ types: [] }), false);
});

test('names the kind and type of talks, clubs, tech help and classes', () => {
  const type = (title, description) => libraryKind(title, description).type;
  assert.equal(type('Adult book club: The Stone Angel'), 'clubs');
  assert.equal(type('Drop-in technology help'), 'tech-help');
  assert.equal(type('Indigenous short films screening'), 'talks');
  assert.equal(type('Seniors’ gathering: Tax basics'), 'talks');
  assert.equal(type('English Corner (virtual)'), 'classes');
  assert.equal(type('AI for school and learning', 'In this class, we’ll discuss'), 'classes');
  assert.equal(type('Open door community hub'), 'programs');
});

test('a program with no published age is listed for adults, not for children', () => {
  const event = toLibraryEvent(card('English Corner (in person)'), parseNvclEvent(fixture('english-corner')), 'nvcl-programs');
  assert.deepEqual(event.ages, { min: null, max: null });
  assert.equal(ageMatches(event, 'adult'), true);
  assert.equal(ageMatches(event, 'any'), true);
  for (const group of ['early', 'school', 'teen']) assert.equal(ageMatches(event, group), false, group);
});

// The provider against saved pages: every calendar card's page is one of them.
async function scrape(events, calendarHtml = fixture('calendar')) {
  const pages = { 'English Corner': 'english-corner', 'Silent writing': 'adult-book-club', 'Open door': 'english-corner' };
  const byUrl = new Map(calendar.events.map((e) => [e.url, pages[Object.keys(pages).find((k) => e.title.startsWith(k))]]));
  const sources = { pages: data('sources').pages.filter((p) => p.id === 'nvcl-programs') };
  const fetch = async (url) => {
    const body = url === sources.pages[0].url ? calendarHtml : url.endsWith('?page=1') ? '<main></main>' : byUrl.get(url) && fixture(byUrl.get(url));
    if (!body) throw new Error(`unexpected ${url}`);
    return { text: body, contentType: 'text/html' };
  };
  return runProviders(PROVIDERS.filter((p) => p.id === 'libraries'), {
    sources, events, exceptions: {}, standingRules: [], venues: data('venues').venues,
    today: new Date(2026, 11, 29), todayStr: '2026-12-29', previousChecks: {}, fetch,
  });
}

test('the scrape publishes adult programs and leaves other library entries alone', async () => {
  const bookClub = { title: 'A hand-entered one', venue: 'Lynn Valley Library', date: '2027-01-12', source: 'libraries', sourceId: 'nvdpl-book-clubs' };
  const events = { specialEvents: [bookClub] };
  const { checks } = await scrape(events);
  assert.equal(checks[0].reconciled, true, JSON.stringify(checks[0]));
  assert.deepEqual(events.specialEvents.map((e) => e.title).filter((t) => t.startsWith('Tween')), []);
  assert.equal(events.specialEvents.length, 4);
  assert.deepEqual(events.specialEvents.find((e) => e.sourceId === 'nvdpl-book-clubs'), bookClub);
});

test('a program held elsewhere is not placed at the library by its title', async () => {
  const events = { specialEvents: [] };
  const html = fixture('calendar').replaceAll('Third floor program room', 'In person at Impact North Shore');
  await scrape(events, html);
  const offsite = events.specialEvents.filter((e) => e.venue.startsWith('In person at Impact North Shore'));
  assert.ok(offsite.length);
  for (const e of offsite) assert.equal(venueFor(e, data('venues').venues).id, 'library-offsite', e.title);
});

test('adult programs from two library systems appear under the adult filter', async () => {
  // As typed into events.json from NVDPL's schedule: no end time, no age.
  const nvdpl = {
    title: 'Books to Talk About: The Serviceberry — NVDPL', date: '2027-01-13', start: '19:00', unclearTimes: true, timeLabel: 'Starts 7:00 PM',
    venue: 'Lynn Valley Library · Drop-ins welcome', ages: { min: null, max: null }, adultParticipates: false, audience: 'adult',
    kind: 'Book club', type: 'clubs', source: 'libraries', sourceId: 'nvdpl-book-clubs',
  };
  const events = { specialEvents: [nvdpl] };
  await scrape(events);
  const under = (group) => events.specialEvents.flatMap((ev) => {
    const [y, m, d] = ev.date.split('-').map(Number);
    return getEventsForDate(new Date(y, m - 1, d), {
      sessions: [], swimSessions: [], standingRules: [], specialEvents: [ev],
      specialUrls: {}, gymUrls: {}, ruleExceptions: {}, ruleApplies, register: (e) => e,
    });
  }).filter((e) => ageMatches(e, group));
  const adult = under('adult');
  assert.ok(adult.some((e) => e.title.endsWith('— City Library')));
  const club = adult.find((e) => e.title === nvdpl.title);
  assert.deepEqual([club.start, club.end, club.timeLabel, club.type], ['19:00', undefined, 'Starts 7:00 PM', 'clubs']);
  assert.deepEqual(under('early'), []);
});

// Cut down from the library's own API responses of June and September 2025,
// as kept by web.archive.org.
const wvml = JSON.parse(readFileSync(new URL('./fixtures/wvml-events.json', import.meta.url), 'utf8')).events;
const wvmlEvent = (start) => wvml.find((e) => e.title.startsWith(start));

test('West Vancouver: adult programs are those listed for no one younger', () => {
  assert.deepEqual(wvml.filter(isWvmlAdultProgram).map((e) => e.title.split(/[:–]/)[0].trim()),
    ['Tech Talk', 'Connect with Confidence', 'Adult Summer Reading Club', 'West Vancouver Library Stories']);
  const listed = (value) => isWvmlAdultProgram({ custom_fields: { _ecp_custom_4: { value } } });
  assert.equal(listed('Seniors'), true);
  assert.equal(listed('Teens|Adults|Newcomers'), false);
  assert.equal(listed('All Ages|Adults'), false);
  assert.equal(isWvmlAdultProgram({}), false);
});

test('West Vancouver: takes dates, times, price and room from the API', () => {
  const event = toWvmlEvent(wvmlEvent('Tech Talk'), 'westvan-library');
  assert.equal(event.title, 'Tech Talk: The Silent Disco Project — West Vancouver Library');
  assert.deepEqual([event.date, event.start, event.end], ['2025-08-17', '14:00', '15:00']);
  assert.match(event.venue, /^West Vancouver Memorial Library, Welsh Hall · Free/);
  assert.equal(venueFor(event, data('venues').venues).area, 'west-vancouver');
  assert.equal(ageMatches(event, 'adult'), true);
  assert.equal(ageMatches(event, 'early'), false);
  assert.equal(toWvmlEvent(wvmlEvent('Connect with'), 'x').type, 'tech-help');
  // WordPress writes its punctuation as numbered entities.
  assert.match(toWvmlEvent({ ...wvmlEvent('Tech Talk'), title: 'Writers&#8217; circle &#8211; &#8220;Home&#8221;' }, 'x').title, /^Writers’ circle – “Home” —/);
});

test('West Vancouver: places elsewhere are not put at the library; all-day events are left out', () => {
  const base = wvmlEvent('Tech Talk');
  const at = (venue) => venueFor(toWvmlEvent({ ...base, venue }, 'x'), data('venues').venues).id;
  assert.equal(at({ venue: 'Municipal Hall', address: '750 17th Street', city: 'West Vancouver' }), 'westvan-library-offsite');
  assert.equal(at({ venue: 'The Pipe Shop', address: '115 Victory Ship Way', city: 'North Vancouver' }), 'library-offsite');
  assert.equal(toWvmlEvent({ ...base, all_day: true }, 'x'), null);
  assert.equal(toWvmlEvent({ ...base, end_date: '2025-08-18 15:00:00' }, 'x'), null);
  assert.equal(toWvmlEvent({ ...base, end_date: base.start_date }, 'x'), null);
});

async function scrapeWvml(events, api) {
  const sources = { pages: data('sources').pages.filter((p) => p.id === 'westvan-library') };
  const asked = [];
  const fetch = async (url) => {
    asked.push(url);
    if (url === sources.pages[0].url) return { text: '<main></main>', contentType: 'text/html' };
    return { text: api(Number(new URL(url).searchParams.get('page'))), contentType: 'application/json' };
  };
  const { checks, changes } = await runProviders(PROVIDERS.filter((p) => p.id === 'libraries'), {
    sources, events, exceptions: {}, standingRules: [], venues: data('venues').venues,
    today: new Date(2025, 7, 14), todayStr: '2025-08-14', previousChecks: {}, fetch,
  });
  return { check: checks[0], changes, asked };
}

test('West Vancouver: the scrape reads every page of the API', async () => {
  const events = { specialEvents: [] };
  const { check, asked } = await scrapeWvml(events, (page) => JSON.stringify({ events: page === 1 ? wvml.slice(0, 3) : wvml.slice(3), total_pages: 2 }));
  assert.equal(check.reconciled, true, JSON.stringify(check));
  assert.equal(events.specialEvents.length, 4);
  assert.match(asked[2], /page=2&start_date=2025-08-14&end_date=2025-11-12/);
});

test('a listing in another order than the file’s is not a change', async () => {
  const base = wvmlEvent('Tech Talk');
  const api = () => JSON.stringify({ events: [{ ...base, title: 'Tech Talk: B' }, { ...base, title: 'Tech Talk: A' }] });
  const events = { specialEvents: [] };
  assert.equal((await scrapeWvml(events, api)).changes.length, 1);
  events.specialEvents.sort(byDateAndStart);
  assert.deepEqual((await scrapeWvml(events, api)).changes, []);
});

test('West Vancouver: a refused or unexpected API keeps the last list and flags the source', async () => {
  const kept = { title: 'Kept', venue: 'West Vancouver Memorial Library', date: '2025-08-20', source: 'libraries', sourceId: 'westvan-library' };
  for (const api of [() => { throw new Error('HTTP 403'); }, () => '<html>challenge</html>', () => '{}']) {
    const events = { specialEvents: [kept] };
    const { check } = await scrapeWvml(events, api);
    assert.equal(check.noDates, true, JSON.stringify(check));
    assert.deepEqual(events.specialEvents, [kept]);
  }
});
