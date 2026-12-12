/* ==================================================================
   CloudDesk — Cloud module (Firebase)
   Auth: Email/Password + Google (Firebase Authentication)
   Metadata + app state: Firestore (users/{uid}, users/{uid}/kv/{key},
                         files/{fileId}, files/{fileId}/versions/{vid})
   File contents: Cloud Storage (users/{uid}/files/{fileId}[...])
   Local IndexedDB stays as the offline cache; every FS/KV/settings
   write is mirrored to the cloud (write-through), and sign-in runs a
   two-way merge (newer timestamp wins; never-synced locals upload).
   ================================================================== */
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA6BqhpRiauaUGoOQocmnRqWjLLyJoZGu8",
  authDomain: "cloud-desk-71703.firebaseapp.com",
  projectId: "cloud-desk-71703",
  storageBucket: "cloud-desk-71703.firebasestorage.app",
  messagingSenderId: "643444677883",
  appId: "1:643444677883:web:41b22887f3a4b6641da45e",
};

const Cloud = {
  mode: 'unavailable',        // 'unavailable' | 'available' | 'signed-in'
  fbUser: null,
  auth: null, db: null, storage: null,
  _kvTimers: {}, _profTimer: null, _rulesWarned: false,
  /* Free-tier optimisation: Cloud Storage free allowance is 5 GB per
     project (shared by all users). 1 GiB per user keeps headroom —
     Firestore metadata uses its separate 1 GiB free tier. No billing. */
  FREE_QUOTA: 1024 * 1024 * 1024,

  state() {
    if (this.mode === 'available' && this.fbUser) return 'signed-in';
    return this.mode;
  },
  ok() { return this.state() === 'signed-in' && !!(State.user && State.user.cloud); },

  splash(text) { const s = $('#boot .bdots'); if (s) s.textContent = text; },
  hideSplash() { const b = $('#boot'); if (b) b.style.display = 'none'; },
  /* 'local' / 'guest' entry for recovery paths — delegates to the local account system */
  async enter(mode) {
    if (mode === 'local' || mode === 'guest') {
      const last = localStorage.getItem('cd:lastUser');
      this.hideSplash();
      await Auth.enter(mode === 'guest' || !last ? 'guest' : last);
    }
  },

  async init() {
    if (typeof firebase === 'undefined') { this.mode = 'unavailable'; return; }
    this.splash('CONNECTING TO CLOUDDESK CLOUD…');
    try {
      firebase.initializeApp(FIREBASE_CONFIG);
      this.auth = firebase.auth();
      this.db = firebase.firestore();
      this.storage = firebase.storage();
      this.mode = 'available';
      await new Promise(res => {
        let done = false;
        const to = setTimeout(() => { if (!done) { done = true; res(); } }, 8000);
        this.auth.onAuthStateChanged(u => {
          const was = this.fbUser;
          this.fbUser = u;
          // multi-tab + missed-signout guard (v3.12): Firebase reports signed-out
          // while a desktop session is still on screen → another tab signed out
          // (or the session died). Tear down and show the login gateway — never
          // leave a signed-out desktop reachable.
          if (!u && was && State.user && State.user.cloud && !this._loggingOut) {
            console.info('[auth] remote sign-out detected — closing desktop session');
            State.user = null;
            try { localStorage.removeItem('cd:lastUser'); } catch (e) { /* ignore */ }
            try { if (typeof WinMan !== 'undefined' && WinMan.closeAll) WinMan.closeAll(); } catch (e) { /* ignore */ }
            try { this.teardownUserSessions(); } catch (e) { /* ignore */ }
            Promise.resolve().then(() => {
              try {
                if (typeof Welcome !== 'undefined' && Welcome.show) Welcome.show();
                else if (typeof LockScreen !== 'undefined') LockScreen.show();
                history.pushState({ cd: 'signed-out' }, '', '#signed-out');
              } catch (e2) { /* gateway failure — reload is the safe fallback */ location.reload(); }
            });
          }
          if (!done) { done = true; clearTimeout(to); res(); }
        });
      });
      // explicit redirect-result pickup (defensive; Firebase also auto-handles it)
      try { await this.auth.getRedirectResult(); } catch (e2) { console.warn('redirect result:', e2 && e2.code); }
    } catch (e) {
      console.warn('Firebase unavailable:', e);
      this.mode = 'unavailable';
    }
  },

  /* ---------------- Auth operations ---------------- */
  friendlyError(e) {
    const c = (e && e.code) || '';
    if (c.includes('email-already-in-use')) return 'An account with this email already exists — switch to "Sign in".';
    if (c.includes('invalid-email')) return 'That email address looks invalid.';
    if (c.includes('weak-password')) return 'Password is too weak — Firebase requires at least 6 characters.';
    if (c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') || c.includes('invalid-password')) return 'Incorrect email or password.';
    if (c.includes('too-many-requests')) return 'Too many attempts — please wait a minute and try again.';
    if (c.includes('popup-closed-by-user') || c.includes('cancelled-popup-request')) return 'Google sign-in was cancelled.';
    if (c.includes('popup-blocked') || c.includes('operation-not-supported-in-this-environment')) return 'POPUP_BLOCKED';
    if (c.includes('unauthorized-domain')) return 'This domain is not authorised. In Firebase console → Authentication → Settings → Authorized domains, add this site\'s domain.';
    if (c.includes('operation-not-allowed')) return 'This sign-in method is not enabled in the Firebase console (Authentication → Sign-in method).';
    if (c.includes('network-request-failed')) return 'Network error — check your internet connection.';
    if (c.includes('user-disabled')) return 'This account has been disabled.';
    return (e && e.message) || 'Sign-in failed.';
  },

  async signUpEmail(email, password, displayName) {
    const cred = await this.auth.createUserWithEmailAndPassword(email.trim(), password);
    // real Firebase email verification (works once the console SMTP quota allows it — free tier)
    try { await cred.user.sendEmailVerification(); Notify.toast('Verify your email', 'A verification link was sent to ' + email.trim() + '.', 'mail'); } catch (e) { console.warn('verification mail:', e.code); }
    if (displayName && displayName.trim()) {
      try { await cred.user.updateProfile({ displayName: displayName.trim() }); } catch (e) { /* cosmetic */ }
      this.fbUser = this.auth.currentUser;
    }
    return this.fbUser || cred.user;
  },
  async signInEmail(email, password) {
    const cred = await this.auth.signInWithEmailAndPassword(email.trim(), password);
    return cred.user;
  },
  async signInGoogle() {
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const cred = await this.auth.signInWithPopup(provider);
      return cred.user;
    } catch (e) {
      const c = String(e.code || '');
      // any popup failure other than an explicit user cancel → seamless redirect fallback
      if (!c.includes('popup-closed-by-user') && !c.includes('cancelled-popup-request')) {
        try {
          await this.auth.signInWithRedirect(provider);
          return null; // page redirects; onAuthStateChanged continues after reload
        } catch (e2) {
          e = e2;
        }
      }
      // actionable help for the two common console misconfigurations
      const cc = String(e.code || '');
      if (cc.includes('unauthorized-domain') || cc.includes('operation-not-allowed')) this.googleFixModal(cc);
      throw e;
    }
  },

  googleFixModal(code) {
    const domain = location.hostname;
    Modal.open({
      title: 'Fix Google sign-in', wide: true, body: `
      <p>The popup failed because of <code>${esc(code || 'auth error')}</code>. This is a one-time switch in the Firebase console (free):</p>
      <ol style="font-size:12.5px;line-height:1.9;margin-left:18px">
        <li><b>Enable the provider:</b> Firebase console → Authentication → Sign-in method → <b>Google</b> → Enable → set a support email → Save.</li>
        <li><b>Authorise this domain:</b> Authentication → Settings → <b>Authorized domains</b> → Add domain → <code>${esc(domain || 'your-domain')}</code><br>
        <span style="font-size:11.5px;color:var(--text-2)">localhost is pre-authorised; also add your deployed domain (e.g. clouddesk-xxxx.vercel.app) after the first deploy.</span></li>
        <li>Reload CloudDesk and click <b>Sign in with Google</b> again.</li>
      </ol>
      <p style="font-size:11.5px;color:var(--text-2)">If Google sign-in still fails, email/password sign-up always works — Google is a separate switch in the console.</p>`,
      buttons: [{ label: 'Got it' }],
    });
  },
  async sendReset(email) { await this.auth.sendPasswordResetEmail(email.trim()); },

  async signOutCloud() {
    // REAL Firebase Authentication signOut — errors propagate (no swallowing).
    // The caller decides how to surface failures; a false logout is worse than
    // a visible error because the session would stay alive server-side.
    await this.auth.signOut();
    // Verify the SDK actually dropped the session (network hiccups can stall it)
    const deadline = Date.now() + 3000;
    while (this.auth.currentUser && Date.now() < deadline) {
      await new Promise(r2 => setTimeout(r2, 100));
    }
    if (this.auth.currentUser) throw new Error('Firebase session did not clear after signOut()');
    this.fbUser = null;
    State.user = null;
    localStorage.removeItem('cd:lastUser');
    try { sessionStorage.removeItem('cd:lastUser'); } catch (e) { /* private mode */ }
    return true;
  },

  /* ============ CENTRALIZED LOGOUT SERVICE (v3.12) ============
     ONE function; EVERY sign-out entry point delegates here:
     Power menu · Start menu · Settings → Account (+ emergency button) ·
     Lock screen · Auth API · Ctrl+Shift+L · remote sign-out (other tab).
     Contract: cleanup failures NEVER prevent the security-critical signOut;
     signOut failures NEVER produce a false logout. Deletes no account data,
     no Firestore docs, no Drive/OneDrive connections. */
  _loggingOut: false,
  async logout(source) {
    if (this._loggingOut) return false;                 // exactly one at a time
    this._loggingOut = true;
    const ov = document.createElement('div');
    ov.className = 'signout-ov';
    ov.innerHTML = '<div class="so-card"><span class="lk-spin" style="border-color:rgba(47,111,235,.25);border-top-color:var(--accent,#2f6feb)"></span><b>Signing out…</b><small>Saving your desktop and closing your session safely.</small></div>';
    document.body.appendChild(ov);
    const warn = [];
    try {
      // 1) best-effort state save — a failure here is a warning, not a blocker
      try { if (typeof Power !== 'undefined' && Power.saveSessionState) await Power.saveSessionState(); } catch (e) { warn.push('state save: ' + (e.message || e)); }
      try { sessionStorage.removeItem('cd:locked'); sessionStorage.removeItem('cd:guest'); } catch (e) { /* private mode */ }
      // offline / legacy local accounts: no Firebase session exists to clear —
      // clear the app session and return to the gateway the same way
      if (this.mode !== 'available' || !this.auth) {
        ov.remove();
        State.user = null;
        localStorage.removeItem('cd:lastUser');
        const stepL = (name, fn) => { try { fn(); } catch (e) { warn.push(name + ': ' + (e.message || e)); } };
        stepL('start-menu', () => { if (typeof StartMenu !== 'undefined') StartMenu.close(); if (typeof Quick !== 'undefined') Quick.close(); });
        stepL('windows', () => { if (typeof WinMan !== 'undefined' && WinMan.closeAll) WinMan.closeAll(); });
        stepL('sessions', () => this.teardownUserSessions());
        try { if (typeof Welcome !== 'undefined' && Welcome.show) Welcome.show(); else if (typeof LockScreen !== 'undefined') { await LockScreen.show(); LockScreen.renderUsers(); } } catch (e) { /* gateway */ }
        return true;
      }
      // 2) clear the app-level user FIRST so the auth-state listener cannot
      //    mistake this local sign-out for a remote one
      State.user = null;
      localStorage.removeItem('cd:lastUser');
      // 3) UI teardown — each step isolated; failures logged, never fatal
      const step = (name, fn) => { try { fn(); } catch (e) { warn.push(name + ': ' + (e.message || e)); } };
      step('start-menu', () => { if (typeof StartMenu !== 'undefined') StartMenu.close(); if (typeof Quick !== 'undefined') Quick.close(); });
      step('windows', () => { if (typeof WinMan !== 'undefined' && WinMan.closeAll) WinMan.closeAll(); });   // window beforeClose hooks stop share viewers
      step('sessions', () => this.teardownUserSessions());   // Firestore listeners, share timers, Drive tokens, admin session
      step('notify', () => { if (typeof Notify !== 'undefined' && Notify.close) Notify.close(); });
      step('admin-cache', () => { this._cfg = null; });
      // 4) THE security-critical operation — errors abort the logout visibly
      await this.signOutCloud();
      ov.remove();
      if (warn.length) console.warn('[logout] non-fatal warnings:', warn.join(' | '));
      // 5) login gateway + back-navigation guard: Browser Back can never
      //    resurrect the signed-out desktop
      try { if (typeof Welcome !== 'undefined' && Welcome.show) Welcome.show(); else if (typeof LockScreen !== 'undefined') { await LockScreen.show(); LockScreen.showAuth('signin'); } } catch (e2) { console.warn('gateway:', e2); }
      try {
        history.pushState({ cd: 'signed-out' }, '', '#signed-out');
        if (!this._popGuard) {
          this._popGuard = true;
          window.addEventListener('popstate', () => {
            if (!State.user && typeof Welcome !== 'undefined' && Welcome.show) Welcome.show();
          });
        }
      } catch (e3) { /* history unavailable */ }
      return true;
    } catch (e) {
      // signOut itself failed → NO false logout: desktop stays, retry offered
      ov.remove();
      State.user = null;
      Notify.toast('Sign out failed', (e && (e.code || e.message) || 'Firebase sign-out error') + ' — CloudDesk could not confirm the sign-out. Use Retry; your session is still active.', 'alert');
      // even on failure the login gateway must be reachable: show it so a
      // shared device is never left on someone's private desktop
      try { if (typeof LockScreen !== 'undefined') { await LockScreen.show(); LockScreen.showAuth('signin'); } } catch (e2) { /* ignore */ }
      return false;
    } finally {
      this._loggingOut = false;
    }
  },

  /* Central user-session teardown — called by EVERY sign-out path before Firebase signOut.
     Stops Firestore listeners, share/presence timers, drops in-memory tokens and the admin
     session. Deletes NOTHING: no Firestore docs, no Storage, no Drive files, no roles. */
  async teardownUserSessions() {
    const step = (name, fn) => { try { fn(); } catch (e) { console.warn('teardown ' + name + ':', (e && e.message) || e); } };
    step('chat', () => { if (typeof Chat !== 'undefined' && Chat.unsubscribeAll) Chat.unsubscribeAll(); if (typeof Chat !== 'undefined' && Chat._typingT) { clearTimeout(Chat._typingT); Chat._typingT = null; } });
    step('chat-plus', () => { if (typeof ChatPlus !== 'undefined' && ChatPlus.unsubscribeAll) ChatPlus.unsubscribeAll(); });
    step('share-sessions', () => { if (typeof ShareSessions !== 'undefined' && ShareSessions.stopAll) ShareSessions.stopAll(); });
    step('drive-token', () => { if (typeof Drive !== 'undefined') { Drive.token = null; Drive.tokenClient = null; } }); // in-memory only — Drive stays connected, nothing revoked
    step('admin-session', () => { if (typeof Admin !== 'undefined') { Admin.isAdmin = false; Admin.role = null; } });   // fresh auth required for the portal next time
  },

  /* ---------------- Session plumbing ---------------- */
  // placeholder/identifier names that must NEVER be shown as a welcome name
  _badNames: ['forgotten channel', 'unknown', 'undefined', 'null', 'none', 'n/a', 'placeholder',
              'test user', 'unnamed', 'default user', 'new user', 'user', 'admin', 'administrator',
              'system', 'channel', 'general'],
  niceName() {
    const cands = [];
    try { if (State.user && State.user.displayName) cands.push(State.user.displayName); } catch (e) { /* ignore */ }
    try { if (typeof Chat !== 'undefined' && Chat.myUsername) cands.push('@' + Chat.myUsername); } catch (e) { /* ignore */ }
    try { if (State.user && State.user.username) cands.push(String(State.user.username).split('@')[0]); } catch (e) { /* ignore */ }
    for (const c of cands) {
      const v = String(c || '').trim();
      if (!v) continue;
      if (this._badNames.includes(v.toLowerCase())) continue;                      // placeholder junk
      if (/^(db\.|firestore|users\/|usernames\/|collection|doc\b|undefined|null)/i.test(v)) continue; // internal identifiers
      if (v.length > 40) continue;                                                  // not a human name
      return v;
    }
    return '';
  },

  /* accurate cloud-sync status: connected | syncing | synced | offline | denied | error */
  sync: { state: 'offline', detail: '', at: 0 },
  _setSync(state, detail) {
    this.sync = { state, detail: detail || '', at: Date.now() };
    document.dispatchEvent(new CustomEvent('cd-sync-changed'));
  },
  syncLabel() {
    const s = this.sync.state;
    return { connected: 'Cloud sync connected', syncing: 'Syncing files…', synced: 'Files synced to Firebase',
             offline: 'Offline — local only', denied: 'Sync blocked — permission denied by Firestore rules',
             error: 'Cloud sync error' + (this.sync.detail ? ' (' + this.sync.detail + ')' : '') }[s] || 'Offline';
  },

  hueFrom(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
    return h;
  },
  toStateUser(fbUser) {
    return {
      id: fbUser.uid,
      username: fbUser.email || 'user',
      displayName: fbUser.displayName || (fbUser.email || 'User').split('@')[0],
      photoURL: fbUser.photoURL || null,
      avatarHue: this.hueFrom(fbUser.uid),
      quotaBytes: this.FREE_QUOTA,
      settings: { ...DEFAULT_SETTINGS },
      createdAt: Date.now(),
      cloud: true,
    };
  },

  async enterCloudDesktop(fbUser) {
    this.fbUser = fbUser;
    State.user = this.toStateUser(fbUser);
    State.settings = Object.assign({}, DEFAULT_SETTINGS, State.user.settings || {});
    State.settings.volume = State.settings.volume ?? 0.8;
    applySettings();
    this.splash('SYNCING YOUR CLOUD FILES…');
    // never an infinite spinner (spec §6): hard 30s watchdog with recovery UI
    clearTimeout(this._splashWatch);
    this._splashWatch = setTimeout(() => {
      const b = $('#boot');
      if (!b || b.style.display === 'none') return;
      this.hideSplash();
      Modal.open({ title: 'Still loading…', body: `<p style="font-size:13px;line-height:1.7">CloudDesk is taking unusually long to load your profile. Your sign-in succeeded — this is usually a slow network or a Firestore rules step that still needs deploying.</p>`,
        buttons: [
          { label: 'Continue locally', onClick: close => { close(); Cloud.enter('local'); } },
          { label: 'Reload CloudDesk', primary: true, onClick: close => { close(); location.reload(); } },
        ] });
    }, 30000);
    try {
      const meta = await this.db.collection('users').doc(State.user.id).get();
      this._firstLoginAt = (meta.exists && meta.data().createdAt) || Date.now();
    } catch (e) { this._firstLoginAt = Date.now(); }
    await this.hydrate();
    // profile doc upsert (merge keeps quota/settings)
    try {
      const providerId = (fbUser.providerData && fbUser.providerData[0] && fbUser.providerData[0].providerId) || 'password';
      await this.db.collection('users').doc(State.user.id).set({
        uid: State.user.id,
        email: fbUser.email || null,
        displayName: State.user.displayName,
        photoURL: fbUser.photoURL || null,
        provider: providerId,
        accountStatus: 'active',
        settings: State.settings,
        quotaBytes: this.FREE_QUOTA,
        createdAt: this._firstLoginAt || Date.now(),
        lastLoginAt: Date.now(),
        updatedAt: Date.now(),
      }, { merge: true });
    } catch (e) { this._syncError(e); }
    await FS.ensureRoots();
    // first sign-in on a fresh account: seed starter files (folders don't count)
    const locals = await DB.byIndex('files', 'owner', State.user.id);
    if (!locals.some(f => f.kind === 'file' && !f.trashed)) { try { await seedUserFiles(State.user); } catch (e) { console.warn(e); } }
    LockScreen.hide();
    const bootEl = $('#boot');
    if (bootEl) bootEl.style.display = 'none';   // boot-resume path: LockScreen.show() never ran
    DesktopUI.render();
    Taskbar.render();
    Widgets.render();
    Notify.init();
    PERIPH.init().catch(e => console.warn('[WebOS] peripherals init failed:', e));
    EXTAPPS.loadOverrides().then(() => EXTAPPS.syncHidden()).catch(e2 => console.warn('[WebOS] store sync:', e2));
    if (this.ok() && this.sync.state !== 'denied' && this.sync.state !== 'error') this._setSync('connected');
    document.addEventListener('copy', e => { try { const t = document.getSelection().toString(); if (t && window.PERIPH) PERIPH.Shell2 && PERIPH.Shell2.recordCopy(t); } catch (e3) { /* ignore */ } });
    Apps.ensureInstalledDefaults();
    const nm = this.niceName();
    const denyBlocked = this.sync.state === 'denied' || this.sync.state === 'error';
    Notify.toast(nm ? `Welcome, ${esc(nm)}` : 'Welcome to Cloud Desk',
      !this.ok() ? 'CloudDesk is ready (offline mode).'
        : denyBlocked ? 'CloudDesk is ready — cloud sync is BLOCKED (permission denied). See Quick settings.'
        : 'CloudDesk is ready — your files sync to Firebase.', 'logo');
    clearTimeout(this._splashWatch);
    document.dispatchEvent(new CustomEvent('cd-fs-changed'));
    document.dispatchEvent(new CustomEvent('cd-desktop-ready'));
    if (window.__purgeOldTrash) window.__purgeOldTrash().catch(() => {});
  },

  /* ---------------- Two-way sync on sign-in ---------------- */
  async hydrate() {
    if (!this.ok()) return;
    const uid2 = State.user.id;
    let remote = [];
    try {
      const snap = await this.db.collection('files').where('ownerId', '==', uid2).get();
      remote = snap.docs.map(d => Object.assign({ id: d.id }, d.data()));
    } catch (e) { this._syncError(e); return; }
    const remoteIds = new Set(remote.map(r => r.id));
    const local = await DB.byIndex('files', 'owner', uid2);
    const localById = new Map(local.map(l => [l.id, l]));

    // 1) deletions made elsewhere: synced files that vanished remotely
    for (const lf of local) {
      if (lf.syncedAt && !remoteIds.has(lf.id)) { try { await FS.purge(lf.id); } catch (e) { console.warn(e); } }
    }
    // 2) merge each remote doc
    let n = 0;
    for (const rm of remote) {
      const lf = localById.get(rm.id);
      const rTs = rm.updatedAt || 0;
      if (!lf) {
        await this.pullFile(rm);
      } else if ((lf.updatedAt || 0) > rTs) {
        await this.pushFile(lf, true);          // local is newer → push
      } else if (rTs > (lf.updatedAt || 0)) {
        await this.pullFile(rm);                // remote is newer → refresh
      } else {
        lf.syncedAt = Date.now();
        await DB.put('files', lf);
      }
      n++;
      if (n % 5 === 0) this.splash(`SYNCING YOUR CLOUD FILES… (${n}/${remote.length})`);
    }
    // 3) never-synced local files → upload
    for (const lf of local) {
      if (!remoteIds.has(lf.id)) {
        const cur = await DB.get('files', lf.id);
        if (cur) await this.pushFile(cur, true);
      }
    }
    // 4) app state (kv) — remote wins on conflict
    try {
      const kvSnap = await this.db.collection('users').doc(uid2).collection('kv').get();
      for (const d of kvSnap.docs) {
        try {
          const val = JSON.parse(d.data().val);
          await DB.put('kv', { key: 'u:' + uid2 + ':' + d.id, val });
        } catch (e) { /* skip malformed */ }
      }
      const udoc = await this.db.collection('users').doc(uid2).get();
      if (udoc.exists && udoc.data().quotaBytes) {
        // free-tier upgrade path: raise stored quotas below the current allowance
        State.user.quotaBytes = Math.max(udoc.data().quotaBytes, this.FREE_QUOTA);
        if (State.user.quotaBytes !== udoc.data().quotaBytes) this.pushProfile();
        if (udoc.data().settings) State.settings = Object.assign({}, DEFAULT_SETTINGS, udoc.data().settings);
        applySettings();
      }
    } catch (e) { this._syncError(e); }
  },

  async pullFile(rm) {
    const rec = {
      id: rm.id, ownerId: rm.ownerId, parentId: rm.parentId, name: rm.name, kind: rm.kind || 'file',
      mime: rm.mime || 'application/octet-stream', ext: rm.ext || '', size: rm.size || 0,
      data: null, favorite: !!rm.favorite, trashed: !!rm.trashed, trashedAt: rm.trashedAt || 0,
      originalParentId: rm.originalParentId || null,
      createdAt: rm.createdAt || Date.now(), updatedAt: rm.updatedAt || Date.now(),
      storagePath: rm.storagePath || null, syncedAt: Date.now(),
    };
    if (rm.storagePath && rec.kind === 'file') {
      try {
        rec.data = await this.downloadBlob(rm.storagePath);
        rec.size = rec.data.size;
      } catch (e) {
        console.warn('Blob download failed for', rm.name, e);
        return; // retry on next sign-in
      }
    }
    await DB.put('files', rec);
  },

  async downloadBlob(path) {
    const url = await this.storage.ref(path).getDownloadURL();
    const r = await fetch(url);
    if (!r.ok) throw new Error('download failed: ' + r.status);
    return await r.blob();
  },

  metaOf(rec) {
    return {
      ownerId: rec.ownerId, parentId: rec.parentId, name: rec.name, kind: rec.kind,
      mime: rec.mime || '', ext: rec.ext || '', size: rec.size || 0,
      favorite: !!rec.favorite, trashed: !!rec.trashed, trashedAt: rec.trashedAt || 0,
      originalParentId: rec.originalParentId || null,
      createdAt: rec.createdAt || Date.now(), updatedAt: rec.updatedAt || Date.now(),
    };
  },

  async pushFile(rec, withBlob) {
    if (!this.ok() || !rec) return;
    this._setSync('syncing');
    try {
      const meta = this.metaOf(rec);
      if (withBlob && rec.kind === 'file' && rec.data instanceof Blob) {
        const path = `users/${State.user.id}/files/${rec.id}`;
        await this.storage.ref(path).put(rec.data, { contentType: rec.mime || 'application/octet-stream' });
        meta.storagePath = path;
      }
      await this.db.collection('files').doc(rec.id).set(meta);
      const lf = await DB.get('files', rec.id);
      if (lf) {
        lf.syncedAt = Date.now();
        if (meta.storagePath) lf.storagePath = meta.storagePath;
        await DB.put('files', lf);
      }
      this._setSync('synced');
    } catch (e) { this._syncError(e); }
  },

  async pushDelete(id) {
    if (!this.ok()) return;
    try {
      const vs = await this.db.collection('files').doc(id).collection('versions').get();
      for (const d of vs.docs) {
        const p = d.data().storagePath;
        if (p) { try { await this.storage.ref(p).delete(); } catch (e) { /* already gone */ } }
        await d.ref.delete();
      }
      const doc = await this.db.collection('files').doc(id).get();
      if (doc.exists) {
        const p = doc.data().storagePath;
        if (p) { try { await this.storage.ref(p).delete(); } catch (e) { /* already gone */ } }
        await this.db.collection('files').doc(id).delete();
      }
    } catch (e) { this._syncError(e); }
  },

  async pushVersion(f) {
    if (!this.ok()) return;
    try {
      const vs = await DB.byIndex('versions', 'file', f.id);
      vs.sort((a, b) => b.ts - a.ts);
      const v = vs[0];
      if (!v || !v.data) return;
      const path = `users/${State.user.id}/files/${f.id}/versions/${v.id}`;
      await this.storage.ref(path).put(v.data, { contentType: f.mime || 'application/octet-stream' });
      await this.db.collection('files').doc(f.id).collection('versions').doc(v.id)
        .set({ ownerId: State.user.id, ts: v.ts, size: v.size, storagePath: path });
      // keep at most 9 versions remotely
      const snap = await this.db.collection('files').doc(f.id).collection('versions').get();
      const docs = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).sort((a, b) => (a.ts || 0) - (b.ts || 0));
      while (docs.length > 9) {
        const old = docs.shift();
        try { await this.db.collection('files').doc(f.id).collection('versions').doc(old.id).delete(); } catch (e) {}
        if (old.storagePath) { try { await this.storage.ref(old.storagePath).delete(); } catch (e) {} }
      }
    } catch (e) { this._syncError(e, true); }
  },

  async pushAllMissing() {
    if (!this.ok() || !State.user) return;
    const rows = await DB.byIndex('files', 'owner', State.user.id);
    for (const f of rows) {
      const cur = await DB.get('files', f.id);
      if (cur && !cur.syncedAt) await this.pushFile(cur, true);
    }
  },

  pushKV(k, val) {
    if (!this.ok() || !State.user) return;
    clearTimeout(this._kvTimers[k]);
    this._kvTimers[k] = setTimeout(() => {
      this.db.collection('users').doc(State.user.id).collection('kv').doc(k)
        .set({ val: JSON.stringify(val) })
        .then(() => { if (this.sync.state !== 'denied' && this.sync.state !== 'error') this._setSync('synced'); })
        .catch(e => this._syncError(e, true));
    }, 900);
  },
  pushKVDel(k) {
    if (!this.ok() || !State.user) return;
    this.db.collection('users').doc(State.user.id).collection('kv').doc(k).delete().catch(() => {});
  },
  pushProfile() {
    if (!this.ok() || !State.user) return;
    clearTimeout(this._profTimer);
    this._profTimer = setTimeout(() => {
      const u = State.user;
      this.db.collection('users').doc(u.id).set({
        uid: u.id,
        email: this.fbUser ? (this.fbUser.email || null) : u.username,
        displayName: u.displayName,
        photoURL: this.fbUser && this.fbUser.photoURL ? this.fbUser.photoURL : null,
        settings: State.settings,
        quotaBytes: this.FREE_QUOTA,
        updatedAt: Date.now(),
      }, { merge: true }).catch(e => this._syncError(e, true));
    }, 1000);
  },

  /* ---------------- Error surfacing ---------------- */
  _syncError(e, quiet) {
    const c = (e && e.code) || '';
    if (c.includes('permission-denied')) {
      this._setSync('denied', 'permission-denied');
      if (!this._rulesWarned) {
        this._rulesWarned = true;
        Notify.toast('Cloud sync blocked by security rules',
          'Firestore rules deny access. Open Firebase console → Firestore Database → Rules, paste the rules from firestore.rules (repo root) and click Publish, then reload CloudDesk.', 'alert');
      }
      return;
    }
    if (c.includes('unavailable') || c.includes('failed-precondition')) { this._setSync('offline', 'unavailable'); return; } // transient/offline
    this._setSync('error', c || 'unknown');
    if (!quiet) console.warn('Cloud sync error:', e);
  },
};

