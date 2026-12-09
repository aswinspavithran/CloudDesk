/* ==================================================================
   CloudDesk — built-in apps: Explorer, Notepad, Calculator, Photos,
   Media Player, Paint
   ================================================================== */

/* Reusable file picker (searchable, filtered by mime kind) */
function pickFile(title, filterFn = () => true) {
  return new Promise(res => {
    Modal.open({
      title, wide: true,
      body: `<div class="ex-search" style="width:100%"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg><input class="pk-q" placeholder="Search your files" style="width:100%"></div>
        <div class="st-list pk-list" style="max-height:320px;overflow-y:auto;margin-top:8px"></div>`,
      buttons: [{ label: 'Cancel', onClick: c => { c(); res(null); } }],
      onOpen: async (m, close) => {
        const list = m.querySelector('.pk-list');
        const q = m.querySelector('.pk-q');
        const render = async () => {
          const all = await FS.search(q.value);
          const rows = (q.value ? all : (await DB.byIndex('files', 'owner', State.user.id)).filter(f => !f.trashed && f.kind === 'file')).filter(filterFn);
          list.innerHTML = rows.length ? rows.map(f => `<div class="side-row" data-fid="${f.id}">${ic(EXT_ICON[kindOfExt(f.ext)], 15)}<span class="n">${esc(f.name)}</span><span class="c">${fmtBytes(f.size)}</span></div>`).join('') : '<div class="nc-empty">No matching files</div>';
          list.querySelectorAll('[data-fid]').forEach(r => r.addEventListener('click', async () => { const f = await FS.get(r.dataset.fid); close(); res(f); }));
        };
        q.addEventListener('input', debounce(render, 200));
        render();
      },
    });
  });
}

/* ---------------- File Explorer ---------------- */
Apps.register({
  id: 'explorer', name: 'File Explorer', icon: 'folder', color: 'linear-gradient(135deg,#fbbf24,#d97706)',
  cat: 'System', desc: 'Browse and manage your files, folders, favourites and the Recycle Bin.', w: 940, h: 600, core: true,
  factory: (body, win, args) => ExplorerFactory(body, win, args || {}),
});

