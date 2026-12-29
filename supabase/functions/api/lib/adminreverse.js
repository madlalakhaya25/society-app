// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Reverse a payment" (the plan: reverse.js): for a confirmed payment the usual undo refuses, so it was put right by hand before.
//   adminReversePreview { no }                       a super admin sees what a full reverse would do. Nothing is saved
//   adminReversePayment { no, reason, memberWhy }    a super admin asks for it; a different full admin approves it (fixes.js, kind
//                                                    reversePayment; alone while "Super admin confirms alone" is on, as for an undo)
// When it is approved everything is read and planned again in the same transaction that saves it: the member as the plan says, the payment
// undone (with its steps kept), and a new ledger entry that takes the money back out. The plan must still be the one that was approved.
// 2.105.0: Claude's proposal undoCounted (adminundocounted.js) uses the same plan (reverseFacts, reversePlanOf) and the same save.
// 2.117.0: an old payment that was only the joining fee can be reversed too (reverse.js, oldFee), by these two and the approved fix only: a
// proposal of Claude's never has it. The preview also says which payment it is: its paid date, and the bank line tied to it.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { log, notOwnBp, withMember } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, fixOnce, registerFix, waitingFixFor } from './fixes.js';
import { givenBack, undoBlock } from './boost.js';
import { callsInTx, familyPaidWarn } from './admindoubles.js';
import { payerUnlearn } from './adminpayers.js';
import { isPayReason } from './payreasons.js';
import { rand } from './fmt.js';
import { creditsCol, mergeHistory } from './credits.js';
import { MEMBER_FIELDS, reversePlan } from './reverse.js';
import { memberNow } from './propeffect.js';
import { bankFacts } from './adminbanktools.js'; // 2.117.0
import { bankTies } from './topup.js';
import { MADE } from './proposals.js';

const S = (sid) => `societies/${sid}`;
const payNo = (v) => { if (!/^P-\d{4,6}$/.test(String(v || ''))) fail('Payment not found.'); return String(v); };

/** Everything the plan is worked out from, read now: { p, member, calls, pays (all the member's payments), lines (their credit history) }. */
export async function reverseFacts(sid, no) {
  const p = (await db().doc(`${S(sid)}/payments/${no}`).get()).data();
  if (!p) fail('Payment not found.');
  const mine = (col, max) => col.where('bp', '==', p.bp).limit(max).get().then((r) => r.docs.map((d) => d.data()));
  const [member, calls, pays, lines] = await Promise.all([
    db().doc(`${S(sid)}/members/${p.bp}`).get().then((d) => d.data()),
    db().collection(`${S(sid)}/calls`).get().then((r) => r.docs.map((d) => ({ ...d.data(), id: d.id }))),
    mine(db().collection(`${S(sid)}/payments`), ledger.LEDGER_MAX), mine(creditsCol(sid), ledger.LEDGER_MAX),
  ]);
  if (!member) fail('Member not found.');
  return { p, member, calls, pays, lines };
}

/**
 * The plan on these records, with the one thing the plan cannot see: money for a death already given back to the helpers (boost.undoBlock).
 * oldFee (2.117.0): as in reversePlan; off unless a person asks for the reverse.
 */
export function reversePlanOf({ p, member, calls, pays, lines }, society, given, { at = new Date(), oldFee = false } = {}) {
  const plan = reversePlan({ ...member, creditLog: mergeHistory(member.creditLog, lines) }, p, calls, pays.filter((q) => q.no !== p.no), society, { at, oldFee });
  const blocked = plan.ok ? undoBlock(p.no, [...((p.applied || {}).paid || []), ...plan.owed], given) : '';
  return blocked ? { ...plan, ok: false, refuse: blocked, steps: [] } : plan;
}

/** Does the usual undo work for it? Then that one is used: it can also send the payment back to be checked again. */
const usualWorks = ({ p, member, calls, pays }, society) => !rules.undoPlan(member, p, calls, society.levy, pays.filter((q) => q.no !== p.no)).error;

