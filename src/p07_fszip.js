/* ==================================================================
   CloudDesk — Virtual File System (IndexedDB backed, per-user)
   ================================================================== */
const FS = (() => {
  const TRASH = '__trash';
  const ROOTS = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Videos'];
  const uid2 = uid;

  function owner() { if (!State.user) throw new Error('not signed in'); return State.user.id; }
  async function list(parentId) {
    const rows = await DB.byIndex('files', 'ownerParent', [owner(), parentId]);
    return rows.filter(r => !r.trashed).sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name, undefined, { numeric: true }) : a.kind === 'folder' ? -1 : 1));
  }
  async function get(id) { const f = await DB.get('files', id); if (!f || f.ownerId !== owner()) return null; return f; }
  async function getAny(id) { return DB.get('files', id); }

  async function uniqueName(parentId, name) {
    const siblings = await list(parentId);
    const taken = new Set(siblings.map(s => s.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    const dot = name.lastIndexOf('.');
    const base = dot > 0 ? name.slice(0, dot) : name;
    const ext = dot > 0 ? name.slice(dot) : '';
    for (let i = 2; i < 999; i++) {
      const cand = `${base} (${i})${ext}`;
      if (!taken.has(cand.toLowerCase())) return cand;
    }
    return base + '-' + Date.now() + ext;
  }

  async function create(props) {
    const now = Date.now();
    const rec = Object.assign({
      id: uid2(), ownerId: owner(), parentId: null, name: 'Untitled', kind: 'file',
      mime: 'application/octet-stream', ext: '', size: 0, data: null,
      favorite: false, trashed: false, trashedAt: 0, originalParentId: null,
      createdAt: now, updatedAt: now,
    }, props);
    await DB.put('files', rec);
    return rec;
  }

  async function mkdir(parentId, name) {
    name = await uniqueName(parentId, name || 'New folder');
    return create({ parentId, name, kind: 'folder', ext: '' });
  }

  async function addFile(parentId, name, blob, opts = {}) {
    if (!opts.skipWhitelist) {
      const ext = extOf(name);
      if (!UPLOAD_EXT_WHITELIST.includes(ext)) throw new Error(`"${esc(name)}" has an unsupported file type (.${ext || 'unknown'})`);
    }
    if (blob.size > MAX_UPLOAD) throw new Error(`"${esc(name)}" is larger than the ${fmtBytes(MAX_UPLOAD)} per-file limit`);
    const used = await usage();
    if (used + blob.size > (State.user.quotaBytes || 250 * 1024 * 1024))
      throw new Error('Storage quota exceeded — delete some files or empty the Recycle Bin');
    const dupe = await list(parentId).then(rows => rows.find(r => r.name === name));
    if (dupe && !opts.overwrite) name = await uniqueName(parentId, name);
    if (dupe && opts.overwrite) { await removeRec(dupe.id); }
    return create({
      parentId, name, kind: 'file', data: blob, size: blob.size,
      mime: opts.mime || mimeOf(name), ext: extOf(name),
    });
  }

  /* Save text content — used by editors. Creates a version of the old content. */
  async function saveText(parentId, fileId, name, text, mime) {
    const blob = new Blob([text], { type: mime || mimeOf(name) });
    if (fileId) {
      const f = await get(fileId);
      if (!f) throw new Error('File no longer exists');
      await saveVersion(f);
      f.name = name; f.data = blob; f.size = blob.size; f.updatedAt = Date.now();
      await DB.put('files', f);
      return f;
    }
    return addFile(parentId, name, blob, { skipWhitelist: true });
  }

  async function saveVersion(f) {
    if (!f.data) return;
    const vs = await DB.byIndex('versions', 'file', f.id);
    const newV = { id: uid2(), fileId: f.id, ownerId: f.ownerId, ts: f.updatedAt || Date.now(), size: f.size, data: f.data };
    await DB.put('versions', newV);
    if (vs.length >= 9) {
      vs.sort((a, b) => a.ts - b.ts);
      for (const old of vs.slice(0, vs.length - 8)) await DB.del('versions', old.id);
    }
  }
  async function versionsOf(fileId) {
    const vs = await DB.byIndex('versions', 'file', fileId);
    return vs.sort((a, b) => b.ts - a.ts);
  }
  async function restoreVersion(vid) {
    const v = await DB.get('versions', vid);
    if (!v || v.ownerId !== owner()) throw new Error('Version not found');
    const f = await get(v.fileId);
    if (!f) throw new Error('File not found');
    await saveVersion(f);
    f.data = v.data; f.size = v.size; f.updatedAt = Date.now();
    await DB.put('files', f);
    return f;
  }

  async function rename(id, name) {
    const f = await get(id); if (!f) return null;
    name = (name || '').trim();
    if (!name) return f;
    if (name === f.name) return f;
    f.name = await uniqueName(f.parentId, name);
    f.ext = f.kind === 'file' ? extOf(f.name) : '';
    f.updatedAt = Date.now();
    await DB.put('files', f);
    return f;
  }

  async function move(id, newParent) {
    const f = await get(id); if (!f) return null;
    if (f.parentId === newParent) return f;
    if (f.kind === 'folder') {
      // prevent moving a folder into itself / its descendants
      let p = newParent;
      while (p && p !== 'root' && p !== TRASH) {
        if (p === id) throw new Error('Cannot move a folder into itself');
        const pf = await get(p); p = pf ? pf.parentId : null;
      }
    }
    f.name = await uniqueName(newParent, f.name);
    f.parentId = newParent;
    f.updatedAt = Date.now();
    await DB.put('files', f);
    return f;
  }

  async function copy(id, newParent, depth = 0) {
    if (depth > 16) throw new Error('Folder is too deep to copy');
    const f = await get(id); if (!f) return null;
    const rec = {
      parentId: newParent, name: await uniqueName(newParent, f.name), kind: f.kind,
      mime: f.mime, ext: f.ext, size: f.size, data: f.data, favorite: false,
    };
    const copyRec = await create(rec);
    if (f.kind === 'folder') {
      for (const ch of await list(f.id)) await copy(ch.id, copyRec.id, depth + 1);
    }
    return copyRec;
  }

  /* ---------- Trash ---------- */
  async function trash(id) {
    const f = await get(id); if (!f) return;
    f.trashed = true; f.trashedAt = Date.now();
    f.originalParentId = f.parentId; f.parentId = TRASH;
    await DB.put('files', f);
  }
  async function restore(id) {
    const f = await get(id); if (!f) return;
    let target = f.originalParentId || 'root';
    if (target !== 'root') {
      const p = await get(target);
      if (!p || p.trashed) target = 'root';
    }
    f.trashed = false; f.parentId = target; f.updatedAt = Date.now();
    await DB.put('files', f);
  }
  async function trashList() {
    const rows = await DB.byIndex('files', 'ownerParent', [owner(), TRASH]);
    return rows.sort((a, b) => b.trashedAt - a.trashedAt);
  }
  async function emptyTrash() {
    for (const f of await trashList()) await purge(f.id);
  }
  async function purge(id) {
    const f = await DB.get('files', id);
    if (!f || f.ownerId !== owner()) return;
    if (f.kind === 'folder') {
      const kids = await DB.byIndex('files', 'ownerParent', [owner(), f.id]);
      for (const k of kids) await purge(k.id);
    }
    for (const v of await DB.byIndex('versions', 'file', f.id)) await DB.del('versions', v.id);
    await DB.del('files', f.id);
  }

  async function search(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    const rows = await DB.byIndex('files', 'owner', owner());
    return rows.filter(r => !r.trashed && r.name.toLowerCase().includes(q)).slice(0, 60);
  }

  async function usage() {
    const rows = await DB.byIndex('files', 'owner', owner());
    return rows.filter(r => !r.trashed).reduce((s, r) => s + (r.size || 0), 0);
  }

  async function pathOf(id) {
    const out = [];
    let cur = await get(id);
    let guard = 0;
    while (cur && guard++ < 32) { out.unshift(cur); cur = cur.parentId && cur.parentId !== 'root' ? await get(cur.parentId) : null; }
    return out;
  }

  /* ---------- Recents / favourites ---------- */
  async function touchRecent(id) {
    let rec = await KV.get('recents', []);
    rec = rec.filter(r => r.id !== id);
    rec.unshift({ id, ts: Date.now() });
    rec = rec.slice(0, 24);
    await KV.set('recents', rec);
  }
  async function recentList() {
    const rec = await KV.get('recents', []);
    const out = [];
    for (const r of rec) { const f = await get(r.id); if (f && !f.trashed) out.push(f); }
    return out.slice(0, 10);
  }
  async function toggleFav(id) {
    const f = await get(id); if (!f) return false;
    f.favorite = !f.favorite; await DB.put('files', f);
    return f.favorite;
  }
  async function favList() {
    const rows = await DB.byIndex('files', 'owner', owner());
    return rows.filter(r => !r.trashed && r.favorite);
  }

  async function ensureRoots() {
    let map = await KV.get('rootmap', null);
    if (map) {
      // validate roots still exist
      let ok = true;
      for (const n of ROOTS) { const f = map[n] && await DB.get('files', map[n]); if (!f || f.trashed) { ok = false; break; } }
      if (ok) return map;
    }
    map = {};
    for (const n of ROOTS) {
      const ex = (await list('root')).find(r => r.kind === 'folder' && r.name === n);
      map[n] = ex ? ex.id : (await mkdir('root', n)).id;
    }
    await KV.set('rootmap', map);
    return map;
  }

  return { TRASH, ROOTS, list, get, getAny, create, mkdir, addFile, saveText, uniqueName, rename, move, copy,
    trash, restore, trashList, emptyTrash, purge, search, usage, pathOf, touchRecent, recentList,
    toggleFav, favList, saveVersion, versionsOf, restoreVersion, ensureRoots };
})();

