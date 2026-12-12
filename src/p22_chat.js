/* ==================================================================
   CloudDesk v3.4 — Floating user-to-user chat (Firestore)
   Floating FAB (bottom-right, unread badge, repositionable) · unique
   lowercase usernames reserved atomically via Firestore transactions ·
   username + email-hash search (emails never exposed) · deterministic
   1:1 conversation IDs · real-time messages with server timestamps ·
   unread counts, read receipts, typing indicator, block · Settings →
   Chat section. Offline/local accounts: chat requires a cloud session.
   ================================================================== */

const Chat = {
  _seenLast: {},
  fab: null, panelWin: null, unsub: [], _typingT: null, _lastSearch: 0, _notifPref: null,

  ok() { return Cloud && Cloud.ok && State.user && State.user.cloud; },

  /* ---------------- FAB ---------------- */
  initFab() {
    if (this.fab) return;
    const f = el('div', 'chat-fab');
    f.id = 'chat-fab';
    f.innerHTML = `<button title="CloudDesk Chat">${ic('user', 20)}</button><span class="chat-badge" style="display:none">0</span>`;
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
    if (n > 0 && this._notifPref) { try { new Notification('CloudDesk Chat', { body: n + ' unread message' + (n > 1 ? 's' : '') }); } catch (e) { /* permission not granted */ } }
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
        'permission-denied': 'Firestore denied the availability check (permission-denied). The v3.9 firestore.rules — which add the usernames section — must be published to the Firebase project (README §Firestore).',
        'unauthenticated': 'Sign in first, then check a username.',
        'unavailable': 'Cloud Desk could not reach the name service. Check your connection and try again.',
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
          lastMessage: '', lastMessageAt: firebase.firestore.FieldValue.serverTimestamp(),
        });
      }
    } catch (e) { Notify.toast('Chat unavailable', esc(e.message || 'Firestore rules for conversations need deploying.'), 'alert'); return; }
    this.showConversation(id, other);
  },

  showConversation(convId, other) {
    if (this._onConv) { this._onConv(convId, other); }
    else this.pendingConv = { convId, other };
  },

  async markRead(convId) {
    try {
      await Cloud.db.collection('conversations').doc(convId).collection('meta').doc(State.user.id).set({ lastReadAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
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
              const lr = (c.lastRead && c.lastRead[State.user.id]) || 0;
              if (lm > lr) total++;
            }
          });
          this.setBadge(total);
        }, err => console.warn('unread watch:', err.code));
      this.unsub.push(this._unreadUnsub);
    } catch (e) { console.warn('unread watch failed:', e); }
  },

  unsubscribeAll() { this.unsub.forEach(u => { try { u(); } catch (e) { /* ignore */ } }); this.unsub = []; this._unreadUnsub = null; },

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

