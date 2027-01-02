// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Super admin: a full admin marked super: true on their admin record (the owner, set by data; 2.103.0: or a deputy the owner
// made under Admins and PINs, admin.js adminSetDeputy).
// Beyond a full admin, a super admin can:
//   - view any member's page as the member sees it, read only (every open is logged; app.js refuses every change in that view)
//   - correct a payment's paid date, move a bank statement line to the right payment, add or replace the proof of any payment
//   - set the day the waiting period starts (2.21.0, adminSetWaitFrom), and the day it becomes three months (2.115.0, adminSetWait3From)
//   - ask every member to accept the updated rules (2.27.0, adminSetRulesVersion)
//   - switch "Super admin confirms alone" on or off (2.89.0, adminSetSuperAlone; alone.js)
//   - switch "Who confirms payments" (2.103.0, adminSetConfirmBy; confirmby.js)
//   - choose the loader both sites show while a page loads (2.60.0, adminSetLoader; the look itself is for every full admin)
//   - re-open a rejected payment, so it waits for a check again (undoing a confirmed payment is adminUndoPayment, for full admins;
//     re-opening an undone one is adminReopenPayment too, for every full admin, 2.15.0)
// Each correction needs a reason and writes a log line; what it replaced is kept on the record. The two-admin rule stays: nobody
// confirms a payment they recorded or re-opened, super admins included (adminDecidePayment). Payout rules are unchanged.
// 2.31.0: correcting a paid date, moving a bank line, adding or replacing a proof, fixing the day a person was asked for and changing
// the start of the waiting period are asked by the super admin and made only when a different full admin approves them (fixes.js,
// To do > Needs your approval). A corrected paid date is a new ledger entry (a correction); the payment's own entry is never edited.
// 2.34.0 (the owner's trim of 19 December 2026): correcting a paid date and adding or replacing a proof are made at once by the super
// admin, with the reason, as before 2.31.0. Moving a bank line, the day a person was asked for and the start of the waiting period
// still wait for a different full admin (To do > Needs your approval).
import * as codes from './codes.js';
import * as rules from './rules.js';
import { topUpHold } from './topup.js';
import { noWhy } from './saywhy.js'; // 2.128.0
import * as ledger from './ledger.js';
import { onCall, fail, db, HttpsError, env } from './core.js';
import { asAdmin, log, withMember, notOwnBp } from './adminauth.js';
import { takeFile, MAX_CERT_BYTES } from './member.js';
import { saveProof } from './adminpay.js';
import { signViewToken, VIEW_MINUTES } from './signin.js';
import * as waiting from './waiting.js';
import { markAlsoListed } from './adminfamily.js';
import * as credits from './credits.js';
import { askFix, registerFix, noWaitingFix } from './fixes.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")
import { aloneOn, ownBps, ALONE_WORDS } from './alone.js'; // 2.89.0
import { CONFIRM_BY, superOnly, stuckWarn } from './confirmby.js'; // 2.103.0
import { adminsOf } from './robot.js';
import { longNumber } from './proposals.js';
import { inGroup } from './banklines.js'; // 2.101.0: a payment in a joining fees group
import { cashFeesOn, cashFeeSync, cashFeeState } from './admincashfee.js'; // 2.100.0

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
  // 2.29.0: with the code's version (cv), so the view ends when the member gets a new code or leaves (app.js memberStillValid).
  const token = await signViewToken({ role: 'member', sid, bp: B, viewAs: admin.email, cv: Number(m.cv) || 0 });
  await log(sid, admin, 'Viewed as a member (read only)', B);
  return { token, bp: B, minutes: VIEW_MINUTES, url: String(society.memberUrl || '').trim().replace(/\/+$/, '') };
});

/**
 * 2.89.0 (the owner's decision of 26 Dec 2026): "Super admin confirms alone" on or off (More > Society settings; the rule is in alone.js).
 * Off unless a super admin switched it on here: a person, never Claude (asAdmin refuses the robot), never from code. Switching it on needs
 * a reason, as it is the standing reason for every confirm made alone; both ways are logged. The kept Approvals counts are read again.
 * Switching it on also needs the app to know their own membership, or "never your own membership" protects nothing: their own BP number on
 * their admin record (Admins and PINs), or notMember: true in this same step, "I am not a member of this society", which is kept on their
 * admin record and logged. Another super admin with no BP number states it the same way while it is on already (then only that is saved).
 */
