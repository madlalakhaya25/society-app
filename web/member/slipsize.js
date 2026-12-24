// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// How a photo of a proof of payment is made smaller on the phone before it is sent (2.67.0). Members pay for their data, and
// the stored slips fill the society's free storage. Before, only photos over 700 KB were made smaller (to 1400 px, JPEG 0.82).
// Now every photo or screenshot over 250 KB becomes at most 1280 px on its long side, JPEG quality 0.72: about 30-80 KB.
// Checked before the change on invented slips (bank app screenshots, photos of ATM slips and printed proofs): "Read the proof"
// and Claude read the same amount, date, reference and account number as at the old setting; 1024 px lost references.
// PDFs and small pictures are sent as they are. The same file is on the admin site (a unit test keeps the two the same).
// Nothing here touches the page, so the unit tests can check it.

export const SHRINK_OVER = 250e3; // bytes
export const LONG_SIDE = 1280; // px
export const QUALITY = 0.72; // JPEG

/** Whether a chosen file is made smaller: a JPEG, PNG or WebP picture over 250 KB. */
export const shrinks = (type, size) => /^image\/(jpeg|png|webp)$/.test(String(type)) && size > SHRINK_OVER;

/** The size to draw a w x h picture at: at most LONG_SIDE on its long side, never bigger than it is. */
export function shrunkSize(w, h) {
  const k = Math.min(1, LONG_SIDE / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** The smaller of the two (base64 text): a plain screenshot can be smaller as it is than as a JPEG. */
export const smaller = (made, original) => (made && made.length < original.length ? made : original);
