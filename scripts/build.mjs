// Build the static site from site/index.html + site/styles.css + site/app.js
// and data/*.json.
// Usage: node scripts/build.mjs
// Writes dist/index.html (the GitHub Pages artifact) and index.html at the
// repo root (local preview; gitignored). The output is a single self-contained
// file: CSS and JS are inlined, so it works offline.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS } from './i18n.mjs';
import { PROVIDERS, providerFilters, providerStrings, sourceOptionsHtml } from './providers/index.mjs';
import { readJsonOrDefault } from './read-json.mjs';
import { getEventsForDate } from './calendar.mjs';
import { campEventsOn, fitnessEventsOn, lessonEventsOn, teenEventsOn } from './camps.mjs';
import { noticeApplies } from './freshness.mjs';
import { movedPage, redirectFiles } from './redirect.mjs';
import { ruleApplies } from './rules.mjs';
import { fillNames, siteNames } from './site-names.mjs';
import { scheduleIndex } from './follow.mjs';
import { closedDays } from './seasons.mjs';
import { validateData } from './validate-data.mjs';
import { venueFor } from './venues.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const events = readJsonOrDefault(join(root, 'data', 'events.json'), null);
if (!events) throw new Error('data/events.json is missing');
const { errors, warnings } = validateData(root);
for (const w of warnings) console.log(`warning: ${w}`);
if (errors.length) throw new Error(`data validation failed:\n${errors.map((e) => ` - ${e}`).join('\n')}`);

let html = readFileSync(join(root, 'site', 'index.html'), 'utf8');
const css = readFileSync(join(root, 'site', 'styles.css'), 'utf8');
let app = readFileSync(join(root, 'site', 'app.js'), 'utf8');

// JSON injected into an inline <script>: escape "<" so a scraped "</script>"
// can never break out of the tag, and use a function replacer so "$&" and
// friends in the data are never interpreted as replacement tokens.
const safeJsonForScript = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');
const inject = (token, value) => {
  if (!app.includes(token)) throw new Error(`site/app.js is missing placeholder ${token}`);
  app = app.replace(token, () => value);
};

// Interface strings: English inside the module, the other languages added to it.
const dictionary = (code) => {
  const dict = readJsonOrDefault(join(root, 'site', 'i18n', `${code}.json`), null);
  if (!dict) throw new Error(`site/i18n/${code}.json is missing`);
  return dict;
};
// The site and area names live in data/site.json alone; a provider's chip and
// hint wording comes from its module unless the catalogue has its own.
const site = readJsonOrDefault(join(root, 'data', 'site.json'), null);
if (!site) throw new Error('data/site.json is missing');
const english = providerStrings(PROVIDERS, fillNames(dictionary('en'), site));
const i18nSrc = readFileSync(join(root, 'scripts', 'i18n.mjs'), 'utf8')
  .replace(/^import EN .*$/m, () => `const EN = ${safeJsonForScript(english)};`)
  .replace(/^export /gm, '');
const otherLangs = Object.keys(LANGS).filter((code) => code !== 'en')
  .map((code) => `addDictionary('${code}', ${safeJsonForScript(fillNames(dictionary(code), site))});`);
