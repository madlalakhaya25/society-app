// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.101.0: a joining fees group (joinfees.js, adminjoinfees.js): bank deposits with no payer and joining fees with no bank line kept together
// under one name, without saying which is whose. What may be in one; the honest sum; two admins, never Claude; take one out, undo; it is not
// bank proof; every other place that would use a line or a payment in it says no; and Bank and fixes still adds up to the gap to the cent.
// With the small in-memory store. All data is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import { heldIn, keptIn, sumOf, sumWords, overWords, payWhy, lineWhy, cleanGroup, groupsOf } from '../../supabase/functions/api/lib/joinfees.js';
import { adminJoinFees, adminJoinFeesAsk } from '../../supabase/functions/api/lib/adminjoinfees.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminTiePutBack, adminTieAsk, adminBankGap, adminAutoTie } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminSettleLines } from '../../supabase/functions/api/lib/money.js';
import { adminDepositAssign } from '../../supabase/functions/api/lib/adminpay.js';
import { adminCashBatch } from '../../supabase/functions/api/lib/admincash.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { cashFeeSync } from '../../supabase/functions/api/lib/admincashfee.js';
import { cashFeePlan } from '../../supabase/functions/api/lib/cashfees.js';
import { bankGap } from '../../supabase/functions/api/lib/bankgap.js';
import { bankLineNos } from '../../supabase/functions/api/lib/banked.js';
import { inCheck } from '../../supabase/functions/api/lib/moneyin.js';
import { moveCheck } from '../../supabase/functions/api/lib/bankrepair.js';
import { lineBusy } from '../../supabase/functions/api/lib/bankfix.js';
import { topUpPlan } from '../../supabase/functions/api/lib/topup.js';
import { notSeenInBank } from '../../supabase/functions/api/lib/nightcheck.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';

const CASH = 'CASH DEPOSIT INVENTEDTOWN', EFT = 'PAYMENT RECEIVED INVENTED', ST = { id: 's', from: '2026-11-01', to: '2026-11-30', opening: 1000 };
let bal = 100000;
const line = (amount, desc = CASH, d = '2026-11-10', more = {}) => { bal += Math.round(amount * 100); const l = { d, desc, in: amount, out: 0, fee: 0, bal: bal / 100 }; return { ...l, key: lineKey(l), ...more }; };
const pay = (i, more = {}) => ({ no: `P-${String(i).padStart(4, '0')}`, bp: `BP-${String(i).padStart(4, '0')}`, amount: 65, items: ['REG'], applied: { paid: ['REG'] }, paidOn: '2026-11-12', status: 'confirmed', method: 'Cash to an admin', ...more });
const ent = (p) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp });
const asLines = (l) => l.map((x) => ({ amount: x.in, desc: x.desc }));
/** 11 deposits, R895 (two are transfers), and 17 joining fees, R1,105: the owner's situation with invented records. */
const eleven = () => [line(140), line(140), line(65, EFT), line(65, EFT), line(65), ...[1, 2, 3, 4, 5, 6].map((i) => line(70, CASH, `2026-11-${10 + i}`))];
const seventeen = () => Array.from({ length: 17 }, (_, i) => pay(i + 1));

/* ---------------- the rules ---------------- */

test('how many joining fees a line can hold: R65 and R70 one, R130 to R140 two; never a part of one', () => {
  assert.deepStrictEqual([65, 70, 130, 135, 140, 195, 210].map((a) => heldIn(a, 65)), [1, 1, 2, 2, 2, 3, 3]);
  for (const a of [0, 5, 64.99, 75, 80, 129, 145, 150, 1300]) assert.strictEqual(heldIn(a, 65), 0, `R${a}`);
  assert.strictEqual(heldIn(65, 0), 0, 'no joining fee: nothing fits');
  assert.deepStrictEqual([keptIn({ amount: 70, desc: CASH }, 65), keptIn({ amount: 140, desc: 'ATM DEPOSIT INVENTED' }, 65), keptIn({ amount: 130, desc: CASH }, 65)], [500, 500, 0], 'R5 a line at most');
  assert.strictEqual(keptIn({ amount: 70, desc: EFT }, 65), 0, 'a transfer keeps none');
});

