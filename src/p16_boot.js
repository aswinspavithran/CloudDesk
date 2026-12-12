/* ==================================================================
   CloudDesk — boot, global shortcuts, file-route extensions
   ================================================================== */
(function extendOpenFile() {
  const prev = openFile;
  openFile = async function (f) {
    if (!f) return;
    if (f.ext === 'cddoc') { await FS.touchRecent(f.id); return Apps.open('doc', { fileId: f.id }); }
    if (f.ext === 'cdsheet') { await FS.touchRecent(f.id); return Apps.open('sheet', { fileId: f.id }); }
    if (f.ext === 'cdslides') { await FS.touchRecent(f.id); return Apps.open('slides', { fileId: f.id }); }
    return prev(f);
  };
})();

function boot() {
  LockScreen.init();
  Taskbar.init();
  DesktopUI.init();
  StartMenu.init();
  Quick.init();
  Widgets.init();
  $('#tb-logo').innerHTML = ic('logo', 23);

  // desktop context menu on empty wallpaper area (covers wallpaper layer too)
  $('#wallpaper').addEventListener('contextmenu', e => { e.preventDefault(); DesktopUI.bgMenu(e.clientX, e.clientY); });
  Ctx.replay($('#wallpaper'));   // touch: long-press / two-finger tap on wallpaper

  // global shortcuts
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { Ctx._close(); StartMenu.close(); Quick.close(); if (povVisible()) return; Notify.close(); }
    if (e.altKey && e.key === 'Tab') { e.preventDefault(); WinMan.cycle(e.shiftKey ? -1 : 1); }
    if (e.key === 'F5' && State.user && !e.ctrlKey) { e.preventDefault(); DesktopUI.render(); Widgets.render(); DesktopUI.hint('Desktop refreshed'); }
    if (e.key === 'Meta' || (e.key === 'Escape' && e.ctrlKey)) { /* reserved */ }
  });
  function povVisible() { return document.querySelector('#present-ov.show'); }

  // unsaved-work guard when closing the tab entirely
  window.addEventListener('beforeunload', e => {
    const dirtyWins = State.win.filter(w => typeof w.beforeClose === 'function');
    if (dirtyWins.length) { e.preventDefault(); e.returnValue = ''; }
  });

  // re-layout on resize
  window.addEventListener('resize', debounce(() => {
    applySettings();
    if (State.user) { DesktopUI.render(); }
  }, 250));

  // auto-purge trash older than 30 days (only meaningful after sign-in)
  async function purgeOldTrash() {
    if (!State.user) return;
    const rows = await FS.trashList();
    const cutoff = Date.now() - 30 * 24 * 3600 * 1000;
    let n = 0;
    for (const f of rows) if (f.trashedAt < cutoff) { await FS.purge(f.id); n++; }
    if (n) Notify.toast('Recycle Bin', `${n} item(s) older than 30 days were auto-purged.`, 'trash');
  }
  window.__purgeOldTrash = purgeOldTrash;

  (async () => {
    await DB.open();
    await Cloud.init();
    if (Cloud.state() === 'signed-in') {
      // Firebase session persisted from a previous visit → straight to the desktop
      await Cloud.enterCloudDesktop(Cloud.fbUser);
      return;
    }
    await LockScreen.show();
    if (Cloud.state() === 'available') LockScreen.showAuth();
    else {
      // Firebase SDK unreachable (offline / CDN blocked) → legacy local accounts
      const last = localStorage.getItem('cd:lastUser');
      await LockScreen.renderUsers();
      if (last) {
        const u = await DB.get('users', last);
        if (u && !u.cloud) { LockScreen.pickUser(u); if (window.__purgeOldTrash) window.__purgeOldTrash().catch(() => {}); }
      }
    }
  })().catch(err => {
    console.error(err);
    $('#boot').innerHTML = `<div class="bwrap"><div class="bname" style="color:#ff9a9d">CloudDesk could not start</div>
      <div class="bsub" style="max-width:420px">${esc(err.message || String(err))}</div>
      <div class="bsub">Storage may be blocked. Try a different browser or enable site data.</div></div>`;
  });
}

window.addEventListener('DOMContentLoaded', boot);

/* debug/test surface */
window.CloudDesk = {
  get version() { return '2.0.0'; },
  get Cloud() { return Cloud; },
  Apps, WinMan, FS, Zip, DocIO, SheetIO, SlideIO, MiniPDF, Share, DB, KV, State, Auth, Modal, Notify,
  async testZipRoundtrip() {
    const blob = await Zip.create([
      { name: 'hello.txt', data: new TextEncoder().encode('Hello CloudDesk ZIP!') },
      { name: 'data.bin', data: new Uint8Array(5000).map((_, i) => i % 251) },
      { name: 'folder/inner.txt', data: new TextEncoder().encode('nested') },
      { name: 'folder/', dir: true, data: new Uint8Array(0) },
    ]);
    const entries = await Zip.extract(blob);
    const t = new TextDecoder().decode(entries.find(e => e.name === 'hello.txt').bytes);
    const b = entries.find(e => e.name === 'data.bin').bytes;
    const ok = t === 'Hello CloudDesk ZIP!' && b.length === 5000 && entries.find(e => e.name === 'folder/inner.txt');
    return ok ? 'zip-roundtrip OK' : 'zip-roundtrip FAILED';
  },
};

/* v3.10 freshness probe — deliberately NO service worker: SW cache-first HTML is exactly
   how a browser gets stuck on an old bundle even after a fresh deployment. Instead the
   bundle carries a build ID and fetches /version.json (served with Cache-Control: no-store)
   at boot; on a mismatch we surface an honest "reload to update" toast. */
if (/^https?:$/.test(location.protocol)) {
  setTimeout(() => {
    fetch('/version.json?cb=' + Date.now(), { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(v => {
        if (!v || !v.id || !window.CD_BUILD) return;
        if (String(v.id) !== String(window.CD_BUILD)) {
          Notify.toast('Cloud Desk update available', 'This page is showing an older build. Reload the page to load build ' + v.id + '.', 'refresh');
        }
      })
      .catch(() => { /* offline or no version file — nothing to do */ });
  }, 6000);
}
