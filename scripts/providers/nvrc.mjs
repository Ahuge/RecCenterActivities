// North Vancouver Recreation & Culture: weekly gym sessions (events.json
// sessions, from the playtime listing or the `nvrc` list in data/sources.json),
// pool swims, arena skates, drop-in sports (scripts/sports.mjs), and day camps
// and youth centre drop-ins (data/camps.json). The booking calendars are found
// by name in NVRC's catalogue.
import { fetchCatalogue, selectCalendars } from '../nvrc-catalogue.mjs';
import { fetchCamps, fetchDropIns, parseRegistration } from '../nvrc-youth.mjs';
import { fetchSkates, replaceSkates } from '../skating.mjs';
import { iso, stripHtml, parsePerfectMindRows, parseHarryJeromeSwims, to24 } from '../parsers.mjs';
import { applyPlaytime, fetchPlaytime } from '../playtime.mjs';
import { reconcileDated } from '../seniors.mjs';
import { readSports } from '../sports.mjs';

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

const parsers = {
  // NVRC drop-in sports at every centre.
  async 'nvrc-sports'(check, _plain, text, ctx) {
    const mine = () => ctx.activities().filter((e) => e.sourceId === check.id);
    const previous = mine();
    const { listed, events: found, failed } = await readSports(text, { fetchText: ctx.fetch, previous, sourceId: check.id });
    check.observedSessions = listed;
    check.parsed = { listed, sports: found.length, failed };
    if (!found.length) { check.note = 'No drop-in sports parsed; kept last verified dates.'; return; }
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
  },
  async 'harry-jerome-swims'(check, _plain, text, ctx) {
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
    const live = new Map(sessions.filter((s) => s.date >= ctx.todayStr).map((s) => [key(s.date, s.start, s.end, s.label), s]));
    const before = ctx.events.swimSessions.length;
    ctx.events.swimSessions = ctx.events.swimSessions.filter((s) => {
      if (s.centre !== 'Harry Jerome' || !s.dates?.length) return true;
      const date = s.dates[0];
      if (date < ctx.todayStr) return false;
      if (date > coverageEnd) return true;
      return live.has(key(date, s.start, s.end, s.label));
    });
    const removed = before - ctx.events.swimSessions.length;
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
      const i = ctx.events.swimSessions.findIndex((x) => x.centre === 'Harry Jerome' && x.dates?.[0] === s.date && x.start === s.start && x.end === s.end && x.label === s.label);
      if (i >= 0) {
        if (JSON.stringify(ctx.events.swimSessions[i]) !== JSON.stringify(session)) { ctx.events.swimSessions[i] = session; updated++; }
      } else {
        ctx.events.swimSessions.push(session);
        added++;
      }
    }
    if (added || updated || removed) ctx.change(`Harry Jerome swims: ${added} added, ${updated} updated, ${removed} removed/pruned (NVRC calendar through ${coverageEnd})`);
  },
};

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
      const key = source.list;
      if (key === 'playtime') {
        checks.push(...await checkPlaytime(source, check, options, ctx));
        continue;
      }
      const skating = key === 'skating';
      const read = { camps: fetchCamps, teen: fetchDropIns, skating: fetchSkates }[key];
      const items = await read(ctx.request, options);
      const previous = skating ? ctx.events.specialEvents.filter((e) => e.sourceId === source.id) : data[key];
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
  if (JSON.stringify(data) !== before) ctx.change(`NVRC camps and youth drop-ins: ${data.camps.length} camps, ${data.teen.length} drop-ins listed`);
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
