/* ==================================================================
   CloudDesk v3.5 — Keyboard shortcut system, Run dialog, Task Manager
   Centralized manager (context-aware, input-safe, priority: app > window >
   desktop) · Win-key alternatives via Ctrl+Alt (browsers reserve Win) ·
   Alt+F4 / Alt+Tab / Alt+Space / Win-arrows equivalents · F2/F5/Delete/
   Shift+Delete/Ctrl+Shift+N handled per active app · Run maps safe commands
   · Task Manager shows REAL open windows (End Task closes them) — no fake
   hardware stats. Availability of browser-reserved keys is stated honestly.
   ================================================================== */

const Keys = {
  handled: false,

  /* text-input guard — never steal typing */
  inField(t) { const el2 = t && t.closest && t.closest('input, textarea, [contenteditable="true"], [contenteditable=""], select'); return !!el2; },

  activeWin() { return WinMan.active(); },

  /* desktop-level snap/show-desktop helpers */
  snapActive(dir) {
    const w = this.activeWin();
    if (!w) return;
    if (dir === 'max') { if (!w.maximized) WinMan.toggleMax(w); return; }
    if (dir === 'restore') { if (w.maximized) WinMan.toggleMax(w); else WinMan.minimize(w); return; }
    const vw = innerWidth, vh = innerHeight - 56, half = Math.round(vw / 2);
    if (dir === 'left') WinMan.snapWindow(w, { z: 'custom', rect: { x: 0, y: 0, w: half, h: vh } });
    if (dir === 'right') WinMan.snapWindow(w, { z: 'custom', rect: { x: vw - half, y: 0, w: half, h: vh } });
  },
  showDesktop(minimize) {
    for (const w of [...State.win]) minimize ? WinMan.minimize(w) : WinMan.restore(w);
  },

  init() {
    document.addEventListener('keydown', e => {
      this.handled = false;
      const k = e.key, c = e.ctrlKey, s = e.shiftKey, a = e.altKey;
      const field = this.inField(e.target);
      const act = this.activeWin();

      /* ---------- browser-reserved: never claim these ---------- */
      if (k === 'F11' || k === 'F12' || (c && k === 't' && !field)) return; // browser fullscreen / devtools / new browser tab

      /* ---------- Ctrl+Shift+L: sign out (v3.12) ---------- */
      // CloudDesk-specific; never claimed inside text fields or editors, and
      // confirmation is required before the centralized logout service runs.
      if (c && s && (k === 'L' || k === 'l') && !field) {
        e.preventDefault();
        if (typeof Cloud !== 'undefined' && Cloud.logout && State.user) {
          Modal.confirm('Sign out?', 'Keyboard shortcut Ctrl+Shift+L. Your desktop is saved and the session is closed safely.', true, 'Sign Out')
            .then(ok => { if (ok) Cloud.logout('keyboard-shortcut'); });
        }
        return;
      }

      /* ---------- app-context shortcuts ---------- */
      const appId = act && act.appId;
      if (appId === 'browser' && !field) {
        const b = act;
        if (c && k === 'l') { b.el.querySelector('[data-a=url]').focus(); e.preventDefault(); return; }
        if (c && k === 'r') { b.el.querySelector('[data-a=reload]').click(); e.preventDefault(); return; }
        if (a && k === 'ArrowLeft') { b.el.querySelector('[data-a=back]').click(); e.preventDefault(); return; }
        if (a && k === 'ArrowRight') { b.el.querySelector('[data-a=fwd]').click(); e.preventDefault(); return; }
        if (c && k === 'w') { const idx = b._activeIdx != null ? b._activeIdx : 0; b._closeTab && b._closeTab(idx); e.preventDefault(); return; }
        if (c && k === 'Tab') { b._cycleTab && b._cycleTab(e.shiftKey ? -1 : 1); e.preventDefault(); return; }
      }
      if (appId === 'explorer' && !field) {
        const ex = act;
        if (k === 'F2') { ex._renameSelected && ex._renameSelected(); e.preventDefault(); return; }
        if (k === 'F5') { ex._refresh && ex._refresh(); e.preventDefault(); return; }
        if (k === 'Delete' && !s) { ex._deleteSelected && ex._deleteSelected(); e.preventDefault(); return; }
        if (k === 'Delete' && s) { ex._deleteSelected && ex._deleteSelected(true); e.preventDefault(); return; }
        if (c && s && (k === 'N' || k === 'n')) { ex._newFolder && ex._newFolder(); e.preventDefault(); return; }
        if (c && (k === 'c' || k === 'C')) { ex._copySel && ex._copySel(false); e.preventDefault(); return; }
        if (c && (k === 'x' || k === 'X')) { ex._copySel && ex._copySel(true); e.preventDefault(); return; }
        if (c && (k === 'v' || k === 'V')) { ex._pasteSel && ex._pasteSel(); e.preventDefault(); return; }
        if (c && (k === 'a' || k === 'A')) { ex._selectAll && ex._selectAll(); e.preventDefault(); return; }
        if (a && k === 'ArrowUp') { ex._goUp && ex._goUp(); e.preventDefault(); return; }
        if (k === 'Enter') { ex._openSelected && ex._openSelected(); e.preventDefault(); return; }
        if (k === 'Backspace') { ex._goBack && ex._goBack(); e.preventDefault(); return; }
      }
      if (appId === 'notepad' || appId === 'calc') { /* apps handle their own keys */ }

      /* ---------- window management ---------- */
      if (a && k === 'F4') { if (act) WinMan.close(act); else { StartMenu.close(); } e.preventDefault(); return; }
      if (a && k === 'Tab') { WinMan.cycle(); e.preventDefault(); return; } // browser reserves plain Alt+Tab at OS level; here it helps kiosk setups
      if (a && k === ' ') { const act2 = this.activeWin(); if (act2) { const r = act2.el.getBoundingClientRect(); SysMenu.open(act2, r.left + 20, r.top + 40); } e.preventDefault(); return; }
      if ((c && a) && (k === 'ArrowLeft')) { this.snapActive('left'); e.preventDefault(); return; }
      if ((c && a) && (k === 'ArrowRight')) { this.snapActive('right'); e.preventDefault(); return; }
      if ((c && a) && (k === 'ArrowUp')) { this.snapActive('max'); e.preventDefault(); return; }
      if ((c && a) && (k === 'ArrowDown')) { this.snapActive('restore'); e.preventDefault(); return; }

      /* ---------- desktop/system (Ctrl+Alt = Win alternative) ---------- */
      if (c && a && (k === 'e' || k === 'E')) { Apps.open('explorer'); e.preventDefault(); return; }
      if (c && a && (k === 'i' || k === 'I')) { Apps.open('settings'); e.preventDefault(); return; }
      if (c && a && (k === 's' || k === 'S')) { StartMenu.toggle(true); e.preventDefault(); return; }
      if (c && a && (k === 'l' || k === 'L')) { Power.lock(); e.preventDefault(); return; }
      if (c && a && (k === 'd' || k === 'D')) { this.showDesktop(State.win.length && State.win.some(w => !w.minimized)); e.preventDefault(); return; }
      if (c && a && (k === 'm' || k === 'M')) { this.showDesktop(true); e.preventDefault(); return; }
      if (c && a && (k === 'r' || k === 'R')) { RunDialog.open(); e.preventDefault(); return; }
      if (c && a && (k === 't' || k === 'T')) { TaskView.toggle(); e.preventDefault(); return; }
      if (c && s && k === 'Escape') { Apps.open('taskmgr'); e.preventDefault(); return; }
      if (c && a && k === 'Tab') { TaskView.toggle(); e.preventDefault(); return; }

      /* desktop Escape closes popups (input-safe) */
      if (k === 'Escape' && !field) {
        if (document.querySelector('.ctx')) { [...document.querySelectorAll('.ctx')].forEach(x => x.remove()); e.preventDefault(); return; }
        if (SnapFly.el) { SnapFly.hide(); e.preventDefault(); return; }
      }
    });
  },
};

