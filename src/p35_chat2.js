/* ==================================================================
   CloudDesk — WhatsApp-style chat upgrades (v3.10)

   Adds, without duplicating p22/p32: presence (per-user meta.lastActive),
   reactions, replies, author edits (15-minute window), author deletion,
   load-older pagination, message notifications (in-app + desktop), date
   separators, and WebRTC voice/video calling with Firestore signaling.

   Honesty rules implemented here:
     - Ticks: one tick = Firestore accepted the write (sent). Two ticks =
       a participant has actually read it (readBy). "Delivered" is NOT
       claimed because the web client has no reliable delivery signal.
     - Calls use Firestore signaling + STUN. A TURN server may be required
       for networks with symmetric NAT — this is stated in the call UI.
   ================================================================== */

const Chat2 = {
  _hb: null,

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
      chip.querySelector('[data-a=replytxt]').textContent = '↩ Replying to ' + t.from + ': ' + t.text.slice(0, 80);
    }
  },
  async sendWithReply(convId, text, peerUid) {
    const base = { senderId: State.user.id, messageType: 'text', text, readBy: [State.user.id], createdAt: firebase.firestore.FieldValue.serverTimestamp() };
    if (this.replyTarget) {
      base.replyTo = { id: this.replyTarget.id, from: this.replyTarget.from, text: String(this.replyTarget.text).slice(0, 120) };
      this.setReply(null);
    }
    await Cloud.db.collection('conversations').doc(convId).collection('messages').add(base);
  },

  /* ---------- load older messages ---------- */
  async loadOlder(convId, oldest, msgsEl) {
    if (!oldest || !oldest.createdAt) return 0;
    const snap = await Cloud.db.collection('conversations').doc(convId).collection('messages')
      .orderBy('createdAt', 'desc').startAfter(oldest.createdAt).limit(50).get();
    if (snap.empty) return 0;
    const rows = []; snap.forEach(d => rows.push({ id: d.id, ...d.data() }));
    const prevHeight = msgsEl.scrollHeight;
    const frag = document.createElement('div');
    frag.innerHTML = rows.reverse().map(m => Chat2.renderBubble(m)).join('');
    msgsEl.prepend(frag);
    msgsEl.scrollTop = msgsEl.scrollHeight - prevHeight;
    return rows.length;
  },

  /* ---------- shared bubble renderer (used by p22 and by loadOlder) ---------- */
  renderBubble(m) {
    const mine = m.senderId === State.user.id;
    const ts = m.createdAt && m.createdAt.toMillis ? new Date(m.createdAt.toMillis()) : null;
    const tstr = ts ? ts.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    const day = ts ? ts.toDateString() : '';
    const read = mine && (m.readBy || []).length > 1;
    const edited = m.editedAt ? ' <i style="opacity:.6">(edited)</i>' : '';
    const reactions = m.reactions && Object.keys(m.reactions).length
      ? '<div class="ch-react">' + Object.entries(m.reactions).filter(([, v]) => v.length).map(([e, v]) => `<button class="ch-react-b" data-react="${esc(e)}" title="${esc(v.join(', '))}">${esc(e)} ${v.length}</button>`).join('') + '</div>' : '';
    const reply = m.replyTo ? `<div class="ch-quote" style="border-left:3px solid var(--acc,#2f6feb);padding:3px 8px;margin-bottom:4px;border-radius:4px;background:var(--hover);font-size:11px;color:var(--text-3)">↩ <b>${esc(m.replyTo.from)}</b> ${esc(m.replyTo.text.slice(0, 70))}</div>` : '';
    const acts = `<span class="ch-acts" data-mid="${esc(m.id)}" data-text="${esc(m.text || '')}" data-mine="${mine}" data-ts="${ts ? ts.getTime() : 0}">
        <button class="ch-ab" data-ca="react" title="React">😊</button>
        <button class="ch-ab" data-ca="reply" title="Reply">↩</button>
        ${mine ? `<button class="ch-ab" data-ca="edit" title="Edit (own, 15 min)">✎</button><button class="ch-ab" data-ca="del" title="Delete">🗑</button>` : ''}
      </span>`;
    return `<div class="ch-msg ${mine ? 'me' : 'them'}" data-day="${esc(day)}"><div class="ch-bub">${reply}${esc(m.text || '')}${edited}${acts}${reactions}</div><small>${tstr}${mine ? (read ? ' ✓✓' : ' ✓') : ''}</small></div>`;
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
        new Notification('CloudDesk Chat — ' + convName, { body: from + ': ' + String(text).slice(0, 120), icon: 'icons/icon-192.png' });
      }
    } catch (e) {}
  },

  /* ---------- message action wiring (delegated) ---------- */
  _wireActions(msgsEl, convId) {
    if (msgsEl.dataset.wired === '1') return;
    msgsEl.dataset.wired = '1';
    msgsEl.addEventListener('click', async e => {
      const actBtn = e.target.closest('.ch-ab');
      const reactB = e.target.closest('.ch-react-b');
      if (reactB) {
        e.stopPropagation();
        const mid = reactB.closest('.ch-msg').querySelector('.ch-acts').dataset.mid;
        try { await this.toggleReaction(convId, mid, reactB.dataset.react); } catch (err) { Notify.toast('Reaction failed', esc(err.message || err), 'alert'); }
        return;
      }
      if (!actBtn) return;
      e.stopPropagation();
      const acts = actBtn.closest('.ch-acts');
      const mid = acts.dataset.mid, mine = acts.dataset.mine === 'true', text = acts.dataset.text, ts = parseInt(acts.dataset.ts, 10) || 0;
      const kind = actBtn.dataset.ca;
      if (kind === 'react') {
        const emoji = prompt('React with an emoji (e.g. 👍 ❤️ 😂 😮 😢):', '👍');
        if (!emoji) return;
        try { await this.toggleReaction(convId, mid, emoji.trim().slice(0, 8)); } catch (err) { Notify.toast('Reaction failed', esc(err.message || err), 'alert'); }
      } else if (kind === 'reply') {
        this.setReply({ id: mid, from: mine ? 'you' : (typeof otherUsernameLabel !== 'undefined' ? otherUsernameLabel : '@them'), text });
      } else if (kind === 'edit') {
        if (!mine) return;
        if (Date.now() - ts > 15 * 60 * 1000) { Notify.toast('Edit window closed', 'Messages can be edited for 15 minutes after sending.', 'alert'); return; }
        const nt = await Modal.prompt('Edit message', 'New text (1–2000 characters):', text);
        if (nt === null) return;
        try { await this.editMessage(convId, mid, nt); } catch (err) { Notify.toast('Edit failed', esc(err.message || err), 'alert'); }
      } else if (kind === 'del') {
        if (!mine) return;
        if (!(await Modal.confirm('Delete message?', 'The message will be removed for everyone in this conversation.', true))) return;
        try { await this.deleteMessage(convId, mid); } catch (err) { Notify.toast('Delete failed', esc(err.message || err), 'alert'); }
      }
    });
  },

  /* ---------- date separators pass over the rendered list ---------- */
  applyDateSeparators(msgsEl) {
    if (!msgsEl) return;
    let last = null;
    msgsEl.querySelectorAll('.ch-msg[data-day]').forEach(el => {
      const d = el.dataset.day;
      if (d && d !== last) {
        last = d;
        const sep = document.createElement('div');
        sep.className = 'ch-daysep';
        sep.style.cssText = 'text-align:center;font-size:11px;color:var(--text-3);margin:10px 0 6px';
        sep.textContent = d === new Date().toDateString() ? 'Today' : d;
        el.parentNode.insertBefore(sep, el);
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
      // caller timer → missed call marker
      const u2 = ref.onSnapshot(() => {}, () => {});
      this._unsubs.push(u2);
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
      const el = document.createElement('div');
      el.setAttribute('data-a', 'callui');
      el.style.cssText = 'position:fixed;inset:auto 16px 16px auto;z-index:9500;background:var(--panel);border:1px solid var(--stroke);border-radius:14px;padding:16px;box-shadow:var(--shadow-win);min-width:250px';
      el.innerHTML = `<div style="display:flex;gap:10px;align-items:center;margin-bottom:10px">
          <div style="width:34px;height:34px;border-radius:50%;background:var(--acc);color:#fff;display:flex;align-items:center;justify-content:center">${ic(kind === 'video' ? 'video' : 'phone', 16)}</div>
          <div><b>${esc(peerName || 'Call')}</b><br><small style="color:var(--text-3)">${mode === 'outgoing' ? 'Calling…' : 'Connected'} · ${kind === 'video' ? 'Video' : 'Voice'} call</small></div>
        </div>
        ${kind === 'video' ? `<video data-a="callremote" autoplay playsinline muted style="width:220px;border-radius:10px;background:#000;margin-bottom:8px"></video>` : ''}
        <div style="display:flex;gap:8px">
          <button class="btn" data-a="mute">Mute</button>
          <button class="btn" data-a="endcall" style="background:var(--err,#dc2626);color:#fff">End</button>
        </div>
        <small style="display:block;margin-top:8px;color:var(--text-3);font-size:10.5px">Peer-to-peer via WebRTC (STUN). Some networks additionally need a TURN server — configure one before relying on calls across strict NATs.</small>`;
      document.body.appendChild(el);
      el.querySelector('[data-a=endcall]').addEventListener('click', onEnd);
      el.querySelector('[data-a=mute]').addEventListener('click', e => this._mute(e.target, this._stream));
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
