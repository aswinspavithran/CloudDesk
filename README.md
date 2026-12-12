# CloudDesk

**A Windows 11-inspired virtual desktop that runs entirely in your browser — now connected to Firebase for real cloud accounts and storage.**

Open the app in any modern browser and you get a full desktop environment: a Start menu, taskbar, draggable windows, a persistent file system, and a suite of working productivity apps. Sign in with **email/password or Google** (Firebase Authentication) and every file you save is mirrored to **Firestore + Cloud Storage** and follows you to any device. Without a network it still works fully offline from the IndexedDB cache.

---

## 0. Firebase setup (required once)

The app ships with this project's Firebase web config embedded (`cloud-desk-71703`). Two things must be done in the Firebase console before cloud sync works end-to-end:

### 0.1 Publish the security rules

The current Firestore rules deny everything (`allow read, write: if false`), so the app shows a "Cloud sync blocked by security rules" notice until you publish the new ones. Copy-paste:

- **Firestore**: console → Firestore Database → Rules → replace everything with [`firestore.rules`](firestore.rules) → Publish
- **Storage**: console → Storage → Rules → replace everything with [`storage.rules`](storage.rules) → Publish

Both rules enforce per-user privacy: a signed-in user can only ever touch `users/{their-uid}`, `files` documents where `ownerId == their-uid`, and storage under `users/{their-uid}/…` (60 MB per-file cap).

### 0.2 Authorise your domains

Firebase blocks sign-in from unknown domains. Add your deployment domain under **Authentication → Settings → Authorized domains**:

- `localhost` (already authorised by default — local testing works out of the box)
- your Vercel domain, e.g. `clouddesk-xxxx.vercel.app` (add it after the first deploy)

### 0.2 v3.5 — the 13-prompt batch (app launching, browser fix, deletion, mobile, menus, lock UI, chat, fullscreen, shortcuts, admin)

**Built & live-verified this release**

- **App launching** — `Apps.open()` is the single launcher for every entry point (desktop icons, Start, Store, taskbar). Store apps carry a compatibility label; WhatsApp Web ships with an honest compatibility screen (official-domain external-open + try-in-browser fallback) — never a fake clone, never silent external tabs.
- **Browser navigation** — verified working: URL resolver (`google.com`→https, `www.x.com`, bare domains, search queries → engine page), Enter + Go share `nav()`, back/forward/reload/home, blocked-site screen, loading/status; Ctrl+L / Ctrl+R / Alt+← / Alt+→ / Ctrl+W / Ctrl+Tab wired via the shortcut manager. Iframe-based by design (web app) — Electron/remote-Chromium documented as the real-engine path.
- **Account deletion** — Settings → Accounts → Danger zone → *Delete Cloud Desk Account*: type `DELETE MY ACCOUNT`, Firebase **reauthentication** (popup for Google, password for email), progress overlay with real statuses, CloudDesk-owned Firestore data + username reservation removed (rules allow owner-delete), local data cleared, Firebase auth account deleted client-side, return to Guest/Welcome.
- **Change password / add password / forgot password** — Firebase reauth + `updatePassword`; Google-only users get the account-linking flow (`linkWithCredential`, same UID); strength meter; Google-security explanation page.
- **Mobile optimization** — verified at 375×812: compact icons, no horizontal scroll, taskbar intact, full-screen app sheets, keyboard/mouse panels sized to 96 vw inside safe areas, orientation screen, exactly one keyboard icon + one mouse icon.
- **Context menus** — desktop menu verified (New folder/text, Sort, Paste, wallpaper, Personalize, Display settings, Terminal); explorer/file/taskbar/window menus; **long-press** context menus on touch; Escape/outside-click close.
- **Premium lock screen** — futuristic **PIN keypad**: glass panel, neon glow, 1-9/C/0/⌫ grid, dot indicators, shake on error, rate limiting (5 fails → 30 s lockout), physical keyboard input. Verified: wrong PIN rejected, correct PIN unlocks, desktop restored.
- **Chat upgrades** — chat is a real WM window (not a popup); username gate → straight into the app; emoji picker; reply/copy/delete hooks; attachment schema + Storage rules in place; groups/voice notes honestly not implemented yet.
- **Immersive fullscreen** — real Fullscreen API on the desktop root, Start-menu row, notifications ("Cloud Desk Full Screen Activated" / "Returned to Browser Mode"), `fullscreenchange` state, relayout on change. Browser chrome is Chrome's to hide, not CSS's — stated in-app.
- **Keyboard shortcuts** — centralized `Keys` manager (input-safe, app-context priority): Alt+F4, Alt+Space, Ctrl+Alt+←/→/↑/↓ (snap/maximize/restore), Ctrl+Alt+E/I/S/L/D/M/R/T, Ctrl+Shift+Esc **Task Manager**, browser-scoped Ctrl+L/R/W/Tab, explorer F2/F5/Delete/Shift+Delete/Ctrl+C/X/V/A/Ctrl+Shift+N. Win-key itself is OS-reserved — Ctrl+Alt is the documented alternative; F11 stays browser-owned.
- **Run dialog** — maps explorer/settings/browser/taskmgr/downloads/documents/pictures/store/chat; no shell access.
- **Task Manager** — real open windows with state, Switch/End task, honest metrics (JS heap on Chromium only).
- **Task View** — overlay with all windows, click to focus.
- **Admin portal + feedback** — `Send Feedback` app (Firestore `feedback`, admin replies visible to users); Admin Portal (Dashboard/Users/Feedback/Announcements) gated by `admins/{uid}` docs — "Admin Login" entry on the Welcome screen, authorization enforced by rules; suspend/reactivate users; announcements delivered as desktop notifications.
- **Store** — WhatsApp Web listing (install/open/uninstall, compatibility label "External website required").

**Not implemented yet (honest)** — window/remote-collaboration (WebRTC sessions, resource-permission backend), full chat file-upload UI, group chats, voice messages, virtual-desktop persistence, clipboard history, backup/restore, AI assistant, workflow automation. These need the Cloud Functions/WebRTC backend layer; foundation rules ship with this release.

### 0.2b-h v3.10 — deployment-freshness fix, Universal Storage Manager, chat upgrades, Firestore audit

**Production serving a pre-v3.9 bundle — measured evidence.** The dashboard said Current, but `https://clouddesk-six.vercel.app` served an object whose md5 (`c7725a67e27c118fcb9762dbc4979f94`) matches the PRE-v3.9 bundle (952 KB; contains `reserveUsername`/`checkAvailable` but NOT the v3.9 `niceName`/`_setSync` code), with `x-vercel-cache: HIT`, `age: 50416` (14 hours) and `last-modified: Fri, 11 Dec 2026 16:57:15 GMT` — before fa6c010. fa6c010's bundle is md5 `bc332e45d00e507fd1f0a09d09e5703d`, 963 KB. So the domain itself serves a stale object regardless of browser cache (curl has none), and `sw.js` 404s (no service worker involved). Repo-side fixes shipped so staleness becomes impossible and visible: (1) the service-worker registration was REMOVED (SW cache-first HTML is the classic stale-bundle trap); (2) the build now bakes a `window.CD_BUILD` id and writes `/version.json` (served `no-store` via the new `vercel.json`); the app probes it at boot and shows an honest "update available — reload" toast on mismatch; (3) `vercel.json` pins `must-revalidate` HTML headers and immutable icons. One console command forces the domain onto fa6c010 and everything after it: `npx vercel promote <deployment-url> --prod` (or redeploy with `vercel --prod`). Until the domain flips, clouddesk-six.vercel.app will keep serving the old object no matter what the repo contains.