test('the sum says what is not covered, to the cent', () => {
  const s = sumOf(asLines(eleven()), seventeen(), 65);
  assert.deepStrictEqual(s, { lines: 11, bank: 89500, held: 13, pays: 17, app: 110500, short: 4, over: 0, kept: 4000, more: 1000, fee: 6500 });
  assert.strictEqual(sumWords(s), '11 deposits, R895. 17 joining fees, R1,105. At least 4 fees (R260) are not covered by these deposits.');
  assert.match(overWords(s), /R40 more .* cash deposit fee .* R10 more on a line is not a cash deposit fee/);
  assert.strictEqual(sumWords(sumOf([{ amount: 130, desc: CASH }], [pay(1), pay(2)], 65)), '1 deposit, R130. 2 joining fees, R130. These deposits can hold all of these fees.');
  assert.strictEqual(sumWords(sumOf([{ amount: 130, desc: CASH }], [pay(1)], 65)), '1 deposit, R130. 1 joining fee, R65. At least 1 fee (R65) in these deposits is not in the app.');
});

test('only a confirmed joining fee alone, with no bank line, and a free line of whole fees, both in the dates', () => {
  const o = { fee: 65, from: '2026-11-01', to: '2026-11-30' };
  assert.strictEqual(payWhy(pay(1), o), '');
  for (const [p, re] of [[pay(1, { status: 'to-check' }), /not confirmed/], [pay(1, { items: ['REG', 'L-0001'], amount: 140 }), /only the joining fee/], [pay(1, { applied: { paid: ['REG'], credit: 5 } }), /only the joining fee/],
    [pay(1, { applied: { paid: ['L-0001'] } }), /only the joining fee/], [pay(1, { topUpOf: 'P-0009' }), /only the joining fee/], [pay(1, { joinGroup: 'JF-0001' }), /in JF-0001/], [pay(1, { paidOn: '2026-12-01' }), /outside the dates/]]) assert.match(payWhy(p, o), re);
  assert.strictEqual(payWhy(pay(1, { joinGroup: 'JF-0001' }), { ...o, mine: 'JF-0001' }), '');
  assert.match(payWhy(pay(1), { ...o, lineNos: new Set(['P-0001']) }), /bank line already/);
  assert.match(payWhy(pay(1), { ...o, inBatch: new Map([['P-0001', 'CB-1001']]) }), /CB-1001/);
  assert.match(payWhy(pay(1, { paidOn: '2026-12-02' }), { fee: 65, from: '2026-11-01', to: '2026-12-31' }), /outside the dates/, 'never after 30 November');
  assert.strictEqual(lineWhy(line(130), o), '');
  assert.match(lineWhy(line(75), o), /cannot be made of whole joining fees/);
  assert.match(lineWhy({ ...line(65), in: 0, out: 65 }, o), /not money in/);
  assert.match(lineWhy(line(65, CASH, '2026-12-01'), { ...o, to: '2026-12-31' }), /outside the dates/);
  const good = { name: 'November 2026 joining fees', from: '2026-11-01', to: '2026-11-30', keys: [line(65).key], payNos: ['P-0001'] };
  assert.ok(!cleanGroup(good).error);
  for (const bad of [{ name: 'x' }, { name: '<b>November</b>' }, { to: '2026-12-01' }, { from: '2026-11-30', to: '2026-11-01' }, { keys: [] }, { payNos: [] }, { keys: ['nope'] }]) assert.ok(cleanGroup({ ...good, ...bad }).error, JSON.stringify(bad));
});

/* ---------------- Bank and fixes ---------------- */