/* ==================================================================
   CloudDesk — ZIP engine (create & extract, store + deflate)
   ================================================================== */
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
class ByteWriter {
  constructor() { this.parts = []; this.len = 0; }
  u16(v) { const a = new Uint8Array(2); a[0] = v & 255; a[1] = (v >>> 8) & 255; this._a(a); }
  u32(v) { const a = new Uint8Array(4); a[0] = v & 255; a[1] = (v >>> 8) & 255; a[2] = (v >>> 16) & 255; a[3] = (v >>> 24) & 255; this._a(a); }
  bytes(b) { this._a(b); }
  str(s) { this._a(new TextEncoder().encode(s)); }
  _a(a) { this.parts.push(a); this.len += a.length; }
  build() { const out = new Uint8Array(this.len); let o = 0; for (const p of this.parts) { out.set(p, o); o += p.length; } return out; }
}
function dosDateTime(d) {
  d = d || new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
  const date = ((Math.max(0, d.getFullYear() - 1980)) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return { time, date };
}
async function deflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const cs = new CompressionStream('deflate-raw');
    const stream = new Blob([bytes]).stream().pipeThrough(cs);
    const buf = await new Response(stream).arrayBuffer();
    return new Uint8Array(buf);
  } catch (e) { return null; }
}
async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress ZIP entries (no DecompressionStream). Try a stored (.zip) archive or a current browser.');
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}
const Zip = {
  /* entries: [{name, data:Uint8Array|Blob, dir?, ts?}] -> Blob */
  async create(entries) {
    const out = new ByteWriter();
    const central = new ByteWriter();
    let count = 0;
    for (const e of entries) {
      const nameBytes = new TextEncoder().encode(e.name);
      const raw = e.data instanceof Blob ? new Uint8Array(await e.data.arrayBuffer()) : (e.data || new Uint8Array(0));
      const { time, date } = dosDateTime(e.ts);
      const crc = crc32(raw);
      let data = raw, method = 0, compSize = raw.length;
      if (!e.dir && raw.length > 64) {
        const def = await deflateRaw(raw);
        if (def && def.length < raw.length) { data = def; method = 8; compSize = def.length; }
      }
      const offset = out.len;
      out.u32(0x04034b50); out.u16(20); out.u16(0); out.u16(method);
      out.u16(time); out.u16(date); out.u32(crc); out.u32(compSize); out.u32(raw.length);
      out.u16(nameBytes.length); out.u16(0); out.bytes(nameBytes); out.bytes(data);
      central.u32(0x02014b50); central.u16(20); central.u16(20); central.u16(0); central.u16(method);
      central.u16(time); central.u16(date); central.u32(crc); central.u32(compSize); central.u32(raw.length);
      central.u16(nameBytes.length); central.u16(0); central.u16(0); central.u16(0); central.u16(0); central.u32(0);
      central.u32(offset); central.bytes(nameBytes);
      count++;
    }
    const cdOffset = out.len;
    const cd = central.build();
    out.bytes(cd);
    const eocdAt = out.len;
    out.u32(0x06054b50); out.u16(0); out.u16(0); out.u16(count); out.u16(count);
    out.u32(cd.length); out.u32(cdOffset); out.u16(0);
    return new Blob([out.build()], { type: 'application/zip' });
  },
  /* blob -> [{name, dir, bytes:Uint8Array}] */
  async extract(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dv = new DataView(bytes.buffer);
    // locate EOCD
    let eocd = -1;
    const minStart = Math.max(0, bytes.length - 22 - 65535);
    for (let i = bytes.length - 22; i >= minStart; i--) {
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('Not a valid ZIP archive');
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const entries = [];
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) throw new Error('Corrupt ZIP central directory');
      const method = dv.getUint16(off + 10, true);
      const compSize = dv.getUint32(off + 20, true);
      const uncompSize = dv.getUint32(off + 24, true);
      const nameLen = dv.getUint16(off + 28, true);
      const extraLen = dv.getUint16(off + 30, true);
      const cmtLen = dv.getUint16(off + 32, true);
      const lho = dv.getUint32(off + 42, true);
      const name = new TextDecoder().decode(bytes.slice(off + 46, off + 46 + nameLen));
      off += 46 + nameLen + extraLen + cmtLen;
      if (dv.getUint32(lho, true) !== 0x04034b50) throw new Error(`Corrupt ZIP entry: ${name}`);
      const lnameLen = dv.getUint16(lho + 26, true);
      const lextraLen = dv.getUint16(lho + 28, true);
      const dataStart = lho + 30 + lnameLen + lextraLen;
      const raw = bytes.slice(dataStart, dataStart + compSize);
      let data = raw;
      if (method === 8) data = await inflateRaw(raw);
      else if (method !== 0) throw new Error(`Unsupported compression method (${method}) for ${name}`);
      const isDir = name.endsWith('/') || uncompSize === 0 && name.endsWith('/');
      entries.push({ name, dir: name.endsWith('/'), bytes: isDir ? new Uint8Array(0) : data });
    }
    return entries;
  },
  async peek(blob) {
    const entries = await this.extract(blob);
    return entries.map(e => e.name);
  }
};

