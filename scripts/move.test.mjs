// The move to the new name and address: saved picks survive it, and the old
// address sends visitors, bookmarks and installed apps on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { emptyFollows, FOLLOW_CACHE, FOLLOW_KEY, followKey, loadFollows } from './follow.mjs';
import { forwardAddress, HANDOFF, takeSaved } from './move.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const site = JSON.parse(readFileSync(join(root, 'data', 'site.json'), 'utf8'));
const copy = mkdtempSync(join(tmpdir(), 'move-'));
after(() => rmSync(copy, { recursive: true, force: true }));
for (const dir of ['scripts', 'site', 'data', 'package.json']) cpSync(join(root, dir), join(copy, dir), { recursive: true });
execFileSync(process.execPath, [join(copy, 'scripts', 'build.mjs')], { stdio: 'ignore' });
const built = (path) => readFileSync(join(copy, path), 'utf8');
const scripts = (html) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);

const storage = (start = {}) => {
  const map = new Map(Object.entries(start));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)) };
};
const pick = (id) => ({ id, dateStr: '2027-01-05', title: id });
const ids = (s) => JSON.parse(s.getItem('vancouverrec-picks-v1')).map((p) => p.id);
const OLD = { 'ppgt-picks-v1': JSON.stringify([pick('a'), pick('b')]), 'ppgt-lang-v1': 'fa', 'ppgt-text-v1': '150', 'ppgt-filters-v1': '?age=senior', 'ppgt-area-v1': 'west-vancouver', 'ppgt-install-dismissed': '1' };

/* Run the page left at the old address, and say where it goes. */
function visitOld(store, { origin = new URL(site.oldUrl).origin, search = '', hash = '' } = {}) {
  let went = null;
  vm.runInNewContext(scripts(built('dist-redirect/index.html'))[0], {
    URL, localStorage: store, navigator: {}, location: { origin, search, hash, replace: (to) => { went = to; } },
  });
  return went;
}

/* Run the new page's first scripts: the move, then the head's saved settings. */
function openNew(store, hash = '', referrer = site.oldUrl) {
  let cleared = false;
  const move = scripts(built('dist/index.html')).find((s) => s.includes('takeSaved'));
  vm.runInNewContext(move, {
    URL, localStorage: store, document: { referrer }, location: { hash, pathname: '/', search: '' }, history: { replaceState: () => { cleared = true; } },
  });
  return cleared;
}

test('on the same origin the new page takes over picks and settings, keeping the old copy', () => {
  const store = storage(OLD);
  openNew(store);
  assert.deepEqual(ids(store), ['a', 'b']);
  for (const [key, value] of Object.entries(OLD)) {
    assert.equal(store.getItem(key), value);
    assert.equal(store.getItem(key.replace('ppgt-', 'vancouverrec-')), value);
  }
});

test('what was removed or changed after the move does not come back', () => {
  const store = storage(OLD);
  takeSaved(store);
  store.setItem('vancouverrec-picks-v1', JSON.stringify([pick('b')]));
  store.map.delete('vancouverrec-area-v1');
  store.setItem('vancouverrec-lang-v1', 'en');
  // The old site may still be in use until the redirect is published.
  store.setItem('ppgt-picks-v1', JSON.stringify([pick('a'), pick('b'), pick('c')]));
  takeSaved(store);
  assert.deepEqual(ids(store), ['b', 'c']);
  assert.equal(store.getItem('vancouverrec-area-v1'), null);
  assert.equal(store.getItem('vancouverrec-lang-v1'), 'en');
});

test('picks reach a new address on another origin, once, and join the ones there', () => {
  const to = 'https://rec.example.org/';
  const sent = forwardAddress(to, { origin: 'https://alex-hughes.com', search: '?widget=1', hash: '' }, storage(OLD));
  assert.ok(sent.startsWith(`${to}?widget=1${HANDOFF}`));
  const hash = sent.slice(sent.indexOf('#'));
  const store = storage({ 'vancouverrec-picks-v1': JSON.stringify([pick('z')]), 'vancouverrec-lang-v1': 'zh' });
  assert.equal(openNew(store, hash), true);
  assert.deepEqual(ids(store), ['z', 'a', 'b']);
  assert.equal(store.getItem('vancouverrec-lang-v1'), 'zh');
  assert.equal(store.getItem('vancouverrec-text-v1'), '150');
  store.setItem('vancouverrec-picks-v1', '[]');
  openNew(store, hash);
  assert.deepEqual(ids(store), []);
});