const tieOf = (l) => ({ key: l.key, d: l.d, amount: l.in, desc: l.desc, payNos: [], joinGroup: 'JF-0001', joinName: 'November', joinFee: 65 });
const gapOf = (lines, pays, more = [], out = []) => bankGap({ statement: { ...ST, closing: 1000 + [...lines, ...out].reduce((t, l) => t + l.in, 0) }, lines: [...lines, ...out], entries: [...pays.map(ent), ...more], payments: pays, ties: lines.map(tieOf) });
const inG = (pays) => pays.map((p) => ({ ...p, joinGroup: 'JF-0001' }));

test('one row under its own title, something to do, and the groups still add up to the gap', () => {
  const L = eleven(), P = inG(seventeen()), g = gapOf(L, P);
  assert.deepStrictEqual(g.groups.map((x) => [x.id, x.fix, x.count, x.net]), [['joinFees', true, 1, 89500 - 110500]]);
  assert.deepStrictEqual([g.sum, g.apart], [-21000, -21000]);
  const row = g.groups[0].rows[0];
  assert.deepStrictEqual([row.amount, row.keys.length, row.refs.length, row.join.bps.length, row.join.short], [26000, 11, 17, 17, 4]);
  assert.match(row.why, /At least 4 fees \(R260\) are not covered/);
  // A free line and a free payment beside it stay where they were.
  const more = line(75), g2 = bankGap({ statement: { ...ST, closing: 1000 + 895 + 75 }, lines: [...L, more], entries: [...P, pay(30)].map(ent), payments: [...P, pay(30)], ties: L.map(tieOf) });
  assert.strictEqual(g2.sum, g2.apart);
  assert.deepStrictEqual(g2.groups.map((x) => x.id).sort(), ['joinFees', 'notSeen', 'unknown']);
});

test('uncovered fees are never hidden by the R5s: 13 deposits of R70 (R910) and 14 fees (R910) are R0 apart and still to do', () => {
  const g = gapOf(Array.from({ length: 13 }, () => line(70)), inG(Array.from({ length: 14 }, (_, i) => pay(i + 1))));
  assert.deepStrictEqual([g.apart, g.sum, g.fixGroups, g.groups[0].id, g.groups[0].rows[0].amount], [0, 0, 1, 'joinFees', 6500]);
  const over = gapOf([line(130)], inG([pay(1)]));
  assert.deepStrictEqual([over.groups[0].id, over.groups[0].fix], ['joinFees', true], 'more fees in the deposits than in the app is something to do too');
});

test('all covered: explained; with the R5 booked nothing is left; part of it in another statement is said', () => {
  const L = [line(70), line(130), line(70, EFT)], P = inG([1, 2, 3, 4].map((i) => pay(i))), g = gapOf(L, P);
  assert.deepStrictEqual(g.groups.map((x) => [x.id, x.fix, x.net]), [['joinDone', false, 1000]]);
  const plan = cashFeePlan({ bankLines: L, statementLines: L.map(tieOf), payments: P });
  assert.deepStrictEqual(plan.fees.map((f) => [f.key, f.amount]), [[L[0].key, 5]], 'only the cash line; never the transfer');
  const h = gapOf(L, P, plan.add);
  assert.deepStrictEqual([h.apart, h.sum, h.groups[0].id], [500, 500, 'joinDone'], 'the transfer\'s R5 is all that is left');
  const far = bankGap({ statement: { ...ST, closing: 1070 }, lines: [L[0]], entries: P.map(ent), payments: P, ties: L.map(tieOf) });
  assert.match(far.groups[0].rows[0].why, /2 of them are in another statement/);
  assert.strictEqual(far.sum, far.apart);
});

