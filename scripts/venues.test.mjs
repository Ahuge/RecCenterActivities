import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isAdaptiveTitle, venueFor, venuesHtml } from './venues.mjs';

const data = JSON.parse(readFileSync(new URL('../data/venues.json', import.meta.url), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const idFor = (venue, title = '') => venueFor({ venue, title }, data.venues)?.id ?? null;

test('events resolve to their venue', () => {
  assert.equal(idFor('Parkgate Library · 0–18 mo'), 'parkgate-library');
  assert.equal(idFor('Parkgate Community Centre, Family Resource Room'), 'parkgate-centre');
  assert.equal(idFor('399 Seymour River Place · Free'), 'thrive-maplewood');
  assert.equal(idFor('Family Resource Centre, John Braithwaite Community Centre · NSNH'), 'john-braithwaite');
  assert.equal(idFor('North Shore Neighbourhood House, 225 East 2nd St'), 'nsnh');
  assert.equal(idFor('Lynnmour / Eastview / Boundary 9:00–11:30 AM', 'StrongStart — pick a centre'), 'strongstart');
  assert.equal(idFor('Lynnmour / Seylynn · $2 per family'), 'seylynn-playgroup');
  assert.equal(idFor('Somewhere new'), null);
});

test('unpublished details render as unknown, never as absent', () => {
  const empty = { id: 'x', name: 'X', match: ['X'], access: [], changeRooms: [], other: [], programs: [] };
  const html = venuesHtml({ ...data, venues: [empty] }, esc);
  const card = html.slice(0, html.indexOf('venue-general'));
  assert.equal(card.match(/class="venue-unknown">Unknown/g).length, 4);
  assert.match(card, /Family change room: unknown/);
  assert.doesNotMatch(card, /\b(No|None|Not available)\b/);
});

test('published details render with a source link', () => {
  const html = venuesHtml(data, esc);
  assert.match(html, /Two wheelchair accessible family changerooms/);
  assert.ok(html.includes('href="https://www.nvrc.ca/facilities-fields/accessibility"'));
});

test('adaptive programs are recognised by the source wording', () => {
  assert.ok(isAdaptiveTitle('Harry Jerome Pool — $2 Accessible Public Swim Leisure Pool'));
  assert.ok(isAdaptiveTitle('Swim Adapted Lessons 3-12yrs'));
  assert.ok(!isAdaptiveTitle('Lynn Creek — Parent Participation Playtime'));
});
