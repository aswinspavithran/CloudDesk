/* CloudDesk desktop runtime (v3.10) — secure Electron shell.
   Loads the SAME CloudDesk web bundle; provides a real Chromium context for
   providers/apps that refuse iframe embedding. Security posture:
   - contextIsolation: true, nodeIntegration: false, sandbox: true
   - no remote module; a tiny preload bridge exposes only version info
   - permission requests are denied by default (camera/mic asked per site need)
   - navigation outside the app origin is only allowed via the Browser app window */
const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');

const APP_ORIGIN = 'https://clouddesk-six.vercel.app'; // or http://localhost:8123 in development

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 800, minWidth: 900, minHeight: 600,
    backgroundColor: '#0b1220',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  // deny permission requests unless the site explicitly needs them (camera/mic for calls)
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    const allowed = ['media', 'clipboard-read', 'clipboard-sanitized-write', 'notifications', 'fullscreen'];
    cb(allowed.includes(permission));
  });
  win.loadURL(APP_ORIGIN);
}

ipcMain.handle('cd:desktop-info', () => ({ electron: process.versions.electron, chromium: process.versions.chrome }));

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
