import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { JOIN_PARSERS } from './join-parsers.mjs';
import { fetchCatalogue, parseCatalogue, selectCalendars } from './nvrc-catalogue.mjs';
import { applyPlaytime, fetchPlaytime } from './playtime.mjs';
import { PROVIDERS } from './providers/index.mjs';
import { runProviders } from './providers/runtime.mjs';

const fixture = (f) => readFileSync(new URL(`./fixtures/${f}`, import.meta.url), 'utf8');
const data = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
// Saved from nvrc.perfectmind.com on 2026-12-31: the catalogue (ids, names and
// booking types) and the Indoor Playtime rows up to 2027-01-16, fields trimmed.
const catalogue = fixture('nvrc-catalogue.json');
const saved = fixture('nvrc-playtime-classes.json');
const { venues } = data('venues.json');
const sources = data('sources.json');
const SOURCE = sources.nvrcBooking.find((b) => b.list === 'playtime');
const WIRED = sources.nvrc.filter((w) => !w.scoutUrl);
const ID = SOURCE.id;

const TOKEN = { text: '<input name="__RequestVerificationToken" type="hidden" value="t">', cookies: [] };
const answering = (classes, cats = catalogue) => async (url, _timeout, _retries, init) => {
  if (!init) return TOKEN;
  return { text: url.includes('GetCategoriesDataV2') ? cats : classes };
};
const read = (classes = saved) => fetchPlaytime(answering(classes), { widgetId: 'w', calendars: ['c'] });
const session = (centre, day, start, end, extra) => ({ centre, day, start, end, full: `${centre} Community Recreation Centre`, label: 'Parent Participation Playtime', ...extra });
const apply = (events, listed, todayStr = '2026-12-31') => applyPlaytime(events, listed, { wired: new Set(['Parkgate|5|15:15']), sourceId: ID, todayStr });

test('the catalogue lists every calendar by category, with how it is booked', async () => {
  const all = await fetchCatalogue(answering(''), 'w');
  assert.equal(new Set(all.map((c) => c.category)).size, 12);
  const pick = (selectors) => selectCalendars(all, selectors).map((c) => [c.category, c.name, c.format]);
  assert.deepEqual(pick(SOURCE.select), [['**Drop-In Schedules', 'Indoor Playtime (Parent Participation)', 'sessions']]);
  assert.deepEqual(pick([{ category: 'Youth', calendar: 'Swimming (10-18yrs)' }]), [['Youth', 'Swimming (10-18yrs)', 'courses']]);
  assert.throws(() => parseCatalogue('<html>blocked</html>'));
  assert.throws(() => parseCatalogue('[]'), /no calendars/);
  assert.throws(() => selectCalendars(all, [{ category: 'Youth', calendar: 'Renamed' }]), /no calendar "Renamed"/);
});

test('the camp selectors find the camp calendars and no partner society camps', () => {
  const camps = sources.nvrcBooking.find((b) => b.list === 'camps');
  const found = selectCalendars(parseCatalogue(catalogue), camps.select);
  assert.equal(found.length, 6);
  assert.ok(found.every((c) => c.name.startsWith('Camps ') && !c.name.includes('Parkgate')));
});

test('each playtime row gives its centre, date, times, ages and the price in its name', async () => {
  const first = (await read()).find((s) => s.centre === 'Delbrook');
  assert.deepEqual([first.date, first.start, first.end, first.ages, first.price], ['2026-12-31', '08:30', '10:30', { min: 1, max: 71 }, '$2']);
  assert.match(first.url, /classId=76f8f444-[0-9a-f-]+$/);
  const centres = new Set((await read()).map((s) => s.centre));
  assert.deepEqual([...centres].sort(), ['Delbrook', 'John Braithwaite', 'Lions Gate', 'Lynn Creek', 'Ron Andrews']);
});

test('the listed words still give the price parser the price and drop-in', async () => {
  const classPages = (await read()).map((s) => s.text);
  const got = JOIN_PARSERS.playtime({ plain: '', html: '', url: 'https://www.nvrc.ca/x' }, { classPages });
  assert.equal(got.price, data('join.json').offers.playtime.price);
  assert.equal(got.type, 'drop-in');
});

test('an empty or partly unreadable listing is refused', async () => {
  await assert.rejects(read('{"classes":[]}'), /nothing parsed/);
  const broken = JSON.parse(saved);
  broken.classes[0].FormattedStartTime = '';
  await assert.rejects(read(JSON.stringify(broken)), /1 playtime row\(s\) could not be read/);
});

