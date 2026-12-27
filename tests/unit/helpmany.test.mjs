// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.62.0, Help to finish payment clean-up: one payment can help several families (each family its own ask and gift), the help is
// checked again when a payment is confirmed (never given while the member owes), money left over after the help is plainly money paid
// ahead (and can be marked as early help, without the help counted twice), an undo takes the gifts back when that is safe, and
// payments sent before 2.62.0 (one family: boost and plan.boost) are read as before. With the small in-memory store (memdb.mjs).
// All names, numbers and amounts are made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { adminBoost, giveInTx, memberBoost, ungiveBlock } from '../../supabase/functions/api/lib/boost.js';
import { submitPayment, helpChosen } from '../../supabase/functions/api/lib/member.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { undoPayment, undoDry } from '../../supabase/functions/api/lib/admindoubles.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { suggestions, markBlock, aheadOf, spareOf, keepInTx, takeEarly } from '../../supabase/functions/api/lib/earlyrules.js';
import { helpMatch, payHelps } from '../../web/member/memberux.js';
import { aheadGifts, payGifts } from '../../web/admin/helprows.js';
import { boostTicks, ALL } from '../../web/member/boostpick.js';
import { savedHelpLost } from '../../web/member/saved.js';

/** The nightly check, on a night the backup ran (2.103.0: it checks that too). */
const nightCheck = () => { docs['societies/demo/stats/storage'] = { backupAt: new Date() }; return runMoneyCheck('demo'); };
const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), limit = 15000;
const today = () => new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
const bpOf = (n) => `BP-${String(n).padStart(4, '0')}`;
let docs;
const admin = (data, email = 'one@test.local') => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const two = (data) => admin(data, 'two@test.local');
const ONE = { name: 'Admin one', email: 'one@test.local' };
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
const me = (bp, data) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp } }, data });
const member = (bp) => docs[`${S}/members/${bp}`], request = (no) => docs[`${S}/requests/${no}`], boost = (no) => docs[`${S}/boosts/${no}`], pay = (no) => docs[`${S}/payments/${no}`];
const logs = (action) => Object.values(docs).filter((x) => x.action === action).map((x) => x.details);

/** 22 members; two deaths (C-0001, the late Gogo Testing; C-0002, the late Made Up), each R13,500 collected. Help is on. */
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
/** Both families asked: R20 for C-0001 and R15 for C-0002 (as the two families were asked on 23 December, in made-up form). */
async function startBoth() {
  await adminBoost(two({ op: 'start', no: 'C-0001' })); boost('C-0001').each = 20;
  await adminBoost(two({ op: 'start', no: 'C-0002' })); boost('C-0002').each = 15;
}
let slips = 0;
const slip = () => ({ type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`made-up many ${slips += 1}`)]).toString('base64'), name: 's.png' });
const send = (bp, amount, more = {}) => submitPayment(me(bp, { rid: `rid-made-up-many-${String(slips).padStart(4, '0')}`, amount, paidOn: today(), method: 'EFT', file: slip(), ...more }));
const see = (bp) => memberBoost(me(bp, { op: 'see' }));
/** The nightly checks that look at help to finish and members' credit. */
const helpChecks = async () => (await nightCheck()).checks.filter((c) => ['boost', 'credit', 'early'].includes(c.id) && c.status !== 'ok').map((c) => `${c.id}: ${c.items.join('; ')}`);

/* ---------- pure ---------- */

