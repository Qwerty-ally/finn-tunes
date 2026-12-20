/* Finn Tunes — public site */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => {
  if (!isFinite(s) || s < 0) s = 0;
  s = Math.floor(s);
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
};
const fmtLong = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} hr ${m % 60} min` : `${m} min`; };
const year = iso => new Date(iso).getFullYear();
const longDate = iso => new Date(iso).toLocaleString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const art = (url, cls = '') => url ? `<img class="art ${cls}" src="${esc(url)}" alt="" loading="lazy">` : `<div class="art ${cls}">♪</div>`;

const main = $('#main');
const audio = new Audio();
audio.preload = 'auto';
const video = $('#nowVideo');

const state = {
  all: [], released: [], upcoming: [], clockSkew: 0,
  queue: [], index: -1, shuffle: false, repeat: 'off',
  wantVideo: false, panelOpen: localStorage.ftPanel !== 'off', viewAlbum: null,
};
const serverNow = () => Date.now() + state.clockSkew;

// All album info lives in data/albums.json (written by the #admin page).
const isAdminDevice = () => !!localStorage.ftToken;

function enrich(a) {
  const allowDl = !!a.allowDownload;
  const tracks = (a.tracks || []).map(t => ({
    ...t,
    download: allowDl && t.audio ? t.audio : null,
    downloadName: `Finn Shapiro - ${t.title}${((t.audio || '').match(/\.[a-z0-9]+$/i) || [''])[0]}`,
  }));
  return {
    ...a, tracks, artist: 'Finn Shapiro', discs: a.discs && a.discs.length ? a.discs : [{ id: 'd1', label: 'Disc 1' }],
    released: new Date(a.releaseAt).getTime() <= serverNow(),
    trackCount: tracks.length,
    totalDuration: tracks.reduce((n, t) => n + (t.duration || 0), 0),
  };
}

async function loadAlbums() {
  const r = await fetch('data/albums.json?t=' + Date.now(), { cache: 'no-store' });
  const d = r.ok ? await r.json() : { albums: [] };
  const date = r.headers.get('Date');
  if (date) { const skew = new Date(date) - Date.now(); state.clockSkew = Math.abs(skew) > 3000 ? skew : 0; }
  if (d.theme) FTTheme.setSiteDefault(d.theme);
  state.all = (d.albums || []).map(enrich);
  state.released = state.all.filter(a => a.released).sort((a, b) => b.releaseAt.localeCompare(a.releaseAt));
  state.upcoming = state.all.filter(a => !a.released && a.teaser).sort((a, b) => a.releaseAt.localeCompare(b.releaseAt));
  renderSidebar();
}

function getAlbum(id) {
  const draft = window.FTAdmin && window.FTAdmin.draft();
  const pool = draft ? draft.map(enrich) : state.all || [];
  const a = pool.find(x => x.id === id);
  if (!a) return null;
  if (a.released || isAdminDevice()) return a;
  if (a.teaser) { // countdown + cover + tracklist, nothing playable yet
    return { ...a, teaserOnly: true, totalDuration: 0,
      tracks: a.tracks.map(t => ({ id: t.id, title: t.title, disc: t.disc, duration: 0, audio: null, video: null, download: null })) };
  }
  return null;
}
async function api(path) { // kept for the few places that ask for an album by id
  const id = path.split('/').pop();
  const a = getAlbum(id);
  if (!a) throw new Error('404');
  return a;
}

/* ---------------- views ---------------- */
function renderSidebar() {
  const cur = current();
  $('#sideAlbums').innerHTML = state.released.map(a => `
    <a class="side-album ${cur && cur.albumId === a.id ? 'now' : ''}" href="#/album/${a.id}" data-id="${a.id}">
      ${art(a.cover)}<span><b>${esc(a.title)}</b><small>Album · ${year(a.releaseAt)}</small></span>
    </a>`).join('') || '<p class="muted" style="padding:0 12px;font-size:14px">No albums yet</p>';
  markNav();
}

function markNav() {
  const m = location.hash.match(/album\/([\w-]+)/);
  $$('.side-album').forEach(el => el.classList.toggle('active', !!m && el.dataset.id === m[1]));
  const dl = /^#\/downloads/.test(location.hash);
  $('#navHome').classList.toggle('active', !m && !dl);
  $('#navDl').classList.toggle('active', dl);
}

function albumCard(a) {
  return `<a class="card ${a.released ? '' : 'soon'}" href="#/album/${a.id}">
    <div class="card-art">${art(a.cover)}
      ${a.released ? `<button class="card-play" data-play="${a.id}" title="Play ${esc(a.title)}">${ICONS.play}</button>` : '<span class="soon-tag">Coming soon</span>'}
    </div>
    <div class="card-title">${esc(a.title)}</div>
    <div class="card-sub">${a.released ? `${year(a.releaseAt)} · ${a.trackCount} song${a.trackCount === 1 ? '' : 's'}` : `Drops in <span data-countdown="${a.releaseAt}"></span>`}</div>
  </a>`;
}

function showHome() {
  state.viewAlbum = null;
  const latest = state.released[0];
  const songs = state.released.reduce((n, a) => n + a.trackCount, 0);
  main.innerHTML = `
    <section class="hero">
      ${latest ? art(latest.cover) : ''}
      <div>
        <span class="eyebrow">${latest ? 'Latest release' : 'Artist'}</span>
        <h1>${latest ? esc(latest.title) : 'Finn Shapiro'}</h1>
        <p class="muted">${latest ? `Finn Shapiro · ${year(latest.releaseAt)} · ${latest.trackCount} songs` : `${state.released.length} albums · ${songs} songs`}</p>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">${latest ? `<button class="big-play" data-play="${latest.id}" title="Play">${ICONS.play}</button><a class="chip" href="#/album/${latest.id}">Open album</a>` : ''}${canInstall() ? '<button class="chip" data-getapp>📲 Get the app</button>' : ''}${savedList().length ? '<a class="chip" href="#/downloads">⬇️ Your downloads</a>' : ''}</div>
      </div>
    </section>
    ${!navigator.onLine ? `<a class="offline-note" href="#/downloads">📴 You're offline. Your <b>downloads</b> still play →</a>` : ''}
    ${state.upcoming.length ? `<section class="shelf"><h2>Coming soon</h2><div class="grid">${state.upcoming.map(albumCard).join('')}</div></section>` : ''}
    <section class="shelf"><h2>Albums by Finn Shapiro</h2>
      ${state.released.length ? `<div class="grid">${state.released.map(albumCard).join('')}</div>` : '<p class="empty">No albums out yet — check back soon!</p>'}
    </section>
    <div style="height:32px"></div>`;
  tickCountdowns();
}

async function showAlbum(id) {
  let a;
  try { a = await api('/api/albums/' + encodeURIComponent(id)); }
  catch { main.innerHTML = '<div class="empty-page"><h2>Album not found</h2><p><a class="chip" href="#/">Back home</a></p></div>'; return; }
  state.viewAlbum = a;

  const multiDisc = a.discs.length > 1 && new Set(a.tracks.map(t => t.disc)).size > 1;
  let rows = '', lastDisc = null, num = 0;
  a.tracks.forEach((t, i) => {
    if (t.disc !== lastDisc) {
      lastDisc = t.disc; num = 0;
      if (multiDisc) {
        const d = a.discs.find(x => x.id === t.disc);
        rows += `<div class="disc-row">${ICONS.disc}<span>${esc(d ? d.label : '')}</span></div>`;
      }
    }
    num++;
    rows += `<div class="track-row ${t.audio ? '' : 'soon-row'}" data-i="${i}" data-tid="${t.id}">
      <span class="num"><span class="n">${num}</span><span class="pi">${ICONS.play}</span><span class="eq"><i></i><i></i><i></i></span></span>
      <span class="t"><b>${esc(t.title)}</b><small>${t.audio ? `${isSaved(t.audio) ? '<span class="saved-dot" title="Downloaded">↓</span>' : ''}Finn Shapiro` : '<span class="soon-chip">⏳ Coming soon</span>'}</small></span>
      <span class="acts">
        ${t.video ? `<button class="chip" data-video="${i}" title="Watch the music video">${ICONS.video} Video</button>` : ''}
        ${t.download ? `<a class="icon-btn" href="${esc(t.download)}" download="${esc(t.downloadName)}" title="Download" data-dl>${ICONS.download}</a>` : ''}
      </span>
      <span class="dur">${t.audio ? fmt(t.duration) : ''}</span>
    </div>`;
  });

  if (a.teaserOnly) {
    main.innerHTML = `
      <div class="album-head" id="albumHead">${art(a.cover)}
        <div><span class="eyebrow">Coming soon</span><h1>${esc(a.title)}</h1>
          <p><b>Finn Shapiro</b> · ${a.trackCount} song${a.trackCount === 1 ? '' : 's'}</p>
          <div class="big-countdown" data-countdown="${a.releaseAt}"></div>
          <p class="muted">Drops ${longDate(a.releaseAt)}</p></div>
      </div>
      <div class="album-body">
        ${a.tracks.length ? `<div class="tracks" style="padding-top:20px">
          <div class="track-row head"><span style="text-align:center">#</span><span>Tracklist</span><span></span><span class="dur"></span></div>
          ${rows}
        </div>` : ''}
      </div>`;
    tint(a);
    tickCountdowns();
    return;
  }

  main.innerHTML = `
    <div class="album-head" id="albumHead">${art(a.cover)}
      <div><span class="eyebrow">Album</span><h1>${esc(a.title)}</h1>
        <p><b>Finn Shapiro</b> · ${year(a.releaseAt)} · ${a.trackCount} song${a.trackCount === 1 ? '' : 's'}, <span class="muted">${fmtLong(a.totalDuration)}</span></p>
        <p class="muted" style="margin-top:6px;font-size:13px">${a.released ? 'Released' : 'Releases'} ${new Date(a.releaseAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</p></div>
    </div>
    <div class="album-body">
      ${a.released ? '' : `<div class="preview-banner">👀 Admin preview — this album isn't out yet. It drops ${longDate(a.releaseAt)}. Fans see the cover, tracklist and countdown, but can't play anything yet.</div>`}
      <div class="album-actions">
        <button class="big-play" id="albumPlay" title="Play">${ICONS.play}</button>
        <button class="ghost-icon ${state.shuffle ? 'on' : ''}" id="albumShuffle" title="Shuffle play">${ICONS.shuffle}</button>
        ${a.released && a.tracks.some(t => t.audio) ? '<button class="save-btn" id="albumSave"></button>' : ''}
      </div>
      <div class="tracks">
        <div class="track-row head"><span style="text-align:center">#</span><span>Title</span><span></span><span class="dur">${ICONS.clock}</span></div>
        ${rows}
      </div>
    </div>`;
  tint(a);
  highlightPlaying();

  $('#albumPlay').onclick = () => {
    const cur = current();
    if (cur && cur.albumId === a.id) togglePlay();
    else playAlbum(a, state.shuffle ? Math.floor(Math.random() * a.tracks.length) : 0);
    if (!a.tracks.some(t => t.audio)) alert('No songs are out yet — check back soon!');
  };
  if ($('#albumSave')) { paintSave(a); $('#albumSave').onclick = () => toggleSave(a); }
  $('#albumShuffle').onclick = () => {
    setShuffle(true);
    playAlbum(a, Math.floor(Math.random() * a.tracks.length));
  };
  $$('.track-row[data-i]').forEach(row => row.addEventListener('click', e => {
    if (e.target.closest('[data-dl]')) return;
    const i = +row.dataset.i;
    if (!a.tracks[i].audio) return;
    const vbtn = e.target.closest('[data-video]');
    const cur = current();
    if (!vbtn && cur && cur.id === a.tracks[i].id && cur.albumId === a.id) return togglePlay();
    playAlbum(a, i, vbtn ? true : undefined);
  }));
}

function tint(a) {
  const head = $('#albumHead');
  const img = head && head.querySelector('img');
  if (!img) return;
  const go = () => {
    try {
      const c = document.createElement('canvas'); c.width = c.height = 12;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0, 12, 12);
      const d = x.getImageData(0, 0, 12, 12).data;
      let r = 0, g = 0, b = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      const n = d.length / 4;
      const f = v => (FTTheme.isLight() ? v / n * 0.45 + 255 * 0.55 : v / n * 0.75) | 0;
      const col = `rgb(${f(r)},${f(g)},${f(b)})`;
      head.style.setProperty('--tint', col);
      main.style.setProperty('--album-tint', col);
    } catch { /* ignore */ }
  };
  img.complete ? go() : img.addEventListener('load', go);
}

/* ---------------- countdowns ---------------- */
let refreshing = false;
function tickCountdowns() {
  $$('[data-countdown]').forEach(el => {
    const ms = new Date(el.dataset.countdown) - serverNow();
    if (ms > 0) {
      const d = Math.floor(ms / 864e5), h = Math.floor(ms % 864e5 / 36e5), m = Math.floor(ms % 36e5 / 6e4), s = Math.floor(ms % 6e4 / 1e3);
      el.textContent = (d ? `${d}d ` : '') + `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
    } else {
      el.textContent = 'Out now!';
      if (!refreshing) {
        refreshing = true;
        setTimeout(async () => { try { await loadAlbums(); await route(true); } finally { refreshing = false; } }, 1200);
      }
    }
  });
}
setInterval(tickCountdowns, 1000);
setInterval(() => loadAlbums().then(() => { if (!state.viewAlbum && !location.hash.includes('album')) showHome(); }).catch(() => {}), 5 * 60 * 1000);

