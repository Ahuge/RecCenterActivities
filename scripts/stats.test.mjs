// Usage counts: what the built page sends, with the network call (fetch)
// stubbed. The page script runs in a vm with a stand-in DOM, on a copy of the
// repo that has a made-up GoatCounter name.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { NO_EXTRA_FILTERS } from './filters.mjs';
import { countUrl, filterEvents, trackingRefused } from './stats.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const copies = [];
after(() => { for (const dir of copies) rmSync(dir, { recursive: true, force: true }); });

function build(code) {
  const copy = mkdtempSync(join(tmpdir(), 'stats-'));
  copies.push(copy);
  for (const dir of ['scripts', 'site', 'data', 'package.json']) cpSync(join(root, dir), join(copy, dir), { recursive: true });
  const siteFile = join(copy, 'data', 'site.json');
  writeFileSync(siteFile, `${JSON.stringify({ ...JSON.parse(readFileSync(siteFile, 'utf8')), goatcounter: code }, null, 2)}\n`);
  execFileSync(process.execPath, [join(copy, 'scripts', 'build.mjs')], { stdio: 'ignore' });
  return readFileSync(join(copy, 'dist', 'index.html'), 'utf8');
}
const scriptOf = (html) => [...html.matchAll(/<script>\n([\s\S]*?)\n<\/script>/g)].at(-1)[1];
const html = build('zz-test');
const counting = scriptOf(html);
const off = scriptOf(build(''));

// Monday, January 11, 2027, early morning.
const NOW = new Date(2027, 0, 11, 6).getTime();
const DAY = '2027-01-11';

