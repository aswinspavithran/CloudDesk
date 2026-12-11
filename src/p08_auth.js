/* ==================================================================
   CloudDesk — Authentication & lock screen
   Accounts are stored locally per device (IndexedDB). Passwords are
   salted & SHA-256 hashed via WebCrypto. Cloud/backend auth is a
   documented roadmap item (see README).
   ================================================================== */
const Auth = {
  async hash(pw, salt) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + '::' + pw));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  },
  async usernameTaken(username) {
    try { const u = await DB.byIndex('users', 'username', username.toLowerCase()); return u.length > 0; } catch (e) { return false; }
  },
  async signUp({ username, displayName, password, question, answer, hue }) {
    username = username.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{2,20}$/.test(username)) throw new Error('Username must be 2-20 characters (letters, numbers, . _ -)');
    if (await this.usernameTaken(username)) throw new Error('That username is already taken on this device');
    const salt = uid();
    const rec = {
      id: uid(), username, displayName: (displayName || username).trim() || username,
      salt, passHash: password ? await this.hash(password, salt) : null,
      question: password ? (question || '') : '', answer: password ? (answer || '').trim().toLowerCase() : '',
      avatarHue: hue ?? Math.floor(Math.random() * 360), quotaBytes: 250 * 1024 * 1024, settings: { ...DEFAULT_SETTINGS },
      createdAt: Date.now(),
    };
    await DB.put('users', rec);
    return rec;
  },
  async signIn(username, password) {
    username = username.trim().toLowerCase();
    const [user] = await DB.byIndex('users', 'username', username);
    if (!user) throw new Error('No account with that name on this device');
    if (user.passHash) {
      const h = await this.hash(password || '', user.salt);
      if (h !== user.passHash) throw new Error('Incorrect password');
    }
    return user;
  },
  async resetPassword(username, answer, newPassword) {
    const [user] = await DB.byIndex('users', 'username', username.trim().toLowerCase());
    if (!user || !user.passHash) throw new Error('That account does not use a password');
    if ((user.answer || '') !== (answer || '').trim().toLowerCase()) throw new Error('Security answer does not match');
    user.passHash = await this.hash(newPassword, user.salt);
    await DB.put('users', user);
    return user;
  }
};