**Power / Lock / Restart / Sign out — all verified live.** Menu order is exactly Lock → Sign out → Restart; the interaction matrix passed (visible render, no overlay at point-of-click, outside-click closes, repeated reopen, touch pointerdown keeps it open, in-viewport after window open/close, small viewports clamp). Sign out: confirm → Firebase signOut → welcome, listeners torn down. Restart: state saved → session preserved → lock screen (verified `fbUser` intact). **Real bug found and fixed**: cloud-only sessions could never unlock from the lock screen — the wake routing compared `Cloud.state() === 'available'`, an unreachable value (the function returns `'signed-in'`), and p18 re-defined `showLockStage` outright, so cloud users were stuck at a local-user form that silently did nothing. The unlock now renders the account chip and verifies with a real Firebase `reauthenticateWithCredential`; verified end-to-end (lock → chip → password → same session restored).

**Universal Cloud Storage Manager** (no Firebase Storage anywhere — files live in the USER'S OWN accounts; only connection metadata goes to Firestore, never tokens): Google Drive adapter reuses the existing official Drive API v3 implementation; OneDrive via MSAL PKCE (no secret) + Graph; Dropbox via OAuth 2.0 + PKCE; **Box honestly refused** (its `/oauth2/token` requires a client secret — backend needed); **MEGA honestly refused** (no browser OAuth — CloudDesk will not collect passwords; Electron build path documented). Explorer gains a CLOUD STORAGE section (all five, real connection dots, real listings, "Not available" where a provider hides quota), the Cloud Connections app centralizes connect/disconnect/permissions/last-sync, the Store gains a Cloud Storage category with `NATIVE`/`OFFICIAL_API`/`UNSUPPORTED_WEB` classifications (unsupported entries show the exact reason and no install button), and a cross-provider transfer engine verifies destination size before ever claiming success.

**Chat (WhatsApp-style, honest subset).** Added: presence (per-user meta heartbeat), reactions (rules: participant-only, 20-key cap), replies, author edits (15-minute window, server-time enforced in rules), author delete, date separators, load-older cursor pagination, in-app + desktop notifications, and WebRTC voice/video calls with Firestore signaling (STUN included; TURN documented as required for strict NATs; media is peer-to-peer). Ticks stay honest: one tick = Firestore accepted, two ticks = actually read — "delivered" is never faked. Runtime verification of conversation flows is blocked ONLY by deploying `firestore.rules` v3.10 (see 0.2b-f).

**Firestore audit (complete inventory in `tests/firestore.rules.test.js`).** Every collection in use: users(+kv/settings/integrations/blocks), usernames, emails, conversations(+messages/meta/calls), abuseReports, files(+versions), Admins, admins, feedback, announcements, deletionLog, shareSessions, storeApps, auditLog, adminInvites(+claims). Rules v3.10 changes: conversation `read` in query-constraint form (list-safe), meta read→participants/write→owner, message updates split into receipts/reactions (text+sender immutable) and 15-minute author edits, author-only deletes, calls signaling rules, and the **invite-claims redesign** — the old authorize flow scanned `users.limit(500)` (denied by rules for everyone, by design); invites are now code-addressed documents and the invitee self-claims `claims/{uid}` (code must match, self-only), so the Main Owner authorizes without any user enumeration. No plaintext temporary credentials exist anywhere in the codebase (invitees always create their own passwords; nothing is stored in Firestore). Emulator suite: `firebase emulators:start --only firestore` then `npx jest tests/firestore.rules.test.js` (Java required — not available in this sandbox, so the suite ships unexecuted with exact commands; every rule change was additionally verified against the live deployed rules with real probes where the deployment allowed).

### 0.2b-g v3.9.2 — power-menu fix + chat rules fix

Two verified bugs fixed this pass:

1. **Power button (and every context menu) did nothing.** The `.ctx` CSS rule ships `display:none`, and `Ctx.menu()` never made the element visible — the menu opened invisibly, so Start-menu → power (Lock/Restart/Sign out) and all right-click menus appeared dead. `Ctx.menu()` now shows the menu explicitly *before* measuring it (a `display:none` element reports a 0×0 rect, which also broke the viewport clamping). Verified visually: power menu renders with Lock / Restart / Sign out; the full sign-out flow (confirm modal → Firebase signOut → welcome screen, listeners torn down) passes.

2. **Chat: "Firestore rules needed for conversations".** Live probes against the deployed project show ALL conversation operations denied — the rules currently published don't authorize `conversations` at all. Additionally, list queries can never be authorized by a rule that `get()`s the very document being listed, so `firestore.rules` v3.9.2 moves the conversation `read` rule to the query-constraint form (`request.auth.uid in resource.data.participantIds`), which authorizes both the app's `array-contains` list query and single-document gets with participant-only access. Messages/meta keep the parent-`get()` form (valid for subcollection queries; document access calls are permitted during query evaluation within the documented limits). Deploy with `firebase deploy --only firestore:rules`.

Drive on the new bundle verified up to the Google handoff: Explorer → Google Drive shows the setup panel (status bar: "setup needed (OAuth Client ID)"), the setup modal displays the exact origin to authorize and the least-privilege `drive.file` scope; Google errors map to actionable text naming the exact origin to add.

### 0.2b-f Live status of the rules rollout + the two remaining owner actions (v3.9.1)

Verified live against the project (`cloud-desk-71703`, 2026-12-11): the owner's rewritten Firestore rules **are deployed and working** — the username availability check now succeeds (`asa` → available), and `users/{uid}` profile + kv writes land. Still denied live: `shareSessions`, `storeApps` (both probed with real writes/reads → `permission-denied`), because the deployed version omits the four collections. **Action 1:** deploy the merged `firestore.rules` (v3.9.1, repo root — owner's rewrite + the four missing sections + the group-chat `meta` fix) with `firebase deploy --only firestore:rules`. The `firebase.json` + `.firebaserc` wiring is now in the repo for both rule sets.

**Action 2 — enable Firebase Storage.** Live probes to both `cloud-desk-71703.firebasestorage.app` and `cloud-desk-71703.appspot.com` return **404 Not Found**: the bucket does not exist, so Storage was never activated for this project. That is why file uploads fail with `storage/unknown` even though Firestore sync works — file contents physically cannot sync. One-minute fix: Firebase console → project `cloud-desk-71703` → Build → **Storage → Get started** (creates the default bucket the app config already points to), then paste `storage.rules` (repo root) into Storage → Rules. Until then the Quick settings chip correctly shows `Cloud sync error (storage/unknown)`.

### 0.2b-d Firestore rules v3.9 + deployment (owner action required)

The deployed Firebase project is running **outdated security rules** — verified live: `users/{uid}/kv` and `users/{uid}` writes come back `permission-denied`, which is the exact source of the "Cloud sync blocked by security rules" warning and the username-checker failure. The repo's `firestore.rules` (v3.9) is the corrected set; publishing it is a one-minute owner action (no Firebase credentials are available in this build environment):

```
npm i -g firebase-tools
firebase login
firebase use --add                      # select the Cloud Desk project (the one in src/p05_core.js FIREBASE_CONFIG)
firebase deploy --only firestore:rules  # publishes firestore.rules from the repo root
```

Or paste `firestore.rules` into Firebase console → Firestore Database → Rules → Publish.

