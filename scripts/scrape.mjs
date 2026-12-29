// Daily scraper for Parent Participation Gym Times.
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
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { iso, stripHtml, parsePerfectMindRows, parseThrive, parseCapilano, parseNsnh, parseNvcl, parseHarryJeromeSwims, to24, nextMonthName, vancouverDateString } from './parsers.mjs';
import { parseNvrcDropIns, parseNvrcProgram, isSeniorAges, isExercise, parseCapilanoSeniorAge, parseIcs, toSeniorEvent, reconcileDated } from './seniors.mjs';
import { readSports } from './sports.mjs';
import { createFetcher } from './lib/utils.mjs';
import { ruleApplies } from './rules.mjs';
import { nextSourceRecord } from './freshness.mjs';
import { refreshJoin, updateClassPages } from './join-refresh.mjs';
import { readJsonOrDefault } from './read-json.mjs';
import { fetchCamps, fetchDropIns, parseRegistration } from './nvrc-youth.mjs';

const fetchText = createFetcher();
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const eventsPath = join(root, 'data', 'events.json');
const exceptionsPath = join(root, 'data', 'rule-exceptions.json');
const sources = JSON.parse(readFileSync(join(root, 'data', 'sources.json'), 'utf8'));
const standingRules = JSON.parse(readFileSync(join(root, 'data', 'standing-rules.json'), 'utf8')).rules;
const ruleById = Object.fromEntries(standingRules.map((r) => [r.id, r]));

// --dry-run prints what would change and writes nothing.
const DRY_RUN = process.argv.includes('--dry-run');
function writeJson(path, obj) {
  const text = `${JSON.stringify(obj, null, 2)}\n`;
  if (DRY_RUN) { console.log(`[dry-run] would write ${basename(path)}`); return; }
  writeFileSync(path, text);
}
const events = JSON.parse(readFileSync(eventsPath, 'utf8'));
const ruleExceptions = readJsonOrDefault(exceptionsPath, {});
// Snapshots for change detection: only files whose content actually changed
// get rewritten, so a quiet day produces no git diff at all.
const stripUpdated = (obj) => JSON.stringify(obj, (k, v) => (k === 'updated' ? undefined : v));
const eventsBefore = stripUpdated(events);
const exceptionsBefore = JSON.stringify(ruleExceptions);

// "Today" in America/Vancouver, not the machine's local date: GitHub
// Actions runners run on UTC, so after 5pm Pacific a machine-local date
// would already be tomorrow there. `today` is that Vancouver date at noon
// local time, so iso() renders it identically on any machine.
const todayStr = vancouverDateString();
const today = new Date(`${todayStr}T12:00:00`);
const WIDGET_ID = 'a28b2c65-61af-407f-80d1-eaa58f30a94a';

// Each URL is fetched once per run, so the join refresh reuses the pages the
// schedule checks already read.
const fetched = new Map();
function fetchOnce(url) {
  if (!fetched.has(url)) fetched.set(url, fetchText(url));
  return fetched.get(url);
}
// What the NVRC class pages said, for the join refresh.
const classPageText = [];
const classPagesSeen = [];

const changes = [];
const sourceChecks = [];
const previousChecks = readJsonOrDefault(join(root, 'data', 'source-checks.json'), {}).byId ?? {};

// Merge a dated special event into events.json (dedup by title+date).
// Returns true when it added or changed something.
function upsertSpecial(ev) {
  const i = events.specialEvents.findIndex((e) => e.title === ev.title && e.date === ev.date);
  if (i >= 0) {
    const cur = events.specialEvents[i];
    if (JSON.stringify(cur) !== JSON.stringify({ ...cur, ...ev })) {
      events.specialEvents[i] = { ...cur, ...ev };
      return true;
    }
    return false;
  }
  events.specialEvents.push(ev);
  return true;
}
function removeSpecial(predicate, why) {
  const before = events.specialEvents.length;
  events.specialEvents = events.specialEvents.filter((e) => !predicate(e));
  return events.specialEvents.length !== before ? why : null;
}

