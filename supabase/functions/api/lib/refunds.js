// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Giving back credit to a member who left (2.2), with two admins: one full admin fills in the refund (the bank account),
// a different full admin pays it at the bank and types the reference. 2.55.13: neither may be the member themselves (notOwnBp). Then the credit is taken off the member and the
// money that went out is in the ledger, in the same transaction.
// Also here: how long death certificates are kept after the family was paid (the owner chooses; the nightly check deletes them).
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, withMember, notOwnBp } from './adminauth.js';
import { accountEnd } from './checks.js';
import { releaseInTx } from './earlyrules.js';

const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

export const adminRefundPrepare = onCall(async (req) => {
  const { sid, bp, account } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const acc = clean(account, 80);
  if (acc.length < 6) fail('Type the name, bank and account number the money goes to.');
  notOwnBp(admin, bp, 'its refund'); // 2.55.13 (the review of 23 December): never for your own membership, as for every other money step
  await withMember(sid, String(bp || ''), async (m, tx) => {
    if (m.status !== 'left') fail('Only credit of a member who left is given back.');
    // 2.55.8: early help kept for Help to finish is the member's money too: it comes back to money paid ahead first (earlyrules.js).
    const early = releaseInTx(m, { kind: 'left', at: new Date(), by: admin.name });
    if (early > 0) log(sid, admin, 'Early help back to money paid ahead', `${m.bp}: R${early} (left the society)`, tx);
    const amount = Math.round(Number(m.credit || 0) * 100) / 100;
    if (!(amount > 0)) fail('This member has no credit to give back.');
    m.refund = { amount, account: acc, preparedBy: admin.name, preparedByEmail: admin.email, at: new Date() };
    log(sid, admin, 'Filled in a refund of credit', `${m.bp} R${amount} to ${accountEnd(acc)}`, tx);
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
    if (rules.sameAdmin(r.preparedByEmail, admin.email)) fail(`${r.preparedBy} filled in this refund, so a different full admin records that it was paid.`);
    if (Math.abs(Number(m.credit || 0) - r.amount) > 0.009) fail('The credit changed since the refund was filled in. Fill it in again.');
    m.credit = 0;
    rules.creditNote(m, { amount: -r.amount, reason: `Given back after leaving (${ref})`, ref, by: admin.name, at: now }); // kept for good (2.30.0)
    m.refund = { ...r, paidBy: admin.name, paidByEmail: admin.email, paidAt: now, bankRef: ref };
    tx.create(ledger.ledgerRef(sid, ledger.refundEntryId(m.bp, now.getTime())), {
      id: ledger.refundEntryId(m.bp, now.getTime()), dir: 'out', kind: 'refund', amount: r.amount, day: new Date(now.getTime() + 2 * 3600e3).toISOString().slice(0, 10),
      ref: m.bp, bp: m.bp, note: `Credit given back to ${m.name} ${m.surname} (left) · ${ref}`.slice(0, 160), by: admin.name, byEmail: admin.email, at: now,
    });
    log(sid, admin, 'Gave back credit', `${m.bp} R${r.amount} to ${accountEnd(r.account)} (${ref}); filled in by ${r.preparedBy}`, tx);
  });
  return { ok: true };
});

/** Owners: how many months after the family was paid the death certificate is deleted (0 keeps it; 6 to 60). */
export const adminSetCertMonths = onCall(async (req) => {
  const { sid, months } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can change this.');
  const m = Math.round(Number(months));
  if (!(m === 0 || (m >= 6 && m <= 60))) fail('Choose 0 (keep them) or 6 to 60 months.');
  await db().doc(`societies/${sid}`).update({ certMonths: m });
  await log(sid, admin, 'Death certificates kept for', m ? `${m} months after the family is paid` : 'always (not deleted)');
  return { ok: true, months: m };
});
