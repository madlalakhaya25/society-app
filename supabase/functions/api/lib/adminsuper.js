// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Super admin: a full admin marked super: true on their admin record (the owner; set by data only, there is no button for it).
// Beyond a full admin, a super admin can:
//   - view any member's page as the member sees it, read only (every open is logged; app.js refuses every change in that view)
//   - correct a payment's paid date, move a bank statement line to the right payment, add or replace the proof of any payment
//   - re-open a rejected payment, so it waits for a check again (undoing a confirmed payment is adminUndoPayment, for full admins;
//     re-opening an undone one is adminReopenPayment too, for every full admin, 2.15.0)
// Each correction needs a reason and writes a log line; what it replaced is kept on the record. The two-admin rule stays: nobody
// confirms a payment they recorded or re-opened, super admins included (adminDecidePayment). Payout rules are unchanged.
import * as codes from './codes.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { saveProof } from './adminpay.js';
import { signViewToken, VIEW_MINUTES } from './signin.js';

/** The calling admin, who must be a super admin. */
export async function asSuper(req, sid) {
  const r = await asAdmin(req, sid, { full: true });
  if (!r.admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  return r;
}
/** The reason every correction needs (kept in the log and on the record). */
export function reasonOf(v) {
  const w = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (w.length < 3) fail('Say why (it is kept in the log).');
  return w;
}
const payNo = (v) => { if (!/^P-\d{4,6}$/.test(String(v || ''))) fail('Payment not found.'); return String(v); };
/** A short history of corrections kept on the record itself (the log has them all). */
const keep = (list, entry) => (Array.isArray(list) ? list : []).concat([entry]).slice(-20);

/**
 * View as a member: a 30-minute, read-only member session for the member page, opened in a new tab. The member page shows
 * "Viewing as BP-xxxx (read only)"; the api answers that session with reads only. Every open is logged.
 */
export const adminViewAs = onCall(async (req) => {
  const { sid, bp } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const B = codes.normBp(bp);
  const m = /^BP-\d{4,6}$/.test(B) ? (await db().doc(`societies/${sid}/members/${B}`).get()).data() : null;
  if (!m) fail('Member not found.');
  const token = await signViewToken({ role: 'member', sid, bp: B, viewAs: admin.email });
  await log(sid, admin, 'Viewed as a member (read only)', B);
  return { token, bp: B, minutes: VIEW_MINUTES, url: String(society.memberUrl || '').trim().replace(/\/+$/, '') };
});

/** Correct the date a payment was paid (on the payment and on its money ledger entry). */
export const adminFixPaidDate = onCall(async (req) => {
  const { sid, no, paidOn, reason } = req.data || {};
  const { admin } = await asSuper(req, sid);
  const n = payNo(no), why = reasonOf(reason), d = String(paidOn || '');
  if (!rules.validPastDate(d, 2020)) fail('Please check the date.');
  const pRef = db().doc(`societies/${sid}/payments/${n}`);
  return db().runTransaction(async (tx) => {
    const ps = await tx.get(pRef);
    if (!ps.exists) fail('Payment not found.');
    // The ledger entry of the payment's current round (pay-P-…, or pay-P-…-r2 once re-opened and confirmed again).
    const lRef = ledger.ledgerRef(sid, ledger.payEntryId(n, ledger.payRound(ps.data()))), ls = await tx.get(lRef);
    const p = ps.data(), was = String(p.paidOn || '');
    if (was === d) fail(`${n} already has the paid date ${d}.`);
    tx.update(pRef, { paidOn: d, fixes: keep(p.fixes, { what: 'paid date', was, now: d, reason: why, by: admin.name, byEmail: admin.email, at: new Date() }) });
    if (ls.exists) tx.update(lRef, { day: d, dayWas: ls.data().dayWas || ls.data().day || was });
    log(sid, admin, 'Corrected the paid date of a payment', `${n} ${p.bp}: ${was || 'none'} to ${d}: ${why}`, tx);
    return { ok: true, was, paidOn: d };
  });
});

/**
 * Move a bank statement line to the right payment: the statement line saved when a payment was recorded from it (deposits) and
 * the lines saved as dealt with in the money check (statementLines) that point at one payment are pointed at another.
 * Nothing about the money changes; the move is kept on each line and in the log.
 */
export const adminMoveBankLine = onCall(async (req) => {
  const { sid, from, to, reason } = req.data || {};
  const { admin } = await asSuper(req, sid);
  const a = payNo(from), b = payNo(to), why = reasonOf(reason);
  if (a === b) fail('Choose a different payment to move the bank line to.');
  const target = (await db().doc(`societies/${sid}/payments/${b}`).get()).data();
  if (!target) fail(`${b} was not found.`);
  if (['rejected', 'undone'].includes(target.status)) fail(`${b} is ${target.status}. Move the bank line to a payment that is confirmed or waiting for a check.`);
  const deps = (await db().collection(`societies/${sid}/deposits`).where('payNo', '==', a).limit(ledger.LEDGER_MAX).get()).docs;
  const lines = (await db().collection(`societies/${sid}/statementLines`).limit(ledger.LEDGER_MAX).get()).docs.filter((x) => (x.data().payNos || []).includes(a));
  if (!deps.length && !lines.length) fail(`No bank statement line is linked to ${a}.`);
  const moved = { from: a, to: b, reason: why, by: admin.name, byEmail: admin.email, at: new Date() };
  await db().runTransaction(async (tx) => {
    for (const x of deps) tx.update(db().doc(x.ref.path), { payNo: b, bp: target.bp, moved: keep(x.data().moved, moved) });
    for (const x of lines) tx.update(db().doc(x.ref.path), { payNos: [...new Set(x.data().payNos.map((v) => (v === a ? b : v)))], bp: target.bp, moved: keep(x.data().moved, moved) });
    log(sid, admin, 'Moved a bank statement line to another payment', `${deps.length + lines.length} line(s) from ${a} to ${b} (${target.bp}): ${why}`, tx);
  });
  return { ok: true, moved: deps.length + lines.length };
});

/** Add or replace the proof of a payment in any state. A replaced proof stays in storage and is listed on the payment. */
export const adminFixProof = onCall(async (req) => {
  const { sid, no, file, reason, allowDup } = req.data || {};
  const { admin } = await asSuper(req, sid);
  const n = payNo(no), why = reasonOf(reason);
  const ref = db().doc(`societies/${sid}/payments/${n}`);
  const p = (await ref.get()).data();
  if (!p) fail('Payment not found.');
  const { path, fileHash } = await saveProof(sid, p, file, allowDup === true);
  const at = new Date();
  await ref.update({ file: path, fileHash, proofAddedBy: admin.name, proofAddedAt: at,
    ...(p.file ? { oldProofs: keep(p.oldProofs, { file: p.file, fileHash: p.fileHash || '', replacedBy: admin.name, reason: why, at }) } : {}),
    fixes: keep(p.fixes, { what: p.file ? 'proof replaced' : 'proof added', reason: why, by: admin.name, byEmail: admin.email, at }) });
  await log(sid, admin, p.file ? 'Replaced the proof of a payment (super admin)' : 'Added the proof of a payment (super admin)', `${n} ${p.bp} (${p.status}): ${why}`);
  return { ok: true, file: path };
});

/**
 * Re-open a payment: it waits for a check again, with the reason in its checks. The admin who re-opened it cannot confirm it
 * (adminDecidePayment), so a second admin still decides.
 *   - rejected: super admins only (as before).
 *   - undone (2.15.0): any full admin, never Claude (the robot) or a member. It goes back to Payments to check, for example to
 *     correct its amount; its money counts again only when a different admin confirms it (rules.reopenUndone). Not when it was
 *     undone as a double of another payment.
 */
export const adminReopenPayment = onCall(async (req) => {
  const { sid, no, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const n = payNo(no), why = reasonOf(reason);
  const ref = db().doc(`societies/${sid}/payments/${n}`);
  return db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p) fail('Payment not found.');
    if (p.status === 'confirmed') fail(`${n} is confirmed. Use "Undo" to take it back.`);
    if (p.status === 'undone') {
      const r = rules.reopenUndone(p, admin, why, new Date());
      if (r.error) fail(r.error);
      tx.update(ref, r.update);
      log(sid, admin, 'Re-opened an undone payment', `${n} ${p.bp} R${p.amount} (undone by ${p.undoneBy || 'an admin'}): ${why} · back in Payments to check; ${admin.name} cannot confirm it`, tx);
      return { ok: true, where: 'to-check' };
    }
    if (p.status !== 'rejected') fail(`Only a rejected or undone payment can be re-opened. ${n} is ${String(p.status || 'not decided').replace(/-/g, ' ')}.`);
    if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can re-open a rejected payment.');
    const at = new Date(), by = p.decidedBy || 'an admin';
    tx.update(ref, { status: 'to-check', decidedBy: null, decidedByEmail: null, decidedAt: null,
      reopened: { by: admin.name, byEmail: admin.email, at, reason: why, wasDecidedBy: p.decidedBy || '', wasDecidedAt: p.decidedAt || null },
      fixes: keep(p.fixes, { what: 're-opened', was: 'rejected', now: 'to-check', reason: why, by: admin.name, byEmail: admin.email, at }),
      checks: [p.checks || '', `Re-opened by ${admin.name} after ${by} rejected it: ${why}. ${admin.name} cannot confirm it.`].filter(Boolean).join('; ') });
    log(sid, admin, 'Re-opened a rejected payment', `${n} ${p.bp} R${p.amount} (rejected by ${by}): ${why}`, tx);
    return { ok: true, where: 'to-check' };
  });
});
