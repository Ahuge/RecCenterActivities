// A source whose date parser reads nothing is flagged to visitors (issue #28).
// Run: node --test scripts/no-dates.test.mjs  (or: npm test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshness, nextSourceRecord } from './freshness.mjs';
import { stripHtml } from './parsers.mjs';
import { runParser } from './scrape.mjs';

const TODAY = '2026-12-29';
// The <main> element of the live Thrive calendar page on 2026-12-29: the
// calendar plugin's shortcode is printed as text and no events are listed.
const thriveHtml = readFileSync(new URL('./fixtures/thrive-calendar-2026-12-29.html', import.meta.url), 'utf8');

async function record(parser, html, prev) {
  const check = { id: 's', status: 'ok' };
  await runParser(parser, check, stripHtml(html), html);
  return nextSourceRecord(prev, check, TODAY);
}

test('the real Thrive page with no calendar flags every activity from that source', async () => {
  const rec = await record('thrive', thriveHtml, { lastVerified: '2026-12-28' });
  assert.equal(rec.noDates, true);
  assert.equal(rec.lastVerified, '2026-12-28');
  for (const auto of [true, false]) {
    const f = freshness({ sourceId: 's', auto, dateStr: TODAY }, { s: rec }, TODAY);
    assert.equal(f.state, 'unconfirmed');
    assert.equal(f.warn, true);
  }
});

test('the flag clears once the Thrive calendar lists dates again', async () => {
  const rec = await record('thrive', 'Events for December 30th No Events', { noDates: true });
  assert.equal(rec.noDates, undefined);
  assert.equal(rec.lastVerified, TODAY);
});

test('every date parser that reads nothing, or throws, flags its source', async () => {
  for (const parser of ['capilano', 'nvcl', 'harry-jerome-swims', 'parkgate-seniors', 'capilano-seniors']) {
    assert.equal((await record(parser, '<p>nothing here</p>')).noDates, true, parser);
  }
  const check = { id: 's', status: 'ok' };
  await runParser('harry-jerome-swims', check, '', null);
  assert.ok(check.parserError);
  assert.equal(check.noDates, true);
});

test('watch-only parsers, which never read dates, do not flag their source', async () => {
  assert.equal((await record('nsnh', '<p>nothing here</p>')).noDates, undefined);
});
