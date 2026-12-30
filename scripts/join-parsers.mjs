// Read price, drop-in or registration and booking link from the pages
// data/join.json was taken from. Pure: pages are passed in.
//
// A parser returns only what it actually found. A missing key means "could not
// read this", and the recorded value is kept and flagged as manual. No source
// wording is copied into a value: amounts are read and put in fixed sentences.
// price: null means the page was recognised and publishes no price.
// `partial` lists fields only partly read (they stay flagged as manual).

const MONTH_NUMBERS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const BOOKING_HOSTS = ['nvrc.ca', 'nvrc.perfectmind.com', 'sd44.ca', 'familyservices.bc.ca', 'parkgatesociety.ca', 'nsnh.bc.ca', 'eventbrite.ca'];
const CATALOGUE = 'https://nvrc.perfectmind.com/23734/Clients/BookMe4?widgetId=a28b2c65-61af-407f-80d1-eaa58f30a94a';

// Drop keys that were not found, so "not found" never overwrites a value.
const found = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== false));
const money = (s) => `$${String(s).replace(/\.00$/, '')}`;

// A link taken from a page is only trusted when it is https on a known host.
function link(label, href, base) {
  if (!href) return undefined;
  try {
    const u = new URL(href.replaceAll('&amp;', '&'), base);
    const host = u.hostname.replace(/^www\./, '');
    return u.protocol === 'https:' && BOOKING_HOSTS.includes(host) ? { label, url: u.href } : undefined;
  } catch { return undefined; }
}
function anchors(html) {
  return [...html.matchAll(/<a\b[^>]*?href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)]
    .map((m) => ({ href: m[1], text: m[2].replace(/<[^>]+>/g, '').trim(), index: m.index }));
}

function playtime(page, { classPages }) {
  // The class pages differ between centres, so without them nothing is read.
  if (!classPages.length) return {};
  const all = [page.plain, ...classPages];
  const amounts = new Set(all.flatMap((t) => [...t.matchAll(/\$(\d+(?:\.\d\d)?) Parent Participation Playtime/g)].map((m) => m[1])));
  const months = [...new Set(all.flatMap((t) => [...t.matchAll(/siblings under (\d+) months are free/g)].map((m) => Number(m[1]))))].sort((a, b) => a - b);
  const onePerFamily = all.some((t) => /minimum of 1 child/.test(t));
  return found({
    price: amounts.size === 1 && months.length && onePerFamily
      ? `${money([...amounts][0])} admission; each family pays for at least 1 child. Young siblings are free (under ${months.join(' or ')} months${months.length > 1 ? ', depending on the centre' : ''})`
      : undefined,
    type: all.some((t) => /playtime drop-ins/.test(t)) && 'drop-in',
    booking: page.html.includes('/23734/Clients/BookMe4?widgetId=') ? link('NVRC online booking', CATALOGUE) : undefined,
  });
}

function toddlerAndMe({ plain }) {
  if (!plain.includes('Toddler & Me')) return {};
  const fee = plain.match(/Course Fee \([^)]*\) \$(\d+(?:\.\d\d)?) (No Tax)?/);
  return found({
    price: fee ? `${money(fee[1])} per course date${fee[2] ? ', no tax' : ''}` : undefined,
    type: /family must register/.test(plain) && 'registration',
  });
}

