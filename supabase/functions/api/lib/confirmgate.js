// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One admin, one decision (2.6.0): what the server reads to tell whether a payment may be confirmed (rules.doubleStops), shared by
// the confirm itself (adminpay.js), the Doubles page (admindoubles.js) and saving a payment (member upload and admin recording:
// a payment that may be the same money as an earlier one is saved, but held until an admin decides on the Doubles page).
import * as rules from './rules.js';
import { db } from './core.js';
import { LEDGER_MAX } from './ledger.js';

const payRef = (sid, no) => db().doc(`societies/${sid}/payments/${no}`);

/**
 * Everything rules.doubleStops needs for payment p (saved or about to be saved): the member's payments, payments with the same
 * proof file, the payments p.doubles names (any member) and which of those pairs were decided "both are real".
 * Reads outside a transaction: a payment saved a moment later is caught when that one is confirmed (it is the later one).
 */
export async function stopContext(sid, p) {
  const col = db().collection(`societies/${sid}/payments`);
  const [mine, same] = await Promise.all([
    col.where('bp', '==', p.bp).limit(LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    p.fileHash ? col.where('fileHash', '==', p.fileHash).limit(LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())) : [],
  ]);
  const have = new Set([...mine, ...same].map((x) => x.no));
  const want = [...new Set((p.doubles || []).map((d) => d && d.no).filter((n) => /^P-\d{4,6}$/.test(String(n || '')) && !have.has(n)))].slice(0, 20);
  const extra = want.length ? (await db().getAll(...want.map((n) => payRef(sid, n)))).filter((s) => s.exists).map((s) => s.data()) : [];
  const linked = [...mine, ...same, ...extra];
  return { mine, sameFile: same, linked, done: p.no ? await decided(sid, p.no, linked.map((x) => x.no)) : new Set() };
}

/** The pairs of payment no with these others that an admin decided "both are real" (doubleChecks). */
export async function decided(sid, no, others) {
  const keys = [...new Set((others || []).filter((x) => x && x !== no).map((x) => rules.pairKey(no, x)))];
  if (!keys.length) return new Set();
  const snaps = await db().getAll(...keys.map((k) => db().doc(`societies/${sid}/doubleChecks/${k}`)));
  return new Set(snaps.filter((s) => s.exists && s.data().decision === 'both-real').map((s) => s.id));
}

/**
 * Held: kept on a payment saved while it may be the same money as an earlier one, so the member's page and the To do card can say
 * so. Only a note: the confirm works it out again (stopContext), so a pair decided on the Doubles page frees it at once.
 */
export function heldNote(stops) {
  if (!(stops || []).length) return null;
  return { at: new Date(), pairs: stops.map((s) => s.no), kinds: [...new Set(stops.flatMap((s) => s.kinds))], line: stops.some((s) => s.line) };
}
