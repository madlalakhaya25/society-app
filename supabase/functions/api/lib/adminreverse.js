// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Reverse a payment" (the plan: reverse.js): for a confirmed payment the usual undo refuses, so it was put right by hand before.
//   adminReversePreview { no }    a super admin sees what a full reverse would do. Nothing is saved
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { notOwnBp } from './adminauth.js';
import { asSuper } from './adminsuper.js';
import { givenBack, undoBlock } from './boost.js';
import { familyPaidWarn } from './admindoubles.js';
import { creditsCol, mergeHistory } from './credits.js';
import { reversePlan } from './reverse.js';

const S = (sid) => `societies/${sid}`;
const payNo = (v) => { if (!/^P-\d{4,6}$/.test(String(v || ''))) fail('Payment not found.'); return String(v); };

/** Everything the plan is worked out from, read now: { p, member, calls, pays (all the member's payments), lines (their credit history) }. */
async function facts(sid, no) {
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

/** The plan on these records, with the one thing the plan cannot see: money for a death already given back to the helpers (boost.undoBlock). */
function planOf({ p, member, calls, pays, lines }, society, given, at = new Date()) {
  const plan = reversePlan({ ...member, creditLog: mergeHistory(member.creditLog, lines) }, p, calls, pays.filter((q) => q.no !== p.no), society, { at });
  const blocked = plan.ok ? undoBlock(p.no, [...((p.applied || {}).paid || []), ...plan.owed], given) : '';
  return blocked ? { ...plan, ok: false, refuse: blocked, steps: [] } : plan;
}

/** What the page shows of a member, numbers only: money paid ahead, and what they owe. */
const shown = (m, society, calls) => ({ credit: ledger.cents(m.credit || 0), owes: rules.owedItems(society, m, calls.filter((c) => c.open), []).filter((o) => o.amount > 0).map((o) => ({ no: o.no, amount: o.amount })) });

/**
 * Super admins: what a full reverse of this confirmed payment would do. A read: nothing is saved. Returns { ok, no, bp, amount, steps, before, after,
 * familyPaid (families already paid for a contribution that is owed again), usual (the usual undo works: use that) } or { ok: false, refuse }.
 */
export const adminReversePreview = onCall(async (req) => {
  const { sid, no } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const n = payNo(no), f = await facts(sid, n);
  notOwnBp(admin, f.p.bp, 'an undo of this payment');
  const plan = planOf(f, society, await givenBack(sid));
  const head = { no: n, bp: f.p.bp, amount: Number(f.p.amount) };
  if (!plan.ok) return { ok: false, ...head, refuse: plan.refuse };
  const usual = !rules.undoPlan(f.member, f.p, f.calls, society.levy, f.pays.filter((q) => q.no !== n)).error;
  return { ok: true, ...head, steps: plan.steps, before: shown(f.member, society, f.calls), after: shown(plan.member.after, society, f.calls), familyPaid: await familyPaidWarn(sid, society, plan.owed, f.calls), usual };
});