// ---- NVRC: reconcile weekly session dates ---------------------------------
// Each wired session is independent (its own session object), so they run
// concurrently; the fetcher limits and spaces the requests per host.
async function checkNvrc(wired) {
  const label = `NVRC ${wired.centre} (day ${wired.day}, ${wired.start})`;
  const check = { id: `nvrc-${wired.centre}-${wired.day}-${wired.start}`, name: label, kind: wired.scoutUrl ? 'scout' : 'perfectmind' };
  try {
    const observed = [];
    if (wired.scoutUrl) {
      check.url = wired.scoutUrl;
      const { text } = await fetchOnce(wired.scoutUrl);
      // ScoutMySpot embeds a JSON-LD script block with Event entries.
      for (const m of text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
        let data;
        try { data = JSON.parse(m[1]); } catch { continue; }
        const nodes = Array.isArray(data) ? data : [data];
        for (const n of nodes) {
          // Prefix match: the holiday Toddler & Me variant ends 10:30, not
          // 10:00, and an exact title match read Dec 27 / Jan 3 as absent.
          if (n?.['@type'] === 'Event' && n.name?.startsWith(wired.scoutMatch) && n.startDate) {
            observed.push({ date: String(n.startDate).slice(0, 10) });
          }
        }
      }
    } else {
      const ids = wired.perfectMindClassIds ?? [wired.perfectMindClassId];
      check.url = `https://nvrc.perfectmind.com/23734/Clients/BookMe4LandingPages/Class?widgetId=${WIDGET_ID}&classId=${ids[0]}`;
      for (const classId of ids) {
        const url = `https://nvrc.perfectmind.com/23734/Clients/BookMe4LandingPages/Class?widgetId=${WIDGET_ID}&classId=${classId}`;
        const { text } = await fetchOnce(url);
        const plain = stripHtml(text);
        const rows = parsePerfectMindRows(plain);
        observed.push(...rows);
        classPageText.push(plain);
        classPagesSeen.push({ key: `${wired.centre}|${wired.day}|${wired.start}`, url, through: rows.map((r) => r.date).sort().at(-1) });
      }
    }
    check.status = 'ok';
    check.observedSessions = observed.length;
    check.observedDates = [...new Set(observed.map((o) => o.date))].sort();
    if (!observed.length) {
      check.note = 'No session rows parsed; left unchanged.';
      return check;
    }
    const maxObserved = check.observedDates.at(-1);
    const session = events.sessions.find((s) => s.centre === wired.centre && s.day === wired.day && s.start === wired.start);
    if (!session) {
      check.note = 'No matching weekly session in events.json; left unchanged.';
      return check;
    }
    check.reconciled = true;
    check.through = maxObserved;
    // Expected weekly dates from tomorrow through the latest date the page
    // lists. PerfectMind lists upcoming sessions, so today's session is
    // already gone from the list once its day is under way; starting
    // tomorrow avoids flagging today's session as cancelled.
    const expected = [];
    const startDay = new Date(today);
    startDay.setDate(startDay.getDate() + 1);
    for (let d = startDay; iso(d) <= maxObserved; d.setDate(d.getDate() + 1)) {
      if (d.getDay() === wired.day) expected.push(iso(d));
    }
    const observedSet = new Set(observed.map((o) => o.date));
    const missing = expected.filter((ds) => !observedSet.has(ds));
    const skip = new Set(session.skip ?? []);
    const before = [...skip].sort();
    // Prune skip dates that are already past; they can never matter again.
    for (const ds of [...skip]) if (ds < todayStr) skip.delete(ds);
    for (const ds of missing) skip.add(ds);
    // A date that was skipped but now appears on the class page runs again.
    for (const ds of [...skip]) if (observedSet.has(ds) && ds <= maxObserved) skip.delete(ds);
    if (session.only) {
      // Parkgate-style: the class only runs on the dates the source lists.
      const only = [...observedSet].sort();
      if (JSON.stringify(only) !== JSON.stringify(session.only)) {
        changes.push(`${label}: only-dates ${JSON.stringify(session.only)} -> ${JSON.stringify(only)}`);
        session.only = only;
      }
    } else {
      const after = [...skip].sort();
      if (JSON.stringify(after) !== JSON.stringify(before)) {
        changes.push(`${label}: skip ${JSON.stringify(before)} -> ${JSON.stringify(after)} (missing vs source through ${maxObserved})`);
        session.skip = after;
      }
      if (session.skip?.length === 0) delete session.skip;
    }
    // Time changes on observed sessions.
    for (const o of observed) {
      if (o.start) {
        const s24 = to24(o.start);
        if (s24 && s24 !== session.start) changes.push(`${label}: start ${session.start} -> ${s24} on ${o.date}`);
      }
      if (o.end) {
        const e24 = to24(o.end);
        const expectedEnd = session.endOverrides?.[o.date] ?? session.end;
        if (e24 && expectedEnd && e24 !== expectedEnd) changes.push(`${label}: end ${expectedEnd} -> ${e24} on ${o.date}`);
      }
    }
  } catch (err) {
    check.status = 'error';
    check.error = String(err.message ?? err);
  }
  return check;
}

