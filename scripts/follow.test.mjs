// Following (scripts/follow.mjs): a scraper change to a followed activity makes
// one notification, only after opting in, and none after opting out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { getEventsForDate } from './calendar.mjs';
import {
  backgroundCheck, checkFollows, deliver, emptyFollows, followKey, loadFollows, rebase, scheduleIndex, setDigest, setNotify, weekAhead,
} from './follow.mjs';
import { noticeApplies } from './freshness.mjs';
import { PROVIDERS } from './providers/index.mjs';
import { runProviders } from './providers/runtime.mjs';
import { ruleApplies } from './rules.mjs';
import { venueFor } from './venues.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const venues = read('venues').venues;
const TODAY = '2026-12-29'; // a Tuesday
const words = {
  locale: 'en-US', changes: 'Changes', digest: 'Week ahead', more: 'and {n} more',
  kinds: { added: 'Date added', removed: 'No longer listed', cancelled: 'Cancelled', closed: 'Closed', time: 'New time', restored: 'Back on' },
};

const monday = { day: 1, centre: 'John Braithwaite', full: 'John Braithwaite Community Centre', start: '09:30', end: '11:30', label: 'Parent Participation Playtime' };
const events = { sessions: [monday], swimSessions: [], specialEvents: [], specialUrls: {}, gymUrls: {} };
const TITLE = 'John Braithwaite — Parent Participation Playtime';
const KEY = followKey('john-braithwaite', TITLE);

const indexOf = (data, { notices = [], today = TODAY, days = 30 } = {}) => scheduleIndex(today, (ds) => getEventsForDate(new Date(`${ds}T12:00:00`), {
  ...data, standingRules: [], ruleExceptions: {}, register: (e) => e, ruleApplies, notices, noticeApplies,
}), (e) => venueFor(e, venues)?.id, days);

// The real NVRC provider reads a class page listing these Mondays.
async function scrape(data, dates) {
  const rows = dates.map((ds) => { const [y, m, d] = ds.split('-'); return `<li>Mon ${m}/${d}/${y.slice(2)} 09:30 AM - 11:30 AM</li>`; }).join('');
  const next = structuredClone(data);
  await runProviders(PROVIDERS, {
    sources: { nvrc: [{ ...monday, perfectMindClassId: 'class' }], pages: [] },
    events: next, exceptions: {}, standingRules: [], venues, camps: { camps: [], teen: [] },
    today: new Date(`${TODAY}T12:00:00`), todayStr: TODAY, previousChecks: {},
    fetch: async () => ({ text: rows, buffer: Buffer.from(''), contentType: 'text/html' }),
  });
  return next;
}

const follow = (state, index, kind = 'activities', key = KEY, item = { title: TITLE, venue: 'john-braithwaite' }) =>
  rebase({ ...state, [kind]: { ...state[kind], [key]: item } }, index, TODAY);

// A visit: check, then hand what is due to a fake sender.
async function visit(state, index, today = TODAY) {
  const sent = [];
  const result = checkFollows(state, index, { today, data: today });
  await deliver(result.notices, words, (n) => sent.push(n));
  return { ...result, sent };
}

const before = await scrape(events, ['2027-01-04', '2027-01-11', '2027-01-18']);
const after = await scrape(before, ['2027-01-04', '2027-01-18']);

test('a scraper change to a followed activity produces one notification', async () => {
  assert.deepEqual(after.sessions[0].skip, ['2027-01-11']); // the scraper's own change
  const state = setNotify(follow(emptyFollows(), indexOf(before)), true, TODAY);
  const first = await visit(state, indexOf(after));
  assert.equal(first.sent.length, 1);
  assert.equal(first.sent[0].title, 'Changes');
  assert.equal(first.sent[0].body, `Mon, Jan 11 09:30 · ${TITLE}: No longer listed`);
  assert.deepEqual(first.state.news.map((c) => [c.kind, c.date]), [['removed', '2027-01-11']]);
  // The same schedule again, and a reload, say nothing more.
  const again = await visit(loadFollows(JSON.parse(JSON.stringify(first.state))), indexOf(after));
  assert.deepEqual([again.sent, again.changes], [[], []]);
  // The source lists it again.
  const back = await visit(again.state, indexOf(before));
  assert.equal(back.sent.length, 1);
  assert.match(back.sent[0].body, /Jan 11 .*: Back on$/);
  assert.deepEqual(back.state.news.map((c) => c.kind), ['restored']);
});

