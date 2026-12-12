/* ==================================================================
   CloudDesk v3.11 — CloudChat rendering & actions (WhatsApp-style)

   Adds, without duplicating p22/p32: presence (per-user meta.lastActive),
   reactions, replies, author edits (15-minute window), author deletion,
   read-receipt write-back, load-older pagination, message notifications,
   date separators, emoji palette, typing dots, composer morphing, and
   WebRTC voice/video calling with Firestore signaling.

   Honesty rules implemented here:
     - Ticks: one tick = Firestore accepted the write (sent). Two ticks =
       a participant has actually read it (readBy). "Delivered" is NOT
       claimed because the web client has no reliable delivery signal.
     - Calls use Firestore signaling + STUN. A TURN server may be required
       for networks with symmetric NAT — this is stated in the call UI.
     - Messages auto-delete at midnight: sends carry expiresAt; the sweep
       in Chat.sweepExpired removes lapsed messages (rules authorize it).
   ================================================================== */

const Chat2 = {
  _hb: null,

  /* ---------- small format helpers ---------- */
  fmtTime(ms) {
    const d = new Date(ms);
    const today = new Date().toDateString() === d.toDateString();
    if (today) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const yest = new Date(Date.now() - 86400000).toDateString() === d.toDateString();
    if (yest) return 'Yesterday';
    return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
  },

  typingDots(name) {
    return `<span class="ch-tdots"><i></i><i></i><i></i></span> <span style="font-size:11px;color:var(--text-3)">${esc(name)} is typing…</span>`;
  },

  /* composer: mic ↔ send morph, WhatsApp behaviour */
  morphComposer(ta, sendBtn, micBtn) {
    const has = ta.value.trim().length > 0;
    sendBtn.style.display = has ? 'inline-flex' : 'none';
    micBtn.style.display = has ? 'none' : 'inline-flex';
  },

  /* ---------- emoji picker (composer) ---------- */
  EMOJI: ['😀','😁','😂','🤣','😊','😍','😘','😎','🤩','🥳','🙃','😴','🤔','🤗','😇','🙃','😢','😭','😤','😠','🤯','🥺','😱','🤡','👍','👎','👏','🙏','🤝','💪','👀','🔥','❤️','🧡','💛','💚','💙','💜','🖤','✨','🎉','🎂','🎁','☕','🍕','⚽','🚀','⭐'],
  wireEmojiPicker(pickEl, toggleBtn, ta) {
    if (!pickEl) return;
    pickEl.innerHTML = this.EMOJI.map(e => `<button type="button" data-e="${e}">${e}</button>`).join('');
    toggleBtn.addEventListener('click', e => {
      e.stopPropagation();
      pickEl.style.display = pickEl.style.display === 'flex' ? 'none' : 'flex';
    });
    pickEl.addEventListener('click', e => {
      const b = e.target.closest('[data-e]');
      if (!b) return;
      ta.value = (ta.value || '') + b.dataset.e;
      ta.focus();
      ta.dispatchEvent(new Event('input'));
    });
    document.addEventListener('click', ev => { if (!pickEl.contains(ev.target) && ev.target !== toggleBtn) pickEl.style.display = 'none'; });
  },

  /* ---------- presence (via conversations/{id}/meta/{uid}.lastActive) ---------- */
  startPresence(convId) {
    this.stopPresence();
    const write = () => { try { Cloud.db.collection('conversations').doc(convId).collection('meta').doc(State.user.id).set({ lastActive: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }).catch(() => {}); } catch (e) {} };
    write();
    this._hb = setInterval(write, 60000);
  },
  stopPresence() { if (this._hb) { clearInterval(this._hb); this._hb = null; } },
  watchPeerPresence(convId, peerUid, onState) {
    return Cloud.db.collection('conversations').doc(convId).collection('meta').doc(peerUid)
      .onSnapshot(d => {
        const la = d.data() && d.data().lastActive;
        const ms = la && la.toMillis ? Date.now() - la.toMillis() : Infinity;
        onState({ online: ms < 120000, lastActive: la });
      }, () => onState({ online: false, lastActive: null }));
  },

  /* ---------- reactions ---------- */
  async toggleReaction(convId, msgId, emoji) {
    const ref = Cloud.db.collection('conversations').doc(convId).collection('messages').doc(msgId);
    await Cloud.db.runTransaction(async tx => {
      const d = await tx.get(ref);
      if (!d.exists) throw { message: 'Message no longer exists.' };
      const m = d.data();
      const r = JSON.parse(JSON.stringify(m.reactions || {}));
      const arr = r[emoji] || [];
      const i = arr.indexOf(State.user.id);
      if (i >= 0) arr.splice(i, 1); else arr.push(State.user.id);
      if (arr.length) r[emoji] = arr; else delete r[emoji];
      tx.update(ref, { reactions: r, readBy: firebase.firestore.FieldValue.arrayUnion(State.user.id) });
    });
  },

  /* ---------- author edit (≤15 min) / author delete ---------- */
  async editMessage(convId, msgId, newText) {
    const t = String(newText || '').trim();
    if (!t || t.length > 2000) throw { message: 'Message text must be 1–2000 characters.' };
    await Cloud.db.collection('conversations').doc(convId).collection('messages').doc(msgId).update({
      text: t, editedAt: firebase.firestore.FieldValue.serverTimestamp(),
      readBy: firebase.firestore.FieldValue.arrayUnion(State.user.id)
    });
  },
  async deleteMessage(convId, msgId) {
    await Cloud.db.collection('conversations').doc(convId).collection('messages').doc(msgId).delete();
  },

  /* ---------- reply ---------- */
  replyTarget: null,   // { id, from, text }
  setReply(t) {
    this.replyTarget = t;
    const chip = document.querySelector('[data-a=replychip]');
    if (chip) {
      if (!t) { chip.style.display = 'none'; return; }
      chip.style.display = 'flex';
      chip.querySelector('[data-a=replytxt]').innerHTML = '↩ Replying to <b>' + esc(t.from) + '</b>: ' + esc(t.text.slice(0, 80));
      const ta = chip.closest('.ch-main') && chip.closest('.ch-main').querySelector('[data-a=text]');
      if (ta) setTimeout(() => ta.focus(), 30);
    }
  },
  async sendWithReply(convId, text, peerUid) {
    const base = { senderId: State.user.id, messageType: 'text', text, readBy: [State.user.id], createdAt: firebase.firestore.FieldValue.serverTimestamp(), expiresAt: Chat.nextMidnight() };
    if (this.replyTarget) {
      base.replyTo = { id: String(this.replyTarget.id).slice(0, 64), from: String(this.replyTarget.from).slice(0, 60), text: String(this.replyTarget.text).slice(0, 160) };
      this.setReply(null);
    }
    await Cloud.db.collection('conversations').doc(convId).collection('messages').add(base);
    await Cloud.db.collection('conversations').doc(convId).set({
      lastMessage: text.slice(0, 120), lastMessageFrom: State.user.id,
      lastMessageAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  },

  /* ---------- read-receipt write-back: mark visible messages read ---------- */
  async writeReceipts(convId, rows) {
    const todo = rows.filter(m => m.senderId !== State.user.id && !(m.readBy || []).includes(State.user.id)).slice(0, 10);
    if (!todo.length) return;
    try {
      const batch = Cloud.db.batch();
      todo.forEach(m => batch.update(Cloud.db.collection('conversations').doc(convId).collection('messages').doc(m.id), { readBy: firebase.firestore.FieldValue.arrayUnion(State.user.id) }));
      await batch.commit();
    } catch (e) { /* rules or connectivity — ticks stay single, honest */ }
  },

  /* ---------- load older messages ---------- */
  async loadOlder(convId, oldest, msgsEl, other) {
    if (!oldest || !oldest.createdAt) return 0;
    const snap = await Cloud.db.collection('conversations').doc(convId).collection('messages')
      .orderBy('createdAt', 'desc').startAfter(oldest.createdAt).limit(50).get();
    if (snap.empty) return 0;
    const rows = []; snap.forEach(d => rows.push({ id: d.id, ...d.data() }));
    const prevHeight = msgsEl.scrollHeight;
    const frag = document.createElement('div');
    frag.innerHTML = rows.reverse().map(m => this.renderBubble(m, other)).join('');
    msgsEl.prepend(frag);
    this.applyDateSeparators(msgsEl);
    msgsEl.scrollTop = msgsEl.scrollHeight - prevHeight;
    return rows.length;
  },

  /* ---------- shared bubble renderer (WhatsApp-style) ---------- */
  renderBubble(m, other) {
    const me = State.user.id;
    const mine = m.senderId === me;
    const ts = m.createdAt && m.createdAt.toMillis ? new Date(m.createdAt.toMillis()) : null;
    const tstr = ts ? ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    const day = ts ? ts.toDateString() : '';
    const read = mine && (m.readBy || []).some(u => u !== me);
    const edited = m.editedAt ? ' <span class="ch-edited">edited</span>' : '';
    // group conversations: sender name above the bubble, colour-hashed
    let senderLine = '';
    if (!mine && other && other.group) {
      const nm = (m.senderId || '').slice(0, 6);
      senderLine = `<div class="ch-sender" style="color:${Chat.avatarStyle(m.senderId)}">${esc(m.senderName || ('user-' + nm))}</div>`;
    }
    // reply quote
    const reply = m.replyTo ? `<div class="ch-quote"><b>${esc(m.replyTo.from)}</b><span>${esc(m.replyTo.text.slice(0, 90))}</span></div>` : '';
    // body: text / file card / audio note
    let body = '';
    if (m.attachment) {
      const a = m.attachment;
      const isImg = a.mime && a.mime.startsWith('image/');
      body = (m.text && m.text !== '📎 ' + a.name ? `<div style="margin-bottom:4px">${esc(m.text)}</div>` : '') +
        (isImg
          ? `<a href="${esc(a.data)}" download="${esc(a.name || 'image')}"><img class="ch-img" src="${esc(a.data)}" alt="${esc(a.name || 'image')}"></a>`
          : `<a class="ch-file" href="${esc(a.data)}" download="${esc(a.name || 'file')}">${ic('file-text', 15)}<span><b>${esc(a.name || 'file')}</b><small>tap to save</small></span></a>`);
    } else if (m.audio) {
      body = `<audio controls preload="metadata" src="${esc(m.audio)}" class="ch-audio"></audio>`;
    } else {
      body = esc(m.text || '');
    }
    // reactions chips
    const reactions = m.reactions && Object.keys(m.reactions).length
      ? '<div class="ch-react">' + Object.entries(m.reactions).filter(([, v]) => v.length).map(([e, v]) => `<button class="ch-react-b" data-react="${esc(e)}" title="${esc(v.join(', '))}">${esc(e)} ${v.length}</button>`).join('') + '</div>' : '';
    // hover action trigger (always visible on coarse pointers)
    const acts = `<button class="ch-more" data-ca="menu" title="Message options">⌄</button>
      <span class="ch-acts" data-mid="${esc(m.id)}" data-text="${esc((m.text || '').slice(0, 400))}" data-mine="${mine}" data-ts="${ts ? ts.getTime() : 0}"></span>`;
    return `<div class="ch-msg ${mine ? 'me' : 'them'}" data-day="${esc(day)}">
      ${senderLine}
      <div class="ch-bub">${reply}${body}<span class="ch-meta">${tstr}${edited}${mine ? `<span class="ch-ticks">${read ? '<i class="rd">✓✓</i>' : '✓'}</span>` : ''}</span>${acts}${reactions}
    </div></div>`;
  },

  /* ---------- notifications ---------- */
  async ensureDesktopPermission() {
    try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) {}
  },
  notifyIncoming(convName, from, text) {
    if (document.hasFocus() && State.win.some(w => w.appId === 'chat')) return; // user is actively looking at chat
    Notify.toast('New message — ' + convName, esc(from + ': ' + String(text).slice(0, 70)), 'message');
    try {
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('CloudChat — ' + convName, { body: from + ': ' + String(text).slice(0, 120), icon: 'icons/icon-192.png' });
      }
    } catch (e) {}
  },

  /* ---------- message action wiring (delegated) ---------- */
  _wireActions(msgsEl, convId, other) {
    if (msgsEl.dataset.wired === '1') return;
    msgsEl.dataset.wired = '1';
    msgsEl.addEventListener('click', async e => {
      const reactB = e.target.closest('.ch-react-b');
      if (reactB) {
        e.stopPropagation();
        const mid = reactB.closest('.ch-msg').querySelector('.ch-acts').dataset.mid;
        try { await this.toggleReaction(convId, mid, reactB.dataset.react); } catch (err) { Notify.toast('Reaction failed', esc(err.message || err), 'alert'); }
        return;
      }
      if (!e.target.closest('.ch-more') && !e.target.closest('.ch-bub')) return;
      const msgEl = e.target.closest('.ch-msg');
      if (!msgEl) return;
      const acts = msgEl.querySelector('.ch-acts');
      if (!acts) return;
      e.stopPropagation();
      const mid = acts.dataset.mid, mine = acts.dataset.mine === 'true', text = acts.dataset.text, ts = parseInt(acts.dataset.ts, 10) || 0;
      this.openMsgMenu(e.clientX, e.clientY, convId, mid, { mine, text, ts, other });
    });
  },

  /* ---------- WhatsApp-style message context menu + reaction bar ---------- */
  openMsgMenu(x, y, convId, mid, info) {
    document.querySelectorAll('.ch-ctxmenu').forEach(x2 => x2.remove());
    const menu = el('div', 'ch-ctxmenu');
    const canEdit = info.mine && Date.now() - info.ts <= 15 * 60 * 1000;
    const reactBar = `<div class="ch-quickreact">${['👍', '❤️', '😂', '😮', '😢', '🙏'].map(e2 => `<button data-qr="${e2}" title="React ${e2}">${e2}</button>`).join('')}</div>`;
    menu.innerHTML = `${reactBar}
      <button data-m="reply">↩ Reply</button>
      <button data-m="copy">⧉ Copy text</button>
      ${info.mine ? `<button data-m="edit" ${canEdit ? '' : 'disabled'}>✎ Edit${canEdit ? '' : ' (15 min passed)'}</button>
      <button data-m="del" class="danger">🗑 Delete</button>` : ''}`;
    document.body.appendChild(menu);
    const mw = menu.offsetWidth || 190, mh = menu.offsetHeight || 150;
    menu.style.left = clamp(x, 8, innerWidth - mw - 8) + 'px';
    menu.style.top = clamp(y, 8, innerHeight - mh - 8) + 'px';
    const close = () => { menu.remove(); document.removeEventListener('click', close, true); };
    setTimeout(() => document.addEventListener('click', close, true), 10);
    menu.addEventListener('click', async e => {
      const qr = e.target.closest('[data-qr]');
      if (qr) { close(); try { await this.toggleReaction(convId, mid, qr.dataset.qr); } catch (err) { Notify.toast('Reaction failed', esc(err.message || err), 'alert'); } return; }
      const b = e.target.closest('[data-m]');
      if (!b) return;
      const kind = b.dataset.m;
      close();
      if (kind === 'reply') {
        this.setReply({ id: mid, from: info.mine ? 'you' : (info.other ? '@' + info.other.username : '@them'), text: info.text || 'attachment' });
      } else if (kind === 'copy') {
        try { await navigator.clipboard.writeText(info.text || ''); Notify.toast('Copied', 'Message text copied.', 'copy'); } catch (e2) { /* clipboard blocked */ }
      } else if (kind === 'edit') {
        if (!canEdit) { Notify.toast('Edit window closed', 'Messages can be edited for 15 minutes after sending.', 'alert'); return; }
        const nt = await Modal.prompt('Edit message', 'New text (1–2000 characters):', info.text);
        if (nt === null) return;
        try { await this.editMessage(convId, mid, nt); } catch (err) { Notify.toast('Edit failed', esc(err.message || err), 'alert'); }
      } else if (kind === 'del') {
        if (!(await Modal.confirm('Delete message?', 'The message will be removed for everyone in this conversation.', true))) return;
        try { await this.deleteMessage(convId, mid); } catch (err) { Notify.toast('Delete failed', esc(err.message || err), 'alert'); }
      }
    });
  },

  /* ---------- date separators pass over the rendered list ---------- */
  applyDateSeparators(msgsEl) {
    if (!msgsEl) return;
    msgsEl.querySelectorAll('.ch-daysep').forEach(x => x.remove());
    let last = null;
    msgsEl.querySelectorAll('.ch-msg[data-day]').forEach(el2 => {
      const d = el2.dataset.day;
      if (d && d !== last) {
        last = d;
        const today = new Date().toDateString();
        const yest = new Date(Date.now() - 86400000).toDateString();
        const label = d === today ? 'TODAY' : d === yest ? 'YESTERDAY' : new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
        const sep = document.createElement('div');
        sep.className = 'ch-daysep';
        sep.textContent = label;
        el2.parentNode.insertBefore(sep, el2);
      }
    });
  },

  /* ================= CALLS (WebRTC + Firestore signaling) =================
     Flow: caller creates calls/{callId} {status:'ringing', kind, caller, peers}
     → callee listener sees ringing → UI Accept/Decline
     → accept: callee writes {status:'accepted', answer:{type,sdp}} and both add ICE
       candidates under the same doc; WebRTC connects peer-to-peer.
     Requires microphone/camera permission; NAT traversal may require a TURN server
     (documented in the UI — STUN is included free of charge). */
  Calls: {
    _pc: null, _unsubs: [],
    STUN: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] },

    stop() {
      this._unsubs.forEach(u => { try { u(); } catch (e) {} });
      this._unsubs = [];
      if (this._pc) { try { this._pc.close(); } catch (e) {} this._pc = null; }
      if (this._stream) { this._stream.getTracks().forEach(t => t.stop()); this._stream = null; }
      const w = document.querySelector('[data-a=callui]'); if (w) w.remove();
    },

    async start(convId, kind, peerUid, peerName) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { Notify.toast('Calls unavailable', 'This browser does not expose camera/microphone APIs (getUserMedia).', 'alert'); return; }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: kind !== 'video' ? true : { audio: true }, video: kind === 'video' ? { facingMode: 'user' } : false }).catch(e => { throw { message: 'Microphone/camera access denied or unavailable: ' + e.name }; });
      this._stream = stream;
      const ref = Cloud.db.collection('conversations').doc(convId).collection('calls').doc();
      const pc = new RTCPeerConnection(this.STUN); this._pc = pc;
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      const call = { status: 'ringing', kind, caller: State.user.id, peers: [State.user.id, peerUid], createdAt: firebase.firestore.FieldValue.serverTimestamp() };
      await ref.set(call);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await ref.update({ offer: { type: offer.type, sdp: offer.sdp } });
      pc.onicecandidate = e => { if (e.candidate) ref.update({ candidates: firebase.firestore.FieldValue.arrayUnion({ uid: State.user.id, cand: e.candidate.toJSON() }) }).catch(() => {}); };
      this._renderUI('outgoing', kind, peerName, async () => { await ref.update({ status: 'ended' }).catch(() => {}); this.stop(); });
      // watch answer
      const u1 = ref.onSnapshot(async d => {
        const c = d.data() || {};
        if (c.status === 'declined') { Notify.toast('Call declined', peerName + ' declined the call.', 'phone'); this.stop(); return; }
        if (c.status === 'ended') { this.stop(); return; }
        if (c.status === 'accepted' && c.answer && !pc.remoteDescription) {
          await pc.setRemoteDescription(new RTCSessionDescription(c.answer));
        }
        if (c.candidates) {
          for (const cc of c.candidates) { if (cc.uid !== State.user.id) { try { await pc.addIceCandidate(new RTCIceCandidate(cc.cand)); } catch (e) {} } }
        }
        pc.ontrack = ev => this._attachRemote(ev.streams[0]);
      }, () => {});
      this._unsubs.push(u1);
    },

    async accept(convId, callId, kind, peerName) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { Notify.toast('Calls unavailable', 'This browser does not expose camera/microphone APIs.', 'alert'); return; }
      const ref = Cloud.db.collection('conversations').doc(convId).collection('calls').doc(callId);
      const d = (await ref.get()).data() || {};
      if (!d.offer) { Notify.toast('Call failed', 'The call offer disappeared.', 'alert'); return; }
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === 'video' }).catch(e => { throw { message: 'Microphone/camera access denied: ' + e.name }; });
      this._stream = stream;
      const pc = new RTCPeerConnection(this.STUN); this._pc = pc;
      stream.getTracks().forEach(t => pc.addTrack(t, stream));
      await pc.setRemoteDescription(new RTCSessionDescription(d.offer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await ref.update({ status: 'accepted', answer: { type: answer.type, sdp: answer.sdp }, acceptedAt: firebase.firestore.FieldValue.serverTimestamp() });
      pc.onicecandidate = e => { if (e.candidate) ref.update({ candidates: firebase.firestore.FieldValue.arrayUnion({ uid: State.user.id, cand: e.candidate.toJSON() }) }).catch(() => {}); };
      pc.ontrack = ev => this._attachRemote(ev.streams[0]);
      this._renderUI('incoming-active', kind, peerName, async () => { await ref.update({ status: 'ended' }).catch(() => {}); this.stop(); });
    },

    async decline(convId, callId, peerName) {
      await Cloud.db.collection('conversations').doc(convId).collection('calls').doc(callId).update({ status: 'declined' }).catch(() => {});
      Notify.toast('Call declined', peerName ? 'You declined ' + peerName + '.' : 'Call declined.', 'phone');
    },

    _attachRemote(stream) {
      const v = document.querySelector('[data-a=callremote]');
      if (v) { v.srcObject = stream; v.play && v.play().catch(() => {}); }
    },
    _mute(btn, stream) {
      const t = stream && stream.getAudioTracks()[0];
      if (!t) return;
      t.enabled = !t.enabled;
      btn.textContent = t.enabled ? 'Mute' : 'Unmute';
    },
    _renderUI(mode, kind, peerName, onEnd) {
      const old = document.querySelector('[data-a=callui]'); if (old) old.remove();
      const el2 = document.createElement('div');
      el2.setAttribute('data-a', 'callui');
      el2.style.cssText = 'position:fixed;inset:auto 16px 16px auto;z-index:9500;background:var(--panel);border:1px solid var(--stroke);border-radius:14px;padding:16px;box-shadow:var(--shadow-win);min-width:250px';
      el2.innerHTML = `<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
          <div style="width:34px;height:34px;border-radius:50%;background:var(--acc);color:#fff;display:flex;align-items:center;justify-content:center">${ic(kind === 'video' ? 'video' : 'phone', 16)}</div>
          <div><b>${esc(peerName || 'Call')}</b><br><small style="color:var(--text-3)">${mode === 'outgoing' ? 'Calling…' : 'Connected'} · ${kind === 'video' ? 'Video' : 'Voice'} call</small></div>
        </div>
        ${kind === 'video' ? `<video data-a="callremote" autoplay playsinline muted style="width:220px;border-radius:10px;background:#000;margin-bottom:8px"></video>` : ''}
        <div style="display:flex;gap:8px">
          <button class="btn" data-a="mute">Mute</button>
          <button class="btn" data-a="endcall" style="background:var(--err,#dc2626);color:#fff">End</button>
        </div>
        <small style="display:block;margin-top:8px;color:var(--text-3);font-size:10.5px">Peer-to-peer via WebRTC (STUN). Some networks additionally need a TURN server — configure one before relying on calls across strict NATs.</small>`;
      document.body.appendChild(el2);
      el2.querySelector('[data-a=endcall]').addEventListener('click', onEnd);
      el2.querySelector('[data-a=mute]').addEventListener('click', e => this._mute(e.target, this._stream));
    },

    /* listen for incoming calls on the currently open conversation */
    watchIncoming(convId) {
      this.stop();
      const u = Cloud.db.collection('conversations').doc(convId).collection('calls')
        .where('status', '==', 'ringing').limit(1)
        .onSnapshot(snap => {
          snap.forEach(async d => {
            const c = d.data();
            if (c.caller === State.user.id || !(c.peers || []).includes(State.user.id)) return;
            const age = c.createdAt && c.createdAt.toMillis ? Date.now() - c.createdAt.toMillis() : 0;
            if (age > 45000) { d.ref.update({ status: 'missed' }).catch(() => {}); return; }
            Modal.open({
              title: (c.kind === 'video' ? 'Video' : 'Voice') + ' call incoming',
              body: `<p style="font-size:13px">${esc(c.callerName || 'A participant')} is calling you in this conversation.</p><small style="color:var(--text-3)">WebRTC voice/video needs microphone${c.kind === 'video' ? '/camera' : ''} permission. Strict NATs may need a TURN server.</small>`,
              buttons: [
                { label: 'Decline', onClick: () => this.decline(convId, d.id) },
                { label: 'Accept', primary: true, onClick: () => this.accept(convId, d.id, c.kind, c.callerName).catch(e => Notify.toast('Call failed', esc(e.message), 'alert')) }
              ]
            });
          });
        }, () => {});
      this._unsubs.push(u);
    }
  }
};
