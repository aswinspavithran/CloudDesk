/* ==================================================================
   CloudDesk — Modal dialogs, context menus, toasts & notifications
   ================================================================== */
const Modal = {
  open({ title = '', body = '', wide = false, buttons = [], onOpen }) {
    const host = $('#modal-host');
    host.classList.add('show');
    const m = el('div', 'modal' + (wide ? ' wide' : ''));
    m.innerHTML = `<div class="modal-h">${esc(title)}</div><div class="modal-b">${body}</div>
      <div class="modal-f">${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : ''} ${b.danger ? 'danger' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div>`;
    host.innerHTML = ''; host.appendChild(m);
    const close = () => { host.classList.remove('show'); host.innerHTML = ''; };
    host.onclick = e => { if (e.target === host) close(); };
    m.querySelectorAll('.modal-f button').forEach(btn => {
      btn.addEventListener('click', async () => {
        const b = buttons[+btn.dataset.i];
        if (b.onClick) { try { await b.onClick(close, m); } catch (e) { alert(e.message || e); } }
        else close();
      });
    });
    if (onOpen) onOpen(m, close);
    return { close, root: m };
  },
  confirm(title, msg, danger = false, confirmLabel = null) {
    return new Promise(res => {
      this.open({ title, body: `<p>${msg}</p>`, buttons: [
        { label: 'Cancel', onClick: c => { c(); res(false); } },
        { label: confirmLabel || (danger ? 'Delete' : 'OK'), primary: !danger, danger, onClick: c => { c(); res(true); } },
      ] });
    });
  },
  prompt(title, label, value = '', placeholder = '') {
    return new Promise(res => {
      this.open({ title, body: `<p style="margin-bottom:2px">${label}</p><input class="input" id="mp-in" value="${esc(value)}" placeholder="${esc(placeholder)}">`,
        buttons: [
          { label: 'Cancel', onClick: c => { c(); res(null); } },
          { label: 'OK', primary: true, onClick: (c, m) => { const v = m.querySelector('#mp-in').value.trim(); c(); res(v || null); } },
        ],
        onOpen: (m) => { const i = m.querySelector('#mp-in'); i.focus(); i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter') { const v = i.value.trim(); m.querySelector('.modal-f .primary').click(); res(v || null); } }); } });
    });
  },
  alert(title, msg) { return new Promise(res => this.open({ title, body: `<p>${msg}</p>`, buttons: [{ label: 'OK', primary: true, onClick: c => { c(); res(); } }] })); }
};

const Ctx = {
  _close() { $$('.ctx').forEach(c => c.remove()); this._openAt = null; },
  _openAt: null,
  _resizeWired: false,
  _wireResize() {
    if (this._resizeWired) return;
    this._resizeWired = true;
    let rt = null;
    window.addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        // keep the open menu fully inside the viewport after rotation/resize
        const m = document.querySelector('.ctx:not(.sub)');
        if (!m || !this._openAt) return;
        const r = m.getBoundingClientRect();
        m.style.left = clamp(this._openAt.x, 6, Math.max(6, innerWidth - r.width - 6)) + 'px';
        m.style.top = clamp(this._openAt.y, 6, Math.max(6, innerHeight - r.height - 50)) + 'px';
      }, 120);
    }, { passive: true });
  },
  menu(x, y, items) {
    this._close();
    this._wireResize();
    const m = el('div', 'ctx glass');
    m.id = 'ctx-menu';
    for (const it of items) {
      if (it.sep) { m.appendChild(el('div', 'ctx-sep')); continue; }
      const d = el('div', 'ctx-item' + (it.disabled ? ' dis' : ''),
        `${it.icon ? ic(it.icon, 14) : '<span style="width:14px"></span>'}<span>${it.label}</span>${it.children ? '<span class="sub-arrow">' + ic('chevron', 11) + '</span>' : (it.key ? `<span class="k">${it.key}</span>` : '')}`);
      if (it.children) {
        d.addEventListener('mouseenter', () => {
          $$('.ctx.sub').forEach(s => s.remove());
          const sub = el('div', 'ctx sub glass');
          for (const c of it.children) {
            const cd = el('div', 'ctx-item' + (c.disabled ? ' dis' : ''), `${c.icon ? ic(c.icon, 14) : ''}<span>${c.label}</span>${c.key ? `<span class="k">${c.key}</span>` : ''}`);
            cd.addEventListener('click', () => { this._close(); c.onClick && c.onClick(); });
            sub.appendChild(cd);
          }
          document.body.appendChild(sub);
          const r = d.getBoundingClientRect();
          sub.style.left = Math.min(r.right - 4, innerWidth - sub.offsetWidth - 8) + 'px';
          sub.style.top = Math.min(r.top - 4, innerHeight - sub.offsetHeight - 8) + 'px';
        });
      } else {
        d.addEventListener('click', () => { this._close(); it.onClick && it.onClick(); });
      }
      m.appendChild(d);
    }
    document.body.appendChild(m);
    // v3.9.2 FIX: .ctx is display:none by default (the static #ctx-menu shell and the
    // lock-screen popups depend on that). Menus built here must be shown explicitly —
    // leaving this out made the power menu and every right-click menu render invisibly,
    // i.e. "clicking the power button does nothing". Show BEFORE measuring, because a
    // display:none element reports a 0x0 bounding rect and the clamping below would use 0.
    m.style.display = 'block';
    const r = m.getBoundingClientRect();
    m.style.left = clamp(x, 6, Math.max(6, innerWidth - r.width - 6)) + 'px';
    m.style.top = clamp(y, 6, Math.max(6, innerHeight - r.height - 50)) + 'px';
    this._openAt = { x, y };
    // v3.12 keyboard support: Escape closes, ArrowUp/Down move, Enter/Space activate
    const items2 = [...m.querySelectorAll('.ctx-item:not(.dis)')];
    let fi = 0;
    const setF = () => items2.forEach((n2, i2) => n2.classList.toggle('kb-focus', i2 === fi));
    m.tabIndex = -1; setF();
    m.addEventListener('keydown', e2 => {
      if (e2.key === 'Escape') { e2.preventDefault(); this._close(); }
      else if (e2.key === 'ArrowDown') { e2.preventDefault(); fi = Math.min(items2.length - 1, fi + 1); setF(); }
      else if (e2.key === 'ArrowUp') { e2.preventDefault(); fi = Math.max(0, fi - 1); setF(); }
      else if ((e2.key === 'Enter' || e2.key === ' ') && items2[fi]) { e2.preventDefault(); items2[fi].click(); }
      else if (e2.key === 'Home') { e2.preventDefault(); fi = 0; setF(); }
      else if (e2.key === 'End') { e2.preventDefault(); fi = items2.length - 1; setF(); }
    });
    setTimeout(() => { try { m.focus(); } catch (e3) { /* not focusable yet */ } }, 10);
    setTimeout(() => {
      const off = e => { if (!e.target.closest('.ctx')) { this._close(); document.removeEventListener('pointerdown', off); } };
      document.addEventListener('pointerdown', off);
    }, 10);
    return m;
  },
  /* v3.12 touch gestures — ONE system for long-press AND two-finger tap:
     · long-press (≈520 ms, stationary) opens the same menu as right-click
     · two-finger tap (both fingers down, quick release, no movement) opens
       the menu at the midpoint between the fingers
     · any movement > 14 px cancels (scroll / drag / pinch never opens menus)
     · 3+ fingers always cancel (pinch-zoom guard)
     · the browser's synthetic Android long-press contextmenu is absorbed
       during the gesture so no duplicate menu appears
     · stopPropagation keeps parent regions (desktop behind icons) silent */
  press(el2, openFn) {
    if (!el2 || el2.dataset.ctxPress === '1') return;
    el2.dataset.ctxPress = '1';
    let st = null, lpT = null, opened = false;
    const open = (x, y) => {
      if (opened) return;
      opened = true;
      el2.removeEventListener('contextmenu', suppress);   // never let the absorber swallow our own replay
      try { openFn(Math.round(x), Math.round(y)); } catch (e3) { console.warn('ctx open:', e3); }
    };
    const cancel = () => { if (lpT) { clearTimeout(lpT); lpT = null; } st = null; opened = false; el2.removeEventListener('contextmenu', suppress); };
    const suppress = ev2 => {
      ev2.preventDefault(); ev2.stopPropagation();
      if (st && !opened && Date.now() - st.t0 < 1400) open(st.x, st.y);   // browser fired before our timer — same menu
      cancel();
    };
    el2.addEventListener('touchstart', e2 => {
      e2.stopPropagation();
      if (e2.touches.length > 2) { cancel(); return; }
      const t0 = e2.touches[0];
      if (e2.touches.length === 1) {
        st = { x: t0.clientX, y: t0.clientY, t0: Date.now(), id: t0.identifier };
        opened = false;
        el2.addEventListener('contextmenu', suppress, { once: true });
        lpT = setTimeout(() => { if (st && !opened) { open(st.x, st.y); cancel(); } }, 520);
      } else {
        if (lpT) { clearTimeout(lpT); lpT = null; }
        st = st || { x: t0.clientX, y: t0.clientY, t0: Date.now(), id: t0.identifier };
        st.second = true; st.t2 = Date.now();
        st.mx = (e2.touches[0].clientX + e2.touches[1].clientX) / 2;
        st.my = (e2.touches[0].clientY + e2.touches[1].clientY) / 2;
      }
    }, { passive: true });
    el2.addEventListener('touchmove', e2 => {
      if (!st) return;
      e2.stopPropagation();
      if (e2.touches.length > 2) { cancel(); return; }
      const t0 = e2.touches.find(t3 => t3.identifier === st.id) || e2.touches[0];
      if (t0 && Math.abs(t0.clientX - st.x) + Math.abs(t0.clientY - st.y) > 14) { cancel(); return; }
      if (e2.touches.length === 2) {
        const mx = (e2.touches[0].clientX + e2.touches[1].clientX) / 2, my = (e2.touches[0].clientY + e2.touches[1].clientY) / 2;
        if (Math.abs(mx - st.mx) + Math.abs(my - st.my) > 14) { cancel(); return; }   // two-finger movement = scroll
      }
    }, { passive: true });
    el2.addEventListener('touchend', e2 => {
      if (!st) return;
      e2.stopPropagation();
      if (st.second && !opened) {
        const dur = Date.now() - st.t2;
        if (dur < 450 && e2.touches.length === 0) open(st.mx, st.my);   // clean two-finger tap
        cancel();
        return;
      }
      if (lpT) { clearTimeout(lpT); lpT = null; }
      if (e2.touches.length === 0) cancel();
    }, { passive: true });
    el2.addEventListener('touchcancel', () => cancel(), { passive: true });
  },
  /* replay helper: for elements that already own a contextmenu handler, wire
     long-press + two-finger tap by replaying a synthetic contextmenu event —
     ONE menu system, zero duplicated menu builders */
  replay(el2) { this.press(el2, (x, y) => el2.dispatchEvent(new MouseEvent('contextmenu', { bubbles: false, cancelable: true, clientX: x, clientY: y }))); },
  appMenu(x, y, appId) {
    const app = Apps.get(appId);
    const wins = State.win.filter(w => w.appId === appId);
    const pinnedNow = KV.get('pinned', []).then(async p => p.includes(appId));
    Ctx.menu(x, y, [
      { icon: app.icon, label: 'New window', onClick: () => Apps.open(appId) },
      { sep: true },
      { icon: 'pin', label: 'Unpin from taskbar', disabled: appId === 'explorer', onClick: async () => { const p = await KV.get('pinned', []); await KV.set('pinned', p.filter(i => i !== appId)); Taskbar.render(); } },
      { icon: 'x', label: wins.length > 1 ? `Close all (${wins.length})` : 'Close window', disabled: !wins.length, onClick: () => WinMan.closeByApp(appId) },
    ]);
  }
};

