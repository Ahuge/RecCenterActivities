// The activity-type filter (scripts/types.mjs).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { filtersFromQuery, viewLink } from './share.mjs';
import { ACTIVITY_TYPES, colourOf, COLOURS, KIND_TYPES, typeMatches, typesOf } from './types.mjs';

const read = (f) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));

test('each type matches only its own kinds', () => {
  const match = (kind, title = '') => ACTIVITY_TYPES.filter((t) => typeMatches({ kind, title }, t));
  assert.deepEqual(match('Gym playtime'), ['gym']);
  assert.deepEqual(match('Pool swim'), ['swim']);
  assert.deepEqual(match('Drop-in sport'), ['fitness']);
  assert.deepEqual(match('Skating'), ['fitness']);
  assert.deepEqual(match('Day camp', 'Basketball Camp'), ['programs']);
  assert.deepEqual(match('Teen drop-in', 'Youth Centre Gymnasium (Grades 4+)'), ['gym']);
  assert.deepEqual(match('Teen drop-in', 'Youth Centre (Grades 4+)'), ['programs']);
  assert.equal(typeMatches({ kind: 'Pool swim' }, 'all'), true);
});

test('every kind in the data is listed, and every card names its types', () => {
  const events = read('events.json');
  const kinds = [...events.specialEvents, ...read('standing-rules.json').rules].map((e) => e.kind);
  for (const kind of new Set(kinds)) assert.ok(Object.hasOwn(KIND_TYPES, kind), `add "${kind}" to KIND_TYPES`);
  const { holidays, signups } = read('highlights.json');
  for (const card of [...holidays, ...signups].filter((c) => !c.always)) {
    assert.ok(typesOf(card).every((t) => ACTIVITY_TYPES.includes(t)) && card.activityTypes?.length, card.title);
  }
});

test('the type travels in the link, and old age links still open', () => {
  assert.equal(viewLink('https://x/', { age: 'teen', type: 'swim' }), 'https://x/?age=teen&type=swim');
  const from = (q) => filtersFromQuery(q, ['any', 'early', 'teen'], []);
  assert.deepEqual(from('?type=swim,gym').type, ['gym', 'swim']);
  assert.deepEqual(from('?type=nope').type, []);
  assert.deepEqual(from('?age=toddler').age, ['early']);
  assert.deepEqual(from('?age=youth').age, []);
});

test('every activity gets one of the colours, finer than the filter types', () => {
  const of = (kind, source = 'nvrc') => colourOf({ kind, source, title: 'x' });
  assert.deepEqual(['Pool swim', 'Skating', 'Gym playtime', 'Drop-in sport', 'Day camp', 'Community event', 'Class'].map((k) => of(k)), ['swim', 'skate', 'gym', 'sports', 'camp', 'community', 'program']);
  assert.equal(of('Baby', 'libraries'), 'library');
  // A sign-up card has no kind, and may have several sources.
  assert.equal(colourOf({ activityTypes: ['programs'], source: ['libraries', 'thrive'] }), 'library');
  for (const kind of Object.keys(KIND_TYPES)) assert.ok(COLOURS.includes(of(kind)), kind);
});
