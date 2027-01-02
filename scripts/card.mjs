// The one activity card. Every place the page lists an activity renders it:
// Up next, the day timeline (compact form), the day list, Your plan, a shared
// plan, camps, holidays and sign-ups. Pure (no DOM, no network); the build
// inlines it into the page like scripts/join.mjs, after the modules imported
// here. It shows only what it is given: nothing is guessed.

import { formatAges } from './ages.mjs';
import { tr } from './i18n.mjs';
import { joinInfo } from './join.mjs';
import { typesOf } from './types.mjs';
import { colourOf } from './types.mjs';

// A row has room for a price only this long; Details has the publisher's own.
const SHORT_PRICE = 20;

/* A long price note cut to what a row can hold, using only what it says: "Free",
   the amount, or the range of amounts. '' when it names none. Returns HTML. */
export function shortPrice(price, esc) {
  const published = (v) => `<bdi lang="en">${esc(v)}</bdi>`;
  if (price.length <= SHORT_PRICE) return published(price);
  if (price.startsWith('Free (')) return published('Free');
  if (price.startsWith('Sources disagree')) return tr('card.priceDisagree');
  if (price.startsWith('Varies')) return tr('card.priceVaries');
  const amounts = [...new Set(price.match(/\$\d+(\.\d\d)?/g) ?? [])].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1)));
  if (!amounts.length) return '';
  return published(amounts.length > 1 ? `${amounts[0]}–${amounts.at(-1)}` : amounts[0]);
}

/* Who it is for: the published age range, with a short word where the data
   says one (an adult takes part, a seniors' source, an 18-and-under or
   adults-only range). null when nothing about age is on record. */
export function audienceOf(activity) {
  const band = activity.grades || formatAges(activity.ages);
  const { min = null, max = null } = activity.ages ?? {};
  const sources = [activity.source ?? []].flat();
  let who = '';
  if (activity.adultParticipates) who = 'card.withAdult';
  else if (sources.includes('seniors')) who = 'card.seniors';
  else if (activity.grades || (max !== null && max <= 227)) who = 'card.children';
  else if (activity.audience === 'adult' ? min === null && max === null : min !== null && min >= 228) who = 'card.adults';
  return band || who ? { who: who ? tr(who) : '', band, published: !!activity.grades } : null;
}

/* A provider's venue line is " · " separated facts: the place, sometimes a
   room or pool, then whatever else it says (price, ages, booking, notes). */
const ROOM = /room|gymnasium|multipurpose|arena|\bpool\b|aquatic|lounge|floor|collaboratory|\bhall\b|\brink\b/i;
const NOT_A_ROOM = /\$|regist|\bfree\b/i;
// StrongStart lists several schools, each with its hours.
const ANOTHER_PLACE = /^[A-Z][A-Za-z /]+ \d{1,2}:\d\d( [AP]M)?–\d{1,2}:\d\d [AP]M$/;

export function venueParts(venue) {
  const [first = '', ...rest] = String(venue ?? '').split(' · ');
  const isPlace = (f) => (ROOM.test(f) && !NOT_A_ROOM.test(f)) || ANOTHER_PLACE.test(f);
  return { place: [first, ...rest.filter(isPlace)].filter(Boolean).join(' · '), notes: rest.filter((f) => !isPlace(f)) };
}

const PRICE_FACT = /\$\d|^(free\b|by donation|pay what you can|included with admission|paid outing)/i;
// Said after a price, but about getting in, which the price line says itself.
const HOW_TAIL = /(,?( –)? drop-ins?( welcome)?|[.,] (advance |pre-?)?regist.*)[.!]?$/i;
const NOTE_REGISTER = /pre-?register|advance registration|registration required|registered participants/i;
const NOTE_DROP_IN = /^drop-ins?( welcome)?$|\bdrop-ins welcome\b|\bdrop-in$|^first-come/i;
const MEMBERSHIP = /^membership required$/i;
// Read before going, so it stays on the row.
const WARNING = /\bfull\b(?! meal)|waitlist|\bconfirm\b/i;

