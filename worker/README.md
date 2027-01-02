# Report a mistake and Suggest: the endpoint

`report.mjs` is a Cloudflare Worker. The page's two forms post to it, and it opens
a public GitHub issue, so the sender needs no account: "Report a mistake" makes
one labelled `report`, and "Suggest an activity or source" (`"kind": "suggestion"`)
one labelled `suggestion`. Both are also labelled `tori-hold` (see
[The tori-hold label](#the-tori-hold-label)). The forms stay hidden until the two
values in step 6 are set.

The same Worker is also the page's [event counter](#the-event-counter).

## Redeploying after a change

**A PR that changes `worker/`, or a list `worker/count.mjs` imports from
`scripts/`, must be followed by a redeploy**: merging does not deploy the Worker. Until a Worker that knows suggestions is deployed, sending
that form fails and the page points to GitHub.

From an up-to-date `main`, with `CLOUDFLARE_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` already set in your environment (never commit them):

```sh
cd worker
npx wrangler deploy
```

The Worker also needs the secrets `GITHUB_TOKEN` and `TURNSTILE_SECRET`. They
stay on the Worker across deploys; to set or replace one, run this in `worker/`
and paste the value at the prompt:

```sh
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put TURNSTILE_SECRET
```

## Setup (once, by a person with the Cloudflare and GitHub accounts)

As of January 1, 2027, **steps 1 to 6 are done** for `alex-hughes.com`, and the
values from steps 4 and 6 are in `wrangler.toml` and `data/site.json`. Still to
do: step 7, because the one test report so far
([#84](https://github.com/Ahuge/RecCenterActivities/issues/84), December 30) was
sent before the `tori-hold` label and tested no suggestion; and check that the
Turnstile widget lists `vancouverrec.ca` before the site moves there. The Worker
is `vancouverrec-report`, at
`https://vancouverrec-report.ahughesalex.workers.dev`.

1. In Cloudflare, add a **Turnstile** widget (Managed mode) for the site's
   hostnames, `alex-hughes.com` and `vancouverrec.ca`. Note its site key and secret key.
2. In GitHub, create the label:
   `gh label create report --description "Sent with the Report a mistake form"`,
   and the same for `suggestion` if it is missing. Then create the hold label:
   `gh label create tori-hold --description "Tori ignores this issue until the label is removed"`.
3. Create the token the Worker files issues with. Issues are opened in the token
   owner's name, so use an account that is **not on the allowed list of any Tori
   trigger**. That account needs push access (the Write role) to this
   repository: without it GitHub silently drops the labels, and the Worker then
   closes every issue and the forms fail. GitHub's fine-grained tokens do not
   work for a collaborator on another user's repository, so for a separate
   account create a **classic token** with only the `public_repo` scope, and add
   the account to no other repository. That token can also push code to this
   repository, so keep it only in the Worker's secret. (A fine-grained token of the repository
   owner, for this repository only with **Issues: Read and write**, also works,
   but files the issues in the owner's name.) Note when the token expires: the
   forms fail after that.
4. In this directory, run `npx wrangler kv namespace create REPORT_CONTACTS`
   and put the printed id in `wrangler.toml`.
5. Run `npx wrangler secret put GITHUB_TOKEN`, then
   `npx wrangler secret put TURNSTILE_SECRET`, then `npx wrangler deploy`.
6. In `data/site.json`, set `report.endpoint` to the Worker's `https://` address
   and `report.turnstileSiteKey` to the site key (the site key is public). Merge
   after the Worker is deployed, so the form works as soon as it shows, and wait
   for the daily build or run that workflow by hand.
7. Send a test report with a made-up contact. Check that the issue has the
   `report` and `tori-hold` labels and no contact details, then close it.
   Do the same with "Suggest an activity or source", whose issue is labelled
   `suggestion` and `tori-hold`.

The Worker accepts only the origins in `ALLOWED_ORIGINS`. Add the new one there,
and to the Turnstile widget, if the site moves.

## The event counter

`count.mjs` adds the page's event names to daily totals in KV. It reads no IP
address or user agent and stores nothing about a sender. What is counted is in
the main README, under "Event counts". It is off until a person does this:

1. Put the id of the `ANALYTICS` KV namespace in the commented block of
   `wrangler.toml` and uncomment it (`npx wrangler kv namespace list` shows it;
   `npx wrangler kv namespace create ANALYTICS` makes one if there is none).
   Its keys here start with `vancouverrec:`.
2. Choose a long random key for reading the totals:
   `npx wrangler secret put COUNTS_KEY`.
3. `npx wrangler deploy`.
4. In `data/site.json`, set `usageCounter` to the Worker's address followed by
   `/count`. Merge after the deploy, then let the site build.
5. On the live site, pick a filter, save an activity and switch to another
   browser tab. Then read the last 30 days:
   `curl -H "Authorization: Bearer $COUNTS_KEY" https://vancouverrec-report.ahughesalex.workers.dev/counts`

The free plan allows 1,000 KV writes a day for the account, shared with the
report form. The counter stops recording once the day's total says 500, but that
is not a hard limit: sends arriving at once read the same total and each writes.
A burst or a flood can use up the account's writes, and until they reset the
report form fails when it has something to keep (contact details, or text it
removed).

## The tori-hold label

The text in these issues is a stranger's. Tori can start an agent run on a new
issue, so `tori-hold` tells it to ignore the issue
([the Tori side](https://github.com/Ahuge/Tori/issues/1686); until that ships the
label has no effect). **Removing the label lets an agent work on the text**: read
the issue first, and remove it only if you want that.

If GitHub's answer for a new issue does not list `tori-hold`, the Worker closes
the issue and the form shows that sending failed. The closed issue stays public,
and its contact details are kept as below. If closing fails too, the issue stays
open: the Worker's log (`npx wrangler tail`) names it. Check the token's account
(step 3).

## Contact details and privacy

The issue is public. The sender's contact is kept in the `REPORT_CONTACTS`
KV namespace for 90 days, under the reference shown in the issue:

```sh
npx wrangler kv key get <reference> --binding REPORT_CONTACTS --remote
```

Email addresses and phone numbers typed into the other fields are replaced with
`[removed]`; the original text is then kept under the same reference, in case a
venue's own number was the correction. Names and other details cannot be
recognised, and the form says the report is public. Edit or delete an issue that
holds something personal (deleting also removes its edit history).

## Spam

A hidden honeypot field and Turnstile, checked by the Worker. If spam still gets
through, add a rate-limiting rule for the Worker in Cloudflare.
