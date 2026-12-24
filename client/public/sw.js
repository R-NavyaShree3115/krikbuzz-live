/* Krikbuzz Live service worker: offline scorecard + wicket push. */
const SHELL = 'krik-shell-v3';
const DATA = 'krik-data-v1';

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(SHELL);
    await c.addAll(['/', '/manifest.webmanifest', '/icon.svg']);
    // also save the hashed JS/CSS, so the app opens offline after the very first visit
    const html = await (await c.match('/')).text();
    await c.addAll([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => ![SHELL, DATA].includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname === '/ws') return;

  // Match data: network first, fall back to the last saved copy (offline scorecard).
  if (url.pathname === '/api/matches' || /^\/api\/matches\/[^/]+(\/balls)?$/.test(url.pathname)) {
    e.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) (await caches.open(DATA)).put(req, res.clone());
        return res;
      } catch {
        const hit = await caches.match(req);
        if (hit) return hit;
        return new Response(JSON.stringify({ error: { code: 'offline', message: 'You are offline' } }), { status: 503, headers: { 'content-type': 'application/json' } });
      }
    })());
    return;
  }
  if (url.pathname.startsWith('/api/')) return;

  // App shell + hashed assets: stale-while-revalidate; navigation falls back to cached index.
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) return hit;
    const res = await net;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('/')) || Response.error();
    return Response.error();
  })());
});

self.addEventListener('push', (e) => {
  let d = { title: 'Krikbuzz Live', body: 'Wicket!' };
  try { d = e.data.json(); } catch { /* default */ }
  e.waitUntil(self.registration.showNotification(d.title, { body: d.body, icon: '/icon-192.png', badge: '/icon-192.png', tag: 'wicket', data: d }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => (cs[0] ? cs[0].focus() : self.clients.openWindow('/'))));
});