/* ================= chat app window ================= */
Apps.register({
  id: 'chat', name: 'CloudDesk Chat', icon: 'user', color: 'linear-gradient(135deg,#22c55e,#15803d)',
  cat: 'Communication', desc: 'Find CloudDesk users by username or email and message them in real time. Private one-to-one conversations on Firestore.', w: 860, h: 560, single: true, core: true,
  factory(body, win) {
    let convId = null, other = null, convUnsub = null;
    body.innerHTML = `
      <div class="app ch-body" style="padding:0">
        <div class="ch-side" data-a="side"></div>
        <div class="ch-main" data-a="main"><div class="ch-empty">${ic('user', 34)}<b>CloudDesk Chat</b><p>Find people by username or email and start a private conversation.</p></div></div>
      </div>`;
    const side = body.querySelector('[data-a=side]');
    const main = body.querySelector('[data-a=main]');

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
          <h3>Create your Cloud Desk username</h3>
          <p>Choose a unique username so your friends and other Cloud Desk users can find you and start conversations.</p>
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

    /* ---------- sidebar: search + conversations ---------- */
    async function drawList() {
      side.innerHTML = `
        <div class="ch-head">
          <div class="ch-me">${ic('user', 15)}<span>@${esc(Chat.myUsername || '')}</span></div>
          <div class="ch-search"><input data-a="q" placeholder="Search by username or email"></div>
          <div class="ch-results" data-a="results" style="display:none"></div>
          <b class="ch-sec">Recent conversations</b>
        </div>
        <div class="ch-convs" data-a="convs"></div>
        <div class="ch-foot"><button class="btn sm" data-a="blocklist">Blocked users</button></div>`;
      const convsEl = side.querySelector('[data-a=convs]');
      const q = side.querySelector('[data-a=q]');
      const resEl = side.querySelector('[data-a=results]');
      q.addEventListener('input', async () => {
        const term = q.value.trim();
        if (!term) { resEl.style.display = 'none'; return; }
        const r = await Chat.searchUsers(term);
        resEl.style.display = '';
        resEl.innerHTML = r.length ? r.map(u2 => `<div class="ctx-item" data-uid="${esc(u2.uid)}" data-un="${esc(u2.username)}" data-dn="${esc(u2.displayName || u2.username)}">
            <span class="tile" style="--tbg:linear-gradient(135deg,#22c55e,#15803d);width:26px;height:26px;border-radius:50%;font-size:11px">${esc((u2.username || 'u')[0].toUpperCase())}</span>
            <span style="flex:1;margin-left:8px;min-width:0"><b style="font-size:12.5px">@${esc(u2.username)}</b><br><small style="color:var(--text-3)">${esc(u2.displayName || '')}</small></span>
            <button class="btn sm primary" data-msg>Message</button></div>`).join('')
          : '<div class="ctx-item" style="color:var(--text-3)">No CloudDesk user found for that username/email.</div>';
        resEl.querySelectorAll('[data-uid]').forEach(row => row.querySelector('[data-msg]').addEventListener('click', () => {
          resEl.style.display = 'none'; q.value = '';
          Chat.openWith({ uid: row.dataset.uid, username: row.dataset.un, displayName: row.dataset.dn });
        }));
      });
      // conversation list — real-time
      if (Chat._convUnsub) { try { Chat._convUnsub(); } catch (e) { /* ignore */ } }
      Chat._convUnsub = Cloud.db.collection('conversations').where('participantIds', 'array-contains', State.user.id)
        .onSnapshot(snap => {
          const rows = [];
          snap.forEach(d => {
            const c = d.data();
            const otherId = (c.participantIds || []).find(p => p !== State.user.id);
            if (!otherId) return;
            rows.push({ id: d.id, otherId, usernames: c.participantUsernames || {}, lastMessage: c.lastMessage || '', at: c.lastMessageAt && c.lastMessageAt.toMillis ? c.lastMessageAt.toMillis() : 0 });
          });
          // notification pass (v3.10): peer sent a new lastMessage while we were not looking
          rows.forEach(r2 => {
            if (!r2.lastMessage) return;
            const prev = Chat._seenLast[r2.id];
            if (prev && prev !== r2.lastMessage) Chat2.notifyIncoming('@' + (r2.usernames[r2.otherId] || 'user'), '@' + (r2.usernames[r2.otherId] || 'user'), r2.lastMessage);
            Chat._seenLast[r2.id] = r2.lastMessage;
          });
          rows.sort((a, b) => b.at - a.at);
          convsEl.innerHTML = rows.length ? rows.map(r2 => `<div class="ctx-item ch-conv ${r2.id === convId ? 'on' : ''}" data-c="${r2.id}" data-o="${esc(r2.otherId)}" data-un="${esc(r2.usernames[r2.otherId] || 'user')}">
              <span class="tile" style="--tbg:linear-gradient(135deg,#22c55e,#15803d);width:30px;height:30px;border-radius:50%;font-size:12px">${esc((r2.usernames[r2.otherId] || 'u')[0].toUpperCase())}</span>
              <span style="flex:1;margin-left:8px;min-width:0"><b style="font-size:12.5px">@${esc(r2.usernames[r2.otherId] || 'user')}</b><br><small style="color:var(--text-3);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block;max-width:190px">${esc(r2.lastMessage || 'Say hello 👋')}</small></span></div>`).join('')
            : '<div class="ch-emptylist">No conversations yet.<br>Search a username above to start one.</div>';
          convsEl.querySelectorAll('[data-c]').forEach(row => row.addEventListener('click', () => {
            Chat.openWith({ uid: row.dataset.o, username: row.dataset.un, displayName: row.dataset.un });
          }));
        }, err => {
          convsEl.innerHTML = `<div class="ch-emptylist" style="color:var(--err,#dc2626)">Firestore rules needed for conversations — deploy the updated rules file (README §Chat).</div>`;
        });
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
      if (await isBlocked(o.uid)) { main.innerHTML = `<div class="ch-empty">${ic('alert', 30)}<b>You blocked this user</b><p>Unblock them in Settings → Chat to exchange messages.</p></div>`; return; }
      main.innerHTML = `
        <div class="ch-c-head">
          <button class="ibtn ch-back" data-a="back">${ic('arrow-left', 15)}</button>
          <span class="tile" style="--tbg:linear-gradient(135deg,#22c55e,#15803d);width:30px;height:30px;border-radius:50%;font-size:12px">${esc((o.username || 'u')[0].toUpperCase())}</span>
          <div style="flex:1;min-width:0"><b style="font-size:13px">@${esc(o.username)}</b><br><small class="ch-presence" data-a="presence" style="color:var(--text-3)">Offline</small></div>
          <button class="ibtn" data-a="callaudio" title="Voice call (WebRTC + STUN; TURN may be needed on strict NATs)">${ic('phone', 14)}</button>
          <button class="ibtn" data-a="callvideo" title="Video call (WebRTC)">${ic('video', 14)}</button>
          <button class="ibtn" data-a="block" title="Block user">${ic('alert', 14)}</button>
          <button class="ibtn" data-a="report" title="Report abuse">${ic('flag', 14)}</button>
        </div>
        <div class="ch-msgs" data-a="msgs"></div>
        <div class="ch-typing" data-a="typing" style="display:none;height:16px;font-size:11px;color:var(--text-3);padding:0 14px"></div>
        <div data-a="replychip" style="display:none;align-items:center;gap:8px;margin:0 14px 6px;padding:6px 10px;background:var(--panel);border:1px solid var(--stroke);border-radius:8px;font-size:11.5px">
          <span data-a="replytxt" style="flex:1;min-width:0;color:var(--text-2)"></span>
          <button class="ibtn" data-a="replyx" title="Cancel reply">${ic('x', 12)}</button>
        </div>
        <div class="ch-input">
          <input class="input" data-a="text" placeholder="Message @${esc(o.username)}" maxlength="2000">
          <button class="btn primary" data-a="send">${ic('send', 14)} Send</button>
        </div>`;
    main.querySelector('[data-a=back]').addEventListener('click', () => { convId = null; main.innerHTML = `<div class="ch-empty">${ic('user', 34)}<b>CloudDesk Chat</b><p>Select or start a conversation.</p></div>`; });
      main.querySelector('[data-a=block]').addEventListener('click', async () => {
        if (await Modal.confirm('Block @' + o.username + '?', 'They will not be able to message you and you will not see their messages. You can unblock anytime in Settings → Chat.', true)) {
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
      const text = main.querySelector('[data-a=text]');
      const typingEl = main.querySelector('[data-a=typing]');
      Chat2.setReply(null);
      Chat2.ensureDesktopPermission();
      main.querySelector('[data-a=replyx]').addEventListener('click', () => Chat2.setReply(null));
      const send = async () => {
        const v = text.value.trim();
        if (!v || !convId) return;
        text.value = '';
        try { await Chat2.sendWithReply(convId, v, other.uid); } catch (e) { Notify.toast('Send failed', esc(e.message), 'alert'); text.value = v; }
      };
      main.querySelector('[data-a=send]').addEventListener('click', send);
      text.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
      // typing indicator (conversation doc field, self-clearing)
      text.addEventListener('input', () => {
        clearTimeout(Chat._typingT);
        Cloud.db.collection('conversations').doc(convId).set({ typing: { [State.user.id]: true } }, { merge: true }).catch(() => {});
        Chat._typingT = setTimeout(() => { Cloud.db.collection('conversations').doc(convId).set({ typing: { [State.user.id]: false } }, { merge: true }).catch(() => {}); }, 2500);
      });
      // real-time messages (recent first page of 50, ordered)
      if (convUnsub) { try { convUnsub(); } catch (e) { /* ignore */ } }
      convUnsub = Cloud.db.collection('conversations').doc(convId).collection('messages').orderBy('createdAt', 'desc').limit(50)
        .onSnapshot(snap => {
          const rows = [];
          snap.forEach(d => { const m2 = d.data(); rows.push({ id: d.id, ...m2 }); });
          rows.reverse();
          Chat2._oldest = rows.length ? rows[0] : null;
          msgs.innerHTML = rows.length ? rows.map(m2 => Chat2.renderBubble(m2)).join('')
            : `<div class="ch-emptylist">This is the beginning of your conversation with @${esc(o.username)}.</div>`;
          msgs.querySelectorAll('.ch-daysep').forEach(x => x.remove());
          Chat2.applyDateSeparators(msgs);
          Chat2._wireActions(msgs, convId);
          msgs.scrollTop = msgs.scrollHeight;
          Chat.markRead(convId);
        }, err => {
          msgs.innerHTML = `<div class="ch-emptylist" style="color:var(--err,#dc2626)">Cannot load messages — deploy the conversation Firestore rules (README §Chat).</div>`;
        });
      Chat.unsub.push(convUnsub);
      // typing indicator listener
      Cloud.db.collection('conversations').doc(convId).onSnapshot(d => {
        const t2 = d.data() && d.data().typing || {};
        const they = Object.keys(t2).find(u2 => u2 !== State.user.id && t2[u2]);
        typingEl.style.display = they ? '' : 'none';
        if (they) typingEl.textContent = '@' + (other.username) + ' is typing…';
      }, () => {});
      // presence (v3.10) — honest: based on the peer's own meta.lastActive heartbeat
      Chat2.startPresence(convId);
      const presEl = main.querySelector('[data-a=presence]');
      Chat2._presUnsub = Chat2.watchPeerPresence(convId, o.uid, st => {
        if (!presEl) return;
        presEl.textContent = st.online ? 'Online' : (st.lastActive && st.lastActive.toMillis ? 'Last seen ' + new Date(st.lastActive.toMillis()).toLocaleString() : 'Offline');
        presEl.style.color = st.online ? 'var(--ok,#16a34a)' : 'var(--text-3)';
      });
      // calls (v3.10) — WebRTC with Firestore signaling
      const startCall = kind => Chat2.Calls.start(convId, kind, o.uid, '@' + o.username).catch(e => Notify.toast('Call failed', esc(e.message || e), 'alert'));
      main.querySelector('[data-a=callaudio]').addEventListener('click', () => startCall('audio'));
      main.querySelector('[data-a=callvideo]').addEventListener('click', () => startCall('video'));
      Chat2.Calls.watchIncoming(convId);
      // load-older button (cursor pagination)
      const olderBtn = document.createElement('button');
      olderBtn.className = 'btn'; olderBtn.style.cssText = 'margin:8px auto;display:block;font-size:11px';
      olderBtn.textContent = 'Load earlier messages';
      olderBtn.addEventListener('click', async () => {
        olderBtn.disabled = true; olderBtn.textContent = 'Loading…';
        const got = await Chat2.loadOlder(convId, Chat2._oldest, msgs).catch(e => { Notify.toast('History failed', esc(e.message || e), 'alert'); return 0; });
        olderBtn.disabled = false; olderBtn.textContent = got ? 'Load earlier messages' : 'No earlier messages';
        if (!got) setTimeout(() => olderBtn.remove(), 1500);
      });
      msgs.parentNode.insertBefore(olderBtn, msgs);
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
    win.beforeClose = () => { if (convUnsub) { try { convUnsub(); } catch (e) { /* ignore */ } convUnsub = null; } Chat2.stopPresence(); if (Chat2._presUnsub) { try { Chat2._presUnsub(); } catch (e) {} } Chat2.Calls.stop(); return true; };
  },
});

/* init FAB + unread watch on desktop entry */
document.addEventListener('cd-desktop-ready', () => { Chat.initFab(); if (Chat.ok()) { Chat.loadUsername().then(() => Chat.watchUnread()); } });
document.addEventListener('cd-boot-signed-in', () => { setTimeout(() => { if (Chat.ok()) { Chat.loadUsername().then(() => Chat.watchUnread()); } }, 800); });

/* expose modules for tooling and the shell registry (after all consts exist) */
Object.assign(window.CloudDesk, { Power, Welcome, Chat, Responsive, SnapFly, AutoLock });
