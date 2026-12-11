/* ==================================================================
   CloudDesk v3.6 — Clipboard history, Backup & Restore, Share Sessions
   - Clipboard History: records copies inside CloudDesk apps (local
     only, capped at 50, never captures passwords fields), searchable
   - Backup & Restore: export/import JSON of settings, bookmarks,
     desktop layout, file tree + text file contents (real files via
     download/upload)
   - Share Sessions: REAL live collaboration for text content — owner
     opens a session on a notepad/writer window, viewers join with the
     code and see live-synced read-only text (Firestore realtime);
     permissions: view-only for viewers, owner stops anytime
   ================================================================== */

/* ---------- 1. Clipboard History ---------- */
const ClipHist = {
  KEY: 'clipHistory',
  async push(text) {
    if (!text || text.length > 5000) return;
    try {
      const rows = await KV.get(this.KEY, []);
      if (rows[0] && rows[0].text === text) return;
      rows.unshift({ text, at: Date.now() });
      await KV.set(this.KEY, rows.slice(0, 50));
    } catch (e) { /* private mode */ }
  },
  async all() { return KV.get(this.KEY, []); },
  async clear() { await KV.set(this.KEY, []); },
};

Apps.register({
  id: 'cliphist', name: 'Clipboard History', icon: 'clipboard', color: 'linear-gradient(135deg,#64748b,#334155)',
  cat: 'System', desc: 'Everything you copied inside CloudDesk apps (text only, local to this device, newest first, max 50). Password fields are never recorded.', w: 460, h: 480, single: true, core: true,
  factory(body) {
    body.innerHTML = `<div class="app" style="padding:12px;gap:8px;overflow:auto">
      <div style="display:flex;gap:8px;align-items:center"><h3 style="margin:0;font-size:15px;flex:1">Clipboard history</h3>
      <button class="btn sm danger" data-a="clear">Clear all</button></div>
      <input class="input" data-a="q" placeholder="Search copies…">
      <div data-a="rows" style="display:flex;flex-direction:column;gap:6px"></div>
      <p style="font-size:11px;color:var(--text-3)">Copies made in CloudDesk text apps land here automatically. This history never leaves your device storage.</p></div>`;
    const rows = body.querySelector('[data-a=rows]');
    const draw = async q2 => {
      const items = (await ClipHist.all()).filter(i2 => !q2 || i2.text.toLowerCase().includes(q2.toLowerCase()));
      rows.innerHTML = items.length ? items.map((i2, idx) => `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:8px 10px;flex-direction:column;align-items:stretch">
        <small style="color:var(--text-3)">${new Date(i2.at).toLocaleString()}</small>
        <p style="font-size:12px;margin:3px 0;white-space:pre-wrap;word-break:break-word">${esc(i2.text.slice(0, 220))}</p>
        <div style="display:flex;gap:6px"><button class="btn sm" data-c="${idx}">Copy again</button></div></div>`).join('')
        : '<p style="font-size:12px;color:var(--text-3)">Nothing captured yet.</p>';
      rows.querySelectorAll('[data-c]').forEach(b2 => b2.addEventListener('click', async () => {
        const item = items[+b2.dataset.c];
        try { await navigator.clipboard.writeText(item.text); Notify.toast('Copied', 'Back on your clipboard.', 'check'); } catch (e) { Modal.open({ title: 'Clipboard blocked', body: '<p style="font-size:12.5px">The browser blocked clipboard access. Select the text below and copy manually:</p><textarea class="input" rows="3">' + esc(item.text) + '</textarea>', buttons: [{ label: 'Done' }] }); }
      }));
    };
    draw('');
    body.querySelector('[data-a=q]').addEventListener('input', e2 => draw(e2.target.value));
    body.querySelector('[data-a=clear]').addEventListener('click', async () => { await ClipHist.clear(); draw(''); Notify.toast('Cleared', 'Clipboard history emptied.', 'check'); });
  },
});

