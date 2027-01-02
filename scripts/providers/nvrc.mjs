// North Vancouver Recreation & Culture: weekly gym sessions (events.json
// sessions, from the playtime listing or the `nvrc` list in data/sources.json),
// pool drop-ins and swim courses, fitness classes, arena skates, drop-in sports (scripts/sports.mjs), and day camps
// and youth centre drop-ins (data/camps.json). The booking calendars are found
// by name in NVRC's catalogue.
import { fetchCatalogue, selectCalendars } from '../nvrc-catalogue.mjs';
import { fetchCamps, fetchDropIns, parseRegistration } from '../nvrc-youth.mjs';
import { fetchCourses, readFitness } from '../fitness.mjs';
import { fetchSkates, replaceSkates } from '../skating.mjs';
import { iso, stripHtml, parsePerfectMindRows, to24 } from '../parsers.mjs';
import { applyPlaytime, fetchPlaytime } from '../playtime.mjs';
import { reconcileDated } from '../seniors.mjs';
import { readSports } from '../sports.mjs';
import { POOL_TITLE_RE, readSwims, sortSwims } from '../swimming.mjs';

const WIDGET_ID = 'a28b2c65-61af-407f-80d1-eaa58f30a94a';

// ---- NVRC: reconcile weekly session dates ---------------------------------
// Each wired session is independent (its own session object), so they run
// concurrently; the fetcher limits and spaces the requests per host.
async function checkSession(wired, ctx) {
  const label = `NVRC ${wired.centre} (day ${wired.day}, ${wired.start})`;
  const check = { id: `nvrc-${wired.centre}-${wired.day}-${wired.start}`, name: label, kind: wired.scoutUrl ? 'scout' : 'perfectmind' };
  try {
    const observed = [];
    if (wired.scoutUrl) {
      check.url = wired.scoutUrl;
      const { text } = await ctx.fetch(wired.scoutUrl);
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
        const { text } = await ctx.fetch(url);
        const plain = stripHtml(text);
        const rows = parsePerfectMindRows(plain);
        observed.push(...rows);
        ctx.classPage.text.push(plain);
        ctx.classPage.seen.push({ key: `${wired.centre}|${wired.day}|${wired.start}`, url, through: rows.map((r) => r.date).sort().at(-1) });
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
    const session = ctx.events.sessions.find((s) => s.centre === wired.centre && s.day === wired.day && s.start === wired.start);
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
    const startDay = new Date(ctx.today);
    startDay.setDate(startDay.getDate() + 1);
    for (let d = startDay; iso(d) <= maxObserved; d.setDate(d.getDate() + 1)) {
      if (d.getDay() === wired.day) expected.push(iso(d));
    }
    const observedSet = new Set(observed.map((o) => o.date));
    const missing = expected.filter((ds) => !observedSet.has(ds));
    const skip = new Set(session.skip ?? []);
    const before = [...skip].sort();
    // Prune skip dates that are already past; they can never matter again.
    for (const ds of [...skip]) if (ds < ctx.todayStr) skip.delete(ds);
    for (const ds of missing) skip.add(ds);
    // A date that was skipped but now appears on the class page runs again.
    for (const ds of [...skip]) if (observedSet.has(ds) && ds <= maxObserved) skip.delete(ds);
    if (session.only) {
      // Parkgate-style: the class only runs on the dates the source lists.
      const only = [...observedSet].sort();
      if (JSON.stringify(only) !== JSON.stringify(session.only)) {
        ctx.change(`${label}: only-dates ${JSON.stringify(session.only)} -> ${JSON.stringify(only)}`);
        session.only = only;
      }
    } else {
      const after = [...skip].sort();
      if (JSON.stringify(after) !== JSON.stringify(before)) {
        ctx.change(`${label}: skip ${JSON.stringify(before)} -> ${JSON.stringify(after)} (missing vs source through ${maxObserved})`);
        session.skip = after;
      }
      if (session.skip?.length === 0) delete session.skip;
    }
    // Time changes on observed sessions.
    for (const o of observed) {
      if (o.start) {
        const s24 = to24(o.start);
        if (s24 && s24 !== session.start) ctx.change(`${label}: start ${session.start} -> ${s24} on ${o.date}`);
      }
      if (o.end) {
        const e24 = to24(o.end);
        const expectedEnd = session.endOverrides?.[o.date] ?? session.end;
        if (e24 && expectedEnd && e24 !== expectedEnd) ctx.change(`${label}: end ${expectedEnd} -> ${e24} on ${o.date}`);
      }
    }
  } catch (err) {
    check.status = 'error';
    check.error = String(err.message ?? err);
  }
  return check;
}

// A dated drop-in list with ages and fees from program pages: sports and
// fitness classes. `read` is scripts/sports.mjs readSports or its fitness form.
async function checkDated(check, text, ctx, read, what) {
  const mine = () => ctx.activities().filter((e) => e.sourceId === check.id);
  const previous = mine();
  const { listed, events: found, failed } = await read(text, { fetchText: ctx.fetch, previous, sourceId: check.id, today: ctx.todayStr });
  check.observedSessions = listed;
  check.parsed = { listed, [what]: found.length, failed };
  if (!found.length) { check.note = `No drop-in ${what} parsed; kept last verified dates.`; return; }
  const next = reconcileDated(ctx.activities(), found, { sourceId: check.id, today: ctx.todayStr });
  if (!next.through) { check.note = 'No upcoming sessions listed; kept last verified dates.'; return; }
  const sorted = (list) => JSON.stringify(list.map((e) => JSON.stringify(e)).sort());
  const before = sorted(previous);
  check.reconciled = true;
  check.through = next.through;
  // Swapping the list in moves it to the end of events.json, as the seniors'
  // provider does, so only a real change does it: else the file would flip
  // with whichever finished last.
  if (sorted(next.events.filter((e) => e.sourceId === check.id)) === before) return;
  ctx.replaceActivities(next.events);
  ctx.change(`${check.name}: ${mine().length} dated session(s) through ${next.through}`);
}

const parsers = {
  // NVRC drop-in sports at every centre.
  'nvrc-sports': (check, _plain, text, ctx) => checkDated(check, text, ctx, readSports, 'sports'),
  // Drop-in fitness classes at every centre.
  'nvrc-fitness': (check, _plain, text, ctx) => checkDated(check, text, ctx, readFitness, 'fitness'),
  // Pool drop-ins at every centre: the swim schedule, and the pool sessions on
  // the fitness schedule.
  'nvrc-swims': (check, _plain, text, ctx) => checkSwims(check, text, ctx),
  'nvrc-aquafit': (check, _plain, text, ctx) => checkSwims(check, text, ctx, POOL_TITLE_RE),
};

// Each schedule replaces its own sessions, only when it lists upcoming ones.
async function checkSwims(check, text, ctx, only) {
  const previous = ctx.events.swimSessions.filter((s) => s.sourceId === check.id);
  const { sessions, failed } = await readSwims(text, { fetchText: ctx.fetch, previous, sourceId: check.id, today: ctx.todayStr, only });
  check.observedSessions = sessions.length;
  check.parsed = { sessions: sessions.length, failed };
  if (!sessions.length) { check.note = 'No pool sessions parsed; kept last verified dates.'; return; }
  const unplaced = sessions.find((s) => !ctx.hasVenue({ venue: s.full, title: s.centre }));
  if (unplaced) throw new Error(`no venue in data/venues.json for ${JSON.stringify(unplaced.full)}; kept the last list`);
  check.reconciled = true;
  check.through = sessions.map((s) => s.dates[0]).sort().at(-1);
  const others = ctx.events.swimSessions.filter((s) => s.sourceId !== check.id);
  const next = sortSwims([...others, ...sessions]);
  if (JSON.stringify(next) === JSON.stringify(ctx.events.swimSessions)) return;
  ctx.events.swimSessions = next;
  ctx.change(`${check.name}: ${sessions.length} dated session(s) through ${check.through}`);
}

// ---- Weekly gym sessions from the playtime listing --------------------------
const wiredKeys = (ctx) => new Set((ctx.sources.nvrc ?? []).map((w) => `${w.centre}|${w.day}|${w.start}`));
const playtimeSlots = (ctx) => (ctx.events.sessions ?? []).filter((s) => !wiredKeys(ctx).has(`${s.centre}|${s.day}|${s.start}`));

async function checkPlaytime(source, check, options, ctx) {
  const listed = await fetchPlaytime(ctx.request, options);
  const unplaced = listed.find((s) => !ctx.hasVenue(s));
  if (unplaced) throw new Error(`no venue in data/venues.json for ${JSON.stringify(unplaced.venue)}; kept the last list`);
  const { checks, changes } = applyPlaytime(ctx.events, listed, { wired: wiredKeys(ctx), sourceId: source.id, todayStr: ctx.todayStr });
  for (const message of changes) ctx.change(message);
  // Each weekly session links the class page listing its latest date.
  for (const c of checks.filter((c) => c.url)) {
    ctx.classPage.seen.push({ key: c.id.slice('nvrc-'.length).replace(/-(\d)-(\d\d:\d\d)$/, '|$1|$2'), url: c.url, through: c.observedDates.at(-1) });
  }
  ctx.classPage.text.push(...new Set(listed.map((s) => s.text)));
  check.status = 'ok';
  check.observedSessions = listed.length;
  check.reconciled = true;
  check.through = listed.map((s) => s.date).sort().at(-1);
  return checks;
}

// ---- Booking calendars: playtime (events.json sessions), skates (events.json
// specialEvents), day camps and youth centre drop-ins (data/camps.json) -----
// A list is replaced only when it was read in full and every item is at a known
// venue; otherwise the last one is kept and the source is flagged.
async function checkBookings(ctx) {
  const data = ctx.camps;
  const before = JSON.stringify(data);
  const checks = [];
  // Read once, and only if a source names its calendars.
  let catalogue;
  const calendarsOf = async (source) => {
    if (!source.select) return source.calendars;
    catalogue ??= fetchCatalogue(ctx.request, WIDGET_ID);
    return selectCalendars(await catalogue, source.select).map((c) => c.id);
  };
  for (const source of ctx.sources.nvrcBooking ?? []) {
    const check = { id: source.id, name: source.name, url: source.url, kind: 'perfectmind' };
    checks.push(check);
    try {
      const options = { widgetId: WIDGET_ID, calendars: await calendarsOf(source) };
      if (source.selectMixed) options.mixed = await calendarsOf({ select: source.selectMixed });
      const key = source.list;
      if (key === 'playtime') {
        checks.push(...await checkPlaytime(source, check, options, ctx));
        continue;
      }
      const skating = key === 'skating';
      const read = { camps: fetchCamps, lessons: fetchCamps, teen: fetchDropIns, skating: fetchSkates, fitness: fetchCourses }[key];
      const items = await read(ctx.request, options);
      const previous = skating ? ctx.events.specialEvents.filter((e) => e.sourceId === source.id) : data[key] ?? [];
      const lastDay = (i) => i.date ?? i.dates.at(-1);
      // Nothing at all while the last read still has days to come looks like a broken read.
      if (!items.length && previous.some((i) => lastDay(i) >= ctx.todayStr)) throw new Error('nothing parsed; kept the last list');
      const unplaced = items.find((i) => !ctx.hasVenue(i));
      if (unplaced) throw new Error(`no venue in data/venues.json for ${JSON.stringify(unplaced.venue)}; kept the last list`);
      if (skating) {
        const next = replaceSkates(ctx.events.specialEvents, items, { sourceId: source.id, today: ctx.todayStr });
        const listed = (list) => JSON.stringify(list.filter((e) => e.sourceId === source.id).map((e) => JSON.stringify(e)).sort());
        // Swapping the list in moves it to the end of events.json, so only a real
        // change does it (as for drop-in sports above).
        if (listed(next) !== listed(ctx.events.specialEvents)) {
          ctx.events.specialEvents = next;
          ctx.change(`${source.name}: ${items.length} session(s) listed`);
        }
      } else {
        data[key] = items;
      }
      check.status = 'ok';
      check.observedSessions = items.length;
      if (items.length) {
        check.reconciled = true;
        check.through = items.map(lastDay).sort().at(-1);
      }
    } catch (err) {
      check.status = 'error';
      check.error = String(err.message ?? err);
      // The weekly sessions read from this listing were not read either.
      if (source.list === 'playtime') {
        checks.push(...playtimeSlots(ctx).map((s) => ({ id: `nvrc-${s.centre}-${s.day}-${s.start}`, name: `NVRC ${s.centre} (day ${s.day}, ${s.start})`, kind: 'perfectmind', status: 'error', error: check.error })));
      }
    }
  }
  const url = ctx.sources.nvrcRegistrationUrl;
  if (url) {
    try {
      const { text } = await ctx.fetch(url);
      const note = parseRegistration(text);
      // A section that can no longer be found is dropped, not shown as current.
      data.registration = note ? { url, note } : null;
    } catch (err) {
      ctx.change(`Registration dates could not be read: ${err.message ?? err}`);
    }
  }
  if (JSON.stringify(data) !== before) ctx.change(`NVRC camps and youth drop-ins: ${data.camps.length} camps, ${data.teen.length} drop-ins, ${data.lessons?.length ?? 0} swim courses, ${data.fitness?.length ?? 0} fitness courses listed`);
  return checks;
}

export default {
  id: 'nvrc',
  filter: true,
  check: async (ctx) => {
    // Sessions are independent, so they run concurrently with the pages; the
    // fetcher limits and spaces the requests per host.
    const [sessions, pages, bookings] = await Promise.all([
      Promise.all((ctx.sources.nvrc ?? []).map((wired) => checkSession(wired, ctx))),
      ctx.checkPages(parsers),
      checkBookings(ctx),
    ]);
    return [...sessions, ...pages, ...bookings];
  },
};
