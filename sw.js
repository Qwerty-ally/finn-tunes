// Finn Tunes app helper.
// - Saves the app itself so it opens with no internet.
// - Plays downloaded songs from the phone's app storage (online or offline, like Spotify).
// - Everything else: internet first, last saved copy when offline.
const CACHE = 'finn-tunes-v2';
const DOWNLOADS = 'finn-tunes-downloads';
const SHELL = ['./', 'index.html', 'app.js', 'admin.js', 'icons.js', 'themes.js', 'style.css', 'manifest.json',
  'data/albums.json', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(p =>
    fetch(p, { cache: 'reload' }).then(r => r.ok && c.put(new URL(p, self.registration.scope).href, r)).catch(() => {})
  ))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== DOWNLOADS).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

const MEDIA = /\.(mp3|m4a|wav|flac|ogg|aac|mp4|mov|webm)$/i;

async function fromDownloads(req, url) {
  const hit = await caches.open(DOWNLOADS).then(c => c.match(url.origin + url.pathname)).catch(() => null);
  if (!hit) return null;
  const blob = await hit.blob();
  const type = hit.headers.get('content-type') || 'audio/mpeg';
  const range = req.headers.get('range');
  const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'X-Finn-Download': '1' };
  if (!range) return new Response(blob, { status: 200, headers: { ...base, 'Content-Length': String(blob.size) } });
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  let start = m[1] ? +m[1] : 0, end = m[2] ? +m[2] : blob.size - 1;
  if (!m[1] && m[2]) { start = Math.max(0, blob.size - +m[2]); end = blob.size - 1; }
  end = Math.min(end, blob.size - 1);
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: { ...base, 'Content-Range': `bytes ${start}-${end}/${blob.size}`, 'Content-Length': String(end - start + 1) },
  });
}

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (MEDIA.test(url.pathname)) { // songs & videos: downloaded copy first, otherwise stream normally
    e.respondWith(fromDownloads(req, url).then(r => r || fetch(req)));
    return;
  }
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(url.origin + url.pathname, copy)); }
      return res;
    }).catch(async () =>
      (await caches.match(url.origin + url.pathname)) ||
      (await caches.match(req, { ignoreSearch: true })) ||
      (req.mode === 'navigate' ? await caches.match(new URL('./', self.registration.scope).href) : undefined) ||
      Response.error())
  );
});

// ---------- drop notifications (sent from Finn's own GitHub helper) ----------
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  const scope = self.registration.scope;
  e.waitUntil(self.registration.showNotification(d.title || 'Finn Tunes', {
    body: d.body || 'New music from Finn Shapiro',
    icon: new URL('icon-192.png', scope).href,
    badge: new URL('icon-192.png', scope).href,
    image: d.image || undefined,
    tag: d.tag || undefined,
    data: { url: d.url || scope },
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || self.registration.scope;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if (c.url.startsWith(self.registration.scope) && 'focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