/* ---------- Run dialog (safe command mapping) ---------- */
const RunDialog = {
  open() {
    Modal.open({
      title: 'Run',
      body: `<p style="font-size:12.5px;color:var(--text-2);margin:0 0 8px">Type a CloudDesk command. Commands map to apps — no shell access from a web page.</p>
        <input class="input" id="run-in" placeholder="explorer, settings, browser, taskmgr, downloads, documents, store, chat" autocomplete="off">
        <p style="font-size:11px;color:var(--text-3);margin-top:8px">Available: explorer · settings · browser · taskmgr · downloads · documents · pictures · store · chat</p>`,
      buttons: [
        { label: 'Cancel', onClick: c => c() },
        { label: 'OK', primary: true, onClick: (c, m) => { this.exec(m.querySelector('#run-in').value); c(); } },
      ],
      onOpen: m => {
        const i = m.querySelector('#run-in');
        i.focus();
        i.addEventListener('keydown', ev => { if (ev.key === 'Enter') { this.exec(i.value); document.querySelector('#modal-host').classList.remove('show'); document.querySelector('#modal-host').innerHTML = ''; } });
      },
    });
  },
  exec(v) {
    const map = { explorer: 'explorer', settings: 'settings', browser: 'browser', taskmgr: 'taskmgr', downloads: 'downloads', documents: 'documents', pictures: 'pictures', store: 'store', chat: 'chat' };
    const cmd = (v || '').trim().toLowerCase().replace(/\.exe$/, '');
    if (!cmd) return;
    if (map[cmd]) {
      if (['downloads', 'documents', 'pictures'].includes(cmd)) Apps.open('explorer', { path: cmd });
      else Apps.open(map[cmd]);
    } else Notify.toast('Run', `"${esc(cmd)}" is not a CloudDesk command. Try one of the listed ones.`, 'alert');
  },
};