v3.9 rule changes: adds the four collections the app actually uses but the old rules omitted — `shareSessions` (owner-writable live share, code-gated reads), `storeApps` (admin-curated Store overrides), `auditLog` (append-only, admins), `adminInvites` (Main Owner creates; authorize/revoke may only flip `used`/`revoked`, never creator/email/role). Everything else is unchanged: per-user isolation for `users`, `users/{uid}/kv|settings|integrations|blocks`, `files` + `versions` (ownerId-enforced), conversations/messages/meta (participant-only), `usernames` (create-once atomic reservation, updates denied), `emails` (hash get-only), `Admins`/`admins` (self-read; main_owner bootstrap console-only), catch-all deny remains last. No `allow read, write: if true` anywhere.

Until the rules are published, the app now says so honestly: the Quick settings panel shows **"Sync blocked — permission denied by Firestore rules"**, the welcome toast says cloud sync is blocked, and the username checker reports the actual `permission-denied` error instead of pretending the rules are merely missing a feature.

### 0.2b-e Welcome name resolution + sync status (v3.9)

"Welcome, FORGOTTEN CHANNEL" was the Firebase Auth `displayName` of one account containing placeholder junk. `Cloud.niceName()` now resolves the welcome name and rejects placeholder/internal values (`FORGOTTEN CHANNEL`, `undefined`, `null`, `users/…`, field names, >40-char junk): profile/auth display name first, then the Cloud Desk username, then the email prefix, else **"Welcome to Cloud Desk"**. Verified: junk values fall back to the real account identifier; real names pass through untouched.

Cloud sync now has an accurate status machine (`Cloud.sync`: connected / syncing / synced / offline / denied / error) driven by real Firestore outcomes — file pushes, KV pushes and profile writes flip it, `_syncError` maps `permission-denied` → **denied**, network/transient → **offline**, others → **error**. The claim "your files sync to Firebase" appears only when sync actually succeeded; Quick settings shows the live chip with the failing operation's error code when it isn't.

### 0.2b-c Google Drive OAuth — client ID handling and diagnostics (v3.8)

The OAuth Client ID has **one source of truth**, resolved in this order:

1. `GOOGLE_CLIENT_ID` baked into the bundle at build time: `CD_GOOGLE_CLIENT_ID=<your-id>.apps.googleusercontent.com bash build.sh` (public ID only — no secret ever goes into the frontend).
2. Otherwise the value saved in the browser under `localStorage['cd:gdriveClientId']` (Drive settings → **Client ID** button → Save & connect). **Reset** it any time via the same dialog ("Remove saved ID").

`Drive.acquireToken()` now passes the **resolved** Client ID to `initTokenClient` — previously it sent the raw (empty) build constant, so a saved Client ID was silently ignored and Google's token request failed, which the old error mapper reported as the generic "domain not allowed" message. If no Client ID is configured at all, the flow now fails fast with a specific `no_client_id` message instead of a misleading origin error.

**Error diagnostics are distinct now:** `origin_mismatch` (shows your real `location.origin` to register), invalid/malformed Client ID, `unauthorized_client` (API/scope not enabled on the project), consent `access_denied` (incl. test-user hint), Workspace `admin_policy_enforced`, Drive API disabled, popup blocked, rate limits, network failures. The console logs `origin=… clientId=…` (masked, public value only — never tokens or secrets) on every connection attempt.

**Deployment checklist for https://clouddesk-six.vercel.app:** enable the Google Drive API on the OAuth project; consent screen in testing → add the Google account as test user; Authorized JavaScript origins must contain EXACTLY `https://clouddesk-six.vercel.app` (no path, no trailing slash) for the SAME Client ID the app uses (check Drive settings → Client ID, or the baked build constant).

### 0.2c-d Sign-out architecture (v3.8)

Every sign-out path (Start menu, lock screen, quick panels, Store → Account) runs the same sequence:

1. Confirm dialog ("Sign out?" / "Are you sure you want to sign out of Cloud Desk?" / Cancel + Sign Out) — executing exactly once via a `_signingOut` guard.
2. Loading overlay while the async sign-out runs; removed on completion OR on failure.
3. Desktop state saved (`KV 'lastSession'`) — layout is restored on the next sign-in.
4. `Cloud.teardownUserSessions()` — central cleanup: Chat + ChatPlus Firestore `onSnapshot` listeners unsubscribed (group-list and group-message listeners were previously untracked leaks), the live ShareSessions 5-second write interval stopped and its session marked inactive, viewer share listeners stopped via window `beforeClose`, in-memory Drive token dropped (Drive access is NOT revoked — `driveConnected` is kept so re-sign-in restores the connection state), admin session cleared (role documents untouched), typing timers cleared.
5. Real Firebase `signOut(auth)`; on failure an error toast is shown, **no redirect happens**, and the user can retry.
6. Only after a confirmed successful sign-out: Welcome/login gateway. Refreshing after sign-out never restores the session (Firebase auth state is genuinely cleared; no session-restore flags are set).

Signing out never deletes accounts, Firestore documents, Storage files, Drive files, installed apps, settings, chats, friends or admin roles.

### 0.2c Admin authorization architecture (v3.7 hardening)

Admin login verifies in two layers — **never** by trusting frontend state alone:

1. **Custom claims (most trusted, backend-set):** after sign-in the app calls
   `getIdTokenResult()` and accepts `claims.role ∈ {main_owner, admin, store_manager}`
   or `claims.admin === true`. These claims can ONLY be set by the Firebase Admin SDK
   on the server — the client cannot forge them. Deploy this Cloud Function to keep
   claims in sync with the `Admins` collection (requires the Firebase CLI; `firebase init functions`, then deploy):

   ```js
   const functions = require('firebase-functions');
   const admin = require('firebase-admin');
   admin.initializeApp();

   exports.syncAdminClaims = functions.firestore
     .document('Admins/{uid}')
     .onWrite(async (event, context) => {
       const uid = context.params.uid;
       const snap = event.data;
       if (!snap || !snap.exists) {
         await admin.auth().setCustomUserClaims(uid, { admin: false, role: null });
         return;
       }
       const d = snap.data();
       const role = d.role;
       if (['main_owner', 'admin', 'store_manager'].includes(role) && d.active !== false) {
         await admin.auth().setCustomUserClaims(uid, { admin: true, role });
       } else {
         await admin.auth().setCustomUserClaims(uid, { admin: false, role: null });
       }
     });
   ```

2. **The `Admins` record (case-sensitive collection name):** document ID must be the
   signed-in user's exact Firebase UID. Fields: `role` (`main_owner` / `admin` /
   `store_manager`), `active` (`true`), and `email` (bound to the account — a mismatch
   is rejected with a specific diagnostic). The legacy lowercase `admins/{uid}` path is
   still honoured for backwards compatibility.

**Firestore rules enforcement (no `allow read, write: if true` anywhere):**
- every admin may `get` ONLY their own `Admins/{uid}` record (used for login diagnostics);
- `list` is Main-Owner-only;
- ONLY the Main Owner can create/update/delete admin records;
- nobody — not even the Main Owner — can create or modify a `main_owner` record through
  the client: the owner bootstrap stays a console/backend operation, so self-elevation is
  impossible;
- ordinary users can never write admin records; legacy `admins` writes are fully denied;
- all privileged collections (feedback replies, support messages, announcements, audit
  log, admin invites, store overrides) remain gated behind `platformAdmin()`, which now
  validates `role ∈ {main_owner, admin, store_manager}` and `active ≠ false` server-side.

