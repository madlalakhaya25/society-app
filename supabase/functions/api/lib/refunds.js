// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Giving back credit to a member who left (2.2), with two admins: one full admin fills in the refund (the bank account),
// a different full admin pays it at the bank and types the reference. 2.55.13: neither may be the member themselves (notOwnBp). Then the credit is taken off the member and the
// money that went out is in the ledger, in the same transaction. 2.57.2: what they still owed when they left is kept back (refundSplit).
// 2.89.0: while "Super admin confirms alone" is on (alone.js), a super admin may also pay one they filled in: still two steps, kept as
// refund.alone, and never for their own membership.
// Also here: how long death certificates are kept after the family was paid (the owner chooses; the nightly check deletes them).
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, withMember, notOwnBp } from './adminauth.js';
import { accountEnd } from './checks.js';
import { releaseInTx } from './earlyrules.js';
import { isAlone, aloneMark, ALONE_WORDS } from './alone.js'; // 2.89.0
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * 2.57.2 (finding K; the safe default until the owner decides otherwise): what a member who left still owed then (rules.owedWhenLeft:
 * what was kept owing, and contributions opened by the day they left and not paid) is kept back from their money paid ahead, and only
 * the rest is given back. The owner, 23 December 2026: someone who left owing comes back on the old BP number and pays it; the money
 * kept back is still theirs and pays it then. Nothing is paid to a contribution here, so no family's total changes.
 * Returns { credit, owed, kept, amount } (amount: what is given back).
 */
export function refundSplit(m, calls, society = {}) {
  const credit = r2(m && m.credit), owed = rules.owedWhenLeft(m || {}, calls || [], society);
  const kept = r2(Math.max(0, Math.min(credit, owed)));
  return { credit, owed, kept, amount: r2(credit - kept) };
}

/**
 * 2.89.1: the refunds that wait to be paid, for To do's doors (todoextras.js, full admins): the BP number and the amount, nothing else of
 * the member or the refund. In BP order.
 */
export const refundsWaiting = (members) => (members || []).filter((m) => m && m.bp && m.refund && !m.refund.paidAt)
  .map((m) => ({ bp: m.bp, amount: r2(m.refund.amount) })).sort((a, b) => (a.bp < b.bp ? -1 : 1));

export const adminRefundPrepare = onCall(async (req) => {
  const { sid, bp, account } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const acc = clean(account, 80);
  if (acc.length < 6) fail('Type the name, bank and account number the money goes to.');
  notOwnBp(admin, bp, 'its refund'); // 2.55.13 (the review of 23 December): never for your own membership, as for every other money step
  const calls = (await db().collection(`societies/${sid}/calls`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  await withMember(sid, String(bp || ''), async (m, tx) => {
    if (m.status !== 'left') fail('Only credit of a member who left is given back.');
    // 2.55.8: early help kept for Help to finish is the member's money too: it comes back to money paid ahead first (earlyrules.js).
    const early = releaseInTx(m, { kind: 'left', at: new Date(), by: admin.name });
    if (early > 0) log(sid, admin, 'Early help back to money paid ahead', `${m.bp}: ${rand(early)} (left the society)`, tx);
    const { credit, owed, kept, amount } = refundSplit(m, calls, society);
    if (!(credit > 0)) fail('This member has no credit to give back.');
    if (!(amount > 0)) fail(`${m.bp} left owing ${rand(owed)}, as much as their credit (${rand(credit)}), so nothing is given back. It stays to pay what they owe if they come back.`);
    m.refund = { amount, ...(kept > 0 ? { kept } : {}), account: acc, preparedBy: admin.name, preparedByEmail: admin.email, at: new Date() };
    log(sid, admin, 'Filled in a refund of credit', `${m.bp} ${rand(amount)} to ${accountEnd(acc)}${kept > 0 ? `; ${rand(kept)} kept back for what they owe` : ''}`, tx);
  });
  return { ok: true };
});

export const adminRefundPaid = onCall(async (req) => {
  const { sid, bp, bankRef } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const ref = clean(bankRef, 60);
  if (ref.length < 3) fail('Type the bank payment reference.');
  notOwnBp(admin, bp, 'its refund'); // 2.55.13: as filling it in
  const now = new Date();
  await withMember(sid, String(bp || ''), async (m, tx) => {
    const r = m.refund;
    if (!r || r.paidAt) fail('There is no refund waiting to be paid for this member.');
    const own = rules.sameAdmin(r.preparedByEmail, admin.email);
    if (own && !isAlone(admin)) fail(`${r.preparedBy} filled in this refund, so a different full admin records that it was paid.`);
    if (Math.abs(Number(m.credit || 0) - r.amount - Number(r.kept || 0)) > 0.009) fail('The credit changed since the refund was filled in. Fill it in again.');
    m.credit = r2(Number(r.kept || 0)); // 2.57.2: what they owe stays (refundSplit); 0 when they owed nothing
    rules.creditNote(m, { amount: -r.amount, reason: `Given back after leaving (${ref})`, ref, by: admin.name, at: now }); // kept for good (2.30.0)
    m.refund = { ...r, paidBy: admin.name, paidByEmail: admin.email, paidAt: now, bankRef: ref, ...(own ? { alone: aloneMark(admin, now) } : {}) };
    tx.create(ledger.ledgerRef(sid, ledger.refundEntryId(m.bp, now.getTime())), {
      id: ledger.refundEntryId(m.bp, now.getTime()), dir: 'out', kind: 'refund', amount: r.amount, day: new Date(now.getTime() + 2 * 3600e3).toISOString().slice(0, 10),
      ref: m.bp, bp: m.bp, note: `Credit given back to ${m.name} ${m.surname} (left) · ${ref}`.slice(0, 160), by: admin.name, byEmail: admin.email, at: now,
    });
    log(sid, admin, 'Gave back credit', `${m.bp} ${rand(r.amount)} to ${accountEnd(r.account)} (${ref}); filled in by ${r.preparedBy}${r.kept ? `; ${rand(r.kept)} kept back for what they owe` : ''}${own ? ` · ${ALONE_WORDS}` : ''}`, tx);
  });
  return { ok: true };
});

/** Owners: how many months after the family was paid (or the request was not accepted) the death certificate is deleted (0 keeps it; 6 to 60). */
export const adminSetCertMonths = onCall(async (req) => {
  const { sid, months } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can change this.');
  const m = Math.round(Number(months));
  if (!(m === 0 || (m >= 6 && m <= 60))) fail('Choose 0 (keep them) or 6 to 60 months.');
  await db().doc(`societies/${sid}`).update({ certMonths: m });
  await log(sid, admin, 'Death certificates kept for', m ? `${m} months after the family is paid or the request is not accepted` : 'always (not deleted)');
  return { ok: true, months: m };
});