test('100 invented months: the groups add up to the gap to the cent, whatever is in the group', () => {
  let x = 11; const r = () => { x = (x * 48271) % 2147483647; return x / 2147483647; }, pick = (a) => a[Math.floor(r() * a.length)];
  for (let n = 0; n < 100; n++) {
    const L = Array.from({ length: 1 + Math.floor(r() * 9) }, () => line(pick([65, 70, 130, 135, 140]), pick([CASH, CASH, EFT]))), P = inG(Array.from({ length: 1 + Math.floor(r() * 12) }, (_, i) => pay(i + 1)));
    const out = Array.from({ length: Math.floor(r() * 4) }, () => line(pick([65, 75, 500]), EFT)), fees = r() < 0.5 ? cashFeePlan({ bankLines: L, statementLines: L.map(tieOf), payments: P }).add : [];
    const g = gapOf(L, P, fees, out), s = groupsOf(L.map(tieOf), P).get('JF-0001').sum, row = g.groups.find((y) => /^join/.test(y.id));
    assert.strictEqual(g.sum, g.apart, `month ${n}`);
    assert.strictEqual(row.fix, s.held !== s.pays, `month ${n}: explained only when all is covered`);
    assert.strictEqual(row.count, 1);
  }
});

/* ---------------- the server ---------------- */

const S = 'societies/demo';
let docs, L, P;
const as = (who, data = {}) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);
const fees = () => of('ledger').filter((e) => e.kind === 'cashFee');
const ask = (who, data) => adminJoinFeesAsk(as(who, { reason: 'Before the app kept references', ...data }));
const decide = (who, no, decision = 'confirmed', more = {}) => adminFixDecide(as(who, { no, decision, ...more }));
const want = (keys = L.map((l) => l.key), payNos = P.map((p) => p.no), more = {}) => ({ name: 'November 2026 joining fees', from: '2026-11-01', to: '2026-11-30', keys, payNos, ...more });
const made = async (...a) => { const r = await ask('one', { op: 'make', ...want(...a) }); await decide('two', r.no); return docs[`${S}/joinGroups/JF-0001`]; };
const change = async (keys, payNos) => { const r = await ask('two', { op: 'change', no: 'JF-0001', ...want(keys, payNos) }); return decide('one', r.no); };
/** Only the group, its marks, the counters, requests and the log may change: everything else as it was. */
const rest = () => JSON.stringify(Object.entries(docs).filter(([k]) => !/\/(joinGroups|statementLines|fixes|fixRuns|log|private|counters|stats)\//.test(k)).map(([k, v]) => { const { joinGroup, nextJoinGroup, nextFix, ...y } = v; return [k, y]; }));

test.beforeEach(() => {
  L = [line(140), line(70), line(65, EFT), line(130)]; P = [1, 2, 3, 4, 5, 6, 7].map((i) => pay(i));
  const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/boss@test.local`]: adm('boss', { super: true }), [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/small@test.local`]: adm('small', { role: 'limited' }),
    ...Object.fromEntries(L.map((l) => [`${S}/bankLines/${l.key}`, l])),
    ...Object.fromEntries(P.flatMap((p) => [[`${S}/payments/${p.no}`, p], [`${S}/ledger/pay-${p.no}`, ent(p)], [`${S}/members/${p.bp}`, { bp: p.bp, name: 'Invented', status: 'active', regFee: { status: 'paid', amount: 65 }, levies: {} }]])),
  };
  env.db = memDb(docs); env.waitUntil = null; env.secret = async () => 'unit-test-pepper';
});

