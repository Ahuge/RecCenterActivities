// The one activity card (scripts/card.mjs), and that every view of the built
// page renders it. The page runs here against made-up activities and a stand-in
// DOM that only records what is written into it.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { audienceOf, cardHtml, shortPrice, tellApart, venueParts, withoutPrice } from './card.mjs';

const helpers = { esc: (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'), safeUrl: (u) => (/^https?:/.test(u ?? '') ? u : '') };
const joinWith = (offer) => ({ checked: '2027-01-01', match: [{ title: 'Yoga', offer: 'yoga' }], offers: { yoga: offer } });
const yoga = { id: 'yoga-1', title: 'Yoga <b>', kind: 'Social', venue: 'Delbrook', ages: { min: 228, max: null }, dateStr: '2027-01-05' };
const render = (activity, o = {}, offer = { type: 'drop-in', price: '$4' }) => cardHtml(activity, { context: 'day', join: joinWith(offer), timeHtml: '10–11', pickable: true, ...o }, helpers);
const primary = (html) => [...html.matchAll(/<(a|button)\b[^>]*class="[^"]*\bcard-primary\b[^>]*>(.*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]*>|↗/g, '').trim());

test('a card says title, time, venue, age band, price and how to join', () => {
  const html = render(yoga);
  for (const part of ['Yoga &lt;b&gt;', '10–11', 'Delbrook', '19+ yrs', 'Adults', '$4', 'Drop-in']) assert.ok(html.includes(part), part);
  assert.deepEqual(primary(html), ['+ Pick']);
});

test('what is not published is said, not left out or made up', () => {
  const html = render({ ...yoga, venue: '', ages: { min: null, max: null } }, { timeHtml: '' }, { type: null, price: null });
  for (const part of ['Venue not listed', 'Time not listed', 'Age not listed', 'Price: not published', 'How to join: not published']) assert.ok(html.includes(part), part);
});

test('the primary action is booking where registration is asked for', () => {
  const offer = { type: 'registration', price: '$4', booking: { label: 'Register here', url: 'https://example.org/r' } };
  assert.deepEqual(primary(render(yoga, {}, offer)), ['Register here']);
  assert.match(render(yoga, {}, offer), /data-pick-id="yoga-1"/);
  // The timeline has one button: saving.
  assert.deepEqual(primary(render(yoga, { compact: true }, offer)), ['+ Pick']);
  // Closed camp registration is not offered as the thing to do.
  assert.deepEqual(primary(render({ ...yoga, offer: { ...offer, noteKey: 'camps.status.closed' } })), ['+ Pick']);
});

test('a plan card adds to the calendar; a cancelled activity offers nothing new', () => {
  assert.deepEqual(primary(render(yoga, { context: 'plan', addable: true })), ['Add to calendar (.ics)']);
  assert.match(render(yoga, { context: 'plan' }), /data-remove-id="yoga-1"/);
  const off = { ...yoga, state: 'cancelled' };
  assert.doesNotMatch(render(off), /card-actions/);
  assert.match(render(off, { picked: true }), /data-pick-id/);
});

test('audience words come only from what is published', () => {
  assert.equal(audienceOf({ ages: { min: 0, max: 71 }, adultParticipates: true }).who, 'With an adult');
  assert.equal(audienceOf({ ages: { min: null, max: null }, source: ['seniors'] }).who, 'Seniors');
  assert.equal(audienceOf({ ages: { min: 72, max: 155 } }).who, 'Children & teens');
  assert.equal(audienceOf({ ages: { min: 192, max: null } }).who, '');
  assert.equal(audienceOf({}), null);
  // A library program listed for grown-ups, with no age published.
  assert.equal(audienceOf({ audience: 'adult', ages: { min: null, max: null } }).who, 'Adults');
});

test('a card is plain text: no emoji, and the time leads', () => {
  for (const html of [render(yoga), render(yoga, { compact: true })]) {
    assert.doesNotMatch(html, /\p{Extended_Pictographic}/u);
    assert.ok(html.indexOf('card-time') < html.indexOf('card-title'));
  }
});

/* The built page, run on fixtures: "today" is Mon Jan 4, 2027. */
const DAY = '2027-01-05';
const ages = { min: 0, max: 71 };
const PICK = `family-event-${DAY}-fixture-party-10:00`;
const TWINS = `family-event-${DAY}-fixture-twins-13:00`;
const FIXTURES = {
  SESSIONS: [{ day: 2, centre: 'Delbrook', label: 'Playtime', full: 'Delbrook Community Recreation Centre', start: '09:00', end: '10:00', ages, adultParticipates: true }],
  SWIM_SESSIONS: [], STANDING_RULES: [], NOTICES: [], RULE_EXCEPTIONS: {},
  SPECIAL_EVENTS: [...['Twin lanes', 'Twin quiet'].map((note) => ({ date: DAY, title: 'Fixture Twins', venue: `Delbrook · ${note}`, start: '13:00', end: '14:00', ages, adultParticipates: true, kind: 'Family event' })),
    { date: DAY, title: 'Fixture Party', venue: 'Delbrook', start: '10:00', end: '11:00', ages, adultParticipates: true, kind: 'Family event' },
    { date: DAY, title: 'Fixture Fair', venue: 'Delbrook', timeLabel: 'All day', ages: { min: null, max: null }, adultParticipates: false, kind: 'Community event', offer: { price: null, type: 'registration', booking: { labelKey: 'community.more', url: 'https://example.org/f' }, manual: [], unchecked: ['price'] } }],
  CAMPS: { registration: null, teen: [], camps: [{ id: 'c1', title: 'Fixture Camp', venue: 'Delbrook', dates: [DAY], start: '09:00', end: '12:00', ages: { min: 72, max: 131 }, price: '$10', url: 'https://example.org/c', status: 'open' }] },
  SEASONS: { periods: [{ id: 'zz', kind: 'school-break', start: DAY, end: DAY, area: 'north-vancouver', source: 'https://example.org/', checked: DAY }] },
  HIGHLIGHTS: {
    notice: null,
    holidays: [{ period: 'zz', title: 'Fixture Holiday', date: DAY, ages, adultParticipates: true, source: ['nvrc'], blurb: '10 AM', venueIds: ['delbrook'] }],
    signups: [{ title: 'Fixture Sign-up', when: 'Mondays', body: 'Body', ages, adultParticipates: true, source: ['nvrc'], venueIds: ['delbrook'] }],
  },
};
const page = {};
let built, context;

before(() => {
  execFileSync(process.execPath, [fileURLToPath(new URL('build.mjs', import.meta.url))]);
  let script = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8').split('<script>\n').at(-1).split('</script>')[0];
  for (const [name, value] of Object.entries(FIXTURES)) {
    const line = new RegExp(`^const ${name} = .*;$`, 'm');
    assert.match(script, line, name);
    script = script.replace(line, () => `const ${name} = ${JSON.stringify(value)};`);
  }
  const element = () => ({
    innerHTML: '', textContent: '', dataset: {}, style: {},
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute() {}, getAttribute: () => null, hasAttribute: () => false, removeAttribute() {},
    querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, appendChild() {}, contains: () => false, closest: () => null, focus() {}, scrollIntoView() {},
  });
  const byId = {};
  const getElementById = (id) => { byId[id] ??= element(); return byId[id]; };
  const stored = { 'vancouverrec-picks-v1': JSON.stringify([
    { id: PICK, dateStr: DAY, title: 'Fixture Party', venue: 'Delbrook' },
    { id: TWINS, dateStr: DAY, title: 'Fixture Twins', venue: 'Delbrook' },
  ]) };
  class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [2027, 0, 4, 8, 0])); }
  }
  const noop = () => {};
  context = vm.createContext({
    Date: FixedDate, URL, URLSearchParams, console, setTimeout: noop, clearTimeout: noop, setInterval: noop,
    document: { getElementById, documentElement: element(), body: element(), querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, createElement: element, activeElement: null },
    window: { innerWidth: 1000, addEventListener: noop, matchMedia: () => ({ matches: false }) },
    localStorage: { getItem: (k) => stored[k] ?? null, setItem: noop, removeItem: noop },
    location: { href: 'http://localhost/?day=20270105', search: '?day=20270105', origin: 'http://localhost', pathname: '/', hash: `#plan=${PICK}`, protocol: 'http:' },
    history: { replaceState: noop }, navigator: { userAgent: '' }, getComputedStyle: () => ({ fontSize: '16px' }),
  });
  vm.runInContext(script, context);
  built = byId;
  for (const id of Object.keys(byId)) page[id] = byId[id].innerHTML;
});

