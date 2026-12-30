// Run: node --test scripts/now-next.test.mjs  (or: npm test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { getEventsForDate } from './calendar.mjs';
import { isStartView, nowAndNext, vancouverClock } from './now-next.mjs';
import { ruleApplies } from './rules.mjs';

const events = [
  { title: 'late', start: '15:00', end: '17:00' },
  { title: 'morning', start: '09:00', end: '11:00' },
  { title: 'midday', start: '10:30', end: '13:00' },
];

const at = (h, m = 0) => {
  const r = nowAndNext(events, h * 60 + m);
  return { now: r.now.map((e) => e.title), next: r.next.map((e) => e.title) };
};

test('before the first start everything is next, earliest first', () => {
  assert.deepEqual(at(8), { now: [], next: ['morning', 'midday', 'late'] });
});

test('overlapping events are both on now', () => {
  assert.deepEqual(at(10, 45), { now: ['morning', 'midday'], next: ['late'] });
});

test('an event is on from its start minute and over at its end minute', () => {
  assert.deepEqual(at(9), { now: ['morning'], next: ['midday', 'late'] });
  assert.deepEqual(at(11), { now: ['midday'], next: ['late'] });
});

test('a gap between events has nothing on now', () => {
  assert.deepEqual(at(14), { now: [], next: ['late'] });
});

test('nothing left today, and a day with no events', () => {
  assert.deepEqual(at(17), { now: [], next: [] });
  assert.deepEqual(at(23, 59), { now: [], next: [] });
  assert.deepEqual(nowAndNext([], 600), { now: [], next: [], checkTimes: [] });
});

test('events whose start and end do not tell the whole story are never "on now"', () => {
  const unclear = [
    { title: 'two sittings', start: '10:15', end: '11:45', unclearTimes: true },
    { title: 'no end', start: '10:00' },
    { title: 'no times' },
  ];
  assert.deepEqual(nowAndNext(unclear, 11 * 60), { now: [], next: [], checkTimes: unclear });
});

// The page's registerEvent fills in a timeLabel on every timed event, so that
// field alone must not decide where an event goes.
test('events from getEventsForDate, registered as the page does, are split by time', () => {
  const rule = { daysOfWeek: [1], start: '09:00', end: '11:30' };
  const ctx = {
    sessions: [{ day: 1, centre: 'A', label: 'Playtime', start: '09:00', end: '11:00' }],
    swimSessions: [], specialEvents: [], specialUrls: {}, gymUrls: {}, ruleExceptions: {}, ruleApplies,
    standingRules: [
      { ...rule, id: 'plain', title: 'plain rule' },
      { ...rule, id: 'labelled', title: 'labelled rule', timeLabel: 'Morning · see centres' },
    ],
    register: (e) => ({ ...e, timeLabel: e.timeLabel || `${e.start} – ${e.end}` }),
  };
  const r = nowAndNext(getEventsForDate(new Date(2026, 11, 7), ctx), 10 * 60);
  assert.deepEqual(r.now.map((e) => e.title), ['A — Playtime', 'plain rule']);
  assert.deepEqual(r.checkTimes.map((e) => e.title), ['labelled rule']);
});

// Dates where old and new time zone data agree: British Columbia's move to
// year-round UTC-7 in 2026 means newer and older runtimes differ after it.
test('vancouverClock uses North Vancouver time, winter and summer', () => {
  // 07:30 UTC is still the previous evening in Vancouver.
  assert.deepEqual(vancouverClock(new Date('2026-01-15T07:30:00Z')), { dateStr: '2026-01-14', minutes: 23 * 60 + 30 });
  assert.deepEqual(vancouverClock(new Date('2026-07-01T07:00:00Z')), { dateStr: '2026-07-01', minutes: 0 });
  assert.deepEqual(vancouverClock(new Date('2026-07-01T17:05:00Z')), { dateStr: '2026-07-01', minutes: 10 * 60 + 5 });
});

test('cancelled, closed and unlisted events are never on now or next', () => {
  const events = ['cancelled', 'closed', 'unlisted'].map((state) => ({ start: '10:00', end: '11:00', state }));
  for (const minutes of [9 * 60, 10 * 60 + 30]) {
    assert.deepEqual(nowAndNext(events, minutes), { now: [], next: [], checkTimes: [] });
  }
});

test('a plain visit opens on the start view; a day or section link does not', () => {
  assert.equal(isStartView('', ''), true);
  assert.equal(isStartView('?age=senior&lang=fa', ''), true);
  assert.equal(isStartView('?day=20261230', ''), false);
  assert.equal(isStartView('', '#calendar'), false);
  assert.equal(isStartView('', '#plan=abc'), false);
  assert.equal(isStartView('?day=20261230', '#today'), true);
});
