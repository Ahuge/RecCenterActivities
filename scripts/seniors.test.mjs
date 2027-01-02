import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { getEventsForDate } from './calendar.mjs';
import { isExercise, isSeniorAges, parseCapilanoSeniorAge, parseIcs, parseNvrcDropIns, parseNvrcProgram, reconcileDated, seniorKind, toSeniorEvent } from './seniors.mjs';
import { joinInfo } from './join.mjs';
import { ruleApplies } from './rules.mjs';

const calendarPage = (events) => `<script type="application/json" data-drupal-selector="drupal-settings-json">${JSON.stringify({ fullCalendarView: [{ calendar_options: JSON.stringify({ events }) }] })}</script>`;

test('reads an NVRC drop-in calendar entry', () => {
  const [s] = parseNvrcDropIns(calendarPage([{ title: '<div class="event-title"><strong>Men&#039;s Club</strong></div><div class="event-location">Parkgate Community Centre</div><div class="event-facility">Seniors Lounge</div>', url: '/programs-memberships/find-program/mens-club', start: '2027-01-05T10:30:00', end: '2027-01-05T12:30:00' }]));
  assert.deepEqual(s, { title: "Men's Club", date: '2027-01-05', start: '10:30', end: '12:30', location: 'Parkgate Community Centre', room: 'Seniors Lounge', url: 'https://www.nvrc.ca/programs-memberships/find-program/mens-club' });
  assert.deepEqual(parseNvrcDropIns('<html></html>'), []);
});

test('takes ages and fees from the program page, never guessing', () => {
  const p = parseNvrcProgram('Clients must hold a valid Parkgate Society Membership to enrol. Fees: $5.00 Age Range: 55+ Meets: Lounge');
  assert.deepEqual(p, { ages: { min: 660, max: null }, fee: '$5.00', membership: true });
  assert.ok(isSeniorAges(p.ages));
  const youth = parseNvrcProgram('Age Range: 10 to 18');
  assert.deepEqual(youth.ages, { min: 120, max: 227 });
  assert.equal(isSeniorAges(youth.ages), false);
  assert.equal(parseNvrcProgram('No age here').ages, null);
  assert.equal(isSeniorAges(null), false);
  assert.deepEqual(parseCapilanoSeniorAge('programs for seniors aged 55 and up.'), { min: 660, max: null });
  assert.equal(parseCapilanoSeniorAge('programs for seniors'), null);
});

test('reads the iCal feed as local times and flags text that disagrees', () => {
  const ics = [
    'BEGIN:VCALENDAR', 'BEGIN:VEVENT',
    'DTSTART;TZID=America/Toronto:20270105T130000', 'DTEND;TZID=America/Toronto:20270105T153000',
    'SUMMARY:Persian Community Circle',
    'DESCRIPTION:Persian Community Circle\\nTime: 1:00 PM to 3:00 PM\\nCost: By Do',
    ' nation\\nLocation: Canyon Room (1733 Lions Gate Lane) \\nCoffee\\, music.',
    'URL:https://www.capservices.ca/event/persian/2027-01-05/', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  const [s] = parseIcs(ics);
  assert.equal(s.date, '2027-01-05');
  assert.equal(s.start, '13:00');
  assert.equal(s.end, '15:30');
  assert.equal(s.cost, 'By Donation');
  assert.equal(s.location, 'Canyon Room (1733 Lions Gate Lane)');
  assert.match(s.timeNote, /1:00 PM to 3:00 PM/);
});

test('exercise classes are fitness classes; crafts are arts', () => {
  assert.ok(isExercise('Seniors Line Dancing'));
  assert.ok(isExercise('Pacers Walking Club'));
  assert.equal(isExercise('Daytime Dance'), false);
  assert.equal(seniorKind('Seniors Line Dancing'), 'Fitness class');
  assert.equal(seniorKind('Craft Circle'), 'Arts');
  assert.equal(seniorKind('Mah Jong'), 'Social');
});

const session = (title, date) => toSeniorEvent({ title, date, start: '10:00', end: '11:00', url: 'https://example.org/x' }, { host: 'H', sourceId: 'x', ages: { min: 660, max: null }, venue: ['Room'] });

test('reconciling drops past and delisted sessions and keeps the rest', () => {
  const other = { title: 'Other', date: '2026-01-01' };
  const before = [other, session('Past', '2026-12-28'), session('Gone', '2027-01-04'), session('Last day', '2027-01-08'), session('Later', '2027-02-01')];
  const found = [session('Kept', '2027-01-05'), session('New', '2027-01-08')];
  const titles = (r) => r.events.map((e) => e.title);
  const full = reconcileDated(before, found, { sourceId: 'x', today: '2026-12-29' });
  assert.deepEqual(titles(full), ['Other', 'Later — H', 'Kept — H', 'New — H']);
  assert.equal(full.through, '2027-01-08');
  // A capped feed may have cut its last day short.
  const capped = reconcileDated(before, found, { sourceId: 'x', today: '2026-12-29', partialLastDay: true });
  assert.ok(titles(capped).includes('Last day — H'));
  assert.deepEqual(reconcileDated(full.events, found, { sourceId: 'x', today: '2026-12-29' }).events, full.events);
});

test('holiday listings are flagged', () => {
  assert.match(session('Bridge', '2027-01-01').venue, /holiday; confirm/);
  assert.equal(session('Bridge', '2027-01-08').venue, 'Room');
});

const data = (name) => JSON.parse(readFileSync(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));
const onDay = (ds) => {
  const [y, m, d] = ds.split('-').map(Number);
  return getEventsForDate(new Date(y, m - 1, d), { sessions: [], swimSessions: [], specialEvents: [], specialUrls: {}, standingRules: data('standing-rules').rules.filter((r) => r.sourceId === 'silver-harbour'), ruleExceptions: {}, gymUrls: {}, ruleApplies, register: (e) => e, notices: [] }).map((e) => e.title);
};

test('Silver Harbour follows its published dates and holiday closures', () => {
  assert.ok(onDay('2027-01-05').includes('Cribbage — Silver Harbour'));
  assert.ok(onDay('2027-01-15').includes('Choir — Silver Harbour'));
  assert.ok(!onDay('2027-01-08').includes('Choir — Silver Harbour'));
  assert.deepEqual(onDay('2027-01-01'), []);
  assert.deepEqual(onDay('2027-02-15'), []);
  assert.ok(!onDay('2027-02-02').includes('Cribbage — Silver Harbour'));
});

test('Silver Harbour courses say to register; its drop-ins do not', () => {
  const type = (title) => joinInfo({ title: `${title} — Silver Harbour`, dateStr: '2027-01-12' }, data('join'))[0].type;
  assert.equal(type('Cribbage'), 'Drop-in');
  assert.equal(type('Tapestry'), 'Registration required');
  assert.equal(type('Men’s Club'), 'Registration required');
});
