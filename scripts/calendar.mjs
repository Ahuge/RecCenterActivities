// The page's calendar logic, shared by the page and the tests. Pure: no
// DOM, no localStorage, no network. The build inlines this module into
// site/app.js (stripping the exports, like scripts/rules.mjs), so the page
// and the tests run the same code.
//
// getEventsForDate takes its data as a context object so the tests can
// feed it small fixtures instead of the whole data set:
//   { sessions, swimSessions, specialEvents, specialUrls, standingRules,
//     ruleExceptions, gymUrls, gymFallbackUrl, swimUrl, register, ruleApplies,
//     notices, noticeApplies, camps, teen, lessons, fitness, campEventsOn, teenEventsOn,
//     lessonEventsOn }
// The last ones are day camps, teen drop-ins and swim and fitness courses (scripts/camps.mjs).
// Activities that are cancelled, closed or missing from the source schedule
// are returned with a `state` (and are not running), not dropped.

export function dateStrOf(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* Effective end time for a weekly session on a date, or null when it doesn't run that day. */
export function sessionEndOn(s, ds) {
  if (s.only && s.only.indexOf(ds) === -1) return null;
  if (s.skip && s.skip.indexOf(ds) > -1) return null;
  return (s.endOverrides?.[ds]) || s.end;
}

function ruleState(ruleExceptions, id, ds) {
  const e = ruleExceptions[id];
  if (e?.cancelled?.includes(ds)) return 'cancelled';
  return e?.off?.includes(ds) ? 'unlisted' : undefined;
}

// Which source record dates a one-off event (scripts/freshness.mjs).
function specialSource(e, url) {
  if (e.sourceId) return e.sourceId;
  if (e.source === 'capilano') return 'capilano-family';
  if (e.source === 'thrive') return 'thrive-calendar';
  if (e.source === 'nsnh') return 'nsnh-family';
  return url.includes('nvdpl.ca/post/december') ? 'nvdpl-december' : undefined;
}

function gymUrl(ctx, s) {
  return ctx.gymUrls[`${s.centre}|${s.day}|${s.start}`] || ctx.gymFallbackUrl;
}

export function getEventsForDate(date, ctx) {
  const ds = dateStrOf(date), dow = date.getDay(), out = [];
  const closedDay = ctx.closedDays?.includes(ds); // rec centres shut altogether (data/seasons.json); Jan 1 is handled per-session
  // Gym playtime (weekly, with the verified per-date exceptions on each session)
  if (!closedDay) {
    ctx.sessions.filter((s) => s.day === dow).forEach((s) => {
      // `only` sessions were never scheduled off their dates; a skipped date
      // is a usual week the source no longer lists.
      if (s.only && !s.only.includes(ds)) return;
      const state = s.skip?.includes(ds) ? 'unlisted' : undefined;
      out.push({ dateStr: ds, title: `${s.centre} — ${s.label}`, venue: s.full, start: s.start, end: s.endOverrides?.[ds] || s.end, ages: s.ages, adultParticipates: s.adultParticipates, kind: 'Gym playtime', source: 'nvrc', url: gymUrl(ctx, s), centre: s.centre, label: s.label, sourceId: `nvrc-${s.centre}-${s.day}-${s.start}`, auto: true, state });
    });
  }
  // Pool swims. A swim session is either weekly (day) or dated (dates).
  // Weekly sessions can carry skipRanges for a holiday schedule that
  // replaces the standing pattern; dated sessions carry the replacement.
  if (!closedDay) {
    ctx.swimSessions.filter((s) => {
      if (s.dates) return s.dates.indexOf(ds) > -1;
      if (s.day !== dow) return false;
      return !(s.skipRanges ?? []).some((r) => ds >= r.from && ds <= r.to);
    }).forEach((s) => {
      const centre = s.centre || 'Karen Magnussen';
      const full = s.full || 'Karen Magnussen Community Recreation Centre';
      out.push({ dateStr: ds, title: `${centre} Pool — ${s.label}`, venue: `${full} · Pool${s.note ? ` · ${s.note}` : ''}`, start: s.start, end: s.end, ages: s.ages, adultParticipates: s.adultParticipates, kind: 'Pool swim', source: 'nvrc', url: s.url || ctx.swimUrl, centre, label: s.label, sourceId: s.sourceId, auto: !!s.sourceId, ...(s.adultsToo && { adultsToo: true }), state: s.cancelled ? 'cancelled' : undefined });
    });
  }
  // Standing weekly rules from data/standing-rules.json (shared with the
  // scraper). Rule exceptions from the daily scrape hide a rule on a date
  // the live calendar does not list.
  for (const rule of ctx.standingRules) {
    if (ctx.ruleApplies(rule, ds)) {
      out.push({ dateStr: ds, title: rule.title, venue: rule.venue, start: rule.start, end: rule.end, timeLabel: rule.timeLabel, unclearTimes: !!rule.timeLabel, ages: rule.ages, adultParticipates: rule.adultParticipates, kind: rule.kind, source: rule.source, url: rule.url, ruleId: rule.id, sourceId: rule.sourceId, auto: !!rule.autoChecked, state: ruleState(ctx.ruleExceptions, rule.id, ds), ...(rule.venueIds && { venueIds: rule.venueIds }) });
    }
  }
  for (const e of ctx.specialEvents.filter((e) => e.date === ds)) {
    out.push({ dateStr: ds, title: e.title, venue: e.venue, start: e.start, end: e.end, ages: e.ages, adultParticipates: e.adultParticipates, ...(e.audience && { audience: e.audience }), kind: e.kind, type: e.type, source: e.source || 'other', url: e.url || ctx.specialUrls[e.title] || '', sourceId: specialSource(e, ctx.specialUrls[e.title] || ''), auto: !!e.auto || e.source === 'capilano', state: e.cancelled ? 'cancelled' : undefined, ...(e.venueIds && { venueIds: e.venueIds }), ...(e.timeLabel && { timeLabel: e.timeLabel, unclearTimes: true }), ...(e.offer && { offer: e.offer }) });
  }
  if (ctx.camps) out.push(...ctx.campEventsOn(ds, ctx.camps));
  if (ctx.teen) out.push(...ctx.teenEventsOn(ds, ctx.teen));
  if (ctx.lessons) out.push(...ctx.lessonEventsOn(ds, ctx.lessons));
  if (ctx.fitness) out.push(...ctx.fitnessEventsOn(ds, ctx.fitness));
  const inForce = (ctx.notices ?? []).filter((n) => ds >= n.from && ds <= n.to);
  for (const ev of out) {
    const notice = inForce.find((n) => ctx.noticeApplies(n, ev));
    if (notice) ev.state = notice.type;
  }
  return out.map(ctx.register).sort((a, b) => (a.start || '99').localeCompare(b.start || '99'));
}

/* Lay events out Google Calendar-style: cluster overlapping events,
   then give each event a column inside its cluster so overlaps sit side by side. */
export function layoutTimeline(items) {
  const sorted = items.slice().sort((a, b) => a.sMin - b.sMin || b.eMin - a.eMin);
  let cluster = [], clusterEnd = -1;
  function flush() {
    if (!cluster.length) return;
    const cols = []; // end minute of the last event in each column
    cluster.forEach((it) => {
      let placed = -1;
      for (let i = 0; i < cols.length; i++) { if (cols[i] <= it.sMin) { placed = i; break; } }
      if (placed === -1) { cols.push(it.eMin); placed = cols.length - 1; }
      else cols[placed] = it.eMin;
      it.col = placed;
    });
    cluster.forEach((it) => { it.cols = cols.length; });
    cluster = []; clusterEnd = -1;
  }
  sorted.forEach((it) => {
    if (cluster.length && it.sMin >= clusterEnd) flush();
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.eMin);
  });
  flush();
  return sorted;
}

/* The day a key press moves to in the calendar grid (the ARIA grid pattern),
   or null when the key isn't one of the grid's. */
export function calendarKeyTarget(ds, key, rtl = false) {
  const [y, m, day] = ds.split('-').map(Number);
  const dow = new Date(y, m - 1, day).getDay();
  // In a right-to-left grid the next day is to the left.
  const days = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1, ArrowUp: -7, ArrowDown: 7, Home: -dow, End: 6 - dow }[key];
  if (days !== undefined) return dateStrOf(new Date(y, m - 1, day + days));
  const months = { PageUp: -1, PageDown: 1 }[key];
  if (months === undefined) return null;
  // Jan 31 + one month is the last day of February, not early March.
  const lastDay = new Date(y, m + months, 0).getDate();
  return dateStrOf(new Date(y, m - 1 + months, Math.min(day, lastDay)));
}

/* Pixels per hour for the day timeline: at least basePx, tall enough that
   every block fits its measured content, and never above maxPx. */
export function fitHourPx(blocks, basePx, maxPx) {
  const needed = blocks.map((b) => ((b.height + 4) * 60) / b.minutes);
  return Math.min(Math.max(basePx, maxPx), Math.ceil(Math.max(basePx, ...needed)));
}