test('one full admin asks, a different one approves; only the records change', async () => {
  const was = rest(), r = await ask('one', { op: 'make', ...want() });
  assert.ok(r.waiting);
  assert.match(of('fixes')[0].summary, /New group "November 2026 joining fees"\. 4 deposits, R405\. 7 joining fees, R455\. At least 1 fee \(R65\) is not covered/);
  assert.strictEqual(of('joinGroups').length + of('statementLines').length, 0, 'nothing yet');
  await assert.rejects(decide('one', r.no), /different/i);
  await assert.rejects(ask('small', { op: 'make', ...want() }), /full admin/i);
  await decide('two', r.no);
  const g = docs[`${S}/joinGroups/JF-0001`];
  assert.deepStrictEqual([g.status, g.keys.length, g.payNos.length, g.fee, g.rev], ['on', 4, 7, 65, 1]);
  assert.deepStrictEqual(of('statementLines').map((t) => [t.payNos.length, t.joinGroup, t.joinFee]), L.map(() => [0, 'JF-0001', 65]));
  assert.ok(of('payments').every((p) => p.joinGroup === 'JF-0001'));
  assert.strictEqual(rest(), was, 'no money, member, fee status or ledger entry changed');
  assert.ok(of('log').some((l) => l.action === 'Joining fees group made' && /P-0007/.test(l.details)));
  const page = await adminJoinFees(as('one'));
  assert.match(page.groups[0].words, /^4 deposits, R405\. 7 joining fees, R455\./);
  assert.deepStrictEqual([page.free.lines, page.free.pays], [[], []]);
});

test('a super admin alone only while that is switched on; Claude never', async () => {
  assert.ok((await ask('boss', { op: 'make', ...want() })).waiting);
  await assert.rejects(decide('boss', of('fixes')[0].no), /different/i);
  await decide('one', of('fixes')[0].no, 'rejected', { note: 'Start again' });
  docs[`${S}/admins/boss@test.local`].notMember = true;
  docs[S].superAlone = { on: true, by: 'Admin boss' };
  await ask('boss', { op: 'make', ...want() });
  if (!of('joinGroups').length) await decide('boss', of('fixes').at(-1).no);
  assert.strictEqual(of('joinGroups').length, 1);
  const KEY = 'unit-test-robot-key-not-a-secret-0123456789';
  env.robotKeyHash = await robot.keyHash(KEY);
  for (const fn of ['adminJoinFees', 'adminJoinFeesAsk']) {
    const res = await handle(new Request('http://x/api', { method: 'POST', headers: { 'x-robot-key': KEY, 'content-type': 'application/json' }, body: JSON.stringify({ fn, data: { sid: 'demo', op: 'undo', no: 'JF-0001', reason: 'robot try' } }) }));
    assert.strictEqual(res.status, 403, fn);
  }
});

test('never with the asking or approving admin\'s own membership\'s payment', async () => {
  docs[`${S}/admins/one@test.local`].bp = 'BP-0001'; docs[`${S}/admins/two@test.local`].bp = 'BP-0002';
  await assert.rejects(ask('one', { op: 'make', ...want() }), /own membership/i);
  const r = await ask('one', { op: 'make', ...want(undefined, ['P-0002', 'P-0003']) });
  await assert.rejects(decide('two', r.no), /own membership/i);
  await decide('boss', r.no);
  const row = (await adminJoinFees(as('one'))).free.pays.find((p) => p.no === 'P-0001');
  assert.deepStrictEqual([row.tick, /Your own membership/.test(row.hint)], [false, true]);
});

