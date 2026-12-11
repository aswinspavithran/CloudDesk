/* ==================================================================
   CloudDesk v3.4 — Window manager polish: Snap Layouts flyout (hover the
   maximize button), Windows-style system menu, open animations.
   Uses the existing WinMan snap engine (applySnap/snapWindow) and Ctx menu.
   ================================================================== */

const SnapFly = {
  el: null,
  layoutsFor(vw) {
    const L = [];
    const half = Math.round((vw - 8) / 2);
    L.push({ name: 'half-l', label: 'Left half', rect: { x: 0, y: 0, w: half, h: innerHeight - 56 } });
    L.push({ name: 'half-r', label: 'Right half', rect: { x: vw - half, y: 0, w: half, h: innerHeight - 56 } });
    if (vw >= 1100) {
      const third = Math.round((vw - 16) / 3);
      L.push({ name: 'third-l', label: 'Left third', rect: { x: 0, y: 0, w: third, h: innerHeight - 56 } });
      L.push({ name: 'third-r', label: 'Right third', rect: { x: vw - third, y: 0, w: third, h: innerHeight - 56 } });
    }
    if (vw >= 1000) {
      const qw = Math.round((vw - 8) / 2), qh = Math.round((innerHeight - 56) / 2);
      L.push({ name: 'q-nw', label: 'Top-left quarter', rect: { x: 0, y: 0, w: qw, h: qh } });
      L.push({ name: 'q-ne', label: 'Top-right quarter', rect: { x: vw - qw, y: 0, w: qw, h: qh } });
      L.push({ name: 'q-sw', label: 'Bottom-left quarter', rect: { x: 0, y: innerHeight - 56 - qh, w: qw, h: qh } });
      L.push({ name: 'q-se', label: 'Bottom-right quarter', rect: { x: vw - qw, y: innerHeight - 56 - qh, w: qw, h: qh } });
    }
    return L;
  },
  show(btn, win) {
    this.hide();
    if (WinMan.isMobile()) return;
    const r = btn.getBoundingClientRect();
    const fly = el('div', 'snap-fly glass');
    const L = this.layoutsFor(innerWidth);
    fly.innerHTML = `
      <div class="sf-row">
        <button class="sf-z" data-z="half-l" title="${esc(L[0].label)}"><i></i></button>
        <button class="sf-z" data-z="half-r" title="${esc(L[1].label)}"><i></i></button>
      </div>
      <div class="sf-row">
        <button class="sf-z" data-z="q-nw" title="Top-left quarter"><i></i></button>
        <button class="sf-z" data-z="q-ne" title="Top-right quarter"><i></i></button>
      </div>
      <div class="sf-row">
        <button class="sf-z" data-z="q-sw" title="Bottom-left quarter"><i></i></button>
        <button class="sf-z" data-z="q-se" title="Bottom-right quarter"><i></i></button>
      </div>
      ${innerWidth >= 1100 ? `<div class="sf-row"><button class="sf-z sf-tall" data-z="third-l" title="Left third"><i></i></button><button class="sf-z sf-tall" data-z="third-r" title="Right third"><i></i></button></div>` : ''}`;
    fly.style.left = Math.max(8, r.left - 40) + 'px';
    fly.style.top = (r.bottom + 6) + 'px';
    document.body.appendChild(fly);
    this.el = fly;
    fly.addEventListener('pointerleave', () => setTimeout(() => this.hide(), 120));
    fly.querySelectorAll('.sf-z').forEach(b => b.addEventListener('click', () => {
      const lay = L.find(x => x.name === b.dataset.z);
      if (lay && win.el.isConnected) WinMan.snapWindow(win, { z: 'custom', rect: lay.rect });
      this.hide();
    }));
  },
  hide() { if (this.el) { this.el.remove(); this.el = null; } },
};

const SysMenu = {
  open(win, x, y) {
    if (!win) return;
    Ctx.menu(x, y, [
      { icon: 'restore', label: 'Restore', disabled: !win.maximized, onClick: () => WinMan.toggleMax(win) },
      { icon: 'arrows', label: 'Move', disabled: win.maximized || win.minimized, onClick: () => Notify.toast('Move', 'Drag the title bar to move the window.', 'arrows') },
      { icon: 'expand', label: 'Size', disabled: win.maximized || win.minimized, onClick: () => Notify.toast('Size', 'Drag any window edge or corner to resize.', 'expand') },
      { icon: 'minus', label: 'Minimize', disabled: win.minimized, onClick: () => WinMan.minimize(win) },
      { icon: 'square', label: win.maximized ? 'Restore down' : 'Maximize', onClick: () => WinMan.toggleMax(win) },
      { sep: true },
      { icon: 'x', label: 'Close', key: 'Alt+F4', onClick: () => WinMan.close(win) },
    ]);
  },
};

(function initWMPlus() {
  // hover the maximize button → Snap Layouts flyout (Windows 11 behaviour)
  document.addEventListener('pointerenter', e => {
    const btn = e.target && e.target.closest && e.target.closest('.b-max');
    if (!btn) return;
    const winEl = btn.closest('.win');
    const win = (WinMan.allWins || []).find(w2 => w2.el === winEl);
    if (win && !win.maximized) SnapFly.show(btn, win);
  }, true);
  document.addEventListener('pointerdown', e => { if (SnapFly.el && !e.target.closest('.snap-fly') && !e.target.closest('.b-max')) SnapFly.hide(); }, true);
  document.addEventListener('scroll', () => SnapFly.hide(), true);

  // right-click title bar → system menu; Alt+Space opens it for the active window
  document.addEventListener('contextmenu', e => {
    const t = e.target.closest && e.target.closest('.win-title');
    if (!t || e.target.closest('.wbtn')) return;
    e.preventDefault();
    const winEl = t.closest('.win');
    const win = (WinMan.allWins || []).find(w2 => w2.el === winEl);
    SysMenu.open(win, e.clientX, e.clientY);
  });
  document.addEventListener('keydown', e => {
    if (e.altKey && e.key === ' ') {
      const act = WinMan.active();
      if (act) { e.preventDefault(); const r = act.el.getBoundingClientRect(); SysMenu.open(act, r.left + 20, r.top + 40); }
    }
  });
})();
