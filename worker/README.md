# Report a mistake and Suggest: the endpoint

`report.mjs` is a Cloudflare Worker. The page's two forms post to it, and it opens
a public GitHub issue, so the sender needs no account: "Report a mistake" makes
one labelled `report`, and "Suggest an activity or source" (`"kind": "suggestion"`)
one labelled `suggestion`. The forms stay hidden until the two values in step 6
are set.

## After a change to this directory

Run `npx wrangler deploy` here. Merging does not deploy the Worker. Until a
Worker that knows suggestions is deployed, sending that form fails and the page
points to GitHub.

## Setup (once, by a person with the Cloudflare and GitHub accounts)

As of December 30, 2026, **steps 1, 2 and 4 are done**, and their values (with
step 6's) are in `wrangler.toml` and `data/site.json`. The operator still has to
do step 3, step 5 and the test in step 7, and to check that the Turnstile
widget lists `vancouverrec.ca` before the site moves there. The Worker is `vancouverrec-report`, at
`https://vancouverrec-report.ahughesalex.workers.dev`.

1. In Cloudflare, add a **Turnstile** widget (Managed mode) for the site's
   hostnames, `alex-hughes.com` and `vancouverrec.ca`. Note its site key and secret key.
2. In GitHub, create the label:
   `gh label create report --description "Sent with the Report a mistake form"`,
   and the same for `suggestion` if it is missing.
3. Create a **fine-grained personal access token** for this repository only,
   with **Issues: Read and write** and nothing else. Note when it expires: the
   form fails after that. Issues are opened in the token owner's name.
4. In this directory, run `npx wrangler kv namespace create REPORT_CONTACTS`
   and put the printed id in `wrangler.toml`.
5. Run `npx wrangler secret put GITHUB_TOKEN`, then
   `npx wrangler secret put TURNSTILE_SECRET`, then `npx wrangler deploy`.
6. In `data/site.json`, set `report.endpoint` to the Worker's `https://` address
   and `report.turnstileSiteKey` to the site key (the site key is public). Merge
   after the Worker is deployed, so the form works as soon as it shows, and wait
   for the daily build or run that workflow by hand.
7. Send a test report with a made-up contact. Check that the issue has the
   `report` label and no contact details, then close it.

The Worker accepts only the origins in `ALLOWED_ORIGINS`. Add the new one there,
and to the Turnstile widget, if the site moves.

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
