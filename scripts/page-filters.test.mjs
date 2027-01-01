// The age and activity-type filters on the built page: what the calendar, the
// day view and the lists actually draw. The page script runs in a vm with a
// stand-in DOM, on made-up activities, in a copy of the repo.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { vancouverClock } from './now-next.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const copy = mkdtempSync(join(tmpdir(), 'page-'));
after(() => rmSync(copy, { recursive: true, force: true }));
for (const dir of ['scripts', 'site', 'data', 'package.json']) cpSync(join(root, dir), join(copy, dir), { recursive: true });
execFileSync(process.execPath, [join(copy, 'scripts', 'build.mjs')], { stdio: 'ignore' });
const script = [...readFileSync(join(copy, 'dist', 'index.html'), 'utf8').matchAll(/<script>\n([\s\S]*?)\n<\/script>/g)].at(-1)[1];

// Monday, January 11, 2027, early morning.
const NOW = new Date(2027, 0, 11, 6).getTime();

function loadPage(search, saved = {}, now = NOW) {
  const fake = () => {
    const attrs = {}, classes = new Set();
    return {
      innerHTML: '', textContent: '', dataset: {}, style: {},
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); return on; } },
      setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: (k) => attrs[k] ?? null, hasAttribute: (k) => k in attrs, removeAttribute: (k) => { delete attrs[k]; },
      addEventListener() {}, appendChild() {}, focus() {}, closest: () => null, contains: () => false, scrollIntoView() {},
      querySelector: () => null, querySelectorAll: () => [],
    };
  };
  const byId = new Map(), store = new Map(Object.entries(saved));
  const url = new URL(`https://example.org/${search}`);
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  // The history entries, so a test can see what Back would return to.
  const entries = [url.href];
  let context;
  const go = (to) => {
    const next = new URL(to, context.location.href);
    Object.assign(context.location, { href: next.href, search: next.search, hash: next.hash });
    return next.href;
  };
  context = vm.createContext({
    Date: FakeDate, URL, URLSearchParams, Intl, console,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    location: { href: url.href, search: url.search, hash: '', origin: url.origin, pathname: url.pathname, protocol: 'file:' },
    history: {
      replaceState: (_s, _t, to) => { entries[entries.length - 1] = go(to); },
      pushState: (_s, _t, to) => { entries.push(go(to)); },
    },
    scrollTo() {},
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    navigator: { userAgent: '' },
    getComputedStyle: () => ({ fontSize: '16px' }),
    document: {
      documentElement: fake(), activeElement: null, hidden: false,
      getElementById: (id) => byId.get(id) ?? byId.set(id, fake()).get(id),
      querySelector: () => null, querySelectorAll: () => [], addEventListener() {},
    },
  });
  context.window = Object.assign(context, { innerWidth: 390, addEventListener() {}, matchMedia: () => ({ matches: false }) });
  vm.runInContext(script, context);
  return { run: (code) => vm.runInContext(code, context), html: (id) => context.document.getElementById(id).innerHTML, store, entries };
}

const DAY = '2027-01-11';
const months = (min, max) => ({ ages: { min, max }, adultParticipates: false });
const special = (title, kind, ages) => ({ title, kind, ...ages, date: DAY, start: '10:00', end: '11:00', venue: 'Hall', source: 'nvrc' });
const card = (title, activityTypes, ages) => ({ title, activityTypes, ...ages, source: ['nvrc'], date: DAY, blurb: 'x', body: 'x', when: 'x' });
const EARLY = months(0, 71), SCHOOL = months(72, 155), TEEN = months(156, 227), ADULT = months(228, 779), SENIOR = months(780, null);