/* ==================================================================
   CloudDesk — local file sharing (.cdshare) & backup (.cdbackup)
   ================================================================== */
const Share = {
  async exportFile(file) {
    const b64 = await blobToDataURL(file.data);
    const payload = { app: 'CloudDesk', type: 'cdshare', version: 1, name: file.name, mime: file.mime, size: file.size, ts: Date.now(), data: b64 };
    downloadBlob(new Blob([JSON.stringify(payload)], { type: 'application/json' }), file.name + '.cdshare');
  },
  async importFile(parentId, file) {
    const text = await file.text();
    let payload;
    try { payload = JSON.parse(text); } catch (e) { throw new Error('Not a valid CloudDesk share file'); }
    if (payload.type !== 'cdshare' || !payload.data) throw new Error('Not a valid CloudDesk share file');
    const bytes = dataURLToBytes(payload.data);
    const blob = new Blob([bytes], { type: payload.mime || 'application/octet-stream' });
    return FS.addFile(parentId, payload.name || 'shared file', blob, { skipWhitelist: false, mime: payload.mime });
  },
  async exportBackup() {
    const rows = await DB.byIndex('files', 'owner', State.user.id);
    const files = [];
    for (const f of rows) {
      let data = null;
      if (f.data) data = await blobToDataURL(f.data);
      files.push({ ...f, data, dataBlob: undefined });
    }
    const payload = { app: 'CloudDesk', type: 'cdbackup', version: 1, ts: Date.now(), user: { displayName: State.user.displayName, settings: State.settings }, files };
    return new Blob([JSON.stringify(payload)], { type: 'application/json' });
  },
  async importBackup(file) {
    const payload = JSON.parse(await file.text());
    if (payload.type !== 'cdbackup') throw new Error('Not a valid CloudDesk backup file');
    let n = 0;
    for (const f of payload.files) {
      const blob = f.data ? new Blob([dataURLToBytes(f.data)], { type: f.mime }) : null;
      const rec = { ...f, data: blob, ownerId: State.user.id, trashed: false };
      delete rec.dataBlob;
      await DB.put('files', { ...rec, createdAt: rec.createdAt || Date.now(), updatedAt: rec.updatedAt || Date.now() });
      n++;
    }
    return n;
  }
};
