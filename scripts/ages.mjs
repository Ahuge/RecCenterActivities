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
//   audience: 'adult' (optional) marks a program listed for grown-ups. With no
//     published age it matches only "Adults & seniors" (and "Any age").

import { tr } from './i18n.mjs';

/* The page's age filter. min/max are months, like an activity's. */
export const AGE_GROUPS = {
  any: { label: 'Any age', min: null, max: null },
  under1: { label: 'Under 1', min: 0, max: 11 },
  toddler: { label: '1–2 yrs', min: 12, max: 35 },
  preschool: { label: '3–5 yrs', min: 36, max: 71 },
  youth: { label: '6–18 yrs', min: 72, max: 227 },
  adult: { label: 'Adults & seniors', min: 228, max: null },
};

/* True when the two inclusive ranges share at least one month. */
export function agesOverlap(a, b) {
  return (a?.min ?? 0) <= (b?.max ?? Infinity) && (b?.min ?? 0) <= (a?.max ?? Infinity);
}

/* Whether an activity passes the filter. An activity with no age on record
   (an old saved pick) is never hidden by its age. "Adults & seniors" is for
   people going on their own, so it also leaves out activities an adult
   attends with a child. */
export function ageMatches(activity, groupKey, withAdultOnly = false) {
  if (withAdultOnly && !activity.adultParticipates) return false;
  if (groupKey === 'adult' && activity.adultParticipates) return false;
  const group = AGE_GROUPS[groupKey];
  if (!group || groupKey === 'any') return true;
  // Youth centres publish school grades instead of ages: school-age only.
  if (activity.grades) return groupKey === 'youth';
  if (activity.audience === 'adult' && activity.ages?.min == null && activity.ages?.max == null) return groupKey === 'adult';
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
