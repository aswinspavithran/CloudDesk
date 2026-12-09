/* ==================================================================
   CloudDesk — Document / Spreadsheet / Presentation IO
   Minimal, standards-compliant OOXML (docx/xlsx/pptx) generation and
   best-effort import, built on the built-in ZIP engine.
   ================================================================== */
const XML_HDR = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const xesc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');

/* ---------------- DOCX ---------------- */
const DocIO = {
  CT: XML_HDR + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  RELS: XML_HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',

  runsFrom(node, fmt) {
    // serialize inline content of a block element into <w:r> runs
    let out = '';
    for (const ch of node.childNodes) {
      if (ch.nodeType === 3) {
        const t = ch.nodeValue;
        if (!t) continue;
        const p = [];
        if (fmt.b) p.push('<w:b/>');
        if (fmt.i) p.push('<w:i/>');
        if (fmt.u) p.push('<w:u w:val="single"/>');
        if (fmt.s) p.push('<w:strike/>');
        if (fmt.face) p.push(`<w:rFonts w:ascii="${xesc(fmt.face)}" w:hAnsi="${xesc(fmt.face)}"/>`);
        if (fmt.color) p.push(`<w:color w:val="${fmt.color}"/>`);
        if (fmt.hl) p.push(`<w:shd w:val="clear" w:color="auto" w:fill="${fmt.hl}"/>`);
        if (fmt.size) p.push(`<w:sz w:val="${fmt.size}"/>`);
        out += `<w:r>${p.length ? '<w:rPr>' + p.join('') + '</w:rPr>' : ''}<w:t xml:space="preserve">${xesc(t)}</w:t></w:r>`;
      } else if (ch.nodeType === 1) {
        const tag = ch.tagName;
        if (tag === 'BR') { out += '<w:r><w:br/></w:r>'; continue; }
        const nf = { ...fmt };
        if (tag === 'B' || tag === 'STRONG') nf.b = true;
        if (tag === 'I' || tag === 'EM') nf.i = true;
        if (tag === 'U') nf.u = true;
        if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') nf.s = true;
        if (tag === 'SPAN' || tag === 'FONT' || tag === 'A' || tag === 'MARK') {
          const st = ch.getAttribute('style') || '';
          const cm = st.match(/color:\s*([^;]+)/i); if (cm) nf.color = cm[1].trim().replace('#', '').toUpperCase();
          const fs = st.match(/font-size:\s*(\d+(?:\.\d+)?)px/i); if (fs) nf.size = Math.round(parseFloat(fs[1]) * 2);
          const bm = st.match(/background(?:-color)?:\s*([^;]+)/i); if (bm) nf.hl = bm[1].trim().replace('#', '').toUpperCase();
          const face = ch.getAttribute && (ch.getAttribute('face') || (st.match(/font-family:\s*([^;]+)/i) || [])[1]);
          if (face) nf.face = face.trim().split(',')[0].replace(/["']/g, '');
          if (tag === 'A') { nf.color = nf.color || '2F6FEB'; nf.u = true; }
        }
        out += this.runsFrom(ch, nf);
      }
    }
    return out;
  },
  paraXml(block) {
    const tag = block.tagName;
    let jc = '', ind = '';
    const stl = block.getAttribute && (block.getAttribute('style') || '');
    const al = stl && stl.match(/text-align:\s*(center|right|justify)/i);
    if (al) jc = `<w:jc w:val="${al[1].toLowerCase()}"/>`;
    let runs = '', bullet = false;
    if (tag === 'LI') { bullet = true; runs = this.runsFrom(block, {}); }
    else runs = this.runsFrom(block, {});
    let pre = '';
    if (tag === 'H1') pre = '<w:b/><w:sz w:val="52"/>';
    else if (tag === 'H2') pre = '<w:b/><w:sz w:val="42"/>';
    else if (tag === 'H3') pre = '<w:b/><w:sz w:val="34"/>';
    else if (tag === 'LI') pre = '';
    else if (tag === 'BLOCKQUOTE') { ind = '<w:ind w:left="720"/>'; pre = '<w:i/>'; }
    else if (tag === 'PRE') { pre = '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/><w:sz w:val="19"/>'; }
    if (tag === 'LI') {
      const isOl = block.parentElement && block.parentElement.tagName === 'OL';
      const marker = isOl ? `${[...block.parentElement.children].indexOf(block) + 1}. ` : '• ';
      runs = `<w:r><w:t xml:space="preserve">${xesc(marker)}</w:t></w:r>` + runs;
      ind = '<w:ind w:left="420"/>';
    }
    if (!runs) runs = '<w:r><w:t xml:space="preserve"></w:t></w:r>';
    return `<w:p><w:pPr>${jc}${ind}</w:pPr>${runs}</w:p>`;
  },
  tableXml(tbl) {
    const rows = [...tbl.querySelectorAll('tr')];
    const cols = Math.max(1, ...rows.map(r => r.children.length));
    let xml = '<w:tbl><w:tblPr><w:tblBorders>' +
      ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(s => `<w:${s} w:val="single" w:sz="4" w:color="B9C2CF"/>`).join('') +
      '</w:tblBorders></w:tblPr><w:tblGrid>' +
      Array(cols).fill('<w:gridCol w:w="1560"/>').join('') + '</w:tblGrid>';
    for (const tr of rows) {
      xml += '<w:tr>';
      for (const td of [...tr.children].slice(0, cols)) {
        const inner = [...td.children].length ? [...td.children].map(c => this.paraXml(c)).join('') : `<w:p><w:r><w:t xml:space="preserve">${xesc(td.textContent)}</w:t></w:r></w:p>`;
        xml += `<w:tc><w:tcPr><w:tcBorders>${['top', 'left', 'bottom', 'right'].map(s => `<w:${s} w:val="single" w:sz="4" w:color="B9C2CF"/>`).join('')}</w:tcBorders></w:tcPr>${inner || '<w:p/>'}</w:tc>`;
      }
      xml += '</w:tr>';
    }
    return xml + '</w:tbl>';
  },
  async exportDocx(rootEl) {
    // images are embedded as real media parts (universally readable in Word/Docs)
    const media = []; const imgRels = [];
    const dataUrlToEntry = (src, idx) => {
      const m = src.match(/^data:([^;]+);base64,(.*)$/);
      if (!m) return null;
      const mime = m[1], bytes = dataURLToBytes(src);
      const ext = mime.includes('jpeg') ? 'jpeg' : mime.includes('gif') ? 'gif' : mime.includes('webp') ? 'png' : mime.split('/')[1] || 'png';
      return { name: `word/media/image${idx}.${ext}`, bytes, mime, ext };
    };
    const imgXml = async node => {
      const src = node.getAttribute('src') || '';
      const entry = dataUrlToEntry(src, media.length + 1);
      if (!entry) return '<w:p/>';
      media.push(entry);
      const rid = 'rIdImg' + media.length;
      let w = 480, h = 320;
      try { const bmp = await createImageBitmap(new Blob([entry.bytes], { type: entry.mime })); w = bmp.width; h = bmp.height; } catch (e) { /* keep defaults */ }
      const maxW = 600;
      if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
      const cx = Math.round(w * 9525), cy = Math.round(h * 9525);
      imgRels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${media.length}.${entry.ext}"/>`);
      return `<w:p><w:jc w:val="center"/><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${media.length}" name="Image ${media.length}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${media.length}" name="Image ${media.length}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
    };
    let body = '';
    for (const node of rootEl.childNodes) {
      if (node.nodeType === 3) { if (node.nodeValue.trim()) body += `<w:p><w:r><w:t xml:space="preserve">${xesc(node.nodeValue)}</w:t></w:r></w:p>`; continue; }
      if (node.nodeType !== 1) continue;
      const tag = node.tagName;
      if (tag === 'TABLE') body += this.tableXml(node);
      else if (['UL', 'OL'].includes(tag)) { for (const li of node.children) body += this.paraXml(li); }
      else if (tag === 'IMG') body += await imgXml(node);
      else if (tag === 'HR') body += '<w:p><w:pPr><w:pBdr><w:bottom w:val="single" w:sz="6" w:color="B9C2CF"/></w:pBdr></w:pPr></w:p>';
      else body += this.paraXml(node);
    }
    const doc = XML_HDR +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' + body +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720"/></w:sectPr>' +
      '</w:body></w:document>';
    const entries = [
      { name: '[Content_Types].xml', data: new TextEncoder().encode(this.CT.replace('</Types>', '<Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/></Types>')) },
      { name: '_rels/.rels', data: new TextEncoder().encode(this.RELS) },
      { name: 'word/document.xml', data: new TextEncoder().encode(doc) },
      { name: 'word/_rels/document.xml.rels', data: new TextEncoder().encode(XML_HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + imgRels.join('') + '</Relationships>') },
      ...media.map(m2 => ({ name: m2.name, data: m2.bytes })),
    ];
    return Zip.create(entries);
  },
  async importDocx(blob) {
    const entries = await Zip.extract(blob);
    const docEntry = entries.find(e => e.name === 'word/document.xml');
    if (!docEntry) throw new Error('This file does not look like a .docx document');
    const xml = new DOMParser().parseFromString(new TextDecoder().decode(docEntry.bytes), 'application/xml');
    const body = xml.getElementsByTagName('w:body')[0] || xml.documentElement;
    const out = [];
    const runsOf = node => {
      let html = '';
      for (const ch of node.childNodes) {
        const ln = ch.localName || ch.nodeName.replace(/^.*:/, '');
        if (ch.nodeType === 3) { html += esc(ch.nodeValue); continue; }
        if (ln === 't') { html += esc(ch.textContent); }
        else if (ln === 'br') html += '<br>';
        else if (ln === 'tab') html += '&nbsp;&nbsp;';
        else if (ln === 'r') {
          const open = [];
          let s = '';
          const rPr = [...ch.children].find(c => (c.localName || 'rPr') === 'rPr');
          if (rPr) {
            for (const p of rPr.children) {
              const pn = p.localName || p.nodeName.replace(/^.*:/, '');
              if (pn === 'b') open.push('b');
              if (pn === 'i') open.push('i');
              if (pn === 'u') open.push('u');
              if (pn === 'strike') open.push('s');
              if (pn === 'color') s += 'color:#' + (p.getAttribute('w:val') || '000') + ';';
              if (pn === 'sz') s += 'font-size:' + (parseInt(p.getAttribute('w:val') || '22') / 2) + 'px;';
            }
          }
          const inner = runsOf(ch);
          const wrap = open.map(t => `<${t}>`).join('') + inner + open.slice().reverse().map(t => `</${t}>`).join('');
          html += open.length ? `<span style="${s}">${wrap}</span>` : (s ? `<span style="${s}">${inner}</span>` : inner);
        }
      }
      return html;
    };
    // walk paragraphs and tables
    const walkAll = parent => {
      for (const node of parent.childNodes) {
        const ln = node.localName || node.nodeName.replace(/^.*:/, '');
        if (ln === 'p') {
          let tag = 'p', style = '';
          const pPr = [...node.children].find(c => c.localName === 'pPr');
          if (pPr) {
            const ps = [...pPr.children].find(c => c.localName === 'pStyle');
            const v = ps && (ps.getAttribute('w:val') || '').toLowerCase();
            if (v === 'heading1' || v === 'title') tag = 'h1'; else if (v === 'heading2') tag = 'h2'; else if (v === 'heading3') tag = 'h3';
            const jc = [...pPr.children].find(c => c.localName === 'jc');
            if (jc) style = `text-align:${jc.getAttribute('w:val') || 'left'};`;
          }
          out.push(`<${tag}${style ? ` style="${style}"` : ''}>${runsOf(node) || '<br>'}</${tag}>`);
        } else if (ln === 'tbl') {
          out.push('<table>');
          for (const tr of [...node.childNodes].filter(n => n.localName === 'tr')) {
            const tds = [];
            for (const tc of [...tr.childNodes].filter(n => n.localName === 'tc')) {
              const paras = [...tc.childNodes].filter(n => n.localName === 'p').map(p => `<p>${runsOf(p)}</p>`);
              tds.push(`<td>${paras.join('') || '<br>'}</td>`);
            }
            out.push(`<tr>${tds.join('')}</tr>`);
          }
          out.push('</table>');
        }
      }
    };
    walkAll(body);
    return out.join('');
  },
};

/* ---------------- XLSX / CSV ---------------- */
function colLetter(n) { let s = ''; n = Math.floor(n); while (n >= 0) { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } return s; }
function colNum(letters) { let n = 0; for (const c of letters.toUpperCase()) n = n * 26 + (c.charCodeAt(0) - 64); return n - 1; }

const SheetIO = {
  csvParse(text) {
    const rows = []; let row = [], cell = '', inQ = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inQ) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inQ = false; }
        else cell += c;
      } else if (c === '"') inQ = true;
      else if (c === ',') { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); cell = '';
        if (row.length > 1 || row[0] !== '') rows.push(row);
        row = [];
      } else cell += c;
    }
    row.push(cell);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    return rows;
  },
  csvBuild(rows) {
    return rows.map(r => r.map(v => {
      v = String(v ?? '');
      return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }).join(',')).join('\r\n');
  },
  async exportXlsx(cells, sheetName = 'Sheet1') {
    // cells: { 'A1': {v, st:{b,i,color,bg,al}} } -> computed values + basic formatting
    // dynamic style registry → styles.xml (fonts, fills, alignment)
    const styleKeys = [];
    const styleIdx = new Map();
    const keyOf = st => st ? ['b', 'i', 'color', 'bg', 'al'].map(k => st[k] || '').join('|') : '';
    for (const cell of Object.values(cells)) {
      const k = keyOf(cell.st);
      if (cell.st && k && !styleIdx.has(k)) { styleIdx.set(k, styleKeys.length); styleKeys.push(cell.st); }
    }
    const fonts = ['<font><sz val="11"/><name val="Calibri"/></font>'];
    const fills = ['<patternFill patternType="none"/>', '<patternFill patternType="gray125"/>'];
    const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
    const styleOf = st => {
      let fontId = 0, fillId = 0, al = '';
      if (st) {
        const b = st.b ? '<b/>' : '', i2 = st.i ? '<i/>' : '';
        const col = st.color ? `<color rgb="FF${String(st.color).replace('#', '').toUpperCase()}"/>` : '';
        fontId = fonts.length;
        fonts.push(`<font>${b}${i2}${col}<sz val="11"/><name val="Calibri"/></font>`);
        if (st.bg) { fillId = fills.length; fills.push(`<patternFill patternType="solid"><fgColor rgb="FF${String(st.bg).replace('#', '').toUpperCase()}"/><bgColor indexed="64"/></patternFill>`); }
        if (st.al) al = `<alignment horizontal="${st.al === 'c' ? 'center' : st.al === 'r' ? 'right' : 'left'}"/>`;
      }
      xfs.push(`<xf numFmtId="0" fontId="${fontId}" fillId="${fillId}" borderId="0" xfId="0"${st && (st.b || st.i || st.color) ? ' applyFont="1"' : ''}${st && st.bg ? ' applyFill="1"' : ''}${al ? ' applyAlignment="1"' : ''}>${al}</xf>`);
      return xfs.length - 1;
    };
    const stIdx = styleKeys.map(st => styleOf(st));
    const byRow = {};
    for (const [ref, cell] of Object.entries(cells)) {
      const m = ref.match(/^([A-Z]+)([0-9]+)$/);
      if (!m) continue;
      const r = +m[2];
      (byRow[r] = byRow[r] || []).push({ col: colNum(m[1]), ref, cell });
    }
    const rowsXml = Object.entries(byRow).sort((a, b) => a[0] - b[0]).map(([r, list]) => {
      const cs = list.sort((a, b) => a.col - b.col).map(({ ref, cell }) => {
        const val = cell.v;
        const k = keyOf(cell.st);
        const sAttr = cell.st && k && styleIdx.has(k) ? ` s="${styleIdx.get(k) + 1}"` : '';
        if (val === '' || val === undefined || val === null) return '';
        if (typeof val === 'number' && isFinite(val)) return `<c r="${ref}"${sAttr}><v>${val}</v></c>`;
        return `<c r="${ref}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${xesc(String(val))}</t></is></c>`;
      }).join('');
      return `<row r="${r}">${cs}</row>`;
    }).join('');
    const sheet = XML_HDR + `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`;
    const wb = XML_HDR + `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xesc(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`;
    const wbRels = XML_HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>';
    const styles = XML_HDR + `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="${fonts.length}">${fonts.join('')}</fonts><fills count="${fills.length}">${fills.join('')}</fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${xfs.length}">${xfs.join('')}</cellXfs></styleSheet>`;
    const ct = XML_HDR + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
    const rels = XML_HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
    const wbRels2 = XML_HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>';
    return Zip.create([
      { name: '[Content_Types].xml', data: new TextEncoder().encode(ct) },
      { name: '_rels/.rels', data: new TextEncoder().encode(rels) },
      { name: 'xl/workbook.xml', data: new TextEncoder().encode(wb) },
      { name: 'xl/_rels/workbook.xml.rels', data: new TextEncoder().encode(wbRels2) },
      { name: 'xl/worksheets/sheet1.xml', data: new TextEncoder().encode(sheet) },
      { name: 'xl/styles.xml', data: new TextEncoder().encode(styles) },
    ]);
  },
  async importXlsx(blob) {
    const entries = await Zip.extract(blob);
    const shared = [];
    const ss = entries.find(e => e.name === 'xl/sharedStrings.xml');
    if (ss) {
      const xml = new DOMParser().parseFromString(new TextDecoder().decode(ss.bytes), 'application/xml');
      for (const si of xml.getElementsByTagName('si')) shared.push(si.textContent);
    }
    // styles for basic formatting (bold / colour / fill)
    const styleList = [];
    const stylesEntry = entries.find(e => e.name === 'xl/styles.xml');
    if (stylesEntry) {
      const sx = new DOMParser().parseFromString(new TextDecoder().decode(stylesEntry.bytes), 'application/xml');
      const fonts = [...sx.getElementsByTagName('font')];
      const fills = [...sx.getElementsByTagName('fill')];
      for (const xf of sx.getElementsByTagName('cellXfs')[0]?.getElementsByTagName('xf') || sx.getElementsByTagName('xf')) {
        const st = {};
        const fId = parseInt(xf.getAttribute('fontId') || '0');
        const font = fonts[fId];
        if (font) {
          if ([...font.getElementsByTagName('b')].length) st.b = true;
          if ([...font.getElementsByTagName('i')].length) st.i = true;
          const c = font.getElementsByTagName('color')[0];
          if (c && c.getAttribute('rgb')) st.color = '#' + c.getAttribute('rgb').replace(/^FF/i, '').toUpperCase();
        }
        const fillId = parseInt(xf.getAttribute('fillId') || '0');
        const fill = fills[fillId];
        if (fill) {
          const fg = fill.getElementsByTagName('fgColor')[0];
          if (fg && fg.getAttribute('rgb')) st.bg = '#' + fg.getAttribute('rgb').replace(/^FF/i, '').toUpperCase();
        }
        const al = xf.getElementsByTagName('alignment')[0];
        if (al) { const h = al.getAttribute('horizontal'); if (h === 'center') st.al = 'c'; else if (h === 'right') st.al = 'r'; }
        styleList.push(st);
      }
    }
    const wbXml = entries.find(e => e.name === 'xl/workbook.xml');
    let sheetTarget = 'xl/worksheets/sheet1.xml';
    if (wbXml) {
      const xml = new DOMParser().parseFromString(new TextDecoder().decode(wbXml.bytes), 'application/xml');
      const sheet = xml.getElementsByTagName('sheet')[0];
      const rid = sheet && sheet.getAttribute('r:id');
      const relsEntry = entries.find(e => e.name === 'xl/_rels/workbook.xml.rels');
      if (rid && relsEntry) {
        const relXml = new DOMParser().parseFromString(new TextDecoder().decode(relsEntry.bytes), 'application/xml');
        for (const rel of relXml.getElementsByTagName('Relationship')) {
          if (rel.getAttribute('Id') === rid) sheetTarget = 'xl/' + rel.getAttribute('Target').replace(/^\//, '').replace(/^xl\//, '');
        }
      }
    }
    const sheetEntry = entries.find(e => e.name === sheetTarget) || entries.find(e => /worksheets\/.*\.xml$/.test(e.name));
    if (!sheetEntry) throw new Error('This file does not look like an .xlsx workbook');
    const xml = new DOMParser().parseFromString(new TextDecoder().decode(sheetEntry.bytes), 'application/xml');
    const cells = {};
    for (const row of xml.getElementsByTagName('row')) {
      for (const c of row.getElementsByTagName('c')) {
        const ref = c.getAttribute('r');
        if (!ref) continue;
        const t = c.getAttribute('t');
        const vEl = c.getElementsByTagName('v')[0];
        const isEl = c.getElementsByTagName('t')[0];
        let val = '';
        if (t === 's') val = shared[parseInt(vEl && vEl.textContent || '0')] ?? '';
        else if (t === 'inlineStr' && isEl) val = isEl.textContent;
        else if (t === 'str' && vEl) val = vEl.textContent;
        else if (vEl) { const n = parseFloat(vEl.textContent); val = isNaN(n) ? vEl.textContent : n; }
        const st = styleList[parseInt(c.getAttribute('s') || '0')] || null;
        cells[ref] = { v: val, ...(st && Object.keys(st).length ? { st } : {}) };
      }
    }
    return cells;
  },
};

