/* Recall service worker: 首次成功加载后缓存本地静态资源，支持离线复习。仅缓存同源 GET 请求，不访问外部服务。 */
const CACHE = 'recall-static-v5';

async function precache() {
  const cache = await caches.open(CACHE);
  const base = new URL('./', self.registration.scope);
  const res = await fetch(base, { cache: 'no-store' });
  if (!res.ok) return;
  const html = await res.clone().text();
  await cache.put(base, res);
  await cache.put(new URL('index.html', base), new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  const urls = new Set(['manifest.webmanifest', 'icon.svg']);
  for (const m of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (/^(https?:)?\/\//.test(m[1])) continue;
    urls.add(m[1]);
  }
  await Promise.all([...urls].map(async (u) => {
    try {
      const url = new URL(u, base);
      const r = await fetch(url, { cache: 'no-store' });
      if (r.ok) await cache.put(url, r);
    } catch (e) { /* ignore */ }
  }));
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().catch(() => undefined).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('recall-static-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (!url.href.startsWith(self.registration.scope)) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r.ok) {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(new URL('./', self.registration.scope), copy));
          }
          return r;
        })
        .catch(async () => (await caches.match(new URL('./', self.registration.scope))) || (await caches.match(new URL('index.html', self.registration.scope))) || Response.error()),
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((r) => {
          if (r.ok && r.type === 'basic') {
            const copy = r.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return r;
        }),
    ),
  );
});

