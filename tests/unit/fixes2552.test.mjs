// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.2, small fixes: a hold never ends while another open contribution is late (G), Finish counts again inside its own save (H), a
// hold after a late joining fee is never back-dated (J), a certificate number with and without its letter is the same one (N).
// With the small in-memory store (memdb.mjs). All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { adminUpdateRequest, applyCredit, sameCertNos } from '../../supabase/functions/api/lib/admincalls.js';
import { restorePlan } from '../../supabase/functions/api/lib/restore.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';
import { adminCloseCall } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminPayoutFinish } from '../../supabase/functions/api/lib/payout.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const society = { levy: 75 };
const admin = (data, email = 'two@test.local') => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
// L-0001 was due 10 days ago and L-0002 4 days ago; both are still open. L-0003 is open and not due yet.
const L1 = { id: 'L-0001', open: true, amount: 75, person: 'Gogo Testing', openedAt: ago(15), due: ago(10) };
const L2 = { id: 'L-0002', open: true, amount: 75, person: 'Made Up', openedAt: ago(9), due: ago(4) };
const L3 = { id: 'L-0003', open: true, amount: 75, person: 'Not Real', openedAt: ago(1), due: ago(-4) };
/** A member who owes all three, on hold for the oldest since it was due. */
const late = (more = {}) => ({ bp: 'BP-0001', name: 'Test', surname: 'Member', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [],
  onHold: { since: L1.due, callId: 'L-0001', fromDue: true }, ...more });
const sent = (no, items, days, more = {}) => ({ no, bp: 'BP-0001', member: 'Test Member', amount: 75 * items.length, items, status: 'to-check', receivedAt: ago(days), paidOn: ago(days).toISOString().slice(0, 10), ...more });

let docs;
function world(member, more = {}) {
  docs = { [S]: { levy: 75, payout: 15000, adminCount: 3 },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two'),
    ...Object.fromEntries([L1, L2, L3].map((c) => [`${S}/calls/${c.id}`, { ...c }])),
    [`${S}/members/BP-0001`]: member, ...more };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
const me = () => docs[`${S}/members/BP-0001`];
const held = (m) => m.onHold && [m.onHold.callId, rules.whenMs(m.onHold.since), !!m.onHold.fromDue];

/* ---------- G: a hold never ends while another open contribution is late ---------- */

test('G: confirming the payment for the older contribution keeps support on hold while a newer one is late', async () => {
  world(late(), { [`${S}/payments/P-0001`]: sent('P-0001', ['L-0001'], 1) });
  await adminDecidePayment(admin({ no: 'P-0001', decision: 'confirmed' }));
  assert.strictEqual(me().calls['L-0001'], 'paid');
  assert.deepStrictEqual(held(me()), ['L-0002', L2.due.getTime(), true], 'on hold for L-0002, from its own due time, as the hold check would do later');
  const h = me().holds.at(-1);
  assert.deepStrictEqual([me().holds.length, h.callId, h.endedBy, h.ref, rules.whenMs(h.until)], [1, 'L-0001', 'payment', 'P-0001', ago(1).getTime()], 'the first hold is kept as before');
  // Both paid: the hold ends, and nothing puts it back (L-0003 is not due yet).
  world(late(), { [`${S}/payments/P-0002`]: sent('P-0002', ['L-0001', 'L-0002'], 1) });
  await adminDecidePayment(admin({ no: 'P-0002', decision: 'confirmed' }));
  assert.deepStrictEqual([me().onHold, me().holds.length], [undefined, 1]);
});

test('G: not for a contribution the member still has time for, joined too late for, or sent the money for in time', async () => {
  const free = async (member, more = {}) => {
    world(member, { [`${S}/payments/P-0001`]: sent('P-0001', ['L-0001'], 1), ...more });
    await adminDecidePayment(admin({ no: 'P-0001', decision: 'confirmed' }));
    return me().onHold;
  };
  assert.strictEqual(await free(late({ extra: { 'L-0002': { until: ago(-1), days: 3 } } })), undefined, 'extra time still running');
  assert.strictEqual(await free(late({ joinedAt: ago(3) })), undefined, 'joined after L-0002 was due');
  assert.strictEqual(await free(late(), { [`${S}/payments/P-0003`]: sent('P-0003', ['L-0002'], 5, { amount: 80 }) }), undefined, 'P-0003 reached the app in time and waits for a check');
  assert.ok(await free(late(), { [`${S}/payments/P-0003`]: sent('P-0003', ['L-0002'], 2, { amount: 80 }) }), 'P-0003 came after the due time');
  assert.ok(await free(late({ extra: { 'L-0002': { until: ago(2), days: 2 } } })), 'the extra time is over');
});

test('G: credit, and a restored payment, that pay only the older contribution keep the hold too', async () => {
  world(late({ credit: 80 }));
  assert.strictEqual(await applyCredit('demo', 'L-0001', 75, society, L1), 1);
  assert.deepStrictEqual([me().calls, held(me())], [{ 'L-0001': 'credit' }, ['L-0002', L2.due.getTime(), true]]);
  const m = late(), b = { ...sent('P-0009', ['L-0001'], 1), status: 'rejected' };
  const plan = restorePlan(m, b, { calls: [L1, L2, L3], society, at: new Date(NOW), payments: [b] });
  assert.deepStrictEqual([m.calls, held(m)], [{ 'L-0001': 'paid' }, ['L-0002', L2.due.getTime(), true]]);
  assert.deepStrictEqual(plan.holds.map((h) => [h.callId, h.how, h.current]), [['L-0001', 'ends', true], ['L-0002', 'stays', true]], 'both admins see that support stays on hold');
});

/* ---------- H: Finish counts again inside its own save ---------- */

/** C-0001, collection ended, everything collected so far (one member's R600) paid as part 1, and Admin one asked to finish. */
function finishWorld() {
  world(late({ onHold: undefined, calls: { 'L-0009': 'paid' } }), {
    [`${S}/calls/L-0009`]: { id: 'L-0009', open: false, amount: 600, person: 'Gogo Testing', openedAt: ago(20), due: ago(15), closedAt: ago(8), requestNo: 'C-0001' },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Second', surname: 'Payer', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {} },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', status: 'approved', callId: 'L-0009', paidSoFar: 600, parts: [{ n: 1, amount: 600, bankRef: 'REF1', proof: { file: 'made-up.pdf' } }],
      finishAsk: { by: 'Admin one', byEmail: 'one@test.local', at: ago(0.1) } },
  });
  return docs[`${S}/requests/C-0001`];
}
/** Something another admin saves after the first reads of an action and before its own save. */
function justBefore(change) {
  const run = env.db.runTransaction;
  env.db.runTransaction = (fn) => { env.db.runTransaction = run; change(); return run(fn); };
}

