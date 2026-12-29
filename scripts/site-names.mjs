// The site and area names live in data/site.json. The English catalogue names
// them with tokens, filled in here; the other languages hold their own
// translated wording, which the translation stamps tie to the filled English.
export function siteNames(site) {
  const escapeText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return {
    __SITE_NAME__: site.name,
    __SITE_HEADING__: escapeText(site.name).replace(escapeText(site.nameAccent), (accent) => `<em>${accent}</em>`),
    __SHORT_NAME__: site.shortName,
    __WIDGET_NAME__: site.widgetName,
    __AREA_NAME__: site.areas.find((a) => a.id === site.homeArea).name,
  };
}

/* A catalogue (or any JSON value) with every token replaced. */
export function fillNames(value, site) {
  const names = Object.entries(siteNames(site));
  return JSON.parse(JSON.stringify(value), (_key, v) => (typeof v === 'string'
    ? names.reduce((out, [token, name]) => out.replaceAll(token, () => name), v)
    : v));
}
