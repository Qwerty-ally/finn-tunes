/* Finn Tunes — admin page (open the site with #admin at the end of the link).
 * Unlocking needs your "secret code": a GitHub token that can edit this site's repo.
 * Everything you upload is saved straight into the GitHub repo, and GitHub Pages
 * puts it live about a minute later. */
(() => {
  const API = localStorage.ftApiBase || 'https://api.github.com';
  const MAX_MB = 95; // GitHub refuses files over 100 MB
  const root = document.getElementById('adminRoot');
  const A = {
    token: localStorage.ftToken || '', owner: '', repo: '', branch: 'main',
    data: null, published: null, files: new Map(), deletes: new Set(),
    openAlbums: new Set(), busy: false, urls: new Map(), started: false, extra: {},
  };
  try { Object.assign(A, JSON.parse(localStorage.ftRepo || '{}')); } catch { /* ignore */ }

  const rid = () => [...crypto.getRandomValues(new Uint8Array(6))].map(b => b.toString(16).padStart(2, '0')).join('');
  const clone = o => JSON.parse(JSON.stringify(o));
  const extOf = name => ((name || '').toLowerCase().match(/\.[a-z0-9]{1,8}$/) || [''])[0];
  const prettyName = f => f.replace(/\.[^.]+$/, '').replace(/^\s*\d+\s*[-_.)]*\s*/, '').replace(/_/g, ' ').trim() || 'Untitled';
  const norm = s => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '');
  const toLocalInput = iso => { const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
  const fromLocalInput = v => (v ? new Date(v) : new Date()).toISOString();
  const isOut = a => new Date(a.releaseAt) <= new Date();
  const mb = f => (f.size / 1048576).toFixed(1) + ' MB';

  function guessRepo() {
    const m = location.hostname.match(/^([\w-]+)\.github\.io$/i);
    const seg = location.pathname.split('/').filter(Boolean)[0];
    return m ? { owner: m[1], repo: seg || `${m[1]}.github.io` } : { owner: A.owner || '', repo: A.repo || 'finn-tunes' };
  }

  // A file you just picked (not published yet) plays from your computer; otherwise from the site.
  function src(path) {
    if (!path) return '';
    if (A.files.has(path)) {
      if (!A.urls.has(path)) A.urls.set(path, URL.createObjectURL(A.files.get(path)));
      return A.urls.get(path);
    }
    return path;
  }

  /* ---------------- GitHub ---------------- */
  function ghError(status, message) {
    if (status === 401) return 'That secret code didn\'t work (the token is wrong or expired).';
    if (status === 403 || status === 404) return `Your secret code can't change ${A.owner}/${A.repo}. Make sure the token has "Contents: Read and write" for that repo. (${message || status})`;
    if (status === 409) return 'The repo is empty — upload the Finn Tunes site files to it first.';
    if (status === 422) return 'GitHub rejected the upload: ' + (message || 'invalid data') + '. Files must be under 100 MB.';
    return `GitHub error ${status}: ${message || 'unknown'}`;
  }

  async function gh(path, opts = {}) {
    const url = `${API}/repos/${A.owner}/${A.repo}${path ? '/' + path : ''}`;
    const r = await fetch(url, {
      method: opts.method || 'GET', cache: 'no-store',
      headers: {
        Authorization: `Bearer ${A.token}`,
        Accept: opts.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (opts.allow404 && r.status === 404) return null;
    if (!r.ok) { let m = ''; try { m = (await r.json()).message; } catch { /* ignore */ } throw new Error(ghError(r.status, m)); }
    return opts.raw ? r.text() : r.json();
  }

  function readBase64(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(',')[1] || '');
      fr.onerror = () => rej(new Error('Could not read ' + file.name));
      fr.readAsDataURL(file);
    });
  }

  async function uploadBlob(file, onProgress) {
    const b64 = await readBase64(file);
    return new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open('POST', `${API}/repos/${A.owner}/${A.repo}/git/blobs`);
      x.setRequestHeader('Authorization', `Bearer ${A.token}`);
      x.setRequestHeader('Accept', 'application/vnd.github+json');
      x.setRequestHeader('Content-Type', 'application/json');
      x.upload.onprogress = e => e.lengthComputable && onProgress(e.loaded / e.total);
      x.onload = () => {
        let d = {}; try { d = JSON.parse(x.responseText); } catch { /* ignore */ }
        x.status < 300 ? res(d.sha) : rej(new Error(ghError(x.status, d.message)));
      };
      x.onerror = () => rej(new Error('Network error while uploading ' + file.name));
      x.send('{"encoding":"base64","content":"' + b64 + '"}');
    });
  }

  // One publish = one commit containing every new file, every removed file and the new albums.json.
  async function publish(message) {
    if (A.busy) return;
    A.busy = true; A.lastMsg = message; A.badToken = false;
    renderBar('Publishing…', 0);
    try {
      const ref = await gh(`git/ref/heads/${A.branch}`);
      const base = ref.object.sha;
      const baseCommit = await gh(`git/commits/${base}`);
      const tree = [];
      const files = [...A.files.entries()].filter(([p]) => JSON.stringify(A.data).includes(p)).concat(Object.entries(A.extraFiles || {}));
      const total = files.reduce((n, [, f]) => n + f.size, 0) || 1;
      let done = 0;
      for (const [path, file] of files) {
        const sha = await uploadBlob(file, p => renderBar(`Uploading ${file.name}…`, (done + p * file.size) / total));
        done += file.size;
        tree.push({ path, mode: '100644', type: 'blob', sha });
      }
      renderBar('Saving album info…', 1);
      for (const path of A.deletes) tree.push({ path, mode: '100644', type: 'blob', sha: null });
      tree.push({ path: 'data/albums.json', mode: '100644', type: 'blob', content: JSON.stringify(A.data, null, 2) + '\n' });
      for (const [path, content] of Object.entries(A.extra)) tree.push({ path, mode: '100644', type: 'blob', content });
      for (const { path, content } of sharePages()) tree.push({ path, mode: '100644', type: 'blob', content });
      const newTree = await gh('git/trees', { method: 'POST', body: { base_tree: baseCommit.tree.sha, tree } });
      const commit = await gh('git/commits', { method: 'POST', body: { message, tree: newTree.sha, parents: [base] } });
      await gh(`git/refs/heads/${A.branch}`, { method: 'PATCH', body: { sha: commit.sha } });
      A.published = clone(A.data);
      if (A.data.theme) FTTheme.setSiteDefault(A.data.theme);
      A.files.clear();
      A.deletes.clear();
      A.extra = {}; A.extraFiles = {};
      A.busy = false;
      renderList();
      renderBar('✅ Published! Your site updates in about a minute.', null, 'good');
      return true;
    } catch (e) {
      A.busy = false;
      A.badToken = /didn't work/.test(e.message);
      renderBar(A.badToken ? "GitHub didn't accept the key saved on this device. Press 🔑 Fix it (nothing gets lost)" : e.message, null, 'error');
      return false;
    }
  }

  const dirty = () => A.data && (JSON.stringify(A.data) !== JSON.stringify(A.published) || A.files.size > 0 || A.deletes.size > 0 || Object.keys(A.extra).length > 0);
  window.addEventListener('beforeunload', e => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  function stage(file, albumId) {
    const path = `media/${albumId}/${rid()}${extOf(file.name)}`;
    A.files.set(path, file);
    return path;
  }
  function unstage(path) {
    if (!path) return;
    if (A.files.has(path)) A.files.delete(path);
    else A.deletes.add(path);
  }
  function tooBig(file) {
    if (file.size > MAX_MB * 1048576) {
      alert(`"${file.name}" is ${mb(file)}. GitHub only allows files under 100 MB — make it smaller first (for videos, HandBrake's "Fast 1080p" preset works well).`);
      return true;
    }
    return false;
  }
  const getDuration = file => new Promise(res => {
    const el = document.createElement(file.type.startsWith('video') ? 'video' : 'audio');
    const u = URL.createObjectURL(file);
    el.preload = 'metadata';
    el.onloadedmetadata = () => { res(isFinite(el.duration) ? Math.round(el.duration * 10) / 10 : 0); URL.revokeObjectURL(u); };
    el.onerror = () => { res(0); URL.revokeObjectURL(u); };
    el.src = u;
  });

  function normalize(a) {
    if (!a.discs || !a.discs.length) a.discs = [{ id: rid(), label: 'Disc 1' }];
    const ids = a.discs.map(d => d.id);
    a.tracks.forEach(t => { if (!ids.includes(t.disc)) t.disc = ids[0]; });
    a.tracks = a.tracks.map((t, i) => [t, i]).sort((x, y) => ids.indexOf(x[0].disc) - ids.indexOf(y[0].disc) || x[1] - y[1]).map(x => x[0]);
  }

  /* ---------------- screens ---------------- */
  function shell(inner) {
    root.innerHTML = `
      <header class="admin-top">
        <a href="#/" class="logo"><span class="logo-mark">♪</span> Finn Tunes</a><span class="badge">Admin</span>
        <span class="spacer"></span>
        <a class="btn small" href="#/">View site</a>
        ${A.data ? '<button class="btn small" id="ftLock">Lock</button>' : ''}
      </header>
      <main class="admin-main">${inner}</main>
      <div id="syncModal" class="modal hidden"></div>`;
    const lockBtn = document.getElementById('ftLock');
    if (lockBtn) lockBtn.onclick = () => {
      if (dirty() && !confirm('You have unpublished changes. Lock anyway and lose them?')) return;
      localStorage.removeItem('ftToken');
      A.token = ''; A.data = null; A.extra = {}; A.files.clear(); A.deletes.clear();
      showLogin();
    };
  }

  /* ---------------- secret code ----------------
   * The GitHub token is locked (AES-GCM, key from PBKDF2 of your code) and saved as
   * data/admin-key.json in the site. Typing the code unlocks it in your browser. */
  const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); }); return btoa(s); };
  const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  async function keyFrom(code, salt, iter) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function lockSecret(code, obj) {
    const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), iter = 600000;
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(code, salt, iter), new TextEncoder().encode(JSON.stringify(obj)));
    return JSON.stringify({ v: 1, iter, salt: b64(salt), iv: b64(iv), data: b64(ct) }, null, 2) + '\n';
  }
  async function openSecret(code, f) {
    const k = await keyFrom(code, unb64(f.salt), f.iter);
    try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) }, k, unb64(f.data)))); }
    catch { throw new Error('Wrong code.'); }
  }
  const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

  function showLogin(error, mode) {
    const g = guessRepo();
    if (mode === 'setup') {
      shell(`
        <form class="panel login" id="ftSetup" style="max-width:460px">
          <h2>🔧 Set up your secret code</h2>
          <p class="hint" style="margin:0">Do this once. Paste your GitHub token, pick a code, and from then on the code is all you need to unlock the admin.</p>
          <label class="f">GitHub token<input type="password" id="suToken" autocomplete="off" placeholder="github_pat_…" required></label>
          <div class="f">GitHub repo
            <div style="display:flex;gap:8px">
              <input type="text" id="suOwner" placeholder="your-github-name" value="${esc(g.owner)}" required>
              <input type="text" id="suRepo" placeholder="finn-tunes" value="${esc(g.repo)}" required>
            </div></div>
          <label class="f">Your secret code<input type="password" id="suCode" autocomplete="new-password" required minlength="4"></label>
          <label class="f">Type the code again<input type="password" id="suCode2" autocomplete="new-password" required></label>
          <button class="btn primary" id="suGo">Save code &amp; unlock</button>
          <p class="msg error" id="suMsg" style="margin:0">${esc(error || '')}</p>
          <a href="#admin" class="hint" id="suBack">← Back</a>
          <details><summary class="hint">How do I get a GitHub token?</summary>
            <ol class="hint">
              <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">GitHub → Fine-grained tokens → Generate new token</a>.</li>
              <li>Name it "Finn Tunes admin". Set <b>Expiration</b> to as long as it allows.</li>
              <li><b>Repository access</b> → <b>Only select repositories</b> → your finn-tunes repo.</li>
              <li><b>Permissions → Repository permissions → Contents</b> → <b>Read and write</b>.</li>
              <li>Generate it, copy it, paste it above.</li>
            </ol>
          </details>
        </form>`);
      document.getElementById('suBack').onclick = e => { e.preventDefault(); showLogin(); };
      document.getElementById('ftSetup').onsubmit = async e => {
        e.preventDefault();
        const msg = document.getElementById('suMsg'), btn = document.getElementById('suGo');
        const code = document.getElementById('suCode').value;
        if (code !== document.getElementById('suCode2').value) { msg.textContent = 'The two codes don\'t match.'; return; }
        btn.disabled = true; btn.textContent = 'Checking…';
        A.token = document.getElementById('suToken').value.trim();
        A.owner = document.getElementById('suOwner').value.trim();
        A.repo = document.getElementById('suRepo').value.trim();
        try {
          await unlock();
          localStorage.ftToken = A.token;
          A.extra['data/admin-key.json'] = await lockSecret(code, { token: A.token, owner: A.owner, repo: A.repo });
          renderBar();
          await publish('Set admin code');
        } catch (err) {
          A.token = ''; A.data = null;
          showLogin(err.message, 'setup');
        }
      };
      return;
    }
    shell(`
      <form class="panel login" id="ftLogin">
        <h2>🔒 Admin</h2>
        <label class="f">Secret code<input type="password" id="ftCode" autocomplete="current-password" required></label>
        <button class="btn primary" id="ftUnlock">Unlock</button>
        <p class="msg error" id="ftLoginMsg" style="margin:0">${esc(error || '')}</p>
        <a href="#admin" class="hint" id="ftSetupLink">First time here, or want a new code? Set it up →</a>
      </form>`);
    document.getElementById('ftSetupLink').onclick = e => { e.preventDefault(); showLogin('', 'setup'); };
    document.getElementById('ftLogin').onsubmit = async e => {
      e.preventDefault();
      const btn = document.getElementById('ftUnlock'), msg = document.getElementById('ftLoginMsg');
      btn.disabled = true; btn.textContent = 'Unlocking…';
      try {
        const r = await fetch('data/admin-key.json?t=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw new Error('No secret code is set up on this site yet — use "Set it up" below.');
        const secret = await openSecret(document.getElementById('ftCode').value, await r.json());
        A.token = secret.token; A.owner = secret.owner; A.repo = secret.repo;
        await unlock();
        localStorage.ftToken = A.token;
      } catch (err) {
        A.token = '';
        msg.textContent = /401/.test(err.message) || /didn't work/.test(err.message)
          ? 'The code is right, but the GitHub token inside it has expired. Use "Set it up" with a new token.'
          : err.message;
        btn.disabled = false; btn.textContent = 'Unlock';
      }
    };
  }

  async function unlock() {
    if (!A.owner || !A.repo) throw new Error('Fill in your GitHub name and repo name.');
    const info = await gh('');
    if (info.permissions && !info.permissions.push) throw new Error('That GitHub account can\'t edit this repo.');
    A.branch = info.default_branch || 'main';
    localStorage.ftRepo = JSON.stringify({ owner: A.owner, repo: A.repo });
    const raw = await gh(`contents/data/albums.json?ref=${A.branch}`, { raw: true, allow404: true });
    const data = raw ? JSON.parse(raw) : { artist: 'Finn Shapiro', albums: [] };
    data.artist = 'Finn Shapiro';
    data.albums = data.albums || [];
    data.albums.forEach(normalize);
    A.data = data;
    A.published = clone(data);
    showDashboard();
  }

  function showDashboard() {
    shell(`
      ${isLocal ? `<div class="panel"><h2>⬆️ Put the site on GitHub</h2>
        <p class="hint" style="margin:0 0 14px">You're running Finn Tunes from this computer. This uploads the site's own files (pages, code, styles) to <b>${esc(A.owner)}/${esc(A.repo)}</b> so GitHub Pages can show it. Use it again any time the site code changes.</p>
        <button class="btn primary" id="ftSiteUp">Upload site files</button> <span class="msg" id="ftSiteMsg"></span></div>` : ''}
      <div class="panel" id="ftNew"></div>
      <h2 class="section-h">Your albums</h2>
      <div id="ftList"></div>
      <h2 class="section-h">🔔 Family notifications</h2>
      <div class="panel" id="ftPush"></div>
      <h2 class="section-h">About you</h2>
      <div class="panel" id="ftAbout"></div>
      <h2 class="section-h">Site theme</h2>
      <div class="panel" id="ftTheme"></div>
      <div class="pub-bar hidden" id="ftBar"></div>`);
    newAlbumForm(document.getElementById('ftNew'));
    themePanel();
    aboutPanel();
    pushPanel();
    const up = document.getElementById('ftSiteUp');
    if (up) up.onclick = async () => {
      const msg = document.getElementById('ftSiteMsg');
      up.disabled = true; msg.textContent = 'Reading files…';
      try {
        A.extraFiles = {};
        for (const f of ['icon-192.png', 'icon-512.png', 'apple-touch-icon.png']) {
          const r = await fetch(f + '?t=' + Date.now(), { cache: 'no-store' });
          if (!r.ok) throw new Error('Could not read ' + f);
          A.extraFiles[f] = new File([await r.blob()], f, { type: 'image/png' });
        }
        for (const f of ['index.html', 'app.js', 'admin.js', 'icons.js', 'themes.js', 'style.css', 'manifest.json', 'sw.js', 'finn-widget.js', 'README.md', 'media/.gitkeep']) {
          const r = await fetch(f + '?t=' + Date.now(), { cache: 'no-store' });
          if (!r.ok) throw new Error('Could not read ' + f);
          let text = await r.text();
          // stamp a new version on the page's files so browsers fetch the update right away
          if (f === 'index.html') {
            text = text.replace(/\?v=[\w]+/g, '?v=' + Date.now().toString(36));
            const owner = A.owner.toLowerCase();
            const base = A.repo.toLowerCase() === `${owner}.github.io` ? `https://${owner}.github.io/` : `https://${owner}.github.io/${A.repo}/`;
            text = text.replace(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${base}icon-512.png">`);
          }
          A.extra[f] = text;
        }
        msg.textContent = '';
        if (await publish('Upload Finn Tunes site')) msg.textContent = '✅ Site files uploaded!';
      } catch (err) { msg.textContent = err.message; }
      up.disabled = false;
    };
    renderList();
    renderBar();
    bindList();
  }

  function renderBar(text, progress, kind) {
    const bar = document.getElementById('ftBar');
    if (!bar) return;
    const show = A.busy || dirty() || text;
    bar.classList.toggle('hidden', !show);
    if (!show) return;
    if (A.busy) {
      bar.innerHTML = `<span class="msg">${esc(text || 'Publishing…')}</span><div class="progress"><div style="width:${Math.round((progress || 0) * 100)}%"></div></div>`;
      return;
    }
    const pend = dirty();
    bar.innerHTML = `
      <span class="msg ${kind || ''}">${esc(text || '')}${pend ? `${text ? ' — ' : ''}You have unpublished changes${A.files.size ? ` (${A.files.size} file${A.files.size > 1 ? 's' : ''} to upload)` : ''}.` : ''}</span>
      ${A.badToken ? '<button class="btn primary" id="ftFixKey">🔑 Fix it</button>' : ''}${pend ? `<button class="btn small" id="ftDiscard">Undo changes</button><button class="btn ${A.badToken ? '' : 'primary'}" id="ftPublish">Publish</button>` : '<button class="btn small" id="ftHideBar">OK</button>'}`;
    const fk = document.getElementById('ftFixKey');
    if (fk) fk.onclick = fixKey;
    const p = document.getElementById('ftPublish');
    if (p) p.onclick = () => publish('Update albums');
    const d = document.getElementById('ftDiscard');
    if (d) d.onclick = () => {
      if (!confirm('Undo every change since you last published?')) return;
      A.data = clone(A.published); A.files.clear(); A.deletes.clear(); A.extra = {};
      FTTheme.preview(A.data.theme || FTTheme.siteDefault); themePanel(); aboutPanel(); pushPanel();
      renderList(); renderBar();
    };
    const h = document.getElementById('ftHideBar');
    if (h) h.onclick = () => renderBar();
  }

  const annAt = (dv, tv) => { const d = dv ? new Date(dv + 'T' + (tv || '00:00')) : null; return d && !isNaN(d) ? { announceAt: d.toISOString() } : {}; };

  /* ---------------- fix an old / expired GitHub key without losing changes ---------------- */
  function fixKey() {
    const m = document.createElement('div');
    m.className = 'modal'; m.id = 'ftKeyModal';
    const close = () => m.remove();
    const step1 = () => {
      m.innerHTML = `<form class="modal-card" id="fkForm" style="max-width:440px">
          <h3 style="margin:0">🔑 Unlock again</h3>
          <p class="hint" style="margin:0">This device was using an old key. Type your secret code and Finn Tunes will grab the newest one, then publish. Your changes stay.</p>
          <label class="f">Secret code<input type="password" id="fkCode" autocomplete="current-password" required></label>
          <p class="msg error" id="fkMsg" style="margin:0"></p>
          <div class="modal-foot"><button class="btn" type="button" data-x>Cancel</button><button class="btn primary" id="fkGo">Unlock &amp; publish</button></div>
        </form>`;
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('#fkForm').onsubmit = async e => {
        e.preventDefault();
        const msg = m.querySelector('#fkMsg'), btn = m.querySelector('#fkGo');
        btn.disabled = true; btn.textContent = 'Checking…'; msg.textContent = '';
        try {
          const r = await fetch('data/admin-key.json?t=' + Date.now(), { cache: 'no-store' });
          if (!r.ok) throw new Error('No secret code is set up on this site yet.');
          const code = m.querySelector('#fkCode').value;
          const secret = await openSecret(code, await r.json());
          A.token = secret.token;
          try { await gh(''); } catch (err) { if (/didn't work/.test(err.message)) return step2(code); throw err; }
          localStorage.ftToken = A.token;
          close();
          await publish(A.lastMsg || 'Update albums');
        } catch (err) { msg.textContent = err.message; btn.disabled = false; btn.textContent = 'Unlock & publish'; }
      };
    };
    const step2 = code => {
      m.innerHTML = `<form class="modal-card" id="fkForm2" style="max-width:480px">
          <h3 style="margin:0">⏰ Your GitHub key ran out</h3>
          <p class="hint" style="margin:0">GitHub keys stop working after a while. Make a fresh one — your changes stay right here.</p>
          <ol class="hint" style="margin:0;padding-left:20px;line-height:1.6">
            <li>Open <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">your GitHub tokens</a>.</li>
            <li>Click <b>Finn Tunes admin</b>, then <b>Regenerate token</b>. Pick the longest time it allows.</li>
            <li>Copy the new token and paste it below. (Don't send it to anyone.)</li>
          </ol>
          <label class="f">New GitHub token<input type="password" id="fkTok" autocomplete="off" placeholder="github_pat_…" required></label>
          <p class="msg error" id="fkMsg2" style="margin:0"></p>
          <div class="modal-foot"><button class="btn" type="button" data-x>Cancel</button><button class="btn primary" id="fkGo2">Save &amp; publish</button></div>
        </form>`;
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('#fkForm2').onsubmit = async e => {
        e.preventDefault();
        const msg = m.querySelector('#fkMsg2'), btn = m.querySelector('#fkGo2');
        btn.disabled = true; btn.textContent = 'Checking…'; msg.textContent = '';
        A.token = m.querySelector('#fkTok').value.trim();
        try {
          await gh('');
          localStorage.ftToken = A.token;
          A.extra['data/admin-key.json'] = await lockSecret(code, { token: A.token, owner: A.owner, repo: A.repo });
          close();
          await publish(A.lastMsg || 'Update albums');
        } catch (err) {
          msg.textContent = /didn't work/.test(err.message) ? "GitHub didn't accept that token — copy it again (it starts with github_pat_)." : err.message;
          btn.disabled = false; btn.textContent = 'Save & publish';
        }
      };
    };
    document.body.appendChild(m);
    step1();
  }

  /* ---------------- family notifications ---------------- */
  const b64url = buf => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  async function makePushKeys() {
    const v = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
    const vapidPublic = b64url(await crypto.subtle.exportKey('raw', v.publicKey));
    const vapidPrivate = (await crypto.subtle.exportKey('jwk', v.privateKey)).d;
    const r = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt']);
    const lockKey = await crypto.subtle.exportKey('jwk', r.publicKey);
    const unlockKey = await crypto.subtle.exportKey('jwk', r.privateKey);
    delete lockKey.key_ops; delete lockKey.ext;
    const secret = btoa(JSON.stringify({ vapidPublic, vapidPrivate, unlockKey }));
    return { pub: { vapidPublic, lockKey: { kty: lockKey.kty, n: lockKey.n, e: lockKey.e, alg: lockKey.alg } }, secret };
  }
  function pushPanel() {
    const box = document.getElementById('ftPush');
    if (!box) return;
    const P = A.data.push || null;
    const repoUrl = `https://github.com/${A.owner}/${A.repo}`;
    const devices = (P && P.devices) || [];
    box.innerHTML = !P ? `
      <p class="hint" style="margin:0 0 12px">Family gets a notification on their phone the moment an album drops. No outside company: your GitHub sends it through Apple's and Google's own notification systems.</p>
      <button class="btn primary" id="pushMake" type="button">Set up notifications</button>`
    : `
      <ol class="push-steps">
        <li><b>Give GitHub the secret key</b> ${A.pushSecret ? '' : '<span class="hint">(done already? skip this)</span>'}
          ${A.pushSecret ? `<div class="hint">Press <b>Copy secret</b>, open <a href="${repoUrl}/settings/secrets/actions/new" target="_blank" rel="noopener">this GitHub page</a>, type the name <code>FINN_PUSH_SECRET</code>, paste, and press <b>Add secret</b>. Keep it private — don't send it to anyone.</div>
          <button class="btn small" id="pushCopy" type="button">📋 Copy secret</button>`
          : `<div class="hint">If you never added it, press <b>Make new keys</b> (family will need to send new codes).</div>`}</li>
        <li><b>Let your admin add the helper.</b> Open <a href="https://github.com/settings/personal-access-tokens" target="_blank" rel="noopener">your GitHub tokens</a>, click <b>Finn Tunes admin</b> → <b>Edit</b>, set <b>Workflows</b> to <b>Read and write</b>, and save.</li>
        <li><button class="btn primary" id="pushUp" type="button">Turn on notifications</button> <span class="msg" id="pushMsg"></span></li>
      </ol>
      <h3 style="margin:18px 0 8px">Family devices (${devices.length})</h3>
      <p class="hint" style="margin:0 0 10px">Family taps <b>🔔 Get notified</b> in the Finn Tunes app and texts you a code. Paste it here, then press <b>Publish</b>.</p>
      <div class="dev-list">${devices.map((d, i) => `<div class="dev-row"><span>📱 <b>${esc(d.name)}</b> <span class="hint">added ${esc(new Date(d.added).toLocaleDateString())}</span></span><button class="btn small danger" data-dev-rm="${i}" type="button">Remove</button></div>`).join('') || '<p class="hint">No devices yet.</p>'}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
        <button class="btn" id="pushAdd" type="button">+ Add a family device</button>
        <button class="btn" id="pushTest" type="button" ${devices.length ? '' : 'disabled'}>Send a test notification</button>
        <button class="btn small danger" id="pushReset" type="button">Make new keys</button>
      </div>
      <div class="hint" id="pushStatus" style="margin-top:12px"></div>`;
    const make = async () => {
      const k = await makePushKeys();
      A.data.push = { ...k.pub, devices: [] };
      A.pushSecret = k.secret;
      pushPanel(); renderBar();
    };
    const mk = box.querySelector('#pushMake'); if (mk) mk.onclick = make;
    if (!P) return;
    const cp = box.querySelector('#pushCopy');
    if (cp) cp.onclick = async () => { try { await navigator.clipboard.writeText(A.pushSecret); cp.textContent = '✅ Copied'; } catch { prompt('Copy this secret:', A.pushSecret); } };
    box.querySelector('#pushReset').onclick = () => { if (confirm('Make brand-new keys? Every family device will need to send you a new code, and you must add the new secret to GitHub.')) make(); };
    box.querySelector('#pushAdd').onclick = () => {
      const code = (prompt('Paste the code your family member sent you:') || '').trim().replace(/^.*?(FT1\.)/s, '$1').split(/\s/)[0];
      if (!code) return;
      const m = code.match(/^FT1\.([a-z0-9]+)\.[\w-]+\.[\w-]+\.[\w-]+$/i);
      if (!m) { alert("That doesn't look like a Finn Tunes code. Ask them to tap 📤 Send to Finn again."); return; }
      const name = (prompt("Who's device is this? (like \"Mom's iPad\")") || '').trim() || 'Family device';
      const list = (A.data.push.devices || []).filter(d => d.id !== m[1]);
      list.push({ id: m[1], name, code, added: new Date().toISOString() });
      A.data.push.devices = list;
      pushPanel(); renderBar();
    };
    box.querySelectorAll('[data-dev-rm]').forEach(b => b.onclick = () => {
      const d = A.data.push.devices[+b.dataset.devRm];
      if (!confirm(`Stop sending notifications to "${d.name}"?`)) return;
      A.data.push.devices.splice(+b.dataset.devRm, 1);
      pushPanel(); renderBar();
    });
    box.querySelector('#pushTest').onclick = async () => {
      A.data.push.test = new Date().toISOString();
      const ok = await publish('Send a test notification');
      document.getElementById('pushMsg').textContent = ok ? '📨 Test is on its way — it can take a minute or two.' : '';
      setTimeout(pushStatus, 90000);
    };
    box.querySelector('#pushUp').onclick = async () => {
      const msg = box.querySelector('#pushMsg');
      msg.textContent = 'Uploading…'; msg.className = 'msg';
      try {
        for (const f of ['.github/workflows/notify.yml', '.github/scripts/notify.mjs']) {
          const r = await fetch(f + '?t=' + Date.now(), { cache: 'no-store' });
          if (!r.ok) throw new Error('Do this from the admin on your computer (localhost:8770).');
          A.extra[f] = await r.text();
        }
      } catch (err) { msg.textContent = err.message; msg.className = 'msg error'; return; }
      const ok = await publish('Turn on family notifications');
      if (ok) { msg.textContent = '✅ On! Now add family devices below.'; msg.className = 'msg good'; setTimeout(pushStatus, 60000); }
      else { A.extra = {}; msg.textContent = 'GitHub said no — do step 2 (Workflows: Read and write), then try again.'; msg.className = 'msg error'; }
    };
    pushStatus();
  }
  async function pushStatus() {
    const el = document.getElementById('pushStatus');
    if (!el) return;
    try {
      const wf = await gh(`contents/.github/workflows/notify.yml?ref=${A.branch}`, { raw: true, allow404: true });
      if (!wf) { el.textContent = 'Status: not turned on yet.'; return; }
      const raw = await gh(`contents/data/push-state.json?ref=${A.branch}`, { raw: true, allow404: true });
      const st = raw ? JSON.parse(raw) : {};
      const lines = [];
      if (st.problem) lines.push('⚠️ ' + st.problem);
      if (st.lastTest) lines.push(`📨 Last test sent ${new Date(st.lastTest.at).toLocaleString()} to ${st.lastTest.ok} device(s)`);
      for (const a of A.data.albums) {
        const s = (st.sent || {})[a.id];
        if (s && s.releaseAt === a.releaseAt && !s.quiet) lines.push(`✅ "${a.title}" — sent to ${s.ok} device(s)`);
        else if (!isOut(a)) lines.push(`🔔 "${a.title}" — will send when it drops (${new Date(a.releaseAt).toLocaleString()})`);
      }
      for (const [id, why] of Object.entries(st.dead || {})) { const d = (A.data.push.devices || []).find(x => x.id === id); if (d) lines.push(`📵 "${d.name}" can't be reached (${why}) — ask them to turn notifications on again`); }
      el.innerHTML = `<b>Status: on ✅</b><br>${lines.map(esc).join('<br>')}<br><a href="https://github.com/${A.owner}/${A.repo}/actions" target="_blank" rel="noopener">See the helper on GitHub</a>`;
    } catch { el.textContent = ''; }
  }

  /* ---------------- about you (photo + bio) ---------------- */
  function aboutPanel() {
    const box = document.getElementById('ftAbout');
    if (!box) return;
    const ab = A.data.about || {};
    box.innerHTML = `
      <p class="hint" style="margin:0 0 14px">Shows on your artist page and at the bottom of the home page. Press Publish to save.</p>
      <div class="about-edit">
        <label class="photo-drop" title="Click to pick a photo">
          ${ab.photo ? `<img src="${esc(src(ab.photo))}" alt="">` : '<span>📷<br><small>Add photo</small></span>'}
          <input type="file" accept="image/*" id="abPhoto" hidden>
        </label>
        <label class="f" style="flex:1">Bio <span class="hint">Tell fans about you. Leave an empty line between paragraphs.</span>
          <textarea id="abBio" rows="6" placeholder="Hi, I'm Finn…">${esc(ab.bio || '')}</textarea></label>
      </div>
      ${ab.photo ? '<button class="btn small danger" id="abRemove" type="button" style="margin-top:10px">Remove photo</button>' : ''}`;
    box.querySelector('#abPhoto').onchange = e => {
      const f = e.target.files[0];
      if (!f || tooBig(f)) return;
      A.data.about = A.data.about || {};
      unstage(A.data.about.photo);
      A.data.about.photo = stage(f, 'artist');
      aboutPanel(); renderBar();
    };
    box.querySelector('#abBio').oninput = e => { A.data.about = A.data.about || {}; A.data.about.bio = e.target.value; renderBar(); };
    const rm = box.querySelector('#abRemove');
    if (rm) rm.onclick = () => { unstage(A.data.about.photo); A.data.about.photo = null; aboutPanel(); renderBar(); };
  }

  /* ---------------- share pages (link previews with the cover) ---------------- */
  function sharePages() {
    if (!A.owner || !A.repo) return [];
    const owner = A.owner.toLowerCase();
    const base = A.repo.toLowerCase() === `${owner}.github.io` ? `https://${owner}.github.io/` : `https://${owner}.github.io/${A.repo}/`;
    const page = (id, title, desc, img, target) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta property="og:site_name" content="Finn Tunes">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
${img ? `<meta property="og:image" content="${esc(base + img)}">` : `<meta property="og:image" content="${base}icon-512.png">`}
<meta property="og:type" content="music.album">
<meta property="og:url" content="${base}s/${id}.html">
<meta name="twitter:card" content="summary_large_image">
<meta http-equiv="refresh" content="0;url=../${target}">
<script>location.replace('../${target}');</script>
</head><body style="font-family:sans-serif;text-align:center;padding:40px"><a href="../${target}">Open ${esc(title)} on Finn Tunes</a></body></html>
`;
    const out = [];
    for (const a of A.data.albums) {
      if (!isOut(a) && (!a.teaser || (a.announceAt && new Date(a.announceAt) > new Date()))) continue; // keep secret albums secret
      const when = isOut(a) ? 'Album by Finn Shapiro · Listen on Finn Tunes' : `New album by Finn Shapiro · Drops ${new Date(a.releaseAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}`;
      out.push({ path: `s/${a.id}.html`, content: page(a.id, isOut(a) ? `${a.title} — Finn Shapiro` : `⏳ ${a.title} — Finn Shapiro`, when, a.cover, isOut(a) ? `#/album/${a.id}` : `#/countdown/${a.id}`) });
      if (!isOut(a)) continue;
      for (const t of a.tracks) if (t.audio) out.push({ path: `s/${a.id}-${t.id}.html`, content: page(`${a.id}-${t.id}`, `${t.title}${t.feat ? ` (feat. ${t.feat})` : ''} — Finn Shapiro`, `Song by Finn Shapiro${t.feat ? ' & ' + t.feat : ''} · from "${a.title}"`, a.cover, `#/album/${a.id}/t/${t.id}`) });
    }
    return out;
  }

  /* ---------------- site theme ---------------- */
  function themePanel() {
    const box = document.getElementById('ftTheme');
    const cur = FTTheme.THEMES[A.data.theme] ? A.data.theme : FTTheme.siteDefault;
    const all = Object.entries(FTTheme.THEMES)
      .map(([id, t]) => `<button class="swatch ${id === cur ? 'on' : ''}" data-site-theme="${id}" type="button"
        style="--sbg:${t.bg};--sbg2:${t.bg2};--sacc:${t.accent};--stext:${t.text};--spink:${t.pink}">
        <span class="sw-prev"><span class="s1"></span><span class="s2">Aa</span><span class="s3"></span></span>
        <span class="sw-name">${esc(t.name)}${id === cur ? '<small class="muted">Default</small>' : ''}</span></button>`).join('');
    box.innerHTML = `
      <p class="hint" style="margin:0 0 14px">This is the theme everyone sees when they first visit. Fans can still switch to any theme they like with the 🎨 button, and their pick wins on their own device. Press Publish to save.</p>
      <div class="theme-card" style="display:flex;flex-direction:column;gap:12px">
        <div class="theme-grid">${all}</div>
      </div>`;
    box.onclick = e => {
      const b = e.target.closest('[data-site-theme]');
      if (!b) return;
      A.data.theme = b.dataset.siteTheme;
      FTTheme.preview(A.data.theme);
      themePanel();
      renderBar();
    };
  }

  /* ---------------- new album ---------------- */
  function newAlbumForm(box) {
    const F = { cover: null, songs: [], rows: [], discs: ['Disc 1'] };
    box.innerHTML = `
      <h2>New album</h2>
      <form id="naForm" novalidate>
        <div class="form-grid">
          <label class="cover-drop" id="naCover"><input type="file" accept="image/*" hidden><span>🖼️ Album cover<br><small>Click or drop an image</small></span></label>
          <div class="fields">
            <label class="f">Album name<input type="text" id="naTitle" placeholder="My new album" required></label>
            <div class="artist-fixed">Artist: <b>Finn Shapiro</b></div>
            <div class="release-box">
              <span class="lbl">Release</span>
              <label class="check"><input type="radio" name="naWhen" value="now" checked> Right away</label>
              <label class="check"><input type="radio" name="naWhen" value="later"> Schedule for</label>
              <input type="date" id="naDate" disabled> <input type="time" id="naTime" value="00:00" disabled>
              <label class="check"><input type="radio" name="naWhen" value="past"> Already came out on</label>
              <input type="date" id="naPast" disabled>
            </div>
            <label class="check"><input type="checkbox" id="naTeaser" checked> Show a "Coming soon" countdown before it drops</label>
            <div class="release-box announce-box"><span class="lbl">Show "Coming soon" starting</span>
              <input type="date" id="naAnnDate"> <input type="time" id="naAnnTime" value="00:00">
              <span class="hint">Leave empty to show it as soon as you publish. Before this time, nobody can see the album.</span></div>
            <label class="check"><input type="checkbox" id="naDl"> Let fans download the songs</label>
          </div>
        </div>
        <div class="two-col">
          <label class="f">Tracklist <span class="hint">One song per line. For a 2-disc album, start each disc with a line like <code># Disc 2</code> (with a space after the <code>#</code>) — whatever you write after it becomes that disc's name. A song like <code>#1 Fan</code> (no space) stays a song.</span>
            <textarea id="naList" rows="9" placeholder="# Side A&#10;Opening Song&#10;Second Song&#10;# Side B&#10;Third Song"></textarea></label>
          <div class="f">Songs <span class="hint">Pick all the audio files at once (mp3, m4a, wav…). They're matched to the tracklist by name, then by order.</span>
            <label class="drop" id="naSongs"><input type="file" accept="audio/*" multiple hidden><span>🎵 Click or drop audio files</span></label></div>
        </div>
        <div id="naMatch"></div>
        <div class="form-foot"><span class="msg" id="naMsg"></span><button class="btn primary" id="naGo">Upload album</button></div>
      </form>`;

    const coverEl = box.querySelector('#naCover'), songsEl = box.querySelector('#naSongs');
    const setCover = f => {
      if (!f || !f.type.startsWith('image') || tooBig(f)) return;
      F.cover = f;
      coverEl.querySelector('span').innerHTML = '';
      let img = coverEl.querySelector('img');
      if (!img) { img = document.createElement('img'); coverEl.appendChild(img); }
      img.src = URL.createObjectURL(f);
    };
    const addSongs = async list => {
      const files = [...list].filter(f => /^audio\//.test(f.type) || /\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i.test(f.name)).filter(f => !tooBig(f));
      files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      for (const f of files) F.songs.push({ file: f, duration: await getDuration(f) });
      rebuild();
    };
    coverEl.querySelector('input').onchange = e => setCover(e.target.files[0]);
    songsEl.querySelector('input').onchange = e => { addSongs(e.target.files); e.target.value = ''; };
    for (const [el, fn] of [[coverEl, fs => setCover(fs[0])], [songsEl, addSongs]]) {
      el.addEventListener('dragover', e => { e.preventDefault(); el.classList.add('over'); });
      el.addEventListener('dragleave', () => el.classList.remove('over'));
      el.addEventListener('drop', e => { e.preventDefault(); el.classList.remove('over'); fn(e.dataTransfer.files); });
    }
    box.querySelectorAll('[name=naWhen]').forEach(r => r.onchange = () => {
      const when = box.querySelector('[name=naWhen]:checked').value, later = when === 'later';
      const d = box.querySelector('#naDate');
      const past = box.querySelector('#naPast');
      past.disabled = when !== 'past';
      d.disabled = !later;
      box.querySelector('#naTime').disabled = !later;
      if (later && !d.value) d.value = toLocalInput(new Date(Date.now() + 864e5).toISOString()).slice(0, 10);
    });
    const listEl = box.querySelector('#naList');
    listEl.addEventListener('input', () => rebuild());

    function parseList() {
      const discs = [], entries = [];
      listEl.value.split('\n').forEach(raw => {
        const line = raw.trim();
        if (!line) return;
        // a disc line is "#" + space ("# Disc 2"); "#1 Fan" or "#hashtag" stays a song
        if (/^#+(\s|$)/.test(line)) { discs.push(line.replace(/^#+\s*/, '') || `Disc ${discs.length + 1}`); return; }
        if (!discs.length) discs.push('Disc 1');
        entries.push({ title: line.replace(/^\s*\d+\s*[.)\-:]\s*/, '').trim(), disc: discs.length - 1 });
      });
      if (!discs.length) discs.push('Disc 1');
      return { discs, entries };
    }

    function rebuild() {
      const { discs, entries } = parseList();
      F.discs = discs;
      const used = new Set();
      F.rows = entries.map(e => {
        const n = norm(e.title);
        const idx = n ? F.songs.findIndex((s, i) => !used.has(i) && norm(s.file.name).includes(n)) : -1;
        if (idx >= 0) used.add(idx);
        return { ...e, file: idx };
      });
      F.rows.forEach(r => {
        if (r.file >= 0) return;
        const i = F.songs.findIndex((s, k) => !used.has(k));
        if (i >= 0) { r.file = i; used.add(i); }
      });
      F.songs.forEach((s, i) => { if (!used.has(i)) F.rows.push({ title: prettyName(s.file.name), file: i, disc: discs.length - 1 }); });
      renderMatch();
    }

    function renderMatch() {
      const m = box.querySelector('#naMatch');
      if (!F.rows.length) { m.innerHTML = ''; return; }
      const opts = sel => `<option value="-1">⏳ Upload later</option>` + F.songs.map((s, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${esc(s.file.name)}</option>`).join('');
      let html = '<div class="match"><div class="match-row hd"><span>#</span><span>Song title</span><span>Audio file</span><span>Time</span><span></span></div>';
      const multi = F.discs.length > 1;
      F.discs.forEach((label, d) => {
        if (multi) html += `<div class="disc-hd">${ICONS.disc}<input type="text" data-disclabel="${d}" value="${esc(label)}" title="Disc name"></div>`;
        let n = 0;
        F.rows.forEach((r, i) => {
          if (r.disc !== d) return;
          n++;
          const s = F.songs[r.file];
          html += `<div class="match-row ${r.file < 0 ? 'later' : ''}" data-row="${i}">
            <span class="n">${n}</span>
            <input type="text" data-title value="${esc(r.title)}">
            <select data-file>${opts(r.file)}</select>
            <span class="dur muted">${s ? fmt(s.duration) : '—'}</span>
            <span class="row-btns"><button type="button" data-mv="-1" title="Move up">↑</button><button type="button" data-mv="1" title="Move down">↓</button><button type="button" class="x" data-rm title="Remove">✕</button></span>
          </div>`;
        });
      });
      m.innerHTML = html + '</div>';
    }

    const m = box.querySelector('#naMatch');
    m.addEventListener('input', e => {
      const row = e.target.closest('[data-row]');
      if (row && e.target.matches('[data-title]')) F.rows[+row.dataset.row].title = e.target.value;
      if (e.target.matches('[data-disclabel]')) F.discs[+e.target.dataset.disclabel] = e.target.value;
    });
    m.addEventListener('change', e => {
      const row = e.target.closest('[data-row]');
      if (row && e.target.matches('[data-file]')) { F.rows[+row.dataset.row].file = +e.target.value; renderMatch(); }
    });
    m.addEventListener('click', e => {
      const row = e.target.closest('[data-row]');
      if (!row) return;
      const i = +row.dataset.row;
      if (e.target.closest('[data-rm]')) { F.rows.splice(i, 1); renderMatch(); return; }
      const mv = e.target.closest('[data-mv]');
      if (mv) {
        const dir = +mv.dataset.mv;
        let j = i + dir;
        while (j >= 0 && j < F.rows.length && F.rows[j].disc !== F.rows[i].disc) j += dir;
        if (j < 0 || j >= F.rows.length) return;
        [F.rows[i], F.rows[j]] = [F.rows[j], F.rows[i]];
        renderMatch();
      }
    });

    box.querySelector('#naForm').onsubmit = async e => {
      e.preventDefault();
      const msg = box.querySelector('#naMsg');
      const say = (t, k) => { msg.textContent = t; msg.className = 'msg ' + (k || ''); };
      const title = box.querySelector('#naTitle').value.trim();
      const rows = F.rows.filter(r => r.file >= 0 || r.title.trim());
      if (!title) return say('Give the album a name.', 'error');
      const files = rows.filter(r => r.file >= 0).map(r => r.file);
      const whenPick = box.querySelector('[name=naWhen]:checked').value;
      if (!files.length && whenPick !== 'later') return say('Add at least one song — or pick "Schedule for" to put the album up now and add songs later.', 'error');
      const waiting = rows.filter(r => r.file < 0).length;
      if (waiting && whenPick !== 'later' && !confirm(`${waiting} song${waiting > 1 ? 's have' : ' has'} no audio yet. Fans will see ${waiting > 1 ? 'them' : 'it'} as "coming soon". Put the album up anyway?`)) return;
      if (new Set(files).size !== files.length) return say('The same audio file is used for two songs — fix the "Audio file" column.', 'error');
      if (A.busy) return say('Wait for the current upload to finish.', 'error');
      const when = box.querySelector('[name=naWhen]:checked').value, later = when === 'later';
      const pastVal = box.querySelector('#naPast').value;
      if (when === 'past' && (!pastVal || isNaN(new Date(pastVal + 'T12:00')))) return say('Pick the date the album came out (month, day and year).', 'error');
      if (when === 'past' && new Date(pastVal + 'T12:00') > new Date()) return say('That date is in the future — use "Schedule for" instead.', 'error');
      let schedAt = null;
      if (later) {
        const dv = box.querySelector('#naDate').value, tv = box.querySelector('#naTime').value || '00:00';
        schedAt = dv ? new Date(dv + 'T' + tv) : null;
        if (!schedAt || isNaN(schedAt)) return say('Pick the release date (month, day and year) and a time.', 'error');
        if (schedAt <= new Date() && !confirm('That date and time has already passed, so the album will come out right away. Continue?')) return;
      }
      const id = rid();
      const discs = F.discs.map((label, d) => ({ id: rid(), label: label.trim() || `Disc ${d + 1}`, d }))
        .filter((x, k, all) => rows.some(r => r.disc === x.d) || (k === 0 && !rows.length));
      const album = {
        id, title,
        cover: F.cover ? stage(F.cover, id) : null,
        releaseAt: later ? schedAt.toISOString()
          : when === 'past' ? new Date(pastVal + 'T12:00').toISOString() : new Date().toISOString(),
        teaser: box.querySelector('#naTeaser').checked,
        ...annAt(box.querySelector('#naAnnDate').value, box.querySelector('#naAnnTime').value),
        allowDownload: box.querySelector('#naDl').checked,
        createdAt: new Date().toISOString(),
        discs: discs.map(({ id: did, label }) => ({ id: did, label })),
        tracks: rows.map(r => {
          const s = r.file >= 0 ? F.songs[r.file] : null;
          return {
            id: rid(), title: r.title.trim() || prettyName(s.file.name), audio: s ? stage(s.file, id) : null,
            duration: s ? s.duration : 0, video: null, videoOffset: 0, disc: (discs.find(x => x.d === r.disc) || discs[0]).id,
          };
        }),
      };
      normalize(album);
      A.data.albums.unshift(album);
      renderList();
      say('Uploading — keep this tab open…');
      box.querySelector('#naGo').disabled = true;
      const ok = await publish(`Add album: ${title}`);
      box.querySelector('#naGo').disabled = false;
      if (ok) {
        newAlbumForm(box);
        const m2 = box.querySelector('#naMsg');
        m2.textContent = later ? `"${title}" is scheduled! 🎉 Fans can see the countdown now.${waiting ? ` Upload the other ${waiting} song${waiting > 1 ? 's' : ''} any time with Edit.` : ''}` : `"${title}" is up! 🎉 It shows on the site in about a minute.`;
        if (when === 'past') m2.textContent = `"${title}" is up, dated ${new Date(pastVal + 'T12:00').toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })}! 🎉`;
        m2.className = 'msg good';
      } else say('Upload didn\'t finish — see the message at the bottom and press Publish to try again.', 'error');
    };
  }

  /* ---------------- album list / editing ---------------- */
  const findA = id => A.data.albums.find(a => a.id === id);

  function renderList() {
    const list = document.getElementById('ftList');
    if (!list) return;
    const albums = [...A.data.albums].sort((a, b) => b.releaseAt.localeCompare(a.releaseAt));
    list.innerHTML = albums.map(albumHTML).join('') || '<p class="muted">No albums yet — make your first one above.</p>';
    renderBar();
  }

  function statusPill(a) {
    return isOut(a)
      ? '<span class="pill live">● Live</span>'
      : `<span class="pill sched">⏰ Drops ${esc(new Date(a.releaseAt).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }))}</span>`;
  }

  function albumHTML(a) {
    const open = A.openAlbums.has(a.id);
    const head = `
      <div class="aa-head">
        ${art(src(a.cover))}
        <div><h3>${esc(a.title)}</h3><div class="muted" style="font-size:13px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">${statusPill(a)} ${a.tracks.length} songs${a.tracks.some(t => !t.audio) ? ` · <span style="color:var(--warn)">⏳ ${a.tracks.filter(t => !t.audio).length} still need audio</span>` : ''}${a.discs.length > 1 ? ` · ${a.discs.length} discs` : ''}${a.tracks.some(t => t.video) ? ' · 🎬 videos' : ''}</div></div>
        <span class="spacer"></span>
        <a class="btn small" href="#/album/${a.id}">Preview</a>
        <button class="btn small" data-act="toggle">${open ? 'Close' : 'Edit'}</button>
      </div>`;
    if (!open) return `<div class="panel" data-aid="${a.id}">${head}</div>`;
    const multi = a.discs.length > 1;
    let rows = '';
    a.discs.forEach(d => {
      const ts = a.tracks.filter(t => t.disc === d.id);
      if (multi) rows += `<div class="disc-hd">${ICONS.disc} ${esc(d.label)}</div>`;
      ts.forEach((t, n) => {
        rows += `<div class="tr-admin" data-tid="${t.id}">
          <span class="n">${n + 1}</span>
          <span class="tt-cell"><input type="text" data-tf="title" value="${esc(t.title)}" title="Song title"><input type="text" data-tf="feat" value="${esc(t.feat || '')}" placeholder="feat. (other artist — optional)" title="Featuring artist"></span>
          <select data-tf="disc" title="Which disc">${a.discs.map(x => `<option value="${x.id}" ${x.id === t.disc ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
          <span class="dur">${t.audio ? fmt(t.duration) : '<span style="color:var(--warn)">⏳</span>'}</span>
          <span class="vid-cell">${!t.audio ? `<span class="btn small primary file-btn">🎵 Upload song<input type="file" accept="audio/*" data-file="audio"></span>` : ''}${t.video
            ? `<span class="vid-tag">${ICONS.video} Video</span><span class="hint">${t.videoOffset ? (t.videoOffset > 0 ? '+' : '') + t.videoOffset + 's' : 'synced at 0s'}${t.videoGaps ? ` · ${t.videoGaps.length} scene${t.videoGaps.length > 1 ? 's' : ''}` : ''}</span><button class="btn small" data-act="sync">Sync</button><button class="btn small danger" data-act="delVideo" title="Remove video">✕</button>`
            : `<span class="btn small file-btn">${ICONS.video} Add music video<input type="file" accept="video/*" data-file="video"></span>`}</span>
          <span class="row-btns">
            <button data-act="up" title="Move up">↑</button><button data-act="down" title="Move down">↓</button>
            ${t.audio ? '<span class="file-btn" title="Replace audio file" style="position:relative;width:28px;height:28px;display:grid;place-items:center;cursor:pointer">⟳<input type="file" accept="audio/*" data-file="audio"></span>' : ''}
            <button class="x" data-act="delTrack" title="Delete song">✕</button>
          </span>
        </div>`;
      });
    });
    return `<div class="panel" data-aid="${a.id}">${head}
      <div class="aa-body">
        <div class="aa-details">
          <label class="f">Album name<input type="text" data-f="title" value="${esc(a.title)}"></label>
          <div class="f">Release date &amp; time <span class="hint">A past date shows as when it came out; a future date schedules it.</span>
            <div style="display:flex;gap:8px"><input type="date" data-f="releaseDate" value="${toLocalInput(a.releaseAt).slice(0, 10)}"><input type="time" data-f="releaseTime" value="${toLocalInput(a.releaseAt).slice(11, 16)}" style="max-width:140px"></div></div>
          <div class="wide">
            ${isOut(a) ? '' : '<button class="btn small" data-act="releaseNow">🚀 Release now</button>'}
            <label class="check"><input type="checkbox" data-f="teaser" ${a.teaser ? 'checked' : ''}> "Coming soon" countdown before release</label>
            ${isOut(a) ? '' : `<div class="f announce-box">Show "Coming soon" starting <span class="hint">Empty = right away. Before this, the album is hidden.</span>
              <div style="display:flex;gap:8px"><input type="date" data-f="annDate" value="${a.announceAt ? toLocalInput(a.announceAt).slice(0, 10) : ''}"><input type="time" data-f="annTime" value="${a.announceAt ? toLocalInput(a.announceAt).slice(11, 16) : '00:00'}" style="max-width:140px"><button class="btn small" data-act="annClear" type="button">Clear</button></div></div>`}
            <label class="check"><input type="checkbox" data-f="allowDownload" ${a.allowDownload ? 'checked' : ''}> Allow downloads</label>
            <span class="btn small file-btn">🖼️ Change cover<input type="file" accept="image/*" data-file="cover"></span>
          </div>
        </div>
        <div>
          <div class="sub-h">${ICONS.disc} Discs <button class="btn small" data-act="addDisc">+ Add disc</button></div>
          <div class="discs-edit">${a.discs.map(d => `<div class="disc-edit"><input type="text" data-disc="${d.id}" value="${esc(d.label)}" placeholder="Disc name">${multi ? `<button class="btn small danger" data-act="delDisc" data-did="${d.id}">Remove</button>` : ''}</div>`).join('')}</div>
          <p class="hint">Name discs anything you like ("Side A", "Deluxe", "Live"). Disc names only show on the album page once the album has 2 or more discs. Move songs between discs with the dropdown next to each song.</p>
        </div>
        <div>
          <div class="sub-h">Songs</div>
          <div class="match">${rows || '<p class="muted" style="padding:12px;margin:0">No songs yet.</p>'}</div>
          <div style="margin-top:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
            <span class="btn small file-btn">🎵 Add songs<input type="file" accept="audio/*" multiple data-file="songs"></span>
            <button class="btn small" data-act="addSlot">+ Song title (upload later)</button>
            <span class="hint">Files named like a waiting song fill that spot; others go on the last disc. Press Publish after uploading.</span>
          </div>
        </div>
        <div><button class="btn small danger" data-act="delAlbum">Delete album</button></div>
      </div>
    </div>`;
  }

  function bindList() {
    const list = document.getElementById('ftList');
    const ctx = e => {
      const p = e.target.closest('[data-aid]');
      const a = p && findA(p.dataset.aid);
      const tr = e.target.closest('[data-tid]');
      const t = a && tr ? a.tracks.find(x => x.id === tr.dataset.tid) : null;
      return { a, t };
    };

    list.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const { a, t } = ctx(e);
      if (!a) return;
      const act = b.dataset.act;
      if (act === 'toggle') { A.openAlbums.has(a.id) ? A.openAlbums.delete(a.id) : A.openAlbums.add(a.id); }
      else if (act === 'releaseNow') { a.releaseAt = new Date().toISOString(); }
      else if (act === 'annClear') { delete a.announceAt; }
      else if (act === 'addDisc') { a.discs.push({ id: rid(), label: `Disc ${a.discs.length + 1}` }); }
      else if (act === 'delDisc') {
        const did = b.dataset.did;
        const left = a.discs.filter(d => d.id !== did);
        a.tracks.forEach(x => { if (x.disc === did) x.disc = left[0].id; });
        a.discs = left;
        normalize(a);
      }
      else if (act === 'up' || act === 'down') {
        const same = a.tracks.filter(x => x.disc === t.disc);
        const k = same.indexOf(t), j = k + (act === 'up' ? -1 : 1);
        if (j < 0 || j >= same.length) return;
        const ia = a.tracks.indexOf(t), ib = a.tracks.indexOf(same[j]);
        [a.tracks[ia], a.tracks[ib]] = [a.tracks[ib], a.tracks[ia]];
      }
      else if (act === 'delTrack') {
        if (!confirm(`Delete "${t.title}" from the album?`)) return;
        unstage(t.audio); unstage(t.video);
        a.tracks = a.tracks.filter(x => x !== t);
      }
      else if (act === 'delVideo') {
        if (!confirm(`Remove the music video from "${t.title}"?`)) return;
        unstage(t.video); t.video = null; t.videoOffset = 0;
      }
      else if (act === 'sync') { openSync(a, t); return; }
      else if (act === 'addSlot') {
        const name = prompt('Song title:');
        if (!name || !name.trim()) return;
        a.tracks.push({ id: rid(), title: name.trim(), audio: null, duration: 0, video: null, videoOffset: 0, disc: a.discs[a.discs.length - 1].id });
        normalize(a);
      }
      else if (act === 'delAlbum') {
        if (!confirm(`Delete the album "${a.title}" and all its songs? This happens when you press Publish.`)) return;
        unstage(a.cover);
        a.tracks.forEach(x => { unstage(x.audio); unstage(x.video); });
        A.data.albums = A.data.albums.filter(x => x !== a);
      }
      renderList();
    });

    list.addEventListener('input', e => {
      const { a, t } = ctx(e);
      if (!a) return;
      const el = e.target;
      if (el.dataset.f === 'title') { a.title = el.value; el.closest('[data-aid]').querySelector('h3').textContent = el.value; }
      else if (el.dataset.f === 'releaseDate' || el.dataset.f === 'releaseTime') {
        const panel = el.closest('[data-aid]');
        const dv = panel.querySelector('[data-f=releaseDate]').value, tv = panel.querySelector('[data-f=releaseTime]').value || '00:00';
        const d = dv ? new Date(dv + 'T' + tv) : null;
        if (d && !isNaN(d)) a.releaseAt = d.toISOString();
      }
      else if (el.dataset.f === 'annDate' || el.dataset.f === 'annTime') {
        const panel = el.closest('[data-aid]');
        delete a.announceAt; Object.assign(a, annAt(panel.querySelector('[data-f=annDate]').value, panel.querySelector('[data-f=annTime]').value));
      }
      else if (el.dataset.disc) { const d = a.discs.find(x => x.id === el.dataset.disc); if (d) d.label = el.value; }
      else if (t && el.dataset.tf === 'title') t.title = el.value;
      else if (t && el.dataset.tf === 'feat') { if (el.value.trim()) t.feat = el.value.trim(); else delete t.feat; }
      renderBar();
    });

    list.addEventListener('change', async e => {
      const { a, t } = ctx(e);
      if (!a) return;
      const el = e.target;
      if (el.dataset.f === 'teaser' || el.dataset.f === 'allowDownload') a[el.dataset.f] = el.checked;
      else if (el.dataset.f === 'releaseDate' || el.dataset.f === 'releaseTime' || el.dataset.f === 'annDate' || el.dataset.f === 'annTime' || el.dataset.disc || (el.dataset.f === 'title')) { /* handled on input */ }
      else if (t && el.dataset.tf === 'disc') { t.disc = el.value; a.tracks = a.tracks.filter(x => x !== t).concat(t); normalize(a); }
      else if (el.dataset.file) {
        const files = [...el.files].filter(f => !tooBig(f));
        if (!files.length) return;
        const kind = el.dataset.file;
        if (kind === 'cover') { unstage(a.cover); a.cover = stage(files[0], a.id); }
        else if (kind === 'audio') { unstage(t.audio); t.audio = stage(files[0], a.id); t.duration = await getDuration(files[0]); }
        else if (kind === 'video') { t.video = stage(files[0], a.id); t.videoOffset = 0; renderList(); openSync(a, t); return; }
        else if (kind === 'songs') {
          files.sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true }));
          const disc = a.discs[a.discs.length - 1].id;
          for (const f of files) {
            const slot = a.tracks.find(x => !x.audio && norm(x.title) && norm(f.name).includes(norm(x.title)));
            if (slot) { slot.audio = stage(f, a.id); slot.duration = await getDuration(f); continue; }
            a.tracks.push({ id: rid(), title: prettyName(f.name), audio: stage(f, a.id), duration: await getDuration(f), video: null, videoOffset: 0, disc });
          }
          normalize(a);
        }
      } else return;
      renderList();
    });
  }

  /* ---------------- music video sync tool ---------------- */
  function openSync(a, t) {
    if (!t.audio) { alert('Upload the song first — then you can sync the video to it.'); return; }
    if (!isOut(a)) { alert("Songs are locked until the album comes out — nobody can listen early, not even you. Sync the video after it drops (it plays from the start until then)."); return; }
    const modal = document.getElementById('syncModal');
    let offset = t.videoOffset || 0, linked = true, raf = 0;
    let gaps = (t.videoGaps || []).map(g => ({ ...g }));
    const mapT = () => ({ videoOffset: offset, videoGaps: gaps });
    const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const parseT = s => { s = String(s).trim(); if (!s) return NaN; const p = s.split(':').map(Number); return p.length > 1 ? p[0] * 60 + p[1] : p[0]; };
    modal.innerHTML = `
      <div class="modal-card">
        <div class="modal-head"><h3>Sync video — ${esc(t.title)}</h3><button class="icon-btn" data-close>${ICONS.close}</button></div>
        <video id="svVideo" playsinline muted preload="auto"></video>
        <div class="sync-bar"><button class="btn primary" id="svPlay">${ICONS.play} Play</button><input type="range" class="bar" id="svSeek" min="0" max="1000" value="0"><span id="svTime">0:00</span></div>
        <div class="offset-row">
          <span class="lbl">Video offset</span>
          <button class="btn small" data-nudge="-1">−1s</button><button class="btn small" data-nudge="-0.1">−0.1</button><button class="btn small" data-nudge="-0.01">−0.01</button>
          <input type="number" id="svOffset" step="0.01" value="${offset}">
          <button class="btn small" data-nudge="0.01">+0.01</button><button class="btn small" data-nudge="0.1">+0.1</button><button class="btn small" data-nudge="1">+1s</button>
        </div>
        <div class="gaps-box">
          <div><b>Scenes where the music stops</b> <span class="hint">— like a talking part in the middle. The video keeps playing; the song waits, then picks up again.</span></div>
          <div id="svGaps"></div>
          <button class="btn small" id="svAddGap" type="button">+ Add a scene</button>
        </div>
        <p class="hint" style="margin:0">Fans see your <b>whole video with its own sound</b>, intro scenes and all. Sync only keeps their place when they switch between <b>Song</b> and <b>Video</b>. <b>Offset</b> = how many seconds into the video the song starts: if the video has a 5-second scene before the music, use <b>5</b>.</p>
        <label class="check"><input type="checkbox" id="svBoth"> Also play the video's own sound (when it's synced right you won't hear an echo)</label>
        <div class="sync-tools">
          <button class="btn" id="svAuto">✨ Auto-sync</button><span class="hint" id="svAutoMsg">Listens to both and lines them up for you (works best when the video has the song in it).</span>
        </div>
        <div class="sync-tools">
          <label class="check"><input type="checkbox" id="svUnlink"> Unlock video</label>
          <button class="btn small" id="svLock" disabled>📍 Lock sync here</button>
          <span class="hint">Manual way: unlock, pause, drag the video to the frame that matches what you hear in the song, then press "Lock sync here".</span>
        </div>
        <div class="modal-foot"><button class="btn" data-close>Cancel</button><button class="btn primary" id="svSave">Save sync</button></div>
      </div>`;
    modal.classList.remove('hidden');
    const v = modal.querySelector('#svVideo');
    const au = new Audio(src(t.audio));
    v.src = src(t.video);
    const seekEl = modal.querySelector('#svSeek'), offEl = modal.querySelector('#svOffset');
    const paint = () => seekEl.style.setProperty('--p', seekEl.value / 10 + '%');
    const setOffset = o => { offset = Math.round(o * 100) / 100; offEl.value = offset; follow(true); };

    function follow(force) {
      if (!linked) return;
      const target = songToVideo(mapT(), au.currentTime);
      if (target < 0 || (v.duration && target > v.duration)) { if (!v.paused) v.pause(); return; }
      if (force || Math.abs(v.currentTime - target) > 0.12) v.currentTime = target;
      if (!au.paused && v.paused) v.play().catch(() => {});
      if (au.paused && !v.paused) v.pause();
    }
    function loop() {
      if (au.duration) { seekEl.value = au.currentTime / au.duration * 1000; paint(); }
      modal.querySelector('#svTime').textContent = `${fmt(au.currentTime)} / ${fmt(au.duration)}`;
      follow(false);
      raf = requestAnimationFrame(loop);
    }
    loop();
    const playBtn = modal.querySelector('#svPlay');
    const setBtn = () => { playBtn.innerHTML = au.paused ? `${ICONS.play} Play` : `${ICONS.pause} Pause`; };
    au.onplay = au.onpause = setBtn;
    playBtn.onclick = () => (au.paused ? au.play() : au.pause());
    seekEl.oninput = () => { if (au.duration) au.currentTime = seekEl.value / 1000 * au.duration; follow(true); };
    offEl.oninput = () => setOffset(parseFloat(offEl.value) || 0);
    modal.querySelectorAll('[data-nudge]').forEach(b => b.onclick = () => setOffset(offset + parseFloat(b.dataset.nudge)));
    modal.querySelector('#svBoth').onchange = e => { v.muted = !e.target.checked; };
    modal.querySelector('#svUnlink').onchange = e => {
      linked = !e.target.checked;
      v.controls = !linked;
      modal.querySelector('#svLock').disabled = linked;
      if (!linked) v.pause(); else follow(true);
    };
    modal.querySelector('#svLock').onclick = () => {
      const before = gaps.filter(g => g.len > 0 && g.at + g.len <= v.currentTime).reduce((n, g) => n + g.len, 0);
      offset = Math.round((v.currentTime - au.currentTime - before) * 100) / 100;
      offEl.value = offset;
      modal.querySelector('#svUnlink').checked = false;
      linked = true; v.controls = false; modal.querySelector('#svLock').disabled = true;
      follow(true);
    };
    modal.querySelector('#svAuto').onclick = async () => {
      const msg = modal.querySelector('#svAutoMsg'), btn = modal.querySelector('#svAuto');
      btn.disabled = true; msg.textContent = 'Listening… (this can take a few seconds)';
      try {
        const o = await autoOffset(src(t.audio), src(t.video));
        setOffset(o);
        msg.textContent = `Found it: offset ${o > 0 ? '+' : ''}${o.toFixed(2)}s. Press Play to check.`;
      } catch (err) {
        msg.textContent = 'Couldn\'t auto-sync this one (' + err.message + '). Use the manual tools below.';
      }
      btn.disabled = false;
    };
    const close = () => { cancelAnimationFrame(raf); au.pause(); au.src = ''; v.pause(); v.removeAttribute('src'); v.load(); modal.classList.add('hidden'); modal.innerHTML = ''; };
    modal.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
    function paintGaps() {
      const box = modal.querySelector('#svGaps');
      box.innerHTML = gaps.map((g, i) => `<div class="gap-row">
          <span>Scene ${i + 1} starts at</span>
          <input type="text" inputmode="decimal" data-gat="${i}" value="${isNaN(g.at) ? '' : mmss(g.at)}" placeholder="1:30" title="Minutes:seconds into the video">
          <button class="btn small" data-gnow="${i}" type="button" title="Use where the video is right now">📍 Now</button>
          <span>and lasts</span>
          <input type="number" min="0" step="0.5" data-glen="${i}" value="${g.len || ''}" placeholder="10" title="Seconds"><span>seconds</span>
          <button class="btn small danger" data-grm="${i}" type="button" title="Remove">✕</button>
        </div>`).join('') || '<p class="hint" style="margin:4px 0">None — the music never stops in this video.</p>';
    }
    paintGaps();
    modal.querySelector('#svAddGap').onclick = () => { gaps.push({ at: Math.round(v.currentTime), len: 0 }); paintGaps(); };
    modal.querySelector('#svGaps').oninput = e => {
      const el = e.target;
      if (el.dataset.gat) { gaps[+el.dataset.gat].at = parseT(el.value); }
      if (el.dataset.glen) { gaps[+el.dataset.glen].len = Math.max(0, parseFloat(el.value) || 0); }
      follow(true);
    };
    modal.querySelector('#svGaps').onclick = e => {
      const now = e.target.closest('[data-gnow]'), rm = e.target.closest('[data-grm]');
      if (now) { gaps[+now.dataset.gnow].at = Math.round(v.currentTime * 10) / 10; paintGaps(); }
      if (rm) { gaps.splice(+rm.dataset.grm, 1); paintGaps(); follow(true); }
    };
    modal.querySelector('#svSave').onclick = () => {
      t.videoOffset = offset;
      const good = gaps.filter(g => !isNaN(g.at) && g.at >= 0 && g.len > 0).map(g => ({ at: g.at, len: g.len })).sort((x, y) => x.at - y.at);
      if (good.length) t.videoGaps = good; else delete t.videoGaps;
      close(); renderList();
    };
  }

  // Line the song up with the video's soundtrack by comparing where the beats/hits happen.
  async function autoOffset(audioUrl, videoUrl) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const env = async url => {
      const buf = await (await fetch(url)).arrayBuffer();
      const ab = await ctx.decodeAudioData(buf);
      const hop = Math.round(ab.sampleRate / 100); // 10 ms steps
      const n = Math.floor(ab.length / hop);
      const chans = [...Array(ab.numberOfChannels)].map((_, c) => ab.getChannelData(c));
      const e = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let s = 0;
        for (let j = i * hop, end = j + hop; j < end; j++) { let x = 0; for (const ch of chans) x += ch[j]; s += x * x; }
        e[i] = Math.sqrt(s / hop);
      }
      const o = new Float32Array(n);
      for (let i = 1; i < n; i++) o[i] = Math.max(0, e[i] - e[i - 1]);
      let mean = 0; for (const x of o) mean += x; mean /= n || 1;
      let sd = 0; for (const x of o) sd += (x - mean) ** 2; sd = Math.sqrt(sd / (n || 1)) || 1;
      for (let i = 0; i < n; i++) o[i] = (o[i] - mean) / sd;
      return o;
    };
    let a, v;
    try { a = await env(audioUrl); } catch { throw new Error('couldn\'t read the song'); }
    try { v = await env(videoUrl); } catch { throw new Error('couldn\'t read the video\'s sound'); }
    ctx.close();
    const A0 = a.subarray(0, Math.min(a.length, 9000)); // first 90 s of the song
    const minOverlap = Math.min(1000, Math.floor(Math.min(A0.length, v.length) * 0.6));
    let best = -Infinity, bestLag = 0;
    for (let lag = -3000; lag <= Math.min(12000, v.length); lag += 1) { // −30 s … +120 s
      let s = 0, c = 0;
      const i0 = Math.max(0, -lag), i1 = Math.min(A0.length, v.length - lag);
      if (i1 - i0 < minOverlap) continue;
      for (let i = i0; i < i1; i++) s += A0[i] * v[i + lag];
      c = i1 - i0;
      const score = s / c;
      if (score > best) { best = score; bestLag = lag; }
    }
    if (best < 0.05) throw new Error('the video doesn\'t seem to contain the song');
    return bestLag / 100;
  }

  /* ---------------- entry ---------------- */
  window.FTAdmin = {
    // Lets "Preview" on the site show your latest (even unpublished) changes on this device.
    draft() {
      if (!A.data) return null;
      return A.data.albums.map(a => ({ ...a, cover: src(a.cover), tracks: a.tracks.map(t => ({ ...t, audio: src(t.audio), video: src(t.video) })) }));
    },
    open() {
      if (A.data) { if (!document.getElementById('ftList')) showDashboard(); return; }
      if (A.started) return;
      A.started = true;
      if (A.token && A.owner) {
        shell('<p class="muted" style="text-align:center;margin-top:20vh">Unlocking…</p>');
        unlock().catch(err => showLogin(err.message)).finally(() => { A.started = false; });
      } else { A.started = false; showLogin(); }
    },
  };
})();
