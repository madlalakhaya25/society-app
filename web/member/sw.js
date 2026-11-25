// Keeps the app opening when the phone is offline or on poor data. Always asks the network first,
// so a new version of the site shows at once; the saved copy is only used when the network fails.
const V = 'v1';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'backend.js', 'config.js', 'i18n.js', 'logo.jpg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return; // the server is never cached
  e.respondWith(fetch(r).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(V).then((c) => c.put(r, copy)); }
    return res;
  }).catch(() => caches.match(r).then((m) => m || caches.match('index.html'))));
});