/* ---------- Task View overlay (windows overview) ---------- */
const TaskView = {
  el: null,
  toggle() { this.el && this.el.classList.contains('show') ? this.hide() : this.show(); },
  show() {
    if (!this.el) { this.el = el('div', 'taskview'); document.body.appendChild(this.el); this.el.addEventListener('click', e => { if (e.target === this.el) this.hide(); }); }
    const wins = WinMan.allWins;
    this.el.innerHTML = `<div class="tv-head"><b>Task view</b><button class="btn sm" data-a="close">Close</button></div>
      <div class="tv-grid">${wins.length ? wins.map(w => `<div class="tv-card" data-w="${w.id}">
        <span class="tile" style="width:34px;height:34px;border-radius:8px">${ic(w.icon === 'logo' ? 'app' : w.icon, 17)}</span>
        <b>${esc(w.title.slice(0, 26))}</b><small>${esc((Apps.registry.find(a => a.id === w.appId) || {}).name || w.appId)}</small>
      </div>`).join('') : '<div class="ch-emptylist">No open application windows.</div>'}</div>`;
    this.el.classList.add('show');
    this.el.querySelectorAll('[data-w]').forEach(c => c.addEventListener('click', () => {
      const w = WinMan.allWins.find(x => x.id === c.dataset.w);
      if (w) { WinMan.restore(w); WinMan.focus(w); }
      this.hide();
    }));
    this.el.querySelector('[data-a=close]').addEventListener('click', () => this.hide());
  },
  hide() { if (this.el) this.el.classList.remove('show'); },
};

/* ---------- Task Manager (real windows, honest metrics) ---------- */
Apps.register({
  id: 'taskmgr', name: 'Task Manager', icon: 'activity', color: 'linear-gradient(135deg,#38bdf8,#0369a1)',
  cat: 'System', desc: 'Running CloudDesk applications and windows with real status. Hardware-level CPU stats are not available to web apps — memory shown only when the browser reports it.', w: 560, h: 440, single: true, core: true,
  factory(body, win) {
    body.innerHTML = `<div class="app"><div data-a="list" style="flex:1;overflow:auto"></div>
      <div style="padding:8px 12px;border-top:1px solid var(--stroke);font-size:11px;color:var(--text-3)" data-a="foot"></div></div>`;
    const list = body.querySelector('[data-a=list]');
    const foot = body.querySelector('[data-a=foot]');
    const draw = () => {
      const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB JS heap (Chromium only)' : 'memory usage not reported by this browser';
      foot.textContent = `Processes: ${WinMan.allWins.length} · ${mem}`;
      list.innerHTML = WinMan.allWins.length ? WinMan.allWins.map(w => `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:6px 10px;margin-bottom:6px">
        <span class="tile" style="width:26px;height:26px;border-radius:7px">${ic(w.icon === 'logo' ? 'app' : w.icon, 14)}</span>
        <span style="flex:1;margin-left:8px;min-width:0"><b style="font-size:12.5px">${esc(w.title.slice(0, 34))}</b><br><small style="color:var(--text-3)">${w.minimized ? 'Minimized' : w.maximized ? 'Maximized' : 'Running'}${w.unresponsive ? ' · Not responding' : ''}</small></span>
        <button class="btn sm" data-f="${w.id}">Switch</button><button class="btn sm danger" data-k="${w.id}">End task</button></div>`).join('')
        : '<p style="font-size:12.5px;color:var(--text-3)">No running applications.</p>';
      list.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { const w = WinMan.allWins.find(x => x.id === b.dataset.f); if (w) { WinMan.restore(w); WinMan.focus(w); } draw(); }));
      list.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', async () => {
        const w = WinMan.allWins.find(x => x.id === b.dataset.k);
        if (w && await Modal.confirm('End task', `Close "${w.title}"? Unsaved changes in it are lost. User files are not affected.`, true)) WinMan.close(w);
        draw();
      }));
    };
    draw();
    const iv = setInterval(draw, 2000);
    win.beforeClose = () => { clearInterval(iv); return true; };
  },
});

/* init */
document.addEventListener('DOMContentLoaded', () => { Keys.init(); Full.init(); initFullMenus(); });