const CAPILANO_SENIORS_ICS = 'https://www.capservices.ca/?post_type=tribe_events&ical=1&eventDisplay=list&tribe_events_cat=seniors-drop-in-programs%2Cseniors-events%2Cseniors-off-site-programs%2Cseniors-outreach-programs';

function applyDated(check, found, options) {
  const mine = () => events.specialEvents.filter((e) => e.sourceId === check.id);
  const sorted = (list) => JSON.stringify(list.map((e) => JSON.stringify(e)).sort());
  const before = sorted(mine());
  const next = reconcileDated(events.specialEvents, found, { sourceId: check.id, today: todayStr, ...options });
  if (!next.through) { check.note = 'No upcoming sessions listed; kept last verified dates.'; return; }
  events.specialEvents = next.events;
  check.reconciled = true;
  check.through = next.through;
  if (sorted(mine()) !== before) changes.push(`${check.name}: ${mine().length} dated session(s) through ${next.through}`);
}

// ---- Structured parsers for the other providers ----------------------------

// Thrive: compare the dated calendar events against the template's standing
// rules and record exceptions (see parsers.mjs for the page parsing).

const parsers = {
  async thrive(check, plain) {
    const { blocks, programs, cancelled } = parseThrive(plain, today);
    check.parsed = { blocks: blocks.length, coverage: blocks.length ? `${blocks[0].date}..${blocks.at(-1).date}` : null, programs };
    if (!blocks.length) { check.note = 'No date blocks parsed; left unchanged.'; return; }
    const lo = blocks[0].date, hi = blocks.at(-1).date;
    check.reconciled = true;
    check.through = hi;
    // Standing rules as they appear in the template (data/standing-rules.json).
    // Exceptions are dates inside coverage where the rule would show a
    // session but the live calendar has none (Dec 21 Learning Together is
    // covered by a special event in the template, and Dec 22-31 / Dec 27 /
    // Jan 3 are already excluded there, so they are not exceptions). Past
    // dates never become exceptions; only today onward matters.
    const rules = ['pancakes', 'learningTogether', 'babyBasics'].map((id) => ({
      id,
      dates: programs[id],
      expected: (d) => ruleApplies(ruleById[id], iso(d)),
    }));
    for (const rule of rules) {
      const have = new Set(rule.dates);
      const off = [];
      let startFrom = lo;
      if (todayStr > startFrom) startFrom = todayStr;
      for (let d = new Date(`${startFrom}T12:00:00`); iso(d) <= hi; d.setDate(d.getDate() + 1)) {
        const ds = iso(d);
        if (rule.expected(d) && !have.has(ds) && !cancelled[rule.id].includes(ds)) off.push(ds);
      }
      const before = (ruleExceptions[rule.id]?.off ?? []).slice().sort();
      if (JSON.stringify(off.sort()) !== JSON.stringify(before)) {
        changes.push(`Thrive ${rule.id}: rule exceptions ${JSON.stringify(before)} -> ${JSON.stringify(off.sort())}`);
      }
      const called = cancelled[rule.id].filter((ds) => ds >= todayStr);
      if (called.length) changes.push(`Thrive ${rule.id}: published cancellations ${JSON.stringify(called)}`);
      ruleExceptions[rule.id] = { off: off.sort(), coverage: `${lo}..${hi}`, ...(called.length && { cancelled: called }) };
    }
  },
  async capilano(check, plain) {
    const found = parseCapilano(plain, today);
    check.parsed = { datedDropIns: found.length, dates: found.map((f) => f.date) };
    if (!found.length) { check.note = 'No dated drop-ins parsed; kept last verified dates.'; return; }
    check.reconciled = true;
    check.through = found.map((f) => f.date).sort().at(-1);
    let added = 0, removed = 0;
    for (const ev of found) if (upsertSpecial(ev)) added++;
    // Drop Capilano sessions the live calendar no longer lists (future only,
    // and only inside the parsed calendar's coverage: the page text carries
    // one month at a time, so hand-verified sessions in later months — e.g.
    // January 2027, checked live Dec 24, 2026 while the text still showed
    // December — must survive until the calendar reaches them).
    const liveKeys = new Set(found.map((f) => `${f.title}|${f.date}`));
    const coverageEnd = found.map((f) => f.date).sort().at(-1);
    const beforeCount = events.specialEvents.length;
    removeSpecial((e) => e.source === 'capilano' && e.date >= todayStr && e.date <= coverageEnd && !liveKeys.has(`${e.title}|${e.date}`));
    removed = beforeCount - events.specialEvents.length;
    if (added || removed) changes.push(`Capilano: ${added} dated drop-in(s) added/updated, ${removed} no longer listed`);
  },
  async nsnh(check, plain) {
    const mentions = parseNsnh(plain);
    check.parsed = { monthDayMentions: mentions.slice(0, 12) };
    const nextMonth = nextMonthName(today);
    const mentioned = new RegExp(nextMonth, 'i').test(plain);
    check.note = mentioned ? `${nextMonth} mentioned on the page — check whether the ${nextMonth} playgroup schedule is posted.` : `No ${nextMonth} schedule on the page yet.`;
    if (mentioned) changes.push(`NSNH: "${nextMonth}" now appears on the family-programs page — review whether the ${nextMonth} playgroup schedule is posted`);
  },
  async nvcl(check, plain) {
    const dates = parseNvcl(plain, today);
    check.parsed = { datedMentions: dates };
    if (!dates.length) { check.note = 'No dated Baby Storytime mentions parsed; Friday rule stands.'; return; }
    // Baby Storytime runs on the standing rule's dates (Fridays except
    // Dec 25 and Jan 1); a dated mention missing from the live calendar
    // becomes a rule exception.
    const off = [];
    const lo = dates[0], hi = dates.at(-1);
    check.reconciled = true;
    check.through = hi;
    let startFrom = lo;
    if (todayStr > startFrom) startFrom = todayStr;
    for (let d = new Date(`${startFrom}T12:00:00`); iso(d) <= hi; d.setDate(d.getDate() + 1)) {
      const ds = iso(d);
      if (ruleApplies(ruleById.babyStorytime, ds) && !dates.includes(ds)) off.push(ds);
    }
    const before = (ruleExceptions.babyStorytime?.off ?? []).slice().sort();
    if (JSON.stringify(off.sort()) !== JSON.stringify(before)) changes.push(`NVCL Baby Storytime: rule exceptions ${JSON.stringify(before)} -> ${JSON.stringify(off.sort())}`);
    ruleExceptions.babyStorytime = { off: off.sort(), coverage: `${lo}..${hi}` };
  },

  async 'harry-jerome-swims'(check, _plain, text) {
    const { sessions, coverageEnd } = parseHarryJeromeSwims(text);
    check.parsed = { publicSwims: sessions.length, coverage: sessions.length ? `${sessions[0].date}..${coverageEnd}` : null };
    if (!sessions.length || !coverageEnd) { check.note = 'No Harry Jerome public swims parsed; kept last verified dates.'; return; }
    check.reconciled = true;
    check.through = coverageEnd;
    // Reconcile only the window the NVRC calendar lists (today through its
    // coverage end). Dated sessions past that window were verified from
    // program pages and stay until the calendar reaches them; past dated
    // sessions are pruned so the rolling window does not grow the file.
    const key = (date, start, end, label) => `${date}|${start}|${end}|${label}`;
    const live = new Map(sessions.filter((s) => s.date >= todayStr).map((s) => [key(s.date, s.start, s.end, s.label), s]));
    const before = events.swimSessions.length;
    events.swimSessions = events.swimSessions.filter((s) => {
      if (s.centre !== 'Harry Jerome' || !s.dates?.length) return true;
      const date = s.dates[0];
      if (date < todayStr) return false;
      if (date > coverageEnd) return true;
      return live.has(key(date, s.start, s.end, s.label));
    });
    const removed = before - events.swimSessions.length;
    let added = 0, updated = 0;
    for (const s of live.values()) {
      const earlyYears = /Early Years/.test(s.label);
      const session = {
        centre: 'Harry Jerome',
        full: 'Harry Jerome Community Recreation Centre',
        label: s.label,
        dates: [s.date],
        start: s.start,
        end: s.end,
        // NVRC names Early Years swims "0-6yrs"; public swims are listed as 0+.
        ages: earlyYears ? { min: 0, max: 83 } : { min: 0, max: null },
        adultParticipates: earlyYears,
        note: `${earlyYears ? 'Ages 0–6' : 'Age 0+'}${s.facility ? ` · ${s.facility}` : ''} · Dated NVRC schedule`,
        url: s.url ?? 'https://www.nvrc.ca/drop-in-schedules?activity=512&location=1922&service=All',
        ...(s.cancelled && { cancelled: true }),
      };
      const i = events.swimSessions.findIndex((x) => x.centre === 'Harry Jerome' && x.dates?.[0] === s.date && x.start === s.start && x.end === s.end && x.label === s.label);
      if (i >= 0) {
        if (JSON.stringify(events.swimSessions[i]) !== JSON.stringify(session)) { events.swimSessions[i] = session; updated++; }
      } else {
        events.swimSessions.push(session);
        added++;
      }
    }
    if (added || updated || removed) changes.push(`Harry Jerome swims: ${added} added, ${updated} updated, ${removed} removed/pruned (NVRC calendar through ${coverageEnd})`);
  },
  // Parkgate Society's seniors' schedule, published dated on NVRC's drop-in
  // calendar. Ages and fees come from each program's own page.
  async 'parkgate-seniors'(check, _plain, text) {
    const listed = parseNvrcDropIns(text);
    check.observedSessions = listed.length;
    if (!listed.length) { check.note = 'No Parkgate drop-ins parsed; kept last verified dates.'; return; }
    // A program page that fails to load throws, which keeps the last dates.
    const programs = new Map(await Promise.all([...new Set(listed.map((s) => s.url))].map(async (url) => [url, parseNvrcProgram(stripHtml((await fetchText(url)).text))])));
    const found = listed
      .filter((s) => isSeniorAges(programs.get(s.url).ages) && !isExercise(s.title))
      .map((s) => {
        const { ages, fee, membership } = programs.get(s.url);
        return toSeniorEvent(s, { host: 'Parkgate seniors', sourceId: check.id, ages, venue: [s.location, s.room, fee && (fee === '$0.00' ? 'Free' : fee), membership && 'Membership required'] });
      });
    check.parsed = { listed: listed.length, seniors: found.length, noAge: [...new Set(listed.filter((s) => !programs.get(s.url).ages).map((s) => s.title))] };
    if (!found.length) { check.note = 'No 55+ programs among the listed drop-ins; kept last verified dates.'; return; }
    applyDated(check, found);
  },
  // NVRC drop-in sports at every centre (scripts/sports.mjs).
  async 'nvrc-sports'(check, _plain, text) {
    const previous = events.specialEvents.filter((e) => e.sourceId === check.id);
    const { listed, events: found, failed } = await readSports(text, { fetchText, previous, sourceId: check.id });
    check.observedSessions = listed;
    check.parsed = { listed, sports: found.length, failed };
    if (!found.length) { check.note = 'No drop-in sports parsed; kept last verified dates.'; return; }
    applyDated(check, found);
  },
  // Capilano Community Services' seniors calendar, as its iCal feed.
  async 'capilano-seniors'(check, plain) {
    const ages = parseCapilanoSeniorAge(plain);
    if (!ages) { check.note = 'The seniors page no longer states an age; kept last verified dates.'; check.observedSessions = 0; return; }
    const { text } = await fetchText(CAPILANO_SENIORS_ICS);
    const listed = parseIcs(text);
    check.observedSessions = listed.length;
    if (!listed.length) { check.note = 'No events parsed from the calendar feed; kept last verified dates.'; return; }
    const found = listed.filter((s) => !isExercise(s.title))
      .map((s) => toSeniorEvent(s, { host: 'Capilano seniors', sourceId: check.id, ages, venue: [s.location, s.cost, s.timeNote] }));
    check.parsed = { listed: listed.length, seniors: found.length };
    // The feed stops at 30 events, which can cut its last day short.
    applyDated(check, found, { partialLastDay: listed.length >= 30 });
  },
  async 'nvdpl-rss'(check) {
    // The December post is a JS-rendered Wix page, so watch the RSS feed
    // for a new post about next month instead.
    const { text } = await fetchText('https://www.nvdpl.ca/blog-feed.xml');
    const titles = [...text.matchAll(/<item>[\s\S]*?<title><!\[CDATA\[([^\]]+)\]\]><\/title>/g)].map((m) => m[1]);
    check.parsed = { latestPosts: titles.slice(0, 5) };
    const nextMonth = nextMonthName(today);
    const post = titles.find((t) => new RegExp(nextMonth, 'i').test(t));
    if (post) changes.push(`NVDPL: new post "${post}" — review for new Baby Social / Babytime / Family Funtime dates`);
  },
};

