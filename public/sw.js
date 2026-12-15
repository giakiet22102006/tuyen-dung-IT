// public/sw.js
// Lightweight PWA Service Worker for VN.ITJobs.
// Design invariant: NEVER cache dynamic SSR HTML, auth sessions, or API JSON
// (SSR pages embed per-request CSRF tokens and user-specific state).
// Only precaches the offline fallback shell so installability & offline UX work safely.

const CACHE_NAME = "vnitjobs-shell-v3";
const OFFLINE_URL = "/offline.html";
const PRECACHE_URLS = [
  OFFLINE_URL,
  "/assets/images/pwa-icon-192.png?v=20261215",
  "/assets/images/favicon.svg?v=20261215",
  "/assets/images/logo.svg?v=20261215",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("vnitjobs-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

async function handleNavigationFetch(request) {
  try {
    return await fetch(request);
  } catch (_err) {
    const cachedOffline = await caches.match(OFFLINE_URL);
    if (cachedOffline) {
      return cachedOffline;
    }
    return new Response("Offline", {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Serve cached offline fallback assets if requested directly while offline
  if (PRECACHE_URLS.includes(url.pathname + url.search) || url.pathname === OFFLINE_URL) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request))
    );
    return;
  }

  // Network-only with graceful offline fallback for page navigations
  if (request.mode === "navigate") {
    event.respondWith(handleNavigationFetch(request));
  }
});
