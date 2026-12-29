// District, City and West Vancouver libraries.
import { iso, parseNvcl, nextMonthName } from '../parsers.mjs';
import { ruleApplies } from '../rules.mjs';

const parsers = {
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
  label: 'Libraries',
  chip: 'Libraries',
  hint: '<strong>Libraries only</strong> — NVDPL, City Library and West Van library times: Babytime, Baby Social, Baby Storytime, storytimes and library Mother Goose sign-ups.',
  check: (ctx) => ctx.checkPages(parsers),
};
