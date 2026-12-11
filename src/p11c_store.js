/* ==================================================================
   CloudDesk v3.3 — Cloud Desk Store: real third-party application ecosystem
   Centralised catalog · launch manager (embedded / external) · My Library ·
   per-user installs via the existing Apps registry + KV · admin overrides.

   Rules honoured here:
   - Real launch URLs only (official services). No fake editors, no mock data.
   - Embed ONLY services known to allow iframes; everything else = external tab.
   - Never bypass iframe restrictions or proxy third-party sites.
   - Installation = registering the launch configuration + shortcuts. It never
     touches third-party accounts or files.
   ================================================================== */

const EXTAPPS = (() => {
  const G = c => 'linear-gradient(135deg,' + c[0] + ',' + c[1] + ')';

  /* catalog: every entry verified public URL; publisher/pricing stated only where factually known */
  const CATALOG = [
    /* ---- Office & productivity ---- */
    { id: 'gdocs', name: 'Google Docs', icon: 'file', color: G(['#4285f4', '#1a73e8']), cat: 'Office & Productivity', desc: 'Google\'s official web word processor. Create and edit real documents in your Google account.', url: 'https://docs.google.com/document/u/0/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gsheets', name: 'Google Sheets', icon: 'table', color: G(['#34a853', '#0f9d58']), cat: 'Office & Productivity', desc: 'Google\'s official web spreadsheet app.', url: 'https://docs.google.com/spreadsheets/u/0/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gslides', name: 'Google Slides', icon: 'presentation', color: G(['#fbbc05', '#f4a900']), cat: 'Office & Productivity', desc: 'Google\'s official web presentation app.', url: 'https://docs.google.com/presentation/u/0/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gforms', name: 'Google Forms', icon: 'list', color: G(['#7248b9', '#5b3a99']), cat: 'Office & Productivity', desc: 'Google\'s official form and survey builder.', url: 'https://docs.google.com/forms/u/0/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gkeep', name: 'Google Keep', icon: 'sticky', color: G(['#fbbc05', '#ea8600']), cat: 'Office & Productivity', desc: 'Google\'s official notes service.', url: 'https://keep.google.com/u/0/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'word', name: 'Microsoft Word Online', icon: 'file', color: G(['#2b579a', '#1b3a6b']), cat: 'Office & Productivity', desc: 'Microsoft Word for the web via the official Office launcher.', url: 'https://www.office.com/launch/word', publisher: 'Microsoft', pricing: 'Free tier (Microsoft account)', auth: 'Microsoft account', mode: 'external' },
    { id: 'excel', name: 'Microsoft Excel Online', icon: 'table', color: G(['#217346', '#14532d']), cat: 'Office & Productivity', desc: 'Microsoft Excel for the web via the official Office launcher.', url: 'https://www.office.com/launch/excel', publisher: 'Microsoft', pricing: 'Free tier (Microsoft account)', auth: 'Microsoft account', mode: 'external' },
    { id: 'ppt', name: 'Microsoft PowerPoint Online', icon: 'presentation', color: G(['#d24726', '#a03215']), cat: 'Office & Productivity', desc: 'Microsoft PowerPoint for the web via the official Office launcher.', url: 'https://www.office.com/launch/powerpoint', publisher: 'Microsoft', pricing: 'Free tier (Microsoft account)', auth: 'Microsoft account', mode: 'external' },
    { id: 'onenote', name: 'Microsoft OneNote', icon: 'book', color: G(['#7719aa', '#5b0f86']), cat: 'Office & Productivity', desc: 'Microsoft OneNote notebooks on the web.', url: 'https://www.office.com/launch/onenote', publisher: 'Microsoft', pricing: 'Free tier (Microsoft account)', auth: 'Microsoft account', mode: 'external' },
    { id: 'notion', name: 'Notion', icon: 'grid', color: G(['#111827', '#0b1220']), cat: 'Office & Productivity', desc: 'Notion workspace: docs, wikis and databases (official web app).', url: 'https://www.notion.so/login', publisher: 'Notion Labs', pricing: 'Free tier + paid plans', auth: 'Notion account', mode: 'external' },
    /* ---- Design & creativity ---- */
    { id: 'canva', name: 'Canva', icon: 'palette', color: G(['#00c4cc', '#7d2ae8']), cat: 'Design & Creativity', desc: 'Canva\'s official web design studio.', url: 'https://www.canva.com/', publisher: 'Canva', pricing: 'Free tier + Pro', auth: 'Canva account (optional)', mode: 'external' },
    { id: 'figma', name: 'Figma', icon: 'pen', color: G(['#f24e1e', '#a259ff']), cat: 'Design & Creativity', desc: 'Figma collaborative interface design (official web app).', url: 'https://www.figma.com/files/recent', publisher: 'Figma', pricing: 'Free tier + paid plans', auth: 'Figma account', mode: 'external' },
    { id: 'photopea', name: 'Photopea', icon: 'image', color: G(['#18a0fb', '#0b6bb2']), cat: 'Design & Creativity', desc: 'Free browser image editor that opens PSD/ XD/ Sketch files. Official app, embeddable.', url: 'https://www.photopea.com/', publisher: 'Ivan Kutskir', pricing: 'Free (ads) / Premium', auth: 'None required', mode: 'embed' },
    { id: 'pixlr', name: 'Pixlr', icon: 'brush', color: G(['#2f6feb', '#0e4fb2']), cat: 'Design & Creativity', desc: 'Pixlr online photo editor (official web app).', url: 'https://pixlr.com/e/', publisher: 'Pixlr (INMAGINE)', pricing: 'Free tier + paid plans', auth: 'None required', mode: 'embed' },
    { id: 'adobeexpress', name: 'Adobe Express', icon: 'palette', color: G(['#ff3366', '#c9173f']), cat: 'Design & Creativity', desc: 'Adobe Express quick design tool (official web app).', url: 'https://www.adobe.com/express/', publisher: 'Adobe', pricing: 'Free tier + Premium', auth: 'Adobe ID', mode: 'external' },
    { id: 'excalidraw', name: 'Excalidraw', icon: 'pen', color: G(['#6965db', '#3e3ccc']), cat: 'Design & Creativity', desc: 'Virtual whiteboard for sketching hand-drawn diagrams. Official app, embeddable.', url: 'https://excalidraw.com/', publisher: 'Excalidraw (open source)', pricing: 'Free', auth: 'None required', mode: 'embed' },
    { id: 'diagrams', name: 'draw.io (diagrams.net)', icon: 'grid', color: G(['#f08705', '#c96a00']), cat: 'Design & Creativity', desc: 'Official diagrams.net diagram editor, embeddable.', url: 'https://app.diagrams.net/', publisher: 'JGraph (open source)', pricing: 'Free', auth: 'None (Drive sign-in optional)', mode: 'embed' },
    /* ---- Video & audio ---- */
    { id: 'capcut', name: 'CapCut', icon: 'video', color: G(['#111827', '#0b1220']), cat: 'Video & Audio', desc: 'CapCut online video editor (official web app).', url: 'https://www.capcut.com/', publisher: 'ByteDance', pricing: 'Free tier + Pro', auth: 'CapCut account', mode: 'external' },
    { id: 'clipchamp', name: 'Clipchamp', icon: 'video', color: G(['#8b5cf6', '#5b21b6']), cat: 'Video & Audio', desc: 'Clipchamp video editor (official web app, now part of Microsoft).', url: 'https://app.clipchamp.com/', publisher: 'Microsoft', pricing: 'Free tier + paid plans', auth: 'Microsoft account', mode: 'external' },
    { id: 'bandlab', name: 'BandLab', icon: 'music', color: G(['#f00a5a', '#b80644']), cat: 'Video & Audio', desc: 'BandLab online music studio (official web app).', url: 'https://www.bandlab.com/', publisher: 'BandLab Technologies', pricing: 'Free', auth: 'BandLab account', mode: 'external' },
    { id: 'soundtrap', name: 'Soundtrap', icon: 'music', color: G(['#2f8ded', '#1a5ea8']), cat: 'Video & Audio', desc: 'Soundtrap Studio online DAW by Spotify (official web app).', url: 'https://www.soundtrap.com/studio/', publisher: 'Spotify', pricing: 'Free trial + paid plans', auth: 'Soundtrap account', mode: 'external' },
    /* ---- Programming & development ---- */
    { id: 'vscode', name: 'VS Code for the Web', icon: 'code', color: G(['#007acc', '#005a9e']), cat: 'Programming & Development', desc: 'Official vscode.dev — Visual Studio Code in the browser.', url: 'https://vscode.dev/', publisher: 'Microsoft', pricing: 'Free', auth: 'None (GitHub sync optional)', mode: 'embed' },
    { id: 'replit', name: 'Replit', icon: 'terminal', color: G(['#f26207', '#c2410c']), cat: 'Programming & Development', desc: 'Replit online IDE (official web app).', url: 'https://replit.com/login', publisher: 'Replit', pricing: 'Free tier + paid plans', auth: 'Replit account', mode: 'external' },
    { id: 'codepen', name: 'CodePen', icon: 'code', color: G(['#111827', '#0b1220']), cat: 'Programming & Development', desc: 'CodePen front-end playground (official web app, embeddable).', url: 'https://codepen.io/pen/', publisher: 'CodePen', pricing: 'Free tier + Pro', auth: 'None required', mode: 'embed' },
    { id: 'stackblitz', name: 'StackBlitz', icon: 'terminal', color: G(['#1389fd', '#0b62bd']), cat: 'Programming & Development', desc: 'StackBlitz online IDE powered by WebContainers (embeddable).', url: 'https://stackblitz.com/', publisher: 'StackBlitz', pricing: 'Free tier + paid plans', auth: 'None required', mode: 'embed' },
    { id: 'github', name: 'GitHub', icon: 'globe', color: G(['#24292f', '#0d1117']), cat: 'Programming & Development', desc: 'GitHub code hosting (official web app).', url: 'https://github.com/', publisher: 'GitHub (Microsoft)', pricing: 'Free tier + paid plans', auth: 'GitHub account', mode: 'external' },
    { id: 'jsfiddle', name: 'JSFiddle', icon: 'code', color: G(['#1e293b', '#0f172a']), cat: 'Programming & Development', desc: 'JSFiddle web playground (embeddable).', url: 'https://jsfiddle.net/', publisher: 'JSFiddle', pricing: 'Free', auth: 'None required', mode: 'embed' },
    /* ---- Communication ---- */
    { id: 'gmail', name: 'Gmail', icon: 'external', color: G(['#ea4335', '#c5221f']), cat: 'Communication', desc: 'Gmail webmail (official app).', url: 'https://mail.google.com/u/0/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gmeet', name: 'Google Meet', icon: 'video', color: G(['#00832d', '#0e6b25']), cat: 'Communication', desc: 'Google Meet video meetings (official app).', url: 'https://meet.google.com/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'zoom', name: 'Zoom Web', icon: 'video', color: G(['#2d8cff', '#1c5fb8']), cat: 'Communication', desc: 'Zoom web client — join and start meetings.', url: 'https://zoom.us/', publisher: 'Zoom', pricing: 'Free tier + paid plans', auth: 'Zoom account (join often none)', mode: 'external' },
    { id: 'slack', name: 'Slack', icon: 'user', color: G(['#4a154b', '#2e0d2f']), cat: 'Communication', desc: 'Slack web app (official).', url: 'https://app.slack.com/client', publisher: 'Salesforce', pricing: 'Free tier + paid plans', auth: 'Slack workspace', mode: 'external' },
    { id: 'discord', name: 'Discord', icon: 'gamepad', color: G(['#5865f2', '#3c45a5']), cat: 'Communication', desc: 'Discord web client (official).', url: 'https://discord.com/app', publisher: 'Discord Inc.', pricing: 'Free + Nitro', auth: 'Discord account', mode: 'external' },
    { id: 'teams', name: 'Microsoft Teams', icon: 'user', color: G(['#6264a7', '#464775']), cat: 'Communication', desc: 'Microsoft Teams web app (official).', url: 'https://teams.microsoft.com/', publisher: 'Microsoft', pricing: 'Free tier + paid plans', auth: 'Microsoft account', mode: 'external' },
    /* ---- Project management ---- */
    { id: 'trello', name: 'Trello', icon: 'list', color: G(['#0079bf', '#005a8c']), cat: 'Project Management', desc: 'Trello boards (official web app).', url: 'https://trello.com/', publisher: 'Atlassian', pricing: 'Free tier + paid plans', auth: 'Trello/Atlassian account', mode: 'external' },
    { id: 'asana', name: 'Asana', icon: 'check', color: G(['#f06a6a', '#c94f4f']), cat: 'Project Management', desc: 'Asana work management (official web app).', url: 'https://app.asana.com/', publisher: 'Asana', pricing: 'Free tier + paid plans', auth: 'Asana account', mode: 'external' },
    { id: 'clickup', name: 'ClickUp', icon: 'check', color: G(['#7b68ee', '#5a4bc4']), cat: 'Project Management', desc: 'ClickUp productivity platform (official web app).', url: 'https://app.clickup.com/', publisher: 'ClickUp', pricing: 'Free tier + paid plans', auth: 'ClickUp account', mode: 'external' },
    { id: 'todoist', name: 'Todoist', icon: 'check', color: G(['#e44332', '#b52f20']), cat: 'Project Management', desc: 'Todoist task manager (official web app).', url: 'https://todoist.com/app/', publisher: 'Doist', pricing: 'Free tier + Pro', auth: 'Todoist account', mode: 'external' },
    { id: 'miro', name: 'Miro', icon: 'grid', color: G(['#ffd02f', '#e6a800']), cat: 'Project Management', desc: 'Miro collaborative whiteboard (official web app).', url: 'https://miro.com/app/', publisher: 'Miro', pricing: 'Free tier + paid plans', auth: 'Miro account', mode: 'external' },
    { id: 'monday', name: 'Monday.com', icon: 'list', color: G(['#ff3d57', '#c72a40']), cat: 'Project Management', desc: 'Monday.com work OS (official web app).', url: 'https://monday.com/', publisher: 'monday.com', pricing: 'Free trial + paid plans', auth: 'monday.com account', mode: 'external' },
    /* ---- PDF & documents ---- */
    { id: 'acrobat', name: 'Adobe Acrobat Online', icon: 'file', color: G(['#ec1c24', '#b3121a']), cat: 'PDF & Documents', desc: 'Adobe Acrobat online PDF tools (official).', url: 'https://www.adobe.com/acrobat/online.html', publisher: 'Adobe', pricing: 'Free tools + paid plans', auth: 'Adobe ID for some tools', mode: 'external' },
    { id: 'smallpdf', name: 'Smallpdf', icon: 'file', color: G(['#f44336', '#c62828']), cat: 'PDF & Documents', desc: 'Smallpdf PDF tools (official web app).', url: 'https://smallpdf.com/', publisher: 'Smallpdf', pricing: 'Free tier + Pro', auth: 'None required', mode: 'embed' },
    { id: 'ilovepdf', name: 'iLovePDF', icon: 'file', color: G(['#e5322d', '#b3211d']), cat: 'PDF & Documents', desc: 'iLovePDF online PDF tools (official web app).', url: 'https://www.ilovepdf.com/', publisher: 'iLovePDF', pricing: 'Free tier + Premium', auth: 'None required', mode: 'embed' },
    { id: 'dochub', name: 'DocHub', icon: 'edit', color: G(['#0f6fc6', '#0a4d8c']), cat: 'PDF & Documents', desc: 'DocHub PDF signing and editing (official web app).', url: 'https://www.dochub.com/', publisher: 'DocHub', pricing: 'Free tier + Pro', auth: 'DocHub/Google account', mode: 'external' },
    { id: 'pdfescape', name: 'PDFescape', icon: 'edit', color: G(['#e67e22', '#b35f13']), cat: 'PDF & Documents', desc: 'PDFescape online PDF editor (official web app).', url: 'https://www.pdfescape.com/web/pdfescape/', publisher: 'PDFescape (Caphyon)', pricing: 'Free tier + Premium', auth: 'None required', mode: 'embed' },
    /* ---- Google Workspace ---- */
    { id: 'gcalendar', name: 'Google Calendar', icon: 'calendar', color: G(['#4285f4', '#1a73e8']), cat: 'Google Workspace', desc: 'Google Calendar (official web app).', url: 'https://calendar.google.com/u/0/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gdrive', name: 'Google Drive', icon: 'globe', color: G(['#34a853', '#1a73e8']), cat: 'Google Workspace', desc: 'Google Drive web app. For deeper OS integration, connect Drive in Settings → Storage.', url: 'https://drive.google.com/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gphotos', name: 'Google Photos', icon: 'image', color: G(['#ea4335', '#4285f4']), cat: 'Google Workspace', desc: 'Google Photos (official web app).', url: 'https://photos.google.com/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gmaps', name: 'Google Maps', icon: 'globe', color: G(['#34a853', '#1a73e8']), cat: 'Google Workspace', desc: 'Google Maps (official web app).', url: 'https://maps.google.com/', publisher: 'Google', pricing: 'Free', auth: 'None required', mode: 'embed' },
    { id: 'gcontacts', name: 'Google Contacts', icon: 'user', color: G(['#4285f4', '#1a73e8']), cat: 'Google Workspace', desc: 'Google Contacts (official web app).', url: 'https://contacts.google.com/u/0/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gchat', name: 'Google Chat', icon: 'user', color: G(['#34a853', '#0f9d58']), cat: 'Google Workspace', desc: 'Google Chat (official web app).', url: 'https://chat.google.com/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gsites', name: 'Google Sites', icon: 'grid', color: G(['#4285f4', '#2264c7']), cat: 'Google Workspace', desc: 'Google Sites website builder (official web app).', url: 'https://sites.google.com/', publisher: 'Google', pricing: 'Free (Google account)', auth: 'Google account', mode: 'external' },
    { id: 'gvids', name: 'Google Vids', icon: 'video', color: G(['#ea4335', '#fbbc05']), cat: 'Google Workspace', desc: 'Google Vids video creator for Workspace (official web app).', url: 'https://vids.google.com/', publisher: 'Google', pricing: 'Workspace plans', auth: 'Google Workspace account', mode: 'external' },
  ];

  /* per-install admin allow-list (emails) — set via KV from the console or by editing ADMIN_EMAILS here */
  const ADMIN_EMAILS = [];
  function isAdmin() {
    const em = (State.user && (State.user.email || State.user.username) || '').toLowerCase();
    try { const extra = (KV._syncGet ? KV._syncGet('storeAdmins') : null) || []; return ADMIN_EMAILS.includes(em) || extra.includes(em); } catch (e) { return ADMIN_EMAILS.includes(em); }
  }

  /* catalog overrides (admin edits) merge on top of the built-in catalog */
  let overrides = {};
  async function loadOverrides() { try { overrides = (await KV.get('storeCatalogOverrides', {})) || {}; } catch (e) { overrides = {}; } }
  function catalog() {
    return CATALOG.map(a => overrides[a.id] ? Object.assign({}, a, overrides[a.id]) : a)
      .filter(a => overrides[a.id] ? overrides[a.id].enabled !== false : true);
  }
  function get(id) { return catalog().find(a => a.id === id) || null; }

  /* ---------- install/uninstall through the existing Apps registry ---------- */
  const REGISTERED = new Set();
  function register(ext) {
    if (REGISTERED.has(ext.id)) return;
    REGISTERED.add(ext.id);
    Apps.register({
      id: ext.id, name: ext.name, icon: ext.icon, color: ext.color,
      cat: ext.cat, desc: ext.desc, w: ext.mode === 'embed' ? 1000 : 860, h: 640, single: true, core: false,
      ext: true, hidden: true, // hidden until installed (desktop + Start filters hide:true)
      factory(body, win) {
        if (ext.mode === 'embed') {
          body.innerHTML = `<div class="app"><div class="app-bar"><b>${esc(ext.name)}</b><span style="font-size:11px;color:var(--text-3);flex:1;text-align:right">embedded official app · ${esc(ext.url)}</span>
            <button class="ibtn" data-a="ext" title="Open in a browser tab instead">${ic('external', 14)}</button></div>
            <iframe src="${esc(ext.url)}" style="flex:1;border:0;width:100%;background:#fff" referrerpolicy="no-referrer" allow="clipboard-read; clipboard-write"></iframe>
            <div data-a="hint" style="display:none;padding:10px;font-size:12.5px;color:var(--text-2)">This page appears blank because the service blocks embedding. <button class="btn sm" data-a="ext2">Open in a browser tab</button></div></div>`;
          const open = () => window.open(ext.url, '_blank', 'noopener');
          body.querySelector('[data-a=ext]').addEventListener('click', open);
          body.querySelector('[data-a=ext2]').addEventListener('click', open);
          const fr = body.querySelector('iframe');
          setTimeout(() => { try { if (!fr.contentDocument && !fr.contentWindow.length) body.querySelector('[data-a=hint]').style.display = 'block'; } catch (e) { /* cross-origin embed is fine */ } }, 3500);
        } else {
          body.innerHTML = `<div class="app"><div class="app-bar"><b>${esc(ext.name)}</b></div>
            <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:26px;text-align:center">
              <span class="tile" style="--tbg:${ext.color};width:64px;height:64px;border-radius:16px">${ic(ext.icon, 34)}</span>
              <div style="font-size:15px;font-weight:600">${esc(ext.name)}</div>
              <p style="max-width:420px;font-size:12.5px;color:var(--text-2)">${esc(ext.desc)}</p>
              <p style="max-width:420px;font-size:11.5px;color:var(--text-3)">${esc(ext.name)} runs as a real external application in its own browser tab — ${esc(ext.publisher || 'the provider')} does not allow embedding inside other apps. Your session opens on their official site.</p>
              <button class="btn primary" data-a="launch">${ic('external', 14)} Open ${esc(ext.name)}</button>
              <span style="font-size:11px;color:var(--text-3)">${esc(ext.url)}</span>
            </div></div>`;
          body.querySelector('[data-a=launch]').addEventListener('click', () => {
            window.open(ext.url, '_blank', 'noopener');
            Store.libraryMeta(ext.id, { lastOpenedAt: Date.now() });
            Notify.toast('Opened externally', `${ext.name} opened in a new browser tab. Return here anytime.`, 'external');
          });
        }
      },
    });
  }

  async function syncHidden() {
    const installed = await Apps.installedIds();
    for (const ext of catalog()) {
      register(ext);
      const app = Apps.get(ext.id);
      if (app) app.hidden = !installed.includes(ext.id);
    }
  }

  async function install(id) {
    const ext = get(id);
    if (!ext) { Notify.toast('Not in catalog', 'This application is not part of the official catalog.', 'alert'); return false; }
    if (await Apps.isInstalled(id)) { Notify.toast('Already installed', ext.name + ' is already in your library.', 'check'); return true; }
    const cur = await KV.get('installed', []);
    cur.push(id); await KV.set('installed', cur);
    await Store.libraryMeta(id, { installedAt: Date.now() });
    const app = Apps.get(id); if (app) app.hidden = false;
    await DesktopUI.render(); Taskbar.render();
    Notify.toast('App installed', `${ext.name} added to Start, desktop and your library.`, 'store');
    return true;
  }

  async function uninstall(id) {
    const ext = get(id);
    if (!ext) return;
    await KV.set('installed', (await KV.get('installed', [])).filter(i => i !== id));
    const app = Apps.get(id); if (app) app.hidden = true;
    WinMan.closeByApp(id);
    const pins = await KV.get('pinned', []);
    if (pins.includes(id)) { await KV.set('pinned', pins.filter(i => i !== id)); }
    await Taskbar.render(); await DesktopUI.render();
    Notify.toast('Uninstalled', `${ext.name} was removed. Registration and shortcuts only — their account and files are untouched.`, 'store');
  }

  /* launch through the central manager (respects mode) */
  function launch(id) {
    const ext = get(id);
    if (!ext) return;
    const app = Apps.get(id);
    if (!app) return;
    Apps.open(id);
    Store.libraryMeta(id, { lastOpenedAt: Date.now() });
  }

  return { CATALOG, catalog, get, register, syncHidden, install, uninstall, launch, isAdmin, loadOverrides, overrides: () => overrides, saveOverride: async (id, patch) => { overrides[id] = Object.assign({}, overrides[id] || {}, patch); await KV.set('storeCatalogOverrides', overrides); } };
})();