const LockScreen = {
  el: null, stage: 'clock', pendingUser: null,
  init() {
    this.el = $('#lock');
    $('#lk-go').addEventListener('click', () => this.tryPass());
    $('#lk-pass').addEventListener('keydown', e => { if (e.key === 'Enter') this.tryPass(); });
    $('#lk-back').addEventListener('click', () => this.renderUsers());
    $('#lk-forgot').addEventListener('click', () => this.forgot());
  },
  async show() {
    const bootEl = $('#boot');
    if (bootEl) bootEl.style.display = 'none';
    // locking preserves the session: open windows stay alive behind the lock overlay
    // (spec: Lock keeps applications and window positions; restart/shutdown handle closing)
    $('#desktop').classList.remove('show');
    this.el.classList.add('show');
    this.el.classList.remove('stage2');
    this.stage = 'clock';
    this.tick();
    this._tick = setInterval(() => this.tick(), 15000);
    this.wakeHandler = () => this.renderUsers();
    this.el.addEventListener('click', this.wakeHandler, { once: true });
    this.keyHandler = () => this.renderUsers();
    this.el.addEventListener('keydown', this.keyHandler, { once: true });
    // preload users list
    this.users = await DB.all('users');
  },
  hide() {
    this.el.classList.remove('show');
    this.el.removeEventListener('click', this.wakeHandler);
    clearInterval(this._tick);
    $('#desktop').classList.add('show');
  },
  tick() {
    const d = new Date();
    // lock clock: honor the user's 12/24-hour preference (cached; local timezone kept)
    (async () => {
      try {
        if (window.__lkFmt === undefined) window.__lkFmt = (await KV.get('lockSettings', {})).clock24 ? '24h' : '12h';
        $('#lk-time').textContent = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: window.__lkFmt !== '24h' });
      } catch (e) { $('#lk-time').textContent = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); }
    })();
    $('#lk-date').textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  },
  avatarCss(u) {
    const h = (u && u.avatarHue) ?? 210;
    return `background:linear-gradient(135deg,hsl(${h} 70% 55%),hsl(${(h + 40) % 360} 75% 45%))`;
  },
  initials(u) {
    return (u.displayName || u.username || '?').trim().slice(0, 1).toUpperCase();
  },
  async renderUsers() {
    if (this.stage === 'login') return;
    this.el.classList.remove('stage-login');
    this.el.removeEventListener('click', this.wakeHandler);
    this.el.classList.add('stage2');
    this.stage = 'users';
    const users = await DB.all('users');
    const host = $('#lk-users');
    host.innerHTML = ''; host.style.display = 'flex';
    for (const u of users) {
      const card = el('div', 'lk-ucard');
      card.innerHTML = `<div class="lk-avatar" style="${this.avatarCss(u)}">${this.initials(u)}</div><span>${esc(u.displayName)}</span>${u.passHash ? '<small>' + ic('lock', 10) + '</small>' : ''}`;
      card.addEventListener('click', () => this.pickUser(u));
      host.appendChild(card);
    }
    const guest = el('div', 'lk-ucard');
    guest.innerHTML = `<div class="lk-avatar" style="background:linear-gradient(135deg,#64748b,#475569)">${ic('user', 30)}</div><span>Guest</span><small>no password</small>`;
    guest.addEventListener('click', () => this.enter('guest'));
    host.appendChild(guest);
    const add = el('div', 'lk-ucard');
    add.innerHTML = `<div class="lk-avatar" style="background:rgba(255,255,255,.18)">${ic('plus', 28)}</div><span>Add user</span>`;
    add.addEventListener('click', () => this.signUpDialog());
    host.appendChild(add);
  },
  pickUser(u) {
    this.pendingUser = u;
    this.stage = 'login';
    this.el.classList.add('stage-login');
    $('#lk-users').style.display = 'none';
    $('#lk-login').style.display = 'flex';
    $('#lk-av').textContent = this.initials(u);
    $('#lk-av').setAttribute('style', this.avatarCss(u));
    $('#lk-uname').textContent = u.displayName;
    $('#lk-err').textContent = '';
    const row = $('#lk-pass');
    if (u.passHash) { row.style.display = ''; row.value = ''; row.focus(); }
    else { row.style.display = 'none'; this.enter(u.id); }
  },
  async tryPass() {
    const u = this.pendingUser;
    if (!u) return;
    try {
      const fresh = await Auth.signIn(u.username, $('#lk-pass').value);
      this.enter(fresh.id);
    } catch (e) {
      $('#lk-err').textContent = e.message;
      $('#lk-pass').classList.add('shake');
      setTimeout(() => $('#lk-pass').classList.remove('shake'), 400);
    }
  },
  forgot() {
    const u = this.pendingUser;
    if (!u || !u.passHash) { Notify.toast('Password reset', 'This account does not use a password.'); return; }
    Modal.open({
      title: 'Reset password',
      body: `<p style="margin-bottom:6px">Security question: <b>${esc(u.question || '(no question was set)')}</b></p>
        <input class="input" id="rs-ans" placeholder="Your answer">
        <input class="input" id="rs-new" type="password" placeholder="New password (min 4 chars)">
        <p style="font-size:11px;margin-top:8px">Accounts are stored on this device only. Cloud account recovery is part of the backend roadmap.</p>`,
      buttons: [{ label: 'Cancel' }, { label: 'Reset', primary: true, onClick: async close => {
        try {
          await Auth.resetPassword(u.username, $('#rs-ans').value, $('#rs-new').value);
          close(); Notify.toast('Password reset', 'Sign in with your new password.');
        } catch (e) { $('#rs-ans').style.borderColor = 'var(--err)'; $('#lk-err').textContent = ''; alert(e.message); }
      } }]
    });
  },
  async signUpDialog() {
    Modal.open({
      title: 'Create a CloudDesk account',
      wide: true,
      body: `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <input class="input" id="su-user" placeholder="Username (e.g. alex)">
          <input class="input" id="su-name" placeholder="Display name (e.g. Alex Kim)">
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <input class="input" id="su-pass" type="password" placeholder="Password (optional)">
          <input class="input" id="su-hue" type="number" min="0" max="359" placeholder="Avatar colour (0-359)" title="Hue">
        </div>
        <input class="input" id="su-q" placeholder="Security question (required if password set)">
        <input class="input" id="su-a" placeholder="Security answer (required if password set)">
        <p style="font-size:11px;margin-top:8px">Accounts live on this device with private, isolated storage. Cloud sync across devices is pending backend configuration.</p>`,
      buttons: [{ label: 'Cancel' }, { label: 'Create account', primary: true, onClick: async close => {
        try {
          const u = await Auth.signUp({
            username: $('#su-user').value, displayName: $('#su-name').value, password: $('#su-pass').value,
            question: $('#su-q').value, answer: $('#su-a').value, hue: parseInt($('#su-hue').value) || undefined,
          });
          await seedUserFiles(u);
          close();
          this.pickUser(u);
        } catch (e) { alert(e.message); }
      } }]
    });
  },
  async enter(userId) {
    if (userId === 'guest') {
      let guest = (await DB.all('users')).find(u => u.username === 'guest');
      if (!guest) {
        guest = { id: uid(), username: 'guest', displayName: 'Guest', salt: uid(), passHash: null, question: '', answer: '',
          avatarHue: 210, quotaBytes: 250 * 1024 * 1024, settings: { ...DEFAULT_SETTINGS }, createdAt: Date.now() };
        await DB.put('users', guest);
        await seedUserFiles(guest);
      }
      userId = guest.id;
    }
    State.user = await DB.get('users', userId);
    State.settings = Object.assign({}, DEFAULT_SETTINGS, State.user.settings || {});
    State.settings.volume = State.settings.volume ?? 0.8;
    applySettings();
    await FS.ensureRoots();
    localStorage.setItem('cd:lastUser', userId);
    this.hide();
    DesktopUI.render();
    Taskbar.render();
    Widgets.render();
    Notify.init();
    Apps.ensureInstalledDefaults();
    const _nm = (typeof Cloud !== 'undefined' && Cloud.niceName) ? Cloud.niceName() : State.user.displayName;
    Notify.toast(_nm ? `Welcome, ${esc(_nm)}` : 'Welcome to Cloud Desk', 'CloudDesk is ready.', 'logo');
    if (window.__purgeOldTrash) window.__purgeOldTrash().catch(() => {});
  },
  async lock() { StartMenu.close(); Quick.close(); await this.show(); },
  async signOut() {
    StartMenu.close(); Quick.close();
    localStorage.removeItem('cd:lastUser');
    State.user = null;
    await this.show();
  }
};

