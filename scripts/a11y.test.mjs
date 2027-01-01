import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { calendarKeyTarget, fitHourPx } from './calendar.mjs';
import { COLOURS } from './types.mjs';

test('arrow keys move by a day or a week, across months and years', () => {
  assert.equal(calendarKeyTarget('2026-12-31', 'ArrowRight'), '2027-01-01');
  assert.equal(calendarKeyTarget('2027-01-01', 'ArrowLeft'), '2026-12-31');
  assert.equal(calendarKeyTarget('2026-12-29', 'ArrowDown'), '2027-01-05');
  assert.equal(calendarKeyTarget('2027-01-05', 'ArrowUp'), '2026-12-29');
});

test('Home and End go to the start and end of the Sunday-first week', () => {
  assert.equal(calendarKeyTarget('2026-12-29', 'Home'), '2026-12-27');
  assert.equal(calendarKeyTarget('2026-12-29', 'End'), '2027-01-02');
});

test('Page Up and Page Down change month without spilling into the next', () => {
  assert.equal(calendarKeyTarget('2027-01-31', 'PageDown'), '2027-02-28');
  assert.equal(calendarKeyTarget('2027-03-31', 'PageUp'), '2027-02-28');
  assert.equal(calendarKeyTarget('2026-12-15', 'PageDown'), '2027-01-15');
});

test('other keys are left to the browser', () => {
  for (const key of ['Tab', 'Enter', ' ', 'a']) assert.equal(calendarKeyTarget('2026-12-29', key), null);
});

test('the timeline grows until the tightest block fits, up to a limit', () => {
  assert.equal(fitHourPx([{ height: 40, minutes: 60 }], 60, 240), 60);
  assert.equal(fitHourPx([{ height: 96, minutes: 30 }, { height: 40, minutes: 60 }], 60, 240), 200);
  assert.equal(fitHourPx([{ height: 500, minutes: 30 }], 60, 240), 240);
  assert.equal(fitHourPx([], 60, 240), 60);
});

/* Contrast of the theme colour pairs, read from the stylesheet so a palette
   change that drops below WCAG AA (4.5:1 for text) fails here. */
const css = readFileSync(new URL('../site/styles.css', import.meta.url), 'utf8');
const tokens = (block) => Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
const light = tokens(css.match(/:root\{([^}]*)\}/)[1]);
const dark = { ...light, ...tokens(css.match(/prefers-color-scheme: dark\)\{\s*:root\{([^}]*)\}/)[1]) };

function ratio(a, b) {
  const lum = (hex) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

for (const [name, theme] of [['light', light], ['dark', dark]]) {
  test(`${name} theme text colours meet 4.5:1`, () => {
    const pairs = [
      ...['text', 'muted', 'brand', 'warn'].flatMap((fg) => ['bg', 'surface', 'surface-2', 'tint'].map((bg) => [theme[fg], theme[bg], `${fg} on ${bg}`])),
      [theme.bg, theme.text, 'bg on text (chosen chips and buttons)'],
      [theme['on-brand'], theme.brand, 'on-brand on brand'],
      [theme['on-band'], theme.band, 'on-band on band'],
      [theme['band-accent'], theme.band, 'band-accent on band'],
      [theme['on-warn'], theme.warn, 'on-warn on warn'],
    ];
    for (const [fg, bg, label] of pairs) assert.ok(ratio(fg, bg) >= 4.5, `${label} is ${ratio(fg, bg).toFixed(2)}:1`);
  });
}

for (const [name, theme] of [['light', light], ['dark', dark]]) {
  // The bars and dots are graphics, not text: WCAG asks 3:1 of them.
  test(`${name} theme activity colours meet 3:1`, () => {
    for (const kind of COLOURS) {
      for (const bg of ['bg', 'surface', 'tint']) assert.ok(ratio(theme[`type-${kind}`], theme[bg]) >= 3, `${kind} on ${bg} is ${ratio(theme[`type-${kind}`], theme[bg]).toFixed(2)}:1`);
    }
  });
}

test('only theme colours and no decoration: no gradients, web fonts, or shadows but the elevation tokens (and the chosen day’s ring)', () => {
  const colours = new Set([...css.slice(0, css.indexOf('#printSheet')).matchAll(/#[0-9A-Fa-f]{3,6}\b/g)].map((m) => m[0]));
  for (const hex of colours) assert.ok(Object.values(light).includes(hex) || Object.values(dark).includes(hex), `${hex} is not a theme token`);
  assert.doesNotMatch(css, /gradient|backdrop-filter|drop-shadow|text-shadow/);
  const allowed = ['var(--shadow-sm)', 'var(--shadow-md)', 'none', 'inset 0 0 0 2px var(--brand)'];
  for (const [, value] of css.matchAll(/box-shadow:([^;}]*)/g)) assert.ok(allowed.includes(value), `box-shadow:${value} is not an elevation token`);
  for (const name of ['--shadow-sm', '--shadow-md']) assert.equal(css.split(`${name}:`).length, 3, `${name} is defined for light and dark`);
  assert.doesNotMatch(readFileSync(new URL('../site/index.html', import.meta.url), 'utf8'), /fonts\.g/);
});

test('transitions run only for readers who have not asked for less motion', () => {
  const motion = css.match(/@media \(prefers-reduced-motion: no-preference\)\{\n[^\n]*\n\}/);
  assert.ok(motion);
  assert.doesNotMatch(css.replace(motion[0], ''), /transition|animation/);
});

test('the browser chrome matches the palette', () => {
  const html = readFileSync(new URL('../site/index.html', import.meta.url), 'utf8');
  const manifest = JSON.parse(readFileSync(new URL('../site/manifest.webmanifest', import.meta.url), 'utf8'));
  assert.ok(html.includes(`content="${light.band}" media="(prefers-color-scheme: light)"`));
  assert.ok(html.includes(`content="${dark.band}" media="(prefers-color-scheme: dark)"`));
  assert.equal(manifest.theme_color, light.band);
  assert.equal(manifest.background_color, light.bg);
});
