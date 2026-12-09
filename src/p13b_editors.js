/* ==================================================================
   CloudDesk — Document Editor (DOCX-compatible), Spreadsheet (XLSX/CSV
   + formulas), Presentation editor (PPTX import/export)
   Native formats .cddoc / .cdsheet / .cdslides keep full fidelity;
   Office exports use the built-in OOXML generator.
   ================================================================== */

/* ---------------- Document Editor ---------------- */
Apps.register({
  id: 'doc', name: 'Word · Documents', icon: 'book', color: 'linear-gradient(135deg,#60a5fa,#1d4ed8)',
  cat: 'Productivity', desc: 'Word-style rich text editor: tables, images, find & replace, DOCX round-trip, print/PDF.', w: 880, h: 620, core: true,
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
          <select data-a="spacing" title="Line spacing" style="padding:5px 6px;border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12px">
            <option value="">Spacing</option><option value="1">1.0</option><option value="1.15">1.15</option><option value="1.5">1.5</option><option value="2">2.0</option>
          </select>
          <button class="btn sm" data-a="find">Find</button>
          <button class="btn sm" data-a="print">${ic('external', 13)} Print / PDF</button>
          <span style="flex:1"></span>
          <span class="badge" data-a="wc">0 words</span>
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
    /* live word count */
    const wcEl = body.querySelector('[data-a=wc]');
    function updateWordCount() {
      const text = (page.innerText || '').replace(/\s+/g, ' ').trim();
      const words = text ? text.split(' ').length : 0;
      wcEl.textContent = `${words} word${words === 1 ? '' : 's'} · ${text.length} chars`;
    }
    page.addEventListener('input', updateWordCount);
    updateWordCount();
    /* line spacing on the current block (or the whole page) */
    function blockOf(node) { while (node && node !== page) { if (['P','H1','H2','H3','H4','LI','BLOCKQUOTE','PRE','DIV','TD'].includes(node.tagName)) return node; node = node.parentNode; } return null; }
    const spSel = body.querySelector('[data-a=spacing]');
    spSel.addEventListener('change', () => {
      const v = spSel.value; spSel.value = '';
      if (!v) return;
      const sel2 = window.getSelection();
      const blocks = (sel2 && sel2.anchorNode && page.contains(sel2.anchorNode)) ? [blockOf(sel2.anchorNode)].filter(Boolean)
        : [...page.children];
      blocks.forEach(b => { b.style.lineHeight = v; });
      dirty = true;
      Notify.toast('Line spacing', blocks.length === 1 ? 'Applied to the current paragraph.' : 'Applied to all paragraphs.', 'check');
    });
    /* find & replace across text nodes */
    body.querySelector('[data-a=find]').addEventListener('click', () => {
      Modal.open({
        title: 'Find & Replace', wide: true, body: `
          <input class="input" id="fr-find" placeholder="Find…" style="margin-bottom:8px">
          <input class="input" id="fr-repl" placeholder="Replace with (optional)" style="margin-bottom:8px">
          <label style="font-size:12.5px;display:flex;gap:8px;align-items:center"><input type="checkbox" id="fr-case"> Match case</label>`,
        buttons: [
          { label: 'Cancel' },
          { label: 'Replace All', primary: true, onClick: close => {
              const needle = document.querySelector('#fr-find').value;
              const repl = document.querySelector('#fr-repl').value;
              if (!needle) return;
              const cs = document.querySelector('#fr-case').checked;
              const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
              const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
              let n = 0;
              const hay = t => cs ? t.indexOf(needle) : t.toLowerCase().indexOf(needle.toLowerCase());
              // forward-only scan so a replacement that contains the search
              // term can never re-match itself (Word behaves the same)
              for (const node of nodes) {
                const t = node.nodeValue;
                let pos = 0, out = '', idx;
                for (;;) {
                  idx = hay(t.slice(pos));
                  if (idx === -1) break;
                  const realIdx = pos + idx;
                  out += t.slice(pos, realIdx) + repl;
                  pos = realIdx + needle.length;
                  n++;
                }
                node.nodeValue = out + t.slice(pos);
              }
              close(); dirty = true; updateWordCount();
              Notify.toast('Find & Replace', `${n} replacement${n === 1 ? '' : 's'} made.`, 'check');
            } },
        ],
      });
    });
    /* print / export PDF via the browser's print engine */
    body.querySelector('[data-a=print]').addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
      document.body.appendChild(frame);
      frame.srcdoc = `<!DOCTYPE html><html><head><title>${esc(meta ? meta.name : 'Document')}</title><style>
        body{font-family:Georgia,'Times New Roman',serif;color:#000;margin:2.5cm;line-height:1.5}
        h1{font-size:24pt} h2{font-size:18pt} h3{font-size:14pt} table{border-collapse:collapse} td,th{border:1px solid #444;padding:5px 9px} img{max-width:100%}
        @page{margin:2.5cm}
      </style></head><body>${page.innerHTML}</body></html>`;
      frame.onload = () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } finally { setTimeout(() => frame.remove(), 4000); } };
      Notify.toast('Print', 'Choose "Save as PDF" in the print dialog to export a PDF.', 'download');
    });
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
  id: 'sheet', name: 'Excel · Spreadsheets', icon: 'table', color: 'linear-gradient(135deg,#4ade80,#16a34a)',
  cat: 'Productivity', desc: 'Excel-style engine: IF/SUMIF/COUNTIF, formats, borders, freeze, sort, charts, XLSX/CSV.', w: 940, h: 600, core: true,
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
          <button class="ibtn" data-a="sbd" title="Borders">▦</button>
          <select data-a="sfmt" title="Number format" style="padding:5px 6px;border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12px">
            <option value="">Format</option>
            <option value="num">1,234</option>
            <option value="num2">1,234.00</option>
            <option value="cur">$1,234.00</option>
            <option value="eur">€1,234.00</option>
            <option value="pct">12.3%</option>
            <option value="date">Date</option>
          </select>
          <button class="ibtn" data-a="freeze" title="Freeze header row & first column">❄</button>
          <button class="ibtn" data-a="sortasc" title="Sort rows by this column A→Z">A↓</button>
          <button class="ibtn" data-a="sortdesc" title="Sort rows by this column Z→A">Z↑</button>
          <button class="btn sm" data-a="chart">${ic('grid', 13)} Chart</button>
          <button class="ibtn" data-a="sclear" title="Clear style">⌫</button>
          <span style="flex:1"></span>
          <input class="input" data-a="fbar" placeholder="Value or =SUM(A1:A10)" style="width:min(320px,40%);padding:5px 10px;font-size:12.5px" spellcheck="false">
          <span class="badge" data-a="ref">A1</span>
        </div>
        <div class="sh-wrap"><table class="sh-table" data-a="tbl" tabindex="0"></table></div>
        <div data-a="charts" style="display:none;flex-wrap:wrap;gap:10px;padding:10px;border-top:1px solid var(--stroke);max-height:220px;overflow:auto"></div>
        <div class="statusbar"><span data-a="s1"></span><span>Formulas: =SUM(A1:A9) · AVERAGE · MIN · MAX · COUNT · IF · SUMIF · COUNTIF · + − * / ^ ( )</span></div>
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
        if (src[i] === '"') { i++; let s2 = i; while (i < src.length && src[i] !== '"') i++; const str = src.slice(s2, i); if (src[i] === '"') i++; return str; }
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
            const matchCrit = (v, crit) => {
              const cs = String(crit);
              const m = cs.match(/^(>=|<=|<>|=|>|<)(.*)$/);
              if (m) {
                const rhs = numOrNull(m[2]); const vn = numOrNull(v);
                switch (m[1]) {
                  case '>=': return rhs != null && vn != null && vn >= rhs;
                  case '<=': return rhs != null && vn != null && vn <= rhs;
                  case '<>': return !(String(v ?? '') === m[2] || (rhs != null && vn === rhs));
                  case '>': return rhs != null && vn != null && vn > rhs;
                  case '<': return rhs != null && vn != null && vn < rhs;
                  case '=': return String(v ?? '').toLowerCase() === String(m[2]).toLowerCase() || (rhs != null && vn === rhs);
                }
              }
              const cn = numOrNull(cs);
              if (cn != null) return numOrNull(v) === cn;
              return String(v ?? '').toLowerCase() === cs.toLowerCase();
            };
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
              IF: () => (args[0] ? args[1] : (args[2] !== undefined ? args[2] : '')),
              IFERROR: () => args[0] === '#ERROR!' || args[0] === null || args[0] === undefined || args[0] === '' ? (args[1] ?? '') : args[0],
              SUMIF: () => {
                const rng = Array.isArray(args[0]) ? args[0] : [args[0]];
                const sum = Array.isArray(args[2]) ? args[2] : rng;
                let t = 0;
                rng.forEach((v, ix) => { if (matchCrit(v, args[1])) { const sv = numOrNull(sum[ix]); if (sv != null) t += sv; } });
                return t;
              },
              COUNTIF: () => {
                const rng = Array.isArray(args[0]) ? args[0] : [args[0]];
                return rng.filter(v => matchCrit(v, args[1])).length;
              },
              AVERAGEIF: () => {
                const rng = Array.isArray(args[0]) ? args[0] : [args[0]];
                const sum = Array.isArray(args[2]) ? args[2] : rng;
                let t = 0, n = 0;
                rng.forEach((v, ix) => { if (matchCrit(v, args[1])) { const sv = numOrNull(sum[ix]); if (sv != null) { t += sv; n++; } } });
                return n ? t / n : 0;
              },
            };
            if (!fns[name]) throw new Error('#NAME?');
            return fns[name]();
          }
          if (/^[A-Z]+\d+$/.test(name)) return refVal(name);
          if (name === 'TRUE') return true;
          if (name === 'FALSE') return false;
          throw new Error('#NAME?');
        }
        throw new Error('#ERROR!');
      }
      function unary() { ws(); if (src[i] === '-') { i++; return -unary(); } if (src[i] === '+') { i++; return unary(); } return power(); }
      function power() { const v = atom(); ws(); if (src[i] === '^') { i++; return Math.pow(v, unary()); } return v; }
      function term() { let v = unary(); for (;;) { ws(); const c = src[i]; if (c === '*') { i++; v *= unary(); } else if (c === '/') { i++; v /= unary(); } else break; } return v; }
      function cmp() {
        let v = term();
        for (;;) {
          ws();
          let op = null;
          if (src.startsWith('>=', i)) op = '>='; else if (src.startsWith('<=', i)) op = '<=';
          else if (src.startsWith('<>', i)) op = '<>'; else if (src[i] === '>') op = '>';
          else if (src[i] === '<') op = '<'; else if (src[i] === '=') op = '=';
          if (!op) break;
          i += op.length;
          const r2 = term();
          const an = numOrNull(v), bn = numOrNull(r2);
          switch (op) {
            case '>=': v = an != null && bn != null ? an >= bn : String(v) >= String(r2); break;
            case '<=': v = an != null && bn != null ? an <= bn : String(v) <= String(r2); break;
            case '<>': v = !(an != null && bn != null ? an === bn : String(v) === String(r2)); break;
            case '>': v = an != null && bn != null ? an > bn : String(v) > String(r2); break;
            case '<': v = an != null && bn != null ? an < bn : String(v) < String(r2); break;
            case '=': v = an != null && bn != null ? an === bn : String(v).toLowerCase() === String(r2).toLowerCase(); break;
          }
        }
        return v;
      }
      function expr() { return cmp(); }
      const v = expr(); ws();
      if (i < src.length) throw new Error('#ERROR!');
      return v;
    }
    function computed(ref) {
      memo.clear(); visiting.clear();
      return refVal(ref);
    }
    function fmtNumber(v, fmt) {
      if (typeof v !== 'number' || !isFinite(v)) return String(v ?? '');
      switch (fmt) {
        case 'num': return v.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 });
        case 'num2': return v.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        case 'cur': return v.toLocaleString(undefined, { style: 'currency', currency: 'USD' });
        case 'eur': return v.toLocaleString(undefined, { style: 'currency', currency: 'EUR' });
        case 'pct': return (v * 100).toLocaleString(undefined, { maximumFractionDigits: 1 }) + '%';
        case 'date': return new Date(Math.round((v - 25569) * 86400 * 1000)).toLocaleDateString();
        default: return String(Math.round(v * 1e8) / 1e8);
      }
    }
    function display(ref) {
      const v = computed(ref);
      if (v === '' || v === undefined || v === null) return '';
      const cell = cells[ref];
      if (typeof v === 'number') return fmtNumber(v, cell && cell.st && cell.st.fmt);
      if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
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
      if (st.bd) s += 'box-shadow:inset 0 0 0 1.2px #47617a;';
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
    body.querySelector('[data-a=sbd]').addEventListener('click', () => styleSelected(st => { st.bd = st.bd ? undefined : 1; if (!st.bd) delete st.bd; }));
    const fmtSel = body.querySelector('[data-a=sfmt]');
    fmtSel.addEventListener('change', () => { const v = fmtSel.value; fmtSel.value = ''; if (v) styleSelected(st => { if (v === 'gen') delete st.fmt; else st.fmt = v; }); });
    /* freeze panes: sticky header row + first column (Excel-style) */
    let freeze = false;
    function applyFreeze() { tbl.classList.toggle('freeze', freeze); body.querySelector('[data-a=freeze]').classList.toggle('on', freeze); }
    body.querySelector('[data-a=freeze]').addEventListener('click', () => { freeze = !freeze; applyFreeze(); dirty = true; });
    /* sort rows 2..N by the selected column (values move with their rows) */
    function sortByCol(dir) {
      const order = [];
      for (let r = 2; r <= ROWS; r++) order.push({ r, key: valueOf(colLetter(sel.c) + r) });
      const val = v => (typeof v === 'number' ? v : String(v ?? '').toLowerCase());
      order.sort((a, b) => {
        const av = val(a.key), bv = val(b.key);
        const an = typeof av === 'number', bn = typeof bv === 'number';
        let c = an && bn ? av - bv : an ? -1 : bn ? 1 : String(av).localeCompare(String(bv));
        return dir === 'asc' ? c : -c;
      });
      const snapshot = order.map(o => { const m = {}; for (let c = 0; c < COLS; c++) { const cell = cells[colLetter(c) + o.r]; if (cell) m[c] = cell; } return m; });
      for (let i = 0; i < order.length; i++) {
        const rNew = i + 2;
        for (let c = 0; c < COLS; c++) {
          const ref = colLetter(c) + rNew;
          if (snapshot[i][c]) cells[ref] = snapshot[i][c]; else delete cells[ref];
        }
      }
      dirty = true; render(); Notify.toast('Sorted', `Rows sorted by column ${colLetter(sel.c)} (${dir === 'asc' ? 'A→Z' : 'Z→A'}). Formula references stay fixed, like Excel.`, 'sort');
    }
    body.querySelector('[data-a=sortasc]').addEventListener('click', () => sortByCol('asc'));
    body.querySelector('[data-a=sortdesc]').addEventListener('click', () => sortByCol('desc'));
    /* charts: bar / line / pie rendered as SVG from a range */
    let charts = [];
    function chartData(rangeStr) {
      const refs = rangeRefs(rangeStr.split(':')[0].toUpperCase(), rangeStr.includes(':') ? rangeStr.split(':')[1].toUpperCase() : rangeStr.split(':')[0].toUpperCase());
      const labels = [], values = [];
      const m1 = rangeStr.split(':')[0].match(/^[A-Z]+/)[0], m2 = (rangeStr.split(':')[1] || rangeStr.split(':')[0]).match(/^[A-Z]+/)[0];
      const r1 = parseInt(rangeStr.split(':')[0].match(/\d+/)[0]), r2 = parseInt((rangeStr.split(':')[1] || rangeStr.split(':')[0]).match(/\d+/)[0]);
      for (let r = r1; r <= r2; r++) {
        const lv = computed(m1 + r), vv = computed(m2 + r);
        const nv = numOrNull(vv);
        if (nv != null) { labels.push(m1 !== m2 ? String(lv ?? '') : String(r)); values.push(nv); }
      }
      return { labels, values };
    }
    function chartSvg(ch, w, h) {
      const { labels, values } = chartData(ch.range);
      if (!values.length) return `<div style="padding:20px;color:var(--text-2);font-size:12px">Range ${esc(ch.range)} has no numbers yet.</div>`;
      const max = Math.max(...values), min = Math.min(0, ...values);
      const cols = ['#2f6feb', '#16a34a', '#f59e0b', '#ef4444', '#8b5cf6', '#0ea5e9'];
      let svg = '';
      const pad = 28, cw = w - pad * 2, chh = h - pad * 2 - 18;
      if (ch.type === 'pie') {
        const total = values.reduce((a, b) => a + b, 0) || 1;
        let a0 = -Math.PI / 2; const cx = w / 2, cy = (h - 18) / 2, rr = Math.min(cw, chh) / 2;
        values.forEach((v, i) => {
          const a1 = a0 + (v / total) * Math.PI * 2;
          const large = a1 - a0 > Math.PI ? 1 : 0;
          const x1 = cx + rr * Math.cos(a0), y1 = cy + rr * Math.sin(a0), x2 = cx + rr * Math.cos(a1), y2 = cy + rr * Math.sin(a1);
          svg += `<path d="M${cx},${cy} L${x1.toFixed(1)},${y1.toFixed(1)} A${rr},${rr} 0 ${large} 1 ${x2.toFixed(1)},${y2.toFixed(1)} Z" fill="${cols[i % cols.length]}" opacity=".92"><title>${esc(labels[i] || i + 1)}: ${v}</title></path>`;
          a0 = a1;
        });
      } else if (ch.type === 'line') {
        const pts = values.map((v, i) => [pad + (i + 0.5) * cw / values.length, pad + chh - (v - min) / (max - min || 1) * chh]);
        svg += pts.map((p, i) => i ? `L${p[0].toFixed(1)},${p[1].toFixed(1)}` : `M${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
        svg = `<path d="${svg}" fill="none" stroke="#2f6feb" stroke-width="2.5"/>` + pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3.5" fill="#2f6feb"/>`).join('');
      } else {
        const bw = cw / values.length * 0.62;
        svg = values.map((v, i) => {
          const bh = (v - min) / (max - min || 1) * chh;
          const x = pad + (i + 0.5) * cw / values.length - bw / 2, y = pad + chh - bh;
          return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(bh, 1).toFixed(1)}" rx="3" fill="${cols[i % cols.length]}" opacity=".92"><title>${esc(labels[i] || i + 1)}: ${v}</title></rect>`;
        }).join('');
      }
      if (ch.type !== 'pie') svg += `<line x1="${pad}" y1="${pad + chh}" x2="${w - pad}" y2="${pad + chh}" stroke="var(--stroke)"/>`;
      if (values.length <= 12) svg += (ch.type === 'pie'
        ? values.map((v, i) => `<text x="${pad + i * ((w - pad * 2) / values.length)}" y="${h - 4}" font-size="10" fill="var(--text-2)" text-anchor="middle">${esc((labels[i] || '').slice(0, 8))}</text>`).join('')
        : values.map((v, i) => `<text x="${(pad + (i + 0.5) * cw / values.length).toFixed(1)}" y="${h - 4}" font-size="10" fill="var(--text-2)" text-anchor="middle">${esc((labels[i] || '').slice(0, 8))}</text>`).join(''));
      return svg;
    }
    function renderCharts() {
      const host = body.querySelector('[data-a=charts]');
      if (!charts.length) { host.innerHTML = ''; host.style.display = 'none'; return; }
      host.style.display = 'flex';
      host.innerHTML = charts.map(ch => `
        <div class="chart-card" data-ch="${ch.id}">
          <div class="chart-hd"><b>${esc(ch.title || 'Chart')}</b><span style="flex:1"></span>
            <button class="ibtn" data-chpng="${ch.id}" title="Download PNG">${ic('download', 12)}</button>
            <button class="ibtn" data-chdel="${ch.id}" title="Remove chart">${ic('x', 12)}</button></div>
          <svg data-chsvg="${ch.id}" width="100%" height="170" viewBox="0 0 340 170" preserveAspectRatio="none">${chartSvg(ch, 340, 170)}</svg>
          <div style="font-size:10.5px;color:var(--text-2)">${esc(ch.range)} · ${ch.type}</div>
        </div>`).join('');
      host.querySelectorAll('[data-chdel]').forEach(b => b.addEventListener('click', () => { charts = charts.filter(c => c.id !== b.dataset.chdel); dirty = true; renderCharts(); }));
      host.querySelectorAll('[data-chpng]').forEach(b => b.addEventListener('click', () => {
        const ch = charts.find(c => c.id === b.dataset.chpng);
        const svg = host.querySelector(`[data-chsvg="${ch.id}"]`);
        const img = new Image();
        img.onload = () => { const cv = document.createElement('canvas'); cv.width = 680; cv.height = 340; cv.getContext('2d').drawImage(img, 0, 0, 680, 340); cv.toBlob(bl => downloadBlob(bl, (ch.title || 'chart') + '.png')); };
        img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(svg));
      }));
    }
    body.querySelector('[data-a=chart]').addEventListener('click', async () => {
      const range = await Modal.prompt('Insert chart', 'Data range (label column : value column), e.g. A1:B5:', 'A1:B5');
      if (!range) return;
      const type = await Modal.prompt('Chart type', 'bar, line or pie:', 'bar');
      if (!type || !['bar', 'line', 'pie'].includes(type.trim().toLowerCase())) { Notify.toast('Chart', 'Type must be bar, line or pie.', 'alert'); return; }
      charts.push({ id: 'c' + uid(), type: type.trim().toLowerCase(), range: range.trim().toUpperCase(), title: 'Chart ' + (charts.length + 1) });
      dirty = true; renderCharts();
    });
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
      } else if (f.ext === 'cdsheet') { const j = JSON.parse(await f.data.text()); cells = j.cells || {}; charts = j.charts || []; freeze = !!j.freeze; applyFreeze(); renderCharts(); }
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
        meta = await FS.saveText(meta.parentId, fileId, meta.name, JSON.stringify({ cells, charts, freeze }), 'application/json');
      } else {
        const name = await Modal.prompt('Save workbook', 'Name (saved to Documents as .cdsheet):', 'Workbook.cdsheet');
        if (!name) return;
        meta = await FS.addFile(roots.Documents, name.endsWith('.cdsheet') ? name : name + '.cdsheet', new Blob([JSON.stringify({ cells, charts, freeze })], { type: 'application/json' }), { skipWhitelist: true });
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
  id: 'slides', name: 'PowerPoint · Slides', icon: 'presentation', color: 'linear-gradient(135deg,#fb923c,#c2410c)',
  cat: 'Productivity', desc: 'PowerPoint-style slides: transitions, notes, themes, present mode, PPTX round-trip.', w: 940, h: 620, core: true,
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
          <button class="btn sm" data-a="dupslide">${ic('copy', 13)} Duplicate</button>
          <button class="btn sm" data-a="notes">${ic('file-text', 13)} Notes</button>
          <select data-a="theme" title="Theme" style="padding:5px 8px;border-radius:8px;border:1px solid var(--stroke);background:var(--hover);font-size:12.5px">
            <option value="">Theme…</option>
            <option value="light">Clean Light</option>
            <option value="dark">Midnight</option>
            <option value="ocean">Ocean</option>
            <option value="forest">Forest</option>
            <option value="sunset">Sunset</option>
          </select>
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
      <div id="present-ov"><div class="pslide" data-a="pslide"></div><div class="hint">← → navigate · N notes · Esc exit</div></div>`;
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
      const np = body.querySelector('.pr-notes');
      if (np && np.style.display !== 'none') { np.querySelector('[data-a=notestext]').value = sl.notes || ''; np.querySelector('div').textContent = `Speaker notes (slide ${cur + 1})`; }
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
    /* speaker notes panel */
    const notesPanel = document.createElement('div');
    notesPanel.className = 'pr-notes';
    notesPanel.style.cssText = 'display:none;padding:8px 12px;border-top:1px solid var(--stroke);flex:none';
    notesPanel.innerHTML = `<div style="font-size:11.5px;color:var(--text-2);margin-bottom:4px">Speaker notes (slide ${1})</div><textarea class="input" data-a="notestext" rows="3" placeholder="Notes for the presenter — press N in present mode to see them"></textarea>`;
    (body.querySelector('.app') || body).appendChild(notesPanel);
    body.querySelector('[data-a=notes]').addEventListener('click', () => {
      const show = notesPanel.style.display === 'none';
      notesPanel.style.display = show ? 'block' : 'none';
      if (show) { notesPanel.querySelector('[data-a=notestext]').value = slides[cur].notes || ''; notesPanel.querySelector('div').textContent = `Speaker notes (slide ${cur + 1})`; }
    });
    notesPanel.querySelector('[data-a=notestext]').addEventListener('input', e => { slides[cur].notes = e.target.value; dirty = true; });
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
    body.querySelector('[data-a=dupslide]').addEventListener('click', () => {
      const copy = JSON.parse(JSON.stringify(slides[cur]));
      copy.boxes.forEach(b => { b.id = 'b' + (++boxSeq); });
      slides.splice(cur + 1, 0, copy);
      cur = cur + 1; dirty = true; renderStage();
      Notify.toast('Slide duplicated', `Slide ${cur + 1} created.`, 'copy');
    });
    const THEMES = {
      light: { bg: '#ffffff', title: '#1b2733', body: '#5b6b7e' },
      dark: { bg: '#0f1724', title: '#ffffff', body: '#9fb0c3' },
      ocean: { bg: '#0d3b66', title: '#ffffff', body: '#bee9ff' },
      forest: { bg: '#14532d', title: '#fefce8', body: '#bbf7d0' },
      sunset: { bg: '#431407', title: '#fed7aa', body: '#fdba74' },
    };
    const themeSel = body.querySelector('[data-a=theme]');
    themeSel.addEventListener('change', () => {
      const t = THEMES[themeSel.value];
      themeSel.value = '';
      if (!t) return;
      slides[cur].bg = t.bg;
      slides[cur].boxes.forEach((b, i) => { if (b.type === 'text') b.color = i === 0 ? t.title : t.body; });
      dirty = true; renderStage();
      Notify.toast('Theme applied', `"${themeSel.options.find ? '' : ''}" theme applied to slide ${cur + 1}.`, 'palette');
    });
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
      if (notesShown) notesOv.textContent = sl.notes || '(no notes on this slide)';
    }
    body.querySelector('[data-a=play]').addEventListener('click', () => { cur = cur; renderPresent(); pov.classList.add('show'); });
    pov.addEventListener('click', e => {
      if (e.target === pov) { pov.classList.remove('show'); return; }
      cur = (cur + 1) % slides.length; renderPresent();
    });
    let notesShown = false;
    const notesOv = document.createElement('div');
    notesOv.style.cssText = 'position:absolute;left:16px;bottom:40px;max-width:46%;background:rgba(8,14,26,.82);color:#fff;border-radius:10px;padding:10px 14px;font-size:13.5px;line-height:1.5;display:none;pointer-events:none';
    pov.appendChild(notesOv);
    const pkey = e => {
      if (!pov.classList.contains('show')) return;
      if (e.key === 'ArrowRight' || e.key === ' ') { cur = (cur + 1) % slides.length; renderPresent(); e.preventDefault(); }
      else if (e.key === 'ArrowLeft') { cur = (cur - 1 + slides.length) % slides.length; renderPresent(); e.preventDefault(); }
      else if (e.key === 'n' || e.key === 'N') {
        notesShown = !notesShown;
        notesOv.style.display = notesShown ? 'block' : 'none';
        notesOv.textContent = slides[cur].notes || '(no notes on this slide)';
      }
      else if (e.key === 'Escape') { pov.classList.remove('show'); notesShown = false; notesOv.style.display = 'none'; }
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