export const adminSetSuperAlone = onCall(async (req) => {
  const { sid, on, reason, notMember } = req.data || {};
  const { admin } = await asSuper(req, sid);
  if (typeof on !== 'boolean') fail('Say whether a super admin confirms alone.');
  const why = on ? reasonOf(reason) : String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (longNumber(why)) fail('The reason may not hold a cellphone, ID or account number (9 or more digits).');
  const ref = db().doc(`societies/${sid}`), meRef = db().doc(`societies/${sid}/admins/${admin.email}`), at = new Date();
  await db().runTransaction(async (tx) => {
    const [soc, me] = await Promise.all([tx.get(ref), tx.get(meRef)]);
    const was = aloneOn(soc.data()), mine = me.data() || {}, bp = String(mine.bp || '').trim(), says = on && notMember === true;
    if (says && bp) fail(`Your own BP number is filled in (${bp}), so you are a member. Take the tick off.`);
    // 2.89.1: they had a BP number and took it off themselves: it is still theirs, so the statement cannot be made.
    if (says && ownBps(mine).length) fail('You had a BP number here before, so this cannot be ticked. Fill in your BP number again, or ask a different owner to clear it under Admins and PINs.');
    if (on && !bp && !says) fail('Fill in your own BP number first (More, Admins and PINs), or tick that you are not a member of this society. Without it the app cannot stop you from confirming something about your own membership.');
    if (was === on && !(says && !mine.notMember)) fail(on ? 'It is already on.' : 'It is already off.');
    if (says) tx.update(meRef, { notMember: { by: admin.name, at } });
    const own = !on ? '' : says ? `. ${admin.name} states: not a member of this society` : `. Own membership of ${admin.name}: ${bp}`;
    if (was === on) return log(sid, admin, 'Super admin confirms alone', `It was on already${own}, so they may confirm alone too. Why: ${why}`, tx);
    tx.set(ref, { superAlone: { on, by: admin.name, at, ...(why ? { why } : {}) } }, { merge: true });
    log(sid, admin, 'Super admin confirms alone', `${on ? `On: a super admin may confirm alone; each one is logged as "${ALONE_WORDS}". Everyone else still needs two full admins${own}` : 'Off: two different full admins again, super admins too'}${why ? `. Why: ${why}` : ''}`, tx);
  });
  await db().doc(`societies/${sid}/private/approvalCounts`).set({ at: new Date() }).catch(() => {});
  return { ok: true, on };
});

/**
 * 2.103.0 (the owner's yes of 27 Dec 2026, "for now whilst we are fixing"): "Who confirms payments" (More > Society settings; the rule is in
 * confirmby.js). to: 'super' (for now only a super admin) or 'two' (as before). A person, never Claude (asAdmin refuses the robot), never
 * from code. Turning it on needs a reason; both ways are logged. When it would leave payments nobody can confirm (one super admin who does
 * not confirm alone), it says so and is not saved until the page sends known: true, after that text was read and ticked.
 */
export const adminSetConfirmBy = onCall(async (req) => {
  const { sid, to, reason, known } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  if (!CONFIRM_BY.includes(to)) fail('Choose who confirms payments.');
  const on = to === 'super', why = on ? reasonOf(reason) : String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (longNumber(why)) fail('The reason may not hold a cellphone, ID or account number (9 or more digits).');
  const stuck = on ? stuckWarn(society, await adminsOf(sid)) : '';
  if (stuck && known !== true) fail(`${stuck} To switch it on anyway, tick that you know this.`);
  const ref = db().doc(`societies/${sid}`), at = new Date();
  await db().runTransaction(async (tx) => {
    if (superOnly((await tx.get(ref)).data()) === on) fail(on ? 'Only super admins confirm payments already.' : 'It is already two admins, as before.');
    tx.set(ref, { confirmBy: to, confirmBySet: { by: admin.name, at, ...(why ? { why } : {}) } }, { merge: true });
    log(sid, admin, 'Who confirms payments', `${on ? 'For now only a super admin confirms payments. Other full admins still record and reject' : 'As before: any full admin confirms a payment another admin recorded'}${why ? `. Why: ${why}` : ''}${stuck ? '. Switched on knowing that some payments may have nobody to confirm them' : ''}`, tx);
  });
  await db().doc(`societies/${sid}/private/approvalCounts`).set({ at: new Date() }).catch(() => {});
  return { ok: true, to };
});

/**
 * 2.100.0 (the owner's yes of 27 Dec 2026): "Add cash deposit fees to the ledger" on or off (More > Society settings; admincashfee.js).
 * Off unless a super admin switched it on here: a person, never Claude (asAdmin refuses the robot), never from code. On needs a reason and
 * adds the fees kept so far at once; off, what was added stays and nothing new is added. Both ways are logged. adminCashFees: the preview.
 */
export const adminCashFees = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asSuper(req, sid);
  return { on: cashFeesOn(society), ...await cashFeeState(sid) };
});
export const adminSetCashFees = onCall(async (req) => {
  const { sid, on, reason } = req.data || {};
  const { admin } = await asSuper(req, sid);
  if (typeof on !== 'boolean') fail('Say whether the app adds the cash deposit fees to the ledger.');
  const why = on ? reasonOf(reason) : String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (longNumber(why)) fail('The reason may not hold a cellphone, ID or account number (9 or more digits).');
  const ref = db().doc(`societies/${sid}`);
  await db().runTransaction(async (tx) => {
    if (cashFeesOn((await tx.get(ref)).data()) === on) fail(on ? 'It is already on.' : 'It is already off.');
    tx.set(ref, { cashFees: { on, by: admin.name, at: new Date(), ...(why ? { why } : {}) } }, { merge: true });
    log(sid, admin, 'Add cash deposit fees to the ledger', `${on ? 'On: the app adds the cash deposit fees by itself' : 'Off: nothing new is added; what was added stays'}${why ? `. Why: ${why}` : ''}`, tx);
  });
  return { ok: true, on, ...(on ? { done: await cashFeeSync(sid) } : {}) };
});

