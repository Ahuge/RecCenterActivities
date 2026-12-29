// Tests for the polite fetcher: robots.txt, Crawl-delay, Retry-After and
// redirects, all against fake hosts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFetcher, USER_AGENT } from './lib/utils.mjs';
import { isDisallowed, parseRobots } from './lib/robots.mjs';

// routes maps a URL to a list of [status, body, headers] replies (the last
// one repeats); anything else, including an unlisted robots.txt, is a 404.
function fakeWeb(routes, clock = Date.now) {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, at: clock(), agent: options.headers['user-agent'] });
    const replies = routes[url] ?? [[404]];
    const [status, body = '', headers = {}] = replies.length > 1 ? replies.shift() : replies[0];
    return new Response(body, { status, headers });
  };
  return { fetch, calls, urls: () => calls.map((c) => c.url) };
}

// A clock that only moves when the fetcher sleeps.
function fakeClock() {
  let t = Date.parse('2026-12-29T15:00:00Z');
  const sleeps = [];
  return { now: () => t, sleeps, sleep: async (ms) => { sleeps.push(ms); t += ms; } };
}

function fetcherFor(routes) {
  const clock = fakeClock();
  const web = fakeWeb(routes, clock.now);
  const logs = [];
  const fetchText = createFetcher({ fetch: web.fetch, sleep: clock.sleep, now: clock.now, log: (m) => logs.push(m) });
  return { fetchText, web, clock, logs };
}

test('requests to a host are spaced by its crawl delay; another host is not slowed', async () => {
  const web = fakeWeb({
    'https://slow.test/robots.txt': [[200, 'User-agent: *\nCrawl-delay: 0.1\n']],
    'https://slow.test/a': [[200, 'a']],
    'https://slow.test/b': [[200, 'b']],
    'https://fast.test/a': [[200, 'a']],
    'https://fast.test/b': [[200, 'b']],
  });
  const fetchText = createFetcher({ fetch: web.fetch, log: () => {} });
  const done = [];
  const paths = ['https://slow.test/a', 'https://slow.test/b', 'https://fast.test/a', 'https://fast.test/b'];
  await Promise.all(paths.map(async (u) => { await fetchText(u); done.push(u); }));
  const slow = web.calls.filter((c) => c.url.startsWith('https://slow.test/'));
  assert.equal(slow.length, 3);
  for (let i = 1; i < slow.length; i++) {
    // A few ms of slack: timers and Date.now() round differently.
    assert.ok(slow[i].at - slow[i - 1].at >= 95, `gap ${slow[i].at - slow[i - 1].at}ms`);
  }
  assert.deepEqual(done.slice(0, 2).sort(), ['https://fast.test/a', 'https://fast.test/b']);
});

test('robots.txt is read once per host and every request names the site', async () => {
  const { fetchText, web } = fetcherFor({ 'https://a.test/x': [[200, 'x']] });
  await Promise.all([fetchText('https://a.test/x'), fetchText('https://a.test/x'), fetchText('https://a.test/x')]);
  assert.equal(web.urls().filter((u) => u.endsWith('/robots.txt')).length, 1);
  assert.ok(web.calls.every((c) => c.agent === USER_AGENT));
  assert.match(USER_AGENT, /^ParentParticipationGymTimes\/\S+ \(\+https:\/\/github\.com\/[^@]+\)$/);
});

test('Disallow does not stop a fetch and is logged once per host', async () => {
  const { fetchText, logs } = fetcherFor({
    'https://no.test/robots.txt': [[200, 'User-agent: *\nDisallow: /\n']],
    'https://no.test/a': [[200, 'a']],
    'https://no.test/b': [[200, 'b']],
  });
  const out = await Promise.all([fetchText('https://no.test/a'), fetchText('https://no.test/b')]);
  assert.deepEqual(out.map((o) => o.text), ['a', 'b']);
  assert.equal(logs.length, 1);
  assert.match(logs[0], /known, accepted restriction/);
});

for (const status of [429, 503]) {
  test(`Retry-After on ${status} is waited out before the retry`, async () => {
    const { fetchText, web } = fetcherFor({ 'https://a.test/x': [[status, '', { 'retry-after': '30' }], [200, 'ok']] });
    assert.equal((await fetchText('https://a.test/x')).text, 'ok');
    const [first, second] = web.calls.filter((c) => c.url === 'https://a.test/x');
    assert.equal(second.at - first.at, 30_000);
  });
}

test('Retry-After may be an HTTP date', async () => {
  const { fetchText, web } = fetcherFor({
    'https://a.test/x': [[429, '', { 'retry-after': 'Tue, 29 Dec 2026 15:00:20 GMT' }], [200, 'ok']],
  });
  await fetchText('https://a.test/x');
  assert.equal(web.calls.at(-1).at, Date.parse('2026-12-29T15:00:20Z'));
});

