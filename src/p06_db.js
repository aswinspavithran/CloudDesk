/* ==================================================================
   CloudDesk — IndexedDB persistence layer & global state
   ================================================================== */
const DB = (() => {
  let dbp = null;
  const NAME = 'CloudDeskDB', VERSION = 2;
  const STORES = ['users', 'files', 'versions', 'appstore', 'kv', 'device', 'handles'];
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const rq = indexedDB.open(NAME, VERSION);
      rq.onupgradeneeded = () => {
        const d = rq.result;
        if (!d.objectStoreNames.contains('users')) d.createObjectStore('users', { keyPath: 'id' }).createIndex('username', 'username', { unique: true });
        if (!d.objectStoreNames.contains('files')) {
          const f = d.createObjectStore('files', { keyPath: 'id' });
          f.createIndex('owner', 'ownerId');
          f.createIndex('ownerParent', ['ownerId', 'parentId']);
        }
        if (!d.objectStoreNames.contains('versions')) {
          const v = d.createObjectStore('versions', { keyPath: 'id' });
          v.createIndex('file', 'fileId');
        }
        if (!d.objectStoreNames.contains('appstore')) d.createObjectStore('appstore', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv', { keyPath: 'key' });
        if (!d.objectStoreNames.contains('device')) {
          const dv = d.createObjectStore('device', { keyPath: 'id' });
          dv.createIndex('parent', ['ownerId', 'parentId']);
        }
        // handles: persisted FileSystemDirectoryHandles (structured-cloneable) for "This device" access
        if (!d.objectStoreNames.contains('handles')) d.createObjectStore('handles', { keyPath: 'id' });
      };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
    });
    return dbp;
  }
  function tx(store, mode = 'readonly') {
    return open().then(db => db.transaction(store, mode).objectStore(store));
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return {
    open,
    put: (store, val) => tx(store, 'readwrite').then(s => req(s.put(val))),
    get: (store, key) => tx(store).then(s => req(s.get(key))),
    del: (store, key) => tx(store, 'readwrite').then(s => req(s.delete(key))),
    all: store => tx(store).then(s => req(s.getAll())),
    clear: store => tx(store, 'readwrite').then(s => req(s.clear())),
    byIndex: (store, idx, key) => tx(store).then(s => req(s.index(idx).getAll(key))),
    async nuke() { await open(); for (const s of STORES) await this.clear(s); }
  };
})();

/* Per-user key-value store (app state, prefs, notes...) */
const KV = {
  key: k => 'u:' + (State.user ? State.user.id : 'anon') + ':' + k,
  async get(k, def = null) { const r = await DB.get('kv', this.key(k)); return r ? r.val : def; },
  async set(k, val) { await DB.put('kv', { key: this.key(k), val }); },
  async del(k) { await DB.del('kv', this.key(k)); }
};

/* ---------------- Global state ---------------- */
const State = {
  user: null,          // {id, username, displayName, avatarHue, passHash, salt, question, answer}
  settings: null,      // per-user settings object
  win: [],             // open windows (WinMan order = z order, last = top)
  dnd: false,
  volume: 0.8,
  brightness: 1,
  bootTime: Date.now(),
};

const DEFAULT_SETTINGS = {
  theme: 'light', accent: '#2f6feb',
  wallpaper: 'w-aurora', customWallpaper: null,
  transparency: true, widgets: true, volume: 0.8,
  taskbarCenter: true, dnd: false,
};

/* ---------------- Built-in wallpapers ---------------- */
const WALLPAPERS = {
  'w-aurora': { name: 'Aurora', css: 'radial-gradient(120% 90% at 15% 15%, #77b3ff 0%, transparent 45%), radial-gradient(110% 100% at 85% 20%, #6ee7f5 0%, transparent 50%), radial-gradient(130% 110% at 50% 100%, #1e4fd8 0%, #0d2b6b 55%, #081a44 100%)' },
  'w-mesh':   { name: 'Mesh', css: 'radial-gradient(90% 80% at 10% 20%, #b91d5e 0%, transparent 55%), radial-gradient(100% 90% at 90% 15%, #7c3aed 0%, transparent 55%), radial-gradient(120% 110% at 50% 95%, #f59e0b 0%, #be185d 45%, #4c1d95 100%)' },
  'w-emerald':{ name: 'Emerald', css: 'radial-gradient(100% 85% at 20% 10%, #34d399 0%, transparent 50%), radial-gradient(110% 100% at 85% 25%, #0ea5e9 0%, transparent 55%), linear-gradient(160deg, #065f46, #064e3b 45%, #022c22 100%)' },
  'w-slate':  { name: 'Slate', css: 'radial-gradient(110% 90% at 25% 10%, #64748b 0%, transparent 55%), radial-gradient(120% 100% at 80% 90%, #1e293b 0%, transparent 60%), linear-gradient(150deg, #475569, #1e293b 55%, #0f172a 100%)' },
  'w-sunset': { name: 'Sunset', css: 'linear-gradient(180deg, #f97316 0%, #db2777 45%, #7c3aed 80%, #1e1b4b 100%)' },
  'w-graphite':{ name: 'Graphite', css: 'linear-gradient(135deg, #0f172a, #1e293b 60%, #334155 100%)' },
};

function applySettings() {
  const s = State.settings;
  document.body.dataset.theme = s.theme;
  document.body.classList.toggle('no-blur', !s.transparency);
  document.body.classList.toggle('tb-left', !s.taskbarCenter);
  document.documentElement.style.setProperty('--accent', s.accent);
  document.documentElement.style.setProperty('--accent-2', s.accent);
  const wp = s.customWallpaper || (WALLPAPERS[s.wallpaper] || WALLPAPERS['w-aurora']).css;
  document.body.style.setProperty('--wallpaper', wp);
  const lkWall = $('#lock .lk-wall');
  if (lkWall) lkWall.style.background = wp;
  State.volume = s.volume ?? 0.8;
  State.dnd = !!s.dnd;
  applyBrightness();
  const wEl = $('#widgets');
  if (wEl) wEl.classList.toggle('show', !!s.widgets && innerWidth > 768);
}
let _briEl = null;
function applyBrightness() {
  if (State.brightness >= 1) { if (_briEl) { _briEl.remove(); _briEl = null; } return; }
  if (!_briEl) { _briEl = document.createElement('div'); _briEl.style.cssText = 'position:fixed;inset:0;z-index:9300;pointer-events:none;background:#000'; document.body.appendChild(_briEl); }
  _briEl.style.opacity = String((1 - State.brightness) * 0.6);
}
async function saveSettings() {
  State.user.settings = State.settings;
  await DB.put('users', State.user);
}

/* ---------------- Storage estimate (real browser APIs) ---------------- */
async function storageEstimate() {
  let est = null;
  if (navigator.storage && navigator.storage.estimate) {
    try { est = await navigator.storage.estimate(); } catch (e) { /* not supported */ }
  }
  return est;
}
