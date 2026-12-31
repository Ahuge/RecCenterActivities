// Following an activity or a venue: what changed since this browser last
// looked, and which notifications that is worth. Pure (no DOM, no storage, no
// network): the page, the service worker and the tests share it. The build
// inlines it into site/app.js and site/sw.js, so keep it free of imports.
//
// Nothing here talks to a server. "Sending" is a function the caller passes in:
// the browser's own notifications on the page and in the service worker, a fake
// in the tests.
//
// An index is the schedule by activity: { from, until, items: { key: { title,
// venue, occ: [[date, start, end, state, timeLabel]] } } }. A state is what
// scripts/freshness.mjs words: cancelled, closed, unlisted or ''.

export const FOLLOW_KEY = 'vancouverrec-follows-v1';
// Also the tag of the periodic background check.
export const FOLLOW_CACHE = 'vancouverrec-follows';
// Both from the site's earlier name. FOLLOW_KEY's old value is moved with the
// other saved values (scripts/move.mjs).
const OLD_FOLLOW_CACHE = 'ppgt-follows';
// How far ahead changes are watched.
export const FOLLOW_DAYS = 150;
const NEWS_MAX = 50;

export const followKey = (venueId, title) => `${venueId}|${title}`;

function addDays(ds, n) {
  const [y, m, d] = ds.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
// The Sunday starting the week a date is in.
const weekOf = (ds) => addDays(ds, -new Date(`${ds}T00:00:00Z`).getUTCDay());

// eventsOn(ds) is that day's events; venueIdOf(event) the venue it is at.
export function scheduleIndex(today, eventsOn, venueIdOf, days = FOLLOW_DAYS) {
  const items = {};
  for (let i = 0; i < days; i++) {
    const ds = addDays(today, i);
    for (const e of eventsOn(ds)) {
      const venue = venueIdOf(e) ?? '';
      const key = followKey(venue, e.title);
      items[key] ??= { title: e.title, venue, occ: [] };
      const occ = [ds, e.start ?? '', e.end ?? '', e.state ?? '', e.timeLabel ?? ''];
      if (!items[key].occ.some((o) => o[0] === ds && o[1] === occ[1])) items[key].occ.push(occ);
    }
  }
  return { from: today, until: addDays(today, days - 1), items };
}

// seen: the followed part of the schedule as last looked at. data: the date of
// that schedule, so an older cached page never reports it backwards.
export const emptyFollows = () => ({
  activities: {}, venues: {}, notify: false, digest: false, week: '', seen: {}, until: '', data: '', news: [], rev: 0,
});

// A stored state, or an empty one when it is not one.
export function loadFollows(raw) {
  const state = emptyFollows();
  if (!raw || typeof raw !== 'object') return state;
  for (const [name, value] of Object.entries(state)) {
    const given = raw[name];
    if (typeof given === typeof value && given !== null && Array.isArray(given) === Array.isArray(value)) state[name] = given;
  }
  return state;
}

export const followsAnything = (state) => Object.keys(state.activities).length > 0 || Object.keys(state.venues).length > 0;
const covers = (state, key, item) => Object.hasOwn(state.activities, key) || Object.hasOwn(state.venues, item.venue);

// The followed part of an index. A followed activity with nothing listed any
// more stays in, empty, so that its dates read as removed.
function followed(state, index) {
  const out = {};
  for (const [key, item] of Object.entries(index.items)) if (covers(state, key, item)) out[key] = item;
  for (const [key, item] of Object.entries(state.seen)) {
    if (!out[key] && covers(state, key, item)) out[key] = { title: item.title, venue: item.venue, occ: [] };
  }
  return out;
}

// After following or unfollowing: newly covered activities start from what is
// listed now (following is not news), the rest keep what was last seen.
export function rebase(state, index, data = '') {
  const next = { ...state, seen: {}, rev: state.rev + 1, until: state.until || index.until, data: state.data || data };
  for (const [key, item] of Object.entries(followed(state, index))) next.seen[key] = state.seen[key] ?? item;
  if (!followsAnything(state)) Object.assign(next, { until: '', data: '' });
  next.news = state.news.filter((c) => next.seen[c.key]);
  return next;
}

const OFF = ['cancelled', 'closed'];
const running = (occ) => !!occ && !occ[3];

function changeKind(before, after) {
  const was = before?.[3] ?? '', is = after?.[3] ?? '';
  if (!after) return before && was !== 'unlisted' ? 'removed' : null;
  if (OFF.includes(is)) return is === was ? null : is;
  if (is === 'unlisted') return running(before) ? 'removed' : null;
  if (!before) return 'added';
  if (was) return 'restored';
  return before[2] !== after[2] || before[4] !== after[4] ? 'time' : null;
}

// Changes to dates from today on, within what both schedules cover: a date that
// only now came into range was not "added". A listing can drop a session once it
// has started, so one missing today is not "removed"; cancelled or closed is said.
export function diffSchedules(before, after, { today, until }) {
  const changes = [];
  for (const [key, item] of Object.entries(after)) {
    const byTime = (occ) => new Map((occ ?? []).filter((o) => o[0] >= today && o[0] <= until).map((o) => [`${o[0]} ${o[1]}`, o]));
    const was = byTime(before[key]?.occ), is = byTime(item.occ);
    const found = [];
    for (const at of new Set([...was.keys(), ...is.keys()])) {
      const kind = changeKind(was.get(at), is.get(at));
      if (!kind) continue;
      const [date, start, end, , timeLabel] = is.get(at) ?? was.get(at);
      found.push({ key, title: item.title, date, start, end, timeLabel, kind });
    }
    // One start gone and one new on the same day is a new time, not two changes.
    for (const gone of found.filter((c) => c.kind === 'removed')) {
      const same = found.filter((c) => c.date === gone.date && (c.kind === 'removed' || c.kind === 'added'));
      if (same.length !== 2) continue;
      const came = same.find((c) => c.kind === 'added');
      if (!came) continue;
      came.kind = 'time';
      came.was = gone.start;
      found.splice(found.indexOf(gone), 1);
    }
    changes.push(...found.filter((c) => c.kind !== 'removed' || c.date > today));
  }
  return changes.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.start.localeCompare(b.start));
}

