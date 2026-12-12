/* ==================================================================
   CloudDesk v3.5 — Windows 11 Start menu upgrade
   Centered large floating panel: search top, Pinned 6-col grid from the
   user's REAL installed apps (pageable), Recommended from the user's
   REAL recent files, footer profile + power menu (Lock/Shut Down/Restart).
   All-apps view. Right-click app context menus (pin/unpin/uninstall).
   ================================================================== */

const StartUI = {
  _page: 0,
  async pinnedIds() { try { return (await KV.get('pinnedStart', null)) || null; } catch (e) { return null; } },
  async setPinned(ids) { try { await KV.set('pinnedStart', ids); } catch (e) { /* private mode */ } },

  appMenu(app, x, y, rerender) {
    Ctx.menu(x, y, [
      { icon: 'play', label: 'Open', onClick: () => Apps.open(app.id) },
      { icon: 'pin', label: 'Pin to taskbar', onClick: async () => { const pins = await KV.get('pinned', []); if (!pins.includes(app.id)) { pins.push(app.id); await KV.set('pinned', pins); Taskbar.render(); } Notify.toast('Pinned', app.name + ' pinned to the taskbar.', 'pin'); } },
      { icon: 'pin-off', label: 'Unpin from taskbar', onClick: async () => { await KV.set('pinned', (await KV.get('pinned', [])).filter(i2 => i2 !== app.id)); Taskbar.render(); } },
      { icon: 'settings', label: 'App settings', onClick: () => Apps.open('settings', { page: 'apps' }) },
      { sep: true },
      { icon: 'trash', label: 'Uninstall', onClick: async () => {
        if (await Modal.confirm('Uninstall ' + app.name + '?', 'Removes the installation record and its app data. Your documents are kept.', true)) {
          try { await Apps.uninstall(app.id); Notify.toast('Uninstalled', app.name + ' was removed.', 'check'); if (rerender) rerender(); } catch (e) { Notify.toast('Uninstall failed', esc(e.message || ''), 'alert'); }
        }
      } },
    ]);
  },

  /* render the pinned grid + recommended into the existing #start panel */
  async upgrade(startEl) {
    const panel = startEl.querySelector('#st-panel') || startEl;
    if (!panel) return;
    const all = Apps.list().filter(a => !a.hidden);
    const pinned = await this.pinnedIds();
    const pinnedApps = pinned ? pinned.map(id => all.find(a => a.id === id)).filter(Boolean) : all.slice(0, 12);
    const perPage = 12;
    const pages = Math.max(1, Math.ceil(pinnedApps.length / perPage));
    this._page = Math.min(this._page, pages - 1);
    const pageApps = pinnedApps.slice(this._page * perPage, this._page * perPage + perPage);

    // real recent files (top-level, not trashed), newest first
    let recent = [];
    try {
      const files = await DB.byIndex('files', 'owner', State.user.id);
      recent = files.filter(f => f.kind === 'file' && !f.trashed).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 6);
    } catch (e) { /* local-only */ }

    const host = panel.querySelector('[data-a=startgrid]');
    if (!host) return;
    host.innerHTML = `
      <div class="su-sec"><span>Pinned</span>
        <div class="su-pager">${pages > 1 ? `<button class="ibtn" data-pg="-1">${ic('arrow-left', 12)}</button><span>${this._page + 1}/${pages}</span><button class="ibtn" data-pg="1">${ic('arrow-right', 12)}</button>` : ''}</div>
      </div>
      <div class="su-grid">${pageApps.map(a => `<div class="su-app" data-app="${a.id}">
        <span class="tile" style="--tbg:${a.color};width:38px;height:38px;border-radius:10px">${ic(a.icon, 19)}</span><span class="n">${esc(a.name)}</span></div>`).join('')}</div>
      ${recent.length ? `<div class="su-sec"><span>Recommended</span><button class="ibtn" data-a="more">${ic('chevron', 12)}</button></div>
      <div class="su-recent">${recent.map(f => `<div class="su-file" data-file="${f.id}">
        <span class="tile" style="width:28px;height:28px;border-radius:7px;background:var(--hover)">${ic(EXT_ICON[kindOfExt(f.ext)], 14)}</span>
        <span style="min-width:0"><b>${esc(f.name.slice(0, 24))}</b><small style="display:block;color:var(--text-3)">${new Date(f.updatedAt || Date.now()).toLocaleDateString()}</small></span></div>`).join('')}</div>` : ''}`;
    host.querySelectorAll('.su-app').forEach(aEl => {
      aEl.addEventListener('click', () => { StartMenu.close(); Apps.open(aEl.dataset.app); });
      aEl.addEventListener('contextmenu', e => {
        e.preventDefault();
        const app = all.find(x => x.id === aEl.dataset.app);
        this.appMenu(app, e.clientX, e.clientY, () => this.upgrade(startEl));
      });
      Ctx.replay(aEl);   // touch: long-press / two-finger tap → same Start-tile menu
    });
    host.querySelectorAll('[data-pg]').forEach(b => b.addEventListener('click', () => { this._page = Math.max(0, Math.min(pages - 1, this._page + parseInt(b.dataset.pg))); this.upgrade(startEl); }));
    host.querySelectorAll('.su-file').forEach(fEl => fEl.addEventListener('click', async () => {
      StartMenu.close();
      const f = (await DB.byIndex('files', 'owner', State.user.id)).find(x => x.id === fEl.dataset.file);
      if (f) { const kind = kindOfExt(f.ext); const appMap = { image: 'photos', audio: 'music', video: 'videos', pdf: 'pdf', doc: 'writer', text: 'notepad', code: 'code', sheet: 'sheets', slides: 'slides' }; Apps.open(appMap[kind] || 'notepad', { file: f.id }); }
    }));
    const more = host.querySelector('[data-a=more]');
    if (more) more.addEventListener('click', () => { StartMenu._all = true; StartMenu.render(); });
  },
};

