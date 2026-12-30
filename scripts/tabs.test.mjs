// The tabs: which one an address opens, and the built page following links,
// Back and a shared plan.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { TABS, tabFor } from './tabs.mjs';

test('a plain visit opens today, a shared day the calendar', () => {
  assert.equal(tabFor('', ''), 'today');
  assert.equal(tabFor('?age=senior&lang=fa', ''), 'today');
  assert.equal(tabFor('?day=20261230', ''), 'calendar');
  assert.equal(tabFor('?day=20261230', '#today'), 'today');
});

test('every tab has a name, and old section links open the tab that holds the section', () => {
  for (const tab of TABS) assert.equal(tabFor('', `#${tab}`), tab);
  const old = { holidays: 'camps', following: 'my-plan', fees: 'info', venues: 'info', 'venue-delbrook': 'info', sources: 'info', privacy: 'info', dayList: 'calendar', 'plan=abc': 'my-plan' };
  for (const [hash, tab] of Object.entries(old)) assert.equal(tabFor('', `#${hash}`), tab, hash);
  assert.equal(tabFor('', '#main'), null);
});

let script;
before(() => {
  execFileSync(process.execPath, [fileURLToPath(new URL('build.mjs', import.meta.url))]);
  script = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8').split('<script>\n').at(-1).split('</script>')[0];
});

/* The built page on a stand-in DOM, with a browser history: `follow` is a link
   or the address bar, `back` the Back button, `click` a press on a tab. */
function open(start = '', saved = {}) {
  const element = () => {
    const attrs = {}, classes = new Set();
    return {
      innerHTML: '', textContent: '', dataset: {}, style: {}, attrs,
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); } },
      setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null, hasAttribute: (k) => k in attrs, removeAttribute: (k) => { delete attrs[k]; },
      addEventListener() {}, appendChild() {}, focus() {}, closest: () => null, contains: () => false, scrollIntoView() {},
      querySelector: () => null, querySelectorAll: () => [],
    };
  };
  const byId = new Map(), listeners = { hashchange: [], popstate: [] }, store = new Map(Object.entries(saved));
  const location = {};
  const go = (address) => {
    const url = new URL(address, location.href ?? 'https://example.org/');
    Object.assign(location, { href: url.href, search: url.search, hash: url.hash, origin: url.origin, pathname: url.pathname, protocol: 'file:' });
  };
  go(`https://example.org/${start}`);
  const stack = [location.href];
  const root = element();
  const context = vm.createContext({
    URL, URLSearchParams, Intl, console, location,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    history: {
      pushState: (_s, _t, address) => { go(address); stack.push(location.href); },
      replaceState: (_s, _t, address) => { go(address); stack[stack.length - 1] = location.href; },
    },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    navigator: { userAgent: '' },
    getComputedStyle: () => ({ fontSize: '16px' }),
    document: {
      documentElement: root, activeElement: null, hidden: false,
      getElementById: (id) => byId.get(id) ?? byId.set(id, element()).get(id),
      querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
    },
  });
  context.window = Object.assign(context, { innerWidth: 390, scrollTo() {}, matchMedia: () => ({ matches: false }), addEventListener: (type, fn) => { listeners[type]?.push(fn); } });
  vm.runInContext(script, context);
  const fire = (type) => { for (const fn of listeners[type]) fn(); };
  const changed = () => { fire('popstate'); fire('hashchange'); };
  const el = (id) => context.document.getElementById(id);
  return {
    el, root, store, location, context,
    follow: (hash) => { go(hash); stack.push(location.href); changed(); },
    // As Chrome does: no hashchange when the query differs as well.
    back: () => {
      const { search } = location;
      stack.pop(); go(stack.at(-1));
      fire('popstate');
      if (location.search === search) fire('hashchange');
    },
    click: (tab) => el(`tab-${tab}`).onclick(),
    // Exactly one panel shows, and its tab is the selected one.
    shown: () => {
      const visible = TABS.filter((t) => !el(`panel-${t}`).classList.contains('hidden'));
      assert.equal(visible.length, 1, visible.join());
      assert.deepEqual(TABS.filter((t) => el(`tab-${t}`).attrs['aria-selected'] === 'true'), visible);
      return visible[0];
    },
  };
}

test('an old section link opens its tab, and Back returns to the one before', () => {
  const page = open();
  assert.equal(page.shown(), 'today');
  page.follow('#holidays');
  assert.equal(page.shown(), 'camps');
  page.follow('#venue-delbrook');
  assert.equal(page.shown(), 'info');
  page.back();
  assert.equal(page.shown(), 'camps');
  page.back();
  assert.equal(page.shown(), 'today');
});

test('pressing a tab gives it an address that Back leaves', () => {
  const page = open('?age=senior');
  page.click('signups');
  assert.equal(page.shown(), 'signups');
  assert.equal(page.location.hash, '#signups');
  page.click('calendar');
  page.back();
  assert.equal(page.shown(), 'signups');
  assert.equal(open('#signups').shown(), 'signups');
});

test('Back does not bring old filters back into the address', () => {
  const page = open('?age=early');
  page.click('calendar');
  vm.runInContext("setFilter('age', ['teen'])", page.context);
  page.back();
  assert.equal(page.shown(), 'today');
  assert.equal(page.location.search, '?age=teen');
});

test('a #plan= link opens Your plan with the shared activities', () => {
  const later = `family-event-2099-01-05-nothing-10:00`;
  for (const page of [open(`#plan=${later}`), open()]) {
    if (!page.location.hash) page.follow(`#plan=${later}`);
    assert.equal(page.shown(), 'my-plan');
    assert.match(page.el('sharedPlan').innerHTML, /Shared with you/);
  }
});

test('a saved "larger" or "largest" text size loads as Large and is saved back', () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const firstPaint = [...html.matchAll(/<script>(.*?)<\/script>/g)].map((m) => m[1]).find((s) => s.includes('vancouverrec-text-v1'));
  for (const old of ['larger', 'largest', 'large']) {
    // Before first paint...
    const attrs = {};
    vm.runInNewContext(firstPaint, {
      localStorage: { getItem: () => old },
      document: { documentElement: { hasAttribute: () => false, setAttribute: (k, v) => { attrs[k] = v; } } },
    });
    assert.equal(attrs['data-text-size'], 'large', old);
    // ...and in the page script, which also writes it back.
    const page = open('', { 'vancouverrec-text-v1': old });
    assert.equal(page.store.get('vancouverrec-text-v1'), 'large', old);
    // ("large" itself is applied by the first-paint script alone.)
    if (old !== 'large') assert.equal(page.root.attrs['data-text-size'], 'large', old);
  }
});