test('nothing is sent without opting in, and following is not itself news', async () => {
  const state = follow(emptyFollows(), indexOf(before));
  assert.equal(state.notify, false);
  assert.deepEqual((await visit(state, indexOf(before))).changes, []);
  const changed = await visit(state, indexOf(after));
  assert.deepEqual(changed.sent, []);
  assert.equal(changed.state.news.length, 1); // still shown on the page
  // Opting in later does not send what already changed.
  assert.deepEqual((await visit(setNotify(changed.state, true, TODAY), indexOf(after))).sent, []);
});

test('turning notifications off or unfollowing stops them at once', async () => {
  const on = setNotify(follow(emptyFollows(), indexOf(before)), true, TODAY);
  const off = setNotify(setDigest(on, true, TODAY), false, TODAY);
  assert.equal(off.digest, false);
  assert.deepEqual((await visit(off, indexOf(after))).sent, []);

  const unfollowed = rebase({ ...on, activities: {} }, indexOf(before), TODAY);
  assert.deepEqual(unfollowed.seen, {});
  const result = await visit(unfollowed, indexOf(after));
  assert.deepEqual([result.sent, result.changes], [[], []]);
});

test('a followed venue reports cancellations, closures, new times and new activities', async () => {
  const swim = { dates: ['2027-01-05'], centre: 'John Braithwaite', full: monday.full, start: '13:00', end: '14:00', label: 'Swim' };
  const start = { ...events, swimSessions: [swim] };
  const state = setNotify(follow(emptyFollows(), indexOf(start), 'venues', 'john-braithwaite', { name: monday.full }), true, TODAY);

  const cancelled = await visit(state, indexOf({ ...start, swimSessions: [{ ...swim, cancelled: true }] }));
  assert.deepEqual(cancelled.changes.map((c) => c.kind), ['cancelled']);

  const closed = await visit(state, indexOf(start, { notices: [{ type: 'closed', from: '2027-01-04', to: '2027-01-04', match: { centres: ['John Braithwaite'] } }] }));
  assert.deepEqual(closed.changes.map((c) => [c.kind, c.date]), [['closed', '2027-01-04']]);

  const moved = await visit(state, indexOf({ ...start, swimSessions: [{ ...swim, start: '15:00', end: '16:00' }] }));
  assert.deepEqual(moved.changes.map((c) => [c.kind, c.start]), [['time', '15:00']]);

  const art = { date: '2027-01-06', title: 'Art drop-in', venue: monday.full, start: '10:00', end: '11:00' };
  const added = await visit(state, indexOf({ ...start, specialEvents: [art] }));
  assert.deepEqual(added.changes.map((c) => [c.kind, c.title]), [['added', 'Art drop-in']]);

  const gone = await visit(state, indexOf({ ...start, swimSessions: [] }));
  assert.deepEqual(gone.changes.map((c) => [c.kind, c.date]), [['removed', '2027-01-05']]);
  // Several changes still make one notification.
  const both = await visit(state, indexOf({ ...start, swimSessions: [], specialEvents: [art] }));
  assert.equal(both.changes.length, 2);
  assert.equal(both.sent.length, 1);
});

test('a second new time replaces the first in the list', async () => {
  const swim = { dates: ['2027-01-05'], centre: 'John Braithwaite', full: monday.full, start: '13:00', end: '14:00', label: 'Swim' };
  const at = (start, end) => indexOf({ ...events, swimSessions: [{ ...swim, start, end }] });
  const state = follow(emptyFollows(), at('13:00', '14:00'), 'venues', 'john-braithwaite', { name: monday.full });
  const once = await visit(state, at('15:00', '16:00'));
  const twice = await visit(once.state, at('17:00', '18:00'));
  assert.deepEqual(twice.state.news.map((c) => [c.kind, c.start]), [['time', '17:00']]);
});

test('time passing is not a change, and an older cached page changes nothing', async () => {
  const state = setNotify(follow(emptyFollows(), indexOf(events)), true, TODAY);
  // A week on, a Monday has passed and a new one has come into range.
  const later = await visit(state, indexOf(events, { today: '2027-01-05' }), '2027-01-05');
  assert.deepEqual([later.sent, later.changes], [[], []]);
  const stale = await visit(later.state, indexOf(after), TODAY);
  assert.deepEqual([stale.sent, stale.changes, stale.state], [[], [], later.state]);
});

