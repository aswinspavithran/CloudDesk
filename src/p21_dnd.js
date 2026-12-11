/* ==================================================================
   CloudDesk v3.4 — Drag & drop completion (Windows-style file management)
   Extends the existing HTML5 DnD in File Explorer:
   - desktop file/folder icons become real drag sources (→ Explorer, → desktop)
   - Ctrl+drag = copy · Shift+drag = move (default move)
   - destination folder auto-opens after 700 ms hover
   - Escape cancels; custom drag preview (icon + name); drop-result toasts
   - overwrite handling via FS uniqueName (safe, no silent loss)
   - sidebar navigation folders accept drops
   Cross-provider safety stays in StoreCore.sendTo (copy-then-verify).
   ================================================================== */

const DND = {
  copyMode: false, // set on dragstart with Ctrl; read by explorer dropInto

  /* drag data for one or many desktop items */
  async payloadFor(ids) {
    const items = [];
    for (const id of ids) {
      const f = await FS.get(id);
      if (f) items.push({ id: f.id, name: f.name, size: f.size || 0, providerId: 'cloud', kind: f.kind, parentId: f.parentId, mime: f.mime || '', ext: f.ext || '', updatedAt: f.updatedAt || Date.now() });
    }
    return items;
  },

  preview(text, multi) {
    document.querySelectorAll('.dnd-ghost').forEach(g => g.remove());
    const g = el('div', 'dnd-ghost');
    g.innerHTML = `${ic('file', 14)}<span>${esc(text)}</span>${multi ? `<b>+${multi - 1}</b>` : ''}`;
    document.body.appendChild(g);
    const move = ev => { g.style.left = (ev.clientX + 12) + 'px'; g.style.top = (ev.clientY + 10) + 'px'; };
    document.addEventListener('dragover', move, true);
    g._cleanup = () => document.removeEventListener('dragover', move, true);
    return g;
  },
  clearPreview() { document.querySelectorAll('.dnd-ghost').forEach(g => { if (g._cleanup) g._cleanup(); g.remove(); }); },
};

(function initDnD() {
  /* ---------- desktop icons → drag sources ---------- */
  document.addEventListener('dragstart', e => {
    const icon = e.target.closest && e.target.closest('.dicon[data-type=file]');
    if (!icon) return;
    const ids = [icon.dataset.id];
    // support dragging the whole desktop selection
    const sel = [...document.querySelectorAll('.dicon.sel[data-type=file]')].map(d2 => d2.dataset.id);
    const finalIds = sel.length > 1 && sel.includes(icon.dataset.id) ? sel : ids;
    e.dataTransfer.effectAllowed = 'copyMove';
    e.dataTransfer.setData('text/cd-ids', JSON.stringify(finalIds));
    DND.payloadFor(finalIds).then(items => {
      e.dataTransfer.setData('text/cd-items', JSON.stringify(items));
      DND.preview(items[0] ? items[0].name : 'file', items.length > 1 ? items.length : 0);
    });
    DND.copyMode = e.ctrlKey;
    const clear = () => { DND.clearPreview(); DND.copyMode = false; document.removeEventListener('dragend', clear); };
    document.addEventListener('dragend', clear);
  }, true);

  /* ---------- desktop accepts explorer drops (existing handler) + cd-items drop for folders on desktop ---------- */
  const iconLayer = document.querySelector('#icon-layer');
  if (iconLayer) {
    iconLayer.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/cd-items')) e.preventDefault(); });
    iconLayer.addEventListener('drop', async e => {
      const raw = e.dataTransfer.getData('text/cd-items');
      if (!raw) return; // OS file drops keep the existing handler
      e.preventDefault();
      e.stopPropagation();
      let items = [];
      try { items = JSON.parse(raw); } catch (er) { return; }
      const roots = await FS.ensureRoots();
      let n = 0;
      for (const it of items) {
        try { await FS.move(it.id, roots.Desktop); n++; } catch (er) { Notify.toast('Move failed', esc(er.message), 'alert'); }
      }
      if (n) { Notify.toast('Moved to desktop', `${n} item${n > 1 ? 's' : ''} now on the desktop.`, 'check'); DesktopUI.render(); }
      DND.clearPreview();
    });
  }

  /* ---------- explorer: hover-to-open folders + Ctrl/Shift semantics + escape ---------- */
  let hoverT = null, lastHoverRow = null;
  document.addEventListener('dragover', e => {
    const row = e.target.closest && e.target.closest('.fitem[data-folder="1"], .lrow[data-folder="1"], .side-row[data-nav]');
    if (row !== lastHoverRow) {
      clearTimeout(hoverT);
      lastHoverRow = row;
      if (row && row.dataset.folder === '1') {
        hoverT = setTimeout(() => {
          row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        }, 700);
      } else if (row && row.dataset.nav) {
        hoverT = setTimeout(() => row.click(), 700);
      }
    }
    // visual cue for copy vs move
    if (e.dataTransfer && e.dataTransfer.types.includes('text/cd-items')) {
      e.dataTransfer.dropEffect = DND.copyMode ? 'copy' : 'move';
    }
  }, true);
  document.addEventListener('dragend', () => { clearTimeout(hoverT); lastHoverRow = null; }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && lastHoverRow) { clearTimeout(hoverT); lastHoverRow = null; DND.clearPreview(); } }, true);
  document.addEventListener('dragstart', e => { DND.copyMode = e.ctrlKey; }, true);
})();