**Diagnostics instead of generic errors:** wrong email/password, no admin record (the
exact UID to create is shown), email mismatch, unauthorized role, deactivated account,
and rules-not-published each get their own message. The submit spinner always stops —
the button re-enables in a `finally` block.

### 0.2b v3.6 — the 6-prompt batch (lock redesign, username UX, Sign out, Store catalogue, context menus, admin portal)

**Built & live-verified this release**

- **Premium lock screen** — bottom-right system controls (network / sound / accessibility / power with exactly **Lock · Sign out · Restart**, no Sleep), show/hide password eye, verification spinner, Sign-in options (PIN keypad ⇄ password ⇄ forgot), friendly first-time hint, larger-text accessibility toggle, 12/24-hour clock setting (local timezone kept), lock wallpaper already in Settings → Security. All verified.
- **Username availability** — friendly error taxonomy (permission-denied / unauthenticated / unavailable / timeout each get their own message + retry flag, never shown as "taken"), reserved names incl. `owner`, 350 ms debounce, atomic transaction reservation. The permission-denied the user saw is the rules not being published — the new rules make single-doc availability checks work even pre-auth without list access.
- **Power menu** — "Shut down" replaced by **Sign out** everywhere (Start menu + lock screen). Verified: menu shows Lock/Sign out/Restart, Sign out confirm dialog works, Lock + Restart untouched, no Sleep.
- **Store catalogue** — **40 official apps** across Communication, Google Workspace, Microsoft Office, Design, Development, Entertainment, Cloud Storage, Utilities with honest integration types: Photopea officially embeds (runs inside CloudDesk — verified iframe), WhatsApp Web and the rest get the honest compatibility screen (verified) with external-open + try-in-Browser options. Admin Store Management (feature/hide/URL overrides on Firestore `storeApps`, consumed by the Store UI) + audit-log entries.
- **Context menus** — desktop/file/taskbar/window menus verified; touch long-press; Escape/outside close; the desktop menu includes New folder/text, Sort, Paste, wallpaper, Personalize, Display settings, Terminal.
- **Admin portal** — **Admin Login button top-right on the login screen** (verified position), dedicated `#/admin/login` screen (verified: email/password, show/hide, Google admin login that verifies-or-rejects and never auto-creates, forgot password, back link), Main Owner flow via `admins/{uid}` role `main_owner`, **invitation system** (owner creates → invitee signs up → owner authorizes in Admin Management; revocable), Admin Management + Audit Logs views, Store Management section, feedback replies, user suspend/reactivate, announcements.
- **Chat** — file sharing (≤500 KB inline with honest cap message + Firestore attachment schema), voice messages (MediaRecorder, ~30 s, honest mic-denied errors), **group chats** (create with name + usernames, own list section, group conversation view); shared-files strip with image previews and downloads.
- **Extras** — Clipboard History app (local, capped, searchable), Backup & Restore (JSON export/import of settings + text files), **Share Sessions** (real live read-only text sync via Firestore — owner gets a code, viewers join from the Run dialog; owner stops anytime).

**Also fixed this release** — a build bug where CSS appended after the stylesheet's closing tag was silently dropped (v3.5 PIN keypad/task view/start-grid styling is now guaranteed live; verified via computed styles and screenshots).

### 0.3 How the cloud sync works

- **Sign-up / sign-in**: Firebase Authentication (email + password, Google popup, password-reset email). The lock screen is the sign-in page; a **Sign up** tab creates accounts.
- **File contents** → Cloud Storage at `users/{uid}/files/{fileId}` (+ `…/versions/{vid}` for version history)
- **File metadata, profile, settings, app state** → Firestore (`users/{uid}`, `users/{uid}/kv/{key}`, `files/{fileId}`, `files/{fileId}/versions/{vid}`)
- **Every save is write-through**: local IndexedDB remains the offline cache; edits, renames, moves, trash, favourites, versions and deletions are mirrored automatically.
- **On each sign-in a two-way merge runs**: remote-only files are downloaded, local-only files are uploaded, and conflicting copies are resolved by newer timestamp (never-synced local files are always uploaded). App state and settings sync the same way, so wallpaper, notes, history and installed apps follow you across devices.
- **Deleting** a file permanently removes its metadata, version docs and storage objects.
- If a Firebase operation fails (offline, rules not published), the desktop keeps working locally and shows one clear notice — nothing pretends to have synced.

### 0.4 Unified storage system (This Device + CloudDesk Storage + Google Drive)

The File Explorer is now one window into three storage providers. Home shows every location with a live connection dot; the sidebar lists **This Device**, **Google Drive**, **Shared Files** and the CloudDesk Storage roots (Desktop, Documents, Downloads, Pictures, Music, Videos).

- **This Device** — real device folders via the **File System Access API** (Chrome/Edge): an explicit folder picker grants access (never silent), the permission state is shown, the folder is remembered and re-granted on request, and Disconnect revokes it. Browsers without folder access fall back to staging the files you explicitly pick. CloudDesk touches **only** the chosen folder — never "the whole disk".
- **CloudDesk Storage** — Firebase (see §0.3). Free-tier quota is now **1 GiB per user** (Cloud Storage free allowance is 5 GB/project; Firestore metadata uses its separate 1 GiB free tier). Existing accounts are upgraded automatically on sign-in. At 85% you get a warning; at 100% cloud uploads stop with a clear message, existing files are preserved, and This Device + Drive keep working.
- **Google Drive** — official **Drive API v3** with OAuth 2.0 via Google Identity Services, least-privilege **drive.file** scope (CloudDesk only sees files it created or that you open through it — never your whole Drive). Browse, search, upload (resumable, chunked with progress), download (with progress), create folders, rename, delete (to Drive trash), preview, open Google Docs files (exported to .docx/.xlsx/.pptx/PDF). Expired tokens re-authenticate silently; rate limits, revoked permissions and connection failures surface as clear messages. **Drive files stay in Drive** — nothing is copied to Firebase unless you transfer it. No client secrets live in the app.
- **Transfers** — right-click any file → **Send a copy to** (or drag between providers): works in all six directions. The **Transfers** app shows source, destination, size, progress, phase (reading/writing/verifying), errors and retry. Copies are **verified by size** before the source is offered for deletion — and the original is **never** deleted automatically or on failure.
- **Storage Manager** — a dashboard with real numbers only: per-provider usage bars, file counts, type breakdown, quota warnings, connection status and connect/disconnect controls. Google's account-level storage figures are hidden by the drive.file scope and are shown as unavailable rather than fabricated.
- **Shared Files** is an honest empty state: sharing infrastructure is not part of this free build, so the location explains itself instead of faking content.

**One-time Google Drive setup (free):** Google Cloud Console → enable *Google Drive API* → OAuth consent screen (add the `drive.file` scope and yourself as test user) → create an OAuth *Web* Client ID with your JavaScript origins (`http://localhost:4173` for local testing, your deployed domain later) → paste the Client ID into the setup dialog (or into `GOOGLE_CLIENT_ID` in `src/p08c_drive.js`). The Client ID is a public identifier — it is not a secret.

### 0.2 v3.4 — Responsive OS · power & lock system · internal browser · Win11 WM · drag-drop · chat

