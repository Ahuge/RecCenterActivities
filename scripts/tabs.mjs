// Which tab an address opens. Pure: no DOM, no network. Dependency-free, so
// build.mjs inlines it into the page like calendar.mjs.

/* Each tab's own #name is first; the rest are the parts of the page it holds,
   so links made before the page had tabs still land in the right place. */
export const TAB_SECTIONS = {
  today: ['today'],
  calendar: ['calendar', 'filters', 'nextCard', 'dayDetail', 'dayList'],
  'my-plan': ['my-plan', 'following'],
  camps: ['camps', 'holidays'],
  signups: ['signups'],
  info: ['info', 'fees', 'venues', 'privacy', 'sources'],
};
export const TABS = Object.keys(TAB_SECTIONS);

/* The tab for an address, or null for a fragment that is not about tabs (the
   skip link), which leaves the tab as it is. Without a fragment, a shared day
   (?day=) opens the calendar and anything else today. */
export function tabFor(search, hash) {
  const id = String(hash).slice(1);
  if (!id) return new URLSearchParams(search).has('day') ? 'calendar' : 'today';
  if (id.startsWith('plan=')) return 'my-plan';
  if (id.startsWith('venue-')) return 'info';
  if (id.startsWith('card-day-')) return 'calendar';
  return TABS.find((tab) => TAB_SECTIONS[tab].includes(id)) ?? null;
}
