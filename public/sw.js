// aidPAL service worker: installability, offline fallback, and Web Push display.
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

// Web Push (FEAT-011): shows the notification sent by POST /api/notifications/dispatch.
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      data: { url: data.url },
    })
  );
});

// Opens the notification link, or focuses the window that already shows it.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url;
  if (!url) return;
  const target = new URL(url, self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const open = clients.find((client) => client.url === target);
      if (open) return open.focus();
      return self.clients.openWindow(target);
    })
  );
});