/**
 * 2.60.0 (the owner, 23 Dec 2026): the loader, the moving picture members and admins see while a page loads (ui.js LOADERS).
 * Only a super admin chooses it, for the whole society; logged. Phones remember it, so the next loader already uses it.
 */
export const adminSetLoader = onCall(async (req) => {
  const { sid, loader } = req.data || {};
  const { admin } = await asSuper(req, sid);
  if (!rules.LOADERS.includes(loader)) fail('Choose one of the loaders on the screen.');
  await db().doc(`societies/${sid}`).set({ loader }, { merge: true });
  await log(sid, admin, 'Set the loading picture', loader);
  return { ok: true, loader };
});

/**
 * Correct the date a payment was paid. The payment gets the new date (the old one is kept in its fixes); the money ledger gets a
 * correction entry for R0 that moves the payment's entry to the new day on the pages (ledger.paidDateCorrection). The payment's own
 * entry is never edited. 2.34.0: made at once by the super admin, with the reason (2.31.0 had it wait for a second full admin);
 * never on a payment of their own membership.
 */
export const adminFixPaidDate = onCall(async (req) => {
  const { sid, no, paidOn, reason } = req.data || {};
  const { admin } = await asSuper(req, sid);
  const n = payNo(no), why = reasonOf(reason), d = String(paidOn || '');
  if (!rules.validPastDate(d, 2020)) fail('Please check the date.');
  const p = (await db().doc(`societies/${sid}/payments/${n}`).get()).data();
  if (!p) fail('Payment not found.');
  if (String(p.paidOn || '') === d) fail(`${n} already has the paid date ${d}.`);
  notOwnBp(admin, p.bp, 'a change to its payments');
  await noWaitingFix(sid, 'paidDate', n);
  return fixPaidDate(sid, admin, { no: n, paidOn: d, reason: why });
});
// 2.34.0: kept for paid dates asked before 2.34.0; any full admin approves them (fixes.js).
registerFix('paidDate', { label: 'Correct the paid date of a payment', run: (sid, admin, society, d) => fixPaidDate(sid, admin, d) });

/** The paid-date fix itself: the payment's date, and a correction entry in the ledger (never an edit). */
export async function fixPaidDate(sid, admin, { no: n, paidOn: d, reason: why }) {
  const pRef = db().doc(`societies/${sid}/payments/${n}`);
  return db().runTransaction(async (tx) => {
    const ps = await tx.get(pRef);
    if (!ps.exists) fail('Payment not found.');
    // The ledger entry of the payment's current round (pay-P-…, or pay-P-…-r2 once re-opened and confirmed again).
    const target = ledger.payEntryId(n, ledger.payRound(ps.data()));
    const ls = await tx.get(ledger.ledgerRef(sid, target));
    const p = ps.data(), was = String(p.paidOn || '');
    if (was === d) fail(`${n} already has the paid date ${d}.`);
    const at = new Date();
    tx.update(pRef, { paidOn: d, fixes: keep(p.fixes, { what: 'paid date', was, now: d, reason: why, by: admin.name, byEmail: admin.email, at }) });
    if (ls.exists) {
      const c = ledger.paidDateCorrection(p, target, { day: d, was: ls.data().day || was, reason: why, by: admin.name, byEmail: admin.email, at });
      tx.create(ledger.ledgerRef(sid, c.id), c);
    }
    log(sid, admin, 'Corrected the paid date of a payment', `${n} ${p.bp}: ${was || 'none'} to ${d}: ${why}${ls.exists ? ' (a correction entry was added to the ledger)' : ''}`, tx);
    return { ok: true, was, paidOn: d };
  });
}

/**
 * Move a bank statement line to the right payment: the statement line saved when a payment was recorded from it (deposits) and
 * the lines saved as dealt with in the money check (statementLines) that point at one payment are pointed at another.
 * Nothing about the money changes; the move is kept on each line and in the log. 2.31.0: made when a different full admin approves it.
 */
export const adminMoveBankLine = onCall(async (req) => {
  const { sid, from, to, reason } = req.data || {};
  const { admin } = await asSuper(req, sid);
  const a = payNo(from), b = payNo(to), why = reasonOf(reason);
  const { target, deps, lines } = await moveFacts(sid, a, b);
  return askFix(sid, admin, { kind: 'moveLine', data: { from: a, to: b, reason: why }, key: a, bp: target.bp || '', reason: why,
    summary: `${deps.length + lines.length} bank line(s) from ${a} to ${b} (${target.bp || ''})` });
});
registerFix('moveLine', { label: 'Move a bank statement line to another payment', run: (sid, admin, society, d) => moveBankLine(sid, admin, d) });

/** What moving the bank lines of payment a to payment b would move; fails with why it cannot. */
async function moveFacts(sid, a, b) {
  if (a === b) fail('Choose a different payment to move the bank line to.');
  const target = (await db().doc(`societies/${sid}/payments/${b}`).get()).data();
  if (!target) fail(`${b} was not found.`);
  if (['rejected', 'undone', 'withdrawn'].includes(target.status)) fail(`${b} is ${target.status}. Move the bank line to a payment that is confirmed or waiting for a check.`);
  if (target.joinGroup) fail(inGroup(target, 'move the line')); // 2.101.0
  const deps = (await db().collection(`societies/${sid}/deposits`).where('payNo', '==', a).limit(ledger.LEDGER_MAX).get()).docs;
  const lines = (await ledger.readAll(db().collection(`societies/${sid}/statementLines`), 'key', 'statement lines')).filter((x) => (x.data().payNos || []).includes(a));
  if (!deps.length && !lines.length) fail(`No bank statement line is linked to ${a}.`);
  // 2.83.0, the re-review of #326: a line held for a top-up waiting for a check is not moved until that top-up is decided.
  const held = lines.find((x) => x.data().pendingTopUp);
  if (held) fail(`That bank line is held for top-up ${held.data().pendingTopUp}, waiting for a check. Decide it first.`);
  return { target, deps, lines };
}

