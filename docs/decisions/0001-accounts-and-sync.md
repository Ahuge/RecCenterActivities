# 0001. Accounts to keep preferences across devices

- **Status: decided (deferred), December 29, 2026: no accounts for now.**
- Issue: #41. Would come before #42 (follow and notify).
- Researched December 29, 2026. Prices and limits are what each provider
  published that day, before tax. This is not legal advice.

## Decision

**No accounts for now.** Export/import, "Share my plan", Add to calendar and
browser-only follow-and-notify (#42) cover what visitors need today without
holding personal information.

**If accounts are added later, use Firebase (option C)**, with Google sign-in
first. Canadian storage is not a requirement. Its free quotas cover this size,
and its sign-in is built in. Before building, solve its weak spot: email sign-in
is a link, not a code. Mail scanners can use links up, and on an iPhone a link
opens the browser rather than the installed app (see "Sign-in options").

**Revisit when** the usage stats (#39) show visitors using picks on more than
one device, or people ask for sync. The domain move (#38) and the privacy duties
below still come first.

The rest of this record is the research behind the decision. Its own
recommendation (Supabase in Canada) assumed Canadian storage was wanted.

## Original recommendation

If accounts are worth about **US$35 a month and the duties of holding personal
information**, use **Supabase in its Canada (Central) region**, with a **6-digit
code by email** and **Google** as the two ways to sign in. It is the only option
of the three that can keep both the sign-in records and the saved data in Canada,
and sign-in does not have to be built from scratch.

If that is not worth it yet, **add no accounts**. Export/import, "Share my plan"
and Add to calendar already move picks between devices. They do not give
automatic sync or follow-and-notify.

Accounts stay optional either way: the whole page keeps working signed out.

## Do these first

*Update, Dec 30, 2026 (#38): the site moved to
`alex-hughes.com/RecCenterActivities/`. That is still a path on a shared origin,
so point 1 stands until it gets a domain or subdomain.*

1. **Give the site its own domain or subdomain (#38).** It is served at
   `alex-hughes.com/parent-participation-gym-times/`. Browsers isolate storage
   and CORS by origin, not by path, so any script on any other page of
   `alex-hughes.com` could read a signed-in visitor's token. Moving later also
   loses the browser's saved picks and sign-in, and means redoing redirect URLs
   and Google's brand check.
2. **Decide who is responsible for privacy** and set up a contact address for
   it. BC PIPA requires both, and the site publishes no email address today.

The issue also orders this after #4, which is still open. That does not affect
this record, but the list of saved filters should be settled before building.

## Sign-in options

Which is easiest for older users is **our judgement, not tested**. Try the
chosen screens with a few seniors before launch.

| Method | For older users | Cost and upkeep | Verdict |
| --- | --- | --- | --- |
| Email 6-digit code | No password, works with any email address. Needs switching to the mail app and typing six digits; mail can land in junk. | Needs an email sender | **Launch** |
| Email magic link | One tap when it works. Mail scanners can use up the link first ([Supabase's note](https://supabase.com/docs/guides/auth/auth-email-templates)). On an iPhone, a link tapped in Mail opens the browser, not the installed app, so the app stays signed out. | Same | Use the code instead |
| Google | One or two taps for someone already signed in to Google, such as on most Android phones. | No fee. Branding check typically [2–3 business days](https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification). | **Launch** |
| Apple | Easy on iPhone and iPad. "Hide My Email" gives a different address, which can create a second account for the same person. | [US$99 a year](https://developer.apple.com/help/account/membership/program-enrollment/) (fee waivers exist for some organisations); with Supabase the secret must be [renewed every 6 months](https://supabase.com/docs/guides/auth/social-login/auth-apple) or sign-in breaks. | Later, if asked for |
| Microsoft | Useful for Outlook/Hotmail addresses, which the email code already covers. | No "verified" badge without [publisher verification](https://learn.microsoft.com/en-us/entra/identity-platform/publisher-verification-overview), which needs a Microsoft partner account. | Skip |

No passwords in any option. Supabase
[links identities with the same email](https://supabase.com/docs/guides/auth/auth-identity-linking)
into one account.

## Where the data lives

### Size

A few thousand accounts is very small. Even at an assumed 20 KB each, 5,000
accounts is about 100 MB.

### Options

| | A. Cloudflare Workers + D1 | B. Supabase (recommended) | C. Firebase (Auth + Firestore) |
| --- | --- | --- | --- |
| Monthly cost at a few thousand users | US$5 (Workers Paid, includes 3,000 emails). US$0 is possible on the free plan with another email sender. | US$25 (Pro) + US$10 for a custom sign-in domain + cents for email. US$0 on Free, with limits below. | About US$0 within free quotas, but email sign-in needs a billing card (Blaze). |
| Data in Canada | **No.** D1 [jurisdictions](https://developers.cloudflare.com/d1/configuration/data-location/) are EU, US and FedRAMP; hints go no finer than "Eastern North America". | **Yes**: [`ca-central-1`](https://supabase.com/docs/guides/platform/regions) holds the primary project data. | **Partly.** Firestore can be in Montréal or Toronto, but [Authentication runs only in the US](https://firebase.google.com/support/privacy). |
| Sign-in | We build or assemble it: sessions, codes, OAuth, rate limits | Built in | Built in |
| Effort (rough estimate) | 8–12 days | 4–7 days | 5–8 days |
| Privacy risk | Fewest features collecting data, but our own sign-in code is the main security risk | Every table must have row-level security; one missing rule exposes all rows | Same risk in security rules; Google is a second party to every sign-in |
| Lock-in | Low to medium: plain SQL, sign-in code is ours | Low: Postgres, open source | High: own data model and rules |

The effort figures are estimates for one developer including tests, the privacy
page and translations. They have not been validated.

**A.** [D1](https://developers.cloudflare.com/d1/platform/pricing/) and
[Workers](https://developers.cloudflare.com/workers/platform/pricing/) free
limits (100,000 requests and 100,000 rows written a day) are far above this use.
[Cloudflare's email](https://developers.cloudflare.com/email-service/platform/pricing/)
reaches arbitrary recipients only on the paid plan. Choose A if US$5 matters more
than Canadian storage and someone will maintain sign-in code.

**B.** The [Free plan](https://supabase.com/pricing) has 500 MB and 50,000
monthly users, but has no automatic backups and
[pauses after a week of low activity](https://supabase.com/docs/guides/platform/free-project-pausing).
It is fine for a prototype. Pro has daily backups kept 7 days. The built-in
mail sender is
[for testing only](https://supabase.com/docs/guides/auth/auth-smtp), so a real
one is required: Amazon SES offers `ca-central-1` and lists
[US$0.10 per 1,000 emails](https://aws.amazon.com/ses/pricing/). Without the
[custom domain](https://supabase.com/docs/guides/auth/social-login/auth-google),
Google's screen shows a `supabase.co` project address, which looks like
phishing.

**C.** Free quotas include 50,000 monthly users and, for
[Firestore](https://firebase.google.com/pricing), 50,000 reads and 20,000 writes
a day. Email-link sign-in is capped at
[5 emails a day without billing](https://firebase.google.com/docs/auth/limits).
Its email sign-in is a link, not a code, and redirect sign-in from a site not on
Firebase Hosting needs
[extra setup](https://firebase.google.com/docs/auth/web/redirect-best-practices).

**Residency is a choice, not a legal requirement** that we found for a private
organisation under BC PIPA. A Canadian region also does not remove foreign
reach: Cloudflare and Google are US companies, and Supabase's
[privacy policy](https://supabase.com/privacy) names Supabase Pte. Ltd. (its
services are primarily hosted in the US, and it runs on AWS regions).

## What happens to the static site and offline use

- The site stays static on GitHub Pages and the daily scrape is unchanged.
- The browser's `localStorage` stays the working copy. The account is a second
  copy, synced after a change, on opening the page and on coming back online.
- Signed out or offline, everything works as now. The service worker already
  ignores other origins, so API replies are not cached.
- A backend outage must only show "not synced", never block the page.
- The page has no runtime dependencies. Prefer calling Supabase's REST endpoints
  from our own small module; if its library is used, bundle it at build time
  rather than loading it from a CDN.

## What is stored

| Stored | Detail |
| --- | --- |
| Email address and account ID | Needed to sign in |
| Saved picks | Upcoming only; delete after the last day passes (a camp pick runs to its end date) |
| Filters | Age, "with adult", source, area, day, time of day, free, drop-in only, indoor/outdoor |
| Followed venues and activities | New; nothing can be followed today |
| Sync times | When each item was added or removed |

**Nothing else**: no names, children's names or birth dates, location, or
analytics tied to the account. Two caveats to check in the build:

- Google sign-in can hand over a name and photo. Request as little as possible
  and remove what is stored anyway.
- The provider keeps security records (IP address, browser, sign-in times).
  The privacy page must say so, with how long.

Treat picks as sensitive: together they can show **where a child or an older
person will be, and when**. So no public profiles or account-to-account sharing,
and no picks in logs. The existing share link stays as it is, without an account.

## Deletion and export

- **Delete my account**: one button, confirmed, no email to anyone. A
  server-side function deletes the sign-in record and, by cascade, every row
  ([Supabase](https://supabase.com/docs/guides/auth/managing-user-data) does not
  allow this from the browser with the public key). Issued access tokens work
  until they expire, so keep them short. Backup copies age out in 7 days; say so.
  Ask whether to clear this browser's picks too.
- **Download my data**: a JSON file of everything in the table above. Picks keep
  today's export format so Import still reads them.
- **Unused accounts**: PIPA s.35 requires destroying information no longer
  needed. Proposed: email a warning, then delete after 24 months without sign-in.
- Offer a request by email for access or correction too.

## Migration: signing in merges, never replaces

1. On first sign-in, say how many picks this browser has and ask to add them.
   This matters on a shared or library computer.
2. Merge by pick ID (the union of browser and account), passing every pick
   through `upgradePick`. Running it twice changes nothing.
3. Followed items merge the same way. For filters, a link's filters win, then
   the account's, then the browser's.
4. Keep removals as dated markers until the activity's last day passes. Otherwise a
   second device brings removed picks back.
5. Signing out asks: keep the picks on this device, or remove them.
6. If a different account signs in on the same browser, ask again. Never move
   one account's picks into another silently.

## Privacy and consent (PIPEDA and BC PIPA)

[BC PIPA](https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/03063_01)
covers organisations including unincorporated and not-for-profit ones, but not
an individual acting in a personal or domestic capacity. **Assume it applies** to
a public community service. [PIPEDA](https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/r_o_p/prov-pipeda/)
mainly covers commercial activity, but the federal commissioner says it still
applies to information crossing borders where it applies at all. Meeting both is
cheap at this size.

What the build needs:

- Say the purpose at or before collection (s.10).
- Name a responsible person and publish a contact (s.4), with a complaint
  process (s.5).
- Let people withdraw consent (s.9), see their data (s.23) and correct it (s.24).
- Reasonable security (s.34) and destruction when no longer needed (s.35).
- Say which companies process the data and where. The
  [federal cross-border guidance](https://www.priv.gc.ca/en/privacy-topics/airports-and-borders/gl_dab_090127/)
  expects openness that it may be reachable by foreign authorities. Sign the
  provider's data processing agreement.
- Write a short breach plan, including telling affected people and the
  commissioners.
- Ask that accounts be made by adults (19 or older in BC).

### Draft wording

For review by a person, ideally a privacy professional. Brackets are undecided.
It must be translated like all other page text.
Before using it, confirm where Supabase keeps backups and logs (see "Not
checked"): "stored in Canada" is so far confirmed only for the primary project
data.

**On the sign-in screen:**

> Sign in to see your picks on your other devices. It's optional: the site works
> without it. We keep your email address, your picks, your filters and what you
> follow, and use them only for this. Your data is stored in Canada by Supabase,
> a company outside Canada. [Privacy details]
>
> ☐ I am 19 or older and I agree.

Before the Google button: "Google will know you signed in to this site."

**Privacy page:**

> **Who is responsible.** [Name or role], [contact address].
> **What we keep.** Your email address, saved picks, filters, followed venues and
> activities, and when you changed them. Our provider also records IP address,
> browser and sign-in times to keep accounts secure, for [period].
> **Why.** To sign you in and show your choices on your devices. We do not sell
> it, show ads, or use it for anything else.
> **Who handles it.** Supabase (storage and sign-in, Canada), [email sender and
> region], and Google if you sign in with it. These are companies outside Canada
> or with owners outside Canada, so authorities there may be able to require
> access.
> **How long.** Until you delete your account, or after 24 months without signing
> in. Backups are gone within 7 days.
> **Your choices.** Download or delete your data at any time from the account
> menu, or ask us to see or correct it.
> **Questions or complaints.** Contact us first. You can also contact the Office
> of the Information and Privacy Commissioner for BC (oipc.bc.ca) or the Office
> of the Privacy Commissioner of Canada (priv.gc.ca).

Turning on notifications (#42) needs its own opt-in, separate from this one.

## Decided

1. Accounts now? **No, not yet.**
2. If accounts later: **Firebase (C).** Canadian storage is not required.
3. The new domain (#38) and who answers privacy requests: still open, and needed before any accounts.

## Not checked

- No accounts were created and nothing was prototyped. In particular, test
  Google sign-in from the installed app on an iPhone before relying on it.
- Where Supabase keeps backups and logs, and whether its REST calls alone cover
  token refresh cleanly enough to skip its library.
- Providers' data processing agreements and lists of subprocessors.
- Apple's setup for emailing "Hide My Email" addresses.
- Senior usability of any method.
