# CloudDesk Desktop (Electron runtime)

Optional. The Vercel web build does NOT need this. Purpose: a real Chromium context for the
few providers that refuse iframe embedding (WhatsApp Web, Discord, Slack…) and the MEGA SDK
(desktop-only). Run: `npm install && npm start` after editing `APP_ORIGIN` in main.js.

Security: contextIsolation on, nodeIntegration off, sandbox on, no remote module, permission
requests whitelisted per-type, tokens never leave the renderer (the storage adapters keep them
in memory). MEGA integration would be added here via the official MEGA SDK — never by asking
for the user's password in a web page.
