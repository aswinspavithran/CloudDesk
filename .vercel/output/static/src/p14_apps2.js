/* ==================================================================
   CloudDesk — Code editor, Browser, PDF tools, Terminal, System Monitor
   ================================================================== */

/* tiny syntax highlighter (token-scanner, no eval) */
function highlightCode(src, lang) {
  const RULES = {
    js: [
      [/\/\/[^\n]*|\/\*[\s\S]*?\*\//y, 'com'],
      [/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/y, 'str'],
      [/\b(const|let|var|function|return|if|else|for|while|class|new|this|typeof|import|export|from|default|async|await|try|catch|finally|throw|switch|case|break|continue|null|undefined|true|false|of|in|do|extends|super)\b/y, 'key'],
      [/\b\d+(?:\.\d+)?\b/y, 'num'],
      [/[A-Za-z_$][\w$]*(?=\s*\()/y, 'fn'],
    ],
    css: [
      [/\/\*[\s\S]*?\*\//y, 'com'],
      [/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/y, 'str'],
      [/[.#]?[A-Za-z_-][\w-]*(?=\s*\{)/y, 'fn'],
      [/[-a-z]+\s*(?=:)/y, 'key'],
      [/#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|s|ms|deg)?\b/y, 'num'],
    ],
    html: [
      [/<!--[\s\S]*?-->/y, 'com'],
      [/<\/?[a-zA-Z][\w-]*/y, 'tag'],
      [/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/y, 'str'],
      [/[a-zA-Z-]+(?==)/y, 'attr'],
    ],
    json: [
      [/"(?:[^"\\]|\\.)*"(?=\s*:)/y, 'key'],
      [/"(?:[^"\\]|\\.)*"/y, 'str'],
      [/\b\d+(?:\.\d+)?(?:e[+-]?\d+)?\b/yi, 'num'],
      [/\b(true|false|null)\b/y, 'key'],
    ],
  };
  const rules = RULES[lang] || RULES.js;
  let out = '', i = 0;
  while (i < src.length) {
    let matched = false;
    for (const [re, cls] of rules) {
      re.lastIndex = i;
      const m = re.exec(src);
      if (m && m.index === i) {
        out += `<span class="tk-${cls}">${esc(m[0])}</span>`;
        i += m[0].length; matched = true; break;
      }
    }
    if (!matched) { out += esc(src[i]); i++; }
  }
  return out;
}

/* ---------------- Code editor ---------------- */
Apps.register({
  id: 'code', name: 'Code Editor', icon: 'code', color: 'linear-gradient(135deg,#38bdf8,#0284c7)',
  cat: 'Developer', desc: 'HTML/CSS/JS editor with syntax highlighting and live preview.', w: 900, h: 580, core: true,
  factory(body, win, args) {
    let file = null, lang = 'html', previewOn = true;
    body.innerHTML = `
      <div class="app">
        <div class="app-bar">
          <button class="btn sm" data-a="open">${ic('folder', 13)} Open</button>
          <button class="btn sm primary" data-a="save">${ic('save', 13)} Save</button>
          <select data-a="lang" style="padding:5px 8px;border-radius:7px;background:var(--hover);font-size:12.5px">
            <option value="html">HTML</option><option value="css">CSS</option><option value="js">JavaScript</option><option value="json">JSON</option>
          </select>
          <span style="flex:1"></span>
          <span class="badge" data-a="pos">Ln 1, Col 1</span>
          <button class="ibtn on" data-a="pv" title="Live preview">${ic('eye', 14)}</button>
          <button class="btn sm" data-a="run">${ic('zap', 13)} Run</button>
        </div>
        <div class="ce-wrap">
          <div class="ce-editor">
            <div class="ce-gutter" data-a="gut"></div>
            <pre data-a="hl" aria-hidden="true"></pre>
            <textarea data-a="ta" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea>
          </div>
          <div class="ce-prev" data-a="prevwrap">
            <div class="bar">Live preview — runs your HTML in a sandboxed frame (no network access to this app)</div>
            <iframe sandbox="allow-scripts" data-a="pv" title="preview"></iframe>
          </div>
        </div>
        <div class="statusbar"><span data-a="s1"></span><span>Ctrl+S saves · Tab indents</span></div>
      </div>`;
    const ta = body.querySelector('[data-a=ta]'), hlEl = body.querySelector('[data-a=hl]'), gut = body.querySelector('[data-a=gut]');
    const pv = body.querySelector('[data-a=pv]');
    function renderHl() {
      hlEl.innerHTML = highlightCode(ta.value, lang) + '\n';
      const lines = ta.value.split('\n').length;
      gut.innerHTML = Array.from({ length: lines }, (_, i) => `<div>${i + 1}</div>`).join('');
      const before = ta.value.slice(0, ta.selectionStart);
      body.querySelector('[data-a=pos]').textContent = `Ln ${before.split('\n').length}, Col ${before.length - before.lastIndexOf('\n')}`;
      body.querySelector('[data-a=s1]').textContent = `${ta.value.length} chars`;
    }
    ta.addEventListener('input', renderHl);
    ta.addEventListener('scroll', () => { hlEl.scrollTop = ta.scrollTop; hlEl.scrollLeft = ta.scrollLeft; gut.scrollTop = ta.scrollTop; });
    ta.addEventListener('keyup', renderHl);
    ta.addEventListener('click', renderHl);
    ta.addEventListener('keydown', e => {
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = ta.selectionStart, en = ta.selectionEnd;
        ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(en);
        ta.selectionStart = ta.selectionEnd = s + 2;
        renderHl();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); }
    });
    function run() {
      if (lang === 'html') pv.srcdoc = ta.value;
      else if (lang === 'css') pv.srcdoc = `<!DOCTYPE html><html><head><style>${ta.value}</style></head><body><h1>Heading</h1><p>Paragraph text sample.</p><button>Button</button><a href="#">Link</a></body></html>`;
      else if (lang === 'js') pv.srcdoc = `<!DOCTYPE html><html><body><pre id="out" style="font:13px monospace;white-space:pre-wrap;padding:10px"></pre><script>
const _log = console.log.bind(console);
console.log = (...a) => { const o = document.getElementById('out'); o.textContent += a.map(x => { try { return typeof x === 'object' ? JSON.stringify(x, null, 2) : String(x); } catch (e) { return String(x); } }).join(' ') + "\\n"; _log(...a); };
<\/script><script>
try{
${ta.value.replace(/<\/script/gi, '<\\/script')}
}catch(e){document.getElementById('out').textContent += 'Error: ' + e.message}
<\/script></body></html>`;
      else pv.srcdoc = `<!DOCTYPE html><html><body><pre style="font:13px monospace;padding:10px">${esc(JSON.stringify(JSON.parse(ta.value), null, 2))}</pre></body></html>`;
    }
    body.querySelector('[data-a=run]').addEventListener('click', run);
    body.querySelector('[data-a=pv]').addEventListener('click', e => {
      previewOn = !previewOn;
      body.querySelector('[data-a=prevwrap]').style.display = previewOn ? '' : 'none';
      e.currentTarget.classList.toggle('on', previewOn);
    });
    body.querySelector('[data-a=lang]').addEventListener('change', e => { lang = e.target.value; renderHl(); run(); });
    async function save() {
      const roots = await FS.ensureRoots();
      if (file) {
        await FS.saveText(file.parentId, file.id, file.name, ta.value);
        Notify.toast('Saved', esc(file.name), 'save');
      } else {
        const name = await Modal.prompt('Save file', 'File name (saved to Documents):', 'index.html');
        if (!name) return;
        file = await FS.saveText(roots.Documents, null, name, ta.value);
        WinMan.setTitle(win, file.name + ' — Code Editor');
        Notify.toast('Saved', esc(file.name), 'save');
      }
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
    }
    body.querySelector('[data-a=save]').addEventListener('click', save);
    body.querySelector('[data-a=open]').addEventListener('click', async () => {
      const f = await pickFile('Open code file', f => ['code', 'text'].includes(kindOfExt(f.ext)));
      if (!f) return;
      file = f; ta.value = await f.data.text();
      lang = ['html', 'css', 'js', 'json'].includes(f.ext) ? f.ext : 'json';
      if (!['html', 'css', 'js', 'json'].includes(f.ext)) lang = 'js';
      body.querySelector('[data-a=lang]').value = lang;
      WinMan.setTitle(win, f.name + ' — Code Editor');
      renderHl(); run();
    });
    ta.value = '<!DOCTYPE html>\n<html>\n<head>\n  <style>\n    body { font-family: sans-serif; background: #eef3fa; color: #1b2733; padding: 32px; }\n    h1 { color: #2f6feb; }\n  </style>\n</head>\n<body>\n  <h1>Hello from CloudDesk</h1>\n  <p>Edit this HTML and press Run.</p>\n  <script>\n    console.log("Ready!");\n  <\/script>\n</body>\n</html>';
    renderHl(); run();
  },
});

/* ---------------- CloudDesk Browser ---------------- */
Apps.register({
  id: 'browser', name: 'CloudDesk Browser', icon: 'globe', color: 'linear-gradient(135deg,#2563eb,#1e40af)',
  cat: 'Internet', desc: 'Tabbed web browsing with bookmarks. Some sites block embedding and offer an external-open fallback.', w: 980, h: 620, core: true,
  factory(body, win, args) {
    let tabs = [], active = 0, seq = 0;
    body.innerHTML = `
      <div class="app" style="background:var(--win-bg)">
        <div class="br-tabs" data-a="tabs"></div>
        <div class="br-url">
          <button class="ibtn" data-a="back" title="Back">${ic('arrow-left', 15)}</button>
          <button class="ibtn" data-a="fwd" title="Forward">${ic('arrow-right', 15)}</button>
          <button class="ibtn" data-a="reload" title="Reload">${ic('refresh', 14)}</button>
          <input class="input" data-a="url" placeholder="Search or enter address" spellcheck="false">
          <button class="ibtn" data-a="home" title="Start page">${ic('home', 14)}</button>
          <button class="ibtn" data-a="bm" title="Bookmark this page">${ic('star', 14)}</button>
          <button class="ibtn" data-a="ext" title="Open in your real browser tab">${ic('external', 14)}</button>
        </div>
        <div class="br-view" data-a="view"></div>
      </div>`;
    const tabsEl = body.querySelector('[data-a=tabs]'), view = body.querySelector('[data-a=view]');
    const urlEl = body.querySelector('[data-a=url]');
    const START = 'clouddesk://start';
    function startHtml() {
      return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      body{margin:0;font-family:'Segoe UI',system-ui,sans-serif;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;background:linear-gradient(160deg,#0d2b58,#123a7c 55%,#0d2b58);color:#fff}
      .b{font-size:30px;font-weight:300;letter-spacing:.5px} .s{opacity:.7;font-size:13px}
      .l{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;max-width:560px;padding:0 16px}
      .l a{color:#fff;text-decoration:none;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);padding:8px 18px;border-radius:99px;font-size:13px}
      .l a:hover{background:rgba(255,255,255,.25)}
      .n{font-size:11.5px;opacity:.55;max-width:540px;text-align:center;line-height:1.6;padding:0 16px}
      </style></head><body>
      <div class="b">CloudDesk Browser</div>
      <div class="l">
        <a href="https://example.com">example.com</a>
        <a href="https://www.openstreetmap.org/export/embed.html?bbox=-0.35,51.42,0.1,51.6">OpenStreetMap</a>
        <a href="https://en.m.wikipedia.org/wiki/Main_Page">Wikipedia (mobile)</a>
      </div>
      <div class="n">Type words in the address bar to search (opens in a real tab — search engines refuse embedding), or a full URL to open inside CloudDesk. Sites that send X-Frame-Options can only be opened externally — CloudDesk tells you when.</div>
      </body></html>`;
    }
    function normalize(input) {
      input = input.trim();
      if (!input) return START;
      if (input === 'start' || input.startsWith('clouddesk://')) return START;
      if (/^https?:\/\//i.test(input)) return input;
      if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(input)) return 'https://' + input;
      // search query — engines never allow framing, so open a real tab directly
      return 'SEARCH:' + input;
    }
    function newTab(url = START) {
      tabs.push({ url, hist: [url], idx: 0, id: ++seq, loaded: false });
      active = tabs.length - 1;
      render();
    }
    function closeTab(i) {
      tabs.splice(i, 1);
      if (!tabs.length) { WinMan.close(win); return; }
      active = clamp(active, 0, tabs.length - 1);
      render();
    }
    function render() {
      tabsEl.innerHTML = tabs.map((t, i) => `<div class="br-tab ${i === active ? 'on' : ''}" data-i="${i}">
        ${ic('globe', 13)}<span class="tt">${esc(t.url === START ? 'Start page' : t.url.startsWith('SEARCH:') ? 'Search: ' + t.url.slice(7, 32) : t.url.replace(/^https?:\/\//, '').slice(0, 40))}</span><button class="xx" data-x="${i}">${ic('x', 10)}</button></div>`).join('')
        + `<button class="br-tab" data-new style="min-width:34px;justify-content:center">${ic('plus', 13)}</button>`;
      tabsEl.querySelectorAll('.br-tab[data-i]').forEach(tb => {
        tb.addEventListener('click', e => { if (e.target.closest('[data-x]')) return; active = +tb.dataset.i; render(); });
        tb.addEventListener('auxclick', e => { if (e.button === 1) closeTab(+tb.dataset.i); });
      });
      tabsEl.querySelectorAll('[data-x]').forEach(x => x.addEventListener('click', () => closeTab(+x.dataset.x)));
      tabsEl.querySelector('[data-new]').addEventListener('click', () => newTab());
      const t = tabs[active];
      urlEl.value = t.url === START ? '' : t.url;
      renderView();
    }
    function renderView() {
      const t = tabs[active];
      t.loaded = false;
      if (t.url === START) {
        view.innerHTML = `<iframe sandbox="allow-top-navigation-by-user-activation" srcdoc="${esc(startHtml())}" title="start"></iframe>`;
      } else if (t.url.startsWith('SEARCH:')) {
        const q = t.url.slice(7);
        view.innerHTML = `<div class="empty" style="width:100%">${ic('globe', 38)}<b>Search: ${esc(q)}</b>
          <p>Search engines (Google, Bing, DuckDuckGo) block embedding for security — CloudDesk opens the results in a real browser tab instead.</p>
          <div style="display:flex;gap:8px;margin-top:8px">
            <button class="btn primary" data-s="google">Search with Google</button>
            <button class="btn" data-s="ddg">DuckDuckGo</button>
            <button class="btn" data-s="bing">Bing</button>
          </div></div>`;
        view.querySelector('[data-s=google]').addEventListener('click', () => window.open('https://www.google.com/search?q=' + encodeURIComponent(q), '_blank'));
        view.querySelector('[data-s=ddg]').addEventListener('click', () => window.open('https://duckduckgo.com/?q=' + encodeURIComponent(q), '_blank'));
        view.querySelector('[data-s=bing]').addEventListener('click', () => window.open('https://www.bing.com/search?q=' + encodeURIComponent(q), '_blank'));
      } else {
        view.innerHTML = `<iframe sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox" src="${esc(t.url)}" title="page"></iframe>
          <div class="br-note" data-note>${ic('alert', 15)}<div style="flex:1" data-note-t>Page not loading? Many sites (search engines, social media) refuse to be embedded. Try the external-open button.</div><button class="btn sm" data-ext>${ic('external', 12)} Open externally</button><button class="btn sm" data-hide>Hide</button></div>`;
        view.querySelector('[data-ext]').addEventListener('click', () => window.open(t.url, '_blank'));
        view.querySelector('[data-hide]').addEventListener('click', () => view.querySelector('[data-note]').remove());
        const frame = view.querySelector('iframe');
        frame.addEventListener('load', () => { t.loaded = true; const n = view.querySelector('[data-note-t]'); if (n) n.textContent = 'Loaded. If this page looks wrong, the site may block embedding — use "Open externally".'; });
        setTimeout(() => {
          if (!t.loaded && tabs[active] === t) {
            const n = view.querySelector('[data-note-t]');
            if (n) n.innerHTML = `<b>${esc(t.url.replace(/^https?:\/\//, '').slice(0, 48))}</b> probably refuses embedding (X-Frame-Options). CloudDesk cannot bypass that security header — open it in a real tab.`;
            const nn = view.querySelector('[data-note]');
            if (nn) nn.style.background = 'rgba(220,38,38,.25)';
          }
        }, 4000);
      }
    }
    function nav(u) {
      const t = tabs[active];
      u = normalize(u);
      t.hist = t.hist.slice(0, t.idx + 1);
      t.hist.push(u); t.idx = t.hist.length - 1; t.url = u;
      render();
    }
    urlEl.addEventListener('keydown', e => { if (e.key === 'Enter') nav(urlEl.value); });
    body.querySelector('[data-a=back]').addEventListener('click', () => { const t = tabs[active]; if (t.idx > 0) { t.idx--; t.url = t.hist[t.idx]; render(); } });
    body.querySelector('[data-a=fwd]').addEventListener('click', () => { const t = tabs[active]; if (t.idx < t.hist.length - 1) { t.idx++; t.url = t.hist[t.idx]; render(); } });
    body.querySelector('[data-a=reload]').addEventListener('click', renderView);
    body.querySelector('[data-a=home]').addEventListener('click', () => nav('clouddesk://start'));
    body.querySelector('[data-a=ext]').addEventListener('click', () => { const t = tabs[active]; if (t.url !== START) window.open(t.url, '_blank'); });
    body.querySelector('[data-a=bm]').addEventListener('click', async () => {
      const t = tabs[active];
      if (t.url === START) return;
      const bms = await KV.get('bookmarks', []);
      if (bms.some(b => b.url === t.url)) { Notify.toast('Bookmarks', 'Already bookmarked.', 'star'); return; }
      bms.push({ url: t.url, ts: Date.now() });
      await KV.set('bookmarks', bms);
      Notify.toast('Bookmarked', esc(t.url), 'star');
      renderBmBar();
    });
    async function renderBmBar() {
      const bms = await KV.get('bookmarks', []);
      if (!bms.length) return;
      let bar = body.querySelector('.bm-bar');
      if (!bar) {
        bar = el('div', 'bm-bar');
        bar.style.cssText = 'display:flex;gap:4px;padding:4px 10px;border-bottom:1px solid var(--stroke);overflow-x:auto';
        body.querySelector('.br-url').after(bar);
      }
      bar.innerHTML = bms.map((b, i) => `<button class="btn sm" data-b="${i}" style="font-size:11.5px">${ic('star', 11)} ${esc(b.url.replace(/^https?:\/\//, '').slice(0, 30))}</button>`).join('');
      bar.querySelectorAll('[data-b]').forEach(btn => btn.addEventListener('click', () => nav(bms[+btn.dataset.b].url)));
    }
    renderBmBar();
    newTab(args.url || START);
    if (args.url) nav(args.url);
  },
});

/* ---------------- PDF tools ---------------- */
Apps.register({
  id: 'pdftools', name: 'PDF Tools', icon: 'pdf', color: 'linear-gradient(135deg,#f87171,#dc2626)',
  cat: 'Productivity', desc: 'View PDFs, convert text/images to PDF. Merge & split need the pdf-lib integration (pending).', w: 640, h: 540, core: true,
  factory(body, win, args) {
    body.innerHTML = `
      <div class="app">
        <div class="app-bar"><b style="font-size:13.5px">PDF Tools</b><span style="flex:1"></span><span class="badge">Viewer + converters</span></div>
        <div class="pdf-grid">
          <div class="pdf-card">${ic('eye', 22)}<b>View a PDF</b><p>Open any PDF from your storage. Viewing uses your browser's built-in PDF engine.</p><button class="btn primary" data-a="view">${ic('folder', 13)} Open PDF</button></div>
          <div class="pdf-card">${ic('file-text', 22)}<b>Text → PDF</b><p>Convert a .txt or .md file into a paginated A4 PDF document.</p><button class="btn primary" data-a="txt">${ic('zap', 13)} Convert</button></div>
          <div class="pdf-card">${ic('image', 22)}<b>Image → PDF</b><p>Convert an image (JPG, PNG, WEBP…) into a single-page PDF.</p><button class="btn primary" data-a="img">${ic('zap', 13)} Convert</button></div>
          <div class="pdf-card">${ic('copy', 22)}<b>Merge PDFs</b><p class="pending">Requires the pdf-lib library, which is not bundled in this offline build. Planned as part of the cloud backend integration (see README → Roadmap).</p><button class="btn" data-a="merge">Pending setup</button></div>
          <div class="pdf-card">${ic('crop', 22)}<b>Split / extract pages</b><p class="pending">Requires pdf-lib (not bundled in this offline build).</p><button class="btn" data-a="split">Pending setup</button></div>
          <div class="pdf-card">${ic('archive', 22)}<b>Compress PDF</b><p class="pending">Requires pdf-lib with stream re-encoding (not bundled here).</p><button class="btn" data-a="compress">Pending setup</button></div>
        </div>
        <div class="statusbar"><span>Safe handling: files never leave this device unless you download them.</span></div>
      </div>`;
    const pending = what => Modal.open({ title: 'Pending configuration', body: `<p><b>${what}</b> needs the <span class="mono">pdf-lib</span> JavaScript library, which is not bundled in this fully-offline build of CloudDesk.</p>
      <p style="margin-top:8px">The app deliberately avoids pretending the feature works. When you deploy the full stack (see README → Roadmap), bundle pdf-lib and wire these buttons to real implementations.</p>`,
      buttons: [{ label: 'OK', primary: true }] });
    body.querySelector('[data-a=merge]').addEventListener('click', () => pending('Merge PDFs'));
    body.querySelector('[data-a=split]').addEventListener('click', () => pending('Split PDF'));
    body.querySelector('[data-a=compress]').addEventListener('click', () => pending('Compress PDF'));
    body.querySelector('[data-a=view]').addEventListener('click', async () => {
      const f = await pickFile('Open PDF', f => f.ext === 'pdf');
      if (!f) return;
      await FS.touchRecent(f.id);
      const url = URL.createObjectURL(f.data);
      Modal.open({ title: f.name, wide: true, body: `<iframe src="${url}" style="width:100%;height:56vh;border:0;border-radius:8px;background:#fff" title="pdf"></iframe>`,
        buttons: [{ label: 'Close' }, { label: 'Download', primary: true, onClick: () => downloadFile(f) }] });
    });
    body.querySelector('[data-a=txt]').addEventListener('click', async () => {
      const f = await pickFile('Convert text to PDF', f => ['txt', 'md', 'log'].includes(f.ext));
      if (!f) return;
      const text = await f.data.text();
      const blob = MiniPDF.textToPdf(f.name, text);
      const roots = await FS.ensureRoots();
      const out = await FS.addFile(roots.Documents, f.name.replace(/\.[^.]+$/, '') + '.pdf', blob, { skipWhitelist: true });
      document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      Notify.toast('Converted', `${esc(out.name)} created in Documents.`, 'pdf');
    });
    body.querySelector('[data-a=img]').addEventListener('click', async () => {
      const f = await pickFile('Convert image to PDF', f => kindOfExt(f.ext) === 'image');
      if (!f) return;
      try {
        const blob = await MiniPDF.imageToPdf(f.data, f.mime);
        const roots = await FS.ensureRoots();
        const out = await FS.addFile(roots.Documents, f.name.replace(/\.[^.]+$/, '') + '.pdf', blob, { skipWhitelist: true });
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
        Notify.toast('Converted', `${esc(out.name)} created in Documents.`, 'pdf');
      } catch (e) { Modal.alert('Conversion failed', esc(e.message)); }
    });
    if (args.mode === 'view' && args.fileId) {
      FS.get(args.fileId).then(f => {
        if (!f) return;
        const url = URL.createObjectURL(f.data);
        body.querySelector('.pdf-grid').innerHTML = `<div style="grid-column:1/-1;height:100%"><iframe src="${url}" style="width:100%;height:100%;border:0" title="pdf"></iframe></div>`;
        WinMan.setTitle(win, f.name + ' — PDF Tools');
      });
    }
  },
});

/* ---------------- Terminal ---------------- */
Apps.register({
  id: 'terminal', name: 'Terminal', icon: 'terminal', color: 'linear-gradient(135deg,#334155,#0f172a)',
  cat: 'Developer', desc: 'Shell-like access to your CloudDesk files (ls, cat, mkdir, echo > …).', w: 660, h: 440, core: false, factoryDefault: true,
  factory(body, win) {
    body.innerHTML = `<div class="term" data-a="term">
      <div data-a="out"></div>
      <div class="cmd-row"><span class="ps1" data-a="ps1">guest&gt;</span><input data-a="in" spellcheck="false" autocomplete="off"></div>
    </div>`;
    const term = body.querySelector('[data-a=term]'), out = body.querySelector('[data-a=out]');
    const inp = body.querySelector('[data-a=in]'), ps1 = body.querySelector('[data-a=ps1]');
    let cwd = null; // null = root
    const w = (html, cls = '') => { const d = el('div', cls, html); out.appendChild(d); term.scrollTop = term.scrollHeight; return d; };
    async function pathStr() {
      if (!cwd) return '/';
      const p = await FS.pathOf(cwd);
      return '/' + p.map(x => x.name).join('/');
    }
    async function resolve(args, create = false) {
      if (!args.length) return cwd;
      const parts = args[0].split('/').filter(Boolean);
      let parent = cwd, name = null;
      if (args[0].startsWith('/')) parent = null;
      for (let i = 0; i < parts.length; i++) {
        const seg = parts[i];
        if (seg === '.') continue;
        if (seg === '..') { const f = parent && await FS.get(parent); parent = f ? f.parentId : null; continue; }
        const rows = await FS.list(parent || 'root');
        const found = rows.find(r => r.name.toLowerCase() === seg.toLowerCase());
        if (found) {
          if (i === parts.length - 1) return found.id;
          parent = found.id;
        } else if (i === parts.length - 1 && create) { name = seg; }
        else throw new Error(`no such file or directory: ${seg}`);
      }
      if (create && name) return { create: true, parent: parent || 'root', name };
      return parent;
    }
    const CMDS = {
      help: () => w(`Commands: help · pwd · ls [dir] · cd <dir> · cat <file> · mkdir <dir> · touch <file> · echo "text" &gt; file · echo "text" &gt;&gt; file · rm <file> · mv <src> <dst> · cp <src> <dst> · open <app> · du · date · whoami · uptime · neofetch · clear`),
      clear: () => { out.innerHTML = ''; },
      pwd: async () => w((await pathStr())),
      whoami: () => w(State.user.displayName + ' (' + State.user.username + ')'),
      date: () => w(new Date().toString()),
      uptime: () => w('CloudDesk session: ' + Math.round((Date.now() - State.bootTime) / 60000) + ' min'),
      du: async () => w(fmtBytes(await FS.usage()) + ' used of ' + fmtBytes(State.user.quotaBytes)),
      'ls': async (args) => {
        const target = await resolve(args);
        const rows = await FS.list(target === null ? 'root' : target);
        if (!rows.length) { w('<span class="dim">(empty)</span>'); return; }
        w(rows.map(r => r.kind === 'folder' ? `<span class="ok">${esc(r.name)}/</span>` : `${esc(r.name)} <span class="dim">${fmtBytes(r.size)}</span>`).join('<br>'));
      },
      'cd': async (args) => {
        if (!args.length) { cwd = null; ps1.textContent = (await pathStr()) + '>'; return; }
        const id = await resolve(args);
        if (!id || typeof id === 'string') { const f = await FS.get(id); if (f && f.kind !== 'folder') throw new Error('not a directory'); cwd = id; }
        ps1.textContent = (await pathStr()) + '>';
      },
      'cat': async (args) => {
        const id = await resolve(args);
        const f = await FS.get(id);
        if (!f || f.kind !== 'file') throw new Error('no such file');
        if (kindOfExt(f.ext) === 'image' || kindOfExt(f.ext) === 'video' || kindOfExt(f.ext) === 'audio') { w('<span class="dim">(binary file — open with the Photos or Media Player app)</span>'); return; }
        w(esc((await f.data.text()).slice(0, 20000)));
      },
      'mkdir': async (args) => {
        if (!args.length) throw new Error('usage: mkdir <name>');
        await FS.mkdir(cwd || 'root', args[0]);
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      },
      'touch': async (args) => {
        if (!args.length) throw new Error('usage: touch <file>');
        await FS.addFile(cwd || 'root', args[0], new Blob([''], { type: 'text/plain' }), { skipWhitelist: true });
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      },
      'echo': async (args) => {
        const joined = args.join(' ');
        const m = joined.match(/^(.*?)\s*(>>?)\s*(\S+)$/);
        if (!m) { w(esc(joined)); return; }
        const text = m[1].replace(/^["']|["']$/g, '');
        const target = await resolve([m[3]], true);
        if (typeof target === 'object' && target.create) {
          await FS.addFile(target.parent, target.name, new Blob([text], { type: 'text/plain' }), { skipWhitelist: true });
        } else {
          const f = await FS.get(target);
          const old = m[2] === '>>' && f.data ? await f.data.text() : '';
          await FS.saveText(f.parentId, f.id, f.name, old + text, 'text/plain');
        }
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      },
      'rm': async (args) => {
        const id = await resolve(args.filter(a => !a.startsWith('-')));
        const f = await FS.get(id);
        await FS.trash(f.id);
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
        w('<span class="dim">moved to Recycle Bin</span>');
      },
      'mv': async (args) => {
        const srcId = await resolve([args[0]]);
        const dst = await resolve([args[1]], true);
        if (typeof dst === 'object') await FS.move(srcId, dst.parent) && await FS.rename(srcId, dst.name);
        else await FS.move(srcId, dst);
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      },
      'cp': async (args) => {
        const srcId = await resolve([args[0]]);
        const dst = await resolve([args[1]], true);
        if (typeof dst === 'object') await FS.copy(srcId, dst.parent) && 0;
        else await FS.copy(srcId, dst);
        document.dispatchEvent(new CustomEvent('cd-fs-changed'));
      },
      'open': (args) => { if (!args.length) throw new Error('usage: open <app-id>'); Apps.open(args[0]); w('<span class="dim">launching ' + esc(args[0]) + '…</span>'); },
      'neofetch': async () => {
        const cores = navigator.hardwareConcurrency || 'n/a';
        const dm = navigator.deviceMemory ? navigator.deviceMemory + ' GB (browser-reported)' : 'not exposed by browser';
        w(`<pre style="margin:0;line-height:1.5">      ☁☁☁       <span class="ok">CloudDesk</span> Terminal
     ☁☁☁☁☁      -------------------
    ☁☁   ☁☁     OS: CloudDesk Web (in ${navigator.userAgent.includes('Chrome') ? 'Chromium' : 'browser'})
   ☁☁  ☁  ☁☁    Host: ${esc(navigator.platform || 'web')}
  ☁☁☁     ☁☁☁   Cores: ${cores} logical (reported by browser)
                Memory: ${dm}
                Storage: ${fmtBytes(await FS.usage())} used
                Apps open: ${State.win.length}</pre>`);
      },
    };
    async function runLine(line) {
      const t = line.trim();
      if (!t) return;
      w(`<span class="ps1">${esc(ps1.textContent)}</span> ${esc(t)}`);
      const [cmd, ...args] = t.split(/\s+/);
      try {
        if (CMDS[cmd]) await CMDS[cmd](args);
        else w(`command not found: ${esc(cmd)} — try <b>help</b>`, 'err');
      } catch (e) { w(esc(e.message || e), 'err'); }
      term.scrollTop = term.scrollHeight;
    }
    inp.addEventListener('keydown', async e => {
      if (e.key === 'Enter') { const v = inp.value; inp.value = ''; await runLine(v); }
    });
    term.addEventListener('click', () => inp.focus());
    (async () => {
      ps1.textContent = (await pathStr()) + '>';
      w(`<span class="dim">CloudDesk Terminal — type <b>help</b> for commands. Operates on your real CloudDesk files.</span>`);
      inp.focus();
    })();
  },
});

/* ---------------- System Monitor ---------------- */
Apps.register({
  id: 'sysmon', name: 'System Monitor', icon: 'monitor', color: 'linear-gradient(135deg,#2dd4bf,#0d9488)',
  cat: 'System', desc: 'Real browser-reported device info, storage, tasks and network status.', w: 680, h: 540, single: true, core: true,
  factory(body, win) {
    body.innerHTML = `<div class="app"><div class="mon-grid" data-a="grid"></div></div>`;
    const grid = body.querySelector('[data-a=grid]');
    let timer = null;
    async function render() {
      const used = await FS.usage();
      const quota = State.user.quotaBytes || 250 * 1024 * 1024;
      const est = await storageEstimate();
      const mem = performance.memory;
      const conn = navigator.connection || {};
      const pct = Math.min(100, Math.round(used / quota * 100));
      const wins = State.win;
      grid.innerHTML = `
        <div class="mon-card"><h4>${ic('cpu', 14)} Processor (browser-reported)</h4>
          <div class="big">${navigator.hardwareConcurrency || '—'} <span style="font-size:13px;color:var(--text-3)">logical cores</span></div>
          <div class="sub">${navigator.hardwareConcurrency ? 'Real value from the Hardware Concurrency API. Per-core usage is not exposed by browsers.' : 'Not exposed by this browser.'}</div>
          <div class="kv"><span>Platform</span><b>${esc(navigator.platform || '—')}</b></div>
          <div class="kv"><span>Device memory</span><b>${navigator.deviceMemory ? navigator.deviceMemory + ' GB (approx)' : 'not exposed'}</b></div>
        </div>
        <div class="mon-card"><h4>${ic('zap', 14)} JS memory</h4>
          <div class="big">${mem ? fmtBytes(mem.usedJSHeapSize) : 'n/a'}</div>
          <div class="sub">${mem ? `Heap: ${fmtBytes(mem.totalJSHeapSize)} allocated · limit ${fmtBytes(mem.jsHeapSizeLimit)}. Chrome-only API.` : 'performance.memory is not exposed by this browser (Chromium-only).'}</div>
        </div>
        <div class="mon-card"><h4>${ic('hard-drive', 14)} CloudDesk storage</h4>
          <div class="big">${pct}%</div>
          <div class="progress" style="margin-top:8px"><i style="width:${pct}%"></i></div>
          <div class="sub" style="margin-top:6px">${fmtBytes(used)} of ${fmtBytes(quota)} files stored (IndexedDB, per-user)</div>
          ${est ? `<div class="kv"><span>Browser origin usage</span><b>${fmtBytes(est.usage || 0)}</b></div><div class="kv"><span>Origin quota</span><b>${fmtBytes(est.quota || 0)}</b></div>` : ''}
        </div>
        <div class="mon-card"><h4>${ic('wifi', 14)} Network</h4>
          <div class="big">${navigator.onLine ? 'Online' : 'Offline'}</div>
          <div class="sub">${navigator.onLine ? 'Real connectivity state from the browser.' : 'Browser reports no connection — CloudDesk keeps working locally.'}</div>
          ${conn.effectiveType ? `<div class="kv"><span>Effective type</span><b>${esc(conn.effectiveType)}</b></div>` : ''}
          ${conn.downlink ? `<div class="kv"><span>Downlink estimate</span><b>${conn.downlink} Mb/s</b></div>` : ''}
        </div>
        <div class="mon-card" style="grid-column:1/-1"><h4>${ic('grid', 14)} Running tasks (${wins.length})</h4>
          <div data-a="tasks">${wins.length ? wins.map(w2 => `<div class="mon-row">${ic(w2.icon, 15)}<span class="k">${esc(w2.title)}</span><span class="badge">${Math.round((Date.now() - State.bootTime) / 1000) > 60 ? Math.round((Date.now() - State.bootTime) / 60000) + ' min session' : 'session'}</span><button class="btn sm" data-kill="${w2.id}">End task</button></div>`).join('') : '<div class="nc-empty">No windows open</div>'}</div>
          <div class="sub" style="margin-top:8px">Session uptime: ${Math.round((Date.now() - State.bootTime) / 60000)} min · Windows open count is real; per-app CPU/RAM cannot be measured by web apps.</div>
        </div>`;
      grid.querySelectorAll('[data-kill]').forEach(b => b.addEventListener('click', () => {
        const w2 = State.win.find(x => x.id === b.dataset.kill);
        if (w2) WinMan.close(w2);
      }));
    }
    render();
    timer = setInterval(render, 3000);
    win.onClose = () => clearInterval(timer);
  },
});
