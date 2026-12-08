/* ==================================================================
   CloudDesk — Document Editor (DOCX-compatible), Spreadsheet (XLSX/CSV
   + formulas), Presentation editor (PPTX import/export)
   Native formats .cddoc / .cdsheet / .cdslides keep full fidelity;
   Office exports use the built-in OOXML generator.
   ================================================================== */

/* ---------------- Document Editor ---------------- */
Apps.register({
  id: 'doc', name: 'Document Editor', icon: 'book', color: 'linear-gradient(135deg,#60a5fa,#1d4ed8)',
  cat: 'Productivity', desc: 'Rich text documents with tables, images and DOCX import/export.', w: 880, h: 620, core: true,
  factory(body, win, args) {
    let fileId = args.fileId || null, meta = null, dirty = false, lastSeen = 0;
    body.innerHTML = `
      <div class="app">
        <div class="app-bar">
          <button class="btn sm" data-a="open">${ic('folder', 13)} Open</button>
          <button class="btn sm primary" data-a="save">${ic('save', 13)} Save</button>
          <button class="btn sm" data-a="export">${ic('download', 13)} Export .docx</button>
          <button class="btn sm" data-a="import">${ic('upload', 13)} Import</button>
          <span style="width:1px;height:20px;background:var(--stroke)"></span>
          <select data-a="font"><option value="">Font</option><option value="Segoe UI">Segoe UI</option><option value="Georgia">Georgia</option><option value="Times New Roman">Times New Roman</option><option value="Courier New">Courier New</option><option value="Arial">Arial</option></select>
          <select data-a="size"><option value="">Size</option><option value="2">12</option><option value="3" selected>14</option><option value="4">18</option><option value="5">24</option><option value="6">32</option></select>
          <button class="ibtn" data-c="bold" title="Bold">${ic('type', 14)}</button>
          <button class="ibtn" data-c="italic" title="Italic">${ic('pen', 14)}</button>
          <button class="ibtn" data-c="underline" title="Underline">${ic('edit', 14)}</button>
          <button class="ibtn" data-c="strikeThrough" title="Strikethrough">${ic('minus', 14)}</button>
          <span style="width:1px;height:20px;background:var(--stroke)"></span>
          <select data-a="block"><option value="P">Paragraph</option><option value="H1">Heading 1</option><option value="H2">Heading 2</option><option value="H3">Heading 3</option></select>
          <button class="ibtn" data-c="insertUnorderedList" title="Bullet list">${ic('list', 14)}</button>
          <button class="ibtn" data-c="insertOrderedList" title="Numbered list">${ic('sort', 14)}</button>
          <button class="ibtn" data-a="al" title="Align left">${ic('list', 14)}</button>
          <button class="ibtn" data-a="ac" title="Center">${ic('list', 14)}</button>
          <button class="ibtn" data-a="ar" title="Align right">≡→</button>
          <button class="ibtn" data-a="aj" title="Justify">≡≡</button>
          <input type="color" value="#1b2733" data-a="tcolor" title="Text colour" style="width:26px;height:26px;border-radius:6px;border:1px solid var(--stroke);background:var(--hover)">
          <input type="color" value="#fff3a3" data-a="hcolor" title="Highlight" style="width:26px;height:26px;border-radius:6px;border:1px solid var(--stroke);background:var(--hover)">
          <button class="ibtn" data-a="clearfmt" title="Clear formatting">⌫ᴀ</button>
          <span style="width:1px;height:20px;background:var(--stroke)"></span>
          <button class="ibtn" data-a="tbl" title="Insert table">${ic('table', 14)}</button>
          <button class="ibtn" data-a="img" title="Insert image">${ic('image', 14)}</button>
          <button class="ibtn" data-a="link" title="Insert link">${ic('link', 14)}</button>
          <button class="ibtn" data-a="hr" title="Horizontal line">—</button>
          <span style="flex:1"></span>
          <span class="badge" data-a="status">New document</span>
        </div>
        <div class="dc-page-wrap"><div class="dc-page" contenteditable="true" spellcheck="true" data-a="page"><h1>Your document</h1><p>Start writing. Use the toolbar to format text, insert tables and images, then Save or Export to .docx.</p></div></div>
      </div>`;
    const page = body.querySelector('[data-a=page]');
    const status = body.querySelector('[data-a=status]');
    const fmt = (cmd, val) => { document.execCommand(cmd, false, val); page.focus(); dirty = true; };
    body.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => fmt(b.dataset.c)));
    body.querySelector('[data-a=font]').addEventListener('change', e => e.target.value && fmt('fontName', e.target.value));
    body.querySelector('[data-a=size]').addEventListener('change', e => e.target.value && fmt('fontSize', e.target.value));
    body.querySelector('[data-a=block]').addEventListener('change', e => e.target.value && fmt('formatBlock', '<' + e.target.value + '>'));
    body.querySelector('[data-a=al]').addEventListener('click', () => fmt('justifyLeft'));
    body.querySelector('[data-a=ac]').addEventListener('click', () => fmt('justifyCenter'));
    body.querySelector('[data-a=ar]').addEventListener('click', () => fmt('justifyRight'));
    body.querySelector('[data-a=aj]').addEventListener('click', () => fmt('justifyFull'));
    body.querySelector('[data-a=tcolor]').addEventListener('input', e => fmt('foreColor', e.target.value));
    body.querySelector('[data-a=hcolor]').addEventListener('input', e => fmt('hiliteColor', e.target.value));
    body.querySelector('[data-a=clearfmt]').addEventListener('click', () => fmt('removeFormat'));
    body.querySelector('[data-a=hr]').addEventListener('click', () => fmt('insertHorizontalRule'));
    body.querySelector('[data-a=tbl]').addEventListener('click', async () => {
      const v = await Modal.prompt('Insert table', 'Rows x columns (e.g. 3x4):', '3x4');
      if (!v) return;
      const [r, c] = v.split('x').map(s => clamp(parseInt(s) || 1, 1, 20));
      let html = '<table><tbody>';
      for (let i = 0; i < r; i++) { html += '<tr>'; for (let j = 0; j < c; j++) html += '<td>&nbsp;</td>'; html += '</tr>'; }
      html += '</tbody></table><p><br></p>';
      fmt('insertHTML', html);
    });
    body.querySelector('[data-a=img]').addEventListener('click', async () => {
      const f = await pickFile('Insert image', f => kindOfExt(f.ext) === 'image');
      if (!f) return;
      const url = await blobToDataURL(f.data);
      fmt('insertHTML', `<img src="${url}" alt="${esc(f.name)}"><p><br></p>`);
    });
    body.querySelector('[data-a=link]').addEventListener('click', async () => {
      const url = await Modal.prompt('Insert link', 'URL:', 'https://');
      if (url) fmt('insertHTML', `<a href="${esc(url)}">${esc(url)}</a>`);
    });
    body.querySelector('[data-a=open]').addEventListener('click', async () => {
      const f = await pickFile('Open document', f => ['cddoc', 'docx', 'txt', 'md', 'html'].includes(f.ext));
      if (!f) return;
      if (f.ext === 'cddoc') { const j = JSON.parse(await f.data.text()); page.innerHTML = j.html || ''; fileId = f.id; meta = f; lastSeen = f.updatedAt; }
      else if (f.ext === 'docx') { page.innerHTML = await DocIO.importDocx(f.data); fileId = null; meta = null; }
      else { page.innerHTML = '<p>' + esc(await f.data.text()).split('\n').join('<br>') + '</p>'; fileId = null; meta = null; }
      dirty = false; WinMan.setTitle(win, (meta ? meta.name : 'Untitled') + ' — Document Editor');
      status.textContent = 'Opened ' + f.name;
    });
    async function doSave(saveAs) {
      const roots = await FS.ensureRoots();
      // conflict check
      if (fileId && meta) {
        const fresh = await FS.get(fileId);
        if (fresh && fresh.updatedAt > lastSeen) {
          const over = await Modal.confirm('File changed', 'This document was modified elsewhere (another window or app). Overwrite the newer copy? Cancel to keep editing.', true);
          if (!over) return;
        }
      }
      const html = page.innerHTML;
      if (fileId && !saveAs) {
        meta = await FS.saveText(meta.parentId, fileId, meta.name, JSON.stringify({ html }), 'application/json');
        meta.ext = 'cddoc';
      } else {
        const name = await Modal.prompt('Save document', 'Name (saved to Documents as .cddoc):', 'Document.cddoc');
        if (!name) return;
        meta = await FS.addFile(roots.Documents, name.endsWith('.cddoc') ? name : name + '.cddoc', new Blob([JSON.stringify({ html })], { type: 'application/json' }), { skipWhitelist: true });
        fileId = meta.id;
      }
      lastSeen = meta.updatedAt;
      dirty = false;
      WinMan.setTitle(win, meta.name + ' — Document Editor');
      status.textContent = 'Saved ' + new Date().toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      Notify.toast('Document saved', esc(meta.name), 'save');
    }
    body.querySelector('[data-a=save]').addEventListener('click', () => doSave(false));
    body.querySelector('[data-a=export]').addEventListener('click', async () => {
      const blob = await DocIO.exportDocx(page);
      await saveViaPicker(blob, (meta ? meta.name.replace(/\.[^.]+$/, '') : 'Document') + '.docx', { accept: { '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }, description: 'Word document' });
      Notify.toast('Exported', 'DOCX file exported (text and tables; images are skipped).', 'download');
    });
    body.querySelector('[data-a=import]').addEventListener('click', async () => {
      const f = await pickFile('Import document', f => ['docx', 'txt', 'md', 'html'].includes(f.ext));
      if (!f) return;
      if (f.ext === 'docx') page.innerHTML = await DocIO.importDocx(f.data);
      else if (f.ext === 'html') page.innerHTML = await f.data.text();
      else page.innerHTML = '<p>' + esc(await f.data.text()).split('\n').join('<br>') + '</p>';
      dirty = true; status.textContent = 'Imported ' + f.name;
    });
    if (args.fileId) {
      FS.get(args.fileId).then(async f => {
        if (!f) return;
        if (f.ext === 'docx') { page.innerHTML = await DocIO.importDocx(f.data); status.textContent = 'Imported ' + f.name; }
        else if (f.ext === 'cddoc') { const j = JSON.parse(await f.data.text()); page.innerHTML = j.html || ''; fileId = f.id; meta = f; lastSeen = f.updatedAt; }
        else { page.innerHTML = '<p>' + esc(await f.data.text()).split('\n').join('<br>') + '</p>'; }
        WinMan.setTitle(win, f.name + ' — Document Editor');
      });
    }
    page.addEventListener('input', () => { dirty = true; });
    win.beforeClose = () => {
      if (!dirty) return true;
      Modal.open({ title: 'Unsaved changes', body: '<p>This document has unsaved changes.</p>', buttons: [
        { label: 'Discard', onClick: c => { c(); WinMan.close(win); } },
        { label: 'Save & close', primary: true, onClick: async c => { c(); await doSave(false); WinMan.close(win); } },
      ] });
      return false;
    };
  },
});

/* ---------------- Spreadsheet ---------------- */
Apps.register({
  id: 'sheet', name: 'Spreadsheet', icon: 'table', color: 'linear-gradient(135deg,#4ade80,#16a34a)',
  cat: 'Productivity', desc: 'Grid with formulas (SUM, AVERAGE, MIN, MAX…), XLSX/CSV import & export.', w: 940, h: 600, core: true,
  factory(body, win, args) {
    const ROWS = 100, COLS = 26;
    let cells = {}, fileId = args.fileId || null, meta = null, dirty = false;
    let sel = { r: 1, c: 0 }, editing = false;
    body.innerHTML = `
      <div class="app">
        <div class="app-bar">
          <button class="btn sm" data-a="open">${ic('folder', 13)} Open</button>
          <button class="btn sm primary" data-a="save">${ic('save', 13)} Save</button>
          <button class="btn sm" data-a="xlsx">${ic('download', 13)} XLSX</button>
          <button class="btn sm" data-a="csv">${ic('download', 13)} CSV</button>
          <button class="btn sm" data-a="import">${ic('upload', 13)} Import</button>
          <span style="width:1px;height:20px;background:var(--stroke)"></span>
          <button class="ibtn" data-a="sb" title="Bold selected cell">B</button>
          <button class="ibtn" data-a="si" title="Italic selected cell"><i>I</i></button>
          <input type="color" value="#1b2733" data-a="scolor" title="Text colour" style="width:24px;height:24px;border-radius:6px;border:1px solid var(--stroke);background:var(--hover)">
          <input type="color" value="#fff3a3" data-a="sbg" title="Cell background" style="width:24px;height:24px;border-radius:6px;border:1px solid var(--stroke);background:var(--hover)">
          <button class="ibtn" data-a="sal" title="Centre selected cell">≡</button>
          <button class="ibtn" data-a="sclear" title="Clear style">⌫</button>
          <span style="flex:1"></span>
          <input class="input" data-a="fbar" placeholder="Value or =SUM(A1:A10)" style="width:min(320px,40%);padding:5px 10px;font-size:12.5px" spellcheck="false">
          <span class="badge" data-a="ref">A1</span>
        </div>
        <div class="sh-wrap"><table class="sh-table" data-a="tbl" tabindex="0"></table></div>
        <div class="statusbar"><span data-a="s1"></span><span>Formulas: =SUM(A1:A9) · AVERAGE · MIN · MAX · COUNT · + − * / ^ ( )</span></div>
      </div>`;
    const tbl = body.querySelector('[data-a=tbl]');
    const fbar = body.querySelector('[data-a=fbar]');

    /* ---- formula engine ---- */
    const memo = new Map(), visiting = new Set();
    function refVal(ref) {
      if (memo.has(ref)) return memo.get(ref);
      if (visiting.has(ref)) throw new Error('#CYCLE!');
      visiting.add(ref);
      const cell = cells[ref];
      let v;
      try {
        if (!cell) v = '';
        else if (cell.f) v = evalExpr(cell.f.slice(1));
        else if (typeof cell.v === 'number') v = cell.v;
        else { const n = parseFloat(cell.v); v = (cell.v !== '' && !isNaN(n) && String(cell.v).trim() !== '') ? n : cell.v; }
      } catch (e) { v = e.message.startsWith('#') ? e.message : '#ERROR!'; }
      visiting.delete(ref);
      memo.set(ref, v);
      return v;
    }
    function rangeRefs(a, b) {
      const ma = a.match(/^([A-Z]+)(\d+)$/), mb = b.match(/^([A-Z]+)(\d+)$/);
      if (!ma || !mb) throw new Error('#REF!');
      const c1 = colNum(ma[1]), c2 = colNum(mb[1]), r1 = +ma[2], r2 = +mb[2];
      const out = [];
      for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++)
        for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) out.push(colLetter(c) + r);
      return out;
    }
    function numOrNull(v) { return typeof v === 'number' ? v : (typeof v === 'string' && v !== '' && !isNaN(parseFloat(v)) ? parseFloat(v) : null); }
    function evalExpr(src) {
      let i = 0;
      function ws() { while (i < src.length && src[i] === ' ') i++; }
      function atom() {
        ws();
        if (src[i] === '(') { i++; const v = expr(); ws(); if (src[i] === ')') i++; return v; }
        if (/[0-9.]/.test(src[i] || '')) { let s = i; while (i < src.length && /[0-9.]/.test(src[i])) i++; return parseFloat(src.slice(s, i)); }
        if (/[A-Za-z]/.test(src[i] || '')) {
          let s = i; while (i < src.length && /[A-Za-z0-9]/.test(src[i])) i++;
          const name = src.slice(s, i).toUpperCase();
          ws();
          // range?
          if (src[i] === ':' && /^[A-Z]+\d+$/.test(name)) {
            i++; s = i; while (i < src.length && /[A-Za-z0-9]/.test(src[i])) i++;
            return rangeRefs(name, src.slice(s, i).toUpperCase()).map(refVal);
          }
          if (src[i] === '(') {
            i++;
            const args = [];
            if (src[i] !== ')') { args.push(expr()); while (src[i] === ',') { i++; args.push(expr()); } }
            ws(); if (src[i] === ')') i++;
            const flat = args.flat ? args.flat(2) : args;
            const nums = flat.map(numOrNull).filter(v => v !== null);
            const fns = {
              SUM: () => nums.reduce((a, b) => a + b, 0),
              AVERAGE: () => nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0,
              MIN: () => nums.length ? Math.min(...nums) : 0,
              MAX: () => nums.length ? Math.max(...nums) : 0,
              COUNT: () => nums.length,
              COUNTA: () => flat.filter(v => v !== '' && v !== null && v !== undefined).length,
              PRODUCT: () => nums.reduce((a, b) => a * b, 1),
              MEDIAN: () => { const s = nums.slice().sort((x, y) => x - y); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; },
              ABS: () => Math.abs(nums[0] || 0),
              ROUND: () => { const d = nums[1] != null ? nums[1] : 0; const f = Math.pow(10, d); return Math.round((nums[0] || 0) * f) / f; },
              POWER: () => Math.pow(nums[0] || 0, nums[1] || 0),
              SQRT: () => Math.sqrt(nums[0] || 0),
              FLOOR: () => Math.floor(nums[0] || 0),
              CEILING: () => Math.ceil(nums[0] || 0),
              LEN: () => String(flat[0] ?? '').length,
              CONCAT: () => flat.map(v => String(v ?? '')).join(''),
              CONCATENATE: () => flat.map(v => String(v ?? '')).join(''),
            };
            if (!fns[name]) throw new Error('#NAME?');
            return fns[name]();
          }
          if (/^[A-Z]+\d+$/.test(name)) return refVal(name);
          throw new Error('#NAME?');
        }
        throw new Error('#ERROR!');
      }
      function unary() { ws(); if (src[i] === '-') { i++; return -unary(); } if (src[i] === '+') { i++; return unary(); } return power(); }
      function power() { const v = atom(); ws(); if (src[i] === '^') { i++; return Math.pow(v, unary()); } return v; }
      function term() { let v = unary(); for (;;) { ws(); const c = src[i]; if (c === '*') { i++; v *= unary(); } else if (c === '/') { i++; v /= unary(); } else break; } return v; }
      function expr() { let v = term(); for (;;) { ws(); const c = src[i]; if (c === '+') { i++; v += term(); } else if (c === '-') { i++; v -= term(); } else break; } return v; }
      const v = expr(); ws();
      if (i < src.length) throw new Error('#ERROR!');
      return v;
    }
    function computed(ref) {
      memo.clear(); visiting.clear();
      return refVal(ref);
    }
    function display(ref) {
      const v = computed(ref);
      if (v === '' || v === undefined || v === null) return '';
      if (typeof v === 'number') return String(Math.round(v * 1e8) / 1e8);
      return String(v);
    }
    function valueOf(ref) {
      const v = computed(ref);
      return typeof v === 'number' ? v : (typeof v === 'string' && v !== '' && !isNaN(parseFloat(v)) ? parseFloat(v) : v);
    }

    function cellStyle(st) {
      if (!st) return '';
      let s = '';
      if (st.b) s += 'font-weight:700;';
      if (st.i) s += 'font-style:italic;';
      if (st.color) s += `color:${st.color};`;
      if (st.bg) s += `background:${st.bg};`;
      if (st.al) s += `text-align:${st.al === 'c' ? 'center' : st.al === 'r' ? 'right' : 'left'};`;
      return s;
    }
    /* ---- grid render ---- */
    function render() {
      let html = '<tr><th class="hcol"></th>' + Array.from({ length: COLS }, (_, c) => `<th>${colLetter(c)}</th>`).join('') + '</tr>';
      for (let r = 1; r <= ROWS; r++) {
        html += `<tr><th class="hcol">${r}</th>`;
        for (let c = 0; c < COLS; c++) {
          const ref = colLetter(c) + r;
          const cell = cells[ref];
          const isCalc = cell && cell.f;
          const stl = cellStyle(cell && cell.st);
          html += `<td data-ref="${ref}" class="${sel.r === r && sel.c === c ? 'sel' : ''}${isCalc ? ' calc' : ''}"${stl ? ` style="${stl}"` : ''}><span>${esc(display(ref))}</span></td>`;
        }
        html += '</tr>';
      }
      tbl.innerHTML = html;
      tbl.querySelectorAll('td').forEach(td => {
        td.addEventListener('click', () => selectRef(td.dataset.ref));
        td.addEventListener('dblclick', () => editCell(td.dataset.ref));
      });
      updateStatus();
    }
    function styleSelected(mut) {
      const ref = colLetter(sel.c) + sel.r;
      const cell = cells[ref] || {};
      cell.st = cell.st || {};
      mut(cell.st);
      if (!Object.keys(cell.st).length) delete cell.st;
      if (cell.v === undefined && cell.f === undefined && !cell.st) delete cells[ref];
      else cells[ref] = cell;
      dirty = true; render(); selectRef(ref);
    }
    body.querySelector('[data-a=sb]').addEventListener('click', () => styleSelected(st => { st.b = !st.b; }));
    body.querySelector('[data-a=si]').addEventListener('click', () => styleSelected(st => { st.i = !st.i; }));
    body.querySelector('[data-a=scolor]').addEventListener('input', e => styleSelected(st => { st.color = e.target.value; }));
    body.querySelector('[data-a=sbg]').addEventListener('input', e => styleSelected(st => { st.bg = e.target.value; }));
    body.querySelector('[data-a=sal]').addEventListener('click', () => styleSelected(st => { st.al = st.al === 'c' ? '' : 'c'; }));
    body.querySelector('[data-a=sclear]').addEventListener('click', () => styleSelected(st => { for (const k of Object.keys(st)) delete st[k]; }));
    function selectRef(ref) {
      sel = { r: parseInt(ref.match(/\d+/)[0]), c: colNum(ref.match(/^[A-Z]+/)[0]) };
      tbl.querySelectorAll('td.sel').forEach(td => td.classList.remove('sel'));
      const td = tbl.querySelector(`td[data-ref="${ref}"]`);
      if (td) { td.classList.add('sel'); td.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      body.querySelector('[data-a=ref]').textContent = ref;
      const cell = cells[ref];
      fbar.value = cell ? (cell.f || (cell.v ?? '')) : '';
    }
    function editCell(ref) {
      const td = tbl.querySelector(`td[data-ref="${ref}"]`);
      if (!td || editing) return;
      editing = true;
      const cell = cells[ref];
      const inp = document.createElement('input');
      inp.value = cell ? (cell.f || (cell.v ?? '')) : '';
      td.appendChild(inp);
      inp.focus(); inp.select();
      const commit = ok => {
        editing = false;
        const v = inp.value.trim();
        if (ok && v !== '') {
          if (v.startsWith('=')) cells[ref] = { f: v };
          else { const n = parseFloat(v); cells[ref] = { v: isNaN(n) || v === '' ? v : n }; }
        } else if (ok && v === '') delete cells[ref];
        render();
        selectRef(ref);
        dirty = true;
      };
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); commit(true); move(1, 0); }
        else if (e.key === 'Tab') { e.preventDefault(); commit(true); move(0, 1); }
        else if (e.key === 'Escape') { commit(false); }
      });
      inp.addEventListener('blur', () => commit(true));
    }
    function move(dr, dc) {
      sel.r = clamp(sel.r + dr, 1, ROWS); sel.c = clamp(sel.c + dc, 0, COLS - 1);
      selectRef(colLetter(sel.c) + sel.r);
    }
    tbl.addEventListener('keydown', e => {
      if (editing) return;
      if (e.key === 'ArrowDown') { e.preventDefault(); move(1, 0); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1, 0); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); move(0, -1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); move(0, 1); }
      else if (e.key === 'Enter') { e.preventDefault(); editCell(colLetter(sel.c) + sel.r); }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        delete cells[colLetter(sel.c) + sel.r]; dirty = true; render();
      }
      else if (/^[a-zA-Z0-9=+]$/.test(e.key) && !e.ctrlKey && !e.metaKey) { editCell(colLetter(sel.c) + sel.r); }
    });
    fbar.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const ref = colLetter(sel.c) + sel.r;
        const v = fbar.value.trim();
        if (v === '') delete cells[ref];
        else if (v.startsWith('=')) cells[ref] = { f: v };
        else { const n = parseFloat(v); cells[ref] = { v: isNaN(n) ? v : n }; }
        dirty = true; render(); move(1, 0);
      }
    });
    function updateStatus() {
      body.querySelector('[data-a=s1]').textContent = `${Object.keys(cells).length} cells used`;
    }
    /* ---- io ---- */
    async function loadFrom(f) {
      if (f.ext === 'xlsx') cells = await SheetIO.importXlsx(f.data);
      else if (f.ext === 'csv') {
        const rows = SheetIO.csvParse(await f.data.text());
        cells = {};
        rows.forEach((row, r) => row.forEach((v, c) => { if (v !== '') { const n = parseFloat(v); cells[colLetter(c) + (r + 1)] = { v: isNaN(n) ? v : n }; } }));
      } else if (f.ext === 'cdsheet') { const j = JSON.parse(await f.data.text()); cells = j.cells || {}; }
      memo.clear(); render(); selectRef('A1');
      WinMan.setTitle(win, f.name + ' — Spreadsheet');
    }
    body.querySelector('[data-a=open]').addEventListener('click', async () => {
      const f = await pickFile('Open workbook', f => ['xlsx', 'csv', 'cdsheet'].includes(f.ext));
      if (f) { fileId = f.id; meta = f; await loadFrom(f); }
    });
    body.querySelector('[data-a=save]').addEventListener('click', async () => {
      const roots = await FS.ensureRoots();
      if (fileId && meta && meta.ext === 'cdsheet') {
        meta = await FS.saveText(meta.parentId, fileId, meta.name, JSON.stringify({ cells }), 'application/json');
      } else {
        const name = await Modal.prompt('Save workbook', 'Name (saved to Documents as .cdsheet):', 'Workbook.cdsheet');
        if (!name) return;
        meta = await FS.addFile(roots.Documents, name.endsWith('.cdsheet') ? name : name + '.cdsheet', new Blob([JSON.stringify({ cells })], { type: 'application/json' }), { skipWhitelist: true });
        fileId = meta.id;
      }
      dirty = false;
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      Notify.toast('Workbook saved', esc(meta.name), 'save');
    });
    body.querySelector('[data-a=xlsx]').addEventListener('click', async () => {
      const computedCells = {};
      for (const ref of Object.keys(cells)) computedCells[ref] = { v: valueOf(ref), st: cells[ref].st };
      const blob = await SheetIO.exportXlsx(computedCells);
      await saveViaPicker(blob, (meta ? meta.name.replace(/\.[^.]+$/, '') : 'Workbook') + '.xlsx', { accept: { '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }, description: 'Excel workbook' });
      Notify.toast('Exported', 'XLSX exported with computed values and cell formatting (bold, colours, alignment).', 'download');
    });
    body.querySelector('[data-a=csv]').addEventListener('click', async () => {
      let maxR = 0, maxC = 0;
      for (const ref of Object.keys(cells)) {
        const m = ref.match(/^([A-Z]+)(\d+)$/); if (!m) continue;
        maxR = Math.max(maxR, +m[2]); maxC = Math.max(maxC, colNum(m[1]) + 1);
      }
      const rows = [];
      for (let r = 1; r <= maxR; r++) {
        const row = [];
        for (let c = 0; c < maxC; c++) row.push(display(colLetter(c) + r));
        rows.push(row);
      }
      const blob = new Blob([SheetIO.csvBuild(rows)], { type: 'text/csv' });
      downloadBlob(blob, (meta ? meta.name.replace(/\.[^.]+$/, '') : 'Workbook') + '.csv');
    });
    body.querySelector('[data-a=import]').addEventListener('click', async () => {
      const f = await pickFile('Import data', f => ['xlsx', 'csv'].includes(f.ext));
      if (f) await loadFrom(f);
    });
    if (args.fileId) FS.get(args.fileId).then(f => f && loadFrom(f));
    render(); selectRef('A1');
    body.querySelector('[data-a=s1]').textContent = '';
  },
});