/* The activity's own price, as HTML, from its venue facts; '' when none. */
function ownPrice(notes, esc) {
  const facts = notes.filter((f) => PRICE_FACT.test(f) && !WARNING.test(f)).map((f) => f.replace(HOW_TAIL, '')
    // NVRC's list of fees reads as their range.
    .replace(/^NVRC lists (\$[\d.]+)(?:(?:, \$[\d.]+)*, (\$[\d.]+))?$/, (_, low, high) => (high ? `${low}–${high}` : low)));
  const own = facts.join(', ');
  // A long one that names no amount ("Included with admission") is kept whole.
  return own && (shortPrice(own, esc) || `<bdi lang="en">${esc(own)}</bdi>`);
}

/* The facts of the price and drop-in-or-register line, each with the look it
   gets on a row ('' for plain words). The offer's price gives way to the
   activity's own where the offer names none for it. */
function priceFacts(info, notes, esc) {
  if (!info.length) return [];
  if (info.length > 1) return [{ html: tr('card.joinInDetails'), look: '' }];
  const [{ price, type, way }] = info;
  const missing = [tr('join.notPublished'), tr('join.notChecked')].includes(price);
  const generic = missing || /^(Varies|Shown with)/.test(price);
  // A published price speaks for itself; a missing one needs its label.
  let value = (generic && ownPrice(notes, esc)) || '';
  if (!value) value = missing ? tr('join.price', { value: esc(price) }) : shortPrice(price, esc) || ownPrice(notes, esc);
  let how = way ? esc(type) : tr('join.how', { value: esc(type) });
  if (notes.some((f) => NOTE_REGISTER.test(f) && !NOTE_DROP_IN.test(f))) how = tr('join.registration');
  else if ((!way || way === 'either') && notes.some((f) => NOTE_DROP_IN.test(f))) how = tr('join.dropIn');
  else if (!way && notes.some((f) => /^registration recommended$/i.test(f))) how = '<bdi lang="en">Registration recommended</bdi>';
  const membership = notes.some((f) => MEMBERSHIP.test(f)) ? '<bdi lang="en">Membership required</bdi>' : '';
  const free = /^free\b/i.test(value.replace(/<[^>]*>/g, ''));
  // "How to join: not published" is a gap in the record, not a status.
  const known = how !== tr('join.how', { value: esc(type) }) || (way && !missing);
  return [
    { html: value, look: free ? 'pill pill-free' : /\$\d/.test(value) && !missing ? 'fact-price' : '' },
    { html: how, look: known ? 'pill' : '' },
    { html: membership, look: 'pill' },
  ].filter((fact) => fact.html);
}

// Facts as pills. The separators are still there to be read and copied.
const factsHtml = (facts) => facts.map((f) => `<span${f.look ? ` class="${f.look}"` : ''}>${f.html}</span>`).join('<span class="sr-only"> · </span>');

// Whether the price line already says what a holiday's price tag says.
function saidBy(line, tag) {
  const plain = (s) => s.replace(/<[^>]*>/g, '').replaceAll('-', ' ').toLowerCase();
  const said = plain(line).split(' · ');
  // "Register · $68.94" is said by "$68.94 for Dec 28–30 · Registration required".
  return plain(tag).split(' · ').every((part) => said.includes(part)
    || (part === 'register' && said.includes(plain(tr('join.registration'))))
    || (/^\$[\d.]+$/.test(part) && said.some((s) => s.startsWith(`${part} `))));
}

const registers = (info) => info.length === 1 && (info[0].way === 'registration' || info[0].way === 'either');

/* Where two rows on a day have the same title, hours and place, the venue
   notes that set this one apart; otherwise none. */
export function tellApart(event, sameDay) {
  const key = (e) => [e.title, e.start, e.end, e.timeLabel, venueParts(e.venue).place].join('|');
  // Not by id: the page builds ids from title, date and start, which twins
  // share. The row itself can stay in: it has all of its own notes.
  const twins = sameDay.filter((e) => key(e) === key(event)).map((e) => venueParts(e.venue).notes);
  return venueParts(event.venue).notes.filter((note) => twins.some((notes) => !notes.includes(note)));
}

/* A sign-up's "when" line without the parts that only give a price the price
   line shows: "$68.94 total", "Free drop-in", "$8 child / $15 adult". */
