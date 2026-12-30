// The translation files in site/i18n and scripts/i18n.mjs.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';
import { calendarKeyTarget } from './calendar.mjs';
import { addDictionary, fmtDate, fmtTime, LANGS, needsReview, setLang, tr } from './i18n.mjs';
import { PROVIDERS, providerFilters } from './providers/index.mjs';
import { fillNames } from './site-names.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const site = JSON.parse(read('data/site.json'));
const json = (code) => fillNames(JSON.parse(read(`site/i18n/${code}.json`)), site);
const en = json('en');
const others = Object.keys(LANGS).filter((code) => code !== 'en');
for (const code of others) addDictionary(code, json(code));
afterEach(() => setLang('en'));

const keys = (dict) => Object.keys(dict).filter((k) => k !== '_meta').sort();
const forms = (value) => (typeof value === 'string' ? [value] : Object.values(value));
const found = (value, re) => [...new Set(forms(value).join(' ').match(re) ?? [])].sort();

test('every language has every string, and no extra ones', () => {
  for (const code of others) assert.deepEqual(keys(json(code)), keys(en), code);
});

// A translation must not change a fact or break the page.
test('translations keep the placeholders, markup, links, prices and numbers', () => {
  for (const code of others) {
    const dict = json(code);
    for (const key of keys(en)) {
      const where = `${code} ${key}`;
      for (const re of [/\{\w+\}/g, /<\/?(?:a|strong|em|span)\b[^>]*>/g, /\$\d+/g]) assert.deepEqual(found(dict[key], re), found(en[key], re), where);
      // A translation may add numbers (month names are numbers in Chinese), never drop one.
      const numbers = found(dict[key], /\d+/g);
      for (const n of found(en[key], /\d+/g)) assert.ok(numbers.includes(n), `${where} lost the number ${n}`);
      for (const text of forms(dict[key])) assert.ok(text.trim(), where);
    }
  }
});

// Page copy holds schedule facts, so an English edit must not leave an old
// translation behind unnoticed.
test('every translation was made from the current English', () => {
  const stamps = json('source-hashes');
  const now = Object.fromEntries(keys(en).map((k) => [k, createHash('sha256').update(JSON.stringify(en[k])).digest('hex').slice(0, 8)]));
  const changed = keys(en).filter((k) => stamps[k] !== now[k]);
  assert.deepEqual(changed, [], 'English changed: update fa.json and zh.json, then run node scripts/i18n-stamp.mjs');
});

test('translations are marked until a fluent reader has checked them', () => {
  for (const code of others) {
    const meta = json(code)._meta;
    assert.ok(['machine-needs-review', 'reviewed'].includes(meta.status), code);
    if (meta.status === 'reviewed') assert.ok(meta.reviewedBy, `${code} needs reviewedBy`);
    setLang(code);
    assert.equal(needsReview(), meta.status !== 'reviewed');
  }
  setLang('en');
  assert.equal(needsReview(), false);
});

test('every provider with a filter chip in the registry is in the catalogue', () => {
  for (const { id, label } of providerFilters(PROVIDERS)) {
    if (label) continue; // brings its own English
    for (const key of [`source.${id}`, `hint.${id}`]) assert.ok(key in en, key);
  }
});

test('every key the code asks for exists', () => {
  const files = ['site/app.js', ...['ages', 'camps', 'freshness', 'join', 'nearby', 'share', 'venues'].map((f) => `scripts/${f}.mjs`)];
  for (const file of files) {
    for (const [, key] of read(file).matchAll(/\btr\('([\w.-]+)'/g)) assert.ok(key in en, `${file}: ${key}`);
  }
  for (const [, key] of read('site/index.html').matchAll(/data-i18n(?:-label)?="([^"]+)"/g)) assert.ok(key in en, key);
});

// Words written straight into the page would stay English in every language.
test('the page shell has no untranslated text outside lang="en" elements', () => {
  const html = read('site/index.html').replace(/<!--[\s\S]*?-->|<(script|style)\b[\s\S]*?<\/\1>|<!doctype[^>]*>/gi, '');
  const open = [];
  for (const [token, close, tag, attrs] of html.matchAll(/<(\/?)([\w-]+)([^>]*)>|[^<]+/g)) {
    if (!tag) {
      if (/\p{L}/u.test(token)) assert.ok(open.some((e) => /\blang="/.test(e.attrs)), `untranslated: ${token.trim()}`);
    } else if (close) open.pop();
    else if (!['meta', 'link', 'input', 'br'].includes(tag)) open.push({ tag, attrs });
    if (tag && !close) assert.doesNotMatch(attrs, /\s(aria-label|placeholder|title|alt)="/, `untranslated attribute on <${tag}>`);
  }
});

test('plurals, fallbacks and placeholders', () => {
  assert.equal(tr('day.badge', { n: 1 }), '1 thing on');
  assert.equal(tr('day.badge', { n: 2 }), '2 things on');
  assert.equal(tr('no.such.key'), 'no.such.key');
  setLang('nope');
  assert.equal(tr('cal.today'), 'Today');
});

test('dates use the Gregorian calendar and 0-9 digits in every language', () => {
  assert.equal(fmtDate('2026-12-08'), 'Dec 8, 2026');
  assert.equal(fmtTime('09:00'), '9 AM');
  assert.equal(fmtTime('13:30'), '1:30 PM');
  for (const code of others) {
    setLang(code);
    assert.match(fmtDate('2026-12-08'), /2026/, code);
    assert.match(fmtDate('2026-12-08'), /(?<!\d)8(?!\d)/, code);
    assert.match(fmtTime('13:30'), /:30/, code);
  }
});

test('Farsi is right-to-left and its arrow keys follow the grid', () => {
  assert.equal(LANGS.fa.dir, 'rtl');
  assert.equal(calendarKeyTarget('2026-12-29', 'ArrowLeft', true), '2026-12-30');
  assert.equal(calendarKeyTarget('2026-12-29', 'ArrowRight', true), '2026-12-28');
});

test('the interface wording has no emoji', () => {
  // Arrows and ticks are text symbols, not pictures.
  for (const code of ['en', ...others]) {
    for (const [key, value] of Object.entries(json(code))) {
      if (key !== '_meta') assert.doesNotMatch(forms(value).join(' ').replace(/[↗↓✓✕]/g, ''), /\p{Extended_Pictographic}/u, `${code} ${key}`);
    }
  }
});

test('the copy-day-link name starts with the words on its button', () => {
  // WCAG 2.5.3: voice control users say what they see.
  for (const code of ['en', ...others]) {
    const words = json(code);
    assert.ok(words['day.copy'].startsWith(words['day.copyShort']), code);
  }
});
