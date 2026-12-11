/* ==================================================================
   CloudDesk v3.4 — Power management, lock security, guest/welcome screen
   Spec: power menu is EXACTLY Lock / Shut Down / Restart (no Sleep anywhere).
   - Lock      : keeps the Firebase session + all windows (nothing is closed)
   - Shut Down : save state → Firebase signOut → Guest/Welcome screen
   - Restart   : save state → keep Firebase session → reinit → Lock Screen
   - Lock security settings per user (PIN salted+hashed, wallpaper, unlock
     method, inactivity auto-lock) in users/{uid}/settings/lockScreen
   ================================================================== */

const Power = {
  /* ---------- per-user lock settings ---------- */
  DEFAULT_LOCK: { wallpaper: 'desktop', customLockWallpaper: null, showAvatar: true, showName: true, unlockMethod: 'button', pinEnabled: false, pinHash: null, pinSalt: null, autoLockMinutes: 0 },
  _cfg: null,

  async cfg() {
    if (this._cfg) return this._cfg;
    let c = null;
    try { c = (await KV.get('lockSettings', null)) || null; } catch (e) { /* offline */ }
    // cloud copy wins when present (users/{uid}/settings/lockScreen)
    if (Cloud && Cloud.ok && State.user && State.user.cloud) {
      try {
        const doc = await Cloud.db.collection('users').doc(State.user.id).collection('settings').doc('lockScreen').get();
        if (doc.exists) c = Object.assign({}, c || {}, doc.data() || {});
      } catch (e2) { console.warn('lock cfg cloud:', e2 && e2.code); }
    }
    this._cfg = Object.assign({}, this.DEFAULT_LOCK, c || {});
    return this._cfg;
  },

  async save(patch) {
    const c = Object.assign({}, await this.cfg(), patch);
    this._cfg = c;
    try { await KV.set('lockSettings', c); } catch (e) { /* private mode */ }
    if (Cloud && Cloud.ok && State.user && State.user.cloud) {
      try { await Cloud.db.collection('users').doc(State.user.id).collection('settings').doc('lockScreen').set(c, { merge: true }); } catch (e2) { console.warn('lock cfg save:', e2 && e2.code); }
    }
    return c;
  },

  /* ---------- desktop state snapshot (restart / shutdown safety) ---------- */
  async saveSessionState() {
    try {
      const wins = WinMan.allWins.map(w => ({ appId: w.appId, x: Math.round(w.x), y: Math.round(w.y), w: Math.round(w.w), h: Math.round(w.h), max: !!w.maximized }));
      await KV.set('lastSession', { wins, at: Date.now() });
    } catch (e) { /* best effort */ }
  },

  /* ---------- LOCK ---------- */
  async lock() {
    try { sessionStorage.setItem('cd:locked', '1'); } catch (e) { /* private mode */ }
    await this.saveSessionState();
    // preserves the Firebase session AND every open window (spec §2)
    StartMenu.close(); Quick.close(); Notify.close();
    await LockScreen.show();
    if (Cloud && Cloud.ok && Cloud.fbUser) {
      LockScreen.showLockStage();
    } else {
      LockScreen.renderUsers();
    }
    AutoLock.restartTimer();
  },

  /* ---------- SHUT DOWN ---------- */
  /* Sign out (replaces Shut down): saves state, signs out via Firebase, returns to
     Welcome. Deletes nothing; never revokes Google Drive authorization. */
  async signOut() {
    if (this._signingOut) return;               // execute exactly once
    const ok = await Modal.confirm('Sign out?', 'Are you sure you want to sign out of Cloud Desk?', false, 'Sign Out');
    if (!ok) return;
    this._signingOut = true;
    const ov = document.createElement('div');
    ov.className = 'signout-ov';
    ov.innerHTML = '<div class="so-card"><span class="lk-spin" style="border-color:rgba(47,111,235,.25);border-top-color:var(--accent,#2f6feb)"></span><b>Signing out…</b><small>Saving your desktop and closing your session safely.</small></div>';
    document.body.appendChild(ov);
    try {
      await this.saveSessionState();            // preserve desktop layout for next sign-in
      try { sessionStorage.removeItem('cd:locked'); sessionStorage.removeItem('cd:guest'); } catch (e) { /* private mode */ }
      StartMenu.close(); Quick.close();
      WinMan.closeAll();                        // window beforeClose hooks stop viewer share listeners
      await Cloud.teardownUserSessions();       // Firestore listeners, share interval, tokens, admin session
      if (Cloud && Cloud.state() === 'signed-in') {
        await Cloud.signOutCloud();             // REAL Firebase Authentication signOut — throws on failure
      } else {
        State.user = null;
        localStorage.removeItem('cd:lastUser');
      }
      Cloud._cfg = null;
      Notify.close();
      ov.remove();
      // Login gateway (Welcome) — reached ONLY after a confirmed successful sign-out
      Welcome.show();
    } catch (e) {
      // no false redirect: the user stays signed in and can retry
      ov.remove();
      Notify.toast('Sign out failed', esc((e && (e.code || e.message)) || 'Firebase sign-out error — try again.'), 'alert');
      console.warn('[Power] signOut failed:', (e && e.code) || (e && e.message) || e);
    } finally {
      this._signingOut = false;
    }
  },

  /* ---------- RESTART ---------- */
  async restart() {
    const ok = await Modal.confirm('Restart Cloud Desk', 'CloudDesk will restart. Your sign-in session is preserved — you will unlock at the Lock Screen and your desktop will be restored.', false, 'Restart');
    if (!ok) return;
    Notify.toast('Restarting…', 'Session state saved. Reloading CloudDesk.', 'refresh');
    await this.saveSessionState();
    try { sessionStorage.removeItem('cd:locked'); sessionStorage.setItem('cd:restart', '1'); } catch (e) { /* ignore */ }
    setTimeout(() => location.reload(), 450);
  },
};