export function withoutPrice(when, price) {
  const amounts = (text) => text.match(/\$\d+(\.\d\d)?/g) ?? [];
  const repeats = (part) => {
    if (/^free( drop-in)?$/i.test(part)) return /^free\b/i.test(price);
    return /^\$[\d.]+( total| child \/ \$[\d.]+ adult)?$/.test(part) && amounts(part).every((a) => amounts(price).includes(a));
  };
  return when.split(' · ').filter((part) => !repeats(part)).join(' · ');
}

/* The buttons, the first one being the primary action.
   - plan: add to calendar (while it can still be), then remove.
   - elsewhere: book when the provider asks for registration and publishes a
     link, then save. A cancelled or closed activity offers only unsaving.
   - something that cannot be saved (holidays, sign-ups): book, or else
     `fallback` ({ href, label, external }). */
function actionsHtml(activity, info, o, h) {
  const { esc, safeUrl } = h;
  const about = { title: activity.title, time: o.timeText ?? '' };
  const button = (cls, attrs, label, text) => `<button type="button" class="${cls}" ${attrs} aria-label="${esc(label)}">${text}</button>`;
  const link = (cls, { href, label, external, translated }, attrs = '') => {
    const url = external ? safeUrl(href) : href;
    if (!url) return '';
    const text = translated ? esc(label) : `<bdi lang="en">${esc(label)}</bdi>`;
    return `<a class="${cls}" href="${esc(url)}"${external ? ' target="_blank" rel="noopener"' : ''} aria-label="${esc(tr('card.bookLabel', { label, title: activity.title }))}"${attrs}>${text}${external ? ' ↗' : ''}</a>`;
  };
  if (o.context === 'shared') return '';
  if (o.context === 'plan') {
    const add = o.addable ? button('card-btn card-primary', `data-ics-id="${esc(activity.id)}"`, tr('ics.label', about), tr('ics.add')) : '';
    return add + button('card-btn remove-btn', `data-remove-id="${esc(activity.id)}"`, tr('plan.remove', about), tr('card.remove'));
  }
  // Camps say when registration has closed: the link stays, in the details.
  const closed = activity.offer?.noteKey === 'camps.status.closed';
  const booking = !activity.state && !closed && registers(info) && info[0].booking?.url;
  const book = (cls) => (booking ? link(cls, { href: info[0].booking.url, label: info[0].booking.label, translated: info[0].booking.translated, external: true }, ` data-book="${typesOf(activity).join(' ')}"`) : '');
  // The timeline has room for one button: saving. Booking is on the full card.
  const booked = o.compact ? '' : book('card-btn card-primary');
  if (o.pickable) {
    if (activity.state && !o.picked) return '';
    const text = o.picked ? tr(o.compact ? 'card.savedShort' : 'pick.picked') : tr('pick.add');
    return booked + button(`card-btn pick-btn ${booked ? '' : 'card-primary'} ${o.picked ? 'picked' : ''}`, `data-pick-id="${esc(activity.id)}" aria-pressed="${!!o.picked}"`, tr(o.picked ? 'pick.pickedLabel' : 'pick.label', about), text);
  }
  return booked || (o.fallback ? link('card-btn card-primary', o.fallback) : '');
}

/* The card for one activity.

   activity: { id, title, kind, venue, ages, adultParticipates, grades, source,
     state, dateStr, start, offer }
   o: context ('day' | 'timeline' | 'next' | 'plan' | 'shared' | 'camps' |
     'highlight'), join (data/join.json), timeHtml, timeText, and optionally
     compact, tag, heading, url (the title's link), titleHref (an in-page one),
     pickable, picked, addable, fallback, noJoin, typeLabel, venueHtml, far,
     priceTag ({ text, html }), tellApart (venue notes to keep on the row),
     stateHtml, extraTags, noteHtml, fresh ({ text, warn }), details (HTML),
     open, className, attrs
   h: { esc, safeUrl } */
