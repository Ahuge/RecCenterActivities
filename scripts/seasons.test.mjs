// School breaks and holidays (data/seasons.json): which period the section is
// about, that the built page follows the data in every language, and what the
// validator rejects. The page runs in a vm with a stand-in DOM, on a copy of
// the repo whose data each test may change.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { closedDays, liveNotes, noticesDuring, shownPeriod } from './seasons.mjs';
import { validateData } from './validate-data.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (dir, path) => JSON.parse(readFileSync(join(dir, path), 'utf8'));
const write = (dir, path, value) => writeFileSync(join(dir, path), `${JSON.stringify(value, null, 2)}\n`);

// The periods and what hangs off them are the tests' own, so that adding next
// year's break (or clearing out this one) is still a change to data only.
const period = (id, kind, start, end, more) => ({ id, kind, start, end, area: 'north-vancouver', district: 'SD44', source: 'https://www.sd44.ca/district/calendar/', checked: '2026-12-30', ...more });
const named = (en, fa, zh) => ({ name: { en, fa, zh } });
const SEASONS = {
  showDaysBefore: 21,
  periods: [
    period('winter-break-2026', 'school-break', '2026-12-18', '2027-01-05', { ...named('Winter break', 'تعطیلات زمستانی', '寒假'), recCentresClosed: ['2026-12-25'] }),
    period('pro-d-2027-02', 'pro-d', '2027-02-12', '2027-02-12'),
    period('spring-break-2027', 'school-break', '2027-03-15', '2027-03-29', named('Spring break', 'تعطیلات بهاری', '春假')),
  ],
};
const closure = (from, to, message, match) => ({ type: 'closed', from, to, message, url: 'https://www.sd44.ca/district/calendar/', match });
const NOTICES = {
  notices: [
    closure('2026-12-21', '2027-01-01', 'StrongStart is closed for winter break.', { ruleIds: ['strongStart'] }),
    closure('2026-12-21', '2027-01-03', 'No swims at Karen Magnussen.', { centres: ['Karen Magnussen'] }),
    closure('2027-03-15', '2027-03-29', 'StrongStart is closed for spring break.', { ruleIds: ['strongStart'] }),
  ],
};
const DATED_NOTES = { notes: [{ at: 'panel.nvrc.1', until: '2027-01-03', text: { en: 'Holiday swims note.', fa: 'یادداشت', zh: '说明' } }] };
const HOLIDAYS = [{ period: 'winter-break-2026', title: 'Winter highlight', blurb: 'Over the break.', always: true, date: '2026-12-21', expiresAfter: '2027-01-01' }];

const copies = [];
after(() => { for (const dir of copies) rmSync(dir, { recursive: true, force: true }); });
function copyRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'seasons-'));
  copies.push(dir);
  for (const name of ['scripts', 'site', 'data', 'package.json']) cpSync(join(root, name), join(dir, name), { recursive: true });
  write(dir, 'data/seasons.json', SEASONS);
  write(dir, 'data/notices.json', NOTICES);
  write(dir, 'data/dated-notes.json', DATED_NOTES);
  write(dir, 'data/highlights.json', { ...read(root, 'data/highlights.json'), holidays: HOLIDAYS });
  return dir;
}
function build(dir) {
  execFileSync(process.execPath, [join(dir, 'scripts', 'build.mjs')], { stdio: 'ignore' });
  return [...readFileSync(join(dir, 'dist', 'index.html'), 'utf8').matchAll(/<script>\n([\s\S]*?)\n<\/script>/g)].at(-1)[1];
}

