// Add-to-calendar (.ics, RFC 5545) files. Pure: no DOM, no network. The build
// inlines this file into the page script (stripping the exports), so keep it
// dependency-free.
//
// Times are written in UTC ("...Z"), worked out here from British Columbia's
// rules, not from the device's time zone data: BC has stayed on UTC-7 since
// March 8, 2026, and older devices still think it falls back to UTC-8 in
// winter. A UTC time is the right moment on every calendar.

const PERMANENT_FROM = '2026-03-08T02:00';

// The nth Sunday of a month (1-based), as a day of the month.
function nthSunday(year, month, n) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  return 1 + ((7 - first) % 7) + (n - 1) * 7;
}

/* Hours North Vancouver is behind UTC at a local date and time. Before the
   2026 change: daylight time from the second Sunday of March to the first
   Sunday of November (the rule since 2007; nothing here is older). */
export function vancouverOffsetHours(dateStr, time) {
  const at = `${dateStr}T${time}`;
  if (at >= PERMANENT_FROM) return 7;
  const year = Number(dateStr.slice(0, 4));
  const day = (month, n) => `${year}-${String(month).padStart(2, '0')}-${String(nthSunday(year, month, n)).padStart(2, '0')}T02:00`;
  return at >= day(3, 2) && at < day(11, 1) ? 7 : 8;
}

const compactUtc = (date) => `${date.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;

export function vancouverToUtc(dateStr, time) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, h + vancouverOffsetHours(dateStr, time), min));
}

function nextDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

// Scraped titles can carry a literal "&amp;".
const plainText = (v) => String(v ?? '').replaceAll('&amp;', '&');
const icsText = (v) => plainText(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');

/* Lines longer than 75 bytes are folded; a character is never split. */
export function foldIcsLine(line) {
  const encoder = new TextEncoder();
  let out = '', length = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (length + size > 75) { out += '\r\n '; length = 1; }
    out += ch;
    length += size;
  }
  return out;
}

// Without a single published start and end (hours differ by centre, several
// sittings), the entry is all-day and carries the published wording: a timed
// entry would state a time the source does not.
function eventLines(e, stamp) {
  const timed = !e.unclearTimes && !!e.start && !!e.end;
  const day = (ds) => ds.replaceAll('-', '');
  const url = /^https?:\/\/\S+$/.test(e.url ?? '') ? e.url : '';
  const summary = !timed && e.timeLabel ? `${e.title} (${e.timeLabel})` : e.title;
  return [
    'BEGIN:VEVENT',
    `UID:${e.id}@parent-participation-gym-times`,
    `DTSTAMP:${compactUtc(stamp)}`,
    timed ? `DTSTART:${compactUtc(vancouverToUtc(e.dateStr, e.start))}` : `DTSTART;VALUE=DATE:${day(e.dateStr)}`,
    timed ? `DTEND:${compactUtc(vancouverToUtc(e.dateStr, e.end))}` : `DTEND;VALUE=DATE:${day(nextDay(e.dateStr))}`,
    `SUMMARY:${icsText(summary)}`,
    e.venue ? `LOCATION:${icsText(e.venue)}` : '',
    e.description ? `DESCRIPTION:${icsText(e.description)}` : '',
    url ? `URL:${url}` : '',
    'END:VEVENT',
  ].filter(Boolean);
}

/* A whole calendar file. events: { id, dateStr, start, end, unclearTimes,
   timeLabel, title, venue, url, description }. */
export function buildIcs(events, stamp = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//parent-participation-gym-times//EN',
    'CALSCALE:GREGORIAN',
    ...events.flatMap((e) => eventLines(e, stamp)),
    'END:VCALENDAR',
  ];
  return `${lines.map(foldIcsLine).join('\r\n')}\r\n`;
}
