/* ==================================================================
   CloudDesk — Universal Application Runtime + Store wiring (v3.10)

   Integration classifications (spec Part 4), now fully enforced:
     NATIVE_CLOUDDESK_APP  → Apps.register'd application (window manager)
     OFFICIAL_API          → provider adapter (CloudMgr) — real REST/OAuth
     EMBEDDED_WEB_APP      → WEB_APP_EMBED (framing officially allowed)
     EXTERNAL_CHROMIUM     → WEB_APP_FALLBACK compat screen (never bypasses CSP)
     UNSUPPORTED           → honest refusal with the exact reason
   ================================================================== */

/* 1) Native dispatch for Store catalogue entries. WEBAPPS previously treated
      everything as a webapp; NATIVE entries now route straight into the
      window manager instead of pretending to be embeds. */
(() => {
  const wrap = () => {
    if (!window.WEBAPPS || !WEBAPPS.open || WEBAPPS._nat) return;
    const orig = WEBAPPS.open.bind(WEBAPPS);
    WEBAPPS.open = function (app) {
      if (app && app.type === 'NATIVE' && app.nativeId) {
        if (!Apps.get(app.nativeId)) return;
        Apps.open(app.nativeId);
        return;
      }
      return orig(app);
    };
    WEBAPPS._nat = true;
  };
  wrap();
  document.addEventListener('DOMContentLoaded', wrap);
  setTimeout(wrap, 0);
})();

/* 2) Cloud Connections — the Connected Accounts manager as a first-class app. */
Apps.register({
  id: 'cloudmgr', name: 'Cloud Connections', icon: 'cloud', color: 'linear-gradient(135deg,#2f6feb,#59c2ff)',
  cat: 'Cloud Storage', core: true, w: 660, h: 560,
  desc: 'Connect Google Drive, OneDrive, Dropbox, Box and MEGA. Your files stay in YOUR accounts — CloudDesk stores only connection metadata, never tokens and never file contents. No Firebase Storage is used.',
  kw: 'cloud accounts connect drive onedrive dropbox box mega storage',
  factory(body, win, args) {
    body.innerHTML = `<div class="app" style="background:var(--win-bg)"><div style="overflow:auto;height:100%" data-a="cloudmgr"></div></div>`;
    const scr = body.querySelector('[data-a=cloudmgr]');
    scr.innerHTML = CloudMgr.appHtml();
    CloudMgr.wireApp(scr);
    const onChange = () => { scr.innerHTML = CloudMgr.appHtml(); CloudMgr.wireApp(scr); };
    document.addEventListener('cd-cloud-changed', onChange);
    win.onClose = () => document.removeEventListener('cd-cloud-changed', onChange);
  }
});

/* 3) Cloud Storage category in the Store — every entry truthfully classified.
     The three providers with real browser adapters are OFFICIAL_API integrations;
     Box and MEGA are UNSUPPORTED and say exactly why. */
