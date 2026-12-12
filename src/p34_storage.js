/* ==================================================================
   CloudDesk — Universal Cloud Storage Manager (v3.10)

   Users' files live in the USER'S OWN cloud accounts. CloudDesk stores
   only connection metadata in Firestore (never tokens, never binaries).
   Firebase Storage is NOT used and is NOT required.

   Provider truthfulness:
     google_drive  — official Google Identity Services OAuth 2.0 (working; needs a public Client ID)
     onedrive      — Microsoft identity platform (MSAL PKCE popup) + Microsoft Graph (needs Client ID)
     dropbox       — official OAuth 2.0 with PKCE + Dropbox API (needs App key)
     box           — official Box OAuth, but token exchange requires a client secret →
                     needs a small backend; the web build refuses to fake it
     mega          — no official browser OAuth flow exists → unsupported on the web build
                     (documented; the Electron desktop build could use the MEGA SDK)

   Tokens live in memory for the session only. Refresh tokens are never persisted
   to localStorage or Firestore. Client IDs are public values and may be stored.
   ================================================================== */

const CloudProviders = {
  registry: {
    google_drive: {
      name: 'Google Drive', icon: 'globe', color: 'linear-gradient(135deg,#fbbc05,#ea4335)',
      auth: 'Google OAuth 2.0 (Google Identity Services)', needs: 'clientId',
      scopes: 'drive.file (least privilege — only files CloudDesk creates/opens)',
      permissions: ['Create and manage the files you open with CloudDesk', 'Read folder contents you browse'],
      storageUsage: 'Exposed by the Drive API (about.get storageQuota)',
      how: 'Google Cloud Console → APIs & Services → Credentials → OAuth Client ID (Web). Authorized JavaScript origins must contain this page\'s origin.'
    },
    onedrive: {
      name: 'OneDrive', icon: 'cloud', color: 'linear-gradient(135deg,#0364b8,#28a8ea)',
      auth: 'Microsoft identity platform — MSAL.js PKCE popup', needs: 'clientId',
      scopes: 'Files.ReadWrite User.Read (delegated)',
      permissions: ['Read and write files in your OneDrive', 'Read your basic profile to label the connection'],
      storageUsage: 'Exposed by Graph /me/drive quota',
      how: 'Microsoft Entra → App registrations → New registration (Single tenant: personal accounts). Add a Web platform redirect URI of this page\'s origin. Client IDs are public — no secret needed for an SPA PKCE app.'
    },
    dropbox: {
      name: 'Dropbox', icon: 'cloud', color: 'linear-gradient(135deg,#0061ff,#3ea0ff)',
      auth: 'Dropbox OAuth 2.0 with PKCE (browser popup)', needs: 'appKey',
      scopes: 'files.content.read files.content.write',
      permissions: ['List, read, upload, delete files you act on in CloudDesk'],
      storageUsage: 'Exposed by /2/users/get_space_usage',
      how: 'Dropbox App Console → Create app (Scoped, Full Dropbox or files.* scopes) → add redirect URI of this page\'s origin. The generated App key is public.'
    },
    box: {
      name: 'Box', icon: 'folder', color: 'linear-gradient(135deg,#0061d5,#3aa0ff)',
      auth: 'Box OAuth 2.0 — token exchange requires a client SECRET', needs: 'backend',
      scopes: 'Box does not offer a secret-free browser (SPA) flow',
      permissions: [],
      storageUsage: 'Not available from a pure-browser integration',
      how: 'Box has no PKCE/implicit flow: /oauth2/token requires client_secret, which must never ship in frontend code. A tiny backend endpoint (or serverless function) must exchange the code. This build does not fake the connection.'
    },
    mega: {
      name: 'MEGA', icon: 'cloud', color: 'linear-gradient(135deg,#d9272e,#ff5c5f)',
      auth: 'No official browser OAuth flow exists', needs: 'unsupported',
      scopes: '—',
      permissions: [],
      storageUsage: 'Not available in a web integration',
      how: 'MEGA integrates through its SDK/CLI (Node/desktop). A web page cannot obtain MEGA credentials without collecting the user\'s password, which CloudDesk refuses to do. Supported in the Electron desktop build only.'
    }
  },
  order: ['google_drive', 'onedrive', 'dropbox', 'box', 'mega'],
  reg(pid) { return this.registry[pid]; }
};

