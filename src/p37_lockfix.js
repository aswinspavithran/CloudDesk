/* ==================================================================
   CloudDesk — v3.10 cloud-session unlock at the Lock Screen (loads last)
   The stock stage verifies LOCAL user records, and p18 re-defines
   showLockStage outright — so a cloud-only session could never unlock
   (pickUser had no record → tryPass silently returned). Loading after the
   whole chain, this wrapper routes authenticated Firebase sessions to a
   REAL re-authentication unlock (reauthenticateWithCredential).
   ================================================================== */
(function () {
  const boot = () => {
    if (typeof LockScreen === 'undefined' || !LockScreen.showLockStage) { setTimeout(boot, 200); return; }
    const orig = LockScreen.showLockStage;
    LockScreen.showLockStage = function () {
      const cu = (typeof Cloud !== 'undefined') && Cloud.auth && Cloud.auth.currentUser;
      if (!cu || !cu.email) return orig.apply(this, arguments);
      const host = $('#lk-users');
      if (!host) return orig.apply(this, arguments);
      host.innerHTML = `
        <div class="lk-ucard" style="pointer-events:none"><div class="lk-avatar" style="background:linear-gradient(135deg,#2f6feb,#59c2ff)">${esc((cu.email[0] || 'U').toUpperCase())}</div><span>${esc(cu.email)}</span></div>
        <div id="lk-login" style="display:flex">
          <div class="lk-row" style="position:relative;width:100%">
            <input id="lk-pass" class="input" type="password" autocomplete="current-password" placeholder="Account password">
            <button class="lk-eye" id="lk-eye2" type="button" title="Show / hide">${ic('eye', 15)}</button>
          </div>
          <div class="lk-err" id="lk-err"></div>
          <button id="lk-go" class="btn primary go">Unlock</button>
        </div>`;
      const pass = $('#lk-pass'), go = $('#lk-go'), err = $('#lk-err');
      $('#lk-eye2').addEventListener('click', () => { const h = pass.type === 'password'; pass.type = h ? 'text' : 'password'; $('#lk-eye2').innerHTML = ic(h ? 'eyeOff' : 'eye', 15); });
      const verify = async () => {
        const v = pass.value;
        if (!v || go.disabled) return;
        go.disabled = true; go.innerHTML = '<span class="lk-spin"></span>';
        try {
          const cred = firebase.auth.EmailAuthProvider.credential(cu.email, v);
          await cu.reauthenticateWithCredential(cred);
          this.hide();
          if (typeof DesktopUI !== 'undefined') DesktopUI.render();
          if (typeof Taskbar !== 'undefined') Taskbar.render();
          if (typeof Widgets !== 'undefined') Widgets.render();
          const nm = Cloud.niceName ? Cloud.niceName() : cu.email;
          Notify.toast(nm ? `Welcome back, ${esc(nm)}` : 'Welcome back', 'Session unlocked.', 'logo');
        } catch (e) {
          err.textContent = e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential' ? 'Incorrect password.' : 'Unlock failed: ' + (e.code || e.message);
          pass.classList.add('shake');
          setTimeout(() => pass.classList.remove('shake'), 400);
        } finally { go.disabled = false; go.textContent = 'Unlock'; }
      };
      go.addEventListener('click', verify);
      pass.addEventListener('keydown', e => { if (e.key === 'Enter') verify(); });
      setTimeout(() => pass.focus(), 200);
    };
  };
  boot();
})();
