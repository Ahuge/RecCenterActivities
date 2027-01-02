// Event counts: what the built page sends, with the analytics call
// (navigator.sendBeacon) stubbed, and what the Worker keeps of it. The page
// script runs in a vm with a stand-in DOM, on a copy of the repo that has a
// made-up counter address.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { AREA_IDS, COUNTED, MAX_NAMES, MAX_WRITES, SOURCES } from '../worker/count.mjs';
import worker from '../worker/report.mjs';
import { NO_EXTRA_FILTERS } from './filters.mjs';
import { PROVIDERS, providerFilters } from './providers/index.mjs';
import { filterEvents } from './stats.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const ENDPOINT = 'https://counter.example/count';
const copies = [];
after(() => { for (const dir of copies) rmSync(dir, { recursive: true, force: true }); });

function build(usageCounter) {
  const copy = mkdtempSync(join(tmpdir(), 'count-'));
  copies.push(copy);
  for (const dir of ['scripts', 'site', 'data', 'package.json']) cpSync(join(root, dir), join(copy, dir), { recursive: true });
  const siteFile = join(copy, 'data', 'site.json');
  writeFileSync(siteFile, `${JSON.stringify({ ...JSON.parse(readFileSync(siteFile, 'utf8')), usageCounter }, null, 2)}\n`);
  execFileSync(process.execPath, [join(copy, 'scripts', 'build.mjs')], { stdio: 'ignore' });
  const html = readFileSync(join(copy, 'dist', 'index.html'), 'utf8');
  return [...html.matchAll(/<script>\n([\s\S]*?)\n<\/script>/g)].at(-1)[1];
}
const counting = build(ENDPOINT);
const off = build('');

// Monday, January 11, 2027, early morning.
const NOW = new Date(2027, 0, 11, 6).getTime();
const DAY = '2027-01-11';

function loadPage({ script = counting, search = '', nav = {}, href = 'https://example.org/', saved = {} } = {}) {
  const clicks = [], hidden = [], sent = [], byId = new Map(), store = new Map(Object.entries(saved));
  const fake = (start = {}) => {
    const attrs = { ...start }, classes = new Set();
    return {
      innerHTML: '', textContent: '', dataset: {}, style: {},
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); return on; } },
      setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null, hasAttribute: (k) => k in attrs, removeAttribute: (k) => { delete attrs[k]; },
      addEventListener() {}, appendChild() {}, remove() {}, click() {}, focus() {}, closest: () => null, contains: () => false, scrollIntoView() {},
      querySelector: () => fake(), querySelectorAll: () => [],
    };
  };
  const url = new URL(search, href);
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [NOW])); }
    static now() { return NOW; }
  }
  const context = vm.createContext({
    Date: FakeDate, URL, URLSearchParams, Intl, console, Blob, TextEncoder,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    location: { href: url.href, search: url.search, hash: '', origin: url.origin, pathname: url.pathname, protocol: url.protocol, hostname: url.hostname },
    history: { replaceState() {}, pushState() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    // The stubbed analytics call.
    navigator: { userAgent: '', sendBeacon: (address, body) => { sent.push({ address, body }); return true; }, ...nav },
    getComputedStyle: () => ({ fontSize: '16px' }),
    document: {
      documentElement: fake(), activeElement: null, visibilityState: 'visible', hidden: false, body: fake(), createElement: () => fake(),
      getElementById: (id) => byId.get(id) ?? byId.set(id, fake()).get(id),
      querySelector: () => fake(),
      querySelectorAll: () => [],
      addEventListener: (type, fn) => { if (type === 'click') clicks.push(fn); if (type === 'visibilitychange') hidden.push(fn); },
    },
  });
  context.URL.createObjectURL = () => 'blob:x';
  context.window = Object.assign(context, { innerWidth: 390, addEventListener() {}, matchMedia: () => ({ matches: false }) });
  vm.runInContext(script, context);
  return {
    run: (code) => vm.runInContext(code, context),
    html: (id) => context.document.getElementById(id).innerHTML,
    // A click on an element matching `selector`, through the page's own handlers.
    async click(selector, attrs) {
      const el = fake(attrs);
      for (const fn of clicks) await fn({ target: { closest: (s) => (s === selector ? el : null) }, preventDefault() {} });
    },
    // The visitor leaves: what has been queued is sent.
    hide() {
      context.document.visibilityState = 'hidden';
      for (const fn of hidden) fn();
    },
    sent,
    events: () => sent.flatMap((s) => JSON.parse(s.body)),
  };
}

