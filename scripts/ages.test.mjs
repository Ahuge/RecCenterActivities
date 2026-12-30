// Tests for age matching (scripts/ages.mjs), saved picks (scripts/picks.mjs)
// and the validator's age checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AGE_GROUPS, ageMatches, agesOverlap, formatAges } from './ages.mjs';
import { upgradePick } from './picks.mjs';
import { validateData } from './validate-data.mjs';

const activity = (min, max, adultParticipates = false) => ({ ages: { min, max }, adultParticipates });
const groupsFor = (a) => Object.keys(AGE_GROUPS).filter((k) => k !== 'any' && ageMatches(a, k));

test('a closed range matches every group it overlaps', () => {
  assert.deepEqual(groupsFor(activity(0, 71)), ['early']);
  assert.deepEqual(groupsFor(activity(36, 155)), ['early', 'school']);
  assert.deepEqual(groupsFor(activity(120, 227)), ['school', 'teen']); // "10 to 18"
  assert.deepEqual(groupsFor(activity(660, null)), ['adult', 'senior']); // "55+"
});

test('range ends are inclusive, on NVRC\u2019s band boundaries', () => {
  assert.equal(agesOverlap({ min: 0, max: 72 }, AGE_GROUPS.school), true);
  assert.equal(agesOverlap({ min: 0, max: 71 }, AGE_GROUPS.school), false);
  assert.deepEqual(groupsFor(activity(156, 227)), ['teen']); // Youth 13–18
  assert.deepEqual(groupsFor(activity(228, 779)), ['adult']); // Adult 19–64
  assert.deepEqual(groupsFor(activity(780, null)), ['senior']); // Senior 65+
});

test('open-ended ranges match everything past the closed end', () => {
  assert.deepEqual(groupsFor(activity(192, null)), ['teen', 'adult', 'senior']); // "16+"
  assert.deepEqual(groupsFor(activity(null, 11)), ['early']);
  assert.deepEqual(groupsFor(activity(null, null)), Object.keys(AGE_GROUPS).filter((k) => k !== 'any'));
});

test('the grown-up groups and the with-an-adult filter use adultParticipates', () => {
  for (const group of ['adult', 'senior']) assert.equal(ageMatches(activity(null, null, true), group), false, group);
  assert.equal(ageMatches(activity(null, null, true), 'any', true), true);
  assert.equal(ageMatches(activity(null, null, false), 'any', true), false);
});

test('a seniors\u2019 program with no published age is not offered to children', () => {
  assert.deepEqual(groupsFor({ ...activity(null, null), source: 'seniors' }), ['adult', 'senior']);
});

test('formatAges labels months, years and open ends', () => {
  const label = (min, max) => formatAges({ min, max });
  assert.equal(label(0, 71), '0–5 yrs');
  assert.equal(label(0, 30), '0–30 mo');
  assert.equal(label(0, 11), '0–11 mo');
  assert.equal(label(12, 23), '12–23 mo');
  assert.equal(label(12, null), '1+ yrs');
  assert.equal(label(0, null), 'All ages');
  assert.equal(label(null, null), 'Age not listed');
  assert.equal(formatAges(undefined), '');
});

// Exactly what the page wrote to localStorage before age ranges.
const oldPick = {
  id: 'gym-playtime-2026-12-30-lynn-creek-parent-participation-playtime-09:00',
  dateStr: '2026-12-30',
  title: 'Lynn Creek — Parent Participation Playtime',
  venue: 'Lynn Creek Community Recreation Centre',
  timeLabel: '9 AM – 11 AM',
  kids: ['older', 'younger'],
  kind: 'Gym playtime',
  source: 'nvrc',
  url: 'https://example.org/playtime',
};

test('an old saved pick loads and takes its ages from the current event', () => {
  const stored = JSON.parse(JSON.stringify([oldPick]));
  const current = [{ id: oldPick.id, ...activity(0, 71, true) }];
  const { kids, ...kept } = oldPick;
  assert.deepEqual(upgradePick(stored[0], current), { ...kept, ages: { min: 0, max: 71 }, adultParticipates: true });
});

test('an old pick whose event is gone still loads, without ages', () => {
  const pick = upgradePick(oldPick, []);
  assert.equal(pick.title, oldPick.title);
  assert.equal('ages' in pick, false);
  assert.equal('kids' in pick, false);
  assert.equal(ageMatches(pick, 'early'), true);
});

test('a current pick keeps its own ages, and non-picks are rejected', () => {
  const pick = upgradePick({ ...oldPick, ...activity(0, 18, true) });
  assert.deepEqual(pick.ages, { min: 0, max: 18 });
  for (const bad of [null, 'x', {}, { ...oldPick, id: 1 }, { ...oldPick, dateStr: 'soon' }]) assert.equal(upgradePick(bad), null);
});

test('the validator rejects missing or bad ages', () => {
  const root = mkdtempSync(join(tmpdir(), 'ppgt-ages-'));
  try {
    cpSync(fileURLToPath(new URL('../data', import.meta.url)), join(root, 'data'), { recursive: true });
    assert.deepEqual(validateData(root).errors, []);
    const path = join(root, 'data', 'events.json');
    const events = JSON.parse(readFileSync(path, 'utf8'));
    delete events.sessions[0].ages;
    events.sessions[1].ages = { min: 24, max: 12 };
    events.sessions[2].adultParticipates = 'yes';
    events.sessions[3].ages = { min: 0 };
    writeFileSync(path, `${JSON.stringify(events, null, 2)}\n`);
    assert.equal(validateData(root).errors.length, 4);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
