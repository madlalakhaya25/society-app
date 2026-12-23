// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.6: support holds and payments that wait for a check or are confirmed out of order. A hold ends when the last payment that
// cleared what was late reached the app, whatever order admins confirm in; closing a contribution never puts a member on hold whose
// payment reached the app in time; and a contribution owed again after the undo of a closed payment puts the member on hold once its
// payment is not accepted or does not cover it. Real actions on the small in-memory store; made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminCloseCall } from '../../supabase/functions/api/lib/admindoubles.js';
import { maybeApplyHolds, adminRegExtend } from '../../supabase/functions/api/lib/adminmembers.js';
import { undoClosedPayment } from '../../supabase/functions/api/lib/adminclosedundo.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), ms = (v) => rules.whenMs(v);
const as = (data, email = 'two@test.local') => ({ auth: { token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
const call = (n, d, more = {}) => ({ id: `L-000${n}`, open: true, amount: 75, person: `Test ${n}`, openedAt: ago(d), due: ago(d - 5), ...more });
const mem = (more = {}) => ({ bp: 'BP-0001', name: 'Test', surname: 'Member', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [], ...more });
const pay = (no, d, took, more = {}) => {
  const paid = Object.keys(took).filter((k) => took[k] === 75), amount = Object.values(took).reduce((a, b) => a + b, 0);
  return { no, bp: 'BP-0001', member: 'Test Member', amount, items: Object.keys(took), plan: { paid, took, credit: 0, roundup: 0 }, status: 'to-check', receivedAt: ago(d), paidOn: rules.saDay(ago(d).getTime()), ...more };
};
let docs;
function world(member, calls, pays = []) {
  docs = { [S]: { levy: 75, payout: 15000, adminCount: 3 }, [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/members/BP-0001`]: member, ...Object.fromEntries(calls.map((c) => [`${S}/calls/${c.id}`, c])), ...Object.fromEntries(pays.map((p) => [`${S}/payments/${p.no}`, p])) };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {} };
}
const me = () => docs[`${S}/members/BP-0001`];
const decide = (no, decision = 'confirmed') => adminDecidePayment(as({ no, decision }));
const logged = (action) => Object.entries(docs).filter(([k, v]) => k.startsWith(`${S}/log/`) && v.action === action).map(([, v]) => v.details);

/* ---------- the end of a hold ---------- */

test('two late contributions, confirmed in either order: support is counted from the payment that arrived last', async () => {
  const calls = [call(1, 25), call(2, 20)], held = { since: ago(20), callId: 'L-0001', fromDue: true };
  for (const order of [['P-0001', 'P-0002'], ['P-0002', 'P-0001']]) {
    world(mem({ onHold: held }), calls, [pay('P-0001', 10, { 'L-0001': 75 }), pay('P-0002', 5, { 'L-0002': 75 }, { amount: 75 })]);
    docs[`${S}/doubleChecks/${rules.pairKey('P-0001', 'P-0002')}`] = { decision: 'both-real' };
    for (const no of order) await decide(no);
    assert.strictEqual(me().onHold, undefined, order.join());
    assert.strictEqual(Math.max(...me().holds.filter((h) => !h.void).map((h) => ms(h.until))), ago(5).getTime(), order.join());
  }
});

test('one contribution paid in two parts, the later part confirmed first', async () => {
  world(mem({ onHold: { since: ago(20), callId: 'L-0001', fromDue: true } }), [call(1, 25)], [pay('P-0001', 10, { 'L-0001': 40 }), pay('P-0002', 5, { 'L-0001': 35 })]);
  await decide('P-0002'); await decide('P-0001');
  assert.deepStrictEqual(me().holds.map((h) => [h.callId, ms(h.until), h.ref]), [['L-0001', ago(5).getTime(), 'P-0002']]);
});

test('a payment for something that was not late, or from before the hold, does not move the end', async () => {
  const calls = [call(1, 25), call(2, 3)], held = { since: ago(20), callId: 'L-0001', fromDue: true };
  world(mem({ onHold: held, calls: { 'L-0002': 'paid' } }), calls, [pay('P-0001', 10, { 'L-0001': 75 }),
    pay('P-0002', 2, { 'L-0002': 75 }, { status: 'confirmed', applied: { paid: ['L-0002'], credit: 0 } })]);
  docs[`${S}/doubleChecks/${rules.pairKey('P-0001', 'P-0002')}`] = { decision: 'both-real' };
  await decide('P-0001');
  assert.deepStrictEqual(me().holds.map((h) => ms(h.until)), [ago(10).getTime()]);
});

/* ---------- closing while a payment waits ---------- */

test('closing: a member whose payment reached the app in time is kept owing without a hold; confirmed, all is paid', async () => {
  world(mem(), [call(1, 8)], [pay('P-0001', 4, { 'L-0001': 75 })]);
  await adminCloseCall(as({ callId: 'L-0001', others: 'keep' }));
  assert.deepStrictEqual([me().onHold, Object.keys(me().arrears)], [undefined, ['L-0001']]);
  await maybeApplyHolds('demo', NOW, 0);
  assert.strictEqual(me().onHold, undefined, 'nor by the hold check while it waits');
  await decide('P-0001');
  assert.deepStrictEqual([me().calls['L-0001'], me().arrears, me().onHold, me().holds], ['paid', undefined, undefined, undefined]);
});

test('closing: if that payment is then not accepted, the hold starts from the due time, also long after closing', async () => {
  world(mem(), [call(1, 8)], [pay('P-0001', 4, { 'L-0001': 75 })]);
  await adminCloseCall(as({ callId: 'L-0001', others: 'keep' }));
  docs[`${S}/calls/L-0001`].closedAt = ago(-30); // the hold check no longer looks at it: the decision itself does
  await decide('P-0001', 'rejected');
  assert.deepStrictEqual([me().onHold.callId, ms(me().onHold.since)], ['L-0001', ago(3).getTime()]);
  assert.strictEqual(logged('Support on hold').length, 1);
});

test('closing: a payment that came late, or pays only a part, does not stop the hold', async () => {
  for (const p of [pay('P-0001', 1, { 'L-0001': 75 }), pay('P-0001', 4, { 'L-0001': 40 })]) {
    world(mem(), [call(1, 8)], [p]);
    await adminCloseCall(as({ callId: 'L-0001', others: 'keep' }));
    assert.strictEqual(ms(me().onHold.since), ago(3).getTime());
  }
});

test('kept owing inside extra time: a payment sent before it ended is in time', async () => {
  const arrears = { 'L-0001': { amount: 75, person: 'Test 1', openedAt: ago(9), due: ago(4), closedAt: ago(3), extraUntil: ago(1) } };
  world(mem({ arrears }), [call(1, 9, { open: false, closedAt: ago(3) })], [pay('P-0001', 2, { 'L-0001': 75 })]);
  await maybeApplyHolds('demo', NOW, 0);
  assert.strictEqual(me().onHold, undefined);
  delete docs[`${S}/payments/P-0001`];
  await maybeApplyHolds('demo', NOW, 0);
  assert.strictEqual(ms(me().onHold.since), ago(1).getTime(), 'without it, as before');
});

test('closing: a member whose money paid ahead waits for a check cannot be removed for it', async () => {
  world(mem(), [call(1, 8)], [pay('P-0001', 9, {}, { amount: 75, items: ['ADV1'], plan: { paid: [], took: {}, credit: 75 } })]);
  await assert.rejects(adminCloseCall(as({ callId: 'L-0001', others: 'remove', reason: 'Did not pay' })), /BP-0001 has a payment for L-0001 waiting for a check/);
});

/* ---------- a closed payment undone ---------- */

const closedPaid = () => {
  const p = pay('P-0001', 38, { 'L-0001': 75 }, { status: 'confirmed', decidedAt: ago(37), applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 }, partBefore: {} } });
  world(mem({ calls: { 'L-0001': 'paid' } }), [call(1, 40, { open: false, closedAt: ago(33) })], [p]);
};
const undo = () => undoClosedPayment('demo', { name: 'Admin one', email: 'one@test.local' }, docs[S], { no: 'P-0001', reason: 'Wrong amount on the slip', reopen: true });

test('undo of a closed payment, then not accepted: on hold from then, not back-dated', async () => {
  closedPaid();
  await undo();
  assert.strictEqual(me().onHold, undefined, 'while it waits for a check again');
  const before = Date.now();
  await decide('P-0001', 'rejected');
  assert.strictEqual(me().onHold.callId, 'L-0001');
  assert.ok(ms(me().onHold.since) >= before);
  assert.match(logged('Support on hold')[0], /^BP-0001: L-0001 is owed again and not paid \(P-0001 not accepted\)$/);
});

test('undo of a closed payment, then the amount is corrected down: on hold; confirmed in full: not', async () => {
  closedPaid(); await undo();
  Object.assign(docs[`${S}/payments/P-0001`], { amount: 30, plan: { paid: [], took: { 'L-0001': 30 }, credit: 0 } });
  await decide('P-0001');
  assert.deepStrictEqual([me().onHold.callId, me().part], ['L-0001', { 'L-0001': 30 }]);
  closedPaid(); await undo(); await decide('P-0001');
  assert.deepStrictEqual([me().onHold, me().arrears, me().calls['L-0001']], [undefined, undefined, 'paid']);
});

test('undo, not accepted, but another waiting payment covers it: no hold until that one is decided', async () => {
  closedPaid(); await undo();
  docs[`${S}/payments/P-0002`] = pay('P-0002', 1, { 'L-0001': 75 });
  await decide('P-0001', 'rejected');
  assert.strictEqual(me().onHold, undefined);
  await decide('P-0002', 'rejected');
  assert.strictEqual(me().onHold.callId, 'L-0001');
});

test('a member who already owed a closed contribution without a hold is not changed by someone deciding a payment', async () => {
  world(mem({ arrears: { 'L-0001': { amount: 75, person: 'Test 1', openedAt: ago(40), due: ago(35), closedAt: ago(33) } } }), [call(1, 40, { open: false, closedAt: ago(33) })], [pay('P-0001', 1, { 'L-0001': 30 })]);
  await decide('P-0001', 'rejected');
  assert.strictEqual(me().onHold, undefined);
});

/* ---------- Extend the deadline (joining fee) ---------- */

test('Extend the deadline: a member already late gets the days from today; one not late yet gets them on top; paid ones nothing', async () => {
  world(mem({ regFee: { status: 'unpaid', due: ago(60) } }), []);
  docs[S].regFee = 65;
  docs[`${S}/members/BP-0002`] = mem({ bp: 'BP-0002', regFee: { status: 'unpaid', due: ago(-3) } });
  docs[`${S}/members/BP-0003`] = mem({ bp: 'BP-0003', regFee: { status: 'paid', due: ago(60) } });
  const r = await adminRegExtend(as({ days: 7 }));
  const left = (bp) => (ms(docs[`${S}/members/${bp}`].regFee.due) - NOW) / DAY;
  assert.strictEqual(r.n, 2);
  assert.ok(Math.abs(left('BP-0001') - 7) < 0.01, String(left('BP-0001')));
  assert.ok(Math.abs(left('BP-0002') - 10) < 0.01);
  assert.strictEqual(ms(docs[`${S}/members/BP-0003`].regFee.due), ago(60).getTime());
  assert.ok(docs[`${S}/stats/roster`].list.find((e) => e.bp === 'BP-0001').fd > NOW, 'and not paused on the lists');
});
