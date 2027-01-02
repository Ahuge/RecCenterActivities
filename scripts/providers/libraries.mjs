// District, City and West Vancouver libraries.
import { isAdultProgram, isChildCard, isWvmlAdultProgram, parseNvclCalendar, parseNvclEvent, toLibraryEvent, toWvmlEvent, WVML_API } from '../library.mjs';
import { iso, nextMonthName } from '../parsers.mjs';
import { ruleApplies } from '../rules.mjs';

// How far ahead the City Library's programs are listed.
const DAYS_AHEAD = 90;
const MAX_PAGES = 12;
// The West Vancouver API's largest page, and more pages than 90 days fill.
const WVML_PER_PAGE = 50;
const WVML_MAX_PAGES = 20;
// The book club schedule typed into events.json, as linked on the book clubs page.
const BOOK_CLUB_PDF = 'c6ead0_8054f401f7254b929a0f1c3a98cc137b.pdf';

// The City Library calendar's cards up to DAYS_AHEAD from today. `first` is its
// first page; a later page that fails to load throws.
async function calendarCards(check, first, ctx) {
  const until = iso(new Date(ctx.today.getFullYear(), ctx.today.getMonth(), ctx.today.getDate() + DAYS_AHEAD));
  let { events: cards, lastPage } = parseNvclCalendar(first);
  for (let page = 1; page <= Math.min(lastPage, MAX_PAGES) && !(cards.at(-1)?.date > until); page++) {
    const next = parseNvclCalendar((await ctx.fetch(`${check.url}?page=${page}`)).text);
    cards = [...cards, ...next.events];
    lastPage = Math.max(lastPage, next.lastPage);
  }
  return cards.filter((c) => c.date <= until);
}

// Publish one source's programs in place of what it listed before.
function replaceSource(check, found, ctx) {
  // Compared without order: the file's is byDateAndStart's, not the listing's.
  const mine = () => JSON.stringify(ctx.activities().filter((e) => e.sourceId === check.id).map((e) => JSON.stringify(e)).sort());
  const before = mine();
  ctx.replaceActivities([...ctx.activities().filter((e) => e.sourceId !== check.id), ...found]);
  check.reconciled = true;
  check.through = found.map((e) => e.date).sort().at(-1);
  if (mine() !== before) ctx.change(`${check.name}: ${found.length} adult program date(s) through ${check.through}`);
}

// Every event the West Vancouver library lists up to DAYS_AHEAD from today. A
// page that fails to load or is not the expected JSON throws.
async function wvmlEvents(ctx) {
  const until = iso(new Date(ctx.today.getFullYear(), ctx.today.getMonth(), ctx.today.getDate() + DAYS_AHEAD));
  const all = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const url = `${WVML_API}?per_page=${WVML_PER_PAGE}&page=${page}&start_date=${ctx.todayStr}&end_date=${until}%2023:59:59&status=publish`;
    const body = JSON.parse((await ctx.fetch(url)).text);
    if (!Array.isArray(body.events)) throw new Error('the events API sent no list of events');
    all.push(...body.events);
    pages = body.total_pages ?? 1;
    // Half a list would drop the later programs.
    if (pages > WVML_MAX_PAGES) throw new Error(`the events API lists ${pages} pages`);
  }
  return all;
}