export const changeId = (c) => [c.key, c.date, c.start, c.kind, c.end, c.timeLabel].join('|');

// What is on for the followed activities in the seven days from today.
export function weekAhead(state, index, today) {
  const last = addDays(today, 6);
  return Object.entries(followed(state, index))
    .flatMap(([key, item]) => item.occ.filter((o) => o[0] >= today && o[0] <= last && running(o))
      .map(([date, start, end, , timeLabel]) => ({ key, title: item.title, date, start, end, timeLabel })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start) || a.title.localeCompare(b.title));
}

// Compare the schedule with what was last seen. `already` is what the service
// worker has sent since the state was saved: { ids, digest }. Returns the new
// state, the changes found and the notifications due (none without opt-in).
export function checkFollows(state, index, { today, data, already = {} }) {
  const none = { state, changes: [], notices: [] };
  if (!followsAnything(state) || data < state.data) return none;
  const now = followed(state, index);
  const changes = diffSchedules(state.seen, now, { today, until: [state.until, index.until].sort()[0] });
  const slot = (c) => `${c.key}|${c.date}|${c.start}`;
  // A new time also replaces what was said about the old one.
  const replaced = new Set(changes.flatMap((c) => [slot(c), ...(c.was === undefined ? [] : [slot({ ...c, start: c.was })])]));
  const news = [...state.news.filter((c) => c.date >= today && !replaced.has(slot(c))), ...changes]
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, NEWS_MAX);
  const notices = [];
  const sent = new Set(already.ids ?? []);
  const fresh = changes.filter((c) => !sent.has(changeId(c)));
  if (state.notify && fresh.length) notices.push({ kind: 'changes', items: fresh });
  let week = state.week > (already.digest ?? '') ? state.week : already.digest;
  if (state.notify && state.digest && week < weekOf(today)) {
    week = weekOf(today);
    const items = weekAhead(state, index, today);
    if (items.length) notices.push({ kind: 'digest', items });
  }
  const next = { ...state, seen: now, until: index.until, data, news, week };
  if (JSON.stringify(next) !== JSON.stringify(state)) next.rev = state.rev + 1;
  return { state: next, changes, notices };
}