/* ---------------- Notepad ---------------- */
Apps.register({
  id: 'notepad', name: 'Notepad', icon: 'file-text', color: 'linear-gradient(135deg,#60a5fa,#2563eb)',
  cat: 'Productivity', desc: 'Create and edit plain-text documents with autosave, find & replace.', w: 660, h: 500, core: true,
  factory(body, win, args) {
    let fileId = args.fileId || null, meta = null, dirty = false, autoTimer = null;
    body.innerHTML = `
      <div class="app">
        <div class="app-bar">
          <button class="btn sm" data-a="open">${ic('folder', 13)} Open</button>
          <button class="btn sm primary" data-a="save">${ic('save', 13)} Save</button>
          <button class="btn sm" data-a="saveas">Save as</button>
          <span style="flex:1"></span>
          <button class="btn sm" data-a="find">${ic('search', 13)} Find & replace</button>
          <button class="ibtn" data-a="mono" title="Monospace font">${ic('type', 14)}</button>
        </div>
        <div data-a="findbar" class="hidden" style="display:flex;gap:6px;padding:7px 10px;border-bottom:1px solid var(--stroke);align-items:center;flex-wrap:wrap">
          <input class="input" data-a="fq" placeholder="Find" style="width:180px;padding:5px 9px">
          <input class="input" data-a="fr" placeholder="Replace with" style="width:180px;padding:5px 9px">
          <button class="btn sm" data-a="fnext">Next</button>
          <button class="btn sm" data-a="fall">Replace all</button>
          <label class="check" style="font-size:11.5px"><input type="checkbox" data-a="fcase"> Match case</label>
          <span style="flex:1"></span><button class="ibtn" data-a="fclose">${ic('x', 12)}</button>
        </div>
        <textarea class="np-area" data-a="ta" placeholder="Start typing… (Ctrl+S to save)" spellcheck="false"></textarea>
        <div class="statusbar"><span data-a="stat1">0 words · 0 characters</span><span data-a="stat2">Autosave on</span></div>
      </div>`;
    const ta = body.querySelector('[data-a=ta]');
    const s1 = body.querySelector('[data-a=stat1]'), s2 = body.querySelector('[data-a=stat2]');

    async function load() {
      if (fileId) {
        meta = await FS.get(fileId);
        if (!meta) { fileId = null; return; }
        ta.value = await meta.data.text();
        WinMan.setTitle(win, meta.name + ' — Notepad');
        body.querySelector('[data-a=mono]').classList.add('on');
      }
    }
    load();

    function updateStats() {
      const t = ta.value;
      s1.textContent = `${(t.match(/\S+/g) || []).length} words · ${t.length} characters · ${t.split('\n').length} lines`;
    }
    ta.addEventListener('input', () => { dirty = true; updateStats(); });
    updateStats();

    async function doSave(saveAs) {
      const roots = await FS.ensureRoots();
      let name = meta ? meta.name : 'Untitled.txt';
      if (saveAs || !fileId) {
        const v = await Modal.prompt('Save as', 'File name (saved to Documents unless opened elsewhere):', name.endsWith('.txt') ? name : name + '.txt');
        if (!v) return;
        name = v;
        const f = await FS.saveText(roots.Documents, null, name, ta.value);
        fileId = f.id; meta = f;
      } else {
        meta = await FS.saveText(meta.parentId, fileId, meta.name, ta.value);
      }
      dirty = false;
      WinMan.setTitle(win, meta.name + ' — Notepad');
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      DesktopUI.render();
      s2.textContent = 'Saved ' + new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      Notify.toast('Saved', esc(meta.name) + ' saved to your cloud storage.', 'save');
    }
    autoTimer = setInterval(async () => {
      if (dirty && fileId && meta) { const old = s2.textContent; await doSave(false); s2.textContent = old; s2.textContent = 'Autosaved ' + new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); dirty = false; }
    }, 4000);

    // find & replace
    const fb = body.querySelector('[data-a=findbar]');
    body.querySelector('[data-a=find]').addEventListener('click', () => fb.classList.toggle('hidden'));
    body.querySelector('[data-a=fclose]').addEventListener('click', () => fb.classList.add('hidden'));
    body.querySelector('[data-a=fnext]').addEventListener('click', () => {
      const q = body.querySelector('[data-a=fq]').value;
      if (!q) return;
      const caseSensitive = body.querySelector('[data-a=fcase]').checked;
      const hay = caseSensitive ? ta.value : ta.value.toLowerCase();
      const needle = caseSensitive ? q : q.toLowerCase();
      let idx = hay.indexOf(needle, ta.selectionEnd);
      if (idx < 0) idx = hay.indexOf(needle, 0);
      if (idx >= 0) { ta.focus(); ta.setSelectionRange(idx, idx + q.length); } else Notify.toast('Find', 'No more matches.', 'search');
    });
    body.querySelector('[data-a=fall]').addEventListener('click', () => {
      const q = body.querySelector('[data-a=fq]').value, r = body.querySelector('[data-a=fr]').value;
      if (!q) return;
      const cs = body.querySelector('[data-a=fcase]').checked;
      const re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), cs ? 'g' : 'gi');
      const n = (ta.value.match(re) || []).length;
      ta.value = ta.value.replace(re, r);
      dirty = true; updateStats();
      Notify.toast('Replace all', `${n} replacement${n === 1 ? '' : 's'} made.`, 'edit');
    });
    body.querySelector('[data-a=mono]').addEventListener('click', e => { ta.classList.toggle('mono'); e.currentTarget.classList.toggle('on'); });
    body.querySelector('[data-a=open]').addEventListener('click', async () => {
      const f = await pickFile('Open text file', f => ['text', 'code'].includes(kindOfExt(f.ext)));
      if (f) { fileId = f.id; meta = f; ta.value = await f.data.text(); dirty = false; updateStats(); WinMan.setTitle(win, f.name + ' — Notepad'); }
    });
    body.querySelector('[data-a=save]').addEventListener('click', () => doSave(false));
    body.querySelector('[data-a=saveas]').addEventListener('click', () => doSave(true));
    ta.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); doSave(false); }
      if (e.key === 'Tab') { e.preventDefault(); const s = ta.selectionStart; ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(ta.selectionEnd); ta.selectionStart = ta.selectionEnd = s + 2; }
    });

    win.beforeClose = () => {
      if (!dirty) return true;
      Modal.open({ title: 'Unsaved changes', body: '<p>This document has unsaved changes.</p>', buttons: [
        { label: 'Discard', onClick: c => { dirty = false; c(); WinMan.close(win); } },
        { label: 'Save & close', primary: true, onClick: async c => { c(); await doSave(false); WinMan.close(win); } },
      ] });
      return false;
    };
    win.onClose = () => clearInterval(autoTimer);
  },
});

