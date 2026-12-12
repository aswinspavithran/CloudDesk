/* ==================================================================
   CloudDesk v3.6 — Admin Login entry + dedicated admin sign-in screen
   (#/admin/login route), Main Owner verification via admins/{uid}
   (role main_owner), Google admin login (verify-or-reject, never
   auto-create), admin INVITATIONS (owner generates → invitee signs up
   → owner authorizes — secure without Cloud Functions), audit log.
   Ordinary users are denied; backend enforcement is the Firestore
   rules (platformAdmin()).
   ================================================================== */

/* ==================================================================
   AdminStore — trusted authorization for the admin portal.
   Layer 1 (most trusted): custom claims set by the Firebase Admin SDK
     (Cloud Function snippet in README §Admin). If claims say admin,
     that decision is final — no document is consulted.
   Layer 2: the admin record on Firestore at Admins/{uid} — the
     collection name is CASE-SENSITIVE ("Admins", per platform setup);
     legacy "admins/{uid}" records are still honoured. The record must
     bind the account email, carry an authorized role and be active.
   Enforcement lives in firestore.rules: users read only their OWN
   admin record; only the Main Owner can manage admin records; nobody
   can create or modify a main_owner record through the client.
   ================================================================== */
const ADMIN_ROLES = ['main_owner', 'admin', 'store_manager'];

const AdminStore = {
  async claims(user) {
    try {
      const tok = await user.getIdTokenResult();
      const c = tok.claims || {};
      if (c.role && ADMIN_ROLES.includes(c.role)) return { role: c.role };
      if (c.admin === true) return { role: 'admin' };
      return null;
    } catch (e) { return null; }
  },

  async readDoc(uid) {
    // primary: Admins (case-sensitive, per platform setup) · fallback: admins (legacy)
    let firstDenial = null;
    for (const col of ['Admins', 'admins']) {
      try {
        const d = await Cloud.db.collection(col).doc(uid).get();
        if (d.exists) return { path: col, data: d.data() };
      } catch (e) {
        if (e && e.code === 'permission-denied' && !firstDenial) firstDenial = e.code;
      }
    }
    if (firstDenial) return { denied: true, code: firstDenial };
    return null;
  },

  /* returns { ok:true, role, source } or { ok:false, reason, ...diagnostics } */
  async verifyDetailed(user) {
    const uid = user.uid;
    const claims = await this.claims(user);
    if (claims) return { ok: true, role: claims.role, source: 'custom-claims' };
    const rec = await this.readDoc(uid);
    if (rec && rec.denied) return { ok: false, reason: 'rules', code: rec.code };
    if (!rec) return { ok: false, reason: 'missing', uid };
    const d = rec.data;
    if (d.email && user.email && String(d.email).toLowerCase() !== String(user.email).toLowerCase())
      return { ok: false, reason: 'email', path: rec.path };
    const role = d.role || 'admin';
    if (!ADMIN_ROLES.includes(role)) return { ok: false, reason: 'role', role, path: rec.path };
    if (d.active === false) return { ok: false, reason: 'inactive', path: rec.path };
    return { ok: true, role, source: rec.path, path: rec.path, data: d };
  },

  /* human-readable diagnostics (shown on the admin login screen) */
  diagnostic(v) {
    return {
      rules: 'Security rules deny reading your admin record. Publish the corrected firestore.rules once (Console → Firestore → Rules) — it lets each admin read only their own Admins/{uid} record — then retry.',
      missing: `No admin record exists for your account yet. In Firestore, create the collection "Admins" with a document whose ID is EXACTLY your UID — ${v.uid || '(your UID)'} — and fields: role = "main_owner", active = true, email = your address.`,
      email: 'The admin record is bound to a different email than the account that signed in. Correct the email field on your Admins document or sign in with the bound address.',
      role: `Your admin record has role "${v.role}", which is not an authorized admin role (main_owner, admin, store_manager).`,
      inactive: 'This admin account is deactivated (active = false). The Main Owner can reactivate it in Admin Management.',
    }[v.reason] || 'Admin verification failed. Try again.';
  },
};

window.AdminStore = AdminStore;

