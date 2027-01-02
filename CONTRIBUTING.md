# Contributing

Thanks for helping keep VancouverRec accurate and useful.

## Report a problem or suggest a source

No code or GitHub account is needed: use the site's **Report a mistake** form to flag wrong times or closures, or **Suggest an activity or source** to recommend a program or provider (both open a public GitHub issue while keeping contact details private). You can also open an issue directly on GitHub.

## Run the site locally

Requires Node.js 20+ (no runtime dependencies; run `npm ci` only for `npm run lint`):

```sh
npm run build                      # build dist/index.html (and root index.html)
node scripts/scrape.mjs --dry-run  # check scraper changes without writing files
npm run scrape                     # fetch sources and update data/*.json
```

Open `dist/index.html` or `index.html` in a browser to preview.

## Tests and data validation

Run `npm run validate` (data validation) before opening a pull request.

```sh
npm test          # unit and parser tests (node --test scripts/*.test.mjs)
npm run validate  # validate data/*.json integrity and 2-space formatting
npm run lint      # Biome lint for scripts/, worker/, and site/app.js
```

## Scrapers and adding a new source

`scripts/scrape.mjs` runs the daily scrape across provider modules in `scripts/providers/` (registered in `scripts/providers/index.mjs`; `ctx` interface and `DATE_PARSERS` in `scripts/providers/runtime.mjs`). Pure parsers live in `scripts/parsers.mjs` and topic modules in `scripts/`, with fetch and `robots.txt` helpers in `scripts/lib/`.

To add a new source (see `README.md`, "Adding a provider or area", for full details):
1. Add `scripts/providers/<id>.mjs` whose default export is an object with `id` and `check(ctx)` (or extend an existing provider), list it in `scripts/providers/index.mjs`, and add any date parser to `DATE_PARSERS` in `scripts/providers/runtime.mjs`.
2. Add its pages to `data/sources.json`, venues to `data/venues.json` (new areas to `data/site.json`), weekly schedules to `data/standing-rules.json`, pricing/booking to `data/join.json` (parser in `scripts/join-parsers.mjs`), and host terms to `docs/source-terms.md`.
3. Add tests in `scripts/*.test.mjs` and run `npm test`, `npm run validate`, and `npm run build`.
