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
  cat: 'Internet', desc: 'Chrome-style internal browser: tabs, bookmarks with folders, history, private tabs, search engines, downloads and a professional fallback for sites that refuse embedding.', w: 980, h: 640, core: true,
  factory(body, win, args) {
    /* ---------------- state ---------------- */
    let tabs = [], active = 0, seq = 0, closedStack = [];
    const START = 'clouddesk://start';
    const ENGINES = { google: q => 'https://www.google.com/search?q=' + encodeURIComponent(q), bing: q => 'https://www.bing.com/search?q=' + encodeURIComponent(q), ddg: q => 'https://duckduckgo.com/?q=' + encodeURIComponent(q) };
    const engine = () => BR.cfg.searchEngine;
    // Hosts that verifiably send X-Frame-Options/CSP frame-ancestors "deny":
    // embedding is impossible from ANY web page (this is not a CloudDesk
    // limitation — even plain HTML cannot iframe them). They go straight to
    // the honest fallback instead of showing a silent blank frame.
    const KNOWN_BLOCKED = /(^|\.)(google\.[a-z.]+|youtube\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|whatsapp\.com|amazon\.[a-z.]+|netflix\.com|reddit\.com|chatgpt\.com|openai\.com|linkedin\.com|tiktok\.com|pinterest\.[a-z.]+|github\.com|discord\.com|slack\.com|zoom\.us|microsoft\.com|office\.com|live\.com|notion\.so|trello\.com|asana\.com|clickup\.com|miro\.com|monday\.com|figma\.com|canva\.com|replit\.com|bandlab\.com|soundtrap\.com|capcut\.com|adobe\.com|dochub\.com|todoist\.com)$/i;
    // NOTE: wikipedia.org, openstreetmap.org, example.com, photopea.com,
    // excalidraw.com, app.diagrams.net, vscode.dev, codepen.io, jsfiddle.net
    // and stackblitz.com DO allow embedding — they are NOT on this list.
    const isBlockedHost = u => { try { return KNOWN_BLOCKED.test(new URL(u).hostname); } catch (e) { return false; } };
    // Reader mode: fetch the page's readable text through r.jina.ai (public
    // CORS-enabled reader endpoint) and render it in-app. This works for
    // sites that refuse embedding — it is a text extraction, not a proxy of
    // their app UI, and it is labelled as such in the UI.
    const readerUrl = u => 'https://r.jina.ai/' + u;
    const BR = { cfg: { searchEngine: 'google', homepage: START, startup: 'newtab', theme: 'system', fontSize: 100, recordHistory: true }, bookmarks: [], history: [], shortcuts: [] };
    body.innerHTML = `
      <div class="app" style="background:var(--win-bg)">
        <div class="br-tabs" data-a="tabs"></div>
        <div class="br-url">
          <button class="ibtn" data-a="back" title="Back">${ic('arrow-left', 15)}</button>
          <button class="ibtn" data-a="fwd" title="Forward">${ic('arrow-right', 15)}</button>
          <button class="ibtn" data-a="reload" title="Reload">${ic('refresh', 14)}</button>
          <button class="ibtn" data-a="home" title="Home">${ic('home', 14)}</button>
          <input class="input" data-a="url" placeholder="Search the web or enter address" spellcheck="false" style="flex:1">
          <button class="ibtn" data-a="bm" title="Bookmark this page">${ic('star', 14)}</button>
          <button class="ibtn" data-a="menu" title="Browser menu">${ic('list', 14)}</button>
        </div>
        <div class="br-bmbar" data-a="bmbar" style="display:none;gap:4px;padding:4px 10px;border-bottom:1px solid var(--stroke);overflow-x:auto"></div>
        <div class="br-view" data-a="view"></div>
        <div class="br-status" data-a="status" style="display:none;padding:4px 12px;font-size:11px;color:var(--text-3);border-top:1px solid var(--stroke)"></div>
      </div>`;
    const tabsEl = body.querySelector('[data-a=tabs]'), view = body.querySelector('[data-a=view]');
    const urlEl = body.querySelector('[data-a=url]'), bmBar = body.querySelector('[data-a=bmbar]');
    const status = body.querySelector('[data-a=status]');
    const say = t2 => { status.style.display = t2 ? '' : 'none'; status.textContent = t2 || ''; };

    /* ---------------- persistence ---------------- */
    async function load() {
      BR.cfg = Object.assign(BR.cfg, (await KV.get('brCfg', {})) || {});
      BR.bookmarks = (await KV.get('brBookmarks', [])) || [];
      BR.history = (await KV.get('brHistory', [])) || [];
      BR.shortcuts = (await KV.get('brShortcuts', [
        { title: 'Wikipedia', url: 'https://en.m.wikipedia.org/wiki/Main_Page' },
        { title: 'OpenStreetMap', url: 'https://www.openstreetmap.org/export/embed.html?bbox=-0.35,51.42,0.1,51.6' },
        { title: 'Example', url: 'https://example.com' },
      ])) || [];
    }
    const saveCfg = () => KV.set('brCfg', BR.cfg);
    const saveBm = () => KV.set('brBookmarks', BR.bookmarks);
    const saveHist = () => KV.set('brHistory', BR.history.slice(-500));
    const saveShort = () => KV.set('brShortcuts', BR.shortcuts);

    /* ---------------- start page (new tab) ---------------- */
    function startHtml(t) {
      const freq = {};
      for (const h of BR.history) freq[h.url] = (freq[h.url] || 0) + 1;
      const top = Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 6);
      const recent = BR.history.slice(-6).reverse();
      const sc = BR.shortcuts.map((x, i) => `<div class="sh" data-sh="${i}"><span class="shx" data-shx="${i}">×</span><a href="${esc(x.url)}">${esc(x.title)}</a></div>`).join('');
      const esc2 = escape2;
      return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
      body{margin:0;font-family:'Segoe UI',system-ui,sans-serif;min-height:100vh;background:linear-gradient(160deg,#0d2b58,#123a7c 55%,#0d2b58);color:#fff;display:flex;flex-direction:column;align-items:center;padding:34px 16px;gap:18px}
      .lg{font-size:26px;font-weight:300;letter-spacing:.5px}
      .sb{width:min(560px,92%);display:flex} .sb input{flex:1;padding:12px 18px;border-radius:99px;border:0;font-size:14px;outline:none}
      .sb button{margin-left:8px;padding:0 20px;border-radius:99px;border:0;background:#2f6feb;color:#fff;font-size:13px;cursor:pointer}
      h4{margin:6px 0 4px;font-weight:500;opacity:.75;font-size:12px;text-transform:uppercase;letter-spacing:1px}
      .l{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-width:600px}
      .l a,.sh{color:#fff;text-decoration:none;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);padding:7px 15px;border-radius:99px;font-size:12.5px}
      .l a:hover,.sh:hover{background:rgba(255,255,255,.25)}
      .sh{position:relative;padding-right:26px}
      .shx{position:absolute;right:7px;top:6px;opacity:.6;cursor:pointer;font-size:12px}
      .sm{font-size:11px;opacity:.55;max-width:560px;text-align:center;line-height:1.6}
      </style></head><body>
      <div class="lg">CloudDesk Browser</div>
      <form class="sb" id="sf"><input id="sq" placeholder="Search the web or enter address"><button>Search</button></form>
      ${BR.shortcuts.length ? `<h4>Shortcuts</h4><div class="l">${sc}</div>` : ''}
      ${top.length ? `<h4>Frequently visited</h4><div class="l">${top.map(([u]) => `<a href="${esc2(u)}">${esc2(u.replace(/^https?:\/\//, '').slice(0, 30))}</a>`).join('')}</div>` : ''}
      ${recent.length ? `<h4>Recent</h4><div class="l">${recent.map(h => `<a href="${esc2(h.url)}">${esc2(h.title === h.url ? h.url.replace(/^https?:\/\//, '').slice(0, 26) : h.title.slice(0, 26))}</a>`).join('')}</div>` : ''}
      <p class="sm">Compatible sites load inside CloudDesk. Sites that block embedding get a clear fallback — never a blank page. Search results open in a real browser tab because search engines refuse embedding.</p>
      <script>
      document.getElementById('sf').addEventListener('submit', e => { e.preventDefault(); const q = document.getElementById('sq').value.trim(); if (q) location.replace('clouddesk://search?' + encodeURIComponent(q)); });
      document.querySelectorAll('.shx').forEach(x => x.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); location.replace('clouddesk://delshort?' + x.dataset.shx); }));
      <\/script></body></html>`;
    }
    const escape2 = s2 => String(s2).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    /* ---------------- URL normalisation ---------------- */
    function normalize(input) {
      input = (input || '').trim();
      if (!input) return START;
      if (input.startsWith('clouddesk://')) return input;
      if (input.startsWith('READER:') || input.startsWith('BLOCKED:')) return input;
      if (/^https?:\/\//i.test(input)) return input;
      if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(input)) return 'https://' + input;
      return 'SEARCH:' + input;
    }

    /* ---------------- tabs ---------------- */
    function newTab(url = START, priv = false) {
      tabs.push({ url, hist: [url], idx: 0, id: ++seq, loaded: false, private: priv, title: url === START ? 'New tab' : url });
      active = tabs.length - 1;
      render();
      return tabs[active];
    }
    function closeTab(i) {
      if (!tabs[i]) return;
      closedStack.push({ url: tabs[i].url, private: tabs[i].private });
      if (closedStack.length > 12) closedStack.shift();
      tabs.splice(i, 1);
      if (!tabs.length) { WinMan.close(win); return; }
      active = clamp(active, 0, tabs.length - 1);
      render();
    }
    function recordHistory(t) {
      if (t.private || !BR.cfg.recordHistory || t.url === START || t.url.startsWith('SEARCH:')) return;
      BR.history.push({ url: t.url, title: t.url, ts: Date.now() });
      saveHist();
    }
    function renderView() {
      const t = tabs[active];
      if (!t) return;
      clearTimeout(t._to);
      t.loaded = false;
      say('');
      if (t.url === START) {
        view.innerHTML = `<iframe sandbox="allow-top-navigation-by-user-activation allow-scripts" srcdoc="${esc(startHtml(t))}" title="start"></iframe>`;
        wireStart();
      } else if (t.url.startsWith('SEARCH:') || t.url.startsWith('clouddesk://search?')) {
        const q = t.url.startsWith('SEARCH:') ? decodeURIComponent(t.url.slice(7)) : decodeURIComponent(t.url.split('?')[1] || '');
        t.title = 'Search: ' + q;
        view.innerHTML = `<div class="empty" style="width:100%">${ic('globe', 38)}<b>Search: ${esc(q)}</b>
          <p style="max-width:460px">Search engines refuse embedding, so results open in a real browser tab — or read them right here with Reader mode (text extraction via r.jina.ai).</p>
          <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap;justify-content:center">
            <button class="btn primary" data-s="cur">${ic('external', 12)} Search with ${esc(engine())}</button>
            <button class="btn" data-s="rd">${ic('file-text', 12)} Read results here (Reader)</button>
            <button class="btn" data-s="copy">Copy search URL</button>
          </div></div>`;
        view.querySelector('[data-s=cur]').addEventListener('click', () => { window.open(ENGINES[engine()](q), '_blank', 'noopener'); say('Search results opened in a real browser tab.'); });
        view.querySelector('[data-s=rd]').addEventListener('click', () => { t.url = 'READER:https://lite.duckduckgo.com/lite/?q=' + encodeURIComponent(q); t.title = 'Reader: ' + q; renderView(); });
        view.querySelector('[data-s=copy]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(ENGINES[engine()](q)); Notify.toast('Copied', 'Search URL copied to the clipboard.', 'copy'); } catch (e) { /* ignore */ } });
      } else if (t.url.startsWith('READER:')) {
        renderReader(t);
      } else if (t.url.startsWith('BLOCKED:')) {
        const u = t.url.slice(8);
        t.title = 'Blocked — ' + u.replace(/^https?:\/\//, '');
        view.innerHTML = `<div class="empty" style="width:100%;padding:30px 16px">${ic('alert', 40)}<b>This website does not allow embedded browsing.</b>
          <p style="max-width:440px">${esc(u.replace(/^https?:\/\//, ''))} sends security headers (X-Frame-Options / CSP frame-ancestors) that forbid being displayed inside another app. No web page can embed it — CloudDesk will not bypass site security.</p>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;justify-content:center">
            <button class="btn primary" data-b="ext">${ic('external', 13)} Open in real browser tab</button>
            <button class="btn" data-b="rd">${ic('file-text', 13)} Reader view (text)</button>
            <button class="btn" data-b="retry">${ic('refresh', 13)} Try embedding anyway</button>
            <button class="btn" data-b="nt">Return to new tab</button>
          </div></div>`;
        view.querySelector('[data-b=ext]').addEventListener('click', () => window.open(u, '_blank', 'noopener'));
        view.querySelector('[data-b=rd]').addEventListener('click', () => { t.url = 'READER:' + u; renderView(); });
        view.querySelector('[data-b=retry]').addEventListener('click', () => { t.url = u; renderView(); });
        view.querySelector('[data-b=nt]').addEventListener('click', () => { t.url = START; t.hist = [START]; t.idx = 0; render(); });
      } else {
        if (isBlockedHost(t.url)) {
          t.url = 'BLOCKED:' + t.url;
          renderView();
          return;
        }
        view.innerHTML = `<iframe sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-same-origin" src="${esc(t.url)}" title="page"></iframe>
          <div class="br-note" data-note>${ic('alert', 15)}<div style="flex:1" data-note-t>Connecting…</div>
            <button class="btn sm" data-rd>${ic('file-text', 12)} Reader</button>
            <button class="btn sm" data-ext>${ic('external', 12)} Open externally</button></div>`;
        view.querySelector('[data-ext]').addEventListener('click', () => window.open(t.url, '_blank', 'noopener'));
        view.querySelector('[data-rd]').addEventListener('click', () => { t.url = 'READER:' + t.url; t.title = 'Reader — ' + (t.title || '').slice(0, 30); renderView(); });
        const frame = view.querySelector('iframe');
        const noteT = view.querySelector('[data-note-t]');
        frame.addEventListener('load', () => {
          t.loaded = true;
          t.title = t.url.replace(/^https?:\/\//, '').slice(0, 40);
          noteT.innerHTML = `${ic('check', 13)} Loaded inside CloudDesk. Blank frame? The site refuses embedding — use Reader or Open externally.`;
          setTimeout(() => { const n2 = view.querySelector('[data-note]'); if (n2 && t.loaded) n2.style.opacity = '.0'; setTimeout(() => { const n3 = view.querySelector('[data-note]'); if (n3 && t.loaded) n3.remove(); }, 300); }, 2600);
          renderTabs();
        });
        t._to = setTimeout(() => {
          if (!t.loaded && tabs[active] === t && !t.url.startsWith('BLOCKED:')) {
            view.innerHTML = '';
            t.url = 'BLOCKED:' + t.url;
            renderView();
            say('The site did not answer in time or refuses embedding.');
          }
        }, 6500);
        recordHistory(t);
      }
      urlEl.value = t.url === START || t.url.startsWith('clouddesk://') ? '' : t.url.replace(/^(BLOCKED|READER):/, '');
      renderTabs();
    }
    /* Reader mode: fetch the page's readable text through r.jina.ai and render
       it in-app. Works for sites that refuse embedding; a reading aid, not the
       site's app UI, and labelled as such. */
    async function renderReader(t) {
      const u = t.url.slice(7);
      t.title = 'Reader — ' + u.replace(/^https?:\/\//, '').slice(0, 34);
      view.innerHTML = `<div style="flex:1;overflow:auto;padding:26px 20px">
        <div style="max-width:740px;margin:0 auto">
          <div style="display:flex;gap:8px;align-items:center;margin-bottom:14px;flex-wrap:wrap">
            <span class="badge" style="background:rgba(47,111,235,.12);color:#2f6feb;border:1px solid rgba(47,111,235,.3)">Reader mode</span>
            <span style="font-size:12px;color:var(--text-3);flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(u)}</span>
            <button class="btn sm" data-rd-ext>${ic('external', 12)} Open externally</button>
            <button class="btn sm" data-rd-try>${ic('refresh', 12)} Try embedding</button>
          </div>
          <div data-rd-body style="font-size:14px;line-height:1.75;color:var(--text)"><p style="color:var(--text-3)">Fetching readable text…</p></div>
          <p style="font-size:10.5px;color:var(--text-3);margin-top:18px">Reader extracts the page's text via r.jina.ai — a reading aid, not the site's real app interface; site scripts do not run here.</p>
        </div></div>`;
      view.querySelector('[data-rd-ext]').addEventListener('click', () => window.open(u, '_blank', 'noopener'));
      view.querySelector('[data-rd-try]').addEventListener('click', () => { t.url = u; renderView(); });
      const body = view.querySelector('[data-rd-body]');
      try {
        const res = await fetch(readerUrl(u));
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const raw = await res.text();
        const lines = raw.split('\n').map(l2 => {
          const e = esc(l2);
          if (!e.trim()) return '';
          if (/^#{1,6}\s/.test(l2)) return `<h3 style="font-size:16px;margin:16px 0 6px">${e.replace(/^#{1,6}\s/, '')}</h3>`;
          return `<p style="margin:0 0 9px">${e.replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (m2, txt, href) => `<a href="${href}" target="_blank" rel="noopener" style="color:#2f6feb">${txt || href}</a>`)}</p>`;
        }).join('');
        body.innerHTML = lines || '<p style="color:var(--text-3)">No readable text found for this page.</p>';
        const h = body.querySelector('h3');
        if (h) { t.title = 'Reader — ' + h.textContent.slice(0, 32); renderTabs(); }
      } catch (e2) {
        body.innerHTML = `<div class="empty" style="padding:24px 10px">${ic('alert', 30)}<b>Reader could not fetch this page</b>
          <p style="max-width:420px">${esc(String(e2.message || e2))}. The reader service may be rate-limited or the site may block it. Use "Open externally" for the full experience.</p></div>`;
      }
    }
    function wireStart() {
      const f = view.querySelector('iframe');
      if (!f) return;
      f.addEventListener('load', () => {
        try {
          const d = f.contentDocument;
          if (!d) return;
          d.addEventListener('click', ev => {
            const a = ev.target.closest && ev.target.closest('a[href]');
            if (a) { ev.preventDefault(); nav(a.getAttribute('href')); }
            const x = ev.target.closest && ev.target.closest('.shx');
            if (x) { ev.preventDefault(); ev.stopPropagation(); delShortcut(parseInt(x.dataset.shx)); }
          });
          const form = d.getElementById('sf');
          if (form) form.addEventListener('submit', ev2 => {
            ev2.preventDefault();
            const q = d.getElementById('sq').value.trim();
            if (q) nav('SEARCH:' + q);
          });
        } catch (e) { /* sandboxed doc — internal links only */ }
      });
    }
    async function delShortcut(i) {
      BR.shortcuts.splice(i, 1);
      await saveShort();
      renderView();
      Notify.toast('Shortcut removed', 'Start-page shortcuts updated.', 'check');
    }
    function renderTabs() {
      const t = tabs[active];
      tabsEl.innerHTML = tabs.map((x, i) => `<div class="br-tab ${i === active ? 'on' : ''}" data-i="${i}" draggable="true">
        ${x.private ? ic('lock', 11) : ic('globe', 13)}<span class="tt">${esc(x.title === START ? 'New tab' : String(x.title).slice(0, 30))}</span><button class="xx" data-x="${i}">${ic('x', 10)}</button></div>`).join('')
        + `<button class="br-tab" data-new style="min-width:34px;justify-content:center" title="New tab">${ic('plus', 13)}</button>`
        + (closedStack.length ? `<button class="br-tab" data-reopen style="min-width:34px;justify-content:center" title="Reopen closed tab">${ic('refresh', 12)}</button>` : '');
      tabsEl.querySelectorAll('.br-tab[data-i]').forEach(tb => {
        tb.addEventListener('click', e => { if (e.target.closest('[data-x]')) return; active = +tb.dataset.i; render(); });
        tb.addEventListener('auxclick', e => { if (e.button === 1) closeTab(+tb.dataset.i); });
        tb.addEventListener('contextmenu', e => {
          e.preventDefault();
          Ctx.menu(e.clientX, e.clientY, [
            { icon: 'copy', label: 'Duplicate tab', onClick: () => { const src = tabs[+tb.dataset.i]; const nt = newTab(src.url, src.private); nt.hist = [...src.hist]; nt.idx = src.idx; render(); } },
            { icon: 'pin', label: t.private ? 'Convert to normal tab' : 'Convert to private tab', onClick: () => { t.private = !t.private; renderTabs(); Notify.toast(t.private ? 'Private tab' : 'Normal tab', t.private ? 'History and bookmarks are not recorded in private tabs.' : 'Back to normal browsing.', 'lock'); } },
            { icon: 'x', label: 'Close tab', onClick: () => closeTab(+tb.dataset.i) },
          ]);
        });
        // drag to reorder
        tb.addEventListener('dragstart', ev => { ev.dataTransfer.setData('text/tab', String(tb.dataset.i)); });
        tb.addEventListener('dragover', ev => ev.preventDefault());
        tb.addEventListener('drop', ev => {
          ev.preventDefault();
          const from = parseInt(ev.dataTransfer.getData('text/tab'));
          const to = +tb.dataset.i;
          if (isNaN(from) || from === to) return;
          const [mv] = tabs.splice(from, 1);
          tabs.splice(to, 0, mv);
          active = tabs.indexOf(tabs[active] === mv ? mv : tabs[Math.min(to, tabs.length - 1)]);
          render();
        });
      });
      tabsEl.querySelector('[data-new]').addEventListener('click', () => newTab());
      const ro = tabsEl.querySelector('[data-reopen]');
      if (ro) ro.addEventListener('click', () => { const last = closedStack.pop(); if (last) newTab(last.url, last.private); });
    }
    function render() {
      const t = tabs[active];
      urlEl.value = t && !(t.url === START || t.url.startsWith('clouddesk://')) ? t.url.replace(/^BLOCKED:/, '') : '';
      renderTabs();
      renderView();
      renderBmBar();
    }
    function nav(u) {
      const t = tabs[active];
      u = normalize(u);
      t.hist = t.hist.slice(0, t.idx + 1);
      t.hist.push(u); t.idx = t.hist.length - 1; t.url = u;
      render();
    }

    /* ---------------- bookmarks (folders) ---------------- */
    async function renderBmBar() {
      const flat = BR.bookmarks.filter(b2 => !b2.folder);
      if (!BR.bookmarks.length) { bmBar.style.display = 'none'; return; }
      bmBar.style.display = 'flex';
      bmBar.innerHTML = flat.slice(0, 14).map((b2, i) => `<button class="btn sm" data-b="${b2.id}" style="font-size:11px" title="${esc(b2.url)}">${ic('star', 11)} ${esc(b2.title.slice(0, 24))}</button>`).join('')
        + BR.bookmarks.filter(b2 => b2.folder).map(f2 => `<button class="btn sm" data-f="${f2.id}" style="font-size:11px">${ic('list', 11)} ${esc(f2.title)}</button>`).join('');
      bmBar.querySelectorAll('[data-b]').forEach(btn => btn.addEventListener('click', e => {
        const bm = BR.bookmarks.find(b3 => b3.id === btn.dataset.b);
        if (!bm) return;
        if (e.ctrlKey) newTab(bm.url); else nav(bm.url);
      }));
      bmBar.querySelectorAll('[data-f]').forEach(btn => btn.addEventListener('click', e => {
        const folder = BR.bookmarks.find(b3 => b3.id === btn.dataset.f);
        Ctx.menu(e.clientX, e.clientY, folder.children.map(c2 => ({ icon: 'star', label: c2.title.slice(0, 30), onClick: () => nav(c2.url) }))
          .concat([{ sep: true }, { icon: 'edit', label: 'Manage bookmarks', onClick: () => openManager() }]));
      }));
      bmBar.addEventListener('contextmenu', bmCtx);
    }
    function bmCtx(e) {
      const btn = e.target.closest && e.target.closest('[data-b]');
      if (!btn) return;
      e.preventDefault();
      const bm = BR.bookmarks.find(b3 => b3.id === btn.dataset.b);
      Ctx.menu(e.clientX, e.clientY, [
        { icon: 'external', label: 'Open in new tab', onClick: () => newTab(bm.url) },
        { icon: 'edit', label: 'Edit bookmark', onClick: async () => {
          const t2 = await Modal.prompt('Edit bookmark', 'Title', bm.title);
          if (t2 === null) return;
          const u2 = await Modal.prompt('Edit bookmark', 'URL', bm.url);
          if (u2 === null) return;
          bm.title = t2; bm.url = normalize(u2); await saveBm(); renderBmBar();
        } },
        { icon: 'trash', label: 'Remove bookmark', onClick: async () => { BR.bookmarks = BR.bookmarks.filter(b3 => b3.id !== bm.id); await saveBm(); renderBmBar(); } },
      ]);
    }
    function openManager() {
      Modal.open({ title: 'Bookmarks', wide: true, body: `
        <div style="display:flex;gap:8px;margin-bottom:10px"><button class="btn sm primary" data-m="folder">${ic('list', 12)} New folder</button><button class="btn sm" data-m="bm">${ic('star', 12)} Add current page</button></div>
        <div data-m="list" style="max-height:300px;overflow:auto;display:flex;flex-direction:column;gap:6px"></div>`,
        buttons: [{ label: 'Done' }],
        onOpen: (m, close) => {
          const list = m.querySelector('[data-m=list]');
          const draw = () => {
            list.innerHTML = BR.bookmarks.map(b2 => `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:6px 10px">
              ${ic(b2.folder ? 'list' : 'star', 13)}<span style="flex:1;margin-left:6px">${esc(b2.title)} <small style="color:var(--text-3)">${b2.folder ? '(folder · ' + (b2.children || []).length + ')' : esc(b2.url.slice(0, 40))}</small></span>
              <button class="ibtn" data-del="${b2.id}">${ic('trash', 12)}</button></div>`).join('') || '<p style="font-size:12px;color:var(--text-3)">No bookmarks yet.</p>';
            list.querySelectorAll('[data-del]').forEach(d2 => d2.addEventListener('click', async () => { BR.bookmarks = BR.bookmarks.filter(b3 => b3.id !== d2.dataset.del); await saveBm(); draw(); renderBmBar(); }));
          };
          draw();
          m.querySelector('[data-m=folder]').addEventListener('click', async () => {
            const t2 = await Modal.prompt('New folder', 'Folder name');
            if (!t2) return;
            BR.bookmarks.push({ id: uid(), title: t2, folder: true, children: [] });
            await saveBm(); draw(); renderBmBar();
          });
          m.querySelector('[data-m=bm]').addEventListener('click', async () => {
            const t2 = tabs[active];
            if (t2.url === START) return Notify.toast('Bookmark', 'Navigate to a page first.', 'alert');
            await bookmarkCurrent();
            draw(); renderBmBar();
          });
        } });
    }
    async function bookmarkCurrent() {
      const t = tabs[active];
      if (t.url === START || t.url.startsWith('SEARCH:')) return;
      const folders = BR.bookmarks.filter(b2 => b2.folder);
      const choice = folders.length ? await new Promise(res => Ctx.menu(innerWidth / 2 - 120, innerHeight / 2 - 60, [
        { icon: 'star', label: 'Bookmarks bar (top level)', onClick: () => res('root') },
        ...folders.map(f2 => ({ icon: 'list', label: f2.title, onClick: () => res(f2.id) })),
        { sep: true }, { icon: 'x', label: 'Cancel', onClick: () => res(null) },
      ])) : 'root';
      if (choice === null) return;
      if (choice === 'root') {
        if (BR.bookmarks.some(b2 => b2.url === t.url)) return Notify.toast('Bookmarks', 'Already bookmarked.', 'star');
        BR.bookmarks.push({ id: uid(), title: t.title === START ? t.url : String(t.title).slice(0, 40), url: t.url });
      } else {
        const f2 = BR.bookmarks.find(b2 => b2.id === choice);
        if (f2 && !f2.children.some(c2 => c2.url === t.url)) f2.children.push({ title: String(t.title).slice(0, 40), url: t.url });
      }
      await saveBm();
      Notify.toast('Bookmarked', String(t.title).slice(0, 44), 'star');
      renderBmBar();
    }

    /* ---------------- history manager ---------------- */
    function openHistory() {
      Modal.open({ title: 'Browsing history', wide: true, body: `
        <div style="display:flex;gap:8px;margin-bottom:10px"><input class="input" data-h="q" placeholder="Search history" style="flex:1"><button class="btn sm danger" data-h="clear">Clear all</button></div>
        <div data-h="list" style="max-height:340px;overflow:auto;display:flex;flex-direction:column;gap:4px"></div>`,
        buttons: [{ label: 'Close' }],
        onOpen: (m, close) => {
          const list = m.querySelector('[data-h=list]');
          const q = m.querySelector('[data-h=q]');
          const draw = () => {
            const rows = BR.history.filter(h => !q.value || (h.url + h.title).toLowerCase().includes(q.value.toLowerCase())).slice().reverse();
            list.innerHTML = rows.map(h => `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:6px 10px">
              <span style="flex:1;min-width:0"><b style="font-size:12px">${esc(String(h.title).slice(0, 34))}</b> <small style="color:var(--text-3)">${esc(h.url.slice(0, 46))} · ${new Date(h.ts).toLocaleString()}</small></span>
              <button class="ibtn" data-go="${esc(h.url)}">${ic('external', 12)}</button><button class="ibtn" data-rm="${h.ts}">${ic('trash', 12)}</button></div>`).join('') || '<p style="font-size:12px;color:var(--text-3)">No history yet — private tabs and disabled history are never recorded.</p>';
            list.querySelectorAll('[data-go]').forEach(g2 => g2.addEventListener('click', () => { close(); nav(g2.dataset.go); }));
            list.querySelectorAll('[data-rm]').forEach(r2 => r2.addEventListener('click', async () => { BR.history = BR.history.filter(x => String(x.ts) !== r2.dataset.rm); await saveHist(); draw(); }));
          };
          draw();
          q.addEventListener('input', draw);
          m.querySelector('[data-h=clear]').addEventListener('click', async () => {
            if (await Modal.confirm('Clear history', 'Delete ALL browsing history for this user? This cannot be undone.', true)) { BR.history = []; await saveHist(); draw(); }
          });
        } });
    }

    /* ---------------- browser menu ---------------- */
    body.querySelector('[data-a=menu]').addEventListener('click', e => {
      const r = e.currentTarget.getBoundingClientRect();
      Ctx.menu(r.right - 220, r.bottom + 6, [
        { icon: 'star', label: 'Bookmark this page', onClick: () => bookmarkCurrent() },
        { icon: 'list', label: 'Manage bookmarks', onClick: () => openManager() },
        { icon: 'clock', label: 'History', onClick: () => openHistory() },
        { icon: 'lock', label: 'New private tab', onClick: () => { newTab(START, true); Notify.toast('Private tab', 'History and bookmarks are not recorded. Note: embedded sites still share the real browser session — this is not anonymous browsing.', 'lock'); } },
        { icon: 'download', label: 'Downloads', onClick: () => openDownloads() },
        { sep: true },
        { icon: 'settings', label: 'Browser settings', onClick: () => openSettings() },
      ]);
    });
    function openDownloads() {
      Modal.open({ title: 'Downloads', body: `
        <p style="font-size:12.5px;line-height:1.7">Files you download through embedded pages go to your real browser's download folder (cross-origin rules prevent CloudDesk from intercepting them — by design, not by bug).</p>
        <p style="font-size:12.5px;line-height:1.7">To bring a downloaded file into CloudDesk: open <b>File Explorer → This Device → Upload</b>, or drag it onto the Explorer window from your browser's download bar.</p>`,
        buttons: [{ label: 'OK' }] });
    }
    async function openSettings() {
      Modal.open({ title: 'Browser settings', wide: true, body: `
        <div class="st-row"><span class="lab">Search engine</span><select data-bs="engine">${Object.keys(ENGINES).map(e2 => `<option value="${e2}"${BR.cfg.searchEngine === e2 ? ' selected' : ''}>${e2}</option>`).join('')}</select></div>
        <div class="st-row"><span class="lab">Homepage</span><select data-bs="home"><option value="start"${BR.cfg.homepage === START ? ' selected' : ''}>CloudDesk start page</option></select></div>
        <div class="st-row"><span class="lab">On startup</span><select data-bs="startup"><option value="newtab"${BR.cfg.startup === 'newtab' ? ' selected' : ''}>Open the new tab page</option><option value="restore"${BR.cfg.startup === 'restore' ? ' selected' : ''}>Restore last session tabs</option></select></div>
        <div class="st-row"><span class="lab">Font size</span><input type="range" min="85" max="130" value="${BR.cfg.fontSize}" data-bs="font"></div>
        <label class="check"><input type="checkbox" data-bs="hist" ${BR.cfg.recordHistory ? 'checked' : ''}> Record browsing history</label>
        <p style="font-size:11px;color:var(--text-3)">Settings, bookmarks and history are stored per CloudDesk user. Private tabs are never recorded; embedded sites still use the real browser session.</p>`,
        buttons: [{ label: 'Done' }],
        onOpen: (m) => {
          m.querySelector('[data-bs=engine]').addEventListener('change', e => { BR.cfg.searchEngine = e.target.value; saveCfg(); });
          m.querySelector('[data-bs=home]').addEventListener('change', e => { BR.cfg.homepage = e.target.value === 'start' ? START : e.target.value; saveCfg(); });
          m.querySelector('[data-bs=startup]').addEventListener('change', e => { BR.cfg.startup = e.target.value; saveCfg(); });
          m.querySelector('[data-bs=font]').addEventListener('input', e => { BR.cfg.fontSize = parseInt(e.target.value); view.style.fontSize = BR.cfg.fontSize + '%'; saveCfg(); });
          m.querySelector('[data-bs=hist]').addEventListener('change', e => { BR.cfg.recordHistory = e.target.checked; saveCfg(); });
        } });
    }

    /* ---------------- controls ---------------- */
    urlEl.addEventListener('keydown', e => { if (e.key === 'Enter') nav(urlEl.value); });
    body.querySelector('[data-a=back]').addEventListener('click', () => { const t = tabs[active]; if (t.idx > 0) { t.idx--; t.url = t.hist[t.idx]; render(); } });
    body.querySelector('[data-a=fwd]').addEventListener('click', () => { const t = tabs[active]; if (t.idx < t.hist.length - 1) { t.idx++; t.url = t.hist[t.idx]; render(); } });
    body.querySelector('[data-a=reload]').addEventListener('click', () => renderView());
    body.querySelector('[data-a=home]').addEventListener('click', () => nav(BR.cfg.homepage || START));
    // external-open lives in the browser menu and the blocked-page fallback (spec §5)
    body.querySelector('[data-a=bm]').addEventListener('click', () => bookmarkCurrent());
    win.onTabSwitch = null;

    /* ---------------- boot ---------------- */
    (async () => {
      await load();
      view.style.fontSize = BR.cfg.fontSize + '%';
      const startup = BR.cfg.startup || 'newtab';
      if (startup === 'restore' && closedStack.length === 0) {
        const lastTabs = (await KV.get('brLastTabs', [])) || [];
        if (lastTabs.length) { lastTabs.forEach(u2 => newTab(u2)); tabs[0] && (tabs[0].url = tabs[0].url); }
        else newTab(START);
      } else newTab(START);
      if (args.url) nav(args.url);
      if (args.search) nav('SEARCH:' + args.search);
      win.beforeClose = () => { KV.set('brLastTabs', tabs.filter(t2 => !t2.private && !t2.url.startsWith('clouddesk://')).map(t2 => t2.url)).catch(() => {}); return true; };
    })();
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
