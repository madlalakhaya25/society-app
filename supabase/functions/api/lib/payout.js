// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family (an approved support request). Every approver the owners chose must agree before any money is sent:
//   1. a full admin fills in the amount (what was collected, up to the limit) and who it is paid to;
//   2. every approver approves that exact payout (changing it starts the approvals again);
//   3. once all have approved, a full admin pays at the bank and types the reference: the request is paid and the
//      ledger entry for the money that went out is saved in the same transaction.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log } from './admin.js';

const MIN_APPROVERS = 2, MAX_APPROVERS = 5;
const approversOf = (society) => (Array.isArray(society.payoutApprovers) ? society.payoutApprovers : []).filter((a) => a && a.email);
/** Every approver on the list now has approved this version of the payout. */
export const allApproved = (payout, approvers) => approvers.length >= MIN_APPROVERS && approvers.every((a) => (payout.approvals || []).some((x) => rules.sameAdmin(x.email, a.email)));
const cleanText = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

/** What a contribution brought in so far: members who have paid it, times the amount. */
async function collectedFor(sid, callId) {
  if (!callId) return { members: 0, collected: 0 };
  const c = (await db().doc(`societies/${sid}/calls/${callId}`).get()).data() || {};
  const ms = (await db().collection(`societies/${sid}/members`).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const members = ms.filter((m) => (m.calls || {})[callId]).length;
  return { members, collected: members * Number(c.amount || 0) };
}

/** Owners: choose who must approve every payout (full admins only, 2 to 5 people). */
export const adminSetPayoutApprovers = onCall(async (req) => {
  const { sid, emails } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can choose who approves payouts.');
  const list = [...new Set((Array.isArray(emails) ? emails : []).map((e) => String(e).toLowerCase().trim()))];
  if (list.length < MIN_APPROVERS || list.length > MAX_APPROVERS) fail(`Choose ${MIN_APPROVERS} to ${MAX_APPROVERS} admins.`);
  const docs = await db().getAll(...list.map((e) => db().doc(`societies/${sid}/admins/${e}`)));
  const approvers = docs.map((d, i) => {
    if (!d.exists || d.data().role !== 'full') fail(`${list[i]} is not a full admin.`);
    return { email: list[i], name: d.data().name || list[i] };
  });
  await db().doc(`societies/${sid}`).update({ payoutApprovers: approvers });
  await log(sid, admin, 'Chose who approves payouts', approvers.map((a) => a.name).join(', '));
  return { ok: true, approvers };
});

/** A full admin fills in the payout for an approved request. Any earlier approvals of it are cleared. */
export const adminPayoutPrepare = onCall(async (req) => {
  const { sid, no, amount, paidTo, account } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (approversOf(society).length < MIN_APPROVERS) fail('The owner must first choose who approves payouts (Admins and PINs).');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r = (await ref.get()).data();
  if (!r) fail('Request not found.');
  if (r.status !== 'approved') fail('Only an approved request can be paid.');
  const t = await collectedFor(sid, r.callId);
  const limit = Number(society.payout || 15000), most = Math.min(limit, t.collected);
  const amt = Number(amount);
  if (!(amt > 0) || amt !== Math.round(amt)) fail('Type the amount for the family in whole rands.');
  if (amt > most) fail(`The family can receive at most R${most}: R${t.collected} was collected (limit R${limit}).`);
  const to = cleanText(paidTo, 80), acc = cleanText(account, 80);
  if (to.length < 3) fail('Type the name of the person who receives the money.');
  if (acc.length < 6) fail('Type the bank and account number the money goes to.');
  const version = Number((r.payout || {}).version || 0) + 1;
  const payout = { version, amount: amt, paidTo: to, account: acc, collected: t.collected, contributors: t.members,
    preparedBy: admin.name, preparedByEmail: admin.email, preparedAt: new Date(), approvals: [] };
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (cur.status !== 'approved') fail('Another admin already changed this request. Please open it again.');
    if (Number((cur.payout || {}).version || 0) !== version - 1) fail('Another admin changed this payout. Please open it again.');
    tx.update(ref, { payout });
    log(sid, admin, r.payout ? 'Changed a payout (approvals start again)' : 'Filled in a payout', `${no} R${amt} to ${to}`, tx);
  });
  return { ok: true, version };
});

/** An approver agrees to the payout exactly as shown to them (version). */
export const adminPayoutApprove = onCall(async (req) => {
  const { sid, no, version } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const approvers = approversOf(society);
  if (!approvers.some((a) => rules.sameAdmin(a.email, admin.email))) fail('You are not one of the admins who approve payouts.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  return db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (!r) fail('Request not found.');
    if (r.status !== 'approved' || !r.payout) fail('There is no payout waiting for approval on this request.');
    if (Number(r.payout.version) !== Number(version)) fail('The payout was changed. Please open it again and check it before you approve.');
    if ((r.payout.approvals || []).some((x) => rules.sameAdmin(x.email, admin.email))) fail('You already approved this payout.');
    const payout = { ...r.payout, approvals: (r.payout.approvals || []).concat([{ name: admin.name, email: admin.email, at: new Date() }]) };
    const done = allApproved(payout, approvers);
    if (done) payout.agreedAt = new Date();
    tx.update(ref, { payout });
    log(sid, admin, 'Approved a payout', `${no} R${payout.amount} to ${payout.paidTo}${done ? ' · all approvers agreed' : ''}`, tx);
    return { ok: true, agreed: done };
  });
});

/** After all approvers agreed, a full admin pays at the bank and records the reference: paid, and in the ledger. */
export const adminPayoutPaid = onCall(async (req) => {
  const { sid, no, bankRef } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const approvers = approversOf(society);
  const bref = cleanText(bankRef, 60);
  if (bref.length < 3) fail('Type the bank payment reference.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r0 = (await ref.get()).data();
  if (!r0) fail('Request not found.');
  const callRef = r0.callId ? db().doc(`societies/${sid}/calls/${r0.callId}`) : null;
  await db().runTransaction(async (tx) => {
    const r = (await tx.get(ref)).data();
    if (r.status !== 'approved' || !r.payout) fail('There is no payout to record on this request.');
    if (!allApproved(r.payout, approvers)) fail('Not every approver has approved this payout yet.');
    const p = r.payout, now = new Date();
    tx.update(ref, { status: 'paid', paidAmount: p.amount, paidTo: p.paidTo, bankRef: bref, collected: p.collected, contributors: p.contributors,
      paidBy: admin.name, paidByEmail: admin.email, paidAt: now, updatedAt: now });
    if (callRef) tx.update(callRef, { paidAmount: p.amount, collected: p.collected, contributors: p.contributors, paidAt: now });
    tx.create(ledger.ledgerRef(sid, ledger.payoutEntryId(no)), ledger.payoutEntry({ ...r, no }, { amount: p.amount, bankRef: bref, by: admin.name, byEmail: admin.email, at: now }));
    log(sid, admin, 'Paid the family', `${no} R${p.amount} to ${p.paidTo} (${bref}); approved by ${(p.approvals || []).map((a) => a.name).join(', ')}`, tx);
  });
  return { ok: true };
});