const Notify = {
  _list: [],
  async init() { this._list = await KV.get('notifs', []); this.renderCenter(); },
  async push(title, msg, icon = 'bell') {
    const n = { id: uid(), title, msg, icon, ts: Date.now() };
    this._list.unshift(n); this._list = this._list.slice(0, 50);
    await KV.set('notifs', this._list);
    this.toast(title, msg, icon, true);
    this.renderCenter();
  },
  toast(title, msg, icon = 'bell', quiet = false) {
    if (State.dnd && !quiet) { return; }
    const host = $('#toasts');
    const t = el('div', 'toast');
    t.innerHTML = `${ic(icon, 18)}<div style="flex:1;min-width:0"><div class="t">${esc(title)}</div><div class="m">${msg}</div></div><button class="x">${ic('x', 11)}</button>`;
    host.appendChild(t);
    const rm = () => { t.classList.add('out'); setTimeout(() => t.remove(), 260); };
    t.querySelector('.x').addEventListener('click', rm);
    t.addEventListener('click', e => { if (!e.target.closest('.x')) rm(); });
    setTimeout(rm, 4200);
  },
  center() {
    const p = $('#ncenter');
    const show = !p.classList.contains('show');
    Quick.close(); StartMenu.close();
    p.classList.toggle('show', show);
    if (show) this.renderCenter();
  },
  close() { $('#ncenter').classList.remove('show'); },
  renderCenter() {
    const host = $('#nc-list');
    if (!host) return;
    if (!this._list.length) { host.innerHTML = '<div class="nc-empty">No new notifications</div>'; }
    else {
      host.innerHTML = '';
      for (const n of this._list.slice(0, 12)) {
        const c = el('div', 'nc-card', `${ic(n.icon, 17)}<div style="flex:1;min-width:0"><div class="t">${esc(n.title)}</div><div class="m">${esc(n.msg)}</div></div><button class="x">${ic('x', 11)}</button>`);
        c.querySelector('.x').addEventListener('click', async () => {
          this._list = this._list.filter(x => x.id !== n.id);
          await KV.set('notifs', this._list); this.renderCenter();
        });
        host.appendChild(c);
      }
    }
    this.renderCal();
  },
  renderCal() {
    const host = $('#nc-cal');
    const now = new Date();
    const y = this._calY ?? now.getFullYear(), mo = this._calM ?? now.getMonth();
    this._calY = y; this._calM = mo;
    const first = new Date(y, mo, 1);
    const startDow = first.getDay();
    const days = new Date(y, mo + 1, 0).getDate();
    const prevDays = new Date(y, mo, 0).getDate();
    let cells = '';
    const dows = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
    cells += dows.map(d => `<div class="dow">${d}</div>`).join('');
    for (let i = 0; i < 42; i++) {
      const dn = i - startDow + 1;
      if (dn < 1) cells += `<div class="day dim">${prevDays + dn}</div>`;
      else if (dn > days) cells += `<div class="day dim">${dn - days}</div>`;
      else {
        const today = dn === now.getDate() && mo === now.getMonth() && y === now.getFullYear();
        cells += `<div class="day${today ? ' today' : ''}">${dn}</div>`;
      }
    }
    host.innerHTML = `<div class="cal-hd"><b>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</b>
      <div class="nav"><button data-d="-1">${ic('chev-left', 13)}</button><button data-d="1">${ic('chevron', 13)}</button></div></div>
      <div class="cal-grid">${cells}</div>`;
    host.querySelectorAll('.nav button').forEach(b => b.addEventListener('click', () => {
      let m2 = this._calM + (+b.dataset.d);
      if (m2 < 0) { m2 = 11; this._calY--; } else if (m2 > 11) { m2 = 0; this._calY++; }
      this._calM = m2; this.renderCal();
    }));
  }
};

