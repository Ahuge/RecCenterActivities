// The activity-type filter: gym/playtime, swim, fitness and sports, programs.
// Pure, shared by the page and the tests; the build inlines it (see
// scripts/rules.mjs) and it has no dependencies.

export const ACTIVITY_TYPES = ['gym', 'swim', 'fitness', 'programs'];

/* Every `kind` an activity carries, by type. scripts/types.test.mjs fails on a
   kind in the data that is not listed here. */
export const KIND_TYPES = {
  'Gym playtime': 'gym',
  'Family playgroup': 'gym',
  StrongStart: 'gym',
  'Pool swim': 'swim',
  'Swim lesson': 'swim',
  'Drop-in sport': 'fitness',
  'Fitness class': 'fitness',
  'Fitness course': 'fitness',
  Skating: 'fitness',
  Arts: 'programs',
  Baby: 'programs',
  'Baby · Registered': 'programs',
  'Book club': 'programs',
  Class: 'programs',
  Club: 'programs',
  'Community event': 'programs',
  'Day camp': 'programs',
  'Family event': 'programs',
  'Film screening': 'programs',
  Holiday: 'programs',
  'Holiday event': 'programs',
  'Language practice': 'programs',
  Library: 'programs',
  'Library program': 'programs',
  Outing: 'programs',
  Social: 'programs',
  Talk: 'programs',
  'Tech help': 'programs',
  'Teen drop-in': 'programs',
  Thrive: 'programs',
};

/* The types an activity counts as. Holiday and sign-up cards
   (data/highlights.json) have no kind and name theirs in `activityTypes`. */
export function typesOf(activity) {
  if (activity.activityTypes) return activity.activityTypes;
  // Youth centres list their gym times as drop-ins of their own.
  if (activity.kind === 'Teen drop-in' && /\bgymnasium\b/i.test(activity.title)) return ['gym'];
  return [KIND_TYPES[activity.kind] ?? 'programs'];
}

/* `type` is one type or a list of them; none at all matches everything. */
export function typeMatches(activity, type) {
  const wanted = [type].flat().filter((t) => ACTIVITY_TYPES.includes(t));
  return !wanted.length || typesOf(activity).some((t) => wanted.includes(t));
}

// The colours activities are marked with: finer than the filter's four types.
export const COLOURS = ['swim', 'skate', 'gym', 'sports', 'library', 'camp', 'community', 'program'];
const LIBRARY_KINDS = ['Library', 'Library program', 'Book club'];
const COMMUNITY_KINDS = ['Community event', 'Family event', 'Holiday', 'Holiday event', 'Film screening', 'Outing'];

/* The one colour an activity is marked with. The words on its row say the same
   thing, so the colour is never the only sign. */
export function colourOf(activity) {
  const { kind } = activity;
  const sources = [activity.source ?? []].flat();
  if (kind === 'Day camp') return 'camp';
  if (kind === 'Skating') return 'skate';
  const [type] = typesOf(activity);
  if (type === 'swim' || type === 'gym') return type;
  if (type === 'fitness') return 'sports';
  if (sources.includes('libraries') || LIBRARY_KINDS.includes(kind)) return 'library';
  if (sources.includes('community') || COMMUNITY_KINDS.includes(kind)) return 'community';
  return 'program';
}
