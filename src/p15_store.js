/* ==================================================================
   CloudDesk — App Store, Settings, Sticky Notes, Clock, 2048
   ================================================================== */

/* ---------------- Sticky Notes ---------------- */
Apps.register({
  id: 'sticky', name: 'Sticky Notes', icon: 'sticky', color: 'linear-gradient(135deg,#fde047,#ca8a04)',
  cat: 'Productivity', desc: 'Quick coloured notes that autosave.', w: 460, h: 520,
  factory(body, win) {
    const COLORS = ['#fde68a', '#fca5a5', '#bbf7d0', '#bfdbfe', '#e9d5ff', '#fbcfe8'];
    let notes = [];
    body.innerHTML = `<div class="app">
      <button class="btn primary sn-add" data-a="add">${ic('plus', 13)} New note</button>
      <div class="sn-list" data-a="list"></div>
    </div>`;
    const list = body.querySelector('[data-a=list]');
    async function load() { notes = await KV.get('stickynotes', []); render(); }
    function render() {
      list.innerHTML = notes.length ? notes.map(n => `
        <div class="sn-note" data-id="${n.id}" style="background:${n.color}">
          <textarea placeholder="Write something…">${esc(n.text)}</textarea>
          <div class="ops">
            <button data-c="${n.id}" title="Change colour">${ic('palette', 12)}</button>
            <button data-x="${n.id}" title="Delete">${ic('trash', 12)}</button>
          </div>
        </div>`).join('') : '<div class="empty" style="padding:30px"><b>No notes yet</b><p>Click “New note” to add your first sticky note.</p></div>';
      list.querySelectorAll('.sn-note').forEach(node => {
        const n = notes.find(x => x.id === node.dataset.id);
        const ta = node.querySelector('textarea');
        ta.addEventListener('input', debounce(async () => { n.text = ta.value; await KV.set('stickynotes', notes); }, 400));
        node.querySelector('[data-c]').addEventListener('click', () => {
          n.color = COLORS[(COLORS.indexOf(n.color) + 1) % COLORS.length];
          KV.set('stickynotes', notes); render();
        });
        node.querySelector('[data-x]').addEventListener('click', async () => {
          notes = notes.filter(x => x.id !== n.id);
          await KV.set('stickynotes', notes); render();
        });
      });
    }
    body.querySelector('[data-a=add]').addEventListener('click', () => {
      notes.unshift({ id: uid(), color: COLORS[Math.floor(Math.random() * COLORS.length)], text: '' });
      KV.set('stickynotes', notes); render();
      const first = list.querySelector('textarea'); if (first) first.focus();
    });
    load();
  },
});

