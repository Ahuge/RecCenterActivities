// The "Report a mistake" form and the Worker that files it (worker/report.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import * as entry from '../worker/report.mjs';

const { default: worker, redact } = entry;
const ORIGIN = 'https://alex-hughes.com';
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// Stubs Turnstile, GitHub and KV; returns what was sent to each.
// `dropped` are labels GitHub leaves off the new issue without saying so.
function setup({ human = true, githubStatus = 201, dropped = [], answer, closeStatus = 200 } = {}) {
  const issues = [];
  const closed = [];
  const kv = new Map();
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('siteverify')) return Response.json({ success: human });
    if (init.method === 'PATCH') {
      closed.push({ url: String(url), ...JSON.parse(init.body) });
      return Response.json({}, { status: closeStatus });
    }
    assert.equal(String(url), 'https://api.github.com/repos/o/r/issues');
    const issue = JSON.parse(init.body);
    issues.push(issue);
    const labels = issue.labels.filter((name) => !dropped.includes(name)).map((name) => ({ name }));
    return answer ? answer() : Response.json({ number: 7, labels }, { status: githubStatus });
  };
  const env = {
    ALLOWED_ORIGINS: ORIGIN,
    GITHUB_REPO: 'o/r',
    GITHUB_TOKEN: 't',
    TURNSTILE_SECRET: 's',
    REPORT_CONTACTS: {
      put: async (key, value, options) => kv.set(key, { value: JSON.parse(value), ...options }),
      delete: async (key) => kv.delete(key),
    },
  };
  const send = (body, { origin = ORIGIN, method = 'POST' } = {}) => worker.fetch(new Request('https://report.example/', {
    method,
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body) : undefined,
  }), env);
  return { issues, closed, kv, send, env };
}
const report = { what: 'The swim starts at 2, not 1.', activity: 'Public Swim (Dec 29, 2026)', contact: 'pat@example.com', page: `${ORIGIN}/RecCenterActivities/?day=20261229&x=secret#plan=1`, token: 'ok' };

test('a report becomes a labelled issue without the contact details', async () => {
  const { issues, kv, send } = setup();
  const res = await send(report);
  assert.equal(res.status, 201);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  const [issue] = issues;
  assert.deepEqual(issue.labels, ['report', 'tori-hold']);
  assert.equal(issue.title, 'Mistake: Public Swim (Dec 29, 2026)');
  assert.match(issue.body, /The swim starts at 2, not 1\./);
  assert.ok(issue.body.includes(`Page: ${ORIGIN}/RecCenterActivities/?day=20261229\n`));
  assert.doesNotMatch(JSON.stringify(issue), /pat@|example\.com|secret/);
  const [[reference, kept]] = kv;
  assert.ok(issue.body.includes(reference));
  assert.deepEqual(kept, { value: { contact: 'pat@example.com' }, expirationTtl: 90 * 86400 });
});

// The issue as published, without the random references it shows: their hex
// digits can spell any of the numbers looked for.
const withoutReferences = (issue, kv) => [...kv.keys()].reduce((text, reference) => text.replaceAll(reference, ''), JSON.stringify(issue));

test('contact details typed into the other fields stay out of the public issue', async () => {
  const { issues, kv, send } = setup();
  await send({ ...report, contact: 'Pat at the front desk', what: 'Call me: (604) 555-0199 or 555-0123 or +44 20 7946 0958, p.q+x@mail.example.ca. Pat at the front desk', activity: 'Swim 604.555.0100' });
  assert.doesNotMatch(withoutReferences(issues[0], kv), /555|7946|mail\.example|front desk/);
  // The original is kept privately, in case a venue's number was the correction.
  assert.match([...kv.values()][0].value.what, /555-0199/);
});

test('the original is kept when only the typed contact was removed from it', async () => {
  const { kv, send } = setup();
  await send({ ...report, what: 'The pool is on Fromme Road', contact: 'Fromme' });
  assert.equal([...kv.values()][0].value.what, 'The pool is on Fromme Road');
});

test('spaced and typographic dashes in phone numbers are caught', () => {
  for (const n of ['604 - 555 - 0199', '604–555–0199', '604\u2011555\u20110199', '+1 604–555–0199']) assert.equal(redact(n), '[removed]', n);
});

test('the page address cannot carry markdown into the issue', async () => {
  const { issues, send } = setup();
  await send({ ...report, page: `${ORIGIN}/![x](https://evil.example/p.png)/(@someone)` });
  assert.doesNotMatch(issues[0].body, /Page:|evil|@someone/);
});