**Responsive layout system (Prompt: responsive across all devices)**
- Detection (never user-agent): viewport, orientation, aspect ratio, touch capability, safe areas — CSS media queries + matchMedia + Screen Orientation API + debounced resize + fullscreenchange; body carries `data-mode / data-orient / data-ar`.
- **Orientation selection screen** on phone portrait ("Welcome to Cloud Desk"): rotating-phone illustration, *Rotate device* (Screen Orientation API lock attempt; manual-rotate instruction when denied — never blocks access), *Continue in portrait*, choice remembered per session.
- Three modes: **Desktop** (unchanged experience), **Tablet** (touch targets, larger icons/controls), **Mobile portrait** (dedicated layout: windows become full-screen sheets with no floating overlap, taskbar compacts, Start becomes a bottom sheet, widgets hidden, floating keyboard/mouse hidden behind a bottom-left FAB cluster and sized to 96 vw inside safe areas).
- Aspect-ratio tiers (tall → ultrawide) + `100dvh` + `env(safe-area-inset-*)` + no horizontal page scroll; **Display & layout** settings page (auto default — manual modes can never make small screens unusable; density, touch controls, restore recommended). Windows re-fit on rotation without losing open apps.

**Power, lock & guest system (Prompt: final auth/lock/power spec)**
- Power menu is exactly **Lock / Shut Down / Restart** — no Sleep anywhere.
- **Lock** keeps the Firebase session AND every open window (nothing closes); per-user lock stage shows profile/name per settings; unlock restores the desktop without reloading.
- **Lock screen & security settings** (per user, `users/{uid}/settings/lockScreen` + local): lock wallpaper (desktop/custom upload/profile), show avatar/name, unlock method (button / **PIN** / Firebase password), PIN set/change/disable — salted SHA-256 hash only, never plain text, current PIN required for changes — and inactivity auto-lock (1–60 min).
- **Shut Down**: confirm → save session snapshot → Firebase signOut → **Guest/Welcome screen** (branding, Google/email/signup/guest). Data, installed apps and the browser Google account are never touched.
- **Restart**: confirm → save state → reload → Firebase session preserved → **Lock Screen** (never desktop, never guest) → unlock restores the previous desktop. Browser refresh honours the locked state.
- Google spinner fix: 30 s watchdog with retry/continue-locally recovery — no infinite spinner.

**CloudDesk Browser (Prompt: Chrome-like internal browser)**
- Full tab manager (create/close/switch/drag-reorder/duplicate/**reopen closed**/private tabs with eye badge), per-tab history and titles.
- Address bar: URL validation + HTTPS + domain detection; search terms go to a search page with **Google/Bing/DuckDuckGo** choice (engines refuse embedding, so results open in a real tab — stated honestly, no proxy tricks).
- **Blocked-site screen**: "This website does not allow embedded browsing." + *Try again / Open in external browser / Return to new tab* — triggered by Chromium refusal probe and a load-timeout fallback; never a blank page or infinite spinner.
- **New tab page**: search field, editable shortcuts (add/remove), frequently visited, recent.
- **Bookmarks** (bar + folders, edit/remove, open in new tab, Ctrl+click), **history** (search, per-item delete, clear-all with confirm; private tabs never recorded), **private tabs** (no history/bookmarks; limitations explained in-app), **downloads** panel (honest about cross-origin limits), **browser settings** (engine, startup, font size, history toggle) — all per-user via user-scoped storage.

**Window management polish (Prompt: Win11 window system)**
- **Snap Layouts flyout** on maximize-button hover (halves, quarters, thirds on wide screens) using the existing snap engine; **window system menu** (Restore/Move/Size/Minimize/Maximize/Close) on title-bar right-click and **Alt+Space**; open/close animations with `prefers-reduced-motion` respect; edge/corner resizing verified incl. minimum dimensions; taskbar right-click menus; mobile full-screen behaviour.

**Drag & drop file management (Prompt part 1)**
- Desktop file icons are real drag sources; explorer rows drag with multi-select; folder-row drops **move** (Ctrl+drag **copies**, Shift forces move) with destination highlight, custom drag ghost (icon + name + count), **hover-to-open** after 700 ms, Escape cancels; cross-provider moves stay in StoreCore (copy-then-verify); overwrite safety via unique-name; actual storage + metadata updated (verified against IndexedDB).

**Floating chat (Prompt part 2)**
- Floating FAB (bottom-right, unread badge, draggable, mobile-aware) → chat window (real WM window: drag/resize/minimize).
- **Username setup** on first open: unique lowercase `a-z0-9_` 3–20, reserved **atomically** via Firestore transaction on `usernames/{name}` (server-side uniqueness, immutable once claimed), live availability, reserved system names blocked; stored on the profile + `usernames/`.
- **Search** by exact username or **email hash** (`emails/{sha256(email)}` get-only, list denied — emails never exposed or enumerable); 400 ms client rate limit.
- **Conversations**: deterministic participant-pair id (no duplicates), real-time messages (serverTimestamp, orderBy desc, 50-page), sent/received bubbles with timestamps and ✓/✓✓ read receipts, typing indicator, unread badge, block list + abuse reports, per-user read state.
- Settings → **Chat** section: username, display-name change, notification opt-in (permission asked only on enable), blocked users. Offline/guest accounts: chat requires a cloud session (honest message).
- Live behaviour without deployed rules: every surface shows a clear "deploy the updated Firestore rules" message instead of fake success (verified).

### 0.3 v3.3 — Firebase auth hardening · complete PC keyboard · Drive connection · Cloud Desk Store ecosystem

**Authentication (audited + fixed, all flows tested live)**
- Signup now has a **confirm-password** field with mismatch detection, client-side email-format validation and a 6-character minimum before Firebase is even called.
- `users/{uid}` profile docs now carry **provider, accountStatus, createdAt (stable, read from the existing doc first) and lastLoginAt** (updated on every login via the same merge write — no duplicate documents, no passwords stored).
- Defensive `getRedirectResult()` pickup after init; popup→redirect fallback already seamless; actionable fix modals for `unauthorized-domain` / provider-disabled.
- Verified live: signup→auto-login, wrong-password error text, logout→login screen, re-login, **session restored after browser reload**, reset-email path, duplicate-email mapping. Test table in §Auth tests.

**Virtual keyboard — complete PC layout (upgraded in place, same floating panel)**
- Full data-driven registry: **104 keys** — function row incl. **PrtSc / Scroll Lock / Pause**, complete symbol rows with **secondary shift labels on the keycaps**, backslash, both Shifts, **Ctrl / Fn / ⊞ / Alt / AltGr / ☰ / Ctrl** bottom row, navigation cluster with inverted-T arrows, and a **numeric keypad with NumLock** (off = navigation behaviour), tall Enter/+, wide 0.
- Fn+number = function keys (laptop behaviour); F1 help · F3 search · F5 refresh · F11 fullscreen · PrtSc opens the real Screenshot tool; Scroll Lock shows an honest indicator-only toast.
- **Full Windows shortcut set** through the OS shortcut manager (apps always see events first): ⊞+D/E/I/R/L/M/Shift+M/S/V/Tab/←→↑↓, Alt+F4/Tab(+Shift)/Enter, Ctrl+W/Tab(+Shift)/Shift+Esc/Shift+S, Ctrl+Home/End and word-wise Ctrl+Backspace/Delete, **Run dialog (⊞+R)** and **Clipboard history (⊞+V)**.
- Settings: layout (full / tenkeyless / compact — no key is ever removed), key size, key spacing, opacity, repeat speed, sound, animation, fn-row & navigation visibility, language mapping. All live-applied and persisted.

