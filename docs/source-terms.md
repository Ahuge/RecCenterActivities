# Source terms of use and robots rules

Checked **December 29, 2026** from an agent pod, by reading each host's
`robots.txt` and the terms and policy pages linked from its home page (plus
guesses such as `/terms` and `/disclaimer`). This records what was published.
It is not legal advice.

"No terms found" means none turned up in those places. It is not permission.

## Decision (Alex, December 29, 2026)

- **Honour requests about *how* to fetch**, such as crawl delays and rate limits.
- **Keep fetching sources whose terms or robots.txt disallow scraping**
  (ScoutMySpot, sd44.ca).

The decision is about fetching. It does not settle the reuse limits below or
whether to ask any source for permission.

## What the scraper does for every host

`scripts/scrape.mjs`, through `scripts/lib/utils.mjs`:

- Reads `robots.txt` once per run and waits the `Crawl-delay` between requests
  to that host, the `robots.txt` request included. Without one, it has at most
  4 requests to a host in flight. If `robots.txt` cannot be read, no delay is
  applied and the run log says so.
- Logs a `Disallow` that covers a fetched page once per host per run, as a
  known, accepted restriction, and fetches the page.
- On HTTP 429 or 503 waits for `Retry-After` before retrying (at most two
  retries).
- If a `Retry-After` or `Crawl-delay` asks for more than 60 seconds, sends that
  host nothing more in that run; its sources are recorded as errors.
- Sends `VancouverRec/1.0
  (+https://github.com/Ahuge/RecCenterActivities)` as its User-Agent.

It does not act on terms of use or on `Content-Signal`.

## Restrictions on automated collection or reuse

| Source | Restriction | How the site uses it |
| --- | --- | --- |
| scoutmyspot.com | **Terms forbid scraping** | Fetched daily for Harry Jerome Toddler & Me |
| sd44.ca | **robots.txt disallows all paths** for crawlers it does not name | StrongStart page fetched daily |
| nvrc.ca (and, unconfirmed, nvrc.perfectmind.com) | Terms limit use of material to personal, non-commercial use (reuse limit; automation is not mentioned) | Main source of times, fetched daily and republished |
| westvanlibrary.ca | Answers some automated requests with HTTP 403 (bot challenge); robots.txt disallows only `/wp-admin/` | Home page and events API fetched daily; a refusal is not worked around |
| parkgatesociety.ca | `Crawl-delay: 10`, which the scraper honours | Four pages fetched daily, 10 seconds apart |
| silverharbourcentre.com | `Crawl-delay: 10`, which the scraper honours | One page fetched daily |

The daily run also reads price and booking details (`data/join.json`) from
pages on nvrc.ca, nvrc.perfectmind.com, sd44.ca, familyservices.bc.ca, parkgatesociety.ca,
nsnh.bc.ca, capservices.ca, nvcl.ca and nvdpl.ca. Pages it already fetched for
times are reused; the others are extra requests, spaced by each host's
`Crawl-delay` like the rest.

## Per source

### nvrc.ca

- Terms: <https://www.nvrc.ca/terms-of-use>. "Users are permitted to view, print
  and download the material for personal, non-commercial use only." and "You may
  not modify, copy, distribute, pre-publish or download any of the material from
  the website for commercial use without the prior written consent of NVRC."
  It also says that anyone who does not agree has no licence to access the site.
  No clause about automated access.
- Disclaimer: <https://www.nvrc.ca/disclaimer> (no guarantee that posted
  information is accurate or current).
- robots.txt: `User-agent: *` disallows admin, search, user and Drupal system
  paths. The program and drop-in schedule pages used here are not disallowed.
- Also daily: the swim schedule for all pools and the fitness schedule, and
  the page of each pool program on them (fetched again only when the schedule
  lists a new date for it).
- Also daily: the drop-in fitness classes on the fitness schedule and the page of
  each one (about 350 pages on the first run, then only new sessions).