test('H: a payment confirmed while Finish is being confirmed: it is not finished, because there is money to pay again', async () => {
  finishWorld();
  justBefore(() => { docs[`${S}/members/BP-0002`].calls = { 'L-0009': 'paid' }; });
  await assert.rejects(adminPayoutFinish(admin({ no: 'C-0001' })), /still money to pay to this family/);
  const r = docs[`${S}/requests/C-0001`];
  assert.deepStrictEqual([r.status, !!r.finishAsk, r.paidAmount], ['approved', true, undefined], 'nothing is saved');
  // A payment filled in meanwhile stops it too.
  finishWorld();
  justBefore(() => { docs[`${S}/requests/C-0001`].payout = { amount: 100, part: 2, version: 1 }; });
  await assert.rejects(adminPayoutFinish(admin({ no: 'C-0001' })), /A payment is still waiting/);
  // Nothing changed: finished as before.
  finishWorld();
  await adminPayoutFinish(admin({ no: 'C-0001' }));
  const ok = docs[`${S}/requests/C-0001`];
  assert.deepStrictEqual([ok.status, ok.paidAmount, ok.collected, ok.contributors, docs[`${S}/calls/L-0009`].collected], ['paid', 600, 600, 1, 600]);
});

/* ---------- J: a hold after a late joining fee is never back-dated ---------- */