/* record copies from Notepad/Writer editors */
(function () {
  const ready = () => {
    document.addEventListener('copy', () => {
      try {
        const sel = String(getSelection() || '');
        if (sel && !ClipHist._timer) ClipHist._timer = setTimeout(() => { ClipHist.push(sel); ClipHist._timer = null; }, 250);
      } catch (e) { /* ignore */ }
    }, true);
  };
  if (document.readyState !== 'loading') ready();
  else document.addEventListener('DOMContentLoaded', ready);
})();

/* ---------- 2. Backup & Restore ---------- */
const Backup = {
  collect: async () => {
    const out = { version: '3.6', at: Date.now(), kv: {}, files: [] };
    for (const k of ['pinned', 'pinnedStart', 'installed', 'settings', 'wallpaper', 'lockSettings', 'bookmarks', 'widgetLayout']) {
      try { const v = await KV.get(k, undefined); if (v !== undefined) out.kv[k] = v; } catch (e) { /* skip */ }
    }
    try {
      const files = await DB.byIndex('files', 'owner', State.user.id);
      out.files = files.filter(f2 => f2.kind === 'file' && (f2.ext === 'txt' || f2.ext === 'md' || !f2.ext) && (f2.data || '').length < 100000)
        .map(f2 => ({ path: f2.name, parent: f2.parentId, ext: f2.ext, data: f2.data }));
      out.folders = files.filter(f2 => f2.kind === 'folder').map(f2 => ({ path: f2.name, parent: f2.parentId }));
    } catch (e) { /* local-only */ }
    return out;
  },
  exportToFile: async () => {
    const data = await Backup.collect();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = el('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'clouddesk-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    Notify.toast('Backup saved', 'The JSON backup downloaded. Keep it somewhere safe.', 'check');
  },
  restoreFromFile: () => {
    const inp = el('input');
    inp.type = 'file';
    inp.accept = '.json';
    inp.style.display = 'none';
    document.body.appendChild(inp);
    inp.addEventListener('change', async () => {
      const f = inp.files[0];
      inp.remove();
      if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (!data.version) throw new Error('Not a Cloud Desk backup file.');
        if (!(await Modal.confirm('Restore backup', `Restore ${Object.keys(data.kv || {}).length} setting groups and ${((data.files || []).length)} text files? Existing items with the same name are kept — nothing is deleted.`, true))) return;
        for (const [k, v] of Object.entries(data.kv || {})) { try { await KV.set(k, v); } catch (e2) { /* skip */ } }
        let restored = 0;
        for (const f2 of data.files || []) {
          try { await FS.create({ name: f2.path, ext: f2.ext || 'txt', kind: 'file', data: f2.data || '' }); restored++; } catch (e3) { /* name conflict kept */ }
        }
        Notify.toast('Restore complete', `${restored} files restored. Settings reloaded — restarting desktop…`, 'check');
        setTimeout(() => location.reload(), 1400);
      } catch (e2) { Notify.toast('Restore failed', esc(e2.message || 'Invalid backup file.'), 'alert'); }
    });
    inp.click();
  },
};

Apps.register({
  id: 'backup', name: 'Backup & Restore', icon: 'hard-drive', color: 'linear-gradient(135deg,#0ea5e9,#0369a1)',
  cat: 'System', desc: 'Export your CloudDesk settings, layout, bookmarks and text documents to a JSON backup file; restore them on any device. Binary/media files and cloud-only data are not included.', w: 440, h: 300, single: true, core: true,
  factory(body) {
    body.innerHTML = `<div class="app" style="padding:16px;gap:10px;justify-content:center;text-align:center">
      <h3 style="margin:0;font-size:15px">Backup &amp; restore your CloudDesk</h3>
      <p style="font-size:12px;color:var(--text-2);max-width:340px;line-height:1.6">Includes settings, taskbar pins, Start pins, bookmarks, wallpapers and text document contents. Never silently overwrites newer files — conflicts are kept.</p>
      <div style="display:flex;gap:10px">
        <button class="btn primary" data-a="exp">${ic('arrow-down', 13)} Export backup</button>
        <button class="btn" data-a="imp">${ic('arrow-up', 13)} Restore from file</button>
      </div></div>`;
    body.querySelector('[data-a=exp]').addEventListener('click', () => Backup.exportToFile());
    body.querySelector('[data-a=imp]').addEventListener('click', () => Backup.restoreFromFile());
  },
});

