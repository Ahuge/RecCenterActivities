// The provider interface and the area filter, exercised with a made-up second
// provider and area that use nothing but the common interface.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { areaMatches, areasFor, areasWithActivities, currentActivities } from './areas.mjs';
import { getEventsForDate } from './calendar.mjs';
import { PROVIDERS, providerFilters, sourceChipsHtml } from './providers/index.mjs';
import { runProviders } from './providers/runtime.mjs';
import { ruleApplies } from './rules.mjs';
import { filtersFromQuery, viewLink } from './share.mjs';
import { venuesHtml } from './venues.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const { venues } = read('venues');
const { areas } = read('site');
const events = read('events');
const highlights = read('highlights');
const rules = read('standing-rules').rules;
const TODAY = '2026-12-29';

const demoArea = { id: 'demo-town', name: 'Demo Town' };
const demoVenue = { id: 'demo-hall', name: 'Demo Hall', area: demoArea.id, provider: 'demo', match: ['Demo Hall'] };
const demoEvent = { title: 'Demo play time', date: '2027-01-05', start: '10:00', end: '11:00', venue: 'Demo Hall · Free', ages: { min: 0, max: 71 }, adultParticipates: true, kind: 'Gym playtime' };
const demo = {
  id: 'demo',
  label: 'Demo Rec',
  hint: 'Demo only',
  check: (ctx) => ctx.checkPages({
    demo(check, plain, _text, inner) {
      check.reconciled = true;
      if (plain.includes('play time')) inner.upsertActivity(demoEvent);
    },
  }),
};

function env(overrides = {}) {
  return {
    sources: { nvrc: [], pages: [{ id: 'demo-page', provider: 'demo', parser: 'demo', name: 'Demo', url: 'https://demo.example/' }] },
    events: structuredClone(events),
    exceptions: {},
    standingRules: rules,
    venues: [...venues, demoVenue],
    today: new Date(`${TODAY}T12:00:00`),
    todayStr: TODAY,
    previousChecks: {},
    fetch: async () => ({ text: '<p>play time</p>', buffer: Buffer.from(''), contentType: 'text/html' }),
    ...overrides,
  };
}

const dayOf = (data, ds) => getEventsForDate(new Date(`${ds}T12:00:00`), {
  sessions: data.sessions, swimSessions: data.swimSessions, specialEvents: data.specialEvents,
  specialUrls: data.specialUrls, standingRules: rules, ruleExceptions: {}, gymUrls: data.gymUrls,
  register: (e) => e, ruleApplies,
});

test('a new provider and area come through the common interface and filter correctly', async () => {
  const e = env();
  const { checks } = await runProviders([...PROVIDERS, demo], e);
  assert.equal(checks.find((c) => c.id === 'demo-page').status, 'ok');

  const day = dayOf(e.events, demoEvent.date);
  const inDemo = day.filter((ev) => areaMatches(ev, demoArea.id, e.venues));
  assert.deepEqual(inDemo.map((ev) => [ev.title, ev.source]), [['Demo play time', 'demo']]);
  const inNorthVan = day.filter((ev) => areaMatches(ev, 'north-vancouver', e.venues));
  assert.equal(inNorthVan.length, day.length - 1);
  assert.ok(!inNorthVan.some((ev) => ev.source === 'demo'));
  assert.equal(day.filter((ev) => areaMatches(ev, 'all', e.venues)).length, day.length);
  // Everyone else's activities are as they were.
  assert.deepEqual(e.events.specialEvents.filter((ev) => ev.source !== 'demo'), events.specialEvents);

  // The page learns about the provider from the registry alone.
  assert.ok(providerFilters([...PROVIDERS, demo]).some((p) => p.id === 'demo' && p.chip === 'Demo Rec'));
  assert.match(sourceChipsHtml([demo], String), /data-source-filter="demo"[^>]*>Demo Rec</);

  const all = currentActivities({ ...e.events, standingRules: rules, ...highlights }, TODAY);
  assert.ok(areasWithActivities(all, e.venues, [...areas, demoArea]).some((a) => a.id === demoArea.id));
});

test('a provider can only publish its own activities, at known venues', async () => {
  const rogue = {
    id: 'demo',
    async check(ctx) {
      ctx.removeActivities(() => true);
      assert.throws(() => ctx.setException('pancakes', {}), /does not belong/);
      assert.throws(() => ctx.upsertActivity({ ...demoEvent, venue: 'Nowhere' }), /no venue/);
      throw new Error('boom');
    },
  };
  const e = env();
  const { checks } = await runProviders([rogue], e);
  assert.deepEqual(e.events.specialEvents, events.specialEvents);
  assert.deepEqual(checks.map((c) => [c.id, c.status, c.error]), [['provider-demo', 'error', 'boom']]);
});

test('every watched page belongs to a registered provider', () => {
  const ids = new Set(PROVIDERS.map((p) => p.id));
  for (const page of read('sources').pages) assert.ok(ids.has(page.provider), page.id);
});

test('every current activity has a venue in an area', () => {
  for (const a of currentActivities({ ...events, standingRules: rules, ...highlights }, '2000-01-01')) {
    assert.ok(areasFor(a, venues).length, a.title);
  }
});

test('the area filter is only worth showing with activities in more than one area', () => {
  const data = { ...events, standingRules: rules, ...highlights };
  const shown = (day, d = data) => areasWithActivities(currentActivities(d, day), venues, areas).map((a) => a.id);
  assert.deepEqual(shown(TODAY), ['north-vancouver', 'west-vancouver']);
  // Without the West Vancouver library sign-up there is only one area.
  assert.deepEqual(shown(TODAY, { ...data, signups: data.signups.filter((s) => !s.venueIds.includes('west-vancouver-library')) }), ['north-vancouver']);
});

test('the area filter travels in links like the other filters', () => {
  const link = viewLink('https://x/', { area: 'west-vancouver' });
  assert.equal(link, 'https://x/?area=west-vancouver');
  const keys = areas.map((a) => a.id);
  assert.equal(filtersFromQuery(new URL(link).search, [], [], keys).area, 'west-vancouver');
  assert.equal(filtersFromQuery('?area=all', [], [], keys).area, 'all');
  // No or unknown area: left to the visitor's remembered choice.
  assert.ok(!('area' in filtersFromQuery('?area=mars', [], [], keys)));
});

test('a placeholder venue gets no card', () => {
  const html = venuesHtml(read('venues'), String);
  assert.ok(!html.includes('venue-seniors-offsite'));
});

test('a seniors feed naming an unlisted place still publishes, filed under other places', async () => {
  const ics = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20270105T100000\nDTEND:20270105T110000\nSUMMARY:Walking group\nLOCATION:Somewhere new\nURL:https://example.org/w\nEND:VEVENT\nEND:VCALENDAR';
  const page = read('sources').pages.find((p) => p.id === 'capilano-seniors');
  const e = env({
    sources: { nvrc: [], pages: [page] },
    fetch: async (url) => ({ text: url === page.url ? '<p>programs for seniors aged 55 and up</p>' : ics, buffer: Buffer.from(''), contentType: 'text/html' }),
  });
  const { checks } = await runProviders(PROVIDERS, e);
  assert.equal(checks[0].parserError, undefined);
  const added = e.events.specialEvents.find((ev) => ev.title === 'Walking group — Capilano seniors');
  assert.deepEqual(added.venueIds, ['seniors-offsite']);
  assert.deepEqual(areasFor(added, venues), ['north-vancouver']);
});
