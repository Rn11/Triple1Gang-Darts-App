// Netz zuerst, damit Updates ankommen. Ohne oder mit sehr langsamem Netz läuft die zuletzt geladene Version.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open('app').then((c) => c.addAll(['./', './manifest.webmanifest', './icon.svg', './icon-512.png', './apple-touch-icon.png'])));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const saved = () => caches.match(e.request, { ignoreSearch: true }).then((r) => r || (e.request.mode === 'navigate' ? caches.match('./') : undefined));
  const net = fetch(e.request).then((r) => {
    if (!r.ok) return r;
    const copy = r.clone();
    return caches.open('app').then((c) => c.put(e.request, copy)).then(() => r, () => r);
  });
  // Lädt im Hintergrund zu Ende, der nächste Start hat dann die neue Version
  e.waitUntil(net.catch(() => undefined));
  const late = new Promise((ok) => setTimeout(ok, 4000)).then(saved).then((r) => r || net);
  e.respondWith(Promise.race([net, late]).catch(() => saved().then((r) => r || Response.error())));
});