/* ---------------- router ---------------- */
async function route(keepScroll) {
  const adminMode = /^#\/?admin/.test(location.hash);
  document.body.classList.toggle('admin-mode', adminMode);
  $('#adminRoot').classList.toggle('hidden', !adminMode);
  if (adminMode) { audio.pause(); if (window.FTAdmin) window.FTAdmin.open(); return; }
  const m = location.hash.match(/^#\/album\/([\w-]+)/);
  if (m) await showAlbum(m[1]); else if (/^#\/downloads/.test(location.hash)) showDownloads(); else showHome();
  markNav();
  if (!keepScroll) main.scrollTop = 0;
}
window.addEventListener('hashchange', () => route());

main.addEventListener('click', async e => {
  const b = e.target.closest('[data-play]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const cur = current();
  if (cur && cur.albumId === b.dataset.play) return togglePlay();
  try { playAlbum(await api('/api/albums/' + b.dataset.play), 0); } catch { /* ignore */ }
});

/* ---------------- player ---------------- */
function current() { return state.queue[state.index]; }

function playAlbum(a, i = 0, video) {
  let playable = (a.tracks || []).filter(t => t.audio);
  if (!navigator.onLine) {
    playable = playable.filter(t => isSaved(t.audio));
    if (!playable.length) { toast("You're offline — download this album to play it without internet."); return; }
  }
  if (!playable.length) return;
  const startId = a.tracks[i] && a.tracks[i].audio ? a.tracks[i].id : playable[0].id;
  state.queue = playable.map(t => ({ ...t, albumId: a.id, albumTitle: a.title, cover: a.cover }));
  if (video !== undefined) state.wantVideo = video;
  loadTrack(Math.max(0, state.queue.findIndex(t => t.id === startId)), true);
  if (video) openPanel(true);
}

function loadTrack(i, autoplay = true) {
  const t = state.queue[i];
  if (!t) return;
  state.index = i;
  audio.dataset.fallback = '';
  const helper = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!helper && !navigator.onLine && isSaved(t.audio)) playSaved(t, autoplay);
  else { audio.src = t.audio; if (autoplay) audio.play().catch(() => {}); }
  renderNow();
  applyMode();
  highlightPlaying();
  renderSidebar();
  if (state.panelOpen) openPanel(true);
}

function togglePlay() {
  if (!current()) {
    const a = state.viewAlbum && state.viewAlbum.tracks ? state.viewAlbum : null;
    if (a) playAlbum(a, 0);
    else if (state.released[0]) api('/api/albums/' + state.released[0].id).then(x => playAlbum(x, 0));
    return;
  }
  audio.paused ? audio.play().catch(() => {}) : audio.pause();
}

function next(auto) {
  if (!state.queue.length) return;
  if (auto && state.repeat === 'one') { audio.currentTime = 0; audio.play(); return; }
  let i;
  if (state.shuffle && state.queue.length > 1) {
    do { i = Math.floor(Math.random() * state.queue.length); } while (i === state.index);
  } else i = state.index + 1;
  if (i >= state.queue.length) {
    if (state.repeat === 'all' || !auto) i = 0;
    else { audio.pause(); audio.currentTime = 0; return; }
  }
  loadTrack(i, true);
}

function prev() {
  if (!state.queue.length) return;
  if (audio.currentTime > 3) { audio.currentTime = 0; return; }
  loadTrack(Math.max(0, state.index - 1), true);
}

function setShuffle(on) {
  state.shuffle = on;
  $('#shuffleBtn').classList.toggle('on', on);
  const s = $('#albumShuffle'); if (s) s.classList.toggle('on', on);
  renderUpNext();
}

function cycleRepeat() {
  state.repeat = { off: 'all', all: 'one', one: 'off' }[state.repeat];
  const b = $('#repeatBtn');
  b.classList.toggle('on', state.repeat !== 'off');
  b.innerHTML = ICONS.repeat + (state.repeat === 'one' ? '<span class="one">1</span>' : '');
  b.title = { off: 'Repeat', all: 'Repeat album', one: 'Repeat song' }[state.repeat];
}

function renderNow() {
  const t = current();
  if (!t) return;
  $('#pCover').innerHTML = art(t.cover);
  $('#pTitle').textContent = t.title;
  $('#nowCover').innerHTML = art(t.cover);
  $('#nowTitle').textContent = t.title;
  const link = $('#nowAlbumLink');
  link.textContent = t.albumTitle;
  link.href = `#/album/${t.albumId}`;
  document.title = `${t.title} · Finn Shapiro`;
  renderUpNext();
  if ('mediaSession' in navigator) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title, artist: 'Finn Shapiro', album: t.albumTitle,
      artwork: t.cover ? [{ src: new URL(t.cover, location.href).href, sizes: '512x512' }] : [],
    });
  }
}