/** What the page shows of a member, numbers only: money paid ahead, and what they owe. */
const shown = (m, society, calls) => { const { credit, owes } = memberNow(m, society, calls); return { credit, owes }; };

/**
 * 2.117.0: the bank lines tied to this payment, each once: [{ d, in }], the date and the money in only (never the line's words, they can hold a
 * name). A record that is no line of a saved statement (an old deposit) says its own date and amount.
 */
async function linesOf(sid, no) {
  const { deposits, lines, bank } = await bankFacts(sid), { ties, loose } = bankTies(no, deposits, lines, bank);
  const own = ({ kind, id }) => (kind === 'line' ? lines : deposits).find((x) => String(x.id || x.key) === String(id)) || {};
  const all = ties.map((t) => ({ d: t.day, in: t.amount })).concat(loose.map(own).map((x) => ({ d: String(x.d || x.date || ''), in: ledger.cents(x.amount) })));
  return all.filter((x, i) => x.in > 0 && all.findIndex((y) => y.d === x.d && y.in === x.in) === i);
}

/**
 * Super admins: what a full reverse of this confirmed payment would do. A read: nothing is saved. Returns { ok, no, bp, amount, paidOn, lines (the bank
 * lines tied to it: linesOf), steps, before, after, familyPaid (families already paid for a contribution that is owed again), usual (the usual undo
 * works: use that) } or { ok: false, no, bp, amount, paidOn, lines, refuse }.
 */
export const adminReversePreview = onCall(async (req) => {
  const { sid, no } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const n = payNo(no), f = await reverseFacts(sid, n);
  notOwnBp(admin, f.p.bp, 'an undo of this payment');
  const plan = reversePlanOf(f, society, await givenBack(sid), { oldFee: true });
  const head = { no: n, bp: f.p.bp, amount: Number(f.p.amount), paidOn: f.p.paidOn || '', lines: await linesOf(sid, n) };
  if (!plan.ok) return { ok: false, ...head, refuse: plan.refuse };
  const usual = usualWorks(f, society);
  return { ok: true, ...head, steps: plan.steps, before: shown(f.member, society, f.calls), after: shown(plan.member.after, society, f.calls), familyPaid: await familyPaidWarn(sid, society, plan.owed, f.calls), usual };
});

/** Super admins: ask for the reverse the preview showed. memberWhy: the reason the member reads (payreasons.js). Nothing changes yet. */
export const adminReversePayment = onCall(async (req) => {
  const { sid, no, reason, memberWhy } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const n = payNo(no), why = reasonOf(reason);
  if (!isPayReason(memberWhy)) fail('Choose the reason the member reads from the list.');
  const f = await reverseFacts(sid, n);
  notOwnBp(admin, f.p.bp, 'an undo of this payment');
  const plan = reversePlanOf(f, society, await givenBack(sid), { oldFee: true });
  if (!plan.ok) fail(plan.refuse);
  if (usualWorks(f, society)) fail(`The usual undo works for ${n}: use "Undo this confirmed payment".`);
  const busy = await waitingFixFor(sid, n);
  if (busy) fail(`Undoing ${n} is already waiting for a second admin (To do, Needs your approval, ${busy}).`);
  const after = plan.member.after, fee = (after.regFee || {}).status !== (f.member.regFee || {}).status ? ['the joining fee'] : [], owes = [...fee, ...plan.owed];
  const r = await askFix(sid, admin, { kind: 'reversePayment', data: { no: n, reason: why, memberWhy, steps: plan.steps }, key: n, bp: f.p.bp, reason: why,
    summary: `${n} ${f.p.bp} ${rand(f.p.amount)}${owes.length ? ` · owed again: ${owes.join(', ')}` : ''} · money paid ahead ${rand(f.member.credit || 0)}, then ${rand(after.credit || 0)}` });
  return { ...r, steps: plan.steps };
});
registerFix('reversePayment', { label: 'Reverse a payment', run: (sid, admin, society, d) => reversePayment(sid, admin, society, { ...d, oldFee: true }) });

