// "Suggest an activity or source": the no-account form, and the GitHub issue form
// kept as the second way in.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the page links to the suggestion form, which labels the issue and asks what, where, link and who', () => {
  const [, href] = read('site/index.html').match(/id="suggestLink" href="([^"]+)"/);
  const url = new URL(href);
  assert.equal(url.origin + url.pathname, 'https://github.com/Ahuge/RecCenterActivities/issues/new');
  const file = `.github/ISSUE_TEMPLATE/${url.searchParams.get('template')}`;
  assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
  const form = read(file);
  assert.match(form, /^labels: \["suggestion"\]$/m);
  for (const id of ['what', 'where', 'link', 'who']) assert.match(form, new RegExp(`^ {4}id: ${id}$`, 'm'), id);
  assert.match(form, /This suggestion is public/);
});

test('the no-account form labels every field, names no "what" and offers the GitHub form\'s audiences', () => {
  const html = read('site/index.html');
  const [dialog] = html.match(/<dialog id="suggestDialog"[\s\S]*?<\/dialog>/);
  for (const id of ['suggestWhat', 'suggestWhere', 'suggestUrl', 'suggestContact']) {
    assert.match(dialog, new RegExp(`for="${id}"`), id);
    assert.match(dialog, new RegExp(`id="${id}"`), id);
  }
  assert.match(dialog, /aria-labelledby="suggestHeading"/);
  assert.match(dialog, /<fieldset>\s*<legend/);
  assert.match(dialog, /id="suggestGithub" href="[^"]+template=suggestion\.yml"/);
  assert.doesNotMatch(dialog, /@|mailto:|name="what"/);
  const offered = [...dialog.matchAll(/name="who" value="([^"]+)"/g)].map((m) => m[1]);
  const [, options] = read('.github/ISSUE_TEMPLATE/suggestion.yml').match(/options:\n((?: +- .+\n)+)/);
  assert.deepEqual(offered, options.trim().split('\n').map((line) => line.trim().slice(2)));
  const [, audiences] = read('worker/report.mjs').match(/const AUDIENCES = \[(.+)\];/);
  assert.deepEqual(offered, [...audiences.matchAll(/'([^']+)'/g)].map((m) => m[1]));
});