const AdminLogin = {
  /* ---------- dedicated screen (#/admin/login) ---------- */
  showScreen() {
    if (document.querySelector('.admin-login-ov')) return;
    location.hash = '#/admin/login';
    const ov = el('div', 'admin-login-ov');
    ov.innerHTML = `
      <div class="al-card glass">
        <div class="al-brand">${ic('shield', 20)} <b>Cloud Desk Admin</b></div>
        <p style="font-size:11.5px;color:var(--text-3);margin:6px 0 14px">Administrator sign-in. Authorization is verified against the platform's admin records on Firestore — signing in alone does not grant admin rights.</p>
        <div class="st-row"><span class="lab">Email</span><input class="input" id="al-em" type="email" autocomplete="username"></div>
        <div class="st-row" style="position:relative"><span class="lab">Password</span><input class="input" id="al-pw" type="password" autocomplete="current-password"><button class="lk-eye" id="al-eye" type="button" title="Show / hide">${ic('eye', 15)}</button></div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
          <button class="btn primary" id="al-go">${ic('shield', 13)} Sign in</button>
          <button class="btn" id="al-google">${ic('globe', 13)} Continue with Google</button>
        </div>
        <div style="display:flex;gap:14px;margin-top:10px;font-size:11.5px">
          <button class="lk-linkbtn" id="al-forgot">Forgot password?</button>
          <button class="lk-linkbtn" id="al-invite">I have an invite code</button>
          <button class="lk-linkbtn" id="al-back">← Back to user login</button>
        </div>
        <div class="lk-err" id="al-err"></div>
        <div class="al-invite"><b style="font-size:11px">Invited administrator?</b><br><span style="font-size:11px;color:var(--text-3)">Create your account with the invited email, then sign in here. The Main Owner authorizes your access from the Admin Portal → Admin Management.</span></div>
      </div>`;
    document.body.appendChild(ov);
    const q = s2 => ov.querySelector(s2);
    q('#al-eye').addEventListener('click', () => {
      const pw = q('#al-pw');
      const hide = pw.type === 'password';
      pw.type = hide ? 'text' : 'password';
      q('#al-eye').innerHTML = ic(hide ? 'eyeOff' : 'eye', 15);
    });
    q('#al-back').addEventListener('click', () => { history.replaceState(null, '', location.pathname + location.search); ov.remove(); });
    q('#al-invite').addEventListener('click', async () => {
      const code = await Modal.prompt('Redeem admin invite', 'Enter the invitation code the Main Owner gave you (sign in to Cloud Desk with the invited account first).');
      if (!code) return;
      try { const c = await AdminLogin.redeemInvite(code); Notify.toast('Invite redeemed', 'Code ' + c + ' claimed. The Main Owner can now authorize this account.', 'check'); }
      catch (e) { Notify.toast('Redeem failed', esc(e.message || e), 'alert'); }
    });
    q('#al-forgot').addEventListener('click', async () => {
      const em = q('#al-em').value.trim();
      if (!em) return Notify.toast('Email needed', 'Enter your account email first.', 'alert');
      const okk = await Account.forgotPassword(em);
      Notify.toast(okk ? 'Reset email sent' : 'Send failed', okk ? 'Check the inbox for a password-reset link.' : 'Could not send a reset email to that address.', okk ? 'check' : 'alert');
    });
    const finish = async () => {
      const err = q('#al-err');
      err.textContent = '';
      const btn = q('#al-go');
      btn.disabled = true;
      btn.innerHTML = '<span class="lk-spin"></span>';
      try {
        if (!Cloud.fbUser) {
          const em = q('#al-em').value.trim(), pw = q('#al-pw').value;
          if (!em || !pw) throw { code: 'fill', message: 'Enter your admin email and password.' };
          await Cloud.auth.signInWithEmailAndPassword(em, pw);
        }
        const v = await AdminStore.verifyDetailed(Cloud.fbUser);
        if (!v.ok) {
          await Cloud.auth.signOut().catch(() => {});
          err.textContent = AdminStore.diagnostic(v);
          return;
        }
        Admin.isAdmin = true;
        Admin.role = v.role;
        ov.remove();
        location.hash = '';
        Notify.toast('Admin access granted', `Signed in as ${v.role === 'main_owner' ? 'Main Owner' : v.role} (verified via ${v.source}).`, 'shield');
        Admin.openPortal();
      } catch (e) {
        err.textContent = e.code === 'fill' ? e.message : e.code === 'auth/wrong-password' ? 'Incorrect email or password.' : e.code === 'auth/user-not-found' ? 'No account with that email.' : e.code === 'auth/too-many-requests' ? 'Too many attempts — wait a moment and retry.' : 'Sign-in failed: ' + (e.code || 'network') + '. Try again.';
      } finally {
        btn.disabled = false;
        btn.innerHTML = ic('shield', 13) + ' Sign in';
      }
    };
    q('#al-go').addEventListener('click', finish);
    ov.addEventListener('keydown', e2 => { if (e2.key === 'Enter') finish(); });
    // Google admin login: verify existing admin, never auto-create
    q('#al-google').addEventListener('click', async () => {
      const err = q('#al-err');
      err.textContent = '';
      try {
        const prov = new firebase.auth.GoogleAuthProvider();
        const res2 = await Cloud.auth.signInWithPopup(prov);
        const v = await AdminStore.verifyDetailed(res2.user);
        if (!v.ok) {
          await Cloud.auth.signOut().catch(() => {});
          err.textContent = v.reason === 'missing'
            ? 'This Google account has no admin record. Admin rights are never granted through Google login alone — the Main Owner must create Admins/' + res2.user.uid + ' or send an invitation.'
            : AdminStore.diagnostic(v);
          return;
        }
        Admin.isAdmin = true;
        Admin.role = v.role;
        ov.remove();
        location.hash = '';
        Notify.toast('Admin access granted', `Signed in as ${v.role === 'main_owner' ? 'Main Owner' : v.role} via Google (verified via ${v.source}).`, 'shield');
        Admin.openPortal();
      } catch (e2) { err.textContent = 'Google sign-in failed: ' + (e2.code || e2.message || 'popup blocked'); }
    });
  },

  /* ---------- top-right Admin Login link on the login screen (#lk-auth) ---------- */
  addWelcomeLink() {
    const lock = document.querySelector('#lock');
    const auth = document.querySelector('#lk-auth');
    if (!lock || !auth || auth.style.display === 'none' || lock.querySelector('.wl-admin-top')) return;
    const link = el('button', 'wl-admin-top');
    link.innerHTML = ic('shield', 12) + ' Admin Login';
    link.addEventListener('click', e2 => {
      e2.stopPropagation();
      this.showScreen();
    });
    lock.appendChild(link);
  },

  /* ---------- hash route protection ---------- */
  route() {
    const h = location.hash || '';
    if (h.startsWith('#/admin')) {
      // any admin route: gate by admins record; unauthenticated → login screen
      if (h === '#/admin/login') { this.showScreen(); return; }
      (async () => {
        await Cloud.state();
        if (!Cloud.fbUser) { this.showScreen(); return; }
        const okk = await Admin.check();
        if (!okk) { Notify.toast('Admin portal', 'This account is not an authorized administrator.', 'alert'); location.hash = ''; return; }
        Admin.openPortal();
      })();
    }
  },

  /* ---------- invitations (owner creates; invitee signs up; owner authorizes) ---------- */
  async createInvite(email, role) {
    if (Admin.role !== 'main_owner') throw new Error('Only the Main Owner can create administrator invitations.');
    const code = uid().slice(0, 8).toUpperCase();
    // The invite document id IS the code — the invitee redeems claims/{uid} against it
    // (rules v3.10). No user-collection scans, no enumeration, no plaintext credentials.
    await Cloud.db.collection('adminInvites').doc(code).set({
      code, email: email.toLowerCase().trim(), role: role === 'main_owner' ? 'admin' : role,
      createdBy: State.user.id, used: false, createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    });
    try { await Cloud.db.collection('auditLog').add({ actor: State.user.id, action: 'admin.invite', target: email.toLowerCase().trim(), role, at: firebase.firestore.FieldValue.serverTimestamp() }); } catch (e) { /* optional */ }
    return code;
  },

  async listPendingInvites() {
    try {
      const s = await Cloud.db.collection('adminInvites').where('used', '==', false).limit(50).get();
      return s.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) { return []; }
  },

  /* owner authorizes a signed-up account matching a pending invite email */
  async authorizeInvite(invite) {
    if (Admin.role !== 'main_owner') throw new Error('Only the Main Owner can authorize administrators.');
    // v3.10: read the invitee's claim instead of scanning the users collection
    // (a users list query is denied by the security rules for everyone, by design).
    let claims = [];
    try {
      const s = await Cloud.db.collection('adminInvites').doc(invite.code).collection('claims').get();
      claims = s.docs.map(d2 => d2.id);
    } catch (e) { throw new Error('Could not read invite claims — deploy rules v3.10 first. ' + (e.code || '')); }
    if (!claims.length) throw new Error('No claim yet — the invitee must be signed in to Cloud Desk and redeem code ' + invite.code + ' (Admin portal → I have an invite code).');
    const claimant = claims[0];
    await Cloud.db.collection('Admins').doc(claimant).set({ role: invite.role || 'admin', active: true, email: invite.email, invitedBy: invite.createdBy, invitedAt: firebase.firestore.FieldValue.serverTimestamp() });
    await Cloud.db.collection('adminInvites').doc(invite.code).set({ used: true, usedBy: claimant, usedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
    try { await Cloud.db.collection('auditLog').add({ actor: State.user.id, action: 'admin.authorize', target: invite.email, role: invite.role, at: firebase.firestore.FieldValue.serverTimestamp() }); } catch (e) { /* optional */ }
  },

  /* invitee redemption (v3.10): the signed-in invitee attaches their UID to the
     invite by code. Never privileged — anyone can only claim THEMSELVES. */
  async redeemInvite(code) {
    const c = String(code || '').trim().toUpperCase();
    if (!/^[A-Z0-9-]{4,16}$/.test(c)) throw new Error('Invite codes look like AB12CD34.');
    if (!State.user) throw new Error('Sign in to Cloud Desk with the invited account first, then redeem the code.');
    await Cloud.db.collection('adminInvites').doc(c).collection('claims').doc(State.user.id)
      .set({ code: c, at: firebase.firestore.FieldValue.serverTimestamp() });
    return c;
  },

  async audit(action, target) {
    try { await Cloud.db.collection('auditLog').add({ actor: State.user.id, action, target: target || null, at: firebase.firestore.FieldValue.serverTimestamp() }); } catch (e) { /* optional */ }
  },
};

/* ---------- Admin Management view inside the Admin Portal ---------- */
function initAdminManagement() {
  document.addEventListener('cd-desktop-ready', () => {
    const portal = () => {
      const w = WinMan.allWins.find(x => x.appId === 'adminportal');
      if (!w || w.el.querySelector('[data-v=admins]')) return;
      const side = w.el.querySelector('.ad-side');
      const row = el('div', 'side-row');
      row.dataset.v = 'admins';
      row.innerHTML = ic('users', 14) + '<span>Admin Management</span>';
      const auditRow = el('div', 'side-row');
      auditRow.dataset.v = 'audit';
      auditRow.innerHTML = ic('clipboard', 14) + '<span>Audit Logs</span>';
      side.appendChild(row);
      side.appendChild(auditRow);
      row.addEventListener('click', async () => {
        w.el.querySelectorAll('.ad-side .side-row').forEach(r2 => r2.classList.toggle('on', r2 === row));
        const main = w.el.querySelector('[data-a=main]');
        const invites = await AdminLogin.listPendingInvites();
        main.innerHTML = `<h2 style="margin:0 0 8px;font-size:18px">Admin Management</h2>
          ${Admin.role !== 'main_owner' ? '<p style="font-size:12px;color:var(--err,#dc2626)">Only the Main Owner can create invitations and authorize administrators.</p>' : `
          <div class="st-card" style="padding:12px;margin-bottom:10px">
            <b style="font-size:12.5px">Invite an administrator</b>
            <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
              <input class="input" data-a="inv-email" placeholder="invitee@example.com" style="flex:1;min-width:180px">
              <select class="input" data-a="inv-role" style="height:34px"><option value="admin">Admin (restricted)</option><option value="store_manager">Store manager</option></select>
              <button class="btn sm primary" data-a="inv-go">Create invitation</button>
            </div>
            <p style="font-size:11px;color:var(--text-3);margin-top:6px">The invitee creates their Cloud Desk account with this email and signs in — then appears below for authorization. Passwords are chosen by the invitee; CloudDesk never sets or stores them.</p>
          </div>`}
          <h3 style="margin:12px 0 6px;font-size:13px">Pending invitations</h3>
          <div data-a="inv-list">${invites.length ? invites.map(i2 => `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:8px 10px;margin-bottom:6px;flex-wrap:wrap">
            <b style="font-size:12px">${esc(i2.email)}</b><small style="color:var(--text-3);margin-left:6px">${esc(i2.role)} · code ${esc(i2.code)}</small>
            <span style="flex:1"></span>
            <button class="btn sm primary" data-auth="${i2.id}">Authorize</button>
            <button class="btn sm danger" data-rev="${i2.id}">Revoke invite</button></div>`).join('') : '<p style="font-size:12px;color:var(--text-3)">No pending invitations.</p>'}</div>`;
        const main2 = main;
        main2.querySelectorAll('[data-auth]').forEach(b2 => b2.addEventListener('click', async () => {
          const inv = invites.find(i2 => i2.id === b2.dataset.auth);
          try { await AdminLogin.authorizeInvite(inv); Notify.toast('Administrator authorized', inv.email + ' can now use the Admin Portal.', 'shield'); row.click(); }
          catch (e2) { Notify.toast('Authorize failed', esc(e2.message || ''), 'alert'); }
        }));
        main2.querySelectorAll('[data-rev]').forEach(b2 => b2.addEventListener('click', async () => {
          const inv = invites.find(i2 => i2.id === b2.dataset.rev);
          if (inv && await Modal.confirm('Revoke invitation', 'The invite code will stop working.', true)) {
            await Cloud.db.collection('adminInvites').doc(inv.id).set({ used: true, revoked: true }, { merge: true });
            row.click();
          }
        }));
        const invGo = main2.querySelector('[data-a=inv-go]');
        if (invGo) invGo.addEventListener('click', async () => {
          const em = main2.querySelector('[data-a=inv-email]').value.trim();
          const role = main2.querySelector('[data-a=inv-role]').value;
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return Notify.toast('Invalid email', 'Enter a valid email address.', 'alert');
          try {
            const code = await AdminLogin.createInvite(em, role);
            Notify.toast('Invitation created', `Share code ${code} with ${em}. They create an account, then you authorize them here.`, 'shield');
            row.click();
          } catch (e2) { Notify.toast('Invite failed', esc(e2.message || ''), 'alert'); }
        });
      });
      auditRow.addEventListener('click', async () => {
        w.el.querySelectorAll('.ad-side .side-row').forEach(r2 => r2.classList.toggle('on', r2 === auditRow));
        const main = w.el.querySelector('[data-a=main]');
        main.innerHTML = '<h2 style="margin:0 0 12px;font-size:18px">Audit Logs</h2><p style="font-size:12px;color:var(--text-3)">Loading…</p>';
        try {
          const s = await Cloud.db.collection('auditLog').orderBy('at', 'desc').limit(100).get();
          main.innerHTML = `<h2 style="margin:0 0 12px;font-size:18px">Audit Logs</h2>` + (s.empty ? '<p style="font-size:12px;color:var(--text-3)">No admin actions recorded yet.</p>' : s.docs.map(d2 => {
            const a = d2.data();
            return `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:7px 10px;margin-bottom:5px"><b style="font-size:12px">${esc(a.action)}</b> <small style="color:var(--text-3)">${esc(a.target || '')} · ${a.at && a.at.toDate ? a.at.toDate().toLocaleString() : ''}</small></div>`;
          }).join(''));
        } catch (e2) { main.innerHTML = `<p style="font-size:12.5px;color:var(--err,#dc2626)">Audit logs need the updated rules deployed. (${esc(e2.code || '')})</p>`; }
      });
    };
    new MutationObserver(() => portal()).observe(document.body, { childList: true, subtree: true });
  });
}

/* ---------- boot ---------- */
(function () {
  const ready = () => {
    try {
      // the auth stage toggles via inline style — poll cheaply until attached
      AdminLogin.addWelcomeLink();
      const wlPoll = setInterval(() => {
        AdminLogin.addWelcomeLink();
        if (document.querySelector('#lock .wl-admin-top')) clearInterval(wlPoll);
      }, 900);
      AdminLogin.route();
      initAdminManagement();
      window.addEventListener('hashchange', () => AdminLogin.route());
    } catch (e) { console.warn('[v3.6] admin init:', e); }
  };
  if (document.readyState !== 'loading') ready();
  else document.addEventListener('DOMContentLoaded', ready);
})();