test('J: the joining fee paid after a contribution was due: the hold starts when it is put on, not at that due time', async () => {
  const fee = { levy: 75, regFee: 65 };
  const paidLate = (more = {}) => late({ onHold: undefined, regFee: { status: 'paid', paymentNo: 'P-0001', paidAt: ago(1) }, ...more });
  // The hold check: L-0001 was due 10 days ago, but they owed nothing until the fee was paid yesterday.
  world(paidLate());
  Object.assign(docs[S], fee);
  assert.strictEqual(await maybeApplyHolds('demo', NOW), 1);
  assert.deepStrictEqual(held(me()), ['L-0001', NOW, false], 'from now, and not marked as from the due time');
  const day = (d) => new Date(NOW - d * DAY + 2 * 36e5).toISOString().slice(0, 10);
  assert.deepStrictEqual([rules.holdStops(me(), day(5), NOW).length, rules.holdStops(me(), day(0), NOW).length], [0, 1], 'a death 5 days ago is not stopped by this hold; one today is');
  // Closing the contribution puts the hold on the same way.
  world(paidLate());
  Object.assign(docs[S], fee);
  await adminCloseCall(admin({ callId: 'L-0001', others: 'keep' }));
  assert.ok(me().arrears['L-0001'] && rules.whenMs(me().onHold.since) >= NOW && !me().onHold.fromDue, 'closing: from now');
  // Paid before it was due, or no joining fee in use: from the due time, as since 2.30.0.
  const start = (m, s) => { const h = rules.holdStart(m, L1, NOW, s); return [rules.whenMs(h.since), !!h.fromDue]; };
  assert.deepStrictEqual(start(paidLate({ regFee: { status: 'paid', paidAt: ago(12) } }), fee), [L1.due.getTime(), true]);
  assert.deepStrictEqual(start(paidLate({ regFee: { status: 'paid' } }), fee), [L1.due.getTime(), true], 'no time kept (an old record): as before');
  assert.deepStrictEqual(start(paidLate(), { levy: 75 }), [L1.due.getTime(), true], 'no joining fee: they owed it all along');
  // The fee was paid between two due times: the second one is still from its own due time.
  const h2 = rules.holdStart(paidLate({ regFee: { status: 'paid', paidAt: ago(6) } }), L2, NOW, fee);
  assert.deepStrictEqual([rules.whenMs(h2.since), h2.fromDue], [L2.due.getTime(), true]);
});

/* ---------- N: a certificate number with and without its letter is the same one ---------- */

test('N: the numbers that count as the same certificate: with and without the leading letter, never another letter or digits', () => {
  const same = (a, b) => sameCertNos(a).includes(b);
  assert.ok(same('B1234567', 'B1234567') && same('B1234567', '1234567') && same('1234567', 'B1234567') && same('1234567', 'Z1234567') && same('1234567', '1234567'));
  assert.deepStrictEqual(['C1234567', '1234568', '234567', '01234567', 'BB1234567'].filter((x) => same('B1234567', x)), []);
  // Anything that is not one letter and then digits is only itself; every list is only this number, never a shorter one.
  assert.deepStrictEqual([sameCertNos('AB123456'), sameCertNos('B1234'), sameCertNos('12A4567')], [['AB123456'], ['B1234'], ['12A4567']]);
  assert.deepStrictEqual([sameCertNos('B1234567'), sameCertNos('1234567').length], [['B1234567', '1234567'], 27]);
});

test('N: approving a death whose certificate number is on another request, typed without its letter: the same stop as before', async () => {
  const fam = (id, name) => ({ id, name, role: 'dependant', relationship: 'Parent', addedAt: ago(150) });
  const setup = (typed, other) => {
    world(late({ onHold: undefined, calls: { 'L-0001': 'paid', 'L-0002': 'paid' }, family: [fam('p1', 'Gogo Testing')] }), {
      [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0009', person: 'Gogo Testing', certNo: 'B7654321', status: 'approved', ...other },
      [`${S}/requests/C-0002`]: { no: 'C-0002', bp: 'BP-0001', person: 'Gogo Testing', personId: 'p1', relationship: 'Parent', dateOfDeath: ago(1).toISOString().slice(0, 10), status: 'pending', phoned: true, receivedAt: ago(0.5) },
    });
    return adminUpdateRequest(admin({ no: 'C-0002', status: 'approved', phoned: true, idNumber: '8001015000086', certSurname: 'Testing', certNames: 'Gogo', certNo: typed, reason: 'Checked with the family', sameChecked: true }));
  };
  for (const [typed, stored] of [['7654321', 'B7654321'], ['B 765 4321', '7654321'], ['B7654321', 'B7654321']]) {
    await assert.rejects(setup(typed, { certNo: stored }), /certificate number was already used on C-0001 \(BP-0009\)/, `${typed} and ${stored}`);
    assert.strictEqual(docs[`${S}/requests/C-0002`].status, 'pending');
    assert.strictEqual(docs[`${S}/requests/C-0001`].certNo, stored, 'the stored number is left as it is');
  }
  for (const [typed, other] of [['C7654321', {}], ['7654322', {}], ['7654321', { status: 'rejected' }]]) assert.ok(!/certificate number was already used/.test(await setup(typed, other).then(() => '', (e) => e.message)), typed);
});
