/* ==================================================================
   CloudDesk — File Explorer
   ================================================================== */
/* global hint helper shared with the desktop shell */
function hint(msg) { try { DesktopUI.hint(msg); } catch (e) { /* shell not ready */ } }

const Expl = {
  clipboard: { mode: null, ids: [] },
  async pasteTo(target) {
    if (!this.clipboard.ids.length) return;
    const roots = await FS.ensureRoots();
    const dest = target === 'desktop' ? roots.Desktop : target;
    let n = 0;
    for (const id of this.clipboard.ids) {
      try { this.clipboard.mode === 'cut' ? await FS.move(id, dest) : await FS.copy(id, dest); n++; }
      catch (e) { Notify.toast('Paste failed', esc(e.message), 'alert'); }
    }
    if (this.clipboard.mode === 'cut') this.clipboard = { mode: null, ids: [] };
    if (n) Notify.toast('Pasted', `${n} item${n > 1 ? 's' : ''} pasted.`);
    document.dispatchEvent(new CustomEvent('cd-fs-changed'));
    DesktopUI.render();
  },
  uploadTo(target) {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.multiple = true;
    inp.addEventListener('change', async () => {
      const roots = await FS.ensureRoots();
      const dest = target === 'desktop' ? roots.Desktop : target;
      let ok = 0, fail = 0;
      for (const f of inp.files) {
        try { await FS.addFile(dest, f.name, f); ok++; }
        catch (e) { fail++; Notify.toast('Upload failed', esc(e.message), 'alert'); }
      }
      if (ok) Notify.toast('Upload complete', `${ok} file${ok > 1 ? 's' : ''} uploaded${fail ? `, ${fail} failed` : ''}.`, 'upload');
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      DesktopUI.render();
    });
    inp.click();
  }
};

function fileMenu(x, y, f, onDone) {
  const kind = kindOfExt(f.ext);
  const openWithSub = ['notepad', 'code', 'photos', 'media', 'sheet', 'doc', 'slides', 'pdftools'].map(id => {
    const app = Apps.get(id);
    return { icon: app.icon, label: app.name, onClick: () => Apps.open(id, { fileId: f.id }) };
  });
  const items = [];
  if (f.trashed) {
    items.push(
      { icon: 'undo', label: 'Restore', onClick: async () => { await FS.restore(f.id); onDone && onDone(); } },
      { icon: 'trash', label: 'Delete permanently', onClick: async () => { if (await Modal.confirm('Delete permanently', `Permanently delete "${esc(f.name)}"? This cannot be undone.`, true)) { await FS.purge(f.id); onDone && onDone(); DesktopUI.render(); } } },
    );
  } else {
    items.push({ icon: 'zap', label: 'Open', onClick: () => openFile(f) });
    if (!['folder'].includes(f.kind)) items.push({ icon: 'eye', label: 'Preview', onClick: () => previewFile(f) });
    items.push({ icon: 'chevron', label: 'Open with', children: openWithSub });
    items.push({ sep: true });
    items.push(
      { icon: 'download', label: 'Download', onClick: () => downloadFile(f) },
      { icon: 'edit', label: 'Rename', key: 'F2', onClick: () => { if (typeof onRenameInline === 'function') onRenameInline(f.id, f.name); } },
      { icon: 'copy', label: 'Copy', key: 'Ctrl+C', onClick: () => { Expl.clipboard = { mode: 'copy', ids: [f.id] }; hint('Copied to clipboard'); } },
      { icon: 'cut', label: 'Cut', key: 'Ctrl+X', onClick: () => { Expl.clipboard = { mode: 'cut', ids: [f.id] }; hint('Cut to clipboard'); } },
      { icon: 'share', label: 'Share (.cdshare)', onClick: () => Share.exportFile(f) },
      { sep: true },
      { icon: 'star', label: f.favorite ? 'Remove from favourites' : 'Add to favourites', onClick: async () => { await FS.toggleFav(f.id); onDone && onDone(); } },
      { icon: 'trash', label: 'Move to Recycle Bin', key: 'Del', onClick: async () => { await FS.trash(f.id); onDone && onDone(); DesktopUI.render(); Notify.toast('Moved to Recycle Bin', esc(f.name), 'trash'); } },
      { icon: 'info', label: 'Properties', onClick: () => Properties.file(f) },
    );
    if (f.kind === 'folder') {
      items.splice(1, 0, { icon: 'upload', label: 'Upload into folder', onClick: () => Expl.uploadTo(f.id) });
    }
  }
  Ctx.menu(x, y, items);
}