/* ---------------- Clock ---------------- */
Apps.register({
  id: 'clock', name: 'Clock', icon: 'clock', color: 'linear-gradient(135deg,#38bdf8,#0369a1)',
  cat: 'Utilities', desc: 'Clock, stopwatch, timer and world times.', w: 460, h: 500,
  factory(body, win) {
    body.innerHTML = `<div class="app">
      <div class="app-bar">
        <div class="seg"><button data-t="clock" class="on">Clock</button><button data-t="sw">Stopwatch</button><button data-t="timer">Timer</button><button data-t="world">World</button></div>
      </div>
      <div data-a="pane" style="flex:1;overflow-y:auto"></div>
    </div>`;
    const pane = body.querySelector('[data-a=pane]');
    let mode = 'clock', swT = 0, swRun = null, laps = [], timerLeft = 0, timerRun = null;
    const fmtSw = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${String(Math.floor(ms % 1000 / 10)).padStart(2, '0')}`;
    function render() {
      if (mode === 'clock') {
        const d = new Date();
        pane.innerHTML = `<div class="clk-big">${d.toLocaleTimeString()}</div>
          <div class="clk-sub">${d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</div>`;
      } else if (mode === 'sw') {
        pane.innerHTML = `<div class="clk-big">${fmtSw(swT)}</div>
          <div style="display:flex;gap:8px;justify-content:center;padding:10px">
            <button class="btn ${swRun ? '' : 'primary'}" data-a="sws">${swRun ? 'Stop' : 'Start'}</button>
            <button class="btn" data-a="swl" ${swRun ? '' : 'disabled'}>Lap</button>
            <button class="btn" data-a="swr">Reset</button>
          </div>
          ${laps.length ? '<div style="padding:0 40px 20px">' + laps.map((l, i) => `<div class="kv"><span>Lap ${i + 1}</span><b>${fmtSw(l)}</b></div>`).join('') + '</div>' : ''}`;
        pane.querySelector('[data-a=sws]').addEventListener('click', () => {
          if (swRun) { clearInterval(swRun); swRun = null; } else { const t0 = Date.now() - swT; swRun = setInterval(() => { swT = Date.now() - t0; const el2 = pane.querySelector('.clk-big'); if (el2) el2.textContent = fmtSw(swT); }, 50); }
          render();
        });
        pane.querySelector('[data-a=swl]').addEventListener('click', () => { laps.push(swT); render(); });
        pane.querySelector('[data-a=swr]').addEventListener('click', () => { clearInterval(swRun); swRun = null; swT = 0; laps = []; render(); });
      } else if (mode === 'timer') {
        pane.innerHTML = `<div class="clk-big">${timerLeft ? Math.floor(timerLeft / 60) + ':' + String(timerLeft % 60).padStart(2, '0') : '0:00'}</div>
          <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap;padding:10px">
            ${[1, 3, 5, 10, 25].map(m => `<button class="btn sm" data-min="${m}">${m} min</button>`).join('')}
          </div>
          <div style="display:flex;gap:8px;justify-content:center;padding:6px">
            <button class="btn ${timerRun ? '' : 'primary'}" data-a="ts" ${timerLeft ? '' : 'disabled'}>${timerRun ? 'Pause' : 'Start'}</button>
            <button class="btn" data-a="tr">Reset</button>
          </div>`;
        pane.querySelectorAll('[data-min]').forEach(b => b.addEventListener('click', () => { timerLeft = +b.dataset.min * 60; clearInterval(timerRun); timerRun = null; render(); }));
        const ts = pane.querySelector('[data-a=ts]'), tr = pane.querySelector('[data-a=tr]');
        if (ts) ts.addEventListener('click', () => {
          if (timerRun) { clearInterval(timerRun); timerRun = null; }
          else {
            timerRun = setInterval(() => {
              timerLeft--;
              if (timerLeft <= 0) { clearInterval(timerRun); timerRun = null; Notify.push('Timer finished', 'Your countdown reached zero.', 'clock'); mode = 'timer'; }
              if (mode === 'timer') render();
            }, 1000);
          }
          render();
        });
        if (tr) tr.addEventListener('click', () => { clearInterval(timerRun); timerRun = null; timerLeft = 0; render(); });
      } else {
        const zones = [['Local', undefined], ['London', 'Europe/London'], ['New York', 'America/New_York'], ['Tokyo', 'Asia/Tokyo'], ['Sydney', 'Australia/Sydney'], ['Dubai', 'Asia/Dubai']];
        pane.innerHTML = `<div class="clk-tiles" style="padding-top:20px">${zones.map(([n, tz]) => {
          let t = 'n/a';
          try { t = new Date().toLocaleTimeString([], { timeZone: tz, hour: '2-digit', minute: '2-digit' }); } catch (e) { /* tz unavailable */ }
          return `<div class="clk-tile"><div class="tz">${n}</div><div class="tt">${t}</div></div>`;
        }).join('')}</div>`;
      }
    }
    body.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
      mode = b.dataset.t;
      body.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b));
      render();
    }));
    render();
    const iv = setInterval(() => { if (mode === 'clock' || mode === 'world') render(); }, 1000);
    win.onClose = () => clearInterval(iv);
  },
});

/* ---------------- 2048 ---------------- */
Apps.register({
  id: 'g2048', name: '2048', icon: 'gamepad', color: 'linear-gradient(135deg,#fbbf24,#b45309)',
  cat: 'Games', desc: 'The classic tile-merging puzzle. Arrow keys or swipe.', w: 480, h: 560,
  factory(body, win) {
    let grid = [], score = 0, best = 0;
    body.innerHTML = `<div class="app">
      <div class="app-bar"><b style="font-size:13.5px">2048</b><span style="flex:1"></span>
        <span class="badge">Score <b data-a="score">0</b></span><span class="badge">Best <b data-a="best">0</b></span>
        <button class="btn sm primary" data-a="new">New game</button></div>
      <div style="flex:1;display:grid;place-items:center;padding:12px">
        <div class="g2048" data-a="grid"></div>
      </div>
      <div class="statusbar"><span>Arrow keys / WASD or swipe to move tiles</span></div>
    </div>`;
    const gridEl = body.querySelector('[data-a=grid]');
    async function init() { best = await KV.get('g2048best', 0); newGame(); }
    function newGame() {
      grid = Array.from({ length: 4 }, () => Array(4).fill(0));
      score = 0; addTile(); addTile(); draw();
    }
    function addTile() {
      const empty = [];
      grid.forEach((row, r) => row.forEach((v, c) => { if (!v) empty.push([r, c]); }));
      if (!empty.length) return;
      const [r, c] = empty[Math.floor(Math.random() * empty.length)];
      grid[r][c] = Math.random() < 0.9 ? 2 : 4;
    }
    function draw() {
      gridEl.innerHTML = '';
      grid.forEach(row => row.forEach(v => {
        const d = el('div', 'cell' + (v ? ' v' + Math.min(v, 2048) : ''), v ? v : '');
        gridEl.appendChild(d);
      }));
      body.querySelector('[data-a=score]').textContent = score;
      body.querySelector('[data-a=best]').textContent = Math.max(best, score);
    }
    function move(dir) {
      let moved = false;
      const rot = n => { // rotate matrix n*90° clockwise
        let g = grid.map(r => [...r]);
        for (let i = 0; i < n; i++) g = g[0].map((_, c) => g.map(r => r[c]).reverse());
        return g;
      };
      const n = { left: 0, up: 1, right: 2, down: 3 }[dir];
      let g = rot(n);
      g = g.map(row => {
        let vals = row.filter(v => v);
        for (let i = 0; i < vals.length - 1; i++) {
          if (vals[i] === vals[i + 1]) { vals[i] *= 2; score += vals[i]; vals.splice(i + 1, 1); }
        }
        while (vals.length < 4) vals.push(0);
        return vals;
      });
      // rotate back
      for (let i = 0; i < (4 - n) % 4; i++) g = g[0].map((_, c) => g.map(r => r[c]).reverse());
      if (JSON.stringify(g) !== JSON.stringify(grid)) { moved = true; grid = g; addTile(); }
      draw();
      if (moved && score > best) { best = score; KV.set('g2048best', best); }
      if (moved && !grid.flat().includes(0) && !canMove()) Notify.push('2048', `Game over — score ${score}.`, 'gamepad');
    }
    function canMove() {
      for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
        if (c < 3 && grid[r][c] === grid[r][c + 1]) return true;
        if (r < 3 && grid[r][c] === grid[r + 1][c]) return true;
      }
      return false;
    }
    body.addEventListener('keydown', e => {
      const k = { ArrowLeft: 'left', a: 'left', ArrowUp: 'up', w: 'up', ArrowRight: 'right', d: 'right', ArrowDown: 'down', s: 'down' }[e.key];
      if (k) { e.preventDefault(); move(k); }
    });
    body.tabIndex = 0;
    let ts = null;
    body.addEventListener('touchstart', e => { ts = e.touches[0]; }, { passive: true });
    body.addEventListener('touchend', e => {
      if (!ts) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - ts.clientX, dy = t.clientY - ts.clientY;
      if (Math.abs(dx) + Math.abs(dy) > 30) move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      ts = null;
    }, { passive: true });
    body.querySelector('[data-a=new]').addEventListener('click', newGame);
    body.addEventListener('pointerdown', () => body.focus());
    init();
  },
});

/* ---------------- CloudDesk App Store ---------------- */
/* per-user library metadata (installedAt, lastOpenedAt, shortcut prefs) */
const Store = {
  async libraryMeta(id, patch) {
    const lib = (await KV.get('storeLibrary', {})) || {};
    lib[id] = Object.assign({ installedAt: Date.now(), lastOpenedAt: null, desktopShortcut: true }, lib[id] || {}, patch || {});
    await KV.set('storeLibrary', lib);
    return lib[id];
  },
  async library() { return (await KV.get('storeLibrary', {})) || {}; },
};

const CATALOG = [
  { id: 'sticky', ver: '1.2.0', stars: '★★★★☆', downloads: '12.4k' },
  { id: 'clock', ver: '1.1.0', stars: '★★★★★', downloads: '9.8k' },
  { id: 'terminal', ver: '1.3.0', stars: '★★★★☆', downloads: '7.1k' },
  { id: 'g2048', ver: '1.0.4', stars: '★★★★★', downloads: '15.2k' },
  { id: 'remote', name: 'Remote Windows Desktop', icon: 'monitor', color: 'linear-gradient(135deg,#0ea5e9,#164e63)',
    cat: 'Coming soon', desc: 'Connect to a properly provisioned Windows VM through an Apache Guacamole gateway. Requires backend setup — see README.', ver: '—', pending: true },
];

Apps.register({
  id: 'store', name: 'CloudDesk App Store', icon: 'store', color: 'linear-gradient(135deg,#7c3aed,#4c1d95)',
  cat: 'System', desc: 'Discover and install apps for your CloudDesk.', w: 940, h: 620, single: true, core: true,
  factory(body, win, args) {
    let cat = 'All', q = (args && args.search) || '', mine = false, sort = 'default';
    body.innerHTML = `
      <div class="app">
        <div class="as-hero">
          <b>CloudDesk App Store</b>
          <p>Real applications for your desktop — built-ins plus official third-party web apps. Installation registers launch configurations per account; nothing is faked.</p>
        </div>
        <div class="as-card" data-a="feat" style="display:none;margin:0 0 12px"></div>
        <div class="as-tools">
          <div class="ex-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg><input placeholder="Search apps, categories, publishers" data-a="q"></div>
          <select data-a="sort" style="border-radius:9px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px;height:32px"><option value="default">Sort: default</option><option value="name">Sort: name</option><option value="category">Sort: category</option></select>
          <button class="btn sm" data-a="mine">My library</button>
        </div>
        <div class="as-cats" data-a="cats"></div>
        <div class="as-grid" data-a="grid"></div>
      </div>`;
    const grid = body.querySelector('[data-a=grid]');
    const catsEl = body.querySelector('[data-a=cats]');
    body.querySelector('[data-a=q]').value = q;
    let view = 'grid'; // grid | details | library | admin
    let detailId = null;
    const FEAT_ID = 'vscode';
    body.querySelector('[data-a=sort]').addEventListener('change', e => { sort = e.target.value; render(); });
    body.querySelector('[data-a=mine]').addEventListener('click', () => { view = view === 'library' ? 'grid' : 'library'; render(); });
    // resilient wrapper: a catalogue/storage hiccup must show an error card,
    // never a silently empty grid ("no apps in store")
    async function render() {
      try { await renderUnsafe(); }
      catch (e) {
        console.error('store render:', e);
        grid.innerHTML = `<div class="empty" style="width:100%;padding:30px 16px">${ic('alert', 40)}<b>The Store could not load its catalogue</b><p style="max-width:440px">${esc(String((e && e.message) || e))}. Try reopening the Store. Your installed apps and the built-in catalogue are unaffected.</p><button class="btn primary" data-rtry>Retry</button></div>`;
        const rb = grid.querySelector('[data-rtry]');
        if (rb) rb.addEventListener('click', () => render());
      }
    }
    async function renderUnsafe() {
      const lib = await Store.library();
      const installed = await Apps.installedIds();
      const exts = EXTAPPS.catalog().map(a => ({ id: a.id, app: Apps.get(a.id) || null, ext: a }));
      // register ext apps lazily so cards always exist
      for (const e of exts) if (!e.app) { EXTAPPS.register(e.ext); e.app = Apps.get(e.ext.id); }
      const builtin = CATALOG.filter(c => !c.pending).map(c => ({ id: c.id, app: Apps.get(c.id), ext: null })).filter(c => c.app);
      const all = builtin.concat(exts).filter(c => c.app);
      const feat = all.find(c => c.id === FEAT_ID);

      /* category chips */
      const CATS = ['All', 'Built-ins', 'Office & Productivity', 'Design & Creativity', 'Video & Audio', 'Programming & Development', 'Communication', 'Project Management', 'PDF & Documents', 'Google Workspace'];
      const mineBtn = body.querySelector('[data-a=mine]');
      catsEl.innerHTML = CATS.map(c => `<button class="${c === cat && view === 'grid' ? 'on' : ''}" data-cat="${c}">${c}</button>`).join('') +
        (EXTAPPS.isAdmin() ? `<button data-admin="${EXTAPPS.isAdmin()}" class="${view === 'admin' ? 'on' : ''}">${ic('edit', 11)} Admin</button>` : '');
      catsEl.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => { cat = b.dataset.cat; view = 'grid'; render(); }));
      catsEl.querySelectorAll('[data-admin]').forEach(b => b.addEventListener('click', () => { view = view === 'admin' ? 'grid' : 'admin'; render(); }));
      mineBtn.classList.toggle('on', view === 'library');

      /* admin view */
      if (view === 'admin') { renderAdmin(); return; }

      /* details view */
      if (view === 'details' && detailId) { renderDetail(await Store.library()); return; }

      /* library view */
      if (view === 'library') { renderLibrary(lib, installed); return; }

      /* grid view */
      let apps = all.slice();
      if (cat === 'Built-ins') apps = builtin;
      else if (cat !== 'All') apps = apps.filter(c => (c.ext ? c.ext.cat : c.app.cat) === cat);
      if (q) apps = apps.filter(c => c.app.name.toLowerCase().includes(q.toLowerCase()) || (c.app.desc || '').toLowerCase().includes(q.toLowerCase()) || (c.ext && (c.ext.publisher || '').toLowerCase().includes(q.toLowerCase())) || (c.ext && (c.ext.cat || '').toLowerCase().includes(q.toLowerCase())));
      if (sort === 'name') apps.sort((a, b) => a.app.name.localeCompare(b.app.name));
      if (sort === 'category') apps.sort((a, b) => (a.ext ? a.ext.cat : '').localeCompare(b.ext ? b.ext.cat : ''));
      const featBan = body.querySelector('[data-a=feat]');
      if (feat && featBan && cat === 'All' && !q) {
        featBan.style.display = '';
        featBan.innerHTML = `<div class="top"><span class="tile" style="--tbg:${feat.app.color};width:52px;height:52px;border-radius:14px">${ic(feat.app.icon, 28)}</span>
          <div style="min-width:0"><div class="nm" style="font-size:16px">Featured · ${esc(feat.app.name)}</div><div class="ds" style="color:var(--text-2)">${esc(feat.app.desc)}</div></div>
          <button class="btn primary" data-f-open>${ic(installed.includes(feat.id) ? 'zap' : 'download', 13)} ${installed.includes(feat.id) ? 'Open' : 'Install'}</button></div>`;
        featBan.querySelector('[data-f-open]').addEventListener('click', () => { installed.includes(feat.id) ? Apps.open(feat.id) : EXTAPPS.install(feat.id).then(render); });
      } else if (featBan) featBan.style.display = 'none';

      grid.innerHTML = apps.length ? '' : '<div class="empty" style="grid-column:1/-1"><b>Nothing found</b><p>Try a different search or category.</p></div>';
      for (const c of apps) {
        const isInst = installed.includes(c.id);
        const meta = lib[c.id] || {};
        const card = el('div', 'as-card');
        const pub = c.ext ? c.ext.publisher : 'CloudDesk';
        card.innerHTML = `
          <div class="top"><span class="tile" style="--tbg:${c.app.color}">${ic(c.app.icon, 24)}</span>
            <div style="min-width:0"><div class="nm">${esc(c.app.name)}</div><div class="cat">${esc(c.ext ? c.ext.cat : c.app.cat)} · ${esc(pub || '—')}</div></div>
            ${isInst ? '<span style="font-size:10px;color:var(--ok,#16a34a);font-weight:700;margin-left:auto">INSTALLED</span>' : ''}</div>
          <div class="ds">${esc(c.app.desc)}</div>
          <div class="foot">
            <span class="ver">${c.ext ? esc(c.ext.pricing || 'Free') : 'v' + (c.ver || '1.0')}</span>
            <span class="ver">${c.ext ? (c.ext.mode === 'embed' ? 'embeds in window' : 'opens externally') : 'local app'}</span>
          </div>
          <div class="foot">
            <span style="flex:1"></span>
            ${isInst
              ? `<button class="btn sm" data-un>Uninstall</button><button class="btn sm primary" data-op>Open</button>`
              : `<button class="btn sm primary" data-in>${ic('download', 12)} Install</button>`}
          </div>`;
        card.addEventListener('click', e => { if (!e.target.closest('button')) { detailId = c.id; view = 'details'; render(); } });
        card.querySelector('[data-in]')?.addEventListener('click', () => (c.ext ? EXTAPPS.install(c.id) : Apps.install(c.id)).then(render));
        card.querySelector('[data-un]')?.addEventListener('click', async () => { if (await Modal.confirm('Uninstall', `Remove ${esc(c.app.name)} from your library? (Third-party accounts and files are never affected.)`, true)) (c.ext ? EXTAPPS.uninstall(c.id) : Apps.uninstall(c.id)).then(render); });
        card.querySelector('[data-op]')?.addEventListener('click', () => (c.ext ? EXTAPPS.launch(c.id) : Apps.open(c.id)));
        grid.appendChild(card);
      }
      const remote = el('div', 'as-card');
      remote.innerHTML = `
        <div class="top"><span class="tile" style="--tbg:linear-gradient(135deg,#0ea5e9,#164e63)">${ic('monitor', 24)}</span>
          <div><div class="nm">Remote Windows Desktop</div><div class="cat">Coming soon</div></div></div>
        <div class="ds">Run a real, separately provisioned Windows machine from CloudDesk via Apache Guacamole. Kept strictly separate from the browser desktop — a browser cannot execute Windows .exe files natively, and CloudDesk never pretends otherwise.</div>
        <div class="foot"><span class="ver">backend integration required</span><button class="btn sm" data-info>Learn more</button></div>`;
      remote.querySelector('[data-info]').addEventListener('click', () => Modal.open({
        title: 'Remote Windows Desktop — integration plan',
        wide: true,
        body: `<p>CloudDesk is a browser desktop: it <b>cannot</b> run Windows .exe files inside the browser, and it will never fake that it can.</p>
          <p style="margin-top:8px">The optional remote-desktop feature works like this:</p>
          <ul style="margin:8px 0 8px 20px;line-height:1.7">
            <li>You (or your organisation) provision a real Windows VM (Azure, AWS, on-prem…).</li>
            <li>An <b>Apache Guacamole</b> gateway exposes that VM over HTML5 remote desktop (RDP).</li>
            <li>CloudDesk embeds the Guacamole client in a separate “Remote Desktop” app window after you sign in to the gateway.</li>
            <li>Nothing is shared with the local CloudDesk desktop — separate sessions, separate data.</li>
          </ul>
          <p>This requires server infrastructure, so it ships as a pending integration rather than a button that pretends to work.</p>`,
        buttons: [{ label: 'OK', primary: true }],
      }));
      grid.appendChild(remote);
    }

    async function renderDetail(lib) {
      const installed = await Apps.installedIds();
      const c = [{ id: null, app: Apps.get(detailId), ext: null }, ...EXTAPPS.catalog().map(a => ({ id: a.id, app: Apps.get(a.id), ext: a }))].find(x => x.id === detailId && x.app) || { app: Apps.get(detailId), ext: EXTAPPS.get(detailId) };
      if (!c || !c.app) { view = 'grid'; render(); return; }
      const isInst = installed.includes(detailId);
      const ext = c.ext;
      grid.innerHTML = `
        <div style="grid-column:1/-1;display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;align-items:center;gap:10px"><button class="btn sm" data-back>${ic('chev-left', 12)} Back</button><b style="flex:1"></b></div>
          <div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">
            <span class="tile" style="--tbg:${c.app.color};width:84px;height:84px;border-radius:20px">${ic(c.app.icon, 44)}</span>
            <div style="flex:1;min-width:220px">
              <div style="font-size:20px;font-weight:700">${esc(c.app.name)}</div>
              <div style="font-size:12px;color:var(--text-3);margin:4px 0 8px">${esc(ext ? ext.cat : c.app.cat)} · ${esc(ext ? ext.publisher : 'CloudDesk built-in')}</div>
              <p style="font-size:13px;line-height:1.7">${esc(c.app.desc)}</p>
              <div class="cap-table" style="margin-top:10px">
                ${ext ? `
                  <div class="kv"><span>Official website</span><b><a href="${esc(ext.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--accent)">${esc(ext.url.replace('https://', ''))}</a></b></div>
                  <div class="kv"><span>Opening method</span><b>${ext.mode === 'embed' ? 'Embedded in a desktop window (service permits iframes)' : 'External browser tab (service blocks embedding)'}</b></div>
                  <div class="kv"><span>Pricing</span><b>${esc(ext.pricing || '—')}</b></div>
                  <div class="kv"><span>Authentication</span><b>${esc(ext.auth || '—')}</b></div>
                  <div class="kv"><span>Integration status</span><b>Launch registered · real official service</b></div>`
                : `<div class="kv"><span>Type</span><b>CloudDesk built-in web app (runs fully inside the OS)</b></div>
                   <div class="kv"><span>Pricing</span><b>Free · part of CloudDesk</b></div>`}
              </div>
              <div style="display:flex;gap:8px;margin-top:14px">
                ${isInst
                  ? `<button class="btn primary" data-op>${ic('zap', 13)} Open</button><button class="btn sm" data-un>${ic('trash', 13)} Uninstall</button><button class="btn sm" data-site>${ic('external', 13)} Website</button>`
                  : `<button class="btn primary" data-in>${ic('download', 13)} Install</button>${ext ? `<button class="btn sm" data-site>${ic('external', 13)} Visit site</button>` : ''}`}
              </div>
              <p style="font-size:11px;color:var(--text-3);margin-top:10px">Installation registers the launch configuration and shortcuts in CloudDesk for your account. It never touches third-party accounts or files. For external apps, sign in on the provider\'s official site — CloudDesk never collects third-party passwords.</p>
            </div>
          </div>
        </div>`;
      grid.querySelector('[data-back]').addEventListener('click', () => { view = 'grid'; render(); });
      grid.querySelector('[data-in]')?.addEventListener('click', () => (ext ? EXTAPPS.install(detailId) : Apps.install(detailId)).then(render));
      grid.querySelector('[data-un]')?.addEventListener('click', async () => { if (await Modal.confirm('Uninstall', `Remove ${esc(c.app.name)}?`, true)) (ext ? EXTAPPS.uninstall(detailId) : Apps.uninstall(detailId)).then(render); });
      grid.querySelector('[data-op]')?.addEventListener('click', () => (ext ? EXTAPPS.launch(detailId) : Apps.open(detailId)));
      grid.querySelector('[data-site]')?.addEventListener('click', () => window.open(ext.url, '_blank', 'noopener'));
    }

    async function renderLibrary(lib) {
      const installed = await Apps.installedIds();
      grid.innerHTML = installed.length ? '' : '<div class="empty" style="grid-column:1/-1"><b>Your library is empty</b><p>Install apps from the store to see them here.</p></div>';
      for (const id of installed) {
        const app = Apps.get(id); if (!app) continue;
        const meta = lib[id] || {};
        const ext = EXTAPPS.get(id);
        const pinned = (await KV.get('pinned', [])).includes(id);
        const card = el('div', 'as-card');
        card.innerHTML = `
          <div class="top"><span class="tile" style="--tbg:${app.color}">${ic(app.icon, 24)}</span>
            <div style="min-width:0"><div class="nm">${esc(app.name)}</div><div class="cat">${esc(ext ? ext.cat : app.cat)}</div></div></div>
          <div class="ds" style="font-size:11.5px;color:var(--text-3)">Installed ${meta.installedAt ? new Date(meta.installedAt).toLocaleDateString() : '—'} · Last opened ${meta.lastOpenedAt ? new Date(meta.lastOpenedAt).toLocaleDateString() : 'never'}</div>
          <div class="foot" style="flex-wrap:wrap;gap:6px">
            <button class="btn sm primary" data-op>Open</button>
            <button class="btn sm" data-pin>${pinned ? 'Unpin' : 'Pin'} taskbar</button>
            <button class="btn sm" data-sc>Desktop shortcut: ${meta.desktopShortcut === false ? 'off' : 'on'}</button>
            <button class="btn sm" data-un>Uninstall</button>
          </div>`;
        card.querySelector('[data-op]').addEventListener('click', () => (ext ? EXTAPPS.launch(id) : Apps.open(id)));
        card.querySelector('[data-pin]').addEventListener('click', async () => {
          const pins = await KV.get('pinned', []);
          if (pinned.includes(id)) await KV.set('pinned', pins.filter(i2 => i2 !== id)); else pins.push(id);
          await KV.set('pinned', pins); await Taskbar.render(); render();
        });
        card.querySelector('[data-sc]').addEventListener('click', async () => { await Store.libraryMeta(id, { desktopShortcut: meta.desktopShortcut === false }); await DesktopUI.render(); render(); });
        card.querySelector('[data-un]').addEventListener('click', async () => { if (await Modal.confirm('Uninstall', `Remove ${esc(app.name)}?`, true)) (ext ? EXTAPPS.uninstall(id) : Apps.uninstall(id)).then(render); });
        grid.appendChild(card);
      }
    }

    async function renderAdmin() {
      grid.innerHTML = `<div style="grid-column:1/-1"><h3 style="font-size:15px">Store admin — catalog management</h3>
        <p style="font-size:12px;color:var(--text-3);margin:6px 0 12px">Signed in as <b>${esc(State.user.username)}</b>. Administrators can edit catalog metadata (description, URL, category, featured/availability). Changes are per-install overrides stored in KV and validated against the built-in catalog — users can never inject new arbitrary apps.</p>
        <p style="font-size:11.5px;color:var(--text-3)">Add your email to <code>ADMIN_EMAILS</code> in src/p11c_store.js (or KV key <code>u:&lt;uid&gt;:storeAdmins</code> via the console) to gain admin access.</p></div>`;
      for (const a of EXTAPPS.catalog()) {
        const ov = EXTAPPS.overrides()[a.id] || {};
        const card = el('div', 'as-card');
        card.innerHTML = `
          <div class="top"><span class="tile" style="--tbg:${a.color}">${ic(a.icon, 20)}</span>
            <div style="min-width:0"><div class="nm">${esc(a.name)}${ov.featured ? ' ★' : ''}</div><div class="cat">${esc(a.cat)} · ${esc(a.mode)}</div></div></div>
          <input class="input" data-f="url" value="${esc(ov.url || a.url)}" style="font-size:11px;margin:6px 0">
          <div class="foot" style="gap:6px;flex-wrap:wrap">
            <button class="btn sm" data-fs>Save URL</button>
            <button class="btn sm" data-fd>${ov.featured ? 'Unfeature' : 'Feature'}</button>
            <button class="btn sm" data-fx>${ov.enabled === false ? 'Enable' : 'Disable'}</button>
          </div>`;
        card.querySelector('[data-fs]').addEventListener('click', async () => {
          const v = card.querySelector('[data-f=url]').value.trim();
          if (!/^https:\/\//.test(v)) { Notify.toast('Invalid URL', 'Launch URLs must be official https:// addresses.', 'alert'); return; }
          await EXTAPPS.saveOverride(a.id, { url: v });
          Notify.toast('Catalog updated', a.name + ' launch URL saved (override).', 'check');
        });
        card.querySelector('[data-fd]').addEventListener('click', async () => { await EXTAPPS.saveOverride(a.id, { featured: !ov.featured }); renderAdmin(); });
        card.querySelector('[data-fx]').addEventListener('click', async () => { await EXTAPPS.saveOverride(a.id, { enabled: ov.enabled === false }); renderAdmin(); });
        grid.appendChild(card);
      }
    }
    body.querySelector('[data-a=q]').addEventListener('input', debounce(e => { q = e.target.value; render(); }, 200));
    render();
  },
});

/* ---------------- Settings ---------------- */
Apps.register({
  id: 'settings', name: 'Settings', icon: 'settings', color: 'linear-gradient(135deg,#94a3b8,#475569)',
  cat: 'System', desc: 'Personalise CloudDesk: theme, wallpaper, account, storage.', w: 900, h: 580, single: true, core: true,
  factory(body, win, args) {
    let page = (args && args.page) || 'personalization';
    body.innerHTML = `
      <div class="app">
        <div class="app-bar"><button class="ibtn" data-a="menu" title="Sections">${ic('list', 15)}</button><b data-a="ptitle" style="font-size:13.5px">Settings</b></div>
        <div class="app-flex">
          <div class="st-nav" data-a="nav"></div>
          <div class="st-page" data-a="page"></div>
        </div>
      </div>`;
    const nav = body.querySelector('[data-a=nav]'), pageEl = body.querySelector('[data-a=page]');
    const PAGES = [
      ['system', 'System', 'monitor'], ['personalization', 'Personalisation', 'palette'], ['accounts', 'Accounts', 'user'],
      ['peripherals', 'Peripherals', 'mouse'], ['display', 'Display', 'monitor'], ['security', 'Security', 'lock'], ['chat', 'Chat', 'user'], ['storage', 'Storage', 'hard-drive'], ['apps', 'Apps', 'store'], ['about', 'About', 'info'],
    ];
    function renderNav() {
      nav.innerHTML = PAGES.map(([id, n, icn]) => `<div class="side-row ${id === page ? 'on' : ''}" data-p="${id}">${ic(icn, 15)}<span class="n">${n}</span></div>`).join('');
      nav.querySelectorAll('[data-p]').forEach(b => b.addEventListener('click', () => { page = b.dataset.p; render(); }));
    }
    async function render() {
      renderNav();
      const [, name] = PAGES.find(p => p[0] === page);
      body.querySelector('[data-a=ptitle]').textContent = name;
      const s = State.settings;
      if (page === 'peripherals') { PERIPH.SettingsPage.render(pageEl); return; }
      if (page === 'personalization') {
        pageEl.innerHTML = `
          <h2>Personalisation</h2><p class="desc">Make CloudDesk feel like yours.</p>
          <div class="st-card"><h3>Theme</h3>
            <div class="seg"><button data-th="light" class="${s.theme === 'light' ? 'on' : ''}">${ic('sun', 13)} Light</button><button data-th="dark" class="${s.theme === 'dark' ? 'on' : ''}">${ic('moon', 13)} Dark</button></div>
          </div>
          <div class="st-card"><h3>Accent colour</h3><div class="swatch-row">${['#2f6feb', '#7c3aed', '#0d9488', '#16a34a', '#ea580c', '#dc2626', '#db2777'].map(c =>
            `<button class="swatch ${s.accent === c ? 'on' : ''}" data-ac="${c}" style="background:${c}"></button>`).join('')}</div></div>
          <div class="st-card"><h3>Wallpaper</h3><div class="wp-grid">
            ${Object.entries(WALLPAPERS).map(([k, w]) => `<div class="wp-thumb ${s.wallpaper === k && !s.customWallpaper ? 'on' : ''}" data-wp="${k}" style="background:${w.css}"><span>${w.name}</span></div>`).join('')}
            <div class="wp-thumb ${s.customWallpaper ? 'on' : ''}" data-wp="custom" style="${s.customWallpaper ? `background-image:url(${s.customWallpaper})` : 'background:var(--hover)'}"><span>Custom…</span></div>
          </div><p style="font-size:11.5px;color:var(--text-3);margin-top:8px">Custom images are resized and stored locally on this device.</p></div>
          <div class="st-card"><h3>Effects</h3>
            <label class="check" style="padding:6px 0"><input type="checkbox" data-s="transparency" ${s.transparency ? 'checked' : ''}> Transparency effects (glassmorphism)</label>
            <label class="check" style="padding:6px 0"><input type="checkbox" data-s="widgets" ${s.widgets ? 'checked' : ''}> Show desktop widgets</label>
            <label class="check" style="padding:6px 0"><input type="checkbox" data-s="taskbarCenter" ${s.taskbarCenter ? 'checked' : ''}> Centre taskbar icons</label>
          </div>`;
        pageEl.querySelectorAll('[data-th]').forEach(b => b.addEventListener('click', async () => { s.theme = b.dataset.th; await saveSettings(); applySettings(); Widgets.render(); render(); }));
        pageEl.querySelectorAll('[data-ac]').forEach(b => b.addEventListener('click', async () => { s.accent = b.dataset.ac; await saveSettings(); applySettings(); render(); }));
        pageEl.querySelectorAll('[data-wp]').forEach(b => b.addEventListener('click', async () => {
          if (b.dataset.wp === 'custom') {
            const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
            inp.addEventListener('change', async () => {
              const file = inp.files[0];
              if (!file) return;
              const img = new Image();
              img.onload = async () => {
                const c = document.createElement('canvas');
                const scale = Math.min(1, 1920 / img.width);
                c.width = img.width * scale; c.height = img.height * scale;
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                s.customWallpaper = c.toDataURL('image/jpeg', 0.82);
                await saveSettings(); applySettings(); render();
                Notify.toast('Wallpaper updated', 'Custom wallpaper saved on this device.', 'image');
              };
              img.src = await blobToDataURL(file);
            });
            inp.click();
          } else { s.wallpaper = b.dataset.wp; s.customWallpaper = null; await saveSettings(); applySettings(); render(); }
        }));
        pageEl.querySelectorAll('[data-s]').forEach(cb => cb.addEventListener('change', async () => { s[cb.dataset.s] = cb.checked; await saveSettings(); applySettings(); Widgets.render(); Taskbar.render(); render(); }));
      }
      else if (page === 'system') {
        const est = await storageEstimate();
        pageEl.innerHTML = `
          <h2>System</h2><p class="desc">Real, browser-reported information about this device. CloudDesk never invents hardware statistics.</p>
          <div class="st-card"><h3>Device</h3>
            <div class="cap-table">
              <div class="kv"><span>Logical CPU cores</span><b>${navigator.hardwareConcurrency || '<span class="cap-no">not exposed</span>'}</b></div>
              <div class="kv"><span>Approx. device memory</span><b>${navigator.deviceMemory ? navigator.deviceMemory + ' GB' : '<span class="cap-no">not exposed</span>'}</b></div>
              <div class="kv"><span>Platform</span><b>${esc(navigator.platform || '—')}</b></div>
              <div class="kv"><span>Browser storage quota</span><b>${est ? fmtBytes(est.quota || 0) : '<span class="cap-no">not exposed</span>'}</b></div>
            </div>
          </div>
          <div class="st-card"><h3>Display</h3>
            <div class="st-row"><span class="lab">Brightness<small>Overlay dimming (software)</small></span><input type="range" min="30" max="100" value="${Math.round((State.brightness || 1) * 100)}" data-a="bri" style="width:180px"></div>
            <div class="st-row"><span class="lab">Screen</span><b>${screen.width} × ${screen.height}</b></div>
          </div>
          <div class="st-card"><h3>Power & session</h3>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn" data-a="lock">${ic('lock', 13)} Lock</button>
              <button class="btn" data-a="signout">${ic('log-out', 13)} Sign out</button>
              <button class="btn" data-a="restart">${ic('refresh', 13)} Restart CloudDesk</button>
            </div>
            <div class="st-card" style="margin-top:12px;border-color:rgba(220,38,38,.35)"><h3 style="color:var(--err,#dc2626)">${ic('alert', 14)} Emergency sign out</h3>
              <p style="font-size:12px;color:var(--text-2)">Works even if the Start menu, power menu or a frozen window blocks the normal controls.</p>
              <button class="btn" data-a="emergout" style="background:var(--err,#dc2626);color:#fff">${ic('log-out', 13)} Emergency sign out</button>
            </div>
          </div>`;
        pageEl.querySelector('[data-a=bri]').addEventListener('input', e => { State.brightness = e.target.value / 100; applyBrightness(); });
        pageEl.querySelector('[data-a=lock]').addEventListener('click', () => Auth.lock());
        pageEl.querySelector('[data-a=signout]').addEventListener('click', () => Auth.signOut());
        pageEl.querySelector('[data-a=restart]').addEventListener('click', () => location.reload());
        // v3.12 emergency sign-out: runs the centralized logout service directly,
        // independent of the window manager / Start menu / power menu state
        const emerg = pageEl.querySelector('[data-a=emergout]');
        if (emerg) emerg.addEventListener('click', async () => {
          if (!(await Modal.confirm('Emergency sign out', 'Closes the session immediately through the centralized logout service — even if windows, the Start menu or the power menu are unresponsive. Your files and account are NOT deleted.', true, 'Sign out now'))) return;
          await Cloud.logout('emergency-settings');
        });
      }
      else if (page === 'accounts') {
        const u = State.user;
        const cloudOn = typeof Cloud !== 'undefined' && Cloud.state() === 'signed-in';
        pageEl.innerHTML = `
          <h2>Accounts</h2><p class="desc">${cloudOn ? 'Signed in with Firebase Authentication. Your files sync to Firestore + Cloud Storage across devices.' : 'This profile and its files live on this device only.'}</p>
          <div class="st-card"><h3>Profile</h3>
            <div style="display:flex;align-items:center;gap:14px;margin-bottom:12px">
              <span class="avatar" style="${LockScreen.avatarCss(u)};width:56px;height:56px;font-size:24px">${LockScreen.initials(u)}</span>
              <div><div style="font-weight:600">${esc(u.displayName)}</div><div style="font-size:12px;color:var(--text-2)">@${esc(u.username)}${cloudOn ? ' · Firebase account' : ''}</div></div>
            </div>
            <div class="st-row"><span class="lab">Display name</span><input class="input" data-a="dn" value="${esc(u.displayName)}" style="width:200px"><button class="btn sm" data-a="saveName">Save</button></div>
            ${u.photoURL ? '' : `<div class="st-row"><span class="lab">Avatar colour</span><input type="range" min="0" max="359" value="${u.avatarHue ?? 210}" data-a="hue" style="width:180px"></div>`}
          </div>
          <div class="st-card"><h3>Password</h3>
            ${cloudOn ? `<p style="font-size:12.5px">This account is managed by Firebase Authentication. To change or recover your password, use <b>Forgot password</b> on the sign-in screen — a reset email will be sent to you.</p>
              <div class="st-row"><span class="lab">Account email</span><b>${esc(u.username)}</b></div>`
              : u.passHash ? `
              <div class="st-row"><span class="lab">Current password</span><input class="input" type="password" data-a="cpw" style="width:200px"></div>
              <div class="st-row"><span class="lab">New password</span><input class="input" type="password" data-a="npw" style="width:200px"><button class="btn sm" data-a="cpwgo">Change</button></div>`
              : `<p style="font-size:12.5px">This account has no password (like a guest account). Set one for the lock screen:</p>
                 <div class="st-row"><span class="lab">New password</span><input class="input" type="password" data-a="npw" style="width:200px"><button class="btn sm" data-a="cpwgo">Set</button></div>
                 <div class="st-row"><span class="lab">Security question</span><input class="input" data-a="sq" placeholder="e.g. My first pet?" style="width:220px"></div>
                 <div class="st-row"><span class="lab">Answer</span><input class="input" data-a="sa" style="width:220px"></div>`}
          </div>
          <div class="st-card"><h3>Cloud sync & backup</h3>
            <div class="kv"><span>Status</span><b>${cloudOn ? 'Firebase — Firestore + Cloud Storage (active)' : 'Local device storage (works offline)'}</b></div>
            <div class="kv"><span>Cross-device sync</span><b>${cloudOn ? '<span class="cap-yes">active — sign in on any device to get your files</span>' : '<span class="cap-no">pending backend configuration</span>'}</b></div>
            <div class="kv"><span>Sync engine</span><b>${cloudOn ? 'Write-through to cloud, IndexedDB offline cache, newer-timestamp conflict resolution' : '—'}</b></div>
            <p style="font-size:12px;margin:10px 0">${cloudOn ? 'Files you save are mirrored to Firebase automatically. A local backup is still handy:' : 'Your files are stored privately in this browser\'s IndexedDB. To move them to another device, export a backup:'}</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn" data-a="bk">${ic('save', 13)} Export backup (.cdbackup)</button>
              <button class="btn" data-a="rs">${ic('upload', 13)} Import backup</button>
            </div>
          </div>`;
        pageEl.querySelector('[data-a=saveName]').addEventListener('click', async () => {
          const v = pageEl.querySelector('[data-a=dn]').value.trim();
          if (v) {
            State.user.displayName = v;
            await DB.put('users', State.user);
            if (typeof Cloud !== 'undefined' && Cloud.state() === 'signed-in' && Cloud.fbUser) {
              try { await Cloud.fbUser.updateProfile({ displayName: v }); Cloud.pushProfile(); } catch (e) { /* cosmetic */ }
            }
            Notify.toast('Profile updated', 'Display name saved.', 'check');
            render();
          }
        });
        pageEl.querySelector('[data-a=hue]').addEventListener('input', async e => {
          State.user.avatarHue = +e.target.value;
          pageEl.querySelector('.avatar').style.cssText = LockScreen.avatarCss(State.user) + ';width:56px;height:56px;font-size:24px';
          await DB.put('users', State.user);
        });
        const cpwgo = pageEl.querySelector('[data-a=cpwgo]');
        if (cpwgo) cpwgo.addEventListener('click', async () => {
          const npw = pageEl.querySelector('[data-a=npw]').value;
          if (npw.length < 4) { Modal.alert('Password', 'Use at least 4 characters.'); return; }
          if (State.user.passHash) {
            const cur = pageEl.querySelector('[data-a=cpw]').value;
            if (await Auth.hash(cur, State.user.salt) !== State.user.passHash) { Modal.alert('Password', 'Current password is incorrect.'); return; }
          } else {
            State.user.question = pageEl.querySelector('[data-a=sq]').value || 'What is my favourite colour?';
            State.user.answer = (pageEl.querySelector('[data-a=sa]').value || '').trim().toLowerCase();
          }
          State.user.passHash = await Auth.hash(npw, State.user.salt);
          await DB.put('users', State.user);
          Notify.toast('Password updated', 'Use it at the lock screen. Keep your security answer safe — it is the only recovery method on this device.', 'lock');
          render();
        });
        pageEl.querySelector('[data-a=bk]').addEventListener('click', async () => {
          const blob = await Share.exportBackup();
          downloadBlob(blob, `clouddesk-backup-${new Date().toISOString().slice(0, 10)}.cdbackup`);
        });
        pageEl.querySelector('[data-a=rs]').addEventListener('click', () => {
          const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.cdbackup';
          inp.addEventListener('change', async () => {
            try { const n = await Share.importBackup(inp.files[0]); Notify.toast('Backup restored', `${n} files imported.`, 'check'); document.dispatchEvent(new CustomEvent('cd-fs-changed')); }
            catch (e) { Modal.alert('Restore failed', esc(e.message)); }
          });
          inp.click();
        });
      }
      else if (page === 'display') {
        await Responsive.renderDisplayPage(pageEl, render, ic);
      }
      else if (page === 'security') {
        await Power.renderSecurityPage(pageEl, render, ic, esc);
      }
      else if (page === 'chat') {
        const uname = Chat.myUsername || (await Chat.loadUsername());
        const notifPref = await KV.get('chatNotif', false);
        pageEl.innerHTML = `
          <h2>Chat</h2><p class="desc">Your CloudDesk chat identity and privacy controls. Usernames are reserved atomically on Firestore and never used as credentials.</p>
          <div class="st-card"><h3>${ic('user', 14)} Identity</h3>
            <div class="st-row"><span class="lab">Username</span><b>${uname ? '@' + esc(uname) : '<span style="color:var(--text-3)">Not created yet — open Chat to choose one</span>'}</b></div>
            <div class="st-row"><span class="lab">Display name</span><b>${esc(State.user.displayName || '')}</b></div>
            <button class="btn sm" data-a="dn">Change display name</button>
          </div>
          <div class="st-card"><h3>${ic('alert', 14)} Notifications & privacy</h3>
            <label class="check"><input type="checkbox" data-a="notif" ${notifPref ? 'checked' : ''}> Browser notifications for new messages (asks permission only when enabled)</label>
            <p style="font-size:11px;color:var(--text-3);margin-top:6px">Online status and last-seen are hidden by design — Firestore alone cannot provide reliable presence, and CloudDesk never shows fake status.</p>
            <button class="btn sm" data-a="blocks" style="margin-top:6px">Manage blocked users</button>
          </div>`;
        pageEl.querySelector('[data-a=dn]').addEventListener('click', async () => {
          const v = await Modal.prompt('Display name', 'Shown to people you chat with.', State.user.displayName || '');
          if (!v) return;
          try {
            await Cloud.db.collection('users').doc(State.user.id).set({ displayName: v, updatedAt: Date.now() }, { merge: true });
            try { await Cloud.auth.currentUser.updateProfile({ displayName: v }); } catch (e2) { /* cosmetic */ }
            State.user.displayName = v;
            Notify.toast('Saved', 'Display name updated for chat.', 'check');
            render();
          } catch (e3) { Notify.toast('Failed', esc(e3.message), 'alert'); }
        });
        pageEl.querySelector('[data-a=notif]').addEventListener('change', async e => {
          if (e.target.checked) {
            try {
              const perm = await Notification.requestPermission();
              if (perm !== 'granted') { Notify.toast('Notifications', 'Permission was not granted — staying in-app only.', 'alert'); e.target.checked = false; return; }
            } catch (er) { e.target.checked = false; return; }
          }
          await KV.set('chatNotif', e.target.checked);
          Chat._notifPref = e.target.checked;
        });
        pageEl.querySelector('[data-a=blocks]').addEventListener('click', () => { Apps.open('chat'); });
      }
      else if (page === 'storage') {
        const used = await FS.usage();
        const quota = State.user.quotaBytes;
        const est = await storageEstimate();
        const dConn = Drive.configured() && Drive.connected;
        const dEmail = Drive.driveEmail || (await KV.get('driveEmail', ''));
        const dSetup = !Drive.configured();
        const rows = await DB.byIndex('files', 'owner', State.user.id);
        const byKind = {};
        for (const f of rows) if (!f.trashed && f.kind === 'file') { const k = kindOfExt(f.ext); byKind[k] = (byKind[k] || 0) + (f.size || 0); }
        const order = Object.entries(byKind).sort((a, b) => b[1] - a[1]);
        const pct = Math.min(100, Math.round(used / quota * 100));
        pageEl.innerHTML = `
          <h2>Storage</h2><p class="desc">CloudDesk keeps your files in the browser's persistent IndexedDB store.</p>
          <div class="st-card"><h3>${ic('globe', 14)} Google Drive</h3>
            <div style="display:flex;justify-content:flex-end;margin-bottom:4px"><button class="btn sm" data-a="d-cid" title="View, change or reset the OAuth Client ID stored in this browser">${ic('settings', 12)} Client ID</button></div>
            ${dSetup ? `
              <p style="font-size:12.5px;margin-bottom:8px">Connect your Google Drive to access your cloud files. The connection uses the official Drive API with the least-privilege <b>drive.file</b> scope.</p>
              <button class="btn primary" data-a="d-connect">${ic('globe', 14)} Sign in with Google Drive</button>
              <p style="font-size:11px;color:var(--text-3);margin-top:6px">One-time developer configuration (OAuth Client ID) is documented in README §Drive.</p>`
            : dConn ? `
              <div class="st-row"><span class="lab">Status</span><span style="color:var(--ok,#16a34a);font-weight:600">Connected</span></div>
              <div class="st-row"><span class="lab">Account</span><b>${dEmail ? esc(dEmail) : '<span style="color:var(--text-3)">connected (email not exposed by drive.file scope)</span>'}</b></div>
              <div style="display:flex;gap:8px;margin-top:8px">
                <button class="btn sm" data-a="d-reconnect">${ic('refresh', 13)} Reconnect</button>
                <button class="btn sm" data-a="d-disconnect">${ic('x', 13)} Disconnect</button>
              </div>
              <p style="font-size:11px;color:var(--text-3);margin-top:6px">Each Web OS account connects its own Google account — credentials are never shared between users. Tokens stay in memory only.</p>`
            : `
              <p style="font-size:12.5px;margin-bottom:8px">Connection needs your authorisation${Drive.connected ? ' — the session expired.' : '.'}</p>
              <button class="btn primary" data-a="d-connect">${ic('globe', 14)} Sign in with Google Drive</button>`}
          </div>
          <div class="st-card"><h3>CloudDesk usage</h3>
            <div class="progress" style="height:10px"><i style="width:${pct}%"></i></div>
            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--text-2);margin-top:8px"><span>${fmtBytes(used)} used</span><span>${fmtBytes(quota - used)} free</span></div>
            <div style="margin-top:12px">${order.map(([k, v]) => `<div class="kv"><span>${k}</span><b>${fmtBytes(v)}</b></div>`).join('') || '<div class="nc-empty">No files yet</div>'}</div>
          </div>
          ${est ? `<div class="st-card"><h3>Browser origin (real API values)</h3>
            <div class="kv"><span>Used by this origin</span><b>${fmtBytes(est.usage || 0)}</b></div>
            <div class="kv"><span>Quota</span><b>${fmtBytes(est.quota || 0)}</b></div></div>` : ''}
          <div class="st-card"><h3>Maintenance</h3>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn" data-a="empty">${ic('trash', 13)} Empty Recycle Bin</button>
              <button class="btn" data-a="cache">${ic('refresh', 13)} Clear UI caches (app state)</button>
              <button class="btn danger" data-a="reset">${ic('alert', 13)} Reset CloudDesk (all data)</button>
            </div>
            <p style="font-size:11.5px;color:var(--text-3);margin-top:8px">“Reset” deletes every local account and file on this device. Export a backup first.</p>
          </div>`;
        pageEl.querySelectorAll('[data-a=d-connect]').forEach(b => b.addEventListener('click', () => Drive.connect().then(() => render())));
        pageEl.querySelectorAll('[data-a=d-reconnect]').forEach(b => b.addEventListener('click', () => Drive.reconnect().then(() => render())));
        pageEl.querySelectorAll('[data-a=d-disconnect]').forEach(b => b.addEventListener('click', () => Drive.disconnect().then(() => render())));
        pageEl.querySelectorAll('[data-a=d-cid]').forEach(b => b.addEventListener('click', () => Drive.setupModal()));
        pageEl.querySelector('[data-a=empty]').addEventListener('click', async () => { if (await Modal.confirm('Empty Recycle Bin', 'Permanently delete all items?', true)) { await FS.emptyTrash(); Notify.toast('Done', 'Recycle Bin emptied.', 'trash'); render(); DesktopUI.render(); } });
        pageEl.querySelector('[data-a=cache]').addEventListener('click', async () => { await KV.set('calcHistory', []); await KV.set('notifs', []); Notify.toast('Caches cleared', 'Calculator history and notifications were cleared.', 'check'); });
        pageEl.querySelector('[data-a=reset]').addEventListener('click', async () => {
          if (await Modal.confirm('Reset CloudDesk', 'This deletes ALL local accounts and files permanently. Continue?', true)) {
            await DB.nuke(); localStorage.removeItem('cd:lastUser'); location.reload();
          }
        });
      }
      else if (page === 'apps') {
        const installed = await Apps.installedIds();
        const cores = Apps.list().filter(a => installed.includes(a.id) && !a.core);
        pageEl.innerHTML = `
          <h2>Apps</h2><p class="desc">Manage installed applications. Built-in apps are part of CloudDesk and cannot be removed.</p>
          <div class="st-card"><h3>Installed from App Store (${cores.length})</h3>
            ${cores.length ? cores.map(a => `<div class="st-row"><span class="tile" style="--tbg:${a.color};width:30px;height:30px;border-radius:8px;display:grid;place-items:center">${ic(a.icon, 15)}</span><span class="lab">${esc(a.name)}</span><button class="btn sm danger" data-un="${a.id}">Uninstall</button></div>`).join('') : '<div class="nc-empty">No store apps installed</div>'}
          </div>
          <div class="st-card"><h3>Built-in (${installed.filter(id => Apps.get(id)?.core).length})</h3>
            ${installed.filter(id => Apps.get(id)?.core).map(id => { const a = Apps.get(id); return `<div class="st-row"><span class="tile" style="--tbg:${a.color};width:30px;height:30px;border-radius:8px;display:grid;place-items:center">${ic(a.icon, 15)}</span><span class="lab">${esc(a.name)}</span><span class="badge">system</span></div>`; }).join('')}
          </div>
          <div style="display:flex"><button class="btn primary" data-a="store">${ic('store', 13)} Open App Store</button></div>`;
        pageEl.querySelectorAll('[data-un]').forEach(b => b.addEventListener('click', async () => { if (await Modal.confirm('Uninstall', 'Remove this app?', true)) { await Apps.uninstall(b.dataset.un); render(); } }));
        pageEl.querySelector('[data-a=store]').addEventListener('click', () => Apps.open('store'));
      }
      else if (page === 'about') {
        const caps = [
          ['IndexedDB (persistent storage)', !!window.indexedDB],
          ['CompressionStream (ZIP engine)', typeof CompressionStream !== 'undefined'],
          ['File System Access API (save to disk)', !!window.showSaveFilePicker],
          ['Storage estimate API', !!(navigator.storage && navigator.storage.estimate)],
          ['Network information', !!navigator.connection],
          ['Device memory', !!navigator.deviceMemory],
          ['Battery status', !!navigator.getBattery],
          ['WebCrypto (password hashing)', !!crypto.subtle],
        ];
        pageEl.innerHTML = `
          <h2>About CloudDesk</h2><p class="desc">A Windows-inspired desktop that lives entirely in your browser tab.</p>
          <div class="st-card"><h3>Version</h3>
            <div class="kv"><span>CloudDesk</span><b>1.0.0 (static build)</b></div>
            <div class="kv"><span>User agent</span><b style="font-size:11px">${esc(navigator.userAgent)}</b></div>
          </div>
          <div class="st-card"><h3>Browser capabilities (real detection)</h3>
            ${caps.map(([n, ok]) => `<div class="kv"><span>${n}</span><b class="${ok ? 'cap-yes' : 'cap-no'}">${ok ? 'Available' : 'Not available — graceful fallback used'}</b></div>`).join('')}
          </div>
          <div class="st-card"><h3>Roadmap</h3>
            <p style="font-size:12.5px;line-height:1.7">Cloud cross-device sync, real account backend (Firebase or similar), pdf-lib powered Merge/Split/Compress, and the optional Apache Guacamole remote Windows desktop are documented pending integrations — see the README shipped with CloudDesk.</p>
          </div>`;
      }
    }
    render();
    body.querySelector('[data-a=menu]').addEventListener('click', () => nav.classList.toggle('open'));
    pageEl.addEventListener('click', () => { if (WinMan.isMobile()) nav.classList.remove('open'); });
  },
});
