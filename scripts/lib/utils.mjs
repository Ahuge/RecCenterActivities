// Generic helpers shared by the scraper and its tests. The only file read is
// data/site.json, for the site's name in the User-Agent; createFetcher does the
// rest of the I/O, over the network.
import { readFileSync } from 'node:fs';
import { isDisallowed, parseRobots } from './robots.mjs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Names the site and links to its repo, so a host can find out who is asking.
const site = JSON.parse(readFileSync(new URL('../../data/site.json', import.meta.url), 'utf8'));
export const AGENT_TOKEN = site.shortName.replace(/\W/g, '');
export const USER_AGENT = `${AGENT_TOKEN}/1.0 (+https://github.com/Ahuge/RecCenterActivities)`;

const MAX_PER_HOST = 4;
const MAX_REDIRECTS = 10;
// A host asking us to wait longer than this, by Crawl-delay or Retry-After,
// gets no more requests this run: we neither hang on it nor ignore it.
const MAX_WAIT_MS = 60_000;

// An error that another attempt would only repeat.
const final = (message) => Object.assign(new Error(message), { final: true });

// Retry-After is either whole seconds or an HTTP date.
function retryAfterMs(value, now) {
  if (!value) return 0;
  const ms = /^\d+$/.test(value.trim()) ? Number(value) * 1000 : Date.parse(value) - now;
  // An unreadable date gives NaN, which `||` turns into no wait.
  return Math.max(ms || 0, 0);
}

// nvcl.ca redirects an event address it has retired to its general calendar,
// which loads fine but is not the page asked for.
export function lostToCalendar(asked, got) {
  const from = new URL(asked);
  const to = new URL(got ?? asked);
  return /(^|\.)nvcl\.ca$/.test(from.hostname) && from.pathname.startsWith('/events/') && to.pathname === '/calendar';
}

// One fetcher per run: it remembers each host's robots.txt, crawl delay and
// Retry-After, so every caller of the same host is spaced together while
// other hosts carry on in parallel.
//
// fetchText(url) returns text and raw bytes (for PDFs), retrying network and
// timeout errors and HTTP 429/5xx with 1s/2s backoff, or after Retry-After
// when a 429/503 asks for longer. 403/404 and other client errors are final,
// and a redirect onto google.com is a bot block, not a success — Capilano
// does this, so it is reported as blocked and the last verified dates are
// kept. init ({ method, body, headers }) makes it a POST; Set-Cookie headers
// come back as `cookies`, and `url` is where redirects ended. A robots.txt Disallow is logged, not obeyed (docs/source-terms.md).
export function createFetcher({ fetch: request = globalThis.fetch, sleep: wait = sleep, now = Date.now, log = console.log } = {}) {
  const hosts = new Map();
  const robotsByOrigin = new Map();
  const reported = new Set();

  function hostState(name) {
    if (!hosts.has(name)) hosts.set(name, { active: 0, queue: [], delayMs: 0, lastEnd: -Infinity, notBefore: 0, refused: null });
    return hosts.get(name);
  }

  // One request, once the host is ready for it. A host with a crawl delay
  // gets one request at a time, the delay counted from the end of the last.
  async function send(url, timeoutMs, init = {}) {
    const host = hostState(url.host);
    while (host.active >= (host.delayMs ? 1 : MAX_PER_HOST)) await new Promise((r) => host.queue.push(r));
    host.active++;
    try {
      for (;;) {
        if (host.refused) throw final(`not fetched: ${url.host} ${host.refused}`);
        const ms = Math.max(host.notBefore - now(), host.lastEnd + host.delayMs - now());
        if (ms <= 0) break;
        await wait(ms);
      }
      try {
        const res = await request(url.href, {
          redirect: 'manual',
          method: init.method ?? 'GET',
          body: init.body,
          signal: AbortSignal.timeout(timeoutMs),
          headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/pdf,*/*', ...init.headers },
        });
        if (res.status === 429 || res.status === 503) {
          const asked = retryAfterMs(res.headers.get('retry-after'), now());
          if (asked > MAX_WAIT_MS) host.refused = `sent Retry-After ${Math.ceil(asked / 1000)}s`;
          host.notBefore = Math.max(host.notBefore, now() + asked);
        }
        return { res, buffer: Buffer.from(await res.arrayBuffer()) };
      } finally {
        host.lastEnd = now();
      }
    } finally {
      host.active--;
      host.queue.shift()?.();
    }
  }

  // One attempt: follows redirects by hand, so each hop is spaced too.
  async function follow(start, timeoutMs, readRobots, init) {
    let url = new URL(start);
    const cookies = [];
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      if (readRobots) await checkRobots(url);
      const { res, buffer } = await send(url, timeoutMs, init);
      cookies.push(...(res.headers.getSetCookie?.() ?? []));
      const location = res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url);
        if (/google\.com/.test(url.hostname)) throw final(`blocked: redirected to ${url.href}`);
        continue;
      }
      if (res.status === 429 || res.status >= 500) throw new Error(`HTTP ${res.status}`);
      if (!res.ok) throw final(`HTTP ${res.status}`);
      return { url: url.href, status: res.status, buffer, contentType: res.headers.get('content-type') ?? '', cookies };
    }
    throw final('too many redirects');
  }

  async function withRetries(url, timeoutMs, retries, readRobots, init) {
    for (let attempt = 0; ; attempt++) {
      try {
        return await follow(url, timeoutMs, readRobots, init);
      } catch (err) {
        if (err.final || attempt >= retries) throw err;
        await wait(1000 * (attempt + 1));
      }
    }
  }

  async function loadRobots({ origin, host }) {
    try {
      const { buffer } = await withRetries(`${origin}/robots.txt`, 20000, 2, false);
      const robots = parseRobots(buffer.toString('utf8'), AGENT_TOKEN);
      const state = hostState(host);
      if (robots.crawlDelay * 1000 > MAX_WAIT_MS) {
        state.refused = `asks for Crawl-delay ${robots.crawlDelay}s`;
        log(`robots.txt: ${host} ${state.refused}, too long to wait; not fetching it`);
      } else if (robots.crawlDelay) {
        state.delayMs = robots.crawlDelay * 1000;
        log(`robots.txt: ${host} asks for Crawl-delay ${robots.crawlDelay}s; spacing requests`);
      }
      return robots;
    } catch (err) {
      // 404 means the host has no rules.
      if (err.message !== 'HTTP 404') log(`robots.txt: ${host} unreadable (${err.message}); no crawl delay known`);
      return { crawlDelay: 0, rules: [] };
    }
  }

  async function checkRobots(url) {
    if (!robotsByOrigin.has(url.origin)) robotsByOrigin.set(url.origin, loadRobots(url));
    const robots = await robotsByOrigin.get(url.origin);
    if (!reported.has(url.host) && isDisallowed(robots, url.pathname + url.search)) {
      reported.add(url.host);
      log(`robots.txt: ${url.host} disallows ${url.pathname}; known, accepted restriction, fetching anyway (docs/source-terms.md)`);
    }
  }

  return async function fetchText(url, timeoutMs = 20000, retries = 2, init = undefined) {
    const { url: finalUrl, status, buffer, contentType, cookies } = await withRetries(url, timeoutMs, retries, true, init);
    // PDFs are binary: keep the raw bytes for hashing instead of a lossy
    // UTF-8 decode. HTML/XML/text decode as UTF-8.
    return { url: finalUrl, status, text: contentType.includes('pdf') ? '' : buffer.toString('utf8'), buffer, contentType, cookies };
  };
}
