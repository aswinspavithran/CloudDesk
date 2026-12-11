/* ==================================================================
   CloudDesk — core utilities & icons
   ================================================================== */
'use strict';

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const uid = () => 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}
function svgEl(pathData, size = 16, sw = 1.9) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
  s.setAttribute('stroke-width', sw); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  for (const d of Array.isArray(pathData) ? pathData : [pathData]) {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d); s.appendChild(p);
  }
  return s;
}

/* ---------------- Icon set (Fluent-ish stroke icons) ---------------- */
const ICONS = {
  keyboard: ['M3 7h18v10H3z', 'M6 10h.01', 'M9.25 10h.01', 'M12.5 10h.01', 'M15.75 10h.01', 'M7 13.5h10'],
  mouse: ['M12 3v6', 'M8.5 3.5h7a3.5 3.5 0 0 1 3.5 3.5v10a3.5 3.5 0 0 1-3.5 3.5h-7A3.5 3.5 0 0 1 5 17V7a3.5 3.5 0 0 1 3.5-3.5z'],
  maximize: ['M15 3h6v6', 'M9 21H3v-6', 'M21 3l-7 7', 'M3 21l7-7'],
  minimize: ['M4 14h6v6', 'M20 10h-6V4', 'M14 10l7-7', 'M3 21l7-7'],
  unlock: ['M7 11V7a5 5 0 0 1 10 0', 'M5 11h14v10H5z'],
  zap: ['M13 2L4 14h6l-1 8 9-12h-6l1-8z'],
  'zap-off': ['M13 2L4 14h6l-1 8 9-12h-6l1-8z', 'M3 3l18 18'],
  sliders: ['M4 6h16', 'M4 12h16', 'M4 18h16', 'M8 4v4', 'M15 10v4', 'M11 16v4'],

  logo: [['M6.5 19a4.5 4.5 0 0 1-.42-8.98 7 7 0 0 1 13.6 1.7A4.2 4.2 0 0 1 18 19.9'], ['M9 22h9']],
  folder: [['M4 20h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.19 4.9A2 2 0 0 0 7.5 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z']],
  'folder-plus': [['M4 20h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.19 4.9A2 2 0 0 0 7.5 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2Z'], ['M12 10v6', 'M9 13h6']],
  file: [['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'], ['M14 2v5h6']],
  'file-text': [['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'], ['M14 2v5h6'], ['M9 13h6', 'M9 17h6', 'M9 9h2']],
  image: [['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z'], ['M9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z'], ['m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21']],
  music: [['M9 18V5l12-2v13'], ['M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z', 'M21 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z']],
  video: [['m22 8-6 4 6 4V8Z'], ['M14 6H4a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2Z']],
  code: [['m16 18 6-6-6-6', 'm8 6-6 6 6 6']],
  terminal: [['m4 17 6-6-6-6'], ['M12 19h8']],
  calculator: [['M5 2h14a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z'], ['M8 6h8'], ['M8 11h.01', 'M12 11h.01', 'M16 11h.01', 'M8 15h.01', 'M12 15h.01', 'M16 15h.01', 'M8 19h.01', 'M12 19h.01', 'M16 19h.01']],
  pen: [['M12 20h9'], ['M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z']],
  palette: [['M12 22a10 10 0 1 1 10-10c0 4.6-3.4 6.5-6.5 6.5H13a2 2 0 0 0-1.5 3.3 2 2 0 0 1 .5 1.2Z'], ['M7.5 10.5h.01', 'M12 7.5h.01', 'M16.5 10.5h.01']],
  brush: [['M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08'], ['M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02Z']],
  globe: [['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z'], ['M2 12h20'], ['M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10Z']],
  settings: [['M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.23.53.74.91 1.32 1H21a2 2 0 1 1 0 4h-.09c-.58.09-1.09.47-1.32 1Z'], ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z']],
  store: [['M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6Z'], ['M3 6h18'], ['M16 10a4 4 0 0 1-8 0']],
  monitor: [['M22 12h-4l-3 9L9 3l-3 9H2']],
  table: [['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z'], ['M3 9h18', 'M3 15h18', 'M9 3v18', 'M15 3v18']],
  presentation: [['M2 3h20'], ['M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3'], ['m7 21 5-5 5 5']],
  archive: [['M2 3h20v5H2z'], ['M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8'], ['M10 12h4']],
  trash: [['M3 6h18'], ['M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6'], ['M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2'], ['M10 11v6', 'M14 11v6']],
  search: [['M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z'], ['m21 21-4.3-4.3']],
  star: [['m12 2 3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.26L7 14.14 2 9.27l6.91-1.01L12 2Z']],
  clock: [['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z'], ['M12 6v6l4 2']],
  sticky: [['M16 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h9l5-5V5a2 2 0 0 0-2-2Z'], ['M14 21v-4a2 2 0 0 1 2-2h4']],
  gamepad: [['M6 11h4', 'M8 9v4'], ['M15 12h.01', 'M18 10h.01'], ['M17.32 5H6.68a4 4 0 0 0-3.98 3.59C2.6 9.42 2 14.46 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.41-1.41A2 2 0 0 1 9.83 16h4.34a2 2 0 0 1 1.42.59L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.54-.6-6.58-.7-7.41A4 4 0 0 0 17.32 5Z']],
  user: [['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2'], ['M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z']],
  power: [['M12 3v8'], ['M18.4 6.6a9 9 0 1 1-12.8 0']],
  lock: [['M4 11h16v10H4z'], ['M8 11V7a4 4 0 0 1 8 0v4']],
  plus: [['M12 5v14', 'M5 12h14']],
  upload: [['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'], ['m17 8-5-5-5 5'], ['M12 3v12']],
  download: [['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'], ['m7 10 5 5 5-5'], ['M12 15V3']],
  copy: [['M9 9h13v13H9z'], ['M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1']],
  cut: [['M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z', 'M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z'], ['M20 4 8.12 15.88', 'M14.47 14.48 20 20', 'M8.12 8.12 12 12']],
  paste: [['M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2'], ['M9 2h6v4H9z']],
  edit: [['M12 20h9'], ['M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z']],
  eye: [['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z'], ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z']],
  grid: [['M3 3h7v7H3z', 'M14 3h7v7h-7z', 'M14 14h7v7h-7z', 'M3 14h7v7H3z']],
  list: [['M8 6h13', 'M8 12h13', 'M8 18h13', 'M3 6h.01', 'M3 12h.01', 'M3 18h.01']],
  'arrow-left': [['m12 19-7-7 7-7'], ['M19 12H5']],
  'arrow-right': [['m12 5 7 7-7 7'], ['M5 12h14']],
  'arrow-up': [['m5 12 7-7 7 7'], ['M12 19V5']],
  refresh: [['M3 12a9 9 0 0 1 15.3-6.4L21 8'], ['M21 3v5h-5'], ['M21 12a9 9 0 0 1-15.3 6.4L3 16'], ['M3 21v-5h5']],
  more: [['M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z', 'M19 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z', 'M5 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z']],
  moon: [['M12 3a6.36 6.36 0 0 0 9 9 9 9 0 1 1-9-9Z']],
  sun: [['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z'], ['M12 1v2', 'M12 21v2', 'M4.2 4.2l1.4 1.4', 'M18.4 18.4l1.4 1.4', 'M1 12h2', 'M21 12h2', 'M4.2 19.8l1.4-1.4', 'M18.4 5.6l1.4-1.4']],
  'hard-drive': [['M22 12H2'], ['M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11Z'], ['M6 16h.01', 'M10 16h.01']],
  info: [['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z'], ['M12 16v-4', 'M12 8h.01']],
  alert: [['m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z'], ['M12 9v4', 'M12 17h.01']],
  check: [['m20 6-11 11-5-5']],
  external: [['M15 3h6v6'], ['m10 14 11-11'], ['M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5']],
  home: [['m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z'], ['M9 22V12h6v10']],
  calendar: [['M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z'], ['M16 2v4', 'M8 2v4', 'M3 10h18']],
  bell: [['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9'], ['M10.3 21a1.94 1.94 0 0 0 3.4 0']],
  share: [['M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8'], ['m16 6-4-4-4 4'], ['M12 2v13']],
  play: [['m6 3 14 9-14 9V3Z']],
  pause: [['M7 4h3v16H7z', 'M14 4h3v16h-3z']],
  'skip-back': [['m19 20-9-8 9-8v16Z'], ['M5 4v16']],
  'skip-fwd': [['m5 4 9 8-9 8V4Z'], ['M19 4v16']],
  rotate: [['M21 12a9 9 0 1 1-2.64-6.36L21 8'], ['M21 3v5h-5']],
  help: [['M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3'], ['M12 17h.01'], ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z']],
  'flip-h': [['M12 2v20'], ['M4 8 1 12l3 4'], ['M20 8l3 4-3 4']],
  crop: [['M6 2v14a2 2 0 0 0 2 2h14'], ['M18 22V8a2 2 0 0 0-2-2H2']],
  undo: [['M3 7v6h6'], ['M21 17a9 9 0 0 0-15-6.7L3 13']],
  redo: [['M21 7v6h-6'], ['M3 17a9 9 0 0 1 15-6.7L21 13']],
  save: [['M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z'], ['M17 21v-8H7v8', 'M7 3v5h8']],
  eraser: [['m7 21-4.3-4.3a2 2 0 0 1 0-2.8l9.6-9.6a2 2 0 0 1 2.8 0l5.6 5.6a2 2 0 0 1 0 2.8L13 21H7Z'], ['M22 21H7'], ['m5 11 9 9']],
  type: [['M4 7V4h16v3'], ['M9 20h6', 'M12 4v16']],
  link: [['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71'], ['M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71']],
  book: [['M4 19.5A2.5 2.5 0 0 1 6.5 17H20'], ['M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z']],
  cpu: [['M6 6h12v12H6z'], ['M9 2v4', 'M15 2v4', 'M9 18v4', 'M15 18v4', 'M2 9h4', 'M2 15h4', 'M18 9h4', 'M18 15h4']],
  wifi: [['M5 12.55a11 11 0 0 1 14.08 0'], ['M1.42 9a16 16 0 0 1 21.16 0'], ['M8.53 16.11a6 6 0 0 1 6.95 0'], ['M12 20h.01']],
  'wifi-off': [['m2 2 20 20'], ['M8.53 16.11a6 6 0 0 1 6.95 0'], ['M5 12.55a11 11 0 0 1 5.17-2.39', 'M1.42 9a16 16 0 0 1 10.7-4.87', 'M16.9 10.13a11 11 0 0 1 1.98 2.42', 'M12 20h.01']],
  volume: [['M11 5 6 9H2v6h4l5 4V5Z'], ['M15.54 8.46a5 5 0 0 1 0 7.07', 'M19.07 4.93a10 10 0 0 1 0 14.14']],
  battery: [['M2 7h17v10H2z'], ['M22 11v2']],
  chevron: [['m9 18 6-6-6-6']],
  'chev-down': [['m6 9 6 6 6-6']],
  'chev-up': [['m18 15-6-6-6 6']],
  'chev-left': [['m15 18-6-6 6-6']],
  x: [['M18 6 6 18', 'm6 6 12 12']],
  minus: [['M5 12h14']],
  square: [['M5 5h14v14H5z']],
  restore: [['M8 8h13v13H8z'], ['M3 16V3h13']],
  pin: [['M12 17v5'], ['M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1Z']],
  filter: [['M3 5h18l-7 8v6l-4-2v-4Z']],
  sort: [['m3 8 4-4 4 4'], ['M7 4v16'], ['m21 16-4 4-4-4'], ['M17 20V4']],
  zap: [['M13 2 3 14h7l-1 8 10-12h-7l1-8Z']],
  cloud: [['M17.5 19a4.5 4.5 0 0 0-.42-8.98 7 7 0 0 0-13.6 1.7A4.2 4.2 0 0 0 6 19.9h11.5Z']],
  'cloud-off': [['m2 2 20 20'], ['M8.5 3.5A7 7 0 0 1 17.08 10a4.5 4.5 0 0 1 2.4 6.66'], ['M6 8a4.2 4.2 0 0 0-2.52 6.9A4.2 4.2 0 0 0 6 19.9h11.5']],
  pdf: [['M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'], ['M14 2v5h6'], ['M9 13h3a1.5 1.5 0 0 0 0-3H9v8']],
  circle: [['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z']],
  maximize2: [['m15 3h6v6'], ['m9 21H3v-6'], ['M21 3l-7 7'], ['M3 21l7-7']],
  'log-out': [['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4'], ['m16 17 5-5-5-5'], ['M21 12H9']],
  disc: [['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z'], ['M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z']],
  phone: [['M5 2h14v20H5z'], ['M9 18h6']],
  repeat: [['m17 2 4 4-4 4'], ['M3 11v-1a4 4 0 0 1 4-4h14'], ['m7 22-4-4 4-4'], ['M21 13v1a4 4 0 0 1-4 4H3']],
  sliders: [['M4 21v-7', 'M4 10V3', 'M12 21v-9', 'M12 8V3', 'M20 21v-5', 'M20 12V3'], ['M1 14h6', 'M9 8h6', 'M17 16h6']],
  send: [['m22 2-7 20-4-9-9-4Z'], ['M22 2 11 13']],
  flag: [['M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z'], ['M4 22v-7']],
  message: [['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z']],
  users: [['M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2'], ['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'], ['M23 21v-2a4 4 0 0 0-3-3.87'], ['M16 3.13a4 4 0 0 1 0 7.75']],
  activity: [['M22 12h-4l-3 9L9 3l-3 9H2']],
  shield: [['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z']],
  megaphone: [['m3 11 18-5v12L3 14v-3z'], ['M11.6 16.8a3 3 0 1 1-5.8-1.6']],
  smile: [['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z'], ['M8 14s1.5 2 4 2 4-2 4-2'], ['M9 9h.01'], ['M15 9h.01']],
  'pin-off': [['M12 17v5'], ['M15 9.88V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1v2.88'], ['m9 12-4.5 2.4a2 2 0 0 0-1 1.76V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.84a2 2 0 0 0-1-1.76L12 12'], ['m2 2 20 20']],
  expand: [['M15 3h6v6'], ['M9 21H3v-6'], ['M21 3l-7 7'], ['M3 21l7-7']],
  signout: [['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4'], ['m16 17 5-5-5-5'], ['M21 12H9']],
  volume: [['M11 5 6 9H2v6h4l5 4V5z'], ['M15.5 8.5a5 5 0 0 1 0 7']],
  wifi: [['M5 12.5a10 10 0 0 1 14 0'], ['M8.5 15.5a6 6 0 0 1 7 0'], ['M12 19h.01']],
  wifiOff: [['M2 2l20 20'], ['M8.5 15.5a6 6 0 0 1 7 0'], ['M5 12.5a10 10 0 0 1 5-2.6'], ['M12 19h.01']],
  accessibility: [['M12 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4z'], ['M5 8h14'], ['M12 8v6'], ['M12 14l4 6'], ['M12 14l-4 6']],
  eye: [['M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7z'], ['M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z']],
  eyeOff: [['M2 2l20 20'], ['M6.7 6.7A10.6 10.6 0 0 0 2 12s3 7 10 7a10.7 10.7 0 0 0 5.3-1.4'], ['M9.9 4.2A10.9 10.9 0 0 1 12 4c7 0 10 7 10 7a17 17 0 0 1-2.4 3.4'], ['M9.9 9.9a3 3 0 0 0 4.2 4.2']],
  mic: [['M12 2a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V5a3 3 0 0 1 3-3z'], ['M19 10v1a7 7 0 0 1-14 0v-1'], ['M12 18v4']],
  paperclip: [['m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5']],
  usersGroup: [['M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2'], ['M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'], ['M23 21v-2a4 4 0 0 0-3-3.87'], ['M16 3.13a4 4 0 0 1 0 7.75']],
  share2: [['M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8'], ['m16 6-4-4-4 4'], ['M12 2v13']],
  play: [['m6 3 14 9-14 9V3Z']],
};
function ic(name, size = 16, cls = '') {
  const paths = ICONS[name] || ICONS.file;
  const inner = paths.map(d => `<path d="${d}"/>`).join('');
  return `<svg class="${cls}" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${Math.max(1.6, size / 10)}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

/* ---------------- Formatting helpers ---------------- */
function fmtBytes(n) {
  if (n === 0 || n == null) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(Math.abs(n)) / Math.log(1024)));
  return (n / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1) + ' ' + u[i];
}
function fmtDate(ts, withTime = true) {
  const d = new Date(ts);
  const date = d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  return withTime ? date + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : date;
}
function extOf(name) { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; }
const MIME_MAP = { txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', html: 'text/html', css: 'text/css', js: 'text/javascript', json: 'application/json', xml: 'application/xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', svg: 'image/svg+xml', gif: 'image/gif', bmp: 'image/bmp',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', mkv: 'video/x-matroska',
  pdf: 'application/pdf', zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
function mimeOf(name) { return MIME_MAP[extOf(name)] || 'application/octet-stream'; }
function kindOfExt(ext) {
  if (['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'bmp'].includes(ext)) return 'image';
  if (['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(ext)) return 'audio';
  if (['mp4', 'webm', 'mov', 'mkv'].includes(ext)) return 'video';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'zip') return 'zip';
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) return 'doc';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return 'sheet';
  if (['ppt', 'pptx'].includes(ext)) return 'slides';
  if (['html', 'css', 'js', 'json', 'xml'].includes(ext)) return 'code';
  if (['txt', 'md', 'log', 'ini', 'yaml', 'yml'].includes(ext)) return 'text';
  return 'other';
}
const EXT_ICON = { image: 'image', audio: 'music', video: 'video', pdf: 'pdf', zip: 'archive', doc: 'book', sheet: 'table', slides: 'presentation', code: 'code', text: 'file-text', other: 'file' };

const UPLOAD_EXT_WHITELIST = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'md', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'svg', 'gif', 'bmp',
  'mp3', 'wav', 'ogg', 'm4a', 'mp4', 'webm', 'mov', 'mkv', 'zip', 'html', 'css', 'js', 'json', 'xml', 'log', 'ini', 'yaml', 'yml', 'cdshare', 'cdbackup'];
const MAX_UPLOAD = 60 * 1024 * 1024;

/* ---------------- Async blob helpers ---------------- */
async function blobToText(b) { return b.text(); }
function blobToDataURL(b) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); }); }
function dataURLToBytes(u) {
  const b64 = u.split(',')[1] || '';
  const bin = atob(b64); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 4000);
}
async function saveViaPicker(blob, name, types) {
  if (window.showSaveFilePicker) {
    try {
      const opts = { suggestedName: name };
      if (types && types.accept) opts.types = [types];
      const h = await window.showSaveFilePicker(opts);
      const w = await h.createWritable(); await w.write(blob); await w.close();
      return true;
    } catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  downloadBlob(blob, name); return true;
}
async function bytesFromBlob(b) { return new Uint8Array(await b.arrayBuffer()); }
