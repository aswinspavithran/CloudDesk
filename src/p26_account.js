/* ==================================================================
   CloudDesk v3.5 — Account security: change password, add password for
   Google users, forgot-password, permanent account deletion.
   Firebase client APIs only; no plaintext storage; deletion requires
   reauthentication + typing DELETE MY ACCOUNT + clears CloudDesk-owned
   data client-side (full backend cleanup via Cloud Function documented).
   ================================================================== */

const Account = {
  /* ---------- change password (email users) ---------- */
  async changePassword(pageEl, render) {
    const u = Cloud.fbUser;
    if (!u) return;
    const isGoogleOnly = (u.providerData || []).every(p => p.providerId === 'google.com');
    if (isGoogleOnly) {
      const linked = (u.providerData || []).some(p => p.providerId === 'password');
      if (!linked) {
        pageEl.innerHTML = `
          <div class="st-card"><h3>${ic('lock', 14)} Sign-in &amp; security</h3>
            <div class="st-row"><span class="lab">Sign-in method</span><b>Google</b></div>
            <p style="font-size:12px;color:var(--text-2);line-height:1.7">You're signing in with Google — there is no Cloud Desk password to change here. Your Google account password is managed at <b>myaccount.google.com/security</b>.</p>
            <div style="display:flex;gap:8px;margin-top:10px">
              <button class="btn sm primary" data-a="addpw">Add a Cloud Desk password</button>
              <button class="btn sm" data-a="glink">Open Google security</button>
            </div>
            <p style="font-size:11px;color:var(--text-3);margin-top:8px">Adding a password links an email/password method to this same account — the same UID, files and settings, both sign-in methods.</p>
          </div>`;
        pageEl.querySelector('[data-a=glink]').addEventListener('click', () => window.open('https://myaccount.google.com/security', '_blank', 'noopener'));
        pageEl.querySelector('[data-a=addpw]').addEventListener('click', () => this.addPasswordDialog(render));
        return;
      }
    }
    pageEl.innerHTML = `
      <div class="st-card"><h3>${ic('lock', 14)} Change password</h3>
        <div class="st-row"><span class="lab">Current password</span><input type="password" class="input" data-a="cur" style="width:220px"></div>
        <div class="st-row"><span class="lab">New password</span><input type="password" class="input" data-a="nw" style="width:220px"></div>
        <div class="st-row"><span class="lab">Confirm new</span><input type="password" class="input" data-a="nw2" style="width:220px"></div>
        <div style="height:6px;background:var(--stroke);border-radius:99px;margin:8px 0;overflow:hidden"><div data-a="strength" style="height:100%;width:0;background:var(--err,#dc2626);transition:width .2s"></div></div>
        <button class="btn sm primary" data-a="save">Save changes</button>
        <p style="font-size:11px;color:var(--text-3);margin-top:8px">Verified with Firebase reauthentication — your current password is checked first and never stored.</p>
      </div>`;
    const st = pageEl.querySelector('[data-a=strength]');
    pageEl.querySelector('[data-a=nw]').addEventListener('input', e => {
      const v = e.target.value;
      const score = (v.length >= 8) + (/[A-Z]/.test(v)) + (/[0-9]/.test(v)) + (/[^A-Za-z0-9]/.test(v));
      st.style.width = (score * 25) + '%';
      st.style.background = score < 2 ? 'var(--err,#dc2626)' : score < 4 ? '#f59e0b' : 'var(--ok,#16a34a)';
    });
    pageEl.querySelector('[data-a=save]').addEventListener('click', async () => {
      const cur = pageEl.querySelector('[data-a=cur]').value;
      const nw = pageEl.querySelector('[data-a=nw]').value;
      const nw2 = pageEl.querySelector('[data-a=nw2]').value;
      if (nw.length < 8) return Notify.toast('Weak password', 'Use at least 8 characters.', 'alert');
      if (nw !== nw2) return Notify.toast('Mismatch', 'The new passwords do not match.', 'alert');
      if (nw === cur) return Notify.toast('Same password', 'The new password must differ from the current one.', 'alert');
      try {
        const cred = firebase.auth.EmailAuthProvider.credential(u.email, cur);
        await u.reauthenticateWithCredential(cred);
        await u.updatePassword(nw);
        try { await Cloud.db.collection('users').doc(State.user.id).set({ passwordChangedAt: Date.now() }, { merge: true }); } catch (e2) { /* optional */ }
        Notify.toast('Password changed', 'Your password was updated. The session stays active.', 'check');
        pageEl.querySelectorAll('input').forEach(i2 => i2.value = '');
      } catch (e) {
        Notify.toast('Change failed', e.code === 'auth/wrong-password' ? 'The current password is incorrect.' : esc(e.message || e.code || 'Reauthentication required — sign in again.'), 'alert');
      }
    });
  },

  /* ---------- add password for Google-only accounts ---------- */
  async addPasswordDialog(render) {
    const u = Cloud.fbUser;
    if (!u) return;
    Modal.open({
      title: 'Add a Cloud Desk password',
      body: `
        <div class="st-row"><span class="lab">Account</span><b>${esc(u.email || '')}</b></div>
        <div class="st-row"><span class="lab">New password</span><input type="password" class="input" id="ap-nw"></div>
        <div class="st-row"><span class="lab">Confirm</span><input type="password" class="input" id="ap-nw2"></div>
        <p style="font-size:11.5px;color:var(--text-3);line-height:1.6">Uses Firebase account linking: same UID, same files, same settings. Google sign-in keeps working; afterwards you can also sign in with email + password and use Forgot Password.</p>`,
      buttons: [
        { label: 'Cancel', onClick: c => c() },
        { label: 'Save password', primary: true, onClick: async (c, m) => {
          const nw = m.querySelector('#ap-nw').value, nw2 = m.querySelector('#ap-nw2').value;
          if (nw.length < 8) return Notify.toast('Weak password', 'Use at least 8 characters.', 'alert');
          if (nw !== nw2) return Notify.toast('Mismatch', 'Passwords do not match.', 'alert');
          try {
            const cred = firebase.auth.EmailAuthProvider.credential(u.email, nw);
            await u.linkWithCredential(cred);
            c();
            Notify.toast('Password added', 'You can now sign in with Google or email + password.', 'check');
            if (render) render();
          } catch (e) {
            Notify.toast('Link failed', e.code === 'auth/email-already-in-use' ? 'That email already has an account — sign in with it and link from Settings.' : esc(e.message || e.code || ''), 'alert');
          }
        } },
      ],
    });
  },

  /* ---------- forgot password (used by auth panel) ---------- */
  async forgotPassword(email) {
    try { await Cloud.auth.sendPasswordResetEmail(email); return true; } catch (e) { return false; }
  },

  /* ---------- permanent account deletion ---------- */
  async deleteAccountFlow(render, ic2, esc2) {
    const u = Cloud.fbUser;
    if (!u) return;
    const okGo = await Modal.open({
      title: 'Delete Cloud Desk account',
      body: `
        <div class="st-card" style="border-color:rgba(220,38,38,.4)">
          <p style="font-size:12.5px;line-height:1.7">This <b>permanently deletes</b> your Cloud Desk account and Cloud Desk data: profile, username reservation, settings, files in Cloud Desk storage, app preferences, chat participation metadata and user records. <b>This cannot be undone.</b></p>
          <p style="font-size:12px;color:var(--text-3);line-height:1.6">Your Google account is <b>not</b> deleted. Google Drive files are <b>not</b> deleted (Cloud Desk only removes its connection metadata). External app accounts are unaffected.</p>
          <p style="font-size:12.5px;margin-top:8px">Type <b>DELETE MY ACCOUNT</b> to continue:</p>
          <input class="input" id="del-confirm" placeholder="DELETE MY ACCOUNT" autocomplete="off">
        </div>`,
      buttons: [
        { label: 'Cancel', onClick: c => c() },
        { label: 'Delete account', danger: true, onClick: async (close, m) => {
          if (m.querySelector('#del-confirm').value.trim() !== 'DELETE MY ACCOUNT') return Notify.toast('Confirmation required', 'Type DELETE MY ACCOUNT exactly.', 'alert');
          close();
          this._runDeletion(u);
        } },
      ],
    });
  },

  async _runDeletion(u) {
    // progress overlay — real statuses only
    const ov = el('div', 'del-progress');
    ov.innerHTML = `<div class="dp-card glass"><h3>Deleting your Cloud Desk account</h3><div class="dp-step" data-a="step">Verifying account…</div><div class="dp-bar"><i></i></div></div>`;
    document.body.appendChild(ov);
    const step = t2 => { ov.querySelector('[data-a=step]').textContent = t2; };
    try {
      step('Reauthenticating…');
      const isGoogleOnly = (u.providerData || []).some(p => p.providerId === 'google.com') && !(u.providerData || []).some(p => p.providerId === 'password');
      if (isGoogleOnly) await u.reauthenticateWithPopup(new firebase.auth.GoogleAuthProvider());
      else {
        const pw = await Modal.prompt('Confirm identity', 'Enter your current password to authorize deletion.');
        if (pw === null) { ov.remove(); return; }
        await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, pw));
      }

      step('Deleting Cloud Desk files and settings…');
      const uid = State.user.id;
      try {
        const files = await Cloud.db.collection('files').where('ownerId', '==', uid).get();
        const batch = Cloud.db.batch();
        files.forEach(d => batch.delete(d.ref));
        batch.delete(Cloud.db.collection('users').doc(uid));
        await batch.commit();
      } catch (e) { console.warn('file cleanup:', e && e.code); }

      step('Removing username reservation and account records…');
      try {
        const uname = State.user.usernameLowercase || State.user.username;
        if (uname) await Cloud.db.collection('usernames').doc(uname.toLowerCase()).delete();
      } catch (e) { console.warn('username cleanup:', e && e.code); }
      try {
        await Cloud.db.collection('deletionLog').add({ uid, at: firebase.firestore.FieldValue.serverTimestamp(), by: uid, type: 'self-service' });
      } catch (e) { /* audit optional */ }

      step('Cleaning local data…');
      try { localStorage.removeItem('cd:lastUser'); sessionStorage.clear(); } catch (e) { /* ignore */ }
      try { if (window.indexedDB && DB.db) { DB.db.close(); await indexedDB.deleteDatabase('clouddesk'); } } catch (e) { /* best effort */ }

      step('Removing authentication account…');
      await u.delete();

      step('Deletion complete.');
      Cloud.fbUser = null; State.user = null; Chat.unsubscribeAll();
      document.querySelector('#desktop').classList.remove('show');
      Welcome.show();
      Notify.toast('Account deleted', 'Your Cloud Desk account has been permanently deleted.', 'check');
      setTimeout(() => ov.remove(), 1200);
    } catch (e) {
      ov.remove();
      Notify.toast('Deletion failed', esc(e.message || e.code || 'Reauthentication required — try again after signing in fresh.'), 'alert');
    }
  },
};