/* ---------------- Presentation editor ---------------- */
const DEFAULT_SLIDES = () => [{ bg: null, boxes: [
  { id: 'b1', type: 'text', x: 8, y: 30, w: 84, h: 20, text: 'Presentation title', fontSize: 40, bold: true, color: '#1b2733', align: 'l' },
  { id: 'b2', type: 'text', x: 8, y: 54, w: 60, h: 12, text: 'Your subtitle goes here', fontSize: 20, bold: false, color: '#5b6b7e', align: 'l' },
] }];

Apps.register({
  id: 'slides', name: 'Presentation', icon: 'presentation', color: 'linear-gradient(135deg,#fb923c,#c2410c)',
  cat: 'Productivity', desc: 'Build slides with text and images, present fullscreen, export PPTX.', w: 940, h: 620, core: true,
  factory(body, win, args) {
    let slides = DEFAULT_SLIDES(), cur = 0, selBox = null, fileId = args.fileId || null, meta = null, dirty = false, boxSeq = 100;
    body.innerHTML = `
      <div class="app">
        <div class="app-bar">
          <button class="btn sm" data-a="open">${ic('folder', 13)} Open</button>
          <button class="btn sm primary" data-a="save">${ic('save', 13)} Save</button>
          <button class="btn sm" data-a="pptx">${ic('download', 13)} Export PPTX</button>
          <button class="btn sm" data-a="play">${ic('play', 13)} Present</button>
          <span style="width:1px;height:20px;background:var(--stroke)"></span>
          <button class="btn sm" data-a="addtitle">${ic('type', 13)} Title</button>
          <button class="btn sm" data-a="addtext">${ic('file-text', 13)} Text</button>
          <button class="btn sm" data-a="addimg">${ic('image', 13)} Image</button>
          <button class="btn sm" data-a="bg">${ic('palette', 13)} Slide colour</button>
          <select data-a="trans" title="Slide transition" style="padding:5px 8px;border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px">
            <option value="none">Transition: none</option>
            <option value="fade">Transition: fade</option>
            <option value="push">Transition: push</option>
            <option value="wipe">Transition: wipe</option>
            <option value="zoom">Transition: zoom</option>
            <option value="reveal">Transition: reveal</option>
          </select>
          <button class="btn sm" data-a="addslide">${ic('plus', 13)} Slide</button>
          <span style="flex:1"></span>
          <button class="ibtn" data-a="fsz-" title="Smaller text">A-</button>
          <button class="ibtn" data-a="fsz+" title="Larger text">A+</button>
          <button class="ibtn" data-a="bold" title="Bold">B</button>
          <input type="color" value="#1b2733" data-a="tcolor" title="Text colour" style="width:26px;height:26px;border-radius:6px;border:1px solid var(--stroke);background:var(--hover)">
          <button class="ibtn" data-a="delbox" title="Delete selected">${ic('trash', 14)}</button>
        </div>
        <div class="pr-wrap">
          <div class="pr-list" data-a="list"></div>
          <div class="pr-stage-wrap">
            <div class="pr-stage"><div class="pr-canvas" data-a="canvas"></div></div>
            <div class="pr-ctl">
              <button class="ibtn" data-a="up">${ic('chev-up', 14)}</button>
              <button class="ibtn" data-a="down">${ic('chev-down', 14)}</button>
              <span style="flex:1"></span>
              <span class="badge" data-a="slidenum">Slide 1 / 1</span>
              <button class="btn sm" data-a="dup">Duplicate</button>
              <button class="btn sm danger sm" data-a="delslide">${ic('trash', 12)}</button>
            </div>
          </div>
        </div>
      </div>
      <div id="present-ov"><div class="pslide" data-a="pslide"></div><div class="hint">← → to navigate · Esc to exit</div></div>`;
    const canvas = body.querySelector('[data-a=canvas]');
    const list = body.querySelector('[data-a=list]');
    const pov = body.querySelector('#present-ov');
    const pslide = body.querySelector('[data-a=pslide]');

    function boxHtml(box, editable) {
      if (box.type === 'img') {
        return `<div class="pr-box sel-box" data-bid="${box.id}" style="left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%"><img src="${box.src}">${editable ? '<div class="rsz"></div>' : ''}</div>`;
      }
      const fs = (box.fontSize || 18) * (canvas.offsetWidth ? canvas.offsetWidth / 880 : 1);
      return `<div class="pr-box" data-bid="${box.id}" style="left:${box.x}%;top:${box.y}%;width:${box.w}%;height:${box.h}%;font-size:${fs}px;font-weight:${box.bold ? 700 : 400};color:${box.color || '#1b2733'};text-align:${box.align || 'left'}" ${editable ? 'contenteditable="false"' : ''}>${editable ? esc(box.text) : esc(box.text).split('\n').join('<br>')}</div>`;
    }
    function renderStage() {
      const sl = slides[cur];
      if (!sl) { cur = 0; return renderStage(); }
      canvas.innerHTML = `<div class="pr-bg" style="${sl.bg ? `background:${sl.bg}` : ''}"></div>` + sl.boxes.map(b => boxHtml(b, true)).join('');
      bindCanvas();
      body.querySelector('[data-a=slidenum]').textContent = `Slide ${cur + 1} / ${slides.length}`;
      const ts = body.querySelector('[data-a=trans]');
      if (ts) ts.value = sl.trans || 'none';
      renderList();
    }
    function renderList() {
      list.innerHTML = slides.map((sl, i) => `<div class="pr-thumb ${i === cur ? 'on' : ''}" data-si="${i}">
        <span class="num">${i + 1}</span>${i > 0 ? `<button class="del" data-del="${i}">${ic('x', 10)}</button>` : ''}
        <div class="mini" style="${sl.bg ? `background:${sl.bg}` : ''}">${sl.boxes.map(b => miniBox(b)).join('')}</div>
      </div>`).join('') + `<button class="btn sm" data-add style="margin-top:2px">${ic('plus', 12)} New slide</button>`;
      list.querySelectorAll('[data-si]').forEach(t => t.addEventListener('click', e => { if (e.target.closest('[data-del]')) return; cur = +t.dataset.si; selBox = null; renderStage(); }));
      list.querySelectorAll('[data-del]').forEach(t => t.addEventListener('click', async e => {
        e.stopPropagation();
        const i = +t.dataset.del;
        if (await Modal.confirm('Delete slide', `Delete slide ${i + 1}?`, true)) { slides.splice(i, 1); cur = clamp(cur, 0, slides.length - 1); dirty = true; renderStage(); }
      }));
      list.querySelector('[data-add]').addEventListener('click', () => { slides.push({ bg: null, boxes: [] }); cur = slides.length - 1; dirty = true; renderStage(); });
    }
    function miniBox(b) {
      const s = (v) => v + '%';
      if (b.type === 'img') return `<div style="position:absolute;left:${s(b.x)};top:${s(b.y)};width:${s(b.w)};height:${s(b.h)}"><img src="${b.src}" style="width:100%;height:100%;object-fit:cover"></div>`;
      const refW = (list.firstElementChild && list.firstElementChild.offsetWidth) || list.offsetWidth || 140;
      const fs = Math.max(3, (b.fontSize || 18) / 880 * refW);
      return `<div style="position:absolute;left:${s(b.x)};top:${s(b.y)};width:${s(b.w)};height:${s(b.h)};font-size:${fs}px;font-weight:${b.bold ? 700 : 400};color:${b.color || '#1b2733'};text-align:${b.align || 'left'};overflow:hidden">${esc(b.text)}</div>`;
    }
    function bindCanvas() {
      canvas.querySelectorAll('.pr-box').forEach(pb => {
        const box = slides[cur].boxes.find(b => b.id === pb.dataset.bid);
        // select & drag
        pb.addEventListener('pointerdown', e => {
          if (pb.getAttribute('contenteditable') === 'true') return;
          selectBox(box, pb);
          const startX = e.clientX, startY = e.clientY, bx = box.x, by = box.y;
          const rect = canvas.getBoundingClientRect();
          let moved = false;
          const mv = ev => {
            const dx = (ev.clientX - startX) / rect.width * 100;
            const dy = (ev.clientY - startY) / rect.height * 100;
            if (!moved && Math.abs(ev.clientX - startX) + Math.abs(ev.clientY - startY) < 4) return;
            moved = true; dirty = true;
            box.x = clamp(bx + dx, -20, 100); box.y = clamp(by + dy, -20, 100);
            pb.style.left = box.x + '%'; pb.style.top = box.y + '%';
          };
          const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
          document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
        });
        pb.addEventListener('dblclick', () => {
          if (box.type !== 'text') return;
          pb.setAttribute('contenteditable', 'true');
          pb.focus();
          pb.addEventListener('input', () => { box.text = pb.innerText; dirty = true; }, { once: false });
          pb.addEventListener('blur', () => { pb.setAttribute('contenteditable', 'false'); renderList(); });
        });
        const rsz = pb.querySelector('.rsz');
        if (rsz) {
          rsz.addEventListener('pointerdown', e => {
            e.stopPropagation();
            const rect = canvas.getBoundingClientRect();
            const sx = e.clientX, sy = e.clientY, bw = box.w, bh = box.h;
            const mv = ev => {
              dirty = true;
              box.w = clamp(bw + (ev.clientX - sx) / rect.width * 100, 4, 100);
              box.h = clamp(bh + (ev.clientY - sy) / rect.height * 100, 4, 100);
              pb.style.width = box.w + '%'; pb.style.height = box.h + '%';
            };
            const up = () => { document.removeEventListener('pointermove', mv); document.removeEventListener('pointerup', up); };
            document.addEventListener('pointermove', mv); document.addEventListener('pointerup', up);
          });
        }
      });
      canvas.addEventListener('pointerdown', e => { if (e.target === canvas || e.target.classList.contains('pr-bg')) { selBox = null; canvas.querySelectorAll('.pr-box.sel').forEach(x => x.classList.remove('sel')); } });
    }
    function selectBox(box, pb) {
      selBox = box;
      canvas.querySelectorAll('.pr-box.sel').forEach(x => x.classList.remove('sel'));
      pb.classList.add('sel');
    }
    function addBox(type) {
      const sl = slides[cur];
      if (type === 'img') { addImage(); return; }
      const box = { id: 'b' + (++boxSeq), type: 'text', x: type === 'title' ? 8 : 12, y: type === 'title' ? 20 : 45, w: type === 'title' ? 84 : 70, h: 16,
        text: type === 'title' ? 'Title' : 'Double-click to edit this text', fontSize: type === 'title' ? 34 : 20, bold: type === 'title', color: '#1b2733', align: 'l' };
      sl.boxes.push(box); dirty = true; renderStage();
      const pb = canvas.querySelector(`[data-bid="${box.id}"]`);
      if (pb) { selectBox(box, pb); pb.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); }
    }
    async function addImage() {
      const f = await pickFile('Insert image', f => kindOfExt(f.ext) === 'image');
      if (!f) return;
      const src = await blobToDataURL(f.data);
      const img = new Image();
      img.onload = () => {
        const ar = img.width / img.height;
        let w = 50, h = w / ar;
        if (h > 60) { h = 60; w = h * ar; }
        slides[cur].boxes.push({ id: 'b' + (++boxSeq), type: 'img', x: 25, y: 20, w, h, src, mime: f.mime || 'image/png' });
        dirty = true; renderStage();
      };
      img.src = src;
    }
    body.querySelector('[data-a=addtitle]').addEventListener('click', () => addBox('title'));
    body.querySelector('[data-a=addtext]').addEventListener('click', () => addBox('text'));
    body.querySelector('[data-a=addimg]').addEventListener('click', addImage);
    body.querySelector('[data-a=addslide]').addEventListener('click', () => list.querySelector('[data-add]').click());
    body.querySelector('[data-a=bg]').addEventListener('click', async () => {
      const c = await Modal.prompt('Slide background', 'Colour (hex, e.g. #123456 or leave blank for white):', slides[cur].bg || '');
      slides[cur].bg = c ? (/^#?[0-9a-fA-F]{6}$/.test(c) ? (c.startsWith('#') ? c : '#' + c) : null) : null;
      if (c && !slides[cur].bg) Notify.toast('Background', 'Colour must be a 6-digit hex value.', 'alert');
      dirty = true; renderStage();
    });
    const transSel = body.querySelector('[data-a=trans]');
    transSel.addEventListener('change', () => { slides[cur].trans = transSel.value; dirty = true; renderStage(); });
    body.querySelector('[data-a="fsz-"]').addEventListener('click', () => { if (selBox && selBox.type === 'text') { selBox.fontSize = Math.max(8, (selBox.fontSize || 18) - 2); dirty = true; renderStage(); } });
    body.querySelector('[data-a="fsz+"]').addEventListener('click', () => { if (selBox && selBox.type === 'text') { selBox.fontSize = Math.min(72, (selBox.fontSize || 18) + 2); dirty = true; renderStage(); } });
    body.querySelector('[data-a=bold]').addEventListener('click', () => { if (selBox && selBox.type === 'text') { selBox.bold = !selBox.bold; dirty = true; renderStage(); } });
    body.querySelector('[data-a=tcolor]').addEventListener('input', e => { if (selBox && selBox.type === 'text') { selBox.color = e.target.value; dirty = true; renderStage(); } });
    body.querySelector('[data-a=delbox]').addEventListener('click', () => {
      if (!selBox) { Notify.toast('Presentation', 'Select a box first.', 'info'); return; }
      slides[cur].boxes = slides[cur].boxes.filter(b => b !== selBox);
      selBox = null; dirty = true; renderStage();
    });
    body.querySelector('[data-a=up]').addEventListener('click', () => { if (cur > 0) { [slides[cur - 1], slides[cur]] = [slides[cur], slides[cur - 1]]; cur--; dirty = true; renderStage(); } });
    body.querySelector('[data-a=down]').addEventListener('click', () => { if (cur < slides.length - 1) { [slides[cur + 1], slides[cur]] = [slides[cur], slides[cur + 1]]; cur++; dirty = true; renderStage(); } });
    body.querySelector('[data-a=dup]').addEventListener('click', async () => {
      const copy = JSON.parse(JSON.stringify(slides[cur]));
      copy.boxes.forEach(b => b.id = 'b' + (++boxSeq));
      slides.splice(cur + 1, 0, copy); cur++; dirty = true; renderStage();
    });
    body.querySelector('[data-a=delslide]').addEventListener('click', async () => {
      if (slides.length <= 1) { Notify.toast('Presentation', 'A deck needs at least one slide.', 'info'); return; }
      if (await Modal.confirm('Delete slide', `Delete slide ${cur + 1}?`, true)) { slides.splice(cur, 1); cur = clamp(cur, 0, slides.length - 1); dirty = true; renderStage(); }
    });
    /* present mode — with slide transitions + staggered entrance animations */
    function renderPresent() {
      const sl = slides[cur];
      pslide.className = 'pslide';
      pslide.innerHTML = `<div class="pr-bg" style="${sl.bg ? `background:${sl.bg}` : ''}"></div>` + sl.boxes.map(b => boxHtml(b, false)).join('');
      // transition for the slide being shown
      if (sl.trans && sl.trans !== 'none') {
        void pslide.offsetWidth; // restart animation
        pslide.classList.add('ptrans-' + sl.trans);
      }
      // staggered entrance for boxes
      pslide.querySelectorAll('.pr-box').forEach((pb, i) => {
        pb.style.animationDelay = Math.min(i * 120, 900) + 'ms';
        pb.classList.add('pbox-in');
      });
    }
    body.querySelector('[data-a=play]').addEventListener('click', () => { cur = cur; renderPresent(); pov.classList.add('show'); });
    pov.addEventListener('click', e => {
      if (e.target === pov) { pov.classList.remove('show'); return; }
      cur = (cur + 1) % slides.length; renderPresent();
    });
    const pkey = e => {
      if (!pov.classList.contains('show')) return;
      if (e.key === 'ArrowRight' || e.key === ' ') { cur = (cur + 1) % slides.length; renderPresent(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { cur = (cur - 1 + slides.length) % slides.length; renderPresent(); e.preventDefault(); }
      else if (e.key === 'Escape') pov.classList.remove('show');
    };
    document.addEventListener('keydown', pkey);

    /* io */
    async function loadFrom(f) {
      if (f.ext === 'pptx') slides = await SlideIO.importPptx(f.data);
      else slides = JSON.parse(await f.data.text()).slides;
      slides.forEach(sl => sl.boxes.forEach(b => { if (!b.id) b.id = 'b' + (++boxSeq); }));
      cur = 0; dirty = false;
      fileId = f.id; meta = f;
      renderStage();
      WinMan.setTitle(win, f.name + ' — Presentation');
    }
    body.querySelector('[data-a=open]').addEventListener('click', async () => {
      const f = await pickFile('Open presentation', f => ['pptx', 'cdslides'].includes(f.ext));
      if (f) await loadFrom(f);
    });
    body.querySelector('[data-a=save]').addEventListener('click', async () => {
      const roots = await FS.ensureRoots();
      if (fileId && meta && meta.ext === 'cdslides') {
        meta = await FS.saveText(meta.parentId, fileId, meta.name, JSON.stringify({ slides }), 'application/json');
      } else {
        const name = await Modal.prompt('Save presentation', 'Name (saved to Documents as .cdslides):', 'Presentation.cdslides');
        if (!name) return;
        meta = await FS.addFile(roots.Documents, name.endsWith('.cdslides') ? name : name + '.cdslides', new Blob([JSON.stringify({ slides })], { type: 'application/json' }), { skipWhitelist: true });
        fileId = meta.id;
      }
      dirty = false;
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      Notify.toast('Presentation saved', esc(meta.name), 'save');
    });
    body.querySelector('[data-a=pptx]').addEventListener('click', async () => {
      const blob = await SlideIO.exportPptx(slides);
      await saveViaPicker(blob, (meta ? meta.name.replace(/\.[^.]+$/, '') : 'Presentation') + '.pptx', { accept: { '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }, description: 'PowerPoint presentation' });
      Notify.toast('Exported', 'PPTX file exported and downloadable.', 'download');
    });
    if (args.fileId) FS.get(args.fileId).then(f => f && loadFrom(f));
    renderStage();
    win.onClose = () => document.removeEventListener('keydown', pkey);
  },
});