// Each card's markup, from its opening class to the next card's.
const cards = (html) => html.split(/(?=<(?:li|article|div) class="card[ "])/).filter((part) => /^<\w+ class="card[ "]/.test(part));

test('every view renders the same card', () => {
  const views = { nextBody: 'Delbrook — Playtime', dayDetail: 'Fixture Party', planList: 'Fixture Party', sharedPlan: 'Fixture Party', campList: 'Fixture Camp', holidayList: 'Fixture Holiday', signupGrid: 'Fixture Sign-up' };
  for (const [view, title] of Object.entries(views)) {
    const found = cards(page[view] ?? '').filter((c) => c.includes(title));
    assert.ok(found.length, `${view} has no card for ${title}`);
    for (const card of found) {
      for (const part of ['card-title', 'card-time', 'card-venue', 'Delbrook']) assert.ok(card.includes(part), `${view}: ${part}`);
      assert.match(card, /card-(price|meta)/, view);
      assert.match(card, /0–5 yrs|6–10 yrs/, view);
    }
  }
});

test('twins on a day keep the note that tells them apart on the row', () => {
  for (const [view, count] of Object.entries({ dayDetail: 2, planList: 1 })) {
    const found = cards(page[view]).filter((c) => c.includes('Fixture Twins') && !/card-compact/.test(c));
    assert.equal(found.length, count, view);
    for (const card of found) assert.match(rowText(card), /Twin (lanes|quiet)/, view);
  }
});