/* patch StartMenu.render to add the upgraded sections */
function initStartUI() {
  const orig = StartMenu.render;
  StartMenu.render = async function (searchMode) {
    await orig.call(this, searchMode);
    const panel = document.querySelector('#start #st-panel') || document.querySelector('#start');
    if (panel && !searchMode) {
      let grid = panel.querySelector('[data-a=startgrid]');
      if (!grid) {
        grid = el('div');
        grid.dataset.a = 'startgrid';
        const anchor = panel.querySelector('#st-allbtn') || panel.querySelector('#st-results') || panel.querySelector('#st-user');
        if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(grid, anchor);
        else panel.appendChild(grid);
      }
      if (!grid.querySelector('.su-grid')) await StartUI.upgrade(document.querySelector('#start'));
    }
  };
}

/* desktop context menu upgrade: View / Sort / New / Refresh / Display / Personalize */
function initDesktopMenus() {
  document.addEventListener('cd-desktop-ready', () => {
    const origBg = DesktopUI.bgMenu;
    DesktopUI.bgMenu = function (x, y) {
      const view = (async () => {})();
      Ctx.menu(x, y, [
        { icon: 'grid', label: 'View', children: [
          { label: 'Large icons', onClick: async () => { DesktopUI.iconScale = 1.25; DesktopUI.render(); } },
          { label: 'Medium icons', onClick: async () => { DesktopUI.iconScale = 1; DesktopUI.render(); } },
          { label: 'Small icons', onClick: async () => { DesktopUI.iconScale = 0.8; DesktopUI.render(); } },
          { label: 'Auto arrange icons', onClick: () => { DesktopUI.sortIcons(); Notify.toast('Desktop', 'Icons auto-arranged.', 'check'); } },
          { label: 'Align icons to grid', onClick: () => { DesktopUI.sortIcons(); } },
        ] },
        { icon: 'sort', label: 'Sort by', children: [
          { label: 'Name', onClick: () => DesktopUI.sortIcons() },
          { label: 'Refresh', onClick: () => DesktopUI.render() },
        ] },
        { label: 'Refresh', onClick: () => DesktopUI.render() },
        { sep: true },
        { icon: 'folder', label: 'New', children: [
          { label: 'Folder', onClick: async () => { const r = await FS.ensureRoots(); const f = await FS.create({ parentId: r.Desktop, name: 'New folder', kind: 'folder' }); DesktopUI.render(); Notify.toast('Folder created', f.name, 'check'); } },
          { label: 'Text document', onClick: async () => { const r = await FS.ensureRoots(); const f = await FS.create({ parentId: r.Desktop, name: 'New document.txt', kind: 'file', ext: 'txt', data: '' }); DesktopUI.render(); } },
        ] },
        { sep: true },
        { icon: 'monitor', label: 'Display settings', onClick: () => Apps.open('settings', { page: 'display' }) },
        { icon: 'palette', label: 'Personalize', onClick: () => Apps.open('settings', { page: 'personalization' }) },
        { icon: 'info', label: 'Properties', onClick: () => Modal.open({ title: 'Cloud Desk desktop', body: '<p style="font-size:12.5px;line-height:1.7">CloudDesk Web OS — Windows 11-style desktop environment in your browser.<br>Cloud storage: Firestore + Firebase Storage. Local cache: IndexedDB.</p>', buttons: [{ label: 'OK' }] }) },
      ]);
    };
    // long-press context menu for touch (desktop icons + files)
    let lp = null;
    document.addEventListener('touchstart', e => {
      const t = e.target.closest && (e.target.closest('.dicon') || e.target.closest('.fitem') || e.target.closest('.lrow'));
      if (!t) return;
      lp = setTimeout(() => {
        const r = t.getBoundingClientRect();
        t.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 20, clientY: r.top + 20 }));
      }, 550);
    }, { passive: true });
    document.addEventListener('touchend', () => clearTimeout(lp));
    document.addEventListener('touchmove', () => clearTimeout(lp));
  });
}
