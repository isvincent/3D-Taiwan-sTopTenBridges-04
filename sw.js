/**
 * 臺灣十大著名橋樑 3D 導覽網站 — PWA Service Worker (v2.0.0)
 * 同源核心檔案採用「網路優先、離線快取備援 (Network-First)」策略，確保更新即時生效且離線可用；
 * 外部 CDN 函式庫採用快取優先加速載入。
 */

const CACHE_NAME = 'tw-10-bridges-3d-v2.0.0';
const CDN_HOSTS = ['unpkg.com', 'demotiles.maplibre.org', 'basemaps.cartocdn.com', 'tiles.openfreemap.org'];

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './js/app.js',
  './js/bridgesData.js',
  './js/sceneBuilder.js',
  './js/worldAssets.js',
  './js/audioEngine.js',
  './js/miniMap.js',
  './js/dashboard.js',
  './js/atmosphere.js',
  './js/ambientLife.js',
  './js/hud.js',
  './offline.html',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    // 同源檔案：網路優先，確保最新程式碼立即生效；離線時退回快取
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const hit = (await cache.match(req, { ignoreSearch: true })) || (await cache.match(url.pathname));
          if (hit) return hit;
          // 頁面請求離線且無快取時，顯示離線說明頁
          if (req.mode === 'navigate') return cache.match('./offline.html');
          return Response.error();
        })
    );
  } else if (CDN_HOSTS.some((h) => url.hostname.includes(h))) {
    // 外部固定版本 CDN 函式庫：快取優先加速
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res && res.status === 200) {
          cache.put(req, res.clone());
        }
        return res;
      })
    );
  }
});
