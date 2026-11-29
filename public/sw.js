// aidPAL service worker: installability + offline fallback ONLY.
//
// Deliberately minimal to avoid serving stale builds or stale data:
// - Only top-level page navigations are intercepted. Everything else
//   (JS/CSS chunks, images, Supabase API calls, auth) goes straight to the
//   network, untouched.
// - Navigations are network-first. The offline page is served only when the
//   network request fails, so a fresh deploy is always what users get online.
// - The single cached asset is /offline.html; old caches are removed on
//   activate.

const CACHE = "aidpal-offline-v1";
const OFFLINE_URL = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.add(OFFLINE_URL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.mode !== "navigate") return;
  event.respondWith(
    fetch(req).catch(() =>
      caches.match(OFFLINE_URL).then(
        (res) => res || Response.error()
      )
    )
  );
});
