/*
 * Service worker (08 §1, 11 §3): Web Push, notification clicks and an offline fallback.
 * Hand-written on purpose (no build step): keep it small and plain ES2020.
 *
 * Caching:
 * - `/_next/static/*` files with a content hash in the name, and `/icons/*`: cache first (they never
 *   change). Anything else under `/_next/` (dev chunks keep their names) goes to the network.
 * - Page navigations: network first. Driver pages (`/delivery`, `/en/delivery`) are kept after each
 *   visit so the app shell opens offline; any other page falls back to the offline page.
 * - API calls (another origin) and everything else are not touched.
 *
 * Bump VERSION to drop old caches.
 */
const VERSION = 'v2';
const STATIC_CACHE = `rdk-static-${VERSION}`;
const PAGE_CACHE = `rdk-pages-${VERSION}`;
const OFFLINE_PAGES = ['/offline', '/en/offline'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(PAGE_CACHE)
      .then((cache) => cache.addAll(OFFLINE_PAGES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('rdk-') && k !== STATIC_CACHE && k !== PAGE_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isDriverPage = (path) => /^\/(en\/)?delivery(\/|$)/.test(path);

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Production file names carry a content hash (`chunks/0f3a…9c.css`, `media/logo.4b2e…1d.png`);
  // dev chunks (`…_._.css`) keep their names between edits, so they always go to the network.
  const name = url.pathname.split('/').pop() || '';
  const fingerprinted = !name.includes('._.') && (/^[0-9a-f]{12,}\.(?:js|css)$/i.test(name) || /[.-][0-9a-f]{8,}\.[a-z0-9]+$/i.test(name));
  if ((url.pathname.startsWith('/_next/static/') && fingerprinted) || url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(request);
        if (hit) return hit;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      }),
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok && isDriverPage(url.pathname)) {
            const cache = await caches.open(PAGE_CACHE);
            cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(PAGE_CACHE);
          const cached = await cache.match(request);
          if (cached) return cached;
          return (await cache.match(url.pathname.startsWith('/en/') || url.pathname === '/en' ? '/en/offline' : '/offline')) || Response.error();
        }
      })(),
    );
  }
});

/* ---- Web Push (F18 §8): `{ title, body, url?, tag? }`, never personal details. ---- */

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Restaurant';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      tag: data.tag,
      renotify: Boolean(data.tag),
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-192.png',
      vibrate: [200, 100, 200],
      data: { url: data.url || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let target = self.location.origin + '/';
  try {
    const url = new URL(event.notification.data?.url || '/', self.location.origin);
    if (url.origin === self.location.origin && !url.username && !url.password && /^https?:$/.test(url.protocol)) target = url.href;
  } catch {
    /* Malformed links open the home page. */
  }
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const same = windows.find((w) => w.url === target);
      if (same) return same.focus();
      const any = windows.find((w) => new URL(w.url).origin === self.location.origin);
      if (any && 'navigate' in any) {
        await any.focus();
        return any.navigate(target);
      }
      return self.clients.openWindow(target);
    })(),
  );
});

/* The page sends this after a sign-out, so cached driver pages don't outlive the session. */
self.addEventListener('message', (event) => {
  if (event.data === 'clear-pages') {
    event.waitUntil(
      caches
        .delete(PAGE_CACHE)
        .then(() => caches.open(PAGE_CACHE))
        .then((cache) => cache.addAll(OFFLINE_PAGES)),
    );
  }
});
