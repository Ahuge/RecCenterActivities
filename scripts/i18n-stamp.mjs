// Record which English each translation was made from
// (site/i18n/source-hashes.json). Run after updating fa.json and zh.json to
// match an English change: node scripts/i18n-stamp.mjs
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fillNames } from './site-names.mjs';

const dir = new URL('../site/i18n/', import.meta.url);
// Names from data/site.json are filled in first, so renaming the site or an area
// marks the translations that name it as stale.
const site = JSON.parse(readFileSync(new URL('../data/site.json', import.meta.url), 'utf8'));
const { _meta, ...en } = fillNames(JSON.parse(readFileSync(new URL('en.json', dir), 'utf8')), site);
const hashes = Object.fromEntries(Object.entries(en).map(([key, value]) => [key, createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 8)]));
writeFileSync(new URL('source-hashes.json', dir), `${JSON.stringify(hashes, null, 2)}\n`);