const Properties = {
  async file(f) {
    const path = (await FS.pathOf(f.id)).map(p => p.name).join(' / ');
    const versions = f.data && ['text', 'code', 'sheet', 'doc', 'slides'].includes(kindOfExt(f.ext)) ? await FS.versionsOf(f.id) : [];
    const body = `
      <div class="kv"><span>Name</span><b>${esc(f.name)}</b></div>
      <div class="kv"><span>Type</span><b>${f.kind === 'folder' ? 'Folder' : (f.ext ? '.' + f.ext.toUpperCase() + ' file' : 'File')}</b></div>
      <div class="kv"><span>Size</span><b>${f.kind === 'folder' ? '—' : fmtBytes(f.size)}</b></div>
      <div class="kv"><span>Location</span><b>${esc(path)}</b></div>
      <div class="kv"><span>Created</span><b>${fmtDate(f.createdAt)}</b></div>
      <div class="kv"><span>Modified</span><b>${fmtDate(f.updatedAt)}</b></div>
      ${f.trashed ? '<div class="kv"><span>Status</span><b>In Recycle Bin</b></div>' : ''}
      ${versions.length ? `<div style="margin-top:12px"><b style="color:var(--text);font-size:12.5px">Version history</b><div id="pv-vers" style="margin-top:6px"></div></div>` : ''}`;
    Modal.open({
      title: 'Properties', wide: true, body,
      buttons: [
        { label: 'Close' },
        { label: 'Share (.cdshare)', onClick: c => { Share.exportFile(f); } },
        { label: 'Download', primary: true, onClick: c => { downloadFile(f); } },
      ],
      onOpen: (m, close) => {
        const host = m.querySelector('#pv-vers');
        if (host) {
          host.innerHTML = versions.map(v => `<div class="kv" style="padding:4px 0"><span>${fmtDate(v.ts)} · ${fmtBytes(v.size)}</span><span>
            <button class="btn sm" data-restore="${v.id}">Restore</button> <button class="btn sm" data-dl="${v.id}">Download</button></span></div>`).join('');
          host.querySelectorAll('[data-restore]').forEach(b => b.addEventListener('click', async () => {
            await FS.restoreVersion(b.dataset.restore); close();
            document.dispatchEvent(new CustomEvent('cd-fs-changed'));
            Notify.toast('Version restored', 'The file was rolled back to the selected version.', 'undo');
          }));
          host.querySelectorAll('[data-dl]').forEach(b => b.addEventListener('click', async () => {
            const v = await DB.get('versions', b.dataset.dl);
            downloadBlob(v.data, f.name);
          }));
        }
      }
    });
  },
  app(app) {
    Modal.open({ title: app.name + ' — properties', body: `
      <div class="kv"><span>Name</span><b>${esc(app.name)}</b></div>
      <div class="kv"><span>Category</span><b>${esc(app.cat || 'System')}</b></div>
      <div class="kv"><span>Version</span><b>${esc(app.ver || '1.0.0')}</b></div>
      <div class="kv"><span>Type</span><b>${app.core ? 'Built-in system app' : 'Installed from CloudDesk App Store'}</b></div>
      <div class="kv"><span>Description</span><b>${esc(app.desc || '')}</b></div>` });
  }
};

async function previewFile(f) {
  const kind = kindOfExt(f.ext);
  await FS.touchRecent(f.id);
  let body = '';
  if (kind === 'image') body = `<div class="pv-body"><img src="${await blobToDataURL(f.data)}" alt="${esc(f.name)}"></div>`;
  else if (kind === 'pdf') {
    const url = URL.createObjectURL(f.data);
    body = `<div class="pv-body"><iframe src="${url}" sandbox="allow-same-origin" title="PDF preview"></iframe></div>`;
  }
  else if (kind === 'audio') body = `<div class="pv-body"><audio controls src="${URL.createObjectURL(f.data)}"></audio></div>`;
  else if (kind === 'video') body = `<div class="pv-body"><video controls src="${URL.createObjectURL(f.data)}"></video></div>`;
  else if (kind === 'zip') return previewArchive(f);
  else if (['text', 'code'].includes(kind)) {
    const t = await f.data.text();
    body = `<div class="pv-body"><pre class="mono">${esc(t.slice(0, 20000))}${t.length > 20000 ? '\n… (truncated preview)' : ''}</pre></div>`;
  }
  else {
    return Properties.file(f);
  }
  Modal.open({
    title: f.name, wide: true, body,
    buttons: [{ label: 'Close' }, { label: 'Download', primary: true, onClick: c => downloadFile(f) }],
  });
}