test('both shapes are read the same: helps for several families (2.62.0), boost and plan.boost for one (before)', () => {
  const old = { no: 'P-1', amount: 40, boost: 'C-0001', plan: { boost: 20 }, applied: { credit: 40, boost: 20 } };
  const now = { no: 'P-2', amount: 35, helps: ['C-0001', 'C-0002'], plan: { helps: { 'C-0001': 20, 'C-0002': 15 } }, applied: { credit: 35, boost: 35, helps: { 'C-0001': 20, 'C-0002': 15 } } };
  assert.deepStrictEqual(rules.helpsOf(old), [{ no: 'C-0001', amount: 20 }]);
  assert.deepStrictEqual(rules.helpsOf(now), [{ no: 'C-0001', amount: 20 }, { no: 'C-0002', amount: 15 }]);
  assert.deepStrictEqual([rules.helpTotal(old), rules.helpTotal(now), rules.helpTotal({ amount: 75, plan: {} }), rules.helpsOf(null)], [20, 35, 0, []]);
  assert.deepStrictEqual(rules.helpsGiven(old), [{ no: 'C-0001', amount: 20 }]);
  assert.deepStrictEqual(rules.helpsGiven({ ...now, applied: { credit: 35, boost: 20, helps: { 'C-0001': 20, 'C-0002': 0 } } }), [{ no: 'C-0001', amount: 20 }], 'only what was given');
  assert.strictEqual(rules.helpWords(rules.helpsOf(now)), 'R20 to help finish for C-0001 and R15 for C-0002');
  assert.deepStrictEqual([helpChosen({ helps: ['C-0002', 'C-0002', 'x', 'C-0001'] }), helpChosen({ boost: 'C-0001' }), helpChosen({})], [['C-0002', 'C-0001'], ['C-0001'], []]);
  // The undo of an old payment that gave still says it plainly; a payment whose gifts were taken back is undone as any other.
  assert.match(rules.undoPlan({ bp: 'BP-0001', credit: 20, calls: {} }, { ...old, status: 'confirmed', applied: { paid: [], credit: 40, boost: 20 } }, [], 75).error, /gave R20 to help finish for C-0001\. Undo it by hand\./);
  assert.match(rules.undoPlan({ bp: 'BP-0001', credit: 0, calls: {} }, { ...now, status: 'confirmed', applied: { paid: [], ...now.applied } }, [], 75).error, /gave R20 to help finish for C-0001 and R15 for C-0002\. Undo it by hand\./);
  // A payment that is only help for two families is no possible double of one that is only help for another; the same family is.
  const P = (no, more) => ({ no, bp: 'BP-0001', amount: 15, status: 'to-check', items: [], paidOn: '2026-12-23', receivedAt: ago(no === 'P-1' ? 0.2 : 0.1), ...more });
  const stops = (p, q) => rules.doubleStops(p, { mine: [q] }).map((x) => x.kinds.join());
  assert.deepStrictEqual(stops(P('P-2', { amount: 35, helps: ['C-0002', 'C-0003'], plan: { helps: { 'C-0002': 20, 'C-0003': 15 } } }), P('P-1', { amount: 35, boost: 'C-0001', plan: { boost: 35 } })), []);
  assert.deepStrictEqual(stops(P('P-2', { amount: 35, helps: ['C-0001', 'C-0002'], plan: { helps: { 'C-0001': 20, 'C-0002': 15 } } }), P('P-1', { amount: 35, boost: 'C-0001', plan: { boost: 35 } })), ['double'], 'the same family twice');
});

test('the admin note: money paid ahead only is never "short" (the R20 that read "R75 due: R55 short")', () => {
  assert.strictEqual(rules.amountNote(20, 75, { ahead: true }), 'R20 paid, nothing owed: all of it is money paid ahead');
  assert.match(rules.amountNote(20, 75), /R55 short/, 'what is owed and not covered is still short');
  assert.match(rules.amountNote(100, 75, { ahead: true }), /extra R25 becomes credit/);
  assert.strictEqual(rules.amountNote(75, 75, { ahead: true }), '');
});

