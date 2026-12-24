// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.70.0: Home's "Please use BP-0123 as the reference" card (the server decides who sees it: lib/reftip.js memberTip). This file only
// says when the phone needs to ask (so a member who pays in cash, or has no confirmed payment, costs no data) and keeps "Got it" on
// the phone. Nothing here reads the page or the server: the unit tests check it (tests/unit/reftip.test.mjs).

/** Payments made through the bank with a reference the member typed (the server's reftip.js BANK_METHODS). */
export const BANK_METHODS = ['EFT', 'Bank deposit', 'Seen on bank statement'];
/** Where "Got it" and the last answer are kept on the phone. */
export const KEY = 'bp-reftip';
/** The server's answer is used again for this long while the newest payment is the same one (a bank line may be tied later). */
export const KEEP_MS = 12 * 36e5;

const msOf = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v ? Date.parse(v) || 0 : 0);
/**
 * The newest confirmed payment's number when it went through the bank, else '' (then nothing is asked: cash, or nothing confirmed
 * yet). The page's rows for a contribution paid from money paid ahead (credit: true) are not payments and are left out. The same
 * order as the server: the day paid, then when it reached us, then the number.
 */
export function askFor(payments) {
  const mine = (payments || []).filter((p) => p && p.status === 'confirmed' && !p.credit)
    .sort((a, b) => String(b.paidOn || '').localeCompare(String(a.paidOn || '')) || msOf(b.receivedAt) - msOf(a.receivedAt) || String(b.no).localeCompare(String(a.no)));
  const m = mine.length ? String(mine[0].method || '') : '';
  return BANK_METHODS.includes(m) || /^EFT\b/.test(m) ? String(mine[0].no || '') : ''; // "EFT / app" (older records) is EFT
}

/**
 * What to do now (pure). kept: what the phone saved ({ bp, last, show, no, at, ok }); bp: the member; last: askFor's payment number.
 * Returns 'none' (no card, no question), 'ask' (ask the server), 'show' or 'hide' (from the saved answer).
 * "Got it" (ok = that payment's number) hides the card until the server names a newer payment without a BP number.
 */
export function plan(kept, bp, last, now = Date.now()) {
  if (!last) return 'none';
  const k = kept && kept.bp === bp && kept.last === last && now - Number(kept.at || 0) < KEEP_MS ? kept : null;
  if (!k) return 'ask';
  return k.show && k.no && k.ok !== k.no ? 'show' : 'hide';
}

/** What to save after the server answered ({ show, no }), keeping a "Got it" given for the same payment. */
export function remember(kept, bp, last, answer, now = Date.now()) {
  const ok = kept && kept.bp === bp ? kept.ok || '' : '';
  return { bp, last, show: !!(answer && answer.show), no: (answer && answer.no) || '', ok, at: now };
}

/** Is the card shown for this saved answer? */
export const shown = (k) => !!(k && k.show && k.no && k.ok !== k.no);
