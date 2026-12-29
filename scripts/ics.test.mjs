import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildIcs, foldIcsLine, vancouverOffsetHours, vancouverToUtc } from './ics.mjs';

const STAMP = new Date('2026-12-29T20:00:00Z');
const event = { id: 'gym-playtime-2027-01-05-x-09:30', dateStr: '2027-01-05', start: '09:30', end: '11:30', title: 'Lions Gate — Playtime', venue: 'Lions Gate', url: 'https://example.org/a' };
const lines = (ics) => ics.replace(/\r\n /g, '').split('\r\n');
const value = (ics, name) => lines(ics).find((l) => l.startsWith(`${name}:`) || l.startsWith(`${name};`));
const utc = (date, time) => vancouverToUtc(date, time).toISOString().slice(0, 16);

test('before the 2026 change, winter is UTC-8 and summer UTC-7', () => {
  assert.equal(utc('2026-01-15', '09:30'), '2026-01-15T17:30');
  assert.equal(utc('2025-07-15', '09:30'), '2025-07-15T16:30');
});

test('daylight saving starts and ends on the right Sundays and at 2 am', () => {
  assert.equal(vancouverOffsetHours('2025-03-09', '01:59'), 8);
  assert.equal(vancouverOffsetHours('2025-03-09', '03:00'), 7);
  assert.equal(vancouverOffsetHours('2025-11-01', '12:00'), 7);
  assert.equal(vancouverOffsetHours('2025-11-02', '09:00'), 8);
  assert.equal(vancouverOffsetHours('2026-03-07', '09:00'), 8);
  assert.equal(vancouverOffsetHours('2026-03-08', '01:59'), 8);
  assert.equal(vancouverOffsetHours('2026-03-08', '03:00'), 7);
});

test('BC stays on UTC-7: no fall back in November 2026 or later winters', () => {
  assert.equal(utc('2026-10-31', '09:30'), '2026-10-31T16:30');
  assert.equal(utc('2026-11-02', '09:30'), '2026-11-02T16:30');
  assert.equal(utc('2027-01-05', '09:30'), '2027-01-05T16:30');
  assert.equal(utc('2027-03-15', '09:30'), '2027-03-15T16:30');
  assert.equal(utc('2027-11-08', '09:30'), '2027-11-08T16:30');
});

test('an evening time rolls into the next UTC day and year', () => {
  assert.equal(utc('2026-12-31', '18:00'), '2027-01-01T01:00');
});

test('a timed activity is written in UTC with its details', () => {
  const ics = buildIcs([event], STAMP);
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(value(ics, 'DTSTART'), 'DTSTART:20270105T163000Z');
  assert.equal(value(ics, 'DTEND'), 'DTEND:20270105T183000Z');
  assert.equal(value(ics, 'DTSTAMP'), 'DTSTAMP:20261229T200000Z');
  assert.equal(value(ics, 'UID'), 'UID:gym-playtime-2027-01-05-x-09:30@parent-participation-gym-times');
  assert.equal(value(ics, 'SUMMARY'), 'SUMMARY:Lions Gate — Playtime');
  assert.equal(value(ics, 'URL'), 'URL:https://example.org/a');
});

test('several activities make one calendar with one entry each', () => {
  const ics = buildIcs([event, { ...event, id: 'b' }], STAMP);
  assert.equal(lines(ics).filter((l) => l === 'BEGIN:VEVENT').length, 2);
  assert.equal(lines(ics).filter((l) => l === 'BEGIN:VCALENDAR').length, 1);
});

test('unclear or missing times make an all-day entry, not an invented time', () => {
  const unclear = buildIcs([{ ...event, dateStr: '2026-12-31', unclearTimes: true, timeLabel: 'Morning · see centres' }], STAMP);
  assert.equal(value(unclear, 'DTSTART'), 'DTSTART;VALUE=DATE:20261231');
  assert.equal(value(unclear, 'DTEND'), 'DTEND;VALUE=DATE:20270101');
  assert.match(value(unclear, 'SUMMARY'), /\(Morning · see centres\)$/);
  assert.equal(value(buildIcs([{ ...event, end: '' }], STAMP), 'DTSTART'), 'DTSTART;VALUE=DATE:20270105');
});

test('text is escaped, so scraped wording cannot add lines to the file', () => {
  const ics = buildIcs([{ ...event, title: 'Songs &amp; Play; a, b \\ c', description: 'one\r\nEND:VEVENT', url: 'javascript:alert(1)' }], STAMP);
  assert.equal(value(ics, 'SUMMARY'), 'SUMMARY:Songs & Play\\; a\\, b \\\\ c');
  assert.equal(value(ics, 'DESCRIPTION'), 'DESCRIPTION:one\\nEND:VEVENT');
  assert.equal(value(ics, 'URL'), undefined);
  assert.equal(lines(ics).filter((l) => l === 'END:VEVENT').length, 1);
});

test('long lines fold at 75 bytes without splitting characters', () => {
  const line = `SUMMARY:${'é—🎄'.repeat(40)}`;
  const folded = foldIcsLine(line);
  for (const part of folded.split('\r\n')) assert.ok(Buffer.byteLength(part) <= 75);
  assert.equal(folded.replace(/\r\n /g, ''), line);
});
