// Stale, blocked, cancelled and closed states, from the scraper's record to
// the calendar and the built page.
// Run: node --test scripts/freshness.test.mjs  (or: npm test)
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { failureStatus, freshness, nextSourceRecord, noticeApplies, reportUrl } from './freshness.mjs';
import { getEventsForDate } from './calendar.mjs';
import { ruleApplies } from './rules.mjs';
import { parseThrive } from './parsers.mjs';
import { parseNvrcDropIns } from './seniors.mjs';

const TODAY = '2026-12-29';
const auto = { sourceId: 's', auto: true, dateStr: TODAY };
const manual = { sourceId: 's', auto: false, dateStr: TODAY };
const state = (ev, rec) => freshness(ev, { s: rec }, TODAY).state;

test('failureStatus separates a block from a passing fault', () => {
  assert.equal(failureStatus('blocked: redirected to https://www.google.com/'), 'blocked');
  assert.equal(failureStatus('HTTP 403'), 'blocked');
  assert.equal(failureStatus('HTTP 503'), 'error');
  assert.equal(failureStatus('fetch failed'), 'error');
});

test('nextSourceRecord moves dates forward only on success', () => {
  const ok = nextSourceRecord(undefined, { status: 'ok', hash: 'a', reconciled: true, through: '2027-01-10' }, '2026-12-20');
  assert.deepEqual(ok, { status: 'ok', hash: 'a', lastRead: '2026-12-20', lastVerified: '2026-12-20', through: '2027-01-10' });
  const blocked = nextSourceRecord(ok, { status: 'error', error: 'HTTP 403' }, TODAY);
  assert.deepEqual(blocked, { ...ok, status: 'blocked' });
  // Read but not parsed: not a verification.
  const read = nextSourceRecord(ok, { status: 'ok', hash: 'b' }, TODAY);
  assert.equal(read.lastRead, TODAY);
  assert.equal(read.lastVerified, '2026-12-20');
});

test('freshness reports verified, stale, blocked, unreadable and not-yet-posted', () => {
  const rec = { status: 'ok', lastRead: TODAY, lastVerified: TODAY, through: '2027-01-10' };
  assert.equal(state(auto, rec), 'verified');
  assert.equal(state({ ...auto, dateStr: '2027-02-01' }, rec), 'unposted');
  assert.equal(state(auto, { ...rec, lastVerified: '2026-12-25' }), 'stale');
  assert.equal(state(auto, { ...rec, status: 'blocked' }), 'blocked');
  assert.equal(state(auto, { ...rec, status: 'error' }), 'error');
  assert.match(freshness(auto, { s: { status: 'blocked', lastVerified: '2026-12-20' } }, TODAY).text, /last verified Dec 20, 2026/);
  assert.match(freshness(auto, { s: { status: 'blocked' } }, TODAY).text, /date not recorded/);
});

test('a source that lists no dates is flagged until it lists some again', () => {
  const empty = nextSourceRecord({ lastVerified: '2026-12-20' }, { status: 'ok', observedSessions: 0 }, TODAY);
  assert.equal(state(auto, empty), 'unconfirmed');
  assert.match(freshness(auto, { s: empty }, TODAY).text, /last verified Dec 20, 2026/);
  assert.equal(nextSourceRecord(empty, { status: 'ok', observedSessions: 3 }, TODAY).noDates, undefined);
});

test('freshness never calls a hand-entered activity verified because its page loaded', () => {
  assert.equal(state(manual, { status: 'ok', lastRead: TODAY }), 'manual');
  assert.equal(state(manual, { status: 'ok', lastRead: '2026-12-01' }), 'stale');
  assert.equal(state({ dateStr: TODAY }, {}), 'unknown');
  assert.match(freshness(manual, { s: { status: 'ok', lastRead: TODAY, handVerified: '2026-12-26' } }, TODAY).text, /by hand Dec 26, 2026/);
});

const ctx = (overrides) => ({
  sessions: [], swimSessions: [], specialEvents: [], specialUrls: {}, standingRules: [], ruleExceptions: {}, gymUrls: {},
  register: (e) => e, ruleApplies, noticeApplies, notices: [], ...overrides,
});
const rule = { id: 'r', daysOfWeek: [2], title: 'R', start: '09:00', end: '10:00', sourceId: 's' };
const day = new Date(`${TODAY}T12:00:00`); // a Tuesday

test('a published cancellation is flagged, not dropped', () => {
  const [ev] = getEventsForDate(day, ctx({ standingRules: [rule], ruleExceptions: { r: { off: [], cancelled: [TODAY] } } }));
  assert.equal(ev.state, 'cancelled');
  const swim = { centre: 'Harry Jerome', label: 'Public Swim', dates: [TODAY], start: '09:00', end: '10:00', cancelled: true };
  assert.equal(getEventsForDate(day, ctx({ swimSessions: [swim] }))[0].state, 'cancelled');
});

test('a facility closure notice flags every activity at that centre only', () => {
  const session = (centre) => ({ centre, label: 'Playtime', day: 2, start: '09:00', end: '10:00' });
  const notices = [{ type: 'closed', from: TODAY, to: TODAY, match: { centres: ['Delbrook'] } }];
  const evs = getEventsForDate(day, ctx({ sessions: [session('Delbrook'), session('Lynn Creek')], notices }));
  assert.deepEqual(evs.map((e) => [e.centre, e.state]), [['Delbrook', 'closed'], ['Lynn Creek', undefined]]);
  assert.equal(noticeApplies({ match: {} }, evs[0]), false);
});

test('parsers pick up cancellation wording', () => {
  const thrive = parseThrive('Events for December 29th 9:30 am - 11:30 am CANCELLED Pancakes & Play Maplewood', new Date(`${TODAY}T12:00:00`));
  assert.deepEqual(thrive.programs.pancakes, []);
  assert.deepEqual(thrive.cancelled.pancakes, [TODAY]);
  const event = { start: `${TODAY}T09:00:00`, end: `${TODAY}T10:00:00`, title: 'Cancelled <strong>Public Swim</strong> Harry Jerome', url: '/x' };
  const settings = { fullCalendarView: [{ calendar_options: JSON.stringify({ events: [event] }) }] };
  const html = `<script data-drupal-selector="drupal-settings-json">${JSON.stringify(settings)}</script>`;
  assert.equal(parseNvrcDropIns(html.replace('Cancelled <strong>', '<strong>Cancelled '))[0].cancelled, true);
});

test('the report link is a public issue form with no email address', () => {
  const url = reportUrl({ title: 'Baby & Me', dateStr: TODAY, start: '12:30', end: '14:00', venue: 'Parkgate' });
  assert.ok(url.startsWith('https://github.com/Ahuge/RecCenterActivities/issues/new?'));
  assert.match(new URL(url).searchParams.get('body'), /Activity: Baby & Me/);
  assert.doesNotMatch(decodeURIComponent(url), /mailto:|@/);
});

test('the built page carries the source states, closures and report link', () => {
  execFileSync(process.execPath, [new URL('./build.mjs', import.meta.url).pathname]);
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  for (const text of ['id="sourceStatus"', 'function freshness(', 'StrongStart is closed for winter break.', 'id="reportPage"']) assert.ok(html.includes(text), text);
  // Shared modules are pasted into one script, where a repeated name is fatal.
  for (const [, source] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) new vm.Script(source);
});
