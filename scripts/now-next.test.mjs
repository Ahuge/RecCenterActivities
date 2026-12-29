// Run: node --test scripts/now-next.test.mjs  (or: npm test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { nowAndNext, vancouverClock } from './now-next.mjs';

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
    { title: 'two sittings', start: '10:15', end: '11:45', timeLabel: '10:15–10:45 AM & 11:15–11:45 AM' },
    { title: 'no end', start: '10:00' },
    { title: 'no times' },
  ];
  assert.deepEqual(nowAndNext(unclear, 11 * 60), { now: [], next: [], checkTimes: unclear });
});

// Dates where old and new time zone data agree: British Columbia's move to
// year-round UTC-7 in 2026 means newer and older runtimes differ after it.
test('vancouverClock uses North Vancouver time, winter and summer', () => {
  // 07:30 UTC is still the previous evening in Vancouver.
  assert.deepEqual(vancouverClock(new Date('2026-01-15T07:30:00Z')), { dateStr: '2026-01-14', minutes: 23 * 60 + 30 });
  assert.deepEqual(vancouverClock(new Date('2026-07-01T07:00:00Z')), { dateStr: '2026-07-01', minutes: 0 });
  assert.deepEqual(vancouverClock(new Date('2026-07-01T17:05:00Z')), { dateStr: '2026-07-01', minutes: 10 * 60 + 5 });
});
