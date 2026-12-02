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

/** Fetch the proof (a short-lived link from the server) and return the facts found in it. A PDF with no text is read as a picture is not: it says nothing was found. */
export async function readProof(url, isPdf) {
  const res = await fetch(url); if (!res.ok) throw new Error('Could not open the proof.');
  const blob = await res.blob();
  const pdf = isPdf || blob.type === 'application/pdf';
  const text = pdf ? await pdfText(await blob.arrayBuffer()) : await imageText(blob);
  return factsFrom(text);
}
