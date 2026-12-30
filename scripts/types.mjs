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
  'Drop-in sport': 'fitness',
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

export function typeMatches(activity, type) {
  return !ACTIVITY_TYPES.includes(type) || typesOf(activity).includes(type);
}