/* ==================================================================
   CloudDesk — App registry & lifecycle
   ================================================================== */
const Apps = {
  _reg: new Map(),
  register(def) { this._reg.set(def.id, def); },
  get(id) { return this._reg.get(id); },
  list() { return [...this._reg.values()]; },
  async installedIds() {
    const core = this.list().filter(a => a.core).map(a => a.id);
    const extra = await KV.get('installed', []);
    return [...new Set([...core, ...extra])].filter(id => this._reg.has(id));
  },
  async isInstalled(id) {
    const app = this.get(id);
    if (!app) return false;
    if (app.core) return true;
    return (await KV.get('installed', [])).includes(id);
  },
  async install(id) {
    const app = this.get(id);
    if (!app || app.core) return;
    const cur = await KV.get('installed', []);
    if (!cur.includes(id)) { cur.push(id); await KV.set('installed', cur); }
    await DesktopUI.render();
    Notify.toast('App installed', `${app.name} was added to your desktop and Start menu.`, 'store');
  },
  async uninstall(id) {
    const app = this.get(id);
    if (!app || app.core) return;
    await KV.set('installed', (await KV.get('installed', [])).filter(i => i !== id));
    WinMan.closeByApp(id);
    const pins = await KV.get('pinned', []);
    if (pins.includes(id)) { await KV.set('pinned', pins.filter(i => i !== id)); Taskbar.render(); }
    await DesktopUI.render();
    Notify.toast('App uninstalled', `${app.name} was removed.`, 'store');
  },
  async open(id, args = {}) {
    const app = this.get(id);
    if (!app) { Notify.toast('App missing', `${id} is not available.`, 'alert'); return; }
    if (!(await this.isInstalled(id))) { Notify.toast('Not installed', `${app.name} is not installed. Get it from the CloudDesk App Store.`, 'store'); Apps.open('store', { search: app.name }); return; }
    return WinMan.open({ appId: id, title: app.name, icon: app.icon, w: app.w, h: app.h, single: app.single, factory: app.factory, args });
  },
  async ensureInstalledDefaults() {
    const cur = await KV.get('installed', null);
    if (cur === null) { await KV.set('installed', ['sticky', 'clock', 'terminal', 'g2048']); }
  }
};

/* ==================================================================
   CloudDesk — Desktop (icons, wallpaper, drag & drop, context menus)
   ================================================================== */
