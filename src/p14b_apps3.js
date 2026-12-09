/* ==================================================================
   CloudDesk — Storage Manager (dashboard) & Transfer Manager apps
   Real numbers only: every value shown comes from the actual provider.
   ================================================================== */

/* ---------------- Storage Manager ---------------- */
Apps.register({
  id: 'storagemgr', name: 'Storage Manager', icon: 'hard-drive', color: 'linear-gradient(135deg,#34d399,#0f766e)',
  cat: 'System', desc: 'Unified dashboard for This Device, CloudDesk Storage and Google Drive — real usage, quotas and connection status.', w: 900, h: 600, core: true,
  factory(body, win) {
    body.innerHTML = `<div class="app"><div class="sm-host" data-a="host" style="overflow:auto;padding:14px"></div></div>`;
    const host = body.querySelector('[data-a=host]');
    let alive = true;
    const bar = (pct, color) => `<div class="progress" style="height:9px"><i style="width:${clamp(pct || 0, 0, 100)}%;${color ? 'background:' + color : ''}"></i></div>`;
    const warn = (pct) => pct >= 100 ? '<div class="sm-warn full">Quota reached — new cloud uploads are blocked. Existing files are untouched. Local device and Google Drive keep working.</div>'
      : pct >= 85 ? '<div class="sm-warn">Storage is nearly full — clean up or move files to Google Drive / This Device.</div>' : '';

    async function render() {
      if (!alive) return;
      host.innerHTML = '<div class="nc-empty">Loading real provider data…</div>';
      const sec = [];
      /* ---- CloudDesk Storage (Firebase) ---- */
      const used = await FS.usage();
      const quota = (State.user && State.user.quotaBytes) || 1024 * 1024 * 1024;
      const rows = await DB.byIndex('files', 'owner', State.user ? State.user.id : 'anon');
      const files = rows.filter(f => f.kind === 'file' && !f.trashed);
      const byKind = {};
      for (const f of files) { const k = kindOfExt(f.ext); byKind[k] = (byKind[k] || 0) + (f.size || 0); }
      const breakdown = Object.entries(byKind).sort((a, b) => b[1] - a[1]);
      const pct = quota ? Math.round(used / quota * 100) : 0;
      const cloudSt = StoreCore.cloud.status();
      sec.push(`
        <div class="st-card">
          <h3>${ic('cloud', 15)} CloudDesk Storage (Firebase) <span class="badge" style="margin-left:8px">${cloudSt.detail}</span></h3>
          ${bar(pct)}
          <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-2);margin-top:7px">
            <span><b>${fmtBytes(used)}</b> used</span><span>${fmtBytes(Math.max(0, quota - used))} free of ${fmtBytes(quota)} (${pct}%)</span>
          </div>
          ${warn(pct)}
          <div class="kv" style="margin-top:10px"><span>Files stored</span><b>${files.length}</b></div>
          <div class="kv"><span>Free tier</span><b>Firestore 1 GiB metadata · Cloud Storage 5 GB/project shared — separate quotas</b></div>
          ${breakdown.length ? `<div style="margin-top:8px">${breakdown.map(([k, v]) => `<div class="kv"><span>${k}</span><b>${fmtBytes(v)}</b></div>`).join('')}</div>` : '<div class="nc-empty" style="margin-top:8px">No files yet</div>'}
        </div>`);
      /* ---- This Device ---- */
      const dSt = StoreCore.device.status();
      let deviceExtra = '';
      if (StoreCore.device.mode === 'fsaccess' && StoreCore.device.rootHandle) {
        let n = 0, bytes = 0;
        try {
          for await (const [name, h] of StoreCore.device.rootHandle.entries()) {
            if (h.kind === 'file') { try { const f = await h.getFile(); n++; bytes += f.size; } catch (e) { /* unreadable */ } }
            else if (h.kind === 'directory') { n++; }
          }
        } catch (e) { /* permission dropped */ }
        deviceExtra = `<div class="kv"><span>Connected folder</span><b>${esc(StoreCore.device.rootName)}</b></div>
          <div class="kv"><span>Top-level entries</span><b>${n} (${fmtBytes(bytes)} of files at top level)</b></div>`;
      } else if (StoreCore.device.mode === 'staging') {
        const stg = await DB.byIndex('device', 'parent', [StoreCore.device.stagingOwner(), 'root']);
        const tot = stg.reduce((a, f) => a + (f.size || 0), 0);
        deviceExtra = `<div class="kv"><span>Staged files (fallback mode)</span><b>${stg.filter(f => f.kind === 'file').length} files · ${fmtBytes(tot)}</b></div>`;
      } else if (StoreCore.device.pendingPermission()) {
        deviceExtra = `<div class="sm-warn">Folder "${esc(StoreCore.device.rootName)}" was remembered from last time — grant access again to browse it.</div>`;
      }
      const est = await storageEstimate();
      sec.push(`
        <div class="st-card">
          <h3>${ic('monitor', 15)} This Device <span class="badge" style="margin-left:8px">${dSt.detail}</span></h3>
          ${deviceExtra || '<div class="nc-empty" style="margin:6px 0">No folder connected — CloudDesk never reads your device silently.</div>'}
          ${est ? `<div class="kv" style="margin-top:8px"><span>Browser storage used by CloudDesk (cache)</span><b>${fmtBytes(est.usage || 0)}</b></div>
          <div class="kv"><span>Browser storage quota reported</span><b>${fmtBytes(est.quota || 0)}</b></div>` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            ${StoreCore.device.pendingPermission()
              ? '<button class="btn primary" data-d="grant">Grant access to remembered folder</button>'
              : StoreCore.device.mode ? '<button class="btn danger" data-d="disc">Disconnect folder</button>'
              : '<button class="btn primary" data-d="conn">Connect a folder…</button>'}
          </div>
          <p style="font-size:11.5px;color:var(--text-2);margin-top:8px">Access uses the browser's File System Access API (Chrome/Edge) with an explicit folder picker — you choose the folder, you can revoke it anytime. Other browsers fall back to staging files you pick.</p>
        </div>`);
      /* ---- Google Drive ---- */
      const gSt = StoreCore.drive.status();
      let driveExtra = '';
      if (Drive.configured() && (Drive.token || Drive.connected)) {
        try {
          const about = await Drive.about();
          if (about && about.limit) {
            const dp = Math.round((about.usageInDrive || about.usage || 0) / about.limit * 100);
            driveExtra = `${bar(dp, 'linear-gradient(90deg,#34a853,#1a73e8)')}
              <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-2);margin-top:7px">
                <span><b>${fmtBytes(about.usageInDrive || about.usage || 0)}</b> used</span><span>${fmtBytes(Math.max(0, about.limit - (about.usageInDrive || about.usage || 0)))} free of ${fmtBytes(about.limit)}</span>
              </div>
              <div class="kv" style="margin-top:8px"><span>Google account</span><b>${esc(about.user || '')}</b></div>`;
          } else {
            driveExtra = '<div class="nc-empty">Google does not expose account storage numbers with the least-privilege drive.file scope — file operations still work normally.</div>';
          }
        } catch (e) { driveExtra = `<div class="sm-warn">Could not read Drive account info: ${esc(e.message)}</div>`; }
      }
      sec.push(`
        <div class="st-card">
          <h3>${ic('globe', 15)} Google Drive <span class="badge" style="margin-left:8px">${gSt.detail}</span></h3>
          ${driveExtra || '<div class="nc-empty" style="margin:6px 0">Not connected.</div>'}
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px">
            ${!Drive.configured() ? '<button class="btn primary" data-g="setup">Set up Google Drive…</button>'
              : (Drive.connected ? '<button class="btn danger" data-g="disc">Disconnect</button>' : '<button class="btn primary" data-g="conn">Connect Google Drive…</button>')}
            <button class="btn" data-g="open">Browse Drive in Explorer</button>
          </div>
        </div>`);
      host.innerHTML = sec.join('');
      const q = s => host.querySelector(s);
      if (q('[data-d=conn]')) q('[data-d=conn]').addEventListener('click', () => StoreCore.device.connect().then(render));
      if (q('[data-d=disc]')) q('[data-d=disc]').addEventListener('click', () => StoreCore.device.disconnect().then(render));
      if (q('[data-d=grant]')) q('[data-d=grant]').addEventListener('click', async () => { await StoreCore.device.requestPendingPermission(); render(); });
      if (q('[data-g=setup]')) q('[data-g=setup]').addEventListener('click', () => Drive.setupModal());
      if (q('[data-g=conn]')) q('[data-g=conn]').addEventListener('click', async () => { await StoreCore.drive.connect(); render(); });
      if (q('[data-g=disc]')) q('[data-g=disc]').addEventListener('click', async () => { await StoreCore.drive.disconnect(); render(); });
      if (q('[data-g=open]')) q('[data-g=open]').addEventListener('click', () => Apps.open('explorer', { loc: 'drive' }));
    }
    render();
    const onChange = () => render();
    document.addEventListener('cd-store-changed', onChange);
    document.addEventListener('cd-drive-changed', onChange);
    win.onClose = () => { alive = false; document.removeEventListener('cd-store-changed', onChange); document.removeEventListener('cd-drive-changed', onChange); };
  },
});

