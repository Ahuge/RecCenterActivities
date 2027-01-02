// The common interface between the daily scrape and the providers. A provider
// is { id, filter?, label?, chip?, hint?, check(ctx) } (see ./index.mjs for the
// filter chip's wording): check() reads its own sources
// and resolves to one record per source read. It publishes only through `ctx`:
//   ctx.sources            data/sources.json
//   ctx.checkPages(map)    fetch, hash and keyword-scan the `pages` entries
//                          whose `provider` is this one; map[page.parser] is
//                          then called as (check, plain, text, ctx)
//   ctx.fetch(url)         polite, cached fetch
//   ctx.request(url, timeoutMs, retries, init)   the same, uncached (for POSTs)
//   ctx.upsertActivity(ev) add or update a dated activity (events.json
//                          specialEvents); it must be at a known venue
//   ctx.removeActivities(predicate)    only this provider's activities
//   ctx.activities(), ctx.replaceActivities(list)   the same, as a whole
//   ctx.rule(id), ctx.exception(id), ctx.setException(id, value)
//                          this provider's standing rules
//   ctx.hasVenue(ev)       whether an activity's venue is known
//   ctx.change(message)    a line for the run log
// ctx.events and ctx.classPage serve NVRC's weekly sessions and pool drop-ins,
// and ctx.camps (data/camps.json) its day camps and youth drop-ins.
import { createHash } from 'node:crypto';
import { lostToCalendar } from '../lib/utils.mjs';
import { stripHtml } from '../parsers.mjs';
import { venueFor } from '../venues.mjs';

// Parsers that read session dates. The others only watch for a new schedule.
const DATE_PARSERS = new Set(['thrive', 'capilano', 'nvcl', 'nvcl-programs', 'wvml-events', 'nvrc-swims', 'nvrc-aquafit', 'parkgate-seniors', 'capilano-seniors', 'nvrc-sports', 'nvrc-fitness', 'cnv-events']);

// A date parser that could not reconcile anything (no dates read, or it threw)
// marks the source, so the page says its dates are not confirmed.
export async function runParser(name, parser, check, plain, text, ctx) {
  try { await parser(check, plain, text, ctx); }
  catch (perr) { check.parserError = String(perr.message ?? perr); check.reconciled = false; }
  if (DATE_PARSERS.has(name) && !check.reconciled) check.noDates = true;
}

// Every other source: fetch, hash, keyword-scan, then parse. Parsers mutate
// only their own provider's data, synchronously between awaits, so concurrent
// pages cannot interleave mid-write.
async function checkPage(page, parsers, ctx) {
  const check = { id: page.id, name: page.name, url: page.url, kind: page.parser ? `page+${page.parser}` : 'page' };
  try {
    const { url, text, buffer, contentType } = await ctx.fetch(page.url);
    if (lostToCalendar(page.url, url)) throw new Error(`redirected to ${url}; the page was not read`);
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
      check.changed = ctx.previousChecks[page.id]?.hash !== undefined && ctx.previousChecks[page.id].hash !== hash;
    }
    check.contentType = contentType;
    check.matches = [];
    for (const kw of page.keywords ?? []) {
      const idx = plain.toLowerCase().indexOf(kw.toLowerCase());
      if (idx >= 0) check.matches.push(plain.slice(Math.max(0, idx - 60), idx + kw.length + 120).trim());
    }
    if (check.changed) ctx.change(`Source changed: ${page.name} (${page.url})`);
    if (page.parser && parsers[page.parser]) await runParser(page.parser, parsers[page.parser], check, plain, text, ctx);
  } catch (err) {
    check.status = 'error';
    check.error = String(err.message ?? err);
  }
  return check;
}

function contextFor(provider, env, shared) {
  const { events, exceptions } = env;
  const ownRule = (id) => {
    const rule = env.standingRules.find((r) => r.id === id);
    if (rule?.source !== provider.id) throw new Error(`rule ${id} does not belong to ${provider.id}`);
    return rule;
  };
  const hasVenue = (ev) => !!venueFor(ev, env.venues);
  const requireVenue = (ev) => {
    if (!hasVenue(ev)) throw new Error(`no venue in data/venues.json for "${ev.title}" at ${JSON.stringify(ev.venue)}`);
  };
  const ctx = {
    hasVenue,
    sources: env.sources,
    events,
    today: env.today,
    todayStr: env.todayStr,
    previousChecks: env.previousChecks,
    fetch: env.fetch,
    request: env.request,
    camps: env.camps,
    classPage: shared.classPage,
    change: (message) => shared.changes.push(message),
    rule: ownRule,
    exception: (id) => { ownRule(id); return exceptions[id]; },
    setException: (id, value) => { ownRule(id); exceptions[id] = value; },
    // Dedup by title and date. Returns true when it added or changed something.
    upsertActivity(activity) {
      const ev = { ...activity, source: provider.id };
      requireVenue(ev);
      const i = events.specialEvents.findIndex((e) => e.source === provider.id && e.title === ev.title && e.date === ev.date);
      if (i < 0) { events.specialEvents.push(ev); return true; }
      const next = { ...events.specialEvents[i], ...ev };
      if (JSON.stringify(next) === JSON.stringify(events.specialEvents[i])) return false;
      events.specialEvents[i] = next;
      return true;
    },
    removeActivities(predicate) {
      events.specialEvents = events.specialEvents.filter((e) => e.source !== provider.id || !predicate(e));
    },
    activities: () => events.specialEvents.filter((e) => e.source === provider.id),
    // Swap in a whole new list of this provider's activities. Nothing changes
    // if any of them has no known venue.
    replaceActivities(list) {
      const next = list.map((activity) => ({ ...activity, source: provider.id }));
      for (const ev of next) requireVenue(ev);
      events.specialEvents = [...events.specialEvents.filter((e) => e.source !== provider.id), ...next];
    },
    checkPages: (parsers = {}) => Promise.all(
      (env.sources.pages ?? []).filter((p) => p.provider === provider.id).map((p) => checkPage(p, parsers, ctx)),
    ),
  };
  return ctx;
}

// Run every provider at once (a host that asks for a delay must not hold up the
// others). One that throws is recorded and does not stop the rest. Checks come
// back in data/sources.json order, whoever read them.
export async function runProviders(providers, env) {
  const shared = { changes: [], classPage: { text: [], seen: [] } };
  const results = await Promise.all(providers.map(async (provider) => {
    try {
      return await provider.check(contextFor(provider, env, shared));
    } catch (err) {
      return [{ id: `provider-${provider.id}`, name: provider.id, status: 'error', error: String(err.message ?? err) }];
    }
  }));
  const order = [
    ...(env.events.sessions ?? env.sources.nvrc ?? []).map((w) => `nvrc-${w.centre}-${w.day}-${w.start}`),
    ...(env.sources.pages ?? []).map((p) => p.id),
    ...(env.sources.nvrcBooking ?? []).map((b) => b.id),
  ];
  const rank = (c) => { const i = order.indexOf(c.id); return i < 0 ? order.length : i; };
  const checks = results.flat().sort((a, b) => rank(a) - rank(b));
  return { checks, changes: shared.changes, classPage: shared.classPage };
}