function isoDate(month, day, year) {
  return `${year}-${String(MONTH_NUMBERS[month]).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}
// Day-visit rates: each table ends with "Rates are effective <from> [to <to>]".
function swim({ plain, html, url }) {
  const rates = [];
  let start = 0;
  let complete = true;
  for (const m of plain.matchAll(/Rates are effective (\w{3}) (\d+), (\d{4})(?: to (\w{3}) (\d+), (\d{4}))?/g)) {
    const table = plain.slice(start, m.index);
    start = m.index + m[0].length;
    const visit = table.lastIndexOf('Day visit');
    const rate = (label) => visit < 0 ? undefined : table.slice(visit).match(new RegExp(`${label}[^$]{0,60}(\\$\\d+\\.\\d\\d)`))?.[1];
    const [adult, senior, student, youth, child] = ['Adult \\(', 'Senior \\(', 'Student \\(', 'Youth', 'Child \\('].map(rate);
    if (!adult || !senior || !student || !youth || !child) { complete = false; continue; }
    const concession = senior === student ? `senior or student ${senior}` : `senior ${senior}, student ${student}`;
    rates.push(found({
      from: isoDate(m[1], m[2], m[3]),
      to: m[4] ? isoDate(m[4], m[5], m[6]) : undefined,
      text: `Day visit: adult ${adult}, ${concession}, youth ${youth}, child (3–12) ${child}, plus tax. No under-3 price listed`,
    }));
  }
  const calendar = anchors(html).find((a) => a.text === 'Public swim');
  return found({
    price: complete && rates.length ? rates : undefined,
    type: /drop-in services \(swimming/.test(plain) && 'drop-in',
    booking: link('NVRC public swim calendar', calendar?.href, url),
  });
}

// Skates are charged the same day-visit rates. The booking link is not on the
// fees page, so it stays as entered.
function skate(page) {
  const { booking: _, ...rest } = swim(page);
  return rest;
}

// One entry on NVRC's holiday page: "<name> <day>, <date> | <time> | $N".
function holidayEvent(name, perPerson) {
  return ({ plain, html, url }) => {
    const entry = plain.match(new RegExp(`${name} \\w+day, \\w{3} \\d+ \\| [^|]{1,30}\\| \\$(\\d+)`));
    if (!entry) return {};
    const section = plain.slice(entry.index, entry.index + 600);
    const at = html.indexOf(name);
    const register = at < 0 ? undefined : anchors(html).find((a) => a.index > at && a.href.includes('CoursesLandingPage'));
    const everyone = /required for every person/.test(section);
    return found({
      price: perPerson ? (everyone ? `${money(entry[1])} per person` : undefined) : money(entry[1]),
      type: register && 'registration',
      booking: register ? link(/FULL/.test(register.text) ? 'NVRC registration (listed full)' : 'NVRC registration', register.href, url) : undefined,
    });
  };
}

function strongStart({ plain, html, url }) {
  const form = anchors(html).find((a) => a.href.includes('strongstart-registration'));
  return found({
    price: /At no cost to families/.test(plain) ? 'Free' : undefined,
    type: /DROP-IN basis/.test(plain) && 'drop-in',
    booking: link('StrongStart registration form', form?.href, url),
  });
}

const thriveFree = (plain) => (/attend Thrive programming at no cost/.test(plain) ? 'Free' : undefined);
const thriveDropIn = (program) => ({ plain }) => (plain.includes(program)
  ? found({ price: thriveFree(plain), type: /All programs are first come-first served/.test(plain) && 'drop-in' })
  : {});
const thriveGoose = (venue) => ({ plain, url }) => (plain.includes(venue)
  ? found({
    price: thriveFree(plain),
    type: /Mother Goose [^.]{0,200}\. Registration is required/.test(plain) && 'registration',
    booking: link('Thrive programs and registration', url),
  })
  : {});

function gooseParkgate({ plain, url }) {
  const free = /Mother Goose Program is a free/.test(plain);
  return found({
    price: free ? 'Free' : undefined,
    type: free && /To register/.test(plain) && 'registration',
    booking: free && /To register/.test(plain) ? link('Parkgate: email to register', url) : undefined,
  });
}

// Parkgate's program guide is a PDF we cannot read, so the guide's half of
// these prices stays manual and only the web page's amount is refreshed.
// The web page's amounts belong to one term, so say which when it does.
function webPage(plain) {
  const ends = plain.match(/run until (\w+ \d+)/)?.[1];
  return `the Parkgate web page${ends ? ` (term ending ${ends})` : ''} says`;
}
function parkgatePlaygroup({ plain }) {
  const amount = plain.match(/Parkgate Playgroup runs [\s\S]{0,300}?Cost: \$(\d+) per family/)?.[1];
  return found({
    price: amount ? `Sources disagree: the program guide says free; ${webPage(plain)} ${money(amount)} per family` : undefined,
    type: /drop-in playgroups and registration is not required/.test(plain) && 'drop-in',
    partial: amount ? ['price'] : undefined,
  });
}
function lynnmourPlaygroup({ plain }) {
  const amount = plain.match(/Lynnmour Indoor Drop-In Playgroup [\s\S]{0,300}?\$(\d+) per family/)?.[1];
  return found({
    // Only a different amount is a disagreement with the guide's $2.
    price: amount && (amount === '2' ? '$2 per family' : `Sources disagree: the program guide says $2 per family; ${webPage(plain)} ${money(amount)}`),
    type: /drop-in program \(no registration is required\)/.test(plain) && 'drop-in',
    partial: amount ? ['price'] : undefined,
  });
}

const nsnhDropIn = (heading) => ({ plain }) => {
  const free = new RegExp(`${heading} - FREE A FREE drop in program`).test(plain);
  return found({ price: free ? 'Free' : undefined, type: free && 'drop-in' });
};

function easterBreakfast({ plain, html, url }) {
  if (!plain.includes('Easter Bunny')) return {};
  const amounts = [...new Set([...html.matchAll(/(?:&#36;|\$)(?:&nbsp;|\s|<[^>]+>)*(\d+)\.00/g)].map((m) => Number(m[1])))].filter(Boolean).sort((a, b) => a - b);
  const preRegister = /pre-register/i.test(plain);
  return found({
    price: amounts.length === 2 ? `$${amounts[0]} to $${amounts[1]}` : undefined,
    type: preRegister && 'registration',
    booking: preRegister ? link('NSNH sign-up', url) : undefined,
  });
}

function capilanoDropIn({ plain }) {
  return found({
    price: /This is a by donation program/.test(plain) ? 'By donation' : undefined,
    type: /Drop-In Programs/.test(plain) && 'drop-in',
  });
}

function storytimeCity({ plain }) {
  const overview = plain.match(/Event overview ([\s\S]{0,900}?)Questions or feedback/)?.[1];
  if (!overview || !/early literacy program/.test(overview)) return {};
  let price = null;
  if (/\bfree\b/i.test(overview)) price = 'Free';
  else if (overview.includes('$')) price = undefined; // an amount we cannot interpret
  return found({ price, type: /This is a drop-in program/.test(overview) && 'drop-in' });
}

function library({ plain }) {
  return found({ price: /fun, free events/.test(plain) ? 'Free (the library describes its children’s events as free)' : undefined });
}

function monova({ plain, html, url }) {
  if (!/New Year.{1,3}s at Noon/.test(plain)) return {};
  const tickets = anchors(html).find((a) => a.href.includes('eventbrite.ca/e/new-years'));
  return found({
    price: /Cost: Pay-What-You-Can/.test(plain) ? 'Pay what you can' : undefined,
    type: /Drop-ins welcome/.test(plain) && 'either',
    booking: link('Eventbrite registration', tickets?.href, url),
  });
}

// Keyed by offer id in data/join.json. An offer with no parser is manual.
export const JOIN_PARSERS = {
  playtime,
  toddlerAndMe,
  swim,
  skate,
  northPole: holidayEvent('North Pole Family Fest', true),
  enchantedDelbrook: holidayEvent('The Enchanted Delbrook Family Holiday Event', false),
  strongStart,
  pancakes: thriveDropIn('Thrive Pancakes and Play'),
  learningTogether: thriveDropIn('Thrive Learning Together Through Play'),
  babyBasics: thriveDropIn('Thrive Baby Basics'),
  gooseCity: thriveGoose('City of North Vancouver Public Library'),
  gooseWestVan: thriveGoose('West Vancouver Memorial Library'),
  gooseParkgate,
  parkgatePlaygroup,
  lynnmourPlaygroup,
  nsnhPlaygroup: nsnhDropIn('Family Playgroup Drop In'),
  sunshineSong: nsnhDropIn('Sunshine Song & Play Time Drop in'),
  easterBreakfast,
  capilanoDropIn,
  storytimeCity,
  babySocial: library,
  babytime: library,
  familyFuntime: library,
  winterStorytime: library,
  monova,
};
