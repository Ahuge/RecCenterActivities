// Tests for scripts/join.mjs and data/join.json.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { getEventsForDate } from './calendar.mjs';
import { joinInfo, joinOfferIds, joinText, sessionBookingUrls } from './join.mjs';
import { ruleApplies } from './rules.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const join = read('join');

const fixture = {
  match: [{ title: 'Priced', offer: 'a' }, { title: 'Silent', offer: 'b' }, { title: 'Blocked', offer: 'c' }],
  offers: {
    a: { price: [{ to: '2027-01-03', text: '$1' }, { from: '2027-01-04', text: '$2' }], type: 'drop-in', booking: { label: 'Book', url: 'https://example.org/b' } },
    b: { price: null, type: null, booking: null },
    c: { price: null, type: null, booking: null, unchecked: ['price', 'type', 'booking'] },
  },
};
const one = (title, dateStr = '2027-01-01') => joinInfo({ title, dateStr }, fixture)[0];

test('a dated price follows the activity date', () => {
  assert.equal(one('Priced', '2027-01-03').price, '$1');
  assert.equal(one('Priced', '2027-01-04').price, '$2');
});

test('unpublished and unchecked facts are told apart, and never left blank', () => {
  for (const [title, words] of [['Silent', 'not published'], ['Blocked', 'not checked'], ['Unknown', 'not checked']]) {
    const i = one(title);
    assert.deepEqual([i.price, i.type, i.booking, i.bookingMissing], [words, words, null, words]);
    assert.deepEqual(joinText([i]), [`Price: ${words}. How to join: ${words}. Booking link: ${words}`]);
  }
});

test('a weekly NVRC session links to its newest class page', () => {
  const urls = sessionBookingUrls({ nvrc: [{ centre: 'Lynn Creek', day: 0, start: '12:15', perfectMindClassIds: ['old', 'new'] }] });
  const title = 'Lynn Creek — Parent Participation Playtime';
  const [own] = joinInfo({ title, dateStr: '2027-01-03', start: '12:15' }, join, urls);
  assert.match(own.booking.url, /courseId=new$/);
  const [other] = joinInfo({ title, dateStr: '2027-01-04', start: '12:15' }, join, urls);
  assert.equal(other.booking.label, 'NVRC online booking');
  // The next Sunday is past the term the class pages were checked for.
  const [later] = joinInfo({ title, dateStr: '2027-01-10', start: '12:15' }, join, urls);
  assert.equal(later.booking.label, 'NVRC online booking');
});

test('every match points at an offer, and offers are complete', () => {
  for (const m of join.match) for (const id of [m.offer].flat()) assert.ok(join.offers[id], `${m.title}: ${id}`);
  for (const [id, o] of Object.entries(join.offers)) {
    for (const f of ['name', 'source']) assert.ok(o[f], `${id} needs ${f}`);
    for (const f of ['price', 'type', 'booking']) assert.ok(f in o, `${id} needs ${f}`);
    if (o.booking) assert.match(o.booking.url, /^https:/, id);
    if (o.assistance) assert.ok(join.assistance[o.assistance], id);
  }
});

// Runs over the live data, so it only asserts what stays true when the daily
// scrape adds a new title. The validator warns about titles with no offer.
test('every activity on the calendar says price, how to join and booking', () => {
  const events = read('events');
  const ctx = {
    ...events, standingRules: read('standing-rules').rules, ruleExceptions: read('rule-exceptions'),
    register: (e) => e, ruleApplies,
  };
  let seen = 0;
  for (let d = new Date(2026, 11, 1); d <= new Date(2027, 2, 31); d.setDate(d.getDate() + 1)) {
    for (const activity of getEventsForDate(d, ctx)) {
      for (const i of joinInfo(activity, join, sessionBookingUrls(read('sources')))) {
        assert.ok(i.price && i.type && (i.booking || i.bookingMissing), activity.title);
      }
      seen++;
    }
  }
  assert.ok(seen > 100);
});

test('card titles with HTML entities still match', () => {
  assert.deepEqual(joinOfferIds('Sunshine Song &amp; Play Time — NSNH', join), ['sunshineSong']);
});
