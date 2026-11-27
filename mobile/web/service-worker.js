const CACHE_NAME = "yk-photo-resize-v6";
const APP_SHELL = [
  "/",
  "/index.html",
  "/styles.css",
  "/app.js",
  "/site.webmanifest",
  "/robots.txt",
  "/sitemap.xml",
  "/assets/hero-glass-workspace.svg",
  "/assets/pwa-icon-192.png",
  "/assets/pwa-icon-512.png",
  "/about-us",
  "/privacy-policy",
  "/bulk-photos-resize-yk",
  "/bulk-image-resize-free",
  "/resize-images-without-losing-quality",
  "/compress-images-fast-online"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

// API responses must never live in the service worker cache.
function isApiRequest(url) {
  return url.pathname === "/api" || url.pathname.startsWith("/api/");
}

// Removes any API responses written to the cache by an older service worker version.
async function purgeCachedApiResponses() {
  const cacheNames = await caches.keys();
  await Promise.all(
    cacheNames.map(async (cacheName) => {
      const cache = await caches.open(cacheName);
      const requests = await cache.keys();
      await Promise.all(
        requests.map((request) => (isApiRequest(new URL(request.url)) ? cache.delete(request) : Promise.resolve()))
      );
    })
  );
}

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return Promise.resolve();
        })
      )
    ).then(purgeCachedApiResponses).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);

  // NETWORK-ONLY: never intercept, never cache, never serve API traffic from the
  // cache. Authenticated responses (/api/auth/me, /api/admin/users, ...) must always
  // come straight from the backend for the currently signed-in session.
  if (isApiRequest(url)) {
    return;
  }

  if (event.request.method !== "GET") {
    return;
  }

  const requestUrl = url;
  if (requestUrl.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        return cachedResponse;
      }

      return fetch(event.request)
        .then((networkResponse) => {
          if (
            !networkResponse ||
            networkResponse.status !== 200 ||
            networkResponse.type !== "basic" ||
            isApiRequest(url)
          ) {
            return networkResponse;
          }

          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache);
          });

          return networkResponse;
        })
        .catch(() => caches.match("/index.html"));
    })
  );
});