**Google Drive — one-click connection (real API, least privilege)**
- Storage settings now has the Fluent **Google Drive card**: *Sign in with Google Drive* → connect · connected status + account email · **Reconnect** · Disconnect. The OAuth Client ID is a developer build-time constant — end users never configure anything.
- Non-sensitive connection metadata syncs to `users/{uid}/integrations/googleDrive` (connected, email, displayName, connectedAt, lastSyncAt, connectionStatus) — **never tokens**. Tokens stay in memory only and are revoked on disconnect.
- Explorer already lists Google Drive as a real storage location (Drive API v3: list with pagination, resumable uploads with progress, rename, trash, delete, export). Per-user isolation comes from user-scoped storage keys.
- Honest limits (also in §Drive): a pure-static site cannot hold a token-exchange backend. The GIS implicit flow avoids refresh tokens entirely (most secure frontend-only option); the authorization-code + backend-refresh-token design (Cloud Functions) is documented as the upgrade path when a backend exists. Deploy `firestore.rules` (includes the new `integrations` rule) via Firebase CLI.

**Cloud Desk Store — application ecosystem (real services, no mock data)**
- Catalog expanded with **55+ official third-party web apps** across 8 verified categories (Google Workspace, Microsoft Office, design, video/audio, development, communication, project management, PDF tools) with real launch URLs, publisher, pricing class, authentication requirements and **launch mode** — `embed` only for services that permit iframes (Photopea, Excalidraw, draw.io, VS Code Web, CodePen, StackBlitz, JSFiddle, Maps, Smallpdf, iLovePDF, PDFescape…), everything else opens **externally in its own browser tab** with honest in-window messaging. No iframe bypassing, no fake editors.
- Store UI: featured banner, category chips, search across name/publisher/keywords, **details page** (website, opening method, pricing, auth), **My Library** (installed/last-opened dates, Open, Pin/unpin taskbar, desktop-shortcut toggle, uninstall), install → Start menu + desktop + taskbar pinning, uninstall removes only the registration and shortcuts.
- Per-user libraries (user-scoped storage; boot sync re-applies installed state). Admin panel (gated by `ADMIN_EMAILS`) edits catalog metadata as validated overrides — users can never inject arbitrary apps or trust frontend launch URLs for built-ins.
- Verified live: search → details → install → desktop/Start presence → launch (external-mode window with real Open action) → My Library → uninstall cleanup.

### 0.4 v3.2 — Floating Virtual Mouse & Keyboard (global OS subsystem)

A Windows-11-styled peripheral layer that actually controls the whole desktop — windows, taskbar, Start, context menus, apps, text fields — as an OS-level subsystem, not per-app code. Physical mouse/keyboard are never blocked.