const parsers = {
  // West Vancouver's adult and seniors' programs, from its events API.
  async 'wvml-events'(check, _plain, _home, ctx) {
    const events = await wvmlEvents(ctx);
    check.observedSessions = events.length;
    const found = events.filter(isWvmlAdultProgram).map((e) => toWvmlEvent(e, check.id)).filter(Boolean);
    check.parsed = { listed: events.length, adult: found.length };
    if (!found.length) { check.note = 'No adult programs parsed from the events API; kept last verified dates.'; return; }
    replaceSource(check, found, ctx);
  },
  // The City Library's adult and seniors' programs, from its calendar and each
  // program's own page. A page that fails to load throws, keeping the last list.
  async 'nvcl-programs'(check, _plain, first, ctx) {
    const cards = await calendarCards(check, first, ctx);
    check.observedSessions = cards.length;
    const listed = cards.filter((c) => c.date >= ctx.todayStr && !isChildCard(c));
    // A series repeats one title and description, so one page is read for each.
    const urls = new Map(listed.map((c) => [c.title, c.url]));
    const pages = new Map(await Promise.all([...urls].map(async ([title, url]) => [title, parseNvclEvent((await ctx.fetch(url)).text)])));
    const found = listed.filter((c) => isAdultProgram(pages.get(c.title))).map((c) => toLibraryEvent(c, pages.get(c.title), check.id));
    check.parsed = { listed: cards.length, adult: found.length };
    if (!found.length) { check.note = 'No adult programs parsed from the calendar; kept last verified dates.'; return; }
    // A room that names no venue is filed under "other places". Only the venue
    // line counts: every title ends in "City Library", wherever it is held.
    replaceSource(check, found.map((e) => (e.venueIds || ctx.hasVenue({ venue: e.venue }) ? e : { ...e, venueIds: ['library-offsite'] })), ctx);
  },
  // NVDPL's book club dates are a PDF, entered by hand: watch for a new one.
  async 'nvdpl-book-clubs'(check, _plain, html, ctx) {
    if (html.includes(BOOK_CLUB_PDF)) return;
    check.note = 'The book clubs page no longer links the schedule these dates came from.';
    ctx.change(`${check.name}: new or removed schedule PDF, review ${check.url}`);
  },
  // Baby Storytime runs on the standing rule's Fridays. Each sitting has its
  // own event page whose address changes, so the dates are read from the
  // calendar: a Friday it skips, or cancels both sittings of, is an exception.
  async nvcl(check, _plain, first, ctx) {
    const sittings = (await calendarCards(check, first, ctx))
      .filter((c) => c.date >= ctx.todayStr && /\bbaby storytime\b/i.test(c.title));
    const dates = [...new Set(sittings.map((c) => c.date))].sort();
    check.parsed = { dates };
    if (!dates.length) { check.note = 'No Baby Storytime on the library calendar; Friday rule stands.'; return; }
    check.reconciled = true;
    check.through = dates.at(-1);
    const off = [];
    const cancelled = [];
    for (let d = new Date(`${ctx.todayStr}T12:00:00`); iso(d) <= check.through; d.setDate(d.getDate() + 1)) {
      const ds = iso(d);
      if (!ruleApplies(ctx.rule('babyStorytime'), ds)) continue;
      const onDay = sittings.filter((c) => c.date === ds);
      if (!onDay.length) off.push(ds);
      else if (onDay.every((c) => c.cancelled)) cancelled.push(ds);
    }
    const before = ctx.exception('babyStorytime');
    const next = { off, cancelled, coverage: `${ctx.todayStr}..${check.through}` };
    const dayList = (x) => JSON.stringify([x?.off ?? [], x?.cancelled ?? []]);
    if (dayList(next) !== dayList(before)) ctx.change(`NVCL Baby Storytime: rule exceptions [off, cancelled] ${dayList(before)} -> ${dayList(next)}`);
    ctx.setException('babyStorytime', next);
  },
  async 'nvdpl-rss'(check, _plain, _text, ctx) {
    // The December post is a JS-rendered Wix page, so watch the RSS feed
    // for a new post about next month instead.
    const { text } = await ctx.fetch('https://www.nvdpl.ca/blog-feed.xml');
    const titles = [...text.matchAll(/<item>[\s\S]*?<title><!\[CDATA\[([^\]]+)\]\]><\/title>/g)].map((m) => m[1]);
    check.parsed = { latestPosts: titles.slice(0, 5) };
    const nextMonth = nextMonthName(ctx.today);
    const post = titles.find((t) => new RegExp(nextMonth, 'i').test(t));
    if (post) ctx.change(`NVDPL: new post "${post}" — review for new Baby Social / Babytime / Family Funtime dates`);
  },
};

export default {
  id: 'libraries',
  filter: true,
  check: (ctx) => ctx.checkPages(parsers),
};