const DesktopUI = (() => {
  const GRID_X = 100, GRID_Y = 100;
  let dragState = null;

  function iconDefs() {
    const defs = [];
    for (const app of Apps.list()) {
      if (app.hidden) continue;
      defs.push({ key: 'app:' + app.id, type: 'app', id: app.id, name: app.name, icon: app.icon, color: app.color });
    }
    defs.push({ key: 'bin', type: 'bin', id: 'bin', name: 'Recycle Bin', icon: 'trash', color: 'linear-gradient(135deg,#64748b,#334155)' });
    return defs;
  }

  async function render() {
    const host = $('#icon-layer');
    if (!State.user) return;
    host.classList.toggle('mobile', WinMan.isMobile());
    host.innerHTML = '';
    const pos = await KV.get('deskpos', {});
    const roots = await FS.ensureRoots();
    const desktopFiles = await FS.list(roots.Desktop);
    const defs = iconDefs().concat(desktopFiles.map(f => ({ key: 'file:' + f.id, type: 'file', id: f.id, name: f.name, icon: EXT_ICON[kindOfExt(f.ext)], color: null, file: f, folder: f.kind === 'folder' })));
    /* v3.12 icon-grid refit — THE mobile-landscape overlap fix.
       Saved positions come from whatever screen size was active when the user
       dragged icons. On rotation or a smaller screen they can sit behind the
       taskbar, outside the viewport, or on top of each other. Every render:
       1) adaptive grid step (smaller on phones), 2) re-clamp every saved
       position into the visible desktop, 3) resolve collisions by moving the
       icon to the next free grid cell, 4) auto-place new icons in free cells.
       Users' arrangements are preserved whenever they still fit. */
    const mode = document.body.dataset.mode || 'desktop';
    const gx = mode === 'mobile' ? 76 : 100, gy = mode === 'mobile' ? 82 : 100;
    const hostW = host.clientWidth || innerWidth;
    const hostH = Math.max(240, (host.clientHeight || (innerHeight - 58)));
    const maxCols = Math.max(1, Math.floor((hostW - 10) / gx));
    const maxRows = Math.max(1, Math.floor((hostH - 10) / gy));
    const occupied = new Set();
    const norm = {};
    for (const d of defs) {
      const saved = pos[d.key];
      if (saved && typeof saved.x === 'number' && typeof saved.y === 'number'
        && saved.x >= 0 && saved.y >= 0 && saved.x <= hostW - 60 && saved.y <= hostH - 60) {
        const p = { x: Math.min(Math.round(saved.x / gx) * gx, (maxCols - 1) * gx), y: Math.min(Math.round(saved.y / gy) * gy, (maxRows - 1) * gy) };
        let guard = 0;
        while (occupied.has(`${p.x},${p.y}`) && guard++ < maxCols * maxRows) {
          p.y += gy;
          if (p.y > (maxRows - 1) * gy) { p.y = 0; p.x += gx; if (p.x > (maxCols - 1) * gx) p.x = 0; }
        }
        occupied.add(`${p.x},${p.y}`);
        norm[d.key] = p;
      }
    }
    // auto-place icons that have no (or an unusable) saved position
    let ax = 0, ay = 0;
    for (const d of defs) {
      if (norm[d.key]) continue;
      let guard2 = 0;
      while (occupied.has(`${ax},${ay}`) && guard2++ < maxCols * maxRows + 4) {
        ay += gy;
        if (ay > (maxRows - 1) * gy) { ay = 0; ax += gx; if (ax > (maxCols - 1) * gx) ax = 0; }
      }
      occupied.add(`${ax},${ay}`);
      norm[d.key] = { x: ax, y: ay };
      ay += gy;
      if (ay > (maxRows - 1) * gy) { ay = 0; ax += gx; if (ax > (maxCols - 1) * gx) ax = 0; }
    }
    await KV.set('deskpos', norm);
    for (const d of defs) {
      const p = norm[d.key];
      const div = el('div', 'dicon');
      div.dataset.key = d.key;
      div.dataset.type = d.type;
      div.dataset.id = d.id;
      div.style.left = p.x + 'px'; div.style.top = p.y + 'px';
      const tileInner = `<span class="tile" style="--tbg:${d.color || 'linear-gradient(135deg,#3b82f6,#1d4ed8)'}">${ic(d.icon, 26)}</span>`;
      div.innerHTML = `<div class="icw">${d.type === 'file' ? (d.folder ? `<span class="tile" style="--tbg:linear-gradient(135deg,#fbbf24,#d97706);position:relative">${ic('folder', 26)}<span class="corner">${ic('folder', 9)}</span></span>` : fileTileIcon(d.file)) : tileInner}</div><div class="lbl">${esc(d.name)}</div>`;
      bindIcon(div, d);
      host.appendChild(div);
    }
  }

  function fileTileIcon(f) {
    const kind = kindOfExt(f.ext);
    const grads = { image: 'linear-gradient(135deg,#34d399,#059669)', audio: 'linear-gradient(135deg,#f472b6,#db2777)', video: 'linear-gradient(135deg,#a78bfa,#7c3aed)', pdf: 'linear-gradient(135deg,#f87171,#dc2626)', zip: 'linear-gradient(135deg,#fbbf24,#d97706)', doc: 'linear-gradient(135deg,#60a5fa,#2563eb)', sheet: 'linear-gradient(135deg,#4ade80,#16a34a)', slides: 'linear-gradient(135deg,#fb923c,#ea580c)', code: 'linear-gradient(135deg,#38bdf8,#0284c7)', text: 'linear-gradient(135deg,#94a3b8,#475569)', other: 'linear-gradient(135deg,#94a3b8,#475569)' };
    return `<span class="tile" style="--tbg:${grads[kind]}">${ic(EXT_ICON[kind], 26)}</span>`;
  }

  function bindIcon(div, d) {
    div.addEventListener('click', e => {
      if (e.pointerType === 'touch') { openItem(d); return; }
      if (!e.ctrlKey) $$('.dicon.sel').forEach(s => s.classList.remove('sel'));
      div.classList.add('sel');
    });
    div.addEventListener('dblclick', () => openItem(d));
    div.addEventListener('contextmenu', e => {
      e.preventDefault(); e.stopPropagation();
      div.classList.add('sel');
      itemMenu(e.clientX, e.clientY, d);
    });
    Ctx.replay(div);   // touch: long-press / two-finger tap → same icon menu
    // drag icon on desktop
    div.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.tagName === 'INPUT' || WinMan.isMobile()) return;
      const sx = e.clientX, sy = e.clientY;
      let moved = false;
      const host = $('#icon-layer');
      const hostRect = host.getBoundingClientRect();
      const mv = ev => {
        if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 8) return;
        moved = true;
        div.classList.add('dragging');
        div.style.left = clamp(ev.clientX - hostRect.left - 46, 0, hostRect.width - 96) + 'px';
        div.style.top = clamp(ev.clientY - hostRect.top - 28, 0, hostRect.height - 100) + 'px';
      };
      const up = async () => {
        document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up);
        if (!moved) return;
        div.classList.remove('dragging');
        const pos = await KV.get('deskpos', {});
        // snap to the ADAPTIVE grid (76×82 on phones, 100×100 elsewhere)
        const gm = document.body.dataset.mode || 'desktop';
        const sgx = gm === 'mobile' ? 76 : 100, sgy = gm === 'mobile' ? 82 : 100;
        const gxp = Math.round(parseFloat(div.style.left) / sgx) * sgx;
        const gyp = Math.round(parseFloat(div.style.top) / sgy) * sgy;
        pos[d.key] = { x: clamp(gxp, 0, hostRect.width - 96), y: clamp(gyp, 0, hostRect.height - 100) };
        await KV.set('deskpos', pos);
        div.style.left = pos[d.key].x + 'px'; div.style.top = pos[d.key].y + 'px';
      };
      document.addEventListener('pointermove', mv);
      document.addEventListener('pointerup', up);
    });
  }

  function openItem(d) {
    if (d.type === 'app') Apps.open(d.id);
    else if (d.type === 'bin') Apps.open('explorer', { view: 'trash' });
    else if (d.type === 'file') openFile(d.file);
  }

  function itemMenu(x, y, d) {
    if (d.type === 'app') {
      Ctx.menu(x, y, [
        { icon: 'zap', label: 'Open', onClick: () => Apps.open(d.id) },
        { icon: 'pin', label: 'Pin to taskbar', onClick: async () => { const p = await KV.get('pinned', []); if (!p.includes(d.id)) { p.push(d.id); await KV.set('pinned', p); Taskbar.render(); } } },
        { sep: true },
        ...(Apps.get(d.id).core ? [] : [{ icon: 'trash', label: 'Uninstall', onClick: () => Apps.uninstall(d.id) }]),
        { icon: 'info', label: 'Properties', onClick: () => Properties.app(Apps.get(d.id)) },
      ]);
    } else if (d.type === 'bin') {
      Ctx.menu(x, y, [
        { icon: 'archive', label: 'Open Recycle Bin', onClick: () => Apps.open('explorer', { view: 'trash' }) },
        { icon: 'x', label: 'Empty Recycle Bin', onClick: async () => { if (await Modal.confirm('Empty Recycle Bin', 'Permanently delete all items in the Recycle Bin? This cannot be undone.', true)) { await FS.emptyTrash(); render(); Notify.toast('Recycle Bin emptied', 'All items were permanently deleted.', 'trash'); } } },
      ]);
    } else {
      fileMenu(x, y, d.file, () => render());
    }
  }

  async function bgMenu(x, y) {
    Ctx.menu(x, y, [
      { icon: 'folder-plus', label: 'New folder', onClick: async () => { const roots = await FS.ensureRoots(); const f = await FS.mkdir(roots.Desktop); render(); renameInline('file:' + f.id, f.name); } },
      { icon: 'file-text', label: 'New text document', onClick: async () => { const roots = await FS.ensureRoots(); const f = await FS.addFile(roots.Desktop, 'New document.txt', new Blob([''], { type: 'text/plain' }), { skipWhitelist: true }); render(); renameInline('file:' + f.id, f.name); } },
      { sep: true },
      { icon: 'refresh', label: 'Refresh desktop', key: 'F5', onClick: () => { render(); Widgets.render(); hint('Desktop refreshed'); } },
      { icon: 'grid', label: 'Sort icons', onClick: sortIcons },
      { sep: true },
      { icon: 'paste', label: 'Paste', disabled: !Expl.clipboard.ids.length, onClick: () => Expl.pasteTo('desktop') },
      { icon: 'upload', label: 'Upload files', onClick: () => Expl.uploadTo('desktop') },
      { sep: true },
      { icon: 'image', label: 'Change wallpaper', onClick: () => Apps.open('settings', { page: 'personalization' }) },
      { icon: 'palette', label: 'Personalise', onClick: () => Apps.open('settings', { page: 'personalization' }) },
      { icon: 'monitor', label: 'Display settings', onClick: () => Apps.open('settings', { page: 'system' }) },
      ...(await Apps.isInstalled('terminal') ? [{ icon: 'terminal', label: 'Open Terminal here', onClick: () => Apps.open('terminal') }] : []),
    ]);
  }

  async function sortIcons() {
    const pos = {};
    const defs = iconDefs();
    const roots = await FS.ensureRoots();
    const files = await FS.list(roots.Desktop);
    // adaptive grid so auto-arrange also fits phones / small landscape screens
    const gm = document.body.dataset.mode || 'desktop';
    const sgx = gm === 'mobile' ? 76 : 100, sgy = gm === 'mobile' ? 82 : 100;
    const hostH = Math.max(240, innerHeight - 58);
    const maxRows = Math.max(2, Math.floor((hostH - 10) / sgy));
    let all = defs.concat(files.map(f => ({ key: 'file:' + f.id })));
    all.forEach((d, i) => { pos[d.key] = { x: Math.floor(i / maxRows) * sgx, y: (i % maxRows) * sgy }; });
    await KV.set('deskpos', pos);
    render();
  }

  function renameInline(key, current) {
    const div = $(`.dicon[data-key="${key}"]`);
    if (!div) return;
    const lbl = div.querySelector('.lbl');
    const input = document.createElement('input');
    input.value = current;
    lbl.replaceWith(input); input.focus(); input.select();
    const finish = async save => {
      const v = input.value.trim();
      if (save && v && v !== current && key.startsWith('file:')) {
        await FS.rename(key.slice(5), v);
      }
      render();
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('pointerdown', e => e.stopPropagation());
  }

  function hint(msg) {
    const h = $('#os-hint');
    h.textContent = msg;
    h.style.display = 'block';
    clearTimeout(hint._t);
    hint._t = setTimeout(() => { h.style.display = 'none'; }, 2200);
  }

  function init() {
    const host = $('#icon-layer');
    host.addEventListener('pointerdown', e => {
      if (e.target !== host || e.button !== 0) return;
      $$('.dicon.sel').forEach(s => s.classList.remove('sel'));
      // marquee
      const box = $('#selbox');
      const rect = host.getBoundingClientRect();
      const sx = e.clientX - rect.left, sy = e.clientY - rect.top;
      box.style.display = 'block';
      const mv = ev => {
        const cx = ev.clientX - rect.left, cy = ev.clientY - rect.top;
        const x2 = Math.min(sx, cx), y2 = Math.min(sy, cy), w2 = Math.abs(cx - sx), h2 = Math.abs(cy - sy);
        box.style.left = x2 + 'px'; box.style.top = y2 + 'px'; box.style.width = w2 + 'px'; box.style.height = h2 + 'px';
        $$('.dicon').forEach(dv => {
          const r = { left: parseFloat(dv.style.left), top: parseFloat(dv.style.top), right: parseFloat(dv.style.left) + 92, bottom: parseFloat(dv.style.top) + 86 };
          dv.classList.toggle('sel', !(r.right < x2 || r.left > x2 + w2 || r.bottom < y2 || r.top > y2 + h2));
        });
      };
      const up = () => { box.style.display = 'none'; document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    });
    host.addEventListener('contextmenu', e => { if (e.target === host) { e.preventDefault(); bgMenu(e.clientX, e.clientY); } });
    Ctx.replay(host);   // touch: long-press / two-finger tap on empty desktop → desktop menu
    // drop files from explorer / OS onto desktop
    host.addEventListener('dragover', e => e.preventDefault());
    host.addEventListener('drop', async e => {
      e.preventDefault();
      const roots = await FS.ensureRoots();
      let n = 0;
      if (e.dataTransfer.files && e.dataTransfer.files.length) {
        for (const f of e.dataTransfer.files) {
          try { await FS.addFile(roots.Desktop, f.name, f); n++; } catch (err) { Notify.toast('Upload failed', esc(err.message), 'alert'); }
        }
        if (n) Notify.toast('Upload complete', `${n} file${n > 1 ? 's' : ''} added to the desktop.`, 'upload');
        render();
      }
    });
  }

  return { render, init, renameInline, hint, sortIcons, bgMenu, GRID_X, GRID_Y };
})();

