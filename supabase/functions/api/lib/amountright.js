// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, "Fewer money tools: one tool for each job" (the owner, 26 Dec 2026). One "Put the amount right" button on a confirmed payment
// (the member's page, Bank and fixes, Checks). The bank line decides which way:
//   more money in the bank than the payment counts  a top-up: its own payment for the difference, counting from when a different full
//                                                     admin confirms it (admintopup.js askTopUp, unchanged; the page calls adminTopUp).
//   less money in the bank                           this file: the payment set to its real amount, in the record shape of Claude's
//                                                     setAmount (the same payment, a difference entry in the ledger, ledger.setEntry), by
//                                                     the same rules (proposals.js setAmountPlan: the line tied to it alone and exactly the
//                                                     new amount, the slip read agrees, at most R500, no more than became money paid ahead,
//                                                     no top-ups) and the same steps: a full admin asks with a reason (it is accepted by
//                                                     them, as a put-back is), a different full admin opens the slip and the line and confirms
//                                                     it in Approvals; it counts in the R2,000 a day; "Super admin confirms alone" as for
//                                                     every proposal. It can be put back, as setAmount can.
// Claude's own setAmount proposals and top-up suggestions are unchanged and feed into the same two results.
import { onCall, fail, db } from './core.js';
import { asAdmin, notOwnBp } from './adminauth.js';
import * as P from './proposals.js';
import { askAsPerson } from './adminproposals.js'; // registers setAmount first
import { bankTies } from './topup.js';
import { bankOf } from './admintopup.js';
import * as ledger from './ledger.js';
import { rand } from './fmt.js';

const S = (sid) => `societies/${sid}`;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const PAY = /^P-\d{4,6}$/;
export const KIND = 'amountDown';
/** The reason: 3 to 160 letters, never a number of 9 or more digits (a cellphone, an ID or an account number). */
export function whyOf(v) {
  const w = String(v || '').replace(/\s+/g, ' ').trim();
  if (w.length < 3) return { error: 'Say why (at least 3 letters; it is kept in the log).' };
  if (w.length > 160) return { error: 'Keep the reason to 160 letters.' };
  if (/\d[\d\s-]{7,}\d/.test(w) && /\d{9,}/.test(w.replace(/[\s-]/g, ''))) return { error: 'Never a cellphone, ID or account number in the reason.' };
  return { why: w };
}

const base = P.kindOf('setAmount');
// The same facts, rules, money and evidence as setAmount; asked by a person (never Claude), so never switched off with Claude's proposals.
P.registerKind(KIND, {
  label: 'Put the amount right (less)', changes: 'money', approvers: 2, person: true, putBack: true,
  // The review of #366: a person asked it, not Claude, so "Claude works for you" does not apply (every other confirm rule does), and its
  // log lines and errors speak of an amount fix, never of Claude.
  ownAsk: true, words: { opened: 'Opened for the amount fix', confirmed: 'Confirmed the amount fix', stale: 'Amount fix out of date', staleText: 'This fix is out of date', rejected: 'Turned down the amount fix' },
  facts: async (sid, society, prop) => ({ ...(await base.facts(sid, society, prop)), boss: '' }), plan: base.plan, apply: base.apply, delta: base.delta,
  evidence: base.evidence, needSlip: base.needSlip, recorders: base.recorders,
});

/**
 * A full admin (a person) asks to set a confirmed payment to the smaller amount its bank line shows: { no, to, why } -> { ok, no: Q-… }.
 * The line is the one bank line tied to the payment alone (bankTies); everything setAmountPlan checks is checked now and again when a
 * different full admin confirms it. Never for the asker's own membership.
 */
export const adminAmountRight = onCall(async (req) => {
  const { sid, no, to, why } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (admin.robot) fail('Claude (the robot) cannot do this. A person must do it in the app.');
  if (!PAY.test(String(no || ''))) fail('Payment not found.');
  const w = whyOf(why);
  if (w.error) fail(w.error);
  const amount = c2(to);
  if (!(amount > 0) || Math.abs(Number(to) - amount) > 1e-9) fail('Type the real amount in rands and cents, as the bank line shows it.');
  const p = (await db().doc(`${S(sid)}/payments/${no}`).get()).data();
  if (!p) fail('Payment not found.');
  notOwnBp(admin, p.bp, 'its payments', 'put right');
  if (p.status !== 'confirmed') fail(`Only a confirmed payment is put right. ${no} is ${String(p.status || 'not decided').replace(/-/g, ' ')}.`);
  if (amount >= c2(p.amount)) fail(`${rand(amount)} is not less than ${rand(p.amount)}: more money is a top-up, its own payment.`);
  // Its one bank line (a payment over two lines is never set to one of them: setAmountPlan says so).
  const all = (c, k) => ledger.keptAll(`${S(sid)}/${c}`, 'all', db().collection(`${S(sid)}/${c}`), k, c).then((d) => d.map((x) => ({ ...x.data(), id: x.id })));
  const [deposits, lines] = await Promise.all([all('deposits', 'id'), all('statementLines', 'key')]);
  const { ties } = bankTies(no, deposits, lines, await bankOf(sid, deposits));
  if (!ties.length) fail(`${no} has no bank line tied. Tie its bank line first (Money > Bank and fixes), then put the amount right.`);
  const lineKey = ties[0].key;
  const prop = { kind: KIND, target: { payNo: no, bp: p.bp }, before: P.paySnapshot(p), change: { from: c2(p.amount), to: amount, lineKey } };
  const def = P.kindOf(KIND), facts = await def.facts(sid, society, prop);
  const plan = def.plan(prop, facts);
  if (plan.state !== 'ok') fail(`Not asked: ${String(plan.why).replace(/\.$/, '')}.`);
  const doc = { kind: KIND, label: def.label, approvers: 2, payNo: no, target: prop.target, before: prop.before, change: { ...prop.change, diff: c2(def.delta(plan)) },
    evidence: def.evidence(facts, { lineKey }), reason: w.why, ...((plan.unpay || []).length ? { owes: plan.unpay } : {}),
    recorders: def.recorders(facts), needSlip: !!def.needSlip(facts), slots: [no] };
  return askAsPerson(sid, admin, doc, [no], 'Asked to put a payment\'s amount right');
});
