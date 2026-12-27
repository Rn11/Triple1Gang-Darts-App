// Netz zuerst, damit Updates ankommen. Ohne Netz läuft die zuletzt geladene Version.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open('app').then((c) => c.addAll(['./', './manifest.webmanifest', './icon.svg', './icon-512.png'])));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((r) => {
        if (r.ok) {
          const copy = r.clone();
          caches.open('app').then((c) => c.put(e.request, copy));
        }
        return r;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? caches.match('./'))),
  );
});
