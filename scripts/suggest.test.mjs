// The "Suggest an activity or source" link and the GitHub issue form it opens.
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
