// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.1, the fix release: money paid ahead pays what is kept owing (arrears) oldest first and ends the hold as a payment does;
// an admin never approves or finishes the payment to their own family; a payment for a closed contribution that gave to help to
// finish is undone by hand. With the small in-memory store (memdb.mjs). All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { applyCredit, payOpenFromCredit, keptOwing } from '../../supabase/functions/api/lib/admincalls.js';
import { applyMoney } from '../../supabase/functions/api/lib/restore.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminPayoutApprove, adminPayoutFinish } from '../../supabase/functions/api/lib/payout.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';

/** The nightly check, on a night the backup ran (2.103.0: it checks that too). */
const nightCheck = () => { docs['societies/demo/stats/storage'] = { backupAt: new Date() }; return runMoneyCheck('demo'); };
const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const society = { levy: 75 };
const admin = (data, email = 'one@test.local') => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
const L1 = { id: 'L-0001', open: false, amount: 75, person: 'Gogo Testing', openedAt: ago(30), closedAt: ago(20), due: ago(25) };
const L2 = { id: 'L-0002', open: true, amount: 75, person: 'Made Up', openedAt: ago(1), due: new Date(Date.now() + 4 * DAY) };
const kept = { 'L-0001': { amount: 75, person: 'Gogo Testing', openedAt: L1.openedAt, due: L1.due, closedAt: L1.closedAt } };
/** A member kept owing L-0001 (closed), on hold since its due time, with money paid ahead. */
const owing = (credit, more = {}) => ({ bp: 'BP-0001', name: 'Test', surname: 'Member', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit,
  creditLog: [], arrears: structuredClone(kept), onHold: { since: L1.due, callId: 'L-0001', fromDue: true }, ...more });

