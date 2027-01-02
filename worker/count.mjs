// Our own event counter, part of the report Worker: POST /count adds a page's
// event names to the day's totals, GET /counts reads them. Only totals are kept:
// no IP address, user agent, cookie, visitor id or time of day is read or
// stored. Setup: README.md in this directory.
import { AGE_GROUPS } from '../scripts/ages.mjs';
import { SETTINGS, TIMES } from '../scripts/filters.mjs';
import { LANGS } from '../scripts/i18n.mjs';
import { TABS } from '../scripts/tabs.mjs';
import { ACTIVITY_TYPES } from '../scripts/types.mjs';

// The provider chips and the areas (scripts/count.test.mjs checks both lists).
export const SOURCES = ['nvrc', 'sd44', 'thrive', 'parkgate', 'libraries', 'nsnh', 'capilano', 'seniors', 'community'];
export const AREA_IDS = ['north-vancouver', 'west-vancouver'];

const each = (prefix, values) => values.map((v) => `${prefix}/${v}`);

/* Every name that is counted. Anything else a request holds is ignored, so
   nobody can put their own words into the totals. */
export const COUNTED = new Set([
  'view/page', 'view/widget',
  ...each('tab', TABS),
  ...each('lang', Object.keys(LANGS)),
  'filter/clear', 'filter/adult', 'filter/free', 'filter/dropin',
  ...each('filter/age', Object.keys(AGE_GROUPS)),
  ...each('filter/type', ACTIVITY_TYPES),
  ...each('filter/source', SOURCES),
  ...each('filter/area', AREA_IDS),
  ...each('filter/day', ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']),
  ...each('filter/time', TIMES),
  ...each('filter/setting', SETTINGS),
  ...['save', 'calendar', 'book'].flatMap((action) => each(action, ACTIVITY_TYPES)),
]);

// Names taken from one request, and requests recorded in a day. The free plan
// allows 1,000 KV writes a day for the whole account, and the report form needs
// some of them. MAX_WRITES is not a hard limit: requests arriving together read
// the same total and each writes.
export const MAX_NAMES = 50;
export const MAX_WRITES = 500;
const KEEP_DAYS = 400;
const SHOWN_DAYS = 30;
const PREFIX = 'vancouverrec:';

const dayOf = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver' }).format(date);

async function record(request, env) {
  const raw = await request.text();
  if (raw.length > 2000) return;
  const sent = JSON.parse(raw);
  if (!Array.isArray(sent)) return;
  const names = sent.slice(0, MAX_NAMES).filter((name) => COUNTED.has(name));
  if (!names.length) return;
  const key = PREFIX + dayOf(new Date());
  // Read, add, write: two requests at the same moment can lose one's counts.
  const day = (await env.ANALYTICS.get(key, 'json')) ?? { writes: 0, counts: {} };
  if (day.writes >= MAX_WRITES) return;
  day.writes += 1;
  for (const name of names) day.counts[name] = (day.counts[name] ?? 0) + 1;
  await env.ANALYTICS.put(key, JSON.stringify(day), { expirationTtl: KEEP_DAYS * 86400 });
}

/* POST /count. Always answers 204 to an allowed origin: the page does not read
   the answer, and a failed count is simply lost. */
export async function count(request, env) {
  const origins = String(env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim());
  const origin = request.headers.get('Origin');
  if (!origin || !origins.includes(origin)) return new Response(null, { status: 403 });
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  try {
    if (env.ANALYTICS) await record(request, env);
  } catch (e) {
    console.error(e.name);
  }
  return new Response(null, { status: 204 });
}

/* GET /counts with "Authorization: Bearer <COUNTS_KEY>": the last 30 days. */
export async function summary(request, env) {
  if (!env.ANALYTICS || !env.COUNTS_KEY || request.headers.get('Authorization') !== `Bearer ${env.COUNTS_KEY}`) {
    return new Response(null, { status: 404 });
  }
  const now = Date.now();
  const dates = Array.from({ length: SHOWN_DAYS }, (_, i) => dayOf(new Date(now - i * 86400000)));
  const records = await Promise.all(dates.map((date) => env.ANALYTICS.get(PREFIX + date, 'json')));
  const days = {};
  const total = {};
  dates.forEach((date, i) => {
    if (!records[i]) return;
    days[date] = records[i].counts;
    for (const [name, n] of Object.entries(records[i].counts)) total[name] = (total[name] ?? 0) + n;
  });
  return new Response(JSON.stringify({ total, days }, null, 2), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}