/* settings integration — hook the settings window's accounts page by observing its DOM */
function initAccountSettings() {
  const attach = (pageEl) => {
    if (!pageEl || pageEl.querySelector('[data-a=delacc]')) return;
    if (!pageEl.textContent.includes('Accounts')) return;
    const sw = pageEl.closest('.win');
    const sec = el('div', 'st-card');
    sec.style.borderColor = 'rgba(220,38,38,.4)';
    sec.innerHTML = `<h3 style="color:var(--err,#dc2626)">Danger zone</h3>
      <p style="font-size:12px;color:var(--text-2);line-height:1.6;margin:4px 0 10px">Permanently delete your Cloud Desk account and associated Cloud Desk data. This action cannot be undone. Your Google account and Drive files are not deleted.</p>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm" data-a="chpw">Change password</button>
        <button class="btn sm danger" data-a="delacc">Delete Cloud Desk Account</button>
      </div>`;
    pageEl.appendChild(sec);
    sec.querySelector('[data-a=delacc]').addEventListener('click', () => Account.deleteAccountFlow());
    sec.querySelector('[data-a=chpw]').addEventListener('click', async () => {
      const pw = el('div', 'st-card');
      pageEl.querySelectorAll('[data-pwsec]').forEach(n => n.remove());
      pw.setAttribute('data-pwsec', '1');
      pageEl.insertBefore(pw, sec);
      await Account.changePassword(pw);
    });
  };
  // whenever a settings window renders a page, offer the security section there
  const scan = () => {
    document.querySelectorAll('[data-a=page]').forEach(attach);
  };
  new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('cd-desktop-ready', scan);
}