export function cardHtml(activity, o, h) {
  const { esc, safeUrl } = h;
  const tag = o.tag ?? 'li';
  const info = o.noJoin ? [] : joinInfo(activity, o.join);
  const audience = audienceOf(activity);
  const anchor = `card-${o.context}-${activity.id}`;
  const url = o.titleHref ? o.titleHref : safeUrl(o.url);
  const name = `<bdi lang="en">${esc(activity.title)}</bdi>`;
  const title = url ? `<a href="${esc(url)}"${o.titleHref ? ` data-card-link="${esc(o.titleHref.slice(1))}"` : ' target="_blank" rel="noopener"'}>${name}${o.titleHref ? '' : ' ↗'}</a>` : name;
  const band = audience && (audience.published ? `<bdi lang="en">${esc(audience.band)}</bdi>` : esc(audience.band));
  const who = audience ? [audience.who, band].filter(Boolean).join(' · ') : '';
  const published = (text) => `<bdi lang="en">${esc(text)}</bdi>`;
  const { place, notes } = venueParts(activity.venue);
  const venue = o.venueHtml ?? (place ? published(place) : tr('card.noVenue'));
  const facts = priceFacts(info, notes, esc);
  const price = facts.map((f) => f.html).join(' · ');
  const priceTag = o.priceTag && !saidBy(price, o.priceTag.text) ? o.priceTag.html : '';
  const said = price.replace(/<[^>]*>/g, '').split(' · ');
  const onRow = notes.filter((f) => WARNING.test(f) || (o.tellApart?.includes(f) && !said.includes(esc(f))));
  const heading = o.heading ?? 'h3';
  const line = (cls, html) => (html ? `<p class="${cls}">${html}</p>` : '');
  const classes = ['card', `t-${colourOf(activity)}`, o.compact && 'card-compact', activity.state && 'card-off', o.picked && 'picked', o.className].filter(Boolean).join(' ');
  const actions = actionsHtml(activity, info, o, h);

  if (o.compact) {
    return `<div class="${classes}" ${o.attrs ?? ''}><div class="card-main">
      <p class="card-time">${o.stateHtml ?? ''}${o.timeHtml || tr('card.noTime')}</p>
      <${heading} class="card-title">${title}</${heading}>
      ${o.extraTags ?? ''}
      <p class="card-venue">${o.typeLabel ? `${o.typeLabel} · ` : ''}${venue}</p>
      <p class="card-meta">${[audience ? `${audience.who ? `<span class="sr-only">${audience.who} </span>` : ''}${band}` : '', price, onRow.length ? published(onRow.join(' · ')) : ''].filter(Boolean).join(' · ')}</p>
    </div>${actions}</div>`;
  }

  // A row read like a timetable: when, then what, where, how much and for whom.
  const tags = [
    o.typeLabel ? `<span class="card-tag card-kind">${o.typeLabel}</span>` : '',
    who ? `<span class="card-tag card-audience">${who}</span>` : '',
    priceTag,
    o.extraTags ?? '',
  ].join('');
  // What else the venue line said, unless the row already says it.
  const rest = notes.filter((f) => !onRow.includes(f) && !said.includes(esc(f)));
  const details = `${rest.length ? `<p class="card-notes">${published(rest.join(' · '))}</p>` : ''}${o.details ?? ''}`;
  const summary = tr('card.detailsLabel', { title: activity.title, time: o.timeText ?? '' });
  return `<${tag} class="${classes}" id="${esc(anchor)}" ${o.attrs ?? ''}>
    <p class="card-time">${o.timeHtml || tr('card.noTime')}</p>
    <div class="card-body">
    <${heading} class="card-title">${o.stateHtml ?? ''}${title}</${heading}>
    ${line('card-venue', `${venue}${o.far ? ` · ${esc(o.far)}` : ''}`)}
    <div class="card-facts">
    ${line('card-price', factsHtml(facts))}
    <p class="card-tags">${tags}</p>
    </div>
    ${line(onRow.some((f) => WARNING.test(f)) ? 'card-note card-full' : 'card-note', onRow.length ? published(onRow.join(' · ')) : '')}
    ${o.noteHtml ?? ''}
    ${o.fresh ? `<p class="fresh ${o.fresh.warn ? 'fresh-warn' : ''}">${esc(o.fresh.text)}</p>` : ''}
    </div>
    ${actions ? `<div class="card-actions">${actions}</div>` : ''}
    ${details ? `<details class="card-more" data-card="${esc(anchor)}"${o.open ? ' open' : ''}><summary aria-label="${esc(summary)}">${tr('card.details')}</summary><div class="card-more-body">${details}</div></details>` : ''}
  </${tag}>`;
}
