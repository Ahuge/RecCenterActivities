// The one activity card. Every place the page lists an activity renders it:
// Up next, the day timeline (compact form), the day list, Your plan, a shared
// plan, camps, holidays and sign-ups. Pure (no DOM, no network); the build
// inlines it into the page like scripts/join.mjs, after the modules imported
// here. It shows only what it is given: nothing is guessed.

import { formatAges } from './ages.mjs';
import { tr } from './i18n.mjs';
import { joinInfo } from './join.mjs';
import { colourOf, typesOf } from './types.mjs';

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

// The price and drop-in-or-register line.
function priceLine(info, esc) {
  if (!info.length) return '';
  if (info.length > 1) return tr('card.joinInDetails');
  const [{ price, type, way }] = info;
  const own = [tr('join.notPublished'), tr('join.notChecked')].includes(price);
  const how = way ? esc(type) : tr('join.how', { value: esc(type) });
  // A published price speaks for itself; a missing one needs its label.
  const value = own ? tr('join.price', { value: esc(price) }) : shortPrice(price, esc);
  return [value, how].filter(Boolean).join(' · ');
}

const registers = (info) => info.length === 1 && (info[0].way === 'registration' || info[0].way === 'either');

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
  const venue = o.venueHtml ?? (activity.venue ? `<bdi lang="en">${esc(activity.venue)}</bdi>` : tr('card.noVenue'));
  const price = priceLine(info, esc);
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
      <p class="card-meta">${[audience ? `${audience.who ? `<span class="sr-only">${audience.who} </span>` : ''}${band}` : '', price].filter(Boolean).join(' · ')}</p>
    </div>${actions}</div>`;
  }

  // A row read like a timetable: when, then what, where, how much and for whom.
  const tags = [
    o.typeLabel ? `<span class="card-tag">${o.typeLabel}</span>` : '',
    who ? `<span class="card-tag card-audience">${who}</span>` : '',
    o.extraTags ?? '',
  ].join('');
  const summary = tr('card.detailsLabel', { title: activity.title, time: o.timeText ?? '' });
  return `<${tag} class="${classes}" id="${esc(anchor)}" ${o.attrs ?? ''}>
    <p class="card-time">${o.timeHtml || tr('card.noTime')}</p>
    <div class="card-body">
    <${heading} class="card-title">${o.stateHtml ?? ''}${title}</${heading}>
    ${line('card-venue', `${venue}${o.far ? ` · ${esc(o.far)}` : ''}`)}
    ${line('card-price', price)}
    <p class="card-tags">${tags}</p>
    ${o.noteHtml ?? ''}
    ${o.fresh ? `<p class="fresh ${o.fresh.warn ? 'fresh-warn' : ''}">${esc(o.fresh.text)}</p>` : ''}
    <div class="card-foot">
    ${actions ? `<div class="card-actions">${actions}</div>` : ''}
    ${o.details ? `<details class="card-more" data-card="${esc(anchor)}"${o.open ? ' open' : ''}><summary aria-label="${esc(summary)}">${tr('card.details')}</summary>${o.details}</details>` : ''}
    </div>
    </div>
  </${tag}>`;
}
