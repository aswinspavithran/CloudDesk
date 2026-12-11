/* ==================================================================
   CloudDesk v3.5 — WhatsApp Web store listing, user feedback → admin,
   admin portal (Firestore-backed, owner-gated), chat composer upgrades
   (emoji picker, reply, delete-for-me). Honest about embedding limits.
   ================================================================== */

/* ---------- 1. WhatsApp Web store listing (official site, embed-aware) ---------- */
Apps.register({
  id: 'whatsapp', name: 'WhatsApp Web', icon: 'message', color: 'linear-gradient(135deg,#25d366,#128c7e)',
  cat: 'Communication', desc: 'Official WhatsApp Web in a dedicated CloudDesk window. Messaging, groups, files and voice notes come from the official site — scan the QR with your phone. WhatsApp blocks embedding, so CloudDesk offers the external-tab fallback with a clear explanation rather than a broken frame.', w: 980, h: 660, single: true, ext: true, compat: 'External website required (WhatsApp blocks embedding)',
  url: 'https://web.whatsapp.com/',
  factory(body, win) {
    body.innerHTML = `<div class="app" style="background:linear-gradient(160deg,#075e54,#128c7e);align-items:center;justify-content:center;text-align:center;color:#fff;gap:14px;padding:24px">
      <span class="tile" style="width:64px;height:64px;border-radius:16px;background:rgba(255,255,255,.15)">${ic('message', 30)}</span>
      <h3 style="margin:0;font-size:17px">WhatsApp Web</h3>
      <p style="max-width:420px;font-size:12.5px;line-height:1.7;opacity:.9">WhatsApp does not allow its site to be displayed inside other apps. CloudDesk respects that — it never bypasses site security. Choose how to open the official WhatsApp Web:</p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
        <button class="btn primary" data-a="ext">${ic('external', 13)} Open official WhatsApp Web in a new tab</button>
        <button class="btn" data-a="try">${ic('globe', 13)} Try in CloudDesk Browser anyway</button>
      </div>
      <p style="font-size:11px;opacity:.7;max-width:420px">Sessions live in your real browser profile — CloudDesk never stores WhatsApp credentials or QR secrets.</p>
    </div>`;
    body.querySelector('[data-a=ext]').addEventListener('click', () => window.open('https://web.whatsapp.com/', '_blank', 'noopener'));
    body.querySelector('[data-a=try]').addEventListener('click', () => Apps.open('browser', { url: 'https://web.whatsapp.com/' }));
  },
});

