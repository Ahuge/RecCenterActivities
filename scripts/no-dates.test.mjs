// A source whose date parser reads nothing is flagged to visitors (issue #28).
// Run: node --test scripts/no-dates.test.mjs  (or: npm test)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshness, nextSourceRecord } from './freshness.mjs';
import { PROVIDERS } from './providers/index.mjs';
import { runProviders } from './providers/runtime.mjs';

const TODAY = '2026-12-29';
// The <main> element of the live Thrive calendar page on 2026-12-29: the
// calendar plugin's shortcode is printed as text and no events are listed.
const thriveHtml = readFileSync(new URL('./fixtures/thrive-calendar-2026-12-29.html', import.meta.url), 'utf8');

const { rules } = JSON.parse(readFileSync(new URL('../data/standing-rules.json', import.meta.url), 'utf8'));
const OWNER = { thrive: 'thrive', capilano: 'capilano', nvcl: 'libraries', 'nvcl-programs': 'libraries', nsnh: 'nsnh', 'nvrc-swims': 'nvrc', 'nvrc-aquafit': 'nvrc', 'parkgate-seniors': 'seniors', 'capilano-seniors': 'seniors' };

// One source, read by its real provider from a canned response.
async function run(parser, html, standingRules = rules) {
  const provider = PROVIDERS.find((p) => p.id === OWNER[parser]);
  const { checks } = await runProviders([provider], {
    sources: { pages: [{ id: 's', provider: provider.id, parser, name: parser, url: 'https://source.example/' }] },
    events: { sessions: [], swimSessions: [], specialEvents: [] },
    camps: { registration: null, camps: [], teen: [] },
    exceptions: {},
    standingRules,
    venues: [],
    today: new Date(`${TODAY}T12:00:00`),
    todayStr: TODAY,
    previousChecks: {},
    fetch: async () => ({ text: html, buffer: Buffer.from(html), contentType: 'text/html' }),
  });
  return checks.find((c) => c.id === 's');
}

const record = async (parser, html, prev) => nextSourceRecord(prev, await run(parser, html), TODAY);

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
  for (const parser of ['capilano', 'nvcl', 'nvrc-swims', 'nvrc-aquafit', 'parkgate-seniors', 'capilano-seniors']) {
    assert.equal((await record(parser, '<p>nothing here</p>')).noDates, true, parser);
  }
  // With no standing rules to compare against, the Thrive parser throws.
  const check = await run('thrive', 'Events for December 30th No Events', []);
  assert.ok(check.parserError);
  assert.equal(check.noDates, true);
});

test('watch-only parsers, which never read dates, do not flag their source', async () => {
  assert.equal((await record('nsnh', '<p>nothing here</p>')).noDates, undefined);
});
