// District, City and West Vancouver libraries.
import { isAdultProgram, isChildCard, parseNvclCalendar, parseNvclEvent, toLibraryEvent } from '../library.mjs';
import { iso, parseNvcl, nextMonthName } from '../parsers.mjs';
import { ruleApplies } from '../rules.mjs';

// How far ahead the City Library's programs are listed.
const DAYS_AHEAD = 90;
const MAX_PAGES = 12;
// The book club schedule typed into events.json, as linked on the book clubs page.
const BOOK_CLUB_PDF = 'c6ead0_8054f401f7254b929a0f1c3a98cc137b.pdf';

const parsers = {
  // The City Library's adult and seniors' programs, from its calendar and each
  // program's own page. A page that fails to load throws, keeping the last list.
  async 'nvcl-programs'(check, _plain, first, ctx) {
    const until = iso(new Date(ctx.today.getFullYear(), ctx.today.getMonth(), ctx.today.getDate() + DAYS_AHEAD));
    let { events: cards, lastPage } = parseNvclCalendar(first);
    for (let page = 1; page <= Math.min(lastPage, MAX_PAGES) && !(cards.at(-1)?.date > until); page++) {
      const next = parseNvclCalendar((await ctx.fetch(`${check.url}?page=${page}`)).text);
      cards = [...cards, ...next.events];
      lastPage = Math.max(lastPage, next.lastPage);
    }
    check.observedSessions = cards.length;
    const listed = cards.filter((c) => c.date >= ctx.todayStr && c.date <= until && !isChildCard(c));
    // A series repeats one title and description, so one page is read for each.
    const urls = new Map(listed.map((c) => [c.title, c.url]));
    const pages = new Map(await Promise.all([...urls].map(async ([title, url]) => [title, parseNvclEvent((await ctx.fetch(url)).text)])));
    const found = listed.filter((c) => isAdultProgram(pages.get(c.title))).map((c) => toLibraryEvent(c, pages.get(c.title), check.id));
    check.parsed = { listed: cards.length, adult: found.length };
    if (!found.length) { check.note = 'No adult programs parsed from the calendar; kept last verified dates.'; return; }
    const mine = () => JSON.stringify(ctx.activities().filter((e) => e.sourceId === check.id));
    const before = mine();
    ctx.replaceActivities([
      ...ctx.activities().filter((e) => e.sourceId !== check.id),
      // A room that names no venue is filed under "other places". Only the venue
      // line counts: every title ends in "City Library", wherever it is held.
      ...found.map((e) => (e.venueIds || ctx.hasVenue({ venue: e.venue }) ? e : { ...e, venueIds: ['library-offsite'] })),
    ]);
    check.reconciled = true;
    check.through = found.map((e) => e.date).sort().at(-1);
    if (mine() !== before) ctx.change(`${check.name}: ${found.length} adult program date(s) through ${check.through}`);
  },
  // NVDPL's book club dates are a PDF, entered by hand: watch for a new one.
  async 'nvdpl-book-clubs'(check, _plain, html, ctx) {
    if (html.includes(BOOK_CLUB_PDF)) return;
    check.note = 'The book clubs page no longer links the schedule these dates came from.';
    ctx.change(`${check.name}: new or removed schedule PDF, review ${check.url}`);
  },
  async nvcl(check, plain, _text, ctx) {
    const dates = parseNvcl(plain, ctx.today);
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
    if (ctx.todayStr > startFrom) startFrom = ctx.todayStr;
    for (let d = new Date(`${startFrom}T12:00:00`); iso(d) <= hi; d.setDate(d.getDate() + 1)) {
      const ds = iso(d);
      if (ruleApplies(ctx.rule('babyStorytime'), ds) && !dates.includes(ds)) off.push(ds);
    }
    const before = (ctx.exception('babyStorytime')?.off ?? []).slice().sort();
    if (JSON.stringify(off.sort()) !== JSON.stringify(before)) ctx.change(`NVCL Baby Storytime: rule exceptions ${JSON.stringify(before)} -> ${JSON.stringify(off.sort())}`);
    ctx.setException('babyStorytime', { off: off.sort(), coverage: `${lo}..${hi}` });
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
