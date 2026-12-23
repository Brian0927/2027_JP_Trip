/* 離線用的 Service Worker。
   - 自己網站的檔案：先抓網路，抓不到或超過 4 秒才用快取，所以網站更新後不用清快取。
   - 地圖程式與字體（網址固定不變）：先用快取。
   - 其他一律不碰：Apps Script 讀寫、天氣、地圖圖磚都直接走網路。
   改了這個檔案的快取內容時，把 CACHE 的版本號加 1。 */
const PREFIX = 'trip27-', CACHE = PREFIX + 'v1';
const CORE = ['./', 'data/places.csv', 'data/days.csv', 'data/itinerary.csv', 'manifest.json', 'icons/icon-192.png'];
const CDN = [
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
  'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',
  'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&family=Huninn&display=swap',
];
const CDN_HOSTS = ['unpkg.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })));
    await Promise.allSettled(CDN.map(u => c.add(new Request(u, { mode: 'cors', credentials: 'omit' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  // 同一個 github.io 網域可能有其他專案，只清自己的舊快取
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.href.startsWith(self.registration.scope)) e.respondWith(networkFirst(e));
  else if (CDN_HOSTS.includes(url.hostname)) e.respondWith(cacheFirst(e));
});

async function networkFirst(e) {
  const url = new URL(e.request.url), root = self.registration.scope;
  const page = e.request.mode === 'navigate' && (url.pathname === new URL(root).pathname || url.pathname.endsWith('/index.html'));
  const key = page ? root : url.origin + url.pathname;
  const c = await caches.open(CACHE), old = await c.match(key);
  const net = fetch(e.request).then(async r => { if (r.ok) await c.put(key, r.clone()); return r; });
  if (!old) return net;
  e.waitUntil(net.catch(() => {}));
  const late = new Promise(res => setTimeout(() => res(old), 4000));
  return Promise.race([net.then(r => (r.status >= 500 ? old : r), () => old), late]);
}

async function cacheFirst(e) {
  const c = await caches.open(CACHE), hit = await c.match(e.request.url);
  if (hit) return hit;
  try {
    const r = await fetch(e.request.url, { mode: 'cors', credentials: 'omit' });
    if (r.ok) e.waitUntil(c.put(e.request.url, r.clone()));
    return r;
  } catch (err) {
    return fetch(e.request);
  }
}
