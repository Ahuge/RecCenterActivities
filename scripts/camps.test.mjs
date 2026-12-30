import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ageMatches } from './ages.mjs';
import { getEventsForDate, layoutTimeline } from './calendar.mjs';
import { calendarEntries, campBreaks, campEventsOn, dateRange, teenEventsOn, unpublishedSummer } from './camps.mjs';
import { addDictionary, setLang, tr } from './i18n.mjs';
import { joinInfo } from './join.mjs';
import { fetchCamps, fetchDropIns, parseAges, parseCourse, parseDropIn, parseRegistration } from './nvrc-youth.mjs';
import { upgradePick } from './picks.mjs';
import { planFromHash, planLink } from './share.mjs';

// A made-up camp running two weeks, weekdays only.
const camp = {
  id: 'C1', title: 'Camp Test 9-12yrs', venue: 'Delbrook Community Recreation Centre',
  dates: ['2027-07-05', '2027-07-06', '2027-07-07', '2027-07-08', '2027-07-09', '2027-07-12', '2027-07-13', '2027-07-14', '2027-07-15', '2027-07-16'],
  start: '08:45', end: '16:15', ages: { min: 108, max: 155 }, price: '$10.00', status: 'open', url: 'https://example.com/camp',
};
const ctx = {
  sessions: [], swimSessions: [], specialEvents: [], specialUrls: {}, standingRules: [], ruleExceptions: {},
  gymUrls: {}, notices: [], register: (e) => ({ ...e }), ruleApplies: () => false, noticeApplies: () => false,
  camps: [camp], teen: [], campEventsOn, teenEventsOn,
};
const on = (ds) => getEventsForDate(new Date(`${ds}T12:00:00`), ctx);

test('a multi-week camp is on every one of its calendar days and no others', () => {
  const days = [];
  for (let d = 1; d <= 31; d++) {
    const ds = `2027-07-${String(d).padStart(2, '0')}`;
    if (on(ds).length) days.push(ds);
  }
  assert.deepEqual(days, camp.dates);
});

test('the day view shows the camp as one date range, with where the day falls in it', () => {
  const [first] = on('2027-07-05');
  const [later] = on('2027-07-13');
  assert.equal(dateRange(later.dates), 'Jul 5\u2009–\u200916, 2027');
  assert.deepEqual([later.dayNumber, later.dayCount], [7, 10]);
  assert.deepEqual([later.type, later.kind, later.start, later.end], ['camp', 'Day camp', '08:45', '16:15']);
  assert.equal(later.centre, 'Delbrook');
  // One camp, so one pick, filed under the first day whichever day it was picked on.
  assert.equal(first.id, later.id);
  const pick = upgradePick(later);
  assert.equal(pick.dateStr, '2027-07-05');
  assert.equal(joinInfo(pick, { offers: {}, match: [], checked: '2027-07-01' })[0].price, '$10.00');
  const [info] = joinInfo(later, { offers: {}, match: [], checked: '2027-07-01' });
  assert.equal(info.type, 'Registration required');
  assert.equal(info.booking.url, camp.url);
  assert.equal(layoutTimeline([{ ...later, sMin: 525, eMin: 975 }])[0].cols, 1);
});

test('a saved camp pick follows the language switch', () => {
  addDictionary('zh', JSON.parse(readFileSync(new URL('../site/i18n/zh.json', import.meta.url), 'utf8')));
  const pick = upgradePick(on('2027-07-05')[0]);
  setLang('zh');
  const [info] = joinInfo(upgradePick(pick), { offers: {}, match: [], checked: '2027-07-01' });
  assert.deepEqual([info.booking.label, info.note], [tr('camps.register'), tr('camps.status.open')]);
  assert.notEqual(info.booking.label, 'Register with NVRC');
  setLang('en');
});