/* ---------------- PPTX ---------------- */
const EMU_W = 12192000, EMU_H = 6858000;
const SlideIO = {
  async exportPptx(slides) {
    const enc = s => new TextEncoder().encode(s);
    const entries = [];
    const slideRels = [];
    const notesOverrides = [];
    let mediaCount = 0;
    slides.forEach((sl, si) => {
      const rels = [];
      const shapesXml = [];
      let idc = 1;
      for (const box of sl.boxes) {
        idc++;
        const x = Math.round(box.x / 100 * EMU_W), y = Math.round(box.y / 100 * EMU_H);
        const w = Math.round(box.w / 100 * EMU_W), h = Math.round(box.h / 100 * EMU_H);
        if (box.type === 'img' && box.src) {
          mediaCount++;
          const ext = (box.mime || 'image/png').includes('jpeg') ? 'jpeg' : (box.mime || 'image/png').includes('gif') ? 'gif' : 'png';
          const bytes = dataURLToBytes(box.src);
          entries.push({ name: `ppt/media/image${mediaCount}.${ext}`, data: bytes });
          const rid = `rId${rels.length + 1}`;
          rels.push(`<Relationship Id="${rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image${mediaCount}.${ext}"/>`);
          shapesXml.push(`<p:pic><p:nvPicPr><p:cNvPr id="${idc}" name="Image ${idc}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`);
        } else {
          const lines = String(box.text || '').split('\n');
          const paras = lines.map(line => {
            const sz = Math.round((box.fontSize || 18) * 100);
            return `<a:p><a:pPr algn="${box.align || 'l'}"/>${line ? `<a:r><a:rPr lang="en-US" sz="${sz}" b="${box.bold ? 1 : 0}" dirty="0"><a:solidFill><a:srgbClr val="${(box.color || '1B2733').replace('#', '').toUpperCase()}"/></a:solidFill></a:rPr><a:t>${xesc(line)}</a:t></a:r>` : '<a:endParaRPr lang="en-US"/>'}</a:p>`;
          }).join('');
          shapesXml.push(`<p:sp><p:nvSpPr><p:cNvPr id="${idc}" name="TextBox ${idc}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paras}</p:txBody></p:sp>`);
        }
      }
      const bg = sl.bg ? `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${sl.bg.replace('#', '').toUpperCase()}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` : '';
      const trans = { fade: '<p:fade/>', push: '<p:push dir="u"/>', wipe: '<p:wipe dir="r"/>', zoom: '<p:zoom/>', reveal: '<p:reveal thruBlk="0" dir="horz"/>' }[sl.trans || 'none'] || '';
      const slide = XML_HDR + `<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld>${bg}<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapesXml.join('')}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${trans ? `<p:transition spd="med">${trans}</p:transition>` : ''}</p:sld>`;
      // speaker notes: real notesSlide part so notes survive into PowerPoint
      if (sl.notes && String(sl.notes).trim()) {
        rels.push(`<Relationship Id="rId${rels.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide${si + 1}.xml"/>`);
        notesOverrides.push(`<Override PartName="/ppt/notesSlides/notesSlide${si + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`);
        entries.push({ name: `ppt/notesSlides/notesSlide${si + 1}.xml`, data: enc(XML_HDR +
          '<p:notes xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
          '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' +
          `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Notes Placeholder"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr>` +
          `<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${EMU_H}" cy="${EMU_W}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>` +
          `<p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${xesc(String(sl.notes).trim())}</a:t></a:r></a:p></p:txBody></p:sp>` +
          '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>') });
        entries.push({ name: `ppt/notesSlides/_rels/notesSlide${si + 1}.xml.rels`, data: enc(XML_HDR +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="../slides/slide${si + 1}.xml"/></Relationships>`) });
      }
      entries.push({ name: `ppt/slides/slide${si + 1}.xml`, data: enc(slide) });
      entries.push({ name: `ppt/slides/_rels/slide${si + 1}.xml.rels`, data: enc(XML_HDR + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`) });
      slideRels.push(`<Relationship Id="rId${si + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${si + 1}.xml"/>`);
    });
    // presentation + master + layout + theme
    entries.push({ name: 'ppt/presentation.xml', data: enc(XML_HDR +
      `<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">` +
      `<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>` +
      `<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 2}"/>`).join('')}</p:sldIdLst>` +
      `<p:sldSz cx="${EMU_W}" cy="${EMU_H}"/><p:notesSz cx="${EMU_H}" cy="${EMU_W}"/></p:presentation>`) });
    entries.push({ name: 'ppt/_rels/presentation.xml.rels', data: enc(XML_HDR +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>' +
      slideRels.join('') +
      `<Relationship Id="rId${slides.length + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="theme/theme1.xml"/>` +
      '</Relationships>') });
    entries.push({ name: 'ppt/slideMasters/slideMaster1.xml', data: enc(XML_HDR +
      '<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
      '<p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>' +
      '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>') });
    entries.push({ name: 'ppt/slideMasters/_rels/slideMaster1.xml.rels', data: enc(XML_HDR +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>') });
    entries.push({ name: 'ppt/slideLayouts/slideLayout1.xml', data: enc(XML_HDR +
      '<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">' +
      '<p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>' +
      '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>') });
    entries.push({ name: 'ppt/slideLayouts/_rels/slideLayout1.xml.rels', data: enc(XML_HDR +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>') });
    entries.push({ name: 'ppt/theme/theme1.xml', data: enc(XML_HDR +
      '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="CloudDesk">' +
      '<a:themeElements><a:clrScheme name="CloudDesk"><a:dk1><a:srgbClr val="1B2733"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="2F4A6E"/></a:dk2><a:lt2><a:srgbClr val="EEF3FA"/></a:lt2><a:accent1><a:srgbClr val="2F6FEB"/></a:accent1><a:accent2><a:srgbClr val="56A0FF"/></a:accent2><a:accent3><a:srgbClr val="16A34A"/></a:accent3><a:accent4><a:srgbClr val="EA580C"/></a:accent4><a:accent5><a:srgbClr val="7C3AED"/></a:accent5><a:accent6><a:srgbClr val="DB2777"/></a:accent6><a:hlink><a:srgbClr val="2F6FEB"/></a:hlink><a:folHlink><a:srgbClr val="7C3AED"/></a:folHlink></a:clrScheme>' +
      '<a:fontScheme name="CloudDesk"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>' +
      '<a:fmtScheme name="CloudDesk"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>') });
    const ctDefaults = `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/>`;
    const ctOverrides = `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>` +
      slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join('') + notesOverrides.join('');
    entries.unshift({ name: '[Content_Types].xml', data: enc(XML_HDR + `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${ctDefaults}${ctOverrides}</Types>`) });
    entries.splice(1, 0, { name: '_rels/.rels', data: enc(XML_HDR + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/></Relationships>') });
    return Zip.create(entries);
  },
  async importPptx(blob) {
    const entries = await Zip.extract(blob);
    const find = n => entries.find(e => e.name === n);
    const slideNames = entries.filter(e => /^ppt\/slides\/slide\d+\.xml$/.test(e.name)).map(e => e.name).sort((a, b) => parseInt(a.match(/\d+/)[0]) - parseInt(b.match(/\d+/)[0]));
    const media = {};
    for (const e of entries) {
      const m = e.name.match(/^ppt\/media\/(.+)$/);
      if (m) {
        const mime = e.name.endsWith('.jpeg') || e.name.endsWith('.jpg') ? 'image/jpeg' : e.name.endsWith('.gif') ? 'image/gif' : 'image/png';
        let bin = ''; const b = e.bytes;
        for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
        media[m[1]] = 'data:' + mime + ';base64,' + btoa(bin);
      }
    }
    const slides = [];
    for (const name of slideNames) {
      const xml = new DOMParser().parseFromString(new TextDecoder().decode(find(name).bytes), 'application/xml');
      const relName = name.replace('slides/', 'slides/_rels/') + '.rels';
      const relMap = {};
      const relEntry = find(relName);
      if (relEntry) {
        const relXml = new DOMParser().parseFromString(new TextDecoder().decode(relEntry.bytes), 'application/xml');
        for (const r of relXml.getElementsByTagName('Relationship')) relMap[r.getAttribute('Id')] = r.getAttribute('Target');
      }
      const sl = { bg: null, boxes: [], trans: 'none' };
      const bgPr = xml.getElementsByTagName('p:bgPr')[0] || xml.getElementsByTagName('bgPr')[0];
      if (bgPr) {
        const c = bgPr.getElementsByTagName('a:srgbClr')[0] || bgPr.getElementsByTagName('srgbClr')[0];
        if (c) sl.bg = '#' + c.getAttribute('val');
      }
      const tr = xml.getElementsByTagName('p:transition')[0] || xml.getElementsByTagName('transition')[0];
      if (tr) {
        const kind = [...tr.children].find(ch => ['fade', 'push', 'wipe', 'zoom', 'reveal'].includes(ch.localName));
        if (kind) sl.trans = kind.localName;
      }
      let bid = 0;
      for (const sp of [...xml.getElementsByTagName('p:sp'), ...xml.getElementsByTagName('sp')]) {
        const off = sp.getElementsByTagName('a:off')[0], ext = sp.getElementsByTagName('a:ext')[0];
        if (!off || !ext) continue;
        const texts = [...sp.getElementsByTagName('a:t')].map(t => t.textContent);
        const rPr = sp.getElementsByTagName('a:rPr')[0];
        const box = {
          id: 'b' + (++bid), type: 'text',
          x: Math.round(parseInt(off.getAttribute('x') || 0) / EMU_W * 1000) / 10,
          y: Math.round(parseInt(off.getAttribute('y') || 0) / EMU_H * 1000) / 10,
          w: Math.round(parseInt(ext.getAttribute('cx') || 0) / EMU_W * 1000) / 10,
          h: Math.round(parseInt(ext.getAttribute('cy') || 0) / EMU_H * 1000) / 10,
          text: texts.join('\n'),
          fontSize: rPr && rPr.getAttribute('sz') ? parseInt(rPr.getAttribute('sz')) / 100 : 18,
          bold: rPr && rPr.getAttribute('b') === '1',
          color: '#' + ((rPr && rPr.getElementsByTagName('a:srgbClr')[0]) ? rPr.getElementsByTagName('a:srgbClr')[0].getAttribute('val') : '1B2733'),
        };
        sl.boxes.push(box);
      }
      for (const pic of [...xml.getElementsByTagName('p:pic'), ...xml.getElementsByTagName('pic')]) {
        const off = pic.getElementsByTagName('a:off')[0], ext = pic.getElementsByTagName('a:ext')[0];
        const blip = pic.getElementsByTagName('a:blip')[0];
        if (!off || !ext || !blip) continue;
        const rid = blip.getAttribute('r:embed');
        const target = relMap[rid];
        const mediaName = target && target.replace('../media/', 'ppt/media/').replace('media/', 'ppt/media/');
        const src = media[mediaName];
        if (!src) continue;
        sl.boxes.push({
          id: 'b' + (++bid), type: 'img', src,
          x: Math.round(parseInt(off.getAttribute('x') || 0) / EMU_W * 1000) / 10,
          y: Math.round(parseInt(off.getAttribute('y') || 0) / EMU_H * 1000) / 10,
          w: Math.round(parseInt(ext.getAttribute('cx') || 0) / EMU_W * 1000) / 10,
          h: Math.round(parseInt(ext.getAttribute('cy') || 0) / EMU_H * 1000) / 10,
        });
      }
      slides.push(sl);
    }
    // speaker notes: notesSlideN ↔ slideN (index-based match)
    for (const e2 of entries) {
      const m2 = e2.name.match(/notesSlide(\d+)\.xml$/);
      if (!m2) continue;
      const nx = new DOMParser().parseFromString(new TextDecoder().decode(e2.bytes), 'application/xml');
      const text = [...nx.getElementsByTagName('a:t')].map(t => t.textContent).join(' ').trim();
      const target = slides[parseInt(m2[1]) - 1];
      if (target && text && text !== 'Notes Placeholder') target.notes = text;
    }
    return slides;
  },
};

/* ---------------- Minimal PDF writer (text & image -> PDF) ---------------- */
const MiniPDF = {
  esc(s) { return s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)'); },
  latin1(s) {
    let out = '';
    for (const ch of s) { const c = ch.codePointAt(0); out += c <= 0xFF ? ch : '?'; }
    return out;
  },
  build(objects) {
    // objects: [{num, body: string|Uint8Array}]
    const enc = new TextEncoder();
    const parts = [enc.encode('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')];
    const offsets = {};
    let len = parts[0].length;
    for (const o of objects) {
      offsets[o.num] = len;
      parts.push(enc.encode(`${o.num} 0 obj\n`));
      len += enc.encode(`${o.num} 0 obj\n`).length;
      if (typeof o.body === 'string') { const b = enc.encode(o.body); parts.push(b); len += b.length; }
      else { parts.push(o.body); len += o.body.length; }
      const tail = enc.encode('\nendobj\n');
      parts.push(tail); len += tail.length;
    }
    const xrefStart = len;
    let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i <= objects.length; i++) xref += String(offsets[i]).padStart(10, '0') + ' 00000 n \n';
    xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
    parts.push(enc.encode(xref));
    return new Blob(parts, { type: 'application/pdf' });
  },
  /* text -> PDF (A4 pages, Helvetica) */
  textToPdf(title, text) {
    const objects = [];
    const W = 595, H = 842, M = 50, LH = 16;
    const wrapText = (s, max) => {
      const lines = [];
      for (const raw of s.split('\n')) {
        if (!raw) { lines.push(''); continue; }
        let line = '';
        for (const word of raw.split(' ')) {
          if ((line + ' ' + word).trim().length > max) { lines.push(line.trim()); line = word; }
          else line += ' ' + word;
        }
        lines.push(line.trim());
      }
      return lines;
    };
    const lines = wrapText(this.latin1(text), 88);
    const perPage = Math.floor((H - M * 2) / LH) - 2;
    const pages = [];
    for (let i = 0; i < lines.length; i += perPage) pages.push(lines.slice(i, i + perPage));
    if (!pages.length) pages.push(['']);
    objects.push({ num: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' });
    // fonts are objects 3 and 4; page i is object 5+2i, its content stream 6+2i
    const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
    objects.push({ num: 2, body: `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>` });
    objects.push({ num: 3, body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>' });
    objects.push({ num: 4, body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>' });
    pages.forEach((pl, pi) => {
      let stream = 'BT /F2 16 Tf 50 ' + (H - M - 8) + ' Td (' + this.esc(this.latin1(title)) + ') Tj ET\n';
      stream += 'BT /F1 11 Tf\n';
      pl.forEach((line, li) => {
        stream += `1 0 0 1 50 ${H - M - 34 - li * LH} Tm (${this.esc(line)}) Tj\n`;
      });
      stream += 'ET';
      objects.push({ num: 5 + pi * 2, body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + pi * 2} 0 R >>` });
      objects.push({ num: 6 + pi * 2, body: `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream` });
    });
    return this.build(objects);
  },
  async imageToPdf(blob, mime) {
    // JPEG direct; everything else re-encodes to JPEG via canvas
    let jpg = blob, w = 0, h = 0;
    const isJpeg = (mime || '').includes('jpeg') || (mime || '').includes('jpg');
    const bmp = await createImageBitmap(blob);
    w = bmp.width; h = bmp.height;
    if (!isJpeg) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(bmp, 0, 0);
      const dataUrl = c.toDataURL('image/jpeg', 0.92);
      jpg = new Blob([dataURLToBytes(dataUrl)], { type: 'image/jpeg' });
    }
    const bytes = new Uint8Array(await jpg.arrayBuffer());
    const W = Math.round(w * 0.75), H = Math.round(h * 0.75);
    const objects = [
      { num: 1, body: '<< /Type /Catalog /Pages 2 0 R >>' },
      { num: 2, body: '<< /Type /Pages /Kids [4 0 R] /Count 1 >>' },
      { num: 3, body: `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>` },
    ];
    const imgNum = objects.length; // 3
    objects.push({ num: 4, body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 3 0 R >> >> /Contents 5 0 R >>` });
    const stream = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    objects.push({ num: 5, body: `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream` });
    return this.build([...objects.filter(o => o.num !== 3), { num: 3, body: bytes }]);
  },
};