function renderUpNext() {
  const box = $('#upNext');
  if (!state.queue.length) return;
  if (state.shuffle) { box.innerHTML = '<p class="muted" style="margin:0;font-size:14px">Shuffle is on — anything could be next 🎲</p>'; return; }
  const items = state.queue.slice(state.index + 1, state.index + 6);
  if (!items.length && state.repeat === 'all') items.push(state.queue[0]);
  box.innerHTML = items.map(t => `<div class="up-item" data-up="${state.queue.indexOf(t)}">${art(t.cover)}<div><b>${esc(t.title)}</b><small>Finn Shapiro${t.video ? ' · has video' : ''}</small></div></div>`).join('')
    || '<p class="muted" style="margin:0;font-size:14px">That\'s the last song.</p>';
}
$('#upNext').addEventListener('click', e => { const it = e.target.closest('[data-up]'); if (it) loadTrack(+it.dataset.up, true); });

function highlightPlaying() {
  const t = current();
  $$('.track-row[data-tid]').forEach(r => {
    const on = !!t && r.dataset.tid === t.id && state.viewAlbum && state.viewAlbum.id === t.albumId;
    r.classList.toggle('playing', on);
    r.classList.toggle('paused', on && audio.paused);
  });
  const ap = $('#albumPlay');
  if (ap) ap.innerHTML = t && state.viewAlbum && t.albumId === state.viewAlbum.id && !audio.paused ? ICONS.pause : ICONS.play;
  $$('[data-play]').forEach(b => { b.innerHTML = t && b.dataset.play === t.albumId && !audio.paused ? ICONS.pause : ICONS.play; b.classList.toggle('on', !!t && b.dataset.play === t.albumId && !audio.paused); });
}

