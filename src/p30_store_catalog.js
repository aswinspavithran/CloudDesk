/* ==================================================================
   CloudDesk v3.6 — Complete Store catalogue & application integration
   ~40 official web applications across 8 categories with HONEST
   integration types and compatibility labels. One generic 'webapp'
   launcher: embed attempt with timeout detection → in-window
   compatibility screen offering CloudDesk Browser or external open.
   Never bypasses X-Frame-Options/CSP. Admin Store Management edits
   Firestore `storeApps/{id}` overrides (featured/hidden/url/category).
   ================================================================== */

/* integration types:
   WEB_APP_EMBED     — site officially allows framing (rare)
   WEB_APP_FALLBACK  — site blocks framing: in-window compat screen with
                       CloudDesk Browser / external open choices
   NATIVE            — built-in CloudDesk application               */
const STORE_CATALOG = [
  // Communication
  { id: 'whatsapp', name: 'WhatsApp Web', cat: 'Communication', url: 'https://web.whatsapp.com/', dev: 'Meta', icon: 'message', color: 'linear-gradient(135deg,#25d366,#128c7e)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official WhatsApp Web: messaging, groups, files and voice notes after QR pairing. CloudDesk never recreates WhatsApp or touches unofficial APIs; sessions stay in your real browser profile.', kw: 'whatsapp messenger chat meta' },
  { id: 'telegram', name: 'Telegram Web', cat: 'Communication', url: 'https://web.telegram.org/', dev: 'Telegram FZ-LLC', icon: 'send', color: 'linear-gradient(135deg,#2aabee,#226db7)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Telegram Web client. CloudDesktop opens it in its own window with a secure fallback when embedding is refused.', kw: 'telegram chat messaging' },
  { id: 'discord', name: 'Discord', cat: 'Communication', url: 'https://discord.com/app', dev: 'Discord Inc.', icon: 'message', color: 'linear-gradient(135deg,#5865f2,#3c45a5)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Discord web app for communities, voice and chat.', kw: 'discord voice community gaming' },
  { id: 'slack', name: 'Slack', cat: 'Communication', url: 'https://app.slack.com/', dev: 'Salesforce', icon: 'message', color: 'linear-gradient(135deg,#4a154b,#611f69)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Slack web app for team messaging and channels.', kw: 'slack teams work chat channels' },
  { id: 'teams', name: 'Microsoft Teams', cat: 'Communication', url: 'https://teams.microsoft.com/', dev: 'Microsoft', icon: 'users', color: 'linear-gradient(135deg,#5059c9,#4b53bc)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Microsoft Teams web client for meetings, chat and collaboration.', kw: 'teams microsoft meetings office' },
  // Google Workspace
  { id: 'gdocs', name: 'Google Docs', cat: 'Google Workspace', url: 'https://docs.google.com/', dev: 'Google', icon: 'book', color: 'linear-gradient(135deg,#4285f4,#3367d6)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Google Docs: documents with real-time collaboration. Sign in with your Google account inside the app window.', kw: 'docs google word documents writing' },
  { id: 'gsheets', name: 'Google Sheets', cat: 'Google Workspace', url: 'https://sheets.google.com/', dev: 'Google', icon: 'table', color: 'linear-gradient(135deg,#0f9d58,#0b8043)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Google Sheets: spreadsheets, formulas and charts.', kw: 'sheets google excel spreadsheet' },
  { id: 'gslides', name: 'Google Slides', cat: 'Google Workspace', url: 'https://slides.google.com/', dev: 'Google', icon: 'presentation', color: 'linear-gradient(135deg,#f4b400,#e8a000)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Google Slides: presentations and decks.', kw: 'slides google powerpoint presentation' },
  { id: 'gdrive', name: 'Google Drive', cat: 'Google Workspace', url: 'https://drive.google.com/', dev: 'Google', icon: 'hard-drive', color: 'linear-gradient(135deg,#fbbc04,#f29900)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Google Drive web UI. CloudDesk also has a native Drive connector (Settings → Accounts).', kw: 'drive google storage files cloud' },
  { id: 'gcal', name: 'Google Calendar', cat: 'Google Workspace', url: 'https://calendar.google.com/', dev: 'Google', icon: 'clock', color: 'linear-gradient(135deg,#4285f4,#2b6ce0)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Google Calendar: events, reminders and schedules.', kw: 'calendar google events schedule' },
  { id: 'gmail', name: 'Gmail', cat: 'Google Workspace', url: 'https://mail.google.com/', dev: 'Google', icon: 'mail', color: 'linear-gradient(135deg,#ea4335,#d33d2f)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Gmail web client.', kw: 'gmail google mail email inbox' },
  { id: 'gmeet', name: 'Google Meet', cat: 'Google Workspace', url: 'https://meet.google.com/', dev: 'Google', icon: 'video', color: 'linear-gradient(135deg,#00897b,#00796b)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Google Meet: video meetings. Camera/mic permissions are requested by Meet itself.', kw: 'meet google video call meeting' },
  { id: 'gforms', name: 'Google Forms', cat: 'Google Workspace', url: 'https://forms.google.com/', dev: 'Google', icon: 'clipboard', color: 'linear-gradient(135deg,#673ab7,#5e35b1)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Google Forms: surveys and quizzes.', kw: 'forms google survey quiz' },
  // Microsoft Office
  { id: 'mword', name: 'Microsoft Word Online', cat: 'Microsoft Office', url: 'https://www.office.com/launch/word', dev: 'Microsoft', icon: 'book', color: 'linear-gradient(135deg,#2b579a,#1e3f75)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Word for the web with your Microsoft account.', kw: 'word microsoft office document' },
  { id: 'mexcel', name: 'Microsoft Excel Online', cat: 'Microsoft Office', url: 'https://www.office.com/launch/excel', dev: 'Microsoft', icon: 'table', color: 'linear-gradient(135deg,#217346,#175c36)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Excel for the web.', kw: 'excel microsoft spreadsheet office' },
  { id: 'mppt', name: 'Microsoft PowerPoint Online', cat: 'Microsoft Office', url: 'https://www.office.com/launch/powerpoint', dev: 'Microsoft', icon: 'presentation', color: 'linear-gradient(135deg,#d24726,#a83211)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official PowerPoint for the web.', kw: 'powerpoint microsoft slides office' },
  { id: 'onedrive', name: 'Microsoft OneDrive', cat: 'Microsoft Office', url: 'https://onedrive.live.com/', dev: 'Microsoft', icon: 'hard-drive', color: 'linear-gradient(135deg,#0364b8,#024a8c)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official OneDrive web UI.', kw: 'onedrive microsoft storage cloud' },
  { id: 'outlook', name: 'Microsoft Outlook', cat: 'Microsoft Office', url: 'https://outlook.live.com/', dev: 'Microsoft', icon: 'mail', color: 'linear-gradient(135deg,#0078d4,#005a9e)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Outlook mail and calendar.', kw: 'outlook microsoft mail email calendar' },
  { id: 'onenote', name: 'Microsoft OneNote', cat: 'Microsoft Office', url: 'https://www.office.com/launch/onenote', dev: 'Microsoft', icon: 'book', color: 'linear-gradient(135deg,#7719aa,#5c1285)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official OneNote for the web.', kw: 'onenote microsoft notes office' },
  // Design
  { id: 'canva', name: 'Canva', cat: 'Design', url: 'https://www.canva.com/', dev: 'Canva Pty Ltd', icon: 'palette', color: 'linear-gradient(135deg,#00c4cc,#7d2ae8)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Canva: graphics, presentations and social media design.', kw: 'canva design graphics poster' },
  { id: 'figma', name: 'Figma', cat: 'Design', url: 'https://www.figma.com/', dev: 'Figma Inc.', icon: 'palette', color: 'linear-gradient(135deg,#a259ff,#f24e1e)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Figma: interface design and prototyping (files can also be embedded via Figma\u2019s official embed URLs).', kw: 'figma design ui prototype' },
  { id: 'photopea', name: 'Photopea', cat: 'Design', url: 'https://www.photopea.com/', dev: 'Ivan Kutskir', icon: 'image', color: 'linear-gradient(135deg,#18a0fb,#0d7cd4)', type: 'WEB_APP_EMBED', compat: 'Embeds officially — runs inside the CloudDesk window', desc: 'Free online Photoshop-style editor that officially permits embedding. Opens INSIDE a CloudDesk window.', kw: 'photopea photoshop image editor psd' },
  { id: 'adobeexpress', name: 'Adobe Express', cat: 'Design', url: 'https://www.adobe.com/express/', dev: 'Adobe', icon: 'palette', color: 'linear-gradient(135deg,#ff3366,#c91952)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Adobe Express: quick graphics and videos.', kw: 'adobe express design graphics' },
  // Development
  { id: 'github', name: 'GitHub', cat: 'Development', url: 'https://github.com/', dev: 'GitHub / Microsoft', icon: 'code', color: 'linear-gradient(135deg,#24292f,#0d1117)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official GitHub: repositories, pull requests and code hosting.', kw: 'github git code repositories' },
  { id: 'stackblitz', name: 'StackBlitz', cat: 'Development', url: 'https://stackblitz.com/', dev: 'StackBlitz Inc.', icon: 'code', color: 'linear-gradient(135deg,#1263fa,#0a4bd0)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding by default — compatibility screen', desc: 'Online IDE for web projects; runs Node in the browser.', kw: 'stackblitz ide code node online' },
  { id: 'codepen', name: 'CodePen', cat: 'Development', url: 'https://codepen.io/', dev: 'CodePen', icon: 'code', color: 'linear-gradient(135deg,#1e1f26,#33363f)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Front-end playground for HTML/CSS/JS experiments.', kw: 'codepen html css js playground' },
  { id: 'replit', name: 'Replit', cat: 'Development', url: 'https://replit.com/', dev: 'Replit', icon: 'code', color: 'linear-gradient(135deg,#f26207,#d9500a)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Cloud IDE supporting many languages.', kw: 'replit ide code online compiler' },
  { id: 'jsfiddle', name: 'JSFiddle', cat: 'Development', url: 'https://jsfiddle.net/', dev: 'JSFiddle', icon: 'code', color: 'linear-gradient(135deg,#0a8f4c,#076b3a)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'JavaScript test playground.', kw: 'jsfiddle javascript playground test' },
  // Entertainment
  { id: 'youtube', name: 'YouTube', cat: 'Entertainment', url: 'https://www.youtube.com/', dev: 'Google', icon: 'video', color: 'linear-gradient(135deg,#ff0000,#cc0000)', type: 'WEB_APP_FALLBACK', compat: 'Main site blocks embedding — compatibility screen (videos also open via the native CloudDesk Videos app using official embeds)', desc: 'Official YouTube. CloudDesk\u2019s native Videos app already embeds YouTube videos through YouTube\u2019s official /embed player.', kw: 'youtube video watch google' },
  { id: 'spotify', name: 'Spotify Web Player', cat: 'Entertainment', url: 'https://open.spotify.com/', dev: 'Spotify AB', icon: 'music', color: 'linear-gradient(135deg,#1db954,#169c46)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Spotify web player (an official embed player exists for single tracks/playlists).', kw: 'spotify music audio player' },
  { id: 'twitch', name: 'Twitch', cat: 'Entertainment', url: 'https://www.twitch.tv/', dev: 'Amazon', icon: 'video', color: 'linear-gradient(135deg,#9146ff,#772ce8)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Twitch: live streaming (official player embeds exist for channels).', kw: 'twitch stream live gaming' },
  // Cloud Storage
  { id: 'dropbox', name: 'Dropbox', cat: 'Cloud Storage', url: 'https://www.dropbox.com/', dev: 'Dropbox Inc.', icon: 'hard-drive', color: 'linear-gradient(135deg,#0061ff,#0052d9)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Dropbox web UI.', kw: 'dropbox storage files cloud sync' },
  { id: 'box', name: 'Box', cat: 'Cloud Storage', url: 'https://www.box.com/', dev: 'Box Inc.', icon: 'hard-drive', color: 'linear-gradient(135deg,#0061d5,#0046a3)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Box cloud content management.', kw: 'box storage enterprise files' },
  { id: 'mega', name: 'MEGA', cat: 'Cloud Storage', url: 'https://mega.io/', dev: 'Mega Limited', icon: 'hard-drive', color: 'linear-gradient(135deg,#d9272e,#b01f25)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official MEGA end-to-end encrypted cloud storage.', kw: 'mega encrypted storage cloud' },
  // Utilities
  { id: 'notion', name: 'Notion', cat: 'Utilities', url: 'https://www.notion.so/', dev: 'Notion Labs', icon: 'book', color: 'linear-gradient(135deg,#111111,#333333)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Notion: docs, wikis and project management.', kw: 'notion notes wiki docs workspace' },
  { id: 'trello', name: 'Trello', cat: 'Utilities', url: 'https://trello.com/', dev: 'Atlassian', icon: 'clipboard', color: 'linear-gradient(135deg,#0079bf,#005e91)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Trello boards for task management.', kw: 'trello kanban tasks atlassian' },
  { id: 'todoist', name: 'Todoist', cat: 'Utilities', url: 'https://todoist.com/', dev: 'Doist', icon: 'check', color: 'linear-gradient(135deg,#e44332,#bc2f20)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Todoist task manager.', kw: 'todoist tasks todo productivity' },
  { id: 'miro', name: 'Miro', cat: 'Utilities', url: 'https://miro.com/', dev: 'Miro', icon: 'grid', color: 'linear-gradient(135deg,#ffd02f,#e6b800)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official Miro collaborative whiteboard.', kw: 'miro whiteboard brainstorm collaboration' },
  { id: 'deepl', name: 'DeepL Translator', cat: 'Utilities', url: 'https://www.deepl.com/translator', dev: 'DeepL SE', icon: 'globe', color: 'linear-gradient(135deg,#0f2b46,#1a4a75)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official DeepL translation service.', kw: 'deepl translate language translation' },
  { id: 'removebg', name: 'Remove.bg', cat: 'Utilities', url: 'https://www.remove.bg/', dev: 'Kaleido AG', icon: 'image', color: 'linear-gradient(135deg,#4a90d9,#2f6fae)', type: 'WEB_APP_FALLBACK', compat: 'Blocks embedding — opens via compatibility screen', desc: 'Official remove.bg background remover.', kw: 'removebg background remover image' },
];

/* ---------- generic web-app launcher (single window per app) ---------- */
const WEBAPPS = {
  open(app) {
    const embeddable = app.type === 'WEB_APP_EMBED';
    Apps.register({
      id: app.id, name: app.name, icon: app.icon, color: app.color, cat: app.cat,
      desc: app.desc + ' Publisher: ' + app.dev + '. Integration: ' + app.type + '. ' + app.compat,
      w: 980, h: 660, single: true, ext: true, compat: app.compat, kw: app.kw, url: app.url,
      factory(body, win) {
        body.innerHTML = `<div class="app webapp-host" style="padding:0"></div>`;
        const host = body.querySelector('.webapp-host');
        if (embeddable) {
          // site officially permits framing — render it directly
          host.innerHTML = `<iframe src="${esc(app.url)}" style="flex:1;width:100%;border:0;background:#fff" referrerpolicy="no-referrer-when-downgrade" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"></iframe>
            <div class="wa-status">${ic('check', 12)} ${esc(app.name)} runs inside CloudDesk (official embedding permitted).</div>`;
          return;
        }
        // honest compatibility screen — the site refuses framing
        host.innerHTML = `<div class="app" style="align-items:center;justify-content:center;text-align:center;gap:12px;padding:24px">
          <span class="tile" style="width:56px;height:56px;border-radius:14px;background:${app.color}">${ic(app.icon, 26)}</span>
          <h3 style="margin:0;font-size:16px">${esc(app.name)}</h3>
          <p style="max-width:430px;font-size:12.5px;line-height:1.7;color:var(--text-2)">${esc(app.dev)} does not permit this site to be displayed inside other apps (${esc(app.compat)}). CloudDesk respects that and never bypasses site security. Choose how to open the official app:</p>
          <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center">
            <button class="btn primary" data-a="ext">${ic('external', 13)} Open in a new browser tab</button>
            <button class="btn" data-a="try">${ic('globe', 13)} Try in CloudDesk Browser</button>
          </div>
          <p style="font-size:11px;color:var(--text-3);max-width:430px">Your sign-in session lives in your real browser profile — CloudDesk never stores third-party credentials. If the site starts allowing embedding, the Try option will work automatically.</p>
        </div>`;
        host.querySelector('[data-a=ext]').addEventListener('click', () => window.open(app.url, '_blank', 'noopener'));
        host.querySelector('[data-a=try]').addEventListener('click', () => Apps.open('browser', { url: app.url }));
      },
    });
  },
};

/* register the whole catalogue through the generic launcher */
function initStoreCatalog() {
  STORE_CATALOG.forEach(app => WEBAPPS.open(app));
  // mark featured/recent for the store landing
  window.CD_STORE_CATALOG = STORE_CATALOG;
}

/* ---------- Admin Store Management: Firestore overrides ---------- */
const StoreAdmin = {
  async loadOverrides() {
    try {
      const s = await Cloud.db.collection('storeApps').get();
      return s.docs.map(d => ({ id: d.id, ...d.data() }));
    } catch (e) { return []; }
  },
  async saveOverride(id, patch) {
    await Cloud.db.collection('storeApps').doc(id).set(patch, { merge: true });
    try { await Cloud.db.collection('auditLog').add({ actor: State.user.id, action: 'store.override', target: id, patch, at: firebase.firestore.FieldValue.serverTimestamp() }); } catch (e) { /* optional */ }
  },
};

function initStoreAdminView() {
  // add "Store" section into the Admin Portal sidebar + view
  document.addEventListener('cd-desktop-ready', () => {
    const portal = () => {
      const w = WinMan.allWins.find(x => x.appId === 'adminportal');
      if (!w || w.el.querySelector('[data-v=store]')) return;
      const side = w.el.querySelector('.ad-side');
      const row = el('div', 'side-row');
      row.dataset.v = 'store';
      row.innerHTML = ic('store', 14) + '<span>Store Management</span>';
      side.appendChild(row);
      row.addEventListener('click', async () => {
        w.el.querySelectorAll('.ad-side .side-row').forEach(r2 => r2.classList.toggle('on', r2 === row));
        const main = w.el.querySelector('[data-a=main]');
        const overrides = await StoreAdmin.loadOverrides();
        const ovById = Object.fromEntries(overrides.map(o => [o.id, o]));
        main.innerHTML = `<h2 style="margin:0 0 12px;font-size:18px">Store Management</h2>
          <p style="font-size:12px;color:var(--text-3);margin:0 0 10px">Built-in catalogue (${STORE_CATALOG.length} apps) with per-listing overrides stored on Firestore. New custom listings need the backend catalogue function — overrides can feature, hide, re-categorize or re-URL any built-in app.</p>
          <div data-a="rows"></div>`;
        main.querySelector('[data-a=rows]').innerHTML = STORE_CATALOG.map(a => {
          const o = ovById[a.id] || {};
          return `<div class="ctx-item" style="border:1px solid var(--stroke);border-radius:8px;padding:8px 10px;margin-bottom:6px;flex-wrap:wrap">
            <span class="tile" style="width:26px;height:26px;border-radius:7px;background:${a.color}">${ic(a.icon, 13)}</span>
            <b style="font-size:12.5px;margin-left:8px">${esc(a.name)}</b>
            <small style="color:var(--text-3);margin-left:6px">${esc(a.cat)} · ${esc(a.type)}</small>
            <span style="flex:1"></span>
            <button class="btn sm ${o.featured ? 'primary' : ''}" data-f="${a.id}">${o.featured ? 'Featured' : 'Feature'}</button>
            <button class="btn sm ${o.hidden ? 'danger' : ''}" data-h="${a.id}">${o.hidden ? 'Hidden' : 'Hide'}</button>
            <button class="btn sm" data-u="${a.id}">URL</button>
          </div>`;
        }).join('');
        main.querySelectorAll('[data-f]').forEach(b2 => b2.addEventListener('click', async () => {
          const id2 = b2.dataset.f;
          await StoreAdmin.saveOverride(id2, { featured: !((ovById[id2] || {}).featured) });
          Notify.toast('Saved', 'Featured flag updated.', 'check'); row.click();
        }));
        main.querySelectorAll('[data-h]').forEach(b2 => b2.addEventListener('click', async () => {
          const id2 = b2.dataset.h;
          await StoreAdmin.saveOverride(id2, { hidden: !((ovById[id2] || {}).hidden) });
          Notify.toast('Saved', 'Visibility updated.', 'check'); row.click();
        }));
        main.querySelectorAll('[data-u]').forEach(b2 => b2.addEventListener('click', () => {
          const id2 = b2.dataset.u;
          Modal.open({
            title: 'Change URL — ' + id2,
            body: `<input class="input" id="sa-url" placeholder="https://official-url" value="${esc((ovById[id2] || {}).url || (STORE_CATALOG.find(x => x.id === id2) || {}).url || '')}">`,
            buttons: [
              { label: 'Cancel', onClick: c => c() },
              { label: 'Save', primary: true, onClick: async (c, m) => {
                const url = m.querySelector('#sa-url').value.trim();
                if (!/^https:\/\/.+/.test(url)) return Notify.toast('Invalid URL', 'Use an official https URL.', 'alert');
                await StoreAdmin.saveOverride(id2, { url });
                c(); Notify.toast('Saved', 'Listing URL updated.', 'check');
              } },
            ],
          });
        }));
      });
    };
    // observe admin portal windows being created
    new MutationObserver(() => portal()).observe(document.body, { childList: true, subtree: true });
  });
}

/* store UI consumes admin overrides: hide hidden listings, featured first */
function initStoreOverrides() {
  const storeApp = Apps.get('store');
  if (!storeApp) return;
  const orig = storeApp.factory;
  storeApp.factory = async function (body, win, args) {
    await orig.call(this, body, win, args);
    try {
      if (!(Cloud && Cloud.ok)) return;
      const overrides = await StoreAdmin.loadOverrides();
      const hidden = overrides.filter(o => o.hidden).map(o => o.id);
      const featured = overrides.filter(o => o.featured).map(o => o.id);
      // hide hidden cards
      body.querySelectorAll('[data-app]').forEach(card => {
        if (hidden.includes(card.dataset.app)) card.style.display = 'none';
      });
      // featured badge + reorder featured to top of their grid
      const grids = [...body.querySelectorAll('[data-a=grid], .st-grid, [data-a=list]')];
      grids.forEach(g => {
        const cards = [...g.querySelectorAll('[data-app]')].filter(c => featured.includes(c.dataset.app));
        cards.forEach(c => { g.insertBefore(c, g.firstChild); const b = c.querySelector('.st-badge'); if (b) b.remove(); const badge = el('span', 'st-badge'); badge.textContent = 'Featured'; badge.style.cssText = 'position:absolute;top:6px;right:6px;font-size:9px;background:var(--accent,#2f6feb);color:#fff;border-radius:99px;padding:2px 7px'; c.style.position = 'relative'; c.appendChild(badge); });
      });
    } catch (e) { /* overrides optional */ }
  };
}

/* boot */
(function () {
  const ready = () => { try { initStoreCatalog(); initStoreAdminView(); initStoreOverrides(); } catch (e) { console.warn('[v3.6] store init:', e); } };
  if (document.readyState !== 'loading') ready();
  else document.addEventListener('DOMContentLoaded', ready);
})();