test('weekly sessions take skipped dates and end times from the listing', async () => {
  const events = { specialEvents: [], sessions: [
    session('Delbrook', 6, '08:30', '10:30', { skip: ['2027-01-02'] }),
    session('Ron Andrews', 6, '08:30', '10:30'),
    session('Lions Gate', 6, '15:30', '17:00'),
  ] };
  const { checks } = apply(events, await read());
  const [delbrook, ron, lions] = events.sessions;
  // Listed again, so no longer skipped; the new term's class id needs no wiring.
  assert.equal(delbrook.skip, undefined);
  assert.deepEqual(ron.endOverrides, { '2027-01-02': '17:30' });
  // Lions Gate lists Saturdays from Jan 9 only.
  assert.deepEqual(lions.skip, ['2027-01-02']);
  assert.deepEqual(checks.map((c) => [c.id, c.reconciled, c.through]), [
    ['nvrc-Delbrook-6-08:30', true, '2027-01-16'],
    ['nvrc-Ron Andrews-6-08:30', true, '2027-01-16'],
    ['nvrc-Lions Gate-6-15:30', true, '2027-01-16'],
  ]);
});

test('a centre the listing does not have is left as it is', async () => {
  const kept = session('Parkgate', 4, '09:00', '10:00', { skip: ['2027-01-07'] });
  const events = { specialEvents: [], sessions: [structuredClone(kept)] };
  const { checks } = apply(events, await read());
  assert.deepEqual(events.sessions, [kept]);
  assert.equal(checks[0].reconciled, undefined);
});

test('a session with no weekly entry is listed as a dated activity, once', async () => {
  const events = { sessions: [], specialEvents: [] };
  const listed = await read();
  apply(events, listed);
  const monday = events.specialEvents.find((e) => e.date === '2027-01-04' && e.start === '13:00');
  assert.deepEqual([monday.title, monday.end, monday.venue, monday.sourceId, monday.kind],
    ['Lions Gate — Parent Participation Playtime', '15:00', 'Lions Gate Community Recreation Centre', ID, 'Gym playtime']);
  const once = structuredClone(events.specialEvents);
  assert.deepEqual(apply(events, listed).changes, []);
  assert.deepEqual(events.specialEvents, once);
  // Today's may have left the list only because it started; past ones go.
  apply(events, listed.filter((s) => s.date > '2027-01-04'), '2027-01-04');
  assert.ok(events.specialEvents.some((e) => e.date === '2027-01-04'));
  assert.ok(events.specialEvents.every((e) => e.date >= '2027-01-04'));
});

test('a holiday session already typed in is not published a second time', async () => {
  const typed = { date: '2027-01-04', title: 'Lions Gate — Parent Participation Playtime', start: '13:00', kind: 'Gym playtime', source: 'nvrc' };
  const events = { sessions: [], specialEvents: [typed] };
  apply(events, await read());
  assert.deepEqual(events.specialEvents.filter((e) => e.date === '2027-01-04' && e.start === '13:00'), [typed]);
});

test('the scrape keeps every session when the catalogue or listing fails or is empty', async () => {
  const events = structuredClone(data('events.json'));
  const kept = structuredClone(events);
  const run = async (request) => runProviders(PROVIDERS, {
    sources: { nvrc: WIRED, pages: [], nvrcBooking: [SOURCE] }, events, camps: { camps: [], teen: [] }, venues, exceptions: {}, standingRules: [], previousChecks: {},
    today: new Date('2026-12-31T12:00:00'), todayStr: '2026-12-31', request, fetch: request,
  });
  const blocked = async () => { throw new Error('HTTP 403'); };
  for (const request of [blocked, answering(saved, '[]'), answering('{"classes":[]}'), answering('<html>blocked</html>')]) {
    // Parkgate is read from its own class page, not the listing.
    const checks = (await run(request)).checks.filter((c) => !c.id.startsWith('nvrc-Parkgate'));
    // The listing and each weekly session read from it (Harry Jerome included: not wired here).
    assert.equal(checks.length, events.sessions.length);
    assert.ok(checks.every((c) => c.status === 'error'), checks.find((c) => c.status !== 'error')?.id);
    assert.deepEqual(events, kept);
  }
  const { checks, classPage } = await run(answering(saved));
  assert.ok(checks.every((c) => c.status === 'ok'));
  assert.ok(classPage.seen.some((p) => p.key === 'Ron Andrews|6|08:30' && p.through === '2027-01-16'));
});
