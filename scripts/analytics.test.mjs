// Usage counts (Cloudflare Web Analytics): when the page adds the beacon. The
// page's own block runs in a vm with a stand-in browser, so nothing is loaded
// from Cloudflare.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const { cloudflareAnalyticsToken: TOKEN } = JSON.parse(read('../data/site.json'));
const app = read('../site/app.js');
const block = app.slice(app.indexOf('/* ===== USAGE COUNTS'), app.indexOf('/* ===== END USAGE COUNTS'));

// The scripts the block adds to the page, with `token` filled in as the build does.
function load({ token = TOKEN, href = 'https://vancouverrec.ca/', nav = {}, win = {} } = {}) {
  const added = [];
  const { protocol, hostname } = new URL(href);
  const context = vm.createContext({
    location: { protocol, hostname },
    navigator: nav,
    window: win,
    document: {
      createElement: (tag) => ({ tag, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }),
      body: { appendChild: (el) => added.push(el) },
    },
  });
  vm.runInContext(block.replace('/*__ANALYTICS_TOKEN__*/""', JSON.stringify(token)), context);
  return added;
}

test('the beacon is added once, with the configured token and no single-page tracking', () => {
  const added = load();
  assert.equal(added.length, 1);
  assert.equal(added[0].tag, 'script');
  assert.equal(added[0].src, 'https://static.cloudflareinsights.com/beacon.min.js');
  assert.equal(added[0].defer, true);
  assert.deepEqual(JSON.parse(added[0].attrs['data-cf-beacon']), { token: TOKEN, spa: false });
});

test('no beacon with no token, Do Not Track, Global Privacy Control or a local preview', () => {
  const quiet = [
    { token: '' },
    { nav: { doNotTrack: '1' } },
    { nav: { msDoNotTrack: '1' } },
    { nav: { globalPrivacyControl: true } },
    { win: { doNotTrack: 'yes' } },
    { href: 'http://localhost/' },
    { href: 'http://127.0.0.1:8000/' },
    { href: 'http://[::1]:8000/' },
    { href: 'file:///tmp/index.html' },
  ];
  for (const options of quiet) assert.deepEqual(load(options), [], JSON.stringify(options));
  assert.equal(load({ nav: { doNotTrack: '0' } }).length, 1);
});

test('the token is configured in data/site.json alone', () => {
  assert.match(TOKEN, /^[0-9a-f]{32}$/);
  assert.match(read('../scripts/build.mjs'), /site\.cloudflareAnalyticsToken/);
  for (const source of [app, read('../site/index.html'), read('../scripts/build.mjs')]) assert.ok(!source.includes(TOKEN));
});

test('the privacy note is linked from the footer and names Cloudflare', () => {
  const page = read('../site/index.html');
  assert.match(/<footer[\s\S]*<\/footer>/.exec(page)[0], /href="#privacy"/);
  assert.match(page, /id="privacy"/);
  for (const lang of ['en', 'fa', 'zh']) {
    assert.match(JSON.parse(read(`../site/i18n/${lang}.json`))['privacy.counted'], /Cloudflare Web Analytics/);
  }
  assert.match(app, /'statsOff'\)\.classList\.toggle\('hidden', !!\(ANALYTICS_TOKEN \|\| COUNTER_URL\)\)/);
});
