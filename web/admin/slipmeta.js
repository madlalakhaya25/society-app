// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Was a proof of payment made or saved again by editing software? Reads the PDF's own details (Producer, Creator, dates) or a
// photo's "Software" tag (JPEG EXIF, PNG text). Pure functions; read on the admin's phone, nothing is sent but the warning.
// Banking apps and phones do not write these editors' names, so a match is worth a look. It never proves anything by itself.

import { fmtDay } from './fmt.js';

const EDITORS = /photoshop|illustrator|lightroom|gimp|canva|picsart|snapseed|pixelmator|affinity|inkscape|paint\.net|ilovepdf|smallpdf|sejda|pdfescape|pdf-xchange|pdfelement|nitro|foxit phantom|phantompdf|acrobat pro|pdf ?filler|pdffiller|soda pdf|libreoffice|openoffice|microsoft.{0,6}word|microsoft.{0,6}excel|wps office|google docs|fotor|polarr|vsco|meitu|photo ?editor|photoroom/i;

/** "Edited with …" from a PDF's details (pdf.js getMetadata().info), or ''. */
export function pdfEditedNote(info) {
  const i = info || {};
  const tool = [i.Producer, i.Creator].map((x) => String(x || '')).find((x) => EDITORS.test(x));
  if (tool) return `Proof was saved with ${tool.slice(0, 40)}: check it was not changed`;
  const c = pdfDate(i.CreationDate), m = pdfDate(i.ModDate);
  if (c && m && m - c > 10 * 60e3) return `Proof PDF was changed after it was made (${fmtDay(m)}): check it`;
  return '';
}
/** A PDF date ("D:20261204101500+02'00'") in milliseconds, or 0. */
export function pdfDate(s) {
  const m = String(s || '').match(/^D?:?(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/);
  if (!m) return 0;
  const t = Date.UTC(+m[1], (+m[2] || 1) - 1, +m[3] || 1, +m[4] || 0, +m[5] || 0, +m[6] || 0);
  return isNaN(t) ? 0 : t;
}

/** The "Software" a photo or screenshot was saved with (JPEG EXIF tag 0x0131, or PNG text "Software"), or ''. */
export function imageSoftware(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || []);
  if (b[0] === 0xff && b[1] === 0xd8) return jpegSoftware(b);
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return pngSoftware(b);
  return '';
}
function jpegSoftware(b) {
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const marker = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (marker === 0xe1 && String.fromCharCode(...b.slice(i + 4, i + 8)) === 'Exif') return tiffSoftware(b, i + 10);
    if (marker === 0xda) break; // the picture itself starts: no more tags
    i += 2 + len;
  }
  return '';
}
function tiffSoftware(b, t) {
  const le = b[t] === 0x49; // "II" little-endian, "MM" big-endian
  const u16 = (o) => (le ? b[t + o] | (b[t + o + 1] << 8) : (b[t + o] << 8) | b[t + o + 1]);
  const u32 = (o) => (le ? (b[t + o] | (b[t + o + 1] << 8) | (b[t + o + 2] << 16) | (b[t + o + 3] << 24)) >>> 0 : ((b[t + o] << 24) | (b[t + o + 1] << 16) | (b[t + o + 2] << 8) | b[t + o + 3]) >>> 0);
  const ifd = u32(4), n = u16(ifd);
  for (let k = 0; k < n && k < 200; k++) {
    const e = ifd + 2 + k * 12;
    if (u16(e) !== 0x0131) continue;
    const count = u32(e + 4), off = count > 4 ? u32(e + 8) : e + 8;
    return String.fromCharCode(...b.slice(t + off, t + off + Math.min(count, 80))).replace(/\0.*$/s, '').trim();
  }
  return '';
}
function pngSoftware(b) {
  let i = 8;
  while (i + 8 < b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0, type = String.fromCharCode(...b.slice(i + 4, i + 8));
    if (type === 'tEXt' || type === 'iTXt') {
      const txt = String.fromCharCode(...b.slice(i + 8, i + 8 + Math.min(len, 200)));
      const [k, ...rest] = txt.split('\0');
      if (k === 'Software') return rest.join(' ').replace(/[^\x20-\x7e]/g, '').trim().slice(0, 80);
    }
    if (type === 'IDAT' || type === 'IEND') break;
    i += 12 + len;
  }
  return '';
}
/** "Edited with …" for a photo or screenshot, or ''. */
export function imageEditedNote(bytes) {
  const sw = imageSoftware(bytes);
  return sw && EDITORS.test(sw) ? `Proof picture was saved with ${sw.slice(0, 40)}: check it was not changed` : '';
}