test('what does not fit is refused, and is not offered', async () => {
  const bad = line(75), late = line(65, CASH, '2026-12-03'), noted = line(65), parked = line(65, CASH, '2026-11-11', { park: { note: 'invented' } }), hand = line(65, CASH, '2026-11-11', { handTie: { entry: 'crd-1' } });
  for (const l of [bad, late, noted, parked, hand]) docs[`${S}/bankLines/${l.key}`] = l;
  docs[`${S}/statementLines/${noted.key}`] = { key: noted.key, payNos: [], note: 'invented' };
  docs[`${S}/payments/P-0020`] = pay(20, { items: ['L-0001'], amount: 75, applied: { paid: ['L-0001'] } });
  docs[`${S}/payments/P-0021`] = pay(21, { status: 'to-check' });
  const page = await adminJoinFees(as('one'));
  assert.deepStrictEqual(page.free.lines.map((l) => l.key).sort(), L.map((l) => l.key).sort());
  assert.deepStrictEqual(page.free.pays.map((p) => p.no), P.map((p) => p.no));
  assert.ok(page.free.pays.every((p) => p.tick), 'all that fit are ticked');
  for (const [l, re] of [[bad, /whole joining fees/], [late, /outside the dates/], [noted, /tied or has a note/], [parked, /parked/], [hand, /by hand/]]) await assert.rejects(ask('one', { op: 'make', ...want([l.key]) }), re);
  await assert.rejects(ask('one', { op: 'make', ...want(undefined, ['P-0020']) }), /P-0020 did not pay only the joining fee/);
  await assert.rejects(ask('one', { op: 'make', ...want(undefined, ['P-0021']) }), /P-0021/);
  await assert.rejects(ask('one', { op: 'make', ...want(undefined, undefined, { to: '2026-12-31' }) }), /30 Nov 2026/);
});

test('changed meanwhile: the approval is refused and nothing is saved; the same request twice makes one group', async () => {
  const r = await ask('one', { op: 'make', ...want() });
  docs[`${S}/statementLines/${L[0].key}`] = { key: L[0].key, payNos: ['P-0050'], how: 'admins' };
  await assert.rejects(decide('two', r.no), /tied or has a note already/);
  assert.strictEqual(of('joinGroups').length, 0);
  assert.ok(of('payments').every((p) => !p.joinGroup));
  delete docs[`${S}/statementLines/${L[0].key}`];
  const two = await Promise.allSettled([decide('two', r.no), decide('boss', r.no)]);
  assert.ok(two.some((x) => x.status === 'fulfilled'));
  assert.strictEqual(of('joinGroups').length, 1);
  assert.strictEqual(of('statementLines').length, 4);
});

test('two asks for the same line or payment: the second is refused while the first waits; a group already changed is not changed from an old request', async () => {
  await ask('one', { op: 'make', ...want([L[0].key], ['P-0001', 'P-0002']) });
  await assert.rejects(ask('two', { op: 'make', ...want([L[1].key], ['P-0001']) }), /already|waits/i);
  assert.match((await adminJoinFees(as('two'))).free.pays[0].hint, /Already asked by Admin one/);
  await decide('two', of('fixes')[0].no);
  const c = await ask('one', { op: 'change', no: 'JF-0001', ...want([L[0].key], ['P-0001', 'P-0003']) });
  docs[`${S}/joinGroups/JF-0001`].rev = 9;
  await assert.rejects(decide('two', c.no), /was changed since/);
});

test('take one out when its owner is found: that line and that payment are free, and tie as always; undo frees the rest', async () => {
  await made();
  await change(L.slice(0, 3).map((l) => l.key).concat(L[3].key).filter((k) => k !== L[1].key), P.slice(1).map((p) => p.no));
  assert.ok(!docs[`${S}/statementLines/${L[1].key}`]);
  assert.strictEqual(docs[`${S}/payments/P-0001`].joinGroup, null);
  assert.deepStrictEqual([docs[`${S}/joinGroups/JF-0001`].rev, docs[`${S}/joinGroups/JF-0001`].edits.length, of('statementLines').length], [2, 1, 3]);
  const t = await adminTieAsk(as('one', { ties: [{ keys: [L[1].key], payNos: ['P-0001'] }], reason: 'The slip shows it' }));
  assert.strictEqual(t.asked, 1, JSON.stringify(t));
  await decide('two', of('fixes').at(-1).no);
  assert.deepStrictEqual(docs[`${S}/statementLines/${L[1].key}`].payNos, ['P-0001']);
  const u = await ask('one', { op: 'undo', no: 'JF-0001' });
  await decide('two', u.no);
  assert.deepStrictEqual([docs[`${S}/joinGroups/JF-0001`].status, of('statementLines').length, of('payments').filter((p) => p.joinGroup).length], ['undone', 1, 0]);
  await assert.rejects(ask('one', { op: 'undo', no: 'JF-0001' }), /undone already/);
});