/* Seed a fresh account with folders + a welcome file */
async function seedUserFiles(user) {
  const prev = State.user;
  State.user = user;
  try {
    const roots = await FS.ensureRoots();
    const welcome = `Welcome to CloudDesk!\n\nCloudDesk is your desktop in the browser. A few pointers:\n\n
- Double-click desktop icons to open apps; drag them to arrange your desktop.\n
- Right-click the desktop for wallpaper, new folders and more.\n
- File Explorer stores everything in persistent browser storage (IndexedDB) —\n  your files are still here after you close the tab.\n
- The Recycle Bin keeps deleted files until you empty it.\n
- Settings -> Personalisation has light/dark themes and wallpapers.\n
- CloudDesk App Store installs extra apps like Sticky Notes, Terminal and 2048.\n\n
Enjoy your new desktop!\n— The CloudDesk team`;
    const wblob = new Blob([welcome], { type: 'text/plain' });
    await FS.addFile(roots.Desktop, 'Welcome.txt', wblob, { skipWhitelist: true });
    const csv = `Item,Quantity,Unit price,Total\nKeyboard,3,29.9,89.7\nMonitor,2,149.5,299\nUSB-C dock,4,54,216\nLaptop stand,6,22.5,135\nHeadset,2,88.5,177`;
    await FS.addFile(roots.Documents, 'Orders.csv', new Blob([csv], { type: 'text/csv' }), { skipWhitelist: true });
    const note = `Meeting notes — project kickoff\n\n- Kick off CloudDesk rollout next Monday\n- Owners: Alex (docs), Sam (training)\n- Review in two weeks`;
    await FS.addFile(roots.Documents, 'Notes.txt', new Blob([note], { type: 'text/plain' }), { skipWhitelist: true });
  } finally {
    State.user = prev;
  }
}
