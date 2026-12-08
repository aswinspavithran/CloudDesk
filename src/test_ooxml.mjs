/* Generate DOCX/XLSX/PPTX files with CloudDesk's own generators, then
   save them for validation with python-docx / openpyxl / python-pptx. */
import { readFileSync, writeFileSync, mkdirSync } from 'fs';

const code = [
  '/home/z/my-project/scripts/clouddesk/p05_core.js',
  '/home/z/my-project/scripts/clouddesk/p07_fszip.js',
  '/home/z/my-project/scripts/clouddesk/p13_office.js',
].map(p => readFileSync(p, 'utf8')).join('\n');

// Evaluate the shared code in this module's scope
const factory = new Function(code + `
return { Zip, DocIO, SheetIO, SlideIO, xesc, colLetter };
`);
const { Zip, DocIO, SheetIO, SlideIO } = factory();

async function blobToBuf(blob) { return Buffer.from(await blob.arrayBuffer()); }

const div = { // emulate the small DOM subset exportDocx needs
  childNodes: [
    { nodeType: 1, tagName: 'H1', childNodes: [{ nodeType: 3, nodeValue: 'Quarterly Report' }] },
    { nodeType: 1, tagName: 'P', childNodes: [
      { nodeType: 3, nodeValue: 'Revenue grew ' },
      { nodeType: 1, tagName: 'B', childNodes: [{ nodeType: 3, nodeValue: '18%' }] },
      { nodeType: 3, nodeValue: ' quarter over quarter.' },
    ] },
    { nodeType: 1, tagName: 'TABLE', querySelectorAll: () => [
      { children: [{ children: [], textContent: 'Item' }, { children: [], textContent: 'Qty' }] },
      { children: [{ children: [], textContent: 'Keyboard' }, { children: [], textContent: '3' }] },
    ] },
  ],
};

mkdirSync('/tmp/ooxml', { recursive: true });
const docx = await DocIO.exportDocx(div);
writeFileSync('/tmp/ooxml/test.docx', await blobToBuf(docx));

const xlsx = await SheetIO.exportXlsx({ A1: { v: 'Item' }, B1: { v: 'Qty' }, A2: { v: 'Keyboard' }, B2: { v: 3 }, C2: { v: 89.7 } });
writeFileSync('/tmp/ooxml/test.xlsx', await blobToBuf(xlsx));

const img1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const pptx = await SlideIO.exportPptx([
  { bg: '#F0F6FF', boxes: [
    { id: 'b1', type: 'text', x: 8, y: 30, w: 84, h: 20, text: 'CloudDeck Deck', fontSize: 40, bold: true, color: '#1B2733', align: 'l' },
    { id: 'b2', type: 'img', x: 30, y: 55, w: 40, h: 30, src: img1x1, mime: 'image/png' },
  ] },
  { boxes: [{ id: 'b3', type: 'text', x: 10, y: 20, w: 80, h: 15, text: 'Slide two\nwith newline', fontSize: 22 }] },
]);
// MiniPDF lives in p13_office.js; extract just its definition (the file also
// contains import code needing DOMParser, which the test harness does not need).
const p13 = readFileSync('/home/z/my-project/scripts/clouddesk/p13_office.js', 'utf8');
const miniSrc = p13.slice(p13.indexOf('const MiniPDF'), p13.indexOf('\n};', p13.indexOf('const MiniPDF')) + 3);
const factory2 = new Function('dataURLToBytes', 'Blob', miniSrc + '\nreturn { MiniPDF };');
const { MiniPDF } = factory2(null, globalThis.Blob);

const pdf = MiniPDF.textToPdf('Meeting Notes', 'CloudDesk can turn plain text into a real PDF.\n\nSecond line with (parentheses) and 100% safe escaping.\n\n'.repeat(30));
writeFileSync('/tmp/ooxml/test.pdf', await blobToBuf(pdf));
console.log('generated:', docx.size, xlsx.size, pptx.size, pdf.size, 'bytes');