function setPlayIcon() {
  const playing = !audio.paused;
  $('#playBtn').innerHTML = playing ? ICONS.pause : ICONS.play;
  $('#playBtn').title = playing ? 'Pause' : 'Play';
  highlightPlaying();
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}

/* ---------------- song / video mode ---------------- */
const videoOn = () => { const t = current(); return !!(state.wantVideo && t && t.video); };

function applyMode() {
  const t = current();
  const has = !!(t && t.video), on = videoOn();
  $('#modeSwitch').classList.toggle('hidden', !has);
  $$('#modeSwitch button').forEach(b => b.classList.toggle('active', b.dataset.mode === (on ? 'video' : 'song')));
  $('#pVideo').classList.toggle('hidden', !has);
  $('#pVideo').classList.toggle('on', on);
  $('#pVideo').title = on ? 'Switch back to the song' : 'Switch to the music video';
  $('#videoWrap').classList.toggle('hidden', !on);
  $('#nowCover').classList.toggle('hidden', on);
  if (on) {
    if (video.dataset.src !== t.video) { video.dataset.src = t.video; video.src = t.video; }
    syncVideo(true);
  } else if (!video.paused) video.pause();
}

function setMode(mode) {
  state.wantVideo = mode === 'video';
  applyMode();
  if (state.wantVideo) openPanel(true);
}