/* ---------- inactivity auto-lock ---------- */
const AutoLock = {
  timer: null,
  async arm() {
    const c = await Power.cfg();
    this.stop();
    if (!c.autoLockMinutes || c.autoLockMinutes < 1) return;
    this.timer = setTimeout(() => { if (State.user && !LockScreen.visible()) Power.lock(); }, c.autoLockMinutes * 60000);
  },
  restartTimer() { if (this.timer && State.user) { clearTimeout(this.timer); this.arm(); } },
  stop() { clearTimeout(this.timer); this.timer = null; },
  init() {
    ['pointerdown', 'keydown', 'wheel'].forEach(ev => document.addEventListener(ev, () => this.restartTimer(), { passive: true }));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && State.user) this.restartTimer(); });
  },
};

/* ---------- Guest / Welcome screen (unauthenticated only) ---------- */
const Welcome = {
  built: false,
  show() {
    LockScreen.hide();
    let w = document.querySelector('#welcome');
    if (!w) {
      w = document.createElement('div');
      w.id = 'welcome';
      document.body.appendChild(w);
    }
    w.innerHTML = `
      <div class="wl-card">
        <div class="wl-logo">${ic('monitor', 30)}</div>
        <h1>Welcome to Cloud Desk</h1>
        <p class="wl-sub">A Windows 11-style operating system that runs entirely in your browser — your files, your apps, your cloud.</p>
        <div class="wl-actions">
          <button class="btn primary wl-go" data-a="google">${ic('globe', 15)} Sign in with Google</button>
          <button class="btn wl-go" data-a="email">${ic('mail', 15)} Sign in with email</button>
          <button class="btn wl-go" data-a="signup">${ic('user', 15)} Create account</button>
          <button class="btn sm wl-guest" data-a="guest">Continue as guest (this device only)</button>
        </div>
        <p class="wl-note">Guest access uses local storage only — private files, chat and cloud sync require signing in.</p>
      </div>`;
    w.classList.add('show');
    document.querySelector('#desktop').classList.remove('show');
    this.built = true;
    w.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
      const a = b.dataset.a;
      w.classList.remove('show');
      if (a === 'guest') { Cloud.enter('guest'); return; }
      Cloud.state(); // ensure Cloud init attempted
      setTimeout(() => LockScreen.showAuth(a === 'signup' ? 'signup' : 'signin'), 80);
    }));
  },
  hide() { const w = document.querySelector('#welcome'); if (w) w.classList.remove('show'); },
};

