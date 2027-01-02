// Age ranges and age filtering, shared by the page, the validator's tests and
// the scraper's parsers. The build inlines this file into the page script
// (stripping the exports, like scripts/rules.mjs); its only dependency is
// scripts/i18n.mjs, inlined before it.
//
// Every activity carries:
//   ages: { min, max }  whole months of age, both inclusive; null = open end.
//     A published upper bound in years includes that whole year ("0–5 yrs" is
//     max 71, as NVRC's registration restriction "5 y 12m" does); a bound in
//     months is stored as is ("0–18 mo" is max 18). Both null means the source
//     publishes no age.
//   adultParticipates: true when an adult takes part with the child.
//   adultsToo: true (optional) when adults may also come without one.
//   audience: 'adult' (optional) marks a program listed for grown-ups. With no
//     published age it matches only "Adults" and "Seniors" (and "Everything").

import { tr } from './i18n.mjs';

/* The page's age filter. min/max are months, like an activity's. Teens,
   adults and seniors are NVRC's own bands (Youth 13–18, Adult 19–64, Senior
   65+: nvrc.ca/programs-memberships/fitness-memberships-fees). NVRC's "Child"
   band is 3–12; the two groups below it are split at 6 instead, so that babies
   are not left out. */
export const AGE_GROUPS = {
  any: { label: 'Everything', min: null, max: null },
  early: { label: '0–5 yrs', min: 0, max: 71 },
  school: { label: '6–12 yrs', min: 72, max: 155 },
  teen: { label: '13–18 yrs', min: 156, max: 227 },
  adult: { label: '19–64 yrs', min: 228, max: 779 },
  senior: { label: '65+ yrs', min: 780, max: null },
};

// The groups for people going on their own.
const GROWN_UP = ['adult', 'senior'];

/* True when the two inclusive ranges share at least one month. */
export function agesOverlap(a, b) {
  return (a?.min ?? 0) <= (b?.max ?? Infinity) && (b?.min ?? 0) <= (a?.max ?? Infinity);
}

/* Whether an activity passes the filter. An activity with no age on record
   (an old saved pick) is never hidden by its age. "Adults" and "Seniors" are
   for people going on their own, so they leave out activities an adult attends
   with a child. */
export function ageMatches(activity, groups, withAdultOnly = false) {
  // Several chosen groups widen the choice: any one of them will do.
  if (Array.isArray(groups)) return groups.length ? groups.some((g) => ageMatches(activity, g, withAdultOnly)) : ageMatches(activity, 'any', withAdultOnly);
  const groupKey = groups;
  if (withAdultOnly && !activity.adultParticipates) return false;
  const grownUp = GROWN_UP.includes(groupKey);
  // "Adult / Early Years" swims are for grown-ups on their own as well.
  if (grownUp && activity.adultsToo) return true;
  if (grownUp && activity.adultParticipates) return false;
  const group = AGE_GROUPS[groupKey];
  if (!group || groupKey === 'any') return true;
  // Youth centres publish school grades instead of ages, and their grades span
  // both school-age groups.
  if (activity.grades) return groupKey === 'school' || groupKey === 'teen';
  const noAge = activity.ages?.min == null && activity.ages?.max == null;
  // Seniors' centre programs are for grown-ups even where no age is printed.
  if (noAge && (activity.audience === 'adult' || activity.source === 'seniors')) return grownUp;
  return agesOverlap(activity.ages, group);
}

export function formatAges(ages) {
  if (!ages) return '';
  const { min, max } = ages;
  if (min === null && max === null) return tr('age.notListed');
  // A range inside one year of age ("0–11 mo") would read "0–0 yrs": keep months.
  const sameYear = max !== null && Math.floor(max / 12) === Math.floor((min ?? 0) / 12);
  const inYears = !sameYear && (min === null || min % 12 === 0) && (max === null || max % 12 === 11);
  const lo = inYears ? (min ?? 0) / 12 : (min ?? 0);
  if (max === null) {
    if (lo === 0) return tr('age.all');
    return tr(inYears ? 'age.yrsFrom' : 'age.moFrom', { lo });
  }
  return tr(inYears ? 'age.yrs' : 'age.mo', { lo, hi: inYears ? Math.floor(max / 12) : max });
}