const FIXTURES = `
  for (const list of [SESSIONS, SWIM_SESSIONS, SPECIAL_EVENTS, STANDING_RULES, CAMPS.camps, CAMPS.teen, HIGHLIGHTS.holidays, HIGHLIGHTS.signups]) list.length = 0;
  SPECIAL_EVENTS.push({ title: 'zz-secret-title', kind: 'Pool swim', date: '${DAY}', start: '10:00', end: '11:00', venue: 'zz-secret-venue', source: 'nvrc', ages: { min: 0, max: null } });
  JOIN_DATA.match.unshift({ title: 'zz-secret-title', offer: 'zz' });
  JOIN_DATA.offers.zz = { price: 'Free', type: 'registration', booking: { label: 'Book', url: 'https://example.org/book' }, source: 'https://example.org/' };
  selectedDateStr = '${DAY}'; calCursor = { y: 2027, m: 0 };
  render();
`;
const pickId = (page) => /data-pick-id="([^"]+)"/.exec(page.html('dayDetail'))[1];

test('a visit is sent once, as the page is hidden', () => {
  const page = loadPage({ search: '?age=senior&day=20270111' });
  assert.deepEqual(page.sent, []);
  page.hide();
  page.hide();
  assert.equal(page.sent.length, 1);
  assert.equal(page.sent[0].address, ENDPOINT);
  // A filter restored from the link is not a change.
  assert.deepEqual(page.events(), ['view/page', 'lang/en']);
});

test('filter changes and tabs are counted; removing a choice is not', () => {
  const page = loadPage({ saved: { 'vancouverrec-filters-v1': '?age=adult' } });
  page.run(`setFilter('age', ['adult', 'senior']); setFilter('type', ['swim']); setFilter('cost', ['free']); setFilter('days', ['6']); setFilter('area', ['west-vancouver']);`);
  page.run(`setFilter('age', []); setFilter('cost', []);`);
  page.run('document.getElementById("clearFilters").onclick()');
  page.run('chooseTab("camps")');
  page.hide();
  assert.deepEqual(page.events().slice(2), ['filter/age/senior', 'filter/type/swim', 'filter/free', 'filter/day/sat', 'filter/area/west-vancouver', 'filter/clear', 'tab/camps']);
  assert.ok(page.events().every((name) => COUNTED.has(name)));
});

test('saving, adding to a calendar and booking count the activity type alone', async () => {
  const page = loadPage();
  page.run(FIXTURES);
  assert.match(page.html('dayDetail'), /class="card-btn card-primary" href="https:\/\/example.org\/book"[^>]* data-book="swim"/);
  assert.match(page.html('dayDetail'), /<a href="https:\/\/example.org\/book"[^>]* data-book="swim"/);
  const id = pickId(page);
  await page.click('[data-pick-id]', { 'data-pick-id': id });
  await page.click('[data-ics-id]', { 'data-ics-id': id });
  await page.click('[data-book]', { 'data-book': 'swim' });
  // Unsaving is not counted.
  await page.click('[data-pick-id]', { 'data-pick-id': id });
  page.hide();
  assert.deepEqual(page.events().slice(2), ['save/swim', 'calendar/swim', 'book/swim']);
  assert.doesNotMatch(page.sent[0].body, /secret|2027|example/);
});

test('nothing is sent with Do Not Track, from a local preview, or with no counter address', async () => {
  const quiet = [
    { nav: { doNotTrack: '1' } },
    { nav: { globalPrivacyControl: true } },
    { href: 'http://localhost/' },
    { href: 'file:///tmp/index.html' },
    { script: off },
  ];
  for (const options of quiet) {
    const page = loadPage(options);
    page.run(FIXTURES);
    page.run(`setFilter('type', ['swim'])`);
    await page.click('[data-pick-id]', { 'data-pick-id': pickId(page) });
    page.hide();
    assert.deepEqual(page.sent, [], JSON.stringify(options.nav ?? options.href ?? 'no address'));
  }
});

test('a counter that cannot be reached does not disturb the page', () => {
  const page = loadPage({ nav: { sendBeacon: () => { throw new Error('blocked'); } } });
  assert.doesNotThrow(() => page.hide());
});

