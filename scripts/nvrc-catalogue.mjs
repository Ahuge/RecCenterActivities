// NVRC's booking catalogue (PerfectMind): every calendar, by category. A
// calendar's id is what scripts/nvrc-youth.mjs reads sessions and courses with,
// so sources.json names calendars and this finds their ids. Parsing is pure;
// the network comes in as `request`, the scraper's fetcher.
const BASE = 'https://nvrc.perfectmind.com/23734/Clients/';

// BookingTypeInfo.BookingType: how a calendar's contents are booked, and so
// which list reads it.
const FORMATS = { 2: 'sessions', 3: 'courses' };

export function parseCatalogue(json) {
  const categories = JSON.parse(json);
  if (!Array.isArray(categories)) throw new Error('unexpected catalogue response');
  const calendars = categories.flatMap((category) => (category.Calendars ?? []).map((c) => ({
    id: c.Id,
    category: String(category.Name ?? '').trim(),
    name: String(c.Name ?? '').trim(),
    format: FORMATS[c.BookingTypeInfo?.BookingType] ?? null,
  }))).filter((c) => c.id && c.name);
  if (!calendars.length) throw new Error('the catalogue lists no calendars');
  return calendars;
}

// The calendars a list of selectors names: { category, calendar } for one, or
// { category, startsWith } for every calendar whose name begins so. A selector
// that matches nothing throws, so a renamed calendar never shortens a list.
export function selectCalendars(catalogue, selectors) {
  return selectors.flatMap(({ category, calendar, startsWith }) => {
    const found = catalogue.filter((c) => c.category === category
      && (calendar ? c.name === calendar : !!startsWith && c.name.startsWith(startsWith)));
    if (!found.length) throw new Error(`no calendar "${calendar ?? `${startsWith}…`}" under "${category}" in the NVRC catalogue`);
    return found;
  });
}

export async function fetchCatalogue(request, widgetId) {
  const url = `${BASE}BookMe4?widgetId=${widgetId}`;
  const { text, cookies = [] } = await request(url);
  const token = /__RequestVerificationToken" type="hidden" value="([^"]+)/.exec(text)?.[1];
  if (!token) throw new Error(`no anti-forgery token on ${url}`);
  const res = await request(`${BASE}BookMe4V2/GetCategoriesDataV2?embed=False`, 30000, 2, {
    method: 'POST',
    body: new URLSearchParams({ __RequestVerificationToken: token, widgetId }).toString(),
    headers: { cookie: cookies.map((c) => c.split(';')[0]).join('; '), 'content-type': 'application/x-www-form-urlencoded' },
  });
  return parseCatalogue(res.text);
}
