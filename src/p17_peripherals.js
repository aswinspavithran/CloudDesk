/* ==================================================================
   CloudDesk v3.2 — VIRTUAL PERIPHERALS (OS-level subsystem)
   VirtualPointer · VirtualMouse (touchpad) · VirtualKeyboard
   Floating icons · Settings page · Fullscreen · Taskbar previews

   Browser reality: a page cannot move the OS cursor or inject trusted
   input. This subsystem therefore drives a unified SIMULATED desktop
   pointer + keyboard event system that dispatches real synthetic DOM
   events (bubbling PointerEvent / MouseEvent / WheelEvent / KeyboardEvent)
   to whatever is under the virtual cursor — so windows, taskbar, Start,
   context menus, apps and inputs all respond exactly as with physical
   devices. Physical input is never blocked.
   ================================================================== */

const PERIPH = (() => {
  /* ---------------- config + persistence ---------------- */
  const DEF = {
    v: 1,
    enabled: { mouse: true, kb: true },
    icons: true,
    autoShow: false,
    mouse: {
      sens: 1.0, accel: 1.0, scroll: 1.0, invert: false, tapClick: true,
      dblMs: 400, opacity: 0.97, gestures: { twofinger: true, three: true, longpress: true, drag: true },
    },
    kb: { sound: false, anim: true, numpad: true, scale: 1.0, layout: 'full', emoji: true, spacing: 1.0, opacity: 0.97, repeatMs: 45, fnRow: true, navVisible: true, lang: 'qwerty' },
    locked: { mouse: false, kb: false },
    noinput: { mouse: false, kb: false },
    pos: { iconsY: null, mouse: null, kb: null },
    size: { mouse: { w: 360, h: 300 }, kb: { w: 760 } },
  };
  let cfg = JSON.parse(JSON.stringify(DEF));
  let saveT = null;
  function save() {
    clearTimeout(saveT);
    saveT = setTimeout(() => { KV.set('peripherals', cfg).catch(() => { localStorage.setItem('cd-peripherals', JSON.stringify(cfg)); }); }, 350);
  }
  async function load() {
    let stored = null;
    try { stored = await KV.get('peripherals', null); } catch (e) { /* offline */ }
    if (!stored) { try { stored = JSON.parse(localStorage.getItem('cd-peripherals') || 'null'); } catch (e2) { stored = null; } }
    if (stored && typeof stored === 'object') {
      // deep-merge over defaults so new options always exist; nulls in stored
      // object slots (e.g. an undragged panel position) must never nuke defaults
      const merge = (d, s) => {
        if (!d || !s || typeof d !== 'object' || typeof s !== 'object') return;
        for (const k of Object.keys(d)) {
          const sv = s[k];
          if (sv !== undefined && sv !== null && typeof sv === 'object' && !Array.isArray(sv) && d[k] && typeof d[k] === 'object' && !Array.isArray(d[k])) merge(d[k], sv);
          else if (sv !== undefined) d[k] = sv;
        }
      };
      merge(cfg, stored);
      for (const k2 of ['enabled', 'mouse', 'kb', 'locked', 'noinput', 'pos', 'size']) {
        if (!cfg[k2] || typeof cfg[k2] !== 'object' || Array.isArray(cfg[k2])) cfg[k2] = JSON.parse(JSON.stringify(DEF[k2]));
      }
      cfg.mouse.gestures = Object.assign({ twofinger: true, three: true, longpress: true, drag: true }, cfg.mouse.gestures || {});
    }
  }

  /* ---------------- VirtualPointer: the simulated desktop cursor ---------------- */
  const VP = {
    x: Math.round(innerWidth / 2), y: Math.round(innerHeight / 2),
    visible: false, _downEl: null, _downBtn: 0, _lastClick: { t: 0, el: null }, _hoverEl: null, _dragging: false,
    init() {
      this.el = el('div', '');
      this.el.id = 'vptr';
      this.el.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#fff" stroke-width="1.4" stroke-linejoin="round" style="filter:drop-shadow(0 1.5px 2.5px rgba(0,0,0,.55))">
        <path d="M4.5 2.5 L4.5 18.2 L9.2 14 L12.2 20.8 L15.2 19.4 L12.3 12.9 L18.6 12.4 Z" fill="rgba(20,30,50,.92)" stroke="#fff"/></svg>`;
      document.body.appendChild(this.el);
      this.place();
    },
    place() {
      this.x = clamp(this.x, 2, innerWidth - 3);
      this.y = clamp(this.y, 2, innerHeight - 3);
      this.el.style.transform = `translate3d(${this.x - 2}px,${this.y - 2}px,0)`;
    },
    show() { this.visible = true; this.el.classList.add('show'); },
    hide() { this.visible = false; this.el.classList.remove('show'); },
    move(dx, dy) {
      const m = cfg.mouse;
      const k = m.sens * (1 + Math.min(Math.hypot(dx, dy) / 260, 1.6) * (m.accel - 1) * 0.5);
      this.x += dx * k; this.y += dy * k;
      this.place(); this.show();
      this.trackHover();
      if (this._downEl) this.dragMove();
    },
    hit() {
      const e = document.elementFromPoint(this.x, this.y);
      if (!e) return null;
      if (e.closest('.virt-ui') || e.id === 'vptr') return null; // never interact with our own UI
      return e;
    },
    _ev(Type, type, opts) {
      return new Type(type, Object.assign({
        bubbles: true, composed: true, cancelable: true, clientX: this.x, clientY: this.y,
        screenX: this.x, screenY: this.y, view: window, pointerId: 9, pointerType: 'mouse', isPrimary: true,
      }, opts || {}));
    },
    dispatch(type, opts = {}) {
      const t = this.hit(); if (!t) return false;
      const isPointer = type.startsWith('pointer');
      const E = isPointer ? PointerEvent : (type === 'wheel' ? WheelEvent : MouseEvent);
      const ev = this._ev(E, type, Object.assign({ button: 0, buttons: 0 }, opts));
      return t.dispatchEvent(ev); // dispatchEvent assigns target/currentTarget itself
    },
    trackHover() {
      const t = this.hit();
      if (t === this._hoverEl) return;
      // mouseenter/leave don't bubble — walk the ancestor chain (bounded) so
      // handlers on container elements (taskbar buttons, rows, cards) fire too
      const chain = n2 => { const a = []; let c = n2, hops = 0; while (c && c !== document.body && hops++ < 6) { a.push(c); c = c.parentElement; } return a; };
      try {
        const oldChain = this._hoverEl ? chain(this._hoverEl) : [];
        const newChain = t ? chain(t) : [];
        if (this._hoverEl) {
          this._hoverEl.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, composed: true, clientX: this.x, clientY: this.y }));
          oldChain.forEach(n3 => { if (!newChain.includes(n3)) n3.dispatchEvent(new MouseEvent('mouseleave', { clientX: this.x, clientY: this.y })); });
        }
        if (t) {
          t.dispatchEvent(new MouseEvent('mouseover', { bubbles: true, composed: true, clientX: this.x, clientY: this.y }));
          newChain.forEach(n3 => { if (!oldChain.includes(n3)) n3.dispatchEvent(new MouseEvent('mouseenter', { clientX: this.x, clientY: this.y })); });
        }
      } catch (e) { /* a listener threw — keep going */ }
      this._hoverEl = t;
    },
    down(btn = 0) {
      const t = this.hit(); if (!t) return false;
      this._downEl = t; this._downBtn = btn; this._dragging = true;
      const buttons = btn === 2 ? 2 : 1;
      t.dispatchEvent(this._ev(PointerEvent, 'pointerdown', { button: btn, buttons }));
      t.dispatchEvent(this._ev(MouseEvent, 'mousedown', { button: btn, buttons }));
      return true;
    },
    dragMove() {
      if (!this._downEl) return;
      const buttons = this._downBtn === 2 ? 2 : 1;
      this._downEl.dispatchEvent(this._ev(PointerEvent, 'pointermove', { button: -1, buttons }));
      this._downEl.dispatchEvent(this._ev(MouseEvent, 'mousemove', { button: -1, buttons }));
    },
    up() {
      const t = this._downEl || this.hit(); if (!t) { this._dragging = false; return; }
      const btn = this._downBtn;
      const buttons = 0;
      t.dispatchEvent(this._ev(PointerEvent, 'pointerup', { button: btn, buttons }));
      t.dispatchEvent(this._ev(MouseEvent, 'mouseup', { button: btn, buttons }));
      if (btn === 0) t.dispatchEvent(this._ev(MouseEvent, 'click', { button: 0, buttons }));
      if (btn === 2) t.dispatchEvent(this._ev(MouseEvent, 'contextmenu', { button: 2, buttons }));
      this._downEl = null; this._dragging = false;
    },
    click(btn = 0) {
      if (!cfg.enabled.mouse || cfg.noinput.mouse) return;
      if (btn === 2) { this.rightClick(); return; }
      const t = this.hit(); if (!t) return;
      this.down(0); this.up();
      // double-click detection (configurable interval, like Windows)
      const now = performance.now();
      if (this._lastClick.el === t && now - this._lastClick.t < cfg.mouse.dblMs) {
        t.dispatchEvent(this._ev(MouseEvent, 'dblclick', { button: 0 }));
        this._lastClick = { t: 0, el: null };
      } else this._lastClick = { t: now, el: t };
    },
    rightClick() {
      const t = this.hit(); if (!t) return;
      t.dispatchEvent(this._ev(PointerEvent, 'pointerdown', { button: 2, buttons: 2 }));
      t.dispatchEvent(this._ev(MouseEvent, 'mousedown', { button: 2, buttons: 2 }));
      t.dispatchEvent(this._ev(MouseEvent, 'mouseup', { button: 2, buttons: 0 }));
      t.dispatchEvent(this._ev(MouseEvent, 'contextmenu', { button: 2, buttons: 0 }));
    },
    wheel(dx, dy) {
      const t = this.hit(); if (!t) return;
      const m = cfg.mouse;
      if (m.invert) { dx = -dx; dy = -dy; }
      const k = m.scroll;
      t.dispatchEvent(this._ev(WheelEvent, 'wheel', { deltaX: dx * k, deltaY: dy * k, deltaMode: 0, buttons: 0 }));
      // synthetic wheel events don't scroll natively — walk to the nearest scrollable box
      let n = t, hops = 0;
      while (n && hops++ < 6) {
        const canY = n.scrollHeight > n.clientHeight + 1 && n.tagName !== 'HTML';
        const canX = n.scrollWidth > n.clientWidth + 1 && n.tagName !== 'HTML';
        if (canY || canX) {
          if (canY) n.scrollTop += dy * k;
          if (canX) n.scrollLeft += dx * k;
          return;
        }
        n = n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
      }
      // nothing scrollable under the cursor: scroll the window as a fallback
      if (Math.abs(dy) > 0) window.scrollBy(0, dy * k);
    },
  };

  /* ---------------- shared panel plumbing (drag / resize / lock) ---------------- */
  function makePanelDraggable(panel, key) {
    const hd = panel.querySelector('.vpx-hd');
    hd.addEventListener('pointerdown', e => {
      if (cfg.locked[key] || e.target.closest('.vpx-btns') || e.button !== 0) return;
      const r = panel.getBoundingClientRect();
      const ox = e.clientX - r.left, oy = e.clientY - r.top;
      const mv = ev => {
        let nx = clamp(ev.clientX - ox, 4, Math.max(innerWidth - r.width - 4, 4));
        let ny = clamp(ev.clientY - oy, 4, Math.max(innerHeight - r.height - 8, 40)); // keep the whole panel inside the viewport
        panel.style.left = nx + 'px'; panel.style.top = ny + 'px';
        panel.style.right = 'auto'; panel.style.bottom = 'auto';
      };
      const up = () => {
        document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up);
        const r2 = panel.getBoundingClientRect();
        cfg.pos[key] = { x: Math.round(r2.left), y: Math.round(r2.top) }; save();
      };
      document.addEventListener('pointermove', mv);
      document.addEventListener('pointerup', up);
    });
    const rz = panel.querySelector('.vpx-rz');
    if (rz) rz.addEventListener('pointerdown', e => {
      if (cfg.locked[key] || e.button !== 0) return;
      e.preventDefault();
      const r = panel.getBoundingClientRect();
      const sx = e.clientX, sy = e.clientY, sw = r.width, sh = r.height;
      const mv = ev => {
        const w = clamp(sw + (ev.clientX - sx), key === 'kb' ? 420 : 300, 900);
        const h = clamp(sh + (ev.clientY - sy), key === 'kb' ? 220 : 220, 620);
        panel.style.width = w + 'px';
        if (key !== 'kb') { panel.style.height = h + 'px'; }
        else { cfg.size.kb.w = Math.round(w); }
        if (key === 'mouse') cfg.size.mouse = { w: Math.round(w), h: Math.round(h) };
        if (key === 'kb') applyKbScale();
        save();
      };
      const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
      document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
    });
  }
  function panelHeader(title, iconSvg, key, self) {
    // returns MARKUP (used inside template literals) — bound later via bindHeader()
    return `<div class="vpx-hd"><span class="vpx-ic">${iconSvg}</span><b>${title}</b>
      <span class="vpx-btns">
        <button class="hbtn" data-a="lock" title="${cfg.locked[key] ? 'Unlock position' : 'Lock position'}">${ic(cfg.locked[key] ? 'lock' : 'unlock', 14)}</button>
        <button class="hbtn" data-a="noinput" title="${cfg.noinput[key] ? 'Enable input' : 'Disable input'}">${ic(cfg.noinput[key] ? 'zap-off' : 'zap', 14)}</button>
        <button class="hbtn" data-a="cfg" title="Settings">${ic('settings', 14)}</button>
        <button class="hbtn" data-a="min" title="Minimize">${ic('chevron', 14)}</button>
        <button class="hbtn" data-a="hide" title="Hide (icon stays)">${ic('x', 14)}</button>
      </span></div>`;
  }
  function bindHeader(hd, key, self) {
    hd.querySelector('[data-a=min]').addEventListener('click', () => self.minimize());
    hd.querySelector('[data-a=hide]').addEventListener('click', () => self.hide());
    hd.querySelector('[data-a=cfg]').addEventListener('click', () => self.toggleCfg());
    hd.querySelector('[data-a=lock]').addEventListener('click', e => {
      cfg.locked[key] = !cfg.locked[key]; save();
      e.currentTarget.innerHTML = ic(cfg.locked[key] ? 'lock' : 'unlock', 14);
      e.currentTarget.title = cfg.locked[key] ? 'Unlock position' : 'Lock position';
      self.root.classList.toggle('locked', cfg.locked[key]);
      Notify.toast('Peripheral', key === 'mouse' ? 'Mouse panel ' + (cfg.locked[key] ? 'locked — position fixed.' : 'unlocked.') : 'Keyboard panel ' + (cfg.locked[key] ? 'locked — position fixed.' : 'unlocked.'), 'lock');
    });
    hd.querySelector('[data-a=noinput]').addEventListener('click', e => {
      cfg.noinput[key] = !cfg.noinput[key]; save();
      e.currentTarget.innerHTML = ic(cfg.noinput[key] ? 'zap-off' : 'zap', 14);
      self.root.classList.toggle('noinput', cfg.noinput[key]);
      if (cfg.noinput.mouse && cfg.noinput.kb) Notify.toast('Both peripherals disabled', 'Re-enable input from the header zap buttons or Settings → Peripherals — you can still use your physical mouse and keyboard.', 'alert');
      else Notify.toast('Peripheral', (key === 'mouse' ? 'Mouse' : 'Keyboard') + ' input ' + (cfg.noinput[key] ? 'disabled (panel still visible).' : 'enabled.'), 'zap');
    });
    self.root.classList.toggle('locked', cfg.locked[key]);
    self.root.classList.toggle('noinput', cfg.noinput[key]);
  }

  /* ---------------- Virtual Mouse (touchpad) ---------------- */
  const VM = {
    root: null, state: 'hidden', // hidden | mini | open
    init() {
      const p = cfg.pos.mouse;
      this.root = el('div', 'glass virt-ui vpx-panel');
      this.root.id = 'vpx-mouse';
      this.root.style.cssText = `width:${cfg.size.mouse.w}px;height:${cfg.size.mouse.h}px;opacity:${cfg.mouse.opacity};` +
        (p ? `left:${clamp(p.x, 4, innerWidth - cfg.size.mouse.w - 4)}px;top:${clamp(p.y, 4, innerHeight - 300)}px;` : 'right:16px;bottom:70px;');
      this.root.innerHTML = `
        ${panelHeader('Virtual Mouse', `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M12 2.5v7"/></svg>`, 'mouse', this)}
        <div class="vm-body">
          <div class="vm-pad" data-a="pad" title="One finger: move · tap: click · double-tap: double click · long-press: right click · two fingers: scroll / right click">
            <div class="vm-hint">touchpad</div>
          </div>
          <div class="vm-ctl">
            <button class="vm-btn" data-a="left" title="Left click (hold to drag)"><span></span>L</button>
            <button class="vm-btn" data-a="right" title="Right click">R<span></span></button>
          </div>
        </div>
        <div class="vm-cfg" data-a="cfgbox" style="display:none"></div>
        <div class="vpx-rz" title="Resize"></div>`;
      document.body.appendChild(this.root);
      this.root.addEventListener('pointerdown', e => e.stopPropagation()); // keyboard/touchpad taps must not close Start/menus
      makePanelDraggable(this.root, 'mouse');
      bindHeader(this.root.querySelector('.vpx-hd'), 'mouse', this);
      this.bindPad(); this.bindButtons(); this.buildCfg();
      if (this.state !== 'hidden') this.root.classList.add('open');
    },
    bindPad() {
      const pad = this.root.querySelector('[data-a=pad]');
      const ptrs = new Map();
      let lpT = null, dragArmed = false, lastTapT = 0;
      const reset = () => { ptrs.clear(); clearTimeout(lpT); lpT = null; };
      pad.addEventListener('pointerdown', e => {
        if (!cfg.enabled.mouse || cfg.noinput.mouse) return;
        try { pad.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer — events still arrive on the pad */ }
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false });
        if (ptrs.size === 1) {
          if (performance.now() - lastTapT < cfg.mouse.dblMs) dragArmed = true; // double-tap-and-drag
          if (cfg.mouse.gestures.longpress) {
            clearTimeout(lpT);
            lpT = setTimeout(() => { if (ptrs.size === 1 && !ptrs.values().next().value.moved) { VP.rightClick(); reset(); lastTapT = 0; } }, 600);
          }
        } else clearTimeout(lpT);
        e.preventDefault();
      });
      pad.addEventListener('pointermove', e => {
        const p = ptrs.get(e.pointerId);
        if (!p) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (Math.abs(e.clientX - p.sx) + Math.abs(e.clientY - p.sy) > 10) { p.moved = true; clearTimeout(lpT); }
        if (ptrs.size === 1) {
          if (dragArmed && p.moved && !VP._dragging) VP.down(0);
          VP.move(dx, dy);
        } else if (ptrs.size === 2) {
          clearTimeout(lpT);
          if (!cfg.mouse.gestures.twofinger) return;
          // scroll with two fingers (combined delta of whichever finger moved)
          VP.wheel(dx * 1.6, dy * 1.6);
        } else if (ptrs.size === 3 && cfg.mouse.gestures.three) {
          const [a] = [...ptrs.values()];
          const totDy = e.clientY - a.sy;
          if (totDy < -50) { WinMan.cycle(1); a.sy = e.clientY; } // swipe up → switch window
          if (totDy > 50) { const w = WinMan.active(); if (w) WinMan.minimize(w); a.sy = e.clientY; } // swipe down → minimize
        }
      });
      const finish = e => {
        const p = ptrs.get(e.pointerId);
        if (!p) return;
        ptrs.delete(e.pointerId);
        clearTimeout(lpT); lpT = null;
        if (VP._dragging) { VP.up(); dragArmed = false; return; }
        const dt = performance.now() - p.t;
        const dist = Math.abs(e.clientX - p.sx) + Math.abs(e.clientY - p.sy);
        if (ptrs.size === 0 && dt < 260 && dist < 12) {
          if (!cfg.mouse.tapClick) return;
          if (performance.now() - lastTapT < cfg.mouse.dblMs) { VP.click(0); VP.click(0); lastTapT = 0; }
          else { VP.click(0); lastTapT = performance.now(); }
        } else if (ptrs.size === 1 && dt < 260 && dist < 12) {
          VP.rightClick(); ptrs.clear(); lastTapT = 0; // two-finger tap → right click (both fingers done)
        }
      };
      pad.addEventListener('pointerup', finish);
      pad.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); if (VP._dragging) VP.up(); });
    },
    bindButtons() {
      const left = this.root.querySelector('[data-a=left]');
      const right = this.root.querySelector('[data-a=right]');
      left.addEventListener('pointerdown', () => { if (cfg.enabled.mouse && !cfg.noinput.mouse) VP.down(0); left.classList.add('press'); });
      left.addEventListener('pointerup', () => { if (VP._downEl) VP.up(); else VP.click(0); left.classList.remove('press'); });
      left.addEventListener('pointerleave', () => { if (VP._downEl) VP.up(); left.classList.remove('press'); });
      right.addEventListener('pointerdown', e => { e.preventDefault(); right.classList.add('press'); });
      right.addEventListener('pointerup', () => { VP.rightClick(); right.classList.remove('press'); });
    },
    buildCfg() {
      const box = this.root.querySelector('[data-a=cfgbox]');
      const m = cfg.mouse;
      box.innerHTML = `
        <div class="vm-cfg-in">
          <div class="row"><span>Pointer speed</span><input type="range" min="0.3" max="3" step="0.1" value="${m.sens}" data-k="sens"></div>
          <div class="row"><span>Acceleration</span><input type="range" min="0" max="2" step="0.25" value="${m.accel}" data-k="accel"></div>
          <div class="row"><span>Scroll speed</span><input type="range" min="0.3" max="4" step="0.1" value="${m.scroll}" data-k="scroll"></div>
          <label class="check"><input type="checkbox" data-k="invert" ${m.invert ? 'checked' : ''}> Invert scroll direction</label>
          <label class="check"><input type="checkbox" data-k="tapClick" ${m.tapClick ? 'checked' : ''}> Tap to click</label>
          <div class="row"><span>Double-click interval</span><input type="range" min="200" max="700" step="50" value="${m.dblMs}" data-k="dblMs"></div>
          <label class="check"><input type="checkbox" data-g="twofinger" ${m.gestures.twofinger ? 'checked' : ''}> Two-finger scroll & right-click</label>
          <label class="check"><input type="checkbox" data-g="longpress" ${m.gestures.longpress ? 'checked' : ''}> Long-press = right click</label>
          <label class="check"><input type="checkbox" data-g="three" ${m.gestures.three ? 'checked' : ''}> Three-finger swipe (switch / minimise)</label>
          <div class="row"><span>Panel opacity</span><input type="range" min="0.5" max="1" step="0.05" value="${m.opacity}" data-k="opacity"></div>
        </div>`;
      box.querySelectorAll('input[type=range][data-k]').forEach(r => r.addEventListener('input', () => {
        m[r.dataset.k] = parseFloat(r.value);
        if (r.dataset.k === 'opacity') this.root.style.opacity = m.opacity;
        if (r.dataset.k === 'scroll') this._scrollK = m.scroll;
        save();
      }));
      box.querySelectorAll('input[type=checkbox][data-k]').forEach(c => c.addEventListener('change', () => { m[c.dataset.k] = c.checked; save(); }));
      box.querySelectorAll('input[type=checkbox][data-g]').forEach(c => c.addEventListener('change', () => { m.gestures[c.dataset.g] = c.checked; save(); }));
    },
    toggleCfg() {
      const box = this.root.querySelector('[data-a=cfgbox]');
      const show = box.style.display === 'none';
      box.style.display = show ? 'block' : 'none';
    },
    open() {
      this.state = 'open';
      this.root.classList.add('open'); this.root.classList.remove('mini');
      const p = cfg.pos.mouse;
      if (!p) { this.root.style.right = '16px'; this.root.style.bottom = '70px'; }
    },
    minimize() {
      this.state = 'mini';
      this.root.classList.remove('open'); this.root.classList.add('mini');
      Icons.refresh();
    },
    hide() {
      this.state = 'hidden';
      this.root.classList.remove('open', 'mini');
      Icons.refresh();
    },
    toggle() {
      if (this.state === 'open') this.minimize();
      else { if (!cfg.enabled.mouse) { Notify.toast('Virtual mouse is off', 'Enable it in Settings → Peripherals.', 'mouse'); return; } this.open(); }
    },
  };

  /* ---------------- Virtual Keyboard ---------------- */
  const LSHIFT = { '`': '~', '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '^', '7': '&', '8': '*', '9': '(', '0': ')', '-': '_', '=': '+', '[': '{', ']': '}', '\\': '|', ';': ':', "'": '"', ',': '<', '.': '>', '/': '?' };
  // data-driven registry: label, primary value, shift value, code, category, width, modifier flag
  const ROWS = [
    [ { k: 'Escape', l: 'Esc', w: 1.3 }, { k: 'F1' }, { k: 'F2' }, { k: 'F3' }, { k: 'F4' }, { k: 'F5' }, { k: 'F6' }, { k: 'F7' }, { k: 'F8' }, { k: 'F9' }, { k: 'F10' }, { k: 'F11' }, { k: 'F12' },
      { k: 'PrintScreen', l: 'PrtSc', act: 'snip' }, { k: 'ScrollLock', l: 'ScrLk', mod: 'scroll' }, { k: 'Pause', l: 'Pause' } ],
    [ { k: '`', s: 1 }, { k: '1', s: 1 }, { k: '2', s: 1 }, { k: '3', s: 1 }, { k: '4', s: 1 }, { k: '5', s: 1 }, { k: '6', s: 1 }, { k: '7', s: 1 }, { k: '8', s: 1 }, { k: '9', s: 1 }, { k: '0', s: 1 }, { k: '-', s: 1 }, { k: '=', s: 1 }, { k: 'Backspace', l: '⌫ Back', w: 2, spec: 'backspace', rep: 1 } ],
    [ { k: 'Tab', l: 'Tab ⇥', w: 1.5, spec: 'tab' }, ...'qwertyuiop'.split('').map(c => ({ k: c })), { k: '[', s: 1 }, { k: ']', s: 1 }, { k: '\\', s: 1, w: 1.4 } ],
    [ { k: 'CapsLock', l: 'Caps', w: 1.8, mod: 'caps' }, ...'asdfghjkl'.split('').map(c => ({ k: c })), { k: ';', s: 1 }, { k: "'", s: 1 }, { k: 'Enter', l: 'Enter ⏎', w: 1.6, spec: 'enter' } ],
    [ { k: 'Shift', l: 'Shift', w: 2.2, mod: 'shift', loc: 1 }, ...'zxcvbnm'.split('').map(c => ({ k: c })), { k: ',', s: 1 }, { k: '.', s: 1 }, { k: '/', s: 1 }, { k: 'Shift', w: 2.2, mod: 'shift', loc: 2 } ],
    [ { k: 'Control', l: 'Ctrl', mod: 'ctrl', loc: 1 }, { k: 'Fn', l: 'Fn', mod: 'fn' }, { k: 'Meta', l: '⊞', mod: 'win' }, { k: 'Alt', mod: 'alt', loc: 1 }, { k: ' ', l: 'space', w: 6.2, spec: 'space' }, { k: 'Alt', l: 'AltGr', mod: 'altgr', loc: 2 }, { k: 'ContextMenu', l: '☰', spec: 'menu' }, { k: 'Control', l: 'Ctrl', mod: 'ctrl', loc: 2 } ],
  ];
  const NAV = [ ['Ins', 'Insert'], ['Home', 'Home'], ['PgUp', 'PageUp'], ['Del', 'Delete'], ['End', 'End'], ['PgDn', 'PageDown'] ];
  // numpad registry with NumLock: primary (num lock on) / secondary (num lock off → navigation)
  const NUMP = [
    [ { k: 'NumLock', l: 'Num', mod: 'num', loc2: 1 }, { k: '/', np: 'divide' }, { k: '*', np: 'multiply' }, { k: '-', np: 'subtract' } ],
    [ { k: '7', alt: ['Home', '⇖'] }, { k: '8', alt: ['ArrowUp', '↑'] }, { k: '9', alt: ['PageUp', '⇗'] }, { k: '+', np: 'add', tall: 2 } ],
    [ { k: '4', alt: ['ArrowLeft', '←'] }, { k: '5', alt: ['', '·'] }, { k: '6', alt: ['ArrowRight', '→'] } ],
    [ { k: '1', alt: ['End', '⇙'] }, { k: '2', alt: ['ArrowDown', '↓'] }, { k: '3', alt: ['PageDown', '⇘'] }, { k: 'Enter', l: '⏎', spec: 'enter', tall: 2, wide: 1 } ],
    [ { k: '0', alt: ['Insert', '⇓'], wide: 2 }, { k: '.', alt: ['Delete', '·'], np: 'decimal' } ],
  ];
  const EMOJIS = ['😀','😂','😍','🤔','👍','👏','🙏','🔥','✅','❌','⭐','❤️','🎉','🚀','💡','📌','📎','🕐','📅','📧','💰','📈','⚠️','🛠️','🌐','🔒','📝','☕','🌈','☀️'];

  const VK = {
    root: null, state: 'hidden', caps: false, numlock: true, scrolllock: false, fnLatch: false,
    latch: { shift: false, ctrl: false, alt: false, altgr: false, win: false }, emojiOpen: false,
    init() {
      const p = cfg.pos.kb;
      this.root = el('div', 'glass virt-ui vpx-panel');
      this.root.id = 'vpx-kb';
      this.root.style.cssText = `width:${cfg.size.kb.w}px;` + (p ? `left:${clamp(p.x, 4, innerWidth - cfg.size.kb.w - 4)}px;top:${clamp(p.y, 4, innerHeight - 320)}px;` : 'left:50%;transform:translateX(-50%);bottom:64px;');
      this.root.innerHTML = `
        ${panelHeader('Virtual Keyboard', `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M6 13.5h.01M9.5 13.5h.01M13 13.5h.01M16.5 13.5h.01M7.5 15.5h9"/></svg>`, 'kb', this)}
        <div class="vk-wrap">
          <div class="vk-rows" data-a="rows"></div>
          <div class="vk-side">
            <div class="vk-nav" data-a="nav"></div>
            <div class="vk-num" data-a="num" style="${cfg.kb.numpad ? '' : 'display:none'}"></div>
          </div>
        </div>
        <div class="vk-emoji" data-a="emoji" style="display:none"></div>
        <div class="vm-cfg" data-a="cfgbox" style="display:none"></div>
        <div class="vpx-rz" title="Resize (width)"></div>`;
      document.body.appendChild(this.root);
      this.root.addEventListener('pointerdown', e => e.stopPropagation());
      makePanelDraggable(this.root, 'kb');
      bindHeader(this.root.querySelector('.vpx-hd'), 'kb', this);
      this.renderKeys(); this.buildNav(); this.buildNum(); this.buildEmoji(); this.buildCfg();
      this.root.addEventListener('pointerdown', () => {}, true);
    },
    renderKeys() {
      const host = this.root.querySelector('[data-a=rows]');
      let html = '';
      for (const row of ROWS) {
        if ((cfg.kb.layout === 'compact' || !cfg.kb.fnRow) && row === ROWS[0]) continue; // compact/option hides only the fn strip; no key is ever removed from full/TKL
        html += '<div class="vk-row">';
        for (const key of row) {
          const label = this.label(key);
          const sec = key.s && LSHIFT[key.k] ? `<i class="vsec">${esc(LSHIFT[key.k])}</i>` : '';
          html += `<button class="vkey ${key.mod ? 'vmod' : ''} ${key.spec ? 'vspec' : ''} ${key.k === 'CapsLock' ? 'vcaps' : ''} ${key.tall ? 'vtall' : ''}" data-k="${esc(key.k)}" data-loc="${key.loc || 0}" style="flex:${key.w || 1}">${sec}<span>${esc(label)}</span></button>`;
        }
        html += '</div>';
      }
      host.innerHTML = html;
      host.querySelectorAll('.vkey').forEach(b => this.bindKey(b));
      this.syncMods();
      applyKbScale();
    },
    label(key) {
      if (key.l) return key.l;
      if (key.s) return this.latch.shift ? LSHIFT[key.k] : key.k.toUpperCase();
      return this.latch.shift ? key.k.toUpperCase() : key.k.toUpperCase();
    },
    bindKey(b) {
      const kd = ROWS.flat().find(x => x.k === b.dataset.k) || {};
      let repT = null, repI = null, holdTs = 0;
      const start = e => {
        if (!cfg.enabled.kb || cfg.noinput.kb) return;
        b.classList.add('press');
        if (cfg.kb.anim) b.classList.remove('anim'), void b.offsetWidth, b.classList.add('anim');
        this.send(kd);
        if (kd.rep || /^[a-z0-9]$/.test(kd.k) || kd.k === ' ') {
          holdTs = performance.now();
          repT = setTimeout(() => {
            repI = setInterval(() => {
              if (performance.now() - holdTs > 15000) { stop(); return; } // runaway-hold safety
              this.send(kd, true);
            }, 45);
          }, 480);
        }
        e.preventDefault();
      };
      const stop = () => { b.classList.remove('press'); clearTimeout(repT); clearInterval(repI); repT = repI = null; };
      b.addEventListener('pointerdown', start);
      b.addEventListener('pointerup', stop);
      b.addEventListener('pointerleave', stop);
    },
    editable() {
      const a = document.activeElement;
      if (!a || a === document.body) return null;
      const tag = a.tagName;
      if (tag === 'TEXTAREA') return a; // textarea.type is 'textarea' — handle before the input whitelist
      if (tag === 'INPUT') {
        // NOTE: attribute selectors miss typeless <input> (defaults to text) — check the IDL type
        const t = (a.type || 'text').toLowerCase();
        return ['text','search','number','email','password','url','tel'].includes(t) ? a : null;
      }
      if (a.isContentEditable) return a;
      return null;
    },
    insertText(t) {
      const a = this.editable();
      if (!a) return false;
      try { return document.execCommand('insertText', false, t); }
      catch (e) { return false; }
    },
    sound() {
      if (!cfg.kb.sound) return;
      try {
        this._ac = this._ac || new (window.AudioContext || window.webkitAudioContext)();
        const o = this._ac.createOscillator(), g = this._ac.createGain();
        o.frequency.value = 2400 + Math.random() * 400; g.gain.value = 0.028;
        o.connect(g); g.connect(this._ac.destination);
        o.start(); o.stop(this._ac.currentTime + 0.012);
      } catch (e) { /* audio unavailable */ }
    },
    send(kd, isRepeat) {
      if (!kd || !kd.k) return;
      this.sound();
      // pure modifier / special toggles first
      if (kd.mod === 'caps') { this.caps = !this.caps; this.syncMods(); return; }
      if (kd.mod === 'num') { this.numlock = !this.numlock; this.refreshNumLabels(); return; }
      if (kd.mod === 'scroll') { this.scrolllock = !this.scrolllock; this.syncMods(); Notify.toast('Scroll Lock', (this.scrolllock ? 'on — ' : 'off — ') + 'indicator state only; the browser has no system scroll-lock effect.', 'lock'); return; }
      if (kd.mod === 'fn') { this.fnLatch = !this.fnLatch; this.syncMods(); return; }
      if (kd.mod === 'win') { StartMenu.toggle(); this.syncMods(); return; } // Windows OSK: ⊞ opens Start
      if (kd.mod) { const m = kd.mod; this.latch[m] = !this.latch[m]; this.syncMods(); return; }
      if (kd.spec === 'menu') { VP.rightClick(); return; }
      if (kd.spec === 'emoji') { this.toggleEmoji(); return; }

      const hasMod = this.latch.ctrl || this.latch.alt || this.latch.altgr || this.latch.win || this.fnLatch;
      const keyDef = { k: kd.k, s: kd.s };
      let key = kd.k === ' ' ? ' ' : kd.k;
      let code = kd.code || (kd.k.length === 1 && /[a-z]/.test(kd.k) ? 'Key' + kd.k.toUpperCase() : (kd.k.length === 1 ? 'Digit' + kd.k : kd.k));
      if (kd.s && this.latch.shift && LSHIFT[keyDef.k]) key = LSHIFT[keyDef.k];
      else if (this.latch.shift && key.length === 1) key = key.toUpperCase();
      if (this.caps && /^[a-z]$/i.test(key) && !this.latch.shift) key = key.toUpperCase();

      // Fn latch: number row behaves as the function row (laptop Fn behaviour)
      if (this.fnLatch && /^[0-9]$/.test(key)) {
        const f = { 1: 'F1', 2: 'F2', 3: 'F3', 4: 'F4', 5: 'F5', 6: 'F6', 7: 'F7', 8: 'F8', 9: 'F9', 0: 'F10' }[key];
        this.fnLatch = false; this.syncMods();
        return this.send({ k: f, code: f });
      }
      // PrtSc → the real Screenshot tool; F11 → real fullscreen; F1 → help
      if (kd.k === 'PrintScreen') { Apps.open('snip'); return; }
      if (kd.k === 'F11') { FS.toggle(); return; }
      if (kd.k === 'F1') { this.helpModal(); return; }
      if (kd.k === 'F3') { StartMenu.toggle(true); return; }
      if (kd.k === 'F5') { DesktopUI.render(); Widgets.render(); Notify.toast('Refreshed', 'Desktop refreshed (F5).', 'refresh'); return; }

      const evOpts = {
        key: key.length === 1 ? key : kd.k, code,
        bubbles: true, composed: true, cancelable: true,
        ctrlKey: this.latch.ctrl, altKey: this.latch.alt || this.latch.altgr, shiftKey: this.latch.shift, metaKey: this.latch.win,
        location: kd.loc === 2 ? 2 : (kd.loc === 1 ? 1 : 0),
        getModifierState: kd.k === 'ScrollLock' || kd.k === 'CapsLock' || kd.k === 'NumLock' ? undefined : undefined,
      };
      const target = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
      let notPrevented = true;
      try { notPrevented = target.dispatchEvent(new KeyboardEvent('keydown', evOpts)); } catch (e2) { notPrevented = true; }
      try { target.dispatchEvent(new KeyboardEvent('keyup', Object.assign({}, evOpts, { cancelable: false }))); } catch (e3) { /* ignore */ }

      // text effects: exactly ONE handler per key (execCommand preferred; manual fallback
      // only where execCommand refuses, e.g. Backspace inside some <input> types)
      if (notPrevented && !hasMod) {
        const ed = this.editable();
        if (ed) {
          let handled = false;
          switch (kd.spec) {
            case 'backspace': handled = document.execCommand('delete'); break;
            case 'enter': handled = ed.isContentEditable ? document.execCommand('insertParagraph') : (ed.tagName === 'TEXTAREA' ? document.execCommand('insertText', false, '\n') : false); break;
            case 'tab': handled = document.execCommand('insertText', false, '\t'); break;
            case 'space': handled = this.insertText(' '); break;
            default:
              if (key.length === 1) handled = this.insertText(key);
          }
          const isInput = ed.tagName === 'INPUT';
          const caretKeys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
          // caret moves (synthetic arrows don't move the caret natively)
          if (!handled && ed.setSelectionRange && (isInput || ed.tagName === 'TEXTAREA') && caretKeys.includes(kd.k)) {
            try {
              let s = ed.selectionStart ?? ed.value.length, eP = ed.selectionEnd ?? s;
              const L = ed.value.length;
              if (kd.k === 'ArrowLeft') { eP = s = Math.max(0, (s === eP ? s - 1 : s)); }
              if (kd.k === 'ArrowRight') { s = eP = Math.min(L, (s === eP ? s + 1 : eP)); }
              if (kd.k === 'Home') s = eP = 0;
              if (kd.k === 'End') s = eP = L;
              ed.setSelectionRange(s, eP);
            } catch (e4) { /* exotic input types */ }
          }
          // value edits where execCommand refused (plain inputs)
          if (!handled && isInput && ['Backspace', 'Delete'].includes(kd.k) && ed.setSelectionRange) {
            try {
              let s = ed.selectionStart ?? ed.value.length, eP = ed.selectionEnd ?? s;
              const L = ed.value.length;
              if (kd.k === 'Backspace' && s === eP) s = Math.max(0, s - 1);
              if (kd.k === 'Delete' && s === eP) eP = Math.min(L, eP + 1);
              if (s !== eP || kd.k === 'Backspace' || kd.k === 'Delete') {
                ed.value = ed.value.slice(0, s) + ed.value.slice(eP);
                ed.setSelectionRange(s, s);
                ed.dispatchEvent(new Event('input', { bubbles: true }));
              }
            } catch (e5) { /* exotic input types */ }
          }
        }
      }
      // clipboard combos as honest fallbacks
      if (this.latch.ctrl && ['c', 'x', 'a', 'v'].includes(String(kd.k).toLowerCase())) {
        const k = String(kd.k).toLowerCase();
        if (k === 'a') { const ed = this.editable(); if (ed && ed.isContentEditable) document.execCommand('selectAll'); else if (ed) ed.select(); }
        if (k === 'c') document.execCommand('copy');
        if (k === 'x') document.execCommand('cut');
        if (k === 'v' && navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(t => { if (t && !this.insertText(t)) Notify.toast('Paste blocked', 'The page cannot read the clipboard here — use your physical keyboard Ctrl+V.', 'alert'); }).catch(() => Notify.toast('Clipboard permission needed', 'Allow clipboard access in the browser to paste with the virtual keyboard.', 'alert'));
        }
      }
      // auto-release latched modifiers after a real key (Windows OSK behaviour)
      this.latch.shift = this.latch.ctrl = this.latch.alt = this.latch.altgr = this.latch.win = false;
      this.fnLatch = false;
      this.syncMods();
    },
    syncMods() {
      this.root.querySelectorAll('.vkey[data-k]').forEach(b => {
        const k = b.dataset.k;
        const loc = parseInt(b.dataset.loc || '0');
        const on = (k === 'CapsLock' && this.caps) ||
          (k === 'Shift' && this.latch.shift && (loc === 0 || loc === 1)) ||
          (k === 'Control' && this.latch.ctrl && (loc === 0 || loc === 1)) ||
          (k === 'Alt' && !b.textContent.includes('AltGr') && this.latch.alt && (loc === 0 || loc === 1)) ||
          (k === 'Alt' && b.textContent.includes('AltGr') && this.latch.altgr) ||
          (k === 'Meta' && this.latch.win) || (k === 'Fn' && this.fnLatch) ||
          (k === 'Control' && loc === 2 && this.latch.ctrl) || (k === 'Shift' && loc === 2 && this.latch.shift);
        b.classList.toggle('on', on);
        const flat = ROWS.flat().find(x => x.k === k);
        if (flat && flat.s) b.querySelector('span').textContent = this.latch.shift ? LSHIFT[flat.k] : flat.k.toUpperCase();
        if (k === 'CapsLock') b.classList.toggle('vcaps-on', this.caps);
      });
      if (this._np) this.refreshNumLabels();
    },
    buildNav() {
      const nav = this.root.querySelector('[data-a=nav]');
      nav.innerHTML = NAV.map(([l, k]) => `<button class="vkey vspec" data-nk="${k}"><span>${l}</span></button>`).join('') +
        `<div class="vk-arrows">
          <button class="vkey vspec" data-nk="ArrowUp"><span>▲</span></button>
          <div><button class="vkey vspec" data-nk="ArrowLeft"><span>◀</span></button><button class="vkey vspec" data-nk="ArrowDown"><span>▼</span></button><button class="vkey vspec" data-nk="ArrowRight"><span>▶</span></button></div>
        </div>`;
      nav.querySelectorAll('[data-nk]').forEach(b => this.bindNavKey(b));
    },
    bindNavKey(b) {
      const k = b.dataset.nk;
      let repT = null, repI = null;
      b.addEventListener('pointerdown', e => {
        if (!cfg.enabled.kb || cfg.noinput.kb) return;
        b.classList.add('press'); this.sound(); this.send({ k, code: k });
        if (['Delete', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) repT = setTimeout(() => { repI = setInterval(() => this.send({ k, code: k }, true), cfg.kb.repeatMs || 45); }, 480);
        e.preventDefault();
      });
      const stop = () => { b.classList.remove('press'); clearTimeout(repT); clearInterval(repI); };
      b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop);
    },
    buildNum() {
      const num = this.root.querySelector('[data-a=num]');
      num.classList.add('vk-grid');
      let cell = 0;
      num.innerHTML = NUMP.flat().map(c2 => {
        const cs = c2.wide === 2 ? 'grid-column:span 2;' : '';
        const rs = c2.tall === 2 ? 'grid-row:span 2;' : '';
        return `<button class="vkey ${c2.tall === 2 ? 'vtall' : ''}" data-nm="${esc(c2.k)}" style="${cs}${rs}"><span>${esc(c2.l || (this.numlock || !c2.alt ? c2.k : c2.alt[1]))}</span></button>`;
      }).join('');
      num.querySelectorAll('[data-nm]').forEach(b => this.bindNumKey(b));
      this.refreshNumLabels();
    },
    bindNumKey(b) {
      const def = (() => { for (const r of NUMP) { const hit = r.find(x => x.k === b.dataset.nm); if (hit) return hit; } return { k: b.dataset.nm }; })();
      let repT = null, repI = null, holdTs = 0;
      const npCode = n2 => ({ divide: 'Divide', multiply: 'Multiply', subtract: 'Subtract', add: 'Add', decimal: 'Decimal' }[n2] || 'Numpad' + n2);
      b.addEventListener('pointerdown', e => {
        if (!cfg.enabled.kb || cfg.noinput.kb) return;
        b.classList.add('press'); this.sound();
        this.sendNumpad(def);
        if (/^[0-9]$/.test(def.k)) { holdTs = performance.now(); repT = setTimeout(() => { repI = setInterval(() => { if (performance.now() - holdTs > 15000) { stop(); return; } this.sendNumpad(def, true); }, cfg.kb.repeatMs || 45); }, 480); }
        e.preventDefault();
      });
      const stop = () => { b.classList.remove('press'); clearTimeout(repT); clearInterval(repI); repT = repI = null; };
      b.addEventListener('pointerup', stop);
      b.addEventListener('pointerleave', stop);
      this._np = this._np || new Set(); this._np.add(b);
    },
    sendNumpad(def, isRepeat) {
      // NumLock OFF → the keypad behaves as navigation (Windows behaviour)
      if (!this.numlock && def.alt && def.alt[0]) {
        this.send({ k: def.alt[0], code: def.alt[0] });
        return;
      }
      const k = def.k;
      if (k === 'NumLock') { this.numlock = !this.numlock; this.refreshNumLabels(); return; }
      if (k === 'Enter') { this.send({ k: 'Enter', spec: 'enter' }); return; }
      this.send({ k: k.length === 1 ? k : k, code: def.np ? npCode(def.np) : (k.length === 1 && /[0-9.]/.test(k) ? (k === '.' ? 'Decimal' : 'Numpad' + k) : k) });
    },
    refreshNumLabels() {
      this.root.querySelectorAll('[data-nm]').forEach(b => {
        const def = (() => { for (const r of NUMP) { const hit = r.find(x => x.k === b.dataset.nm); if (hit) return hit; } return null; })();
        if (!def) return;
        const lbl = this.numlock || !def.alt ? (def.l || def.k) : def.alt[1];
        b.querySelector('span').textContent = lbl;
        b.classList.toggle('vmod', def.k === 'NumLock');
        if (def.k === 'NumLock') b.classList.toggle('on', this.numlock);
      });
    },
    buildEmoji() {
      const em = this.root.querySelector('[data-a=emoji]');
      em.innerHTML = EMOJIS.map(e2 => `<button data-e="${e2}">${e2}</button>`).join('');
      em.querySelectorAll('[data-e]').forEach(b => b.addEventListener('click', () => { this.insertText(b.dataset.e); this.sound(); }));
    },
    helpModal() {
      Modal.open({ title: 'Keyboard help (F1)', wide: true, body: `
        <p style="font-size:12.5px;line-height:1.8">This is the CloudDesk virtual keyboard — a full PC layout. Every key acts on the focused app through the OS input system.</p>
        <p style="font-size:12.5px;line-height:1.8"><b>Shortcuts:</b> ⊞ opens Start · ⊞+E Explorer · ⊞+I Settings · ⊞+R Run… · ⊞+L Lock · ⊞+D show desktop · ⊞+M minimise all · ⊞+Shift+M restore · ⊞+Tab window switcher · ⊞+←/→ snap · Alt+F4 close window · Alt+Tab switch apps · Ctrl+Shift+Esc Task Manager · Ctrl+Shift+S Screenshot · F11 fullscreen · PrtSc screenshot · F5 refresh · Fn+number = function keys · NumLock toggles keypad between numbers and navigation.</p>
        <p style="font-size:11.5px;color:var(--text-3)">Browser note: synthetic events drive the simulated desktop; a few physical-browser behaviours (like native paste of rich data) may require your real keyboard.</p>`,
        buttons: [{ label: 'Got it' }] });
    },
    toggleEmoji() {
      this.emojiOpen = !this.emojiOpen;
      this.root.querySelector('[data-a=emoji]').style.display = this.emojiOpen ? 'flex' : 'none';
    },
    buildCfg() {
      const box = this.root.querySelector('[data-a=cfgbox]');
      box.innerHTML = `
        <div class="vm-cfg-in">
          <div class="row"><span>Layout</span><select data-k="layout" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px"><option value="full"${cfg.kb.layout === 'full' ? ' selected' : ''}>Full-size (all sections)</option><option value="tkl"${cfg.kb.layout === 'tkl' ? ' selected' : ''}>Tenkeyless (no keypad)</option><option value="compact"${cfg.kb.layout === 'compact' ? ' selected' : ''}>Compact (no fn row)</option></select></div>
          <div class="row"><span>Language / mapping</span><select data-k="lang" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px"><option value="qwerty"${cfg.kb.lang === 'qwerty' ? ' selected' : ''}>English QWERTY</option></select></div>
          <label class="check"><input type="checkbox" data-k="numpad" ${cfg.kb.numpad ? 'checked' : ''}> Numeric keypad</label>
          <label class="check"><input type="checkbox" data-k="navVisible" ${cfg.kb.navVisible ? 'checked' : ''}> Navigation cluster & arrows</label>
          <label class="check"><input type="checkbox" data-k="fnRow" ${cfg.kb.fnRow ? 'checked' : ''}> Function key row (full layout)</label>
          <label class="check"><input type="checkbox" data-k="sound" ${cfg.kb.sound ? 'checked' : ''}> Keypress sound</label>
          <label class="check"><input type="checkbox" data-k="anim" ${cfg.kb.anim ? 'checked' : ''}> Keypress animation</label>
          <div class="row"><span>Key size</span><input type="range" min="0.8" max="1.3" step="0.05" value="${cfg.kb.scale}" data-k="scale"></div>
          <div class="row"><span>Key spacing</span><input type="range" min="0.6" max="2" step="0.1" value="${cfg.kb.spacing}" data-k="spacing"></div>
          <div class="row"><span>Keyboard opacity</span><input type="range" min="0.5" max="1" step="0.05" value="${cfg.kb.opacity}" data-k="opacity"></div>
          <div class="row"><span>Repeat speed</span><input type="range" min="20" max="90" step="5" value="${cfg.kb.repeatMs}" data-k="repeatMs"></div>
        </div>`;
      box.querySelectorAll('[data-k]').forEach(r => {
        const evt = r.tagName === 'SELECT' || r.type === 'checkbox' ? 'change' : 'input';
        r.addEventListener(evt, () => {
          const k = r.dataset.k;
          if (r.type === 'checkbox') cfg.kb[k] = r.checked; else if (k === 'repeatMs') cfg.kb[k] = parseInt(r.value); else cfg.kb[k] = r.value;
          if (k === 'layout') this.renderKeys();
          if (k === 'numpad') this.root.querySelector('[data-a=num]').style.display = r.checked ? '' : 'none';
          if (k === 'navVisible') this.root.querySelector('[data-a=nav]').style.display = r.checked ? '' : 'none';
          if (['scale', 'spacing', 'opacity'].includes(k)) applyKbScale();
          save();
        });
      });
    },
    toggleCfg() {
      const box = this.root.querySelector('[data-a=cfgbox]');
      const show = box.style.display === 'none';
      box.style.display = show ? 'block' : 'none';
    },
    open() { this.state = 'open'; this.root.classList.add('open'); this.root.classList.remove('mini'); },
    minimize() { this.state = 'mini'; this.root.classList.remove('open'); this.root.classList.add('mini'); Icons.refresh(); },
    hide() { this.state = 'hidden'; this.root.classList.remove('open', 'mini'); Icons.refresh(); },
    toggle() {
      if (this.state === 'open') this.minimize();
      else { if (!cfg.enabled.kb) { Notify.toast('Virtual keyboard is off', 'Enable it in Settings → Peripherals.', 'keyboard'); return; } this.open(); }
    },
  };

  function applyKbScale() {
    if (!VK.root) return;
    document.documentElement.style.setProperty('--vkscale', cfg.kb.scale);
    document.documentElement.style.setProperty('--vkspacing', cfg.kb.spacing);
    VK.root.style.opacity = cfg.kb.opacity;
    const num = VK.root.querySelector('[data-a=num]');
    if (num) num.style.display = (cfg.kb.numpad && cfg.kb.layout !== 'tkl') ? '' : 'none';
    const nav = VK.root.querySelector('[data-a=nav]');
    if (nav) nav.style.display = cfg.kb.navVisible ? '' : 'none';
  }

  /* ---------------- Floating icons ---------------- */
  const MOUSE_SVG = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="6" y="2.5" width="12" height="19" rx="6"/><path d="M12 2.5v7"/></svg>`;
  const KB_SVG = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M6 13.5h.01M9.5 13.5h.01M13 13.5h.01M16.5 13.5h.01M7.5 15.5h9"/></svg>`;
  const Icons = {
    root: null,
    init() {
      this.root = el('div', 'virt-ui');
      this.root.id = 'vpx-icons';
      this.root.innerHTML = `
        <button class="vpx-btn" data-t="mouse" title="Virtual Mouse">${MOUSE_SVG}<span class="vpx-dot"></span></button>
        <button class="vpx-btn" data-t="kb" title="Virtual Keyboard">${KB_SVG}<span class="vpx-dot"></span></button>`;
      document.body.appendChild(this.root);
      this.refresh();
      this.bind();
    },
    refresh() {
      if (!this.root) return; // not initialised yet (VM/VK hide() during init)
      this.root.style.display = cfg.icons ? 'flex' : 'none';
      this.root.querySelectorAll('.vpx-btn').forEach(b => {
        const t = b.dataset.t;
        const mod = t === 'mouse' ? VM : VK;
        b.classList.toggle('open', mod.state === 'open');
        b.classList.toggle('mini', mod.state === 'mini');
        b.style.display = cfg.enabled[t] ? '' : 'none';
      });
    },
    bind() {
      let drag = null;
      this.root.querySelectorAll('.vpx-btn').forEach(b => {
        b.addEventListener('pointerdown', e => {
          const r = this.root.getBoundingClientRect();
          drag = { sy: e.clientY, oy: r.top, moved: false };
          try { b.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ } // keep drag alive outside the button
        });
        b.addEventListener('pointermove', e => {
          if (!drag) return;
          const dy = e.clientY - drag.sy;
          if (Math.abs(dy) > 6) {
            drag.moved = true;
            const ny = clamp(drag.oy + dy, 8, innerHeight - this.root.offsetHeight - 60);
            this.root.style.top = ny + 'px';
            this.root.style.bottom = 'auto';
          }
        });
        b.addEventListener('pointerup', e => {
          if (drag && drag.moved) {
            cfg.pos.iconsY = Math.round(parseFloat(this.root.style.top || getComputedStyle(this.root).top));
            save();
          } else if (drag) {
            const t = b.dataset.t;
            (t === 'mouse' ? VM : VK).toggle();
            this.refresh();
          }
          drag = null;
          try { b.releasePointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
        });
        b.addEventListener('pointerleave', () => { if (drag && !drag.moved) drag = null; });
      });
      // restore saved vertical position
      if (cfg.pos.iconsY != null) this.root.style.top = clamp(cfg.pos.iconsY, 8, innerHeight - 130) + 'px';
    },
  };

  /* ---------------- Fullscreen mode ---------------- */
  const FS = {
    init() {
      // dedicated tray button next to Quick settings
      const tray = document.querySelector('#tray-quick');
      if (tray && !document.querySelector('#tray-fs')) {
        const b = el('button', 'tray-btn');
        b.id = 'tray-fs';
        b.title = 'Fullscreen (browser chrome hidden — pure desktop)';
        b.innerHTML = ic('maximize', 15);
        b.addEventListener('click', e => { e.stopPropagation(); this.toggle(); });
        tray.before(b);
      }
      document.addEventListener('fullscreenchange', () => {
        const on = !!document.fullscreenElement;
        const btn = document.querySelector('#tray-fs');
        if (btn) { btn.innerHTML = ic(on ? 'minimize' : 'maximize', 15); btn.title = on ? 'Exit fullscreen' : 'Fullscreen (browser chrome hidden — pure desktop)'; }
        const tile = document.querySelector('#q-fs');
        if (tile) tile.classList.toggle('on', on);
        Notify.toast(on ? 'Fullscreen desktop' : 'Fullscreen exited', on ? 'The browser interface is hidden. Desktop shortcuts and right-click keep working; browser-only shortcuts (new tab, address bar) are handled by the browser itself.' : 'Back to the normal browser view.', on ? 'maximize' : 'minimize');
      });
    },
    async toggle() {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch (e) {
        const wk = document.documentElement.webkitRequestFullscreen;
        if (wk) wk.call(document.documentElement);
        else Notify.toast('Fullscreen unavailable', this._msg(), 'alert');
      }
    },
    _msg() { return 'This browser or the current embed refused fullscreen (requires user gesture + allow="fullscreen").'; },
  };

  /* ---------------- Taskbar hover previews (Windows 11 style) ---------------- */
  const Previews = {
    el: null, curBtn: null, showT: null, hideT: null,
    init() {
      this.el = el('div', 'glass virt-ui');
      this.el.id = 'tbprev';
      document.body.appendChild(this.el);
      const orig = Taskbar.render.bind(Taskbar);
      Taskbar.render = async (...a) => { await orig(...a); this.attach(); };
      document.addEventListener('pointerdown', e => { if (!e.target.closest('#tbprev,#tb-apps')) this.hideNow(); });
    },
    attach() {
      const host = document.querySelector('#tb-apps');
      if (!host) return;
      host.querySelectorAll('.tb-btn').forEach(b => {
        if (b._prevBound) return;
        b._prevBound = true;
        b.addEventListener('mouseenter', () => {
          clearTimeout(this.hideT);
          clearTimeout(this.showT);
          this.showT = setTimeout(() => this.show(b), 350);
        });
        b.addEventListener('mouseleave', () => {
          clearTimeout(this.showT);
          this.hideT = setTimeout(() => this.hideNow(), 220);
        });
        b.addEventListener('click', () => this.hideNow());
      });
    },
    show(btn) {
      const appId = this.appIdOf(btn);
      if (!appId) return;
      const list = (WinMan.allWins || State.win).filter(w => w.appId === appId);
      if (!list.length) return;
      const app = Apps.get(appId);
      const r = btn.getBoundingClientRect();
      this.el.innerHTML = `<div class="tbprev-in">` + list.map(w => `
        <div class="tbprev-card ${w === WinMan.active() && !w.minimized ? 'on' : ''}" data-w="${w.id}">
          <div class="tbprev-top" style="background:${app.color}"></div>
          <div class="tbprev-thumb">${ic(app.icon, 34)}</div>
          <div class="tbprev-t"><span class="tile" style="--tbg:${app.color};width:16px;height:16px;border-radius:4px">${ic(app.icon, 10)}</span><span>${esc(w.title)}</span></div>
          ${w.minimized ? '<span class="tbprev-min">minimised</span>' : ''}
          <button class="tbprev-x" data-x="${w.id}" title="Close">${ic('x', 10)}</button>
        </div>`).join('') + '</div>';
      this.el.style.left = clamp(Math.round(r.left + r.width / 2 - this._w() / 2), 8, innerWidth - this._w() - 8) + 'px';
      this.el.style.top = Math.round(innerHeight - 56 - this._h(list.length)) + 'px';
      this.el.classList.add('show');
      this.el.querySelectorAll('.tbprev-card').forEach(c => {
        c.addEventListener('click', e => {
          if (e.target.closest('[data-x]')) return;
          const w = (WinMan.allWins || State.win).find(x => x.id === c.dataset.w);
          if (w) { WinMan.restore(w); WinMan.focus(w); }
          this.hideNow();
        });
        c.addEventListener('mouseenter', () => c.classList.add('hov'));
        c.addEventListener('mouseleave', () => c.classList.remove('hov'));
      });
      this.el.querySelectorAll('[data-x]').forEach(x => x.addEventListener('click', e => {
        e.stopPropagation();
        const w = (WinMan.allWins || State.win).find(z => z.id === x.dataset.x);
        if (w) WinMan.close(w);
        this.hideNow(); Taskbar.render();
      }));
      this.curBtn = btn;
    },
    appIdOf(btn) {
      // the taskbar buttons don't carry the app id; match by tooltip
      const name = btn.title;
      return (Apps.list().find(a => a.name === name) || {}).id;
    },
    _w() { return Math.max(180, Math.min(560, (this.el.children[0] ? this.el.children[0].children.length : 1) * 190 + 20)); },
    _h(n) { return 168; },
    hideNow() { this.el.classList.remove('show'); this.curBtn = null; },
  };

  /* ---------------- Global OS shortcut manager (Windows shortcut set) ----------------
     Handles OS-level combinations; app-level shortcuts (Ctrl+S in editors etc.)
     are NOT swallowed — apps get the event first via bubbling, and this manager
     only acts on keys nothing handled (or on combinations that must stay OS-level). */
  const Shell2 = {
    runDlg() {
      Modal.open({ title: 'Run', body: `
        <p style="font-size:12.5px;margin-bottom:6px">Type an app name (e.g. <b>notepad</b>, <b>calc</b>, <b>explorer</b>) or a URL to open.</p>
        <input class="input" id="run-in" placeholder="app name or https://…" autocomplete="off">`,
        buttons: [
          { label: 'Cancel' },
          { label: 'OK', primary: true, onClick: close => {
            const v = ($('#run-in').value || '').trim();
            if (!v) return;
            close();
            const app = Apps.list().find(a2 => a2.id === v.toLowerCase() || a2.name.toLowerCase() === v.toLowerCase() || (a2.name.toLowerCase().includes(v.toLowerCase()) && v.length > 2));
            if (app && !app.pending) { Apps.open(app.id); return; }
            const url = /^https?:\/\//i.test(v) ? v : (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) ? 'https://' + v : null);
            if (url) { window.open(url, '_blank', 'noopener'); Notify.toast('Run', 'Opened ' + url + ' in a new browser tab (external site).', 'globe'); return; }
            Notify.toast('Run', 'No app or site matched “' + esc(v) + '”.', 'alert');
          } },
        ] });
      setTimeout(() => { const i = $('#run-in'); if (i) i.focus(); }, 60);
    },
    clipHistory() {
      const items = this._clip || [];
      Modal.open({ title: 'Clipboard history (⊞+V)', body: `
        ${items.length ? items.map((t, i2) => `<div class="clip-row" data-i="${i2}" style="padding:8px 10px;border:1px solid var(--stroke);border-radius:8px;margin-bottom:6px;cursor:pointer;font-size:12.5px;max-height:64px;overflow:hidden;white-space:pre-wrap">${esc(String(t).slice(0, 220))}</div>`).join('') : '<p style="font-size:12.5px">No copied text yet. Copy something with Ctrl+C and it will appear here (last 10 entries, stored per user).</p>'}
        <p style="font-size:11px;color:var(--text-3);margin-top:8px">Click an entry to paste it into the focused app.</p>`,
        buttons: [{ label: 'Close' }] });
      document.querySelectorAll('.clip-row').forEach(r => r.addEventListener('click', () => {
        const t = this._clip[parseInt(r.dataset.i)];
        Modal.closeAll ? Modal.closeAll() : null;
        if (t && PERIPH.VK.insertText(t)) Notify.toast('Pasted', 'Inserted from clipboard history.', 'clipboard');
        else Notify.toast('Paste', 'Focus a text field first, then paste from history.', 'alert');
      }));
    },
    async recordCopy(text) {
      if (!text || !String(text).trim()) return;
      this._clip = this._clip || [];
      if (this._clip[0] === text) return;
      this._clip.unshift(String(text));
      this._clip = this._clip.slice(0, 10);
      try { await KV.set('clipHistory', this._clip); } catch (e) { /* offline */ }
    },
    async restoreClip() { try { this._clip = await KV.get('clipHistory', []); } catch (e) { this._clip = []; } },
  };

  function initShortcuts() {
    document.addEventListener('keydown', e => {
      if (!State.user) return;
      const mod = e.ctrlKey || e.metaKey;
      const win = e.metaKey || (e.getModifierState && e.getModifierState('OS'));
      const act = WinMan.active();
      /* ---- OS-only combinations (never swallowed by apps) ---- */
      if (e.ctrlKey && e.shiftKey && (e.key === 'Escape' || e.code === 'Escape')) { e.preventDefault(); Apps.open('sysmon'); return; }            // Ctrl+Shift+Esc
      if (mod && e.altKey && (e.key === 'Delete' || e.code === 'Delete')) { e.preventDefault(); Auth.lock(); return; }                            // Ctrl+Alt+Del
      if (e.altKey && e.shiftKey && (e.key === 'Delete' || e.code === 'Delete')) { e.preventDefault(); Apps.open('sysmon'); return; }             // Alt+Shift+Del
      if (e.altKey && e.key === 'F4') { e.preventDefault(); if (act) WinMan.close(act); return; }                                                 // Alt+F4
      if (win && e.key === 'Tab') { e.preventDefault(); WinMan.cycle(1); return; }                                                                // Win+Tab
      if (win && ['e', 'E'].includes(e.key)) { e.preventDefault(); Apps.open('explorer'); return; }                                               // Win+E
      if (win && ['i', 'I'].includes(e.key)) { e.preventDefault(); Apps.open('settings'); return; }                                               // Win+I
      if (win && ['r', 'R'].includes(e.key)) { e.preventDefault(); Shell2.runDlg(); return; }                                                     // Win+R
      if (win && ['l', 'L'].includes(e.key)) { e.preventDefault(); Auth.lock(); return; }                                                         // Win+L
      if (win && ['s', 'S'].includes(e.key)) { e.preventDefault(); StartMenu.toggle(true); return; }                                              // Win+S
      if (win && ['v', 'V'].includes(e.key)) { e.preventDefault(); Shell2.clipHistory(); return; }                                                // Win+V
      if (win && ['d', 'D'].includes(e.key)) { e.preventDefault(); $('#show-desk').click(); return; }                                             // Win+D
      if (win && ['m', 'M'].includes(e.key) && e.shiftKey) { e.preventDefault(); for (const w2 of [...WinMan.wins]) { WinMan.restore(w2); } return; } // Win+Shift+M
      if (win && ['m', 'M'].includes(e.key)) { e.preventDefault(); for (const w2 of [...WinMan.wins]) WinMan.minimize(w2); return; }              // Win+M
      if (win && e.key === 'ArrowLeft') { e.preventDefault(); if (act) WinMan.snapWindow(act, { z: 'left', rect: snapRect('left') }); return; }   // Win+←
      if (win && e.key === 'ArrowRight') { e.preventDefault(); if (act) WinMan.snapWindow(act, { z: 'right', rect: snapRect('right') }); return; }
      if (win && e.key === 'ArrowUp') { e.preventDefault(); if (act && !act.maximized) WinMan.toggleMax(act); return; }                           // Win+↑
      if (win && e.key === 'ArrowDown') { e.preventDefault(); if (act) { if (act.maximized) WinMan.toggleMax(act); else WinMan.minimize(act); } return; } // Win+↓
      const typing = e.target && e.target.closest && e.target.closest('input,textarea,[contenteditable]');
      if (e.ctrlKey && e.shiftKey && ['S', 's'].includes(e.key) && !typing) { e.preventDefault(); Apps.open('snip'); return; } // Ctrl+Shift+S → Screenshot
      if (mod && e.altKey && e.key === 'Tab') { e.preventDefault(); WinMan.cycle(e.shiftKey ? -1 : 1); return; }                                  // Alt(+Shift)+Tab
      if (e.altKey && e.key === 'Enter') { e.preventDefault(); FS.toggle(); return; }                                                             // Alt+Enter → fullscreen
      if (mod && e.key === 'w' && !typing) { e.preventDefault(); if (act) WinMan.close(act); return; } // Ctrl+W
      if (mod && e.key === 'Tab') { e.preventDefault(); e.shiftKey ? cycleExplorerTab(-1) : cycleExplorerTab(1); return; }                        // Ctrl(+Shift)+Tab
      if (mod && ['Home', 'End'].includes(e.key) && e.target.closest('input,textarea')) {                                                          // Ctrl+Home/End in fields
        const f = e.target.closest('input,textarea');
        try { const p2 = e.key === 'Home' ? 0 : (f.value || '').length; f.setSelectionRange(p2, p2); } catch (e2) { /* type=number */ }
        return;
      }
      if (mod && (e.key === 'Backspace' || e.key === 'Delete') && e.target.closest('input,textarea')) {                                            // word deletion
        const f = e.target.closest('input,textarea');
        try {
          let s2 = f.selectionStart, eP = f.selectionEnd;
          if (s2 === eP) {
            const v = f.value || '';
            if (e.key === 'Backspace') { let i2 = s2; while (i2 > 0 && /\s/.test(v[i2 - 1])) i2--; while (i2 > 0 && !/\s/.test(v[i2 - 1])) i2--; f.value = v.slice(0, i2) + v.slice(eP); f.setSelectionRange(i2, i2); }
            else { let i2 = eP; while (i2 < v.length && /\s/.test(v[i2])) i2++; while (i2 < v.length && !/\s/.test(v[i2])) i2++; f.value = v.slice(0, s2) + v.slice(i2); f.setSelectionRange(s2, s2); }
            f.dispatchEvent(new Event('input', { bubbles: true }));
          } else if (e.key === 'Delete') { f.value = v2slice(f, s2, eP); }
        } catch (e2) { /* type=number */ }
        e.preventDefault();
        return;
      }
    });
    // clipboard history capture (Ctrl+C / Ctrl+X of plain text)
    document.addEventListener('copy', e => { try { const t = document.getSelection().toString(); if (t) Shell2.recordCopy(t); } catch (e2) { /* ignore */ } });
    document.addEventListener('cut', e => { try { const t = document.getSelection().toString(); if (t) Shell2.recordCopy(t); } catch (e2) { /* ignore */ } });
  }
  function snapRect(side) {
    const TBH = 56;
    return side === 'left' ? { x: 0, y: 0, w: Math.round((innerWidth - 8) / 2), h: innerHeight - TBH } : { x: Math.round((innerWidth + 8) / 2), y: 0, w: Math.round((innerWidth - 8) / 2), h: innerHeight - TBH };
  }
  function cycleExplorerTab(dir) {
    const ex = WinMan.allWins.find(w2 => w2.appId === 'explorer' && !w2.minimized);
    if (ex && ex._tabs && ex._tabs.length > 1) { ex._tabIdx = ((ex._tabIdx ?? 0) + dir + ex._tabs.length) % ex._tabs.length; if (ex.onTabSwitch) ex.onTabSwitch(); }
    else Notify.toast('Tabs', 'No browser-style tabs are open — Ctrl+Tab applies to File Explorer tabs.', 'list');
  }
  function v2slice(f, s2, eP) { return (f.value || '').slice(0, s2) + (f.value || '').slice(eP); }

  /* ---------------- Settings → Peripherals page ---------------- */
  const SettingsPage = {
    id: 'peripherals',
    render(pageEl) {
      const s = cfg;
      pageEl.innerHTML = `
        <h2>Virtual mouse & keyboard</h2><p class="desc">Floating Windows-11-style peripherals that drive the whole desktop — windows, apps, menus and text fields. Preferences sync with your account.</p>
        <div class="st-card"><h3>General</h3>
          <label class="check" style="padding:6px 0"><input type="checkbox" data-c="icons" ${s.icons ? 'checked' : ''}> Show floating icons on the desktop edge</label>
          <label class="check" style="padding:6px 0"><input type="checkbox" data-c="en-mouse" ${s.enabled.mouse ? 'checked' : ''}> Virtual mouse enabled</label>
          <label class="check" style="padding:6px 0"><input type="checkbox" data-c="en-kb" ${s.enabled.kb ? 'checked' : ''}> Virtual keyboard enabled</label>
          <label class="check" style="padding:6px 0"><input type="checkbox" data-c="auto" ${s.autoShow ? 'checked' : ''}> Open panels automatically at sign-in</label>
          <div style="display:flex;gap:8px;margin-top:10px">
            <button class="btn sm" data-a="open-mouse">${MOUSE_SVG.replace('width="19" height="19"', 'width="13" height="13"')} Open mouse</button>
            <button class="btn sm" data-a="open-kb">${KB_SVG.replace('width="19" height="19"', 'width="13" height="13"')} Open keyboard</button>
            <button class="btn sm" data-a="reset">Reset to defaults</button>
          </div>
        </div>
        <div class="st-card"><h3>Mouse — pointer & gestures</h3>
          <div class="st-row"><span class="lab">Pointer speed</span><input type="range" min="0.3" max="3" step="0.1" value="${s.mouse.sens}" data-c="sens" style="width:180px"></div>
          <div class="st-row"><span class="lab">Acceleration</span><input type="range" min="0" max="2" step="0.25" value="${s.mouse.accel}" data-c="accel" style="width:180px"></div>
          <div class="st-row"><span class="lab">Scroll speed</span><input type="range" min="0.3" max="4" step="0.1" value="${s.mouse.scroll}" data-c="scroll" style="width:180px"></div>
          <div class="st-row"><span class="lab">Double-click interval</span><input type="range" min="200" max="700" step="50" value="${s.mouse.dblMs}" data-c="dblMs" style="width:180px"></div>
          <label class="check" style="padding:5px 0"><input type="checkbox" data-c="invert" ${s.mouse.invert ? 'checked' : ''}> Invert scroll direction</label>
          <label class="check" style="padding:5px 0"><input type="checkbox" data-c="tapClick" ${s.mouse.tapClick ? 'checked' : ''}> Tap to click</label>
          <label class="check" style="padding:5px 0"><input type="checkbox" data-c="g-twofinger" ${s.mouse.gestures.twofinger ? 'checked' : ''}> Two-finger scroll & right-click</label>
          <label class="check" style="padding:5px 0"><input type="checkbox" data-c="g-longpress" ${s.mouse.gestures.longpress ? 'checked' : ''}> Long-press = right click</label>
          <label class="check" style="padding:5px 0"><input type="checkbox" data-c="g-three" ${s.mouse.gestures.three ? 'checked' : ''}> Three-finger swipe (switch / minimise windows)</label>
        </div>
        <div class="st-card"><h3>Keyboard</h3>
          <div class="st-row"><span class="lab">Key size</span><input type="range" min="0.8" max="1.3" step="0.05" value="${s.kb.scale}" data-c="scale" style="width:180px"></div>
          <div class="st-row"><span class="lab">Layout</span><select data-c="layout" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px"><option value="full"${s.kb.layout === 'full' ? ' selected' : ''}>Full (function row)</option><option value="compact"${s.kb.layout === 'compact' ? ' selected' : ''}>Compact</option></select></div>
          <label class="check" style="padding:5px 0"><input type="checkbox" data-c="numpad" ${s.kb.numpad ? 'checked' : ''}> Numeric keypad & navigation cluster</label>
          <label class="check" style="padding:5px 0"><input type="checkbox" data-c="sound" ${s.kb.sound ? 'checked' : ''}> Keypress sound</label>
          <label class="check" style="padding:5px 0"><input type="checkbox" data-c="anim" ${s.kb.anim ? 'checked' : ''}> Keypress animation</label>
        </div>
        <div class="st-card"><h3>Locks & input</h3>
          <div class="st-row"><span class="lab">Mouse panel</span><span>${s.locked.mouse ? 'Position locked' : 'Position free'} · ${s.noinput.mouse ? 'input disabled' : 'input active'}</span></div>
          <div class="st-row"><span class="lab">Keyboard panel</span><span>${s.locked.kb ? 'Position locked' : 'Position free'} · ${s.noinput.kb ? 'input disabled' : 'input active'}</span></div>
          <p style="font-size:11.5px;color:var(--text-3)">Position locks and "Disable input" also live in each panel's header. Physical input is never affected.</p>
        </div>
        <div class="st-card"><h3>Fullscreen desktop</h3>
          <div class="st-row"><span class="lab">Browser chrome</span><span>${document.fullscreenElement ? 'hidden — pure desktop' : 'visible'}</span></div>
          <button class="btn sm primary" data-a="fs">${ic(document.fullscreenElement ? 'minimize' : 'maximize', 13)} ${document.fullscreenElement ? 'Exit fullscreen' : 'Enter fullscreen'}</button>
          <p style="font-size:11.5px;color:var(--text-3);margin-top:8px">Fullscreen hides tabs and the address bar. OS shortcuts like Alt+Shift+Del (Task Manager), Win+E, Win+D, Win+Tab and Ctrl+Alt+Del → lock screen keep working; browser-only shortcuts remain with the browser.</p>
        </div>`;
      const upd = () => save();
      pageEl.querySelectorAll('input[type=checkbox][data-c]').forEach(c => c.addEventListener('change', () => {
        const k = c.dataset.c;
        if (k === 'icons') { s.icons = c.checked; Icons.refresh(); }
        if (k === 'en-mouse') { s.enabled.mouse = c.checked; if (!c.checked) VM.hide(); Icons.refresh(); }
        if (k === 'en-kb') { s.enabled.kb = c.checked; if (!c.checked) VK.hide(); Icons.refresh(); }
        if (k === 'auto') s.autoShow = c.checked;
        if (k === 'invert') s.mouse.invert = c.checked;
        if (k === 'tapClick') s.mouse.tapClick = c.checked;
        if (k === 'g-twofinger') s.mouse.gestures.twofinger = c.checked;
        if (k === 'g-longpress') s.mouse.gestures.longpress = c.checked;
        if (k === 'g-three') s.mouse.gestures.three = c.checked;
        if (k === 'numpad') { s.kb.numpad = c.checked; const n = VK.root && VK.root.querySelector('[data-a=num]'); if (n) n.style.display = c.checked ? '' : 'none'; }
        if (k === 'sound') s.kb.sound = c.checked;
        if (k === 'anim') s.kb.anim = c.checked;
        upd();
      }));
      pageEl.querySelectorAll('input[type=range][data-c]').forEach(r => r.addEventListener('input', () => {
        const k = r.dataset.c;
        if (k === 'sens') s.mouse.sens = parseFloat(r.value);
        if (k === 'accel') s.mouse.accel = parseFloat(r.value);
        if (k === 'scroll') s.mouse.scroll = parseFloat(r.value);
        if (k === 'dblMs') s.mouse.dblMs = parseInt(r.value);
        if (k === 'scale') { s.kb.scale = parseFloat(r.value); applyKbScale(); }
        upd();
      }));
      const sel = pageEl.querySelector('[data-c=layout]');
      if (sel) sel.addEventListener('change', () => { s.kb.layout = sel.value; VK.renderKeys(); upd(); });
      pageEl.querySelector('[data-a=open-mouse]').addEventListener('click', () => { VM.open(); Icons.refresh(); });
      pageEl.querySelector('[data-a=open-kb]').addEventListener('click', () => { VK.open(); Icons.refresh(); });
      pageEl.querySelector('[data-a=reset]').addEventListener('click', async () => {
        if (!(await Modal.confirm('Reset peripherals', 'Reset all virtual mouse and keyboard settings to defaults?', true))) return;
        cfg = JSON.parse(JSON.stringify(DEF)); save(); Icons.refresh();
        if (VM.root) { VM.root.remove(); VM.state = 'hidden'; VM.init(); }
        if (VK.root) { VK.root.remove(); VK.state = 'hidden'; VK.init(); }
        SettingsPage.render(pageEl);
        Notify.toast('Reset done', 'Peripheral settings are back to defaults.', 'refresh');
      });
      pageEl.querySelector('[data-a=fs]').addEventListener('click', () => FS.toggle());
    },
  };

  /* ---------------- init ---------------- */
  async function init() {
    await load();
    VP.init();
    VM.init(); VM.hide();
    VK.init(); VK.hide();
    Icons.init();
    FS.init();
    Previews.init();
    initShortcuts();
    Shell2.restoreClip();
    if (cfg.autoShow) {
      if (cfg.enabled.mouse) VM.open();
      if (cfg.enabled.kb) VK.open();
    }
    Icons.refresh();
    console.log('[WebOS] virtual peripherals ready');
  }
  return { init, VP, VM, VK, Icons, FS, Previews, SettingsPage, cfg: () => cfg };
})();