// ---- Every other source: fetch, hash, keyword-scan, then parse -------------
// Runs alongside the NVRC sessions. Parsers only mutate their own rule ids or the
// Capilano special events, and each mutation runs synchronously between
// awaits, so concurrent pages cannot interleave mid-write.
async function checkPage(page) {
  const check = { id: page.id, name: page.name, url: page.url, kind: page.parser ? `page+${page.parser}` : 'page' };
  try {
    const { text, buffer, contentType } = await fetchOnce(page.url);
    const plain = contentType.includes('pdf') ? '' : stripHtml(text);
    // Hash the visible text, not the raw HTML: some pages (Cloudflare
    // challenge scripts, rotating tokens) change on every fetch even when
    // the content is identical. PDFs are hashed from their raw bytes.
    // A source with skipHash is not hashed, because its text shifts on every
    // fetch (NVDPL's Wix page, NVRC's sports calendar): its parser is the
    // change signal instead.
    check.status = 'ok';
    if (page.skipHash) {
      check.hash = null;
      check.changed = false;
      check.note = 'Hash skipped: page text shifts on every fetch; its parser is the change signal.';
    } else {
      const hash = createHash('sha256').update(contentType.includes('pdf') ? buffer : plain).digest('hex');
      check.hash = hash;
      check.changed = previousChecks[page.id]?.hash !== undefined && previousChecks[page.id].hash !== hash;
    }
    check.contentType = contentType;
    check.matches = [];
    for (const kw of page.keywords ?? []) {
      const idx = plain.toLowerCase().indexOf(kw.toLowerCase());
      if (idx >= 0) check.matches.push(plain.slice(Math.max(0, idx - 60), idx + kw.length + 120).trim());
    }
    if (check.changed) changes.push(`Source changed: ${page.name} (${page.url})`);
    if (page.parser && parsers[page.parser]) {
      try { await parsers[page.parser](check, plain, text); }
      catch (perr) { check.parserError = String(perr.message ?? perr); check.reconciled = false; }
    }
  } catch (err) {
    check.status = 'error';
    check.error = String(err.message ?? err);
  }
  return check;
}

