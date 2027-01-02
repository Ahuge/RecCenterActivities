// Event counts: the names of what a visitor does, sent to our own counter
// (worker/count.mjs). Pure: no DOM, no network. The build inlines this file
// into the page script. Only fixed words and ids ever leave the page: never a
// title, a venue, a pick, a location or the page's address.
import { typesOf } from './types.mjs';

const DAY_NAMES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/* The names for a change of filters: each value newly chosen. Removing a choice
   is not counted. */
export function filterEvents(before, after) {
  const events = [];
  const added = (key) => after[key].filter((v) => !before[key].includes(v));
  for (const key of ['age', 'type', 'source', 'area', 'setting']) {
    for (const value of added(key)) events.push(`filter/${key}/${value}`);
  }
  for (const d of added('days')) events.push(`filter/day/${DAY_NAMES[d]}`);
  for (const t of added('times')) events.push(`filter/time/${t}`);
  for (const key of ['adult', 'free', 'dropin']) {
    if (after[key] && !before[key]) events.push(`filter/${key}`);
  }
  return events;
}

/* `save/swim`, `book/programs`: by activity type, never by activity. */
export function activityEvents(action, activity) {
  return typesOf(activity).map((type) => `${action}/${type}`);
}