/* ---------------- Calculator ---------------- */
Apps.register({
  id: 'calc', name: 'Calculator', icon: 'calculator', color: 'linear-gradient(135deg,#818cf8,#4f46e5)',
  cat: 'Utilities', desc: 'Standard and scientific calculations with history.', w: 350, h: 560, core: true,
  factory(body, win) {
    let expr = '', result = '0', deg = true, sci = false;
    body.innerHTML = `
      <div class="app"><div class="calc">
        <div class="calc-disp"><div class="ex" data-a="ex">&nbsp;</div><div class="cur" data-a="cur">0</div></div>
        <div style="display:flex;gap:6px;align-items:center">
          <div class="seg"><button data-a="std" class="on">Standard</button><button data-a="scib">Scientific</button></div>
          <div class="seg"><button data-a="deg" class="on">DEG</button><button data-a="rad">RAD</button></div>
          <span style="flex:1"></span>
          <button class="btn sm" data-a="hclear">Clear history</button>
        </div>
        <div class="calc-grid" data-a="grid"></div>
        <div class="calc-hist" data-a="hist"></div>
      </div></div>`;
    const curEl = body.querySelector('[data-a=cur]'), exEl = body.querySelector('[data-a=ex]');
    const grid = body.querySelector('[data-a=grid]'), histEl = body.querySelector('[data-a=hist]');

    const fact = n => { if (n < 0 || n !== Math.floor(n) || n > 170) return NaN; let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
    function evaluate(src) {
      const toRad = x => deg ? x * Math.PI / 180 : x;
      const fromRad = x => deg ? x * 180 / Math.PI : x;
      let i = 0;
      function ws() { while (i < src.length && src[i] === ' ') i++; }
      function parseExpr() { let v = parseTerm(); for (;;) { ws(); const c = src[i]; if (c === '+') { i++; v += parseTerm(); } else if (c === '-') { i++; v -= parseTerm(); } else break; } return v; }
      function parseTerm() { let v = parseUnary(); for (;;) { ws(); const c = src[i]; if (c === '*') { i++; v *= parseUnary(); } else if (c === '/') { i++; v /= parseUnary(); } else if (c === '×') { i++; v *= parseUnary(); } else if (c === '÷') { i++; v /= parseUnary(); } else break; } return v; }
      function parseUnary() { ws(); if (src[i] === '-') { i++; return -parseUnary(); } if (src[i] === '+') { i++; return parseUnary(); } return parsePow(); }
      function parsePow() { const v = parsePostfix(); ws(); if (src[i] === '^') { i++; return Math.pow(v, parseUnary()); } return v; }
      function parsePostfix() { let v = parseAtom(); for (;;) { ws(); if (src[i] === '!') { i++; v = fact(v); } else break; } return v; }
      function parseAtom() {
        ws();
        if (src[i] === '(') { i++; const v = parseExpr(); ws(); if (src[i] === ')') i++; return v; }
        if (/[0-9.]/.test(src[i] || '')) { let s = i; while (i < src.length && /[0-9.]/.test(src[i])) i++; return parseFloat(src.slice(s, i)); }
        if (/[a-z]/i.test(src[i] || '')) {
          let s = i; while (i < src.length && /[a-z]/i.test(src[i])) i++;
          const name = src.slice(s, i).toLowerCase();
          ws();
          if (src[i] === '(') { i++; const arg = parseExpr(); ws(); if (src[i] === ')') i++;
            const fns = { sin: x => Math.sin(toRad(x)), cos: x => Math.cos(toRad(x)), tan: x => Math.tan(toRad(x)), asin: x => fromRad(Math.asin(x)), acos: x => fromRad(Math.acos(x)), atan: x => fromRad(Math.atan(x)), log: x => Math.log10(x), ln: x => Math.log(x), sqrt: x => Math.sqrt(x), abs: Math.abs, exp: Math.exp, round: Math.round, floor: Math.floor, ceil: Math.ceil };
            if (!fns[name]) throw new Error('Unknown function: ' + name);
            return fns[name](arg);
          }
          const consts = { pi: Math.PI, e: Math.E };
          if (!(name in consts)) throw new Error('Unknown: ' + name);
          return consts[name];
        }
        throw new Error('Unexpected character: ' + (src[i] ?? 'end'));
      }
      const v = parseExpr(); ws();
      if (i < src.length) throw new Error('Unexpected: ' + src[i]);
      return v;
    }
    function fmtNum(n) {
      if (!isFinite(n)) return 'Error';
      if (Math.abs(n) > 1e12 || (Math.abs(n) < 1e-9 && n !== 0)) return n.toExponential(6);
      return String(Math.round(n * 1e10) / 1e10);
    }
    function press(k) {
      try {
        if (k === '=') {
          if (!expr.trim()) return;
          const v = evaluate(expr.replace(/×/g, '*').replace(/÷/g, '/'));
          const shown = fmtNum(v);
          result = shown; exEl.textContent = expr + ' =';
          expr = shown === 'Error' ? '' : shown;
          if (shown !== 'Error') addHistory(expr, shown);
        } else if (k === 'C') { expr = ''; result = '0'; exEl.innerHTML = '&nbsp;'; }
        else if (k === '⌫') expr = expr.slice(0, -1);
        else if (k === '±') { expr = expr.startsWith('-') ? expr.slice(1) : '-' + expr; }
        else expr += k;
        curEl.textContent = expr || result;
      } catch (e) { curEl.textContent = 'Error'; exEl.textContent = e.message; expr = ''; }
    }
    async function addHistory(e, r) {
      const h = await KV.get('calcHistory', []);
      h.unshift({ e, r, ts: Date.now() });
      await KV.set('calcHistory', h.slice(0, 30));
      renderHistory();
    }
    async function renderHistory() {
      const h = await KV.get('calcHistory', []);
      histEl.innerHTML = h.length ? h.map((x, i) => `<div class="hrow" data-i="${i}"><span class="e">${esc(x.e)} =</span><span class="r">${esc(x.r)}</span></div>`).join('') : '<div class="nc-empty">History is empty</div>';
      histEl.querySelectorAll('.hrow').forEach(r => r.addEventListener('click', () => { expr = KVget(h, r).r; curEl.textContent = expr; }));
      function KVget(arr, row) { return arr[+row.dataset.i]; }
    }
    renderHistory();
    body.querySelector('[data-a=hclear]').addEventListener('click', async () => { await KV.set('calcHistory', []); renderHistory(); });
    const stdKeys = ['C', '( )', '%', '÷', '⌫', '7', '8', '9', '×', '!', '4', '5', '6', '−', '^', '1', '2', '3', '+', '±', '0', '.', '=', 'pi', 'e'];
    const sciKeys = ['sin', 'cos', 'tan', 'log', 'ln', 'asin', 'acos', 'atan', 'sqrt', 'abs', 'exp', 'round', 'floor', 'ceil', '(', ')'];
    function renderKeys() {
      grid.innerHTML = '';
      const keys = sci ? sciKeys.concat(stdKeys) : stdKeys;
      const fns = ['sin', 'cos', 'tan', 'log', 'ln', 'asin', 'acos', 'atan', 'sqrt', 'abs', 'exp', 'round', 'floor', 'ceil', 'pi', 'e'];
      for (const k of keys) {
        const b = el('button', fns.includes(k) ? 'fn' : ['÷', '×', '−', '+', '^', '!', '%'].includes(k) ? 'op' : k === '=' ? 'eq' : '', k);
        if (k === '( )') b.textContent = '( )';
        b.addEventListener('click', () => {
          if (k === '( )') { const opens = (expr.match(/\(/g) || []).length, closes = (expr.match(/\)/g) || []).length; press(opens > closes && expr !== '' ? ')' : '('); }
          else press(k === '−' ? '-' : k);
        });
        grid.appendChild(b);
      }
    }
    renderKeys();
    body.querySelector('[data-a=std]').addEventListener('click', e => { sci = false; e.currentTarget.classList.add('on'); body.querySelector('[data-a=scib]').classList.remove('on'); renderKeys(); });
    body.querySelector('[data-a=scib]').addEventListener('click', e => { sci = true; e.currentTarget.classList.add('on'); body.querySelector('[data-a=std]').classList.remove('on'); renderKeys(); });
    body.querySelector('[data-a=deg]').addEventListener('click', e => { deg = true; e.currentTarget.classList.add('on'); body.querySelector('[data-a=rad]').classList.remove('on'); });
    body.querySelector('[data-a=rad]').addEventListener('click', e => { deg = false; e.currentTarget.classList.add('on'); body.querySelector('[data-a=deg]').classList.remove('on'); });
    body.addEventListener('keydown', e => {
      if (/^[0-9+\-*/.()]$/.test(e.key)) { press(e.key.replace('*', '×').replace('/', '÷')); e.preventDefault(); }
      else if (e.key === 'Enter' || e.key === '=') { press('='); e.preventDefault(); }
      else if (e.key === 'Backspace') { press('⌫'); e.preventDefault(); }
      else if (e.key === 'Escape') { press('C'); }
    });
    body.tabIndex = 0; body.focus();
  },
});

/* ---------------- Photos ---------------- */
Apps.register({
  id: 'photos', name: 'Photos', icon: 'image', color: 'linear-gradient(135deg,#34d399,#059669)',
  cat: 'Media', desc: 'View, zoom, rotate and lightly edit your images.', w: 800, h: 560, core: true,
  factory(body, win, args) {
    let file = null, url = null;
    const st = { zoom: 1, rot: 0, fx: false, fy: false, filter: 'none', bright: 100, contrast: 100 };
    body.innerHTML = `
      <div class="app"><div class="app-flex">
        <div style="flex:1;display:flex;flex-direction:column;min-width:0">
          <div class="app-bar">
            <button class="btn sm" data-a="open">${ic('folder', 13)} Open</button>
            <span style="flex:1"></span>
            <button class="btn sm primary" data-a="save">${ic('save', 13)} Save a copy</button>
            <button class="btn sm" data-a="dl">${ic('download', 13)}</button>
            <button class="ibtn mob-side" data-a="side">${ic('sliders', 15)}</button>
          </div>
          <div class="ph-stage" data-a="stage">
            <img data-a="img" alt="" draggable="false">
            <div class="ph-zoom">
              <button class="ibtn" data-a="zo">${ic('minus', 13)}</button>
              <span data-a="zv" style="font-size:11.5px;width:42px;text-align:center">100%</span>
              <button class="ibtn" data-a="zi">${ic('plus', 13)}</button>
              <button class="ibtn" data-a="fit" title="Fit">${ic('maximize2', 13)}</button>
            </div>
          </div>
        </div>
        <div class="ph-side" data-a="panel">
          <div class="lab">Transform</div>
          <div class="row">
            <button class="btn sm" data-a="rl">${ic('rotate', 13)} Left</button>
            <button class="btn sm" data-a="rr">${ic('rotate', 13)} Right</button>
          </div>
          <div class="row">
            <button class="btn sm" data-a="fh">${ic('flip-h', 13)} Flip H</button>
            <button class="btn sm" data-a="fv">${ic('flip-h', 13)} Flip V</button>
          </div>
          <div class="lab" style="margin-top:8px">Filters</div>
          <div class="row">
            <button class="btn sm" data-f="none">None</button>
            <button class="btn sm" data-f="grayscale(1)">Mono</button>
            <button class="btn sm" data-f="sepia(.7)">Sepia</button>
            <button class="btn sm" data-f="invert(1)">Invert</button>
            <button class="btn sm" data-f="blur(3px)">Blur</button>
          </div>
          <div class="lab" style="margin-top:8px">Brightness</div>
          <input type="range" min="30" max="180" value="100" data-a="bri">
          <div class="lab" style="margin-top:8px">Contrast</div>
          <input type="range" min="30" max="180" value="100" data-a="con">
          <div style="margin-top:10px"><button class="btn sm" data-a="reset">${ic('undo', 12)} Reset edits</button></div>
          <div data-a="meta" style="font-size:11.5px;color:var(--text-2);margin-top:auto;padding-top:12px"></div>
        </div>
      </div></div>`;
    const img = body.querySelector('[data-a=img]');
    function apply() {
      img.style.transform = `scale(${st.zoom}) rotate(${st.rot}deg) scaleX(${st.fx ? -1 : 1}) scaleY(${st.fy ? -1 : 1})`;
      img.style.filter = `${st.filter === 'none' ? '' : st.filter} brightness(${st.bright}%) contrast(${st.contrast}%)`.trim();
      body.querySelector('[data-a=zv]').textContent = Math.round(st.zoom * 100) + '%';
    }
    async function load(f) {
      file = f; if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(f.data);
      img.src = url;
      st.zoom = 1; st.rot = 0; st.fx = st.fy = false; st.filter = 'none'; st.bright = st.contrast = 100;
      body.querySelector('[data-a=bri]').value = 100; body.querySelector('[data-a=con]').value = 100;
      apply();
      WinMan.setTitle(win, f.name + ' — Photos');
      const bmp = await createImageBitmap(f.data).catch(() => null);
      body.querySelector('[data-a=meta]').innerHTML = bmp ? `${bmp.width} × ${bmp.height} px · ${fmtBytes(f.size)}<br>${esc(f.name)}` : `${fmtBytes(f.size)}<br>${esc(f.name)}`;
      await FS.touchRecent(f.id);
    }
    if (args.fileId) FS.get(args.fileId).then(f => f && load(f));
    body.querySelector('[data-a=open]').addEventListener('click', async () => {
      const f = await pickFile('Open image', f => kindOfExt(f.ext) === 'image');
      if (f) load(f);
    });
    const stage = body.querySelector('[data-a=stage]');
    body.querySelector('[data-a=zi]').addEventListener('click', () => { st.zoom = clamp(st.zoom * 1.25, 0.1, 8); apply(); });
    body.querySelector('[data-a=zo]').addEventListener('click', () => { st.zoom = clamp(st.zoom / 1.25, 0.1, 8); apply(); });
    body.querySelector('[data-a=fit]').addEventListener('click', () => { st.zoom = 1; apply(); });
    stage.addEventListener('wheel', e => { e.preventDefault(); st.zoom = clamp(st.zoom * (e.deltaY < 0 ? 1.12 : 0.9), 0.1, 8); apply(); }, { passive: false });
    body.querySelector('[data-a=rl]').addEventListener('click', () => { st.rot -= 90; apply(); });
    body.querySelector('[data-a=rr]').addEventListener('click', () => { st.rot += 90; apply(); });
    body.querySelector('[data-a=fh]').addEventListener('click', () => { st.fx = !st.fx; apply(); });
    body.querySelector('[data-a=fv]').addEventListener('click', () => { st.fy = !st.fy; apply(); });
    body.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => { st.filter = b.dataset.f; apply(); }));
    body.querySelector('[data-a=bri]').addEventListener('input', e => { st.bright = +e.target.value; apply(); });
    body.querySelector('[data-a=con]').addEventListener('input', e => { st.contrast = +e.target.value; apply(); });
    body.querySelector('[data-a=reset]').addEventListener('click', () => {
      Object.assign(st, { zoom: 1, rot: 0, fx: false, fy: false, filter: 'none', bright: 100, contrast: 100 });
      body.querySelector('[data-a=bri]').value = 100; body.querySelector('[data-a=con]').value = 100; apply();
    });
    async function saveCopy() {
      if (!file) return;
      let bmp;
      try { bmp = await createImageBitmap(file.data); }
      catch (e) { Notify.toast('Save failed', 'Could not decode this image (SVG may not be editable).', 'alert'); return; }
      // draw with transforms
      const c = document.createElement('canvas');
      const rot = ((st.rot % 360) + 360) % 360;
      const swap = rot === 90 || rot === 270;
      c.width = swap ? bmp.height : bmp.width; c.height = swap ? bmp.width : bmp.height;
      const ctx = c.getContext('2d');
      ctx.filter = (st.filter === 'none' ? '' : st.filter) + ` brightness(${st.bright}%) contrast(${st.contrast}%)`;
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate(rot * Math.PI / 180);
      ctx.scale(st.fx ? -1 : 1, st.fy ? -1 : 1);
      ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      const roots = await FS.ensureRoots();
      const nf = await FS.addFile(roots.Pictures, file.name.replace(/\.[^.]+$/, '') + '-edited.png', blob, { skipWhitelist: true });
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      Notify.toast('Saved', `A copy was saved as ${esc(nf.name)} in Pictures.`, 'image');
      DesktopUI.render();
    }
    body.querySelector('[data-a=save]').addEventListener('click', saveCopy);
    body.querySelector('[data-a=dl]').addEventListener('click', () => file && downloadFile(file));
    const panel = body.querySelector('[data-a=panel]');
    body.querySelector('[data-a=side]').addEventListener('click', () => panel.classList.toggle('open'));
  },
});