test('Pay: "Is this for Help to finish?" only when the amount is what is owed plus the help of one way of ticking', () => {
  const asks = [{ no: 'C-0001', amount: 20 }, { no: 'C-0002', amount: 15 }];
  assert.deepStrictEqual([helpMatch({ amount: 20, asks }), helpMatch({ amount: 15, asks }), helpMatch({ amount: 35, asks })], [['C-0001'], ['C-0002'], ['C-0001', 'C-0002']]);
  assert.deepStrictEqual([helpMatch({ amount: 95, owed: 75, asks }), helpMatch({ amount: 110, owed: 75, asks })], [['C-0001'], ['C-0001', 'C-0002']], 'what is owed plus the help');
  assert.deepStrictEqual([helpMatch({ amount: 75, owed: 75, asks }), helpMatch({ amount: 40, asks }), helpMatch({ amount: 20, owed: 75, asks }), helpMatch({ amount: 20, asks: [] })], [null, null, null, null]);
  assert.strictEqual(helpMatch({ amount: 20, asks: [{ no: 'C-0001', amount: 20 }, { no: 'C-0002', amount: 20 }] }), null, 'two ways to make R20: nothing is guessed');
  assert.deepStrictEqual(helpMatch({ amount: 20.5, asks: [{ no: 'C-0001', amount: 20.5 }] }), ['C-0001'], 'to the cent');
});

test('Pay: the family tapped on Home first and ticked; "Give R35 to both families" ticks all; opened by itself, none', () => {
  const A = { no: 'C-0001', amount: 20 }, B = { no: 'C-0002', amount: 15 };
  assert.deepStrictEqual(boostTicks([A, B], 'C-0002'), { asks: [B, A], ticked: ['C-0002'] });
  assert.deepStrictEqual(boostTicks([A, B], ALL), { asks: [A, B], ticked: ['C-0001', 'C-0002'] });
  assert.deepStrictEqual(boostTicks([A, B], ''), { asks: [A, B], ticked: [] });
  assert.deepStrictEqual(boostTicks([A], 'C-0009'), { asks: [A], ticked: [] }, 'no longer asked: nothing ticked');
});

test('a saved payment for two families, sent when only one still counted, says what did not go', () => {
  const o = { data: { boost: 'C-0001', helps: ['C-0001', 'C-0002'] }, help: 35 };
  assert.deepStrictEqual(savedHelpLost(o, { boost: 20, items: ['ADV1'] }), { amount: 15, owes: false });
  assert.strictEqual(savedHelpLost(o, { boost: 35, items: [] }), null);
  assert.deepStrictEqual(savedHelpLost(o, { boost: 0, items: ['L-0003'] }), { amount: 35, owes: true });
});

test('the early help list: a payment with help that leaves money over is offered for that money only, with a note', () => {
  const at = new Date();
  const members = { 'BP-0001': { bp: 'BP-0001', status: 'active', credit: 20, calls: {} } };
  const waiting = { no: 'P-0101', bp: 'BP-0001', amount: 40, status: 'to-check', items: ['ADV1'], helps: ['C-0001'], plan: { helps: { 'C-0001': 20 } }, receivedAt: at };
  const done = { no: 'P-0102', bp: 'BP-0001', amount: 40, status: 'confirmed', items: ['ADV1'], boost: 'C-0002', plan: { boost: 20 }, applied: { paid: [], credit: 40, boost: 20 }, receivedAt: at };
  const exact = { no: 'P-0103', bp: 'BP-0001', amount: 35, status: 'to-check', items: [], helps: ['C-0001', 'C-0002'], plan: { helps: { 'C-0001': 20, 'C-0002': 15 } }, receivedAt: at };
  const list = suggestions([waiting, done, exact], { levy: 75, members, callOf: { 'C-0001': 'L-0004', 'C-0002': 'L-0003' } });
  assert.deepStrictEqual(list.map((x) => [x.no, x.keep, x.note]), [
    ['P-0102', 20, 'R20 already goes to help for L-0003; R20 more may be for another family'],
    ['P-0101', 20, 'R20 already goes to help for L-0004; R20 more may be for another family'],
  ]);
  assert.deepStrictEqual([spareOf(waiting, members['BP-0001'], { levy: 75 }), aheadOf(done), spareOf(exact, members['BP-0001'], { levy: 75 })], [20, 20, 0]);
  // Marking it keeps only the spare: never the help already on it.
  assert.strictEqual(markBlock({ p: waiting, m: members['BP-0001'], amount: 20, spare: 20 }), '');
  assert.match(markBlock({ p: waiting, m: members['BP-0001'], amount: 40, spare: 20 }), /only R20 of it is left over/);
  assert.match(markBlock({ p: done, m: members['BP-0001'], amount: 25 }), /Only R20 of P-0102 became money paid ahead/);
});

