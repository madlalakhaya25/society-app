// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "Read the proof": finds the amount, the reference and the date on a proof of payment, on the admin's own device, and says
// whether they match the payment. It only helps the admin check; it never confirms or rejects anything.
// Text PDFs from banking apps are read directly (pdf.js); photos and screenshots are read with text recognition (tesseract.js).
// Both libraries are kept on this site (vendor/: pdfjs-dist 4.10.38, tesseract.js 5.1.1 with tesseract.js-core 5.1.1 and the
// compact English data, Apache-2.0 licences alongside). They load only when an admin taps "Read the proof" (about 9 MB the first
// time), and the proof itself never leaves the device.

const base = new URL('./vendor/', import.meta.url).href;
const PDFJS = base + 'pdfjs/pdf.min.mjs';
const PDFJS_WORKER = base + 'pdfjs/pdf.worker.min.mjs';
const TESS = base + 'tesseract/tesseract.esm.min.js';

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => (y > 2000 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${pad(m)}-${pad(d)}` : '');

/** Amounts (in rand), BP references and dates found in the text of a proof. */
export function factsFrom(text) {
  const t = String(text || '').replace(/[   ]/g, ' ');
  const amounts = new Set();
  const num = (s) => { const v = Number(s.replace(/[ ,](?=\d{3}\b)/g, '').replace(',', '.')); return isFinite(v) && v > 0 && v < 100000 ? Math.round(v * 100) / 100 : null; };
  // "R150", "R 1 050.00", "ZAR150,00", and numbers after the word "amount".
  for (const m of t.matchAll(/(?:\bR|\bZAR)\s?(\d{1,3}(?:[ ,]\d{3})*(?:[.,]\d{2})?|\d+(?:[.,]\d{2})?)(?![\d])/gi)) { const v = num(m[1]); if (v) amounts.add(v); }
  for (const m of t.matchAll(/amount[^\d\n]{0,20}(\d{1,3}(?:[ ,]\d{3})*(?:[.,]\d{2})|\d+(?:[.,]\d{2})?)/gi)) { const v = num(m[1]); if (v) amounts.add(v); }
  const refs = new Set();
  for (const m of t.matchAll(/\bB\s?P\s?[-–.]?\s?(\d{1,4})\b/gi)) refs.add('BP-' + m[1].padStart(4, '0'));
  const dates = new Set();
  for (const m of t.matchAll(/\b(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})\b/g)) { const d = iso(+m[1], +m[2], +m[3]); if (d) dates.add(d); }
  for (const m of t.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/g)) { const d = iso(+m[3], +m[2], +m[1]); if (d) dates.add(d); }
  for (const m of t.matchAll(/\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s+(20\d{2})\b/g)) { const mo = MONTHS[m[2].slice(0, 4).toLowerCase()] || MONTHS[m[2].slice(0, 3).toLowerCase()]; const d = mo && iso(+m[3], mo, +m[1]); if (d) dates.add(d); }
  // Times ("09:12", "14:32:05"): the statement has no times, but the order of payments in a day helps tell two R75s apart.
  const times = new Set();
  for (const m of t.matchAll(/\b([01]?\d|2[0-3])[:h]([0-5]\d)(?::[0-5]\d)?\b/g)) times.add(`${pad(+m[1])}:${m[2]}`);
  // The reference the payer typed is what the bank statement shows (for example "X Zikizela"), so it links the two.
  let ref = '';
  const rm = t.match(/(?:beneficiary|recipient|their|payment|statement)?\s*ref(?:erence)?(?:\s*\(?(?:on|for)?\s*(?:recipient|beneficiary)?\)?)?\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9 .\-]{1,28}?)\s*(?:\n|$|  |\s(?:amount|date|from|to)\b)/i);
  if (rm) ref = rm[1].replace(/\s+/g, ' ').trim();
  return { amounts: [...amounts], refs: [...refs], dates: [...dates], times: [...times].slice(0, 5), ref };
}

/** What matches the payment: each of amount, reference and date is 'ok', 'differs' (found, but not the same) or 'none' (not found). */
export function compare(f, pay) {
  const amt = Number(pay.amount) || 0, bp = String(pay.bp || '').toUpperCase(), day = String(pay.paidOn || '').slice(0, 10);
  const one = (list, want) => (!list.length ? 'none' : list.some(want) ? 'ok' : 'differs');
  return {
    amount: one(f.amounts, (v) => Math.abs(v - amt) < 0.01),
    ref: one(f.refs, (r) => r === bp),
    date: !day ? 'none' : one(f.dates, (d) => d === day),
  };
}

/**
 * A warning for the admin when the amount on the slip is not the payment's (empty when it matches or nothing was read).
 * A larger amount that the payment divides into is probably one slip split into several payments: "(part of it?)".
 */
export function slipNote(f, pay) {
  const amts = (f && Array.isArray(f.amounts) ? f.amounts : []).map(Number).filter((v) => v > 0), amt = Number(pay && pay.amount) || 0;
  if (!amts.length || !amt || amts.some((v) => Math.abs(v - amt) < 0.01)) return '';
  const big = amts.find((v) => v > amt && Math.abs(v / amt - Math.round(v / amt)) < 0.001);
  const show = big || amts[0];
  return `The slip shows R${show}, this payment is R${amt}${big ? ' (part of it?)' : ''}. Check before you confirm.`;
}

async function pdfText(buf) {
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 3); i++) out += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + '\n';
  return out;
}
let tessWorker = null;
async function imageText(blob) {
  if (!tessWorker) {
    const T = await import(TESS); const create = T.createWorker || T.default.createWorker;
    tessWorker = await create('eng', 1, { workerPath: base + 'tesseract/worker.min.js', corePath: base + 'tesseract/tesseract-core-lstm.wasm.js', langPath: base + 'tesseract', gzip: true, workerBlobURL: false });
  }
  return (await tessWorker.recognize(blob)).data.text;
}

/** The text on a proof (a photo, screenshot or PDF). A PDF with no text gives no text: it is not read as a picture. */
export async function proofText(blob, isPdf) {
  return (isPdf || blob.type === 'application/pdf') ? pdfText(await blob.arrayBuffer()) : imageText(blob);
}

/** Fetch the proof (a short-lived link from the server) and return the facts found in it. */
export async function readProof(url, isPdf) {
  const res = await fetch(url); if (!res.ok) throw new Error('Could not open the proof.');
  return factsFrom(await proofText(await res.blob(), isPdf));
}

/**
 * Which member a proof is from, for "Record proofs": the BP number on it first, then a cellphone number, then the name.
 *   text: the proof's text   roster: [{ bp, n, s, c, st }]   skip: words that are not the payer (the society's own name)
 * Returns up to 5 { bp, why } with the best first; sure is true when one member is found by BP number, cellphone,
 * or first name and surname together. Only members on the main list or waiting are suggested (not those who left).
 */
export function membersOn(text, roster, skip = '') {
  const t = String(text || ''), facts = factsFrom(t), live = (roster || []).filter((e) => e.st !== 'left');
  const words = new Set((t.toLowerCase().match(/[a-z]{3,}/g) || []));
  for (const w of String(skip).toLowerCase().match(/[a-z]{3,}/g) || []) words.delete(w);
  const out = [], seen = new Set(), add = (e, why, sure) => { if (!seen.has(e.bp)) { seen.add(e.bp); out.push({ bp: e.bp, why, sure }); } };
  for (const bp of facts.refs) { const e = live.find((x) => x.bp === bp); if (e) add(e, 'BP number on the slip', true); }
  // "0821230000", "082 123 0000", "+27 82 123 0000", "27821230000".
  const digits = [...t.matchAll(/(?:\+?27|\b0)[\d -]{8,14}\d/g)].map((m) => m[0].replace(/\D/g, '').replace(/^27/, '0')).filter((d) => /^0\d{9}$/.test(d));
  for (const d of digits) for (const e of live) if (String(e.c || '').replace(/\D/g, '') === d) add(e, 'cellphone number on the slip', true);
  const has = (name) => { const parts = String(name || '').toLowerCase().match(/[a-z]{3,}/g) || []; return parts.length > 0 && parts.some((w) => words.has(w)); };
  // An initial and the surname, either way round: "E Tsotetsi", "E. TSOTETSI", "Tsotetsi E".
  const initial = (e) => {
    const f = (String(e.n || '').match(/[a-z]/i) || [''])[0].toLowerCase(), sur = (String(e.s || '').toLowerCase().match(/[a-z]{3,}/g) || []);
    if (!f || !sur.length) return false;
    return sur.some((w) => new RegExp(`(?:^|[^a-z])${f}\\.?\\s+(?:[a-z]\\.?\\s+)?${w}(?![a-z])|(?:^|[^a-z])${w},?\\s+${f}(?:\\.|\\s|$)`).test(t.toLowerCase()));
  };
  const both = live.filter((e) => has(e.s) && has(e.n));
  for (const e of both) add(e, 'name and surname on the slip', both.length === 1);
  const ini = live.filter((e) => !seen.has(e.bp) && has(e.s) && initial(e));
  for (const e of ini) add(e, 'initial and surname on the slip', ini.length === 1 && !both.length);
  for (const e of live.filter((x) => has(x.s) && !has(x.n))) add(e, 'surname on the slip', false);
  const list = out.slice(0, 5);
  return { list, sure: list.length > 0 && list[0].sure && list.filter((x) => x.sure).length === 1 };
}
