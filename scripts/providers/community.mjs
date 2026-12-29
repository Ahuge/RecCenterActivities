// Community events from the municipal calendars: the City of North Vancouver's
// feed is read; the District publishes no feed, so its event pages are only
// watched for changes.
import { parseTrumbaFeed, sitemapEventsHash } from '../community.mjs';
import { reconcileDated } from '../seniors.mjs';

// The venue card for events at a place data/venues.json does not list.
const ELSEWHERE = 'community-offsite';

export default {
  id: 'community',
  filter: true,
  check: (ctx) => ctx.checkPages({
    'cnv-events'(check, _plain, feed, c) {
      const sourceId = check.id;
      const found = parseTrumbaFeed(feed, { sourceId })
        .map((e) => (c.hasVenue(e) ? e : { ...e, venueIds: [ELSEWHERE] }));
      const { events, through } = reconcileDated(c.activities(), found, { sourceId, today: c.todayStr });
      if (!through) return;
      c.replaceActivities(events);
      check.reconciled = true;
      check.through = through;
    },
    'dnv-events'(check, _plain, sitemap, c) {
      const hash = sitemapEventsHash(sitemap);
      if (!hash) return;
      const before = c.previousChecks[check.id]?.hash;
      check.hash = hash;
      check.changed = before !== undefined && before !== hash;
      if (check.changed) c.change('Source changed: District of North Vancouver event pages (https://www.dnv.org/events)');
    },
  }),
};
