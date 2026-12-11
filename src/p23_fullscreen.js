/* ==================================================================
   CloudDesk v3.5 — Immersive Full-Screen Mode
   Real Fullscreen API on the desktop root · Start-menu + Quick-settings
   toggle · fullscreenchange state management · one-time notifications ·
   layout recalculation · denied-permission handling. Browser tabs/address
   bar are controlled by Chrome itself — CloudDesk never fakes that.
   ================================================================== */

const Full = {
  async enter() {
    const root = document.querySelector('#desktop') || document.documentElement;
    try {
      if (document.fullscreenElement) return true;
      await (root.requestFullscreen ? root.requestFullscreen({ navigationUI: 'hide' }) : root.webkitRequestFullscreen && root.webkitRequestFullscreen());
      return true;
    } catch (e) {
      Notify.toast('Full Screen unavailable', 'The browser blocked fullscreen. It must be started by a click — try again from the button.', 'alert');
      return false;
    }
  },
  async exit() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); } catch (e) { /* already out */ }
  },
  toggle() { document.fullscreenElement ? this.exit() : this.enter(); },
  active() { return !!document.fullscreenElement; },
  init() {
    document.addEventListener('fullscreenchange', () => {
      const on = this.active();
      document.body.classList.toggle('is-fullscreen', on);
      setTimeout(() => WinMan.relayoutAll(), 120);
      const btn = document.querySelector('#qs-full');
      if (btn) {
        btn.querySelector('span').textContent = on ? 'Exit Full Screen' : 'Full Screen';
        btn.title = on ? 'Exit Full Screen' : 'Enter Full Screen';
      }
      const sm = document.querySelector('#st-full');
      if (sm) sm.querySelector('span:last-child').textContent = on ? 'Exit Full Screen' : 'Full Screen';
      if (on) Notify.toast('Cloud Desk Full Screen Activated', 'Press the Start-menu option again (or Esc) to return to browser mode.', 'expand');
      else Notify.toast('Returned to Browser Mode', 'Browser tabs and address bar are restored.', 'globe');
    });
    // Esc exits fullscreen natively; keep CloudDesk menus consistent
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !this.active()) { StartMenu.close(); Quick.close(); [...document.querySelectorAll('.ctx')].forEach(c => c.remove()); }
    });
  },
};

/* menu entries — injected into Start menu power cluster and Quick settings */
function initFullMenus() {
  document.addEventListener('cd-desktop-ready', () => {
    // Start menu: a dedicated Full Screen row under the user row
    const stUser = document.querySelector('#st-user');
    if (stUser && !document.querySelector('#st-full')) {
      const b = el('div', 'st-fullrow');
      b.id = 'st-full';
      b.innerHTML = `${ic('expand', 14)}<span>Full Screen</span>`;
      b.addEventListener('click', () => { StartMenu.close(); Full.toggle(); });
      stUser.parentNode.insertBefore(b, stUser);
    }
    // Quick settings tile
    const quick = document.querySelector('#quick');
    if (quick) {
      quick.addEventListener('click', e => {
        const t = e.target.closest && e.target.closest('[data-qs=full]');
        if (t) { Quick.close(); Full.toggle(); }
      }, true);
    }
  });
}
