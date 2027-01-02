// Data integrity checks for data/*.json. Run: node scripts/validate-data.mjs
// (or: npm run validate). build.mjs runs it before building, and CI runs it
// on every push. Errors exit non-zero; warnings are printed but pass.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS } from './i18n.mjs';
import { joinOfferIds } from './join.mjs';
import { PROVIDERS } from './providers/index.mjs';
import { PERIOD_KINDS } from './seasons.mjs';
import { ACTIVITY_TYPES } from './types.mjs';
import { VENUE_FIELDS, venueFor } from './venues.mjs';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const KNOWN_SOURCES = new Set(PROVIDERS.map((p) => p.id));

function isRealDate(s) {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

// A venue's address and coordinates, or null with a note saying why not. The
// bounds catch swapped or mistyped coordinates (North Shore only).
function checkLocation(where, venue, sources, err) {
  const at = venue.location;
  if (at === null) {
    if (!venue.locationNote) err(where, 'a null location needs a locationNote');
    return;
  }
  if (!at?.address) err(where, 'location needs an address (or null with a locationNote)');
  if (!(at?.lat > 49.2 && at.lat < 49.5 && at.lon > -123.4 && at.lon < -122.8)) err(where, 'location lat/lon is not on the North Shore');
  if (!sources?.[at?.source]) err(where, `unknown location source ${JSON.stringify(at?.source)}`);
}

// The site name and the areas (data/site.json). Returns the area ids.
function checkSite(root, err) {
  let site;
  try { site = JSON.parse(readFileSync(join(root, 'data', 'site.json'), 'utf8')); }
  catch (e) { err('data/site.json', `unreadable: ${e.message}`); return new Set(); }
  for (const f of ['name', 'nameAccent', 'shortName', 'widgetName']) if (!site[f]) err('data/site.json', `missing ${f}`);
  // The report form (worker/README.md): both values, or neither to leave it off.
  const { endpoint = '', turnstileSiteKey = '' } = site.report ?? {};
  if (!endpoint !== !turnstileSiteKey) err('data/site.json report', 'set both endpoint and turnstileSiteKey, or neither');
  if (endpoint && !String(endpoint).startsWith('https://')) err('data/site.json report', 'endpoint must be an https:// address');
  // Empty or absent turns usage counting off.
  if (!/^([0-9a-f]{32})?$/.test(site.cloudflareAnalyticsToken ?? '')) err('data/site.json', 'cloudflareAnalyticsToken must be the 32-character Web Analytics beacon token alone, not the snippet');
  if (!/^(https:\/\/[^\s/]+\/count)?$/.test(site.usageCounter ?? '')) err('data/site.json', 'usageCounter must be empty or the https address of the Worker, ending in /count');
  const ids = new Set((site.areas ?? []).map((a) => a.id));
  for (const a of site.areas ?? []) if (!a.id || !a.name) err('data/site.json areas', 'each area needs an id and a name');
  if (!ids.has(site.homeArea)) err('data/site.json', `homeArea ${JSON.stringify(site.homeArea)} is not one of the areas`);
  return ids;
}

// Venue accessibility (data/venues.json): every published item needs a source
// link. Every venue has an area and a provider, and every activity a venue (the
// scraper refuses to add one that does not, so a daily run cannot break this).
function checkVenues(root, events, rules, highlights, areas, err) {
  let data;
  try { data = JSON.parse(readFileSync(join(root, 'data', 'venues.json'), 'utf8')); }
  catch (e) { err('data/venues.json', `unreadable: ${e.message}`); return; }
  if (!isRealDate(data.checked)) err('data/venues.json', `bad checked date ${data.checked}`);
  for (const [id, s] of Object.entries(data.sources ?? {})) {
    if (!s.title || !/^https:\/\//.test(s.url ?? '')) err(`data/venues.json sources.${id}`, 'needs a title and an https url');
  }
  const checkItems = (where, items) => {
    if (!Array.isArray(items)) { err(where, 'must be an array (empty when unknown)'); return; }
    for (const item of items) {
      if (!(item.text || item.name)) err(where, 'item needs text or name');
      if (!data.sources?.[item.source]) err(where, `unknown source ${JSON.stringify(item.source)}`);
    }
  };
  checkItems('data/venues.json general.support', data.general?.support);
  checkItems('data/venues.json general.programs', data.general?.programs);
  const ids = new Set();
  for (const [i, v] of (data.venues ?? []).entries()) {
    const where = `data/venues.json venues[${i}] (${v.id ?? '?'})`;
    if (!v.id || !v.name || !Array.isArray(v.match) || !v.match.length) err(where, 'missing id/name/match');
    if (ids.has(v.id)) err(where, `duplicate id ${v.id}`);
    ids.add(v.id);
    checkLocation(where, v, data.sources, err);
    if (!areas.has(v.area)) err(where, `unknown area ${JSON.stringify(v.area)}`);
    if (!KNOWN_SOURCES.has(v.provider)) err(where, `unknown provider ${JSON.stringify(v.provider)}`);
    for (const key of VENUE_FIELDS) checkItems(`${where} ${key}`, v[key]);
  }
  if (hasBadShape(data)) return;
  const listed = [
    ...(events.sessions ?? []).map((s) => ({ venue: s.full, title: s.centre })),
    ...(events.swimSessions ?? []).map((s) => ({ venue: s.full, title: s.centre })),
    ...(events.specialEvents ?? []),
    ...rules,
  ];
  const items = [...(highlights?.holidays ?? []).filter((h) => !h.always), ...(highlights?.signups ?? [])];
  for (const item of [...listed, ...items]) {
    for (const id of item.venueIds ?? []) if (!ids.has(id)) err('data/venues.json', `"${item.title}" names unknown venue ${JSON.stringify(id)}`);
  }
  // Day camps and teen drop-ins need a venue too (validateData checks their shape).
  try {
    const { camps = [], teen = [], lessons = [], fitness = [] } = JSON.parse(readFileSync(join(root, 'data', 'camps.json'), 'utf8'));
    listed.push(...camps, ...teen, ...lessons, ...fitness);
  } catch {}
  const unmatched = new Set([...listed, ...items].filter((e) => !venueFor(e, data.venues)).map((e) => e.venue ?? e.title));
  for (const venue of unmatched) err('data/venues.json', `no venue entry for ${JSON.stringify(venue)}`);
}

const LANGUAGES = Object.keys(LANGS);

// School breaks and holidays (data/seasons.json), the highlights that belong
// to them and the dated notes. `today` is for the past-period warning.
function checkSeasons(root, highlights, areas, today, err, warn) {
  const read = (file) => {
    try { return JSON.parse(readFileSync(join(root, file), 'utf8')); }
    catch (e) { err(file, `unreadable: ${e.message}`); return null; }
  };
  const translated = (value) => LANGUAGES.every((l) => typeof value?.[l] === 'string' && value[l]);
  const data = read('data/seasons.json');
  if (data) {
    const ids = new Set();
    const periods = data.periods ?? [];
    for (const [i, p] of periods.entries()) {
      const where = `data/seasons.json periods[${i}] (${p.id ?? '?'})`;
      if (!p.id || ids.has(p.id)) err(where, `missing or duplicate id ${p.id}`);
      ids.add(p.id);
      if (!PERIOD_KINDS.includes(p.kind)) err(where, `kind must be one of ${PERIOD_KINDS.join(', ')}`);
      if (!isRealDate(p.start) || !isRealDate(p.end)) err(where, 'bad start/end date');
      else if (p.end < p.start) err(where, `end ${p.end} is before start ${p.start}`);
      if (!areas.has(p.area)) err(where, `unknown area ${JSON.stringify(p.area)}`);
      if (!/^https:\/\//.test(p.source ?? '')) err(where, 'needs the https source url');
      if (!isRealDate(p.checked)) err(where, `bad checked date ${p.checked}`);
      for (const f of ['name', 'note']) if (p[f] !== undefined && !translated(p[f])) err(where, `${f} needs ${LANGUAGES.join(', ')}`);
      for (const l of p.links ?? []) if (!l.title || !/^https:\/\//.test(l.url ?? '')) err(where, 'a link needs a title and an https url');
      for (const ds of p.recCentresClosed ?? []) if (!isRealDate(ds) || ds < p.start || ds > p.end) err(where, `recCentresClosed ${ds} is not a date in the period`);
      for (const q of periods.slice(0, i)) {
        if (q.area === p.area && p.start <= q.end && q.start <= p.end) err(where, `overlaps ${q.id} in ${p.area}`);
      }
      if (p.end < today && (highlights?.holidays ?? []).some((h) => h.period === p.id)) warn(where, `ended ${p.end} and still has highlights`);
    }
    for (const [i, h] of (highlights?.holidays ?? []).entries()) {
      if (!ids.has(h.period)) err(`data/highlights.json holidays[${i}] (${h.title ?? '?'})`, `unknown period ${JSON.stringify(h.period)}`);
    }
  }
  const notes = read('data/dated-notes.json');
  // The catalogue belongs to the code, not to the data being checked.
  const keys = JSON.parse(readFileSync(new URL('../site/i18n/en.json', import.meta.url), 'utf8'));
  for (const [i, n] of (notes?.notes ?? []).entries()) {
    const where = `data/dated-notes.json notes[${i}]`;
    if (!(n.at in keys)) err(where, `unknown translation key ${JSON.stringify(n.at)}`);
    if (!isRealDate(n.until)) err(where, `bad until date ${n.until}`);
    if (!translated(n.text)) err(where, `text needs ${LANGUAGES.join(', ')}`);
  }
}

const hasBadShape = (data) => !Array.isArray(data.venues) || data.venues.some((v) => !Array.isArray(v.match));

export function validateData(root, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const errors = [];
  const warnings = [];
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

  let sources, events, exceptions = {};
  try { sources = JSON.parse(readFileSync(join(root, 'data', 'sources.json'), 'utf8')); }
  catch (e) { err('data/sources.json', `unreadable: ${e.message}`); return { errors, warnings }; }
  try { events = JSON.parse(readFileSync(join(root, 'data', 'events.json'), 'utf8')); }
  catch (e) { err('data/events.json', `unreadable: ${e.message}`); return { errors, warnings }; }
  try { exceptions = JSON.parse(readFileSync(join(root, 'data', 'rule-exceptions.json'), 'utf8')); }
  catch (e) { if (e.code !== 'ENOENT') err('data/rule-exceptions.json', `unreadable: ${e.message}`); }

  // NVRC registry and sessions must match by (centre, day, start). A session
  // not in the registry is read from the playtime listing, if one is named.
  const key = (s) => `${s.centre}|${s.day}|${s.start}`;
  const sessionKeys = new Set((events.sessions ?? []).map(key));
  for (const [i, w] of (sources.nvrc ?? []).entries()) {
    if (!sessionKeys.has(key(w))) err(`data/sources.json nvrc[${i}]`, `no matching session in events.json for ${w.centre} day ${w.day} ${w.start}`);
  }
  const wiredKeys = new Set((sources.nvrc ?? []).map(key));
  const listing = (sources.nvrcBooking ?? []).some((b) => b.list === 'playtime');
  for (const [i, s] of (events.sessions ?? []).entries()) {
    if (!listing && !wiredKeys.has(key(s))) err(`data/events.json sessions[${i}]`, `no wired source in sources.json for ${s.centre} day ${s.day} ${s.start}`);
  }

  const checkTime = (where, start, end) => {
    if (start !== undefined && !TIME_RE.test(start)) err(where, `bad start time ${JSON.stringify(start)}`);
    if (end !== undefined && !TIME_RE.test(end)) err(where, `bad end time ${JSON.stringify(end)}`);
    if (TIME_RE.test(start ?? '') && TIME_RE.test(end ?? '') && start >= end) err(where, `start ${start} is not before end ${end}`);
  };
  // ages: whole months, inclusive, null = open end (see scripts/ages.mjs).
  const checkAges = (where, item) => {
    const { ages, adultParticipates } = item;
    const bound = (v) => v === null || (Number.isInteger(v) && v >= 0);
    if (!ages || !bound(ages.min) || !bound(ages.max)) err(where, 'ages must be { min, max } in whole months, null for an open end');
    else if (ages.min !== null && ages.max !== null && ages.min > ages.max) err(where, `ages min ${ages.min} is above max ${ages.max}`);
    if (typeof adultParticipates !== 'boolean') err(where, 'adultParticipates must be true or false');
  };
  const checkDates = (where, dates) => {
    for (const ds of dates ?? []) if (!isRealDate(ds)) err(where, `bad date ${JSON.stringify(ds)}`);
  };

  for (const [i, s] of (events.sessions ?? []).entries()) {
    const where = `data/events.json sessions[${i}] (${s.centre ?? '?'})`;
    checkTime(where, s.start, s.end);
    checkDates(where, s.skip);
    checkDates(where, s.only);
    for (const [ds, end] of Object.entries(s.endOverrides ?? {})) {
      if (!isRealDate(ds)) err(where, `bad endOverrides date ${JSON.stringify(ds)}`);
      if (!TIME_RE.test(end)) err(where, `bad endOverrides time ${JSON.stringify(end)} for ${ds}`);
    }
    checkAges(where, s);
    if (!s.centre || typeof s.day !== 'number' || s.day < 0 || s.day > 6) err(where, 'missing/invalid centre or day');
  }
  for (const [i, s] of (events.swimSessions ?? []).entries()) {
    const where = `data/events.json swimSessions[${i}] (${s.centre ?? '?'} ${s.label ?? '?'})`;
    checkTime(where, s.start, s.end);
    if (!s.centre || !s.full || !s.label || !s.url) err(where, 'missing centre/full/label/url');
    checkAges(where, s);
    const hasDay = typeof s.day === 'number' && s.day >= 0 && s.day <= 6;
    const hasDates = Array.isArray(s.dates) && s.dates.length > 0;
    if (hasDay === hasDates) err(where, 'needs exactly one of day or dates');
    checkDates(where, s.dates);
    for (const range of s.skipRanges ?? []) {
      if (!isRealDate(range.from) || !isRealDate(range.to) || range.from > range.to) err(where, `bad skipRange ${JSON.stringify(range)}`);
    }
  }
  for (const [i, e] of (events.specialEvents ?? []).entries()) {
    const where = `data/events.json specialEvents[${i}] (${e.title ?? '?'})`;
    if (!isRealDate(e.date)) err(where, `bad date ${JSON.stringify(e.date)}`);
    checkTime(where, e.start, e.end);
    if (!KNOWN_SOURCES.has(e.source)) err(where, `unknown source ${JSON.stringify(e.source)}`);
    checkAges(where, e);
    if (e.url !== undefined && !/^https:\/\//.test(e.url)) err(where, 'url must be https');
  }
  for (const [id, ex] of Object.entries(exceptions)) {
    checkDates(`data/rule-exceptions.json ${id}`, ex.off);
    checkDates(`data/rule-exceptions.json ${id}`, ex.cancelled);
    if (typeof ex.coverage !== 'string') err(`data/rule-exceptions.json ${id}`, 'missing coverage string');
  }

  // Standing rules: ids unique, fields present, dates/times valid.
  let rules = [];
  try { rules = JSON.parse(readFileSync(join(root, 'data', 'standing-rules.json'), 'utf8')).rules ?? []; }
  catch (e) { err('data/standing-rules.json', `unreadable: ${e.message}`); }
  const ruleIds = new Set();
  for (const [i, r] of rules.entries()) {
    const where = `data/standing-rules.json rules[${i}] (${r.id ?? '?'})`;
    if (!r.id || typeof r.id !== 'string') err(where, 'missing id');
    if (ruleIds.has(r.id)) err(where, `duplicate id ${r.id}`);
    ruleIds.add(r.id);
    for (const f of ['title', 'venue', 'kind', 'source', 'url']) if (typeof r[f] !== 'string' || !r[f]) err(where, `missing ${f}`);
    checkTime(where, r.start, r.end);
    checkAges(where, r);
    if (!KNOWN_SOURCES.has(r.source)) err(where, `unknown source ${JSON.stringify(r.source)}`);
    if (r.daysOfWeek?.some((d) => typeof d !== 'number' || d < 0 || d > 6)) err(where, 'daysOfWeek must be 0-6');
    checkDates(where, r.dates);
    checkDates(where, r.excludeDates);
    for (const range of r.excludeRanges ?? []) {
      if (!isRealDate(range.from) || !isRealDate(range.to) || range.from > range.to) err(where, `bad excludeRange ${JSON.stringify(range)}`);
    }
    if (r.startDate && !isRealDate(r.startDate)) err(where, `bad startDate ${r.startDate}`);
    if (r.endDate && !isRealDate(r.endDate)) err(where, `bad endDate ${r.endDate}`);
    if (!r.dates && !r.daysOfWeek) err(where, 'needs dates or daysOfWeek');
  }
  for (const id of Object.keys(exceptions)) {
    if (!ruleIds.has(id)) err(`data/rule-exceptions.json ${id}`, 'no matching standing rule');
  }

  // Verification dates and published closures (scripts/freshness.mjs).
  const pageIds = new Set((sources.pages ?? []).map((p) => p.id));
  for (const r of rules) {
    if (!pageIds.has(r.sourceId)) err(`data/standing-rules.json ${r.id}`, `unknown sourceId ${JSON.stringify(r.sourceId)}`);
  }
  for (const p of sources.pages ?? []) checkDates(`data/sources.json ${p.id}`, p.handVerified ? [p.handVerified] : []);
  try {
    const { byId } = JSON.parse(readFileSync(join(root, 'data', 'source-checks.json'), 'utf8'));
    for (const [id, c] of Object.entries(byId ?? {})) checkDates(`data/source-checks.json ${id}`, [c.lastRead, c.lastVerified, c.through].filter(Boolean));
  } catch (e) { if (e.code !== 'ENOENT') err('data/source-checks.json', `unreadable: ${e.message}`); }
  try {
    const { notices } = JSON.parse(readFileSync(join(root, 'data', 'notices.json'), 'utf8'));
    for (const [i, n] of notices.entries()) {
      const where = `data/notices.json notices[${i}]`;
      if (!['closed', 'cancelled'].includes(n.type)) err(where, 'type must be closed or cancelled');
      if (!isRealDate(n.from) || !isRealDate(n.to) || n.from > n.to) err(where, 'bad from/to');
      if (!n.message || !/^https:\/\//.test(n.url ?? '')) err(where, 'needs a message and the https source url');
      if (!Object.keys(n.match ?? {}).length) err(where, 'needs a match');
      for (const id of n.match?.ruleIds ?? []) if (!ruleIds.has(id)) err(where, `unknown rule ${id}`);
    }
  } catch (e) { if (e.code !== 'ENOENT') err('data/notices.json', `unreadable: ${e.message}`); }

  // The activity-type filter reads this on cards, which have no kind.
  const checkTypes = (where, { activityTypes: types }) => {
    if (!(Array.isArray(types) && types.length && types.every((t) => ACTIVITY_TYPES.includes(t)))) err(where, `activityTypes must list some of ${ACTIVITY_TYPES.join(', ')}`);
  };

  // Highlights: holiday items and sign-up cards.
  let highlights = null;
  try { highlights = JSON.parse(readFileSync(join(root, 'data', 'highlights.json'), 'utf8')); }
  catch (e) { err('data/highlights.json', `unreadable: ${e.message}`); }
  if (highlights) {
    for (const [i, h] of (highlights.holidays ?? []).entries()) {
      const where = `data/highlights.json holidays[${i}] (${h.title ?? '?'})`;
      if (typeof h.title !== 'string' || !h.title) err(where, 'missing title');
      if (typeof h.blurb !== 'string' || !h.blurb) err(where, 'missing blurb');
      if (!isRealDate(h.date)) err(where, `bad date ${h.date}`);
      if (h.expiresAfter && !isRealDate(h.expiresAfter)) err(where, `bad expiresAfter ${h.expiresAfter}`);
      if (!h.always) checkAges(where, h);
      if (!h.always) checkTypes(where, h);
      if (!h.always && (!Array.isArray(h.source) || h.source.some((s) => !KNOWN_SOURCES.has(s)))) err(where, 'unknown source');
    }
    for (const [i, s] of (highlights.signups ?? []).entries()) {
      const where = `data/highlights.json signups[${i}] (${s.title ?? '?'})`;
      if (typeof s.title !== 'string' || !s.title) err(where, 'missing title');
      if (typeof s.body !== 'string' || !s.body) err(where, 'missing body');
      if (typeof s.when !== 'string' || !s.when) err(where, 'missing when');
      if (s.expiresAfter && !isRealDate(s.expiresAfter)) err(where, `bad expiresAfter ${s.expiresAfter}`);
      checkAges(where, s);
      if (!Array.isArray(s.source) || s.source.some((x) => !KNOWN_SOURCES.has(x))) err(where, 'unknown source');
      checkTypes(where, s);
    }
  }

  const areas = checkSite(root, err);
  checkVenues(root, events, rules, highlights, areas, err);
  checkSeasons(root, highlights, areas, today, err, warn);
  for (const p of sources.pages ?? []) if (!KNOWN_SOURCES.has(p.provider)) err(`data/sources.json ${p.id}`, `unknown provider ${JSON.stringify(p.provider)}`);

  // Day camps and teen drop-ins (data/camps.json, written by the scraper).
  try {
    const { camps, teen, lessons = [], fitness = [] } = JSON.parse(readFileSync(join(root, 'data', 'camps.json'), 'utf8'));
    const ids = new Set();
    const checkItem = (where, item) => {
      if (!item.title || !item.venue) err(where, 'missing title or venue');
      checkTime(where, item.start ?? '', item.end ?? '');
      checkAges(where, { ages: item.ages, adultParticipates: false });
      if (!/^https:\/\//.test(item.url ?? '')) err(where, 'url must be https');
    };
    for (const [i, c] of [...camps, ...lessons, ...fitness].entries()) {
      const where = `data/camps.json ${i < camps.length ? `camps[${i}]` : i < camps.length + lessons.length ? `lessons[${i - camps.length}]` : `fitness[${i - camps.length - lessons.length}]`} (${c.title ?? '?'})`;
      checkItem(where, c);
      if (!c.id || ids.has(c.id)) err(where, `missing or duplicate id ${c.id}`);
      ids.add(c.id);
      if (!c.dates?.length) err(where, 'needs dates');
      else if (c.dates.join() !== [...c.dates].sort().join()) err(where, 'dates must be in order');
      checkDates(where, c.dates);
    }
    for (const [i, s] of teen.entries()) {
      const where = `data/camps.json teen[${i}] (${s.title ?? '?'})`;
      checkItem(where, s);
      checkDates(where, [s.date]);
    }
  } catch (e) { err('data/camps.json', `unreadable: ${e.message}`); }

  // Warnings, not errors: sessions without a source page fall back to momiga.
  // gymUrls is keyed "centre|day|start".
  for (const s of events.sessions ?? []) {
    if (!events.gymUrls?.[`${s.centre}|${s.day}|${s.start}`]) warn(`data/events.json sessions (${s.centre} day ${s.day} ${s.start})`, 'no entry in gymUrls; page falls back to momiga.com');
  }
  for (const e of events.specialEvents ?? []) {
    if (!e.url && !events.specialUrls?.[e.title]) warn(`data/events.json specialEvents (${e.title} ${e.date})`, 'no entry in specialUrls; event renders without a source link');
  }

  // A title join.json does not cover renders as "not checked". A warning,
  // not an error: the daily scrape must not stop on a new event title.
  let joinData = null;
  try { joinData = JSON.parse(readFileSync(join(root, 'data', 'join.json'), 'utf8')); }
  catch (e) { err('data/join.json', `unreadable: ${e.message}`); }
  if (joinData) {
    const fields = ['price', 'type', 'booking'];
    for (const [id, o] of Object.entries(joinData.offers ?? {})) {
      const where = `data/join.json offers.${id}`;
      for (const f of fields) if (!(f in o)) err(where, `missing ${f}`);
      for (const f of [...(o.manual ?? []), ...(o.unchecked ?? [])]) if (!fields.includes(f)) err(where, `unknown field ${f}`);
      if (o.booking && !/^https:\/\//.test(o.booking.url)) err(where, 'booking url must be https');
      if (o.checked && !isRealDate(o.checked)) err(where, `bad checked date ${o.checked}`);
    }
    if (!isRealDate(joinData.checked)) err('data/join.json', `bad checked date ${joinData.checked}`);
    for (const [key, p] of Object.entries(joinData.classPages ?? {})) {
      if (!isRealDate(p.through)) err(`data/join.json classPages ${key}`, `bad through date ${p.through}`);
    }
    const titles = new Set([
      ...(events.sessions ?? []).map((s) => `${s.centre} — ${s.label}`),
      ...(events.swimSessions ?? []).map((s) => `${s.centre} Pool — ${s.label}`),
      // Some events carry their own offer.
      ...[...(events.specialEvents ?? []).filter((e) => !e.offer), ...rules, ...(highlights?.signups ?? [])].map((e) => e.title),
      ...(highlights?.holidays ?? []).filter((h) => !h.always).map((h) => h.title),
    ]);
    for (const title of titles) {
      if (!joinOfferIds(title, joinData).length) warn('data/join.json', `no offer for "${title}"; page says price and booking are not checked`);
    }
  }

  // Every data/*.json file must be 2-space pretty-printed (keeps diffs readable).
  for (const f of readdirSync(join(root, 'data')).filter((n) => n.endsWith('.json'))) {
    const raw = readFileSync(join(root, 'data', f), 'utf8');
    let parsed;
    try { parsed = JSON.parse(raw); } catch { continue; } // unreadable already reported above
    if (raw !== `${JSON.stringify(parsed, null, 2)}\n`) err(`data/${f}`, 'not 2-space pretty-printed; run the formatter');
  }

  return { errors, warnings };
}

const isMain = process.argv[1] === fileURLToPath(import.meta.url);
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const { errors, warnings } = validateData(root);
  for (const w of warnings) console.log(`warning: ${w}`);
  if (errors.length) {
    for (const e of errors) console.error(`error: ${e}`);
    console.error(`${errors.length} error(s), ${warnings.length} warning(s)`);
    process.exit(1);
  }
  console.log(`Data OK (${warnings.length} warning(s))`);
}