test('the day view has the timeline form and the full card, linked', () => {
  const html = page.dayDetail;
  assert.match(html, /class="card t-[a-z]+ card-compact[^"]*tl-ev/);
  assert.ok(html.includes(`data-card-link="card-day-${PICK}"`));
  assert.ok(html.includes(`id="card-day-${PICK}"`));
});

test('a community listing without a start time gets the full card only', () => {
  const [card, ...rest] = cards(page.dayDetail).filter((c) => c.includes('Fixture Fair'));
  assert.equal(rest.length, 0);
  for (const part of ['All day', 'Price: not checked', 'Organiser’s page']) assert.ok(card.includes(part), part);
});

test('cards for calendar activities offer Follow in their details', () => {
  for (const view of ['nextBody', 'dayDetail', 'sharedPlan', 'campList']) {
    const full = cards(page[view]).filter((c) => !/^<div class="card t-[a-z]+ card-compact/.test(c));
    assert.ok(full.length, view);
    for (const card of full) assert.match(card.split('<details')[1] ?? '', /data-follow="/, view);
  }
});

test('following from a shared plan updates its button', () => {
  assert.match(built.sharedPlan.innerHTML, /aria-pressed="false"[^>]*>Follow</);
  vm.runInContext("toggleFollow('activities', followKey('delbrook', 'Fixture Party'), { title: 'Fixture Party', venue: 'delbrook' }); refreshFollowing()", context);
  assert.match(built.sharedPlan.innerHTML, /aria-pressed="true"[^>]*>Following ✓</);
});

test('a long price note is cut to what it says; Details keeps the whole of it', () => {
  const short = (price) => shortPrice(price, (v) => v).replace(/<[^>]+>/g, '');
  assert.equal(short('$2'), '$2');
  assert.equal(short('$2 admission; each family pays for at least 1 child. Young siblings are free'), '$2');
  assert.equal(short('Day visit: adult $7.80, youth $4.84, child (3–12) $3.82, plus tax'), '$3.82–$7.80');
  assert.equal(short('Free (the library describes its children’s events as free)'), 'Free');
  assert.equal(short('Varies by program; shown with each activity. Membership is $35 a year'), 'Price varies');
  assert.equal(short('Sources disagree: the program guide says free; the web page says $3'), 'Price unclear: sources disagree');
  assert.equal(short('Shown with each session where NVRC publishes it'), '');
});

// The words on the row itself: what is under Details is not counted.
const rowText = (html) => html.split('<details')[0].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
const times = (text, part) => text.split(part).length - 1;

test('a row says its price once; the place line is the place, session notes are in Details', () => {
  const html = render({ ...yoga, venue: 'Delbrook · Gymnasium · $4 · Extended holiday session' }, { details: '<p>more</p>' });
  assert.equal(times(rowText(html), '$4'), 1);
  assert.match(html, /<p class="card-venue"><bdi lang="en">Delbrook · Gymnasium<\/bdi><\/p>/);
  assert.doesNotMatch(rowText(html), /Extended holiday session/);
  assert.match(html.split('<details')[1], /Extended holiday session/);
});

test('the price line takes the activity’s own price and way in where the offer names none', () => {
  const line = (venue, offer) => rowText(render({ ...yoga, venue }, {}, offer));
  const varies = { type: 'drop-in', price: 'Varies by program; shown with each activity' };
  assert.match(line('Hall · $5 drop-in · Membership required', varies), /\$5 · Drop-in · Membership required/);
  assert.match(line('Hall · By Donation – Drop-ins welcome!', varies), /By Donation · Drop-in/);
  assert.match(line('Hall · Free, pre-register', varies), /Free · Registration required/);
  assert.match(line('Hall · NVRC lists $3.00, $6.02, $8.19', { type: 'either', price: 'Shown with each session where NVRC publishes it' }), /\$3\.00–\$8\.19 · Drop-in or register ahead/);
});

test('the facts to scan for are pills; a gap in the record is plain words', () => {
  const free = render(yoga, { typeLabel: 'Social' }, { type: 'drop-in', price: 'Free' });
  assert.match(free, /<span class="pill pill-free"><bdi lang="en">Free<\/bdi><\/span>/);
  assert.match(free, /<span class="pill">Drop-in<\/span>/);
  assert.match(free, /<span class="card-tag card-kind">Social<\/span>/);
  assert.match(render(yoga), /<span class="fact-price"><bdi lang="en">\$4<\/bdi><\/span>/);
  assert.doesNotMatch(render(yoga, {}, { type: null, price: null }), /class="pill/);
  assert.match(render({ ...yoga, venue: 'Delbrook · Listed full' }), /class="card-note card-full"/);
});

test('a note to read before going stays on the row', () => {
  assert.match(rowText(render({ ...yoga, venue: 'Delbrook · $4 · Listed full' })), /Listed full/);
});

test('a price too long to shorten and naming no amount is not lost', () => {
  const html = render({ ...yoga, venue: 'MONOVA · Included with admission' }, {}, { type: null, price: 'Included with admission' });
  assert.match(rowText(html), /Included with admission/);
});

test('only other places with their hours join the place line', () => {
  assert.equal(venueParts('City Library · Two sittings 10:15 & 11:15 AM').place, 'City Library');
  const schools = 'Lynnmour 9:00–11:30 AM · Montroyal 9:30 AM–12:00 PM · Norgate 10:00 AM–12:30 PM';
  assert.equal(venueParts(`${schools} · Free`).place, schools);
});

test('the timeline form keeps a warning', () => {
  assert.match(render({ ...yoga, venue: 'Delbrook · $4 · Listed full' }, { compact: true }), /class="card-meta">.*Listed full/);
});

test('a session note stays on the row only to tell twins apart', () => {
  const a = { id: 'a', title: 'Swim', start: '10:00', end: '11:00', venue: 'Pool Centre · $2 · Lanes' };
  const b = { ...a, id: 'b', venue: 'Pool Centre · $2 · Quiet session' };
  assert.deepEqual(tellApart(a, [a, b]), ['Lanes']);
  assert.deepEqual(tellApart(a, [a, { ...b, start: '12:00' }]), []);
  // The page gives twins the same id.
  assert.deepEqual(tellApart(a, [a, { ...b, id: a.id }]), ['Lanes']);
  assert.match(rowText(render({ ...yoga, venue: a.venue }, { tellApart: ['Lanes'] })), /Lanes/);
  // A price that sets twins apart is already on the price line.
  assert.equal(times(rowText(render({ ...yoga, venue: 'Pool Centre · $4' }, { tellApart: ['$4'] })), '$4'), 1);
});

test('a holiday tag or sign-up time line does not repeat the price line', () => {
  const tag = { text: '$4', html: '<span class="tag">$4</span>' };
  assert.equal(times(rowText(render(yoga, { priceTag: tag })), '$4'), 1);
  assert.match(render(yoga, { priceTag: { text: 'Paid', html: '<span class="tag">Paid</span>' } }), />Paid</);
  const signUp = { text: 'Register · $68.94', html: '<span class="tag">Register · $68.94</span>' };
  const camp = { type: 'registration', price: '$68.94 for Dec 28–30' };
  assert.equal(times(rowText(render(yoga, { priceTag: signUp }, camp)), '$68.94'), 1);
  // A tag that says something the price line does not stays.
  assert.match(render(yoga, { priceTag: signUp }, { type: 'drop-in', price: '$68.94' }), />Register · \$68\.94</);
  assert.equal(withoutPrice('Registered · $68.94 total · Mon · Delbrook', '$68.94 for Dec 28–30'), 'Registered · Mon · Delbrook');
  assert.equal(withoutPrice('Free drop-in · Mondays', 'Free'), 'Mondays');
  assert.equal(withoutPrice('Registered · $8 child / $15 adult · Sat', '$8 to $15'), 'Registered · Sat');
  assert.equal(withoutPrice('Register · $5', 'not checked'), 'Register · $5');
});

test('every view’s row says its price once', () => {
  for (const [view, price] of Object.entries({ dayDetail: '$10', campList: '$10' })) {
    const card = cards(page[view]).find((c) => c.includes('Fixture Camp') && !/card-compact/.test(c));
    assert.equal(times(rowText(card), price), 1, view);
  }
});
