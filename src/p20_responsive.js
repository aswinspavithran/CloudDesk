/* ==================================================================
   CloudDesk v3.4 — Responsive layout system
   Device/orientation detection → three layout modes (desktop / tablet /
   mobile-portrait) · orientation selection screen for phone portrait ·
   safe-area + dynamic-viewport support · Display settings page ·
   window relayout on rotation. No full-desktop scaling transforms.
   ================================================================== */

const Responsive = {
  mode: 'desktop',        // effective mode: desktop | tablet | mobile
  pref: 'auto',           // user preference (Display settings)
  orient: 'landscape',
  _orientAsked: false,

  isTouch() { return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window; },
  aspect() { return Math.round((innerWidth / Math.max(1, innerHeight)) * 100) / 100; },

  /* detection — width + touch + orientation, never user-agent */
  detect() {
    const w = innerWidth, h = innerHeight;
    this.orient = w >= h ? 'landscape' : 'portrait';
    const touch = this.isTouch();
    let m;
    if (w < 520) m = 'mobile';                 // phones portrait & small landscape phones
    else if (w < 1000 && touch) m = 'tablet';  // tablets / touch laptops small
    else m = 'desktop';
    // a manual preference may only widen the experience, never make a small screen unusable
    if (this.pref !== 'auto') {
      if (this.pref === 'desktop' && w >= 768) m = 'desktop';
      else if (this.pref === 'tablet' && w >= 520) m = 'tablet';
      else if (this.pref === 'mobile') m = w < 768 ? 'mobile' : m; // desktop-width screens keep their mode
    }
    this.mode = m;
    return m;
  },

  apply() {
    const m = this.detect();
    const b = document.body;
    b.dataset.mode = m;
    b.dataset.orient = this.orient;
    const ar = this.aspect();
    b.dataset.ar = ar < 0.6 ? 'tall' : ar < 1 ? 'portraitish' : ar <= 1.25 ? 'square' : ar <= 1.9 ? 'wide' : 'ultrawide';
    document.documentElement.style.setProperty('--sat', 'env(safe-area-inset-top, 0px)');
    document.documentElement.style.setProperty('--sab', 'env(safe-area-inset-bottom, 0px)');
    document.documentElement.style.setProperty('--sal', 'env(safe-area-inset-left, 0px)');
    document.documentElement.style.setProperty('--sar', 'env(safe-area-inset-right, 0px)');
    // avoid horizontal desktop overflow everywhere (spec §5)
    b.classList.toggle('no-hscroll', true);
    // relayout windows so nothing sits outside the viewport after rotation/resize
    WinMan.relayoutAll();
    document.dispatchEvent(new CustomEvent('cd-mode-changed', { detail: { mode: m, orient: this.orient } }));
  },

  async loadPref() { try { this.pref = (await KV.get('displayPref', 'auto')) || 'auto'; } catch (e) { this.pref = 'auto'; } },
  async setPref(p2) { this.pref = p2; try { await KV.set('displayPref', p2); } catch (e) { /* private mode */ } this.apply(); },

  /* ---------- orientation selection screen (mobile portrait, once per session) ---------- */
  maybeOrientationScreen() {
    if (this._orientAsked) return;
    let seen = false;
    try { seen = sessionStorage.getItem('cd:orientChoice') === '1'; } catch (e) { /* private mode */ }
    if (seen) return;
    if (this.mode !== 'mobile' || this.orient !== 'portrait') return;
    this._orientAsked = true;
    let host = document.querySelector('#orient');
    if (!host) {
      host = document.createElement('div');
      host.id = 'orient';
      document.body.appendChild(host);
    }
    host.innerHTML = `
      <div class="or-card">
        <div class="or-phone"><i></i></div>
        <h2>Welcome to Cloud Desk</h2>
        <p>For the best Windows desktop experience, we recommend landscape mode.</p>
        <div class="or-opts">
          <button class="btn primary" data-a="rotate">${ic('refresh', 15)} Rotate device</button>
          <button class="btn" data-a="continue">Continue in portrait</button>
        </div>
        <p class="or-note" data-a="note">Rotating gives you the full desktop with floating windows, taskbar and snap layouts. CloudDesk will try to hold landscape for you where the device allows it.</p>
      </div>`;
    host.classList.add('show');
    host.querySelectorAll('[data-a]').forEach(b2 => b2.addEventListener('click', async () => {
      try { sessionStorage.setItem('cd:orientChoice', '1'); } catch (e) { /* ignore */ }
      if (b2.dataset.a === 'rotate') {
        let locked = false;
        try {
          if (screen.orientation && screen.orientation.lock) {
            await screen.orientation.lock('landscape');
            locked = true;
          }
        } catch (e2) { /* denied or requires fullscreen — show the manual hint, never block */ }
        if (!locked) {
          const note = host.querySelector('[data-a=note]');
          if (note) note.innerHTML = '<b>Rotation lock is unavailable here</b> — simply turn your phone sideways (auto-rotate on) and CloudDesk adapts instantly. You can also continue in portrait below.';
          return; // stay on the selection screen with the instruction shown
        }
      }
      host.classList.remove('show');
      this.apply();
    }));
    // auto-dismiss if the user rotates while the screen is up
    const onChange = () => { if (innerWidth > innerHeight) { host.classList.remove('show'); this.apply(); } };
    matchMedia('(orientation: landscape)').addEventListener('change', onChange, { once: true });
  },

  /* ---------- Display & layout settings page ---------- */
  async renderDisplayPage(pageEl, render, ic2) {
    const s = await (async () => { try { return (await KV.get('displaySettings', {})) || {}; } catch (e) { return {}; } })();
    const density = s.density || 'comfortable';
    const touchCtl = s.touchControls !== false;
    pageEl.innerHTML = `
      <h2>Display &amp; layout</h2><p class="desc">CloudDesk adapts automatically to your device. Manual choices below always keep small screens usable — mobile layout is forced on phones regardless.</p>
      <div class="st-card"><h3>${ic2('monitor', 14)} Layout mode</h3>
        <div class="st-row"><span class="lab">Mode</span>
          <select data-a="mode" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px">
            <option value="auto"${Responsive.pref === 'auto' ? ' selected' : ''}>Automatic (recommended)</option>
            <option value="desktop"${Responsive.pref === 'desktop' ? ' selected' : ''}>Desktop mode</option>
            <option value="tablet"${Responsive.pref === 'tablet' ? ' selected' : ''}>Tablet mode</option>
            <option value="mobile"${Responsive.pref === 'mobile' ? ' selected' : ''}>Mobile mode</option>
          </select></div>
        <div class="st-row"><span class="lab">Detected now</span><b>${esc(Responsive.mode)} · ${esc(Responsive.orient)} · ${innerWidth}×${innerHeight} (${Responsive.aspect()}:1 ${esc(document.body.dataset.ar || '')})</b></div>
        <div class="st-row"><span class="lab">Touchscreen</span><b>${Responsive.isTouch() ? 'Yes' : 'No'}</b></div>
        <div style="display:flex;gap:8px;margin-top:8px"><button class="btn sm" data-a="rec">${ic2('refresh', 13)} Restore recommended layout</button></div>
      </div>
      <div class="st-card"><h3>${ic2('grid', 14)} Interface density</h3>
        <div class="st-row"><span class="lab">Density</span>
          <select data-a="density" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px">
            <option value="comfortable"${density === 'comfortable' ? ' selected' : ''}>Comfortable</option>
            <option value="compact"${density === 'compact' ? ' selected' : ''}>Compact</option>
          </select></div>
        <label class="check"><input type="checkbox" data-a="touch" ${touchCtl ? 'checked' : ''}> Touch-friendly controls (larger hit targets)</label>
      </div>
      <div class="st-card"><h3>${ic2('globe', 14)} Floating keyboard &amp; mouse</h3>
        <p style="font-size:12px;color:var(--text-2);line-height:1.7">On phones and tablets these are hidden by default — the native touch screen and keyboard cover everyday use. Open them anytime from the floating control cluster (bottom-left).</p>
        <div style="display:flex;gap:8px;margin-top:6px">
          <button class="btn sm" data-a="kb">${ic2('grid', 13)} Toggle keyboard</button>
          <button class="btn sm" data-a="mouse">${ic2('arrow', 13)} Toggle mouse</button>
        </div>
      </div>`;
    pageEl.querySelectorAll('[data-a]').forEach(elm => {
      if (elm.tagName === 'SELECT') elm.addEventListener('change', async () => {
        if (elm.dataset.a === 'mode') { await Responsive.setPref(elm.value); Notify.toast('Layout', 'Layout mode updated — windows were re-fitted to the viewport.', 'check'); }
        if (elm.dataset.a === 'density') { await KV.set('displaySettings', Object.assign({}, s, { density: elm.value })); document.body.classList.toggle('density-compact', elm.value === 'compact'); }
        render();
      });
      if (elm.type === 'checkbox') elm.addEventListener('change', async () => { await KV.set('displaySettings', Object.assign({}, s, { touchControls: elm.checked })); document.body.classList.toggle('touch-ctl', elm.checked); });
    });
    const rec = pageEl.querySelector('[data-a=rec]');
    if (rec) rec.addEventListener('click', async () => { await Responsive.setPref('auto'); await KV.set('displaySettings', { density: 'comfortable', touchControls: true }); document.body.classList.remove('density-compact'); document.body.classList.add('touch-ctl'); Notify.toast('Done', 'Recommended layout restored.', 'check'); render(); });
    pageEl.querySelector('[data-a=kb]').addEventListener('click', () => { PERIPH.VK.toggle(); });
    pageEl.querySelector('[data-a=mouse]').addEventListener('click', () => { PERIPH.VM.toggle(); });
  },

  /* ---------- floating control cluster for touch modes ---------- */
  initFab() {
    if (document.querySelector('#resp-fab')) return;
    const fab = document.createElement('div');
    fab.id = 'resp-fab';
    fab.innerHTML = `
      <button data-a="kb" title="Virtual keyboard">${ic('grid', 17)}</button>
      <button data-a="mouse" title="Virtual mouse">${ic('arrow', 17)}</button>`;
    document.body.appendChild(fab);
    fab.querySelectorAll('button').forEach(b2 => b2.addEventListener('click', () => {
      if (b2.dataset.a === 'kb') PERIPH.VK.toggle();
      else PERIPH.VM.toggle();
    }));
    const sync = () => { const touch = Responsive.isTouch() && Responsive.mode !== 'desktop'; fab.style.display = touch ? 'flex' : 'none'; };
    document.addEventListener('cd-mode-changed', sync);
    sync();
    try { if (!localStorage.getItem('cd:periphAutoHint')) { localStorage.setItem('cd:periphAutoHint', '1'); } } catch (e) { /* ignore */ }
    // mobile: floating panels start hidden (native touch first) and stay inside safe bounds
    if (this.isTouch() && this.mode !== 'desktop') { try { PERIPH.cfg().enabled.kb = false; } catch (e) { /* cfg not ready */ } }
  },
};

/* init */
(function () {
  const start = async () => {
    await Responsive.loadPref();
    Responsive.apply();
    Responsive.initFab();
    Responsive.maybeOrientationScreen();
    let rt = null;
    addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { Responsive.apply(); Responsive.maybeOrientationScreen(); }, 180); }, { passive: true });
    if (screen.orientation) { try { screen.orientation.addEventListener('change', () => setTimeout(() => Responsive.apply(), 250)); } catch (e) { /* older engines */ } }
    document.addEventListener('fullscreenchange', () => setTimeout(() => Responsive.apply(), 250));
  };
  if (document.readyState !== 'loading') start();
  else document.addEventListener('DOMContentLoaded', start);
})();