test('a handoff in a link from anywhere else is ignored and cleared', () => {
  const hash = `${HANDOFF}${encodeURIComponent(JSON.stringify({ 'picks-v1': JSON.stringify([pick('made-up')]), 'lang-v1': 'fa' }))}`;
  for (const referrer of ['', 'https://elsewhere.example/', 'not a url']) {
    const store = storage();
    assert.equal(openNew(store, hash, referrer), true);
    assert.deepEqual([...store.map], [], referrer);
  }
  // The old address over http sends only its origin.
  const store = storage();
  openNew(store, hash, `http://${new URL(site.oldUrl).host}/`);
  assert.deepEqual(ids(store), ['made-up']);
});

test('a damaged handoff or saved list changes nothing', () => {
  for (const hash of [`${HANDOFF}%`, `${HANDOFF}nonsense`, `${HANDOFF}null`, `${HANDOFF}${encodeURIComponent('{"picks-v1":"{}","lang-v1":5}')}`]) {
    const store = storage();
    takeSaved(store, hash);
    assert.deepEqual([...store.map], [], hash);
  }
  const store = storage({ ...OLD, 'vancouverrec-picks-v1': 'broken' });
  takeSaved(store);
  assert.equal(store.getItem('vancouverrec-picks-v1'), 'broken');
});

test('the old address redirects to the new one, keeping the query and fragment', () => {
  assert.equal(visitOld(storage(OLD)), site.url);
  assert.equal(visitOld(storage(), { search: '?day=20270105&age=senior', hash: '#plan=x' }), `${site.url}?day=20270105&age=senior#plan=x`);
  // Without JavaScript.
  assert.ok(built('dist-redirect/index.html').includes(`<noscript><meta http-equiv="refresh" content="0; url=${site.url}">`));
  assert.equal(built('dist-redirect/404.html'), built('dist-redirect/index.html'));
});

test('an installed app keeps its identity at the old address', () => {
  const manifest = JSON.parse(built('dist-redirect/manifest.webmanifest'));
  const path = new URL(site.oldUrl).pathname;
  assert.deepEqual([manifest.id, manifest.scope, manifest.start_url], [path, path, path]);
  assert.equal(manifest.name, site.name);
  assert.ok(manifest.icons.every((icon) => readFileSync(join(copy, 'dist-redirect', icon.src)).length));
  new vm.Script(built('dist-redirect/sw.js'));
});

const FOLLOWS = {
  ...emptyFollows(), notify: true,
  activities: { [followKey('delbrook', 'Swim')]: { title: 'Swim', venue: 'delbrook' } },
  venues: { parkgate: { name: 'Parkgate' } },
};

test('a follow survives the move, on the same origin and another', () => {
  const old = { 'ppgt-follows-v1': JSON.stringify(FOLLOWS) };
  const same = storage(old);
  openNew(same);
  assert.deepEqual(loadFollows(JSON.parse(same.getItem(FOLLOW_KEY))), FOLLOWS);
  const sent = forwardAddress('https://rec.example.org/', { origin: 'https://alex-hughes.com', search: '', hash: '' }, storage(old));
  const other = storage();
  openNew(other, sent.slice(sent.indexOf('#')));
  assert.deepEqual(loadFollows(JSON.parse(other.getItem(FOLLOW_KEY))), FOLLOWS);
});

/* The browser's cache storage and periodic sync, as far as the move uses them. */
function browser(start, tags) {
  const stores = new Map(Object.entries(start).map(([name, files]) => [name, new Map(Object.entries(files))]));
  const registered = new Set(tags);
  return {
    stores, registered,
    caches: {
      has: async (name) => stores.has(name),
      keys: async () => [...stores.keys()],
      delete: async (name) => stores.delete(name),
      open: async (name) => {
        const files = stores.get(name) ?? stores.set(name, new Map()).get(name);
        return { match: async (k) => files.get(k), put: async (k, v) => files.set(k, v) };
      },
    },
    periodicSync: { getTags: async () => [...registered], register: async (t) => registered.add(t), unregister: async (t) => registered.delete(t) },
  };
}

test('the new worker takes over the followed records and the background check', async () => {
  const b = browser({ 'ppgt-follows': { 'follows.json': 'old', 'sent.json': 'sent' }, 'gym-times-v1': {}, 'another-page': {} }, ['ppgt-follows']);
  // The page may have written here before the worker took over.
  b.stores.set(FOLLOW_CACHE, new Map([['follows.json', 'newer']]));
  const listeners = {};
  vm.runInNewContext(built('dist/sw.js'), {
    self: { addEventListener: (name, fn) => { listeners[name] = fn; }, clients: { claim() {} }, registration: { periodicSync: b.periodicSync } },
    caches: b.caches,
  });
  let done;
  listeners.activate({ waitUntil: (p) => { done = p; } });
  await done;
  assert.deepEqual([...b.stores.keys()].sort(), ['another-page', FOLLOW_CACHE]);
  assert.deepEqual(Object.fromEntries(b.stores.get(FOLLOW_CACHE)), { 'follows.json': 'newer', 'sent.json': 'sent' });
  assert.deepEqual([...b.registered], [FOLLOW_CACHE]);
});