// The page as it is on `day`, in `lang`.
function loadPage(script, day, lang = 'en') {
  const element = () => {
    const classes = new Set();
    return {
      innerHTML: '', textContent: '', dataset: {}, style: {},
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, on = !classes.has(c)) => { if (on) classes.add(c); else classes.delete(c); return on; } },
      setAttribute() {}, getAttribute: () => null, hasAttribute: () => false, removeAttribute() {},
      addEventListener() {}, appendChild() {}, focus() {}, closest: () => null, contains: () => false, scrollIntoView() {},
      querySelector: () => null, querySelectorAll: () => [],
    };
  };
  const byId = new Map();
  const byKey = ['cal.note', 'panel.sd44.0', 'panel.nvrc.1'].map((key) => Object.assign(element(), { dataset: { i18n: key } }));
  const now = new Date(`${day}T08:00:00`).getTime();
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const url = new URL('https://example.org/');
  const context = vm.createContext({
    Date: FakeDate, URL, URLSearchParams, Intl, console,
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0,
    location: { href: url.href, search: '', hash: '', origin: url.origin, pathname: '/', protocol: 'file:' },
    history: { replaceState() {} }, navigator: { userAgent: '' },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    getComputedStyle: () => ({ fontSize: '16px' }),
    document: {
      documentElement: Object.assign(element(), { dataset: { lang } }), activeElement: null, hidden: false,
      getElementById: (id) => byId.get(id) ?? byId.set(id, element()).get(id),
      querySelector: () => null, querySelectorAll: (selector) => (selector === '[data-i18n]' ? byKey : []), addEventListener() {},
    },
  });
  context.window = Object.assign(context, { innerWidth: 390, addEventListener() {}, matchMedia: () => ({ matches: false }) });
  vm.runInContext(script, context);
  const html = (id) => context.document.getElementById(id).innerHTML;
  return {
    html,
    hidden: context.document.getElementById('holidays').classList.contains('hidden'),
    text: (key) => byKey.find((el) => el.dataset.i18n === key).innerHTML,
    format: (ds) => vm.runInContext(`fmtDate(${JSON.stringify(ds)}, 'monthDayShort')`, context),
  };
}

const shipped = build(copyRepo());
const PARTS = ['holidaysHeading', 'holidaysBadge', 'tab-camps', 'holidaysIntro'];

test('the section is about the current period, else the next one near enough', () => {
  const data = SEASONS;
  const id = (day) => shownPeriod(data, day, [], 'north-vancouver')?.id ?? null;
  assert.equal(id('2026-12-30'), 'winter-break-2026');
  assert.equal(id('2027-01-05'), 'winter-break-2026');
  assert.equal(id('2027-01-06'), null);
  assert.equal(id('2027-01-22'), 'pro-d-2027-02');
  assert.equal(id('2027-03-20'), 'spring-break-2027');
  assert.equal(id('2027-07-01'), null);
  assert.equal(shownPeriod(data, '2026-12-30', ['west-vancouver']), null);
});

test('notices, closed days and dated notes follow their dates', () => {
  const notice = (from, to) => ({ from, to });
  const period = { start: '2027-03-15', end: '2027-03-29' };
  assert.deepEqual(noticesDuring([notice('2027-03-29', '2027-04-02'), notice('2027-03-01', '2027-03-14'), notice('2027-03-01', '2027-03-15')], period), [notice('2027-03-01', '2027-03-15'), notice('2027-03-29', '2027-04-02')]);
  assert.deepEqual(closedDays({ periods: [{ recCentresClosed: ['2026-12-25'] }, {}] }), ['2026-12-25']);
  const notes = { notes: [{ at: 'cal.note', until: '2027-01-03', text: { en: 'a', fa: 'b' } }] };
  assert.deepEqual(liveNotes(notes, 'cal.note', '2027-01-03', 'fa'), ['b']);
  assert.deepEqual(liveNotes(notes, 'cal.note', '2027-01-04', 'en'), []);
});