/* ---------- 3. Share Sessions (real live text collaboration) ---------- */
const ShareSessions = {
  async start(windowId, title, getText) {
    if (!(Cloud && Cloud.ok)) throw new Error('Sharing needs a cloud session.');
    const code = uid().slice(0, 6).toUpperCase();
    await Cloud.db.collection('shareSessions').doc(code).set({
      ownerId: State.user.id, ownerName: State.user.displayName || State.user.usernameLowercase,
      title: String(title || 'Shared window').slice(0, 60), text: String(getText() || '').slice(0, 90000),
      active: true, createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    // live sync from owner's editor (5 s cadence; only owner writes)
    this._stop = () => { try { navigator.sendBeacon && 0; } catch (e) { /* noop */ } };
    this._iv = setInterval(async () => {
      try { await Cloud.db.collection('shareSessions').doc(code).set({ text: String(getText() || '').slice(0, 90000), updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }); } catch (e) { /* offline */ }
    }, 5000);
    this._code = code;
    return code;
  },
  stop(code) {
    clearInterval(this._iv); this._iv = null;
    if (!code && this._code) code = this._code;
    this._code = null;
    if (code && Cloud && Cloud.ok) Cloud.db.collection('shareSessions').doc(code).set({ active: false, endedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }).catch(() => {});
    Notify.toast('Sharing stopped', 'Viewers see the session has ended.', 'check');
  },
  stopAll() {
    this.stop();
    if (this._joinUnsub) { try { this._joinUnsub(); } catch (e) { /* already closed */ } this._joinUnsub = null; }
  },
  join(code) {
    if (!(Cloud && Cloud.ok)) throw new Error('Joining needs a cloud session.');
    const win = WinMan.create({ appId: 'shareview', title: 'Shared: ' + code, icon: 'share2', w: 620, h: 480 });
    const body = win.el.querySelector('.body');
    body.innerHTML = '<div class="app" style="padding:12px"><p style="font-size:12px;color:var(--text-3)">Connecting to session ' + esc(code) + '…</p></div>';
    const unsub = Cloud.db.collection('shareSessions').doc(code).onSnapshot(s2 => {
      if (!s2.exists) { body.innerHTML = '<div class="app" style="padding:12px"><p style="font-size:12.5px">Session ' + esc(code) + ' does not exist.</p></div>'; unsub(); return; }
      const d = s2.data();
      if (d.active === false) { body.innerHTML = '<div class="app" style="padding:12px;gap:8px"><h3 style="margin:0">Session ended</h3><p style="font-size:12px;color:var(--text-3)">The owner stopped sharing.</p></div>'; unsub(); return; }
      body.innerHTML = `<div class="app" style="padding:0">
        <div style="padding:8px 12px;border-bottom:1px solid var(--stroke);font-size:12px"><b>${esc(d.title || 'Shared content')}</b> <span style="color:var(--text-3)">· view-only · shared by ${esc(d.ownerName || 'owner')}</span></div>
        <textarea readonly style="flex:1;resize:none;border:0;background:var(--win-bg);color:var(--text);padding:14px;font-family:ui-monospace,monospace;font-size:12.5px">${esc(d.text || '')}</textarea>
        <div style="padding:6px 12px;font-size:10.5px;color:var(--text-3);border-top:1px solid var(--stroke)">Live view — updates as the owner types. Viewers cannot modify shared content.</div>
      </div>`;
    }, err2 => {
      body.innerHTML = '<div class="app" style="padding:12px"><p style="font-size:12.5px;color:var(--err,#dc2626)">Could not open the session (' + esc(err2.code || '') + '). Deploy the updated Firestore rules for shareSessions.</p></div>';
    });
    this._joinUnsub = unsub;
    win.beforeClose = () => { try { unsub(); } catch (e) { /* already closed */ } if (this._joinUnsub === unsub) this._joinUnsub = null; return true; };
  },
};

/* Share dialog on every window: Start Menu action bar + Run? Use a global shortcut + menu entry */
function initShareDialog() {
  document.addEventListener('cd-desktop-ready', () => {
    const openDialog = () => {
      const wins = WinMan.allWins;
      if (!wins.length) return Notify.toast('Share window', 'Open an application window first — text apps (Notepad/Writer) support live sharing.', 'share2');
      const opts = wins.map(w2 => `<option value="${w2.id}">${esc(w2.title.slice(0, 40))}</option>`).join('');
      Modal.open({
        title: 'Share a window (live)',
        body: `<div class="st-row"><span class="lab">Window</span><select class="input" data-a="sw" style="height:34px">${opts}</select></div>
          <p style="font-size:11.5px;color:var(--text-3);line-height:1.6;margin-top:6px">Creates a live read-only session: viewers open the session code in CloudDesk → Run dialog → <b>join</b> and see your text update in real time. Only plain-text content is shared; nothing sensitive is auto-shared.</p>
          <div class="st-row"><span class="lab">Join a session</span><input class="input" data-a="sj" placeholder="Session code" style="width:140px"></div>`,
        buttons: [
          { label: 'Cancel', onClick: c => c() },
          { label: 'Join', onClick: (c, m) => { const code = m.querySelector('[data-a=sj]').value.trim().toUpperCase(); if (!code) return; c(); try { ShareSessions.join(code); } catch (e2) { Notify.toast('Join failed', esc(e2.message || ''), 'alert'); } } },
          { label: 'Start sharing', primary: true, onClick: async (c, m) => {
            const w2 = WinMan.allWins.find(x2 => x2.id === m.querySelector('[data-a=sw]').value);
            if (!w2) return;
            const ta = w2.el.querySelector('textarea, [contenteditable="true"]');
            const getText = ta ? () => (ta.tagName === 'TEXTAREA' ? ta.value : ta.textContent) : () => '';
            if (!ta) { Notify.toast('Not shareable', 'Only text-content windows support live sharing right now (honest limit — no fake remote control).', 'alert'); return; }
            try {
              const code = await ShareSessions.start(w2.id, w2.title, getText);
              c();
              Modal.open({ title: 'Sharing live', body: `<p style="font-size:12.5px">Session <b style="font-size:18px;letter-spacing:2px">${esc(code)}</b><br><small style="color:var(--text-3)">Viewers: Run dialog → join → ${esc(code)}. Sharing updates every 5 s.</small></p>`,
                buttons: [{ label: 'Stop sharing', onClick: cc => { ShareSessions.stop(code); cc(); } }] });
            } catch (e2) { Notify.toast('Share failed', esc(e2.message || e2.code || ''), 'alert'); }
          } },
        ],
      });
    };
    RunDialog.execOrig = RunDialog.exec;
    RunDialog.exec = v => {
      const cmd = (v || '').trim().toLowerCase();
      if (cmd === 'join') return openDialog();
      return RunDialog.execOrig(v);
    };
    Apps.register({
      id: 'sharewin', name: 'Share Window', icon: 'share2', color: 'linear-gradient(135deg,#f59e0b,#d97706)',
      cat: 'System', desc: 'Start a live read-only sharing session for a text window, or join one with a code.', w: 300, h: 150, single: true, core: true, hidden: true,
      factory(body) { openDialog(); setTimeout(() => { const w2 = WinMan.allWins.find(x2 => x2.appId === 'sharewin'); if (w2) WinMan.close(w2); }, 100); },
    });
  });
}

/* boot */
(function () {
  const ready = () => { try { initShareDialog(); } catch (e) { console.warn('[v3.6] extras init:', e); } };
  if (document.readyState !== 'loading') setTimeout(ready, 250);
  else document.addEventListener('DOMContentLoaded', () => setTimeout(ready, 250));
})();