test('dates, times, ages and prices are not mistaken for phone numbers', () => {
  const text = 'On 2026-12-29 from 10:00-11:30, ages 0-5, $2.00 (was $1.50), 2026/12/29, room 204, Public Swim, 2026-12-29, 10:00–18:45';
  assert.equal(redact(text), text);
});

test('without a contact nothing is stored', async () => {
  const { issues, kv, send } = setup();
  await send({ ...report, contact: '' });
  assert.equal(kv.size, 0);
  assert.doesNotMatch(issues[0].body, /Reference/);
});

test('visitor text cannot leave its code block', async () => {
  const { issues, send } = setup();
  await send({ ...report, what: '````\n@someone ![x](https://evil.example/a.png)' });
  assert.ok(issues[0].body.includes('`````text\n````\n@someone ![x](https://evil.example/a.png)\n`````'));
});

test('spam, other origins and bad input open no issue', async () => {
  const bot = setup();
  assert.equal((await bot.send({ ...report, website: 'https://spam.example' })).status, 200);
  assert.equal((await bot.send(report, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await bot.send({ ...report, what: '  ' })).status, 400);
  assert.equal((await bot.send({ ...report, what: 'x'.repeat(2001) })).status, 413);
  assert.equal((await bot.send({ ...report, token: '' })).status, 403);
  assert.equal((await bot.send(null)).status, 400);
  assert.equal((await bot.send(report, { method: 'GET' })).status, 405);
  assert.equal((await bot.send(report, { method: 'OPTIONS' })).status, 204);
  assert.equal(bot.issues.length, 0);
  const failed = setup({ human: false });
  assert.equal((await failed.send(report)).status, 403);
  assert.equal(failed.issues.length + failed.kv.size, 0);
});

const suggestion = { kind: 'suggestion', suggestion: 'Tai chi in the park', where: 'Mahon Park', link: 'https://example.org/tai-chi', who: ['Seniors', 'Adults'], contact: 'pat@example.com', token: 'ok' };

test('a suggestion becomes an issue labelled suggestion, without the contact details', async () => {
  const { issues, kv, send } = setup();
  assert.equal((await send(suggestion)).status, 201);
  const [issue] = issues;
  assert.deepEqual(issue.labels, ['suggestion', 'tori-hold']);
  assert.equal(issue.title, 'Suggestion: Tai chi in the park');
  for (const text of ['Tai chi in the park', 'Mahon Park', 'https://example.org/tai-chi', '\nAdults, Seniors\n']) assert.ok(issue.body.includes(text), text);
  assert.doesNotMatch(JSON.stringify(issue), /pat@|Mistake/);
  const [[reference, kept]] = kv;
  assert.ok(issue.body.includes(reference));
  assert.deepEqual(kept.value, { contact: 'pat@example.com' });
});

test('contact details and markdown in a suggestion stay out of the public issue', async () => {
  const { issues, kv, send } = setup();
  await send({ ...suggestion, contact: '', suggestion: 'Call 604-555-0199', where: 'ask a@b.ca', link: 'https://example.org/?e=pat%40example.com', who: ['Teens', '@someone'] });
  assert.doesNotMatch(withoutReferences(issues[0], kv), /555|a@b|pat|someone/);
  assert.equal([...kv.values()][0].value.link, 'https://example.org/?e=pat%40example.com');
  await send({ ...suggestion, where: '```\n@someone' });
  assert.ok(issues[1].body.includes('````text\n``` @someone\n````'));
});

test('an incomplete or oversized suggestion, or an unknown kind, opens no issue', async () => {
  const { issues, kv, send } = setup();
  for (const bad of [{ suggestion: '' }, { where: ' ' }, { who: [] }, { who: 'Adults' }, { who: ['Everyone'] }, { kind: 'bug' }, { kind: 'constructor' }, { kind: ['report'] }]) {
    assert.equal((await send({ ...suggestion, ...bad })).status, 400, JSON.stringify(bad));
  }
  assert.equal((await send({ ...suggestion, link: 'x'.repeat(501) })).status, 413);
  assert.equal((await send({ ...suggestion, token: '' })).status, 403);
  assert.equal(issues.length + kv.size, 0);
});

test('a report may name its kind', async () => {
  const { issues, send } = setup();
  assert.equal((await send({ ...report, kind: 'report' })).status, 201);
  assert.deepEqual(issues[0].labels, ['report', 'tori-hold']);
});

test('a GitHub failure is reported and leaves no stored contact', async () => {
  const { kv, send } = setup({ githubStatus: 401 });
  assert.equal((await send(report)).status, 502);
  assert.equal(kv.size, 0);
});

test('an issue GitHub did not label tori-hold is closed, and the form gets an error', async () => {
  for (const body of [report, suggestion]) {
    const { closed, send } = setup({ dropped: ['tori-hold'] });
    const res = await send(body);
    assert.equal(res.status, 502);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
    assert.deepEqual(await res.json(), { ok: false, error: 'github' });
    assert.deepEqual(closed, [{ url: 'https://api.github.com/repos/o/r/issues/7', state: 'closed', state_reason: 'not_planned' }]);
  }
});

test('a labelled issue stays open', async () => {
  const { closed, send } = setup();
  await send(report);
  await send(suggestion);
  assert.equal(closed.length, 0);
});

test('an unlabelled issue that cannot be closed still returns an error', async () => {
  const { closed, send } = setup({ dropped: ['tori-hold'], closeStatus: 403 });
  assert.equal((await send(report)).status, 502);
  assert.equal(closed.length, 1);
});

test('an answer from GitHub that cannot be read is an error', async () => {
  for (const answer of [() => new Response('not json', { status: 201 }), () => Response.json(null, { status: 201 })]) {
    const { send } = setup({ answer });
    const res = await send(report);
    assert.equal(res.status, 502);
    assert.equal(res.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  }
});

test('without a Turnstile secret the endpoint refuses everything', async () => {
  const { issues, send, env } = setup();
  env.TURNSTILE_SECRET = '';
  assert.equal((await send(report)).status, 500);
  assert.equal(issues.length, 0);
});

test('every field has a label, and the form shows no email address', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const [dialog] = html.match(/<dialog id="reportDialog"[\s\S]*?<\/dialog>/);
  for (const id of ['reportWhat', 'reportActivity', 'reportContact']) {
    assert.match(dialog, new RegExp(`for="${id}"`), id);
    assert.match(dialog, new RegExp(`id="${id}"`), id);
  }
  assert.match(dialog, /aria-labelledby="reportHeading"/);
  // Publishers' own addresses appear elsewhere on the page; none belongs here.
  assert.doesNotMatch(dialog, /@|mailto:/);
});

// The Workers runtime refuses to start on any other kind of export.
test('the Worker exports only functions and its handler', () => {
  for (const [name, value] of Object.entries(entry)) assert.ok(name === 'default' || typeof value === 'function', name);
});

test('the page posts to the Worker wrangler.toml names, which accepts the old and new addresses', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const config = read('worker/wrangler.toml');
  const [, name] = config.match(/^name = "(.+)"$/m);
  assert.ok(new URL(JSON.parse(read('data/site.json')).report.endpoint).hostname.startsWith(`${name}.`));
  const [, origins] = config.match(/^ALLOWED_ORIGINS = "(.+)"$/m);
  assert.deepEqual(origins.split(','), ['https://alex-hughes.com', 'https://vancouverrec.ca']);
});