// One activity per group and type, plus the cards and camps.
const ACTIVITIES = [
  ['zz-early-gym', 'Gym playtime', EARLY],
  ['zz-school-swim', 'Pool swim', SCHOOL],
  ['zz-teen-fitness', 'Drop-in sport', TEEN],
  ['zz-adult-swim', 'Pool swim', ADULT],
  ['zz-senior-programs', 'Social', SENIOR],
];
const FIXTURES = `
  for (const list of [SESSIONS, SWIM_SESSIONS, SPECIAL_EVENTS, STANDING_RULES, CAMPS.camps, CAMPS.teen, CAMPS.lessons, HIGHLIGHTS.holidays, HIGHLIGHTS.signups]) list.length = 0;
  SPECIAL_EVENTS.push(...${JSON.stringify(ACTIVITIES.map(([t, k, a]) => special(t, k, a)))});
  CAMPS.camps.push(${JSON.stringify({ id: '1', title: 'zz-school-camp', venue: 'Hall', dates: [DAY], start: '09:00', end: '15:00', status: 'open', url: 'https://example.org/', ...SCHOOL })});
  SEASONS.periods = [{ id: 'zz', kind: 'school-break', start: '${DAY}', end: '${DAY}', area: 'north-vancouver', source: 'https://example.org/', checked: '${DAY}' }];
  HIGHLIGHTS.holidays.push(${JSON.stringify({ period: 'zz', ...card('zz-holiday-early-gym', ['gym'], EARLY) })});
  HIGHLIGHTS.signups.push(${JSON.stringify(card('zz-signup-senior-programs', ['programs'], SENIOR))});
  selectedDateStr = '${DAY}'; calCursor = { y: 2027, m: 0 };
  render();
`;
const ALL = [...ACTIVITIES.map((a) => a[0]), 'zz-school-camp', 'zz-holiday-early-gym', 'zz-signup-senior-programs'];
const VIEWS = ['dayDetail', 'printSheet', 'campList', 'holidayList', 'signupGrid'];
const shown = (page) => ALL.filter((title) => VIEWS.some((id) => page.html(id).includes(title)));

const CASES = {
  '': ALL,
  '?age=early': ['zz-early-gym', 'zz-holiday-early-gym'],
  '?age=school': ['zz-school-swim', 'zz-school-camp'],
  '?age=teen': ['zz-teen-fitness'],
  '?age=adult': ['zz-adult-swim'],
  '?age=senior': ['zz-senior-programs', 'zz-signup-senior-programs'],
  '?type=gym': ['zz-early-gym', 'zz-holiday-early-gym'],
  '?type=swim': ['zz-school-swim', 'zz-adult-swim'],
  '?type=fitness': ['zz-teen-fitness'],
  '?type=programs': ['zz-senior-programs', 'zz-school-camp', 'zz-signup-senior-programs'],
  '?age=school&type=swim': ['zz-school-swim'],
  '?age=school&type=programs': ['zz-school-camp'],
  '?age=senior&type=swim': [],
  // Several of a filter widen it; different filters narrow each other.
  '?age=early,school': ['zz-early-gym', 'zz-school-swim', 'zz-school-camp', 'zz-holiday-early-gym'],
  '?type=gym,fitness': ['zz-early-gym', 'zz-teen-fitness', 'zz-holiday-early-gym'],
  '?age=school,adult&type=swim': ['zz-school-swim', 'zz-adult-swim'],
};

for (const [search, expected] of Object.entries(CASES)) {
  test(`only matching activities are drawn for "${search || 'everything'}"`, () => {
    const page = loadPage(search);
    page.run(FIXTURES);
    assert.deepEqual(shown(page), ALL.filter((t) => expected.includes(t)));
    // The calendar day counts the same activities the day view lists.
    const onDay = expected.filter((t) => !/holiday|signup/.test(t)).length;
    const cell = new RegExp(`data-cal-date="${DAY}"[\\s\\S]*?class="cal-count">([^<]*)<`).exec(page.html('calRows'))[1];
    assert.equal(cell, String(onDay || '–'));
  });
}

test('the Up next card and the widget follow the type filter', () => {
  const gym = { day: 1, centre: 'zz-centre', label: 'Playtime', full: 'Hall', start: '09:00', end: '11:00', ...EARLY };
  const next = (search) => {
    const page = loadPage(search);
    page.run(`${FIXTURES} SESSIONS.push(${JSON.stringify(gym)}); render();`);
    return { hidden: page.run('document.getElementById("nextCard").classList.contains("hidden")'), widget: page.run('document.getElementById("wCentre").textContent') };
  };
  assert.deepEqual(next('?type=gym'), { hidden: false, widget: 'zz-centre' });
  assert.equal(next('?type=swim').hidden, true);
  assert.equal(next('?type=swim').widget, 'No gym times match these filters');
  // Turning the filter off brings the card back.
  const page = loadPage('?type=swim');
  page.run(`${FIXTURES} SESSIONS.push(${JSON.stringify(gym)}); render(); setFilter("type", []);`);
  assert.equal(page.run('document.getElementById("nextCard").classList.contains("hidden")'), false);
});