/** The move itself, once approved (everything checked again first). */
export async function moveBankLine(sid, admin, { from: a, to: b, reason: why }) {
  const { target, deps, lines } = await moveFacts(sid, a, b);
  const moved = { from: a, to: b, reason: why, by: admin.name, byEmail: admin.email, at: new Date() };
  await db().runTransaction(async (tx) => {
    const now = (await tx.get(db().doc(`societies/${sid}/payments/${b}`))).data(); // 2.101.0: put in a joining fees group meanwhile
    if (now && now.joinGroup) fail(inGroup(now, 'move the line'));
    for (const x of deps) tx.update(db().doc(x.ref.path), { payNo: b, bp: target.bp, moved: keep(x.data().moved, moved) });
    for (const x of lines) tx.update(db().doc(x.ref.path), { payNos: [...new Set(x.data().payNos.map((v) => (v === a ? b : v)))], bp: target.bp, moved: keep(x.data().moved, moved) });
    log(sid, admin, 'Moved a bank statement line to another payment', `${deps.length + lines.length} line(s) from ${a} to ${b} (${target.bp}): ${why}`, tx);
  });
  return { ok: true, moved: deps.length + lines.length };
}

/**
 * Add or replace the proof of a payment in any state. A replaced proof stays in storage and is listed on the payment. 2.34.0: linked
 * at once by the super admin, with the reason (2.31.0 had it wait for a second full admin); never on a payment of their own membership.
 */
export const adminFixProof = onCall(async (req) => {
  const { sid, no, file, reason, allowDup } = req.data || {};
  const { admin } = await asSuper(req, sid);
  const n = payNo(no), why = reasonOf(reason);
  const p = (await db().doc(`societies/${sid}/payments/${n}`).get()).data();
  if (!p) fail('Payment not found.');
  notOwnBp(admin, p.bp, 'a change to its payments');
  await noWaitingFix(sid, 'fixProof', n);
  const { path, fileHash } = await saveProof(sid, p, file, allowDup === true);
  return fixProof(sid, admin, { no: n, path, fileHash, reason: why });
});
// 2.34.0: kept for proofs asked before 2.34.0; any full admin approves them (fixes.js).
registerFix('fixProof', { label: 'Add or replace the proof of a payment', run: (sid, admin, society, d) => fixProof(sid, admin, d) });