async function previewArchive(f) {
  let entries = [];
  let err = null;
  try { entries = await Zip.extract(f.data); } catch (e) { err = e; }
  Modal.open({
    title: `${f.name} — archive contents`, wide: true,
    body: err ? `<p>${esc(err.message)}</p>` : `
      <p style="margin-bottom:8px">${entries.filter(e => !e.dir).length} files inside this archive. Extract to a folder to edit them.</p>
      <div style="max-height:280px;overflow:auto;border:1px solid var(--stroke);border-radius:8px">
        ${entries.map(e => `<div class="side-row" style="padding:5px 10px">${e.dir ? ic('folder', 14) : ic(EXT_ICON[kindOfExt(extOf(e.name))], 14)}<span class="n">${esc(e.name)}</span><span class="c">${e.dir ? '' : fmtBytes(e.bytes.length)}</span></div>`).join('')}
      </div>`,
    buttons: err ? [{ label: 'Close' }] : [
      { label: 'Close' },
      { label: 'Extract all', primary: true, onClick: async close => {
        const roots = await FS.ensureRoots();
        const folder = await FS.mkdir(roots.Documents, extOf(f.name) ? f.name.replace(/\.[^.]+$/, '') : f.name);
        let n = 0;
        const dirs = new Map([[folder.id, '']]);
        for (const e of entries) {
          if (e.dir) {
            const parts = e.name.replace(/\/$/, '').split('/');
            let parent = folder.id, sofar = [];
            for (const p of parts) { sofar.push(p); const d = await FS.mkdir(parent, p); dirs[d.id] = sofar.join('/'); parent = d.id; }
          } else {
            const parts = e.name.split('/');
            const fname = parts.pop();
            let parent = folder.id;
            if (parts.length) {
              let sofar = [];
              for (const p of parts) {
                const key = sofar.join('/') + '/' + p;
                sofar.push(p);
                let found = null;
                for (const [id, pp] of dirs) if (pp === key) found = id;
                if (!found) { const d = await FS.mkdir(parent, p); dirs[d.id] = key; found = d.id; }
                parent = found;
              }
            }
            const blob = new Blob([e.bytes], { type: mimeOf(fname) });
            try { await FS.addFile(parent, fname, blob, { skipWhitelist: true }); n++; } catch (er) { /* skip unsupported */ }
          }
        }
        close();
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
        Notify.toast('Archive extracted', `${n} files extracted to "${folder.name}".`, 'archive');
        Apps.open('explorer', { folderId: folder.id });
      } },
    ],
  });
}

/* ==================================================================
   Explorer window
   ================================================================== */