test('each value newly chosen is one name', () => {
  const none = { age: [], type: [], source: [], area: [], adult: false, ...NO_EXTRA_FILTERS };
  assert.deepEqual(filterEvents(none, { ...none, source: ['nvrc'], times: ['evening'], setting: ['indoor'], adult: true, dropin: true }),
    ['filter/source/nvrc', 'filter/setting/indoor', 'filter/time/evening', 'filter/adult', 'filter/dropin']);
});

test('the Worker knows every provider chip and area', () => {
  const { areas } = JSON.parse(readFileSync(join(root, 'data', 'site.json'), 'utf8'));
  assert.deepEqual(AREA_IDS, areas.map((a) => a.id));
  assert.deepEqual([...SOURCES].sort(), providerFilters(PROVIDERS).map((p) => p.id).sort(), 'SOURCES in worker/count.mjs');
});

const ORIGIN = 'https://vancouverrec.ca';
function fakeEnv(extra = {}) {
  const kv = new Map(), puts = [];
  return {
    kv, puts,
    ALLOWED_ORIGINS: ORIGIN,
    COUNTS_KEY: 'zz-key',
    ANALYTICS: {
      get: async (key) => (kv.has(key) ? JSON.parse(kv.get(key)) : null),
      put: async (key, value, options) => { kv.set(key, value); puts.push({ key, value, options }); },
    },
    ...extra,
  };
}
const post = (env, body, origin = ORIGIN) => worker.fetch(new Request('https://counter.example/count', {
  method: 'POST',
  headers: { Origin: origin, 'User-Agent': 'zz-agent', 'CF-Connecting-IP': '203.0.113.9' },
  body: typeof body === 'string' ? body : JSON.stringify(body),
}), env);
const read = (env, key) => worker.fetch(new Request('https://counter.example/counts', { headers: key ? { Authorization: `Bearer ${key}` } : {} }), env);

test('the Worker keeps daily totals of known names and nothing about the sender', async () => {
  const env = fakeEnv();
  assert.equal((await post(env, ['view/page', 'save/swim', 'zz-typed-words'])).status, 204);
  await post(env, ['view/page']);
  assert.equal(env.kv.size, 1);
  const [[key, value]] = env.kv;
  assert.match(key, /^vancouverrec:\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(JSON.parse(value), { writes: 2, counts: { 'view/page': 2, 'save/swim': 1 } });
  assert.doesNotMatch(value, /zz|203\.0|agent/);
});

test('the Worker writes nothing for another origin, bad input or past its daily limit', async () => {
  const env = fakeEnv();
  assert.equal((await post(env, ['view/page'], 'https://elsewhere.example')).status, 403);
  for (const body of ['not json', '{"a":1}', '["zz"]', JSON.stringify(Array(500).fill('view/page'))]) assert.equal((await post(env, body)).status, 204);
  assert.equal(env.puts.length, 0);
  await post(env, Array(MAX_NAMES + 10).fill('view/page'));
  const [[key, value]] = env.kv;
  assert.equal(JSON.parse(value).counts['view/page'], MAX_NAMES);
  env.kv.set(key, JSON.stringify({ writes: MAX_WRITES, counts: {} }));
  await post(env, ['view/page']);
  assert.equal(env.puts.length, 1);
});

test('without its namespace, or when it fails, the counter still answers', async () => {
  assert.equal((await post(fakeEnv({ ANALYTICS: undefined }), ['view/page'])).status, 204);
  const broken = { get: async () => { throw new Error('down'); } };
  assert.equal((await post(fakeEnv({ ANALYTICS: broken }), ['view/page'])).status, 204);
});

test('the totals are read only with the key', async () => {
  const env = fakeEnv();
  await post(env, ['view/page', 'tab/camps']);
  for (const key of [undefined, 'wrong']) assert.equal((await read(env, key)).status, 404);
  assert.equal((await read(fakeEnv({ COUNTS_KEY: undefined }), 'undefined')).status, 404);
  const res = await read(env, 'zz-key');
  assert.equal(res.status, 200);
  const { total, days } = await res.json();
  assert.deepEqual(total, { 'view/page': 1, 'tab/camps': 1 });
  assert.equal(Object.keys(days).length, 1);
});

test('the privacy note says what is counted only while it is', () => {
  for (const [script, counted] of [[counting, true], [off, false]]) {
    const page = loadPage({ script });
    const isHidden = (id) => page.run(`document.getElementById('${id}').classList.contains('hidden')`);
    assert.equal(isHidden('eventsCounted'), !counted);
    assert.equal(isHidden('eventsNotCounted'), counted);
  }
});