/* ================= settings page: Lock screen & security ================= */
Power.renderSecurityPage = async function (pageEl, render, ic2, esc2) {
  const c = await Power.cfg();
  const pinSet = !!(c.pinEnabled && c.pinHash);
  pageEl.innerHTML = `
    <h2>Lock screen &amp; security</h2><p class="desc">Per-user lock screen configuration. PINs are salted and SHA-256 hashed — never stored in plain text; Google passwords are never used here.</p>
    <div class="st-card"><h3>${ic2('lock', 14)} Unlock method</h3>
      <div class="st-row"><span class="lab">Method</span>
        <select data-a="method" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px">
          <option value="button"${c.unlockMethod === 'button' ? ' selected' : ''}>Unlock button (no credential)</option>
          <option value="pin"${c.unlockMethod === 'pin' && pinSet ? ' selected' : ''}${!pinSet ? ' disabled' : ''}>PIN</option>
          <option value="password"${c.unlockMethod === 'password' ? ' selected' : ''}>Password prompt (Firebase)</option>
        </select></div>
      <div class="st-row"><span class="lab">PIN protection</span><b>${pinSet ? 'Enabled' : 'Disabled'}</b></div>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="btn sm primary" data-a="pin">${pinSet ? 'Change PIN' : 'Set PIN'}</button>
        ${pinSet ? '<button class="btn sm" data-a="pindisable">Disable PIN</button>' : ''}
      </div>
      <p style="font-size:11px;color:var(--text-3);margin-top:8px">The PIN is a Cloud Desk credential only — it never touches your Google or Firebase password. Sensitive changes below require confirming your current credential first.</p>
    </div>
    <div class="st-card"><h3>${ic2('image', 14)} Lock screen appearance</h3>
      <div class="st-row"><span class="lab">Wallpaper</span>
        <select data-a="lwall" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px">
          <option value="desktop"${c.wallpaper === 'desktop' ? ' selected' : ''}>Use current desktop wallpaper</option>
          <option value="custom"${c.wallpaper === 'custom' && c.customLockWallpaper ? ' selected' : ''}>Custom image</option>
          <option value="profile"${c.wallpaper === 'profile' ? ' selected' : ''}>Profile picture</option>
        </select></div>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="btn sm" data-a="lupload">Upload lock image</button>
        ${c.customLockWallpaper ? `<img src="${c.customLockWallpaper}" alt="lock wallpaper preview" style="height:44px;border-radius:8px;border:1px solid var(--stroke)">` : ''}
      </div>
      <label class="check"><input type="checkbox" data-a="showavatar" ${c.showAvatar ? 'checked' : ''}> Show profile picture</label>
      <label class="check"><input type="checkbox" data-a="showname" ${c.showName ? 'checked' : ''}> Show user name</label>
    </div>
    <div class="st-card"><h3>${ic2('clock', 14)} Automatic lock</h3>
      <div class="st-row"><span class="lab">Lock after inactivity</span>
        <select data-a="autolock" style="border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px">
          ${[0, 1, 5, 15, 30, 60].map(m2 => `<option value="${m2}"${c.autoLockMinutes === m2 ? ' selected' : ''}>${m2 === 0 ? 'Never' : m2 + ' minute' + (m2 > 1 ? 's' : '')}</option>`).join('')}
        </select></div>
      <button class="btn sm" data-a="locknow" style="margin-top:8px">${ic2('lock', 13)} Lock now</button>
    </div>`;

  pageEl.querySelectorAll('[data-a]').forEach(elm => {
    if (elm.tagName === 'SELECT') elm.addEventListener('change', async () => {
      const k = elm.dataset.a;
      if (k === 'method') await Power.save({ unlockMethod: elm.value });
      if (k === 'lwall') await Power.save({ wallpaper: elm.value });
      if (k === 'autolock') { await Power.save({ autoLockMinutes: parseInt(elm.value) }); AutoLock.arm(); }
      Notify.toast('Saved', 'Lock screen settings updated.', 'check');
      render();
    });
    if (elm.type === 'checkbox') elm.addEventListener('change', async () => {
      await Power.save(elm.dataset.a === 'showavatar' ? { showAvatar: elm.checked } : { showName: elm.checked });
      render();
    });
  });
  const up = pageEl.querySelector('[data-a=lupload]');
  if (up) up.addEventListener('click', () => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      const r = new FileReader();
      r.onload = async () => {
        let dataUrl = r.result;
        try { dataUrl = await shrinkImage(dataUrl, 1600, 0.85); } catch (e2) { /* keep original */ }
        await Power.save({ wallpaper: 'custom', customLockWallpaper: dataUrl });
        Notify.toast('Saved', 'Custom lock screen image stored (compressed).', 'image');
        render();
      };
      r.readAsDataURL(f);
    };
    inp.click();
  });
  const pinBtn = pageEl.querySelector('[data-a=pin]');
  if (pinBtn) pinBtn.addEventListener('click', async () => {
    // sensitive change: confirm current credential when a PIN exists
    if (pinSet) {
      const cur = await Modal.prompt('Confirm current PIN', 'Enter your current Cloud Desk PIN to continue.', '', 'Current PIN');
      if (cur === null) return;
      const h = await Auth.hash(cur, c.pinSalt);
      if (h !== c.pinHash) { Notify.toast('Incorrect PIN', 'The current PIN did not match — nothing changed.', 'alert'); return; }
    }
    const p1 = await Modal.prompt(pinSet ? 'Change PIN' : 'Set PIN', 'Choose a 4–8 digit Cloud Desk PIN.', '', 'New PIN');
    if (p1 === null) return;
    if (!/^\d{4,8}$/.test(p1)) { Notify.toast('Invalid PIN', 'Use 4 to 8 digits.', 'alert'); return; }
    const p2 = await Modal.prompt('Confirm PIN', 'Re-enter the PIN to confirm.', '', 'Confirm PIN');
    if (p2 !== p1) { Notify.toast('Mismatch', 'The PINs do not match — nothing changed.', 'alert'); return; }
    const salt = uid();
    await Power.save({ pinEnabled: true, pinSalt: salt, pinHash: await Auth.hash(p1, salt), pinLen: p1.length, unlockMethod: 'pin' });
    Notify.toast('PIN saved', 'Your Cloud Desk PIN is set (salted + hashed).', 'lock');
    render();
  });
  const pd = pageEl.querySelector('[data-a=pindisable]');
  if (pd) pd.addEventListener('click', async () => {
    const cur = await Modal.prompt('Disable PIN', 'Enter your current PIN to disable PIN protection.', '', 'Current PIN');
    if (cur === null) return;
    const h = await Auth.hash(cur, c.pinSalt);
    if (h !== c.pinHash) { Notify.toast('Incorrect PIN', 'Nothing changed.', 'alert'); return; }
    await Power.save({ pinEnabled: false, pinHash: null, pinSalt: null, unlockMethod: 'button' });
    Notify.toast('PIN disabled', 'PIN protection removed.', 'unlock');
    render();
  });
  const ln = pageEl.querySelector('[data-a=locknow]');
  if (ln) ln.addEventListener('click', () => Power.lock());
};