/* ---------------- Transfer Manager ---------------- */
Apps.register({
  id: 'transfers', name: 'Transfers', icon: 'upload', color: 'linear-gradient(135deg,#818cf8,#4f46e5)',
  cat: 'System', desc: 'Copy/move files between This Device, CloudDesk Storage and Google Drive with progress, verification and retry.', w: 880, h: 540, core: true,
  factory(body, win) {
    body.innerHTML = `<div class="app"><div class="tm-host" data-a="host" style="overflow:auto;padding:14px"></div></div>`;
    const host = body.querySelector('[data-a=host]');
    let alive = true;
    const statusBadge = j => {
      const map = { queued: 'Queued', running: j.phase || 'Running', done: 'Done', error: 'Failed' };
      return map[j.status] || j.status;
    };
    function render() {
      if (!alive) return;
      const jobs = StoreCore.transfers.jobs.slice().reverse();
      host.innerHTML = `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px">
          <b style="font-size:14px">Transfers between storage locations</b>
          <span style="flex:1"></span>
          <span style="font-size:11.5px;color:var(--text-2)">Copies are verified by size. Sources are never deleted automatically.</span>
        </div>
        ${jobs.length ? jobs.map(j => `
          <div class="st-card" data-job="${j.id}" style="padding:12px 14px">
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
              ${ic('file-text', 16)}<b style="font-size:13px">${esc(j.name)}</b>
              <span class="badge">${fmtBytes(j.size || 0)}</span>
              <span style="flex:1"></span>
              <span class="badge" style="${j.status === 'error' ? 'background:var(--err);color:#fff' : j.status === 'done' ? 'background:var(--ok,#16a34a);color:#fff' : ''}">${statusBadge(j)}</span>
            </div>
            <div style="font-size:12px;color:var(--text-2);margin:6px 0">${esc(j.from.label)} → ${esc(j.to.label)}${j.verified === true ? ' · <b style="color:var(--ok,#16a34a)">verified</b>' : ''}${j.verified === null && j.status === 'done' ? ' · size not reported (verify manually)' : ''}</div>
            ${j.status === 'running' ? `<div class="progress" style="height:8px"><i style="width:${j.pct}%;transition:width .2s"></i></div><div style="font-size:11px;color:var(--text-2);margin-top:4px">${fmtBytes(j.bytes || 0)} / ${fmtBytes(j.total || 0)} · ${j.pct}%</div>` : ''}
            ${j.error ? `<div class="sm-warn" style="margin-top:6px">${esc(j.error)}</div>` : ''}
            <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
              ${j.status === 'error' ? `<button class="btn sm" data-retry="${j.id}">Retry</button>` : ''}
              ${j.status === 'done' ? `<button class="btn sm" data-delsrc="${j.id}">${ic('trash', 12)} Delete original on ${esc(j.from.label)}</button>` : ''}
              ${j.status !== 'running' ? `<button class="btn sm" data-clear="${j.id}">Clear</button>` : ''}
            </div>
          </div>`).join('') : '<div class="empty">' + ic('upload', 34) + '<b>No transfers yet</b><p>In File Explorer, right-click a file → "Send a copy to" to transfer between storages.</p></div>'}`;
      host.querySelectorAll('[data-retry]').forEach(b => b.addEventListener('click', () => StoreCore.transfers.retry(b.dataset.retry)));
      host.querySelectorAll('[data-clear]').forEach(b => b.addEventListener('click', () => StoreCore.transfers.removeJob(b.dataset.clear)));
      host.querySelectorAll('[data-delsrc]').forEach(b => b.addEventListener('click', async () => {
        const job = StoreCore.transfers.jobs.find(x => x.id === b.dataset.delsrc);
        if (!job) return;
        if (job.status !== 'done') return;
        const ok = await Modal.confirm('Delete original', `The copy on ${job.to.label} is verified. Delete "${job.name}" on ${job.from.label}? This cannot be undone for device/Drive files (CloudDesk copies go to the Recycle Bin).`, true);
        if (!ok) return;
        try {
          await StoreCore.providers[job.from.provider].remove(job.from.rawItem);
          Notify.toast('Original deleted', `${job.name} removed from ${job.from.label}.`, 'trash');
          document.dispatchEvent(new CustomEvent('cd-fs-changed'));
        } catch (e) { Notify.toast('Could not delete', esc(e.message || String(e)), 'alert'); }
      }));
    }
    render();
    const onT = () => render();
    document.addEventListener('cd-transfer-changed', onT);
    win.onClose = () => { alive = false; document.removeEventListener('cd-transfer-changed', onT); };
  },
});