/* ==================================================================
   CloudDesk — Start menu
   ================================================================== */
const StartMenu = {
  _all: false,
  async toggle(search = false) {
    const p = $('#start');
    const show = !p.classList.contains('show');
    this.close(); Quick.close(); Notify.close();
    if (show) {
      p.classList.add('show');
      const q = $('#start-q');
      q.value = '';
      await this.render(search);
      if (search) setTimeout(() => q.focus(), 60);
    }
  },
  close() { $('#start')?.classList.remove('show'); },
  async render(search) {
    const grid = $('#st-grid');
    const results = $('#st-results');
    const installed = await Apps.installedIds();
    const apps = installed.map(id => Apps.get(id)).filter(Boolean);
    // recommended / recent
    const recent = await FS.recentList();
    const q = $('#start-q').value.trim();
    results.innerHTML = '';
    if (q) {
      // search apps + files
      const appHits = apps.filter(a => a.name.toLowerCase().includes(q.toLowerCase()));
      const fileHits = await FS.search(q);
      const html = [];
      if (appHits.length) {
        html.push('<div class="st-sec st-hdr"><h5>Apps</h5></div><div class="st-list">' + appHits.map(a =>
          `<div class="wrow side-row" data-app="${a.id}"><span class="tile" style="--tbg:${a.color};width:30px;height:30px;border-radius:7px">${ic(a.icon, 15)}</span><span class="n">${esc(a.name)}</span><span class="c">App</span></div>`).join('') + '</div>');
      }
      html.push('<div class="st-sec st-hdr"><h5>Files</h5></div><div class="st-list">' + (fileHits.length ? fileHits.slice(0, 8).map(f =>
        `<div class="wrow side-row" data-file="${f.id}">${ic(EXT_ICON[kindOfExt(f.ext)], 15)}<span class="n">${esc(f.name)}</span><span class="c">${fmtBytes(f.size)}</span></div>`).join('') : '<div class="nc-empty">No matching files</div>') + '</div>');
      results.innerHTML = html.join('');
      $('#st-pinned-hdr').style.display = 'none'; grid.style.display = 'none';
      results.querySelectorAll('[data-app]').forEach(r => r.addEventListener('click', () => { this.close(); Apps.open(r.dataset.app); }));
      results.querySelectorAll('[data-file]').forEach(r => r.addEventListener('click', async () => { this.close(); const f = await FS.get(r.dataset.file); if (f) openFile(f); }));
    } else {
      $('#st-pinned-hdr').style.display = 'flex'; grid.style.display = '';
      if (!this._all) {
        const pins = await KV.get('startpins', null);
        const order = (pins && pins.length ? pins.filter(id => installed.includes(id)) : installed).map(id => Apps.get(id)).filter(Boolean);
        grid.innerHTML = order.map(a => `<button class="st-tile" data-app="${a.id}"><span class="tile" style="--tbg:${a.color}">${ic(a.icon, 22)}</span><span>${esc(a.name)}</span></button>`).join('');
        $('#st-allbtn').innerHTML = `All apps ${ic('chevron', 13)}`;
      } else {
        const all = Apps.list().filter(a => !a.hidden).sort((a, b) => a.name.localeCompare(b.name));
        grid.innerHTML = all.map(a => `<button class="st-tile" data-app="${a.id}"><span class="tile" style="--tbg:${a.color}">${ic(a.icon, 22)}</span><span>${esc(a.name)}</span></button>`).join('');
        $('#st-allbtn').innerHTML = `${ic('arrow-left', 13)} Back`;
      }
      grid.querySelectorAll('[data-app]').forEach(b => b.addEventListener('click', () => { this.close(); Apps.open(b.dataset.app); }));
      // Google Workspace: the REAL Docs/Sheets/Slides (opens in their own tab — Google forbids embedding)
      const wsHtml = Drive.configured() && Drive.connected ? `
        <div class="st-sec st-hdr"><h5>Google Workspace — the real apps</h5></div>
        <div style="display:flex;gap:8px;padding:4px 14px 10px;flex-wrap:wrap">
          <button class="btn sm" data-gws="doc" style="gap:7px"><span class="tile" style="--tbg:linear-gradient(135deg,#4285f4,#1a73e8);width:20px;height:20px;border-radius:5px">${ic('file-text', 12)}</span> Google Docs</button>
          <button class="btn sm" data-gws="sheet" style="gap:7px"><span class="tile" style="--tbg:linear-gradient(135deg,#34a853,#188038);width:20px;height:20px;border-radius:5px">${ic('grid', 12)}</span> Google Sheets</button>
          <button class="btn sm" data-gws="slides" style="gap:7px"><span class="tile" style="--tbg:linear-gradient(135deg,#fbbc04,#ea8600);width:20px;height:20px;border-radius:5px">${ic('presentation', 12)}</span> Google Slides</button>
        </div>` : '';
      // recommended
      if (recent.length || wsHtml) {
        results.innerHTML = wsHtml + (recent.length ? '<div class="st-sec st-hdr"><h5>Recommended</h5></div><div class="st-list">' + recent.slice(0, 6).map(f =>
          `<div class="wrow side-row" data-file="${f.id}">${ic(EXT_ICON[kindOfExt(f.ext)], 15)}<span class="n">${esc(f.name)}</span><span class="c">${fmtDate(f.updatedAt, false)}</span></div>`).join('') + '</div>' : '');
        results.querySelectorAll('[data-file]').forEach(r => r.addEventListener('click', async () => { this.close(); const f = await FS.get(r.dataset.file); if (f) openFile(f); }));
        results.querySelectorAll('[data-gws]').forEach(r => r.addEventListener('click', async () => { this.close(); await Drive.createWorkspace(r.dataset.gws); }));
      }
    }
    // footer user
    const u = State.user;
    $('#st-user').innerHTML = `<span class="avatar" style="${LockScreen.avatarCss(u)}">${LockScreen.initials(u)}</span> ${esc(u.displayName)}`;
  },
  init() {
    $('#start-q').addEventListener('input', debounce(() => this.render(), 180));
    $('#start-q').addEventListener('keydown', e => {
      if (e.key === 'Enter') { const first = $('#st-results [data-app], #st-results [data-file]'); if (first) first.click(); }
      if (e.key === 'Escape') this.close();
    });
    $('#st-allbtn').addEventListener('click', () => { this._all = !this._all; this.render(); });
    $('#st-user').addEventListener('click', () => { this.close(); Apps.open('settings', { page: 'accounts' }); });
    $('#st-lock').addEventListener('click', () => Power.lock());
    $('#st-power').addEventListener('click', e => {
      e.stopPropagation();
      const r = e.currentTarget.getBoundingClientRect();
      // Final power menu (spec): exactly Lock / Shut Down / Restart — no Sleep, no separate sign-out
      Ctx.menu(r.left - 60, r.top - 110, [
        { icon: 'lock', label: 'Lock', onClick: () => Power.lock() },
        { icon: 'signout', label: 'Sign out', onClick: () => Power.signOut() },
        { icon: 'refresh', label: 'Restart', onClick: () => Power.restart() },
      ]);
    });
  }
};