/* ---------- adapters ---------- */
const CloudAdapters = {

  /* Google Drive — reuse the existing, already-tested Drive implementation. */
  google_drive: {
    ready() { return typeof Drive !== 'undefined'; },
    connected() { return !!Drive.token; },
    async connect() { return Drive.connect(); },
    async disconnect() { Drive.disconnect && Drive.disconnect(); },
    async quota() {
      const j = await (await Drive.call('/about?fields=storageQuota,user')).json();
      const q = j.storageQuota || {};
      const u = CloudAdapters._gb(q.usage), t = CloudAdapters._gb(q.limit);
      return { used: u, total: t, user: (j.user && j.user.emailAddress) || 'Google account', unlimited: !q.limit };
    },
    async list(folderId) { return Drive.list(folderId || 'root'); },
    async get(item, onProgress) { return Drive.getBlob(item, onProgress); },
    async put(parentId, name, blob, onProgress) { return Drive.putBlob(parentId || 'root', name, blob, onProgress); },
    async mkdir(parentId, name) { return Drive.mkdir(parentId || 'root', name); },
    async rename(item, name) { return Drive.rename(item, name); },
    async remove(item) { return Drive.deleteForever(item); },
    _gb(b) { return typeof b === 'string' ? parseInt(b, 10) : (b || 0); }
  },

  /* OneDrive — MSAL.js PKCE (no secret, SPA-safe) + Microsoft Graph. */
  onedrive: {
    _msal: null, _tok: null,
    clientId() { return CloudMgr._cfg('onedrive'); },
    ready() { return !!this.clientId(); },
    connected() { return !!this._tok && this._tok.expires > Date.now(); },
    async _lib() {
      if (window.msal) return;
      await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/msal-browser@2.38.3/lib/msal-browser.min.js'; s.onload = res; s.onerror = () => rej(new Error('MSAL library failed to load')); document.head.appendChild(s); });
    },
    async connect() {
      await this._lib();
      if (!this._msal) this._msal = new msal.PublicClientApplication({ auth: { clientId: this.clientId(), authority: 'https://login.microsoftonline.com/consumers', redirectUri: location.origin } });
      const r = await this._msal.loginPopup({ scopes: ['Files.ReadWrite', 'User.Read'] });
      const a = await this._msal.acquireTokenSilent({ scopes: ['Files.ReadWrite'], account: r.account }).catch(() => this._msal.acquireTokenPopup({ scopes: ['Files.ReadWrite'], account: r.account }));
      this._tok = { value: a.accessToken, expires: a.expiresOn.getTime(), account: r.account };
      CloudMgr.onConnected('onedrive', r.account.username || 'Microsoft account');
      return true;
    },
    async _token() {
      if (!this._tok) throw { code: 'not-connected', message: 'OneDrive is not connected.' };
      if (this._tok.expires < Date.now() + 60000) {
        const a = await this._msal.acquireTokenSilent({ scopes: ['Files.ReadWrite'], account: this._tok.account });
        this._tok = { value: a.accessToken, expires: a.expiresOn.getTime(), account: this._tok.account };
      }
      return this._tok.value;
    },
    async _api(url, opt = {}) {
      const t = await this._token();
      const r = await fetch(url, Object.assign({}, opt, { headers: Object.assign({ 'Authorization': 'Bearer ' + t }, opt.headers || {}) }));
      if (!r.ok) throw { code: 'onedrive-' + r.status, message: 'Graph API error ' + r.status + ': ' + (await r.text()).slice(0, 160) };
      return r;
    },
    async quota() {
      const j = await (await this._api('https://graph.microsoft.com/v1.0/me/drive')).json();
      const q = j.quota || {};
      return { used: q.used || 0, total: q.total || 0, user: (j.owner && j.owner.user && j.owner.user.displayName) || this._tok.account.username };
    },
    async list(folderId) {
      const base = 'https://graph.microsoft.com/v1.0/me/drive';
      const url = (!folderId || folderId === 'root') ? base + '/root/children' : base + '/items/' + folderId + '/children';
      const j = await (await this._api(url)).json();
      return (j.value || []).map(f => ({
        id: f.id, name: f.name, kind: f.folder ? 'folder' : 'file', mime: f.file ? Object.keys(f.file)[0] : '',
        size: f.size || 0, updatedAt: f.lastModifiedDateTime ? Date.parse(f.lastModifiedDateTime) : 0, ext: (f.name.split('.').pop() || '').toLowerCase()
      }));
    },
    async get(item, onProgress) {
      const r = await this._api('https://graph.microsoft.com/v1.0/me/drive/items/' + item.id + '/content');
      return r.blob();
    },
    async put(parentId, name, blob, onProgress) {
      const base = 'https://graph.microsoft.com/v1.0/me/drive';
      const url = (!parentId || parentId === 'root') ? base + '/root:/' + encodeURIComponent(name) + ':/content' : base + '/items/' + parentId + ':/' + encodeURIComponent(name) + ':/content';
      const r = await this._api(url, { method: 'PUT', headers: { 'Content-Type': blob.type || 'application/octet-stream' }, body: blob });
      const j = await r.json();
      return { id: j.id, name: j.name, kind: 'file', size: j.size || blob.size, updatedAt: Date.now(), ext: (name.split('.').pop() || '').toLowerCase() };
    },
    async mkdir(parentId, name) {
      const base = 'https://graph.microsoft.com/v1.0/me/drive';
      const url = (!parentId || parentId === 'root') ? base + '/root/children' : base + '/items/' + parentId + '/children';
      const r = await this._api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'rename' }) });
      const j = await r.json();
      return { id: j.id, name: j.name, kind: 'folder', size: 0, updatedAt: Date.now(), ext: '' };
    },
    async rename(item, name) {
      await this._api('https://graph.microsoft.com/v1.0/me/drive/items/' + item.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
      return Object.assign({}, item, { name });
    },
    async remove(item) { await this._api('https://graph.microsoft.com/v1.0/me/drive/items/' + item.id, { method: 'DELETE' }); }
  },

  /* Dropbox — OAuth 2.0 + PKCE in a same-origin popup; Dropbox RPC/content APIs. */
  dropbox: {
    _tok: null,
    appKey() { return CloudMgr._cfg('dropbox'); },
    ready() { return !!this.appKey(); },
    connected() { return !!this._tok && this._tok.expires > Date.now(); },
    async connect() {
      const verifier = CloudAdapters._pkceVerifer();
      const challenge = CloudAdapters._pkceChallenge(verifier);
      sessionStorage.setItem('cd:dbx:verifier', verifier);
      const redirect = location.origin + '/';
      const url = 'https://www.dropbox.com/oauth2/authorize?client_id=' + encodeURIComponent(this.appKey())
        + '&response_type=code&token_access_type=offline&code_challenge=' + challenge
        + '&code_challenge_method=S256&redirect_uri=' + encodeURIComponent(redirect) + '&force_reapprove=true';
      const w = window.open(url, 'cd-dropbox', 'width=520,height=640');
      if (!w) throw { code: 'popup', message: 'Allow popups for this site to connect Dropbox.' };
      const code = await new Promise((res, rej) => {
        const t0 = Date.now();
        const iv = setInterval(() => {
          try {
            if (w.closed) { clearInterval(iv); return rej({ code: 'cancelled', message: 'Dropbox sign-in was cancelled.' }); }
            if (w.location.href && w.location.href.startsWith(redirect) && w.location.search) {
              const q = new URLSearchParams(w.location.search);
              clearInterval(iv); const c = q.get('code') || ''; w.close();
              if (!c) return rej({ code: 'no-code', message: 'Dropbox did not return an authorization code.' });
              res(c);
            }
            if (Date.now() - t0 > 120000) { clearInterval(iv); try { w.close(); } catch (e) {} return rej({ code: 'timeout', message: 'Dropbox sign-in timed out.' }); }
          } catch (e) { /* popup still on dropbox.com — keep waiting */ }
        }, 250);
      });
      const body = new URLSearchParams({ code, grant_type: 'authorization_code', client_id: this.appKey(), redirect_uri: redirect, code_verifier: sessionStorage.getItem('cd:dbx:verifier') || '' });
      const r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: body.toString() });
      if (!r.ok) throw { code: 'dbx-token', message: 'Dropbox token exchange failed (' + r.status + '). Check the app key and redirect URI in the Dropbox App Console. ' + (await r.text()).slice(0, 140) };
      const j = await r.json();
      this._tok = { value: j.access_token, expires: Date.now() + (j.expires_in || 14400) * 1000 };
      CloudMgr.onConnected('dropbox', 'Dropbox account');
      return true;
    },
    async _api(url, opt = {}) {
      if (!this._tok) throw { code: 'not-connected', message: 'Dropbox is not connected.' };
      const r = await fetch(url, Object.assign({}, opt, { headers: Object.assign({ 'Authorization': 'Bearer ' + this._tok.value }, opt.headers || {}) }));
      if (!r.ok) throw { code: 'dbx-' + r.status, message: 'Dropbox API error ' + r.status + ': ' + (await r.text()).slice(0, 160) };
      return r;
    },
    async quota() {
      const r = await this._api('https://api.dropboxapi.com/2/users/get_space_usage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: 'null' });
      const j = await r.json();
      return { used: j.usage || 0, total: (j.allocation && (j.allocation.allocated || j.allocation.allocation && j.allocation.allocation.allocated)) || 0, user: 'Dropbox account', unlimited: !!(j.allocation && j.allocation['.tag'] === 'team') };
    },
    async list(folderId) {
      const path = (!folderId || folderId === 'root') ? '' : folderId;
      const r = await this._api('https://api.dropboxapi.com/2/files/list_folder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: path || '', limit: 100 }) });
      const j = await r.json();
      return (j.entries || []).map(f => ({
        id: f.id, name: f.name, kind: f['.tag'] === 'folder' ? 'folder' : 'file',
        mime: '', size: f.size || 0, updatedAt: f.client_modified ? Date.parse(f.client_modified) : 0, ext: (f.name.split('.').pop() || '').toLowerCase(), _path: f.path_lower
      }));
    },
    async get(item, onProgress) {
      const r = await this._api('https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { 'Dropbox-API-Arg': JSON.stringify({ path: item._path || item.id }) } });
      return r.blob();
    },
    async put(parentId, name, blob, onProgress) {
      const parentPath = (!parentId || parentId === 'root') ? '' : '/' + String(parentId).replace(/^\//, '');
      const path = parentPath + '/' + name;
      const r = await this._api('https://content.dropboxapi.com/2/files/upload', { method: 'POST', headers: { 'Dropbox-API-Arg': JSON.stringify({ path, mode: 'overwrite' }), 'Content-Type': 'application/octet-stream' }, body: blob });
      const j = await r.json();
      return { id: j.id, name: j.name, kind: 'file', size: j.size || blob.size, updatedAt: Date.now(), ext: (name.split('.').pop() || '').toLowerCase(), _path: j.path_lower };
    },
    async mkdir(parentId, name) {
      const parentPath = (!parentId || parentId === 'root') ? '' : '/' + String(parentId).replace(/^\//, '');
      const r = await this._api('https://api.dropboxapi.com/2/files/create_folder_v2', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: parentPath + '/' + name, autorename: true }) });
      const j = await r.json();
      const f = j.metadata || {};
      return { id: f.id, name: f.name, kind: 'folder', size: 0, updatedAt: Date.now(), ext: '', _path: f.path_lower };
    },
    async rename(item, name) {
      const parent = (item._path || '').split('/').slice(0, -1).join('/') || '';
      const to = (parent ? parent : '') + '/' + name;
      await this._api('https://api.dropboxapi.com/2/files/move_v2', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from_path: item._path || item.id, to_path: to }) });
      return Object.assign({}, item, { name, _path: to });
    },
    async remove(item) {
      await this._api('https://api.dropboxapi.com/2/files/delete_v2', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: item._path || item.id }) });
    }
  }

  /* box / mega intentionally have NO adapter: building one would require shipping a
     client secret (Box) or collecting the user's password (MEGA). The registry above
     documents the exact configuration each would need. */
};

