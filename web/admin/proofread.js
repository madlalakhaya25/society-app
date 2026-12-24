// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "Read the proof": finds the amount, the reference and the date on a proof of payment, on the admin's own device, and says
// whether they match the payment. It only helps the admin check; it never confirms or rejects anything.
// Text PDFs from banking apps are read directly (pdf.js); photos and screenshots are read with text recognition (tesseract.js).
// Both libraries are kept on this site (vendor/: pdfjs-dist 4.10.38, tesseract.js 5.1.1 with tesseract.js-core 5.1.1 and the
// compact English data, Apache-2.0 licences alongside). They load only when an admin taps "Read the proof" (about 9 MB the first
// time). The picture or PDF never leaves the device; for "Record a payment" only the words read from it are sent to the
// server to find the member (they are not kept).
// 2.67.0: each library is in a folder named with its version (vendor/pdfjs-4.10.38/). Phones keep these files for a year without
// asking again (firebase.json), so a new version of a library must go in a new folder (a unit test checks the files never change).

import { factsFrom } from './slipfacts.js';
import { pdfEditedNote, imageEditedNote } from './slipmeta.js';
export { factsFrom, compare, slipNote, membersOn } from './slipfacts.js';

const base = new URL('./vendor/', import.meta.url).href;
const PDFJS = base + 'pdfjs-4.10.38/pdf.min.mjs';
const PDFJS_WORKER = base + 'pdfjs-4.10.38/pdf.worker.min.mjs';
const TESS = base + 'tesseract-5.1.1/tesseract.esm.min.js';

let lastEdited = '';
async function pdfText(buf) {
  const pdfjs = await import(PDFJS);
  pdfjs.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  try { lastEdited = pdfEditedNote((await doc.getMetadata()).info); } catch (e) { lastEdited = ''; }
  let out = '';
  for (let i = 1; i <= Math.min(doc.numPages, 3); i++) out += (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ') + '\n';
  return out;
}
let tessWorker = null;
async function imageText(blob) {
  if (!tessWorker) {
    const T = await import(TESS); const create = T.createWorker || T.default.createWorker;
    tessWorker = await create('eng', 1, { workerPath: base + 'tesseract-5.1.1/worker.min.js', corePath: base + 'tesseract-5.1.1/tesseract-core-lstm.wasm.js', langPath: base + 'tesseract-5.1.1', gzip: true, workerBlobURL: false });
  }
  return (await tessWorker.recognize(blob)).data.text;
}

/** The text on a proof (a photo, screenshot or PDF). A PDF with no text gives no text: it is not read as a picture. */
export async function proofText(blob, isPdf) {
  lastEdited = '';
  if (isPdf || blob.type === 'application/pdf') return pdfText(await blob.arrayBuffer());
  try { lastEdited = imageEditedNote(new Uint8Array(await blob.slice(0, 256 * 1024).arrayBuffer())); } catch (e) { lastEdited = ''; }
  return imageText(blob);
}
/** Whether the last proof read was saved by editing software (slipmeta.js): a warning, or ''. */
export const editedNote = () => lastEdited;

/** Fetch the proof (a short-lived link from the server) and return the facts found in it. */
export async function readProof(url, isPdf) {
  const res = await fetch(url); if (!res.ok) throw new Error('Could not open the proof.');
  const f = factsFrom(await proofText(await res.blob(), isPdf));
  return { ...f, edited: lastEdited };
}
