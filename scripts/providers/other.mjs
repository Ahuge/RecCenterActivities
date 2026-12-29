// One-off listings and watched pages that belong to no provider filter.
export default {
  id: 'other',
  check: (ctx) => ctx.checkPages(),
};
