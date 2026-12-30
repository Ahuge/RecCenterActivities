// Daily scraper for North Vancouver Rec Centre Activities. Each provider fetches and
// parses its own sources (scripts/providers/); this file runs them and writes
// the data files.
// Usage: node scripts/scrape.mjs
// - Fetches all 20 wired NVRC sessions and reconciles the weekly session
//   dates they list against data/events.json (skip/only dates).
//   PerfectMind only shows the next few sessions per class ("Load more"),
//   so a date is only treated as cancelled when it falls on or before the
//   latest date that class page actually lists. A class gets a new ID each
//   term, so sources.json can list several IDs per session and the scraper
//   merges them. Harry Jerome Toddler & Me is a course with a new ID every
//   week, so it is read from ScoutMySpot's JSON-LD instead.
// - Parses Thrive, Capilano, NSNH, NVCL and Harry Jerome public swims
//   structurally: dated events are
//   merged into data/events.json, and dates the page's standing weekly rules
//   would show but the live calendar does not list become rule exceptions
//   in data/rule-exceptions.json (the template applies them at render).
// - Every other source is fetched, hashed, and keyword-scanned so a change
//   is flagged even when its layout cannot be parsed yet.
// - The scraper never invents event dates from a page it cannot parse, and
//   never adds the excluded programs (NSNH ballet/yoga, Capilano Move With
//   Me, United Strangers while paused).
// - A fetch that lands on google.com is a bot block (Capilano does this),
//   not a success: it is recorded as blocked and the last verified dates
//   are kept. Never fails the workflow on one bad source.
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { byDateAndStart, stripHtml, vancouverDateString } from './parsers.mjs';
import { createFetcher, lostToCalendar } from './lib/utils.mjs';
import { PROVIDERS } from './providers/index.mjs';
import { runProviders } from './providers/runtime.mjs';
import { nextSourceRecord } from './freshness.mjs';
import { refreshJoin, updateClassPages } from './join-refresh.mjs';
import { readJsonOrDefault } from './read-json.mjs';

const fetchText = createFetcher();
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const eventsPath = join(root, 'data', 'events.json');
const campsPath = join(root, 'data', 'camps.json');
const exceptionsPath = join(root, 'data', 'rule-exceptions.json');
const sources = JSON.parse(readFileSync(join(root, 'data', 'sources.json'), 'utf8'));
const standingRules = JSON.parse(readFileSync(join(root, 'data', 'standing-rules.json'), 'utf8')).rules;
const { venues } = JSON.parse(readFileSync(join(root, 'data', 'venues.json'), 'utf8'));

// --dry-run prints what would change and writes nothing.
const DRY_RUN = process.argv.includes('--dry-run');
function writeJson(path, obj) {
  const text = `${JSON.stringify(obj, null, 2)}\n`;
  if (DRY_RUN) { console.log(`[dry-run] would write ${basename(path)}`); return; }
  writeFileSync(path, text);
}
const events = JSON.parse(readFileSync(eventsPath, 'utf8'));
const ruleExceptions = readJsonOrDefault(exceptionsPath, {});
const camps = readJsonOrDefault(campsPath, { registration: null, camps: [], teen: [] });
// Snapshots for change detection: only files whose content actually changed
// get rewritten, so a quiet day produces no git diff at all.
const stripUpdated = (obj) => JSON.stringify(obj, (k, v) => (k === 'updated' ? undefined : v));
const eventsBefore = stripUpdated(events);
const exceptionsBefore = JSON.stringify(ruleExceptions);
const campsBefore = JSON.stringify(camps);

// "Today" in America/Vancouver, not the machine's local date: GitHub
// Actions runners run on UTC, so after 5pm Pacific a machine-local date
// would already be tomorrow there. `today` is that Vancouver date at noon
// local time, so iso() renders it identically on any machine.
const todayStr = vancouverDateString();
const today = new Date(`${todayStr}T12:00:00`);
// Each URL is fetched once per run, so the join refresh reuses the pages the
// schedule checks already read.
const fetched = new Map();
function fetchOnce(url) {
  if (!fetched.has(url)) fetched.set(url, fetchText(url));
  return fetched.get(url);
}
// What the providers' run said, filled in by main().
let classPage = { text: [], seen: [] };
let changes = [];
let sourceChecks = [];
const previousChecks = readJsonOrDefault(join(root, 'data', 'source-checks.json'), {}).byId ?? {};