/* ---------------- Media Player ---------------- */
Apps.register({
  id: 'media', name: 'Media Player', icon: 'video', color: 'linear-gradient(135deg,#f472b6,#db2777)',
  cat: 'Media', desc: 'Play audio and video from your storage with playlist and fullscreen.', w: 780, h: 540, core: true,
  factory(body, win, args) {
    let queue = [], qi = -1, el2 = null;
    body.innerHTML = `
      <div class="app"><div class="app-flex" style="flex:1">
        <div style="flex:1;display:flex;flex-direction:column;min-width:0">
          <div class="mp-stage" data-a="stage"></div>
          <div class="mp-ctl">
            <div class="row">
              <span class="time" data-a="t0">0:00</span>
              <input type="range" min="0" max="1000" value="0" data-a="seek" style="flex:1">
              <span class="time" data-a="t1">0:00</span>
            </div>
            <div class="row" style="justify-content:center">
              <button class="ibtn" data-a="prev" title="Previous">${ic('skip-back', 17)}</button>
              <button class="ibtn" data-a="play" title="Play/Pause">${ic('play', 19)}</button>
              <button class="ibtn" data-a="next" title="Next">${ic('skip-fwd', 17)}</button>
              <span style="width:18px"></span>
              ${ic('volume', 15)}<input type="range" min="0" max="100" value="80" data-a="vol" class="vol">
              <select data-a="speed" style="padding:3px 6px;border-radius:6px;background:var(--hover);font-size:12px">
                <option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option>
              </select>
              <button class="ibtn" data-a="fs" title="Fullscreen">${ic('maximize2', 15)}</button>
            </div>
          </div>
        </div>
        <div class="mp-list" data-a="list"></div>
      </div></div>`;
    const stage = body.querySelector('[data-a=stage]');
    async function loadQueue() {
      const rows = await DB.byIndex('files', 'owner', State.user.id);
      queue = rows.filter(f => !f.trashed && f.kind === 'file' && ['audio', 'video'].includes(kindOfExt(f.ext)));
      const listEl = body.querySelector('[data-a=list]');
      listEl.innerHTML = `<div style="font-size:11px;font-weight:700;color:var(--text-3);padding:4px 8px 8px;text-transform:uppercase;letter-spacing:.6px">Media library (${queue.length})</div>` +
        (queue.length ? queue.map((f, i) => `<div class="side-row" data-i="${i}">${ic(kindOfExt(f.ext) === 'audio' ? 'music' : 'video', 14)}<span class="n">${esc(f.name)}</span></div>`).join('') : '<div class="nc-empty">No media files yet.<br>Upload MP3/WAV/MP4 via Explorer.</div>');
      listEl.querySelectorAll('[data-i]').forEach(r => r.addEventListener('click', () => play(+r.dataset.i)));
    }
    function fmtT(s) { if (!isFinite(s)) return '0:00'; const m = Math.floor(s / 60); return m + ':' + String(Math.floor(s % 60)).padStart(2, '0'); }
    async function play(idx) {
      if (!queue.length) return;
      qi = (idx + queue.length) % queue.length;
      const f = queue[qi];
      if (el2) { el2.pause(); el2.remove(); }
      const kind = kindOfExt(f.ext);
      el2 = document.createElement(kind === 'audio' ? 'audio' : 'video');
      el2.src = URL.createObjectURL(f.data);
      el2.autoplay = true; el2.controls = false;
      stage.innerHTML = '';
      if (kind === 'video') stage.appendChild(el2);
      else {
        stage.innerHTML = `<div class="mp-audio-art">${ic('music', 74)}<div class="nm">${esc(f.name)}</div><div style="font-size:11.5px;margin-top:4px">${fmtBytes(f.size)}</div></div>`;
        stage.appendChild(el2); el2.style.display = 'none';
      }
      el2.volume = State.volume ?? 0.8;
      el2.addEventListener('timeupdate', () => {
        body.querySelector('[data-a=t0]').textContent = fmtT(el2.currentTime);
        body.querySelector('[data-a=t1]').textContent = fmtT(el2.duration);
        body.querySelector('[data-a=seek]').value = el2.duration ? Math.round(el2.currentTime / el2.duration * 1000) : 0;
      });
      el2.addEventListener('ended', () => play(qi + 1));
      el2.addEventListener('play', syncBtn); el2.addEventListener('pause', syncBtn);
      WinMan.setTitle(win, f.name + ' — Media Player');
      body.querySelector('[data-a=vol]').value = Math.round((State.volume ?? 0.8) * 100);
      await FS.touchRecent(f.id);
      syncBtn();
      body.querySelector('[data-a=list]').querySelectorAll('[data-i]').forEach(r => r.classList.toggle('on', +r.dataset.i === qi));
    }
    function syncBtn() {
      if (el2) body.querySelector('[data-a=play]').innerHTML = ic(el2.paused ? 'play' : 'pause', 19);
    }
    body.querySelector('[data-a=play]').addEventListener('click', () => { if (!el2) { if (queue.length) play(0); return; } el2.paused ? el2.play() : el2.pause(); });
    body.querySelector('[data-a=next]').addEventListener('click', () => queue.length && play(qi + 1));
    body.querySelector('[data-a=prev]').addEventListener('click', () => queue.length && play(qi - 1));
    body.querySelector('[data-a=seek]').addEventListener('input', e => { if (el2 && el2.duration) el2.currentTime = e.target.value / 1000 * el2.duration; });
    body.querySelector('[data-a=vol]').addEventListener('input', e => { State.volume = e.target.value / 100; if (el2) el2.volume = State.volume; });
    body.querySelector('[data-a=speed]').addEventListener('change', e => { if (el2) el2.playbackRate = +e.target.value; });
    body.querySelector('[data-a=fs]').addEventListener('click', () => stage.requestFullscreen?.());
    loadQueue().then(() => { if (args.fileId) { const i = queue.findIndex(f => f.id === args.fileId); if (i >= 0) play(i); } });
    win.onClose = () => { if (el2) { el2.pause(); el2.remove(); } };
  },
});

