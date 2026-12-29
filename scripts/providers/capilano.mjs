// Capilano Community Services: dated drop-ins.
import { parseCapilano } from '../parsers.mjs';

const parsers = {
  async capilano(check, plain, _text, ctx) {
    const found = parseCapilano(plain, ctx.today);
    check.parsed = { datedDropIns: found.length, dates: found.map((f) => f.date) };
    if (!found.length) { check.note = 'No dated drop-ins parsed; kept last verified dates.'; return; }
    check.reconciled = true;
    check.through = found.map((f) => f.date).sort().at(-1);
    let added = 0, removed = 0;
    for (const ev of found) if (ctx.upsertActivity(ev)) added++;
    // Drop Capilano sessions the live calendar no longer lists (future only,
    // and only inside the parsed calendar's coverage: the page text carries
    // one month at a time, so hand-verified sessions in later months — e.g.
    // January 2027, checked live Dec 24, 2026 while the text still showed
    // December — must survive until the calendar reaches them).
    const liveKeys = new Set(found.map((f) => `${f.title}|${f.date}`));
    const coverageEnd = found.map((f) => f.date).sort().at(-1);
    const beforeCount = ctx.events.specialEvents.length;
    ctx.removeActivities((e) => e.date >= ctx.todayStr && e.date <= coverageEnd && !liveKeys.has(`${e.title}|${e.date}`));
    removed = beforeCount - ctx.events.specialEvents.length;
    if (added || removed) ctx.change(`Capilano: ${added} dated drop-in(s) added/updated, ${removed} no longer listed`);
  },
};

export default {
  id: 'capilano',
  label: 'Capilano Community Services',
  chip: 'Capilano Community Services',
  hint: '<strong>Capilano Community Services only</strong> — by-donation drop-ins at Lions Gate (Dec 7, 2026 – Jan 28, 2027, including the holiday week): Family Playgroup and Play &amp; Ask, plus Mother Goose as a watched item in Sign-ups (fall series ended Nov 13).',
  check: (ctx) => ctx.checkPages(parsers),
};
