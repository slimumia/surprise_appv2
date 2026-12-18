// Service Worker：App 外殼「網路優先」；音檔（audio/*.mp3 整檔請求）「先回快取、背景更新」，並拒絕快取空檔
const CACHE = 'surprise-machine-v10';     // 更新 App 檔案後 +1
const AUDIO_CACHE = 'surprise-audio-v2';  // 重新產生 MP3 後 +1（會清掉手機上舊的音檔快取）；需與 app.js 的 AUDIO_CACHE 相同
const MIN_CLIP_BYTES = 1024;              // 小於 1 KB 的回應不快取
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.json', 'districts.geojson',
  'chime.mp3', 'countdown.mp3', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))) // 缺檔不讓安裝失敗
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== AUDIO_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 音檔：有快取就立刻回傳，同時在背景更新；沒有快取就等網路。回應小於 1 KB（空檔）不寫入快取
async function clipHandler(e) {
  const cache = await caches.open(AUDIO_CACHE);
  const hit = await cache.match(e.request);
  const refresh = fetch(e.request).then(async res => {
    if (res.ok && res.status === 200) {
      const blob = await res.clone().blob();
      if (blob.size >= MIN_CLIP_BYTES) await cache.put(e.request, new Response(blob, { status: 200, headers: { 'Content-Type': 'audio/mpeg' } }));
    }
    return res;
  }).catch(() => null);
  if (hit) { e.waitUntil(refresh); return hit; }
  return (await refresh) || Response.error();
}

// 同源資源；GAS API（跨網域）不攔截
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.headers.has('range') || e.request.destination === 'audio') return;   // 媒體串流請求交給瀏覽器直接處理，避免 Safari 斷續
  if (url.pathname.includes('/audio/') && url.pathname.endsWith('.mp3')) { e.respondWith(clipHandler(e)); return; }
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