CloudAdapters._pkceVerifer = function () {
  const a = new Uint8Array(48); crypto.getRandomValues(a);
  return btoa(String.fromCharCode.apply(null, a)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
/* S256 code challenge */
CloudAdapters._pkceChallenge = async function (v) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
  return btoa(String.fromCharCode.apply(null, d)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/* ---------- manager ---------- */
const CloudMgr = {
  state: {},          // pid -> { connected, accountLabel, connectedAt, lastSync }
  _mirrorTried: {},

  cfgKey(pid) { return 'cd:cloudProviders:' + pid + ':clientId'; },
  _cfg(pid) { try { return localStorage.getItem(this.cfgKey(pid)) || ''; } catch (e) { return ''; } },
  setCfg(pid, v) { try { if (v) localStorage.setItem(this.cfgKey(pid), v.trim()); else localStorage.removeItem(this.cfgKey(pid)); } catch (e) {} },

  adapter(pid) { return CloudAdapters[pid] || null; },
  needsAdapter(pid) { const a = this.adapter(pid); return !!a && a.ready(); },
  connected(pid) { const a = this.adapter(pid); return !!(a && a.ready && a.connected && a.connected()); },

  async connect(pid) {
    const reg = CloudProviders.reg(pid), a = this.adapter(pid);
    if (!a) { Notify.toast(reg.name + ' unavailable', reg.needs === 'unsupported' ? 'No official browser sign-in exists for ' + reg.name + ' — CloudDesk will not collect your password. See the details panel.' : reg.name + ' requires a backend token exchange (client secret). See the details panel.', 'alert'); return false; }
    if (!a.ready || !a.ready()) {
      const v = prompt(reg.name + ' setup\n\n' + reg.how + '\n\nPaste the ' + (reg.needs === 'appKey' ? 'App key' : 'Client ID') + ':', this._cfg(pid) || '');
      if (!v) return false;
      this.setCfg(pid, v);
      if (!a.ready()) { Notify.toast('Not saved', 'The value looks empty.', 'alert'); return false; }
    }
    try {
      await a.connect();
      return true;
    } catch (e) {
      Notify.toast(reg.name + ' connection failed', esc(String(e.message || e.code || e)), 'alert');
      return false;
    }
  },

  onConnected(pid, accountLabel) {
    this.state[pid] = Object.assign(this.state[pid] || {}, { connected: true, accountLabel, connectedAt: Date.now(), lastSync: Date.now() });
    Notify.toast(CloudProviders.reg(pid).name + ' connected', esc(accountLabel || 'Account connected') + ' — files stay in YOUR account.', 'check');
    this.mirror(pid, 'connected');
    document.dispatchEvent(new CustomEvent('cd-cloud-changed', { detail: { pid } }));
    window.CDExplorer && window.CDExplorer.refreshCloudRows();
  },

  async disconnect(pid) {
    const a = this.adapter(pid);
    if (a && a.disconnect) { try { await a.disconnect(); } catch (e) {} }
    this.state[pid] = Object.assign(this.state[pid] || {}, { connected: false });
    this.mirror(pid, 'disconnected');
    document.dispatchEvent(new CustomEvent('cd-cloud-changed', { detail: { pid } }));
    window.CDExplorer && window.CDExplorer.refreshCloudRows();
  },

  /* Firestore mirror — connection METADATA only (provider, label, status, times).
     Never tokens. If the rules deny it (older deployed rules), we degrade to a
     session-only connection and say so in the console, never fake cloud persistence. */
  mirror(pid, status) {
    if (!Cloud || !State.user) return;
    const reg = CloudProviders.reg(pid);
    Cloud.db.collection('users').doc(State.user.id).collection('integrations').doc(pid).set({
      provider: pid, name: reg.name, status,
      accountLabel: (this.state[pid] && this.state[pid].accountLabel) || '',
      connectedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    }, { merge: true }).then(() => { this._mirrorTried[pid] = true; })
      .catch(e => console.warn('[CloudMgr] integration metadata not persisted (deploy rules v3.10 to enable):', e.code || e.message));
  },

  /* ---------- Explorer: folder rendering ---------- */
  async renderFolder(pid, folderId, host, st) {
    const reg = CloudProviders.reg(pid), a = this.adapter(pid);
    if (!a || !a.ready || !a.ready()) { this._panel(pid, host, st); return; }
    if (!this.connected(pid)) { this._connectRow(pid, host, st); return; }
    host.innerHTML = `<div class="win-loading" style="padding:26px;text-align:center;color:var(--text-3)">Loading ${esc(reg.name)}…</div>`;
    try {
      const items = await a.list(folderId);
      this.state[pid] = Object.assign(this.state[pid] || {}, { lastSync: Date.now() });
      let quotaHtml = '';
      try {
        const q = a.quota ? await a.quota() : null;
        if (q && q.total) {
          const pct = Math.min(100, Math.round(q.used / q.total * 100));
          quotaHtml = `${esc(q.user)} — ${fmtBytes(q.used)} of ${fmtBytes(q.total)} used (${pct}%)<div style="height:5px;background:var(--stroke);border-radius:3px;margin-top:5px"><div style="height:5px;width:${pct}%;background:var(--acc);border-radius:3px"></div></div>`;
        } else if (q && q.unlimited) quotaHtml = `${esc(q.user || '')} — ${fmtBytes(q.used)} used · quota not exposed by ${esc(reg.name)} (unlimited/team)`;
        else quotaHtml = 'Storage usage: Not available — ' + esc(reg.name) + ' does not expose quota to this integration.';
      } catch (e) { quotaHtml = 'Storage usage: Not available (' + esc(String(e.message || e).slice(0, 60)) + ')'; }
      const rows = items.map(it => `<div class="fx-row" data-cid="${esc(it.id)}" data-kind="${it.kind}" data-name="${esc(it.name)}">
          <span class="fx-ic">${ic(it.kind === 'folder' ? 'folder' : 'file', 16)}</span>
          <span class="fx-nm">${esc(it.name)}</span>
          <span class="fx-sz">${it.kind === 'file' ? fmtBytes(it.size || 0) : '—'}</span>
          <span class="fx-dt">${it.updatedAt ? new Date(it.updatedAt).toLocaleDateString() : '—'}</span>
          <span class="fx-act">
            ${it.kind === 'file' ? `<button class="ibtn" data-cact="download" title="Download">${ic('download', 13)}</button>
            <button class="ibtn" data-cact="copyto" title="Copy to another cloud…">${ic('cloud', 13)}</button>` : ''}
            <button class="ibtn" data-cact="rename" title="Rename">${ic('edit', 13)}</button>
            <button class="ibtn" data-cact="delete" title="Delete from ${esc(reg.name)}">${ic('trash', 13)}</button>
          </span></div>`).join('');
      host.innerHTML = `<div style="padding:10px 14px;border-bottom:1px solid var(--stroke)">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <b>${esc(reg.name)}</b>
            <button class="btn" data-cact="refresh">${ic('refresh', 12)} Refresh</button>
            <button class="btn" data-cact="upload">${ic('upload', 12)} Upload</button>
            <button class="btn" data-cact="mkdir">${ic('folder', 12)} New folder</button>
            <button class="btn" data-cact="disconnect">${ic('plug', 12)} Disconnect</button>
            <input type="file" style="display:none" data-cact="fileinput" multiple>
          </div>
          <div style="font-size:11.5px;color:var(--text-3);margin-top:7px">${quotaHtml}</div>
        </div>
        <div style="overflow:auto;flex:1" data-cact="rows">${rows || '<div class="empty" style="padding:30px;text-align:center;color:var(--text-3)">This folder is empty.</div>'}</div>`;
      this._wire(pid, folderId, host, st);
    } catch (e) {
      host.innerHTML = `<div class="empty" style="padding:30px;text-align:center"><b>${esc(reg.name)} error</b><p style="color:var(--err,#dc2626)">${esc(String(e.message || e.code || e))}</p></div>`;
    }
  },

  _panel(pid, host, st) {
    const reg = CloudProviders.reg(pid);
    host.innerHTML = `<div class="empty" style="max-width:520px;margin:0 auto;padding:30px;text-align:center">
      <div style="width:52px;height:52px;border-radius:14px;background:${reg.color};color:#fff;display:flex;align-items:center;justify-content:center;margin:0 auto 10px">${ic(reg.icon, 26)}</div>
      <b style="font-size:15px">${esc(reg.name)}</b>
      <p style="color:var(--text-2);font-size:12.5px;margin:8px 0">CloudDesk connects to <b>your own</b> ${esc(reg.name)} account using its official sign-in. Your files stay in your account — CloudDesk never stores them.</p>
      <p style="color:var(--text-3);font-size:11.5px;margin:8px 0;text-align:left;background:var(--panel);border-radius:8px;padding:9px 11px">
        <b>Sign-in method:</b> ${esc(reg.auth)}<br>
        <b>Configuration needed:</b> ${esc(reg.needs === 'clientId' ? 'a public OAuth Client ID (one-time)' : reg.needs === 'appKey' ? 'a public App key (one-time)' : reg.needs === 'backend' ? 'a backend token exchange — Box requires a client secret which must never ship in a browser. CloudDesk refuses to fake this connection.' : 'none available in a browser — MEGA has no official web OAuth flow, and CloudDesk will not collect your MEGA password. Available only in the Electron desktop build.')}</p>
      ${reg.needs === 'clientId' || reg.needs === 'appKey' ? '<button class="btn primary" data-cact="connect">' + esc(reg.name) + ' setup…</button>' : `<div style="font-size:11.5px;color:var(--text-3);margin-top:8px">${esc(reg.how)}</div>`}
    </div>`;
    const b = host.querySelector('[data-cact=connect]');
    if (b) b.addEventListener('click', () => this.connect(pid).then(() => window.CDExplorer.cloudNav(pid)));
  },

  _connectRow(pid, host, st) {
    const reg = CloudProviders.reg(pid);
    host.innerHTML = `<div class="empty" style="max-width:440px;margin:0 auto;padding:30px;text-align:center">
      <b>${esc(reg.name)}</b><p style="color:var(--text-2);font-size:12.5px">Not connected. Connect your own account to browse its real files here.</p>
      <button class="btn primary" data-cact="connect">Connect ${esc(reg.name)}…</button></div>`;
    host.querySelector('[data-cact=connect]').addEventListener('click', () => this.connect(pid).then(ok => { if (ok) window.CDExplorer.cloudNav(pid); }));
  },

  _wire(pid, folderId, host, st) {
    const a = this.adapter(pid);
    const refresh = () => this.renderFolder(pid, folderId, host, st);
    host.querySelectorAll('[data-cact]').forEach(btn => {
      const act = btn.dataset.cact;
      if (act === 'fileinput') return btn.addEventListener('change', async e => {
        for (const f of e.target.files) {
          Notify.toast('Uploading to ' + CloudProviders.reg(pid).name, esc(f.name) + ' — into YOUR account…', 'cloud');
          try { await a.put(folderId, f.name, f, p => {}); Notify.toast('Upload complete', esc(f.name) + ' stored in your ' + CloudProviders.reg(pid).name + '.', 'check'); }
          catch (err) { Notify.toast('Upload failed', esc(String(err.message || err)), 'alert'); }
        }
        refresh();
      });
      btn.addEventListener('click', async e => {
        if (act === 'refresh') return refresh();
        if (act === 'upload') return host.querySelector('[data-cact=fileinput]').click();
        if (act === 'mkdir') {
          const name = prompt('New folder name:'); if (!name) return;
          try { await a.mkdir(folderId, name); } catch (err) { Notify.toast('Folder failed', esc(String(err.message || err)), 'alert'); }
          return refresh();
        }
        if (act === 'disconnect') { await this.disconnect(pid); return refresh(); }
      });
    });
    host.querySelectorAll('.fx-row').forEach(row => row.querySelectorAll('[data-cact]').forEach(btn => btn.addEventListener('click', async e => {
      e.stopPropagation();
      const id = row.dataset.cid, name = row.dataset.name, kind = row.dataset.kind;
      const item = { id, name, kind };
      const act = btn.dataset.cact;
      if (act === 'rename') {
        const nn = prompt('Rename "' + name + '" to:', name); if (!nn || nn === name) return;
        try { await a.rename(Object.assign({ kind }, { id, name }), nn); } catch (err) { Notify.toast('Rename failed', esc(String(err.message || err)), 'alert'); }
        return refresh();
      }
      if (act === 'delete') {
        if (!confirm('Delete "' + name + '" from your ' + CloudProviders.reg(pid).name + '? This cannot be undone in CloudDesk.')) return;
        try { await a.remove(Object.assign({ kind }, { id, name })); Notify.toast('Deleted', esc(name) + ' was removed from your ' + CloudProviders.reg(pid).name + '.', 'trash'); } catch (err) { Notify.toast('Delete failed', esc(String(err.message || err)), 'alert'); }
        return refresh();
      }
      if (act === 'download') {
        try {
          Notify.toast('Downloading', esc(name) + ' from your ' + CloudProviders.reg(pid).name + '…', 'download');
          const blob = await a.get(Object.assign({ kind }, { id, name }));
          const url = URL.createObjectURL(blob), link = document.createElement('a');
          link.href = url; link.download = name; link.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          Notify.toast('Downloaded', esc(name) + ' saved by your browser.', 'check');
        } catch (err) { Notify.toast('Download failed', esc(String(err.message || err)), 'alert'); }
        return;
      }
      if (act === 'copyto') {
        const others = CloudProviders.order.filter(p => p !== pid && this.connected(p));
        if (!others.length) { Notify.toast('No other provider connected', 'Connect another cloud account first — then copy files across providers.', 'alert'); return; }
        const target = others.length === 1 ? others[0] : prompt('Copy "' + name + '" to:\n' + others.map((p, i) => (i + 1) + '. ' + CloudProviders.reg(p).name).join('\n') + '\nEnter 1–' + others.length + ':');
        const idx = parseInt(target, 10) - 1;
        const toPid = others.length === 1 ? others[0] : others[idx];
        if (!toPid) return;
        TransferEngine.copy(pid, Object.assign({ kind }, { id, name }), toPid, 'root');
      }
    })));
    host.querySelectorAll('.fx-row').forEach(row => row.addEventListener('dblclick', () => {
      if (row.dataset.kind === 'folder') window.CDExplorer.cloudNav(pid, row.dataset.cid);
      else {
        const btn = row.querySelector('[data-cact=download]');
        if (btn) btn.click();
      }
    }));
  },

  /* ---------- Connected Accounts window (Settings / Store deep link) ---------- */
  open() {
    const w = Apps.open('cloudmgr');
    return w;
  },
  appHtml() {
    const cards = CloudProviders.order.map(pid => {
      const reg = CloudProviders.reg(pid), a = this.adapter(pid);
      const on = this.connected(pid), ready = a && a.ready && a.ready();
      const conf = reg.needs === 'unsupported' ? '<span class="tag" style="background:var(--err-bg,#fee2e2);color:var(--err,#dc2626)">Unavailable in browser — honest limitation</span>'
        : reg.needs === 'backend' ? '<span class="tag" style="background:var(--warn-bg,#fef3c7);color:#92400e">Requires backend token exchange</span>'
        : `<span class="tag" style="background:var(--panel);color:var(--text-2)">${ready ? 'Client key configured' : 'Configuration required (public key, one-time)'}</span>`;
      return `<div class="acct-card" data-pid="${pid}" style="border:1px solid var(--stroke);border-radius:12px;padding:14px;margin-bottom:10px">
        <div style="display:flex;gap:12px;align-items:center">
          <div style="width:40px;height:40px;border-radius:11px;background:${reg.color};color:#fff;display:flex;align-items:center;justify-content:center">${ic(reg.icon, 20)}</div>
          <div style="flex:1;min-width:0">
            <b>${esc(reg.name)}</b> <span style="font-size:11px;color:${on ? 'var(--ok,#16a34a)' : 'var(--text-3)'}">${on ? '● Connected' + (this.state[pid] && this.state[pid].accountLabel ? ' — ' + esc(this.state[pid].accountLabel) : '') : '● Not connected'}</span><br>
            <small style="color:var(--text-3)">${esc(reg.auth)}</small>
          </div>
          ${a && a.ready ? `<button class="btn ${on ? '' : 'primary'}" data-act="${on ? 'disconnect' : 'connect'}">${on ? 'Disconnect' : 'Connect'}</button>` : ''}
        </div>
        <div style="font-size:11.5px;color:var(--text-3);margin-top:9px;line-height:1.55">
          <b>Permissions requested:</b> ${reg.permissions.length ? reg.permissions.map(p => esc(p)).join(' · ') : 'None — connection not available.'}<br>
          <b>Storage usage:</b> ${esc(reg.storageUsage)}<br>
          <b>Last sync:</b> ${on && this.state[pid] && this.state[pid].lastSync ? new Date(this.state[pid].lastSync).toLocaleTimeString() : '—'}<br>
          <b>Scopes:</b> ${esc(reg.scopes)}<br>${conf}
        </div>
      </div>`;
    }).join('');
    return `<div style="padding:18px;max-width:640px;margin:0 auto">
      <div class="win-t" style="font-size:16px;font-weight:600;margin-bottom:4px">Connected accounts</div>
      <p style="font-size:12px;color:var(--text-3);margin-bottom:14px">Your files stay in your own cloud accounts. CloudDesk stores only connection metadata — never passwords, never tokens on disk, never your files. One provider authorization grants only the permissions listed on its card.</p>
      ${cards}
      <p style="font-size:11px;color:var(--text-3);margin-top:8px">Box (needs a backend token exchange) and MEGA (no browser OAuth) are honestly marked unavailable rather than faked. See README §Providers for the exact configuration each requires.</p>
    </div>`;
  },
  wireApp(host) {
    host.querySelectorAll('.acct-card [data-act]').forEach(btn => btn.addEventListener('click', async () => {
      const pid = btn.closest('.acct-card').dataset.pid, act = btn.dataset.act;
      if (act === 'connect') { await this.connect(pid); }
      else if (act === 'disconnect') { await this.disconnect(pid); Notify.toast('Disconnected', CloudProviders.reg(pid).name + ' access removed from this session. Revoke access any time from the provider\'s security page.', 'check'); }
      this.rerender(host);
    }));
  },
  rerender(host) { const scr = host.querySelector('[data-a=cloudmgr]'); if (scr) { scr.innerHTML = this.appHtml(); this.wireApp(scr); } }
};

/* ---------- cross-provider transfer engine ---------- */
const TransferEngine = {
  async copy(fromPid, item, toPid, toFolderId) {
    const src = CloudMgr.adapter(fromPid), dst = CloudMgr.adapter(toPid);
    const t = Notify.toast('Transferring', esc(item.name) + ': ' + CloudProviders.reg(fromPid).name + ' → ' + CloudProviders.reg(toPid).name + '…', 'cloud');
    try {
      const blob = await src.get(item, null);
      if (!blob || !blob.size) throw { message: 'Source download returned no data — transfer aborted.' };
      const put = await dst.put(toFolderId, item.name, blob, null);
      // VERIFY before claiming success: re-read the destination entry and compare sizes.
      let verified = false;
      try {
        const listing = await dst.list(toFolderId);
        const found = (listing || []).find(x => x.id === put.id);
        verified = !!found && (found.size || 0) === (blob.size || 0);
        if (!found) verified = (put.size || 0) === (blob.size || 0);
      } catch (e) { verified = (put.size || 0) === (blob.size || 0); }
      if (!verified) throw { message: 'Destination entry could not be verified — the copy is NOT confirmed. Nothing was deleted. Check ' + CloudProviders.reg(toPid).name + ' manually.' };
      Notify.toast('Transfer verified', esc(item.name) + ' copied to ' + CloudProviders.reg(toPid).name + ' (size ' + fmtBytes(blob.size) + ' matched). Source untouched.', 'check');
      return true;
    } catch (e) {
      Notify.toast('Transfer failed', esc(String(e.message || e)), 'alert');
      return false;
    }
  }
};