test('a session missing from today is not reported, one cancelled today is', async () => {
  const swim = { dates: [TODAY], centre: 'John Braithwaite', full: monday.full, start: '07:00', end: '08:00', label: 'Swim' };
  const data = { ...events, swimSessions: [swim] };
  const state = setNotify(follow(emptyFollows(), indexOf(data), 'venues', 'john-braithwaite', { name: monday.full }), true, TODAY);
  assert.deepEqual((await visit(state, indexOf(events))).changes, []);
  const cancelled = await visit(state, indexOf({ ...events, swimSessions: [{ ...swim, cancelled: true }] }));
  assert.deepEqual(cancelled.changes.map((c) => c.kind), ['cancelled']);
});

test('the weekly summary is its own opt-in and comes once a week', async () => {
  const state = setNotify(follow(emptyFollows(), indexOf(events)), true, TODAY);
  const nextWeek = '2027-01-03'; // Sunday
  assert.deepEqual((await visit(state, indexOf(events, { today: nextWeek }), nextWeek)).sent, []);
  const weekly = setDigest(state, true, TODAY);
  assert.deepEqual((await visit(weekly, indexOf(events))).sent, []); // not for the week already under way
  const sunday = await visit(weekly, indexOf(events, { today: nextWeek }), nextWeek);
  assert.deepEqual(sunday.sent.map((n) => [n.title, n.body]), [['Week ahead', `Mon, Jan 4 09:30 · ${TITLE}`]]);
  const monday4 = await visit(sunday.state, indexOf(events, { today: '2027-01-04' }), '2027-01-04');
  assert.deepEqual(monday4.sent, []);
  assert.deepEqual(weekAhead(weekly, indexOf(events), TODAY).map((c) => c.date), ['2027-01-04']);
});

test('a damaged stored state is read as following nothing', () => {
  assert.deepEqual(loadFollows('nonsense'), emptyFollows());
  assert.deepEqual(loadFollows({ activities: [], notify: 'yes', news: null }), emptyFollows());
});

test('the service worker sends a change once, and leaves the page to record it', async () => {
  const state = setNotify(follow(emptyFollows(), indexOf(before)), true, TODAY);
  const records = { follows: { state, words } };
  const store = { read: async (name) => records[name] ?? null, write: async (name, value) => { records[name] = value; } };
  const sent = [];
  let fetches = 0;
  const wake = () => backgroundCheck({ store, today: TODAY, send: (n) => sent.push(n), fetchSchedule: async () => { fetches++; return { data: TODAY, ...indexOf(after) }; } });
  await wake();
  await wake();
  assert.equal(sent.length, 1);
  assert.equal(records.follows.state, state);
  // The visit that follows lists the change without sending it again.
  const page = checkFollows(state, indexOf(after), { today: TODAY, data: TODAY, already: records.sent });
  assert.equal(page.changes.length, 1);
  assert.deepEqual(page.notices, []);
  // Opted out: it does not even fetch.
  records.follows = { state: setNotify(state, false, TODAY), words };
  fetches = 0;
  await wake();
  assert.deepEqual([sent.length, fetches], [1, 0]);
});

test('the built service worker handles a periodic sync', async () => {
  const source = ['follow.mjs', '../site/sw.js'].map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n').replace(/^export /gm, '');
  const state = setNotify(follow(emptyFollows(), indexOf(before)), true, TODAY);
  const cache = new Map([['follows.json', JSON.stringify({ state, words })]]);
  const listeners = {}, shown = [];
  vm.runInNewContext(source, {
    self: { addEventListener: (name, fn) => { listeners[name] = fn; }, registration: { showNotification: (title) => shown.push(title) } },
    caches: { open: async () => ({ match: async (k) => (cache.has(k) ? new Response(cache.get(k)) : undefined), put: async (k, r) => cache.set(k, await r.text()) }) },
    fetch: async () => new Response(JSON.stringify({ data: '2099-01-01', ...indexOf(after) })),
    // The worker takes today from the clock: hold it at the fixtures' day.
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [`${TODAY}T12:00:00`])); } static UTC = Date.UTC; static parse = Date.parse; },
    Intl, Response,
  });
  let done;
  listeners.periodicsync({ tag: 'vancouverrec-follows', waitUntil: (p) => { done = p; } });
  await done;
  assert.deepEqual(shown, ['Changes']);
});
