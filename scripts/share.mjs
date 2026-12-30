// Share links and the printed weekly sheet. Pure: no DOM, no network. The
// build inlines this file into the page script (stripping the exports); its
// dependencies are scripts/i18n.mjs and scripts/filters.mjs.

import { NO_EXTRA_FILTERS, SETTINGS, TIMES } from './filters.mjs';
import { tr } from './i18n.mjs';
import { ACTIVITY_TYPES } from './types.mjs';

// Age groups that links and saved filters used before; 6–18 now spans two
// groups, so it falls back to everything.
const OLD_AGES = { under1: 'early', toddler: 'early', preschool: 'early' };

const FILTER_PARAMS = ['age', 'type', 'adult', 'source', 'days', 'time', 'free', 'dropin', 'setting', 'area'];

// Enough for months of picks, and a bound on what a pasted link can ask for.
const MAX_SHARED_PICKS = 100;

/* A link to one day with the current filters. `base` is the page address
   without its query or fragment. */
export function viewLink(base, { day, age = 'any', type = 'all', adult = false, source = 'all', area, days = [], times = [], free = false, dropin = false, setting = '' }) {
  const params = new URLSearchParams();
  if (day) params.set('day', day.replaceAll('-', ''));
  if (age !== 'any') params.set('age', age);
  if (type !== 'all') params.set('type', type);
  if (adult) params.set('adult', '1');
  if (source !== 'all') params.set('source', source);
  if (days.length) params.set('days', days.join(','));
  if (times.length) params.set('time', times.join(','));
  if (free) params.set('free', '1');
  if (dropin) params.set('dropin', '1');
  if (setting) params.set('setting', setting);
  // Passed only while the area filter is shown; "all" too, so that it wins
  // over the area the recipient last chose.
  if (area) params.set('area', area);
  // Commas are safe in a query, and a shared link reads better with them.
  const query = params.toString().replaceAll('%2C', ',');
  return query ? `${base}?${query}` : base;
}

/* The filters a link asks for; anything unknown falls back to showing all. */
export function filtersFromQuery(search, ageKeys, sourceKeys, areaKeys = [], settingKeys = SETTINGS) {
  const params = new URLSearchParams(search);
  const asked = params.get('age'), type = params.get('type'), source = params.get('source'), area = params.get('area'), setting = params.get('setting');
  const age = Object.hasOwn(OLD_AGES, asked ?? '') ? OLD_AGES[asked] : asked;
  const list = (key) => (params.get(key) ?? '').split(',');
  const days = list('days'), times = list('time');
  return {
    ...NO_EXTRA_FILTERS,
    days: [0, 1, 2, 3, 4, 5, 6].filter((d) => days.includes(String(d))),
    times: TIMES.filter((t) => times.includes(t)),
    free: params.get('free') === '1',
    dropin: params.get('dropin') === '1',
    setting: settingKeys.includes(setting) ? setting : '',
    age: ageKeys.includes(age) ? age : 'any',
    type: ACTIVITY_TYPES.includes(type) ? type : 'all',
    adult: params.get('adult') === '1',
    source: sourceKeys.includes(source) ? source : 'all',
    // Absent unless the link asks, so a remembered choice can apply.
    ...((area === 'all' || areaKeys.includes(area)) && { area }),
  };
}

/* The query to start from: a link that names any filter is taken as it is,
   otherwise the filters last chosen in this browser. */
export function startingQuery(search, saved) {
  const params = new URLSearchParams(search);
  return FILTER_PARAMS.some((key) => params.has(key)) ? search : (saved ?? '');
}

/* `href` with its filter parameters replaced, keeping the others. */
export function withFilters(href, filters) {
  const url = new URL(href);
  for (const key of FILTER_PARAMS) url.searchParams.delete(key);
  for (const [key, value] of new URL(viewLink('http://x/', { ...filters, day: '' })).searchParams) url.searchParams.set(key, value);
  return url.href.replaceAll('%2C', ',');
}

/* Saved picks travel as their ids in the fragment, which browsers do not send
   to the server. The other person's page looks each one up in its own
   schedule, so a link cannot put made-up activities in a plan. */
export function planLink(base, picks) {
  return `${base}#plan=${picks.slice(0, MAX_SHARED_PICKS).map((p) => encodeURIComponent(p.id)).join(',')}`;
}

/* [{ id, dateStr }] from a #plan= fragment, or [] when it is not one. */
export function planFromHash(hash) {
  if (!String(hash).startsWith('#plan=')) return [];
  const out = new Map();
  for (const part of hash.slice(6).split(',')) {
    let id = '';
    try { id = decodeURIComponent(part); } catch (_e) { continue; }
    const dateStr = /-(\d{4}-\d{2}-\d{2})-/.exec(id)?.[1];
    if (dateStr) out.set(id, { id, dateStr });
    if (out.size === MAX_SHARED_PICKS) break;
  }
  return [...out.values()];
}

/* The Sunday-to-Saturday week holding a date, like the calendar's rows. */
export function weekDates(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(y, m - 1, d - dow + i)).toISOString().slice(0, 10));
}

/* The printed sheet. days: [{ label, notices: [text], rows: [{ time, title,
   state, details: [text] }] }]; prices: the full text behind each
   "Price [n]" in the rows. Everything is escaped with `esc`. */
export function weekSheetHtml({ title, filters, days, prices = [], footer }, esc) {
  const text = (v) => esc(String(v ?? '').replaceAll('&amp;', '&'));
  const row = (r) => `<li><span class="ps-time">${text(r.time)}</span><span><strong dir="auto">${r.state ? `${text(r.state.toUpperCase())}: ` : ''}${text(r.title)}</strong>${r.details.filter(Boolean).map((d) => `<span class="ps-detail" dir="auto">${text(d)}</span>`).join('')}</span></li>`;
  const day = (d) => `<section class="ps-day"><h2>${text(d.label)}</h2>${d.notices.map((n) => `<p class="ps-notice">${text(n)}</p>`).join('')}${d.rows.length ? `<ul>${d.rows.map(row).join('')}</ul>` : `<p>${text(tr('print.nothing'))}</p>`}</section>`;
  const key = prices.length ? `<section class="ps-day"><h2>${text(tr('print.prices'))}</h2><ol>${prices.map((p, i) => `<li>[${i + 1}] ${text(p)}</li>`).join('')}</ol></section>` : '';
  return `<h1>${text(title)}</h1><p>${text(filters)}</p><div class="ps-days">${days.map(day).join('')}</div>${key}<p class="ps-footer">${footer.map(text).join('<br>')}</p>`;
}