test('it is not bank proof, and members never see it', async () => {
  await made();
  assert.strictEqual(bankLineNos([], of('statementLines')).size, 0);
  const seen = notSeenInBank({ payments: [pay(1, { joinGroup: 'JF-0001', method: 'EFT / app' })], statementLines: of('statementLines'), deposits: [], statements: [{ from: ST.from, to: ST.to }] }, Date.parse('2026-12-27'));
  assert.strictEqual(seen.payments.length, 1, 'still not seen in the bank');
  assert.doesNotMatch(readFileSync(new URL('../../supabase/functions/api/lib/reads.js', import.meta.url), 'utf8'), /join(Group|Fee)/, 'a member\'s payment is a list of allowed fields, and this is not one');
});

test('every other place that uses a free line or a payment with no line says no, in plain words', async () => {
  await made();
  const p = docs[`${S}/payments/P-0001`], t = docs[`${S}/statementLines/${L[1].key}`];
  await assert.rejects(adminTiePutBack(as('one', { key: L[1].key })), /in the joining fees group JF-0001/);
  await assert.rejects(adminSettleLines(as('one', { undo: L[1].key })), /./);
  assert.ok(docs[`${S}/statementLines/${L[1].key}`], 'still there');
  await adminSettleLines(as('one', { lines: [{ key: L[1].key, d: L[1].d, desc: CASH, amount: 70, note: 'over it' }] })).catch(() => null);
  assert.strictEqual(docs[`${S}/statementLines/${L[1].key}`].joinGroup, 'JF-0001', 'never written over');
  const free = line(65); docs[`${S}/bankLines/${free.key}`] = free;
  const tie = await adminTieAsk(as('one', { ties: [{ keys: [free.key], payNos: ['P-0001'] }], reason: 'Try' })).catch((e) => ({ asked: 0, refused: [{ why: e.message }] }));
  assert.strictEqual(tie.asked, 0); assert.match(tie.refused[0].why, /joining fees group/);
  const n = of('statementLines').length;
  await adminAutoTie(as('one'));
  assert.strictEqual(of('statementLines').length, n, 'the app ties nothing of it');
  await assert.rejects(adminCashBatch(as('one', { op: 'make', payNos: ['P-0001'], day: '2026-11-20' })), /joining fees group|not found/);
  await assert.rejects(adminUndoPayment(as('boss', { no: 'P-0001', reason: 'Paid by mistake', dry: true })), /Take it out there first .* then undo it/);
  docs[`${S}/deposits/old1`] = { id: 'old1', date: L[1].d, amount: 70, desc: 'invented', status: 'open' }; // typed by hand before the statements were saved
  await assert.rejects(adminDepositAssign(as('one', { id: 'old1', bp: 'BP-0001', items: ['REG'] })), /joining fees group JF-0001/);
  assert.match(lineBusy({ tie: t, line: L[1] }), /joining fees group/);
  assert.match(topUpPlan({ p, payments: [p], statementLines: [], bankLines: [], deposits: [] }).stop || '', /joining fees group/);
  assert.match(moveCheck({ kind: 'move', lineKey: free.key, fromPayNo: 'P-0090', toPayNo: 'P-0001' }, { lines: [{ key: free.key, amount: 65, payNos: ['P-0090'] }], pays: new Map([['P-0001', p], ['P-0090', pay(90)]]) }).why, /joining fees group/);
  assert.match(JSON.stringify(inCheck({ items: [{ key: L[1].key, part: 'in' }], amount: 70 }, { line: L[1], lineTie: t })), /joining fees group/);
});