/** Link the saved proof to the payment. */
export async function fixProof(sid, admin, { no: n, path, fileHash, reason: why }) {
  const ref = db().doc(`societies/${sid}/payments/${n}`);
  const p = (await ref.get()).data();
  if (!p) fail('Payment not found.');
  const at = new Date();
  await ref.update({ file: path, fileHash, proofAddedBy: admin.name, proofAddedAt: at,
    ...(p.file ? { oldProofs: keep(p.oldProofs, { file: p.file, fileHash: p.fileHash || '', replacedBy: admin.name, reason: why, at }) } : {}),
    fixes: keep(p.fixes, { what: p.file ? 'proof replaced' : 'proof added', reason: why, by: admin.name, byEmail: admin.email, at }) });
  await log(sid, admin, p.file ? 'Replaced the proof of a payment (super admin)' : 'Added the proof of a payment (super admin)', `${n} ${p.bp} (${p.status}): ${why}`);
  return { ok: true, file: path };
}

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
  // Its bank line was used again for another payment after this one was rejected or undone (deposits.before): never two payments.
  const moved = (await ledger.allData(db().collection(`societies/${sid}/deposits`), 'id', 'bank deposits')).filter((d) => d.status === 'assigned' && (d.before || []).includes(n) && d.payNo !== n);
  // 2.83.0, the review of #326: its top-ups (topUpOf), read before the save and again in it.
  const tops = (await db().collection(`societies/${sid}/payments`).where('topUpOf', '==', n).limit(50).get()).docs.map((d) => d.ref);
  return db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p) fail('Payment not found.');
    if (p.status === 'confirmed') fail(`${n} is confirmed. Use "Undo" to take it back.`);
    const mine = [];
    for (const r of tops) { const x = (await tx.get(r)).data(); if (x) mine.push(x); }
    const held = topUpHold(n, mine, 're-open');
    if (held) fail(held);
    // A top-up re-opened: only while the payment it tops up is still confirmed with no other top-up waiting, and never one whose chosen
    // bank line was given back when it was rejected (ask for a new one). The payment it tops up has it as its open top-up again.
    let ofRef = null;
    if (p.topUpOf) {
      if (p.topUp && p.topUp.basis === 'chosen') fail(`${n} was a top-up from a bank line chosen for it. Ask for a new top-up of ${p.topUpOf} instead.`);
      ofRef = db().doc(`societies/${sid}/payments/${p.topUpOf}`);
      const o = (await tx.get(ofRef)).data();
      if (!o || o.status !== 'confirmed') fail(`${p.topUpOf}, the payment ${n} tops up, is not confirmed. ${n} cannot be re-opened.`);
      if (o.topUpOpen && o.topUpOpen !== n) {
        const w = (await tx.get(db().doc(`societies/${sid}/payments/${o.topUpOpen}`))).data();
        if (w && w.status === 'to-check') fail(`${o.topUpOpen}, a top-up of ${p.topUpOf}, is waiting for a check. Decide it first.`);
      }
    }
    for (const d of moved) {
      const o = (await tx.get(db().doc(`societies/${sid}/payments/${d.payNo}`))).data();
      if (o && !['rejected', 'undone', 'withdrawn'].includes(o.status)) fail(`The bank line of ${n} is on ${d.payNo} now (${o.bp}). One bank line is never two payments: reject or undo ${d.payNo} first.`);
    }
    // Free again: it goes back to this payment, so it is not on the list of money not linked to a member.
    for (const d of moved) tx.update(db().doc(`societies/${sid}/deposits/${d.id}`), { payNo: n, bp: p.bp, before: [...new Set(d.before.concat(d.payNo))].filter((x) => x !== n) });
    if (ofRef && ['undone', 'rejected'].includes(p.status)) tx.update(ofRef, { topUpOpen: n });
    if (p.status === 'undone') {
      const r = rules.reopenUndone(p, admin, why, new Date());
      if (r.error) fail(r.error);
      tx.update(ref, r.update);
      log(sid, admin, 'Re-opened an undone payment', `${n} ${p.bp} ${rand(p.amount)} (undone by ${p.undoneBy || 'an admin'}): ${why} · back in Payments to check; ${admin.name} cannot confirm it`, tx);
      return { ok: true, where: 'to-check' };
    }
    if (p.status !== 'rejected') fail(`Only a rejected or undone payment can be re-opened. ${n} is ${String(p.status || 'not decided').replace(/-/g, ' ')}.`);
    if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can re-open a rejected payment.');
    const at = new Date(), by = p.decidedBy || 'an admin';
    tx.update(ref, { status: 'to-check', decidedBy: null, decidedByEmail: null, decidedAt: null,
      reopened: { by: admin.name, byEmail: admin.email, at, reason: why, wasDecidedBy: p.decidedBy || '', wasDecidedAt: p.decidedAt || null }, ...noWhy(p),
      fixes: keep(p.fixes, { what: 're-opened', was: 'rejected', now: 'to-check', reason: why, by: admin.name, byEmail: admin.email, at }),
      checks: [p.checks || '', `Re-opened by ${admin.name} after ${by} rejected it: ${why}. ${admin.name} cannot confirm it.`].filter(Boolean).join('; ') });
    log(sid, admin, 'Re-opened a rejected payment', `${n} ${p.bp} ${rand(p.amount)} (rejected by ${by}): ${why}`, tx);
    return { ok: true, where: 'to-check' };
  });
});

/**
 * The day the waiting period starts (2.21.0, waiting.js): society.waitFrom, yyyy-mm-dd. Only a super admin sets, changes or clears
 * it. The owner's date is 30 November 2026, the day the rule was agreed, so a past date is allowed (not before the group went live,
 * at most a year ahead). Until it is saved nothing waits, so deploying the release changes nothing. Who set it, when and what it was
 * before are kept on the society (waitSet, never shown to members) and in the log.
 * Support requests still open (waiting for a check or on hold, never approved, the main member's too) are checked again at once: a death in the waiting
 * period is marked on the request (waitBlock), shown to admins as a stop, and the request cannot be approved. Requests that were
 * approved, paid or closed are never touched. Admins then decide what to do with the open ones.
 */
