// North Shore Neighbourhood House.
import { parseNsnh, nextMonthName } from '../parsers.mjs';

const parsers = {
  async nsnh(check, plain, _text, ctx) {
    const mentions = parseNsnh(plain);
    check.parsed = { monthDayMentions: mentions.slice(0, 12) };
    const nextMonth = nextMonthName(ctx.today);
    const mentioned = new RegExp(nextMonth, 'i').test(plain);
    check.note = mentioned ? `${nextMonth} mentioned on the page — check whether the ${nextMonth} playgroup schedule is posted.` : `No ${nextMonth} schedule on the page yet.`;
    if (mentioned) ctx.change(`NSNH: "${nextMonth}" now appears on the family-programs page — review whether the ${nextMonth} playgroup schedule is posted`);
  },
};

export default {
  id: 'nsnh',
  label: 'NS Neighbourhood House',
  chip: 'NS Neighbourhood House',
  hint: '<strong>North Shore Neighbourhood House only</strong> — Family Playgroup Drop In (winter term from Jan 5, 225 East 2nd St), Sunshine Song &amp; Play Time (Mondays from Jan 11), and the Easter Bunny Breakfast (Mar 13, 2027).',
  check: (ctx) => ctx.checkPages(parsers),
};