// The song (audio) is the master clock; the muted video follows it.
// videoOffset = seconds into the video where the song starts.
function syncVideo(force) {
  if (!videoOn()) return;
  const t = current();
  const target = audio.currentTime + (t.videoOffset || 0);
  if (target < 0 || (video.duration && target > video.duration)) {
    if (!video.paused) video.pause();
    if (target < 0 && video.currentTime > 0.05) video.currentTime = 0;
    return;
  }
  if (video.readyState < 1) return;
  const drift = video.currentTime - target;
  if (force || Math.abs(drift) > 0.3) { video.currentTime = target; video.playbackRate = 1; }
  else if (Math.abs(drift) > 0.05) video.playbackRate = drift > 0 ? 0.94 : 1.06;
  else video.playbackRate = 1;
  if (!audio.paused && video.paused) video.play().catch(() => {});
  if (audio.paused && !video.paused) video.pause();
}
video.addEventListener('loadedmetadata', () => syncVideo(true));
video.addEventListener('click', togglePlay);
$('#modeSwitch').addEventListener('click', e => { const b = e.target.closest('[data-mode]'); if (b) setMode(b.dataset.mode); });
$('#pVideo').onclick = () => setMode(videoOn() ? 'song' : 'video');
$('#fsBtn').onclick = () => {
  const w = $('#videoWrap');
  if (document.fullscreenElement) document.exitFullscreen();
  else if (w.requestFullscreen) w.requestFullscreen();
  else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
};

/* ---------------- panel ---------------- */
function openPanel(open) {
  if (open && !current()) return;
  $('#nowPanel').classList.toggle('hidden', !open);
  $('#panelBtn').classList.toggle('on', open);
  if (open !== undefined) { state.panelOpen = open; localStorage.ftPanel = open ? 'on' : 'off'; }
  if (open) syncVideo(true);
}
$('#closePanel').onclick = () => openPanel(false);
$('#panelBtn').onclick = () => openPanel($('#nowPanel').classList.contains('hidden'));
$('#pCover').onclick = () => openPanel(true);
$('#pTitle').onclick = () => { const t = current(); if (t) location.hash = `#/album/${t.albumId}`; };

/* ---------------- audio events / controls ---------------- */
const seek = $('#seek');
let seeking = false;
function paintRange(el) { el.style.setProperty('--p', (el.value - el.min) / (el.max - el.min) * 100 + '%'); }
function updateSeek() {
  if (seeking) return;
  const d = audio.duration || current()?.duration || 0;
  seek.value = d ? audio.currentTime / d * 1000 : 0;
  paintRange(seek);
  $('#curTime').textContent = fmt(audio.currentTime);
  $('#durTime').textContent = fmt(d);
}
seek.addEventListener('input', () => {
  seeking = true; paintRange(seek);
  $('#curTime').textContent = fmt(seek.value / 1000 * (audio.duration || 0));
});
seek.addEventListener('change', () => {
  seeking = false;
  if (audio.duration) audio.currentTime = seek.value / 1000 * audio.duration;
});

audio.addEventListener('timeupdate', () => { updateSeek(); syncVideo(false); });
audio.addEventListener('loadedmetadata', updateSeek);
audio.addEventListener('play', () => { setPlayIcon(); syncVideo(true); });
audio.addEventListener('playing', () => syncVideo(true));
audio.addEventListener('pause', () => { setPlayIcon(); if (!video.paused) video.pause(); });
audio.addEventListener('waiting', () => { if (!video.paused) video.pause(); });
audio.addEventListener('seeked', () => syncVideo(true));
audio.addEventListener('ended', () => next(true));