export const adminSetWaitFrom = onCall(async (req) => {
  const { sid, waitFrom, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can set when the waiting period starts.');
  const day = waitDay(society, waitFrom);
  const was = waiting.waitOn(society) || null;
  if ((day || null) === was) fail(day ? `The waiting period already starts on ${day}.` : 'The waiting period has no start date to clear.');
  // 2.31.0: made when a different full admin approves it (fixes.js). The reason is kept with it; an older page sends none.
  return askFix(sid, admin, { kind: 'waitFrom', data: { waitFrom: day }, key: 'society', reason: reason || `${day ? 'Set' : 'Clear'} the start of the waiting period`,
    summary: `Start of the waiting period: ${was || 'none'} to ${day || 'none (nobody waits)'}` });
});
registerFix('waitFrom', { label: 'Change the start of the waiting period', run: (sid, admin, society, d) => setWaitFrom(sid, admin, society, d) });

/** The start date asked for, checked ('' clears it). */
function waitDay(society, v) {
  const day = String(v || '').trim();
  const floor = waiting.isDay(society.coverFrom) ? society.coverFrom : '2020-01-01', ceiling = waiting.addDays(waiting.today(), 365);
  if (day && (!waiting.isDay(day) || day < floor || day > ceiling)) fail(`Choose a date from ${floor} (when the group went live) to ${ceiling}.`);
  return day;
}

/** Save the start of the waiting period, once approved, and check the open support requests again. */
export async function setWaitFrom(sid, admin, society, { waitFrom }) {
  const day = waitDay(society, waitFrom);
  const was = waiting.waitOn(society) || null;
  await db().doc(`societies/${sid}`).set({ waitFrom: day || null, waitSet: { by: admin.name, email: admin.email, at: new Date(), was } }, { merge: true });
  // People added since the start date who are also on another member's list are marked first (their listing waits and
  // gets no newborn exemption), so the open requests are checked with the marks.
  const also = day ? await markAlsoListed(sid, day) : 0;
  const marked = await markOpenRequests(sid, { ...society, waitFrom: day });
  await log(sid, admin, day ? 'Set the start of the waiting period' : 'Cleared the start of the waiting period',
    `${day ? `People added on or after ${day} are supported ${waiting.WAIT_DAYS} days after they are added${waiting.threeOn({ ...society, waitFrom: day }) ? ` (three months from ${waiting.threeOn({ ...society, waitFrom: day })})` : ''}.` : 'Nobody waits.'}${was ? ` It was ${was}.` : ''} Open support requests in the waiting period: ${marked}.${also ? ` Also on another member's list (marked): ${also}.` : ''}`);
  return { ok: true, waitFrom: day || null, marked, also };
}

/**
 * The day the waiting period becomes three months instead of 30 days (2.115.0, the owner, 28 December 2026): society.wait3From. The same
 * safeguards as the start of the waiting period: a super admin asks, a different full admin approves, a reason, the log (wait3Set: who,
 * when, what it was). Today or later, checked again when it is approved, so nobody from before that day is changed (somebody
 * added earlier on the day itself, before the approval, moves to three months: best approved the day before); once that day has come it cannot be moved or cleared for the same reason. The waiting period itself must be on. Until it is saved nothing changes.
 */
export const adminSetWait3From = onCall(async (req) => {
  const { sid, wait3From, reason } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can set when the three months start.');
  const day = wait3Day(society, wait3From);
  return askFix(sid, admin, { kind: 'wait3From', data: { wait3From: day }, key: 'society', reason: reason || `${day ? 'Set' : 'Clear'} the start of the three months`,
    summary: `Waiting period of three months: ${society.wait3From || 'none'} to ${day || 'none (30 days stays)'}` });
});
registerFix('wait3From', { label: 'Change when the waiting period becomes three months', run: (sid, admin, society, d) => setWait3From(sid, admin, society, d) });

/** The day asked for, checked ('' clears it). */
function wait3Day(society, v) {
  const day = String(v || '').trim(), on = waiting.waitOn(society), was = waiting.isDay(society.wait3From) ? society.wait3From : '', now = waiting.today();
  if (!on) fail('Set the start of the waiting period first.');
  if (day === was) fail(day ? `The three months already start on ${day}.` : 'The three months have no start date to clear.');
  if (was && was <= now) fail(`The three months started on ${was} and people have been told their dates, so this cannot be changed.`);
  const ceiling = waiting.addDays(now, 365);
  if (day && (!waiting.isDay(day) || day < now || day < on || day > ceiling)) fail(`Choose a date from ${on > now ? on : now} to ${ceiling}. An earlier day would change dates people were already told.`);
  return day;
}

/** Save it, once approved, and check the open support requests again (someone added today, when the day is today). */
export async function setWait3From(sid, admin, society, { wait3From }) {
  const day = wait3Day(society, wait3From), was = society.wait3From || null;
  await db().doc(`societies/${sid}`).set({ wait3From: day || null, wait3Set: { by: admin.name, email: admin.email, at: new Date(), was } }, { merge: true });
  const marked = await markOpenRequests(sid, { ...society, wait3From: day });
  await log(sid, admin, day ? 'Set the start of the three months’ waiting' : 'Cleared the start of the three months’ waiting',
    `${day ? `A wait that counts from ${day} or later is three months; before that day it stays ${waiting.WAIT_DAYS} days.` : `The wait stays ${waiting.WAIT_DAYS} days.`}${was ? ` It was ${was}.` : ''} Open support requests in the waiting period: ${marked}.`);
  return { ok: true, wait3From: day || null, marked };
}

/**
 * Ask every member to accept the updated rules (2.27.0, More > Privacy and rules, super admins only): saves rules.rulesNow, the
 * version of the rules box the member page shows now (2.115.0: another one once the three months have a date), as society.rulesVersion. Every active member who has not accepted these rules
 * (or newer ones) then sees the rules and privacy screen at their next visit and ticks the rules again, as the app has done since
 * 1.23.0. 2.28.0: a member who already accepted the rules the page shows (rules.rulesSeen) is not asked again. Nothing is sent and no member record
 * changes. Only that one version can be saved, so the version always names rules the member page really shows; saving it again
 * changes nothing. Who saved it, when and what it was before are kept on the society (rulesSet) and in the log.
 */
export const adminSetRulesVersion = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can ask members to accept the updated rules.');
  const was = society.rulesVersion || null, now = rules.rulesNow(society).version;
  if (was === now) return { ok: true, rulesVersion: now, same: true };
  await db().doc(`societies/${sid}`).set({ rulesVersion: now, rulesSet: { by: admin.name, email: admin.email, at: new Date(), was } }, { merge: true });
  await log(sid, admin, 'Asked members to accept the updated rules', `Rules version ${now}${was ? ` (it was ${was})` : ''}. Every active member who has not accepted these rules yet is asked at their next visit.`);
  return { ok: true, rulesVersion: now, was };
});

