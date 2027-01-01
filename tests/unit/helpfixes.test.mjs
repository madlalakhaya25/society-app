// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Help to finish, the fixes before the first two families: the thank-you's words, one gift for each of two families, a corrected
// amount, help being checked, why it cannot start, taking back a payment nobody approved, and finishing while it is open.
// With the small in-memory store (memdb.mjs). All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { adminBoost, memberBoost, settleBoost } from '../../supabase/functions/api/lib/boost.js';
import { submitPayment } from '../../supabase/functions/api/lib/member.js';
import { adminDecidePayment, adminFixAmount } from '../../supabase/functions/api/lib/adminpay.js';
import * as payout_ from '../../supabase/functions/api/lib/payout.js';
import { adminPayoutPrepare, adminPayoutFinish } from '../../supabase/functions/api/lib/payout.js';

const adminPayoutWithdraw = (r) => payout_.adminPayoutWithdraw(r);
const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), limit = 15000;
const today = () => new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
const bpOf = (n) => `BP-${String(n).padStart(4, '0')}`;
let docs;
const admin = (data, email = 'one@test.local') => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const two = (data) => admin(data, 'two@test.local');
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
const me = (bp, data) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp } }, data });
const member = (bp) => docs[`${S}/members/${bp}`], request = (no = 'C-0001') => docs[`${S}/requests/${no}`], boost = (no = 'C-0001') => docs[`${S}/boosts/${no}`], pay = (no) => docs[`${S}/payments/${no}`];
const logs = (action) => Object.values(docs).filter((x) => x.action === action).map((x) => x.details);

/** 20 members; two deaths (C-0001 and C-0002), each ended 10 days ago with R13,500 collected (18 of 20 paid R750). Help is on. */
function setup() {
  docs = { [S]: { levy: 75, payout: limit, adminCount: 2, boost: { on: true }, payoutApprovers: [{ email: 'one@test.local', name: 'one' }, { email: 'two@test.local', name: 'two' }] },
    [`${S}/private/boost`]: { on: true, vote: 'made up' },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two') };
  for (const [i, person] of [[1, 'Gogo Testing'], [2, 'Made Up']]) {
    docs[`${S}/calls/L-000${i}`] = { id: `L-000${i}`, open: false, amount: 750, person, requestNo: `C-000${i}`, openedAt: ago(20), closedAt: ago(10), due: ago(15) };
    docs[`${S}/requests/C-000${i}`] = { no: `C-000${i}`, bp: `BP-002${i}`, callId: `L-000${i}`, status: 'approved', person, claimant: 'Sipho Test' };
  }
  for (let n = 1; n <= 22; n++) {
    docs[`${S}/members/${bpOf(n)}`] = { bp: bpOf(n), name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, family: [], credit: 0, creditLog: [],
      calls: n <= 18 ? { 'L-0001': 'paid', 'L-0002': 'paid' } : {}, popia: { version: '1', acceptedAt: ago(30) } };
  }
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
const start = (no) => adminBoost(two({ op: 'start', no }));
let slips = 0;
const slip = () => ({ type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`made-up slip ${slips += 1}`)]).toString('base64'), name: 's.png' });
const send = (bp, amount, more = {}) => submitPayment(me(bp, { rid: `rid-made-up-help-${String(slips).padStart(4, '0')}`, amount, paidOn: today(), method: 'EFT', file: slip(), ...more }));
const said = (r) => decodeURIComponent(r.thanks.wa.split('?text=')[1]);
const see = async (bp) => memberBoost(me(bp, { op: 'see' }));

/* ---------- PAYOUT-1: the thank-you ---------- */

test('the thank-you says help went to the family, never that it is the member\'s credit', async () => {
  setup(); await start('C-0001');
  const { payNo } = await send('BP-0001', 30, { boost: 'C-0001' });
  const t = said(await adminDecidePayment(two({ no: payNo, decision: 'confirmed' })));
  assert.match(t, /R30 went to help finish for the family\./);
  assert.doesNotMatch(t, /credit/);
  // With money paid ahead beside it: only that part is the member's credit.
  const b = await send('BP-0002', 105, { boost: 'C-0001' });
  const t2 = said(await adminDecidePayment(two({ no: b.payNo, decision: 'confirmed' })));
  assert.match(t2, /R75 is kept as credit for your next contributions\. R30 went to help finish for the family\./);
});

/* ---------- PAYOUT-2: one gift for each of two families ---------- */