test('a picked camp can be shared, and goes to a calendar as each day left', () => {
  const [ev] = on('2027-07-13');
  assert.deepEqual(planFromHash(planLink('https://x/', [ev]).slice('https://x/'.length)), [{ id: ev.id, dateStr: '2027-07-05' }]);
  assert.equal(upgradePick(ev).endDate, '2027-07-16');
  const entries = calendarEntries(ev, '2027-07-13', (ds) => on(ds)[0]);
  assert.deepEqual(entries.map((e) => e.dateStr), ['2027-07-13', '2027-07-14', '2027-07-15', '2027-07-16']);
  assert.equal(new Set(entries.map((e) => e.id)).size, 4);
});

test('a closure notice for the centre closes the camp that day', () => {
  const closed = { ...ctx, notices: [{ type: 'closed', from: '2027-07-07', to: '2027-07-07' }], noticeApplies: () => true };
  assert.equal(getEventsForDate(new Date('2027-07-07T12:00:00'), closed)[0].state, 'closed');
});

test('date ranges across months and years', () => {
  assert.equal(dateRange(['2027-03-15']), 'Mar 15, 2027');
  const plain = (dates) => dateRange(dates).replace(/\s/g, ' ');
  assert.equal(plain(['2027-06-28', '2027-07-02']), 'Jun 28 – Jul 2, 2027');
  assert.equal(plain(['2026-12-28', '2027-01-01']), 'Dec 28, 2026 – Jan 1, 2027');
});

test('breaks group upcoming camps and say what is not published', () => {
  const little = { ...camp, id: 'C2', dates: ['2027-03-15'], ages: { min: 36, max: 71 } };
  const breaks = campBreaks([camp, little], '2027-01-01');
  assert.deepEqual(breaks.map((b) => [b.season, b.year, b.teens]), [['spring', 2027, false], ['summer', 2027, false]]);
  assert.equal(campBreaks([little], '2027-03-16').length, 0);
  assert.equal(unpublishedSummer([little], '2026-12-29'), 2027);
  assert.equal(unpublishedSummer([camp], '2026-12-29'), null);
});

const row = {
  EventId: 'e1', CourseId: '00441393', EventName: 'Camp Lynn Creek Winter Break 7-12yrs', Location: 'Lynn Creek Community Recreation Centre',
  Occurrences: [{ StartDate: '/Date(1798444800000)/' }, { StartDate: '/Date(1798531200000)/' }],
  FormattedStartTime: '08:45 AM', FormattedEndTime: '04:15 PM', PriceRange: '$237.28', BookButtonText: 'Closed',
  MinAge: 7, MinAgeMonths: null, MaxAge: 12, MaxAgeMonths: 12,
};

test('parseCourse keeps the dates, ages and price NVRC lists', () => {
  const c = parseCourse(row, 'W');
  assert.deepEqual(c.dates, ['2026-12-28', '2026-12-29']);
  assert.deepEqual([c.start, c.end, c.price, c.status], ['08:45', '16:15', '$237.28', 'closed']);
  assert.deepEqual(c.ages, { min: 84, max: 155 });
  assert.deepEqual(parseAges({ MinAge: 6, MinAgeMonths: 12, MaxAge: 12, MaxAgeMonths: 12 }), { min: 84, max: 155 });
  assert.deepEqual(parseAges({ NoAgeRestriction: true }), { min: null, max: null });
  assert.equal(parseCourse({ ...row, Occurrences: [] }, 'W'), null);
  assert.equal(parseCourse({ ...row, PriceRange: '' }, 'W').price, null);
});

test('a youth drop-in keeps its grades instead of guessing ages', () => {
  const s = parseDropIn({ EventId: 'e2', EventName: '$6 Youth Night Lynn Creek Saturday 6:30-8:30pm (Grade 6-9)', OccurrenceDate: '20270109', Location: 'Lynn Creek Community Recreation Centre', FormattedStartTime: '06:30 PM', FormattedEndTime: '08:30 PM', PriceRange: 'No fee', NoAgeRestriction: true }, 'W');
  assert.deepEqual([s.date, s.grades, s.price], ['2027-01-09', 'Grades 6-9', '$6']);
  const [ev] = teenEventsOn('2027-01-09', [s]);
  assert.equal(ev.type, 'teen');
  assert.equal(ageMatches(ev, 'school'), true);
  assert.equal(ageMatches(ev, 'teen'), true);
  assert.equal(ageMatches(ev, 'early'), false);
  assert.equal(ageMatches(ev, 'adult'), false);
  assert.equal(upgradePick({ ...ev, id: 'x' }).grades, 'Grades 6-9');
});

