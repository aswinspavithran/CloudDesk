/* ==================================================================
   CloudDesk v3.11 — CloudChat, redesigned WhatsApp-style
   · Unified conversation list (1:1 + groups): avatars, last-message
     preview with "You:" prefix, timestamps, unread pills, online dots
   · Chat view: wallpapered thread, tailed bubbles, ticks (✓ sent,
     ✓✓ read), reply quotes, reactions, context menu, emoji palette
   · Storage saver: every message carries expiresAt = next local
     midnight; any participant's client sweeps expired/overnight
     messages (batched deletes) — no Cloud Functions needed. A banner
     tells both sides: "Messages auto-delete every night at 12:00 AM".
   · Read receipts write-back: opening a chat marks visible messages
     read (readBy arrayUnion) so the peer sees ✓✓.
   · Presence (meta.lastActive heartbeat), typing indicator, WebRTC
     calls, block, report, notifications — all preserved from v3.10.
   ================================================================== */

const Chat = {
  _seenLast: {},
  fab: null, panelWin: null, unsub: [], _typingT: null, _lastSearch: 0, _notifPref: null,
  _sweepT: null,

  ok() { return Cloud && Cloud.ok && State.user && State.user.cloud; },

  /* ---------------- midnight expiry (storage saver) ---------------- */
  // Next local midnight as a Firestore Timestamp.
  nextMidnight() {
    const d = new Date();
    d.setHours(24, 0, 0, 0);
    return firebase.firestore.Timestamp.fromDate(d);
  },

  // Delete messages whose retention has lapsed: expiresAt <= now (v3.11
  // docs) or created before today 00:00 (covers pre-v3.11 docs without
  // the field). Batched, honest, participants-only — rules authorize it.
  async sweepExpired(convId) {
    if (!this.ok()) return 0;
    const coll = Cloud.db.collection('conversations').doc(convId).collection('messages');
    const now = firebase.firestore.Timestamp.now();
    const today0 = firebase.firestore.Timestamp.fromDate(new Date(new Date().setHours(0, 0, 0, 0)));
    const refs = new Map();
    const grabs = [
      coll.where('expiresAt', '<=', now).limit(300).get().catch(() => null),
      coll.where('createdAt', '<', today0).limit(300).get().catch(() => null),
    ];
    const snaps = await Promise.all(grabs);
    snaps.forEach(s => { if (s) s.forEach(d => refs.set(d.id, d.ref)); });
    if (!refs.size) return 0;
    let deleted = 0;
    const arr = [...refs.values()];
    for (let i = 0; i < arr.length; i += 400) {
      const batch = Cloud.db.batch();
      arr.slice(i, i + 400).forEach(r => batch.delete(r));
      try { await batch.commit(); deleted += Math.min(400, arr.length - i); } catch (e) { break; }
    }
    return deleted;
  },

  /* ---------------- FAB ---------------- */
  initFab() {
    if (this.fab) return;
    const f = el('div', 'chat-fab');
    f.id = 'chat-fab';
    f.innerHTML = `<button title="CloudChat">${ic('user', 20)}</button><span class="chat-badge" style="display:none">0</span>`;
    document.body.appendChild(f);
    this.fab = f;
    f.querySelector('button').addEventListener('click', () => this.open());
    // draggable FAB (kept clear of taskbar / keyboard-mouse controls)
    const btn = f.querySelector('button');
    let drag = null;
    btn.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, moved: false }; });
    document.addEventListener('pointermove', e => {
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 8) {
        drag.moved = true;
        const r = f.getBoundingClientRect();
        f.style.right = 'auto'; f.style.bottom = 'auto';
        f.style.left = clamp(r.left + dx, 8, innerWidth - r.width - 8) + 'px';
        f.style.top = clamp(r.top + dy, 8, innerHeight - r.height - 70) + 'px';
        drag.x = e.clientX; drag.y = e.clientY;
      }
    });
    document.addEventListener('pointerup', () => { drag = null; });
    document.addEventListener('cd-mode-changed', () => {
      const mobile = document.body.dataset.mode === 'mobile';
      f.classList.toggle('mob', mobile);
    });
  },

  async setBadge(n) {
    if (!this.fab) return;
    const b = this.fab.querySelector('.chat-badge');
    b.style.display = n > 0 ? 'flex' : 'none';
    b.textContent = n > 99 ? '99+' : n;
    if (n > 0 && this._notifPref) { try { new Notification('CloudChat', { body: n + ' unread message' + (n > 1 ? 's' : '') }); } catch (e) { /* permission not granted */ } }
  },

  /* ---------------- username ---------------- */
  myUsername: null,
  usernameDoc() { return Cloud.db.collection('usernames').doc(this.myUsername ? this.myUsername.toLowerCase() : (State.user.usernameLowercase || State.user.username || '').toLowerCase()); },

  async loadUsername() {
    if (!this.ok()) return null;
    // cached on the profile?
    try {
      const prof = await Cloud.db.collection('users').doc(State.user.id).get();
      const u2 = prof.exists && prof.data().username;
      if (u2) { this.myUsername = u2; return u2; }
    } catch (e) { console.warn('profile read:', e && e.code); }
    // local KV cache
    try { const c = await KV.get('chatUsername', null); if (c) { this.myUsername = c; return c; } } catch (e) { /* ignore */ }
    return null;
  },

  async checkAvailable(name) {
    name = name.toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(name)) return { ok: false, why: 'Use 3–20 lowercase letters, numbers or underscores.' };
    if (['admin', 'administrator', 'system', 'clouddesk', 'support', 'moderator', 'root', 'owner'].includes(name)) return { ok: false, why: 'That name is reserved for the system.' };
    try {
      const d = await Cloud.db.collection('usernames').doc(name).get();
      if (d.exists) return { ok: false, why: 'That username is taken.', code: 'taken' };
      return { ok: true };
    } catch (e) {
      const code = e.code || 'network';
      const friendly = {
        'permission-denied': 'Firestore denied the check (permission-denied). Publish the v3.11 rules: Firebase Console → Firestore Database → Rules → paste → Publish.',
        'unauthenticated': 'Sign in first, then check a username.',
        'unavailable': 'CloudDesk could not reach the name service. Check your connection and try again.',
        'deadline-exceeded': 'The name service timed out. Try again.',
        'invalid-argument': 'Invalid name request — use 3–20 lowercase letters, numbers or underscores.'
      }[code];
      return { ok: false, why: friendly || 'Could not check availability. Try again.', retry: true, code };
    }
  },

  async reserveUsername(name) {
    name = name.toLowerCase();
    // atomic server-side reservation: Firestore transaction on the usernames doc
    const ref = Cloud.db.collection('usernames').doc(name);
    const uid2 = State.user.id;
    await Cloud.db.runTransaction(async tx => {
      const d = await tx.get(ref);
      if (d.exists) throw new Error('That username was just taken — pick another.');
      tx.set(ref, { uid: uid2, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
    });
    await Cloud.db.collection('users').doc(uid2).set({
      username: name, usernameLowercase: name, updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    this.myUsername = name;
    try { await KV.set('chatUsername', name); } catch (e) { /* ignore */ }
    return name;
  },

  /* ---------------- search ---------------- */
  async searchUsers(term) {
    term = (term || '').trim().toLowerCase();
    if (!term || !this.ok()) return [];
    const now = Date.now();
    if (now - this._lastSearch < 400) return []; // client-side rate limit
    this._lastSearch = now;
    const results = [];
    if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(term)) {
      // email → SHA-256 hash → emails/{hash} exact-get only (rules deny list queries)
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(term));
      const hash = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
      try {
        const d = await Cloud.db.collection('emails').doc(hash).get();
        if (d.exists && d.data().uid !== State.user.id) {
          results.push({ uid: d.data().uid, username: d.data().username, displayName: d.data().displayName || d.data().username });
        }
      } catch (e) { console.warn('email lookup:', e && e.code); }
      return results;
    }
    try {
      const d = await Cloud.db.collection('usernames').doc(term).get();
      if (d.exists && d.data().uid !== State.user.id) {
        const pub = d.data();
        results.push({ uid: pub.uid, username: term, displayName: pub.displayName || term });
        if (!pub.displayName) {
          try {
            const prof = await Cloud.db.collection('users').doc(pub.uid).get();
            if (prof.exists && prof.data().displayName) results[0].displayName = prof.data().displayName;
          } catch (e2) { /* rules deny foreign profiles — fine, username is enough */ }
        }
      }
    } catch (e) { console.warn('username lookup:', e && e.code); }
    return results;
  },

  /* ---------------- conversations ---------------- */
  convId(otherUid) { return [State.user.id, otherUid].sort().join('__'); },

  avatarStyle(nameOrUid) {
    const hues = ['#25d366', '#34b7f1', '#a78bfa', '#f59e0b', '#ef6c6c', '#2dd4bf', '#7c9cf5', '#e879f9'];
    let h = 0; const s2 = String(nameOrUid || 'u');
    for (let i = 0; i < s2.length; i++) h = (h * 31 + s2.charCodeAt(i)) >>> 0;
    return hues[h % hues.length];
  },

  async openWith(other) {
    const id = this.convId(other.uid);
    const ref = Cloud.db.collection('conversations').doc(id);
    try {
      const d = await ref.get();
      if (!d.exists) {
        await ref.set({
          participantIds: [State.user.id, other.uid].sort(),
          participantUsernames: { [State.user.id]: this.myUsername, [other.uid]: other.username },
          createdAt: firebase.firestore.FieldValue.serverTimestamp(),
          lastMessage: '', lastMessageFrom: '', lastMessageAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
      }
    } catch (e) {
      Notify.toast('Chat unavailable', (e.code === 'permission-denied'
        ? 'Firestore denied this (permission-denied). Publish the v3.11 rules: Firebase Console → Firestore Database → Rules → paste → Publish.'
        : esc(e.message || 'Firestore error')), 'alert');
      return;
    }
    this.showConversation(id, other);
  },

  showConversation(convId, other) {
    if (this._onConv) { this._onConv(convId, other); }
    else this.pendingConv = { convId, other };
  },

  async markRead(convId) {
    try {
      await Cloud.db.collection('conversations').doc(convId).collection('meta').doc(State.user.id).set({ lastReadAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
      // feed the unread badge: lastRead map on the conversation doc itself
      await Cloud.db.collection('conversations').doc(convId).set({ ['lastRead.' + State.user.id]: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
    } catch (e) { console.warn('read meta:', e && e.code); }
  },

  async sendMessage(convId, text, otherUid) {
    text = (text || '').trim().slice(0, 2000);
    if (!text) return;
    const ref = Cloud.db.collection('conversations').doc(convId).collection('messages').doc();
    await ref.set({
      senderId: State.user.id,
      text,
      messageType: 'text',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      readBy: [State.user.id],
      expiresAt: this.nextMidnight(),
    });
    await Cloud.db.collection('conversations').doc(convId).set({
      lastMessage: text.slice(0, 120), lastMessageFrom: State.user.id,
      lastMessageAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  },

  /* unread badge listener (lightweight: conversations where I am a participant) */
  watchUnread() {
    if (!this.ok() || this._unreadUnsub) return;
    try {
      this._unreadUnsub = Cloud.db.collection('conversations').where('participantIds', 'array-contains', State.user.id)
        .onSnapshot(snap => {
          let total = 0;
          snap.forEach(d => {
            const c = d.data();
            if (c.lastMessageFrom && c.lastMessageFrom !== State.user.id) {
              const lm = c.lastMessageAt && c.lastMessageAt.toMillis ? c.lastMessageAt.toMillis() : 0;
              const lrRaw = c.lastRead && c.lastRead[State.user.id];
              const lr = lrRaw && lrRaw.toMillis ? lrRaw.toMillis() : (typeof lrRaw === 'number' ? lrRaw : 0);
              if (lm > lr) total++;
            }
          });
          this.setBadge(total);
        }, err => console.warn('unread watch:', err.code));
      this.unsub.push(this._unreadUnsub);
    } catch (e) { console.warn('unread watch failed:', e); }
  },

  unsubscribeAll() {
    this.unsub.forEach(u => { try { u(); } catch (e) { /* ignore */ } });
    this.unsub = []; this._unreadUnsub = null;
    if (this._sweepT) { clearInterval(this._sweepT); this._sweepT = null; }
    if (typeof ChatPlus !== 'undefined' && ChatPlus.unsubscribeAll) ChatPlus.unsubscribeAll();
  },

  /* ---------------- main panel (a real CloudDesk window) ---------------- */
  open() {
    if (!State.user) { LockScreen.showAuth('signin'); return; }
    if (!this.ok()) { Notify.toast('Chat needs a cloud session', 'Sign in with email or Google to chat — guest/local accounts have no shared directory.', 'alert'); return; }
    Apps.open('chat');
  },

  async setupGate() {
    const uname = await this.loadUsername();
    if (uname) return true;
    return false;
  },
};

/* ================= chat app window (WhatsApp-style) ================= */
Apps.register({
  id: 'chat', name: 'CloudChat', icon: 'user', color: 'linear-gradient(135deg,#25d366,#128c7e)',
  cat: 'Communication', desc: 'WhatsApp-style chat for CloudDesk users: real-time messages, voice notes, files, groups, calls. Messages auto-delete nightly at 12:00 AM to save storage.', w: 900, h: 600, single: true, core: true,
  factory(body, win) {
    let convId = null, other = null, convUnsub = null, convDocUnsub = null;
    body.innerHTML = `
      <div class="app ch-body" style="padding:0">
        <div class="ch-side" data-a="side"></div>
        <div class="ch-main" data-a="main"><div class="ch-empty">${ic('user', 34)}<b>CloudChat</b><p>Select a chat, or search for a person by username or email to start talking.</p></div></div>
      </div>`;
    const side = body.querySelector('[data-a=side]');
    const main = body.querySelector('[data-a=main]');
    const isMobile = () => document.body.dataset.mode === 'mobile';

    async function boot() {
      const uname = await Chat.loadUsername();
      if (!uname) { drawUsernameSetup(); return; }
      drawList();
      if (Chat.pendingConv) { const pc = Chat.pendingConv; Chat.pendingConv = null; Chat.openWith(pc.other); }
    }

    /* ---------- username setup screen ---------- */
    function drawUsernameSetup() {
      side.innerHTML = `
        <div class="ch-setup">
          <h3>Welcome to CloudChat</h3>
          <p>Pick a unique username so other CloudDesk users can find you and start conversations.</p>
          <input class="input" data-a="un" placeholder="e.g. sky_walker" maxlength="20" autocomplete="off">
          <div class="ch-avail" data-a="avail"></div>
          <button class="btn primary" data-a="save" disabled>Save username</button>
          <p class="ch-note">Lowercase letters, numbers and underscores · 3–20 characters · reserved atomically so nobody can take it twice · never used as a login credential.</p>
        </div>`;
      const inp = side.querySelector('[data-a=un]'), avail = side.querySelector('[data-a=avail]'), save = side.querySelector('[data-a=save]');
      let valid = null, t = null;
      inp.addEventListener('input', () => {
        clearTimeout(t);
        const v = inp.value.trim().toLowerCase();
        valid = null; save.disabled = true;
        if (!v) { avail.textContent = ''; return; }
        avail.textContent = 'Checking username…';
        t = setTimeout(async () => {
          const r = await Chat.checkAvailable(v);
          valid = r.ok ? v : null;
          avail.innerHTML = r.ok ? '<span style="color:var(--ok,#16a34a)">✓ Username available</span>'
            : (r.code === 'taken' || /taken/i.test(r.why || '') ? '<span style="color:var(--err,#dc2626)">✗ Username already taken</span>'
            : `<span style="color:var(--err,#dc2626)">✗ ${esc(r.why)}</span>`);
          save.disabled = !r.ok;
        }, 350);
      });
      save.addEventListener('click', async () => {
        if (!valid) return;
        save.disabled = true; save.textContent = 'Reserving…';
        try {
          await Chat.reserveUsername(valid);
          Notify.toast('Username created', `You are @${valid} on CloudDesk.`, 'check');
          drawList();
        } catch (e) {
          save.disabled = false; save.textContent = 'Save username';
          avail.innerHTML = `<span style="color:var(--err,#dc2626)">✗ ${esc(e.message)}</span>`;
        }
      });
      setTimeout(() => inp.focus(), 50);
    }

    /* ---------- sidebar: header + search + conversations ---------- */
    async function drawList() {
      side.innerHTML = `
        <div class="ch-side-head">
          <span class="ch-ava" style="background:${Chat.avatarStyle(State.user.id)}">${esc((Chat.myUsername || 'u')[0].toUpperCase())}</span>
          <div class="ch-side-me"><b>@${esc(Chat.myUsername || '')}</b><small>CloudChat · auto-delete nightly</small></div>
          <button class="ibtn" data-a="newgroup" title="New group">${ic('users', 16)}</button>
          <button class="ibtn" data-a="blocklist" title="Blocked users">${ic('lock', 15)}</button>
        </div>
        <div class="ch-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg><input data-a="q" placeholder="Search username or email"></div>
        <div class="ch-results" data-a="results" style="display:none"></div>
        <div class="ch-convs" data-a="convs"></div>
        <div class="ch-foot">🕒 Messages auto-delete daily at <b>12:00 AM</b></div>`;
      const convsEl = side.querySelector('[data-a=convs]');
      const q = side.querySelector('[data-a=q]');
      const resEl = side.querySelector('[data-a=results]');
      q.addEventListener('input', async () => {
        const term = q.value.trim();
        if (!term) { resEl.style.display = 'none'; return; }
        const r = await Chat.searchUsers(term);
        resEl.style.display = '';
        resEl.innerHTML = r.length ? r.map(u2 => `<div class="ctx-item" data-uid="${esc(u2.uid)}" data-un="${esc(u2.username)}" data-dn="${esc(u2.displayName || u2.username)}">
            <span class="ch-ava sm" style="background:${Chat.avatarStyle(u2.uid)}">${esc((u2.username || 'u')[0].toUpperCase())}</span>
            <span style="flex:1;margin-left:10px;min-width:0"><b style="font-size:12.5px">@${esc(u2.username)}</b><br><small style="color:var(--text-3)">${esc(u2.displayName || '')}</small></span>
            <button class="btn sm primary" data-msg>Chat</button></div>`).join('')
          : '<div class="ctx-item" style="color:var(--text-3)">No CloudDesk user found for that username/email.</div>';
        resEl.querySelectorAll('[data-uid]').forEach(row => row.querySelector('[data-msg]').addEventListener('click', () => {
          resEl.style.display = 'none'; q.value = '';
          Chat.openWith({ uid: row.dataset.uid, username: row.dataset.un, displayName: row.dataset.dn });
        }));
      });
      // unified conversation list — real-time
      if (Chat._convUnsub) { try { Chat._convUnsub(); } catch (e) { /* ignore */ } }
      Chat._convUnsub = Cloud.db.collection('conversations').where('participantIds', 'array-contains', State.user.id)
        .onSnapshot(snap => {
          const rows = [];
          snap.forEach(d => {
            const c = d.data();
            const ids = c.participantIds || [];
            if (!ids.includes(State.user.id)) return;
            if (c.isGroup && ids.length < 2) return;
            const otherId = c.isGroup ? null : ids.find(p => p !== State.user.id);
            if (!c.isGroup && !otherId) return;
            const lmAt = c.lastMessageAt && c.lastMessageAt.toMillis ? c.lastMessageAt.toMillis() : 0;
            const lrRaw = c.lastRead && c.lastRead[State.user.id];
            const lr = lrRaw && lrRaw.toMillis ? lrRaw.toMillis() : (typeof lrRaw === 'number' ? lrRaw : 0);
            const unread = c.lastMessageFrom && c.lastMessageFrom !== State.user.id && lmAt > lr ? 1 : 0;
            rows.push({
              id: d.id, isGroup: !!c.isGroup, otherId,
              name: c.isGroup ? (c.name || 'Group') : '@' + ((c.participantUsernames || {})[otherId] || 'user'),
              last: c.lastMessage || '', fromMe: c.lastMessageFrom === State.user.id,
              at: lmAt, unread, usernames: c.participantUsernames || {},
            });
          });
          // notification pass: peer sent a new lastMessage while we were not looking
          rows.forEach(r2 => {
            if (!r2.last || r2.isGroup) return;
            const prev = Chat._seenLast[r2.id];
            if (prev && prev !== r2.last && !r2.fromMe) Chat2.notifyIncoming(r2.name, r2.name, r2.last);
            Chat._seenLast[r2.id] = r2.last;
          });
          rows.sort((a, b) => b.at - a.at);
          if (!rows.length) {
            convsEl.innerHTML = `<div class="ch-emptylist">No chats yet.<br>Search a username above to start one — or create a group with the 👥 button.</div>`;
          } else {
            convsEl.innerHTML = rows.map(r2 => {
              const ava = r2.isGroup
                ? `<span class="ch-ava" style="background:linear-gradient(135deg,#7c9cf5,#2f6feb)">${ic('users', 15)}</span>`
                : `<span class="ch-ava" style="background:${Chat.avatarStyle(r2.otherId)}">${esc((r2.name.replace('@', '') || 'u')[0].toUpperCase())}</span>`;
              const time = r2.at ? Chat2.fmtTime(r2.at) : '';
              return `<div class="ch-item ${r2.id === convId ? 'on' : ''}" data-c="${r2.id}" data-g="${r2.isGroup ? 1 : 0}" data-o="${esc(r2.otherId || '')}" data-n="${esc(r2.name)}">
                ${ava}
                <span class="ch-item-mid"><span class="ch-item-top"><b>${esc(r2.name)}</b><small class="${r2.unread ? 'hot' : ''}">${time}</small></span>
                <span class="ch-item-bot"><small>${r2.fromMe ? '<i class="you">You:</i> ' : ''}${esc(r2.last || (r2.isGroup ? 'New group' : 'Say hello 👋'))}</small>${r2.unread ? '<span class="ch-unread">1</span>' : ''}</span></span>
              </div>`;
            }).join('');
          }
          convsEl.querySelectorAll('[data-c]').forEach(row => row.addEventListener('click', () => {
            if (row.dataset.g === '1') Chat.openGroupConv(row.dataset.c, row.dataset.n);
            else Chat.openWith({ uid: row.dataset.o, username: row.dataset.n, displayName: row.dataset.n });
          }));
          // midnight sweep for every conversation I am in (cheap: one query each)
          rows.slice(0, 10).forEach(r2 => Chat.sweepExpired(r2.id));
        }, err => {
          convsEl.innerHTML = `<div class="ch-emptylist" style="color:var(--err,#dc2626)">Cannot load chats (${esc(err.code || 'error')}).<br><b>Fix:</b> publish the v3.11 rules — Firebase Console → Firestore Database → Rules → paste → Publish.</div>`;
        });
      side.querySelector('[data-a=newgroup]').addEventListener('click', () => ChatPlus.newGroupModal(() => {}));
      side.querySelector('[data-a=blocklist]').addEventListener('click', openBlocklist);
    }

    async function isBlocked(otherUid) {
      try {
        const d = await Cloud.db.collection('users').doc(State.user.id).collection('blocks').doc(otherUid).get();
        return d.exists;
      } catch (e) { return false; }
    }

    /* ---------- conversation view ---------- */
    Chat._onConv = async (id, o) => {
      convId = id; other = o;
      if (isMobile()) body.classList.add('chat-open');
      if (await isBlocked(o.uid)) { main.innerHTML = `<div class="ch-empty">${ic('lock', 30)}<b>You blocked this user</b><p>Unblock them to exchange messages.</p></div>`; return; }
      main.innerHTML = `
        <div class="ch-c-head">
          <button class="ibtn ch-back" data-a="back">${ic('arrow-left', 15)}</button>
          <span class="ch-ava" style="background:${Chat.avatarStyle(o.uid || id)}">${esc((o.username || 'c')[0].toUpperCase())}</span>
          <div style="flex:1;min-width:0"><b>@${esc(o.username)}</b><br><small class="ch-presence" data-a="presence" style="color:var(--text-3)">connecting…</small></div>
          <button class="ibtn" data-a="callaudio" title="Voice call (WebRTC + STUN; TURN may be needed on strict NATs)">${ic('phone', 14)}</button>
          <button class="ibtn" data-a="callvideo" title="Video call (WebRTC)">${ic('video', 14)}</button>
          <button class="ibtn" data-a="block" title="Block user">${ic('lock', 14)}</button>
          <button class="ibtn" data-a="report" title="Report abuse">${ic('flag', 14)}</button>
        </div>
        <div class="ch-expiry">${ic('clock', 12)} Messages auto-delete every night at <b>12:00 AM</b> — storage saver. Nothing stays past midnight.</div>
        <div class="ch-msgs" data-a="msgs"></div>
        <div class="ch-typing" data-a="typing" style="display:none"></div>
        <div data-a="replychip" class="ch-replychip" style="display:none">
          <span data-a="replytxt" style="flex:1;min-width:0"></span>
          <button class="ibtn" data-a="replyx" title="Cancel reply">${ic('x', 12)}</button>
        </div>
        <div class="ch-input">
          <button class="ibtn" data-a="emoji" title="Emoji">${ic('smile', 16)}</button>
          <button class="ibtn" data-a="attach" title="Attach file">${ic('paperclip', 15)}</button>
          <textarea class="ch-ta" data-a="text" rows="1" placeholder="Type a message" maxlength="2000"></textarea>
          <button class="ibtn" data-a="mic" title="Voice message">${ic('mic', 15)}</button>
          <button class="ch-sendbtn" data-a="send" title="Send">${ic('send', 15)}</button>
        </div>
        <div class="emoji-pick ch-emoji" data-a="emojipick"></div>`;
    main.querySelector('[data-a=back]').addEventListener('click', () => {
        body.classList.remove('chat-open');
        convId = null; other = null;
        main.innerHTML = `<div class="ch-empty">${ic('user', 34)}<b>CloudChat</b><p>Select a chat on the left, or search for someone to start talking.</p></div>`;
        if (convUnsub) { try { convUnsub(); } catch (e) {} convUnsub = null; }
        if (convDocUnsub) { try { convDocUnsub(); } catch (e) {} convDocUnsub = null; }
        Chat2.stopPresence(); if (Chat2._presUnsub) { try { Chat2._presUnsub(); } catch (e) {} }
        Chat2.Calls.stop();
      });
      main.querySelector('[data-a=block]').addEventListener('click', async () => {
        if (await Modal.confirm('Block @' + o.username + '?', 'They will not be able to message you and you will not see their messages. You can unblock anytime.', true)) {
          await Cloud.db.collection('users').doc(State.user.id).collection('blocks').doc(o.uid).set({ username: o.username, at: Date.now() });
          Notify.toast('Blocked', '@' + o.username + ' is blocked.', 'lock');
          Chat._onConv(convId, o);
        }
      });
      main.querySelector('[data-a=report]').addEventListener('click', async () => {
        const why = await Modal.prompt('Report abuse', 'Briefly describe the problem (stored privately for review).');
        if (!why) return;
        try {
          await Cloud.db.collection('abuseReports').add({ reporter: State.user.id, reported: o.uid, conversation: convId, why, at: firebase.firestore.FieldValue.serverTimestamp() });
          Notify.toast('Reported', 'Thank you — the report was recorded privately.', 'check');
        } catch (e) { Notify.toast('Report failed', esc(e.message), 'alert'); }
      });
      const msgs = main.querySelector('[data-a=msgs]');
      const ta = main.querySelector('[data-a=text]');
      const typingEl = main.querySelector('[data-a=typing]');
      const sendBtn = main.querySelector('[data-a=send]');
      const micBtn = main.querySelector('[data-a=mic]');
      Chat2.setReply(null);
      Chat2.ensureDesktopPermission();
      main.querySelector('[data-a=replyx]').addEventListener('click', () => Chat2.setReply(null));
      // emoji palette in the composer
      Chat2.wireEmojiPicker(main.querySelector('[data-a=emojipick]'), main.querySelector('[data-a=emoji]'), ta);
      const doSend = async () => {
        const v = ta.value.trim();
        if (!v || !convId) return;
        ta.value = ''; ta.style.height = 'auto';
        Chat2.morphComposer(ta, sendBtn, micBtn);
        try { await Chat2.sendWithReply(convId, v, other.uid); }
        catch (e) {
          Notify.toast('Send failed', e.code === 'permission-denied'
            ? 'Firestore denied the send (permission-denied). Publish the v3.11 rules: Firebase Console → Firestore → Rules → paste → Publish.'
            : esc(e.message || ''), 'alert');
          ta.value = v; Chat2.morphComposer(ta, sendBtn, micBtn);
        }
      };
      sendBtn.addEventListener('click', doSend);
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
      ta.addEventListener('input', () => {
        Chat2.morphComposer(ta, sendBtn, micBtn);
        ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 110) + 'px';
        clearTimeout(Chat._typingT);
        Cloud.db.collection('conversations').doc(convId).set({ typing: { [State.user.id]: true } }, { merge: true }).catch(() => {});
        Chat._typingT = setTimeout(() => { Cloud.db.collection('conversations').doc(convId).set({ typing: { [State.user.id]: false } }, { merge: true }).catch(() => {}); }, 2500);
      });
      // attach + mic (native, no MutationObserver)
      ChatPlus.wireAttach(main.querySelector('[data-a=attach]'), convId);
      ChatPlus.wireMic(main.querySelector('[data-a=mic]'), convId);
      // real-time messages (recent first page of 50, ordered)
      if (convUnsub) { try { convUnsub(); } catch (e) { /* ignore */ } }
      convUnsub = Cloud.db.collection('conversations').doc(convId).collection('messages').orderBy('createdAt', 'desc').limit(50)
        .onSnapshot(snap => {
          const rows = [];
          snap.forEach(d => { const m2 = d.data(); rows.push({ id: d.id, ...m2 }); });
          rows.reverse();
          Chat2._oldest = rows.length ? rows[0] : null;
          msgs.innerHTML = rows.length ? rows.map(m2 => Chat2.renderBubble(m2, other)).join('')
            : `<div class="ch-emptylist">This is the beginning of your conversation with @${esc(o.username)}.<br><small>Messages here auto-delete at midnight — keep the chat light.</small></div>`;
          Chat2.applyDateSeparators(msgs);
          Chat2._wireActions(msgs, convId, other);
          msgs.scrollTop = msgs.scrollHeight;
          Chat.markRead(convId);
          Chat2.writeReceipts(convId, rows);
        }, err => {
          msgs.innerHTML = `<div class="ch-emptylist" style="color:var(--err,#dc2626)">Cannot load messages (${esc(err.code || 'error')}).<br><b>Fix:</b> publish the v3.11 rules — Firebase Console → Firestore → Rules → paste → Publish.</div>`;
        });
      Chat.unsub.push(convUnsub);
      // typing indicator listener
      convDocUnsub = Cloud.db.collection('conversations').doc(convId).onSnapshot(d => {
        const t2 = d.data() && d.data().typing || {};
        const they = Object.keys(t2).find(u2 => u2 !== State.user.id && t2[u2]);
        typingEl.style.display = they ? '' : 'none';
        if (they) typingEl.innerHTML = Chat2.typingDots('@' + (other.username));
      }, () => {});
      // presence — honest: based on the peer's own meta.lastActive heartbeat
      Chat2.startPresence(convId);
      const presEl = main.querySelector('[data-a=presence]');
      Chat2._presUnsub = Chat2.watchPeerPresence(convId, o.uid, st => {
        if (!presEl) return;
        presEl.textContent = st.online ? 'online' : (st.lastActive && st.lastActive.toMillis ? 'last seen ' + Chat2.fmtTime(st.lastActive.toMillis()) : 'offline');
        presEl.style.color = st.online ? 'var(--ok,#16a34a)' : 'var(--text-3)';
      });
      // calls — WebRTC with Firestore signaling
      const startCall = kind => Chat2.Calls.start(convId, kind, o.uid, '@' + o.username).catch(e => Notify.toast('Call failed', esc(e.message || e), 'alert'));
      main.querySelector('[data-a=callaudio]').addEventListener('click', () => startCall('audio'));
      main.querySelector('[data-a=callvideo]').addEventListener('click', () => startCall('video'));
      Chat2.Calls.watchIncoming(convId);
      // load-older button (cursor pagination)
      const olderBtn = document.createElement('button');
      olderBtn.className = 'btn ch-older'; olderBtn.textContent = 'Load earlier messages';
      olderBtn.addEventListener('click', async () => {
        olderBtn.disabled = true; olderBtn.textContent = 'Loading…';
        const got = await Chat2.loadOlder(convId, Chat2._oldest, msgs, other).catch(e => { Notify.toast('History failed', esc(e.message || e), 'alert'); return 0; });
        olderBtn.disabled = false; olderBtn.textContent = got ? 'Load earlier messages' : 'No earlier messages';
        if (!got) setTimeout(() => olderBtn.remove(), 1500);
      });
      msgs.parentNode.insertBefore(olderBtn, msgs);
      // sweep this conversation now + while it is open (midnight policy)
      Chat.sweepExpired(convId);
      if (!Chat._sweepT) Chat._sweepT = setInterval(() => { if (convId) Chat.sweepExpired(convId); }, 90000);
    };

    /* ---------- group conversations (unified view) ---------- */
    Chat.openGroupConv = async (gid, gname) => {
      if (isMobile()) body.classList.add('chat-open');
      convId = gid; other = { username: gname, uid: gid, group: true };
      main.innerHTML = `
        <div class="ch-c-head">
          <button class="ibtn ch-back" data-a="back">${ic('arrow-left', 15)}</button>
          <span class="ch-ava" style="background:linear-gradient(135deg,#7c9cf5,#2f6feb)">${ic('users', 15)}</span>
          <div style="flex:1;min-width:0"><b>${esc(gname)}</b><br><small style="color:var(--text-3)">Group conversation · everyone sees messages</small></div>
        </div>
        <div class="ch-expiry">${ic('clock', 12)} Messages auto-delete every night at <b>12:00 AM</b> — storage saver.</div>
        <div class="ch-msgs" data-a="gmsgs"></div>
        <div class="ch-typing" data-a="typing" style="display:none"></div>
        <div data-a="replychip" class="ch-replychip" style="display:none">
          <span data-a="replytxt" style="flex:1;min-width:0"></span>
          <button class="ibtn" data-a="replyx" title="Cancel reply">${ic('x', 12)}</button>
        </div>
        <div class="ch-input">
          <button class="ibtn" data-a="emoji" title="Emoji">${ic('smile', 16)}</button>
          <button class="ibtn" data-a="attach" title="Attach file">${ic('paperclip', 15)}</button>
          <textarea class="ch-ta" data-a="text" rows="1" placeholder="Type a message" maxlength="2000"></textarea>
          <button class="ibtn" data-a="mic" title="Voice message">${ic('mic', 15)}</button>
          <button class="ch-sendbtn" data-a="send" title="Send">${ic('send', 15)}</button>
        </div>
        <div class="emoji-pick ch-emoji" data-a="emojipick"></div>`;
      const msgs = main.querySelector('[data-a=gmsgs]');
      const ta = main.querySelector('[data-a=text]');
      const sendBtn = main.querySelector('[data-a=send]');
      const micBtn = main.querySelector('[data-a=mic]');
      Chat2.setReply(null);
      main.querySelector('[data-a=replyx]').addEventListener('click', () => Chat2.setReply(null));
      Chat2.wireEmojiPicker(main.querySelector('[data-a=emojipick]'), main.querySelector('[data-a=emoji]'), ta);
      main.querySelector('[data-a=back]').addEventListener('click', () => {
        body.classList.remove('chat-open');
        convId = null;
        main.innerHTML = '<div class="ch-empty">Group closed.</div>';
        if (ChatPlus._groupMsgUnsub) { try { ChatPlus._groupMsgUnsub(); } catch (e) {} ChatPlus._groupMsgUnsub = null; }
      });
      const doSend = async () => {
        const v = ta.value.trim();
        if (!v) return;
        ta.value = ''; ta.style.height = 'auto';
        Chat2.morphComposer(ta, sendBtn, micBtn);
        try { await Chat2.sendWithReply(gid, v, null); }
        catch (e) { Notify.toast('Send failed', esc(e.message || e.code || ''), 'alert'); ta.value = v; Chat2.morphComposer(ta, sendBtn, micBtn); }
      };
      sendBtn.addEventListener('click', doSend);
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); doSend(); } });
      ta.addEventListener('input', () => { Chat2.morphComposer(ta, sendBtn, micBtn); ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 110) + 'px'; });
      ChatPlus.wireAttach(main.querySelector('[data-a=attach]'), gid);
      ChatPlus.wireMic(main.querySelector('[data-a=mic]'), gid);
      try {
        ChatPlus._groupMsgUnsub && ChatPlus._groupMsgUnsub();
        ChatPlus._groupMsgUnsub = Cloud.db.collection('conversations').doc(gid).collection('messages').orderBy('createdAt', 'desc').limit(60)
          .onSnapshot(snap => {
            const rows = [];
            snap.forEach(d2 => rows.push({ id: d2.id, ...d2.data() }));
            rows.reverse();
            msgs.innerHTML = rows.length ? rows.map(r2 => Chat2.renderBubble(r2, other)).join('')
              : '<div class="ch-emptylist">No messages yet. Start the conversation!</div>';
            Chat2.applyDateSeparators(msgs);
            Chat2._wireActions(msgs, gid, other);
            msgs.scrollTop = msgs.scrollHeight;
            Chat2.writeReceipts(gid, rows);
          }, err2 => { msgs.innerHTML = `<div class="ch-emptylist" style="color:var(--err,#dc2626)">Cannot load messages (${esc(err2.code || '')}). Publish the v3.11 rules.</div>`; });
      } catch (e2) { /* offline */ }
      Chat.sweepExpired(gid);
    };

    /* ---------- blocklist manager ---------- */
    function openBlocklist() {
      Modal.open({ title: 'Blocked users', body: `<div data-a="list"><p style="font-size:12px;color:var(--text-3)">Loading…</p></div>`,
        buttons: [{ label: 'Close' }],
        onOpen: async (m, close) => {
          const list = m.querySelector('[data-a=list]');
          try {
            const snap = await Cloud.db.collection('users').doc(State.user.id).collection('blocks').get();
            list.innerHTML = snap.empty ? '<p style="font-size:12.5px">You have not blocked anyone.</p>' :
              snap.docs.map(d2 => `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:6px 10px"><span style="flex:1">@${esc(d2.data().username || 'user')}</span><button class="btn sm" data-un="${d2.id}" data-uname="${esc(d2.data().username)}">Unblock</button></div>`).join('');
            list.querySelectorAll('[data-un]').forEach(b2 => b2.addEventListener('click', async () => {
              await Cloud.db.collection('users').doc(State.user.id).collection('blocks').doc(b2.dataset.un).delete();
              Notify.toast('Unblocked', '@' + b2.dataset.uname + ' can message you again.', 'check');
              b2.closest('.ctx-item').remove();
            }));
          } catch (e) { list.innerHTML = '<p style="font-size:12.5px;color:var(--err,#dc2626)">Firestore rules required for the blocks collection.</p>'; }
        } });
    }

    boot();
    win.beforeClose = () => {
      if (convUnsub) { try { convUnsub(); } catch (e) { /* ignore */ } convUnsub = null; }
      if (convDocUnsub) { try { convDocUnsub(); } catch (e) {} convDocUnsub = null; }
      Chat2.stopPresence(); if (Chat2._presUnsub) { try { Chat2._presUnsub(); } catch (e) {} }
      Chat2.Calls.stop();
      return true;
    };
  },
});

/* init FAB + unread watch on desktop entry */
document.addEventListener('cd-desktop-ready', () => { Chat.initFab(); if (Chat.ok()) { Chat.loadUsername().then(() => Chat.watchUnread()); } });
document.addEventListener('cd-boot-signed-in', () => { setTimeout(() => { if (Chat.ok()) { Chat.loadUsername().then(() => Chat.watchUnread()); } }, 800); });

/* expose modules for tooling and the shell registry (after all consts exist) */
Object.assign(window.CloudDesk, { Power, Welcome, Chat, Responsive, SnapFly, AutoLock });