test('ungiveBlock: a gift is taken back only while nothing of it can have reached the family or come back', () => {
  const at = ago(1), b = { no: 'C-0001', active: true, gifts: { 'BP-0001': { amount: 20, via: 'P-0101', at } }, back: {} }, r = { status: 'approved' };
  const ok = (bb, rr) => ungiveBlock({ b: bb, r: rr, bp: 'BP-0001', pay: 'P-0101', amount: 20 });
  assert.strictEqual(ok(b, r), '');
  assert.match(ok({ ...b, back: { 'BP-0001': 5 } }, r), /given back/);
  assert.match(ok({ ...b, active: false }, r), /ended/);
  assert.match(ok(b, { status: 'paid' }), /was paid/);
  assert.match(ok(b, { ...r, payout: { amount: 100 } }), /filled in/);
  assert.match(ok(b, { ...r, parts: [{ amount: 2000, paidAt: new Date() }] }), /a part since the gift/);
  assert.strictEqual(ok(b, { ...r, parts: [{ amount: 2000, paidAt: ago(3) }] }), '', 'a part paid before the gift did not carry it');
  assert.match(ok({ ...b, gifts: { 'BP-0001': { amount: 20, via: 'P-0999', at } } }, r), /not on/);
});

/* ---------- through the server ---------- */