inject('/*__I18N__*/', [i18nSrc, ...otherLangs].join('\n'));
// The other shared modules get tr() and friends from the block above.
const inlined = (file) => readFileSync(join(root, 'scripts', file), 'utf8').replace(/^import .*\n/gm, '').replace(/^export /gm, '');
inject('/*__SESSIONS__*/[]', safeJsonForScript(events.sessions));
inject('/*__SWIM_SESSIONS__*/[]', safeJsonForScript(events.swimSessions));
inject('/*__SPECIAL_EVENTS__*/[]', safeJsonForScript(events.specialEvents));
inject('/*__SPECIAL_URLS__*/{}', safeJsonForScript(events.specialUrls));
inject('/*__GYM_URLS__*/{}', safeJsonForScript(events.gymUrls));
const standingRules = readJsonOrDefault(join(root, 'data', 'standing-rules.json'), null);
if (!standingRules) throw new Error('data/standing-rules.json is missing');
inject('/*__STANDING_RULES__*/[]', safeJsonForScript(standingRules.rules));
// The shared rule evaluator is dependency-free; strip its export and inline it.
const rulesEvalSrc = readFileSync(join(root, 'scripts', 'rules.mjs'), 'utf8').replace(/^export /gm, '');
inject('/*__RULES_EVAL__*/', rulesEvalSrc);
const joinData = readJsonOrDefault(join(root, 'data', 'join.json'), null);
if (!joinData) throw new Error('data/join.json is missing');
inject('/*__JOIN__*/{ offers: {}, match: [], assistance: {} }', safeJsonForScript(joinData));
inject('/*__JOIN_EVAL__*/', inlined('join.mjs'));
// The shared calendar logic (sessionEndOn, getEventsForDate, layoutTimeline)
// is dependency-free too; same treatment. It takes its data as a ctx the
// page assembles in PAGE_EVENTS_CTX, so the tests can feed it fixtures.
const calendarSrc = readFileSync(join(root, 'scripts', 'calendar.mjs'), 'utf8').replace(/^export /gm, '');
inject('/*__CALENDAR__*/', calendarSrc);
inject('/*__FRESHNESS__*/', inlined('freshness.mjs'));
inject('/*__NOW_NEXT__*/', inlined('now-next.mjs'));
inject('/*__TABS__*/', inlined('tabs.mjs'));
inject('/*__SEASONS_LIB__*/', inlined('seasons.mjs'));
const seasons = readJsonOrDefault(join(root, 'data', 'seasons.json'), null);
if (!seasons) throw new Error('data/seasons.json is missing');
inject('/*__SEASONS__*/{ periods: [] }', safeJsonForScript(seasons));
inject('/*__DATED_NOTES__*/{ notes: [] }', safeJsonForScript(readJsonOrDefault(join(root, 'data', 'dated-notes.json'), { notes: [] })));
// Per-source verification dates, plus the names and hand-check dates from the registry.
const sources = readJsonOrDefault(join(root, 'data', 'sources.json'), {});
const checks = readJsonOrDefault(join(root, 'data', 'source-checks.json'), {}).byId ?? {};
const sourceStatus = {};
for (const w of events.sessions) {
  const id = `nvrc-${w.centre}-${w.day}-${w.start}`;
  if (checks[id]) sourceStatus[id] = { ...checks[id], centre: w.centre, day: w.day, start: w.start };
}
for (const p of sources.pages ?? []) {
  if (checks[p.id]) sourceStatus[p.id] = { ...checks[p.id], name: p.name, url: p.url, handVerified: p.handVerified };
  if (sourceStatus[p.id]) delete sourceStatus[p.id].hash;
}
for (const b of sources.nvrcBooking ?? []) {
  if (checks[b.id]) sourceStatus[b.id] = { ...checks[b.id], name: b.name, url: b.url };
}
inject('/*__SOURCE_STATUS__*/{}', safeJsonForScript(sourceStatus));
const notices = readJsonOrDefault(join(root, 'data', 'notices.json'), { notices: [] });
inject('/*__NOTICES__*/[]', safeJsonForScript(notices.notices));
const venues = readJsonOrDefault(join(root, 'data', 'venues.json'), null);
if (!venues) throw new Error('data/venues.json is missing');
inject('/*__VENUES__*/{ checked: "", sources: {}, general: { support: [], programs: [] }, venues: [] }', safeJsonForScript(venues));
inject('/*__SITE_AREAS__*/[]', safeJsonForScript(site.areas));
inject('/*__HOME_AREA__*/""', safeJsonForScript(site.homeArea));
inject("/*__REPORT__*/{ endpoint: '', turnstileSiteKey: '' }", safeJsonForScript({ endpoint: '', turnstileSiteKey: '', ...site.report }));
inject('/*__ANALYTICS_TOKEN__*/""', safeJsonForScript(site.cloudflareAnalyticsToken ?? ''));
inject('/*__COUNTER_URL__*/""', safeJsonForScript(site.usageCounter ?? ''));
inject('/*__PROVIDERS__*/[]', safeJsonForScript(providerFilters(PROVIDERS).map((pr) => pr.id)));
const venuesSrc = ['nearby.mjs', 'venues.mjs'].map(inlined).join('\n');
inject('/*__VENUES_LIB__*/', venuesSrc);
const camps = readJsonOrDefault(join(root, 'data', 'camps.json'), null);
if (!camps) throw new Error('data/camps.json is missing');
inject('/*__CAMPS__*/{ registration: null, camps: [], teen: [] }', safeJsonForScript(camps));
inject('/*__CAMPS_LIB__*/', inlined('camps.mjs'));
inject('/*__CARD_LIB__*/', inlined('card.mjs'));
// Age filtering, saved-pick loading, calendar files and share links, shared with the tests the same way.
for (const [token, file] of [['/*__AGES__*/', 'ages.mjs'], ['/*__PICKS__*/', 'picks.mjs'], ['/*__FILTERS__*/', 'filters.mjs'], ['/*__TYPES__*/', 'types.mjs'], ['/*__ICS__*/', 'ics.mjs'], ['/*__SHARE__*/', 'share.mjs'], ['/*__AREAS__*/', 'areas.mjs'], ['/*__FOLLOW__*/', 'follow.mjs'], ['/*__STATS__*/', 'stats.mjs']]) {
  inject(token, inlined(file));
}
const ruleExceptions = readJsonOrDefault(join(root, 'data', 'rule-exceptions.json'), {});
inject('/*__RULE_EXCEPTIONS__*/{}', safeJsonForScript(ruleExceptions));
const highlights = readJsonOrDefault(join(root, 'data', 'highlights.json'), null);
if (!highlights) throw new Error('data/highlights.json is missing');
inject('/*__HIGHLIGHTS__*/{ holidays: [], signups: [], notice: null }', safeJsonForScript(highlights));