$('#playBtn').onclick = togglePlay;
$('#nextBtn').onclick = () => next(false);
$('#prevBtn').onclick = prev;
$('#shuffleBtn').onclick = () => setShuffle(!state.shuffle);
$('#repeatBtn').onclick = cycleRepeat;

const vol = $('#vol');
vol.value = localStorage.ftVol ?? 80;
function applyVol() {
  audio.volume = vol.value / 100;
  paintRange(vol);
  $('#muteBtn').innerHTML = audio.muted || +vol.value === 0 ? ICONS.mute : ICONS.vol;
  localStorage.ftVol = vol.value;
}
vol.addEventListener('input', () => { audio.muted = false; applyVol(); });
$('#muteBtn').onclick = () => { audio.muted = !audio.muted; applyVol(); };
applyVol();
paintRange(seek);

if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', () => audio.play());
  navigator.mediaSession.setActionHandler('pause', () => audio.pause());
  navigator.mediaSession.setActionHandler('nexttrack', () => next(false));
  navigator.mediaSession.setActionHandler('previoustrack', prev);
}

document.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, select') && e.target.type !== 'range') return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.code === 'ArrowRight' && e.shiftKey) next(false);
  else if (e.code === 'ArrowLeft' && e.shiftKey) prev();
  else if (e.code === 'ArrowRight') audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
  else if (e.code === 'ArrowLeft') audio.currentTime = Math.max(0, audio.currentTime - 5);
  else if (e.key === 'v' && current()?.video) setMode(videoOn() ? 'song' : 'video');
});

