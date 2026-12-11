/* ==================================================================
   CloudDesk v3.5 — Premium lock screen: futuristic digital PIN keypad
   Glass panel, neon accents, dot indicators, shake on error, keyboard
   numpad support, rate limiting (5 fails → 30 s lockout). Connects to
   the existing Power/PIN verification (salted SHA-256) — no plaintext.
   ================================================================== */

const PinPad = {
  pin: '',
  fails: 0, lockUntil: 0,

  render(host, c, onSuccess) {
    const digits = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];
    host.innerHTML = `
      <div class="pinpad glass">
        <div class="pp-title">Enter your PIN</div>
        <div class="pp-dots" data-a="dots">${'<i></i>'.repeat(this._len(c) || 4)}</div>
        <div class="pp-grid">${digits.map(d => `<button class="pp-k ${d === 'C' || d === '⌫' ? 'pp-fn' : ''}" data-k="${d}">${d}</button>`).join('')}</div>
        <div class="pp-err" data-a="err"></div>
        <button class="pp-unlock" data-a="go">${ic('unlock', 14)} Unlock</button>
      </div>`;
    const dots = host.querySelector('[data-a=dots]');
    const err = host.querySelector('[data-a=err]');
    const length = this._len(c);
    const refresh = () => { [...dots.children].forEach((d, i) => d.classList.toggle('on', i < this.pin.length)); };
    const submit = async () => {
      if (Date.now() < this.lockUntil) { err.textContent = `Too many attempts — locked for ${Math.ceil((this.lockUntil - Date.now()) / 1000)} s.`; return; }
      if (this.pin.length < length) { err.textContent = `Enter all ${length} digits.`; return; }
      const h = await Auth.hash(this.pin, c.pinSalt);
      if (h !== c.pinHash) {
        this.fails++;
        if (this.fails >= 5) { this.lockUntil = Date.now() + 30000; this.fails = 0; err.textContent = 'Too many incorrect attempts — locked for 30 seconds.'; }
        else err.textContent = 'Incorrect PIN. Try again.';
        dots.classList.add('shake');
        setTimeout(() => dots.classList.remove('shake'), 420);
        this.pin = ''; refresh();
        return;
      }
      this.pin = ''; this.fails = 0;
      onSuccess();
    };
    host.querySelectorAll('.pp-k').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k;
      err.textContent = '';
      if (k === 'C') this.pin = '';
      else if (k === '⌫') this.pin = this.pin.slice(0, -1);
      else if (this.pin.length < length) this.pin += k;
      refresh();
    }));
    const go = host.querySelector('[data-a=go]');
    go.addEventListener('click', submit);
    host._keyHandler = e => {
      if (/^\d$/.test(e.key) && this.pin.length < length) { this.pin += e.key; refresh(); }
      else if (e.key === 'Backspace') { this.pin = this.pin.slice(0, -1); refresh(); }
      else if (e.key === 'Enter') submit();
      else if (e.key === 'Escape') { this.pin = ''; refresh(); }
    };
    document.addEventListener('keydown', host._keyHandler);
  },

  _len(c) { return (c.pinHash && c.pinLen) || 4; },
  destroy(host) { if (host && host._keyHandler) document.removeEventListener('keydown', host._keyHandler); },
};

/* hook: when the lock stage renders and PIN is enabled, show the keypad
   instead of the plain password input */
function initPinPadLock() {
  const orig = LockScreen.showLockStage;
  LockScreen.showLockStage = function () {
    orig.call(this);
    Power.cfg().then(c => {
      if (!(c.pinEnabled && c.pinHash)) return;
      const host = $('#lk-lockuser');
      const row = host.querySelector('.lk-row');
      if (row) row.style.display = 'none';
      const err = host.querySelector('#lu-err');
      if (err) err.textContent = '';
      const pad = el('div');
      host.insertBefore(pad, err);
      PinPad.render(pad, c, () => Power.unlockSuccess());
      // keep power options working; clean keypad listener on unlock
      const obs = setInterval(() => {
        if (host.style.display === 'none') { PinPad.destroy(pad); pad.remove(); clearInterval(obs); }
      }, 300);
    });
  };
}