/* ==================================================================
   CloudDesk — Quick settings panel
   ================================================================== */
const Quick = {
  toggle() { const p = $('#quick'); const show = !p.classList.contains('show'); this.close(); StartMenu.close(); Notify.close(); p.classList.toggle('show', show); if (show) this.render(); },
  close() { $('#quick')?.classList.remove('show'); },
  render() {
    if (!this._syncBound) {
      this._syncBound = true;
      document.addEventListener('cd-sync-changed', () => { const q = document.querySelector('#quick'); if (q && q.classList.contains('show')) this.render(); });
    }
    const online = navigator.onLine;
    const s = State.settings;
    const tiles = [
      { id: 'wifi', icon: online ? 'wifi' : 'wifi-off', label: online ? 'Wi-Fi' : 'Offline', on: online, act: () => Notify.toast('Network', navigator.onLine ? 'You are online. Connection is managed by your device.' : 'You are offline. CloudDesk keeps working locally.', 'wifi') },
      { id: 'theme', icon: s.theme === 'dark' ? 'moon' : 'sun', label: s.theme === 'dark' ? 'Dark mode' : 'Light mode', on: s.theme === 'dark', act: async () => { s.theme = s.theme === 'dark' ? 'light' : 'dark'; await saveSettings(); applySettings(); this.render(); Widgets.render(); } },
      { id: 'transparency', icon: 'square', label: 'Transparency', on: s.transparency, act: async () => { s.transparency = !s.transparency; await saveSettings(); applySettings(); this.render(); } },
      { id: 'widgets', icon: 'grid', label: 'Widgets', on: s.widgets, act: async () => { s.widgets = !s.widgets; await saveSettings(); applySettings(); Widgets.render(); this.render(); } },
      { id: 'dnd', icon: 'bell', label: 'Do not disturb', on: s.dnd, act: async () => { s.dnd = !s.dnd; State.dnd = s.dnd; await saveSettings(); this.render(); } },
      { id: 'fs', icon: document.fullscreenElement ? 'minimize' : 'maximize', label: document.fullscreenElement ? 'Exit fullscreen' : 'Fullscreen', on: !!document.fullscreenElement, act: () => PERIPH.FS.toggle() },
      { id: 'store', icon: 'store', label: 'App Store', on: false, act: () => { this.close(); Apps.open('store'); } },
    ];
    $('#q-grid').innerHTML = '';
    for (const t of tiles) {
      const b = el('button', 'q-tile' + (t.on ? ' on' : ''), `${ic(t.icon, 17)}<span>${t.label}</span>`);
      b.addEventListener('click', t.act);
      $('#q-grid').appendChild(b);
    }
    // accurate cloud-sync status chip — only claims Firebase sync when it is really happening
    const qsync = document.querySelector('#q-sync');
    if (qsync && typeof Cloud !== 'undefined' && Cloud.sync) {
      const col = { connected: 'var(--ok,#16a34a)', syncing: 'var(--accent,#2f6feb)', synced: 'var(--ok,#16a34a)',
                    offline: 'var(--text-3,#8a8f98)', denied: 'var(--err,#dc2626)', error: 'var(--warn,#d97706)' }[Cloud.sync.state] || 'var(--text-3,#8a8f98)';
      const icn = { connected: 'cloud', syncing: 'refresh', synced: 'check', offline: 'wifi-off', denied: 'alert', error: 'alert' }[Cloud.sync.state] || 'wifi-off';
      qsync.style.display = 'flex';
      qsync.innerHTML = `<span style="color:${col}">${ic(icn, 15)}</span><b style="font-size:12px;color:${Cloud.sync.state === 'denied' || Cloud.sync.state === 'error' ? col : 'inherit'}">${esc(Cloud.syncLabel ? Cloud.syncLabel() : 'Offline')}</b>`;
    }
    $('#q-vol').innerHTML = `${ic('volume', 17)}<input type="range" min="0" max="100" value="${Math.round((s.volume ?? 0.8) * 100)}">`;
    $('#q-vol input').addEventListener('input', async e => { s.volume = e.target.value / 100; State.volume = s.volume; $('#q-vol input').style.background = ''; });
    $('#q-vol input').addEventListener('change', async () => { await saveSettings(); });
    $('#q-bri').innerHTML = `${ic('sun', 17)}<input type="range" min="30" max="100" value="${Math.round((State.brightness || 1) * 100)}">`;
    $('#q-bri input').addEventListener('input', e => { State.brightness = e.target.value / 100; applyBrightness(); });
    const u = State.user;
    $('#q-user').innerHTML = `<span class="avatar" style="${LockScreen.avatarCss(u)}">${LockScreen.initials(u)}</span> ${esc(u.displayName)}`;
    $('#q-user').onclick = () => { this.close(); Apps.open('settings', { page: 'accounts' }); };
    $('#q-settings').innerHTML = ic('settings', 16);
    $('#q-settings').onclick = () => { this.close(); Apps.open('settings'); };
  },
  init() {
    document.addEventListener('pointerdown', e => {
      if (!e.target.closest('#quick,#tray-quick')) this.close();
      if (!e.target.closest('#start,#tb-start,#tb-search')) StartMenu.close();
      if (!e.target.closest('#ncenter,#tb-clock')) Notify.close();
    });
  }
};

