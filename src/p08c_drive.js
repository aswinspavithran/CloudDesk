/* ==================================================================
   CloudDesk — Google Drive provider
   Official Drive API v3 over REST + Google Identity Services (GIS)
   OAuth 2.0 token client. Least privilege: scope = drive.file only
   (per-file access created/opened by CloudDesk — never full-drive
   read of every file unless the user grants it via the picker-less
   listing of folders CloudDesk itself created/opened).
   No client secrets in frontend code: only the public OAuth Client ID.
   ================================================================== */
const GOOGLE_CLIENT_ID = ''; // ← set your OAuth 2.0 Web Client ID here (see README §Drive)

const Drive = {
  SCOPE: 'https://www.googleapis.com/auth/drive.file',
  DISCOVERY: 'https://www.googleapis.com/drive/v3',
  UPLOAD: 'https://www.googleapis.com/upload/drive/v3',
  token: null,          // { access_token, expires_at }
  tokenClient: null,
  connected: false,     // user intent (persisted); token may need (re)acquire
  _authing: null,

  available() { return typeof google !== 'undefined' && google.accounts && google.accounts.oauth2; },
  statusText() {
    if (!this.configured()) return 'Setup needed';
    if (this.token && Date.now() < this.token.expires_at) return 'Connected';
    if (this.connected) return 'Signed in — reconnect';
    return 'Not connected';
  },

  async init() {
    if (!State.user) return;
    this.connected = !!(await KV.get('driveConnected', false));
  },

  /* ---------------- OAuth ---------------- */
  ensureScript() {
    if (this.available()) return Promise.resolve();
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true; s.defer = true;
      s.onload = () => setTimeout(res, 200);
      s.onerror = () => rej(new Error('Could not load Google Identity Services (offline?)'));
      document.head.appendChild(s);
    });
  },

  async connect() {
    await this.ensureScript();
    if (!this.configured()) { this.setupModal(); return false; }
    try {
      await this.acquireToken(true);
      this.connected = true;
      await KV.set('driveConnected', true);
      // account email for the connection UI (about() may be refused with drive.file — then leave it empty)
      try {
        const about = await this.about();
        if (about && about.user) { this.driveEmail = about.user; await KV.set('driveEmail', about.user); }
      } catch (e2) { /* quota/permission — UI still works */ }
      await this.syncMeta('active');
      Notify.toast('Google Drive connected', 'drive.file scope — CloudDesk only sees files it created or that you open through it.', 'cloud');
      document.dispatchEvent(new CustomEvent('cd-drive-changed'));
      return true;
    } catch (e) {
      this.connected = false;
      await KV.set('driveConnected', false);
      await this.syncMeta('error');
      Notify.toast('Google Drive not connected', esc(this.friendlyError(e)), 'alert');
      return false;
    }
  },

  /* connection metadata in Firestore — never tokens, just non-sensitive status */
  async syncMeta(status) {
    if (!Cloud || !Cloud.ok || !State.user || !State.user.cloud) return; // offline/local accounts: KV only
    try {
      await Cloud.db.collection('users').doc(State.user.id).collection('integrations').doc('googleDrive').set({
        connected: this.connected,
        email: this.driveEmail || (await KV.get('driveEmail', '')) || '',
        displayName: State.user.displayName || '',
        connectedAt: this.connected ? Date.now() : (await KV.get('driveConnectedAt', 0)) || 0,
        lastSyncAt: Date.now(),
        connectionStatus: status || (this.connected ? 'active' : 'disconnected'),
      }, { merge: true });
      if (this.connected) await KV.set('driveConnectedAt', Date.now());
    } catch (e3) { console.warn('drive meta:', e3 && e3.code); }
  },

  async reconnect() {
    // user-visible "Reconnect" — silent re-consent where possible, else popup
    if (!this.configured()) { this.setupModal(); return false; }
    try {
      await this.acquireToken(true);
      this.connected = true;
      await KV.set('driveConnected', true);
      await this.syncMeta('active');
      Notify.toast('Google Drive reconnected', 'Authorisation restored.', 'cloud');
      document.dispatchEvent(new CustomEvent('cd-drive-changed'));
      return true;
    } catch (e) {
      Notify.toast('Reconnect failed', esc(this.friendlyError(e)), 'alert');
      return false;
    }
  },

  acquireToken(interactive) {
    if (this._authing) return this._authing;
    // resolve the Client ID from the SINGLE source of truth (baked constant, else stored value)
    const cid = this.clientId();
    if (!cid) {
      return Promise.reject(Object.assign(new Error('No OAuth Client ID configured — open Drive settings → Client ID and set your Web application Client ID.'), { code: 'no_client_id' }));
    }
    // diagnostics only: public Client ID prefix + exact origin Google checks. NEVER tokens or secrets.
    try { console.info('[Drive] origin=' + location.origin + ' clientId=' + cid.slice(0, cid.indexOf('.') + 1) + '…' + cid.slice(-8) + (GOOGLE_CLIENT_ID ? ' (baked)' : ' (saved in browser)')); } catch (e) { /* noop */ }
    this._authing = new Promise((res, rej) => {
      try {
        this.tokenClient = google.accounts.oauth2.initTokenClient({
          client_id: cid,
          scope: this.SCOPE,
          callback: resp => {
            this._authing = null;
            if (resp.error) { rej(Object.assign(new Error(resp.error_description || resp.error), { code: resp.error })); return; }
            this.token = { access_token: resp.access_token, expires_at: Date.now() + (parseInt(resp.expires_in || '3600') - 60) * 1000 };
            res(this.token);
          },
          error_callback: err => { this._authing = null; rej(Object.assign(new Error(err.message || err.type), { code: err.type })); },
        });
        this.tokenClient.requestAccessToken({ prompt: interactive ? 'consent' : '' });
      } catch (e) { this._authing = null; rej(e); }
    });
    return this._authing;
  },

  async auth(force) {
    if (!this.configured()) { this.setupModal(); throw new Error('Drive is not configured — add your OAuth Client ID (README §Drive).'); }
    if (!this.token || force || Date.now() >= this.token.expires_at) await this.acquireToken(!force && this.connected ? false : true);
    return this.token.access_token;
  },

  async disconnect() {
    if (this.token) {
      try { google.accounts.oauth2.revoke(this.token.access_token, () => {}); } catch (e) { /* already gone */ }
    }
    this.token = null;
    this.connected = false;
    this.driveEmail = null;
    await KV.set('driveConnected', false);
    await this.syncMeta('disconnected');
    Notify.toast('Google Drive disconnected', 'The access token was revoked.', 'cloud');
    document.dispatchEvent(new CustomEvent('cd-drive-changed'));
  },

  setupModal() {
    let stored = '';
    try { stored = localStorage.getItem('cd:gdriveClientId') || ''; } catch (e) { /* private mode */ }
    const using = GOOGLE_CLIENT_ID ? 'baked into the build (GOOGLE_CLIENT_ID — takes precedence)' : (stored ? 'saved in this browser' : 'not set');
    Modal.open({
      title: 'Connect Google Drive — OAuth Client ID', wide: true, body: `
      <p><b>Client ID in use:</b> ${using}${stored ? ' — <code>' + esc(stored.slice(0, 16)) + '…' + esc(stored.slice(-10)) + '</code>' : ''}</p>
      <p style="margin-top:6px">This page's origin is <code>${esc(location.origin)}</code> — add EXACTLY this string under <b>Authorized JavaScript origins</b> for your Web-application OAuth Client ID (no path, no trailing slash). CloudDesk uses the official <b>Drive API v3</b> with the least-privilege <b>drive.file</b> scope; no client secrets live in the app.</p>
      <ol style="font-size:12.5px;line-height:1.8;margin:8px 0 8px 18px">
        <li>Open <b>console.cloud.google.com</b> → create/select a project (free).</li>
        <li><b>APIs &amp; Services → Library</b> → enable <b>Google Drive API</b>.</li>
        <li><b>APIs &amp; Services → OAuth consent screen</b> → External → fill app name/support email → add scope <code>.../auth/drive.file</code> → add yourself as a test user.</li>
        <li><b>Credentials → Create credentials → OAuth client ID</b> → type <b>Web application</b>.</li>
        <li>Add <b>Authorized JavaScript origins</b> for every domain you use CloudDesk from:<br>
        <code>http://localhost:4173</code> (local testing) and your deployed domain, e.g. <code>https://clouddesk-xxxx.vercel.app</code>.</li>
        <li>Copy the Client ID and paste it below (it is not a secret — it protects nothing on its own):</li>
      </ol>
      <input class="input" id="gdrive-cid" placeholder="xxxxxxxx.apps.googleusercontent.com" style="margin-bottom:8px">
      <p style="font-size:11.5px;color:var(--text-2)">Stored in your browser only (localStorage) and sent to Google's token endpoint as the public client identifier. This is the standard, secret-free way web apps use Drive.</p>`,
      buttons: [
        { label: 'Cancel' },
        { label: 'Remove saved ID', onClick: close => {
          try { localStorage.removeItem('cd:gdriveClientId'); } catch (e) { /* private mode */ }
          Notify.toast('Client ID removed', 'The stored Client ID was cleared from this browser.', 'check');
          document.dispatchEvent(new CustomEvent('cd-drive-changed'));
          close();
        } },
        { label: 'Save & connect', primary: true, onClick: async close => {
          const v = document.querySelector('#gdrive-cid').value.trim();
          if (!/\.apps\.googleusercontent\.com$/.test(v)) { Notify.toast('Invalid Client ID', 'It should end with .apps.googleusercontent.com', 'alert'); return; }
          try { localStorage.setItem('cd:gdriveClientId', v); } catch (e) { /* private mode */ }
          close();
          this.connect();
        } },
      ],
    });
  },

  clientId() {
    if (GOOGLE_CLIENT_ID) return GOOGLE_CLIENT_ID;
    try { return localStorage.getItem('cd:gdriveClientId') || ''; } catch (e) { return ''; }
  },
  configured() { return !!GOOGLE_CLIENT_ID || !!this.clientId(); },

  friendlyError(e) {
    const c = String(e && (e.code || e.message || '')).toLowerCase();
    const origin = (typeof location !== 'undefined' && location.origin) || 'this page';
    if (c.includes('no_client_id')) return 'No OAuth Client ID is configured. Open Drive settings → Client ID, paste your Web-application Client ID once and connect.';
    if (c.includes('popup_closed') || c.includes('popup_failed') || c.includes('popup_blocked')) return 'The Google popup was closed or blocked before finishing. Allow popups for this site and retry.';
    if (c.includes('access_denied')) return 'Access denied at the Google consent screen — authorisation was not granted, or this account is not added as a test user for the OAuth project (testing mode).';
    if (c.includes('origin_mismatch') || c.includes('redirect_uri_mismatch')) return `Google rejected this page's origin "${origin}". In Google Cloud → Credentials → your OAuth Client ID → Authorized JavaScript origins, add EXACTLY "${origin}" (no path, no trailing slash), save, and retry in ~5 minutes.`;
    if (c.includes('invalid_client') || c.includes('client_id') || c.includes('idpiframe')) return 'The Client ID is missing/invalid or is not a Web-application OAuth client. Check it under Drive settings → Client ID (a Reset option is available there).';
    if (c.includes('unauthorized_client')) return 'This Client ID is not authorized for the Drive scope. Enable the Google Drive API on its project and add the drive.file scope to the OAuth consent screen.';
    if (c.includes('admin_policy_enforced')) return 'Your Google Workspace organisation blocks third-party Drive apps — ask the Workspace admin to allow it.';
    if (c.includes('api') && (c.includes('not enabled') || c.includes('notenabled') || c.includes('notbeenenabled') || c.includes('hasnotbeenused') || c.includes('disabled'))) return 'The Google Drive API is not enabled for this Client ID\u2019s Google Cloud project — enable it under APIs & Services → Library.';
    if (c.includes('rate')) return 'Google Drive rate limit hit — wait a moment and retry.';
    if (c.includes('network') || c.includes('failed to fetch')) return 'Network error — check your connection.';
    return (e && e.message) || 'Google Drive error.';
  },

  /* ---------------- REST core ---------------- */
  async call(path, opts = {}, baseUrl) {
    const tk = await this.auth();
    const r = await fetch((baseUrl || this.DISCOVERY) + path, {
      ...opts,
      headers: Object.assign({ Authorization: 'Bearer ' + tk }, opts.headers || {}),
    });
    if (r.status === 401) {                       // expired token → one silent re-auth then retry
      this.token = null;
      const tk2 = await this.auth(true);
      const r2 = await fetch((baseUrl || this.DISCOVERY) + path, {
        ...opts, headers: Object.assign({ Authorization: 'Bearer ' + tk2 }, opts.headers || {}),
      });
      return this._check(r2);
    }
    return this._check(r);
  },
  async _check(r) {
    if (r.ok) return r;
    let msg = 'Drive request failed (' + r.status + ')';
    try { const j = await r.json(); msg = (j.error && j.error.message) || msg; } catch (e) { /* keep default */ }
    throw Object.assign(new Error(msg), { code: 'http' + r.status, status: r.status });
  },

  /* ---------------- Operations ---------------- */
  async list(dirId = 'root', q = null) {
    const conds = [`'${dirId === 'root' ? 'root' : dirId}' in parents`, 'trashed = false'];
    if (q) conds.push(`name contains '${q.replace(/'/g, "\\'")}'`);
    const rows = [];
    let pageToken = '';
    do {
      const params = new URLSearchParams({
        q: conds.join(' and '),
        fields: 'nextPageToken, files(id, name, mimeType, size, modifiedTime, iconLink)',
        pageSize: '100', orderBy: 'folder,name_natural',
        ...(pageToken ? { pageToken } : {}),
      });
      const r = await this.call('/files?' + params.toString());
      const j = await r.json();
      rows.push(...(j.files || []));
      pageToken = j.nextPageToken || '';
    } while (pageToken && rows.length < 500);
    return rows.map(f => ({
      id: f.id, providerId: 'drive', parentId: dirId,
      name: f.name, kind: f.mimeType === 'application/vnd.google-apps.folder' ? 'folder' : 'file',
      mime: f.mimeType, ext: extOf(f.name), size: f.size ? parseInt(f.size) : 0,
      updatedAt: new Date(f.modifiedTime).getTime(), raw: f,
      isGoogleDoc: f.mimeType && f.mimeType.startsWith('application/vnd.google-apps.'),
    }));
  },

  async getBlob(item, onProgress) {
    const isDoc = item.isGoogleDoc;
    const url = isDoc
      ? `/files/${item.id}/export?mimeType=${encodeURIComponent(this.exportMime(item.mime))}`
      : `/files/${item.id}?alt=media`;
    const tk = await this.auth();
    const r = await fetch(this.DISCOVERY + url, { headers: { Authorization: 'Bearer ' + tk } });
    if (r.status === 401) {
      this.token = null;
      return this.getBlob(item, onProgress);
    }
    if (!r.ok) throw await this._check(r).catch(e => e);
    if (!r.body || !onProgress) return await r.blob();
    const reader = r.body.getReader();
    const total = parseInt(r.headers.get('content-length') || '0') || (item.size || 0);
    const chunks = []; let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.length;
      onProgress(got, total);
    }
    return new Blob(chunks, { type: isDoc ? this.exportMime(item.mime) : (item.mime || 'application/octet-stream') });
  },

  exportMime(mime) {
    const map = {
      'application/vnd.google-apps.document': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.google-apps.spreadsheet': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.google-apps.presentation': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    };
    return map[mime] || 'application/pdf';
  },

  async putBlob(parentId, name, blob, onProgress) {
    const meta = { name, mimeType: blob.type || mimeOf(name), ...(parentId && parentId !== 'root' ? { parents: [parentId] } : {}) };
    const init = await this.call('/files?uploadType=resumable&fields=id,size', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type || mimeOf(name), 'X-Upload-Content-Length': String(blob.size) },
      body: JSON.stringify(meta),
    }, this.UPLOAD);
    const loc = init.headers.get('Location');
    if (!loc) throw new Error('Drive did not return an upload session URL');
    // chunked resumable upload with progress (256 KiB * 4)
    const CH = 1024 * 1024;
    const buf = new Uint8Array(await blob.arrayBuffer());
    let offset = 0;
    const tk = await this.auth();
    for (;;) {
      const end = Math.min(offset + CH, buf.length);
      const chunk = buf.subarray(offset, end);
      const resp = await fetch(loc, {
        method: 'PUT',
        headers: {
          Authorization: 'Bearer ' + tk,
          'Content-Length': String(end - offset),
          'Content-Range': `bytes ${offset}-${end - 1}/${buf.length}`,
        },
        body: chunk,
      });
      if (resp.status === 401) { this.token = null; return this.putBlob(parentId, name, blob, onProgress); }
      if (!resp.ok && resp.status !== 308) {
        if (resp.status >= 500 || resp.status === 429) { await new Promise(rs => setTimeout(rs, 1500)); continue; } // retry chunk
        throw await this._check(resp).catch(e => e);
      }
      offset = end;
      if (onProgress) onProgress(offset, buf.length);
      if (offset >= buf.length) {
        const j = resp.status === 200 ? await resp.json() : {};
        return { id: j.id, providerId: 'drive', parentId, name, kind: 'file', mime: blob.type || mimeOf(name), ext: extOf(name), size: blob.size, updatedAt: Date.now(), raw: j };
      }
    }
  },

  async mkdir(parentId, name) {
    const r = await this.call('/files?fields=id', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', ...(parentId && parentId !== 'root' ? { parents: [parentId] } : {}) }),
    });
    const j = await r.json();
    return { id: j.id, providerId: 'drive', parentId, name, kind: 'folder', ext: '', size: 0, updatedAt: Date.now() };
  },

  async rename(item, name) {
    await this.call(`/files/${item.id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name }) });
    return true;
  },

  async trash(item) {
    await this.call(`/files/${item.id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) });
    return true;
  },
  async deleteForever(item) {
    await this.call(`/files/${item.id}`, { method: 'DELETE' });
    return true;
  },

  async about() {
    try {
      const r = await this.call('/about?fields=storageQuota,user');
      const j = await r.json();
      const q = j.storageQuota || {};
      return { limit: q.limit ? parseInt(q.limit) : null, usage: q.usage ? parseInt(q.usage) : null, usageInDrive: q.usageInDrive ? parseInt(q.usageInDrive) : null, user: j.user && j.user.emailAddress };
    } catch (e) {
      if (String(e.status) === '403') return null; // not permitted with drive.file — UI shows honest note
      throw e;
    }
  },

  /* ---------------- Google Workspace (the REAL Docs/Sheets/Slides) ----------------
     Google's editors cannot be embedded (X-Frame-Options), so CloudDesk creates
     or opens the genuine Google files via Drive API and launches them in their
     own tab. Files created this way are owned by the user (drive.file scope). */
  WS_MIME: {
    doc: 'application/vnd.google-apps.document',
    sheet: 'application/vnd.google-apps.spreadsheet',
    slides: 'application/vnd.google-apps.presentation',
  },
  wsUrl(mime, id) {
    if (mime === this.WS_MIME.sheet) return `https://docs.google.com/spreadsheets/d/${id}/edit`;
    if (mime === this.WS_MIME.slides) return `https://docs.google.com/presentation/d/${id}/edit`;
    return `https://docs.google.com/document/d/${id}/edit`;
  },
  wsProduct(mime) {
    if (mime === this.WS_MIME.sheet) return 'Google Sheets';
    if (mime === this.WS_MIME.slides) return 'Google Slides';
    return 'Google Docs';
  },
  async createWorkspace(kind, name) {
    await this.auth();
    const mime = this.WS_MIME[kind];
    if (!mime) throw new Error('Unknown Google Workspace type');
    const r = await this.call('/files?fields=id,name,webViewLink', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: name || ('Untitled ' + (kind === 'doc' ? 'document' : kind === 'sheet' ? 'spreadsheet' : 'presentation')), mimeType: mime }),
    });
    const j = await r.json();
    Notify.toast('Created in Google Workspace', `${j.name} — opening in ${this.wsProduct(mime)}.`, 'cloud');
    window.open(j.webViewLink || this.wsUrl(mime, j.id), '_blank');
    return j;
  },
};
