// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.76.0: stopping a wrongly approved request (callstop.js) while Help to finish runs for two families, and one payment can help both
// (2.62.0). Only the stopped family's help goes back, to the cent; the other family keeps every rand. Payments are sent and confirmed
// as in the app. All names, numbers and amounts are made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import * as cs from '../../supabase/functions/api/lib/callstop.js';
import { adminBoost, memberBoost, settleBoosts, ungiveBlock } from '../../supabase/functions/api/lib/boost.js';
import { submitPayment } from '../../supabase/functions/api/lib/member.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { undoPayment, undoDry } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { boostMineLine } from '../../web/member/memberux.js';

/** The nightly check, on a night the backup ran (2.103.0: it checks that too). */
const nightCheck = () => { docs['societies/demo/stats/storage'] = { backupAt: new Date() }; return runMoneyCheck('demo'); };
const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const today = () => new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
const bpOf = (n) => `BP-${String(n).padStart(4, '0')}`;
let docs;
const as = (email, data) => ({ auth: { uid: 'a', token: { email: `${email}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const me = (n, data) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: bpOf(n) } }, data });
const ONE = { name: 'Admin one', email: 'one@test.local' };
const M = (n) => docs[`${S}/members/${bpOf(n)}`], B = (n) => docs[`${S}/boosts/C-000${n}`], R = (n) => docs[`${S}/requests/C-000${n}`], P = (no) => docs[`${S}/payments/${no}`];

/** Two deaths, each R13,500 collected: members 1 to 18 paid both contributions, each with one payment. Help to finish is on. */
function setup() {
  docs = { [S]: { levy: 750, payout: 15000, adminCount: 2, boost: { on: true } }, [`${S}/private/boost`]: { on: true, vote: 'made up' }, [`${S}/private/counters`]: { nextCall: 2, nextPay: 100 } };
  for (const n of ['one', 'two']) docs[`${S}/admins/${n}@test.local`] = { name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, super: n === 'one' };
  for (const [i, person] of [[1, 'Gogo Testing'], [2, 'Made Up']]) {
    docs[`${S}/calls/L-000${i}`] = { id: `L-000${i}`, open: false, amount: 750, person, requestNo: `C-000${i}`, openedAt: ago(20), closedAt: ago(10), due: ago(15) };
    docs[`${S}/requests/C-000${i}`] = { no: `C-000${i}`, bp: bpOf(20 + i), callId: `L-000${i}`, status: 'approved', person, approvedAt: ago(20), dateOfDeath: '2026-01-01' };
    docs[`${S}/private/calls/requests/C-000${i}`] = { callId: `L-000${i}`, requestNo: `C-000${i}` };
  }
  for (let n = 1; n <= 22; n++) {
    M(n) || (docs[`${S}/members/${bpOf(n)}`] = { bp: bpOf(n), name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(n <= 18 ? 200 : 12), regFee: { status: 'paid', paidAt: ago(n <= 18 ? 200 : 12) }, family: [], credit: 0, creditLog: [], calls: {}, popia: { version: '1', acceptedAt: ago(30) } });
    if (n > 18) continue;
    const p = { no: `P-${1000 + n}`, bp: bpOf(n), amount: 1500, items: ['L-0001', 'L-0002'], status: 'confirmed', receivedAt: ago(18), decidedAt: ago(18), applied: { paid: ['L-0001', 'L-0002'], credit: 0, roundup: 0, short: {}, partBefore: {}, parts: { reg: 0, contrib: 1500, ahead: 0, extra: 0 } } };
    M(n).calls = { 'L-0001': 'paid', 'L-0002': 'paid' };
    docs[`${S}/payments/${p.no}`] = p;
    docs[`${S}/ledger/${ledger.payEntryId(p.no, 1)}`] = { ...ledger.paymentEntry(p, docs[S], { 'L-0001': 750, 'L-0002': 750 }, { by: 'Admin one', byEmail: '', at: ago(18) }) };
  }
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
async function startBoth() {
  await adminBoost(as('two', { op: 'start', no: 'C-0001' })); B(1).each = 20;
  await adminBoost(as('two', { op: 'start', no: 'C-0002' })); B(2).each = 15;
}
let slips = 0;
const send = (n, amount, more = {}) => submitPayment(me(n, { rid: `rid-made-up-stop-${String(slips += 1).padStart(4, '0')}`, amount, paidOn: today(), method: 'EFT', name: 's.png', ...more,
  file: { type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`made-up stop ${slips}`)]).toString('base64'), name: 's.png' } }));
const ok = async (no) => { await adminDecidePayment(as('two', { no, decision: 'confirmed' })); return P(no); };
const stop = async () => {
  const q = await cs.adminStopCall(as('two', { no: 'C-0001', op: 'ask', reason: 'Approved by mistake' }));
  return { q, r: (await adminFixDecide(as('one', { no: q.no, decision: 'confirmed' }))).result };
};
/** The nightly money checks that are not ok (the bank ones have no statement here). */
const checks = async () => (await nightCheck()).checks.filter((c) => ['boost', 'credit', 'early', 'stopped', 'calls', 'parts', 'ledger'].includes(c.id) && c.status !== 'ok').map((c) => `${c.id}: ${c.items.join('; ')}`);

test('one payment helped both families: only the stopped family\'s help goes back, to the cent, and once', async () => {
  setup(); await startBoth();
  const both = await ok((await send(19, 35, { helps: ['C-0001', 'C-0002'] })).payNo);
  assert.deepStrictEqual(both.applied.helps, { 'C-0001': 20, 'C-0002': 15 });
  // The same in the older shape: one family, boost and plan.boost.
  const old = (await send(1, 20, { helps: ['C-0001'] })).payNo;
  Object.assign(P(old), { boost: 'C-0001', plan: { ...P(old).plan, boost: 20 } }); delete P(old).helps; delete P(old).plan.helps;
  assert.deepStrictEqual([(await ok(old)).applied.boost, P(old).applied.helps], [20, undefined]);
  // One gave from money paid ahead, one gave only to the other family, and part of a gift had come back before (late members paid).
  M(2).credit = 20; M(2).creditLog = [{ amount: 20, reason: 'Added by hand', at: ago(3) }];
  await memberBoost(me(2, { op: 'give', no: 'C-0001' }));
  await ok((await send(3, 15, { helps: ['C-0002'] })).payNo);
  B(1).back = { [bpOf(1)]: 6.67 }; M(1).credit = 6.67; M(1).creditLog.push({ amount: 6.67, reason: 'Given back: help to finish L-0001 (C-0001)', by: 'The app', at: ago(0) });
  const waiting = (await send(4, 35, { helps: ['C-0001', 'C-0002'] })).payNo;
  assert.deepStrictEqual(await checks(), [], 'the made-up records agree before');
  const other = structuredClone([B(2), R(2), docs[`${S}/calls/L-0002`]]);

  const s = await cs.adminStopCall(as('two', { no: 'C-0001', op: 'see' }));
  assert.deepStrictEqual([s.block, s.members, s.total, s.givers, s.gifts], ['', 18, 13500, 3, 53.33]);
  const { q, r } = await stop();
  assert.match(docs[`${S}/fixes/${q.no}`].summary, /18 members paid R13,500 for it.*R53\.33 help to finish goes back to 3 members/);
  assert.deepStrictEqual([r.done, r.givers, r.gifts, r.total], [true, 3, 53.33, 13500]);
  assert.deepStrictEqual([19, 1, 2, 3, 5].map((n) => M(n).credit), [20, 770, 770, 750, 750]);
  assert.deepStrictEqual([B(1).back, B(1).active, B(1).done.kind, B(1).done.back], [{ [bpOf(19)]: 20, [bpOf(1)]: 20, [bpOf(2)]: 20 }, false, 'back', 60]);
  assert.deepStrictEqual([B(2), R(2), docs[`${S}/calls/L-0002`]], other, 'the other family is exactly as it was');
  assert.deepStrictEqual(await checks(), []);
  assert.deepStrictEqual((await adminBoost(as('two', { op: 'see' }))).list.map((b) => [b.no, b.callStopped, b.done]), [['C-0002', undefined, ''], ['C-0001', true, 'back']], 'the admins\' pages know it is over');
  await cs.runStop('demo', 'L-0001');
  assert.deepStrictEqual([19, 1, 2, 3].map((n) => M(n).credit), [20, 770, 770, 750]);

  // A payment for both that was still waiting: the running family gets its R15, and the rest is money paid ahead.
  assert.deepStrictEqual([(await ok(waiting)).applied.helps, M(4).credit, B(2).given, B(1).given], [{ 'C-0001': 0, 'C-0002': 15 }, 770, 45, 60]);
  // Home says it came back for the one, and thanks them for the other.
  const mine = (await memberBoost(me(19, { op: 'see' }))).mine.map((m) => [m.no, m.gave, m.back, boostMineLine(m)]);
  assert.deepStrictEqual(mine, [['C-0001', 20, 20, 'back'], ['C-0002', 15, 0, 'thanks']]);
  // 2.112.0: the helper bead is for the family that still gets help, not for the stopped one.
  const beads = async (n) => (await memberBoost(me(n, { op: 'see' }))).beads;
  assert.deepStrictEqual([await beads(19), await beads(1), await beads(2), await beads(6)], [[B(2).month], [], [], []]);
  assert.deepStrictEqual((await memberBoost(me(6, { op: 'see' }))).asks.map((a) => a.no), ['C-0002'], 'nobody is asked for the stopped family');
  await settleBoosts('demo');
  assert.deepStrictEqual([B(2).active, B(2).given, B(1).done.kind, await checks()], [true, 45, 'back', []]);
});

test('a payment whose help came back can be undone: what is with the other family is taken back, what came back is not taken twice', async () => {
  setup(); await startBoth();
  const no = (await ok((await send(19, 35, { helps: ['C-0001', 'C-0002'] })).payNo)).no;
  await stop();
  assert.strictEqual(M(19).credit, 20);
  const dry = await undoDry('demo', docs[S], no);
  assert.deepStrictEqual([dry.helpBack, dry.took, dry.credit], [[{ no: 'C-0002', amount: 15 }], 35, 0]);
  await undoPayment('demo', ONE, docs[S], { no, reason: 'not our bank account' });
  assert.deepStrictEqual([P(no).status, M(19).credit, B(2).given, B(2).gifts, B(1).given, B(1).back], ['undone', 0, 0, {}, 20, { [bpOf(19)]: 20 }]);
  assert.deepStrictEqual((await memberBoost(me(19, { op: 'see' }))).beads, [], 'the payment is undone: no helper bead (2.112.0)');
  assert.deepStrictEqual(await checks(), []);
  // While the stop still has to give it back, the undo is for a person, as before.
  assert.match(ungiveBlock({ b: { ...B(1), back: {} }, r: R(1), bp: bpOf(19), pay: no, amount: 20 }), /has ended/);
});

test('help written off after 90 days (the family was never paid) goes back too when it is stopped: what admins are told is what moves, once', async () => {
  setup(); await startBoth();
  for (const n of [1, 2]) await ok((await send(n, 20, { helps: ['C-0001'] })).payNo);
  // Part of one gift had come back before, from a late member; the rest was written off.
  B(1).back = { [bpOf(1)]: 6.67 }; M(1).credit = 6.67; M(1).creditLog.push({ amount: 6.67, reason: 'Given back: help to finish L-0001 (C-0001)', by: 'The app', at: ago(0) });
  Object.assign(B(1), { at: ago(95), opensAt: ago(95), closesAt: ago(88), active: false, done: { at: ago(4), kind: 'off', back: 6.67, off: 33.33 } });
  assert.deepStrictEqual(await checks(), [], 'the made-up records agree before');
  const s = await cs.adminStopCall(as('two', { no: 'C-0001', op: 'see' })), before = [1, 2].map((n) => M(n).credit);
  assert.deepStrictEqual([s.block, s.givers, s.gifts], ['', 2, 33.33]);
  const { q, r } = await stop();
  assert.match(docs[`${S}/fixes/${q.no}`].summary, /R33\.33 help to finish goes back to 2 members/);
  assert.deepStrictEqual([r.done, r.givers, r.gifts], [true, 2, 33.33], 'what was told is what moved');
  assert.deepStrictEqual([before, [1, 2].map((n) => M(n).credit)], [[6.67, 0], [770, 770]]);
  assert.deepStrictEqual([B(1).back, B(1).done.kind, B(1).done.back, B(1).done.off], [{ [bpOf(1)]: 20, [bpOf(2)]: 20 }, 'back', 40, 0]);
  assert.deepStrictEqual(await checks(), []);
  // Never twice, also when the end after 90 days was saved a moment after the stop.
  B(1).done = { at: ago(0), kind: 'off', back: 6.67, off: 33.33 };
  for (let i = 0; i < 2; i++) await cs.runStop('demo', 'L-0001');
  assert.deepStrictEqual([[1, 2].map((n) => M(n).credit), B(1).done.kind, docs[`${S}/calls/L-0001`].stopped.gifts, await checks()], [[770, 770], 'back', 33.33, []]);
  // The card's figures come from what each giver got back from the stop (not the R6.67 given back before it), also when the server
  // stopped before saving them, and with two checks at once.
  const st = () => docs[`${S}/calls/L-0001`].stopped, { givers: _g, gifts: _x, ...bare } = st();
  docs[`${S}/calls/L-0001`].stopped = { ...bare, doneAt: null };
  await Promise.all([cs.runStop('demo', 'L-0001'), cs.finishStops('demo')]);
  assert.deepStrictEqual([st().givers, st().gifts, !!st().doneAt, [1, 2].map((n) => M(n).credit)], [2, 33.33, true, [770, 770]]);
});