/* ---------------- themes ---------------- */
function themeLabel() { $('#themeName').textContent = FTTheme.THEMES[FTTheme.current].name; }
function openThemes() {
  const modal = $('#themeModal');
  const sw = (id, t) => `<button class="swatch ${id === FTTheme.current ? 'on' : ''}" data-theme="${id}"
      style="--sbg:${t.bg};--sbg2:${t.bg2};--sacc:${t.accent};--stext:${t.text};--spink:${t.pink}">
      <span class="sw-prev"><span class="s1"></span><span class="s2">Aa</span><span class="s3"></span></span>
      <span class="sw-name">${esc(t.name)}${id === FTTheme.siteDefault ? '<small class="muted">Finn&#39;s pick</small>' : ''}</span></button>`;
  const all = Object.entries(FTTheme.THEMES).map(([id, t]) => sw(id, t)).join('');
  modal.innerHTML = `<div class="modal-card theme-card">
      <div class="modal-head"><h3>🎨 Pick a theme</h3><button class="icon-btn" data-close>${ICONS.close}</button></div>
      <div class="theme-grid">${all}</div>
      <div class="theme-foot"><span class="muted" style="font-size:13px">Your pick is saved on this device.</span>
        <button class="btn small" data-reset>Use Finn&#39;s pick (${esc(FTTheme.THEMES[FTTheme.siteDefault].name)})</button></div>
    </div>`;
  modal.classList.remove('hidden');
}
$('#themeModal').addEventListener('click', e => {
  const m = $('#themeModal');
  const s = e.target.closest('.swatch[data-theme]');
  if (s) { FTTheme.choose(s.dataset.theme); $$('.swatch', m).forEach(x => x.classList.toggle('on', x === s)); return; }
  if (e.target.closest('[data-reset]')) { FTTheme.choose(null); openThemes(); return; }
  if (e.target === m || e.target.closest('[data-close]')) m.classList.add('hidden');
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#themeModal').classList.add('hidden'); });
document.addEventListener('ft-theme', () => { themeLabel(); if (state.viewAlbum && state.viewAlbum.id) tint(state.viewAlbum); });
$('#themeBtn').onclick = openThemes;
$('#themeFab').onclick = openThemes;
themeLabel();

/* ---------------- start ---------------- */
loadAlbums().catch(() => { state.all = []; state.released = []; state.upcoming = []; }).then(() => route());

/* ---------------- install as an app ---------------- */
var installEvt = null;
function isStandalone() { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; }
function isIOS() { return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function isIPad() { return /ipad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
function isAndroid() { return /android/i.test(navigator.userAgent); }
function inAppBrowser() { return /FBAN|FBAV|Instagram|Snapchat|TikTok|musical_ly|Bytedance|Line\/|Twitter/i.test(navigator.userAgent); }
function canInstall() { return !isStandalone() && (!!installEvt || isIOS() || isAndroid()); }
function refreshAppBtn() {
  const can = canInstall();
  $('#appBtn').classList.toggle('hidden', !can);
  $('#tabApp').classList.toggle('hidden', !can);
  const bigNoTouch = matchMedia('(min-width: 761px)').matches && !matchMedia('(pointer: coarse)').matches;
  $('#appBanner').classList.toggle('hidden', !can || localStorage.ftAppHide === '1' || bigNoTouch);
  document.body.classList.toggle('has-banner', !$('#appBanner').classList.contains('hidden') && matchMedia('(max-width: 760px)').matches);
  if (!state.viewAlbum && document.querySelector('.hero') && !location.hash.startsWith('#admin')) {
    const has = !!document.querySelector('[data-getapp]:not(#tabApp):not(.ab-go)');
    if (has !== can) showHome();
  }
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; refreshAppBtn(); });
window.addEventListener('appinstalled', () => { installEvt = null; localStorage.ftAppHide = '1'; refreshAppBtn(); });
$('#appBannerX').onclick = () => { localStorage.ftAppHide = '1'; refreshAppBtn(); };

const SHARE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M8 10H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2"/></svg>';
const ADD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';
const DOTS_ICON = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';

function step(n, text, pic) {
  return `<div class="ga-step"><span class="ga-n">${n}</span><div class="ga-text">${text}</div>${pic ? `<div class="ga-pic">${pic}</div>` : ''}</div>`;
}
async function getApp() {
  if (installEvt) { // Android / computer: the phone does it in one tap
    installEvt.prompt();
    const r = await installEvt.userChoice.catch(() => ({}));
    installEvt = null;
    if (r && r.outcome === 'accepted') { localStorage.ftAppHide = '1'; toast('🎉 Finn Tunes is on your home screen!'); }
    refreshAppBtn();
    return;
  }
  let body;
  if (inAppBrowser()) {
    body = `<p class="ga-lead">First, open this page in your phone's normal web browser.</p>
      ${step(1, `Tap the <b>⋯</b> or <b>⋮</b> button in the corner of this screen.`, `<span class="ga-big">⋯</span>`)}
      ${step(2, `Tap <b>Open in browser</b> (or <b>Open in Safari</b>).`)}
      ${step(3, `Then tap <b>📲 Get the app</b> again.`)}`;
  } else if (isIOS()) {
    body = `<p class="ga-lead">Just 3 taps. You only do this once.</p>
      ${step(1, isIPad()
        ? `Tap the <b>Share</b> button. It looks like this. It's at the <b>top right</b> of your screen, next to the web address <span class="muted">(on some iPads tap <b>⋯</b> first)</span>.`
        : `Tap the <b>Share</b> button. It looks like this. It's at the bottom of your screen <span class="muted">(on some iPhones tap <b>⋯</b> first)</span>.`, `<span class="ga-icon">${SHARE_ICON}</span>`)}
      ${step(2, `Scroll down a little and tap <b>Add to Home Screen</b>.`, `<span class="ga-row"><span>Add to Home Screen</span><span class="ga-icon sm">${ADD_ICON}</span></span>`)}
      ${step(3, `Tap <b>Add</b> in the top corner. Done! 🎉`, `<span class="ga-addbtn">Add</span>`)}
      ${isIPad() ? '' : '<div class="ga-arrow" aria-hidden="true">⬇</div>'}`;
  } else {
    body = `<p class="ga-lead">Just 2 taps. You only do this once.</p>
      ${step(1, `Tap the <b>menu</b> button. It looks like this. It's in the top corner of your screen.`, `<span class="ga-icon">${DOTS_ICON}</span>`)}
      ${step(2, `Tap <b>Add to Home screen</b> or <b>Install app</b>. Done! 🎉`, `<span class="ga-row"><span>Install app</span><span class="ga-icon sm">${ADD_ICON}</span></span>`)}`;
  }
  const modal = $('#themeModal');
  modal.innerHTML = `<div class="modal-card ga-card">
      <img class="ga-logo" src="icon-192.png" alt="">
      <h3>Put Finn Tunes on your phone</h3>
      ${body}
      <p class="ga-after">Then you'll find the <b>Finn Tunes</b> icon on your home screen, just like any other app.</p>
      <button class="ga-ok" data-close>OK, got it</button>
    </div>`;
  modal.classList.remove('hidden');
  modal.onclick = e => { if (e.target === modal || e.target.closest('[data-close]')) modal.classList.add('hidden'); };
}
$('#appBtn').onclick = getApp;
document.addEventListener('click', e => { if (e.target.closest('[data-getapp]')) { e.preventDefault(); getApp(); } });

/* ---------------- phone layout bits ---------------- */
$('#tabTheme').onclick = openThemes;
$('#mBack').onclick = () => { if (history.length > 1) history.back(); else location.hash = '#/'; };
function markTabs() {
  const h = location.hash;
  const dl = /^#\/downloads/.test(h), home = !dl && !/^#\/album\//.test(h);
  $$('.tabbar [data-tab]').forEach(el => el.classList.toggle('active', (el.dataset.tab === 'dl' && dl) || (el.dataset.tab === 'home' && home)));
  $('#mBack').classList.toggle('hidden', home);
}
window.addEventListener('hashchange', markTabs);
window.addEventListener('online', () => document.body.classList.remove('offline'));
window.addEventListener('offline', () => document.body.classList.add('offline'));
if (!navigator.onLine) document.body.classList.add('offline');
markTabs();
refreshAppBtn();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

/* ---------------- downloads (saved inside the app, like Spotify) ---------------- */
const OFFLINE = 'finn-tunes-downloads';
function savedList() { try { return JSON.parse(localStorage.ftSaved || '[]'); } catch { return []; } }
function isSaved(url) { return !!url && savedList().includes(url); }
function setSaved(list) { localStorage.ftSaved = JSON.stringify([...new Set(list)]); }
const saving = {};

async function playSaved(t, autoplay) {
  const hit = await caches.open(OFFLINE).then(c => c.match(t.audio)).catch(() => null);
  if (!hit || current() !== t) return;
  if (audio.dataset.blob) URL.revokeObjectURL(audio.dataset.blob);
  const url = URL.createObjectURL(await hit.blob());
  audio.dataset.blob = url;
  audio.src = url;
  if (autoplay) audio.play().catch(() => {});
}
audio.addEventListener('error', () => {
  const t = current();
  if (t && isSaved(t.audio) && !audio.dataset.fallback) { audio.dataset.fallback = '1'; playSaved(t, true); }
});

function albumSaveState(a) {
  const songs = a.tracks.filter(t => t.audio);
  const n = songs.filter(t => isSaved(t.audio)).length;
  return { songs, n, all: songs.length > 0 && n === songs.length };
}
function paintSave(a) {
  const b = $('#albumSave'); if (!b) return;
  const p = saving[a.id];
  const { all } = albumSaveState(a);
  b.classList.toggle('on', all);
  b.disabled = !!p;
  b.innerHTML = p ? `<span class="ring"></span> Downloading ${p.done}/${p.total}`
    : all ? '<span class="tick">↓</span> Downloaded' : `${ICONS.download} Download`;
  b.title = all ? 'Remove the download' : 'Save to play without internet';
}
async function toggleSave(a) {
  const st = albumSaveState(a);
  const cache = await caches.open(OFFLINE);
  if (st.all) {
    if (!confirm(`Remove "${a.title}" from your downloads? You can still stream it.`)) return;
    for (const t of st.songs) await cache.delete(t.audio);
    setSaved(savedList().filter(u => !st.songs.some(t => t.audio === u)));
    toast(`Removed "${a.title}" from downloads`);
  } else {
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    const todo = st.songs.filter(t => !isSaved(t.audio));
    saving[a.id] = { done: st.n, total: st.songs.length };
    paintSave(a);
    let failed = 0;
    for (const t of todo) {
      try {
        const res = await fetch(t.audio, { cache: 'no-store' });
        if (!res.ok) throw new Error();
        await cache.put(t.audio, res);
        setSaved(savedList().concat(t.audio));
      } catch { failed++; }
      saving[a.id].done++;
      if (state.viewAlbum && state.viewAlbum.id === a.id) { paintSave(a); markSavedRows(); }
    }
    if (a.cover) cache.add(a.cover).catch(() => {}); // keep the cover for offline too
    caches.open('finn-tunes-v2').then(c => c.add('data/albums.json')).catch(() => {});
    delete saving[a.id];
    toast(failed ? `Couldn't download ${failed} song${failed > 1 ? 's' : ''} — check your connection and try again.` : `"${a.title}" is downloaded — it plays even without internet ✨`);
  }
  if (state.viewAlbum && state.viewAlbum.id === a.id) { paintSave(a); markSavedRows(); }
  if (/^#\/downloads/.test(location.hash)) showDownloads();
}
function markSavedRows() {
  const a = state.viewAlbum; if (!a) return;
  $$('.track-row[data-i]').forEach(row => {
    const t = a.tracks[+row.dataset.i]; const sm = row.querySelector('.t small');
    if (!t || !t.audio || !sm) return;
    const has = !!sm.querySelector('.saved-dot');
    if (isSaved(t.audio) && !has) sm.insertAdjacentHTML('afterbegin', '<span class="saved-dot" title="Downloaded">↓</span>');
  });
}
function toast(text) {
  let el = $('#ftToast');
  if (!el) { el = document.createElement('div'); el.id = 'ftToast'; el.className = 'toast'; document.body.appendChild(el); }
  el.textContent = text; el.classList.add('show');
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 3500);
}
function showDownloads() {
  state.viewAlbum = null;
  const list = savedList();
  const albums = state.all.filter(a => a.released);
  // full track lists are needed to know what's saved, so ask for each album
  Promise.all(albums.map(a => api('/api/albums/' + a.id).catch(() => null))).then(full => {
    if (!/^#\/downloads/.test(location.hash)) return;
    const have = full.filter(a => a && a.tracks && a.tracks.some(t => t.audio && list.includes(t.audio)));
    main.innerHTML = `
      <section class="shelf" style="padding-top:28px"><h2>⬇️ Downloads</h2>
        <p class="muted" style="margin:-6px 0 18px">Saved inside Finn Tunes, so they play without internet.</p>
        ${have.length ? `<div class="grid">${have.map(a => {
          const s = albumSaveState(a);
          return albumCard(a).replace(/<div class="card-sub">[\s\S]*?<\/div>/, `<div class="card-sub"><span class="saved-dot">↓</span>${s.all ? 'Downloaded' : `${s.n} of ${s.songs.length} songs`}</div>`);
        }).join('')}</div>`
          : '<p class="empty">Nothing downloaded yet. Open an album and tap <b>Download</b> to save it for when you have no internet.</p>'}
      </section>`;
    markNav();
  });
}