/**
 * Mark the open support requests whose death falls in the waiting period (waitBlock: { from, listed }), and clear the mark where it
 * no longer applies. Only requests waiting for a check or on hold that were never approved. Returns how many are marked.
 */
export async function markOpenRequests(sid, society) {
  const open = (await db().collection(`societies/${sid}/requests`).where('status', 'in', ['pending', 'disputed']).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data())
    .filter((r) => r && r.no && !r.approvedAt && !r.callId);
  const bps = [...new Set(open.map((r) => r.bp))];
  const members = bps.length ? Object.fromEntries((await db().getAll(...bps.map((bp) => db().doc(`societies/${sid}/members/${bp}`)))).filter((x) => x.exists).map((x) => [x.id, x.data()])) : {};
  let n = 0;
  for (const r of open) {
    // A main member who joined (or came back) on or after the start date waits too (mainEntry: the later of the two dates).
    const person = r.personId === 'main' ? (members[r.bp] ? waiting.mainEntry(members[r.bp], r.dateOfDeath) : null) : ((members[r.bp] || {}).family || []).find((p) => p.id === r.personId);
    const from = person ? waiting.waitStop(person, r.dateOfDeath, society) : '';
    if (from) n += 1;
    const back = from && (person.rejoined ? waiting.dayOf(person.addedAt) : waiting.waitFor(waiting.entryOn(person, r.dateOfDeath), society).back);
    if (from || r.waitBlock) await db().doc(`societies/${sid}/requests/${r.no}`).update({ waitBlock: from ? { from, listed: waiting.dayOf(person.addedAt), ...(back ? { back } : {}), at: new Date() } : null });
  }
  return n;
}

/**
 * "Fix the date a person was asked for" (2.21.1, super admins only, Members > BP > Super admin): the day the member asked for a
 * person on their list (askedOn), how (waiting.ASKED_HOW), a proof note of at least 10 letters and, if there is one, a picture of the
 * proof (a WhatsApp message, a note). It is saved as verified: the waiting period then counts from that day when it is earlier
 * than the day the person was added (waiting.countedDay), and a day before the start of the waiting period means no wait. The day is
 * never after the day the person was added and never before the member joined. The old values are kept on the person (askedWas)
 * and the log has before and after. Works for anyone already on a list. Open support requests are checked again at once.
 * 2.31.0: made when a different full admin approves it (fixes.js, To do > Needs your approval).
 */
export const adminFixAsked = onCall(async (req) => {
  const { sid, bp, personId, askedOn, askedHow, note, file } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can fix the date a person was asked for.');
  const B = codes.normBp(bp);
  const day = String(askedOn || '').trim(), how = String(askedHow || '').trim();
  const why = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!waiting.isDay(day)) fail('Choose the day the member asked.');
  if (!waiting.ASKED_HOW.includes(how)) fail(`Choose how the member asked: ${waiting.ASKED_HOW.join(', ')}.`);
  if (why.length < 10) fail('Write the proof (at least 10 letters): what shows the member asked on that day, for example "WhatsApp to Admin A on 25 Nov at 09:14".');
  // 2.31.0: checked now, so the admin hears at once; checked again when a different full admin approves it.
  const m = (await db().doc(`societies/${sid}/members/${B}`).get()).data();
  if (!m) fail('Member not found.');
  const p = askedCheck(m, B, personId, day);
  // A picture of the proof, if there is one: saved first, as a replaced certificate is (it is only linked once the change is made).
  let pic = '';
  if (file && file.data) {
    const f = takeFile(file, MAX_CERT_BYTES, 'The picture is too large. Please use a smaller photo or PDF.');
    pic = `societies/${sid}/members/${B}/asked-${String(personId || '').replace(/[^\w-]/g, '')}-${Date.now()}${f.ext}`;
    await env.files.upload(pic, f.buf, f.type);
  }
  return askFix(sid, admin, { kind: 'askedDay', data: { bp: B, personId: String(personId || ''), day, how, why, pic }, key: `${B}/${personId}`, bp: B, reason: why,
    summary: `${B} person ${p.id}: asked on ${p.askedOn || 'none'} to ${day} (${how})${pic ? ', with a picture' : ''}` });
});
registerFix('askedDay', { label: 'Fix the date a person was asked for', run: (sid, admin, society, d) => fixAsked(sid, admin, society, d) });

/** The person on the list, if the day asked can be saved for them; fails with why not. */
function askedCheck(m, B, personId, day) {
  const p = (m.family || []).find((x) => x.id === personId);
  if (!p) fail('Person not found.');
  const listed = waiting.dayOf(p.addedAt);
  if (!listed) fail(`${p.name} has no date added on the list, so there is nothing to count from.`);
  if (day > listed) fail(`The day asked cannot be after the day ${p.name} was added (${listed}).`);
  const joined = waiting.dayOf(m.joinedAt);
  if (joined && day < joined) fail(`The day asked cannot be before ${B} joined (${joined}).`);
  return p;
}

