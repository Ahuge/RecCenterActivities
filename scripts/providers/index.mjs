// Every provider, in the order of the page's source filter. To add one, write
// a module here and list it; see "Adding a provider or area" in README.md.
import capilano from './capilano.mjs';
import community from './community.mjs';
import libraries from './libraries.mjs';
import nsnh from './nsnh.mjs';
import nvrc from './nvrc.mjs';
import other from './other.mjs';
import parkgate from './parkgate.mjs';
import sd44 from './sd44.mjs';
import seniors from './seniors.mjs';
import thrive from './thrive.mjs';

export const PROVIDERS = [nvrc, sd44, thrive, parkgate, libraries, nsnh, capilano, seniors, community, other];

// A provider gets a source filter chip with `filter: true` or a `label`. Its
// wording is source.<id> and hint.<id> in site/i18n (source.<id>Chip when the
// chip says more than the name). A provider not in the catalogues yet brings
// `label`, `chip` and `hint` in English, and every language shows those.
export function providerFilters(providers) {
  return providers.filter((p) => p.filter || p.label);
}

/* The English catalogue with the providers' own wording filled in where it has none. */
export function providerStrings(providers, english) {
  const out = { ...english };
  for (const p of providerFilters(providers)) {
    out[`source.${p.id}`] ??= p.label;
    out[`hint.${p.id}`] ??= p.hint ?? out[`source.${p.id}`];
    if (p.chip) out[`source.${p.id}Chip`] ??= p.chip;
  }
  return out;
}

export function sourceChipsHtml(providers, english) {
  return providerFilters(providers)
    .map(({ id }) => {
      const key = english[`source.${id}Chip`] ? `source.${id}Chip` : `source.${id}`;
      return `<button type="button" class="chip" data-source-filter="${id}" aria-pressed="false" data-i18n="${key}"></button>`;
    })
    .join('\n        ');
}