// Turning notifications on never sends a backlog: the digest starts next week.
export function setNotify(state, on, today) {
  return { ...state, notify: on, digest: on && state.digest, week: on ? weekOf(today) : state.week, rev: state.rev + 1 };
}
export function setDigest(state, on, today) {
  return { ...state, digest: on && state.notify, week: weekOf(today), rev: state.rev + 1 };
}

const LINES = 4;

// One notification as { title, body, tag }. words: { locale, changes, digest,
// more, kinds: { added, … } } in the visitor's language; activity names stay as
// published.
export function notificationFor(notice, words) {
  const day = (ds) => new Intl.DateTimeFormat(words.locale, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${ds}T00:00:00Z`));
  const lines = notice.items.slice(0, LINES)
    .map((c) => `${day(c.date)}${c.start ? ` ${c.start}` : ''} · ${c.title}${c.kind ? `: ${words.kinds[c.kind]}` : ''}`);
  const left = notice.items.length - lines.length;
  if (left > 0) lines.push(words.more.replace('{n}', left));
  return { title: words[notice.kind], body: lines.join('\n'), tag: `vancouverrec-${notice.kind}` };
}

export async function deliver(notices, words, send) {
  for (const notice of notices) await send(notificationFor(notice, words));
}

// The service worker's check, run when the browser wakes an installed app.
// `store` reads and writes the two records the page shares with it: follows
// ({ state, words }, written by the page) and sent (written only here).
export async function backgroundCheck({ store, fetchSchedule, send, today }) {
  const saved = await store.read('follows');
  if (!saved?.state.notify || !followsAnything(saved.state)) return;
  const schedule = await fetchSchedule();
  if (!schedule) return;
  const sent = (await store.read('sent')) ?? {};
  const already = sent.rev === saved.state.rev ? sent : { digest: sent.digest };
  const { changes, notices } = checkFollows(saved.state, schedule, { today, data: schedule.data, already });
  await deliver(notices, saved.words, send);
  const digest = notices.some((n) => n.kind === 'digest') ? weekOf(today) : sent.digest;
  await store.write('sent', { rev: saved.state.rev, ids: changes.map(changeId), digest });
}

/* Take over the worker's records (what it has already sent) and its periodic
   check from the earlier name. The page runs this before reading them and the
   worker when it takes over, so either may come first. `periodicSync` is the
   registration's, where the browser has it. */
export async function moveFollowing(cacheStorage, periodicSync) {
  try {
    if (await cacheStorage.has(OLD_FOLLOW_CACHE)) {
      const from = await cacheStorage.open(OLD_FOLLOW_CACHE), to = await cacheStorage.open(FOLLOW_CACHE);
      for (const name of ['follows.json', 'sent.json']) {
        const hit = await from.match(name);
        if (hit && !(await to.match(name))) await to.put(name, hit);
      }
      await cacheStorage.delete(OLD_FOLLOW_CACHE);
    }
  } catch (_e) {} // Left in place, to be tried again.
  try {
    if ((await periodicSync?.getTags())?.includes(OLD_FOLLOW_CACHE)) {
      await periodicSync.register(FOLLOW_CACHE, { minInterval: 12 * 60 * 60 * 1000 });
      await periodicSync.unregister(OLD_FOLLOW_CACHE);
    }
  } catch (_e) {} // The next visit registers the check again.
}
