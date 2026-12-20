// Finn Tunes app helper: always tries the internet first (so updates show right away),
// and falls back to the last saved copy when there's no connection.
const CACHE = 'finn-tunes-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (req.headers.has('range') || /\.(mp3|m4a|wav|flac|ogg|aac|mp4|mov|webm)$/i.test(url.pathname)) return; // songs/videos stream normally
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(url.origin + url.pathname, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }))
  );
});