function loadPage({ script = counting, search = '', nav = {}, href = 'https://example.org/', saved = {} } = {}) {
  const listeners = [], sent = [], byId = new Map(), queried = new Map(), store = new Map(Object.entries(saved));
  const fake = (start = {}) => {
    const attrs = { ...start }, classes = new Set();
    return {
      innerHTML: '', textContent: '', dataset: {}, style: {},
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); return on; } },
      setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null, hasAttribute: (k) => k in attrs, removeAttribute: (k) => { delete attrs[k]; },
      addEventListener() {}, appendChild() {}, remove() {}, click() {}, focus() {}, closest: () => null, contains: () => false, scrollIntoView() {},
      querySelector: () => null, querySelectorAll: () => [],
    };
  };
  // The static chips the tests click.
  const chips = { '[data-age-filter]': ['data-age-filter', ['any', 'senior']], '[data-type-filter]': ['data-type-filter', ['all', 'swim']] };
  const url = new URL(search, href);
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [NOW])); }
    static now() { return NOW; }
  }
  const context = vm.createContext({
    Date: FakeDate, URL, URLSearchParams, Intl, console, Blob, TextEncoder,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    fetch: (address, options) => { sent.push({ address, options }); return Promise.reject(new Error('offline')); },
    location: { href: url.href, search: url.search, hash: '', origin: url.origin, pathname: url.pathname, protocol: url.protocol, hostname: url.hostname },
    history: { replaceState() {} },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    navigator: { userAgent: '', ...nav },
    getComputedStyle: () => ({ fontSize: '16px' }),
    document: {
      documentElement: fake(), activeElement: null, hidden: false, body: fake(), createElement: () => fake(),
      getElementById: (id) => byId.get(id) ?? byId.set(id, fake()).get(id),
      // "Clear filters" moves focus to the first age chip.
      querySelector: () => fake(),
      querySelectorAll: (selector) => {
        const [attr, values] = chips[selector] ?? [null, []];
        return queried.get(selector) ?? queried.set(selector, values.map((v) => fake({ [attr]: v }))).get(selector);
      },
      addEventListener: (type, fn) => { if (type === 'click') listeners.push(fn); },
    },
  });
  context.URL.createObjectURL = () => 'blob:x';
  context.window = Object.assign(context, { innerWidth: 390, addEventListener() {}, matchMedia: () => ({ matches: false }) });
  vm.runInContext(script, context);
  return {
    run: (code) => vm.runInContext(code, context),
    html: (id) => context.document.getElementById(id).innerHTML,
    hidden: (id) => context.document.getElementById(id).classList.contains('hidden'),
    chip: (selector, i) => context.document.querySelectorAll(selector)[i],
    // A click on an element matching `selector`, through the page's own handlers.
    async click(selector, attrs) {
      const el = fake(attrs);
      for (const fn of listeners) await fn({ target: { closest: (s) => (s === selector ? el : null) }, preventDefault() {} });
    },
    sent,
    // The names counted, leaving out the page load.
    events: () => sent.map((s) => new URL(s.address).searchParams).filter((p) => p.get('e')).map((p) => p.get('p')),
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

test('a page load is counted once, with nothing about the visitor or the address', () => {
  const page = loadPage({ search: '?age=senior&day=20270111' });
  assert.equal(page.sent.length, 1);
  const [{ address, options }] = page.sent;
  assert.equal(address, 'https://zz-test.goatcounter.com/count?p=%2F');
  assert.equal(options.credentials, 'omit');
  assert.equal(options.referrerPolicy, 'no-referrer');
});

test('filter changes are counted; repeating or undoing a toggle is not', () => {
  const page = loadPage();
  page.chip('[data-age-filter]', 1).onclick();
  page.chip('[data-age-filter]', 1).onclick();
  page.chip('[data-type-filter]', 1).onclick();
  page.run('extra = { ...extra, free: true, days: [6] }; filtersChanged();');
  page.run('extra = { ...extra, free: false, days: [] }; filtersChanged();');
  page.run('document.getElementById("clearFilters").onclick.call(null)');
  assert.deepEqual(page.events(), ['filter/age/senior', 'filter/type/swim', 'filter/free', 'filter/day/sat', 'filter/clear']);
});

test('filters restored from a link or the last visit are not counted as changes', () => {
  assert.deepEqual(loadPage({ search: '?type=swim' }).events(), []);
  const page = loadPage({ saved: { 'vancouverrec-filters-v1': '?age=senior' } });
  page.run('filtersChanged()');
  assert.deepEqual(page.events(), []);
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
  assert.deepEqual(page.events(), ['save/swim', 'calendar/swim', 'book/swim']);
  for (const { address } of page.sent) assert.doesNotMatch(address, /secret|2027|example/);
});

test('nothing is sent with Do Not Track, from a local preview, or with no GoatCounter name', async () => {
  const quiet = [
    { nav: { doNotTrack: '1' } },
    { nav: { globalPrivacyControl: true } },
    { href: 'http://localhost/' },
    { href: 'http://[::1]:8000/' },
    { href: 'file:///tmp/index.html' },
    { script: off },
  ];
  for (const options of quiet) {
    const page = loadPage(options);
    page.run(FIXTURES);
    page.chip('[data-type-filter]', 1).onclick();
    await page.click('[data-pick-id]', { 'data-pick-id': pickId(page) });
    assert.deepEqual(page.sent, [], JSON.stringify(options.nav ?? options.href ?? 'no code'));
  }
});

test('the privacy note is linked from the footer and says when counting is off', () => {
  assert.match(/<footer[\s\S]*<\/footer>/.exec(html)[0], /href="#privacy"/);
  assert.match(html, /id="privacy"/);
  assert.equal(loadPage().hidden('statsOff'), true);
  assert.equal(loadPage({ script: off }).hidden('statsOff'), false);
});

test('the event names and count address', () => {
  const before = { age: 'any', type: 'all', source: 'all', adult: false, ...NO_EXTRA_FILTERS };
  assert.deepEqual(filterEvents(before, { ...before, adult: true, dropin: true, setting: 'indoor', source: 'nvrc', times: ['morning'] }),
    ['filter/source/nvrc', 'filter/setting/indoor', 'filter/adult', 'filter/dropin', 'filter/time/morning']);
  assert.equal(countUrl('x', 'save/gym', true), 'https://x.goatcounter.com/count?p=save%2Fgym&e=true');
  assert.equal(trackingRefused({ doNotTrack: '0' }, {}), false);
  assert.equal(trackingRefused({}, { doNotTrack: '1' }), true);
});
