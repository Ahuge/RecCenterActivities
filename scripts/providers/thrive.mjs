// Thrive Family Centres: the calendar against the standing rules.
import { iso, parseThrive } from '../parsers.mjs';
import { ruleApplies } from '../rules.mjs';

const parsers = {
  async thrive(check, plain, _text, ctx) {
    const { blocks, programs, cancelled } = parseThrive(plain, ctx.today);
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
      expected: (d) => ruleApplies(ctx.rule(id), iso(d)),
    }));
    for (const rule of rules) {
      const have = new Set(rule.dates);
      const off = [];
      let startFrom = lo;
      if (ctx.todayStr > startFrom) startFrom = ctx.todayStr;
      for (let d = new Date(`${startFrom}T12:00:00`); iso(d) <= hi; d.setDate(d.getDate() + 1)) {
        const ds = iso(d);
        if (rule.expected(d) && !have.has(ds) && !cancelled[rule.id].includes(ds)) off.push(ds);
      }
      const before = (ctx.exception(rule.id)?.off ?? []).slice().sort();
      if (JSON.stringify(off.sort()) !== JSON.stringify(before)) {
        ctx.change(`Thrive ${rule.id}: rule exceptions ${JSON.stringify(before)} -> ${JSON.stringify(off.sort())}`);
      }
      const called = cancelled[rule.id].filter((ds) => ds >= ctx.todayStr);
      if (called.length) ctx.change(`Thrive ${rule.id}: published cancellations ${JSON.stringify(called)}`);
      ctx.setException(rule.id, { off: off.sort(), coverage: `${lo}..${hi}`, ...(called.length && { cancelled: called }) });
    }
  },
};

export default {
  id: 'thrive',
  label: 'Thrive',
  chip: 'Thrive',
  hint: '<strong>Thrive only</strong> — Pancakes &amp; Play, Learning Together Through Play, Baby Basics and the other Family Services programs, plus Thrive-run Mother Goose sign-ups.',
  check: (ctx) => ctx.checkPages(parsers),
};