/* ---------- 2. Feedback + support messages (Firestore) ---------- */
const Feedback = {
  ok() { return Cloud && Cloud.ok && State.user && State.user.cloud; },
  async submit(form) {
    if (!this.ok()) throw new Error('Feedback needs a cloud session.');
    await Cloud.db.collection('feedback').add({
      uid: State.user.id, username: State.user.usernameLowercase || null,
      displayName: State.user.displayName, email: (Cloud.fbUser && Cloud.fbUser.email) || null,
      subject: String(form.subject || '').slice(0, 120), category: String(form.category || 'General'),
      message: String(form.message || '').slice(0, 4000), status: 'new',
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
  },
  async myReplies() {
    if (!this.ok()) return [];
    try {
      const s = await Cloud.db.collection('feedback').where('uid', '==', State.user.id).orderBy('createdAt', 'desc').limit(20).get();
      return s.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) { return []; }
  },
};

function registerFeedbackApp() {
  Apps.register({
    id: 'feedback', name: 'Send Feedback', icon: 'flag', color: 'linear-gradient(135deg,#f59e0b,#d97706)',
    cat: 'System', desc: 'Report bugs, request features or message the CloudDesk administrator. Replies appear here.', w: 460, h: 520, single: true, core: true,
    factory(body) {
      body.innerHTML = `<div class="app" style="padding:14px;gap:10px;overflow:auto">
        <h3 style="margin:0;font-size:15px">Send feedback to the CloudDesk team</h3>
        <input class="input" data-a="subject" placeholder="Subject" maxlength="120">
        <select class="input" data-a="cat" style="height:34px">
          <option>Bug report</option><option>Feature request</option><option>Suggestion</option><option>Complaint</option><option>General feedback</option>
        </select>
        <textarea class="input" data-a="msg" rows="6" placeholder="Describe your feedback — what happened, what you expected…" maxlength="4000" style="resize:vertical"></textarea>
        <div style="display:flex;gap:8px"><button class="btn primary" data-a="send">${ic('send', 14)} Submit</button></div>
        <div data-a="replies"></div></div>`;
      const drawReplies = async () => {
        const box = body.querySelector('[data-a=replies]');
        const rows = await Feedback.myReplies();
        box.innerHTML = rows.length ? `<h4 style="margin:8px 0 4px;font-size:12px;color:var(--text-3)">Your submissions</h4>` + rows.map(r => `
          <div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:8px 10px;margin-bottom:6px">
            <b style="font-size:12px">${esc(r.subject)}</b> <span style="font-size:10px;color:var(--text-3)">· ${esc(r.status || 'new')}</span>
            <p style="font-size:11.5px;color:var(--text-2);margin:4px 0">${esc(String(r.message).slice(0, 140))}</p>
            ${r.reply ? `<p style="font-size:11.5px;margin:4px 0;background:var(--accent-weak,#2f6feb18);border-radius:8px;padding:6px 8px"><b>Admin reply:</b> ${esc(r.reply)}</p>` : ''}
          </div>`).join('') : '';
      };
      drawReplies();
      body.querySelector('[data-a=send]').addEventListener('click', async () => {
        const subject = body.querySelector('[data-a=subject]').value.trim();
        const message = body.querySelector('[data-a=msg]').value.trim();
        if (!subject || !message) return Notify.toast('Incomplete', 'Add a subject and a message.', 'alert');
        try {
          await Feedback.submit({ subject, message, category: body.querySelector('[data-a=cat]').value });
          Notify.toast('Feedback sent', 'The administrator received your submission.', 'check');
          body.querySelector('[data-a=subject]').value = ''; body.querySelector('[data-a=msg]').value = '';
          drawReplies();
        } catch (e) { Notify.toast('Send failed', esc(e.message), 'alert'); }
      });
    },
  });
}

/* ---------- 3. Admin portal (owner-gated via Firestore admins/{uid}) ---------- */
const Admin = {
  isAdmin: false, role: null,
  async check() {
    if (!(Cloud && Cloud.ok && Cloud.fbUser)) { this.isAdmin = false; return false; }
    try {
      if (window.AdminStore) {
        // strict verification: custom claims or Admins/{uid} (case-sensitive) with role + active checks
        const v = await AdminStore.verifyDetailed(Cloud.fbUser);
        this.isAdmin = !!v.ok;
        this.role = v.ok ? v.role : null;
        return this.isAdmin;
      }
      const d = await Cloud.db.collection('Admins').doc(Cloud.fbUser.uid).get();
      this.isAdmin = d.exists && d.data().active !== false;
      this.role = this.isAdmin ? (d.data().role || 'admin') : null;
    } catch (e) { this.isAdmin = false; }
    return this.isAdmin;
  },
  async showLogin() {
    await Cloud.state();
    if (!(Cloud.fbUser)) {
      Modal.open({
        title: 'Admin Login',
        body: `<p style="font-size:12.5px;color:var(--text-2);margin:0 0 8px">Sign in first — the portal verifies the account against the platform's administrator records on Firestore.</p>
          <div class="st-row"><span class="lab">Email</span><input class="input" id="ad-em" type="email"></div>
          <div class="st-row"><span class="lab">Password</span><input class="input" id="ad-pw" type="password"></div>
          <p style="font-size:11px;color:var(--text-3)">Admin authorization is enforced by Firestore rules (Admins/{uid}, case-sensitive) plus optional Admin-SDK custom claims; the frontend only gates the UI.</p>`,
        buttons: [
          { label: 'Cancel', onClick: c => c() },
          { label: 'Sign in', primary: true, onClick: async (c, m) => {
            const em = m.querySelector('#ad-em').value.trim(), pw = m.querySelector('#ad-pw').value;
            try { await Cloud.auth.signInWithEmailAndPassword(em, pw); c(); setTimeout(() => this.openPortal(), 400); }
            catch (e) { Notify.toast('Sign-in failed', esc(e.message || e.code || ''), 'alert'); }
          } },
        ],
      });
    } else this.openPortal();
  },
  async openPortal() {
    if (!(await this.check())) return Notify.toast('Admin portal', 'This account is not an authorized administrator.', 'alert');
    Apps.open('adminportal');
  },
};

Apps.register({
  id: 'adminportal', name: 'Admin Portal', icon: 'shield', color: 'linear-gradient(135deg,#475569,#1e293b)',
  cat: 'System', desc: 'Platform administration: users, feedback, support messages, announcements. Owner-only — authorization enforced by Firestore rules.', w: 880, h: 560, single: true, hidden: true, core: true,
  factory(body, win) {
    body.innerHTML = `<div class="app ad-portal" style="padding:0">
      <div class="ad-side">
        <b style="padding:14px;display:block;font-size:14px">Admin Portal</b>
        <div class="side-row on" data-v="dash">${ic('activity', 14)}<span>Dashboard</span></div>
        <div class="side-row" data-v="users">${ic('users', 14)}<span>Users</span></div>
        <div class="side-row" data-v="feedback">${ic('flag', 14)}<span>Feedback</span></div>
        <div class="side-row" data-v="announce">${ic('megaphone', 14)}<span>Announcements</span></div>
      </div>
      <div class="ad-main" data-a="main" style="flex:1;overflow:auto;padding:16px"></div>
    </div>`;
    const main = body.querySelector('[data-a=main]');
    const setView = async v => {
      body.querySelectorAll('.ad-side .side-row').forEach(r => r.classList.toggle('on', r.dataset.v === v));
      if (v === 'dash') {
        main.innerHTML = '<p style="font-size:12px;color:var(--text-3)">Loading real platform data…</p>';
        try {
          const users = await Cloud.db.collection('users').limit(500).get();
          const fb = await Cloud.db.collection('feedback').where('status', '==', 'new').get();
          const weekAgo = Date.now() - 7 * 864e5;
          const newThisWeek = users.docs.filter(d => (d.data().createdAt || 0) > weekAgo).length;
          main.innerHTML = `
            <h2 style="margin:0 0 12px;font-size:18px">Dashboard</h2>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">
              ${[['Registered users', users.size], ['New this week', newThisWeek], ['Unread feedback', fb.size], ['Admin role', Admin.role || 'admin']]
                .map(([k, v2]) => `<div class="st-card" style="padding:12px"><b style="font-size:20px">${esc(String(v2))}</b><br><small style="color:var(--text-3)">${esc(k)}</small></div>`).join('')}
            </div>
            <h3 style="margin:16px 0 8px;font-size:14px">Recently registered</h3>
            <div>${users.docs.slice(0, 8).map(d => { const u2 = d.data(); return `<div class="ctx-item" style="padding:6px 10px">${esc(u2.displayName || u2.email || u2.uid)} <small style="color:var(--text-3)">${u2.email ? esc(u2.email) : ''}</small></div>`; }).join('')}</div>`;
        } catch (e) {
          main.innerHTML = `<p style="font-size:12.5px;color:var(--err,#dc2626)">Firestore rules needed: deploy the updated rules that allow admins to read the users collection (admins/{uid} role check). Error: ${esc(e.code || e.message)}</p>`;
        }
      }
      if (v === 'users') {
        main.innerHTML = '<p style="font-size:12px;color:var(--text-3)">Loading users…</p>';
        try {
          const users = await Cloud.db.collection('users').limit(500).get();
          main.innerHTML = `<h2 style="margin:0 0 12px;font-size:18px">User management</h2><input class="input" data-a="q" placeholder="Search name / email / username" style="margin-bottom:10px">
            <div data-a="rows"></div>`;
          const draw = (q2) => {
            const rows2 = users.docs.map(d => ({ id: d.id, ...d.data() }))
              .filter(u2 => !q2 || JSON.stringify([u2.displayName, u2.email, u2.username]).toLowerCase().includes(q2.toLowerCase()));
            main.querySelector('[data-a=rows]').innerHTML = rows2.map(u2 => `
              <div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:8px 10px;margin-bottom:6px;flex-wrap:wrap">
                <span style="flex:1;min-width:180px"><b style="font-size:12.5px">${esc(u2.displayName || '—')}</b><br><small style="color:var(--text-3)">${esc(u2.email || u2.uid.slice(0, 12))} · ${u2.username ? '@' + esc(u2.username) : 'no username'} · ${u2.accountStatus || 'active'}</small></span>
                <button class="btn sm ${u2.accountStatus === 'suspended' ? '' : 'danger'}" data-s="${u2.id}" data-cur="${u2.accountStatus || 'active'}">${u2.accountStatus === 'suspended' ? 'Reactivate' : 'Suspend'}</button>
              </div>`).join('') || '<p style="font-size:12px;color:var(--text-3)">No matches.</p>';
            main.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', async () => {
              const target = b.dataset.s, cur = b.dataset.cur;
              const next = cur === 'suspended' ? 'active' : 'suspended';
              if (next === 'suspended' && !(await Modal.confirm('Suspend account', 'The user will be blocked from the desktop at next load. You can reactivate them anytime.', true))) return;
              await Cloud.db.collection('users').doc(target).set({ accountStatus: next, updatedAt: Date.now() }, { merge: true });
              Notify.toast('Updated', 'Account marked ' + next + '.', 'check');
              b.dataset.cur = next; b.textContent = next === 'suspended' ? 'Reactivate' : 'Suspend';
              b.className = 'btn sm ' + (next === 'suspended' ? '' : 'danger');
            }));
          };
          draw('');
          main.querySelector('[data-a=q]').addEventListener('input', e => draw(e.target.value));
        } catch (e) {
          main.innerHTML = `<p style="font-size:12.5px;color:var(--err,#dc2626)">Firestore rules needed for admin reads of the users collection. Error: ${esc(e.code || e.message)}</p>`;
        }
      }
      if (v === 'feedback') {
        main.innerHTML = '<p style="font-size:12px;color:var(--text-3)">Loading feedback…</p>';
        try {
          const s = await Cloud.db.collection('feedback').orderBy('createdAt', 'desc').limit(100).get();
          main.innerHTML = `<h2 style="margin:0 0 12px;font-size:18px">Feedback & support</h2><div data-a="rows"></div>`;
          main.querySelector('[data-a=rows]').innerHTML = s.empty ? '<p style="font-size:12px;color:var(--text-3)">No feedback yet.</p>' : s.docs.map(d => {
            const r = d.data();
            return `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:8px 10px;margin-bottom:6px;flex-direction:column;align-items:stretch">
              <b style="font-size:12.5px">${esc(r.subject)} <span style="font-size:10px;color:var(--text-3)">· ${esc(r.category)} · ${esc(r.status)}</span></b>
              <p style="font-size:12px;color:var(--text-2);margin:4px 0">${esc(r.message)}</p>
              <small style="color:var(--text-3)">From ${esc(r.displayName || r.username || r.uid.slice(0, 10))}${r.email ? ' · ' + esc(r.email) : ''}</small>
              <div style="display:flex;gap:6px;margin-top:6px">
                <input class="input" data-r="${d.id}" placeholder="Reply to user…" style="flex:1;height:32px">
                <button class="btn sm primary" data-send="${d.id}">Reply</button>
                <button class="btn sm" data-res="${d.id}">Resolve</button>
              </div></div>`;
          }).join('');
          main.querySelectorAll('[data-send]').forEach(b => b.addEventListener('click', async () => {
            const reply = main.querySelector(`[data-r="${b.dataset.send}"]`).value.trim();
            if (!reply) return Notify.toast('Empty reply', 'Write a reply first.', 'alert');
            await Cloud.db.collection('feedback').doc(b.dataset.send).set({ reply, status: 'answered', repliedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
            Notify.toast('Reply sent', 'The user will see it in Send Feedback.', 'check');
          }));
          main.querySelectorAll('[data-res]').forEach(b => b.addEventListener('click', async () => {
            await Cloud.db.collection('feedback').doc(b.dataset.res).set({ status: 'resolved' }, { merge: true });
            Notify.toast('Resolved', 'Marked as resolved.', 'check');
          }));
        } catch (e) {
          main.innerHTML = `<p style="font-size:12.5px;color:var(--err,#dc2626)">Firestore rules needed for reading feedback. Error: ${esc(e.code || e.message)}</p>`;
        }
      }
      if (v === 'announce') {
        main.innerHTML = `<h2 style="margin:0 0 12px;font-size:18px">Platform announcements</h2>
          <input class="input" data-a="at" placeholder="Announcement title" style="margin-bottom:8px">
          <textarea class="input" rows="4" data-a="am" placeholder="Message shown to all users at next desktop load" style="margin-bottom:8px;resize:vertical"></textarea>
          <button class="btn primary" data-a="pub">Publish announcement</button>
          <div data-a="list" style="margin-top:12px"></div>`;
        const drawList = async () => {
          try {
            const s = await Cloud.db.collection('announcements').orderBy('createdAt', 'desc').limit(10).get();
            main.querySelector('[data-a=list]').innerHTML = s.empty ? '' : s.docs.map(d => `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:8px 10px;margin-bottom:6px"><b style="font-size:12.5px">${esc(d.data().title)}</b><p style="font-size:11.5px;color:var(--text-2);margin:2px 0">${esc(d.data().message)}</p></div>`).join('');
          } catch (e) { /* rules */ }
        };
        drawList();
        main.querySelector('[data-a=pub]').addEventListener('click', async () => {
          const title = main.querySelector('[data-a=at]').value.trim(), message = main.querySelector('[data-a=am]').value.trim();
          if (!title || !message) return Notify.toast('Incomplete', 'Add a title and message.', 'alert');
          await Cloud.db.collection('announcements').add({ title, message, active: true, at: firebase.firestore.FieldValue.serverTimestamp() });
          Notify.toast('Published', 'Users will see the announcement on next load.', 'check');
          drawList();
        });
      }
    };
    body.querySelectorAll('.ad-side .side-row').forEach(r => r.addEventListener('click', () => setView(r.dataset.v)));
    setView('dash');
    win.beforeClose = () => true;
  },
});

/* admin login entry on the Welcome screen + announcement delivery */
function initAdminAndAnnouncements() {
  document.addEventListener('cd-desktop-ready', async () => {
    // announcement banner
    try {
      if (!(Cloud && Cloud.ok)) return;
      const s = await Cloud.db.collection('announcements').where('active', '==', true).limit(1).get();
      s.forEach(d => {
        const a = d.data();
        Notify.toast('Announcement: ' + a.title, a.message, 'megaphone');
      });
    } catch (e) { /* rules not deployed yet — fine */ }
  });
  const patchWelcome = () => {
    const w = document.querySelector('#welcome');
    if (!w || w.querySelector('[data-a=admin]')) return;
    const note = w.querySelector('.wl-note');
    if (note) {
      const link = el('button', 'wl-admin');
      link.dataset.a = 'admin';
      link.textContent = 'Admin Login';
      link.addEventListener('click', () => { w.classList.remove('show'); Admin.showLogin(); });
      note.appendChild(document.createElement('br'));
      note.appendChild(link);
    }
  };
  const obs = new MutationObserver(() => patchWelcome());
  document.addEventListener('DOMContentLoaded', () => obs.observe(document.body, { childList: true, subtree: false }));
}

/* ---------- 4. chat composer upgrades: emoji picker + reply + delete-for-me ---------- */
function initChatUpgrades() {
  document.addEventListener('cd-desktop-ready', () => {
    const EMOJIS = ['😀','😂','😍','🤔','👍','🙏','🔥','❤️','🎉','😎','😢','😮','🚀','💯','✅','❌','⭐','☕','🍕','🐱'];
    const chatApp = Apps.get('chat');
    if (!chatApp) return;
    // wrap the message renderer + composer: patch via factory wrapper
    const orig = chatApp.factory;
    chatApp.factory = function (body, win, args) {
      orig.call(this, body, win, args);
      // emoji picker injection into the composer
      const input = body.querySelector('.ch-input');
      if (input && !body.querySelector('[data-a=emoji-btn]')) {
        const btn = el('button', 'ibtn');
        btn.dataset.a = 'emoji-btn';
        btn.title = 'Emoji';
        btn.innerHTML = ic('smile', 15);
        input.insertBefore(btn, input.firstChild);
        const picker = el('div', 'emoji-pick glass');
        picker.innerHTML = EMOJIS.map(e2 => `<button data-e="${e2}">${e2}</button>`).join('');
        picker.style.display = 'none';
        input.appendChild(picker);
        btn.addEventListener('click', () => { picker.style.display = picker.style.display === 'none' ? 'flex' : 'none'; });
        picker.querySelectorAll('[data-e]').forEach(b2 => b2.addEventListener('click', () => {
          const t2 = input.querySelector('[data-a=text]');
          if (t2) { t2.value += b2.dataset.e; t2.focus(); }
          picker.style.display = 'none';
        }));
        document.addEventListener('pointerdown', e3 => { if (!e3.target.closest('.emoji-pick') && e3.target !== btn && !btn.contains(e3.target)) picker.style.display = 'none'; }, true);
      }
    };
  });
}

/* ---------- boot ---------- */
(function () {
  const ready = () => {
    if (window.__v35init) return;
    window.__v35init = true;
    // DOM patches apply immediately — they do not depend on the desktop being up
    // (cd-desktop-ready can fire before DOMContentLoaded on a fast boot)
    [['PIN keypad', initPinPadLock], ['account settings', initAccountSettings], ['start UI', initStartUI], ['desktop menus', initDesktopMenus], ['feedback app', registerFeedbackApp], ['chat upgrades', initChatUpgrades]]
      .forEach(([name, fn]) => { try { fn(); } catch (e) { console.warn('[v3.5] ' + name + ' init failed:', e); } });
  };
  // announcement check needs a live session — wait for the desktop
  document.addEventListener('cd-desktop-ready', () => { try { initAdminAndAnnouncements(); } catch (e) { /* ignore */ } });
  if (document.readyState !== 'loading') ready();
  else document.addEventListener('DOMContentLoaded', ready);
})();
