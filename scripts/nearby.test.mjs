import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { directionsHtml, distanceKm, distanceLabel, formatDistance, mapUrl, sortByDistance, transitUrl } from './nearby.mjs';
import { venuesHtml } from './venues.mjs';

const data = JSON.parse(readFileSync(new URL('../data/venues.json', import.meta.url), 'utf8'));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const venue = (id) => data.venues.find((v) => v.id === id);
const nearRonAndrews = { lat: 49.3142, lon: -123.0010 };

test('distance is the straight line in km', () => {
  // One degree of latitude is about 111 km.
  assert.ok(Math.abs(distanceKm({ lat: 49, lon: -123 }, { lat: 50, lon: -123 }) - 111.2) < 0.1);
  assert.equal(formatDistance(0.01), '100 m');
  assert.equal(formatDistance(0.44), '400 m');
  assert.equal(formatDistance(2.345), '2.3 km');
  assert.equal(formatDistance(14.6), '15 km');
});

test('nearest first, unlocated last, original order without a position', () => {
  const ids = (here) => sortByDistance(data.venues, here, (v) => v.location).map((v) => v.id);
  assert.deepEqual(ids(null), data.venues.map((v) => v.id));
  assert.equal(ids(nearRonAndrews)[0], 'ron-andrews');
  const unlocated = data.venues.filter((v) => !v.location).map((v) => v.id);
  assert.deepEqual(ids(nearRonAndrews).slice(-unlocated.length), unlocated);
  assert.equal(distanceLabel(null, nearRonAndrews), 'Distance unknown');
  assert.equal(distanceLabel(venue('ron-andrews').location, null), '');
});

test('links carry the venue address and no starting point', () => {
  const { location } = venue('delbrook');
  const map = new URL(mapUrl(location));
  assert.equal(map.searchParams.get('query'), '851 West Queens Rd, North Vancouver, BC');
  const transit = new URL(transitUrl(location));
  assert.deepEqual([...transit.searchParams.keys()], ['api', 'destination', 'travelmode']);
  assert.equal(transit.searchParams.get('travelmode'), 'transit');
  assert.match(directionsHtml(location, 'Delbrook', esc), /aria-label="Transit directions: Delbrook"/);
});

test('venue cards show addresses and links, and sort by distance when asked', () => {
  const usual = venuesHtml(data, esc);
  assert.match(usual, /931 Lytton Street/);
  assert.doesNotMatch(usual, / away\b/);
  const near = venuesHtml(data, esc, nearRonAndrews);
  assert.ok(near.indexOf('id="venue-ron-andrews"') < near.indexOf('id="venue-delbrook"'));
  assert.match(near, /100 m away/);
  // The position is never written into the page's links.
  assert.doesNotMatch(near, /49\.3142|123\.001\b/);
});

test('location is asked for only on a click, and never stored or sent', () => {
  const app = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');
  assert.equal(app.match(/getCurrentPosition/g).length, 1);
  assert.doesNotMatch(app, /watchPosition|XMLHttpRequest/);
  // Event counts (scripts/count.test.mjs) are the one use of sendBeacon.
  const events = app.slice(app.indexOf('/* ===== EVENT COUNTS'), app.indexOf('/* ===== END EVENT COUNTS'));
  assert.equal(app.match(/sendBeacon\(/g).length, 1);
  assert.match(events, /sendBeacon\(COUNTER_URL, body\)/);
  assert.doesNotMatch(events, /\bhere\b|coords/);
  // The page's one request of its own is the report form, which never sees the
  // position. The analytics beacon (scripts/analytics.test.mjs) is not given it.
  const report = app.slice(app.indexOf('/* ===== REPORT A MISTAKE'), app.indexOf('/* ===== END REPORT A MISTAKE'));
  assert.doesNotMatch(app.replace(report, ''), /\bfetch\(/);
  assert.doesNotMatch(report, /\bhere\b|nearMe|coords/);
  const counting = app.slice(app.indexOf('/* ===== USAGE COUNTS'), app.indexOf('/* ===== END USAGE COUNTS'));
  assert.match(counting, /cloudflareinsights/);
  assert.doesNotMatch(counting, /\bhere\b|coords/);
  const block = app.slice(app.indexOf('/* ===== NEAR ME'), app.indexOf('/* ===== END NEAR ME'));
  assert.match(block, /getCurrentPosition/);
  assert.doesNotMatch(block, /localStorage|sessionStorage|history\.|location\.(href|search|hash)/);
});
