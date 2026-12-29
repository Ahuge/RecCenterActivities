// Build the static site from site/index.html + site/styles.css + site/app.js
// and data/*.json.
// Usage: node scripts/build.mjs
// Writes dist/index.html (the GitHub Pages artifact) and index.html at the
// repo root (local preview; gitignored). The output is a single self-contained
// file: CSS and JS are inlined, so it works offline.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROVIDERS, providerFilters, sourceChipsHtml } from './providers/index.mjs';
import { readJsonOrDefault } from './read-json.mjs';
import { validateData } from './validate-data.mjs';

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
inject('/*__JOIN_EVAL__*/', readFileSync(join(root, 'scripts', 'join.mjs'), 'utf8').replace(/^export /gm, ''));
// The shared calendar logic (sessionEndOn, getEventsForDate, layoutTimeline)
// is dependency-free too; same treatment. It takes its data as a ctx the
// page assembles in PAGE_EVENTS_CTX, so the tests can feed it fixtures.
const calendarSrc = readFileSync(join(root, 'scripts', 'calendar.mjs'), 'utf8').replace(/^export /gm, '');
inject('/*__CALENDAR__*/', calendarSrc);
const freshnessSrc = readFileSync(join(root, 'scripts', 'freshness.mjs'), 'utf8').replace(/^export /gm, '');
inject('/*__FRESHNESS__*/', freshnessSrc);
// Per-source verification dates, plus the names and hand-check dates from the registry.
const sources = readJsonOrDefault(join(root, 'data', 'sources.json'), {});
const checks = readJsonOrDefault(join(root, 'data', 'source-checks.json'), {}).byId ?? {};
const sourceStatus = {};
for (const w of sources.nvrc ?? []) {
  const id = `nvrc-${w.centre}-${w.day}-${w.start}`;
  if (checks[id]) sourceStatus[id] = { ...checks[id], name: `NVRC ${w.centre} playtime (${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][w.day]} ${w.start})` };
}
for (const p of sources.pages ?? []) {
  if (checks[p.id]) sourceStatus[p.id] = { ...checks[p.id], name: p.name, url: p.url, handVerified: p.handVerified };
  if (sourceStatus[p.id]) delete sourceStatus[p.id].hash;
}
inject('/*__SOURCE_STATUS__*/{}', safeJsonForScript(sourceStatus));
const notices = readJsonOrDefault(join(root, 'data', 'notices.json'), { notices: [] });
inject('/*__NOTICES__*/[]', safeJsonForScript(notices.notices));
const venues = readJsonOrDefault(join(root, 'data', 'venues.json'), null);
if (!venues) throw new Error('data/venues.json is missing');
inject('/*__VENUES__*/{ checked: "", sources: {}, general: { support: [], programs: [] }, venues: [] }', safeJsonForScript(venues));
const site = readJsonOrDefault(join(root, 'data', 'site.json'), null);
if (!site) throw new Error('data/site.json is missing');
inject('/*__SITE_AREAS__*/[]', safeJsonForScript(site.areas));
inject('/*__PROVIDERS__*/[]', safeJsonForScript(providerFilters(PROVIDERS)));
const venuesSrc = ['nearby.mjs', 'venues.mjs']
  .map((f) => readFileSync(join(root, 'scripts', f), 'utf8').replace(/^import .*\n/gm, '').replace(/^export /gm, ''))
  .join('\n');
inject('/*__VENUES_LIB__*/', venuesSrc);
// Age filtering, saved-pick loading, calendar files and share links, shared with the tests the same way.
for (const [token, file] of [['/*__AGES__*/', 'ages.mjs'], ['/*__PICKS__*/', 'picks.mjs'], ['/*__ICS__*/', 'ics.mjs'], ['/*__SHARE__*/', 'share.mjs'], ['/*__AREAS__*/', 'areas.mjs']]) {
  inject(token, readFileSync(join(root, 'scripts', file), 'utf8').replace(/^import .*\n/gm, '').replace(/^export /gm, ''));
}
const ruleExceptions = readJsonOrDefault(join(root, 'data', 'rule-exceptions.json'), {});
inject('/*__RULE_EXCEPTIONS__*/{}', safeJsonForScript(ruleExceptions));
const highlights = readJsonOrDefault(join(root, 'data', 'highlights.json'), null);
if (!highlights) throw new Error('data/highlights.json is missing');
inject('/*__HIGHLIGHTS__*/{ holidays: [], signups: [], notice: null }', safeJsonForScript(highlights));

// The site and area names live in data/site.json alone.
const escapeText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const names = {
  __SITE_NAME__: site.name,
  __SHORT_NAME__: site.shortName,
  __WIDGET_NAME__: site.widgetName,
  __AREA_NAME__: site.areas.find((a) => a.id === site.homeArea).name,
};
const fillNames = (text, esc) => Object.entries(names).reduce((out, [token, value]) => out.replaceAll(token, () => esc(value)), text);
const heading = escapeText(site.name).replace(escapeText(site.nameAccent), (accent) => `<em>${accent}</em>`);
html = fillNames(html.replace('__SITE_HEADING__', () => heading).replace('<!--__SOURCE_CHIPS__-->', () => sourceChipsHtml(PROVIDERS, escapeText)), escapeText);

// Inline the assets so the output is one file.
if (!html.includes('<link rel="stylesheet" href="styles.css">')) throw new Error('site/index.html is missing the styles.css link');
html = html.replace('<link rel="stylesheet" href="styles.css">', () => `<style>\n${css}</style>`);
if (!html.includes('<script src="app.js"></script>')) throw new Error('site/index.html is missing the app.js script');
html = html.replace('<script src="app.js"></script>', () => `<script>\n${app}\n</script>`);

// The visible "last checked" stamp: the date of the most recent scrape
// (data/last-checked.json, written by the scraper and never committed), so
// the page shows today's check even on a quiet day with no data changes.
// Falls back to the last data change when no scrape has run here.
const lastChecked = readJsonOrDefault(join(root, 'data', 'last-checked.json'), null);
const updated = lastChecked?.date ?? events.updated ?? new Date().toISOString().slice(0, 10);
html = html.replaceAll('__UPDATED__', updated);

mkdirSync(join(root, 'dist'), { recursive: true });
writeFileSync(join(root, 'dist', 'index.html'), html);
writeFileSync(join(root, 'index.html'), html);
// PWA files are separate from the single self-contained page, so copy them
// into dist/ (the Pages artifact) alongside it. The service worker must sit
// next to index.html to control the whole sub-path.
const manifest = readFileSync(join(root, 'site', 'manifest.webmanifest'), 'utf8');
writeFileSync(join(root, 'dist', 'manifest.webmanifest'), fillNames(manifest, (v) => JSON.stringify(v).slice(1, -1)));
for (const f of ['sw.js', 'icon-192.png', 'icon-512.png']) {
  copyFileSync(join(root, 'site', f), join(root, 'dist', f));
}
console.log(`Built dist/index.html (${events.sessions.length} weekly sessions, ${events.specialEvents.length} special events, ${events.swimSessions.length} swim sessions; data updated ${events.updated})`);