test('Retry-After does not add attempts to the retry budget', async () => {
  const { fetchText, web } = fetcherFor({ 'https://a.test/x': [[429, '', { 'retry-after': '5' }]] });
  await assert.rejects(() => fetchText('https://a.test/x'), /HTTP 429/);
  assert.equal(web.urls().filter((u) => u === 'https://a.test/x').length, 3);
});

test('a Retry-After too long to wait ends requests to that host only', async () => {
  const { fetchText, web, clock } = fetcherFor({
    'https://a.test/x': [[429, '', { 'retry-after': '3600' }]],
    'https://b.test/x': [[200, 'b']],
  });
  await assert.rejects(() => fetchText('https://a.test/x'), /Retry-After/);
  await assert.rejects(() => fetchText('https://a.test/y'), /Retry-After/);
  assert.equal((await fetchText('https://b.test/x')).text, 'b');
  assert.equal(web.urls().filter((u) => u.startsWith('https://a.test/') && !u.endsWith('robots.txt')).length, 1);
  assert.ok(clock.sleeps.every((ms) => ms <= 2000));
});

test('a long Retry-After still refuses the host once less than 60s of it is left', async () => {
  const { fetchText, web, clock } = fetcherFor({ 'https://a.test/x': [[429, '', { 'retry-after': '90' }]] });
  await assert.rejects(() => fetchText('https://a.test/x'), /Retry-After/);
  await clock.sleep(45_000);
  await assert.rejects(() => fetchText('https://a.test/y'), /Retry-After 90s/);
  assert.ok(!web.urls().includes('https://a.test/y'));
});

for (const delay of ['3600', 'Infinity']) {
  test(`Crawl-delay ${delay} is neither waited out nor ignored`, async () => {
    const { fetchText, web, clock } = fetcherFor({ 'https://a.test/robots.txt': [[200, `User-agent: *\nCrawl-delay: ${delay}`]] });
    await assert.rejects(() => fetchText('https://a.test/x'), /not fetched: a\.test asks for Crawl-delay/);
    assert.deepEqual(web.urls(), ['https://a.test/robots.txt']);
    assert.deepEqual(clock.sleeps, []);
  });
}

test('server errors are retried with 1s/2s backoff; 403 is final', async () => {
  const { fetchText, web, clock } = fetcherFor({
    'https://a.test/x': [[500], [502], [200, 'ok']],
    'https://a.test/no': [[403]],
  });
  assert.equal((await fetchText('https://a.test/x')).text, 'ok');
  assert.deepEqual(clock.sleeps, [1000, 2000]);
  await assert.rejects(() => fetchText('https://a.test/no'), /HTTP 403/);
  assert.equal(web.urls().filter((u) => u === 'https://a.test/no').length, 1);
});

test('a redirect is followed with the target host\'s crawl delay', async () => {
  const { fetchText, web } = fetcherFor({
    'https://a.test/x': [[301, '', { location: 'https://b.test/y' }]],
    'https://b.test/robots.txt': [[200, 'User-agent: *\nCrawl-delay: 10']],
    'https://b.test/y': [[200, 'moved']],
  });
  assert.equal((await fetchText('https://a.test/x')).text, 'moved');
  const b = web.calls.filter((c) => c.url.startsWith('https://b.test/'));
  assert.equal(b[1].at - b[0].at, 10_000);
});

test('a redirect onto google.com is a block and is not followed', async () => {
  const { fetchText, web } = fetcherFor({ 'https://a.test/x': [[302, '', { location: 'https://www.google.com/' }]] });
  await assert.rejects(() => fetchText('https://a.test/x'), /^Error: blocked: redirected/);
  assert.ok(web.urls().every((u) => u.startsWith('https://a.test/')));
});

test('parseRobots merges the * groups and prefers a group naming us', () => {
  const text = 'User-agent: *\nCrawl-delay: 10\nDisallow: /_mm/\n\nUser-agent: googlebot\nDisallow: /\n\nUser-agent: *\nDisallow:\nDisallow: /*?add-to-cart=';
  const all = parseRobots(text, 'Us');
  assert.equal(all.crawlDelay, 10);
  assert.equal(isDisallowed(all, '/family/'), false);
  assert.equal(isDisallowed(all, '/_mm/x'), true);
  assert.equal(isDisallowed(all, '/shop?add-to-cart=1'), true);
  const named = parseRobots('User-agent: *\nDisallow: /\nUser-agent: us\nUser-agent: them\nAllow: /', 'Us');
  assert.equal(isDisallowed(named, '/x'), false);
});

test('isDisallowed takes the longest rule, Allow on a tie, and $ anchors', () => {
  const robots = parseRobots('User-agent: *\nDisallow: /a\nAllow: /a/b\nDisallow: /c$\nDisallow: /d\nAllow: /d', 'us');
  assert.equal(isDisallowed(robots, '/a/x'), true);
  assert.equal(isDisallowed(robots, '/a/b'), false);
  assert.equal(isDisallowed(robots, '/c'), true);
  assert.equal(isDisallowed(robots, '/cc'), false);
  assert.equal(isDisallowed(robots, '/d'), false);
});
