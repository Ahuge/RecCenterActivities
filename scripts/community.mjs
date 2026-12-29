// Municipal community events. Pure parsers, no I/O: scripts/providers/community.mjs
// fetches, these read, and scripts/community.test.mjs tests them.
//
// The City of North Vancouver publishes its calendar as Trumba feeds (linked
// from cnv.org/RSS); the JSON one is read. A price, age or time the listing
// does not state is left out, never guessed.
import { createHash } from 'node:crypto';
import { CANCELLED_RE } from './freshness.mjs';

// A longer run (an exhibition, a theatre or shop season) is not a day's event.
export const MAX_RUN_DAYS = 7;

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…', eacute: 'é' };
const decode = (s) => String(s ?? '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, code) => {
  if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? all;
  return String.fromCodePoint(code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1)));
});
const text = (html) => decode(String(html ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''))
  .split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
const oneLine = (html) => text(html).replace(/,?\n/g, ', ').replaceAll(' · ', ', ');

// "Barrier-free event" and the like say nothing about the price.
const FREE = /(?<!-|\b(?:barrier|scent|nut|smoke|car|sugar|gluten|alcohol) )\bfree (?:entry|admission|event|of charge|to (?:attend|join|all))\b|\b(?:admission|entry|event) is free\b|\b(?:is|join(?: us)? for) a free\b(?!-)|\bcost: ?free\b/i;
// Anything here means "free" does not cover everyone, or the whole event.
const NOT_FREE = /\$ ?\d|pay[- ]what[- ]you[- ]can|by donation|with (?:museum )?admission|\btickets?\b|\bfree(?: \w+)? (?:for|with|to) (?:members|children|kids|youth|seniors|students)\b/i;

// The price the description states, or null. Amounts are not read.
export function publishedPrice(description) {
  if (/pay[- ]what[- ]you[- ]can/i.test(description)) return 'Pay what you can';
  if (/\b(?:admission )?by donation\b/i.test(description)) return 'By donation';
  if (/\bincluded (?:with|in) (?:museum )?admission\b/i.test(description)) return 'Included with admission';
  return FREE.test(description) && !NOT_FREE.test(description) ? 'Free' : null;
}

// "Audience: All Ages", "Audience: 5 and under", "Recommended for ages 18+".
export function publishedAges(description) {
  const range = (min, max) => ({ min: min === null ? null : min * 12, max: max === null ? null : max * 12 + 11 });
  if (/\bAudience: ?All Ages\b/i.test(description)) return { min: 0, max: null };
  const under = description.match(/\bAudience: ?(\d+) and under\b/i);
  if (under) return range(null, Number(under[1]));
  const from = description.match(/\b(?:Audience:|Recommended for) ?(?:ages? )?(\d+) ?(?:\+|and (?:up|over))/i);
  return from ? range(Number(from[1]), null) : { min: null, max: null };
}

const nextDay = (ds) => new Date(Date.parse(`${ds}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);

// The days an event is listed on, with the times the feed gives for them. The
// feed's times are local. An all-day end is the midnight after the last day.
function occurrences(e) {
  const [from, start] = String(e.startDateTime ?? '').slice(0, 16).split('T');
  const [to, end] = String(e.endDateTime ?? '').slice(0, 16).split('T');
  if (!/^\d{4}-\d\d-\d\d$/.test(from ?? '') || !/^\d{4}-\d\d-\d\d$/.test(to ?? '')) return [];
  const wording = oneLine(e.dateTimeFormatted).replace(/ P[CDS]T$/, '');
  if (!e.allDay) {
    if (from === to) return [start < end ? { date: from, start, end } : { date: from, start, timeLabel: wording }];
    if (to === nextDay(from) && end < start) return [{ date: from, start, timeLabel: wording }];
  }
  const days = [];
  for (let d = from; (e.allDay ? d < to : d <= to) || d === from; d = nextDay(d)) {
    days.push(d);
    if (days.length > MAX_RUN_DAYS) return [];
  }
  return days.map((date) => ({ date, timeLabel: e.allDay ? 'All day' : wording }));
}

const href = (html) => decode(String(html ?? '').match(/href="(https?:\/\/[^"]+)"/i)?.[1] ?? '') || null;

function offerFor(e, description, url) {
  const price = publishedPrice(description);
  const type = (/\bdrop-ins? (?:are )?welcome\b/i.test(description) && 'drop-in')
    || (/\bregistration (?:is )?required\b|\bpre-?register/i.test(description) && 'registration') || null;
  const more = href(e.webLink);
  const unchecked = [!price && 'price', !type && 'type', !more && 'booking'].filter(Boolean);
  return {
    price,
    type,
    booking: more ? { labelKey: 'community.more', url: more } : null,
    source: url,
    manual: [],
    ...(unchecked.length && { unchecked }),
  };
}

// One activity per listed day. Online-only events are left out.
export function parseTrumbaFeed(json, { sourceId }) {
  const list = JSON.parse(json);
  if (!Array.isArray(list)) throw new Error('the feed is not a list of events');
  return list.flatMap((e) => {
    const title = oneLine(e.title);
    const url = String(e.permaLinkUrl ?? '');
    if (!title || !url.startsWith('https://') || /^(?:online|virtual)/i.test(e.locationType ?? '')) return [];
    const description = text(e.description);
    const price = publishedPrice(description);
    const venue = [oneLine(e.location) || 'Location not published', price].filter(Boolean).join(' · ');
    return occurrences(e).map((when) => ({
      title,
      ...when,
      venue,
      ages: publishedAges(description),
      adultParticipates: false,
      kind: 'Community event',
      sourceId,
      url,
      auto: true,
      offer: offerFor(e, description, url),
      ...((e.canceled || CANCELLED_RE.test(title)) && { cancelled: true }),
    }));
  });
}

/* A fingerprint of the event pages in a sitemap, which also lists every other
   page on the site. */
export function sitemapEventsHash(xml) {
  const urls = [...String(xml).matchAll(/<loc>\s*([^<\s]+\/events\/[^<\s]+)\s*<\/loc>/g)].map((m) => m[1]).sort();
  return urls.length ? createHash('sha256').update(urls.join('\n')).digest('hex') : null;
}
