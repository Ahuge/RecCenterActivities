// Seniors' (55+) programs from several hosts; the pure parsers are in
// scripts/seniors.mjs.
import { stripHtml } from '../parsers.mjs';
import { isExercise, isSeniorAges, parseCapilanoSeniorAge, parseIcs, parseNvrcDropIns, parseNvrcProgram, reconcileSeniors, toSeniorEvent } from '../seniors.mjs';

const CAPILANO_SENIORS_ICS = 'https://www.capservices.ca/?post_type=tribe_events&ical=1&eventDisplay=list&tribe_events_cat=seniors-drop-in-programs%2Cseniors-events%2Cseniors-off-site-programs%2Cseniors-outreach-programs';

function applySeniors(ctx, check, found, options) {
  const mine = () => ctx.events.specialEvents.filter((e) => e.sourceId === check.id);
  const sorted = (list) => JSON.stringify(list.map((e) => JSON.stringify(e)).sort());
  const before = sorted(mine());
  const next = reconcileSeniors(ctx.activities(), found, { sourceId: check.id, today: ctx.todayStr, ...options });
  if (!next.through) { check.note = 'No upcoming sessions listed; kept last verified dates.'; return; }
  // The feeds name outings and rooms freely. One that matches no venue is
  // filed under "other places" rather than stopping the whole source.
  ctx.replaceActivities(next.events.map((e) => (ctx.hasVenue(e) ? e : { ...e, venueIds: ['seniors-offsite'] })));
  check.reconciled = true;
  check.through = next.through;
  if (sorted(mine()) !== before) ctx.change(`${check.name}: ${mine().length} dated session(s) through ${next.through}`);
}

const parsers = {
  // Parkgate Society's seniors' schedule, published dated on NVRC's drop-in
  // calendar. Ages and fees come from each program's own page.
  async 'parkgate-seniors'(check, _plain, text, ctx) {
    const listed = parseNvrcDropIns(text);
    check.observedSessions = listed.length;
    if (!listed.length) { check.note = 'No Parkgate drop-ins parsed; kept last verified dates.'; return; }
    // A program page that fails to load throws, which keeps the last dates.
    const programs = new Map(await Promise.all([...new Set(listed.map((s) => s.url))].map(async (url) => [url, parseNvrcProgram(stripHtml((await ctx.fetch(url)).text))])));
    const found = listed
      .filter((s) => isSeniorAges(programs.get(s.url).ages) && !isExercise(s.title))
      .map((s) => {
        const { ages, fee, membership } = programs.get(s.url);
        return toSeniorEvent(s, { host: 'Parkgate seniors', sourceId: check.id, ages, venue: [s.location, s.room, fee && (fee === '$0.00' ? 'Free' : fee), membership && 'Membership required'] });
      });
    check.parsed = { listed: listed.length, seniors: found.length, noAge: [...new Set(listed.filter((s) => !programs.get(s.url).ages).map((s) => s.title))] };
    if (!found.length) { check.note = 'No 55+ programs among the listed drop-ins; kept last verified dates.'; return; }
    applySeniors(ctx, check, found, {});
  },
  // Capilano Community Services' seniors calendar, as its iCal feed.
  async 'capilano-seniors'(check, plain, _text, ctx) {
    const ages = parseCapilanoSeniorAge(plain);
    if (!ages) { check.note = 'The seniors page no longer states an age; kept last verified dates.'; check.observedSessions = 0; return; }
    const { text } = await ctx.fetch(CAPILANO_SENIORS_ICS);
    const listed = parseIcs(text);
    check.observedSessions = listed.length;
    if (!listed.length) { check.note = 'No events parsed from the calendar feed; kept last verified dates.'; return; }
    const found = listed.filter((s) => !isExercise(s.title))
      .map((s) => toSeniorEvent(s, { host: 'Capilano seniors', sourceId: check.id, ages, venue: [s.location, s.cost, s.timeNote] }));
    check.parsed = { listed: listed.length, seniors: found.length };
    // The feed stops at 30 events, which can cut its last day short.
    applySeniors(ctx, check, found, { partialLastDay: listed.length >= 30 });
  },
  async 'nvdpl-rss'(check) {
    // The December post is a JS-rendered Wix page, so watch the RSS feed
    // for a new post about next month instead.
    const { text } = await fetchText('https://www.nvdpl.ca/blog-feed.xml');
    const titles = [...text.matchAll(/<item>[\s\S]*?<title><!\[CDATA\[([^\]]+)\]\]><\/title>/g)].map((m) => m[1]);
    check.parsed = { latestPosts: titles.slice(0, 5) };
    const nextMonth = nextMonthName(today);
    const post = titles.find((t) => new RegExp(nextMonth, 'i').test(t));
    if (post) changes.push(`NVDPL: new post "${post}" — review for new Baby Social / Babytime / Family Funtime dates`);
  },
};

export default {
  id: 'seniors',
  label: 'Seniors (55+)',
  chip: 'Seniors (55+)',
  hint: '<strong>Seniors (55+) only</strong> — social, arts, cards, lunches and talks from Silver Harbour, Parkgate seniors and Capilano seniors.',
  check: (ctx) => ctx.checkPages(parsers),
};
