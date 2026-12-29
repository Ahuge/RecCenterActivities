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
  assert.deepEqual(groupsFor(activity(0, 71)), ['under1', 'toddler', 'preschool']);
  assert.deepEqual(groupsFor(activity(0, 18)), ['under1', 'toddler']);
  assert.deepEqual(groupsFor(activity(24, 47)), ['toddler', 'preschool']);
});

test('range ends are inclusive', () => {
  assert.equal(agesOverlap({ min: 0, max: 12 }, AGE_GROUPS.toddler), true);
  assert.equal(agesOverlap({ min: 0, max: 11 }, AGE_GROUPS.toddler), false);
  assert.equal(agesOverlap({ min: 35, max: null }, AGE_GROUPS.toddler), true);
  assert.equal(agesOverlap({ min: 36, max: null }, AGE_GROUPS.toddler), false);
});

test('open-ended ranges match everything past the closed end', () => {
  assert.deepEqual(groupsFor(activity(12, null)), ['toddler', 'preschool', 'youth', 'adult']);
  assert.deepEqual(groupsFor(activity(null, 11)), ['under1']);
  assert.deepEqual(groupsFor(activity(null, null)), Object.keys(AGE_GROUPS).filter((k) => k !== 'any'));
});

test('the adult group and the with-an-adult filter use adultParticipates', () => {
  assert.equal(ageMatches(activity(null, null, true), 'adult'), false);
  assert.equal(ageMatches(activity(null, null, true), 'any', true), true);
  assert.equal(ageMatches(activity(null, null, false), 'any', true), false);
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
  kids: ['jasper', 'gemma'],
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
  assert.equal(ageMatches(pick, 'preschool'), true);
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
