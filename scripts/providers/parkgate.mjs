// Parkgate Society. Pages are watched; times are standing rules.

export default {
  id: 'parkgate',
  label: 'Parkgate',
  chip: 'Parkgate',
  hint: '<strong>Parkgate only</strong> — Parkgate Society programs: Mother Goose and Baby &amp; Me in the calendar and Sign-ups.',
  check: (ctx) => ctx.checkPages(),
};
