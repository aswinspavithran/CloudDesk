/* ==================================================================
   CloudDesk v3.11 — CloudChat helpers: attachments, voice notes, groups
   Slim module: p22 owns the WhatsApp-style UI; everything here is the
   Firestore write layer the UI calls.

   Rules alignment (firestore.rules v3.11): messages may be messageType
   'text' | 'file' | 'audio'; attachment maps are limited to the keys
   name/mime/data/size with ≤700 KB base64 payloads (Firestore 1 MiB doc
   limit); every send carries expiresAt = next local midnight so the
   nightly sweep can clean up. Mic-denied / oversize → honest errors.
   ================================================================== */

const ChatPlus = {
  unsubscribeAll() {
    try { this._groupListUnsub && this._groupListUnsub(); } catch (e) { /* already gone */ }
    try { this._groupMsgUnsub && this._groupMsgUnsub(); } catch (e) { /* already gone */ }
    this._groupListUnsub = this._groupMsgUnsub = null;
  },

  MAX_B64: 700000,
  MAX_FILE: 500000,

  /* file → inline attachment payload (data URL) */
  fileToAttachment(file) {
    return new Promise((res2, rej) => {
      const r = new FileReader();
      r.onload = () => res2({ name: file.name.slice(0, 120), mime: (file.type || 'application/octet-stream').slice(0, 100), data: r.result, size: file.size });
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  },

  /* unified send: text / file / audio — every message gets expiresAt */
  async sendMessageExtra(convId, text, extra) {
    text = (text || '').trim().slice(0, 500);
    const ref = Cloud.db.collection('conversations').doc(convId).collection('messages').doc();
    const doc = {
      senderId: State.user.id,
      senderName: (State.user.usernameLowercase || State.user.username || 'user').slice(0, 60),
      text: text || (extra && extra.attachment ? '📎 ' + extra.attachment.name : extra && extra.audio ? '🎤 Voice message' : ''),
      messageType: extra && extra.audio ? 'audio' : extra && extra.attachment ? 'file' : 'text',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      readBy: [State.user.id],
      expiresAt: Chat.nextMidnight(),
    };
    if (extra && extra.attachment) doc.attachment = extra.attachment;
    if (extra && extra.audio) doc.audio = extra.audio;
    await ref.set(doc);
    await Cloud.db.collection('conversations').doc(convId).set({
      lastMessage: (doc.text || 'Message').slice(0, 120), lastMessageFrom: State.user.id,
      lastMessageAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  },

  /* ---------- composer: attach button ---------- */
  wireAttach(btn, convId) {
    if (!btn || btn.dataset.wired === '1') return;
    btn.dataset.wired = '1';
    btn.addEventListener('click', () => {
      const inp = el('input');
      inp.type = 'file';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', async () => {
        const f = inp.files[0];
        inp.remove();
        if (!f) return;
        if (f.size > this.MAX_FILE) return Notify.toast('File too large', 'Inline chat files are capped at 500 KB (Firestore document limit).', 'alert');
        try {
          const att = await this.fileToAttachment(f);
          if (att.data.length > this.MAX_B64) return Notify.toast('File too large', 'Encoded size exceeds the message cap.', 'alert');
          await this.sendMessageExtra(convId, '📎 ' + att.name, { attachment: att });
          Notify.toast('File shared', att.name, 'check');
        } catch (e) {
          Notify.toast('Send failed', e.code === 'permission-denied'
            ? 'Firestore denied the send (permission-denied). Publish the v3.11 rules: Firebase Console → Firestore → Rules → paste → Publish.'
            : esc(e.code || e.message || ''), 'alert');
        }
      });
      inp.click();
    });
  },

  /* ---------- composer: voice message button ---------- */
  wireMic(btn, convId) {
    if (!btn || btn.dataset.wired === '1') return;
    btn.dataset.wired = '1';
    let rec = null, chunks = [];
    btn.addEventListener('click', async () => {
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      if (!navigator.mediaDevices || !window.MediaRecorder) return Notify.toast('Voice unavailable', 'This browser does not expose audio recording.', 'alert');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        rec = new MediaRecorder(stream);
        chunks = [];
        rec.ondataavailable = e2 => chunks.push(e2.data);
        rec.onstop = async () => {
          stream.getTracks().forEach(t2 => t2.stop());
          btn.classList.remove('recording');
          btn.innerHTML = ic('mic', 15);
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          if (blob.size > this.MAX_FILE) return Notify.toast('Too long', 'Voice notes are capped at ~30 seconds inline (500 KB).', 'alert');
          const b64 = await new Promise(r2 => { const fr = new FileReader(); fr.onload = () => r2(fr.result); fr.readAsDataURL(blob); });
          try { await this.sendMessageExtra(convId, '🎤 Voice message', { audio: b64 }); Notify.toast('Voice sent', 'Tap the player in the chat to listen.', 'check'); }
          catch (e2) { Notify.toast('Send failed', esc(e2.code || e2.message || ''), 'alert'); }
        };
        rec.start();
        btn.classList.add('recording');
        btn.innerHTML = ic('alert', 15);
        Notify.toast('Recording', 'Tap the mic again to send (max ~30 s).', 'mic');
      } catch (e2) {
        Notify.toast('Microphone blocked', 'CloudDesk was not allowed to record. Check the browser microphone permission and retry.', 'alert');
      }
    });
  },

  /* ---------- groups ---------- */
  async createGroup(name, memberUids, memberNames) {
    const ids = [...new Set([State.user.id, ...memberUids])];
    const usernames = Object.assign(
      { [State.user.id]: State.user.usernameLowercase || State.user.username || 'user' },
      memberNames || {}
    );
    const id2 = 'grp_' + uid();
    await Cloud.db.collection('conversations').doc(id2).set({
      isGroup: true, name: name.slice(0, 60), participantIds: ids,
      participantUsernames: usernames,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(), createdBy: State.user.id,
      lastMessage: 'Group created', lastMessageFrom: State.user.id,
      lastMessageAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    return id2;
  },

  newGroupModal(onCreated) {
    Modal.open({
      title: 'New group chat',
      body: `<div class="st-row"><span class="lab">Group name</span><input class="input" id="grp-name" maxlength="60" placeholder="Project team"></div>
        <p style="font-size:11.5px;color:var(--text-3);margin:6px 0">Enter member usernames, comma-separated (they must have CloudDesk usernames):</p>
        <input class="input" id="grp-members" placeholder="@alice, @bob">
        <p style="font-size:11px;color:var(--text-3);margin-top:8px">Groups are capped at 50 members. Everyone in the group sees every message; messages auto-delete at midnight like all chats.</p>`,
      buttons: [
        { label: 'Cancel', onClick: c => c() },
        { label: 'Create group', primary: true, onClick: async (c, m) => {
          const name = m.querySelector('#grp-name').value.trim();
          const raw = m.querySelector('#grp-members').value.trim();
          if (!name) return Notify.toast('Name required', 'Give the group a name.', 'alert');
          const names = raw.split(',').map(x => x.trim().replace(/^@/, '').toLowerCase()).filter(Boolean);
          if (!names.length) return Notify.toast('Members required', 'Add at least one member.', 'alert');
          if (names.length + 1 > 50) return Notify.toast('Too many members', 'Groups are capped at 50.', 'alert');
          try {
            // resolve usernames → uid via the usernames collection
            const ids = [];
            const unames = {};
            for (const n2 of names) {
              const d2 = await Cloud.db.collection('usernames').doc(n2).get();
              if (!d2.exists) return Notify.toast('Unknown member', '@' + esc(n2) + ' has no CloudDesk username.', 'alert');
              ids.push(d2.data().uid);
              unames[d2.data().uid] = n2;
            }
            const gid = await this.createGroup(name, ids, unames);
            c();
            Notify.toast('Group created', name + ' — members: ' + names.length, 'users');
            if (onCreated) onCreated(gid, name);
          } catch (e2) {
            Notify.toast('Group failed', (e2.code === 'permission-denied' ? 'Publish the v3.11 Firestore rules first. ' : '') + esc(e2.code || e2.message || ''), 'alert');
          }
        } },
      ],
    });
  },
};
