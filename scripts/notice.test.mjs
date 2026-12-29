import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JOIN_PARSERS } from './join-parsers.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const html = read('site/index.html');
const terms = read('docs/source-terms.md');
const sources = JSON.parse(read('data/sources.json'));

test('the page says it is not affiliated and links to each official site', () => {
  const notice = html.match(/<aside[^>]*id="notOfficial"[\s\S]*?<\/aside>/)?.[0];
  assert.ok(notice, 'site/index.html has no #notOfficial notice');
  assert.match(notice, /data-i18n="notice.body"/);
  assert.match(JSON.parse(read('site/i18n/en.json'))['notice.body'], /not affiliated with[^.]*NVRC/i);
  // The kid and source filters must never hide it.
  assert.doesNotMatch(notice, /data-(kids|source)=/);
  for (const host of ['nvrc.ca', 'sd44.ca', 'familyservices.bc.ca', 'parkgatesociety.ca', 'nvdpl.ca', 'nvcl.ca', 'westvanlibrary.ca', 'nsnh.bc.ca', 'capservices.ca', 'unitedstrangerscoffee.com', 'silverharbourcentre.com']) {
    assert.match(notice, new RegExp(`href="https://(www\\.)?${host.replaceAll('.', '\\.')}[/"]`), `no official link for ${host}`);
  }
});

test('every host the scraper fetches has a terms record', () => {
  const urls = [
    ...sources.pages.map((p) => p.url),
    ...sources.nvrc.map((n) => n.scoutUrl ?? 'https://nvrc.perfectmind.com/'),
    // The join refresh reads these too.
    ...Object.entries(JSON.parse(read('data/join.json')).offers).filter(([id]) => id in JOIN_PARSERS).map(([, o]) => o.read ?? o.source),
  ];
  for (const host of new Set(urls.map((u) => new URL(u).hostname.replace(/^www\./, '')))) {
    assert.ok(terms.includes(`### ${host}\n`), `docs/source-terms.md has no "### ${host}" section`);
  }
});
