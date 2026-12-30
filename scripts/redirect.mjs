// The files left at the site's old address, which send visitors, bookmarks and
// installed apps to the new one. Pure: the build writes them to dist-redirect/.

const attr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// Replaces the old app's worker. The page is kept so an installed app opened
// offline still moves on to the new address, which has its own offline copy.
const worker = `const CACHE = 'ppgt-redirect-v1';
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.add(new Request('./', { cache: 'reload' }))));
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.delete('gym-times-v1'));
  self.clients.claim();
});
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => caches.match('./')));
});
`;

/* `moveSource` is scripts/move.mjs without its exports. The manifest keeps the
   old id, scope and start page, so an installed app stays the same app. */
export function redirectFiles(site, manifest, moveSource) {
  const { url, oldUrl } = site;
  const oldPath = new URL(oldUrl).pathname;
  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${attr(site.name)} has moved</title>
<link rel="canonical" href="${attr(url)}">
<link rel="manifest" href="${attr(oldPath)}manifest.webmanifest">
<noscript><meta http-equiv="refresh" content="0; url=${attr(url)}"></noscript>
<script>
${moveSource}
if ('serviceWorker' in navigator) navigator.serviceWorker.register(${JSON.stringify(`${oldPath}sw.js`)}).catch(() => {});
let storage = null;
try { storage = localStorage; } catch (_e) {}
location.replace(forwardAddress(${JSON.stringify(url).replace(/</g, '\\u003c')}, location, storage));
</script>
</head>
<body>
<p>${attr(site.name)} has moved to <a href="${attr(url)}">${attr(url)}</a>.</p>
</body>
</html>
`;
  return {
    'index.html': page,
    // Any other address under the old path.
    '404.html': page,
    'sw.js': worker,
    'manifest.webmanifest': JSON.stringify({ ...manifest, id: oldPath, scope: oldPath, start_url: oldPath }),
    // Pages serves the files as they are.
    '.nojekyll': '',
  };
}
