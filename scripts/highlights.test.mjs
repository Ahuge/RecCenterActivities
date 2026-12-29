import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const highlights = JSON.parse(readFileSync(new URL('../data/highlights.json', import.meta.url), 'utf8'));

// The page escapes titles when it renders them (blurb and body are HTML), so an
// entity written in a title shows up literally.
test('highlight titles are plain text, without HTML entities', () => {
  const items = [...highlights.holidays, ...highlights.signups, highlights.notice].filter(Boolean);
  const encoded = items.map((i) => i.title).filter((t) => /&(#\d+|#x[\da-f]+|[a-z]+);/i.test(t));
  assert.deepEqual(encoded, []);
});
