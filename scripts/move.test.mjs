// The move to the new name and address: saved picks survive it, and the old
// address sends visitors, bookmarks and installed apps on.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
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
const ids = (s) => JSON.parse(s.getItem('localrec-picks-v1')).map((p) => p.id);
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
    assert.equal(store.getItem(key.replace('ppgt-', 'localrec-')), value);
  }
});

test('what was removed or changed after the move does not come back', () => {
  const store = storage(OLD);
  takeSaved(store);
  store.setItem('localrec-picks-v1', JSON.stringify([pick('b')]));
  store.map.delete('localrec-area-v1');
  store.setItem('localrec-lang-v1', 'en');
  // The old site may still be in use until the redirect is published.
  store.setItem('ppgt-picks-v1', JSON.stringify([pick('a'), pick('b'), pick('c')]));
  takeSaved(store);
  assert.deepEqual(ids(store), ['b', 'c']);
  assert.equal(store.getItem('localrec-area-v1'), null);
  assert.equal(store.getItem('localrec-lang-v1'), 'en');
});

test('picks reach a new address on another origin, once, and join the ones there', () => {
  const to = 'https://rec.example.org/';
  const sent = forwardAddress(to, { origin: 'https://alex-hughes.com', search: '?widget=1', hash: '' }, storage(OLD));
  assert.ok(sent.startsWith(`${to}?widget=1${HANDOFF}`));
  const hash = sent.slice(sent.indexOf('#'));
  const store = storage({ 'localrec-picks-v1': JSON.stringify([pick('z')]), 'localrec-lang-v1': 'zh' });
  assert.equal(openNew(store, hash), true);
  assert.deepEqual(ids(store), ['z', 'a', 'b']);
  assert.equal(store.getItem('localrec-lang-v1'), 'zh');
  assert.equal(store.getItem('localrec-text-v1'), '150');
  store.setItem('localrec-picks-v1', '[]');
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
  const store = storage({ ...OLD, 'localrec-picks-v1': 'broken' });
  takeSaved(store);
  assert.equal(store.getItem('localrec-picks-v1'), 'broken');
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
