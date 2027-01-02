// NVRC fitness classes for adults and seniors: the drop-in "Fitness" schedule on
// nvrc.ca (ages and fees from each class's own program page) and the adult
// fitness courses in NVRC's booking catalogue. No I/O of its own: the NVRC
// provider passes in the fetcher, scripts/fitness.test.mjs saved data.
import { fetchCamps } from './nvrc-youth.mjs';
import { isExercise } from './seniors.mjs';
import { readSports } from './sports.mjs';
import { POOL_TITLE_RE } from './swimming.mjs';

export const FITNESS_URL = 'https://www.nvrc.ca/drop-in-schedules?activity=563&location=All&service=All';

const centreOf = (location) => location.replace(/ Community (Recreation )?Centre$/, '');

export function toFitnessEvent(s, { ages, fees, registration }, sourceId) {
  // NVRC's own wording decides; a class on the drop-in schedule that says
  // nothing about booking is a drop-in.
  const type = registration === 'Advance registration required' ? 'registration' : registration ? 'either' : 'drop-in';
  return {
    title: `${s.title} — ${centreOf(s.location)}`,
    date: s.date,
    start: s.start,
    end: s.end,
    venue: [s.location, s.room, registration].filter(Boolean).join(' · '),
    // Walks and hikes meet away from any centre.
    ...(/^Offsite Location/.test(s.location) && { venueIds: ['nvrc-offsite'] }),
    ages,
    adultParticipates: false,
    kind: 'Fitness class',
    type: 'fitness-class',
    source: 'nvrc',
    sourceId,
    url: s.url,
    auto: true,
    offer: {
      price: fees ? `NVRC lists ${fees}` : null,
      type,
      booking: { labelKey: 'join.classPage', url: s.url },
      source: s.url,
      assistance: 'nvrc',
      manual: [],
    },
    // Kept so the next run need not read this page again.
    ...(fees && { fees }),
    ...(registration && { registration }),
    ...(s.cancelled && { cancelled: true }),
  };
}

// Aquafit and masters swims are on this schedule too; scripts/swimming.mjs
// lists those with the pools.
export const readFitness = (html, options) => readSports(html, { ...options, skip: POOL_TITLE_RE, toEvent: toFitnessEvent });

// The registered courses. `calendars` are fitness calendars; `mixed` also hold
// socials and outings, so only their exercise courses are taken. A listing's
// "No fee" is about booking, not the price (see README "Fitness classes").
export async function fetchCourses(request, { widgetId, calendars, mixed = [] }) {
  const fitness = await fetchCamps(request, { widgetId, calendars });
  const extra = mixed.length ? (await fetchCamps(request, { widgetId, calendars: mixed })).filter((c) => isExercise(c.title)) : [];
  const ids = new Set(fitness.map((c) => c.id));
  return [...fitness, ...extra.filter((c) => !ids.has(c.id))]
    .map((c) => (c.price === 'No fee' ? { ...c, price: null } : c))
    .sort((a, b) => a.dates[0].localeCompare(b.dates[0]) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}