/* ---------------- Write-through patches (local remains the cache) ---------------- */
(function patchForCloud() {
  const _create = FS.create.bind(FS);
  FS.create = async function (props) { const rec = await _create(props); Cloud.pushFile(rec, true); return rec; };
  const _saveText = FS.saveText.bind(FS);
  FS.saveText = async function (parentId, fileId, name, text, mime) {
    const rec = await _saveText(parentId, fileId, name, text, mime);
    Cloud.pushFile(rec, true);
    return rec;
  };
  const _saveVersion = FS.saveVersion.bind(FS);
  FS.saveVersion = async function (f) { await _saveVersion(f); Cloud.pushVersion(f); };
  const _restoreVersion = FS.restoreVersion.bind(FS);
  FS.restoreVersion = async function (vid) { const f = await _restoreVersion(vid); if (f) Cloud.pushFile(f, true); return f; };
  const _rename = FS.rename.bind(FS);
  FS.rename = async function (id, name) { const rec = await _rename(id, name); if (rec) Cloud.pushFile(rec, false); return rec; };
  const _move = FS.move.bind(FS);
  FS.move = async function (id, np) { const rec = await _move(id, np); if (rec) Cloud.pushFile(rec, false); return rec; };
  const _trash = FS.trash.bind(FS);
  FS.trash = async function (id) { await _trash(id); const f = await DB.get('files', id); if (f) Cloud.pushFile(f, false); };
  const _restore = FS.restore.bind(FS);
  FS.restore = async function (id) { await _restore(id); const f = await DB.get('files', id); if (f) Cloud.pushFile(f, false); };
  const _toggleFav = FS.toggleFav.bind(FS);
  FS.toggleFav = async function (id) { const fav = await _toggleFav(id); const f = await DB.get('files', id); if (f) Cloud.pushFile(f, false); return fav; };
  const _purge = FS.purge.bind(FS);
  FS.purge = async function (id) { await _purge(id); Cloud.pushDelete(id); };
  const _importBackup = Share.importBackup.bind(Share);
  Share.importBackup = async function (file) { const n = await _importBackup(file); Cloud.pushAllMissing(); return n; };
  const _kvSet = KV.set.bind(KV);
  KV.set = function (k, val) { return _kvSet(k, val).then(() => Cloud.pushKV(k, val)); };
  const _kvDel = KV.del.bind(KV);
  KV.del = function (k) { return _kvDel(k).then(() => Cloud.pushKVDel(k)); };
  const _saveSettings = saveSettings;
  saveSettings = async function () { await _saveSettings(); Cloud.pushProfile(); };
})();