test('parseRegistration quotes the registration dates section', () => {
  const html = '<h2>Program registration dates</h2><h3>Spring program registration</h3><p>Opens Feb 9. Browse our programs in our <a>online registration system</a>.</p><h2>How to register for a program</h2>';
  assert.equal(parseRegistration(html), 'Spring program registration Opens Feb 9.');
  assert.equal(parseRegistration('<p>redesigned</p>'), null);
});

// Stands in for the booking system: a calendar page, then JSON endpoints.
function fakeBooking(replies) {
  const posts = [];
  const request = async (url, _timeout, _retries, init) => {
    if (!init) return { text: '<input name="__RequestVerificationToken" type="hidden" value="TOKEN" />', cookies: ['a=1; path=/'] };
    const body = Object.fromEntries(new URLSearchParams(init.body));
    posts.push({ url, body, cookie: init.headers.cookie });
    return { text: JSON.stringify(replies(url, body)) };
  };
  return { request, posts };
}

test('fetchCamps reads every service page by page, with the session cookie', async () => {
  const { request, posts } = fakeBooking((url, body) => (url.endsWith('Services') ? [{ Id: 's1' }] : { courses: body.page === '0' ? [row] : [] }));
  const camps = await fetchCamps(request, { widgetId: 'W', calendars: ['cal'] });
  assert.equal(camps.length, 1);
  assert.equal(posts[0].cookie, 'a=1');
  assert.equal(posts[1].body.__RequestVerificationToken, 'TOKEN');
  assert.equal(posts[1].body['values[0][Value]'], 's1');
  const broken = fakeBooking(() => ({ error: true }));
  await assert.rejects(fetchCamps(broken.request, { widgetId: 'W', calendars: ['cal'] }), /unexpected services/);
});

test('fetchDropIns follows nextKey and drops repeated sessions', async () => {
  const drop = { EventId: 'e2', EventName: 'Youth Centre (Grades 5+)', OccurrenceDate: '20270105', Location: 'Delbrook Community Recreation Centre', FormattedStartTime: '04:00 PM', FormattedEndTime: '08:00 PM' };
  const { request, posts } = fakeBooking((_url, body) => (body.after
    ? { classes: [{ ...drop, OccurrenceDate: '20270112' }], nextKey: '0001-01-01' }
    : { classes: [drop, { ...drop, EventId: 'e3' }], nextKey: '2027-01-11' }));
  const found = await fetchDropIns(request, { widgetId: 'W', calendars: ['cal'] });
  assert.deepEqual(found.map((s) => s.date), ['2027-01-05', '2027-01-12']);
  assert.equal(posts[1].body.after, '2027-01-11');
});

test('fetchDropIns reads past an empty fortnight and fails rather than cut a list short', async () => {
  const drop = { EventId: 'e2', EventName: 'Youth Centre (Grades 5+)', OccurrenceDate: '20270622', Location: 'Delbrook Community Recreation Centre', FormattedStartTime: '04:00 PM', FormattedEndTime: '08:00 PM' };
  const gap = fakeBooking((_url, body) => ({ classes: body.page === '1' ? [drop] : [], nextKey: body.page === '1' ? '0001-01-01' : '2027-06-22' }));
  assert.equal((await fetchDropIns(gap.request, { widgetId: 'W', calendars: ['cal'] })).length, 1);
  const endless = fakeBooking(() => ({ classes: [drop], nextKey: '2027-06-22' }));
  await assert.rejects(fetchDropIns(endless.request, { widgetId: 'W', calendars: ['cal'] }), /did not end/);
});