- **Floating icons** at the desktop's right edge (mouse + keyboard), Fluent-styled, draggable along the edge (position saved), tooltips, active/mini indicators, hide options, independent toggles.
- **Virtual Mouse**: laptop-touchpad panel with gesture engine — one-finger move (sensitivity + acceleration + smoothing), tap = click, double-tap = double click, long-press = right click, double-tap-and-drag = drag & drop (drags windows, desktop icons, paint strokes…), two-finger scroll + two-finger tap right-click, three-finger swipe (window switch / minimise), dedicated L/R buttons with press animation, all gestures individually toggleable.
- **Simulated desktop pointer**: since browsers cannot move the OS cursor, the OS drives a unified virtual cursor that dispatches real bubbling Pointer/Mouse/Wheel events to whatever is under it — clicks, double clicks, right-click context menus, window dragging (works with the window manager's pointer capture), selection, hover tracking (taskbar previews respond to the virtual cursor too), and scrolling in any scrollable area (synthetic wheel does not scroll natively — the pointer walks to the nearest scrollable box).
- **Virtual Keyboard**: full QWERTY with function row, number row, modifiers, nav cluster, numeric keypad, arrows, emoji panel; sticky Shift/Ctrl/Alt, Caps Lock with visual state, hold-to-repeat with runaway safety, keypress sound (WebAudio) and animation toggles, key size scale, full/compact layout.
- **Central input controller**: every key dispatches real `KeyboardEvent`s (bubbling, cancelable) so app shortcuts and global shortcuts fire exactly like physical typing; text lands via `execCommand` with manual fallbacks for inputs (exactly-once semantics), caret movement for arrows/home/end in inputs and textareas, clipboard combos (copy/cut/select-all via execCommand; paste via Clipboard API with a clear permission message), ⊞ key opens Start, ☰ opens the context menu at the cursor, Esc closes overlays.
- **Minimise / restore / lock**: each panel minimises independently to its floating icon (four state combinations all work), position lock prevents accidental moves, and a separate "Disable input" pause leaves the panel visible but inert.
- **Settings → Peripherals** page: enable/disable, auto-show at sign-in, floating-icon visibility, pointer speed/acceleration/scroll speed/double-click interval/invert/tap-to-click, gesture toggles, keyboard layout/sound/animation/key size/numpad — all applied live and synced per account (deep-merge loader tolerates older/partial configs). Reset to defaults included.
- **Fullscreen desktop**: tray button + Quick Settings tile + Settings toggle — real Fullscreen API (verified with a real user gesture) hides browser chrome for a pure desktop; a note documents that browser-internal shortcuts stay with the browser. OS-level shortcuts keep working everywhere: **Alt+Shift+Del → Task Manager**, **Ctrl+Alt+Del → lock screen**, **Win+E / Win+D / Win+Tab**.
- **Taskbar hover previews (Windows 11 behaviour)**: hovering a taskbar button (physically or with the virtual pointer) shows a preview flyout of that app's windows — including **minimised** ones with a badge — click to restore/focus, ✕ to close. Fixed a fidelity bug where minimised apps lost their "running" indicator: the window manager now keeps a full window registry (`WinMan.allWins`) so minimised apps stay in the taskbar like real Windows.

Browser-limited by design: a page cannot move the physical cursor or inject trusted input — hence the unified virtual pointer/keyboard event system above; hover CSS states follow the physical pointer only.

### 0.5 v3.0 — Office suite, real Google Workspace, PWA

- **Office apps, renamed honestly**: **Word · Documents**, **Excel · Spreadsheets**, **PowerPoint · Slides** — Windows-11-styled clones of the Microsoft UI with real file compatibility (DOCX/XLSX/PPTX import **and** export round-trips verified by unzip inspection).
- **Word**: find & replace (forward-scan, safe), live word/character count, line spacing (1.0/1.15/1.5/2.0), horizontal rules, text colours + highlights (exported), font faces (exported), embedded images (exported as real media parts), print and **PDF export via the browser print dialog**.
- **Excel**: a real calculation engine — 19 functions including **IF, SUMIF, COUNTIF, AVERAGEIF, IFERROR, MEDIAN, PRODUCT**, comparison operators (`> >= < <= <> =`), string literals in formulas; number formats (number, 2-decimals, USD, EUR, percent, date); cell borders; **freeze panes**; row sorting with values; **bar / line / pie charts** rendered from a range with PNG download; all of it persisted and styled in XLSX export.
- **PowerPoint**: speaker notes (editor panel + press **N** in present mode) that export into real `ppt/notesSlides/` parts and re-import; slide duplication; 5 one-click themes; transitions in present mode and in PPTX; staggered entrance animations.
- **The REAL Google Docs / Sheets / Slides**: Google forbids embedding its editors (X-Frame-Options), so the Start menu shows **Google Workspace tiles** (Docs/Sheets/Slides) that create genuine Google files through the Drive API and open them in their own tab — the original apps, not imitations, clearly labelled. Drive files in Explorer get "Open in Google Docs/Sheets/Slides" links too.
- **PWA / offline**: installable (`manifest.webmanifest`, icons, standalone display), service worker (`sw.js`) caches the app shell cache-first — the desktop boots offline with local files; Firebase and Google API traffic is never cached.
- **Snipping Tool**: real screen/window/tab capture via the Screen Capture API with the browser permission dialog; saves into Pictures (cloud-synced).
- **To-Do**: synced task list with priorities (stored in the user profile KV).
- **ZIP compression**: Explorer context menu — "Compress selected → .zip" and "Extract here" (built-in ZIP engine, preserves folders).
- **Email verification**: Firebase `sendEmailVerification` fires on sign-up (needs the standard console SMTP allowance; failures are logged, never silent).

## 1. Quick start

1. Open the deployed app (or `CloudDesk.html` locally — `localhost` is pre-authorised).
2. On the sign-in screen, switch to **Sign up**, enter a display name, your email and a password (min 6 chars) — or click **Sign in with Google**.
3. Your desktop opens with starter files; everything you save now syncs to Firebase.
4. **Continue offline (this device only)** is available when you don't want to use an account — it keeps the legacy local-only mode.

> **Why a single HTML file?** CloudDesk is delivered as a fully self-contained static web app — no build pipeline. The only external resources are the four Firebase SDK scripts from `gstatic.com`; if they cannot load (offline), the app falls back to local mode automatically.

## 2. What's inside

### Desktop environment
- Windows 11-style UI: glassmorphism (blur + saturation), rounded corners, Fluent-style stroke icons, smooth animations
- Desktop icons: open by double-click (single tap on touch), drag to rearrange on a grid, rename inline, drag files onto folders to move them
- Right-click context menus everywhere (desktop, icons, files, taskbar, sort options, "Open with…" submenu)
- Marquee selection, desktop refresh, "New folder / new text document" on the desktop itself
- **Window manager**: move, resize (8 handles), minimise, maximise/restore, close, focus (z-order), double-click titlebar to maximise
- **Window snapping**: drag to screen edges for halves, corners for quarters, top edge to maximise — with a live snap preview; Alt+Tab window switcher
- **Taskbar**: centred (or left-aligned) pinned + running apps with running/active indicators, system tray (real network state, connection estimate, battery when the browser exposes it), clock, show-desktop
- **Start menu**: pinned app grid, All apps, live search across apps *and* your files, Recommended (recent files), lock/sign-out/restart/shut-down power menu
- **Quick settings**: theme, transparency, widgets, do-not-disturb, volume, brightness
- **Notification centre**: persistent notifications + month calendar
- **Desktop widgets**: clock, storage usage (with real browser quota), recent files
- Light/dark themes, 6 built-in wallpaper gradients + custom wallpaper upload (auto-resized), 7 accent colours

### File Explorer (persistent virtual file system)
- Folders and files stored per-user in IndexedDB; **per-file size limit 60 MB, per-user quota 250 MB** with live usage bars
- Create / rename / copy / cut / paste / move / delete, drag-and-drop (including dragging files in from your real desktop)
- Upload & download, **Recycle Bin** with restore, permanent delete, empty-bin and 30-day auto-purge
- Search, sort by name/date/type/size, grid & list views, breadcrumbs, back/forward/up history
- **Previews**: images, audio, video, PDF (browser-native viewer), text/code, ZIP contents
- Favourites (star), Recent files, properties dialog with path/dates and **version history** (editors keep the last 9 versions of each document; restore or download any version)
- Storage page with per-type breakdown and real browser quota (Storage API)
- **ZIP support**: CloudDesk has its own ZIP engine (CRC-32 + `CompressionStream`/`DecompressionStream`) — extract any .zip into folders, and the office exporters produce real .docx/.xlsx/.pptx archives with it

### Built-in applications (all functional)
| App | Highlights |
|---|---|
| **Notepad** | autosave, find & replace (match-case), word/char/line count, monospace mode, open/save TXT |
| **Calculator** | standard + scientific (trig, log/ln, sqrt, powers, factorial, constants), DEG/RAD, expression parser (no `eval`), persisted history |
| **Document Editor** | rich text (fonts, sizes, bold/italic/underline/strike, headings, lists, alignment), tables, images, links · **Import .docx** (paragraphs, formatting, tables) · **Export .docx** (verified with python-docx) · native `.cddoc` format keeps full fidelity |
| **Spreadsheet** | 26×100 grid, formula engine (`=SUM/AVERAGE/MIN/MAX/COUNT/ABS/ROUND/SQRT`, `+ - * / ^`, ranges `A1:B9`, cycle detection), formula bar · **Import/export XLSX** (validated with openpyxl) and CSV · native `.cdsheet` keeps formulas |
| **Presentation** | draggable/resizable text & image boxes, slide thumbnails, slide colour, present mode (fullscreen, arrow keys) · **Import .pptx** · **Export .pptx** (with master/layout/theme parts; validated with python-pptx) · native `.cdslides` |
| **PDF Tools** | PDF viewer (browser engine), **Text → PDF** and **Image → PDF** converters (own minimal PDF writer, validated with pypdf) · Merge/Split/Compress are honestly marked *pending* (see §8) |
| **Paint** | brush, eraser, line, rectangle, ellipse, flood fill, colour picker, palette, size slider, undo, open image, save PNG to Pictures |
| **Photos** | zoom (wheel/buttons), rotate, flip H/V, mono/sepia/invert/blur filters, brightness & contrast, save edited copy |
| **Media Player** | audio + video from your storage, playlist of all media files, seek/volume/speed/fullscreen, auto-advance |
| **Code Editor** | HTML/CSS/JS/JSON with syntax highlighting, line numbers, Ctrl+S, **live sandboxed preview** (`allow-scripts`, no same-origin) |
| **CloudDesk Browser** | tabs, per-tab history, bookmarks bar, start page; honest about embedded-browser limits with an "open externally" fallback (many sites send X-Frame-Options) |
| **Terminal** | real shell over the virtual FS: `ls cd cat mkdir touch echo > >> rm mv cp du open neofetch help` … |
| **System Monitor** | **only real, browser-reported data**: logical cores, device memory (if exposed), JS heap (Chromium), storage usage + quota, network type/downlink, open windows with "End task" — clearly labelled, no fake hardware stats |

### CloudDesk App Store
A dedicated marketplace (no Google Play branding): categories, search, featured hero, install / open / uninstall, version + rating metadata, "My apps" view. Store apps — **Sticky Notes**, **Clock** (clock/stopwatch/timer/world), **Terminal**, **2048** (keyboard + swipe) — install to your desktop & Start menu. Also listed: **Remote Windows Desktop**, marked *Coming soon* with its integration plan (§8).

### Accounts & "cloud" storage (local edition)
- Multi-user accounts on the device: sign-up, login, lock screen, sign out, password change, **security-question password reset**
- Passwords salted + SHA-256 hashed via WebCrypto (demo-grade; see §8 for the production path)
- **Private storage per user** — every file-system query is filtered by owner, so users cannot see each other's files
- **File sharing** without a backend: export any file as a `.cdshare` package, import it on another account/device
- **Backup / restore**: export the whole account as `.cdbackup`, import on any device (Settings → Accounts, or Explorer → Storage)
- Autosave in editors, conflict dialog when a file changed elsewhere since you opened it
- Cross-device sync is **active with Firebase** (§0): write-through to Firestore + Cloud Storage, two-way merge on sign-in

## 3. Architecture (source in `src/`)

```
src/
├── build.sh          # assembles the final CloudDesk.html + runs node --check
├── p01_head.html     # design tokens, lock screen, desktop, window, taskbar CSS
├── p02_shellcss.html # start menu, quick settings, notifications, menus, modals
├── p03_appscss.html  # per-app CSS + responsive/mobile rules
├── p04_body.html     # static markup shell
├── p05_core.js       # utils, Fluent-style icon set, formatters
├── p06_db.js         # IndexedDB wrapper, KV store, settings & wallpapers
├── p07_fszip.js      # virtual file system, ZIP engine, .cdshare/.cdbackup
├── p08_auth.js       # accounts, lock screen, seeding
├── p09_wm.js         # window manager (drag/resize/snap) + taskbar
├── p10_shell.js      # modals, context menus, notifications, app registry,
│                     # desktop icons, start menu, quick settings, widgets
├── p11_explorer.js   # File Explorer, properties, previews, archive extraction
├── p12_apps1.js      # Notepad, Calculator, Photos, Media Player, Paint
├── p13_office.js     # OOXML (docx/xlsx/pptx) IO + minimal PDF writer
├── p13b_editors.js   # Document / Spreadsheet / Presentation editors
├── p14_apps2.js      # Code editor, Browser, PDF tools, Terminal, System Monitor
├── p15_store.js      # App Store, Settings, Sticky Notes, Clock, 2048
├── p16_boot.js       # boot, shortcuts, debug/test surface
└── test_ooxml.mjs    # Node harness that generates Office/PDF files for validation
```

Build it yourself:

```bash
bash src/build.sh        # -> ../CloudDesk.html  (+ node --check of the JS bundle)
node src/test_ooxml.mjs  # -> /tmp/ooxml/test.{docx,xlsx,pptx,pdf} for validation
```

**Persistence model**: one IndexedDB database `CloudDeskDB` with stores `users`, `files` (blob data + metadata, indexed by owner and owner+parent), `versions`, `appstore` and `kv` (per-user app state). Blobs are stored natively; text editors write through `FS.saveText`, which versions the previous content.

**Security measures in this edition**: per-owner isolation on every query, upload whitelist + 60 MB cap, quota enforcement, salted password hashes, sandboxed iframes for user HTML (`allow-scripts` without same-origin), no `eval` anywhere, no external requests, secrets never leave the device.

## 4. Environment variables example

This static build has **no runtime environment variables** — there is no server and no client-side secret, by design (API keys must never ship in frontend code).

When you adopt the cloud backend (§8), the canonical `.env.example` for the Next.js deployment is:

```bash
# Firebase (or equivalent) — server-side / admin only where possible
NEXT_PUBLIC_FIREBASE_API_KEY=your-web-api-key      # safe to expose, restricted by referrer
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=clouddesk.example.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=clouddesk-prod
FIREBASE_SERVICE_ACCOUNT_JSON=                     # server-only secret, NEVER in frontend
FIREBASE_STORAGE_BUCKET=clouddesk-prod.appspot.com

# Remote Windows desktop (optional feature)
GUACAMOLE_GATEWAY_URL=https://rdp.example.com/guacamole
GUACAMOLE_CLIENT_ID=                               # per-user, minted server-side
```

## 5. Database configuration (cloud roadmap)

- **Firebase Authentication** — email/password + OAuth; replaces the local account store.
- **Firestore** — collection layout mirroring this build: `users/{uid}` (profile, settings, quota), `files/{fileId}` (metadata: parentId, name, mime, size, versions[]), `apps/{uid}:{appId}`.
- **Firebase Storage** (or S3/R2) — object per file at `files/{uid}/{fileId}/{version}`; clients upload via signed URLs, metadata written to Firestore.
- **Security rules** must enforce: read/write only where `resource.ownerId == request.auth.uid`, size and content-type validation server-side, rate-limited share links. The local edition's owner-filtered queries are the exact shape these rules formalise.

## 6. Deployment instructions

**Static (this build)**
- Any static host: GitHub Pages, Netlify, Vercel (drag-and-drop), nginx, or a plain USB stick.
- Vercel: `vercel deploy` with no framework preset — it is a single HTML file.
- No cookies, no telemetry, works fully offline after first load.

**Cloud roadmap (Next.js)**
1. `npx create-next-app@latest clouddesk --typescript --tailwind --app`
2. Port the modules from `src/` — they were written dependency-free precisely so each `p*.js` maps cleanly to a component/service module (window manager → `components/wm/`, FS → `lib/fs/`, apps → `apps/<name>/`).
3. Add Firebase (or Supabase) auth + storage per §5; keep IndexedDB as the offline cache layer and sync queue.
4. Deploy on Vercel; configure storage CORS for the app domain; set the env vars from §4.

## 7. Performance & compatibility

- Targets ordinary hardware: no GPU requirements, lazy per-window app construction, no background timers when idle (System Monitor and Clock intervals stop on close), canvas/`willReadFrequently` where needed, images resized before storage.
- Browsers: current Chrome, Edge, Firefox; Android mobile Chromium. Graceful fallbacks are detected at runtime (Settings → About shows a live capability report):
  - no `CompressionStream` → ZIP extraction of deflated archives disabled with a clear message (stored archives still work)
  - no `showSaveFilePicker` → falls back to normal downloads
  - no Storage estimate / battery / connection APIs → those panels show "not exposed" instead of fake numbers
  - < 768 px → windows become full-screen sheets, taskbar reflows, desktop icons become a touch grid

## 8. Pending integrations (by design, not by accident)

| Feature | Status | Why |
|---|---|---|
| PDF merge / split / compress | **Pending** | Needs the `pdf-lib` library; this offline build bundles no third-party code. The buttons explain this instead of pretending. |
| ~~Cross-device cloud sync, server-side auth~~ | **Done (v2)** | Firebase Authentication + Firestore + Cloud Storage — see §0. Public share *links* (viewer permission) remain a roadmap item; `.cdshare` packages cover file hand-off meanwhile. |
| Remote Windows desktop (.exe / RDP) | **Pending** | A browser cannot execute Windows binaries, and CloudDesk never fakes it. The designed path: provision a Windows VM + **Apache Guacamole** HTML5 gateway, embed its client as a *separate* app, fully isolated from this desktop. |
| Legacy .doc/.xls/.ppt import | **Pending** | Binary Office formats need heavy parsers; the apps tell you to save as OOXML. |

## 9. Verification performed

- `node --check` on the full JS bundle (part of `build.sh`)
- In-browser smoke test of all 17 apps opening without errors
- ZIP create/extract round-trip incl. deflated + nested entries (`CloudDesk.testZipRoundtrip()`)
- DOCX / XLSX / PPTX exports validated with **python-docx, openpyxl, python-pptx**; PDF validated with **pypdf**
- Notepad save → full page reload → file content intact (IndexedDB persistence)
- Trash → restore → purge cycle; per-user file isolation; install/uninstall from the App Store
- 1280×800 and 375×812 rendering with no horizontal overlap or page-level scrolling

## 10. License & credits

Built with vanilla web platform APIs only — no frameworks, no CDNs, no trackers. Icon set is an original Fluent-style collection drawn for CloudDesk. Use it freely.
