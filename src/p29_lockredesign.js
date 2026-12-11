/* ==================================================================
   CloudDesk v3.6 — Premium lock screen redesign (visual + usability)
   Keeps the existing authentication untouched. Adds: 12/24-hour clock
   setting, show/hide password, verification spinner, Sign-in options
   (PIN ⇄ password switch when both configured), bottom-right system
   controls (network / sound / accessibility / power with Lock · Sign
   out · Restart — no Sleep), friendly first-time + error states,
   lock-wallpaper customization in Settings.
   ================================================================== */

const LockUI = {
  hintShown: false,

  async clockFormat() {
    const s = await KV.get('lockSettings', {});
    return s.clock24 ? '24h' : '12h';
  },

  /* ---- bottom-right control cluster ---- */
  bottomControls(host) {
    const bar = el('div', 'lk-sysbar');
    const net = () => navigator.onLine;
    bar.innerHTML = `
      <button class="lk-sys" data-s="net" title="${net() ? 'Online' : 'Offline'}">${ic(net() ? 'wifi' : 'wifiOff', 14)}</button>
      <button class="lk-sys" data-s="snd" title="Sound">${ic('volume', 14)}</button>
      <button class="lk-sys" data-s="a11y" title="Accessibility">${ic('accessibility', 14)}</button>
      <button class="lk-sys" data-s="pwr" title="Power">${ic('power', 14)}</button>`;
    const popFor = (label, items) => {
      const pop = el('div', 'ctx lk-syspop');
      pop.innerHTML = `<div class="ctx-head">${esc(label)}</div>` + items.map(i2 => `<div class="ctx-item" data-a="${i2.id}">${ic(i2.icon, 13)}<span>${esc(i2.label)}</span></div>`).join('');
      document.body.appendChild(pop);
      const r = bar.getBoundingClientRect();
      pop.style.cssText = `left:${Math.max(8, Math.min(innerWidth - pop.offsetWidth - 8, r.right - pop.offsetWidth))}px;top:${r.top - pop.offsetHeight - 8}px`;
      [...pop.querySelectorAll('[data-a]')].forEach(b2 => b2.addEventListener('click', () => {
        const id2 = b2.dataset.a;
        pop.remove();
        const item = items.find(i3 => i3.id === id2);
        if (item && item.onClick) item.onClick();
      }));
      setTimeout(() => {
        const off = e3 => { if (!pop.contains(e3.target)) { pop.remove(); document.removeEventListener('pointerdown', off); } };
        document.addEventListener('pointerdown', off);
      }, 0);
    };
    bar.querySelectorAll('[data-s]').forEach(b2 => b2.addEventListener('click', () => {
      const s2 = b2.dataset.s;
      if (s2 === 'net') Notify.toast('Network', navigator.onLine ? 'Connected to the internet.' : 'No internet connection — cloud features need a connection.', s2 === 'net' && navigator.onLine ? 'wifi' : 'alert');
      if (s2 === 'snd') Notify.toast('Sound', 'Cloud Desk uses your device volume. Adjust it with your hardware or browser controls.', 'volume');
      if (s2 === 'a11y') {
        document.body.classList.toggle('lk-large');
        Notify.toast('Accessibility', document.body.classList.contains('lk-large') ? 'Larger lock-screen text enabled.' : 'Standard text size.', 'accessibility');
      }
      if (s2 === 'pwr') {
        popFor('Power', [
          { id: 'lock', icon: 'lock', label: 'Lock', onClick: () => Notify.toast('Already locked', 'The desktop is locked. Unlock to continue.', 'lock') },
          { id: 'signout', icon: 'signout', label: 'Sign out', onClick: () => Power.signOut() },
          { id: 'restart', icon: 'rotate', label: 'Restart', onClick: () => Power.restart() },
        ]);
      }
    }));
    window.addEventListener('online', () => { const n2 = bar.querySelector('[data-s=net]'); if (n2) n2.innerHTML = ic('wifi', 14); });
    window.addEventListener('offline', () => { const n2 = bar.querySelector('[data-s=net]'); if (n2) n2.innerHTML = ic('wifiOff', 14); });
    host.appendChild(bar);
  },

  /* ---- enhancement pass over the rendered lock stage ---- */
  enhance(host) {
    if (host.querySelector('[data-lk=enhanced]')) return;
    const mark = el('div');
    mark.dataset.lk = 'enhanced';
    mark.style.display = 'none';
    host.appendChild(mark);

    // 1. show/hide password toggle + Enter support + loading spinner on Unlock
    const secret = host.querySelector('#lu-secret');
    const go = host.querySelector('#lu-go');
    if (secret && go && !host.querySelector('[data-lk=eye]')) {
      const row = secret.parentNode;
      row.style.position = 'relative';
      const eye = el('button', 'lk-eye');
      eye.dataset.lk = 'eye';
      eye.type = 'button';
      eye.title = 'Show / hide';
      eye.innerHTML = ic('eye', 15);
      eye.addEventListener('click', () => {
        const hidden = secret.type === 'password';
        secret.type = hidden ? 'text' : 'password';
        eye.innerHTML = ic(hidden ? 'eyeOff' : 'eye', 15);
      });
      row.appendChild(eye);
      // spinner while verifying
      const origSubmit = go.onclick;
      go.addEventListener('click', () => {
        if (go.disabled) return;
        go.disabled = true;
        go.innerHTML = '<span class="lk-spin"></span>';
        setTimeout(() => { go.disabled = false; go.textContent = 'Unlock'; }, 4000);
      }, true);
    }

    // 2. sign-in options row: switch PIN ⇄ password when PIN is configured
    const links = host.querySelector('.lk-links');
    Power.cfg().then(c => {
      if (links && c.pinEnabled && c.pinHash && !host.querySelector('[data-lk=opts]')) {
        const opts = el('div');
        opts.dataset.lk = 'opts';
        opts.className = 'lk-signopts';
        opts.innerHTML = `<button class="lk-linkbtn" data-m="pin">${ic('grid', 12)} PIN keypad</button>
          <button class="lk-linkbtn" data-m="pw">${ic('lock', 12)} Password</button>
          <button class="lk-linkbtn" data-m="forgot">${ic('help', 12)} Forgot PIN/password?</button>`;
        links.parentNode.insertBefore(opts, links);
        opts.querySelectorAll('[data-m]').forEach(b2 => b2.addEventListener('click', () => {
          const m = b2.dataset.m;
          if (m === 'pin') {
            const pad = host.querySelector('.pinpad');
            if (pad) { pad.style.display = pad.style.display === 'none' ? '' : 'none'; return; }
            const err = host.querySelector('#lu-err');
            const padHost = el('div');
            host.insertBefore(padHost, err);
            Power.cfg().then(c2 => PinPad.render(padHost, c2, () => Power.unlockSuccess()));
          }
          if (m === 'pw') { const pad = host.querySelector('.pinpad'); if (pad) pad.style.display = 'none'; const sec2 = host.querySelector('#lu-secret'); if (sec2) { sec2.style.display = 'block'; sec2.focus(); } }
          if (m === 'forgot') Modal.open({
            title: 'Account recovery',
            body: '<p style="font-size:12.5px;line-height:1.7">The lock PIN is stored only on your device — it cannot be recovered. Options:<br><br>1. <b>Sign out</b> from the Power menu and sign in again with your email + password or Google.<br>2. After signing in, set a new PIN in Settings → Security.<br>3. Forgot your account password? Use "Forgot password?" on the Welcome screen.</p>',
            buttons: [{ label: 'Got it' }],
          });
        }));
      }
    });

    // 3. friendly first-time hint
    if (!this.hintShown) {
      this.hintShown = true;
      const hint = el('div', 'lk-hint');
      hint.textContent = 'Press any key or click anywhere to sign in';
      host.appendChild(hint);
      setTimeout(() => { hint.classList.add('show'); }, 400);
      setTimeout(() => { hint.classList.remove('show'); setTimeout(() => hint.remove(), 600); }, 5000);
    }

    // 4. bottom-right system controls
    if (!host.querySelector('.lk-sysbar')) this.bottomControls(host);
  },

  /* ---- settings: clock format lives with the existing lock-screen settings ---- */
  async initSettings() {
    const obs = new MutationObserver(async () => {
      const pages = [...document.querySelectorAll('[data-a=page]')];
      const pg = pages[pages.length - 1];
      if (!pg || pg.querySelector('[data-lk=clksec]')) return;
      if (!pg.textContent.includes('Lock screen') && !pg.textContent.includes('Automatic lock') && !pg.textContent.includes('PIN')) return;
      const sec2 = el('div', 'st-card');
      sec2.dataset.lk = 'clksec';
      sec2.innerHTML = `<h3>${ic('clock', 14)} Lock screen clock</h3>
        <div class="st-row"><span class="lab">Format</span><select class="input" data-a="clkfmt" style="height:34px;width:130px"><option value="12h">12-hour</option><option value="24h">24-hour</option></select></div>
        <p style="font-size:11px;color:var(--text-3)">Wallpaper and unlock options are configured above. Your local time zone is always used.</p>`;
      pg.appendChild(sec2);
      sec2.querySelector('[data-a=clkfmt]').value = await this.clockFormat();
      sec2.querySelector('[data-a=clkfmt]').addEventListener('change', async e2 => {
        const s2 = await KV.get('lockSettings', {});
        s2.clock24 = e2.target.value === '24h';
        window.__lkFmt = e2.target.value;
        await KV.set('lockSettings', s2);
        Notify.toast('Saved', 'Lock clock: ' + e2.target.value, 'check');
      });
    });
    obs.observe(document.body, { childList: true, subtree: true });
  },
};

/* boot: wrap the (already PIN-wrapped) showLockStage, clock format, settings */
(function () {
  const ready = () => {
    try {
      const orig = LockScreen.showLockStage;
      LockScreen.showLockStage = function () {
        orig.call(this);
        const host = $('#lk-lockuser');
        if (host) {
          setTimeout(() => LockUI.enhance(host), 150);
          setTimeout(() => LockUI.enhance(host), 900);
        }
      };
      LockUI.initSettings();
    } catch (e) { console.warn('[v3.6] lock UI init:', e); }
  };
  if (document.readyState !== 'loading') setTimeout(ready, 300);
  else document.addEventListener('DOMContentLoaded', () => setTimeout(ready, 300));
})();
