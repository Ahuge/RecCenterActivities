// SD44 StrongStart. The page is watched; its times are standing rules.

export default {
  id: 'sd44',
  label: 'StrongStart · SD44',
  chip: 'StrongStart · SD44',
  hint: '<strong>StrongStart · SD44 only</strong> — the free school-based drop-in (in the calendar on school days) and its one-time registration in Sign-ups. Everything else is hidden.',
  check: (ctx) => ctx.checkPages(),
};