// ---- NVRC day camps and youth centre drop-ins (data/camps.json) ------------
// A list is replaced only when it was read in full; otherwise the last one is
// kept and the source is flagged.
async function checkYouth() {
  const path = join(root, 'data', 'camps.json');
  const data = readJsonOrDefault(path, { registration: null, camps: [], teen: [] });
  const before = JSON.stringify(data);
  const checks = [];
  for (const source of sources.nvrcBooking ?? []) {
    const check = { id: source.id, name: source.name, url: source.url, kind: 'perfectmind' };
    checks.push(check);
    try {
      const options = { widgetId: WIDGET_ID, calendars: source.calendars };
      const key = source.list;
      const items = await (key === 'camps' ? fetchCamps : fetchDropIns)(fetchText, options);
      const lastDay = (i) => i.date ?? i.dates.at(-1);
      // Nothing at all while the last read still has days to come looks like a broken read.
      if (!items.length && data[key].some((i) => lastDay(i) >= todayStr)) throw new Error('nothing parsed; kept the last list');
      data[key] = items;
      check.status = 'ok';
      check.observedSessions = items.length;
      if (items.length) {
        check.reconciled = true;
        check.through = items.map(lastDay).sort().at(-1);
      }
    } catch (err) {
      check.status = 'error';
      check.error = String(err.message ?? err);
    }
  }
  try {
    const url = sources.nvrcRegistrationUrl;
    const { text } = await fetchOnce(url);
    const note = parseRegistration(text);
    // A section that can no longer be found is dropped, not shown as current.
    data.registration = note ? { url, note } : null;
  } catch (err) {
    changes.push(`Registration dates could not be read: ${err.message ?? err}`);
  }
  if (JSON.stringify(data) !== before) {
    changes.push(`NVRC camps and youth drop-ins: ${data.camps.length} camps, ${data.teen.length} drop-ins listed`);
    writeJson(path, data);
  } else if (DRY_RUN) console.log('[dry-run] camps.json unchanged');
  return checks;
}