/* ==================================================================
   CloudDesk — Desktop widgets
   ================================================================== */
const Widgets = {
  _t: null,
  async render() {
    if (!State.user || !State.settings.widgets || WinMan.isMobile()) return;
    const d = new Date();
    $('#wg-clock').innerHTML = `<h4>Clock <button data-x>${ic('x', 11)}</button></h4>
      <div class="wt">${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}</div>
      <div class="wd">${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div>`;
    const used = await FS.usage();
    const quota = State.user.quotaBytes || 250 * 1024 * 1024;
    const pct = Math.min(100, Math.round(used / quota * 100));
    let est = await storageEstimate();
    $('#wg-storage').innerHTML = `<h4>Storage <button data-x>${ic('x', 11)}</button></h4>
      <div class="w-ring">
        <div class="num">${pct}%</div>
        <div style="flex:1">
          <div class="progress"><i style="width:${pct}%"></i></div>
          <div class="sub" style="margin-top:6px">${fmtBytes(used)} of ${fmtBytes(quota)} used</div>
          ${est ? `<div class="sub">Browser origin: ${fmtBytes(est.usage || 0)} / ${fmtBytes(est.quota || 0)}</div>` : ''}
        </div>
      </div>`;
    const rec = await FS.recentList();
    $('#wg-recent').innerHTML = `<h4>Recent files <button data-x>${ic('x', 11)}</button></h4>` +
      (rec.length ? rec.slice(0, 5).map(f => `<div class="wrow" data-fid="${f.id}">${ic(EXT_ICON[kindOfExt(f.ext)], 14)}<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(f.name)}</span><span class="m">${fmtDate(f.updatedAt, false)}</span></div>`).join('')
        : '<div class="nc-empty">Open a file to see it here</div>');
    $('#widgets').querySelectorAll('.wrow[data-fid]').forEach(r => r.addEventListener('click', async () => { const f = await FS.get(r.dataset.fid); if (f) openFile(f); }));
    $('#widgets').querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', async () => {
      State.settings.widgets = false; await saveSettings(); applySettings();
    }));
  },
  init() {
    this._t = setInterval(() => { if (State.user && State.settings?.widgets && $('#widgets').classList.contains('show')) { const d = new Date(); const c = $('#wg-clock .wt'); if (c) c.textContent = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); } }, 15000);
  }
};