- Scraper: fetches the program, drop-in schedule, accessibility, fees and
  holiday event pages daily, and the page of each program on the Parkgate
  seniors schedule, and the Sports drop-in schedule with the page of each
  session on it (about 130 pages on the first run, then only new sessions); no
  crawl delay is asked.

### nvrc.perfectmind.com

- NVRC's booking system. No terms link found on the class page or the landing
  page. Whether NVRC's terms or the software vendor's apply is not confirmed.
- robots.txt: none (HTTP 404).
- Scraper: fetches the Parkgate class page and one course page daily, at most 4
  at a time. It also reads the catalogue (the booking page, then
  `BookMe4V2/GetCategoriesDataV2`) and the playtime, day camp, youth centre,
  skate, swim course and adult fitness course calendars daily: each calendar page, then
  POSTs to the unauthenticated JSON endpoints that page itself calls
  (`BookMe4BookingPages/Services`, `BookMe4BookingPagesV2/CoursesV2` and
  `ClassesV2`), a few hundred requests in all.

### scoutmyspot.com

- Third-party service. Terms: <https://scoutmyspot.com/terms> (last updated
  December 2025). Under "Acceptable Use": you agree not to "Use automated systems
  or software to extract data (scraping)" or "Resell or redistribute the Service
  without permission".
- robots.txt: allows the listing page used here (account and checkout paths are
  disallowed). The terms still forbid scraping.
- Scraper: fetches the one listing page daily despite the terms (decision
  above). The disallow log does not mention it, since robots.txt allows it.

### sd44.ca

- No website terms found. The home page shows "Copyright 2026 North Vancouver
  School District".
- robots.txt: names googlebot, bingbot, msnbot, duckduckbot and its own site
  search spider; everyone else gets `User-agent: *`, `Disallow: /`.
- Scraper: fetches the StrongStart page daily despite the disallow (decision
  above) and logs it. The `Crawl-delay: 2` for named search engines does not
  apply to this scraper.

### familyservices.bc.ca