/** The fix itself, once approved: saved as verified on the person, and the open support requests checked again. */
export async function fixAsked(sid, admin, society, { bp: B, personId, day, how, why, pic }) {
  let name = '', before = null, counted = '';
  await withMember(sid, B, async (m, tx) => {
    const p = askedCheck(m, B, personId, day);
    const listed = waiting.dayOf(p.addedAt);
    name = p.name;
    before = { askedOn: p.askedOn || null, askedHow: p.askedHow || null, askedProof: p.askedProof || null, askedVerified: p.askedVerified || null };
    p.askedWas = (p.askedWas || []).concat([{ ...before, changedAt: new Date(), changedBy: admin.name }]).slice(-10);
    Object.assign(p, { askedOn: day, askedHow: how, askedProof: { note: why, ...(pic ? { file: pic } : {}) }, askedVerified: { by: admin.name, email: admin.email, at: new Date() } });
    counted = waiting.countedDay(p);
    const was = before.askedOn ? `${before.askedOn} (${before.askedHow || 'how not recorded'}${before.askedVerified ? ', verified' : ', not verified'})` : 'none';
    log(sid, admin, 'Fixed the date a person was asked for', `${B}: ${p.name}. Asked on: ${was} -> ${day} (${how}), verified by ${admin.name}. Proof: ${why}${pic ? ' (picture added)' : ''}. Added on ${listed}; the waiting period counts from ${counted}.`, tx);
  });
  // Open support requests: a death that is no longer (or is now) in the waiting period is marked again.
  const marked = waiting.waitOn(society) ? await markOpenRequests(sid, society) : 0;
  return { ok: true, name, counted, before, marked };
}

// 2.91.8: adminRebuildHolds (the one-off rebuild of past holds from the activity log, run on 16 Dec 2026) and holds.js are gone.
// The holds it added stay on member.holds and are read as before (rules.holdStops, holdsShown).

/* ---------------- 2.30.0: keep every credit line (one-off, re-runnable) ---------------- */

/**
 * Super admins only, once after 2.30.0 (it can be run again: nothing is added twice). Keeps every member's credit lines as their
 * own documents (credits.js), and rebuilds the lines that dropped off the 20 kept on the member before 2.30.0, from the confirmed
 * payments, the contributions paid from credit and the confirmed credit changes (credits.repairPlan). Nobody's credit changes.
 * dryRun: counts only (how many members, never who). Saving is logged ("Credit history kept"). Claude (the robot) cannot use it.
 * Returns { ok, dryRun, members, copied, rebuilt, rebuiltMembers }.
 */
export const adminCreditHistory = onCall(async (req) => {
  const { sid, dryRun } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const S = `societies/${sid}`;
  // 2.122.1: the check only counts, so it uses the reads kept while nothing changed (Fix the money has just made them); saving reads now.
  const read = dryRun ? ledger.wholeKept : ledger.wholeNow;
  const [members, docs, pays, calls, changes] = await Promise.all([
    ledger.rowsOf(read(sid, 'members', 'bp')),
    ledger.rowsOf(read(sid, 'credits', 'id', 'credit lines')),
    ledger.rowsOf(read(sid, 'payments', 'no')).then((list) => list.filter((p) => p.status === 'confirmed')),
    ledger.rowsOf(read(sid, 'calls', 'id', 'contributions')),
    ledger.allData(db().collection(`${S}/creditChanges`).where('status', '==', 'confirmed'), 'no', 'credit changes'),
  ]);
  const group = (list) => { const o = {}; for (const x of list) if (x && x.bp) (o[x.bp] = o[x.bp] || []).push(x); return o; };
  const docsOf = group(docs), paysOf = group(pays), changesOf = group(changes), levy = Number(society.levy || 0);
  const plans = members.map((m) => ({ m, r: credits.repairPlan(m, { docs: docsOf[m.bp] || [], pays: paysOf[m.bp] || [], calls, changes: changesOf[m.bp] || [], levy }) }))
    .filter((x) => x.r.copy.length || x.r.rebuild.length);
  const out = { ok: true, dryRun: !!dryRun, members: plans.length, copied: plans.reduce((t, x) => t + x.r.copy.length, 0),
    rebuilt: plans.reduce((t, x) => t + x.r.rebuild.length, 0), rebuiltMembers: plans.filter((x) => x.r.rebuild.length).length };
  if (dryRun || !plans.length) return out;
  const rows = plans.flatMap(({ m, r }) => r.copy.map((e) => [m.bp, e, { copied: true }])
    .concat(r.rebuild.map((e) => [m.bp, e, { rebuilt: true, ...(e.approx ? { approx: true } : {}) }])));
  for (let i = 0; i < rows.length; i += credits.BATCH) {
    const b = db().batch();
    rows.slice(i, i + credits.BATCH).forEach(([bp, e, more]) => { const id = credits.lineId(bp, e); b.set(credits.creditRef(sid, id), credits.lineDoc(bp, e, id, more)); });
    await b.commit();
  }
  await log(sid, admin, 'Credit history kept', `${out.copied} lines copied and ${out.rebuilt} lost lines rebuilt for ${out.members} members (from confirmed payments, contributions paid from credit and credit changes). Nobody's credit changed.`);
  return out;
});

