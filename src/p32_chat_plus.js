/* ==================================================================
   CloudDesk v3.6 — Chat: file sharing, voice messages, group chats
   - sendMessage gains an `extra` payload (attachment/audio) with strict
     size caps (700 KB base64 per message — Firestore 1 MB doc limit)
   - Per-conversation Shared strip: image previews, file downloads,
     voice players — rendered from its own messages query, no conflict
     with the original bubble list
   - Groups: create with name + members → grp_ conversation docs,
     separate list section, group conversation view
   - Mic-denied / oversize → honest errors, no fake sending
   ================================================================== */

const ChatPlus = {
  unsubscribeAll() {
    try { this._groupListUnsub && this._groupListUnsub(); } catch (e) { /* already gone */ }
    try { this._groupMsgUnsub && this._groupMsgUnsub(); } catch (e) { /* already gone */ }
    try { this._stripUnsub && this._stripUnsub(); } catch (e) { /* already gone */ }
    this._groupListUnsub = this._groupMsgUnsub = this._stripUnsub = null;
  },

  MAX_B64: 700000,

  async sendMessageExtra(convId, text, extra) {
    text = (text || '').trim().slice(0, 500);
    const ref = Cloud.db.collection('conversations').doc(convId).collection('messages').doc();
    const doc = {
      senderId: State.user.id,
      text: text || (extra && extra.attachment ? '📎 ' + extra.attachment.name : extra && extra.audio ? '🎤 Voice message' : ''),
      messageType: extra && extra.audio ? 'audio' : extra && extra.attachment ? 'file' : 'text',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      readBy: [State.user.id],
    };
    if (extra && extra.attachment) doc.attachment = extra.attachment;
    if (extra && extra.audio) doc.audio = extra.audio;
    await ref.set(doc);
    await Cloud.db.collection('conversations').doc(convId).set({
      lastMessage: (doc.text || 'Message').slice(0, 120), lastMessageFrom: State.user.id,
      lastMessageAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  },

  /* ---------- shared strip: files/images/voice for a conversation ---------- */
  mountStrip(main, convId) {
    if (main.querySelector('[data-cp=strip]')) return;
    const strip = el('div', 'cp-strip');
    strip.dataset.cp = 'strip';
    strip.innerHTML = `<div class="cp-strip-head"><b>${ic('paperclip', 12)} Shared files</b><small>images preview · tap to download · voice messages</small></div><div class="cp-strip-list" data-cp="list"><small style="color:var(--text-3)">No files shared yet.</small></div>`;
    const composer = main.querySelector('.ch-input');
    if (composer) composer.parentNode.insertBefore(strip, composer);
    const list = strip.querySelector('[data-cp=list]');
    const render = snap => {
      const rows = [];
      snap.forEach(d => {
        const m = d.data();
        if (m.attachment) rows.push({ ...m.attachment, id: d.id, from: m.senderId });
        else if (m.audio) rows.push({ audio: m.audio, id: d.id, from: m.senderId });
      });
      rows.sort((a, b) => b.id.localeCompare(a.id));
      list.innerHTML = rows.length ? rows.slice(0, 12).map(r2 => `
        <div class="cp-file">
          ${r2.audio ? `<audio controls src="${esc(r2.audio)}" style="height:32px"></audio> <small>voice message</small>` :
          r2.mime && r2.mime.startsWith('image/') ? `<img src="${esc(r2.data)}" alt="${esc(r2.name)}" style="height:44px;border-radius:8px;border:1px solid var(--stroke)"> <small>${esc(r2.name)}</small>` :
          `<span class="tile" style="width:26px;height:26px;border-radius:7px">${ic('file-text', 13)}</span> <small>${esc(r2.name)}</small>`}
          ${!r2.audio ? `<a class="btn sm" download="${esc(r2.name || 'file')}" href="${esc(r2.data)}">${ic('arrow-down', 12)} Save</a>` : ''}
        </div>`).join('') : '<small style="color:var(--text-3)">No files shared yet.</small>';
    };
    try {
      this._stripUnsub && this._stripUnsub();
      this._stripUnsub = Cloud.db.collection('conversations').doc(convId).collection('messages')
        .orderBy('createdAt', 'desc').limit(30)
        .onSnapshot(s2 => { const frows = []; s2.forEach(d2 => { const m = d2.data(); if (m.attachment || m.audio) frows.push(d2); }); render({ forEach: f => frows.forEach(f => f(f)) }); }, () => { /* rules for file messages not deployed yet */ });
    } catch (e) { /* offline */ }
    // clean up when the conversation view is replaced
    const mo = new MutationObserver(() => {
      if (!main.isConnected || main.querySelector('[data-cp=strip]') !== strip) { this._stripUnsub && this._stripUnsub(); this._stripUnsub = null; mo.disconnect(); }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  },

  fileToAttachment(file) {
    return new Promise((res2, rej) => {
      const r = new FileReader();
      r.onload = () => res2({ name: file.name.slice(0, 120), mime: file.type || 'application/octet-stream', data: r.result, size: file.size });
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  },

  attachButton(main, convId) {
    const composer = main.querySelector('.ch-input');
    if (!composer || composer.querySelector('[data-cp=clip]')) return;
    const clip = el('button', 'ibtn');
    clip.dataset.cp = 'clip';
    clip.title = 'Attach file';
    clip.innerHTML = ic('paperclip', 15);
    composer.insertBefore(clip, composer.firstChild);
    clip.addEventListener('click', () => {
      const inp = el('input');
      inp.type = 'file';
      inp.style.display = 'none';
      document.body.appendChild(inp);
      inp.addEventListener('change', async () => {
        const f = inp.files[0];
        inp.remove();
        if (!f) return;
        if (f.size > 500000) return Notify.toast('File too large', 'Inline chat files are capped at 500 KB (Firestore document limit). Larger sharing needs Firebase Storage — deploy storage.rules when ready.', 'alert');
        try {
          const att = await this.fileToAttachment(f);
          if (att.data.length > this.MAX_B64) return Notify.toast('File too large', 'Encoded size exceeds the message cap.', 'alert');
          await this.sendMessageExtra(convId, '📎 ' + att.name, { attachment: att });
          Notify.toast('File shared', att.name, 'check');
        } catch (e) { Notify.toast('Send failed', esc(e.code || e.message || ''), 'alert'); }
      });
      inp.click();
    });
  },

  micButton(main, convId) {
    const composer = main.querySelector('.ch-input');
    if (!composer || composer.querySelector('[data-cp=mic]')) return;
    const mic = el('button', 'ibtn');
    mic.dataset.cp = 'mic';
    mic.title = 'Voice message';
    mic.innerHTML = ic('mic', 15);
    composer.insertBefore(mic, composer.firstChild);
    let rec = null, chunks = [];
    mic.addEventListener('click', async () => {
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      if (!navigator.mediaDevices || !window.MediaRecorder) return Notify.toast('Voice unavailable', 'This browser does not expose audio recording.', 'alert');
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        rec = new MediaRecorder(stream);
        chunks = [];
        rec.ondataavailable = e2 => chunks.push(e2.data);
        rec.onstop = async () => {
          stream.getTracks().forEach(t2 => t2.stop());
          mic.classList.remove('recording');
          mic.innerHTML = ic('mic', 15);
          const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
          if (blob.size > 500000) return Notify.toast('Too long', 'Voice notes are capped at ~30 seconds inline (500 KB).', 'alert');
          const b64 = await new Promise(r2 => { const fr = new FileReader(); fr.onload = () => r2(fr.result); fr.readAsDataURL(blob); });
          try { await this.sendMessageExtra(convId, '🎤 Voice message', { audio: b64 }); Notify.toast('Voice sent', 'Tap the strip to play it.', 'check'); }
          catch (e2) { Notify.toast('Send failed', esc(e2.code || e2.message || ''), 'alert'); }
        };
        rec.start();
        mic.classList.add('recording');
        mic.innerHTML = ic('alert', 15);
        Notify.toast('Recording', 'Tap the mic again to send (max ~30 s).', 'mic');
      } catch (e2) {
        Notify.toast('Microphone blocked', 'CloudDesk was not allowed to record. Check the browser microphone permission and retry.', 'alert');
      }
    });
  },

  /* ---------- groups ---------- */
  async createGroup(name, memberUids) {
    const ids = [...new Set([State.user.id, ...memberUids])];
    const usernames = Object.fromEntries(ids.map(i2 => [i2, (State.user.id === i2 ? State.user.usernameLowercase || State.user.username : i2)]));
    const id2 = 'grp_' + uid();
    await Cloud.db.collection('conversations').doc(id2).set({
      isGroup: true, name: name.slice(0, 60), participantIds: ids,
      createdAt: firebase.firestore.FieldValue.serverTimestamp(), createdBy: State.user.id,
      lastMessage: 'Group created', lastMessageFrom: State.user.id,
      lastMessageAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    return id2;
  },

  groupButton(side) {
    if (side.querySelector('[data-cp=newgroup]')) return;
    const b = el('button', 'ibtn');
    b.dataset.cp = 'newgroup';
    b.title = 'New group';
    b.innerHTML = ic('users', 15);
    // place next to the blocklist/settings cluster in the sidebar header
    side.appendChild(b);
    b.addEventListener('click', () => {
      Modal.open({
        title: 'New group chat',
        body: `<div class="st-row"><span class="lab">Group name</span><input class="input" id="grp-name" maxlength="60" placeholder="Project team"></div>
          <p style="font-size:11.5px;color:var(--text-3);margin:6px 0">Enter member usernames, comma-separated (they must have CloudDesk usernames):</p>
          <input class="input" id="grp-members" placeholder="@alice, @bob">
          <p style="font-size:11px;color:var(--text-3);margin-top:8px">Groups need the updated Firestore rules (participant lists of 2–50 are allowed).</p>`,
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
              const gid = await this.createGroup(name, ids);
              c();
              Notify.toast('Group created', name + ' — members: ' + names.length, 'users');
              if (this._refreshGroups) this._refreshGroups();
            } catch (e2) {
              Notify.toast('Group failed', (e2.code === 'permission-denied' ? 'Deploy the updated Firestore rules for groups. ' : '') + esc(e2.code || e2.message || ''), 'alert');
            }
          } },
        ],
      });
    });
  },

  /* groups list section (separate listener; own container so it never fights the pair list) */
  mountGroupList(side, convsEl, openGroup) {
    if (side.querySelector('[data-cp=groups]')) return;
    const sec = el('div');
    sec.dataset.cp = 'groups';
    sec.innerHTML = `<div style="font-size:10.5px;color:var(--text-3);text-transform:uppercase;letter-spacing:.4px;margin:10px 0 4px;padding:0 12px">Groups</div><div class="cp-grouplist" style="padding:0 6px"></div>`;
    convsEl.parentNode.insertBefore(sec, convsEl);
    const listEl = sec.querySelector('.cp-grouplist');
    try {
      this._groupListUnsub && this._groupListUnsub();
      this._groupListUnsub = Cloud.db.collection('conversations').where('participantIds', 'array-contains', State.user.id)
        .onSnapshot(snap => {
          const rows = [];
          snap.forEach(d2 => {
            const c = d2.data();
            if (c.isGroup && (c.participantIds || []).includes(State.user.id)) rows.push({ id: d2.id, name: c.name, last: c.lastMessage || '' });
          });
          listEl.innerHTML = rows.length ? rows.map(r2 => `<div class="ctx-item ch-conv" data-g="${r2.id}" data-n="${esc(r2.name)}">
            <span class="tile" style="--tbg:linear-gradient(135deg,#2f6feb,#59c2ff);width:30px;height:30px;border-radius:50%;font-size:12px">${ic('users', 14)}</span>
            <span style="flex:1;margin-left:8px;min-width:0"><b style="font-size:12.5px">${esc(r2.name)}</b><br><small style="color:var(--text-3)">${esc(r2.last.slice(0, 40))}</small></span></div>`).join('')
            : '<small style="color:var(--text-3);padding:0 6px;display:block">No groups yet — use the 👥 button.</small>';
          listEl.querySelectorAll('[data-g]').forEach(row => row.addEventListener('click', () => openGroup(row.dataset.g, row.dataset.n)));
          this._refreshGroups = () => {};
        }, () => { listEl.innerHTML = '<small style="color:var(--text-3);padding:0 6px;display:block">Groups appear once the updated rules are published.</small>'; });
    } catch (e) { /* offline */ }
  },

  async openGroup(gid, name, main) {
    main.innerHTML = `
      <div class="ch-c-head">
        <button class="ibtn ch-back" data-a="back">${ic('arrow-left', 15)}</button>
        <span class="tile" style="--tbg:linear-gradient(135deg,#2f6feb,#59c2ff);width:30px;height:30px;border-radius:50%">${ic('users', 14)}</span>
        <div style="flex:1;min-width:0"><b style="font-size:13px">${esc(name)}</b><br><small style="color:var(--text-3)">Group conversation · everyone in the group sees messages</small></div>
        <button class="ibtn" data-a="gfiles" title="Shared files">${ic('paperclip', 14)}</button>
      </div>
      <div class="ch-msgs" data-a="gmsgs"></div>
      <div class="ch-input">
        <input class="input" data-a="gtext" placeholder="Message ${esc(name)}" maxlength="2000">
        <button class="btn primary" data-a="gsend">${ic('send', 14)} Send</button>
      </div>`;
    const msgs = main.querySelector('[data-a=gmsgs]');
    main.querySelector('[data-a=back]').addEventListener('click', () => { location.hash = ''; main.innerHTML = '<div class="ch-empty">Group closed.</div>'; });
    const text = main.querySelector('[data-a=gtext]');
    const send = async () => {
      const v = text.value.trim();
      if (!v) return;
      text.value = '';
      try { await this.sendMessageExtra(gid, v); } catch (e2) { Notify.toast('Send failed', esc(e2.message || e2.code || ''), 'alert'); text.value = v; }
    };
    main.querySelector('[data-a=gsend]').addEventListener('click', send);
    text.addEventListener('keydown', e2 => { if (e2.key === 'Enter') send(); });
    try {
      this._groupMsgUnsub && this._groupMsgUnsub();
      const q1 = Cloud.db.collection('conversations').doc(gid).collection('messages').orderBy('createdAt', 'desc').limit(60);
      this._groupMsgUnsub = q1.onSnapshot(snap => {
        const rows = [];
        snap.forEach(d2 => rows.push({ id: d2.id, ...d2.data() }));
        rows.reverse();
        msgs.innerHTML = rows.length ? rows.map(r2 => `<div class="ch-msg me?x" style="${r2.senderId === State.user.id ? 'align-self:flex-end;background:var(--accent,#2f6feb);color:#fff' : 'align-self:flex-start;background:var(--hover)'};max-width:75%;border-radius:12px;padding:7px 11px;font-size:12.5px;margin-bottom:5px">
          ${r2.senderId !== State.user.id ? `<small style="display:block;font-size:9.5px;opacity:.8">member</small>` : ''}${esc(r2.text || '')}
          <small style="display:block;font-size:9px;opacity:.65;text-align:right">${r2.createdAt && r2.createdAt.toDate ? r2.createdAt.toDate().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</small></div>`).join('')
          : '<div class="ch-emptylist">No messages yet. Start the conversation!</div>';
        msgs.scrollTop = msgs.scrollHeight;
      }, err2 => { msgs.innerHTML = `<div class="ch-emptylist" style="color:var(--err,#dc2626)">Messages need the updated rules. (${esc(err2.code || '')})</div>`; });
    } catch (e2) { /* offline */ }
    this.mountStrip(main, gid);
  },
};

/* ---------- boot: extend the chat window factory ---------- */
(function () {
  const ready = () => {
    try {
      // 1. sendMessage supports extras (wrap, keep signature compatible)
      const origSend = Chat.sendMessage;
      Chat.sendMessage = function (convId, text, otherUid, extra) {
        if (extra && (extra.attachment || extra.audio)) return ChatPlus.sendMessageExtra(convId, text, extra);
        return origSend.call(this, convId, text, otherUid);
      };
      // 2. factory wrapper: attach/mic buttons + shared strip + group UI
      const chat = Apps.get('chat');
      if (!chat) return;
      const origFactory = chat.factory;
      chat.factory = function (body, win, args) {
        origFactory.call(this, body, win, args);
        try {
          // the chat renders a setup screen first — attach extras reactively as
          // the real sidebar / composer appear (works for username setup and later)
          const attachAll = () => {
            const side = body.querySelector('.ch-side');
            const main = body.querySelector('.ch-main') || body;
            if (side && !side.querySelector('[data-cp=newgroup]')) {
              ChatPlus.groupButton(side);
              const convsEl = [...side.children].find(c => c.className.includes('convlist') || c.className.includes('ch-conv')) || side.lastElementChild;
              if (convsEl) ChatPlus.mountGroupList(side, convsEl, (gid, gname) => ChatPlus.openGroup(gid, gname, main));
            }
            const composer = main.querySelector('.ch-input');
            if (composer && window.__cpConv && !composer.querySelector('[data-cp=clip]')) {
              ChatPlus.attachButton(main, window.__cpConv);
              ChatPlus.micButton(main, window.__cpConv);
              ChatPlus.mountStrip(main, window.__cpConv);
            }
          };
          attachAll();
          new MutationObserver(attachAll).observe(body, { childList: true, subtree: true });
        } catch (e) { console.warn('[v3.6] chat extras:', e); }
      };
      // track the active conversation id for the buttons: wrap _onConv
      const origOnConv = Chat._onConv;
      Chat._onConv = function (id, o) {
        window.__cpConv = id;
        const r = origOnConv.call(this, id, o);
        try {
          const chatWin = WinMan.allWins.find(w2 => w2.appId === 'chat');
          if (chatWin) {
            const main = chatWin.el.querySelector('[data-a=main]') || chatWin.el;
            setTimeout(() => {
              ChatPlus.attachButton(main, id);
              ChatPlus.micButton(main, id);
              ChatPlus.mountStrip(main, id);
            }, 350);
          }
        } catch (e) { /* best effort */ }
        return r;
      };
    } catch (e) { console.warn('[v3.6] chat plus init:', e); }
  };
  if (document.readyState !== 'loading') setTimeout(ready, 200);
  else document.addEventListener('DOMContentLoaded', () => setTimeout(ready, 200));
})();