test('one payment helps two families: each ask gets its help when confirmed; the undo takes both back; every check adds up', async () => {
  setup(); await startBoth();
  assert.deepStrictEqual((await see('BP-0001')).asks.map((a) => [a.no, a.amount]), [['C-0001', 20], ['C-0002', 15]]);
  const r = await send('BP-0001', 35, { helps: ['C-0001', 'C-0002'], boost: 'C-0001' });
  assert.deepStrictEqual([r.boost, r.helps, r.items], [35, { 'C-0001': 20, 'C-0002': 15 }, []]);
  const p = pay(r.payNo);
  assert.deepStrictEqual([p.helps, p.plan.helps, p.boost], [['C-0001', 'C-0002'], { 'C-0001': 20, 'C-0002': 15 }, undefined]);
  assert.match(p.checks, /R35 of this is to help finish: R20 for C-0001 and R15 for C-0002 \(the member's choice\)/);
  const wait = await see('BP-0001');
  assert.deepStrictEqual([wait.asks, wait.checking.map((x) => [x.no, x.amount])], [[], [['C-0001', 20], ['C-0002', 15]]], 'being checked: not asked again');
  await adminDecidePayment(two({ no: r.payNo, decision: 'confirmed' }));
  const q = pay(r.payNo), m = member('BP-0001');
  assert.deepStrictEqual([boost('C-0001').given, boost('C-0001').gifts['BP-0001'].via, boost('C-0002').given, boost('C-0002').gifts['BP-0001'].via], [20, r.payNo, 15, r.payNo]);
  assert.deepStrictEqual([request('C-0001').boost.given, request('C-0002').boost.given], [20, 15], 'each family\'s progress has its own gift');
  assert.deepStrictEqual([q.applied.boost, q.applied.helps, q.applied.credit, m.credit], [35, { 'C-0001': 20, 'C-0002': 15 }, 35, 0]);
  assert.deepStrictEqual(m.creditLog.map((x) => [x.amount, x.reason]), [[35, `Paid R35 in advance (more than due on ${r.payNo})`], [-20, 'Help to finish L-0001 (C-0001)'], [-15, 'Help to finish L-0002 (C-0002)']]);
  assert.strictEqual(docs[`${S}/ledger/pay-${r.payNo}`].amount, 35, 'the ledger has the whole payment, as for any payment');
  assert.deepStrictEqual(await helpChecks(), []);
  assert.deepStrictEqual((await see('BP-0001')).mine.map((x) => [x.no, x.gave]), [['C-0001', 20], ['C-0002', 15]]);

  // The undo: both gifts go back to the member's money paid ahead, then the payment's money comes off; both families ask again.
  const dry = await undoDry('demo', docs[S], r.payNo);
  assert.deepStrictEqual([dry.helpBack, dry.took, dry.credit], [[{ no: 'C-0001', amount: 20 }, { no: 'C-0002', amount: 15 }], 35, 0]);
  await undoPayment('demo', ONE, docs[S], { no: r.payNo, reason: 'made up: the slip was for another payment' });
  assert.deepStrictEqual([pay(r.payNo).status, boost('C-0001').given, boost('C-0001').gifts, boost('C-0002').given, boost('C-0002').givers], ['undone', 0, {}, 0, 0]);
  assert.deepStrictEqual([request('C-0001').boost.given, request('C-0002').boost.given, member('BP-0001').credit], [0, 0, 0]);
  assert.deepStrictEqual(member('BP-0001').creditLog.slice(3).map((x) => [x.amount, x.reason]), [[20, 'Help to finish L-0001 (C-0001)'], [15, 'Help to finish L-0002 (C-0002)'], [-35, `Undone: ${r.payNo} (made up: the slip was for another payment)`]]);
  assert.match(logs('Help to finish taken back')[0], /R20 to help finish for C-0001 and R15 for C-0002/);
  assert.deepStrictEqual(await helpChecks(), [], 'the credit history and help to finish still add up');
  assert.deepStrictEqual((await see('BP-0001')).asks.map((a) => a.no), ['C-0001', 'C-0002'], 'asked again');
});

test('the undo is refused (by hand) when a family was paid a part since the gift; nothing changes', async () => {
  setup(); await startBoth();
  const r = await send('BP-0002', 35, { helps: ['C-0001', 'C-0002'] });
  await adminDecidePayment(two({ no: r.payNo, decision: 'confirmed' }));
  request('C-0002').parts = [{ n: 1, amount: 13000, paidAt: new Date(Date.now() + 1000) }];
  await assert.rejects(undoPayment('demo', ONE, docs[S], { no: r.payNo, reason: 'made up' }), /cannot be taken back in the app: the family of C-0002 was paid a part since the gift\. Undo it by hand\./);
  assert.deepStrictEqual([pay(r.payNo).status, boost('C-0001').given, boost('C-0002').given, member('BP-0002').credit], ['confirmed', 20, 15, 0]);
});

test('all the help, or none: R30 does not cover R35 of help; a family no longer asked is left out and its money is paid ahead', async () => {
  setup(); await startBoth();
  const a = await send('BP-0003', 30, { helps: ['C-0001', 'C-0002'] });
  assert.deepStrictEqual([a.boost, pay(a.payNo).helps, pay(a.payNo).plan.helps], [0, undefined, undefined]);
  assert.match(pay(a.payNo).checks, /Help to finish for C-0001 and C-0002 not counted: R30 is less than R35/);
  await adminBoost(two({ op: 'stop', no: 'C-0002', why: 'made up' }));
  const b = await send('BP-0004', 35, { helps: ['C-0001', 'C-0002'] });
  assert.deepStrictEqual([b.helps, pay(b.payNo).plan.credit], [{ 'C-0001': 20 }, 15]);
  assert.match(pay(b.payNo).checks, /R15 more is money paid ahead\. If the member meant it for another family, a super admin can mark it as early help/);
});

test('2.62.0 fix: R40 with help for one family of R20, nothing owed: the note says money paid ahead, never "R55 short"', async () => {
  setup(); await startBoth();
  const r = await send('BP-0005', 40, { boost: 'C-0001' }); // an older page: one family
  const p = pay(r.payNo);
  assert.deepStrictEqual([p.helps, p.plan.helps, p.items, p.plan.credit], [['C-0001'], { 'C-0001': 20 }, ['ADV1'], 20]);
  assert.match(p.checks, /R20 of this is to help finish for C-0001 \(the member's choice\)/);
  assert.match(p.checks, /R20 paid, nothing owed: all of it is money paid ahead/);
  assert.doesNotMatch(p.checks, /short/);
});

test('2.62.0 fix: help is checked again when confirmed; owing again since it was sent, it is not given and pays what is owed', async () => {
  setup(); await startBoth();
  docs[`${S}/calls/L-0003`] = { id: 'L-0003', open: true, amount: 75, person: 'Not Real', openedAt: ago(1), due: new Date(Date.now() + 4 * DAY) };
  const first = await send('BP-0006', 75); // pays L-0003, waiting for a check
  const help = await send('BP-0006', 20, { helps: ['C-0001'] });
  assert.deepStrictEqual(help.helps, { 'C-0001': 20 }, 'counted when sent: the first payment covers L-0003');
  await adminDecidePayment(two({ no: first.payNo, decision: 'rejected' })); // the first payment was not accepted: L-0003 is owed again
  await adminDecidePayment(two({ no: help.payNo, decision: 'confirmed' }));
  const m = member('BP-0006');
  assert.deepStrictEqual([boost('C-0001').given, (boost('C-0001').gifts || {})['BP-0006'], pay(help.payNo).applied.boost, m.credit, m.calls['L-0003']], [0, undefined, undefined, 20, undefined]);
  assert.match(logs('Help to finish not given')[0], /R20 to help finish for C-0001 not given: BP-0006 owes R75 now, so it pays that first/);
  assert.deepStrictEqual(await helpChecks(), []);
});

test('a payment sent before 2.62.0 (boost and plan.boost) is still confirmed, shown as being checked, and undone the same way', async () => {
  setup(); await startBoth();
  docs[`${S}/payments/P-0900`] = { no: 'P-0900', bp: 'BP-0007', amount: 20, status: 'to-check', items: [], boost: 'C-0002', plan: { boost: 20, paid: [], took: {}, credit: 0, roundup: 0, short: {}, parts: {} }, paidOn: today(), receivedAt: new Date() };
  boost('C-0002').each = 20;
  assert.deepStrictEqual((await see('BP-0007')).checking.map((x) => [x.no, x.amount]), [['C-0002', 20]]);
  await adminDecidePayment(two({ no: 'P-0900', decision: 'confirmed' }));
  assert.deepStrictEqual([boost('C-0002').given, pay('P-0900').applied.boost, pay('P-0900').applied.helps, member('BP-0007').credit], [20, 20, undefined, 0]);
  assert.deepStrictEqual(await helpChecks(), []);
  await undoPayment('demo', ONE, docs[S], { no: 'P-0900', reason: 'made up: undone' });
  assert.deepStrictEqual([boost('C-0002').given, member('BP-0007').credit, pay('P-0900').status], [0, 0, 'undone']);
  assert.deepStrictEqual(await helpChecks(), []);
});

test('2.105.0: every row of help says which family: waiting, confirmed, several families, the shape before 2.62.0, undone; member and admin page', async () => {
  setup(); await startBoth();
  const fams = async (bp) => (await memberBoost(me(bp, { op: 'families' }))).families, P = (no) => pay(no), M = (bp) => member(bp);
  const mavis = (n) => ({ no: `C-000${n}`, call: `L-000${n}`, person: n === 1 ? 'Gogo T.' : 'Made U.' });
  assert.deepStrictEqual(await fams('BP-0001'), [], 'nothing helped: no family is named');
  const a = (await send('BP-0001', 35, { helps: ['C-0001', 'C-0002'] })).payNo;
  assert.deepStrictEqual(await fams('BP-0001'), [mavis(1), mavis(2)]);
  assert.deepStrictEqual(await fams('BP-0002'), [], "never another member's help");
  const both = [{ amount: 20, call: 'L-0001', person: 'Gogo T.' }, { amount: 15, call: 'L-0002', person: 'Made U.' }];
  assert.deepStrictEqual(payHelps(P(a), await fams('BP-0001')), both, 'while it waits');
  assert.deepStrictEqual(payGifts(P(a), M('BP-0001')), ['Help to finish, when it is confirmed: R20 for C-0001, R15 for C-0002']);
  await adminDecidePayment(admin({ no: a, decision: 'confirmed', handOk: true, noLineWhy: 'invented' }));
  assert.deepStrictEqual(payHelps(P(a), await fams('BP-0001')), both, 'confirmed');
  assert.deepStrictEqual(payGifts(P(a), M('BP-0001')), ['Help to finish: R20 for L-0001 (C-0001), R15 for L-0002 (C-0002)']);
  assert.deepStrictEqual(aheadGifts(M('BP-0001').creditLog), [], 'on the payment only: no second row');
  // One family, as a payment before 2.62.0 has it.
  const b = (await send('BP-0002', 15, { helps: ['C-0002'] })).payNo, p = P(b);
  Object.assign(p, { boost: 'C-0002', plan: { ...p.plan, boost: 15 } }); delete p.helps; delete p.plan.helps;
  assert.deepStrictEqual(payHelps(p, await fams('BP-0002')), [both[1]]);
  await adminDecidePayment(admin({ no: b, decision: 'confirmed', handOk: true, noLineWhy: 'invented' }));
  assert.strictEqual(P(b).applied.helps, undefined, 'the older shape');
  assert.deepStrictEqual([payHelps(P(b), await fams('BP-0002')), payGifts(P(b), M('BP-0002'))], [[both[1]], ['Help to finish: R15 for L-0002 (C-0002)']]);
  // Undone: the row keeps saying which family it was for.
  await undoPayment('demo', ONE, docs[S], { no: a, reason: 'invented undo' });
  assert.strictEqual(P(a).status, 'undone');
  assert.deepStrictEqual(payHelps(P(a), await fams('BP-0001')), both);
  assert.deepStrictEqual(aheadGifts(M('BP-0001').creditLog), []);
  // From money paid ahead: a row of its own on the admin page, which stays when the money is given back later.
  Object.assign(M('BP-0003'), { credit: 50 });
  await memberBoost(me('BP-0003', { op: 'give', no: 'C-0002' }));
  const rows = aheadGifts(M('BP-0003').creditLog);
  assert.deepStrictEqual(rows.map(({ at, ...x }) => x), [{ call: 'L-0002', no: 'C-0002', amount: 15 }]);
  M('BP-0003').creditLog.push({ amount: 15, reason: 'Given back: help to finish L-0002 (C-0002)', at: new Date() });
  assert.strictEqual(aheadGifts(M('BP-0003').creditLog).length, 1);
});

test('2.105.0, the admin page: early help is on the row of its payment, also when it was marked after the payment was confirmed', () => {
  const at = new Date('2026-12-20T10:00:00Z'), m = { bp: 'BP-9001', status: 'active', credit: 40, creditLog: [] }, p = { no: 'P-9004', status: 'confirmed', items: ['ADV1'], applied: { paid: [], credit: 40 } };
  keepInTx(m, { pay: 'P-9004', amount: 40, by: 'Admin one', approvedBy: 'Admin two' }, at);
  assert.deepStrictEqual(payGifts(p, m), ['Early help: R40 still kept']);
  for (const [no, callId, want] of [['C-9001', 'L-9001', 15], ['C-9002', 'L-9002', 20]]) {
    const { amount, pay: via } = takeEarly(m, { no, callId, want, at });
    giveInTx({ update() {} }, 'demo', { member: m, b: { no, callId, gifts: {} }, r: { no, status: 'approved' }, want: amount, room: 500, via, at, by: 'The app', early: true });
  }
  assert.deepStrictEqual(payGifts(p, m), ['Early help: R15 for L-9001 (C-9001), R20 for L-9002 (C-9002), R5 still kept']);
  assert.deepStrictEqual([aheadGifts(m.creditLog), payGifts({ ...p, no: 'P-9005' }, m), payGifts({ no: 'P-1', status: 'to-check' }, undefined)], [[], [], []]);
});