/* ==================================================================
   CloudDesk — open/download dispatch
   ================================================================== */
async function downloadFile(f) {
  await FS.touchRecent(f.id);
  downloadBlob(f.data, f.name);
}
async function openFile(f) {
  if (!f) return;
  await FS.touchRecent(f.id);
  const kind = kindOfExt(f.ext);
  const route = {
    text: () => Apps.open('notepad', { fileId: f.id }),
    code: () => Apps.open('code', { fileId: f.id }),
    sheet: () => f.ext === 'csv' || f.ext === 'xlsx' ? Apps.open('sheet', { fileId: f.id }) : Modal.alert('Unsupported format', `.xls (legacy) files are not supported. Save it as .xlsx and try again.`),
    doc: () => f.ext === 'docx' ? Apps.open('doc', { fileId: f.id }) : Modal.alert('Unsupported format', `.doc (legacy) files are not supported. Save it as .docx and try again.`),
    slides: () => f.ext === 'pptx' ? Apps.open('slides', { fileId: f.id }) : Modal.alert('Unsupported format', `.ppt (legacy) files are not supported. Save it as .pptx and try again.`),
    pdf: () => Apps.open('pdftools', { fileId: f.id, mode: 'view' }),
    image: () => Apps.open('photos', { fileId: f.id }),
    audio: () => Apps.open('media', { fileId: f.id }),
    video: () => Apps.open('media', { fileId: f.id }),
    zip: () => previewArchive(f),
    other: () => Properties.file(f),
  };
  (route[kind] || route.other)();
}