// Runs the page's form script against just enough of a page.
test('the message of a failed send survives the new spam-check token', async () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  const script = app.slice(app.indexOf('/* ===== REPORT A MISTAKE'), app.indexOf('/* ===== END REPORT A MISTAKE'));
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const on = {};
      elements.set(id, {
        on, value: 'x', textContent: '', dataset: {}, hidden: false, clientWidth: 320,
        addEventListener: (type, run) => { on[type] = run; },
        querySelectorAll: () => [], querySelector: () => element(`${id} field`),
        setAttribute() {}, removeAttribute() {}, showModal() {}, focus() {}, reset() {},
      });
    }
    return elements.get(id);
  };
  const clicks = [];
  const document = {
    getElementById: element, createElement: () => ({}),
    addEventListener: (_type, run) => clicks.push(run),
    head: { appendChild: (tag) => queueMicrotask(tag.onload) },
  };
  let check;
  const window = { turnstile: { render: (_box, options) => { check = options; return 1; }, reset: () => check.callback('next') } };
  const FormData = class { *[Symbol.iterator]() {} getAll() { return []; } };
  new Function('document', 'window', 'fetch', 'FormData', 'REPORT_CONFIG', 'reportForm', 'tr', 'lang', script)(
    document, window, async () => ({ ok: false, status: 400 }), FormData, {}, true, (key) => key, 'en');

  for (const run of clicks) run({ target: { closest: (selector) => (selector === '#suggestOpen' ? {} : null) } });
  await new Promise(setImmediate);
  check.callback('first');
  await element('suggestForm').on.submit({ preventDefault() {} });
  assert.equal(element('suggestError').textContent, 'suggest.failed');
});