test('changing a period\'s dates changes the heading, badge, nav and intro in every language', () => {
  const dir = copyRepo();
  const data = read(dir, 'data/seasons.json');
  Object.assign(data.periods[0], { start: '2026-12-17', end: '2027-01-08' });
  write(dir, 'data/seasons.json', data);
  const changed = build(dir);
  for (const lang of ['en', 'fa', 'zh']) {
    const before = loadPage(shipped, '2026-12-30', lang), now = loadPage(changed, '2026-12-30', lang);
    const end = now.format('2027-01-08');
    for (const part of PARTS) {
      assert.ok(now.html(part).includes(end), `${lang} ${part}: ${now.html(part)}`);
      assert.ok(!before.html(part).includes(end), `${lang} ${part}`);
      assert.doesNotMatch(now.html(part), /\{\w+\}/, `${lang} ${part}`);
    }
    for (const part of ['holidaysHeading', 'tab-camps', 'holidaysIntro']) assert.ok(now.html(part).includes(now.format('2026-12-17')), `${lang} ${part}`);
  }
});

test('the section hides after the last period and shows spring break during it', () => {
  const after = loadPage(shipped, '2027-07-01');
  assert.equal(after.hidden, true);
  assert.doesNotMatch(after.html('tab-camps'), /tab-dates/);
  const spring = loadPage(shipped, '2027-03-20');
  assert.equal(spring.hidden, false);
  assert.equal(spring.html('holidaysHeading'), 'Spring break, Mar 15 – Mar 29');
  assert.equal(spring.html('holidaysBadge'), 'On now, until Mar 29');
  assert.match(spring.html('holidayClosures'), /StrongStart is closed for spring break/);
  // Another break's highlights stay with it.
  assert.equal(spring.html('holidayList'), '');
});

test('closures and dated notes are added to the source wording until they pass', () => {
  const winter = loadPage(shipped, '2026-12-30');
  assert.match(winter.text('panel.sd44.0'), /StrongStart is closed: Dec 21, 2026.*Jan 1, 2027/);
  assert.match(winter.text('panel.nvrc.1'), /Holiday swims note/);
  assert.match(winter.html('holidayClosures'), /Karen Magnussen/);
  const later = loadPage(shipped, '2099-07-01');
  assert.doesNotMatch(later.text('panel.sd44.0'), /is closed:|listed here until/);
  assert.doesNotMatch(later.text('panel.nvrc.1'), /Holiday swims note/);
});

test('the translations and page carry no dates', () => {
  const DATE = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.? \d|\d月|\d (ژانویه|فوریه|مارس|آوریل|مه(?![\p{L}])|ژوئن|ژوئیه|اوت|سپتامبر|اکتبر|نوامبر|دسامبر)/u;
  for (const lang of ['en', 'fa', 'zh']) {
    for (const [key, value] of Object.entries(read(root, `site/i18n/${lang}.json`))) {
      if (key !== '_meta') assert.doesNotMatch(JSON.stringify(value), DATE, `${lang} ${key}`);
    }
  }
});

test('the shipped data passes the validator', () => {
  assert.deepEqual(validateData(root).errors, []);
});

test('the validator checks periods, the highlights that name them, and past ones', () => {
  const dir = copyRepo();
  const run = (today = '2026-12-30') => validateData(dir, { today });
  assert.deepEqual(run().errors, []);
  const periodWarnings = (today) => run(today).warnings.filter((w) => w.includes('still has highlights'));
  assert.deepEqual(periodWarnings(), []);
  assert.match(periodWarnings('2027-01-06').join(), /winter-break-2026/);

  const data = read(dir, 'data/seasons.json');
  data.periods[1] = { ...data.periods[1], start: '2027-01-05', end: '2027-01-04' };
  data.periods[2] = { ...data.periods[2], start: '2027-01-01', end: '2027-01-02' };
  write(dir, 'data/seasons.json', data);
  const highlights = read(dir, 'data/highlights.json');
  highlights.holidays[0].period = 'no-such-break';
  write(dir, 'data/highlights.json', highlights);
  const errors = run().errors.join('\n');
  assert.match(errors, /end 2027-01-04 is before start/);
  assert.match(errors, /overlaps winter-break-2026/);
  assert.match(errors, /unknown period "no-such-break"/);
});