function ExplorerFactory(body, win, args) {
  const roots = { p: FS.ensureRoots() };
  const st = {
    cur: { type: 'folder', id: null },   // folder | recent | fav | trash | storage | search
    hist: [], hIdx: -1,
    view: 'grid', sort: 'name', sel: new Set(),
    query: '', lastFolderId: null,
  };
  (async () => {
    const r = await roots.p;
    if (args.view === 'trash') st.cur = { type: 'trash' };
    else if (args.folderId) st.cur = { type: 'folder', id: args.folderId };
    else st.cur = { type: 'folder', id: r.Desktop };
    nav(st.cur, true);
  })();

  body.innerHTML = `
    <div class="app">
      <div class="app-bar">
        <button class="ibtn" data-a="back" title="Back">${ic('arrow-left', 15)}</button>
        <button class="ibtn" data-a="fwd" title="Forward">${ic('arrow-right', 15)}</button>
        <button class="ibtn" data-a="up" title="Up">${ic('arrow-up', 15)}</button>
        <div class="ex-crumb" data-a="crumb"></div>
        <div class="ex-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg><input placeholder="Search files" data-a="search"></div>
        <button class="btn sm" data-a="newdir">${ic('folder-plus', 13)} New</button>
        <button class="btn sm" data-a="upload">${ic('upload', 13)} Upload</button>
        <button class="ibtn" data-a="vgrid" title="Grid view">${ic('grid', 14)}</button>
        <button class="ibtn" data-a="vlist" title="List view">${ic('list', 14)}</button>
        <button class="ibtn" data-a="sort" title="Sort">${ic('sort', 14)}</button>
      </div>
      <div class="app-flex">
        <div class="app-side" data-a="side">
          <div class="sec">Quick access</div>
          <div class="side-row on" data-nav="home">${ic('home', 15)}<span class="n">Home</span></div>
          <div class="side-row" data-nav="recent">${ic('clock', 15)}<span class="n">Recent</span></div>
          <div class="side-row" data-nav="fav">${ic('star', 15)}<span class="n">Favourites</span></div>
          <div class="sec">Folders</div>
          <div data-a="roots"></div>
          <div class="sec">This device</div>
          <div class="side-row" data-nav="storage">${ic('hard-drive', 15)}<span class="n">Storage</span></div>
          <div class="side-row" data-nav="trash">${ic('trash', 15)}<span class="n">Recycle Bin</span></div>
          <div style="margin-top:auto;padding:12px 8px 4px" data-a="usage"></div>
        </div>
        <div class="app-main" data-a="main" tabindex="0"></div>
      </div>
      <div class="statusbar" data-a="status"><span></span><span></span></div>
    </div>`;

  const main = body.querySelector('[data-a=main]');
  const crumb = body.querySelector('[data-a=crumb]');
  const statusEls = body.querySelectorAll('[data-a=status] span');

  async function usageBar() {
    const used = await FS.usage();
    const quota = State.user.quotaBytes || 250 * 1024 * 1024;
    const pct = Math.min(100, Math.round(used / quota * 100));
    body.querySelector('[data-a=usage]').innerHTML = `
      <div style="font-size:11px;color:var(--text-2);margin-bottom:5px">Storage — ${fmtBytes(used)} / ${fmtBytes(quota)}</div>
      <div class="progress"><i style="width:${pct}%"></i></div>`;
  }

  async function nav(to, noHist = false) {
    st.cur = to; st.sel.clear(); st.query = '';
    body.querySelector('[data-a=search]').value = '';
    if (!noHist) { st.hist = st.hist.slice(0, st.hIdx + 1); st.hist.push(to); st.hIdx = st.hist.length - 1; }
    await render();
  }

  async function items() {
    const r = await roots.p;
    if (st.cur.type === 'folder') return FS.list(st.cur.id === 'root' ? 'root' : st.cur.id);
    if (st.cur.type === 'recent') return FS.recentList();
    if (st.cur.type === 'fav') return FS.favList();
    if (st.cur.type === 'trash') return FS.trashList();
    if (st.cur.type === 'search') return FS.search(st.query);
    return [];
  }

  function sortItems(rows) {
    const dir = 1;
    return [...rows].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
      if (st.sort === 'date') return (b.updatedAt - a.updatedAt) * dir;
      if (st.sort === 'size') return ((b.size || 0) - (a.size || 0)) * dir;
      if (st.sort === 'type') return (a.ext || '').localeCompare(b.ext || '') || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name, undefined, { numeric: true }) * dir;
    });
  }

  async function render() {
    const r = await roots.p;
    // sidebar highlights
    body.querySelectorAll('.side-row').forEach(s => s.classList.remove('on'));
    const map = { folder: st.cur.id === r.Desktop ? 'root:' + r.Desktop : null };
    const curBtn = body.querySelector(`.side-row[data-nav="${st.cur.type}"]`);
    if (curBtn) curBtn.classList.add('on');
    const rootBtn = body.querySelector(`.side-row[data-root="${st.cur.id}"]`);
    if (rootBtn) rootBtn.classList.add('on');
    // roots list
    const rootsHost = body.querySelector('[data-a=roots]');
    rootsHost.innerHTML = FS.ROOTS.map(n => `<div class="side-row" data-root="${r[n]}" data-nav-folder="${r[n]}">${ic(n === 'Desktop' ? 'monitor' : n === 'Pictures' ? 'image' : n === 'Music' ? 'music' : n === 'Videos' ? 'video' : 'folder', 15)}<span class="n">${n}</span></div>`).join('');
    rootsHost.querySelectorAll('[data-nav-folder]').forEach(s => s.addEventListener('click', () => nav({ type: 'folder', id: s.dataset.navFolder })));
    rootsHost.querySelectorAll('[data-root]').forEach(s => { if (s.dataset.root === st.cur.id) s.classList.add('on'); });
    // breadcrumb
    let crumbs = '<span style="cursor:default">CloudDesk</span>';
    if (st.cur.type === 'folder' && st.cur.id !== 'root') {
      const path = await FS.pathOf(st.cur.id);
      crumbs = `<span class="crumb" data-c="root">CloudDesk</span>` + path.map(p => `<svg class="sep" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg><span class="crumb" data-c="${p.id}">${esc(p.name)}</span>`).join('');
    } else if (st.cur.type === 'trash') crumbs += `<svg class="sep" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg><span class="crumb">Recycle Bin</span>`;
    else if (st.cur.type === 'recent') crumbs += `<svg class="sep" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg><span class="crumb">Recent</span>`;
    else if (st.cur.type === 'fav') crumbs += `<svg class="sep" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg><span class="crumb">Favourites</span>`;
    else if (st.cur.type === 'storage') crumbs += `<svg class="sep" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg><span class="crumb">Storage</span>`;
    else if (st.cur.type === 'search') crumbs += `<svg class="sep" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg><span class="crumb">Search: ${esc(st.query)}</span>`;
    crumb.innerHTML = crumbs;
    crumb.querySelectorAll('[data-c]').forEach(c => c.addEventListener('click', () => c.dataset.c === 'root' ? nav({ type: 'folder', id: 'root' }) : nav({ type: 'folder', id: c.dataset.c })));

    // main
    if (st.cur.type === 'storage') return renderStorage();
    const rows = sortItems(await items());
    const isTrash = st.cur.type === 'trash';
    if (st.view === 'grid') {
      main.innerHTML = `<div class="ex-grid">${rows.map(rowHtml).join('') || emptyHtml()}</div>`;
    } else {
      main.innerHTML = `<div class="ex-list">
        <div class="lrow head"><div>Name</div><div>Date modified</div><div>Type</div><div>Size</div></div>
        ${rows.map(rowHtmlList).join('') || emptyHtml()}</div>`;
    }
    // empty trash action button
    if (isTrash && rows.length) {
      const btn = el('button', 'btn danger sm', `${ic('trash', 12)} Empty Recycle Bin`);
      btn.style.cssText = 'position:absolute;right:12px;bottom:12px';
      btn.addEventListener('click', async () => { if (await Modal.confirm('Empty Recycle Bin', 'Permanently delete all items?', true)) { await FS.emptyTrash(); render(); DesktopUI.render(); } });
      main.style.position = 'relative';
      main.appendChild(btn);
    }
    bindRows();
    statusEls[0].textContent = `${rows.length} item${rows.length === 1 ? '' : 's'}`;
    statusEls[1].textContent = st.sel.size ? `${st.sel.size} selected` : (st.cur.type === 'trash' ? 'Deleted files are kept until you empty the bin' : '');
    body.querySelector('[data-a=vgrid]').classList.toggle('on', st.view === 'grid');
    body.querySelector('[data-a=vlist]').classList.toggle('on', st.view === 'list');
    await usageBar();
    WinMan.setTitle(win, st.cur.type === 'folder' ? (st.cur.id === 'root' ? 'CloudDesk' : (await FS.get(st.cur.id))?.name || 'Explorer') : { recent: 'Recent files', fav: 'Favourites', trash: 'Recycle Bin', storage: 'Storage', search: 'Search' }[st.cur.type]);
  }

  function emptyHtml() {
    const msgs = { trash: ['Recycle Bin is empty', 'Deleted files appear here before permanent removal'], recent: ['No recent files', 'Files you open will show up here'], fav: ['No favourites', 'Star a file to pin it here'], search: ['No results', 'Try a different search term'], folder: ['This folder is empty', 'Use Upload or right-click to add files'] };
    const m = msgs[st.cur.type] || msgs.folder;
    return `<div class="empty" style="width:100%">${ic('folder', 38)}<b>${m[0]}</b><p>${m[1]}</p></div>`;
  }

  function rowHtml(f) {
    const kind = kindOfExt(f.ext);
    return `<div class="fitem ${st.sel.has(f.id) ? 'sel' : ''}" data-id="${f.id}" data-folder="${f.kind === 'folder' ? 1 : 0}" ${f.kind === 'folder' ? 'draggable="true"' : 'draggable="true"'}>
      <div class="fi">${ic(EXT_ICON[kind], 34, f.favorite ? 'favstar' : '')}</div>
      <div class="nm">${esc(f.name)}</div>
      <div class="st">${f.kind === 'folder' ? 'Folder' : fmtBytes(f.size)}</div>
    </div>`;
  }
  function rowHtmlList(f) {
    const kind = kindOfExt(f.ext);
    return `<div class="lrow ${st.sel.has(f.id) ? 'sel' : ''}" data-id="${f.id}" data-folder="${f.kind === 'folder' ? 1 : 0}" draggable="true">
      <div class="nm">${ic(EXT_ICON[kind], 17, f.favorite ? 'favstar' : '')}<span>${esc(f.name)}</span></div>
      <div>${fmtDate(f.updatedAt)}</div>
      <div>${f.kind === 'folder' ? 'Folder' : (f.ext ? f.ext.toUpperCase() : 'File')}</div>
      <div>${f.kind === 'folder' ? '' : fmtBytes(f.size)}</div>
    </div>`;
  }

  function bindRows() {
    main.querySelectorAll('[data-id]').forEach(row => {
      const id = row.dataset.id;
      row.addEventListener('click', e => {
        if (!e.ctrlKey && !e.metaKey) { st.sel.clear(); }
        if (st.sel.has(id) && st.sel.size === 1 && !e.ctrlKey) { st.sel.clear(); }
        else st.sel.add(id);
        syncSel();
      });
      row.addEventListener('dblclick', async () => {
        const f = await FS.get(id);
        if (!f) return;
        if (st.cur.type === 'trash') return Properties.file(f);
        if (f.kind === 'folder') nav({ type: 'folder', id: f.id });
        else openFile(f);
      });
      row.addEventListener('contextmenu', async e => {
        e.preventDefault(); e.stopPropagation();
        st.sel.clear(); st.sel.add(id); syncSel();
        const f = await FS.get(id);
        fileMenu(e.clientX, e.clientY, f, () => { render(); });
      });
      row.addEventListener('dragstart', e => {
        const ids = st.sel.has(id) ? [...st.sel] : [id];
        e.dataTransfer.setData('text/cd-ids', JSON.stringify(ids));
        e.dataTransfer.effectAllowed = 'move';
      });
      if (row.dataset.folder === '1') {
        row.addEventListener('dragover', e => { e.preventDefault(); row.classList.add('drop-target'); });
        row.addEventListener('dragleave', () => row.classList.remove('drop-target'));
        row.addEventListener('drop', async e => {
          e.preventDefault(); e.stopPropagation();
          row.classList.remove('drop-target');
          const ids = JSON.parse(e.dataTransfer.getData('text/cd-ids') || '[]');
          for (const fid of ids) { if (fid !== id) try { await FS.move(fid, id); } catch (er) { Notify.toast('Move failed', esc(er.message), 'alert'); } }
          if (ids.length) { render(); DesktopUI.render(); }
          if (e.dataTransfer.files && e.dataTransfer.files.length) {
            for (const fl of e.dataTransfer.files) { try { await FS.addFile(id, fl.name, fl); } catch (er) { Notify.toast('Upload failed', esc(er.message), 'alert'); } }
            render();
          }
        });
      }
    });
    // external file drops
    main.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
    main.addEventListener('drop', async e => {
      if (!e.dataTransfer.files || !e.dataTransfer.files.length || st.cur.type !== 'folder') return;
      e.preventDefault();
      let n = 0;
      for (const fl of e.dataTransfer.files) {
        try { await FS.addFile(st.cur.id, fl.name, fl); n++; } catch (er) { Notify.toast('Upload failed', esc(er.message), 'alert'); }
      }
      if (n) Notify.toast('Upload complete', `${n} file${n > 1 ? 's' : ''} uploaded.`, 'upload');
      render();
    });
  }
  function syncSel() {
    main.querySelectorAll('[data-id]').forEach(row => row.classList.toggle('sel', st.sel.has(row.dataset.id)));
    statusEls[1].textContent = st.sel.size ? `${st.sel.size} selected` : '';
  }

  function renderStorage() {
    main.innerHTML = '<div style="padding:16px"></div>';
    FS.usage().then(async used => {
      const quota = State.user.quotaBytes || 250 * 1024 * 1024;
      const est = await storageEstimate();
      const rows = await DB.byIndex('files', 'owner', State.user.id);
      const byKind = {};
      for (const f of rows) if (!f.trashed && f.kind === 'file') { const k = kindOfExt(f.ext); byKind[k] = (byKind[k] || 0) + (f.size || 0); }
      const order = Object.entries(byKind).sort((a, b) => b[1] - a[1]);
      const pct = Math.min(100, Math.round(used / quota * 100));
      main.innerHTML = `
        <div style="padding:18px;max-width:640px">
          <div class="st-card">
            <h3>CloudDesk storage</h3>
            <div class="progress" style="height:10px"><i style="width:${pct}%"></i></div>
            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-2);margin-top:8px">
              <span>${fmtBytes(used)} used</span><span>${fmtBytes(quota - used)} free of ${fmtBytes(quota)}</span>
            </div>
            <div style="margin-top:12px">${order.map(([k, v]) => `<div class="kv"><span>${k}</span><b>${fmtBytes(v)}</b></div>`).join('') || '<div class="nc-empty">No files yet</div>'}</div>
          </div>
          ${est ? `<div class="st-card"><h3>Browser storage (device)</h3>
            <div class="kv"><span>Used by this origin</span><b>${fmtBytes(est.usage || 0)}</b></div>
            <div class="kv"><span>Estimated quota</span><b>${fmtBytes(est.quota || 0)}</b></div>
            <p style="font-size:11.5px;margin-top:8px">Real values from the browser Storage API. CloudDesk files are persisted here (IndexedDB).</p></div>` : ''}
          <div class="st-card">
            <h3>Maintenance</h3>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn" data-m="empty">${ic('trash', 13)} Empty Recycle Bin</button>
              <button class="btn" data-m="backup">${ic('save', 13)} Backup my files</button>
              <button class="btn" data-m="restore">${ic('upload', 13)} Restore backup</button>
            </div>
          </div>
        </div>`;
      main.querySelector('[data-m=empty]').addEventListener('click', async () => { if (await Modal.confirm('Empty Recycle Bin', 'Permanently delete all items?', true)) { await FS.emptyTrash(); render(); DesktopUI.render(); } });
      main.querySelector('[data-m=backup]').addEventListener('click', async () => {
        const blob = await Share.exportBackup();
        downloadBlob(blob, `clouddesk-backup-${new Date().toISOString().slice(0, 10)}.cdbackup`);
        Notify.toast('Backup created', 'Download your .cdbackup file and keep it safe.', 'save');
      });
      main.querySelector('[data-m=restore]').addEventListener('click', () => {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.cdbackup,application/json';
        inp.addEventListener('change', async () => {
          try { const n = await Share.importBackup(inp.files[0]); Notify.toast('Backup restored', `${n} files imported.`, 'check'); render(); DesktopUI.render(); }
          catch (e) { Modal.alert('Restore failed', esc(e.message)); }
        });
        inp.click();
      });
    });
  }

  /* toolbar wiring */
  body.querySelector('[data-a=back]').addEventListener('click', () => { if (st.hIdx > 0) { st.hIdx--; nav(st.hist[st.hIdx], true); } });
  body.querySelector('[data-a=fwd]').addEventListener('click', () => { if (st.hIdx < st.hist.length - 1) { st.hIdx++; nav(st.hist[st.hIdx], true); } });
  body.querySelector('[data-a=up]').addEventListener('click', async () => {
    if (st.cur.type !== 'folder' || st.cur.id === 'root') return;
    const f = await FS.get(st.cur.id);
    nav({ type: 'folder', id: f?.parentId || 'root' });
  });
  body.querySelector('[data-a=newdir]').addEventListener('click', async () => {
    if (st.cur.type !== 'folder') { Notify.toast('New folder', 'Navigate to a folder first.', 'info'); return; }
    const f = await FS.mkdir(st.cur.id === 'root' ? 'root' : st.cur.id);
    render(); if (st.cur.id === (await roots.p).Desktop) DesktopUI.render();
    setTimeout(() => inlineRename(f.id, f.name), 60);
  });
  body.querySelector('[data-a=upload]').addEventListener('click', () => {
    if (st.cur.type !== 'folder') { Notify.toast('Upload', 'Navigate to a folder first.', 'info'); return; }
    Expl.uploadTo(st.cur.id === 'root' ? 'root' : st.cur.id);
    setTimeout(render, 600);
  });
  body.querySelector('[data-a=vgrid]').addEventListener('click', () => { st.view = 'grid'; render(); });
  body.querySelector('[data-a=vlist]').addEventListener('click', () => { st.view = 'list'; render(); });
  body.querySelector('[data-a=sort]').addEventListener('click', e => {
    const r = e.currentTarget.getBoundingClientRect();
    Ctx.menu(r.left, r.bottom + 4, ['name', 'date', 'type', 'size'].map(s => ({
      icon: st.sort === s ? 'check' : 'circle', label: { name: 'Name', date: 'Date modified', type: 'Type', size: 'Size' }[s],
      onClick: () => { st.sort = s; render(); },
    })));
  });
  const searchInp = body.querySelector('[data-a=search]');
  searchInp.addEventListener('input', debounce(() => {
    const q = searchInp.value.trim();
    if (!q) {
      if (st.cur.type === 'search') nav({ type: 'folder', id: st.lastFolderId || 'root' });
      return;
    }
    st.lastFolderId = st.cur.type === 'folder' ? st.cur.id : st.lastFolderId;
    st.query = q; st.cur = { type: 'search' }; render();
  }, 250));
  body.querySelectorAll('.side-row[data-nav]').forEach(s => s.addEventListener('click', () => {
    const t = s.dataset.nav;
    if (t === 'home') nav({ type: 'folder', id: 'root' });
    else nav({ type: t });
  }));
  // sidebar toggle (mobile)
  const side = body.querySelector('[data-a=side]');
  main.addEventListener('click', e => { if (WinMan.isMobile() && side.classList.contains('open') && !e.target.closest('.app-side')) side.classList.remove('open'); });

  async function inlineRename(id, current) {
    const row = main.querySelector(`[data-id="${id}"] .nm`) || main.querySelector(`[data-id="${id}"] span`);
    if (!row) return;
    const input = document.createElement('input');
    input.value = current;
    row.replaceWith(input); input.focus(); input.select();
    const finish = async save => {
      const v = input.value.trim();
      if (save && v && v !== current) await FS.rename(id, v);
      render(); DesktopUI.render();
    };
    input.addEventListener('keydown', e => { if (e.key === 'Enter') finish(true); else if (e.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('pointerdown', e => e.stopPropagation());
  }
  window.onRenameInline = (id, name) => { inlineRename(id, name); };

  main.addEventListener('contextmenu', async e => {
    if (e.target.closest('[data-id]')) return;
    e.preventDefault();
    const r = await roots.p;
    if (st.cur.type === 'folder') {
      Ctx.menu(e.clientX, e.clientY, [
        { icon: 'folder-plus', label: 'New folder', onClick: async () => { const f = await FS.mkdir(st.cur.id === 'root' ? 'root' : st.cur.id); render(); setTimeout(() => inlineRename(f.id, f.name), 60); } },
        { icon: 'upload', label: 'Upload files', onClick: () => { Expl.uploadTo(st.cur.id === 'root' ? 'root' : st.cur.id); setTimeout(render, 600); } },
        { sep: true },
        { icon: 'paste', label: 'Paste', disabled: !Expl.clipboard.ids.length, onClick: () => { Expl.pasteTo(st.cur.id === 'root' ? 'root' : st.cur.id); setTimeout(render, 300); } },
        { icon: 'refresh', label: 'Refresh', onClick: render },
      ]);
    }
  });

  main.addEventListener('keydown', async e => {
    if (e.key === 'Delete' && st.sel.size) {
      if (st.cur.type === 'trash') { if (await Modal.confirm('Delete permanently', `Permanently delete ${st.sel.size} item(s)?`, true)) { for (const id of st.sel) await FS.purge(id); render(); DesktopUI.render(); } }
      else { for (const id of st.sel) await FS.trash(id); Notify.toast('Moved to Recycle Bin', `${st.sel.size} item(s)`, 'trash'); render(); DesktopUI.render(); }
    }
    if (e.key === 'F2' && st.sel.size === 1) { const id = [...st.sel][0]; const f = await FS.get(id); inlineRename(id, f.name); }
    if (e.key === 'Backspace') body.querySelector('[data-a=up]').click();
    if (e.key === 'a' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); (await items()).forEach(f => st.sel.add(f.id)); syncSel(); }
    if ((e.key === 'c' || e.key === 'x') && (e.ctrlKey || e.metaKey) && st.sel.size) {
      Expl.clipboard = { mode: e.key === 'c' ? 'copy' : 'cut', ids: [...st.sel] }; hint('Clipboard updated');
    }
    if (e.key === 'v' && (e.ctrlKey || e.metaKey) && Expl.clipboard.ids.length && st.cur.type === 'folder') {
      Expl.pasteTo(st.cur.id === 'root' ? 'root' : st.cur.id); setTimeout(render, 300);
    }
    if (e.key === 'Enter' && st.sel.size === 1) { const row = main.querySelector(`[data-id="${[...st.sel][0]}"]`); if (row) row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }
  });
  main.focus();

  // keep in sync with external changes (uploads, saves from editors)
  const onFsChange = () => { render(); };
  document.addEventListener('cd-fs-changed', onFsChange);
  win.onClose = () => document.removeEventListener('cd-fs-changed', onFsChange);
}