/* ---------- image compression helper (shared) ---------- */
async function shrinkImage(dataUrl, maxW, q) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxW / img.width);
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * scale); cv.height = Math.round(img.height * scale);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      res(cv.toDataURL('image/jpeg', q));
    };
    img.onerror = rej;
    img.src = dataUrl;
  });
}

/* ================= lock screen upgrades ================= */
function initPowerLock() {
  // LockScreen stage for signed-in cloud users: profile + unlock per configured method
  LockScreen.showLockStage = function () {
    this.el.classList.add('stage2');
    this.el.classList.remove('stage-auth');
    $('#lk-users').style.display = 'none';
    $('#lk-login').style.display = 'none';
    $('#lk-auth').style.display = 'none';
    const host = $('#lk-lockuser');
    host.style.display = 'flex';
    const u = State.user || {};
    const av = u.photoURL ? `<div class="lk-avatar" style="background-image:url(${u.photoURL});background-size:cover"></div>` : `<div class="lk-avatar" style="background:linear-gradient(135deg, hsl(${(u.avatarHue || 210) % 360},70%,45%), hsl(${((u.avatarHue || 210) + 40) % 360},70%,55%))">${(u.displayName || 'U')[0].toUpperCase()}</div>`;
    Power.cfg().then(c => {
      host.innerHTML = `
        <div class="lk-cloud-badge">${ic('lock', 13)} Locked</div>
        ${c.showAvatar ? av : ''}
        ${c.showName ? `<div class="lk-uname">${esc(u.displayName || u.username || 'User')}</div>` : ''}
        <div class="lk-row" style="align-items:center">
          <input id="lu-secret" type="password" class="input" placeholder="${c.unlockMethod === 'pin' ? 'PIN' : 'Password'}" style="display:${c.unlockMethod === 'button' ? 'none' : 'block'}">
          <button id="lu-go" class="btn go">Unlock</button>
        </div>
        <div class="lk-err" id="lu-err"></div>
        <div class="lk-links"><button id="lu-power">${ic('power', 12)} Power options</button></div>`;
      const go = host.querySelector('#lu-go');
      const secret = host.querySelector('#lu-secret');
      const submit = async () => {
        const err = host.querySelector('#lu-err');
        err.textContent = '';
        if (c.unlockMethod === 'pin') {
          const h = await Auth.hash(secret.value || '', c.pinSalt);
          if (h !== c.pinHash) { err.textContent = 'Incorrect PIN.'; secret.value = ''; return; }
          Power.unlockSuccess();
        } else if (c.unlockMethod === 'password') {
          try {
            if (!Cloud.fbUser || !Cloud.fbUser.email) throw new Error('no-session');
            await Cloud.auth.signInWithEmailAndPassword(Cloud.fbUser.email, secret.value || '');
            Power.unlockSuccess();
          } catch (e) { err.textContent = 'Password did not match the signed-in account.'; secret.value = ''; }
        } else {
          Power.unlockSuccess();
        }
      };
      go.addEventListener('click', submit);
      secret && secret.addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
      host.querySelector('#lu-power').addEventListener('click', e => {
        e.stopPropagation();
        const r = e.currentTarget.getBoundingClientRect();
        Ctx.menu(r.left - 130, r.top - 110, [
          { icon: 'lock', label: 'Lock (stay here)', onClick: () => {} },
          { icon: 'refresh', label: 'Restart', onClick: () => Power.restart() },
          { icon: 'signout', label: 'Sign out', onClick: () => Power.signOut() },
        ]);
      });
      if (secret && c.unlockMethod !== 'button') setTimeout(() => secret.focus(), 60);
      // per-user lock wallpaper
      this.applyLockWallpaper(c);
    }).catch(e2 => { console.warn('lock stage render:', e2); window.__lockErr = e2 && e2.message; });
  };

  LockScreen.applyLockWallpaper = function (c) {
    const el2 = this.el;
    el2.querySelectorAll('.lw-custom').forEach(n => n.remove());
    if (c.wallpaper === 'custom' && c.customLockWallpaper) {
      const d = document.createElement('div');
      d.className = 'lw-custom';
      d.style.cssText = `position:absolute;inset:0;background-image:url(${c.customLockWallpaper});background-size:cover;background-position:center;z-index:-1`;
      el2.prepend(d);
    } else if (c.wallpaper === 'profile' && State.user && State.user.photoURL) {
      const d = document.createElement('div');
      d.className = 'lw-custom';
      d.style.cssText = `position:absolute;inset:0;background:#111;background-image:url(${State.user.photoURL});background-size:cover;background-position:center;filter:blur(14px) brightness(.6);z-index:-1`;
      el2.prepend(d);
    }
    // hide name/avatar per settings for the users list too
    el2.style.setProperty('--lk-hide-name', c.showName ? '0' : '1');
  };

  LockScreen.visible = function () { return this.el.classList.contains('show'); };

  // unlock success — restore the desktop WITHOUT recreating it (spec §2)
  Power.unlockSuccess = function () {
    try { sessionStorage.removeItem('cd:locked'); } catch (e) { /* ignore */ }
    const host = $('#lk-lockuser');
    host.style.display = 'none';
    host.innerHTML = '';
    LockScreen.el.classList.remove('stage2');
    LockScreen.el.style.removeProperty('--lk-hide-name');
    LockScreen.hide();
    AutoLock.arm();
  };

  // boot behaviour: locked before refresh → restore Lock screen (spec §10)
  // Uses BOTH the desktop-ready event and a short poll — the event can fire
  // before these listeners exist on a fast boot.
  let bootLockDone = false;
  const maybeBootLock = () => {
    if (bootLockDone || !State.user || document.querySelector('#desktop').className.indexOf('show') === -1) return;
    let locked = '0', restart = '0';
    try { locked = sessionStorage.getItem('cd:locked') || '0'; restart = sessionStorage.getItem('cd:restart') || '0'; } catch (e) { return; }
    if (locked === '1' || restart === '1') {
      bootLockDone = true;
      try { sessionStorage.removeItem('cd:restart'); } catch (e) { /* ignore */ }
      if (window.Cloud && Cloud.ok && Cloud.fbUser) LockScreen.showLockStage();
      else if (Cloud.state() === 'available') { Welcome.show(); return; }
      else { Power.lock(); return; }
      LockScreen.show().then(() => { if (window.Cloud && Cloud.ok && Cloud.fbUser) LockScreen.showLockStage(); });
    }
  };
  try {
    document.addEventListener('cd-desktop-ready', maybeBootLock);
    let polls = 0;
    const pollT = setInterval(() => { maybeBootLock(); if (++polls > 20 || bootLockDone) clearInterval(pollT); }, 700);
  } catch (e) { /* private mode */ }
}

/* patch the base LockScreen.show — locking must NOT close windows (spec §2) */
function initPowerLockBase() {
  const base = LockScreen.show.bind(LockScreen);
  LockScreen.show = async function () {
    WinMan._lockSuspend = true;
    const res = await base();
    WinMan._lockSuspend = false;
    // desktop hidden behind the lock overlay — windows stay alive underneath
    return res;
  };
}


/* ---------- auto-init ---------- */
(function () {
  const ready = () => {
    if (window.__powerInit) return;
    window.__powerInit = true;
    initPowerLockBase();
    initPowerLock();
    AutoLock.init();
  };
  document.addEventListener('cd-desktop-ready', ready);
  if (document.readyState !== 'loading') ready();
  else document.addEventListener('DOMContentLoaded', ready);
})();