const DOMAIN = 'https://vancouverrec.ca/';

test('the redirect build can send both old addresses to the domain, with what is saved now', () => {
  assert.equal(site.domain, DOMAIN);
  // What the operator does at the switch: set `url` to the domain and build.
  const moved = mkdtempSync(join(copy, 'switched-'));
  for (const dir of ['scripts', 'site', 'data', 'package.json']) cpSync(join(copy, dir), join(moved, dir), { recursive: true });
  writeFileSync(join(moved, 'data', 'site.json'), `${JSON.stringify({ ...site, url: DOMAIN }, null, 2)}\n`);
  execFileSync(process.execPath, [join(moved, 'scripts', 'build.mjs')], { stdio: 'ignore' });
  const pages = [readFileSync(join(moved, 'dist-redirect', 'index.html'), 'utf8'), built('dist/moved.html')];
  for (const page of pages) {
    // Saved under the earlier name, then changed on the site under the new one.
    const old = storage(OLD);
    takeSaved(old);
    old.setItem('vancouverrec-picks-v1', JSON.stringify([pick('b'), pick('c')]));
    old.map.delete('vancouverrec-area-v1');
    let went = null;
    vm.runInNewContext(scripts(page)[0], {
      URL, localStorage: old, navigator: {}, location: { origin: 'https://alex-hughes.com', search: '?age=early', hash: '', replace: (to) => { went = to; } },
    });
    assert.ok(went.startsWith(`${DOMAIN}?age=early${HANDOFF}`), went);
    const there = storage();
    openNew(there, went.slice(went.indexOf('#')), 'https://alex-hughes.com/');
    assert.deepEqual(ids(there), ['b', 'c']);
    assert.equal(there.getItem('vancouverrec-lang-v1'), 'fa');
    assert.equal(there.getItem('vancouverrec-area-v1'), null);
  }
});

test('the domain is the canonical address, with no CNAME before it is bought', () => {
  assert.ok(built('dist/index.html').includes(`<link rel="canonical" href="${DOMAIN}" />`));
  assert.ok(!existsSync(join(copy, 'dist', 'CNAME')));
});

/* The built worker's answer to a visit, given what the network returns. */
async function visit({ origin = 'https://alex-hughes.com', page, domainName }) {
  const listeners = {}, put = [];
  vm.runInNewContext(built('dist/sw.js'), {
    URL,
    self: { addEventListener: (name, fn) => { listeners[name] = fn; }, location: { origin } },
    caches: { open: async () => ({ match: async (k) => (k === './moved.html' ? 'moved page' : undefined), put: async (k) => put.push(k) }) },
    fetch: async (request) => {
      if (typeof request !== 'string') return page;
      if (!domainName) throw new Error('no such domain');
      return { json: async () => ({ name: domainName }) };
    },
  });
  let answer;
  listeners.fetch({ request: { method: 'GET', mode: 'navigate', url: `${origin}/RecCenterActivities/` }, respondWith: (p) => { answer = p; } });
  return { answer: await answer, put };
}

test('the worker hands over once its address redirects to the live domain', async () => {
  const redirect = { type: 'opaqueredirect', ok: false };
  const gone = await visit({ page: redirect, domainName: 'VancouverRec' });
  assert.equal(gone.answer, 'moved page');
  assert.deepEqual(gone.put, []);
  // Not bought, someone else's, or a redirect on the domain itself: left alone.
  for (const given of [{}, { domainName: 'Another site' }, { domainName: 'VancouverRec', origin: new URL(DOMAIN).origin }]) {
    assert.equal((await visit({ page: redirect, ...given })).answer, redirect);
  }
});

test('a changed handover page changes the worker, so installed ones fetch it again', () => {
  const changed = mkdtempSync(join(copy, 'changed-'));
  for (const dir of ['scripts', 'site', 'data', 'package.json']) cpSync(join(copy, dir), join(changed, dir), { recursive: true });
  const move = join(changed, 'scripts', 'move.mjs');
  writeFileSync(move, readFileSync(move, 'utf8').replace("'follows-v1'];", "'follows-v1', 'another-v1'];"));
  execFileSync(process.execPath, [join(changed, 'scripts', 'build.mjs')], { stdio: 'ignore' });
  assert.notEqual(readFileSync(join(changed, 'dist', 'sw.js'), 'utf8'), built('dist/sw.js'));
});