// The static text starts in English; app.js swaps it for the chosen language.
const attr = (s) => s.replace(/"/g, '&quot;');
const englishFor = (key) => {
  if (typeof english[key] !== 'string') throw new Error(`site/i18n/en.json is missing "${key}"`);
  return english[key];
};
html = html
  .replace('__SITE_URL__', () => attr(site.domain))
  .replace('<!--__SOURCE_OPTIONS__-->', () => sourceOptionsHtml(PROVIDERS, english))
  .replace(/<(\w+)\b([^<>]*\bdata-i18n="([^"]+)"[^<>]*)><\/\1>/g, (_, tag, attrs, key) => `<${tag}${attrs}>${englishFor(key)}</${tag}>`)
  .replace(/\bdata-i18n-label="([^"]+)"/g, (m, key) => `${m} aria-label="${attr(englishFor(key))}"`);

// Inline the assets so the output is one file.
if (!html.includes('<link rel="stylesheet" href="styles.css">')) throw new Error('site/index.html is missing the styles.css link');
html = html.replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}</style>`);
if (!html.includes('<script src="app.js"></script>')) throw new Error('site/index.html is missing the app.js script');
html = html.replace('<script src="app.js"></script>', () => `<script>\n${app}\n</script>`);

// Runs in the head, before anything reads saved values, and clears the fragment
// the old address may have sent them in.
if (!html.includes('/*__MOVE__*/')) throw new Error('site/index.html is missing placeholder /*__MOVE__*/');
html = html.replace('/*__MOVE__*/', () => `try{
${inlined('move.mjs')}
takeSaved(localStorage, handoffFrom(${safeJsonForScript(site.oldUrl)}, document.referrer, location.hash));
if(location.hash.startsWith(HANDOFF)) history.replaceState(null, '', location.pathname + location.search);
}catch(e){}`);

// The visible "last checked" stamp: the date of the most recent scrape
// (data/last-checked.json, written by the scraper and never committed), so
// the page shows today's check even on a quiet day with no data changes.
// Falls back to the last data change when no scrape has run here.
const lastChecked = readJsonOrDefault(join(root, 'data', 'last-checked.json'), null);
const updated = lastChecked?.date ?? events.updated ?? new Date().toISOString().slice(0, 10);
html = html.replaceAll('__UPDATED__', updated);

// The same calendar the page draws, by activity (scripts/follow.mjs).
function publishedSchedule(today) {
  const ctx = {
    sessions: events.sessions, swimSessions: events.swimSessions, specialEvents: events.specialEvents,
    specialUrls: events.specialUrls, standingRules: standingRules.rules, ruleExceptions, gymUrls: events.gymUrls,
    register: (e) => e, ruleApplies, closedDays: closedDays(seasons), notices: notices.notices, noticeApplies,
    camps: camps.camps, teen: camps.teen, lessons: camps.lessons, fitness: camps.fitness, campEventsOn, teenEventsOn, lessonEventsOn, fitnessEventsOn,
  };
  return scheduleIndex(today, (ds) => getEventsForDate(new Date(`${ds}T12:00:00`), ctx), (e) => venueFor(e, venues.venues)?.id);
}

mkdirSync(join(root, 'dist'), { recursive: true });
// Renamed into place: some tests build at the same time and read the page, and
// must not see it half written.
for (const out of [join(root, 'dist', 'index.html'), join(root, 'index.html')]) {
  writeFileSync(`${out}.${process.pid}.tmp`, html);
  renameSync(`${out}.${process.pid}.tmp`, out);
}
// PWA files are separate from the single self-contained page, so copy them
// into dist/ (the Pages artifact) alongside it. The service worker must sit
// next to index.html to control the whole sub-path.
// The manifest is JSON text, so each name is escaped for a JSON string.
const fillManifest = (text) => Object.entries(siteNames(site)).reduce((out, [token, value]) => out.replaceAll(token, () => JSON.stringify(value).slice(1, -1)), text);
const manifest = readFileSync(join(root, 'site', 'manifest.webmanifest'), 'utf8');
writeFileSync(join(root, 'dist', 'manifest.webmanifest'), fillManifest(manifest));
// The service worker runs the same follow checks as the page, against the same
// schedule, published beside it (only an installed app with notifications on
// asks for it).
const follow = readFileSync(join(root, 'scripts', 'follow.mjs'), 'utf8').replace(/^export /gm, '');
// The worker's way to the new domain, once this address redirects there.
const movedHtml = movedPage({ url: site.domain, name: site.name, moveSource: inlined('move.mjs') });
writeFileSync(join(root, 'dist', 'moved.html'), movedHtml);
// The page's hash changes the worker whenever the page changes, so installed
// workers fetch it again: after the switch they cannot update any more.
const moved = safeJsonForScript({ url: site.domain, name: site.name, page: createHash('sha256').update(movedHtml).digest('hex').slice(0, 12) });
writeFileSync(join(root, 'dist', 'sw.js'), `const MOVED_TO = ${moved};\n${follow}\n${readFileSync(join(root, 'site', 'sw.js'), 'utf8')}`);
writeFileSync(join(root, 'dist', 'schedule.json'), JSON.stringify({ data: updated, ...publishedSchedule(updated) }));
for (const f of ['icon-192.png', 'icon-512.png']) {
  copyFileSync(join(root, 'site', f), join(root, 'dist', f));
}
// The old address belongs to another Pages site: these are published there by
// hand (see README, "Moving from the old address").
const redirectDir = join(root, 'dist-redirect');
mkdirSync(redirectDir, { recursive: true });
for (const [name, content] of Object.entries(redirectFiles(site, JSON.parse(fillManifest(manifest)), inlined('move.mjs')))) {
  writeFileSync(join(redirectDir, name), content);
}
for (const f of ['icon-192.png', 'icon-512.png']) {
  copyFileSync(join(root, 'site', f), join(redirectDir, f));
}
console.log(`Built dist/index.html (${events.sessions.length} weekly sessions, ${events.specialEvents.length} special events, ${events.swimSessions.length} swim sessions; data updated ${events.updated})`);