test('the R5: added once the group is approved and the switch is on, taken back when the line leaves it', async () => {
  await made();
  assert.deepStrictEqual(fees(), [], 'the switch is off');
  docs[S].cashFees = { on: true, by: 'Admin boss' };
  await cashFeeSync('demo');
  assert.deepStrictEqual(fees().map((e) => [e.line, e.amount]).sort(), [[L[0].key, 5], [L[1].key, 5]].sort(), 'R140 and R70 in cash: R5 each');
  await change([L[1], L[2], L[3]].map((l) => l.key), P.map((p) => p.no));
  assert.deepStrictEqual(fees().filter((e) => e.line === L[0].key).map((e) => e.amount), [5, -5], 'taken back by itself');
  await cashFeeSync('demo');
  assert.strictEqual(fees().length, 3, 'and only once');
});

test('Bank and fixes shows the group as one row to do', async () => {
  await made();
  docs[`${S}/stats/statements`] = { list: [{ from: ST.from, to: ST.to, opening: 1000, closing: 1405 }] };
  docs[`${S}/bankStatements/${ST.from}_${ST.to}`] = { id: `${ST.from}_${ST.to}`, from: ST.from, to: ST.to, keys: L.map((l) => l.key), count: 4 };
  const { gap } = await adminBankGap(as('one'));
  assert.deepStrictEqual([gap.apart, gap.sum, gap.groups.map((g) => [g.id, g.count])], [-5000, -5000, [['joinFees', 1]]]);
  assert.strictEqual(gap.head.ok, false);
});

/* ---------------- the page ---------------- */

test('the page says the same sum as the server, and shows what waits, what fits and the groups', async () => {
  const BROWSER = ['location', 'localStorage', 'sessionStorage', 'document', 'window', 'history', 'navigator', 'addEventListener', 'matchMedia', 'getComputedStyle', 'MutationObserver'], any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator] : k === 'then' ? undefined : any()), apply: () => any(), construct: () => any(), set: () => true });
  for (const k of BROWSER) Object.defineProperty(globalThis, k, { value: /Storage/.test(k) ? { getItem: () => null, setItem() {}, removeItem() {} } : k === 'location' ? { hash: '', search: '', pathname: '/', hostname: 'localhost', href: 'http://localhost/', origin: 'http://localhost' } : any(), configurable: true, writable: true });
  const timers = { setInterval: globalThis.setInterval, setTimeout: globalThis.setTimeout };
  for (const k of Object.keys(timers)) globalThis[k] = (...a) => { const t = timers[k](...a); if (t.unref) t.unref(); return t; };
  await import('../../web/admin/app.js');
  const web = await import('../../web/admin/joinfees.js');
  for (const [n, k] of [[11, 17], [11, 13], [11, 12], [1, 1], [11, 1]]) {
    const l = eleven().slice(0, n), p = seventeen().slice(0, k);
    assert.strictEqual(web.sumLine(l.map((x) => ({ amount: x.in * 100, holds: heldIn(x.in, 65) })), p.map(() => ({ amount: 6500 })), 6500), sumWords(sumOf(asLines(l), p, 65)));
  }
  const r0 = await adminJoinFees(as('one')), form = web.formHtml(r0);
  assert.strictEqual(form.match(/ checked/g).length, L.length + P.length);
  assert.match(form, /November 2026 joining fees/);
  await ask('one', { op: 'make', ...want() });
  assert.match(web.pageHtml(await adminJoinFees(as('two'))), /Waits for a second admin/);
  await decide('two', of('fixes')[0].no);
  const html = web.pageHtml(await adminJoinFees(as('two')));
  assert.match(html, /msg warn">4 deposits, R405/); assert.match(html, /data-bp="BP-0007"/); assert.match(html, /data-jfundo="JF-0001"/);
  assert.doesNotMatch(html, /matched|explained/i);
  assert.match(readFileSync(new URL('../../web/admin/app.js', import.meta.url), 'utf8'), /v === 'joinfees'/);
});