// ---- How to join: price, drop-in or registration, booking link -------------
// Refreshes data/join.json from the pages it was taken from. Hosts are read in
// parallel; the fetcher spaces requests to a host that asks for a delay.
async function checkJoin() {
  const path = join(root, 'data', 'join.json');
  const joinData = JSON.parse(readFileSync(path, 'utf8'));
  const before = JSON.stringify(joinData);
  const fetchPage = async (url) => {
    const { url: finalUrl, text } = await fetchOnce(url);
    if (lostToCalendar(url, finalUrl)) throw new Error(`redirected to ${finalUrl}`);
    return { html: text, plain: stripHtml(text) };
  };
  updateClassPages(joinData, classPage.seen);
  const result = await refreshJoin(joinData, { fetchPage, classPages: classPage.text, today: todayStr });
  changes.push(...result.changes);
  if (JSON.stringify(joinData) !== before) writeJson(path, joinData);
  else if (DRY_RUN) console.log('[dry-run] join.json unchanged');
  return result.unreadable;
}

// The entrypoint. Importing this module loads the data and defines the
// checkers but runs nothing — only main() fetches sources and writes files,
// so a test can import it without triggering a scrape.
async function main() {
  const startedAt = Date.now();
  ({ checks: sourceChecks, changes, classPage } = await runProviders(PROVIDERS, {
    sources, events, camps, exceptions: ruleExceptions, standingRules, venues, today, todayStr, previousChecks, fetch: fetchOnce, request: fetchText,
  }));
  // A problem here must not cost the day's schedule update.
  let joinUnreadable = [];
  try { joinUnreadable = await checkJoin(); }
  catch (err) { joinUnreadable = [`join refresh failed: ${err.message ?? err}`]; }
  // Only rewrite data files whose content actually changed, and only then
  // move the `updated` stamp forward — a quiet day produces no git diff.
  events.specialEvents.sort(byDateAndStart);
  const eventsChanged = stripUpdated(events) !== eventsBefore;
  if (eventsChanged) {
    events.updated = todayStr;
    writeJson(eventsPath, events);
  } else if (DRY_RUN) {
    console.log('[dry-run] events.json unchanged');
  }
  const exceptionsChanged = JSON.stringify(ruleExceptions) !== exceptionsBefore;
  if (exceptionsChanged) writeJson(exceptionsPath, ruleExceptions);
  else if (DRY_RUN) console.log('[dry-run] rule-exceptions.json unchanged');

  if (JSON.stringify(camps) !== campsBefore) writeJson(campsPath, camps);
  else if (DRY_RUN) console.log('[dry-run] camps.json unchanged');

  const scraped = {
    runAt: new Date().toISOString(),
    runDate: todayStr,
    changes,
    sources: sourceChecks,
    joinUnreadable,
  };
  writeJson(join(root, 'data', 'scraped.json'), scraped);
  const byId = {};
  for (const c of sourceChecks) byId[c.id] = nextSourceRecord(previousChecks[c.id], c, todayStr);
  writeJson(join(root, 'data', 'source-checks.json'), { byId });
  // The visible "last checked" stamp lives here, not in events.json, so the
  // page can show today's check without a commit on a quiet day.
  writeJson(join(root, 'data', 'last-checked.json'), { date: todayStr });

  console.log(`Scrape ${todayStr}: ${changes.length} change(s), ${sourceChecks.filter((c) => c.status === 'ok').length}/${sourceChecks.length} sources ok in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
  for (const c of changes) console.log(' -', c);
  for (const u of joinUnreadable) console.log(' ! join', u);
  for (const c of sourceChecks.filter((c) => c.status !== 'ok')) console.log(' !', c.id, c.error);
  for (const c of sourceChecks.filter((c) => c.noDates)) console.log(' ! no dates read:', c.id, c.parserError ?? c.note ?? '');
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) await main();
