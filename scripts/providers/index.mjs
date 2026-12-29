// Every provider, in the order of the page's source filter. To add one, write
// a module here and list it; see "Adding a provider or area" in README.md.
import capilano from './capilano.mjs';
import libraries from './libraries.mjs';
import nsnh from './nsnh.mjs';
import nvrc from './nvrc.mjs';
import other from './other.mjs';
import parkgate from './parkgate.mjs';
import sd44 from './sd44.mjs';
import seniors from './seniors.mjs';
import thrive from './thrive.mjs';

export const PROVIDERS = [nvrc, sd44, thrive, parkgate, libraries, nsnh, capilano, seniors, other];

// What the page needs to know about each provider (those with a filter chip).
export function providerFilters(providers) {
  return providers.filter((p) => p.label).map(({ id, label, chip, hint }) => ({ id, label, chip: chip ?? label, hint }));
}

export function sourceChipsHtml(providers, esc) {
  return providerFilters(providers)
    .map((p) => `<button type="button" class="chip" data-source-filter="${esc(p.id)}" aria-pressed="false">${esc(p.chip)}</button>`)
    .join('\n        ');
}
