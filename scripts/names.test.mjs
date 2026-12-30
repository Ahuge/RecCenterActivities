// The site started as one family's page. Their children's names must not come
// back, through a hand edit or a string a parser generates into data/.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
// Split so this file does not match itself.
const banned = new RegExp([['Jas', 'per'], ['Gem', 'ma']].map((parts) => parts.join('')).join('|'), 'i');

test('no tracked file holds a child’s name', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  assert.ok(files.includes('data/events.json'), 'git listed the tracked files');
  const hits = files.flatMap((file) => {
    // A tracked file deleted but not yet committed has nothing to leak.
    let text;
    try { text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'); } catch (err) { if (err.code === 'ENOENT') return []; throw err; }
    return [file, ...text.split('\n')].flatMap((line, i) => (banned.test(line) ? [i ? `${file}:${i}` : `${file} (file name)`] : []));
  });
  assert.deepEqual(hits, []);
});
