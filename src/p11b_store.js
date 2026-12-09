/* ==================================================================
   CloudDesk — Unified storage layer
   StoreCore: three providers behind one interface
     • cloud  — CloudDesk Storage (Firestore metadata + Cloud Storage blobs, existing FS cache)
     • device — the user's actual device (File System Access API, staged-file fallback)
     • drive  — Google Drive (Drive module, OAuth drive.file)
   Transfers: queued, streamed with progress, verified by size, retry,
   and the source is NEVER deleted automatically.
   ================================================================== */
const StoreCore = {
  events: 'cd-store-changed',

  /* =============== CloudDesk Storage provider (wraps existing FS) =============== */
  cloud: {
    id: 'cloud', name: 'CloudDesk Storage', icon: 'cloud', color: 'linear-gradient(135deg,#59c2ff,#2f6feb)',
    cap: { browse: 1, mkdir: 1, rename: 1, remove: 1, upload: 1, download: 1, preview: 1, open: 1 },
    status() { return { ok: !!State.user, detail: State.user ? (Cloud.ok() ? 'Firebase connected' : 'local cache (cloud offline)') : 'not signed in' }; },
    async list(dirId) { return (await FS.list(dirId === 'root' ? 'root' : dirId)).map(f => ({ ...f, providerId: 'cloud' })); },
    async pathOf(dirId) { return dirId === 'root' ? [] : (await FS.pathOf(dirId)).map(p => ({ id: p.id, name: p.name })); },
    async getBlob(item, onProgress) {
      if (!item.data) {
        const fresh = await FS.get(item.id);
        if (!fresh || !fresh.data) throw new Error('File content not available locally');
        item.data = fresh.data;
      }
      if (onProgress) { onProgress(item.data.size, item.data.size); }
      return item.data;
    },
    async putBlob(dirId, name, blob, onProgress) {
      const fid = dirId === 'root' ? (await FS.ensureRoots()).Documents : dirId;
      return { ...(await FS.addFile(fid, name, blob, { skipWhitelist: true })), providerId: 'cloud' };
    },
    async mkdir(dirId, name) { const fid = dirId === 'root' ? 'root' : dirId; return { ...(await FS.mkdir(fid, name)), providerId: 'cloud' }; },
    async rename(item, name) { await FS.rename(item.id, name); return true; },
    async remove(item) { await FS.trash(item.id); return true; },   // goes to Recycle Bin first
    async removeForever(item) { await FS.purge(item.id); return true; },
    async open(item) { openFile(await FS.get(item.id)); },
    async preview(item) { previewFile(await FS.get(item.id)); },
  },

  /* =============== This Device provider =============== */
  device: {
    id: 'device', name: 'This Device', icon: 'monitor', color: 'linear-gradient(135deg,#a3b1c6,#64748b)',
    cap: { browse: 1, mkdir: 1, rename: 1, remove: 1, upload: 1, download: 1, preview: 1, open: 0 },
    mode: null,           // 'fsaccess' | 'staging'
    rootHandle: null, rootName: '',
    handleCache: new Map(), _seq: 0,
    _restored: false,

    status() {
      const supported = typeof window.showDirectoryPicker === 'function';
      if (this.mode === 'fsaccess' && this.rootHandle) return { ok: true, detail: `folder access granted: ${this.rootName}` };
      if (this.mode === 'staging') return { ok: true, detail: 'staged files mode (fallback browser)' };
      return { ok: false, detail: supported ? 'no folder connected' : 'folder picking unsupported — use staged files' };
    },
    supported() { return typeof window.showDirectoryPicker === 'function'; },

    async _saveHandle(handle, name) {
      try { await DB.put('handles', { id: 'dir:' + (State.user ? State.user.id : 'anon'), handle, name, ts: Date.now() }); } catch (e) { /* private mode */ }
    },
    async restoreSaved() {
      if (this._restored || !this.supported()) return false;
      this._restored = true;
      const rec = await DB.get('handles', 'dir:' + (State.user ? State.user.id : 'anon')).catch(() => null);
      if (!rec || !rec.handle) return false;
      try {
        const perm = await rec.handle.queryPermission({ mode: 'readwrite' });
        if (perm === 'granted') { await this.attach(rec.handle, rec.name); return true; }
        this.rootHandle = null; this.rootName = rec.name; // remembered, waiting for user gesture
        this.mode = 'fsaccess-pending';
        return true;
      } catch (e) { return false; }
    },
    pendingPermission() { return this.mode === 'fsaccess-pending' && this.rootName && !this.rootHandle; },
    async requestPendingPermission() {
      const rec = await DB.get('handles', 'dir:' + (State.user ? State.user.id : 'anon')).catch(() => null);
      if (!rec || !rec.handle) return false;
      try {
        const p = await rec.handle.requestPermission({ mode: 'readwrite' });
        if (p !== 'granted') { Notify.toast('Permission denied', 'Folder access stays off until you grant it.', 'alert'); return false; }
        await this.attach(rec.handle, rec.name);
        return true;
      } catch (e) { Notify.toast('Permission', esc(e.message || String(e)), 'alert'); return false; }
    },

    async attach(handle, name) {
      this.rootHandle = handle; this.rootName = name || handle.name; this.mode = 'fsaccess';
      this.handleCache = new Map([['h0', handle]]); this._seq = 0;
      await this._saveHandle(handle, this.rootName);
      document.dispatchEvent(new CustomEvent(StoreCore.events));
    },
    async connect() {
      if (!this.supported()) { this.connectStaged(); return true; }
      let handle;
      try { handle = await window.showDirectoryPicker({ mode: 'readwrite' }); }
      catch (e) { if (e && e.name === 'AbortError') return false; Notify.toast('This Device', esc(e.message || String(e)), 'alert'); return false; }
      await this.attach(handle, handle.name);
      Notify.toast('This Device connected', `Browsing "${handle.name}" with your explicit permission. CloudDesk only touches this folder.`, 'monitor');
      return true;
    },
    async disconnect() {
      try { await DB.del('handles', 'dir:' + (State.user ? State.user.id : 'anon')); } catch (e) { /* fine */ }
      this.rootHandle = null; this.rootName = ''; this.mode = null; this.handleCache = new Map();
      document.dispatchEvent(new CustomEvent(StoreCore.events));
    },

    /* fallback: staged copies of picked files (explicit user selection via <input>) */
    stagingOwner() { return 'local:' + (State.user ? State.user.id : 'anon'); },
    connectStaged() {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.multiple = true;
      inp.addEventListener('change', async () => {
        let n = 0, bytes = 0;
        for (const f of inp.files) {
          await DB.put('device', { id: 'd' + uid(), ownerId: this.stagingOwner(), parentId: 'root', name: f.name, kind: 'file', mime: f.type || mimeOf(f.name), ext: extOf(f.name), size: f.size, data: f, updatedAt: f.lastModified || Date.now() });
          n++; bytes += f.size;
        }
        this.mode = 'staging';
        Notify.toast('Staged for this session', `${n} file(s) (${fmtBytes(bytes)}) copied into CloudDesk's local workspace with your permission.`, 'monitor');
        document.dispatchEvent(new CustomEvent(StoreCore.events));
      });
      inp.click();
    },

    async list(dirId) {
      if (this.mode === 'staging') {
        const rows = await DB.byIndex('device', 'parent', [this.stagingOwner(), dirId === 'root' ? 'root' : dirId]);
        return rows.map(f => ({ ...f, providerId: 'device', data: undefined }));
      }
      if (!this.rootHandle) return [];
      const dir = dirId === 'root' ? this.rootHandle : this.handleCache.get(dirId);
      if (!dir) return [];
      const out = [];
      try {
        for await (const [name, handle] of dir.entries()) {
          if (handle.kind === 'directory') {
            const id = 'h' + (++this._seq);
            this.handleCache.set(id, handle);
            out.push({ id, providerId: 'device', parentId: dirId, name, kind: 'folder', ext: '', size: 0, updatedAt: Date.now() });
          } else {
            let file;
            try { file = await handle.getFile(); } catch (e) { continue; }
            const id = 'h' + (++this._seq);
            this.handleCache.set(id, handle);
            out.push({ id, providerId: 'device', parentId: dirId, name, kind: 'file', mime: file.type || mimeOf(name), ext: extOf(name), size: file.size, updatedAt: file.lastModified, data: undefined });
          }
        }
      } catch (e) { Notify.toast('This Device', esc(e.message), 'alert'); }
      return out;
    },
    async pathOf(dirId) {
      if (this.mode === 'staging') {
        const chain = [];
        let cur = dirId;
        while (cur && cur !== 'root') { const rec = await DB.get('device', cur); if (!rec) break; chain.unshift({ id: cur, name: rec.name }); cur = rec.parentId; }
        return chain;
      }
      // fsaccess: resolve by walking cache parents (ids are hierarchical by construction)
      return [];
    },
    async getBlob(item, onProgress) {
      if (this.mode === 'staging' || String(item.id).startsWith('d')) {
        const rec = await DB.get('device', item.id);
        if (!rec || !rec.data) throw new Error('Staged file is gone');
        if (onProgress) onProgress(rec.size || rec.data.size, rec.data.size);
        return rec.data;
      }
      const fh = this.handleCache.get(item.id);
      if (!fh) throw new Error('This folder connection was reset — reconnect This Device.');
      const file = await fh.getFile();
      if (!onProgress) return file;
      const reader = file.stream().getReader();
      const chunks = []; let got = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress(got, file.size); }
      return new Blob(chunks, { type: file.type || mimeOf(file.name) });
    },
    async putBlob(dirId, name, blob, onProgress) {
      if (this.mode === 'staging' || String(dirId).startsWith('d')) {
        const rec = { id: 'd' + uid(), ownerId: this.stagingOwner(), parentId: dirId === 'root' ? 'root' : dirId, name, kind: 'file', mime: blob.type || mimeOf(name), ext: extOf(name), size: blob.size, data: blob, updatedAt: Date.now() };
        await DB.put('device', rec);
        if (onProgress) onProgress(blob.size, blob.size);
        return { ...rec, data: undefined, providerId: 'device' };
      }
      const dir = dirId === 'root' ? this.rootHandle : this.handleCache.get(dirId);
      if (!dir) throw new Error('This folder connection was reset — reconnect This Device.');
      const fh = await dir.getFileHandle(name, { create: true });
      const w = await fh.createWritable();
      // stream the blob in slices so huge files don't balloon memory
      const reader = blob.stream().getReader();
      let written = 0;
      if (onProgress) onProgress(0, blob.size);
      for (;;) { const { done, value } = await reader.read(); if (done) break; await w.write(value); written += value.length; if (onProgress) onProgress(written, blob.size); }
      await w.close();
      const file = await fh.getFile();
      const id = 'h' + (++this._seq);
      this.handleCache.set(id, fh);
      return { id, providerId: 'device', parentId: dirId, name, kind: 'file', mime: file.type || mimeOf(name), ext: extOf(name), size: file.size, updatedAt: file.lastModified };
    },
    async mkdir(dirId, name) {
      if (this.mode === 'staging' || String(dirId).startsWith('d')) {
        const rec = { id: 'd' + uid(), ownerId: this.stagingOwner(), parentId: dirId === 'root' ? 'root' : dirId, name, kind: 'folder', mime: '', ext: '', size: 0, updatedAt: Date.now() };
        await DB.put('device', rec);
        return { ...rec, providerId: 'device' };
      }
      const dir = dirId === 'root' ? this.rootHandle : this.handleCache.get(dirId);
      if (!dir) throw new Error('This folder connection was reset — reconnect This Device.');
      const h = await dir.getDirectoryHandle(name, { create: true });
      const id = 'h' + (++this._seq);
      this.handleCache.set(id, h);
      return { id, providerId: 'device', parentId: dirId, name, kind: 'folder', ext: '', size: 0, updatedAt: Date.now() };
    },
    async rename(item, name) {
      if (this.mode === 'staging' || String(item.id).startsWith('d')) {
        const rec = await DB.get('device', item.id);
        if (!rec) throw new Error('Not found');
        rec.name = name; rec.updatedAt = Date.now();
        await DB.put('device', rec);
        return true;
      }
      const fh = this.handleCache.get(item.id);
      if (!fh) throw new Error('This folder connection was reset — reconnect This Device.');
      if (typeof fh.move !== 'function') throw new Error('This browser cannot rename in-place — copy instead, or use Chrome/Edge.');
      await fh.move(name);
      return true;
    },
    async remove(item) { return this.removeForever(item); },
    async removeForever(item) {
      if (this.mode === 'staging' || String(item.id).startsWith('d')) {
        // recursive for staged folders
        const rows = await DB.byIndex('device', 'parent', [this.stagingOwner(), item.id]);
        for (const r of rows) await this.removeForever(r);
        await DB.del('device', item.id);
        return true;
      }
      const parent = item.parentId === 'root' ? this.rootHandle : this.handleCache.get(item.parentId);
      if (!parent) throw new Error('This folder connection was reset — reconnect This Device.');
      await parent.removeEntry(item.name, { recursive: true });
      return true;
    },
    async preview(item) {
      let blob;
      try { blob = await this.getBlob(item); } catch (e) { Notify.toast('Preview', esc(e.message), 'alert'); return; }
      StoreCore.previewBlob(blob, item);
    },
  },

  /* =============== Google Drive provider =============== */
  drive: {
    id: 'drive', name: 'Google Drive', icon: 'globe', color: 'linear-gradient(135deg,#34a853,#1a73e8)',
    cap: { browse: 1, mkdir: 1, rename: 1, remove: 1, upload: 1, download: 1, preview: 1, open: 0 },
    status() {
      if (!Drive.configured()) return { ok: false, detail: 'setup needed (OAuth Client ID)' };
      if (Drive.token && Date.now() < Drive.token.expires_at) return { ok: true, detail: 'connected (drive.file scope)' };
      if (Drive.connected) return { ok: true, detail: 'signed in — will reconnect on next use' };
      return { ok: false, detail: 'not connected' };
    },
    async connect() { return Drive.connect(); },
    async disconnect() { await Drive.disconnect(); },
    async ensure() {
      if (!Drive.token || Date.now() >= Drive.token.expires_at) await Drive.connect();
      if (!Drive.token) throw new Error('Google Drive is not connected');
    },
    async list(dirId) {
      await this.ensure();
      return Drive.list(dirId === 'root' ? 'root' : dirId);
    },
    async pathOf() { return []; },
    async getBlob(item, onProgress) { await this.ensure(); return Drive.getBlob(item, onProgress); },
    async putBlob(dirId, name, blob, onProgress) { await this.ensure(); return Drive.putBlob(dirId === 'root' ? 'root' : dirId, name, blob, onProgress); },
    async mkdir(dirId, name) { await this.ensure(); return Drive.mkdir(dirId === 'root' ? 'root' : dirId, name); },
    async rename(item, name) { await this.ensure(); return Drive.rename(item, name); },
    async remove(item) { await this.ensure(); return Drive.trash(item); },   // Drive trash, recoverable
    async removeForever(item) { await this.ensure(); return Drive.deleteForever(item); },
    async preview(item) {
      try {
        const blob = await this.getBlob(item, () => {});
        StoreCore.previewBlob(blob, { ...item, name: item.name.replace(/\.[^.]+$/, '') + (item.isGoogleDoc ? StoreCore.exportExt(item.mime) : extOf(item.name)) });
      } catch (e) { Notify.toast('Preview failed', esc(Drive.friendlyError(e) || e.message), 'alert'); }
    },
  },

  exportExt(mime) {
    return { 'application/vnd.google-apps.document': '.docx', 'application/vnd.google-apps.spreadsheet': '.xlsx', 'application/vnd.google-apps.presentation': '.pptx' }[mime] || '.pdf';
  },

  /* preview any provider blob with the standard modal */
  previewBlob(blob, item) {
    const kind = kindOfExt(extOf(item.name));
    const url = URL.createObjectURL(blob);
    let body = '';
    if (kind === 'image') body = `<div class="pv-body"><img src="${url}" alt=""></div>`;
    else if (kind === 'pdf') body = `<div class="pv-body"><iframe src="${url}" title="PDF preview"></iframe></div>`;
    else if (kind === 'audio') body = `<div class="pv-body"><audio controls src="${url}"></audio></div>`;
    else if (kind === 'video') body = `<div class="pv-body"><video controls src="${url}"></video></div>`;
    else body = `<div class="pv-body"><iframe src="${url}" title="preview"></iframe></div>`;
    Modal.open({
      title: item.name, wide: true, body,
      buttons: [{ label: 'Close' }, { label: 'Download', primary: true, onClick: () => downloadBlob(blob, item.name) }],
    });
  },

  /* =============== Transfers =============== */
  transfers: {
    jobs: [], seq: 0, running: false,
    labelOf(provId, dirId) {
      const p = StoreCore.providers[provId];
      return p ? p.name : provId;
    },
    async add(fromProv, fromItem, toProv, toDirId, toLabel) {
      if (toProv === 'cloud') {
        // hard quota guard before starting anything
        const q = State.user && State.user.quotaBytes ? State.user.quotaBytes : 0;
        if (q && (await FS.usage()) + (fromItem.size || 0) > q) {
          Notify.toast('CloudDesk Storage full', `Free quota (${fmtBytes(q)}) is exhausted. The file was not transferred. Existing files are untouched — you can still use This Device and Google Drive.`, 'alert');
          return null;
        }
      }
      const job = {
        id: 't' + (++this.seq), name: fromItem.name, size: fromItem.size || 0,
        from: { provider: fromProv, label: this.labelOf(fromProv), itemId: fromItem.id, itemName: fromItem.name, rawItem: fromItem },
        to: { provider: toProv, dirId: toDirId, label: toLabel || this.labelOf(toProv) },
        status: 'queued', bytes: 0, pct: 0, phase: 'waiting', error: null, attempts: 0,
        verified: null, deleteOffered: false, ts: Date.now(),
      };
      this.jobs.push(job);
      this._persist();
      document.dispatchEvent(new CustomEvent('cd-transfer-changed'));
      this._run();
      return job.id;
    },
    async _run() {
      if (this.running) return;
      this.running = true;
      for (;;) {
        const job = this.jobs.find(j => j.status === 'queued');
        if (!job) break;
        await this._exec(job);
      }
      this.running = false;
      this._persist();
      document.dispatchEvent(new CustomEvent('cd-transfer-changed'));
    },
    async _exec(job) {
      const fromProv = StoreCore.providers[job.from.provider];
      const toProv = StoreCore.providers[job.to.provider];
      job.status = 'running'; job.attempts++;
      job.phase = 'reading'; job.bytes = 0; job.pct = 0; job.error = null;
      this._tick();
      try {
        const blob = await fromProv.getBlob(job.from.rawItem, (g, t) => { job.bytes = g; if (t) job.total = t; job.phase = 'reading'; job.pct = t ? Math.round(g / t * 60) : 30; this._tick(job); });
        job.total = blob.size;
        job.phase = 'writing';
        const dest = await toProv.putBlob(job.to.dirId, job.name, blob, (g, t) => { job.bytes = g; job.total = t || blob.size; job.pct = 60 + Math.round(g / (t || blob.size) * 40); this._tick(job); });
        // verify: destination reports same byte size
        job.phase = 'verifying';
        let destSize = null;
        try {
          const vb = dest && (dest.size ?? (dest.raw && dest.raw.size));
          destSize = vb != null ? parseInt(vb) : null;
        } catch (e) { destSize = null; }
        job.verified = destSize != null ? destSize === blob.size : null;
        if (job.verified === false) throw new Error('Verification failed — destination size differs. The original was NOT deleted.');
        job.status = 'done'; job.pct = 100; job.phase = 'done';
        job.destItem = dest;
        Notify.toast('Transfer complete', `${job.name} → ${job.to.label}${job.verified ? ' (verified)' : ''}`, 'check');
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      } catch (e) {
        job.status = 'error';
        job.error = (job.from.provider === 'drive' || job.to.provider === 'drive') ? Drive.friendlyError(e) : (e.message || String(e));
        job.phase = 'failed';
        Notify.toast('Transfer failed', `${job.name}: ${esc(job.error)} — the original is safe.`, 'alert');
      }
      this._tick();
    },
    _tick(job) { document.dispatchEvent(new CustomEvent('cd-transfer-changed')); },
    retry(id) {
      const j = this.jobs.find(x => x.id === id);
      if (!j) return;
      j.status = 'queued'; j.error = null; j.phase = 'waiting'; j.pct = 0;
      document.dispatchEvent(new CustomEvent('cd-transfer-changed'));
      this._run();
    },
    removeJob(id) {
      this.jobs = this.jobs.filter(j => j.id !== id);
      this._persist();
      document.dispatchEvent(new CustomEvent('cd-transfer-changed'));
    },
    _persist() {
      const hist = this.jobs.slice(-20).map(j => ({ name: j.name, from: j.from.label, to: j.to.label, size: j.total, status: j.status, ts: j.ts }));
      KV.set('transferHistory', hist).catch(() => {});
    },
  },

  providers: null, // filled below (object literal referencing the definitions above)

  /* cross-provider convenience used by menus */
  sendTo(fromItem, fromProvId, toProvId, toDirId, toLabel) {
    return this.transfers.add(fromProvId, fromItem, toProvId, toDirId, toLabel);
  },
};
StoreCore.providers = { cloud: StoreCore.cloud, device: StoreCore.device, drive: StoreCore.drive };
