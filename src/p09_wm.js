/* ==================================================================
   CloudDesk — Window Manager
   Drag, resize (8 handles), snap (halves/quarters/maximize),
   minimize / maximize / restore / close, focus, taskbar sync.
   ================================================================== */
const WinMan = (() => {
  let seq = 0;
  const layer = () => $('#win-layer');
  const isMobile = () => innerWidth < 768;
  const TB = 48;

  function bounds() { return { w: innerWidth, h: innerHeight - TB }; }

  function focus(win) {
    if (!win || win.minimized) return;
    const i = State.win.indexOf(win);
    if (i >= 0) State.win.splice(i, 1);
    State.win.push(win);
    State.winAll = State.winAll || [];
    if (!State.winAll.includes(win)) State.winAll.push(win);
    State.win.forEach((w, idx) => { w.el.style.zIndex = 100 + idx; w.el.classList.toggle('active', w === win); });
    Taskbar.render();
    if (win.onFocus) win.onFocus();
  }
  function active() { return State.win[State.win.length - 1]; }

  function open(opts) {
    const { w: vw, h: vh } = bounds();
    if (opts.single) {
      const ex = State.win.find(w => w.appId === opts.appId);
      if (ex) { restore(ex); focus(ex); if (opts.args && ex.onArgs) ex.onArgs(opts.args); return ex; }
    }
    seq++;
    const win = {
      id: 'win-' + seq, appId: opts.appId || 'app', title: opts.title || 'Window',
      icon: opts.icon || 'logo', x: opts.x ?? 0, y: opts.y ?? 0,
      w: Math.min(opts.w || 820, vw - 40), h: Math.min(opts.h || 560, vh - 30),
      minimized: false, maximized: false, preMax: null,
      onClose: opts.onClose, onArgs: null, onFocus: opts.onFocus,
    };
    // cascade placement
    const off = (State.win.filter(w => !w.minimized).length % 6) * 26;
    win.x = opts.x ?? clamp(Math.round((vw - win.w) / 2) + off - 60, 8, vw - win.w - 8);
    win.y = opts.y ?? clamp(Math.round((vh - win.h) / 2) + off - 40, 8, Math.max(8, vh - win.h - 8));

    const elWin = el('div', 'win');
    elWin.dataset.winId = win.id;
    elWin.innerHTML = `
      <div class="win-title">
        ${ic(win.icon, 16)}
        <div class="wt">${esc(win.title)}</div>
        <div class="wbtns">
          <button class="wbtn b-min" title="Minimize">${ic('minus', 13)}</button>
          <button class="wbtn b-max" title="Maximize">${ic('square', 12)}</button>
          <button class="wbtn close b-close" title="Close">${ic('x', 13)}</button>
        </div>
      </div>
      <div class="win-body"></div>
      ${['n','s','e','w','ne','nw','se','sw'].map(d => `<div class="rz ${d}" data-dir="${d}"></div>`).join('')}`;
    win.el = elWin;
    layer().appendChild(elWin);
    State.win.push(win);

    const body = elWin.querySelector('.win-body');
    setTitle(win, win.title);

    // controls
    elWin.querySelector('.b-min').addEventListener('click', () => minimize(win));
    elWin.querySelector('.b-max').addEventListener('click', () => toggleMax(win));
    elWin.querySelector('.b-close').addEventListener('click', () => close(win));
    elWin.querySelector('.win-title').addEventListener('dblclick', e => { if (!e.target.closest('.wbtn')) toggleMax(win); });
    elWin.addEventListener('pointerdown', () => focus(win), true);

    makeDraggable(win);
    makeResizable(win);
    applyGeom(win);
    focus(win);

    // build content
    if (opts.factory) opts.factory(body, win, opts.args || {});
    if (isMobile()) { win.maximized = true; elWin.classList.add('max'); applyGeom(win); }
    Taskbar.render();
    return win;
  }

  function setTitle(win, t) {
    win.title = t;
    const wt = win.el.querySelector('.wt');
    if (wt) wt.textContent = t;
    Taskbar.render();
  }

  function applyGeom(win) {
    const s = win.el.style;
    if (win.maximized || isMobile()) {
      s.left = '0px'; s.top = '0px'; s.width = '100%'; s.height = '100%';
    } else {
      s.left = win.x + 'px'; s.top = win.y + 'px';
      s.width = win.w + 'px'; s.height = win.h + 'px';
    }
    const bmax = win.el.querySelector('.b-max');
    if (bmax) bmax.innerHTML = ic(win.maximized ? 'restore' : 'square', win.maximized ? 12 : 12);
    bmax.title = win.maximized ? 'Restore' : 'Maximize';
  }

  function minimize(win) {
    win.minimized = true;
    win.el.classList.add('min');
    const i = State.win.indexOf(win); if (i >= 0) State.win.splice(i, 1);
    const top = active();
    if (top) { State.win.push(top); State.win.forEach((w, idx) => { w.el.style.zIndex = 100 + idx; w.el.classList.toggle('active', w === top); }); }
    Taskbar.render();
  }
  function restore(win) {
    win.minimized = false;
    win.el.classList.remove('min');
  }
  function toggleMax(win) {
    if (isMobile()) return;
    if (win.maximized) { win.maximized = false; win.el.classList.remove('max'); if (win.preMax) { Object.assign(win, win.preMax); win.preMax = null; } }
    else {
      win.preMax = { x: win.x, y: win.y, w: win.w, h: win.h };
      win.maximized = true; win.el.classList.add('max');
    }
    applyGeom(win);
    if (win.onResize) win.onResize();
  }

  function close(win) {
    if (win.beforeClose && win.beforeClose() === false) return;
    if (win.onClose) try { win.onClose(); } catch (e) { console.warn(e); }
    win.el.classList.add('closing');
    setTimeout(() => win.el.remove(), 140);
    const i = State.win.indexOf(win); if (i >= 0) State.win.splice(i, 1);
    if (State.winAll) { const j = State.winAll.indexOf(win); if (j >= 0) State.winAll.splice(j, 1); }
    Taskbar.render();
  }
  function closeAll() {
    for (const w of [...(State.winAll || State.win)]) close(w);
    State.win.length = 0;
    State.winAll = [];
    Taskbar.render();
  }
  function closeByApp(appId) { for (const w of [...(State.winAll || State.win)]) if (w.appId === appId) close(w); }

  /* ---------- dragging + snapping ---------- */
  function snapZone(x, y) {
    const { w: vw, h: vh } = bounds();
    const E = 14;
    if (y <= E && x > vw * 0.2 && x < vw * 0.8) return { z: 'max' };
    if (x <= E) {
      if (y <= vh * 0.28) return { z: 'nw', rect: { x: 0, y: 0, w: vw / 2, h: vh / 2 } };
      if (y >= vh * 0.72) return { z: 'sw', rect: { x: 0, y: vh / 2, w: vw / 2, h: vh / 2 } };
      return { z: 'w', rect: { x: 0, y: 0, w: vw / 2, h: vh } };
    }
    if (x >= vw - E) {
      if (y <= vh * 0.28) return { z: 'ne', rect: { x: vw / 2, y: 0, w: vw / 2, h: vh / 2 } };
      if (y >= vh * 0.72) return { z: 'se', rect: { x: vw / 2, y: vh / 2, w: vw / 2, h: vh / 2 } };
      return { z: 'e', rect: { x: vw / 2, y: 0, w: vw / 2, h: vh } };
    }
    return null;
  }
  function showSnap(z) {
    const p = $('#snap-preview');
    const { w: vw, h: vh } = bounds();
    if (!z) { p.style.display = 'none'; return; }
    const rect = z.z === 'max' ? { x: 0, y: 0, w: vw, h: vh } : z.rect;
    p.style.display = 'block';
    p.style.left = rect.x + 6 + 'px'; p.style.top = rect.y + 6 + 'px';
    p.style.width = rect.w - 12 + 'px'; p.style.height = rect.h - 12 + 'px';
  }
  function applySnap(win, z) {
    const { w: vw, h: vh } = bounds();
    if (z.z === 'max') { if (!win.maximized) toggleMax(win); return; }
    if (win.maximized) { win.maximized = false; win.el.classList.remove('max'); }
    const r = z.rect;
    win.x = r.x; win.y = r.y; win.w = r.w; win.h = r.h;
    applyGeom(win);
    if (win.onResize) win.onResize();
  }

  function makeDraggable(win) {
    const title = win.el.querySelector('.win-title');
    title.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('.wbtn')) return;
      if (isMobile()) return;
      const startX = e.clientX, startY = e.clientY;
      let moved = false, zone = null;
      let ox = win.x, oy = win.y;
      const wasMax = win.maximized;
      try { title.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer (virtual mouse) has no active capture */ }
      const mv = ev => {
        const dx = ev.clientX - startX, dy = ev.clientY - startY;
        if (!moved && Math.abs(dx) + Math.abs(dy) < 4) return;
        moved = true;
        if (wasMax) {
          // restore under cursor
          const ratio = startX / innerWidth;
          win.maximized = false; win.el.classList.remove('max');
          win.w = win.preMax ? win.preMax.w : Math.round(innerWidth * 0.7);
          win.h = win.preMax ? win.preMax.h : Math.round(innerHeight * 0.7);
          ox = Math.round(ev.clientX - win.w * ratio); oy = Math.max(0, ev.clientY - 19);
          win.preMax = null;
        }
        win.x = clamp(ox + dx, -win.w + 80, innerWidth - 80);
        win.y = clamp(oy + dy, 0, innerHeight - TB - 30);
        applyGeom(win);
        zone = snapZone(ev.clientX, ev.clientY);
        showSnap(zone);
      };
      const up = ev => {
        try { title.releasePointerCapture(e.pointerId); } catch (err) { /* see above */ }
        title.removeEventListener('pointermove', mv);
        title.removeEventListener('pointerup', up);
        showSnap(null);
        if (moved && zone) applySnap(win, zone);
      };
      title.addEventListener('pointermove', mv);
      title.addEventListener('pointerup', up);
    });
  }

  function makeResizable(win) {
    for (const h of win.el.querySelectorAll('.rz')) {
      h.addEventListener('pointerdown', e => {
        if (win.maximized || isMobile() || e.button !== 0) return;
        e.preventDefault(); e.stopPropagation();
        const dir = h.dataset.dir;
        const sx = e.clientX, sy = e.clientY;
        const o = { x: win.x, y: win.y, w: win.w, h: win.h };
        const MINW = 300, MINH = 180;
        try { h.setPointerCapture(e.pointerId); } catch (err) { /* see above */ }
        const mv = ev => {
          const dx = ev.clientX - sx, dy = ev.clientY - sy;
          let { x, y, w, hh } = { x: o.x, y: o.y, w: o.w, hh: o.h };
          if (dir.includes('e')) w = Math.max(MINW, o.w + dx);
          if (dir.includes('s')) hh = Math.max(MINH, o.h + dy);
          if (dir.includes('w')) { const nw = Math.max(MINW, o.w - dx); x = o.x + (o.w - nw); w = nw; }
          if (dir.includes('n')) { const nh = Math.max(MINH, o.h - dy); y = o.y + (o.h - nh); hh = nh; }
          win.x = x; win.y = y; win.w = w; win.h = hh;
          applyGeom(win);
        };
        const up = () => {
          try { h.releasePointerCapture(e.pointerId); } catch (err) { /* see above */ }
          h.removeEventListener('pointermove', mv); h.removeEventListener('pointerup', up);
          if (win.onResize) win.onResize();
        };
        h.addEventListener('pointermove', mv); h.addEventListener('pointerup', up);
      });
    }
  }

  /* ---------- Alt+Tab ---------- */
  let altIdx = 0;
  function cycle(dir = 1) {
    const wins = State.win.filter(w => !w.minimized);
    if (wins.length < 2) { if (wins.length === 1) focus(wins[0]); return; }
    const ov = $('#alttab');
    ov.innerHTML = wins.map((w, i) => `<div class="at ${i === altIdx ? 'sel' : ''}">${ic(w.icon, 26)}<span>${esc(w.title)}</span></div>`).join('');
    ov.classList.add('show');
    altIdx = (altIdx + dir + wins.length) % wins.length;
    [...ov.children].forEach((c, i) => c.classList.toggle('sel', i === altIdx));
    clearTimeout(cycle._t);
    cycle._t = setTimeout(() => { ov.classList.remove('show'); focus(wins[altIdx]); altIdx = 0; }, 700);
  }

  function relayoutAll() {
    const { w: vw, h: vh } = bounds();
    // mobile: every open window becomes a full-screen sheet (no floating overlap)
    if (isMobile()) {
      for (const w of State.win) {
        if (!w.maximized) { w.preMax = w.preMax || { x: w.x, y: w.y, w: w.w, h: w.h }; w.maximized = true; w.el.classList.add('max'); }
        applyGeom(w);
        if (w.onResize) w.onResize();
      }
      return;
    }
    for (const w of State.win) {
      if (w.maximized) continue;
      w.w = Math.min(w.w, Math.max(280, vw - 16)); w.h = Math.min(w.h, Math.max(200, vh - 16));
      w.x = clamp(w.x, 8 - w.w + 60, Math.max(8, vw - 60)); w.x = Math.max(8, Math.min(w.x, Math.max(8, vw - w.w - 8)));
      w.y = Math.max(8, Math.min(w.y, Math.max(8, vh - w.h - 8)));
      applyGeom(w);
      if (w.onResize) w.onResize();
    }
  }
  function snapWindow(win, zone) {
    if (!win) return;
    if (win.minimized) restore(win);
    focus(win);
    applySnap(win, zone);
  }
  return { open, close, closeAll, closeByApp, focus, minimize, restore, toggleMax, active, setTitle, cycle, isMobile, snapWindow, relayoutAll,
    get wins() { return State.win; },
    get allWins() { return State.winAll || State.win; } };
})();