test('one gift to each of two families is not the same money twice; a real double still stops', async () => {
  setup(); await start('C-0001'); boost().each = 15; await start('C-0002'); boost('C-0002').each = 15;
  const a = await send('BP-0001', 15, { boost: 'C-0001' }), b = await send('BP-0001', 15, { boost: 'C-0002' });
  assert.deepStrictEqual([a.held, b.held, pay(b.payNo).doubles], [undefined, undefined, []]);
  for (const x of [a, b]) await adminDecidePayment(two({ no: x.payNo, decision: 'confirmed' }));
  assert.deepStrictEqual([boost().given, boost('C-0002').given, member('BP-0001').credit], [15, 15, 0]);
  // The rules themselves: only two payments that are nothing but help, for different families.
  const P = (no, more) => ({ no, bp: 'BP-0001', amount: 15, status: 'to-check', items: [], plan: { boost: 15 }, boost: 'C-0001', paidOn: '2026-12-20', receivedAt: ago(no === 'P-1' ? 0.2 : 0.1), ...more });
  const stops = (p, q, more = {}) => rules.doubleStops(p, { mine: [q], ...more }).map((x) => x.kinds.join());
  assert.deepStrictEqual(stops(P('P-2', { boost: 'C-0002' }), P('P-1')), []);
  assert.deepStrictEqual(stops(P('P-2', { boost: 'C-0002', status: 'confirmed', applied: { credit: 15, boost: 15 } }), P('P-1')), []);
  assert.deepStrictEqual(stops(P('P-2'), P('P-1')), ['double'], 'the same family twice');
  assert.deepStrictEqual(stops(P('P-2', { boost: 'C-0002' }), P('P-1', { boost: undefined, plan: { credit: 15 }, items: ['ADV1'] })), ['double'], 'the first is not help');
  assert.deepStrictEqual(stops(P('P-2', { boost: 'C-0002', amount: 90, items: ['L-0003'] }), P('P-1', { amount: 90, items: ['L-0003'] })), ['double'], 'they also pay a contribution');
  const f = { fileHash: 'aa' };
  assert.deepStrictEqual(stops(P('P-2', { boost: 'C-0002', ...f }), P('P-1', f), { sameFile: [P('P-1', f)] }), ['file'], 'the same slip still stops');
  assert.deepStrictEqual(stops(P('P-2', { boost: 'C-0002', doubles: [{ no: 'P-1', slip: true }] }), P('P-1'), { linked: [P('P-1')] }), ['slip']);
});

/* ---------- PAYOUT-4: a corrected amount ---------- */