(() => {
  const C = [
    { id: 'cloud-connections', name: 'Cloud Connections', cat: 'Cloud Storage', dev: 'CloudDesk', icon: 'cloud', color: 'linear-gradient(135deg,#2f6feb,#59c2ff)', type: 'NATIVE', nativeId: 'cloudmgr', compat: 'Native CloudDesk app — connects all providers', desc: 'Central Connected Accounts manager: connect/disconnect/reconnect each provider, see granted permissions and storage usage when the provider exposes it. Nothing is stored for you — capacity belongs to your own provider accounts.', kw: 'cloud accounts connections storage manager' },
    { id: 'cloud-google_drive', name: 'Google Drive (native connector)', cat: 'Cloud Storage', dev: 'Google / CloudDesk', icon: 'globe', color: 'linear-gradient(135deg,#fbbc05,#ea4335)', type: 'NATIVE', nativeId: 'cloudmgr', compat: 'OFFICIAL_API — Drive API v3 via Google OAuth 2.0 (drive.file scope)', desc: 'Browse, upload, download, create folders, rename and delete files in YOUR Google Drive through the official Drive API v3. Cross-provider transfers verified before completion. Needs a public OAuth Client ID (one-time setup inside the app).', kw: 'drive google files upload download' },
    { id: 'cloud-onedrive', name: 'OneDrive (native connector)', cat: 'Cloud Storage', dev: 'Microsoft / CloudDesk', icon: 'cloud', color: 'linear-gradient(135deg,#0364b8,#28a8ea)', type: 'NATIVE', nativeId: 'cloudmgr', compat: 'OFFICIAL_API — Microsoft Graph via MSAL PKCE (no secret)', desc: 'Browse and manage files in YOUR OneDrive through Microsoft Graph with the official Microsoft identity platform (PKCE popup, delegated Files.ReadWrite). Needs a public Client ID from an Entra app registration.', kw: 'onedrive microsoft files graph storage' },
    { id: 'cloud-dropbox', name: 'Dropbox (native connector)', cat: 'Cloud Storage', dev: 'Dropbox / CloudDesk', icon: 'cloud', color: 'linear-gradient(135deg,#0061ff,#3ea0ff)', type: 'NATIVE', nativeId: 'cloudmgr', compat: 'OFFICIAL_API — Dropbox OAuth 2.0 with PKCE', desc: 'Browse and manage files in YOUR Dropbox through the official Dropbox API with PKCE sign-in. Needs an App key from the Dropbox App Console.', kw: 'dropbox files storage upload' },
    { id: 'cloud-box', name: 'Box', cat: 'Cloud Storage', dev: 'Box', icon: 'folder', color: 'linear-gradient(135deg,#0061d5,#3aa0ff)', type: 'UNSUPPORTED_WEB', compat: 'UNSUPPORTED in the web build — Box token exchange requires a client secret', desc: 'Box offers no secret-free browser sign-in: its /oauth2/token endpoint requires client_secret, which must never ship in frontend code. CloudDesk refuses to fake this connection. A tiny backend exchange endpoint (documented in README §Providers) unlocks it.', kw: 'box cloud storage' },
    { id: 'cloud-mega', name: 'MEGA', cat: 'Cloud Storage', dev: 'MEGA', icon: 'cloud', color: 'linear-gradient(135deg,#d9272e,#ff5c5f)', type: 'UNSUPPORTED_WEB', compat: 'UNSUPPORTED in the web build — no official browser OAuth flow exists', desc: 'MEGA integrates via its Node/desktop SDK. A web page cannot connect without collecting your MEGA password, which CloudDesk will never do. Available only in the Electron desktop build (see desktop/ scaffold).', kw: 'mega cloud storage' }
  ];
  const existing = new Set(STORE_CATALOG.map(a => a.id));
  C.forEach(a => { if (!existing.has(a.id)) STORE_CATALOG.push(a); });
})();

/* 4) UNSUPPORTED_WEB handling in the launcher: show the honest reason,
     never a fake install button. */
(() => {
  const wrap = () => {
    if (!window.WEBAPPS || !WEBAPPS.open || WEBAPPS._unsup) return;
    const orig = WEBAPPS.open.bind(WEBAPPS);
    WEBAPPS.open = function (app) {
      if (app && app.type === 'UNSUPPORTED_WEB') {
        Modal.open({
          title: app.name + ' — not available here',
          body: `<div style="font-size:12.5px;line-height:1.6"><p><b>Honest status:</b> ${esc(app.compat)}</p><p style="color:var(--text-3)">${esc(app.desc)}</p><p style="color:var(--text-3)">There is no install button for this entry by design — marking it "Installed" or "Working" would be false.</p></div>`,
          buttons: [{ label: 'Close' }]
        });
        return;
      }
      return orig(app);
    };
    WEBAPPS._unsup = true;
  };
  wrap();
  document.addEventListener('DOMContentLoaded', wrap);
  setTimeout(wrap, 0);
})();
