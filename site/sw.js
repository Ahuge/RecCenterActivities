// Service worker for the PWA.
// The page itself is one self-contained file, so offline support is a small
// cache: the page, manifest and icons are cached on install, and the page is
// re-fetched in the background on each visit so daily scrape updates still
// land. Bump CACHE when the cached files change shape.
// The build puts MOVED_TO (the site's own domain) and scripts/follow.mjs in
// front of this file.
const CACHE = 'vancouverrec-v1';
const PRECACHE = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png', './moved.html'];

// Once Pages serves the site from its own domain, this address redirects there
// without running any page, so what is saved here would stay behind. Send the
// visitor through the page that carries it, but only when the domain is seen to
// serve this site.
async function movedPage() {
  if (new URL(MOVED_TO.url).origin === self.location.origin) return null;
  try {
    const response = await fetch(`${MOVED_TO.url}manifest.webmanifest`, { cache: 'no-store' });
    if ((await response.json()).name !== MOVED_TO.name) return null;
  } catch (_e) {
    return null;
  }
  return (await caches.open(CACHE)).match('./moved.html');
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE.map((path) => new Request(path, { cache: 'reload' })))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    // The worker's periodic check and the caches from the site's earlier name
    // move first. Other pages on this address share the cache storage: delete
    // only our own.
    moveFollowing(caches, self.registration.periodicSync)
      .then(() => caches.keys())
      .then((keys) => Promise.all(keys
        .filter((k) => k !== CACHE && k !== FOLLOW_CACHE && (k.startsWith('vancouverrec-') || k === 'gym-times-v1'))
        .map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Navigations and the page itself: network first, so the daily scrape
  // updates show up, with the cached copy as the offline fallback.
  const isPage = request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('index.html');
  if (isPage) {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          // A navigation's redirect arrives unfollowed, its target hidden.
          if (response.type === 'opaqueredirect') return (await movedPage()) ?? response;
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true })),
    );
    return;
  }

  // Everything else served from this origin (manifest, icons): cache first.
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
          return response;
        }),
    ),
  );
});

// Followed activities (scripts/follow.mjs). Only an installed app whose visitor
// turned notifications on registers this, and the browser decides how often.
const followStore = {
  read: async (name) => (await (await caches.open(FOLLOW_CACHE)).match(`${name}.json`))?.json() ?? null,
  write: async (name, value) => (await caches.open(FOLLOW_CACHE)).put(`${name}.json`, new Response(JSON.stringify(value))),
};

self.addEventListener('periodicsync', (event) => {
  if (event.tag !== FOLLOW_CACHE) return;
  const now = new Date();
  event.waitUntil(backgroundCheck({
    store: followStore,
    fetchSchedule: async () => {
      const response = await fetch('./schedule.json', { cache: 'no-store' });
      return response.ok ? response.json() : null;
    },
    send: ({ title, body, tag }) => self.registration.showNotification(title, { body, tag, icon: 'icon-192.png' }),
    today: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window' });
    if (open.length) return open[0].focus();
    return self.clients.openWindow('./#following');
  })());
});