test('the choice is remembered in this browser', () => {
  const first = loadPage('');
  first.run('setFilter("type", ["swim"]); setFilter("age", ["school"]);');
  const again = loadPage('', Object.fromEntries(first.store));
  assert.equal(again.run('activeAges + " " + activeTypes'), 'school swim');
  // A link that names a filter replaces the saved one.
  assert.equal(loadPage('?type=gym', Object.fromEntries(first.store)).run('activeAges + " " + activeTypes'), ' gym');
});

// The start view reads North Vancouver's clock. Time zone data differs between
// Node versions on the winter offset, so take whichever one reads as `time`.
const vancouver = (time) => ['-07:00', '-08:00'].map((offset) => Date.parse(`${DAY}T${time}:00${offset}`))
  .find((instant) => vancouverClock(new Date(instant)).minutes === Number(time.slice(0, 2)) * 60 + Number(time.slice(3)));
const todayAt = (time, search = '') => {
  const page = loadPage(search, {}, vancouver(time));
  page.run(FIXTURES);
  return page;
};
const groups = (page) => {
  const out = {};
  for (const part of page.html('todayList').split('<h3 ').slice(1)) {
    const heading = part.slice(part.indexOf('>') + 1, part.indexOf(' <span'));
    out[heading] = ALL.filter((t) => part.includes(t));
  }
  return out;
};
const TIMED = [...ACTIVITIES.map((a) => a[0]), 'zz-school-camp'];

test('the start view moves activities from later today to on now to gone', () => {
  assert.deepEqual(groups(todayAt('08:00')), { 'Later today': TIMED });
  assert.deepEqual(groups(todayAt('09:30')), { 'On now': ['zz-school-camp'], 'Later today': TIMED.slice(0, -1) });
  assert.deepEqual(groups(todayAt('10:30')), { 'On now': TIMED });
  assert.deepEqual(groups(todayAt('11:00')), { 'On now': ['zz-school-camp'] });
});

test('swim courses are on their day, not on the start view', () => {
  const page = todayAt('10:30', '?type=swim');
  page.run(`CAMPS.lessons.push(${JSON.stringify({ id: '2', title: 'zz-course', venue: 'Hall', dates: [DAY], start: '10:00', end: '11:00', price: '$1', status: 'open', url: 'https://example.org/', ...SCHOOL })}); render();`);
  assert.doesNotMatch(page.html('todayList'), /zz-course/);
  assert.match(page.html('dayDetail'), /zz-course/);
});

test('the start view says when nothing is left today', () => {
  const page = todayAt('15:00');
  assert.deepEqual(groups(page), {});
  assert.match(page.html('todayList'), /Nothing left today/);
});

test('each group on the start view counts its activities', () => {
  const html = todayAt('09:30').html('todayList');
  assert.match(html, /class="today-now">On now <span class="today-count" aria-hidden="true">1<\/span><span class="sr-only">\(1 activity\)/);
  assert.match(html, new RegExp(`Later today <span class="today-count" aria-hidden="true">${TIMED.length - 1}<`));
});

test('the empty start view links to tomorrow, and offers to clear only filters that hide something', () => {
  const done = todayAt('15:00').html('todayList');
  assert.match(done, /href="\?day=20270112#calendar" data-open-day="2027-01-12"/);
  assert.doesNotMatch(done, /todayClear/);
  // Nothing is left for anyone at 15:00, so clearing would not help.
  assert.doesNotMatch(todayAt('15:00', '?age=senior').html('todayList'), /todayClear/);
  const page = todayAt('10:30', '?age=senior&type=swim');
  assert.match(page.html('todayList'), /id="todayClear"/);
  page.run('clearTodayFilters()');
  assert.deepEqual(groups(page), { 'On now': TIMED });
});

test('the start view follows the age, activity and cost choices, and no other filter', () => {
  assert.deepEqual(groups(todayAt('10:30', '?age=senior')), { 'On now': ['zz-senior-programs'] });
  assert.deepEqual(groups(todayAt('10:30', '?type=swim')), { 'On now': ['zz-school-swim', 'zz-adult-swim'] });
  assert.deepEqual(groups(todayAt('10:30', '?age=school&type=swim')), { 'On now': ['zz-school-swim'] });
  assert.deepEqual(groups(todayAt('10:30', '?source=sd44&days=0&time=evening&setting=outdoor')), { 'On now': TIMED });
  // "With an adult" sits in the Age menu, so it applies here too.
  assert.deepEqual(groups(todayAt('10:30', '?adult=1')), {});
  const page = todayAt('10:30');
  page.run('setFilter("age", ["teen"]);');
  assert.deepEqual(groups(page), { 'On now': ['zz-teen-fitness'] });
  page.run('setFilter("age", []); setFilter("type", ["fitness"]);');
  assert.deepEqual(groups(page), { 'On now': ['zz-teen-fitness'] });
});

