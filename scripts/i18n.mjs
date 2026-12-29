// Interface translations, shared by the page, the build and the tests. The
// strings live in site/i18n/<code>.json; the build replaces the English import
// below with the file's contents and inlines this module into site/app.js (see
// scripts/build.mjs), then adds the other languages with addDictionary().
//
// Only the page's own wording is translated. What providers publish (activity
// names, venues, prices, notes, quoted accessibility details) stays in English.
import EN from '../site/i18n/en.json' with { type: 'json' };

// `name` is written in the language itself. `locale` formats dates and times:
// always the Gregorian calendar and 0-9 digits, so a date or price reads the
// same here as on the provider's page.
export const LANGS = {
  en: { name: 'English', tag: 'en', dir: 'ltr', locale: 'en-US' },
  fa: { name: 'فارسی', tag: 'fa', dir: 'rtl', locale: 'fa-u-ca-gregory-nu-latn' },
  zh: { name: '简体中文', tag: 'zh-Hans', dir: 'ltr', locale: 'zh-Hans-u-ca-gregory-nu-latn' },
};

const DICTS = { en: EN };
export let lang = 'en';

export function addDictionary(code, dict) { DICTS[code] = dict; }

export function setLang(code) {
  lang = LANGS[code] && DICTS[code] ? code : 'en';
}

// True while the current language has not been checked by a fluent reader.
export function needsReview() {
  return lang !== 'en' && DICTS[lang]._meta?.status !== 'reviewed';
}

// The text for a key, with {name} placeholders filled. A plural entry is
// { one, other } and picks by params.n. Falls back to English, then the key.
// Strings may hold markup and are not escaped: escape anything dynamic before
// passing it in, and escape the result before putting it in an attribute.
export function tr(key, params = {}) {
  let s = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  if (typeof s === 'object') s = s[new Intl.PluralRules(LANGS[lang].tag).select(params.n)] ?? s.other;
  return s.replace(/\{(\w+)\}/g, (m, name) => params[name] ?? m);
}

const DATE_STYLES = {
  short: { month: 'short', day: 'numeric', year: 'numeric' },
  day: { weekday: 'long', month: 'long', day: 'numeric' },
  dayYear: { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' },
  dayShort: { weekday: 'short', month: 'short', day: 'numeric' },
  monthDay: { month: 'long', day: 'numeric' },
  monthDayShort: { month: 'short', day: 'numeric' },
  month: { month: 'long', year: 'numeric' },
  monthShort: { month: 'short' },
  weekday: { weekday: 'long' },
  weekdayShort: { weekday: 'short' },
  weekdayNarrow: { weekday: 'narrow' },
};
const formats = new Map();
function format(options) {
  const id = `${lang}:${JSON.stringify(options)}`;
  if (!formats.has(id)) formats.set(id, new Intl.DateTimeFormat(LANGS[lang].locale, options));
  return formats.get(id);
}

// A Date or a YYYY-MM-DD string, in one of the styles above.
export function fmtDate(date, style = 'short') {
  const d = typeof date === 'string' ? new Date(...date.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0))) : date;
  return format(DATE_STYLES[style]).format(d);
}

// Two YYYY-MM-DD strings as one range, the way the language writes it.
export function fmtDateRange(from, to) {
  const day = (ds) => new Date(...ds.split('-').map((n, i) => Number(n) - (i === 1 ? 1 : 0)));
  return format(DATE_STYLES.short).formatRange(day(from), day(to));
}

// An "HH:MM" time. English drops ":00" ("9 AM").
export function fmtTime(time) {
  const [h, m] = time.split(':').map(Number);
  if (lang !== 'en') return format({ hour: 'numeric', minute: '2-digit' }).format(new Date(2000, 0, 1, h, m));
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h >= 12 ? 'PM' : 'AM'}`;
}