/* ---------------- Snipping Tool (real screen capture) ---------------- */
Apps.register({
  id: 'snip', name: 'Snipping Tool', icon: 'camera', color: 'linear-gradient(135deg,#38bdf8,#0369a1)',
  cat: 'System', desc: 'Capture your screen or a window with the browser Screen Capture API (you choose what to share).', w: 640, h: 520, core: true,
  factory(body, win) {
    body.innerHTML = `<div class="app">
      <div class="app-bar"><b style="font-size:13.5px">Snipping Tool</b><span style="flex:1"></span><span class="badge">Screen Capture API</span></div>
      <div class="app-flex">
        <div class="app-side">
          <div class="sec">Capture</div>
          <button class="btn primary" data-a="new" style="margin:8px">New snip…</button>
          <p style="font-size:11.5px;color:var(--text-2);padding:0 8px;line-height:1.6">The browser asks which screen, window or tab to share — the permission dialog is always shown, nothing is captured silently.</p>
          <div class="sec">Last capture</div>
          <div style="padding:8px"><img data-a="shot" style="max-width:100%;border-radius:8px;border:1px solid var(--stroke)" alt=""></div>
        </div>
        <div class="app-main" style="display:flex;flex-direction:column;gap:10px;align-items:center;justify-content:center">
          <div class="empty">${ic('camera', 38)}<b>No snips yet</b><p>Click "New snip", pick what to share, then capture a frame.</p></div>
        </div>
      </div></div>`;
    const shotImg = body.querySelector('[data-a=shot]');
    let lastBlob = null;
    body.querySelector('[data-a=new]').addEventListener('click', async () => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
        Notify.toast('Not supported', 'This browser does not expose the Screen Capture API.', 'alert');
        return;
      }
      let stream;
      try { stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'monitor' }, audio: false }); }
      catch (e) { if (e && e.name !== 'NotAllowedError') Notify.toast('Snipping Tool', esc(e.message || String(e)), 'alert'); return; } // user cancelled = silent
      try {
        const video = document.createElement('video');
        video.srcObject = stream; video.muted = true;
        await video.play();
        await new Promise(r => setTimeout(r, 350)); // let the frame settle
        const cv = document.createElement('canvas');
        cv.width = video.videoWidth || 1280; cv.height = video.videoHeight || 720;
        cv.getContext('2d').drawImage(video, 0, 0, cv.width, cv.height);
        stream.getTracks().forEach(t => t.stop());
        lastBlob = await new Promise(res => cv.toBlob(res, 'image/png'));
        const name = `Snip ${new Date().toLocaleString().replace(/[/:]/g, '-')}.png`;
        shotImg.src = URL.createObjectURL(lastBlob);
        body.querySelector('.empty').innerHTML = `${ic('camera', 38)}<b>Snip captured</b><p>${fmtBytes(lastBlob.size)} — saved to Pictures (cloud)</p>`;
        // persist into the user's Pictures folder (syncs to cloud)
        const roots = await FS.ensureRoots();
        await FS.addFile(roots.Pictures, name, lastBlob);
        Notify.toast('Snip saved', `${name} → Pictures`, 'camera');
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      } catch (e) {
        Notify.toast('Capture failed', esc(e.message || String(e)), 'alert');
        try { stream.getTracks().forEach(t => t.stop()); } catch (e2) { /* already stopped */ }
      }
    });
    shotImg.addEventListener('dblclick', () => { if (lastBlob) downloadBlob(lastBlob, 'snip.png'); });
  },
});