/* ---------------- Paint ---------------- */
Apps.register({
  id: 'paint', name: 'Paint', icon: 'brush', color: 'linear-gradient(135deg,#fb923c,#ea580c)',
  cat: 'Creative', desc: 'Draw with brushes, shapes and colours; export as PNG.', w: 900, h: 580, core: true,
  factory(body, win) {
    body.innerHTML = `
      <div class="app"><div class="pt-wrap">
        <div class="pt-canvas-wrap" data-a="wrap"><canvas width="1024" height="640" data-a="cv"></canvas></div>
        <div class="pt-side">
          <div class="lab" style="font-size:11px;font-weight:700;color:var(--text-3)">Tools</div>
          <div class="pt-tools">
            <button data-t="brush" class="on" title="Brush">${ic('brush', 15)}</button>
            <button data-t="eraser" title="Eraser">${ic('eraser', 15)}</button>
            <button data-t="line" title="Line">${ic('minus', 15)}</button>
            <button data-t="rect" title="Rectangle">${ic('square', 15)}</button>
            <button data-t="ellipse" title="Ellipse">${ic('circle', 15)}</button>
            <button data-t="fill" title="Fill">${ic('palette', 15)}</button>
            <button data-t="picker" title="Colour picker">${ic('eye', 15)}</button>
          </div>
          <div class="lab" style="font-size:11px;font-weight:700;color:var(--text-3)">Colour</div>
          <input type="color" value="#2f6feb" data-a="color" style="width:100%;height:30px;border:1px solid var(--stroke);border-radius:7px;background:var(--hover)">
          <div class="pt-pal" data-a="pal"></div>
          <div class="lab" style="font-size:11px;font-weight:700;color:var(--text-3)">Size <span data-a="szv">6</span></div>
          <input type="range" min="1" max="48" value="6" data-a="size">
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
            <button class="btn sm" data-a="undo">${ic('undo', 12)}</button>
            <button class="btn sm" data-a="clear">${ic('trash', 12)}</button>
          </div>
          <button class="btn sm primary" data-a="save" style="margin-top:6px">${ic('save', 13)} Save to Pictures</button>
          <button class="btn sm" data-a="open">${ic('folder', 13)} Open image</button>
          <div style="font-size:10.5px;color:var(--text-3);margin-top:auto">1024 × 640 canvas</div>
        </div>
      </div></div>`;
    const cv = body.querySelector('[data-a=cv]'), ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    let tool = 'brush', color = '#2f6feb', size = 6, drawing = false, sx = 0, sy = 0, snapshot = null;
    const undoStack = [];
    function pushUndo() { undoStack.push(cv.toDataURL()); if (undoStack.length > 15) undoStack.shift(); }
    function undo() { const d = undoStack.pop(); if (!d) return; const im = new Image(); im.onload = () => { ctx.clearRect(0, 0, cv.width, cv.height); ctx.drawImage(im, 0, 0); }; im.src = d; }
    const wrap = body.querySelector('[data-a=wrap]');
    function pos(e) { const r = cv.getBoundingClientRect(); const sc = cv.width / r.width; return [Math.round((e.clientX - r.left) * sc), Math.round((e.clientY - r.top) * sc)]; }
    cv.addEventListener('pointerdown', e => {
      const [x, y] = pos(e);
      if (tool === 'picker') {
        const d = ctx.getImageData(x, y, 1, 1).data;
        const hex = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
        color = hex; body.querySelector('[data-a=color]').value = hex;
        return;
      }
      if (tool === 'fill') { floodFill(x, y, color); pushUndo(); return; }
      pushUndo();
      drawing = true; sx = x; sy = y;
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
      snapshot = ctx.getImageData(0, 0, cv.width, cv.height);
      if (tool === 'brush' || tool === 'eraser') { ctx.beginPath(); ctx.moveTo(x, y); strokeTo(x, y); }
    });
    function strokeTo(x, y) {
      ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color;
      ctx.lineWidth = tool === 'eraser' ? size * 2.5 : size;
      ctx.lineCap = 'round';
      ctx.lineTo(x, y); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y);
    }
    cv.addEventListener('pointermove', e => {
      if (!drawing) return;
      const [x, y] = pos(e);
      if (tool === 'brush' || tool === 'eraser') strokeTo(x, y);
      else {
        ctx.putImageData(snapshot, 0, 0);
        ctx.strokeStyle = color; ctx.lineWidth = size;
        ctx.beginPath();
        if (tool === 'line') { ctx.moveTo(sx, sy); ctx.lineTo(x, y); }
        else if (tool === 'rect') ctx.rect(Math.min(sx, x), Math.min(sy, y), Math.abs(x - sx), Math.abs(y - sy));
        else if (tool === 'ellipse') ctx.ellipse((sx + x) / 2, (sy + y) / 2, Math.abs(x - sx) / 2, Math.abs(y - sy) / 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    });
    cv.addEventListener('pointerup', () => { drawing = false; });
    function floodFill(x, y, hex) {
      const img = ctx.getImageData(0, 0, cv.width, cv.height);
      const d = img.data;
      const idx = (x, y) => (y * cv.width + x) * 4;
      const t = [d[idx(x, y)], d[idx(x, y) + 1], d[idx(x, y) + 2], d[idx(x, y) + 3]];
      const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
      if (t[0] === r && t[1] === g && t[2] === b) return;
      const stack = [[x, y]];
      while (stack.length) {
        const [cx, cy] = stack.pop();
        if (cx < 0 || cy < 0 || cx >= cv.width || cy >= cv.height) continue;
        const i = idx(cx, cy);
        if (d[i] !== t[0] || d[i + 1] !== t[1] || d[i + 2] !== t[2]) continue;
        d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
        stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
      }
      ctx.putImageData(img, 0, 0);
    }
    body.querySelectorAll('[data-t]').forEach(b => b.addEventListener('click', () => {
      tool = b.dataset.t;
      body.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b));
    }));
    body.querySelector('[data-a=color]').addEventListener('input', e => { color = e.target.value; });
    const PAL = ['#000000', '#ffffff', '#dc2626', '#ea580c', '#eab308', '#16a34a', '#0ea5e9', '#2f6feb', '#7c3aed', '#db2777', '#78716c', '#14b8a6'];
    body.querySelector('[data-a=pal]').innerHTML = PAL.map(c => `<button data-c="${c}" style="background:${c}" title="${c}"></button>`).join('');
    body.querySelectorAll('[data-a=pal] button').forEach(b => b.addEventListener('click', () => { color = b.dataset.c; body.querySelector('[data-a=color]').value = color; }));
    body.querySelector('[data-a=size]').addEventListener('input', e => { size = +e.target.value; body.querySelector('[data-a=szv]').textContent = size; });
    body.querySelector('[data-a=undo]').addEventListener('click', undo);
    body.querySelector('[data-a=clear]').addEventListener('click', () => { pushUndo(); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); });
    body.querySelector('[data-a=save]').addEventListener('click', async () => {
      const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
      const roots = await FS.ensureRoots();
      const f = await FS.addFile(roots.Pictures, 'drawing-' + Date.now().toString(36) + '.png', blob, { skipWhitelist: true });
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      Notify.toast('Drawing saved', `${esc(f.name)} saved to Pictures.`, 'brush');
      DesktopUI.render();
    });
    body.querySelector('[data-a=open]').addEventListener('click', async () => {
      const f = await pickFile('Open image into canvas', f => kindOfExt(f.ext) === 'image');
      if (!f) return;
      const bmp = await createImageBitmap(f.data).catch(() => null);
      if (!bmp) { Notify.toast('Open failed', 'Could not decode this image.', 'alert'); return; }
      pushUndo();
      const scale = Math.min(cv.width / bmp.width, cv.height / bmp.height, 1);
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(bmp, (cv.width - bmp.width * scale) / 2, (cv.height - bmp.height * scale) / 2, bmp.width * scale, bmp.height * scale);
    });
  },
});
