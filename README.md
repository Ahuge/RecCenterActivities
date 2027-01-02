# VancouverRec

A community page listing North Vancouver rec centre and community activities for
seniors, adults, teens, and parents looking for their children, with a calendar, a day-view timeline, age and activity-type filters, and browser-local picks ("Your Plan").

Address: **vancouverrec.ca**. The domain is not set up yet, so the live site is
https://alex-hughes.com/RecCenterActivities/ (see
[Switching to vancouverrec.ca](#switching-to-vancouverrecca)).

Not affiliated with the City of Vancouver.

The site was at `/parent-participation-gym-times/` before (see
[Moving from the old address](#moving-from-the-old-address)). Calendar file UIDs
keep that name on purpose: changing them would duplicate already-added calendar
entries. `scripts/names.test.mjs` fails if a child's name from the page's
family-only days appears in a tracked file.

## Moving from the old address

`data/site.json` holds the site's own domain (`domain`, the canonical address),
where it is served now (`url`) and the address it moved from (`oldUrl`). The manifest and service worker use relative paths, so the site works
wherever it is published.

The old path is served by the Pages site of the separate
`Ahuge/parent-participation-gym-times` repository, so this repository's workflow
cannot publish there. `node scripts/build.mjs` writes what belongs there to
`dist-redirect/`: a redirect page (also as `404.html`) that keeps the query and
fragment, a service worker replacing the old one, and the old manifest, so an
installed app keeps opening. To publish it, once the new address is live:

```sh
node scripts/build.mjs
redirect="$PWD/dist-redirect"
old="$(mktemp -d)"
git clone https://github.com/Ahuge/parent-participation-gym-times "$old"
cd "$old"
git switch gh-pages || git checkout --orphan gh-pages   # it exists after the first time
git rm -rfq .
cp -a "$redirect"/. . && git add -A && git commit -m "Redirect to the new address"
git push origin gh-pages
# Stop the old daily run, which would publish the old site again, then serve the branch.
gh workflow disable daily-scrape.yml -R Ahuge/parent-participation-gym-times
# Its github-pages environment lets only main deploy.
gh api -X POST repos/Ahuge/parent-participation-gym-times/environments/github-pages/deployment-branch-policies -f name=gh-pages
gh api -X PUT repos/Ahuge/parent-participation-gym-times/pages -f build_type=legacy -f 'source[branch]=gh-pages' -f 'source[path]=/'
gh api -X POST repos/Ahuge/parent-participation-gym-times/pages/builds
```

Keep that repository and its Pages site: deleting either breaks old links. If
`url` changes, build and publish these files again.

Saved picks and settings move from the `ppgt-` browser keys to `vancouverrec-` ones
(`scripts/move.mjs`). The old keys are left in place, and each pick or setting is
taken over once. What the service worker has already sent (its cache) and its
periodic background check move too (`moveFollowing` in `scripts/follow.mjs`);
notification permission belongs to an origin, so on another one the visitor turns
notifications on again. If `url` is on another origin (a subdomain), the redirect page
sends them in the address fragment, which browsers do not send to a server.
The new page takes them only when the browser says the visitor came from the old
address's host, so that a link from elsewhere cannot add to a plan; a browser
that hides the referrer starts with an empty plan there.
An installed app keeps opening the old address, which now leads to the new one
(outside its scope, so the browser may show an address bar). Installing again
from the new address removes that.

## Switching to vancouverrec.ca

For the operator, once the domain is bought. Visitors' saved picks are on the
`alex-hughes.com` origin, so the order matters.

1. Deploy this version and leave it up for a while first. A visitor's saved
   picks follow them from `/RecCenterActivities/` only if their browser has
   loaded it since.
2. Set the DNS records GitHub Pages lists for an apex domain.
3. Set `vancouverrec.ca` as the custom domain in this repository's Pages
   settings and turn on "Enforce HTTPS". The deploy is by workflow, so no
   `CNAME` file is needed.
4. Set `url` in `data/site.json` to `https://vancouverrec.ca/`, then build and
   publish the old path's redirect again (above).

From step 3, GitHub redirects `/RecCenterActivities/` without running any page
there. The service worker already in a visitor's browser catches that redirect,
checks that the domain serves this site, and opens its copy of `moved.html`,
which carries what is saved to the domain. A browser that never loaded the site,
or has dropped its worker, arrives with nothing. The worker hands over only
while the domain's manifest `name` matches the one it was built with, so keep
the site's name the same after the switch. Calendar files already added
stay; notifications and installed apps need turning on or installing again on
the new domain.

## Areas, providers and names

The page covers the areas in `data/site.json`, which is also the one place for
the site's name and the home area's name; the build fills them into the English
catalogues (`site/i18n/*.json`, as `__SITE_NAME__` and the like) and the PWA
manifest. The site's name stays in Latin script in every language. Farsi and
Chinese hold their own translated area names, and the translation
stamps flag them when `data/site.json` changes (organisation names such as
"North Vancouver City Library" stay as written). Every venue in `data/venues.json` has an `area` and a `provider`,
and every activity has a venue: matched from its venue text, or named in
`venueIds` (sign-up and holiday items). `npm run validate` fails otherwise. A
`placeholder` venue (seniors' outings with no one place) has no card.

The **area filter** shows only while more than one area has something still to
come. It is remembered in the browser (`vancouverrec-area-v1`) and travels in links as
`?area=`. West Vancouver's listings are a library Mother Goose sign-up and the library's
adult programs (see "Libraries' adult programs").
Schedule sources for West Vancouver and Burnaby rec centres are in
[`docs/area-sources.md`](docs/area-sources.md).

### Adding a provider or area

1. Write `scripts/providers/<id>.mjs` and list it in
   `scripts/providers/index.mjs`. It exports `id`, `check(ctx)` and, for a
   filter checkbox, English `label`, `chip` and `hint` (to translate them, add
   `source.<id>`, `source.<id>Chip` and `hint.<id>` to `site/i18n/`, then set
   `filter: true` in place of the three). The interface is described at the top
   of `scripts/providers/runtime.mjs`; `scripts/providers.test.mjs` has a
   complete made-up example.
2. Add its venues to `data/venues.json` (and a new area to `data/site.json`).
   The venue validator only accepts North Shore coordinates; widen that check in
   `scripts/validate-data.mjs` for Burnaby.
3. Add the pages it reads to `pages` in `data/sources.json` with
   `"provider": "<id>"`, and each new host to `docs/source-terms.md`.
4. It publishes dated activities with `ctx.upsertActivity`, and weekly ones as
   standing rules with `"source": "<id>"`. For price and booking details, add
   offers to `data/join.json` (and a parser to `scripts/join-parsers.mjs`).
5. A page parser that reads dates sets `check.reconciled` when it does, and its
   name goes in `DATE_PARSERS` in `scripts/providers/runtime.mjs`, so the source
   is flagged when it reads nothing.

The page and the other providers need no change. An "About the sources" tab and
the official-site link in `site/index.html` are hand-written copy to add too.

## Adding a school break or holiday

No code change is needed. The break section on Camps & breaks (its heading,
badge, intro and the dates under the tab) is about the period in
`data/seasons.json` that is running today, else the next one starting within
`showDaysBefore` days. With neither, the section is hidden.

1. Add a period to `data/seasons.json`:

   ```json
   {
     "id": "spring-break-2028",
     "kind": "school-break",
     "start": "2028-03-13",
     "end": "2028-03-24",
     "area": "north-vancouver",
     "district": "SD44",
     "source": "https://www.sd44.ca/district/calendar/",
     "checked": "2027-06-01",
     "name": { "en": "Spring break", "fa": "تعطیلات بهاری", "zh": "春假" }
   }
   ```

   `kind` is `school-break`, `stat-holiday`, `pro-d` or `summer`; without a
   `name` the kind's own name is used. Periods in one area must not overlap, so
   a holiday inside a break gets no period of its own. Optional: `note` (a
   sentence in `en`, `fa` and `zh` after the intro), `links` (more sources,
   `{ "title", "url" }`) and `recCentresClosed` (days with no NVRC gym times or
   swims).
2. Closures: add them to `data/notices.json` with the published source. The
   section lists those that fall in the period, and the calendar marks the
   sessions they match. A `strongStart` notice is also listed under "About the
   sources". Dates a weekly program never runs go in its `excludeRanges` or
   `excludeDates` in `data/standing-rules.json`.
3. Highlights: add items to `holidays` in `data/highlights.json` with
   `"period": "<id>"`. Remove a past period's items; `npm run validate` warns
   until you do.
4. Other dated sentences (a term's dates, a holiday schedule) go in
   `data/dated-notes.json`, not in `site/i18n/`: `at` is the translation key the
   sentence follows, `until` the last day it shows, `text` has `en`, `fa`, `zh`.
5. Run `npm run validate` and `npm test`.

## Design

It should read like a timetable someone keeps by hand, not an app template,
with each activity on a card that can be scanned at a glance.

- One system font stack: no web fonts. Hierarchy comes from size, weight and
  space. Pills are quiet and tonal: the facts to scan for on a card (free,
  drop-in or registration, kind, audience), the counts on the Today headings
  and the Your plan tab, and the Settings button in the header.
- A warm coastal palette: a mist canvas (`--bg`) under white surfaces and slate
  ink in light mode, deep harbour slate in dark mode.
- Depth is restrained. Activity cards, the calendar, the day heading, the Info
  sections and banners sit on the canvas (`--shadow-sm`); a card under the pointer lifts, and popovers, menus and dialogs sit higher
  (`--shadow-md`). Corners: 12px containers (`--radius-lg`), 10px popovers
  (`--radius-md`), 8px buttons and controls (`--radius`).
- Controls ease between colours in 150ms, and not at all when the reader asks
  for reduced motion.
- Harbour blue (`--brand`, and `--band` behind the name) is the site's colour:
  header (where the mark and the "Rec" in the name are warm sand,
  `--band-accent`), links, activity titles, the Pick button, the open tab, a filter in
  use. `--tint`, a pale shade of it, marks today and the chosen day.
- Red (`--warn`) is for warnings only: cancelled, not confirmed, full, out of
  date.
- Each activity card has a rounded bar in its kind's colour on its starting
  edge, and a dot of it in the kind's pill (`--type-*`,
  `colourOf` in `scripts/types.mjs`); the calendar and the Activity filter use
  the same colours. The words beside them always say the same.
- `scripts/a11y.test.mjs` checks contrast, and fails on a colour outside these
  tokens, a gradient, a shadow that is not one of them or a web font.
- A card reads: time, activity, place, price, audience, with its buttons at the
  end (their own row on phones). The time goes above the title with large text
  or a very narrow screen. A long published price is cut to its amount
  (`shortPrice`); Details has it in full. A gap in the record ("not published")
  is plain words, not a pill.
- No emoji in the page's own words, no taglines, and labels that say what
  things are.
- Your plan has one solid button (Add to calendar); export, import and clear
  are quiet links. With nothing picked it shows only an invitation to browse,
  and Import.
- Settings (language, text size, install) are in the one menu at the top.

## Tabs

The page shows one view at a time: **Today**, **Calendar**, **Your plan** (with
Following), **Camps & breaks** (camps and holidays), **Sign-ups** and **Info**
(fees, venues, sources, privacy). The tab bar sits under the header and stays at
the top while scrolling; the filter row is below it, above the open view. Age is
always in it; Today adds Activity and Cost, and Calendar, Camps & breaks and
Sign-ups have all the filters. The Your plan tab counts the saved picks.

A plain visit opens on Today: what is on now and later today in North Vancouver
time, with activities whose hours need checking listed separately. When nothing is on
or later, a card links to tomorrow in the Calendar, and offers to clear the
filters if they are hiding something. The Age ("With
an adult" included), Activity and Cost menus apply there. Each tab has its own `#name`; a link to a section
(`#holidays`, `#venue-…`, `#privacy`) opens the tab that holds it, `#plan=…`
opens Your plan, and a shared day (`?day=`) opens the calendar.
`scripts/tabs.mjs` holds that table: add any new section to it.

Nothing above the first activity is a sentence: labels only, with explanations
below the list or in a button's accessible description.

## How it updates

A GitHub Actions workflow (`.github/workflows/daily-scrape.yml`) runs every
morning at 8:00am Pacific and:

1. Runs the parser tests (`node --test scripts/*.test.mjs`), so a broken parser fails
   the run before it can silently drop sessions, and validates `data/*.json`
   (`node scripts/validate-data.mjs`): sessions and sources must match, dates
   and times must be valid, and every data file must be 2-space pretty-printed.
2. Runs `node scripts/scrape.mjs`, which
   - runs every provider in `scripts/providers/`. NVRC's reads the weekly gym
     sessions from the playtime booking calendar (see "NVRC catalogue") and
     reconciles their dates and end times in `data/events.json`
     (adding/removing `skip` dates and updating `only` dates). Fetches retry twice
     on network errors and HTTP 429/5xx; 403/404 and blocks are final.
   - is polite about *how* it fetches: each host's `robots.txt` is read once
     per run and its `Crawl-delay` honoured (Parkgate asks for 10 s), with at
     most 4 requests in flight per host and other hosts in parallel. A
     `Retry-After` on 429/503 is waited out, and the User-Agent links to this repo. `Disallow` is
     logged, not obeyed. A host asking for a wait over 60 s (either way) gets
     no more requests that run: see [`docs/source-terms.md`](docs/source-terms.md).
   - the other providers parse Thrive, Capilano, NSNH and NVCL structurally: dated events are
     merged into `data/events.json`, and dates a standing weekly rule would
     show but the live calendar does not list become rule exceptions in
     `data/rule-exceptions.json`, which the page applies at render.
     (First catch, Dec 7, 2026: the Thrive calendar has no Learning
     Together at Maplewood on Thu Dec 10 or Thu Dec 17, and no Baby Basics
     on Dec 17, even though the standing rules said otherwise.)
   - refreshes price, drop-in or registration and booking links in
     `data/join.json` (see "How to join" below).
   - fetches every other source page, hashes its visible text, and records
     changes in the run log. It never invents event dates from a page it
     cannot parse.
   - Only rewrites a data file when its content actually changed, so a
     quiet day produces no git diff to the schedule data. The exception is
     `data/source-checks.json`, which records when each source was last read
     and verified, so it changes (and is committed) daily. The per-run log
     (`data/scraped.json`) and the last-checked stamp
     (`data/last-checked.json`) are never committed.
3. Runs `node scripts/build.mjs`, which injects `data/events.json`,
   `data/rule-exceptions.json`, `data/standing-rules.json`,
   `data/highlights.json`, `data/seasons.json`, `data/dated-notes.json` and
   `data/venues.json` into `site/app.js`, inlines `site/styles.css`
   and `site/app.js` into `site/index.html`, and writes one
   self-contained `dist/index.html` (plus `index.html` at the repo root
   for local preview). The build stamps the visible "Schedules last
   checked …" line from `data/last-checked.json`, so it shows the most
   recent check even on a day with no data changes. Neither output is
   committed; the workflow uploads `dist/` only.
4. Commits any changes to `data/`, pushes (rebasing first, so a push that
   lands on main mid-run does not break it), and deploys the result to
   GitHub Pages. If the run fails, a second job opens one `scrape-failure`
   issue (only if none is already open) so the breakage is visible without
   watching the Actions tab.

## Ages

Every activity (sessions, swims, special events, standing rules, highlights)
carries the age range its source publishes and whether an adult takes part:

```json
"ages": { "min": 0, "max": 71 },
"adultParticipates": true
```

`min` and `max` are whole months, inclusive; `null` leaves that end open.
A published upper bound in years includes that whole year ("0–5 yrs" is 71,
matching NVRC's "5 y 12m" registration limit); a bound in months is stored as
is ("0–18 mo" is 18). Both `null` means the source publishes no age (the page
says "Age not listed"). Take ages from the source; never guess them.
`adultParticipates` is false when the source does not say an adult takes part.

## Layout

- `site/index.html` — the page shell (markup only).
- `site/styles.css` — all styling, including the dark-mode custom properties.
- `site/app.js` — all page logic: calendar, day timeline, picks, holidays
  and sign-ups (rendered from `data/highlights.json`), source tabs, and
  service-worker registration.
- `site/manifest.webmanifest`, `site/sw.js`, `site/icon-192.png`,
  `site/icon-512.png` — the PWA: standalone display, offline cache of the
  page (network-first, so daily scrape updates still land), and installable
  icons. The build copies them into `dist/` next to `index.html`; the
  workflow already uploads `dist/` only, so no workflow change was needed.
- `site/i18n/`, `scripts/i18n.mjs` — translations and date/time formats (see
  "Languages").
- `scripts/scrape.mjs` — the daily runner: fetches sources, writes data.
  Importing it runs nothing; only `main()` fetches and writes, behind an
  entrypoint guard.
- `scripts/providers/` — one module per provider (its fetching and parsing) and
  the interface between them and the runner.
- `scripts/areas.mjs` — which area each activity is in, and whether to show the
  area filter. Inlined into the page.
- `data/site.json` — site name and areas (`scripts/site-names.mjs` fills them in).
- `scripts/lib/utils.mjs` — the scraper's fetcher: per-host limits and crawl
  delays, retries, `Retry-After`, and block detection.
- `scripts/lib/robots.mjs` — pure `robots.txt` parsing.
- `scripts/library.mjs` — pure parsers for the City Library's adult programs.
- `scripts/seniors.mjs` — pure parsers for the seniors' sources (NVRC drop-in
  calendar, program pages, iCal feed) and the reconciling of their dated sessions.
- `scripts/skating.mjs` — NVRC arena skates (see "Skating").
- `scripts/sports.mjs` — NVRC drop-in sports (see "Drop-in sports"); the
  fetcher is passed in.
- `scripts/parsers.mjs` — pure, I/O-free parsers and helpers (importable by
  the tests without network or filesystem side effects).
- `scripts/calendar.mjs` — the page's calendar logic (session end dates,
  day events, timeline layout and sizing, calendar keyboard moves), shared by the page and the tests; the build
  inlines it into `site/app.js` the same way it inlines the rule evaluator.
- `scripts/now-next.mjs` — splits today's events into on now, later and "check
  times".
- `scripts/tabs.mjs` — which tab an address opens (see "Tabs").
- `scripts/ages.mjs` — age ranges, the age filter and age labels.
- `scripts/types.mjs` — the activity-type filter.
- `scripts/filters.mjs` — the day, time, free, drop-in and indoor/outdoor filters.
- `scripts/picks.mjs` — loads saved and imported picks, including ones saved
  before age ranges. Both are inlined into the page like `rules.mjs`.
- `scripts/follow.mjs` — followed activities and venues: what changed and what
  to notify (see "Following"). Inlined into the page and the service worker.
- `scripts/ics.mjs`, `scripts/share.mjs` — calendar files, share links and the
  printed weekly sheet (see "Take it with you"). Inlined into the page too.
- `scripts/rules.mjs` — the standing-rule evaluator, shared by the scraper
  and inlined into the page by the build.
- `scripts/card.mjs` — the one activity card (see "Activity cards"), inlined
  into the page too.
- `scripts/join.mjs` — turns an activity into its price, drop-in or
  registration and booking link, shared by the page and the tests.
- `scripts/join-parsers.mjs`, `scripts/join-refresh.mjs` — the daily refresh of
  `data/join.json`.
- `scripts/nvrc-youth.mjs` — reads NVRC day camps and youth centre drop-ins
  from the JSON endpoints behind NVRC's booking pages, and the registration
  dates section of nvrc.ca. `scripts/camps.mjs` (inlined into the page) turns
  them into calendar events and date ranges. See "Camps and teen drop-ins".
- `scripts/move.mjs`, `scripts/redirect.mjs` — the move from the old address
  (see "Moving from the old address").
- `scripts/validate-data.mjs` — data integrity checks; also run by the build.
- `scripts/freshness.mjs` — verified / stale / blocked states, closure and
  cancellation matching, and the "Report a mistake" link (a prefilled public
  GitHub issue, so no email address is published).
- `worker/` — the report form's endpoint (see "Reporting without an account")
  and the event counter (see "Event counts").
- `scripts/stats.mjs` — the names the page counts, inlined into the page.
- `scripts/read-json.mjs` — JSON reads that fail loudly on corrupt files
  (only a missing file falls back to a default).
- `data/standing-rules.json` — the standing weekly rules (StrongStart,
  Thrive, library baby sessions, Parkgate) used by both scraper and page.
- `data/venues.json` — published accessibility details and adaptive
  programs per venue, quoted from the source with a link. Edited by hand; an
  empty list renders as "Unknown", never as absent. When a re-check changes
  it, update `checked`. The scraper only watches the NVRC and City Library
  accessibility pages for changes. Each venue also has a `location`
  (`address`, `lat`, `lon`, `source`), or `null` with a `locationNote` when it
  has no single published address. Take the address from the venue's source and
  the coordinates from the
  [BC Address Geocoder](https://www2.gov.bc.ca/gov/content/data/geographic-data-services/location-services/geocoder);
  never guess either. The scraper does not watch addresses.
- `scripts/nearby.mjs` — map and transit links and the optional sort by
  distance, inlined like `venues.mjs`. The visitor's position is asked for only
  on a button press, held in memory, and never saved, sent or put in a URL.
- `scripts/venues.mjs` — matches events to venues and renders the venue
  cards, shared by the tests and inlined into the page by the build.
- `data/seasons.json`, `data/dated-notes.json`, `scripts/seasons.mjs` — school
  breaks, holidays and dated source notes (see "Adding a school break or
  holiday").
- `data/highlights.json` — the seasonal holiday list and sign-up cards,
  with `expiresAfter` dates so stale items hide themselves.

## How to join (price, registration, booking)

`data/join.json` holds what each provider publishes: `offers` (price, type,
booking link, source page) and `match` (which offer an activity title gets;
first match wins). `npm run validate` warns about titles with no offer. Fee
assistance programs are under `assistance` (hand-entered).

The daily scrape refreshes it. `scripts/join-parsers.mjs` has one parser per
offer id, reading `read` (or else `source`); `scripts/join-refresh.mjs` applies
the result. City Library Baby Storytime has no lasting page, so its address is
the library calendar and the refresh reads the next sitting listed there. Parsers return only what they found, and put amounts into fixed
sentences.

- `manual`: fields the last scrape did not read (no parser, unfamiliar wording,
  or a PDF). The recorded value is kept and the page says it was not read
  automatically, with the date in `checked` (the offer's, else the file's).
  When you re-verify one by hand, update the value and that date.
- `unreadable`: why the last fetch failed. Values are kept.
- `null` shows as "not published". Fields in `unchecked` show as "not checked":
  the source could not give them at all.
- `classPages`: the NVRC class page per weekly session, with the last date it
  listed. Later dates link NVRC's general booking page.

## Camps and teen drop-ins

`data/camps.json` is written by the daily scrape; don't edit it. The booking
calendars read are named under `nvrcBooking` in `data/sources.json` (see
"NVRC catalogue").

- A camp is one registered program with the dates NVRC lists for it. It is
  shown with its date range, picked as a whole, and listed below the timeline
  in the day view rather than drawn on it. Calendar cells show a camp count.
- Add to calendar writes one entry per camp day still to come. The printed
  week counts camps per day instead of listing them.
- Youth centres publish school grades, not ages. The grades are stored as
  written and match only the "6–12" and "13–18" age filters.
- A list that cannot be read in full keeps its last version and is flagged.
  A list that comes back empty while the last one still has future dates is
  treated the same way.
- Registration opening dates are quoted from nvrc.ca; the booking listings
  give none. A break with nothing listed says it is not published.
- Partner youth centres (Parkgate Society, North Shore Neighbourhood House,
  Capilano, Lynn Valley Services) are not read.

## Take it with you

- **Add to calendar (.ics)**: per activity, or all upcoming picks. Times are
  written in UTC using BC's rules (UTC-7 all year since March 8, 2026), not the
  device's time zone data. Activities without one published start and end
  (`timeLabel` rules) become all-day entries with the published wording.
  Cancelled, closed, unlisted and past picks are left out. A file is a
  snapshot: it does not update.
- **Share links**: `?day=&age=&type=&adult=1&source=&area=` plus the filters below
  opens the same view.
  `#plan=<pick ids>` offers someone's upcoming picks; they are looked up in the
  recipient's schedule and added only when the recipient asks.
- **Print**: printing prints the open tab. From the calendar (button or browser
  menu) that is the Sunday–Saturday sheet for the selected day's week with the
  current filters.

## Filters

Each filter is a button that opens a list of checkboxes (a sheet from the bottom
on a phone), so several values can be chosen: any one of them is enough, and
different filters narrow each other. In a link they are comma lists under one
name (`?age=early,school&source=nvrc,sd44`). Age (with "With an adult taking
part", `adult=1`), Activity and Source are always there; Area, Day, Time, Cost
and Indoor or outdoor are behind "More filters" until they hold a choice.

**Age** (`?age=early|school|teen|adult|senior`): 0–5, 6–12, 13–18, 19–64, 65+.
The last three are NVRC's
[fee bands](https://www.nvrc.ca/programs-memberships/fitness-memberships-fees);
NVRC's "Child" is 3–12, split here at 6 so babies are included. An activity shows
under every group its range overlaps, and one with no published age under all of
them (seniors' and adult library programs: adults and seniors only). Youth centre
grades show under 6–12 and 13–18. Old `under1`, `toddler` and `preschool` links
open as 0–5; `youth` (6–18) opens everything.

**Activity type** (`?type=gym|swim|fitness|programs`): `scripts/types.mjs` maps
each `kind` to one. Gym and playtime includes family playgroups, StrongStart and
youth centre gymnasium drop-ins; fitness and sports is fitness classes, drop-in
sports and skating;
everything else is programs. A new `kind` must be added there, and a
`data/highlights.json` card names its own `activityTypes`. Your plan and the
venue cards are not filtered.

The rest are day of week, time of
day, free, drop-in only and indoor/outdoor: `?days=0,6&time=morning,evening&free=1&dropin=1&setting=indoor`
(`days` counts from Sunday = 0). The last choice is saved in the browser
(`vancouverrec-filters-v1`, the area under `vancouverrec-area-v1`); a link that names any filter
replaces it, and the widget ignores it (all but the area). `scripts/filters.mjs` holds the rules. An activity passes only on
what is published:

- **Time**: by start time (before noon, noon to 5 pm, 5 pm or later).
- **Free**: the `data/join.json` price is "Free" (or, for camps and youth
  centre drop-ins, the `data/camps.json` price is "No fee"). Where it "varies by program",
  the activity's own line must say free and need no membership. "By donation",
  "pay what you can", disagreeing sources and unpublished prices are not free.
- **Drop-in only**: no booking ahead. Programs that ask for a form on the first
  visit count.
- **Indoor/outdoor**: only offers with a `setting` in `data/join.json`, quoted
  from the provider and entered by hand. The Outdoor box appears once one says so.

Cards without a date or start time are hidden by the day or time filter.

## Activity cards

Every place that lists an activity renders `cardHtml` (`scripts/card.mjs`): Up
next, the day timeline (its compact form), the day list, Your plan, a shared
plan, camps, holidays and sign-ups. Calendar days show one-line previews, and
the day's cards sit below the calendar. The widget and the printed week are
their own small layouts.

A card is a row: time first, then title, place (with any room or pool), price
and drop-in or registration, type and audience in words, how current it is, one primary button and a
**Details** section (price sources, maps, accessibility, add to calendar,
report). The primary button is Book where the provider asks for registration
and publishes a link (not for a camp whose registration has closed), Pick
otherwise, and Add to calendar in Your plan. A timeline title opens the same
activity's full card. Anything unpublished says so.

A provider's `venue` is stored as " · " separated facts (place, room, price,
booking, notes) and split only when drawn (`venueParts`). The row says the price
once: the offer's, or the venue line's own where the offer names none. Other
notes go in Details, except warnings ("full", "waitlist", "confirm") and a note
that is all that tells two same-titled rows apart. `scripts/card.test.mjs`
runs the built page on made-up activities and checks each view.

## Following

Visitors can follow an activity (from the Details of its card) or a venue (from
its venue card). Today links to what they follow. It works without accounts or a server: what is followed, and the schedule as last
seen, stay in the browser (`vancouverrec-follows-v1`).

- On each visit the page compares its schedule with what was last seen and lists
  what changed for the next 150 days: dates added or no longer listed, new times,
  cancellations and closures. It also shows the next 7 days.
- Notifications are off until turned on, and one button turns them off. There is
  at most one per check for changes, plus an optional weekly summary.
- They are the browser's own, so they normally arrive when the site is opened. An
  installed app where Periodic Background Sync exists (Chrome, Edge) also checks
  `schedule.json` (written by the build) from the service worker, as often as the
  browser allows.
- **Not built:** web push and email. Both need a server that stores subscriptions
  or addresses. The site keeps no accounts for now (see
  [the decision](docs/decisions/0001-accounts-and-sync.md)).

`scripts/follow.mjs` holds the comparing and the wording of a notification; it
takes the sender as an argument.

## Freshness, cancellations and closures

Each activity in a day's list and in Your plan shows how current it is:

- **Verified** — the scraper matched its dates against the source
  (`lastVerified` in `data/source-checks.json`).
- **Entered by hand** — the source page is only read and watched for changes.
  A hand-check date comes from `handVerified` in `data/sources.json`; only set
  it when someone really checked the page that day.
- **Flagged** — the source blocked us or could not be read, lists no dates, or
  has not been checked for more than 3 days.

A date parser that reads nothing (or fails) counts as "lists no dates", even
though the page itself loaded: every activity from that source is flagged,
hand-entered ones too, and the scrape log names it. The NSNH and NVDPL parsers
only watch for new schedules, so they never flag. Since Dec 29, 2026 the Thrive
calendar page prints the calendar plugin's shortcode (`[MEC id="11361"]`)
instead of any events, so Thrive is flagged until the publisher restores it.
Baby Storytime is read from the City Library's calendar, not from a storytime
page: each sitting has its own address, which later redirects to the calendar.
An nvcl.ca event address that does that counts as not read.

A usual session that the source stops listing is shown as "Not listed by
source" instead of disappearing. This covers the weekly gym times and standing
rules; dated Harry Jerome swims and Capilano drop-ins that a calendar drops are
still removed from the data. "Cancelled" comes from cancellation wording
in the Thrive and Harry Jerome calendars. Closures and cancellations published
elsewhere go in `data/notices.json`, with the source URL; a facility closure
uses `match.centres`. Each standing rule names its source in `sourceId`.

## Reporting without an account

"Report a mistake" can open a short form (what is wrong, which activity, an
optional contact) that posts to a Cloudflare Worker, `worker/report.mjs`. The
Worker checks a honeypot and Turnstile, then opens a public issue labelled
`report`; contact details are kept privately, never in the issue. Its issues
(suggestions too) are also labelled
[`tori-hold`](worker/README.md#the-tori-hold-label), so no agent works on a
stranger's text until a person removes it. The GitHub
link stays in the form and the footer. The form is off until `report.endpoint`
and `report.turnstileSiteKey` are set in `data/site.json`: setup is in
[`worker/README.md`](worker/README.md). While it is off, the report links open
the prefilled GitHub issue.

## Suggestions

"Suggest an activity or source" opens a short form (what, where, link, who it is
for, an optional contact) that posts to the same Worker, which opens a public
issue labelled `suggestion`. The same settings switch it on. The footer also
links to a GitHub issue form (`.github/ISSUE_TEMPLATE/suggestion.yml`, in
English, account needed). The `suggestion` label must exist in the repository.
Suggestions are unverified: check the publisher's own page before adding
anything.

## Where the data comes from

`.github/workflows/daily-scrape.yml` (GitHub Actions) scrapes these sources daily:

- **NVRC (North Vancouver Recreation & Culture)**: playtime gym sessions, pool
  drop-ins and swim courses (see "NVRC pools"), fitness classes, arena skates,
  drop-in sports,
  day camps, youth centre drop-ins.
- **ScoutMySpot**: the listing of NVRC's Harry Jerome Toddler & Me sessions.
- **SD44 (North Vancouver School District)**: StrongStart, watched for changes only; its
  times are standing rules.
- **Thrive Family Centres**: the family program calendar.
- **Parkgate Society**: its own pages and program guide are watched for changes only;
  its seniors' drop-ins are read from NVRC's drop-in calendar.
- **NVDPL (North Vancouver District Public Library)**: children's programs and book
  clubs, watched for changes only.
- **NVCL (North Vancouver City Library)**: Baby Storytime and adult programs.
- **West Vancouver Memorial Library**: adult and seniors' programs.
- **North Shore Neighbourhood House (NSNH)**: family playgroups, watched for changes only.
- **Capilano Community Services**: family drop-ins and seniors' programs.
- **Silver Harbour Seniors' Activity Centre**: programs typed in from its newsletter.
- **City of North Vancouver**: community events, from its calendar feed.
- **District of North Vancouver**: event pages, watched for changes only.
- **United Strangers**: its events page, watched while its meetup is paused.

## Sources

See `data/sources.json` for the full registry. Each source's
terms of use and robots rules, and which of them restrict automated collection,
are in [`docs/source-terms.md`](docs/source-terms.md). The page says it is not
affiliated with any of them. The page covers NVRC Parent
Participation Playtime, NVRC pool drop-ins and swim courses, arena skates, SD44 StrongStart, Thrive,
Parkgate Society, NVDPL / NVCL / West Vancouver library programs, NVRC fitness
classes, North Shore
Neighbourhood House, Capilano Community Services, United Strangers
(currently paused), NVRC drop-in sports, seniors' programs (Silver Harbour, Parkgate, Capilano)
and City of North Vancouver community events.

Known fetch limits (recorded, not silently skipped):

- Capilano redirects non-browser requests to google.com, so the scraper
  records it as blocked and keeps the last verified dates. Its Dec 21–31
  holiday drop-ins were verified against the live calendar (crawled
  Dec 6, 2026) and are in the calendar.
- NVDPL's December post is a JS-rendered Wix page whose text shifts on
  every fetch, so the scraper skips hashing it (its `skipHash` flag) and
  watches its RSS feed for a new post instead (e.g. "January at the
  Library"). Before this fix the page flagged "changed" on every run.
- West Vancouver library and NVDPL's event site answer some automated requests
  with HTTP 403, a Cloudflare challenge (see "Libraries' adult programs").

Standing rules carried over from the original page:

- Activities are listed at any hour and from any program (decided in issue #8,
  which dropped the old 8am–5pm window and personal exclusions). The Time
  filter narrows to daytime.
- United Strangers is not listed while its meetup is paused.
- Picks are stored per browser (localStorage key `vancouverrec-picks-v1`). They do
  not follow you between devices by themselves, so Your Plan has Share my plan,
  Add to calendar, and Export / Import picks (.json) to move them.
  There are no accounts for now (decided Dec 29, 2026; Firebase if they are added later): see
  [`docs/decisions/0001-accounts-and-sync.md`](docs/decisions/0001-accounts-and-sync.md).
- Widget mode: open the page with `?widget=1` for the small glanceable view.

## NVRC pools

- **Drop-ins** (`events.json` `swimSessions`, `scripts/swimming.mjs`): NVRC's
  dated swim schedule for all pools, plus the aquafit and masters sessions on its
  fitness schedule. Each list reaches about two weeks ahead and is replaced
  daily. Ages come from the session's name when it states one (the program page
  says "0+" even for "Adult 19yrs+"), else from its program page. NVRC keeps one
  page for a weekly slot, so it is read again when a new date is listed for it.
- **Courses** (`camps.json` `lessons`): the Swimming calendars of NVRC's booking
  catalogue, with age, fee, status and "Advance registration required". The page
  folds them away under each day and leaves them off the Today tab.
- Private lessons have no online listing, so none are shown.

## Usage counts

[Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/) (free),
cookieless, with Cloudflare as the processor. The beacon token (public by design)
is `cloudflareAnalyticsToken` in `data/site.json`; **empty or absent turns
counting off**. The page adds Cloudflare's script itself, and not with Do Not
Track or Global Privacy Control, or from `localhost` or a file.

- The token belongs to the host `vancouverrec.ca`. Cloudflare refuses counts from
  another hostname, so nothing is recorded while the site is served from
  `alex-hughes.com` (see [Switching to vancouverrec.ca](#switching-to-vancouverrecca)).
- Measured: page views and visits, with path, referrer, country, browser,
  operating system, device type and page performance timings (which can name the
  page element that was slowest to appear or respond, by its tag, id or class).
- **Not measured by it:** which filters, tabs and languages people use, and what
  they save or book. Web Analytics has no custom events, and it drops the query
  and fragment from addresses, which is where this page keeps all of that. Its
  single-page tracking is off (`"spa": false`): a tab change would only count as
  another view of the same path. The event counter below counts those.
- The note on the page (`privacy.*` in `site/i18n/`) says what is counted.
  Change it when the counting changes.

### Event counts

Our own counter, in the report Worker (`worker/count.mjs`), as decided on issue
#39. `usageCounter` in `data/site.json` is its address
(`https://…workers.dev/count`); **empty or absent turns it off**, as it is until
a person [sets it up](worker/README.md#the-event-counter). It stays silent under
the same conditions as the beacon.

- Counted, as names (`scripts/stats.mjs`): page or widget view, language, tab
  opened, each filter value chosen, "Clear filters", and saves, calendar adds and
  booking clicks by activity type. Never a title, venue, plan, location or
  address. Filters restored from a link or the last visit are not counted, nor
  are imported picks or "add my whole plan to a calendar".
- The names are sent together with `navigator.sendBeacon` when the page is
  hidden, and nothing on the page depends on the answer.
- The Worker keeps one total per name per day for 400 days, ignores names not on
  its list, and stops once the day's total says 500 sends. Totals are
  approximate: sends arriving at once can lose counts and get past that limit
  (see `worker/README.md`), and anyone who forges the `Origin` header can add to
  them.
- A new filter value, tab, language, provider chip or area must be in the
  Worker's list, and the Worker redeployed (`scripts/count.test.mjs` checks the
  lists).

## Languages

The page is offered in English, Farsi (right-to-left) and Simplified Chinese,
chosen in the Settings menu or with `?lang=fa` / `?lang=zh`, and saved in the
browser (`vancouverrec-lang-v1`). It is not guessed from the browser's language.

- Wording lives in `site/i18n/en.json`, `fa.json` and `zh.json`. `site/index.html`
  holds only `data-i18n="key"` / `data-i18n-label="key"` (the build fills in
  English); scripts use `tr('key')` from `scripts/i18n.mjs`. Never write
  visible text straight into the page or a script.
- What providers publish (activity names, venues, prices, notes, notices,
  quoted accessibility details, `data/highlights.json`) is not translated. Wrap
  it in `published()` or mark it `lang="en"`.
- **Changing English:** update `fa.json` and `zh.json` to match, then run
  `node scripts/i18n-stamp.mjs`. The tests fail on a missing key, a changed
  English string that was not re-stamped, or a lost number, price or link.
- **Review:** both translations are machine-made. While a file's `_meta.status`
  is `machine-needs-review` the page says so. After a fluent reader has checked
  one, set `status` to `reviewed` and `reviewedBy` to who did. Set it back if
  you then change its wording.
- Use logical CSS (`margin-inline-start`, `inset-inline-start`, `text-align:start`),
  not left/right, so right-to-left keeps working.
- The install name in `site/manifest.webmanifest` stays English.

## Accessibility

The page aims at WCAG 2.2 AA. Keep these when changing it:

- Font sizes are in `rem`, so the browser setting reaches 200%; the page's
  **Text size** control offers Normal and Large (saved as
  `vancouverrec-text-v1`). Let text wrap; don't fix the
  height of anything that holds it.
- The calendar is an ARIA grid: one Tab stop, then arrows, Home/End and
  Page Up/Down. The day's list is the full equivalent of the timeline, which
  is left out at 150% text and above.
- Anything that re-renders goes through `keepFocus` in `site/app.js`, so
  keyboard focus is not dropped.
- Buttons and stand-alone links are at least 44px (`2.75rem`) tall; timeline
  titles are the exception (the list below repeats them at full size).
- Text on the accent uses `--on-accent`. `scripts/a11y.test.mjs` checks the
  theme colour pairs.
- axe reports `label-content-name-mismatch` on calendar days on purpose: a
  day's name is its date and counts, not the event previews drawn in the cell.

## Running it locally

```sh
npm test                 # tests (node --test scripts/*.test.mjs)
npm run validate         # data integrity checks for data/*.json
npm run lint             # Biome lint for scripts/, worker/ and site/app.js
node scripts/scrape.mjs   # fetch sources, update data/*.json (quiet days: no diff)
node scripts/scrape.mjs --dry-run  # report what would change, write nothing
node scripts/build.mjs     # rebuild dist/index.html (+ index.html for preview)
```

Time zone data differs between Node versions for Vancouver's winter offset from
late 2026 (UTC−7 or UTC−8), so a test that needs a Vancouver time should not
hardcode the offset.

Node 20+, no runtime dependencies (Biome is a devDependency for linting).
Open `dist/index.html` (or the root `index.html`) in a browser to preview.
The parsers live in `scripts/parsers.mjs`, kept free of I/O so the tests can
import them; `scripts/scrape.mjs` is the daily runner that fetches and writes
data. Dates are computed in America/Vancouver (the scraper runs on UTC
runners), PDFs are hashed from their raw bytes, and event fields are
HTML-escaped at render with `javascript:` URLs rejected, so a malicious pick
file cannot inject markup.

## Skating

NVRC's "Skate Schedules" booking calendar (under `nvrcBooking` in
`data/sources.json`) is read daily into `specialEvents` with `"type": "skating"`
and `"sourceId": "nvrc-skating"`. It covers Harry Jerome, Karen Magnussen and
Canlan Ice Sports North Shore, further ahead than nvrc.ca's drop-in calendar,
which leaves out Canlan. The skate type is NVRC's name for the session. The age
is the listing's restriction, else the one in the name; "no age restriction" is
the "0+" its program pages print. The listing's "No fee" means no booking fee,
not free: prices come from `data/join.json` (day-visit rates, or $2 where the
name says so). A list that cannot be read keeps the last one. Skates show at any
hour. No 55+ skate was listed on
December 29, 2026. Stick and puck, hockey and figure skating (the Ice Arena
calendar) are not read.

## Drop-in sports

NVRC's Sports drop-in schedule, for all centres, is read daily into
`specialEvents` with `"type": "sports"`, `"kind": "Drop-in sport"` and
`"sourceId": "nvrc-drop-in-sports"`. Ages and fees come from each session's own
program page (the age in the title only if the page states none). A page that
asks for booking ahead, or points to a registration note, says so on the
session, which keeps it out of the "Drop-in only" filter. A session
already recorded keeps all of this, so only new ones cost a request. Every listed fee
is shown, because the page does not say who pays which. The Open Gym
schedule is not included.

## Fitness classes

`scripts/fitness.mjs`, for adults and seniors:

| What | Source | Where it is kept |
| --- | --- | --- |
| Drop-in classes (strength, cardio, spin, yoga, stretch, rehab, walking groups) | nvrc.ca's [Fitness drop-in schedule](https://www.nvrc.ca/drop-in-schedules?activity=563&location=All&service=All); ages and fees from each class's program page | `events.json` `specialEvents`, `"sourceId": "nvrc-fitness"` |
| Registered courses (yoga, Pilates, spin, strength, movement, pre/post natal, health) | every "Fitness …" calendar under `Adult` in NVRC's booking catalogue | `camps.json` `fitness` |
| Seniors' courses | the exercise courses in Parkgate Society's "Social Programs & Events Senior" calendar | `camps.json` `fitness` |
| Seniors' drop-ins | the Parkgate and Capilano sources below | `events.json`, `"source": "seniors"` |

The schedule's aquafit and masters swims are listed with the pools. A class
page can list several fees (some $0.00) without saying who pays which, so all
are shown. A course listing's "No fee" is about booking, so no price is recorded.
Youth, school-age and family fitness calendars are not read, nor is `*Book A
Visit` → `Fitness` (booking entries for drop-in visits). Silver Harbour's and
NSNH's exercise classes are only in PDFs and are not entered.

## Community events

The City of North Vancouver's Community Events calendar (a Trumba JSON feed) is
read daily into `specialEvents` with `"source": "community"`
(`scripts/community.mjs`). Each carries its own `offer`. It is free only when
the description says so and nothing in it limits that; a price is otherwise
recorded only as "Pay what you can", "By donation" or "Included with admission",
and ages only from an "Audience:" or "Recommended for ages" line. All-day events
show as "All day"; runs longer than 7 days and online events are left out. The
District of North Vancouver has no feed, so its event pages are only watched.
Feeds and terms are in [`docs/source-terms.md`](docs/source-terms.md).

## Seniors' programs

Parkgate seniors and Capilano seniors are parsed daily into dated
`specialEvents` (`"source": "seniors"`); past dates are pruned, and exercise
classes get the kind "Fitness class". Silver Harbour is typed in by hand as `sh-*` rules in
`data/standing-rules.json` from its newsletter. When a new newsletter is posted
the scrape reports that its programs page changed: update those rules and
`handVerified` in `data/sources.json`. What was found at each centre is in
[`docs/source-terms.md`](docs/source-terms.md).

## Libraries' adult programs

`scripts/library.mjs` reads the City Library's calendar daily (90 days ahead)
and each program's page. A program is listed when its event types include an
adult-interest one and none for children, teens or tweens. Ages are set only
from wording that states them ("seniors (55+)", "16+"); most programs state
none. These carry `"audience": "adult"`, so the child age filters leave them
out, and a `type` (`talks`, `clubs`, `tech-help`, `classes` or `programs`). The
page's activity-type filter goes by `kind`, so all of them are programs.

NVDPL's Books to Talk About dates are typed into `data/events.json`
(`"sourceId": "nvdpl-book-clubs"`) from the schedule PDF linked on its
[book clubs page](https://www.nvdpl.ca/book-clubs). No end time or age is
published. When the scrape reports a new PDF, update those entries,
`handVerified` in `data/sources.json` and `BOOK_CLUB_PDF` in
`scripts/providers/libraries.mjs`.

West Vancouver Memorial Library's programs come from its events calendar's JSON
API (`WVML_API` in `scripts/library.mjs`, 90 days ahead). A program is listed
when its "Audiences" include Adults or Seniors and nothing younger. All-day,
multi-day and zero-length entries are left out. The site's Cloudflare check refuses some
addresses with HTTP 403: it refuses agent pods, while the daily GitHub Actions
run of Dec 31, 2026 read the API. The challenge is not worked around; a refused
run keeps the last list and flags the source. So test changes to this parser
against `scripts/fixtures/wvml-events.json`, and check live results in that
run's log.

NVDPL's other adult programs and its community book clubs (Cooking the Books, My
Queer Friend's Story Club) are only on
[its event site](https://nvdpl.events.mylibrary.digital/), which refuses the same
way, `robots.txt` included, and publishes no feed that turned up. The page says
they are not listed.

## NVRC catalogue

NVRC's booking system (PerfectMind) lists its calendars by category, such as
`**Drop-In Schedules` or `School Age`. `scripts/nvrc-catalogue.mjs` reads that
list, and each entry under `nvrcBooking` in `data/sources.json` names the
calendars it reads with `select`: `{ "category", "calendar" }` for one, or
`{ "category", "startsWith" }` for every calendar whose name begins so (the camp
calendars). A name that no longer matches fails that source and keeps its last
list.

Read today: playtime, day camps, youth centre drop-ins, arena skates and adult
fitness courses (see "Fitness classes"). Swims and the other
program calendars are in the catalogue but not read from it (swims come from the
sources listed above, drop-in sports and fitness from nvrc.ca).

### Weekly gym sessions

`scripts/playtime.mjs` reads every session in the "Indoor Playtime" calendar whose
name says "playtime" (on December 31, 2026, all of them).
No class IDs are needed, so a new term is picked up by itself.

- A weekly session in `data/events.json` is matched by centre, weekday and start
  time. A date it usually runs but the listing leaves out is added to `skip`
  ("Not listed by source"), up to the last date listed for that centre on that
  weekday. A different end time goes in `endOverrides`.
- A listed session that matches no weekly one is published as a dated activity.
  A holiday session already typed into `specialEvents` is not listed twice.
- A list that fails, is empty or has an unreadable row changes nothing.

### Adding a new NVRC session

A new weekly playtime shows up as dated activities without any edit. To make it
a weekly entry, add it to `sessions` in `data/events.json`. Only a session the
playtime calendar does not have (today Parkgate, and Harry Jerome Toddler & Me)
also needs an entry in the `nvrc` list in `data/sources.json`: its PerfectMind
class IDs, or `scoutUrl` + `scoutMatch` for a course with a new ID every week.
