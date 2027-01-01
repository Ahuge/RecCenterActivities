# Schedule sources for West Vancouver and Burnaby

Investigated **December 29, 2026** for issue #23, from an agent pod. Nothing
from these sources is on the page or fetched by the scraper. Whether to add
either area is a person's decision. This records what was published; it is not
legal advice.

## Summary

| | West Vancouver | Burnaby |
| --- | --- | --- |
| Booking system | ActiveNet ("ActiveWestVanRec") | ActiveNet (the city calls registration "WebReg") |
| Web schedule pages | HTTP 403 to our User-Agent | Readable, but the schedule needs JavaScript and the form has a bot check |
| PDFs | Some drop-in schedules, readable | Activity guides and a preschool handbook, readable |
| Parent and child gym times | None found | Drop-in "Tiny Tikes" and "Preschool Play Zone!" exist; no times found |
| Terms | City's not read; ActiveNet's forbid automated retrieval without consent | City forbids re-use without written permission; ActiveNet's as left |

**Neither is ready to add.** Ask each city for written permission (and, ideally,
a data feed) first. Automated reading of the booking system should not be built
without it.

## ActiveNet terms (both cities' booking system)

<https://www.activenetwork.com/information/terms-of-use>, effective May 9,
2024, forbids using "any robot, bot, spider, offline reader, site
search/retrieval application or other manual or automatic device or process to
retrieve, index, data mine, scrape or in any way reproduce or circumvent the
navigational structure or presentation of the Site or its contents without our
prior written consent".

Not confirmed: that these terms, published on the vendor's own site, govern the
city portals on `activecommunities.com`. The portals' terms pages
(`/<city>/publiccontents/termsofuse`) need JavaScript and were not read.
`robots.txt` on `anc.ca.apm.activecommunities.com` redirects to another site, so
none was read. Because of the terms, the booking system's data requests were not
tried.

## West Vancouver

District of West Vancouver: West Vancouver Community Centre and Aquatic Centre,
Gleneagles Community Centre, Seniors' Activity Centre, Ice Arena.

| Source | How it publishes | Automated reading |
| --- | --- | --- |
| <https://www.activewestvanrec.ca> (goes to `anc.ca.apm.activecommunities.com/westvanrec`) | Booking system | The home page answers 200 but is a JavaScript app. See the terms above |
| <https://westvancouver.ca/recschedules> and other web pages | Web pages | HTTP 403 (Cloudflare) |
| [Group fitness schedule (PDF)](https://www.westvancouver.ca/sites/default/files/media/documents/group_fitness_schedule_ss26.pdf) | PDF, weekly grid | HTTP 200, text can be extracted; the grid layout would need care. Adult fitness classes. "ss26" in the name suggests spring/summer 2026, so it may be out of date |
| Seniors' centre and active rehab schedules (PDF) | PDF | Found by search, not opened |

- `robots.txt` (westvancouver.ca): disallows Drupal admin, search and user
  paths; no crawl delay.
- Terms: **not read.** The web pages returned 403 and a search turned up only a
  [privacy page](https://westvancouver.ca/privacy).
- No parent participation or family gym schedule was found. That does not show
  there is none: the schedule pages could not be read. Call the community
  centre.
- West Vancouver Memorial Library (already on the page): its website refuses some
  automated visitors with HTTP 403; the daily run of December 31 read its events.

## Burnaby

City of Burnaby community and recreation centres (for example Bonsor,
Edmonds, Rosemary Brown).

| Source | How it publishes | Automated reading |
| --- | --- | --- |
| <https://anc.ca.apm.activecommunities.com/burnaby/home> | Booking system | The home page answers 200 but is a JavaScript app. See the terms above |
| [Drop-in Activities](https://www.burnaby.ca/recreation-and-arts/activities-and-registration/daily-activities) | Web page with activity and facility menus | HTTP 200, but no schedule in the HTML. The form requires JavaScript and uses Drupal's "antibot" check; we did not try to get past it |
| [Winter 2027 Activity Guide (PDF)](https://www.burnaby.ca/sites/default/files/acquiadam/2024-11/Winter-Activity-Guide.pdf) | PDF, 60 pages, mostly registered programs | HTTP 200, text can be extracted, with font noise. The address says 2024-11 but the contents are Winter 2027, so the file is replaced in place |
| [Preschool Activities and Registration Handbook (PDF)](https://www.burnaby.ca/sites/default/files/acquiadam/2026-08/Preschool-Activities-and-Registration-Handbook.pdf) | PDF | HTTP 200. Describes drop-in "Tiny Tikes" gym time (ages 1–5, with an adult) and "Preschool Play Zone!", with prices but no session times; "Schedule subject to change" |

- `robots.txt` (burnaby.ca): disallows Drupal admin, search and user paths; no
  crawl delay.
- Terms: <https://www.burnaby.ca/using-our-website>. "Material on Burnaby.ca is
  intended for research purposes and private use only. Any re-use, transmission,
  duplication or distribution without the express written permission of the City
  of Burnaby is not allowed." Written requests are considered. Republishing
  schedules here would need that permission.
- Third-party sites (dropinnow.ca, clubhubvancouver.ca) republish Burnaby
  times. They are not official, and their terms were not read.

## Not checked

Other providers in either area (neighbourhood houses, school StrongStart
programs, Burnaby Public Library) were not looked at.