// ---- How to join: price, drop-in or registration, booking link -------------
// Refreshes data/join.json from the pages it was taken from. Hosts are read in
// parallel; the fetcher spaces requests to a host that asks for a delay.
async function checkJoin() {
  const path = join(root, 'data', 'join.json');
  const joinData = JSON.parse(readFileSync(path, 'utf8'));
  const before = JSON.stringify(joinData);
  const fetchPage = async (url) => {
    const { text } = await fetchOnce(url);
    return { html: text, plain: stripHtml(text) };
  };
  updateClassPages(joinData, classPagesSeen);
  const result = await refreshJoin(joinData, { fetchPage, classPages: classPageText, today: todayStr });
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
  // All at once: a host that asks for a delay must not hold up the others.
  const [pageChecks, youthChecks] = await Promise.all([
    Promise.all([...sources.nvrc.map(checkNvrc), ...sources.pages.map(checkPage)]),
    checkYouth(),
  ]);
  sourceChecks.push(...pageChecks, ...youthChecks);
  // A problem here must not cost the day's schedule update.
  let joinUnreadable = [];
  try { joinUnreadable = await checkJoin(); }
  catch (err) { joinUnreadable = [`join refresh failed: ${err.message ?? err}`]; }
  // Only rewrite data files whose content actually changed, and only then
  // move the `updated` stamp forward — a quiet day produces no git diff.
  events.specialEvents.sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start));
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
}

if (import.meta.url === pathToFileURL(resolve(process.argv[1] ?? '')).href) await main();