let docs;
function world(member) {
  docs = { [S]: { levy: 75, payout: 15000, adminCount: 2, payoutApprovers: [{ email: 'one@test.local', name: 'one' }, { email: 'two@test.local', name: 'two' }] },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/calls/L-0001`]: { ...L1 }, [`${S}/calls/L-0002`]: { ...L2 },
    [`${S}/members/BP-0001`]: member };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
/** The member's credit came from a payment paid ahead, confirmed and in the ledger (so every money check adds up). */
function aheadPaid(amount) {
  const at = ago(3);
  docs[`${S}/payments/P-0100`] = { no: 'P-0100', bp: 'BP-0001', amount, status: 'confirmed', paidOn: at.toISOString().slice(0, 10), items: ['ADV1'], applied: { paid: [], credit: amount, roundup: 0, parts: { ahead: amount } }, seenOnStatement: { at }, receivedAt: at, decidedAt: at };
  docs[`${S}/ledger/pay-P-0100`] = { id: 'pay-P-0100', dir: 'in', kind: 'payment', amount, parts: { ahead: amount }, ref: 'P-0100', day: at.toISOString().slice(0, 10) };
  docs[`${S}/members/BP-0001`].creditLog = [{ amount, reason: `Paid R${amount} in advance (P-0100)`, ref: 'P-0100', by: 'Admin two', at }];
}

/* ---------- B: money paid ahead pays what is kept owing, oldest first ---------- */

test('B: credit pays what is kept owing first, oldest first, takes it off arrears, and the hold ends (credit, now)', () => {
  const m = owing(100);
  assert.deepStrictEqual(keptOwing(m).map((c) => [c.id, c.amount]), [['L-0001', 75]]);
  const paid = payOpenFromCredit(m, [L2], society);
  assert.deepStrictEqual([paid, m.calls, m.credit, m.arrears, m.onHold], [['L-0001'], { 'L-0001': 'credit' }, 25, undefined, undefined], 'R25 does not cover L-0002: it stays owed');
  assert.deepStrictEqual([m.creditLog.at(-1).amount, m.creditLog.at(-1).reason], [-75, 'Used for L-0001']);
  const h = m.holds.at(-1);
  assert.deepStrictEqual([h.callId, h.endedBy, h.until.getTime() > Date.now() - 6e4], ['L-0001', 'credit', true], 'the 72 hours count from now: never back-dated');
  // Enough for both: the older one first, then the open one.
  const m2 = owing(150);
  assert.deepStrictEqual([payOpenFromCredit(m2, [L2], society), m2.credit], [['L-0001', 'L-0002'], 0]);
  // Two kept owing, oldest first; not enough for both: only the oldest.
  const m3 = owing(80, { arrears: { 'L-0009': { amount: 75, openedAt: ago(10) }, ...structuredClone(kept) } });
  assert.deepStrictEqual([payOpenFromCredit(m3, [], society), Object.keys(m3.arrears), !!m3.onHold], [['L-0001'], ['L-0009'], true], 'still owes L-0009: the hold stays');
  // A part payment towards it counts (rules.creditNeed): R70 is enough after R5.
  const m4 = owing(70, { part: { 'L-0001': 5 } });
  assert.deepStrictEqual([payOpenFromCredit(m4, [], society), m4.credit, m4.part, m4.partBeforeCredit], [['L-0001'], 0, undefined, { 'L-0001': 5 }]);
  // Never while the joining fee is unpaid (when it is in use), never for a member who left.
  assert.deepStrictEqual(payOpenFromCredit(owing(100, { regFee: {} }), [], { levy: 75, regFee: 65 }), []);
  assert.deepStrictEqual(payOpenFromCredit(owing(100, { status: 'left' }), [], society), []);
});

test('B: the review\'s case: a hold for the open contribution, already paid, ended only once the kept-owing one is paid too', () => {
  const m = owing(100, { calls: { 'L-0002': 'paid' }, onHold: { since: L1.due, callId: 'L-0002', fromDue: true } });
  assert.strictEqual(rules.holdPaid(m), false, 'before: kept owing L-0001, so the hold stays');
  assert.deepStrictEqual(payOpenFromCredit(m, [L2], society), ['L-0001']);
  assert.deepStrictEqual([m.onHold, m.holds.at(-1).endedBy, m.credit], [undefined, 'credit', 25]);
});

test('B: while a payment is confirmed, credit paying what is kept owing ends the hold when that payment reached the app, as today for open ones', () => {
  const m = owing(75), at = ago(2);
  assert.deepStrictEqual(payOpenFromCredit(m, [], society, { why: 'payment', at, ref: 'P-0200' }), ['L-0001']);
  assert.deepStrictEqual([m.holds.at(-1).endedBy, m.holds.at(-1).until.getTime(), m.holds.at(-1).ref], ['payment', at.getTime(), 'P-0200']);
});

test('B: what the member sees: credit less than what is kept owing counts towards it (rules.creditTowards)', () => {
  const owed = rules.owedItems(society, owing(70), [L2], []);
  assert.deepStrictEqual(owed.map((o) => [o.no, o.amount, o.credit || 0]), [['L-0001', 5, 70], ['L-0002', 75, 0]]);
});

test('B: a new contribution opening (applyCredit): credit pays what is kept owing first; the money checks still add up', async () => {
  world(owing(100));
  aheadPaid(100);
  assert.strictEqual(await applyCredit('demo', 'L-0002', 75, society, L2), 1);
  const m = docs[`${S}/members/BP-0001`];
  assert.deepStrictEqual([m.calls, m.credit, m.arrears, m.onHold, m.holds.at(-1).endedBy], [{ 'L-0001': 'credit' }, 25, undefined, undefined, 'credit']);
  const failed = (await nightCheck()).checks.filter((c) => c.status !== 'ok').map((c) => `${c.id}: ${c.items.join('; ')}`);
  assert.deepStrictEqual(failed, []);
  // Credit enough for the new one only after the kept-owing one: the new one waits (oldest first).
  world(owing(75)); aheadPaid(75);
  await applyCredit('demo', 'L-0002', 75, society, L2);
  assert.deepStrictEqual([docs[`${S}/members/BP-0001`].calls, docs[`${S}/members/BP-0001`].credit], [{ 'L-0001': 'credit' }, 0]);
});

test('B: a confirmed payment of the rest: the credit finishes what is kept owing and the hold ends when the payment reached the app', async () => {
  world(owing(70));
  aheadPaid(70);
  const got = ago(1);
  docs[`${S}/payments/P-0200`] = { no: 'P-0200', bp: 'BP-0001', amount: 5, status: 'to-check', items: ['L-0001'], paidOn: got.toISOString().slice(0, 10), receivedAt: got, recordedByEmail: 'three@test.local' };
  await adminDecidePayment(admin({ no: 'P-0200', decision: 'confirmed' }, 'two@test.local'));
  const m = docs[`${S}/members/BP-0001`];
  assert.deepStrictEqual([m.calls['L-0001'], m.credit, m.arrears, m.onHold], ['credit', 0, undefined, undefined]);
  assert.deepStrictEqual([m.holds.at(-1).endedBy, m.holds.at(-1).until.getTime(), m.holds.at(-1).ref], ['payment', got.getTime(), 'P-0200']);
});

test('B: restoring a payment (restore.applyMoney) uses the same path: its credit pays what is kept owing', () => {
  const m = owing(0), at = new Date();
  const out = applyMoney(m, { no: 'P-0300', amount: 100 }, { calls: [L1, L2], society, at, end: { why: 'payment', at: ago(4), ref: 'P-0300' }, by: 'Admin one' });
  assert.deepStrictEqual([out.applied.paid, m.calls, m.arrears, m.onHold, m.holds.at(-1).endedBy], [['L-0001'], { 'L-0001': 'paid' }, undefined, undefined, 'payment']);
  // Money paid ahead already there, and a restored amount too small for what is kept owing: the credit finishes it.
  const m2 = owing(60);
  const out2 = applyMoney(m2, { no: 'P-0301', amount: 15 }, { calls: [L1, L2], society, at, end: { why: 'payment', at: ago(4), ref: 'P-0301' }, by: 'Admin one' });
  assert.deepStrictEqual([out2.byCredit, m2.calls, m2.credit, m2.onHold], [['L-0001'], { 'L-0001': 'credit' }, 0, undefined]);
});

/* ---------- C: never approve or finish the payment to your own family ---------- */

test('C: an approver linked to the family\'s membership cannot approve its payment, nor finish it; another approver can', async () => {
  world(owing(0, { bp: 'BP-0021' }));
  docs[`${S}/requests/C-0001`] = { no: 'C-0001', bp: 'BP-0021', callId: 'L-0001', status: 'approved', person: 'Gogo Testing',
    payout: { version: 1, part: 1, final: true, amount: 13000, paidTo: 'Sipho Test', account: 'FNB 62 0000 1111', approvals: [], preparedBy: 'Admin three', preparedByEmail: 'three@test.local', preparedAt: ago(1) } };
  docs[`${S}/admins/two@test.local`].bp = 'BP-0021';
  await assert.rejects(adminPayoutApprove(admin({ no: 'C-0001', version: 1 }, 'two@test.local')), /BP-0021 is your own membership, so you cannot confirm or approve a payment to its family/);
  assert.deepStrictEqual(docs[`${S}/requests/C-0001`].payout.approvals, [], 'not counted');
  const ok = await adminPayoutApprove(admin({ no: 'C-0001', version: 1 }, 'one@test.local'));
  assert.deepStrictEqual([ok.ok, docs[`${S}/requests/C-0001`].payout.approvals.map((a) => a.email)], [true, ['one@test.local']]);
  await assert.rejects(adminPayoutFinish(admin({ no: 'C-0001' }, 'two@test.local')), /own membership, so you cannot confirm or approve finishing the payments to its family/);
});

/* ---------- E: undoing a payment for a closed contribution that gave to help to finish ---------- */

test('E: a payment for a closed contribution that also gave to help to finish is undone by hand, as the usual undo', () => {
  const m = { bp: 'BP-0001', credit: 0, calls: { 'L-0001': 'paid' } };
  const p = { no: 'P-0400', bp: 'BP-0001', status: 'confirmed', amount: 105, items: ['L-0001'], boost: 'C-0002', applied: { paid: ['L-0001'], credit: 30, boost: 30, short: {}, parts: { contrib: 75, ahead: 30 } } };
  assert.deepStrictEqual(rules.undoClosedPlan(m, p, [L1], 75), { error: 'P-0400 gave R30 to help finish for C-0002. Undo it by hand.' });
  assert.deepStrictEqual(rules.undoPlan(m, p, [L1], 75), { error: 'P-0400 gave R30 to help finish for C-0002. Undo it by hand.' }, 'the same words as the usual undo');
  assert.ok(!rules.undoClosedPlan(m, { ...p, applied: { ...p.applied, boost: 0, credit: 0 }, amount: 75 }, [L1], 75).error, 'without a gift: as before');
});