/* ==================================================================
   CloudDesk — Taskbar
   ================================================================== */
const Taskbar = (() => {
  async function pinned() {
    return await KV.get('pinned', ['explorer', 'browser', 'notepad', 'doc', 'store', 'settings']);
  }
  async function render() {
    const host = $('#tb-apps');
    if (!host) return;
    const pins = await pinned();
    const running = WinMan.allWins || State.win; // minimised apps stay "running" like Windows 11
    const ids = [...pins];
    for (const w of running) if (!ids.includes(w.appId)) ids.push(w.appId);
    host.innerHTML = '';
    for (const id of ids) {
      const app = Apps.get(id);
      if (!app) continue;
      const wins = running.filter(w => w.appId === id);
      const b = el('button', 'tb-btn' + (wins.length ? ' running' : '') + (wins.some(w => w === WinMan.active()) ? ' active' : ''),
        `<span class="tile" style="--tbg:${app.color}">${ic(app.icon, 20)}</span><span class="tb-dot"></span>`);
      b.title = app.name;
      b.addEventListener('click', () => {
        if (!wins.length) { Apps.open(id); return; }
        const top = WinMan.active();
        const w = wins[0];
        if (top === w) WinMan.minimize(w);
        else { WinMan.restore(w); WinMan.focus(w); }
      });
      b.addEventListener('contextmenu', e => { e.preventDefault(); Ctx.appMenu(e.clientX, e.clientY, id); });
      Ctx.replay(b);   // touch: long-press / two-finger tap on a taskbar app
      host.appendChild(b);
    }
    renderTray();
  }
  function renderTray() {
    const online = navigator.onLine;
    const conn = navigator.connection || {};
    $('#tray-icons').innerHTML =
      ic(online ? 'wifi' : 'wifi-off', 15) +
      (conn.downlink ? `<span style="font-size:11px;color:var(--text-2)">${conn.downlink}Mb</span>` : '') +
      ic('volume', 15);
    // battery (where supported)
    const old = $('#tray-batt'); if (old) old.remove();
    if (navigator.getBattery) {
      navigator.getBattery().then(b => {
        const pct = Math.round(b.level * 100);
        const s = el('button', 'tray-btn', `<span style="font-size:11px">${pct}%</span>${ic('battery', 16)}`);
        s.id = 'tray-batt'; s.title = `Battery ${pct}%${b.charging ? ' (charging)' : ''}`;
        $('#tray-icons').after(s);
        const upd = () => { s.querySelector('span').textContent = Math.round(b.level * 100) + '%'; };
        b.addEventListener('levelchange', upd);
      }).catch(() => {});
    }
  }
  function tick() {
    const d = new Date();
    const t = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    const dt = d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit', year: 'numeric' });
    $('#clk-time').textContent = t;
    $('#clk-date').textContent = dt;
  }
  function init() {
    tick(); setInterval(tick, 10000);
    $('#tb-start').addEventListener('click', e => { e.stopPropagation(); StartMenu.toggle(); });
    $('#tb-search').addEventListener('click', e => { e.stopPropagation(); StartMenu.toggle(true); });
    $('#tray-quick').addEventListener('click', e => { e.stopPropagation(); Quick.toggle(); });
    $('#tb-clock').addEventListener('click', e => { e.stopPropagation(); Notify.center(); });
    $('#tb-widgets').addEventListener('click', async () => {
      State.settings.widgets = !State.settings.widgets;
      await saveSettings(); applySettings(); Widgets.render();
    });
    $('#show-desk').addEventListener('click', () => {
      const vis = State.win.some(w => !w.minimized);
      for (const w of State.win) { if (vis) WinMan.minimize(w); else { WinMan.restore(w); WinMan.focus(w); } }
    });
    $('#taskbar').addEventListener('contextmenu', e => {
      if (e.target.closest('#tb-apps,#tb-tray')) return;
      e.preventDefault();
      Ctx.menu(e.clientX, e.clientY, [
        { icon: 'monitor', label: 'System Monitor', onClick: () => Apps.open('sysmon') },
        { icon: 'sliders', label: 'Taskbar settings', onClick: () => Apps.open('settings', { page: 'personalization' }) },
      ]);
    });
    Ctx.replay($('#taskbar'));   // touch: long-press / two-finger tap on empty taskbar
    window.addEventListener('online', renderTray);
    window.addEventListener('offline', renderTray);
  }
  return { init, render, tick };
})();