- No website terms found; only a
  [privacy policy](https://www.familyservices.bc.ca/privacy-policy/).
- robots.txt: disallows one plugin file; the calendar is allowed.
- Scraper: fetches the calendar and family programs pages daily.

### parkgatesociety.ca

- No website terms found; only a
  [privacy policy](https://parkgatesociety.ca/privacy-policy/).
- robots.txt: `User-agent: *`, `Crawl-delay: 10`, disallows `/_mm/`, `/_notes/`,
  `/_baks/`, `/MMWIP/`. The pages used here are allowed.
- Scraper: fetches the Mother Goose, family drop-in and seniors social pages and
  the guide PDF daily, one at a time and 10 seconds apart.

### nvdpl.ca

- No website terms found. [Library policies](https://www.nvdpl.ca/policies)
  are listed by title; none of the titles is a website terms of use (the policy
  documents themselves were not read).
- robots.txt: `Content-Signal: search=yes, ai-input=yes`, `Allow: /`,
  disallows `*?lightbox=`.
- Scraper: fetches the December post, the RSS feed, the book clubs page and the
  kids services page daily.
- The book club dates are typed in by hand from the 2026-2027 schedule PDF the
  book clubs page links, on Wix's file host (usrfiles.com), read once and not
  fetched by the scraper.

### nvcl.ca

- No website terms found. [Library policies](https://www.nvcl.ca/library-policies)
  cover library use, not reuse of the website. Some guessed terms addresses timed
  out.
- robots.txt: Drupal defaults (admin, search, user and system paths). `/events/`
  is allowed.
- Scraper: also reads the calendar (up to 13 pages) and one page per adult
  program title daily, about 60 requests, at most 4 at a time.
- Scraper: fetches the accessibility page daily, and the page of the next Baby
  Storytime sitting listed on the calendar (for price and drop-in). Baby
  Storytime dates come from the calendar pages above. A retired event address
  redirects to `/calendar`.

### westvanlibrary.ca

- **Terms not read**: from an agent pod the home page and every guessed terms
  address returned HTTP 403 (Cloudflare challenge; checked again December 31).
- robots.txt: disallows `/wp-admin/` only.
- The daily GitHub Actions run of December 30 read the home page, so the refusal
  depends on where the request comes from.
- Scraper: fetches the home page and the events calendar's JSON API
  (`/wp-json/tribe/events/v1/events`, 90 days, 50 events a page) daily. A 403 is
  final: it is not retried or worked around.
- The daily run of December 31 read the API (195 adult and seniors' program
  dates through March 31, 2027). The same day, and again on January 1, 2027,
  an agent pod got HTTP 403.
- The BiblioCommons catalogue says it has no events feature, and the RSS feed of
  `westvanlibrary.libcal.com` listed nothing on December 31.

### nsnh.bc.ca

- No website terms found.
- robots.txt: disallows WordPress admin, shop logs and add-to-cart links. The
  pages and PDF used here are allowed.
- Scraper: fetches the family-programs page, seniors page, flyer PDF and Easter
  breakfast page daily.

### capservices.ca

- No website terms found; only a
  [privacy policy](https://www.capservices.ca/privacy-policy/). The home page
  shows "Copyright © 2026 Capilano Community Services".
- robots.txt: `User-agent: *`, nothing disallowed.
- The daily run has been redirected to google.com (see the README), which the
  scraper records as blocked. This check was not redirected.
- Scraper: fetches the family page, seniors page and seniors iCal feed daily; a
  redirect to google.com is recorded as blocked and not followed.

### unitedstrangerscoffee.com

- No website terms found (only shipping policies).
- robots.txt: Squarespace defaults. One group covers `*` and a list of AI and
  other crawlers; it disallows `/config`, `/search`, `/account`, `/api/` and
  some query strings. The events page is allowed.
- Scraper: fetches the events page daily.

### silverharbourcentre.com

- No website terms found; `/privacy-policy` and `/terms` returned HTTP 404.
  The footer shows "© 2020 Silver Harbour Centre".
- robots.txt: `User-agent: *`, nothing disallowed, `Crawl-delay: 10`, which the
  scraper honours.
- Scraper: fetches the programs page daily to notice a new newsletter. Program
  times are typed in by hand from the newsletter PDF.

### trumba.com

- Hosts the City of North Vancouver's calendars. The City links the feeds from
  <https://www.cnv.org/RSS> ("calendar RSS feeds": Community Events, The
  Shipyards, Council Meetings), "to subscribe to". Each calendar is also served
  as iCal (`.ics`) and JSON (`.json`) at the same address.
- Trumba's terms: <https://trumba.com/company/terms-of-use> (last revised
  January 10, 2024). They cover Trumba's site and services and say that public
  calendars "could be accessed, indexed, archived, linked to and republished by
  others". No clause about automated access turned up in a keyword search.
- The City's terms: <https://www.cnv.org/Site-Disclaimer> is a liability
  disclaimer; pages carry "All rights reserved". No reuse licence for the feeds
  was found. `https://www.cnv.org/robots.txt` returned HTTP 404.
- robots.txt (trumba.com): `User-agent: *`, nothing disallowed.
- Scraper: fetches the Community Events JSON feed daily (one request). The page
  republishes title, date, time, place and any stated price or age, and links
  back; descriptions and contact details are not copied. The Shipyards feed is
  not read: both its events on December 29 were also in Community Events.
  Council Meetings is not read.
- How often it changes: the 109 events listed on December 29 were last stamped
  between July and December 2026, 14 of them in December.

### dnv.org

- The District of North Vancouver's <https://www.dnv.org/events> is a JavaScript
  app. No iCal, RSS or published JSON feed was found (the app's own API is not
  documented and is not used). Its sitemap lists each event page, many of them
  council and committee meetings.
- No website terms found; the sitemap lists only privacy pages.
- robots.txt: `User-agent: *`, nothing disallowed.
- Scraper: fetches the sitemap daily and notes when the list of event pages
  changes. Nothing from it is published on this page.

## Seniors' programs: what was found

Checked December 29, 2026, for programs for older adults in North Vancouver
(West Vancouver is noted, but its rec centres are not covered yet).

| Centre or program | What it publishes | On the page |
| --- | --- | --- |
| Silver Harbour Seniors' Activity Centre | Monthly newsletter PDF with a timetable, dates and fees; two-column layout | Yes, entered by hand (no PDF reader here). Programs page watched |
| Parkgate Society seniors | Dated drop-ins on NVRC's drop-in calendar; ages and fees on each program page | Yes, parsed daily. Its social web page is also watched |
| Capilano Community Services seniors | Events calendar with an iCal feed; "55 and up" on its page | Yes, parsed daily |
| North Shore Neighbourhood House seniors (NSNH and John Braithwaite) | Seasonal brochure PDF | No: PDF, not entered yet. Page watched |
| NVRC's own programs | Table Games and Tea Dance at Delbrook publish 19+, not 55+ | No: not seniors' programs. No 55+ schedule of NVRC's own was found |
| West Vancouver Seniors' Activity Centre | Timetable and magazine PDFs on westvancouver.ca | No: area not covered yet, and the site's pages return HTTP 403 (Cloudflare block). Terms not read. Not fetched |

No Mount Seymour, Lynn Valley or Deep Cove seniors' centre schedule turned up in
a web search, which does not show that none exists.

## Linked to but not fetched

### momiga.com

- Fallback link for gym sessions without an NVRC page; the scraper does not
  fetch it. No terms found. robots.txt disallows `/data/` only.

### campmatch.ca

- Third-party camp listing, linked for the Delbrook winter camp.
- **Terms not read**: the home page and guessed terms addresses returned
  HTTP 403.
- robots.txt: `User-agent: *` allows the camp page. It blocks named AI training
  crawlers, and some SEO crawlers, from the whole site; other SEO crawlers from
  the camp and provider pages.

### vancouversnorthshore.com

- Third-party tourism site, linked for one holiday event.
- No terms of use page found. The
  [privacy policy](https://www.vancouversnorthshore.com/about-us/privacy-policy/),
  under "Copying Information", says text "may be copied provided that it is copied accurately or in its entirely
  and credit is given to the source"; photos are restricted.
- robots.txt: disallows WordPress admin and one plugin file.

### nvdpl.events.mylibrary.digital

- NVDPL's event pages on a third-party platform, linked from library sessions.
- **Terms and robots.txt not read**: every request, including `/robots.txt`,
  returned HTTP 403 (bot challenge), again on December 31 and January 1, 2027.
- The scraper does not fetch it. No iCal or RSS feed turned up, and the
  nvdpl.ca blog feed carries posts, not events.

### monova.ca

- Museum site, linked from its accessibility card; the scraper does not fetch
  it. No terms of use link found on the home page, and `/terms`,
  `/terms-of-use` and `/disclaimer` returned HTTP 404; there is a
  [privacy policy](https://monova.ca/privacy-policy/).
- robots.txt: disallows WordPress system, search and feed paths. The visit page
  is allowed.

## Addresses, coordinates and directions

Venue addresses in `data/venues.json` were read by hand on December 29, 2026
from the page each entry names; the scraper does not fetch them. Coordinates
came from one-off requests to the
[BC Address Geocoder](https://www2.gov.bc.ca/gov/content/data/geographic-data-services/location-services/geocoder)
(geocoder.api.gov.bc.ca), whose responses name the Open Government Licence –
British Columbia; the page carries its attribution. Map and transit links open
Google Maps with the venue's address only; the page requests nothing from
Google Maps itself.

## Sources read once by hand

The West Vancouver Memorial Library's address comes from its 2022 financial
information filing on www2.gov.bc.ca, because the library's own site returned 403 to an agent pod.

West Vancouver and Burnaby rec centre sources, which the scraper does not fetch,
are in [`area-sources.md`](area-sources.md).

## Adding or re-checking a source

Add a `### host` section here for any new host in `data/sources.json` (a test
fails without it), and update the date above when you re-check.
