// The join refresh: parsers against trimmed copies of real responses
// (scripts/fixtures/join-pages.json, fetched 2026-12-29), and what happens
// when a source cannot be parsed or read.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { joinInfo } from './join.mjs';
import { JOIN_PARSERS } from './join-parsers.mjs';
import { applyRead, refreshJoin, updateClassPages } from './join-refresh.mjs';
import { stripHtml } from './parsers.mjs';

const pages = JSON.parse(readFileSync(new URL('./fixtures/join-pages.json', import.meta.url), 'utf8'));
const read = (id, fixture = id, html = pages[fixture]) => JOIN_PARSERS[id](
  { html, plain: stripHtml(html), url: 'https://www.nvrc.ca/x' },
  { classPages: [stripHtml(pages.lynnCreekClass)] },
);
const facts = ({ price, type }) => [price, type];

test('parsers read price and how to join from each source', () => {
  const expected = {
    playtime: ['$2 admission; each family pays for at least 1 child. Young siblings are free (under 6 or 12 months, depending on the centre)', 'drop-in'],
    toddlerAndMe: ['$5 per course date, no tax', 'registration'],
    northPole: ['$3 per person', 'registration'],
    enchantedDelbrook: ['$5', 'registration'],
    strongStart: ['Free', 'drop-in'],
    gooseParkgate: ['Free', 'registration'],
    easterBreakfast: ['$8 to $15', 'registration'],
    capilanoDropIn: ['By donation', 'drop-in'],
    monova: ['Pay what you can', 'either'],
    storytimeCity: [null, 'drop-in'],
  };
  for (const [id, want] of Object.entries(expected)) assert.deepEqual(facts(read(id)), want, id);
  for (const id of ['pancakes', 'learningTogether', 'babyBasics']) assert.deepEqual(facts(read(id, 'pancakes')), ['Free', 'drop-in'], id);
  for (const id of ['gooseCity', 'gooseWestVan']) assert.deepEqual(facts(read(id, 'gooseCity')), ['Free', 'registration'], id);
  for (const id of ['nsnhPlaygroup', 'sunshineSong']) assert.deepEqual(facts(read(id, 'nsnhPlaygroup')), ['Free', 'drop-in'], id);
  assert.match(read('babytime', 'babySocial').price, /^Free \(/);
});

test('swim day-visit rates are read with the dates they apply to', () => {
  const { price, booking } = read('swim');
  assert.deepEqual(price.map((p) => [p.from, p.to]), [['2026-01-05', '2027-01-03'], ['2027-01-04', undefined]]);
  assert.match(price[0].text, /adult \$7\.80, senior or student \$5\.86, youth \$4\.84, child \(3–12\) \$3\.82/);
  assert.match(price[1].text, /adult \$7\.96/);
  assert.match(booking.url, /calendarId=fabf60eb[^&]*&widgetId=/);
});

test('a half-readable source says so', () => {
  for (const id of ['parkgatePlaygroup', 'lynnmourPlaygroup']) {
    const got = read(id, 'parkgatePlaygroup');
    assert.match(got.price, /^Sources disagree: .*term ending December 17.*\$3/, id);
    assert.deepEqual(got.partial, ['price']);
  }
});

test('matching Lynnmour amounts are not reported as a disagreement', () => {
  const got = read('lynnmourPlaygroup', 'parkgatePlaygroup', pages.parkgatePlaygroup.replace(/(Lynnmour Indoor Drop-In Playgroup [\s\S]{0,300}?)\$3 per family/, '$1$$2 per family'));
  assert.equal(got.price, '$2 per family');
});

test('a page without the expected wording yields nothing, never a guess', () => {
  const html = '<p>Welcome. Parking is $4 and coffee is free.</p>';
  for (const [id, parse] of Object.entries(JOIN_PARSERS)) {
    assert.deepEqual(parse({ html, plain: stripHtml(html), url: 'https://www.nvrc.ca/x' }, { classPages: [] }), {}, id);
  }
});

test('a booking link is only taken from a known https host', () => {
  const html = pages.strongStart.replace(/href="[^"]*strongstart-registration[^"]*"/g, 'href="https://evil.example/strongstart-registration"');
  assert.equal(read('strongStart', 'strongStart', html).booking, undefined);
});

const hand = { name: 'X', price: '$1', type: 'drop-in', booking: null, source: 'https://www.nvrc.ca/x' };

test('values that were read replace the recorded ones; the rest stay, flagged manual', () => {
  const { offer, changed } = applyRead(hand, { read: { price: '$2' } }, '2027-02-01');
  assert.deepEqual([offer.price, offer.type, offer.manual, offer.checked, changed], ['$2', 'drop-in', ['type', 'booking'], '2027-02-01', ['price']]);
});

test('a quiet day changes nothing, and a lost parse keeps the value and its date', () => {
  const first = applyRead(hand, { read: { price: '$1', type: 'drop-in' } }, '2027-02-01').offer;
  assert.deepEqual(applyRead(first, { read: { price: '$1', type: 'drop-in' } }, '2027-02-02').offer, first);
  const lost = applyRead(first, { read: {} }, '2027-03-01').offer;
  assert.deepEqual([lost.price, lost.checked, lost.manual], ['$1', '2027-02-01', ['price', 'type', 'booking']]);
});

test('an unreadable source is recorded, not guessed at, and cleared once it reads', async () => {
  const join = { offers: { strongStart: { ...hand } } };
  const blocked = await refreshJoin(join, { fetchPage: async () => { throw new Error('HTTP 403'); }, classPages: [], today: '2027-02-01' });
  assert.deepEqual(blocked.unreadable, ['strongStart: HTTP 403']);
  assert.deepEqual([join.offers.strongStart.price, join.offers.strongStart.unreadable], ['$1', 'HTTP 403']);
  await refreshJoin(join, { fetchPage: async () => ({ html: pages.strongStart, plain: stripHtml(pages.strongStart) }), classPages: [], today: '2027-02-02' });
  assert.equal(join.offers.strongStart.price, 'Free');
  assert.equal(join.offers.strongStart.unreadable, undefined);
});

test('"not published" and "not checked" stay apart', () => {
  const offer = { ...hand, price: null, type: null, unchecked: ['type', 'booking'] };
  const silent = applyRead(offer, { read: { price: null } }, '2027-02-01').offer;
  const join = { checked: '2026-12-29', match: [{ title: 'X', offer: 'x' }], offers: { x: silent } };
  const [info] = joinInfo({ title: 'X', dateStr: '2027-02-01' }, join);
  assert.deepEqual([info.price, info.type, info.bookingMissing], ['not published', 'not checked', 'not checked']);
});

test('the page says where each fact came from', () => {
  const line = (offer) => joinInfo({ title: 'X', dateStr: '2027-02-01' }, { checked: '2026-12-29', match: [{ title: 'X', offer: 'x' }], offers: { x: offer } })[0].provenance;
  assert.equal(line(hand), 'Not read automatically: price, how to join, booking link (checked Dec 29, 2026).');
  assert.equal(line({ ...hand, manual: [] }), 'Read from the source by the daily check.');
  assert.equal(line({ ...hand, manual: ['booking'], checked: '2027-01-15' }), 'Not read automatically: booking link (checked Jan 15, 2027).');
  assert.equal(line({ ...hand, unreadable: 'HTTP 403' }), 'The source could not be read on the last check. Last checked Dec 29, 2026.');
});

test('class pages keep the latest term seen, and survive a failed fetch', () => {
  const join = { classPages: { b: { url: 'old-b', through: '2027-01-03' } } };
  updateClassPages(join, [
    { key: 'a', url: 'fall', through: '2027-01-03' },
    { key: 'a', url: 'winter', through: '2027-03-07' },
    { key: 'b', url: 'empty', through: undefined },
  ]);
  assert.deepEqual(join.classPages, { a: { url: 'winter', through: '2027-03-07' }, b: { url: 'old-b', through: '2027-01-03' } });
});

test('a source that is slow to answer does not hold up reads from other hosts', async () => {
  // Parsers are looked up by offer id, so these are real ids.
  const slow = 'https://slow.example/a';
  const fast = 'https://fast.example/b';
  const join = { offers: { gooseParkgate: { ...hand, source: slow }, strongStart: { ...hand, source: fast } } };
  const asked = [];
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  const done = refreshJoin(join, {
    fetchPage: async (url) => {
      asked.push(url);
      if (url === slow) await held;
      return { html: '', plain: '' };
    },
    classPages: [],
    today: '2027-02-01',
  });
  assert.deepEqual(asked, [slow, fast]);
  release();
  await done;
});

const storytime = { ...hand, price: null, source: 'https://www.nvcl.ca/calendar' };
const calendarDay = (date, slug, title = 'Baby storytime') => `<h2 id="d">${date}</h2><div class="eventinstance-card"><a href="/events/${slug}" class="link-black">${title}</a><span class="text-grey">10:15 am to 10:45 am</span></div>`;
async function refreshStorytime(sitePages) {
  const join = { offers: { storytimeCity: { ...storytime } } };
  const asked = [];
  const result = await refreshJoin(join, {
    fetchPage: async (url) => {
      asked.push(url);
      if (!(url in sitePages)) throw new Error('HTTP 404');
      return { html: sitePages[url], plain: stripHtml(sitePages[url]) };
    },
    classPages: [],
    today: '2027-01-16',
  });
  return { asked, offer: join.offers.storytimeCity, ...result };
}

test('storytime is read from a sitting the calendar currently lists', async () => {
  const calendar = storytime.source;
  const { asked, offer, unreadable } = await refreshStorytime({
    [calendar]: `<main>${calendarDay('Friday, January 15, 2027', 'past')}${calendarDay('Friday, January 22, 2027', 'off', 'CANCELLED: Baby storytime')}<a href="?page=1">2</a></main>`,
    [`${calendar}?page=1`]: `<main>${calendarDay('Friday, January 29, 2027', 'baby-storytime-97')}</main>`,
    'https://www.nvcl.ca/events/baby-storytime-97': pages.storytimeCity,
  });
  assert.deepEqual(unreadable, []);
  assert.deepEqual(asked, [calendar, `${calendar}?page=1`, 'https://www.nvcl.ca/events/baby-storytime-97']);
  assert.deepEqual([offer.type, offer.manual, offer.source], ['drop-in', ['booking'], calendar]);
});

test('with no storytime listed the recorded values stay, flagged manual', async () => {
  const { offer, unreadable } = await refreshStorytime({ [storytime.source]: '<main></main>' });
  assert.deepEqual(unreadable, []);
  assert.deepEqual([offer.type, offer.manual, offer.unreadable], ['drop-in', ['price', 'type', 'booking'], undefined]);
});