/* ---------------- To-Do (real, synced task list) ---------------- */
Apps.register({
  id: 'todo', name: 'To-Do', icon: 'check', color: 'linear-gradient(135deg,#f472b6,#be185d)',
  cat: 'Productivity', desc: 'Personal task list with completion, priorities and cloud sync.', w: 520, h: 560, single: true, core: true,
  factory(body, win) {
    body.innerHTML = `<div class="app">
      <div class="app-bar"><b style="font-size:13.5px">My Tasks</b><span style="flex:1"></span><span class="badge" data-a="count"></span></div>
      <div style="display:flex;gap:8px;padding:10px 12px;border-bottom:1px solid var(--stroke)">
        <input class="input" data-a="new" placeholder="Add a task and press Enter…" style="flex:1">
        <select data-a="prio" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px"><option value="">Normal</option><option value="high">High</option><option value="low">Low</option></select>
      </div>
      <div data-a="list" style="overflow:auto;flex:1;padding:6px 10px"></div>
      <div class="statusbar"><span data-a="s1"></span><span>Saved to your CloudDesk profile</span></div>
    </div>`;
    let tasks = null; // loaded async
    const listEl = body.querySelector('[data-a=list]');
    const save = () => { KV.set('todoTasks', tasks || []).catch(() => {}); };
    function render() {
      const t = tasks || [];
      const open = t.filter(x => !x.done), doneN = t.length - open.length;
      body.querySelector('[data-a=count]').textContent = `${open.length} open`;
      body.querySelector('[data-a=s1]').textContent = doneN ? `${doneN} completed` : '';
      listEl.innerHTML = t.length ? t.map((x, i) => `
        <div class="wrow side-row" data-i="${i}" style="${x.done ? 'opacity:.55' : ''}">
          <input type="checkbox" data-chk="${i}" ${x.done ? 'checked' : ''} style="accent-color:var(--accent)">
          <span class="n" style="${x.done ? 'text-decoration:line-through' : ''}${x.prio === 'high' && !x.done ? ';color:var(--err,#dc2626);font-weight:600' : ''}">${esc(x.text)}</span>
          <span class="c">${x.prio === 'high' ? 'High' : x.prio === 'low' ? 'Low' : ''}</span>
          <button class="ibtn" data-del="${i}" title="Delete">${ic('x', 12)}</button>
        </div>`).join('') : `<div class="empty">${ic('check', 34)}<b>All clear</b><p>Add your first task above.</p></div>`;
      listEl.querySelectorAll('[data-chk]').forEach(c => c.addEventListener('change', () => { tasks[+c.dataset.chk].done = c.checked; save(); render(); }));
      listEl.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { tasks.splice(+b.dataset.del, 1); save(); render(); }));
    }
    KV.get('todoTasks', []).then(t => { tasks = Array.isArray(t) ? t : []; render(); });
    const inp = body.querySelector('[data-a=new]');
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter' && inp.value.trim()) {
        tasks = tasks || [];
        tasks.unshift({ text: inp.value.trim().slice(0, 200), done: false, prio: body.querySelector('[data-a=prio]').value, ts: Date.now() });
        inp.value = ''; save(); render();
      }
    });
  },
});
