// Apply one scrape of the join sources to data/join.json. Pure apart from the
// fetch function passed in.
import { JOIN_PARSERS } from './join-parsers.mjs';
import { parseNvclCalendar } from './library.mjs';

const FIELDS = ['price', 'type', 'booking'];

// Record what one read of a source gave. `read` is a parser's result;
// `error` says why the source could not be read at all. Values are only ever
// replaced by ones that were read. offer.checked moves only when a value is
// newly read or changes, so a quiet day leaves the file untouched and the
// date shown for a manual value is never newer than its last real check.
export function applyRead(offer, { read = {}, error }, today) {
  const next = { ...offer };
  const partial = read.partial ?? [];
  const got = FIELDS.filter((f) => f in read);
  const auto = got.filter((f) => !partial.includes(f));
  const changed = got.filter((f) => JSON.stringify(offer[f]) !== JSON.stringify(read[f]));
  const wasAuto = (f) => offer.manual !== undefined && !offer.manual.includes(f) && !offer.unchecked?.includes(f);
  for (const f of got) next[f] = read[f];
  const unchecked = (offer.unchecked ?? []).filter((f) => !got.includes(f));
  if (unchecked.length) next.unchecked = unchecked;
  else delete next.unchecked;
  next.manual = FIELDS.filter((f) => !auto.includes(f) && !unchecked.includes(f));
  if (error) next.unreadable = error;
  else delete next.unreadable;
  if (changed.length || auto.some((f) => !wasAuto(f))) next.checked = today;
  return { offer: next, changed };
}

// Offers whose facts are on a page with no lasting address. Each takes the
// offer's address and gives the page to read today, or nothing if none is listed.
const FOLLOW = {
  // Every Baby Storytime sitting has its own page, retired after its date.
  async storytimeCity(calendar, { fetchPage, today }) {
    let lastPage = 0;
    for (let n = 0; n <= Math.min(lastPage, MAX_CALENDAR_PAGES); n++) {
      const page = parseNvclCalendar((await fetchPage(n ? `${calendar}?page=${n}` : calendar)).html);
      const card = page.events.find((c) => c.date >= today && !c.cancelled && /\bbaby storytime\b/i.test(c.title));
      if (card) return card.url;
      lastPage = Math.max(lastPage, page.lastPage);
    }
    return undefined;
  },
};
const MAX_CALENDAR_PAGES = 12;

// Read every offer's source and update `join` in place. fetchPage(url) gives
// { html, plain } and throws when the source cannot be read.
export async function refreshJoin(join, { fetchPage, classPages, today }) {
  const changes = [];
  const unreadable = [];
  // Ask for every page at once, so a host with a crawl delay holds up only its
  // own pages; fetchPage does the per-host spacing. Results apply in order.
  const reads = Object.entries(join.offers).map(async ([id, offer]) => {
    const parse = JOIN_PARSERS[id];
    if (!parse) return { id, offer, result: {} };
    try {
      const address = offer.read ?? offer.source;
      const url = FOLLOW[id] ? await FOLLOW[id](address, { fetchPage, today }) : address;
      // The calendar was read but lists no sitting: nothing newly read.
      if (!url) return { id, offer, result: {} };
      const page = await fetchPage(url);
      return { id, offer, result: { read: parse({ ...page, url }, { classPages }) } };
    } catch (err) {
      return { id, offer, result: { error: String(err.message ?? err) } };
    }
  });
  for (const { id, offer, result } of await Promise.all(reads)) {
    if (result.error) unreadable.push(`${id}: ${result.error}`);
    const { offer: next, changed } = applyRead(offer, result, today);
    for (const f of changed) changes.push(`Join info ${id}: ${f} ${JSON.stringify(offer[f])} -> ${JSON.stringify(next[f])}`);
    const lost = (next.manual ?? []).filter((f) => offer.manual && !offer.manual.includes(f));
    if (lost.length) changes.push(`Join info ${id}: could no longer read ${lost.join(', ')}; kept the recorded value`);
    join.offers[id] = next;
  }
  return { changes, unreadable };
}

// NVRC class pages seen by the schedule check: for each weekly session keep
// the page listing the latest date, and link it only up to that date. A
// session whose pages could not be read keeps what was recorded.
export function updateClassPages(join, observed) {
  const latest = {};
  for (const o of observed) {
    if (o.through && !(latest[o.key]?.through >= o.through)) latest[o.key] = { url: o.url, through: o.through };
  }
  join.classPages = Object.fromEntries(Object.entries({ ...join.classPages, ...latest }).sort(([a], [b]) => a.localeCompare(b)));
}
