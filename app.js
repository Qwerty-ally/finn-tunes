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
const byLine = t => 'Finn Shapiro' + (t && t.feat && t.feat.trim() ? ', ' + t.feat.trim() : '');
const featTxt = t => (t && t.feat && t.feat.trim() ? ` (feat. ${t.feat.trim()})` : '');
const isAdminDevice = () => !!localStorage.ftToken;

function enrich(a) {
  const allowDl = !!a.allowDownload;
  const tracks = (a.tracks || []).map(t => ({
    ...t,
    download: allowDl && t.audio ? t.audio : null,
    downloadName: `Finn Shapiro - ${t.title}${featTxt(t)}${((t.audio || '').match(/\.[a-z0-9]+$/i) || [''])[0]}`,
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
  state.about = d.about || null;
  state.push = d.push && d.push.vapidPublic ? d.push : null;
  paintNotify();
  $('#navArtist').classList.toggle('hidden', !hasAbout());
  state.all = (d.albums || []).map(enrich);
  state.released = state.all.filter(a => a.released).sort((a, b) => b.releaseAt.localeCompare(a.releaseAt));
  state.upcoming = state.all.filter(a => !a.released && teaserLive(a)).sort((a, b) => a.releaseAt.localeCompare(b.releaseAt));
  renderSidebar();
}

// "Coming soon" shows from announceAt (if set) until the album drops
function teaserLive(a) { return !!a.teaser && (!a.announceAt || new Date(a.announceAt).getTime() <= serverNow()); }
function getAlbum(id) {
  const draft = window.FTAdmin && window.FTAdmin.draft();
  const pool = draft ? draft.map(enrich) : state.all || [];
  const a = pool.find(x => x.id === id);
  if (!a) return null;
  if (a.released) return a;
  // nobody (not even Finn's admin device) can play songs before the drop;
  // the admin can still see what the "Coming soon" page looks like
  if (teaserLive(a) || isAdminDevice()) { // countdown + cover + tracklist, nothing playable yet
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
      ${art(a.cover)}<span><b>${esc(a.title)}</b><small>${isNew(a) ? '<span class="new-dot">NEW</span>' : ''}Album · ${year(a.releaseAt)}</small></span>
    </a>`).join('') || '<p class="muted" style="padding:0 12px;font-size:14px">No albums yet</p>';
  markNav();
}

function markNav() {
  const m = location.hash.match(/album\/([\w-]+)/);
  $$('.side-album').forEach(el => el.classList.toggle('active', !!m && el.dataset.id === m[1]));
  const h = location.hash;
  const dl = /^#\/downloads/.test(h), lib = /^#\/(library|liked|playlist)/.test(h), ar = /^#\/artist/.test(h);
  const se = /^#\/(search|queue|countdown)/.test(h);
  $('#navHome').classList.toggle('active', !m && !dl && !lib && !ar && !se);
  $('#navSearch').classList.toggle('active', /^#\/search/.test(h));
  $('#navDl').classList.toggle('active', dl);
  $('#navLib').classList.toggle('active', lib);
  $('#navArtist').classList.toggle('active', ar);
}

function albumCard(a) {
  return `<a class="card ${a.released ? '' : 'soon'}" href="#/album/${a.id}">
    <div class="card-art">${art(a.cover)}
      ${a.released ? `<button class="card-play" data-play="${a.id}" title="Play ${esc(a.title)}">${ICONS.play}</button>` : '<span class="soon-tag">Coming soon</span>'}
      ${isNew(a) ? '<span class="new-tag">New</span>' : ''}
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
        <span class="eyebrow">${latest ? (isNew(latest) ? '<span class="new-dot big">NEW</span> Just dropped' : 'Latest release') : 'Artist'}</span>
        <h1>${latest ? esc(latest.title) : 'Finn Shapiro'}</h1>
        <p class="muted">${latest ? `Finn Shapiro · ${year(latest.releaseAt)} · ${latest.trackCount} songs` : `${state.released.length} albums · ${songs} songs`}</p>
        <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">${latest ? `<button class="big-play" data-play="${latest.id}" title="Play">${ICONS.play}</button><a class="chip" href="#/album/${latest.id}">Open album</a>` : ''}${canInstall() ? '<button class="chip" data-getapp>📲 Get the app</button>' : ''}${savedList().length ? '<a class="chip" href="#/downloads">⬇️ Your downloads</a>' : ''}${state.push ? '<button class="chip" data-notify>🔔 Get notified</button>' : ''}</div>
      </div>
    </section>
    ${!navigator.onLine ? `<a class="offline-note" href="#/downloads">📴 You're offline. Your <b>downloads</b> still play →</a>` : ''}
    ${state.upcoming.length ? `<section class="shelf"><h2>Coming soon</h2><div class="grid">${state.upcoming.map(albumCard).join('')}</div></section>` : ''}
    <section class="shelf"><h2>Albums by Finn Shapiro</h2>
      ${state.released.length ? `<div class="grid">${state.released.map(albumCard).join('')}</div>` : '<p class="empty">No albums out yet — check back soon!</p>'}
    </section>
    ${hasAbout() ? aboutCard() : ''}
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
      <span class="t"><b>${esc(t.title)}</b><small>${t.audio ? `${isSaved(t.audio) ? '<span class="saved-dot" title="Downloaded">↓</span>' : ''}${esc(byLine(t))}` : '<span class="soon-chip">⏳ Coming soon</span>'}</small></span>
      <span class="acts">
        ${t.video ? `<button class="chip" data-video="${i}" title="Watch the music video">${ICONS.video} Video</button>` : ''}
        ${t.download ? `<a class="icon-btn" href="${esc(t.download)}" download="${esc(t.downloadName)}" title="Download" data-dl>${ICONS.download}</a>` : ''}
        ${t.audio && !a.teaserOnly ? `${likeBtn(a.id, t.id)}<button class="icon-btn more-btn" data-more="${i}" title="More">${DOTS_SVG}</button>` : ''}
      </span>
      <span class="dur">${t.audio ? fmt(t.duration) : ''}</span>
    </div>`;
  });

  if (a.teaserOnly) {
    main.innerHTML = `
      <div class="album-head" id="albumHead">${art(a.cover)}
        <div><span class="eyebrow">Coming soon</span><h1>${esc(a.title)}</h1>
          <p>${artistLink()} · ${a.trackCount} song${a.trackCount === 1 ? '' : 's'}</p>
          <div class="big-countdown" data-countdown="${a.releaseAt}"></div>
          <p class="muted">Drops ${longDate(a.releaseAt)}</p>
          <div class="soon-actions">${state.push ? '<button class="save-btn remind" data-notify>🔔 Notify me</button>' : ''}<button class="save-btn ${state.push ? '' : 'remind'}" id="albumRemind">⏰ ${state.push ? 'Add to calendar' : 'Remind me'}</button><button class="save-btn" id="albumShare">${SHARE_SVG} Share countdown</button><a class="save-btn" href="#/countdown/${a.id}">⏳ Big countdown</a></div></div>
      </div>
      <div class="album-body">
        ${a.tracks.length ? `<div class="tracks" style="padding-top:20px">
          <div class="track-row head"><span style="text-align:center">#</span><span>Tracklist</span><span></span><span class="dur"></span></div>
          ${rows}
        </div>` : ''}
      </div>`;
    tint(a);
    tickCountdowns();
    $('#albumRemind').onclick = e => remindMe(a, e.currentTarget);
    $('#albumShare').onclick = () => shareThing(a);
    return;
  }

  main.innerHTML = `
    <div class="album-head" id="albumHead">${art(a.cover)}
      <div><span class="eyebrow">Album</span><h1>${esc(a.title)}</h1>
        <p>${artistLink()} · ${year(a.releaseAt)} · ${a.trackCount} song${a.trackCount === 1 ? '' : 's'}, <span class="muted">${fmtLong(a.totalDuration)}</span></p>
        <p class="muted" style="margin-top:6px;font-size:13px">${a.released ? 'Released' : 'Releases'} ${new Date(a.releaseAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}</p></div>
    </div>
    <div class="album-body">
      ${a.released ? '' : `<div class="preview-banner">👀 Admin preview — this album isn't out yet. It drops ${longDate(a.releaseAt)}. Fans see the cover, tracklist and countdown, but can't play anything yet.</div>`}
      <div class="album-actions">
        <button class="big-play" id="albumPlay" title="Play">${ICONS.play}</button>
        <button class="ghost-icon ${state.shuffle ? 'on' : ''}" id="albumShuffle" title="Shuffle play">${ICONS.shuffle}</button>
        ${a.released && a.tracks.some(t => t.audio) ? '<button class="save-btn" id="albumSave"></button>' : ''}
        <button class="save-btn" id="albumShare" title="Share this album">${SHARE_SVG} Share</button>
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
  $('#albumShare').onclick = () => shareThing(a);
  $('#albumShuffle').onclick = () => {
    setShuffle(true);
    playAlbum(a, Math.floor(Math.random() * a.tracks.length));
  };
  main.querySelectorAll('[data-more]').forEach(b => b.onclick = e => { e.stopPropagation(); trackMenu(b, a, a.tracks[+b.dataset.more]); });
  $$('.track-row[data-i]').forEach(row => row.addEventListener('click', e => {
    if (e.target.closest('[data-dl], [data-like], [data-more]')) return;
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
  const h = location.hash;
  const m = h.match(/^#\/album\/([\w-]+)(?:\/t\/([\w-]+))?/);
  const pl = h.match(/^#\/playlist\/([\w-]+)/);
  if (m) { await showAlbum(m[1]); if (m[2]) flashTrack(m[2]); }
  else if (/^#\/downloads/.test(h)) showDownloads();
  else if (/^#\/library/.test(h)) showLibrary();
  else if (/^#\/liked/.test(h)) showList('liked');
  else if (pl) showList(pl[1]);
  else if (/^#\/artist/.test(h)) showArtist();
  else if (/^#\/search/.test(h)) showSearch();
  else if (/^#\/queue/.test(h)) showQueue();
  else if (/^#\/countdown\//.test(h)) showCountdown(h.split('/')[2]);
  else showHome();
  markNav();
  paintNotify();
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
  t.q = false; // a queued song is "used up" once it plays
  audio.dataset.fallback = '';
  if (!video.paused) video.pause();
  state.freshVideo = { autoplay };
  const vid = videoOn();
  const helper = navigator.serviceWorker && navigator.serviceWorker.controller;
  if (!helper && !navigator.onLine && isSaved(t.audio)) playSaved(t, autoplay && !vid);
  else { audio.src = t.audio; if (autoplay && !vid) audio.play().catch(() => {}); }
  renderNow();
  applyMode();
  highlightPlaying();
  renderSidebar();
  if (state.panelOpen) openPanel(true);
  if (/^#\/queue/.test(location.hash)) showQueue();
}

function togglePlay() {
  if (!current()) {
    const a = state.viewAlbum && state.viewAlbum.tracks ? state.viewAlbum : null;
    if (a) playAlbum(a, 0);
    else if (state.released[0]) api('/api/albums/' + state.released[0].id).then(x => playAlbum(x, 0));
    return;
  }
  const m = media();
  m.paused ? m.play().catch(() => {}) : m.pause();
}

function next(auto) {
  if (!state.queue.length) return;
  if (auto && state.repeat === 'one') { media().currentTime = 0; media().play().catch(() => {}); return; }
  let i;
  if (state.shuffle && state.queue.length > 1 && !(state.queue[state.index + 1] || {}).q) {
    do { i = Math.floor(Math.random() * state.queue.length); } while (i === state.index);
  } else i = state.index + 1;
  if (i >= state.queue.length) {
    if (state.repeat === 'all' || !auto) i = 0;
    else { media().pause(); media().currentTime = 0; return; }
  }
  loadTrack(i, true);
}

function prev() {
  if (!state.queue.length) return;
  if (media().currentTime > 3) { media().currentTime = 0; return; }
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
  $('#pArtist').textContent = byLine(t);
  $('#nowArtist').textContent = byLine(t);
  $('#nowCover').innerHTML = art(t.cover);
  $('#nowTitle').textContent = t.title;
  const link = $('#nowAlbumLink');
  link.textContent = t.albumTitle;
  link.href = `#/album/${t.albumId}`;
  document.title = `${t.title} · ${byLine(t)}`;
  renderUpNext();
  paintPlayerLike();
  if ('mediaSession' in navigator) {
    const cover = t.cover ? new URL(t.cover, location.href).href : new URL('icon-512.png', location.href).href;
    const type = /\.png/i.test(cover) ? 'image/png' : /\.webp/i.test(cover) ? 'image/webp' : 'image/jpeg';
    navigator.mediaSession.metadata = new MediaMetadata({
      title: t.title, artist: byLine(t), album: t.albumTitle,
      artwork: ['96x96', '192x192', '256x256', '384x384', '512x512'].map(sizes => ({ src: cover, sizes, type })),
    });
  }
}

function renderUpNext() {
  const box = $('#upNext');
  if (!state.queue.length) return;
  const queued = []; for (let k = state.index + 1; k < state.queue.length && state.queue[k].q; k++) queued.push(state.queue[k]);
  if (state.shuffle && !queued.length) { box.innerHTML = '<p class="muted" style="margin:0;font-size:14px">Shuffle is on — anything could be next 🎲</p>'; return; }
  const items = state.shuffle ? queued.slice(0, 5) : state.queue.slice(state.index + 1, state.index + 6);
  if (!items.length && state.repeat === 'all') items.push(state.queue[0]);
  box.innerHTML = items.map(t => `<div class="up-item" data-up="${state.queue.indexOf(t)}">${art(t.cover)}<div><b>${esc(t.title)}</b><small>${t.q ? '<span class="q-tag">Queued</span>' : ''}${esc(byLine(t))}${t.video ? ' · has video' : ''}</small></div></div>`).join('')
    || '<p class="muted" style="margin:0;font-size:14px">That\'s the last song.</p>';
}
$('#upNext').addEventListener('click', e => { const it = e.target.closest('[data-up]'); if (it) loadTrack(+it.dataset.up, true); });

function highlightPlaying() {
  const t = current();
  $$('.track-row[data-key]').forEach(r => {
    const on = !!t && r.dataset.key === `${t.albumId}:${t.id}`;
    r.classList.toggle('playing', on);
    r.classList.toggle('paused', on && media().paused);
  });
  $$('.track-row[data-tid]').forEach(r => {
    const on = !!t && r.dataset.tid === t.id && state.viewAlbum && state.viewAlbum.id === t.albumId;
    r.classList.toggle('playing', on);
    r.classList.toggle('paused', on && media().paused);
  });
  const ap = $('#albumPlay');
  if (ap) ap.innerHTML = t && state.viewAlbum && t.albumId === state.viewAlbum.id && !media().paused ? ICONS.pause : ICONS.play;
  const pl = !media().paused; $$('[data-play]').forEach(b => { b.innerHTML = t && b.dataset.play === t.albumId && pl ? ICONS.pause : ICONS.play; b.classList.toggle('on', !!t && b.dataset.play === t.albumId && pl); });
}

function setPlayIcon() {
  const playing = !media().paused;
  $('#playBtn').innerHTML = playing ? ICONS.pause : ICONS.play;
  $('#playBtn').title = playing ? 'Pause' : 'Play';
  highlightPlaying();
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
}

/* ---------------- song / video mode ---------------- */
function videoOn() { const t = current(); return !!(state.wantVideo && t && t.video && navigator.onLine); }
// whichever one is making the sound right now
function media() { return state.active === 'video' ? video : audio; }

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
  const fresh = state.freshVideo; state.freshVideo = null;
  if (on) {
    if (video.dataset.src !== t.video) { video.dataset.src = t.video; video.src = t.video; }
    if (fresh) { // new song in video mode: the whole video, intro scene and all
      audio.pause(); state.active = 'video';
      setVideoTime(0);
      if (fresh.autoplay) playVideo();
    } else if (state.active !== 'video') { // song -> video: jump to the same spot in the video
      const play = !audio.paused;
      audio.pause(); state.active = 'video';
      setVideoTime(songToVideo(t, audio.currentTime));
      if (play) playVideo();
    }
  } else if (state.active === 'video') { // video -> song: same spot in the song (during the intro scene: the song's start)
    const play = !video.paused;
    video.pause(); state.active = 'song';
    if (!fresh) {
      const go = () => { audio.currentTime = videoToSong(t, video.currentTime); if (play) audio.play().catch(() => {}); };
      audio.readyState >= 1 ? go() : audio.addEventListener('loadedmetadata', go, { once: true });
    } else if (fresh.autoplay) audio.play().catch(() => {});
  } else state.active = 'song';
  setPlayIcon(); updateSeek();
}
// Where the song is in the video, allowing for the intro (videoOffset) and any
// scenes in the middle where the music stops (videoGaps: [{at: video seconds, len: seconds}]).
function vGaps(t) { return (t.videoGaps || []).filter(g => g.len > 0).slice().sort((x, y) => x.at - y.at); }
function songToVideo(t, s) { let v = s + (t.videoOffset || 0); for (const g of vGaps(t)) { if (v >= g.at) v += g.len; else break; } return v; }
function videoToSong(t, v) {
  let shift = t.videoOffset || 0;
  for (const g of vGaps(t)) {
    if (v >= g.at + g.len) shift += g.len;
    else if (v >= g.at) return Math.max(0, g.at - shift); // in the scene: the song waits here
    else break;
  }
  return Math.max(0, v - shift);
}
function setVideoTime(s) {
  const go = () => { video.currentTime = Math.max(0, Math.min(s, (video.duration || s + 1) - 0.1)); };
  video.readyState >= 1 ? go() : video.addEventListener('loadedmetadata', go, { once: true });
}
function playVideo() {
  video.muted = audio.muted; video.volume = audio.volume;
  video.play().catch(() => { // the phone blocked it: keep the music going instead
    if (state.active !== 'video') return;
    state.wantVideo = false; applyMode(); audio.play().catch(() => {});
  });
}

function setMode(mode) {
  state.wantVideo = mode === 'video';
  applyMode();
  if (state.wantVideo) openPanel(true);
}

// The music video plays on its own, with its own sound (intro scenes included).
// videoOffset = seconds into the video where the song starts; it's only used to
// keep your place when you switch between Song and Video.
function syncVideo() { /* nothing to keep in step any more */ }
video.addEventListener('play', () => { if (state.active === 'video') setPlayIcon(); });
video.addEventListener('pause', () => { if (state.active === 'video') setPlayIcon(); });
video.addEventListener('timeupdate', () => { if (state.active === 'video') updateSeek(); });
video.addEventListener('loadedmetadata', () => { if (state.active === 'video') updateSeek(); });
video.addEventListener('ended', () => { if (state.active === 'video') next(true); });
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
  const m = media();
  const d = m.duration || (m === audio ? current()?.duration : 0) || 0;
  seek.value = d ? m.currentTime / d * 1000 : 0;
  paintRange(seek);
  $('#curTime').textContent = fmt(m.currentTime);
  $('#durTime').textContent = fmt(d);
}
seek.addEventListener('input', () => {
  seeking = true; paintRange(seek);
  $('#curTime').textContent = fmt(seek.value / 1000 * (media().duration || 0));
});
seek.addEventListener('change', () => {
  seeking = false;
  const m = media();
  if (m.duration) m.currentTime = seek.value / 1000 * m.duration;
});

audio.addEventListener('timeupdate', () => { if (state.active !== 'video') updateSeek(); });
audio.addEventListener('loadedmetadata', () => { if (state.active !== 'video') updateSeek(); });
audio.addEventListener('play', () => { if (state.active === 'video') { audio.pause(); return; } setPlayIcon(); });
audio.addEventListener('pause', () => { if (state.active !== 'video') setPlayIcon(); });
audio.addEventListener('ended', () => { if (state.active !== 'video') next(true); });

$('#playBtn').onclick = togglePlay;
$('#nextBtn').onclick = () => next(false);
$('#prevBtn').onclick = prev;
$('#shuffleBtn').onclick = () => setShuffle(!state.shuffle);
$('#repeatBtn').onclick = cycleRepeat;

const vol = $('#vol');
vol.value = localStorage.ftVol ?? 80;
function applyVol() {
  audio.volume = vol.value / 100;
  video.volume = audio.volume; video.muted = audio.muted;
  paintRange(vol);
  $('#muteBtn').innerHTML = audio.muted || +vol.value === 0 ? ICONS.mute : ICONS.vol;
  localStorage.ftVol = vol.value;
}
vol.addEventListener('input', () => { audio.muted = false; applyVol(); });
$('#muteBtn').onclick = () => { audio.muted = !audio.muted; applyVol(); };
applyVol();
paintRange(seek);

if ('mediaSession' in navigator) {
  navigator.mediaSession.setActionHandler('play', () => media().play().catch(() => {}));
  navigator.mediaSession.setActionHandler('pause', () => media().pause());
  navigator.mediaSession.setActionHandler('nexttrack', () => next(false));
  navigator.mediaSession.setActionHandler('previoustrack', prev);
  const safe = (name, fn) => { try { navigator.mediaSession.setActionHandler(name, fn); } catch { /* not supported */ } };
  safe('seekto', d => { if (d.seekTime != null) media().currentTime = d.seekTime; });
  safe('seekbackward', d => { const m = media(); m.currentTime = Math.max(0, m.currentTime - (d.seekOffset || 10)); });
  safe('seekforward', d => { const m = media(); m.currentTime = Math.min(m.duration || 0, m.currentTime + (d.seekOffset || 10)); });
  safe('stop', () => media().pause());
  let lastPos = 0;
  const pos = () => {
    const m = media();
    if (!navigator.mediaSession.setPositionState || !isFinite(m.duration) || Date.now() - lastPos < 1000) return;
    lastPos = Date.now();
    try { navigator.mediaSession.setPositionState({ duration: m.duration, position: Math.min(m.currentTime, m.duration), playbackRate: m.playbackRate || 1 }); } catch { /* ignore */ }
  };
  audio.addEventListener('timeupdate', pos);
  video.addEventListener('timeupdate', pos);
}
// keep the music going when the app is in the background (the muted video just catches up when you come back)
audio.setAttribute('playsinline', '');
audio.style.display = 'none';
document.body.appendChild(audio);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && state.active === 'video' && !video.paused) {
    state.bgFromVideo = true; state.wantVideo = false; applyMode();
  } else if (document.visibilityState === 'visible' && state.bgFromVideo) {
    state.bgFromVideo = false; state.wantVideo = true; applyMode();
  }
});

document.addEventListener('keydown', e => {
  if (e.target.closest('input, textarea, select') && e.target.type !== 'range') return;
  if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
  else if (e.code === 'ArrowRight' && e.shiftKey) next(false);
  else if (e.code === 'ArrowLeft' && e.shiftKey) prev();
  else if (e.code === 'ArrowRight') media().currentTime = Math.min(media().duration || 0, media().currentTime + 5);
  else if (e.code === 'ArrowLeft') media().currentTime = Math.max(0, media().currentTime - 5);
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
  const lib = /^#\/(library|liked|playlist|downloads)/.test(h), srch = /^#\/search/.test(h), home = !lib && !srch && !/^#\/(album|artist|queue|countdown)/.test(h);
  $$('.tabbar [data-tab]').forEach(el => el.classList.toggle('active', (el.dataset.tab === 'lib' && lib) || (el.dataset.tab === 'home' && home) || (el.dataset.tab === 'search' && srch)));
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

/* ======================= small icons ======================= */
const HEART_SVG = '<svg viewBox="0 0 24 24"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.1 5.2 3 1.6-1.9 3.1-3 5.2-3 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z"/></svg>';
const HEART_LINE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20s-7-4.3-8.9-8.6C1.7 8.2 3.6 5 6.9 5c2 0 3.4 1 5.1 2.9C13.7 6 15.1 5 17.1 5c3.3 0 5.2 3.2 3.8 6.4C19 15.7 12 20 12 20z"/></svg>';
const SHARE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M8 10H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-2"/></svg>';
const DOTS_SVG = '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';

/* ======================= NEW tags ======================= */
function isNew(a) { const age = serverNow() - new Date(a.releaseAt).getTime(); return a.released && age >= 0 && age < 14 * 864e5; }

/* ======================= little pop-up menu ======================= */
function closeMenu() { const m = $('#popMenu'); if (m) m.remove(); }
function openMenu(anchor, items, title) {
  closeMenu();
  const m = document.createElement('div');
  m.id = 'popMenu'; m.className = 'pop-menu';
  m.innerHTML = (title ? `<div class="pm-title">${title}</div>` : '') +
    items.map((it, i) => it ? `<button data-mi="${i}" ${it.danger ? 'class="danger"' : ''}>${it.icon ? `<span class="pm-ic">${it.icon}</span>` : ''}${esc(it.label)}</button>` : '<hr>').join('') +
    '<button class="pm-cancel" data-mi="x">Cancel</button>';
  document.body.appendChild(m);
  if (!matchMedia('(max-width: 760px)').matches && anchor) {
    const r = anchor.getBoundingClientRect();
    m.style.top = Math.min(window.innerHeight - m.offsetHeight - 10, r.bottom + 6) + 'px';
    m.style.left = Math.max(10, Math.min(window.innerWidth - m.offsetWidth - 10, r.right - m.offsetWidth)) + 'px';
  }
  m.onclick = e => {
    const b = e.target.closest('[data-mi]'); if (!b) return;
    closeMenu();
    if (b.dataset.mi !== 'x') items[+b.dataset.mi].run();
  };
  setTimeout(() => document.addEventListener('click', function off(e) { if (!e.target.closest('#popMenu')) { closeMenu(); document.removeEventListener('click', off, true); } }, true));
}

/* ======================= likes & playlists (saved on this device) ======================= */
function lib() {
  try { const x = JSON.parse(localStorage.ftLib || '{}'); return { liked: x.liked || [], playlists: x.playlists || [] }; }
  catch { return { liked: [], playlists: [] }; }
}
function saveLib(L) { localStorage.ftLib = JSON.stringify(L); }
const keyOf = (a, t) => `${a}:${t}`;
function isLiked(a, t) { return lib().liked.some(x => x.a === a && x.t === t); }
function toggleLike(a, t) {
  const L = lib();
  const on = isLiked(a, t);
  L.liked = on ? L.liked.filter(x => !(x.a === a && x.t === t)) : [{ a, t, at: Date.now() }].concat(L.liked);
  saveLib(L);
  $$(`[data-like="${keyOf(a, t)}"]`).forEach(b => paintLike(b, !on));
  paintPlayerLike();
  if (!on) toast('💗 Added to Liked Songs');
  if (/^#\/liked/.test(location.hash) || /^#\/library/.test(location.hash)) route(true);
}
function likeBtn(a, t) {
  const on = isLiked(a, t);
  return `<button class="icon-btn like-btn ${on ? 'on' : ''}" data-like="${keyOf(a, t)}" title="${on ? 'Remove from Liked Songs' : 'Like'}">${on ? HEART_SVG : HEART_LINE_SVG}</button>`;
}
function paintLike(b, on) { b.classList.toggle('on', on); b.innerHTML = on ? HEART_SVG : HEART_LINE_SVG; b.title = on ? 'Remove from Liked Songs' : 'Like'; }
function paintPlayerLike() {
  const t = current(), b = $('#pLike');
  b.classList.toggle('hidden', !t);
  if (t) { b.dataset.like = keyOf(t.albumId, t.id); paintLike(b, isLiked(t.albumId, t.id)); }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-like]');
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const [a, t] = b.dataset.like.split(':');
  toggleLike(a, t);
}, true);

function newPlaylist(name) {
  const L = lib();
  const pl = { id: Math.random().toString(36).slice(2, 10), name: name || `My playlist #${L.playlists.length + 1}`, items: [], at: Date.now() };
  L.playlists.push(pl); saveLib(L);
  return pl;
}
function addToPlaylist(pid, a, t) {
  const L = lib(); const pl = L.playlists.find(x => x.id === pid); if (!pl) return;
  if (pl.items.some(x => x.a === a && x.t === t)) { toast(`Already in "${pl.name}"`); return; }
  pl.items.push({ a, t }); saveLib(L);
  toast(`➕ Added to "${pl.name}"`);
}
function pickPlaylist(anchor, a, t) {
  const L = lib();
  openMenu(anchor, [
    { label: 'New playlist…', icon: '＋', run: () => { const n = prompt('Name your playlist:', `My playlist #${L.playlists.length + 1}`); if (n === null) return; const pl = newPlaylist(n.trim()); addToPlaylist(pl.id, a, t); } },
    ...L.playlists.map(pl => ({ label: pl.name, icon: '🎶', run: () => addToPlaylist(pl.id, a, t) })),
  ], 'Add to playlist');
}
function trackMenu(anchor, a, t, extra) {
  const liked = isLiked(a.id, t.id);
  openMenu(anchor, [
    { label: 'Play next', icon: '⏭', run: () => queueAdd(a, t, true) },
    { label: 'Add to queue', icon: '☰', run: () => queueAdd(a, t, false) },
    null,
    { label: liked ? 'Remove from Liked Songs' : 'Like', icon: liked ? '💔' : '💗', run: () => toggleLike(a.id, t.id) },
    { label: 'Add to playlist', icon: '➕', run: () => pickPlaylist(anchor, a.id, t.id) },
    { label: 'Share song', icon: '📤', run: () => shareThing(a, t) },
    { label: 'Go to album', icon: '💿', run: () => { location.hash = `#/album/${a.id}`; } },
    ...(extra || []),
  ], esc(t.title));
}

// turn saved {a, t} pairs into songs we can show and play (skips anything not out / removed)
function resolveItems(items) {
  return items.map(x => {
    const a = getAlbum(x.a);
    const t = a && !a.teaserOnly && a.tracks.find(y => y.id === x.t && y.audio);
    return t ? { ...t, albumId: a.id, albumTitle: a.title, cover: a.cover, album: a } : null;
  }).filter(Boolean);
}
function playItems(list, i) {
  let q = list;
  if (!navigator.onLine) q = list.filter(t => isSaved(t.audio));
  if (!q.length) { toast("You're offline — download the albums to play them without internet."); return; }
  const start = list[i] || q[0];
  state.queue = q.map(t => ({ ...t }));
  loadTrack(Math.max(0, state.queue.findIndex(t => t.albumId === start.albumId && t.id === start.id)), true);
}

function showLibrary() {
  state.viewAlbum = null;
  const L = lib();
  const liked = resolveItems(L.liked);
  const dls = savedList().length;
  const tile = (href, icon, title, sub, cls = '') => `<a class="lib-tile ${cls}" href="${href}"><span class="lib-ic">${icon}</span><span><b>${esc(title)}</b><small>${sub}</small></span></a>`;
  main.innerHTML = `
    <section class="shelf" style="padding-top:28px">
      <h2>📚 Your Library</h2>
      <p class="muted" style="margin:-6px 0 18px">Saved on this device.</p>
      <div class="lib-grid">
        ${tile('#/liked', '💗', 'Liked Songs', `${liked.length} song${liked.length === 1 ? '' : 's'}`, 'liked')}
        ${tile('#/downloads', '⬇️', 'Downloads', dls ? `${dls} song${dls === 1 ? '' : 's'} saved` : 'Play without internet')}
        ${L.playlists.map(pl => { const n = resolveItems(pl.items).length; return tile(`#/playlist/${pl.id}`, '🎶', pl.name, `Playlist · ${n} song${n === 1 ? '' : 's'}`); }).join('')}
        ${state.push ? '<button class="lib-tile" data-notify><span class="lib-ic">🔔</span><span><b>New music alerts</b><small>Get a notification when Finn drops music</small></span></button>' : ''}
        <button class="lib-tile new" id="libNew"><span class="lib-ic">＋</span><span><b>New playlist</b><small>Make your own mix</small></span></button>
      </div>
    </section>`;
  $('#libNew').onclick = () => { const n = prompt('Name your playlist:', `My playlist #${L.playlists.length + 1}`); if (n === null) return; const pl = newPlaylist(n.trim()); location.hash = `#/playlist/${pl.id}`; };
  markNav();
}

function showList(which) {
  state.viewAlbum = null;
  const L = lib();
  const isLikedList = which === 'liked';
  const pl = isLikedList ? null : L.playlists.find(x => x.id === which);
  if (!isLikedList && !pl) { main.innerHTML = '<div class="empty-page"><h2>Playlist not found</h2><p><a class="chip" href="#/library">Back to your library</a></p></div>'; return; }
  const list = resolveItems(isLikedList ? L.liked : pl.items);
  const total = list.reduce((n, t) => n + (t.duration || 0), 0);
  const rows = list.map((t, i) => `<div class="track-row with-art" data-li="${i}" data-key="${keyOf(t.albumId, t.id)}">
      <span class="num"><span class="n">${i + 1}</span><span class="pi">${ICONS.play}</span><span class="eq"><i></i><i></i><i></i></span></span>
      <span class="t">${art(t.cover)}<span><b>${esc(t.title)}</b><small>${isSaved(t.audio) ? '<span class="saved-dot">↓</span>' : ''}${esc(t.albumTitle)}</small></span></span>
      <span class="acts">${likeBtn(t.albumId, t.id)}<button class="icon-btn more-btn" data-lmore="${i}" title="More">${DOTS_SVG}</button></span>
      <span class="dur">${fmt(t.duration)}</span>
    </div>`).join('');
  main.innerHTML = `
    <div class="album-head list-head" id="albumHead">
      <div class="art list-art ${isLikedList ? 'liked' : ''}">${isLikedList ? HEART_SVG : '🎶'}</div>
      <div><span class="eyebrow">${isLikedList ? 'Your songs' : 'Playlist'}</span><h1>${esc(isLikedList ? 'Liked Songs' : pl.name)}</h1>
        <p>${list.length} song${list.length === 1 ? '' : 's'}${total ? `, <span class="muted">${fmtLong(total)}</span>` : ''}</p></div>
    </div>
    <div class="album-body">
      <div class="album-actions">
        ${list.length ? `<button class="big-play" id="listPlay" title="Play">${ICONS.play}</button><button class="ghost-icon ${state.shuffle ? 'on' : ''}" id="listShuffle" title="Shuffle play">${ICONS.shuffle}</button>` : ''}
        ${pl ? '<button class="save-btn" id="plRename">✏️ Rename</button><button class="save-btn danger-line" id="plDelete">🗑 Delete</button>' : ''}
      </div>
      ${list.length ? `<div class="tracks">${rows}</div>` : `<p class="empty">${isLikedList ? 'Tap the ♡ next to any song to save it here.' : 'Tap ⋯ next to any song and choose <b>Add to playlist</b>.'}</p>`}
    </div>`;
  highlightPlaying();
  if (list.length) {
    $('#listPlay').onclick = () => playItems(list, state.shuffle ? Math.floor(Math.random() * list.length) : 0);
    $('#listShuffle').onclick = () => { setShuffle(true); playItems(list, Math.floor(Math.random() * list.length)); };
  }
  if (pl) {
    $('#plRename').onclick = () => { const n = prompt('New name:', pl.name); if (!n || !n.trim()) return; const L2 = lib(); L2.playlists.find(x => x.id === pl.id).name = n.trim(); saveLib(L2); showList(pl.id); };
    $('#plDelete').onclick = () => { if (!confirm(`Delete the playlist "${pl.name}"? The songs stay on Finn Tunes.`)) return; const L2 = lib(); L2.playlists = L2.playlists.filter(x => x.id !== pl.id); saveLib(L2); location.hash = '#/library'; };
  }
  main.querySelectorAll('[data-lmore]').forEach(b => b.onclick = e => {
    e.stopPropagation();
    const t = list[+b.dataset.lmore];
    trackMenu(b, t.album, t, pl ? [{ label: 'Remove from this playlist', icon: '✕', danger: true, run: () => {
      const L2 = lib(); const p2 = L2.playlists.find(x => x.id === pl.id);
      p2.items = p2.items.filter(x => !(x.a === t.albumId && x.t === t.id)); saveLib(L2); showList(pl.id);
    } }] : []);
  });
  $$('.track-row[data-li]').forEach(row => row.addEventListener('click', e => {
    if (e.target.closest('[data-like], [data-lmore]')) return;
    const i = +row.dataset.li, t = list[i], cur = current();
    if (cur && cur.albumId === t.albumId && cur.id === t.id) return togglePlay();
    playItems(list, i);
  }));
  markNav();
}

/* ======================= share ======================= */
function siteBase() { return location.origin + location.pathname.replace(/[^/]*$/, ''); }
async function shareThing(a, t) {
  const url = siteBase() + 's/' + a.id + (t ? '-' + t.id : '') + '.html';
  const title = t ? `${t.title} — ${byLine(t)}` : `${a.title} — Finn Shapiro`;
  if (navigator.share) {
    try { await navigator.share({ title, text: t ? `Listen to "${t.title}"${featTxt(t)} by Finn Shapiro 🎵` : `Listen to "${a.title}" by Finn Shapiro 🎵`, url }); } catch { /* closed */ }
    return;
  }
  try { await navigator.clipboard.writeText(url); toast('🔗 Link copied — paste it anywhere!'); }
  catch { prompt('Copy this link:', url); }
}
function flashTrack(tid) {
  const row = main.querySelector(`.track-row[data-tid="${tid}"]`);
  if (!row) return;
  row.scrollIntoView({ block: 'center' });
  row.classList.add('flash');
  setTimeout(() => row.classList.remove('flash'), 2600);
}

/* ======================= remind me (calendar alarm) ======================= */
function remindMe(a, anchor) {
  const start = new Date(a.releaseAt), end = new Date(start.getTime() + 30 * 6e4);
  const z = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const url = siteBase() + '#/album/' + a.id;
  const what = `🎵 Finn Shapiro – "${a.title}" is out!`;
  const icsText = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Finn Tunes//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${a.id}@finn-tunes`, `DTSTAMP:${z(new Date())}`, `DTSTART:${z(start)}`, `DTEND:${z(end)}`,
    `SUMMARY:${what.replace(/[,;]/g, '\\$&')}`, `DESCRIPTION:Listen on Finn Tunes: ${url}`, `URL:${url}`,
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:"${a.title}" drops in 1 hour!`, 'END:VALARM',
    'BEGIN:VALARM', 'TRIGGER:PT0M', 'ACTION:DISPLAY', `DESCRIPTION:"${a.title}" is out now!`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  const apple = () => {
    if (isIOS()) { location.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(icsText); return; }
    const b = new Blob([icsText], { type: 'text/calendar' });
    const l = document.createElement('a'); l.href = URL.createObjectURL(b); l.download = `${a.title} drop.ics`; l.click();
    toast('📅 Open the file to add it to your calendar');
  };
  const google = () => window.open(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(what)}&dates=${z(start)}/${z(end)}&details=${encodeURIComponent('Listen on Finn Tunes: ' + url)}`, '_blank');
  openMenu(anchor, [
    { label: isIOS() ? 'Add to my iPhone/iPad calendar' : 'Apple / Outlook calendar', icon: '📅', run: apple },
    { label: 'Google Calendar', icon: '🗓️', run: google },
  ], `Remind me when "${esc(a.title)}" drops`);
}

/* ======================= artist page ======================= */
function hasAbout() { return !!(state.about && (state.about.photo || (state.about.bio || '').trim())); }
function artistLink() { return hasAbout() ? '<a class="artist-link" href="#/artist"><b>Finn Shapiro</b></a>' : '<b>Finn Shapiro</b>'; }
const bioHTML = t => esc(t || '').split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
function aboutCard() {
  const ab = state.about;
  const short = (ab.bio || '').trim().split(/\n/)[0].slice(0, 220);
  return `<section class="shelf"><h2>About</h2>
    <a class="about-card" href="#/artist">
      ${ab.photo ? `<img class="about-photo" src="${esc(ab.photo)}" alt="Finn Shapiro">` : '<div class="about-photo">♪</div>'}
      <div><b>Finn Shapiro</b>${short ? `<p class="muted">${esc(short)}${(ab.bio || '').trim().length > short.length ? '…' : ''}</p>` : ''}<span class="chip">Read more</span></div>
    </a></section>`;
}
function showArtist() {
  state.viewAlbum = null;
  if (!hasAbout()) { showHome(); return; }
  const ab = state.about;
  main.innerHTML = `
    <div class="artist-head">
      ${ab.photo ? `<img class="artist-photo" src="${esc(ab.photo)}" alt="Finn Shapiro">` : '<div class="artist-photo">♪</div>'}
      <div><span class="eyebrow">Artist</span><h1>Finn Shapiro</h1>
        <p class="muted">${state.released.length} album${state.released.length === 1 ? '' : 's'} · ${state.released.reduce((n, a) => n + a.trackCount, 0)} songs</p></div>
    </div>
    ${(ab.bio || '').trim() ? `<section class="shelf"><h2>About</h2><div class="bio">${bioHTML(ab.bio)}</div></section>` : ''}
    ${state.released.length ? `<section class="shelf"><h2>Albums</h2><div class="grid">${state.released.map(albumCard).join('')}</div></section>` : ''}
    <div style="height:32px"></div>`;
  markNav();
}


/* ======================= drop notifications (family) =======================
   No outside company: the phone's own push service (Apple / Google) delivers them,
   and Finn's GitHub helper sends them. A family member turns them on here, then
   texts Finn a code; Finn pastes it into the admin. */
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
async function sealForFinn(text) {
  const pub = await crypto.subtle.importKey('jwk', state.push.lockKey, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, new TextEncoder().encode(text));
  const ek = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, pub, await crypto.subtle.exportKey('raw', aes));
  return [b64u(ek), b64u(iv), b64u(ct)].join('.');
}
function myDeviceId() { if (!localStorage.ftDevice) localStorage.ftDevice = Math.random().toString(36).slice(2, 10); return localStorage.ftDevice; }
function deviceAdded() { return !!(state.push && (state.push.devices || []).some(d => d.id === myDeviceId())); }
async function pushSub() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}
async function paintNotify() {
  const btns = $$('[data-notify]');
  if (!btns.length) return;
  const sub = state.push ? await pushSub().catch(() => null) : null;
  const on = !!sub && deviceAdded(), waiting = !!sub && !on;
  btns.forEach(b => {
    const label = on ? '🔔 Notifications on' : waiting ? '🔔 Waiting for Finn' : (b.classList.contains('chip') ? '🔔 Get notified' : '🔔 Notify me');
    if (b.classList.contains('lib-tile')) { const sm = b.querySelector('small'); if (sm) sm.textContent = on ? "On — you'll get a ping for every drop" : waiting ? 'Almost done — send Finn your code' : 'Get a notification when Finn drops music'; }
    else b.innerHTML = label;
    b.classList.toggle('on', on);
  });
}
function codeModal(code) {
  const modal = $('#themeModal');
  modal.innerHTML = `<div class="modal-card ga-card">
      <div style="font-size:54px;line-height:1">🔔</div>
      <h3>Last step: send this to Finn</h3>
      <p class="ga-lead">Notifications are just for family, so Finn adds you by hand. Send Finn this code. Once Finn adds it, you're all set.</p>
      <textarea class="push-code" readonly rows="4">${esc(code)}</textarea>
      <button class="ga-ok" id="pcShare">📤 Send to Finn</button>
      <button class="ga-ok ghost" data-close>Done</button>
    </div>`;
  modal.classList.remove('hidden');
  modal.onclick = e => { if (e.target === modal || e.target.closest('[data-close]')) modal.classList.add('hidden'); };
  $('#pcShare').onclick = async () => {
    const text = `Add me to Finn Tunes notifications 🔔\n${code}`;
    if (navigator.share) { try { await navigator.share({ text }); } catch { /* closed */ } }
    else { try { await navigator.clipboard.writeText(code); toast('📋 Code copied — paste it in a text to Finn'); } catch { $('.push-code').select(); } }
  };
}
async function notifyMe() {
  if (isIOS() && !isStandalone()) {
    const modal = $('#themeModal');
    modal.innerHTML = `<div class="modal-card ga-card">
        <div style="font-size:54px;line-height:1">🔔</div>
        <h3>Get a ping when Finn drops music</h3>
        <p class="ga-lead">On iPhone and iPad, notifications only work in the Finn Tunes app.</p>
        ${step(1, 'Put Finn Tunes on your home screen (it takes 10 seconds).')}
        ${step(2, 'Open <b>Finn Tunes</b> from your home screen.')}
        ${step(3, 'Tap <b>🔔 Get notified</b> again and choose <b>Allow</b>.')}
        <button class="ga-ok" id="nGetApp">Show me how</button>
      </div>`;
    modal.classList.remove('hidden');
    modal.onclick = e => { if (e.target === modal) modal.classList.add('hidden'); };
    $('#nGetApp').onclick = () => getApp();
    return;
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { toast("This browser can't show notifications — try the Finn Tunes app."); return; }
  const existing = await pushSub().catch(() => null);
  if (existing && deviceAdded()) {
    if (!confirm('Turn off new-music notifications on this device?')) return;
    await existing.unsubscribe().catch(() => {});
    localStorage.removeItem('ftPushCode');
    toast('🔕 Notifications off'); paintNotify(); return;
  }
  if (existing && localStorage.ftPushCode) { codeModal(localStorage.ftPushCode); return; }
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') { toast("Notifications are blocked — turn them on for Finn Tunes in your device's Settings."); return; }
  try {
    const reg = await navigator.serviceWorker.register('sw.js');
    await navigator.serviceWorker.ready;
    const sub = existing || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(state.push.vapidPublic) });
    const code = 'FT1.' + myDeviceId() + '.' + await sealForFinn(JSON.stringify(sub));
    localStorage.ftPushCode = code;
    codeModal(code);
    paintNotify();
  } catch (e) { console.warn(e); toast("Couldn't turn on notifications on this device."); }
}
document.addEventListener('click', e => { if (e.target.closest('[data-notify]')) { e.preventDefault(); notifyMe(); } });

// when a scheduled "Coming soon" or a drop time arrives, show it without a refresh
let ftVisible = '';
setInterval(() => {
  if (!state.all) return;
  const key = state.all.map(a => a.id + (new Date(a.releaseAt).getTime() <= serverNow() ? 'r' : teaserLive(a) ? 't' : '-')).join();
  if (ftVisible && key !== ftVisible && !isAdminDevice()) loadAlbums().then(() => route(true)).catch(() => {});
  ftVisible = key;
}, 10000);

/* ======================= queue ======================= */
function queueAdd(a, t, nextUp) {
  if (!t || !t.audio) return;
  const item = { ...t, albumId: a.id, albumTitle: a.title, cover: a.cover, q: true };
  if (!current()) { state.queue = [item]; loadTrack(0, true); return; }
  let at = state.index + 1;
  if (!nextUp) while (at < state.queue.length && state.queue[at].q) at++;
  state.queue.splice(at, 0, item);
  renderUpNext();
  if (/^#\/queue/.test(location.hash)) showQueue();
  toast(nextUp ? `⏭ "${t.title}" plays next` : `☰ Added "${t.title}" to your queue`);
}
function showQueue() {
  state.viewAlbum = null;
  const t = current();
  if (!t) { main.innerHTML = '<div class="empty-page"><h2>☰ Your queue is empty</h2><p class="muted">Play something, or tap ⋯ next to a song and choose <b>Add to queue</b>.</p><p><a class="chip" href="#/">Go home</a></p></div>'; return; }
  const rest = state.queue.slice(state.index + 1).map((x, k) => ({ x, i: state.index + 1 + k }));
  const mine = []; for (const r of rest) { if (!r.x.q) break; mine.push(r); }
  const after = rest.slice(mine.length);
  const row = (x, i, btns) => `<div class="track-row with-art q-row ${i === state.index ? 'playing' : ''} ${i === state.index && media().paused ? 'paused' : ''}" data-qi="${i}">
      <span class="num"><span class="n">${i === state.index ? '' : '≡'}</span><span class="pi">${ICONS.play}</span><span class="eq"><i></i><i></i><i></i></span></span>
      <span class="t">${art(x.cover)}<span><b>${esc(x.title)}</b><small>${esc(byLine(x))} · ${esc(x.albumTitle || '')}</small></span></span>
      <span class="acts">${btns ? `<button class="icon-btn" data-qmv="-1" title="Move up">↑</button><button class="icon-btn" data-qmv="1" title="Move down">↓</button><button class="icon-btn" data-qrm title="Remove from queue">✕</button>` : ''}</span>
      <span class="dur">${fmt(x.duration)}</span>
    </div>`;
  main.innerHTML = `
    <section class="shelf queue-page" style="padding-top:28px">
      <h2>☰ Queue</h2>
      <h3 class="q-h">Now playing</h3>
      <div class="tracks">${row(t, state.index, false)}</div>
      ${mine.length ? `<h3 class="q-h">Next in your queue <button class="chip small" id="qClear">Clear</button></h3><div class="tracks">${mine.map(r => row(r.x, r.i, true)).join('')}</div>` : ''}
      ${after.length ? `<h3 class="q-h">${state.shuffle ? 'Then, shuffled from' : 'Next from'}: ${esc(t.albumTitle || 'this list')}</h3><div class="tracks">${after.slice(0, 50).map(r => row(r.x, r.i, true)).join('')}</div>` : ''}
      ${!mine.length && !after.length ? '<p class="muted">Nothing after this song. Tap ⋯ next to any song → <b>Add to queue</b>.</p>' : ''}
    </section>`;
  main.querySelectorAll('[data-qi]').forEach(r => r.onclick = e => {
    const i = +r.dataset.qi;
    const mv = e.target.closest('[data-qmv]'), rm = e.target.closest('[data-qrm]');
    if (rm) { state.queue.splice(i, 1); renderUpNext(); showQueue(); return; }
    if (mv) {
      const j = i + +mv.dataset.qmv;
      if (j <= state.index || j >= state.queue.length) return;
      [state.queue[i], state.queue[j]] = [state.queue[j], state.queue[i]];
      renderUpNext(); showQueue(); return;
    }
    if (i === state.index) togglePlay(); else loadTrack(i, true);
  });
  const c = $('#qClear');
  if (c) c.onclick = () => { state.queue = state.queue.filter((x, k) => k <= state.index || !x.q); renderUpNext(); showQueue(); };
  markNav();
}
$('#queueBtn').onclick = () => { location.hash = /^#\/queue/.test(location.hash) ? '#/' : '#/queue'; };
document.addEventListener('click', e => { if (e.target.closest('.q-link') && matchMedia('(max-width: 760px)').matches) openPanel(false); });

/* ======================= search ======================= */
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
function showSearch() {
  state.viewAlbum = null;
  main.innerHTML = `
    <section class="shelf search-page" style="padding-top:28px">
      <h2>🔍 Search</h2>
      <div class="search-wrap"><input type="search" id="searchBox" class="search-box" placeholder="Songs, albums or artists" autocomplete="off" enterkeyhint="search" value="${esc(state.lastQ || '')}"><button class="search-x ${state.lastQ ? '' : 'hidden'}" id="searchX" aria-label="Clear">✕</button></div>
      <div id="searchOut"></div>
    </section>`;
  const box = $('#searchBox'), out = $('#searchOut'), x = $('#searchX');
  let songs = [];
  function paint() {
    const q = norm(box.value);
    x.classList.toggle('hidden', !box.value);
    const pool = state.released.concat(state.upcoming);
    if (!q) {
      out.innerHTML = `<p class="muted" style="margin:16px 0">Type a song or album name.</p><h3 class="q-h">All albums</h3><div class="grid">${pool.map(albumCard).join('')}</div>`;
      return;
    }
    const words = q.split(' ');
    const hit = s => { const n = norm(s); return words.every(w => n.includes(w)); };
    const albums = pool.filter(a => hit(a.title));
    songs = [];
    for (const a of state.released) a.tracks.forEach((t, i) => { if (t.audio && hit(`${t.title} ${t.feat || ''} ${a.title} Finn Shapiro`)) songs.push({ ...t, albumId: a.id, albumTitle: a.title, cover: a.cover, album: a, ai: i }); });
    // best matches first: title starts with the search, then title contains it
    const score = t => (norm(t.title).startsWith(q) ? 0 : hit(t.title) ? 1 : hit(t.feat) ? 2 : 3);
    songs.sort((p, r) => score(p) - score(r));
    const rows = songs.slice(0, 40).map((t, i) => `<div class="track-row with-art" data-si="${i}" data-key="${keyOf(t.albumId, t.id)}">
        <span class="num"><span class="n">${i + 1}</span><span class="pi">${ICONS.play}</span><span class="eq"><i></i><i></i><i></i></span></span>
        <span class="t">${art(t.cover)}<span><b>${esc(t.title)}</b><small>${esc(byLine(t))} · ${esc(t.albumTitle)}</small></span></span>
        <span class="acts">${likeBtn(t.albumId, t.id)}<button class="icon-btn more-btn" data-smore="${i}" title="More">${DOTS_SVG}</button></span>
        <span class="dur">${fmt(t.duration)}</span>
      </div>`).join('');
    out.innerHTML = (songs.length ? `<h3 class="q-h">Songs</h3><div class="tracks">${rows}</div>` : '')
      + (albums.length ? `<h3 class="q-h">Albums</h3><div class="grid">${albums.map(albumCard).join('')}</div>` : '')
      + (!songs.length && !albums.length ? `<p class="muted" style="margin:16px 0">Nothing found for "${esc(box.value.trim())}". Check the spelling?</p>` : '');
    tickCountdowns();
    highlightPlaying();
  }
  out.onclick = e => {
    const more = e.target.closest('[data-smore]');
    if (more) { e.stopPropagation(); const t = songs[+more.dataset.smore]; trackMenu(more, t.album, t); return; }
    const row = e.target.closest('[data-si]');
    if (!row || e.target.closest('[data-like]')) return;
    const t = songs[+row.dataset.si], cur = current();
    if (cur && cur.albumId === t.albumId && cur.id === t.id) return togglePlay();
    playAlbum(t.album, t.ai); // plays the song, then the rest of its album
  };
  box.oninput = () => { state.lastQ = box.value; paint(); };
  box.onkeydown = e => { if (e.key === 'Enter') box.blur(); };
  x.onclick = () => { box.value = ''; state.lastQ = ''; paint(); box.focus(); };
  paint();
  if (!matchMedia('(pointer: coarse)').matches || !box.value) setTimeout(() => box.focus(), 60);
  markNav();
}

/* ======================= big countdown page (to share before a drop) ======================= */
function showCountdown(id) {
  const a = getAlbum(id);
  if (!a) { showHome(); return; }
  if (a.released && !a.teaserOnly) { location.replace(`#/album/${id}`); return; }
  state.viewAlbum = null;
  main.innerHTML = `
    <section class="cd-page">
      <div class="cd-bg">${art(a.cover)}</div>
      <div class="cd-inner">
        ${art(a.cover)}
        <span class="eyebrow">New album · Finn Shapiro</span>
        <h1>${esc(a.title)}</h1>
        <div class="cd-clock" data-cd="${a.releaseAt}"><div><b data-u="d">0</b><small>days</small></div><div><b data-u="h">00</b><small>hours</small></div><div><b data-u="m">00</b><small>mins</small></div><div><b data-u="s">00</b><small>secs</small></div></div>
        <span class="hidden" data-countdown="${a.releaseAt}"></span>
        <p class="muted">Drops ${longDate(a.releaseAt)}</p>
        <div class="soon-actions">
          ${state.push ? '<button class="save-btn remind" data-notify>🔔 Notify me</button>' : ''}
          <button class="save-btn ${state.push ? '' : 'remind'}" id="cdRemind">⏰ ${state.push ? 'Add to calendar' : 'Remind me'}</button>
          <button class="save-btn" id="cdShare">${SHARE_SVG} Share</button>
          <a class="save-btn" href="#/album/${a.id}">🎵 See tracklist</a>
        </div>
      </div>
    </section>`;
  $('#cdRemind').onclick = e => remindMe(a, e.currentTarget);
  $('#cdShare').onclick = () => shareThing(a);
  tickClock();
  markNav();
}
function tickClock() {
  $$('[data-cd]').forEach(el => {
    const ms = Math.max(0, new Date(el.dataset.cd) - serverNow());
    const v = { d: Math.floor(ms / 864e5), h: Math.floor(ms % 864e5 / 36e5), m: Math.floor(ms % 36e5 / 6e4), s: Math.floor(ms % 6e4 / 1e3) };
    for (const u in v) { const b = el.querySelector(`[data-u="${u}"]`); if (b) b.textContent = u === 'd' ? v[u] : String(v[u]).padStart(2, '0'); }
  });
}
setInterval(tickClock, 1000);