/* ---------------- Auth routing overrides ---------------- */
(function patchAuthFlows() {
  const _lsShow = LockScreen.show.bind(LockScreen);
  LockScreen.show = async function () {
    await _lsShow();
    // replace the wake target set by the base implementation
    this.el.removeEventListener('click', this.wakeHandler);
    this.el.removeEventListener('keydown', this.keyHandler);
    this.el.classList.remove('stage-auth');
    const wake = () => {
      if (Cloud.state() === 'available' || Cloud.fbUser) {
        // authenticated user → per-user lock stage (unlock per configured method)
        if (Cloud.auth.currentUser && Power) { this.showLockStage(); return; }
        // signed out → Guest / Welcome screen (spec §5)
        if (Welcome) { Welcome.show(); return; }
        this.showAuth();
      } else this.renderUsers();
    };
    this.wakeHandler = wake; this.keyHandler = wake;
    this.el.addEventListener('click', wake, { once: true });
    this.el.addEventListener('keydown', wake, { once: true });
  };

  LockScreen.showAuth = function (mode = 'signin') {
    this.el.classList.add('stage2', 'stage-auth');
    this.el.classList.remove('stage-login');
    this.el.removeEventListener('click', this.wakeHandler);
    this.stage = 'auth';
    $('#lk-users').style.display = 'none';
    $('#lk-login').style.display = 'none';
    const host = $('#lk-auth');
    host.style.display = 'flex';
    const G = '<svg class="gg" viewBox="0 0 24 24"><path fill="#EA4335" d="M12 5.3c1.6 0 3 .55 4.1 1.63l2.36-2.36A7.98 7.98 0 0 0 12 2C8.6 2 5.63 3.94 4.24 6.77l2.76 2.14C7.63 6.7 9.65 5.3 12 5.3z"/><path fill="#4285F4" d="M21.8 12.23c0-.68-.06-1.34-.17-1.97H12v3.72h5.5a4.7 4.7 0 0 1-2.05 3.1v2.56h3.32c1.94-1.79 3.03-4.42 3.03-7.41z"/><path fill="#FBBC05" d="M7 14.13a5.3 5.3 0 0 1 0-4.26L4.24 7.73a8 8 0 0 0 0 8.54L7 14.13z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.43l-3.32-2.57c-.9.62-2.06 1-3.3 1a5.4 5.4 0 0 1-5.06-3.6l-2.87 2.2A8.4 8.4 0 0 0 12 22z"/></svg>';
    const signup = mode === 'signup';
    host.innerHTML = `
      <div class="lk-cloud-badge">${ic('cloud', 13)} CloudDesk Cloud</div>
      <div class="lk-avatar" style="background:linear-gradient(135deg,#2f6feb,#59c2ff)">${ic('cloud', 34)}</div>
      <div class="lk-tabs">
        <button data-m="signin" class="${!signup ? 'on' : ''}">Sign in</button>
        <button data-m="signup" class="${signup ? 'on' : ''}">Sign up</button>
      </div>
      <div class="lk-row">
        ${signup ? '<input id="au-name" class="input" placeholder="Display name" autocomplete="name">' : ''}
        <input id="au-email" type="email" class="input" placeholder="Email address" autocomplete="email">
        <input id="au-pass" type="password" class="input" placeholder="Password" autocomplete="${signup ? 'new' : 'current'}-password">
        ${signup ? '<input id="au-pass2" type="password" class="input" placeholder="Confirm password" autocomplete="new-password">' : ''}
        <button id="au-go" class="btn go">${signup ? 'Create account' : 'Sign in'}</button>
        <button id="au-google" class="btn gbtn">${G}<span>Sign in with Google</span></button>
      </div>
      <div class="lk-err" id="au-err"></div>
      <div class="lk-links">
        ${!signup ? '<button id="au-forgot">Forgot password?</button>' : ''}
        <button id="au-offline">Continue offline (this device only)</button>
      </div>`;
    host.querySelector('.lk-tabs [data-m=signin]').addEventListener('click', () => this.showAuth('signin'));
    host.querySelector('.lk-tabs [data-m=signup]').addEventListener('click', () => this.showAuth('signup'));
    const err = host.querySelector('#au-err');
    const go = host.querySelector('#au-go');
    const emailIn = host.querySelector('#au-email');
    const passIn = host.querySelector('#au-pass');
    const busy = (b, text) => { go.disabled = b; go.textContent = text; };
    const submit = async () => {
      err.textContent = '';
      const email = emailIn.value.trim(), pass = passIn.value;
      if (!email || !pass) { err.textContent = 'Enter your email and password.'; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { err.textContent = 'That email address looks invalid — check the format.'; return; }
      if (pass.length < 6) { err.textContent = 'Password must be at least 6 characters (Firebase requirement).'; return; }
      if (signup) {
        const pass2 = host.querySelector('#au-pass2');
        if (pass2 && pass2.value !== pass) { err.textContent = 'Passwords do not match.'; pass2.style.borderColor = 'var(--err)'; return; }
      }
      try {
        busy(true, signup ? 'Creating account…' : 'Signing in…');
        const u = signup ? await Cloud.signUpEmail(email, pass, host.querySelector('#au-name')?.value || '')
          : await Cloud.signInEmail(email, pass);
        busy(true, 'Syncing your files…');
        if (u) await Cloud.enterCloudDesktop(u);
      } catch (e) {
        busy(false, signup ? 'Create account' : 'Sign in');
        err.textContent = Cloud.friendlyError(e);
        if (String(e.code || '').includes('email-already-in-use')) this.showAuth('signin');
      }
    };
    go.addEventListener('click', submit);
    host.querySelector('#au-pass').addEventListener('keydown', e => { if (e.key === 'Enter') submit(); });
    host.querySelector('#au-email').addEventListener('keydown', e => { if (e.key === 'Enter') passIn.focus(); });
    host.querySelector('#au-google').addEventListener('click', async () => {
      err.textContent = '';
      try {
        await Cloud.signInGoogle(); // popup or redirect
      } catch (e) { err.textContent = Cloud.friendlyError(e); }
    });
    host.querySelector('#au-offline').addEventListener('click', () => { LockScreen.hide(); Cloud.enter('guest'); });
    const fg = host.querySelector('#au-forgot');
    if (fg) fg.addEventListener('click', async () => {
      const email = emailIn.value.trim();
      if (!email) { err.textContent = 'Enter your email first, then click "Forgot password".'; return; }
      try { await Cloud.sendReset(email); err.textContent = ''; Notify.toast('Reset email sent', `Check ${email} for a password-reset link.`, 'email'); }
      catch (e) { err.textContent = Cloud.friendlyError(e); }
    });
    (emailIn.focus ? emailIn : passIn).focus();
  };

  Auth.lock = async function () {
    StartMenu.close(); Quick.close(); Notify.close();
    await LockScreen.show();
    if (Cloud.fbUser) {
      // authenticated cloud session → account-chip unlock (Firebase re-auth), NOT a sign-in form
      LockScreen.showLockStage();
    } else if (Cloud.state() === 'available') {
      LockScreen.showAuth();
      const em = $('#au-email');
      if (em && LockScreen._lastEmail) em.value = LockScreen._lastEmail;
    } else LockScreen.renderUsers();
  };

  Auth.signOut = async function () {
    // v3.12: delegate to the ONE centralized logout service — the old second
    // implementation could drift from Power.signOut and swallowed signOut errors.
    return Cloud.logout('auth-api');
  };

  // remember the email typed at the auth screen for faster re-auth / lock
  document.addEventListener('change', e => {
    if (e.target && e.target.id === 'au-email' && e.target.value) LockScreen._lastEmail = e.target.value.trim();
  });

  // Google photo avatars (where the shell renders initials over a gradient)
  const _initials = LockScreen.initials.bind(LockScreen);
  LockScreen.initials = function (u) {
    if (u && u.photoURL) return '';
    return _initials(u);
  };
  const _avatarCss = LockScreen.avatarCss.bind(LockScreen);
  LockScreen.avatarCss = function (u) {
    if (u && u.photoURL) return `${_avatarCss(u)};background-image:url(${u.photoURL});background-size:cover;background-position:center`;
    return _avatarCss(u);
  };
})();