test('the start view keeps only what is published as free or drop-in', () => {
  // Offers by title, so the result does not depend on data/join.json.
  const offers = `
    JOIN_DATA.offers['zz-free'] = { type: 'drop-in', price: 'Free' };
    JOIN_DATA.offers['zz-paid'] = { type: 'drop-in', price: '$5' };
    JOIN_DATA.offers['zz-book'] = { type: 'registration', price: 'Free' };
    JOIN_DATA.match.unshift({ title: 'zz-early-gym', offer: 'zz-free' }, { title: 'zz-school-swim', offer: 'zz-paid' }, { title: 'zz-teen-fitness', offer: 'zz-book' });
    render();`;
  const on = (search) => {
    const page = todayAt('10:30', search);
    page.run(offers);
    return groups(page)['On now'] ?? [];
  };
  assert.deepEqual(on('?free=1'), ['zz-early-gym', 'zz-teen-fitness']);
  assert.deepEqual(on('?dropin=1').filter((t) => /early|school-swim|teen/.test(t)), ['zz-early-gym', 'zz-school-swim']);
  assert.deepEqual(on('?free=1&dropin=1'), ['zz-early-gym']);
  // The choice comes back on the next visit.
  const first = loadPage('');
  first.run('setFilter("cost", ["free"]);');
  assert.equal(loadPage('', Object.fromEntries(first.store)).run('extra.free'), true);
});

test('the Your plan tab counts the saved picks', () => {
  const badge = (page) => [page.run('document.getElementById("planBadge").textContent'), page.run('document.getElementById("planBadge").classList.contains("hidden")')];
  const page = todayAt('10:30');
  assert.deepEqual(badge(page), ['', true]);
  page.run('togglePick(Object.keys(EVENT_REGISTRY)[0]);');
  assert.deepEqual(badge(page), ['1', false]);
  page.run('togglePick(picks[0].id);');
  assert.deepEqual(badge(page), ['', true]);
});

test('the start view lists the nearest first once the visitor shares a position', () => {
  const page = todayAt('10:30');
  page.run(`SPECIAL_EVENTS.length = 0; CAMPS.camps.length = 0; SPECIAL_EVENTS.push(...${JSON.stringify([
    { ...special('zz-delbrook', 'Social', ADULT), venue: 'Delbrook Community Recreation Centre' },
    { ...special('zz-ron-andrews', 'Social', ADULT), venue: 'Ron Andrews Community Recreation Centre' },
  ])}); render();`);
  const order = () => [...page.html('todayList').matchAll(/<bdi lang="en">(zz-[\w-]+)/g)].map((m) => m[1]);
  assert.deepEqual(order(), ['zz-delbrook', 'zz-ron-andrews']);
  assert.match(page.html('todayNear'), /data-near-me/);
  page.run("updateNearMe('on', { lat: 49.3142, lon: -123.001 });");
  assert.deepEqual(order(), ['zz-ron-andrews', 'zz-delbrook']);
});

test('a filter button names one choice and counts several', () => {
  const page = loadPage('?age=early');
  const label = (menu) => page.run(`document.getElementById('dd-label-${menu}').innerHTML`);
  assert.equal(label('age'), 'Age: 0–5');
  assert.equal(label('type'), 'Activity');
  page.run("setFilter('age', ['early', 'teen']); setFilter('type', ['swim']);");
  assert.equal(label('age'), 'Age · 2');
  assert.equal(label('type'), 'Activity: Swim');
  assert.equal(page.run('currentViewLink()').includes('age=early,teen&type=swim'), true);
});

test('a course left today is not something the filters are hiding', () => {
  const page = todayAt('15:00');
  page.run(`CAMPS.lessons.push(${JSON.stringify({ id: '2', title: 'zz-course', venue: 'Hall', dates: [DAY], start: '16:00', end: '17:00', price: '$1', status: 'open', url: 'https://example.org/', ...SCHOOL })}); render();`);
  assert.match(page.html('todayList'), /Nothing left today/);
  assert.doesNotMatch(page.html('todayList'), /todayClear/);
});

test('opening tomorrow leaves Today behind it for Back', () => {
  const page = todayAt('15:00');
  page.run('openDay("2027-01-12")');
  assert.deepEqual(page.entries.map((href) => href.replace('https://example.org/', '')), ['', '?day=20270112#calendar']);
});
