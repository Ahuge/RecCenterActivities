// Which area (municipality) each activity is in, through its venue. Pure; the
// build inlines this file into the page script (stripping the import and
// exports), after scripts/venues.mjs.
import { venueFor } from './venues.mjs';

/* The area ids an activity is in. `venueIds` names the venues outright (a
   sign-up or holiday item can be at several); otherwise the venue is matched
   from its text. Empty when no venue is known. */
export function areasFor(activity, venues) {
  const at = activity.venueIds?.length
    ? venues.filter((v) => activity.venueIds.includes(v.id))
    : [venueFor(activity, venues)].filter(Boolean);
  return [...new Set(at.map((v) => v.area))];
}

/* Like ages, an unknown area never rules an activity out. */
export function areaMatches(activity, area, venues) {
  const wanted = [area].flat().filter((a) => a !== 'all');
  if (!wanted.length) return true;
  const areas = areasFor(activity, venues);
  return !areas.length || areas.some((a) => wanted.includes(a));
}

/* Everything that can still happen on or after `today`, in the shape
   areasFor reads. */
export function currentActivities({ sessions = [], swimSessions = [], specialEvents = [], standingRules = [], holidays = [], signups = [], camps = [], teen = [], lessons = [], fitness = [] }, today) {
  const live = (item) => !item.expiresAfter || today <= item.expiresAfter;
  return [
    ...[...sessions, ...swimSessions.filter((s) => !s.dates || s.dates.some((d) => d >= today))]
      .map((s) => ({ venue: s.full ?? 'Karen Magnussen', title: s.centre })),
    ...specialEvents.filter((e) => e.date >= today),
    ...standingRules.filter((r) => (r.dates ? r.dates.some((d) => d >= today) : !r.endDate || r.endDate >= today)),
    ...holidays.filter((h) => !h.always && live(h)),
    ...signups.filter(live),
    ...camps.filter((c) => c.dates.some((d) => d >= today)),
    ...teen.filter((s) => s.date >= today),
    ...[...lessons, ...fitness].filter((c) => c.dates.some((d) => d >= today)),
  ];
}

/* The areas (from data/site.json, in its order) that have any activity. */
export function areasWithActivities(activities, venues, areas) {
  const seen = new Set(activities.flatMap((a) => areasFor(a, venues)));
  return areas.filter((a) => seen.has(a.id));
}