test('a corrected amount keeps the help that still fits; otherwise the check note says plainly that it is not given', async () => {
  setup(); await start('C-0001');
  docs[`${S}/calls/L-0003`] = { id: 'L-0003', open: true, amount: 75, person: 'Not Real', openedAt: ago(1), due: ago(-4) };
  const { payNo } = await send('BP-0001', 150, { boost: 'C-0001' });
  const r = await adminFixAmount(admin({ no: payNo, amount: 105 }));
  assert.deepStrictEqual([r.items, pay(payNo).helps, pay(payNo).plan.helps, pay(payNo).plan.credit, r.due], [['L-0003'], ['C-0001'], { 'C-0001': 30 }, 0, 75]);
  assert.match(pay(payNo).checks, /R30 of this is to help finish for C-0001 \(the member's choice\)/);
  assert.doesNotMatch(pay(payNo).checks, /becomes credit/, 'the help is not called credit');
  await adminDecidePayment(two({ no: payNo, decision: 'confirmed' }));
  assert.deepStrictEqual([boost().given, member('BP-0001').calls['L-0003'], member('BP-0001').credit], [30, 'paid', 0]);
  // R90: R75 is owed, so R30 no longer fits.
  const b = (await send('BP-0002', 150, { boost: 'C-0001' })).payNo;
  await adminFixAmount(admin({ no: b, amount: 90 }));
  assert.deepStrictEqual([pay(b).helps, pay(b).plan.helps], [null, undefined]);
  assert.match(pay(b).checks, /The R30 to help finish for C-0001 no longer fits R90, so it is not given/);
  assert.doesNotMatch(pay(b).checks, /the member's choice/);
  await adminDecidePayment(two({ no: b, decision: 'confirmed' }));
  assert.deepStrictEqual([boost().given, member('BP-0002').credit], [30, 15]);
  // Only help, and nothing owed: corrected from R300 to R30.
  delete docs[`${S}/calls/L-0003`];
  const c = (await send('BP-0003', 300, { boost: 'C-0001' })).payNo;
  await adminFixAmount(admin({ no: c, amount: 30 }));
  assert.deepStrictEqual([pay(c).items, pay(c).helps, pay(c).plan.helps], [[], ['C-0001'], { 'C-0001': 30 }]);
});

/* ---------- PAYOUT-9: help being checked ---------- */

test('help that is being checked is shown so, not asked again and not taken twice', async () => {
  setup(); await start('C-0001');
  Object.assign(member('BP-0001'), { credit: 75, creditLog: [{ amount: 75, reason: 'Made up', at: ago(3) }] });
  assert.strictEqual((await see('BP-0001')).asks.length, 1);
  const { payNo } = await send('BP-0001', 30, { boost: 'C-0001' });
  const s = await see('BP-0001');
  assert.deepStrictEqual([s.asks, s.checking, s.mine], [[], [{ no: 'C-0001', person: 'Gogo T.', amount: 30 }], []]);
  await assert.rejects(memberBoost(me('BP-0001', { op: 'give', no: 'C-0001' })), /Your help for this family is being checked\. Thank you\./);
  assert.deepStrictEqual([member('BP-0001').credit, boost().given], [75, 0]);
  // Sent again: the money is theirs as always, and it is still held as a possible double.
  const again = await send('BP-0001', 30, { boost: 'C-0001' });
  assert.deepStrictEqual([pay(again.payNo).boost, pay(again.payNo).plan.boost, again.held], [undefined, undefined, true]);
  // Rejected: asked again. Confirmed: helped.
  pay(payNo).status = 'rejected';
  assert.deepStrictEqual([(await see('BP-0001')).asks.length, (await see('BP-0001')).checking], [1, []]);
  pay(payNo).status = 'to-check';
  pay(again.payNo).status = 'rejected';
  await adminDecidePayment(two({ no: payNo, decision: 'confirmed' }));
  const done = await see('BP-0001');
  assert.deepStrictEqual([done.asks, done.checking, done.mine.map((x) => [x.gave, x.state])], [[], [], [[30, 'giving']]]);
});

/* ---------- PAYOUT-5: a gift confirmed after it closed ---------- */

test('help does not end while a gift still waits for a check, and Home never says it was given back when it was not', async () => {
  setup(); await start('C-0001');
  const { payNo } = await send('BP-0001', 30, { boost: 'C-0001' });
  pay(payNo).receivedAt = ago(0.5); boost().opensAt = ago(8); boost().closesAt = ago(0.1);
  assert.strictEqual((await settleBoost('demo', 'C-0001')).end, '');
  assert.strictEqual(boost().active, true, 'it goes on: a gift waits');
  await adminDecidePayment(two({ no: payNo, decision: 'confirmed' }));
  assert.deepStrictEqual([boost().given, (await settleBoost('demo', 'C-0001')).end, boost().active], [30, '', true], 'late money can still be given back');
  // Nobody gave and nothing waits: it ends as before.
  setup(); await start('C-0001'); boost().opensAt = ago(8); boost().closesAt = ago(0.1);
  assert.strictEqual((await settleBoost('demo', 'C-0001')).end, 'none');
  // One that ended this way before: not "given back".
  boost().gifts = { 'BP-0001': { amount: 30 } };
  assert.deepStrictEqual((await see('BP-0001')).mine.map((x) => x.state), ['giving']);
});

/* ---------- PAYOUT-6: why it cannot start, and taking back a payment ---------- */

const PAID = { paidTo: 'Sipho Test', account: 'FNB 62 0000 1111' };
/** The final part was paid 9 days ago (R13,000) and R500 is held: the release can be filled in. */
const finalPaid = () => Object.assign(request(), { parts: [{ n: 1, final: true, amount: 13000, ...PAID, accountKey: 'k1', proof: { file: 'x' } }], paidSoFar: 13000, payAccountKey: 'k1', heldBack: { amount: 500, from: ago(10), at: ago(9) } });

test('the admins are told why help to finish cannot start', async () => {
  setup(); finalPaid();
  let s = await adminBoost(admin({ op: 'see' }));
  assert.deepStrictEqual([Object.keys(s.can), s.why], [['C-0001', 'C-0002'], {}]);
  await adminPayoutPrepare(admin({ no: 'C-0001', amount: 500, ...PAID }));
  s = await adminBoost(admin({ op: 'see' }));
  assert.match(s.why['C-0001'], /release of the held amount is already filled in.*If nobody has approved it yet, take it back, then start help to finish\./);
  assert.strictEqual(s.can['C-0001'], undefined);
  docs[S].boost = { on: false };
  assert.deepStrictEqual((await adminBoost(admin({ op: 'see' }))).why, {}, 'switched off: nothing is said');
});

test('a filled-in payment nobody approved can be taken back, and help can start again; never once it is approved', async () => {
  setup(); finalPaid();
  await adminPayoutPrepare(admin({ no: 'C-0001', amount: 500, ...PAID }));
  await assert.rejects(adminPayoutWithdraw(two({ no: 'C-0001', version: 9 })), /changed/);
  docs[`${S}/admins/two@test.local`].bp = 'BP-0021';
  await assert.rejects(adminPayoutWithdraw(two({ no: 'C-0001', version: 1 })), /own membership/);
  delete docs[`${S}/admins/two@test.local`].bp;
  await adminPayoutWithdraw(two({ no: 'C-0001', version: 1 }));
  assert.deepStrictEqual([request().payout, request().payoutVersion, request().payAccountKey, request().status], [null, 1, 'k1', 'approved']);
  assert.match(logs('Took back a payout nobody had approved')[0], /C-0001 the release of the held amount R500 to Sipho Test, filled in by Admin one/);
  assert.strictEqual((await start('C-0001')).ok, true);
  // Approved by one: it stays.
  setup(); finalPaid();
  await adminPayoutPrepare(admin({ no: 'C-0001', amount: 500, ...PAID }));
  request().payout.approvals = [{ email: 'two@test.local', name: 'Admin two', version: 1 }];
  await assert.rejects(adminPayoutWithdraw(admin({ no: 'C-0001', version: 1 })), /Admin two already approved it/);
  assert.strictEqual(request().payout.amount, 500);
  docs[`${S}/admins/two@test.local`].role = 'helper';
  await assert.rejects(adminPayoutWithdraw(two({ no: 'C-0001', version: 1 })));
});

test('taking a payment back never hides that the bank account was changed, and a new one gets a new version', async () => {
  setup(); finalPaid();
  await adminPayoutPrepare(admin({ no: 'C-0001', amount: 500, ...PAID }));
  await adminPayoutWithdraw(admin({ no: 'C-0001', version: 1 }));
  await adminPayoutPrepare(admin({ no: 'C-0001', amount: 500, paidTo: 'Sipho Test', account: 'FNB 62 9999 2222' }));
  const p = request().payout;
  assert.deepStrictEqual([p.version, p.accountWas, p.accountChangedBy, request().payoutBack], [2, PAID.account, 'Admin one', null]);
});

test('2.126.0: a payment is not saved over what another admin did meanwhile; a page that sends no version works as before', async () => {
  setup(); finalPaid(); const fill = (amount, more) => adminPayoutPrepare(two({ no: 'C-0001', amount, ...PAID, ...more })), NOT = /^Error: Not saved: another admin changed this payment meanwhile\. Open it again and check it\.$/;
  await adminPayoutPrepare(admin({ no: 'C-0001', amount: 500, ...PAID, sawVersion: 0, sawLast: 0 }));
  await assert.rejects(fill(400, { sawVersion: 0, sawLast: 0 }), (e) => NOT.test(`Error: ${e.message}`)); await assert.rejects(fill(400, { sawVersion: 0 }), /another admin changed/);
  assert.deepStrictEqual([request().payout.amount, request().payout.version], [500, 1]);
  await fill(400, { sawVersion: 1, sawLast: 1 }); assert.deepStrictEqual([request().payout.amount, request().payout.version], [400, 2]);
  await adminPayoutWithdraw(two({ no: 'C-0001', version: 2 }));
  await assert.rejects(fill(300, { sawVersion: 0, sawLast: 1 }), /another admin changed/, 'filled in and taken back meanwhile'); await assert.rejects(fill(300, { sawVersion: 2, sawLast: 2 }), /another admin changed/, 'taken back meanwhile');
  await fill(300, { sawVersion: 0, sawLast: 2 }); await fill(200); assert.deepStrictEqual([request().payout.amount, request().payout.version], [200, 4]);
});

/* ---------- PAYOUT-7: finishing while help is open ---------- */

test('a family is not finished while help is open or a gift waits for a check', async () => {
  setup();
  Object.assign(request(), { parts: [{ n: 1, amount: 13500, bankRef: 'REF1', proof: { file: 'x' } }], paidSoFar: 13500 });
  await start('C-0001');
  await assert.rejects(adminPayoutFinish(admin({ no: 'C-0001' })), /Help to finish is still open for this family, until \d{4}-\d\d-\d\d\. Finishing waits until it closes/);
  const { payNo } = await send('BP-0001', 30, { boost: 'C-0001' });
  pay(payNo).receivedAt = ago(0.5); boost().opensAt = ago(8); boost().closesAt = ago(0.1);
  await assert.rejects(adminPayoutFinish(admin({ no: 'C-0001' })), /still waiting for a check\. Confirm or reject it first, then finish/);
  assert.strictEqual(request().finishAsk, undefined);
  pay(payNo).status = 'rejected';
  assert.strictEqual((await adminPayoutFinish(admin({ no: 'C-0001' }))).asked, true);
  assert.strictEqual((await adminPayoutFinish(two({ no: 'C-0001' }))).finished, true);
});