/** Make one approved reverse. steps: what the asker and the approver saw; when the records give other steps now, nothing is changed.
 * prop (2.105.0): the number of Claude's proposal it is made for, kept on the payment, so it is never made twice. oldFee (2.117.0): as in
 * reversePlan; never for a proposal, whatever the caller says. */
export async function reversePayment(sid, admin, society, { no, reason, memberWhy, steps = null, prop = '', oldFee = false } = {}) {
  const n = payNo(no), why = reasonOf(reason), f0 = await reverseFacts(sid, n), given = await givenBack(sid), pRef = db().doc(`${S(sid)}/payments/${n}`);
  notOwnBp(admin, f0.p.bp, 'an undo of this payment');
  const owes = await withMember(sid, f0.p.bp, async (m, tx) => {
    // Read again in this save: every payment of the member (one confirmed at this moment counts), the open contributions and the credit lines.
    const nos = (await db().collection(`${S(sid)}/payments`).where('bp', '==', m.bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data().no);
    const pays = (await tx.getAll(...[...new Set([n, ...nos])].map((x) => db().doc(`${S(sid)}/payments/${x}`)))).map((d) => d.data()).filter(Boolean);
    const p = pays.find((x) => x.no === n);
    if (!p || p.bp !== m.bp) fail('Payment not found.');
    if (prop && (p.reversed || {}).prop === prop) fail(MADE);
    if (p.status === 'undone') fail('Another admin already undid this payment.');
    const lines = (await creditsCol(sid).where('bp', '==', m.bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    const round = ledger.payRound(p), entry = await tx.get(ledger.ledgerRef(sid, ledger.payEntryId(n, round))), calls = await callsInTx(tx, sid, f0.calls), at = new Date();
    const plan = reversePlanOf({ p, member: m, calls, pays, lines }, society, given, { at, oldFee: oldFee === true && !prop });
    if (!plan.ok) fail(plan.refuse);
    if (steps && JSON.stringify(steps) !== JSON.stringify(plan.steps)) fail(`The records changed since this was asked, so reversing ${n} would do something else now. Nothing was changed. Turn this down and ask again.`);
    fixOnce(tx, sid, admin);
    for (const k of MEMBER_FIELDS) if (plan.member.after[k] === undefined) delete m[k]; else m[k] = plan.member.after[k];
    for (const e of plan.notes) rules.creditNote(m, { ...e, reason: e.reason || `Undone: ${n} (${why})`.slice(0, 120), by: admin.name, at });
    tx.update(pRef, {
      status: 'undone', undoneBy: admin.name, undoneByEmail: admin.email, undoneAt: at, undoneReason: why, memberWhy: isPayReason(memberWhy) ? memberWhy : '', undoOwes: plan.owed,
      ...(plan.closed.length ? { undoClosed: plan.closed } : {}), ...(p.undoneAlone ? { undoneAlone: null } : {}), reversed: { steps: plan.steps, at, ...(prop ? { prop } : {}) },
      fixes: (Array.isArray(p.fixes) ? p.fixes : []).concat([{ what: 'reverse', reason: why, now: 'undone', credit: plan.member.after.credit, by: admin.name, byEmail: admin.email, at }]).slice(-20),
    });
    tx.create(ledger.ledgerRef(sid, ledger.undoEntryId(n, round)), ledger.undoEntry(p, entry.exists ? entry.data() : null, { reason: why, by: admin.name, byEmail: admin.email, at }));
    for (const h of plan.holds) log(sid, admin, 'Support on hold again', `${m.bp}: ${h.callId} owed again after ${n} was undone; on hold since ${rules.saShort(rules.whenMs(h.since), true)}`, tx);
    log(sid, admin, 'Payment reversed', `${prop ? `${prop} ` : ''}${n} ${m.bp} ${rand(p.amount)}: ${why}. ${plan.steps.join(' ')}`.slice(0, 500), tx);
    return plan.owed;
  });
  await payerUnlearn(sid, admin, n, 'was undone'); // as after any undo (admindoubles.js)
  return { ok: true, owes, where: 'undone' };
}
