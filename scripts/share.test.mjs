import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NO_EXTRA_FILTERS } from './filters.mjs';
import { filtersFromQuery, planFromHash, planLink, viewLink, weekDates, weekSheetHtml } from './share.mjs';

const BASE = 'https://example.org/gym/';
const AGES = ['any', 'early'], SOURCES = ['nvrc'];

test('a view link carries the day and filters, and reads back the same', () => {
  const link = viewLink(BASE, { day: '2027-01-05', age: 'early', type: 'swim', adult: true, source: 'nvrc' });
  assert.equal(link, `${BASE}?day=20270105&age=early&type=swim&adult=1&source=nvrc`);
  assert.deepEqual(filtersFromQuery(new URL(link).search, AGES, SOURCES), { ...NO_EXTRA_FILTERS, age: ['early'], type: ['swim'], adult: true, source: ['nvrc'] });
  // Several of one filter travel under the same name.
  const many = viewLink(BASE, { age: ['early', 'teen'], source: ['nvrc', 'sd44'] });
  assert.match(many, /\?age=early,teen&source=nvrc,sd44$/);
  assert.deepEqual(filtersFromQuery(new URL(many).search, AGES, SOURCES).source, ['nvrc', 'sd44'].filter((s) => SOURCES.includes(s)));
  assert.equal(viewLink(BASE, {}), BASE);
});

test('unknown filters in a link show everything', () => {
  assert.deepEqual(filtersFromQuery('?age=__proto__&source=<x>&adult=yes', AGES, SOURCES), { ...NO_EXTRA_FILTERS, age: [], type: [], adult: false, source: [] });
});

test('a plan link holds pick ids in the fragment and reads back', () => {
  const picks = [{ id: 'gym-playtime-2027-01-05-lions-gate-09:30' }, { id: 'thrive-2027-01-06-baby-basics-13:00' }];
  const url = new URL(planLink(BASE, picks));
  assert.equal(url.search, '');
  assert.deepEqual(planFromHash(url.hash), [{ id: picks[0].id, dateStr: '2027-01-05' }, { id: picks[1].id, dateStr: '2027-01-06' }]);
});

test('a bad plan fragment is ignored, repeats merged and length capped', () => {
  assert.deepEqual(planFromHash('#venue-x'), []);
  assert.deepEqual(planFromHash('#plan=%E0%A4%A,nodate,'), []);
  assert.equal(planFromHash('#plan=a-2027-01-05-x,a-2027-01-05-x').length, 1);
  assert.equal(planFromHash(`#plan=${Array.from({ length: 150 }, (_, i) => `a-2027-01-05-${i}`).join(',')}`).length, 100);
});

test('the week runs Sunday to Saturday across a year end', () => {
  const week = weekDates('2026-12-31');
  assert.deepEqual([week[0], week[6], week.length], ['2026-12-27', '2027-01-02', 7]);
  assert.equal(weekDates('2026-12-27')[0], '2026-12-27');
  assert.equal(weekDates('2027-01-02')[0], '2026-12-27');
});

test('the weekly sheet lists each day, marks cancellations and escapes text', () => {
  const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;');
  const html = weekSheetHtml({
    title: 'Week', filters: 'Age: Any age', prices: ['Day visit: adult $1'], footer: ['Confirm'],
    days: [
      { label: 'Sunday', notices: ['Closed: a notice'], rows: [{ time: '9 AM', title: '<img> Songs &amp; Play', state: 'Cancelled', details: ['Venue', ''] }] },
      { label: 'Monday', notices: [], rows: [] },
    ],
  }, esc);
  assert.match(html, /CANCELLED: &lt;img> Songs &amp; Play/);
  assert.match(html, /Closed: a notice/);
  assert.match(html, /\[1\] Day visit: adult \$1/);
  assert.match(html, /Monday<\/h2><p>Nothing listed for these filters/);
});
