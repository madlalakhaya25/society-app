// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Paying a family (an approved support request). Every approver the owners chose must agree before any money is sent:
//   1. a full admin fills in the amount (what was collected, up to the limit) and who it is paid to;
//   2. every approver approves that exact payout (changing it starts the approvals again; a changed bank account stays marked);
//   3. once all have approved, a full admin other than the one who filled it in pays at the bank and types the reference: the request is paid and the
//      ledger entry for the money that went out is saved in the same transaction;
//   4. an admin uploads the proof that the family was paid.
// The money can go straight to the family, or through an admin (only admins are on the society's bank profile, so members
// never see its balance): the society pays the admin the amount plus their bank fees, the admin pays the family and sends proof.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db, HttpsError, env } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { takeFile, MAX_PAY_BYTES } from './member.js';
import { approversChangeWait, propose, checkNoWaitingChange } from './guard.js';
import { payeeFlags, accountDigits } from './checks.js';
import { pepper } from './adminmembers.js';
import * as codes from './codes.js';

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
  // The first list is set at once; a later change waits 48 hours and is shown to every full admin (guard.js).
  if (approversChangeWait(approversOf(society))) {
    const c = await propose(sid, admin, { kind: 'approvers', approvers });
    return { ok: true, waiting: true, applyAtMs: c.applyAtMs, approvers: approversOf(society) };
  }
  await db().doc(`societies/${sid}`).update({ payoutApprovers: approvers, recentChange: { text: `Done: ${admin.name} chose who approves payouts: ${approvers.map((a) => a.name).join(', ')}`, atMs: Date.now() } });
  await log(sid, admin, 'Chose who approves payouts', approvers.map((a) => a.name).join(', '));
  return { ok: true, approvers };
});

/** A full admin fills in the payout for an approved request. Any earlier approvals of it are cleared. */
export const adminPayoutPrepare = onCall(async (req) => {
  const { sid, no, amount, paidTo, account, via, fee } = req.data || {};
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
  // Through an admin: the society pays that admin (amount + their bank fees), and the admin pays the family.
  let through = null, feeAmt = 0;
  if (via) {
    const a = (await db().doc(`societies/${sid}/admins/${String(via).toLowerCase()}`).get()).data();
    if (!a || a.role !== 'full') fail('Choose a full admin to pay the family through.');
    through = { name: a.name || via, email: String(via).toLowerCase() };
    feeAmt = Math.round(Number(fee || 0));
    if (!(feeAmt >= 0 && feeAmt <= 500)) fail('Type the bank fees for the admin: R0 to R500.');
  }
  // Red flags for every approver (checks.js): the payee is not the claimant, member or next of kin; the payee is an admin;
  // the same bank account was used on another request (compared by a peppered hash of its digits, not the number).
  const digits = accountDigits(acc);
  const accountKey = digits ? await codes.digestHex('SHA-256', `${await pepper()}|acc|${digits}`) : '';
  const [mem, admins, reusedSnap] = await Promise.all([
    db().doc(`societies/${sid}/members/${r.bp}`).get().then((d) => d.data() || {}),
    db().collection(`societies/${sid}/admins`).get().then((q) => q.docs.map((d) => d.data())),
    accountKey ? db().collection(`societies/${sid}/requests`).where('payAccountKey', '==', accountKey).limit(50).get() : null,
  ]);
  const reused = reusedSnap ? reusedSnap.docs.map((d) => d.data()).filter((x) => x.no !== no && x.status !== 'rejected') : [];
  const flags = payeeFlags({ payee: to, request: r, member: mem, admins, reused });
  // A bank account other than the first one filled in stays marked on the payout (shown to every approver) until it is paid.
  const prev = r.payout || null;
  const accountWas = prev ? prev.accountWas || prev.account : '';
  const payout = { version, amount: amt, paidTo: to, account: acc, via: through, fee: feeAmt, collected: t.collected, contributors: t.members,
    preparedBy: admin.name, preparedByEmail: admin.email, preparedAt: new Date(), approvals: [], flags,
    ...(accountWas && accountWas !== acc ? { accountWas, accountChangedBy: prev.account !== acc ? admin.name : prev.accountChangedBy || '' } : {}) };
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (cur.status !== 'approved') fail('Another admin already changed this request. Please open it again.');
    if (Number((cur.payout || {}).version || 0) !== version - 1) fail('Another admin changed this payout. Please open it again.');
    tx.update(ref, { payout, payAccountKey: accountKey || null });
    log(sid, admin, r.payout ? 'Changed a payout (approvals start again)' : 'Filled in a payout', `${no} R${amt} to ${to}${prev && prev.account !== acc ? `; bank account changed from ${prev.account} to ${acc}` : ''}${flags.length ? `; flags: ${flags.join('; ')}` : ''}`, tx);
  });
  return { ok: true, version, flags };
});

/** An approver agrees to the payout exactly as shown to them (version). */
export const adminPayoutApprove = onCall(async (req) => {
  const { sid, no, version } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const society = await checkNoWaitingChange(sid);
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
  const { admin } = await asAdmin(req, sid, { full: true });
  const society = await checkNoWaitingChange(sid);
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
    // Separation of duties: the admin who filled in the payout does not also record it as paid.
    if (rules.sameAdmin(r.payout.preparedByEmail, admin.email)) fail(`${r.payout.preparedBy} filled in this payout, so a different full admin records that it was paid.`);
    const p = r.payout, now = new Date();
    const fee = p.via ? Number(p.fee || 0) : 0;
    tx.update(ref, { status: 'paid', paidAmount: p.amount, paidTo: p.paidTo, bankRef: bref, collected: p.collected, contributors: p.contributors,
      paidBy: admin.name, paidByEmail: admin.email, paidAt: now, updatedAt: now, ...(p.via ? { paidVia: p.via, payoutFee: fee } : {}) });
    if (callRef) tx.update(callRef, { paidAmount: p.amount, collected: p.collected, contributors: p.contributors, paidAt: now, ...(p.via ? { paidVia: p.via } : {}) });
    tx.create(ledger.ledgerRef(sid, ledger.payoutEntryId(no)), ledger.payoutEntry({ ...r, no }, { amount: p.amount, bankRef: bref, by: admin.name, byEmail: admin.email, at: now }));
    if (fee > 0) tx.create(ledger.ledgerRef(sid, ledger.payoutFeeEntryId(no)), ledger.payoutFeeEntry({ ...r, no }, { amount: fee, via: p.via.name, by: admin.name, byEmail: admin.email, at: now }));
    log(sid, admin, 'Paid the family', `${no} R${p.amount} to ${p.paidTo}${p.via ? ` through ${p.via.name} (+ R${fee} bank fees)` : ''} (${bref}); approved by ${(p.approvals || []).map((a) => a.name).join(', ')}`, tx);
  });
  return { ok: true };
});

/**
 * The proof that the family was paid (from the bank, or from the admin who paid them): kept with the request and the
 * contribution, so the record shows the money reached the family. Can be replaced; every upload is logged.
 */
export const adminPayoutProof = onCall(async (req) => {
  const { sid, no, file } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^C-\d{4,6}$/.test(String(no || ''))) fail('Request not found.');
  const ref = db().doc(`societies/${sid}/requests/${no}`);
  const r = (await ref.get()).data();
  if (!r) fail('Request not found.');
  if (r.status !== 'paid') fail('Record that the family has been paid first.');
  const f = takeFile(file, MAX_PAY_BYTES, 'The file is too large (3 MB at most). Please use a photo or a smaller PDF.');
  const path = `societies/${sid}/requests/${no}/payout-proof-${Date.now()}${f.ext}`;
  await env.files.upload(path, f.buf, f.type);
  const proof = { file: path, at: new Date(), by: admin.name, byEmail: admin.email };
  await ref.update({ payoutProof: proof });
  if (r.callId) await db().doc(`societies/${sid}/calls/${r.callId}`).update({ payoutProof: proof });
  await log(sid, admin, r.payoutProof ? 'Replaced the proof the family was paid' : 'Added the proof the family was paid', `${no}${r.callId ? ' ' + r.callId : ''}`);
  return { ok: true, file: path };
});
