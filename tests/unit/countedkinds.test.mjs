// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0 (WO-09): the two kinds that let Claude finish what only a person could before. undoCounted: a confirmed payment that is not in
// the bank, or whose bank line is another member's. pairCorrection: money out that only corrects payments counted too high. Every payment
// is confirmed, tied and undone by the app's own calls, both ways it writes a tie (at the confirm, and later by two admins). Every name,
// number and amount is invented (cases/build.mjs).
import test from 'node:test';
import assert from 'node:assert';
import { as, at, bank, call, CASH, eft, entry, fromStore, kase, member, pay, S, ST, store, tie, TO } from './cases/build.mjs';
import { handCredit, oneSlipTwice, wrongLine } from './cases/money.mjs';
import { LIKELY, PROOF } from './evidence.mjs';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as C from '../../supabase/functions/api/lib/paircorrection.js';
import * as U from '../../supabase/functions/api/lib/undocounted.js';
import * as E from '../../supabase/functions/api/lib/propeffect.js';
import '../../supabase/functions/api/lib/app.js'; // every kind is registered
import { adminBankGap, adminTieAsk, adminTiePutBack } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminOtherAdd, adminOtherDecide } from '../../supabase/functions/api/lib/money.js';
import { adminOtherUndo } from '../../supabase/functions/api/lib/adminotherundo.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminBankRepair, adminBankRepairSuggest } from '../../supabase/functions/api/lib/adminbankrepair.js';
import { adminProposalAdd, adminProposalDecide, adminProposalOpen, adminProposalPutBack } from '../../supabase/functions/api/lib/adminproposals.js';
import { adminApprovalOpen, adminApprovals } from '../../supabase/functions/api/lib/adminapprovals.js';
import { ledgerCheck } from '../../supabase/functions/api/lib/ledger.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';

const A = 'BP-9101', B = 'BP-9102';
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const propose = (data) => adminProposalAdd(robot({ evidence: PROOF, ...data }));
const errOf = (p) => p.then(() => '', (e) => String(e.message || e));
const clock = (t) => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-25T08:00:00Z') }); return () => t.mock.timers.tick(60e3); };
/** A case in the store with both kinds on; ok: the payments the app confirms: { 'P-9101': its line's key, or '' (typed reason: no line) }. */
async function world(k, tick, ok = {}) {
  const docs = store(k);
  docs[`${S}/private/proposals`] = { on: true, kinds: { undoCounted: { on: true }, pairCorrection: { on: true } } };
  for (const [no, lineKey] of Object.entries(ok)) { tick(); await adminDecidePayment(as('one', { no, decision: 'confirmed', handOk: true, ...(lineKey ? { lineKey } : { noLineWhy: 'invented: the line comes later' }) })); }
  tick();
  return docs;
}
async function tieLater(key, nos) { const r = await adminTieAsk(as('one', { ties: [{ keys: [key], payNos: nos }], reason: 'invented tie' })); await adminFixDecide(as('two', { no: r.no, decision: 'confirmed' })); }
/** A row Claude suggests in Bank line repairs, asked by the super admin and approved by another. */
async function repair(row) {
  const x = await adminBankRepairSuggest(robot({ rows: [row] }));
  assert.deepStrictEqual(x.refused, []);
  const dry = await adminBankRepair(as('super', { dryRun: true }));
  assert.deepStrictEqual(dry.hand.map((h) => h.why || h), []);
  const r = await adminBankRepair(as('super', { reason: 'invented check' }));
  await adminFixDecide(as('two', { no: r.no, decision: 'confirmed' }));
}
const gapNow = async () => (await adminBankGap(as('super', { id: ST }))).gap;
const groups = (g) => Object.fromEntries(g.groups.filter((x) => x.rows.length).map((x) => [x.id, x.net]));
const now = async (docs, bp) => ({ member: bp ? E.memberNow(docs[`${S}/members/${bp}`], docs[S], fromStore(docs, {}).calls) : null, sides: (await gapNow()).sides });
/** Accept (two), open what B must see (three) and confirm (three); what was shown before is what happened. */
async function yes(docs, r, opens, bp) {
  const e = docs[`${S}/proposals/${r.no}`].effect;
  await adminProposalDecide(as('two', { step: 'accept', no: r.no }));
  const first = await errOf(adminProposalDecide(as('three', { step: 'confirm', no: r.no })));
  assert.match(first, /open/i, 'B must open the evidence first');
  const seen = [];
  for (const what of opens) seen.push(await adminProposalOpen(as('three', { no: r.no, what })));
  await adminProposalDecide(as('three', { step: 'confirm', no: r.no }));
  assert.strictEqual(docs[`${S}/proposals/${r.no}`].status, 'confirmed');
  const after = await now(docs, bp);
  assert.deepStrictEqual(e.sides.after, after.sides, 'Bank vs app: shown is done');
  if (bp) assert.deepStrictEqual(e.member.after, after.member, 'the member: shown is done');
  return { seen, after };
}
const ledgerRight = (docs) => { const k = fromStore(docs, {}), c = ledgerCheck(k.entries, k.payments, [], { others: k.others }); assert.ok(c.ok, JSON.stringify(c)); };
const later = call(9002, '2026-11-24', { due: at('2026-12-01') });

/* ---------------- undoCounted ---------------- */

/** One payment not in the bank: the only line of the month is another member's, tied to their own payment. */
const notInBank = (more = {}, calls = [later]) => { const b = bank([['2026-11-19', eft(B), 75]]); return kase({ ...b, members: [member(A), member(B)], calls, ties: [tie(b.lines[0], ['P-9102'])],
  payments: [pay(9101, A, 75, '2026-11-15', { status: 'to-check', items: ['L-9002'], recordedBy: 'super@test.local', ...more }), pay(9102, B, 75, '2026-11-19')] }); };
const NIB = { kind: 'undoCounted', payNo: 'P-9101', code: 'bank', reason: 'no bank line of R75 in November' };
/** Confirmed the ordinary way: as it was before the app asked for a reason when there is no bank line. */
const plainConfirm = (docs, no) => { delete docs[`${S}/payments/${no}`].noLine; delete docs[`${S}/payments/${no}`].noLineWhy; };

test('undoCounted, not in the bank: undone as Reverse a payment does it, and both sides are even', async (t) => {
  const tick = clock(t), docs = await world(notInBank(), tick, { 'P-9101': '' });
  plainConfirm(docs, 'P-9101');
  assert.deepStrictEqual(groups(await gapNow()).notSeen, -7500);
  const r = await propose(NIB);
  assert.match(r.words, /^P-9101 BP-9101: R75 undone, not in the bank \(2026-11-\d\d to 2026-11-\d\d\)\. It cannot be put back; the payment can be recorded again$/);
  assert.ok(r.effect.some((l) => /owes nothing now, then R75 \(L-9002\)/.test(l)), r.effect.join(' '));
  const { after } = await yes(docs, r, ['statement'], A), p = docs[`${S}/payments/P-9101`];
  assert.deepStrictEqual([p.status, p.memberWhy, p.undoneReason, p.reversed.prop], ['undone', 'bank', 'the money is not in the bank', r.no]);
  assert.deepStrictEqual([after.member.owes, after.sides.bankMore, after.sides.appMore], [[{ no: 'L-9002', amount: 75 }], 0, 0]);
  assert.strictEqual(docs[`${S}/ledger/pay-P-9101`].amount, 75, 'the first entry stays');
  assert.strictEqual(docs[`${S}/ledger/pay-P-9101-undo`].amount, -75);
  ledgerRight(docs);
  // It cannot be put back, and it is never made twice.
  assert.match(await errOf(adminProposalPutBack(as('two', { no: r.no, reason: 'changed my mind' }))), /put back/i);
  assert.match(await errOf(adminProposalDecide(as('three', { step: 'confirm', no: r.no }))), /./);
  assert.strictEqual(Object.keys(docs).filter((k) => k.includes('/ledger/pay-P-9101')).length, 2);
});

test('undoCounted, not in the bank: undone after the statement ended, it is only timing there, not money to look for', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-03T08:00:00Z') });
  const docs = await world(notInBank({}, [call(9002, '2026-11-24', { due: at('2026-12-20') })]), () => t.mock.timers.tick(60e3), { 'P-9101': '' });
  plainConfirm(docs, 'P-9101');
  await yes(docs, await propose(NIB), ['statement'], A);
  assert.deepStrictEqual(groups(await gapNow()), { timing: -7500 });
});

/** A payment of A tied to the bank line that names B: tied by two admins later, or (as an old record) when it was captured. */
async function others(tick, { how = 'admins' } = {}) {
  const b = bank([['2026-11-12', eft(B), 75], ['2026-11-20', eft('BP-9103'), 75]]);
  const k = kase({ ...b, members: [member(A), member(B)], calls: [later], payments: [pay(9101, A, 75, '2026-11-12', { status: 'to-check', items: ['L-9002'] }), pay(9102, B, 75, '2026-11-12', { status: 'to-check', items: ['L-9002'] })] });
  const docs = await world(k, tick, { 'P-9101': '', 'P-9102': '' });
  plainConfirm(docs, 'P-9102');
  if (how === 'admins') await tieLater(b.lines[0].key, ['P-9101']); else docs[`${S}/statementLines/${b.lines[0].key}`] = tie(b.lines[0], ['P-9101'], { how });
  docs[`${S}/stats/roster`] = { list: [A, B].map((bp) => ({ bp, n: 'Made', s: `Up${bp.slice(-2)}` })) };
  return { docs, key: b.lines[0].key };
}
test("undoCounted, another member's money: then put back, given to the right member, and even with proposals and admins' ticks only", async (t) => {
  for (const how of ['admins', 'app']) {
    t.mock.timers.reset();
    const tick = clock(t), { docs, key } = await others(tick, { how });
    const r = await propose({ kind: 'undoCounted', payNo: 'P-9101', code: 'someone', lineKey: key, reason: 'bank line names BP-9102' });
    assert.deepStrictEqual(docs[`${S}/proposals/${r.no}`].target, { payNo: 'P-9101', bp: A, bps: [B] });
    await yes(docs, r, ['line'], A);
    const row = (await gapNow()).groups.find((g) => g.id === 'undone').rows[0];
    assert.deepStrictEqual([row.keys, row.undone, row.other], [[key], 'P-9101', true]);
    assert.match(row.todo, /never bring P-9101 back. Tap Put back/);
    tick();
    if (how === 'app') { // one step for the line: Claude suggests the move, a super admin asks, another admin approves
      await repair({ kind: 'move', payNo: 'P-9102', lineKey: key, fromPayNo: 'P-9101', toPayNo: 'P-9102', evidence: 'line names BP-9102' });
    } else { // or by hand on This statement: Put back, then the tie two admins make
      await adminTiePutBack(as('one', { key }));
      tick();
      await tieLater(key, ['P-9102']);
    }
    const g = groups(await gapNow());
    assert.deepStrictEqual([g.undone, g.notSeen, (await now(docs)).sides], [undefined, undefined, { bankMore: 7500, appMore: 0, explained: 0 }], `${how}: only the R75 of BP-9103, which nobody recorded, is left`);
    ledgerRight(docs);
  }
});

test('undoCounted refuses, and says why', async (t) => {
  const tick = clock(t);
  let docs = await world(notInBank(), tick, { 'P-9101': '' });
  assert.match(await errOf(propose(NIB)), /confirmed with no bank line, and an admin said why/);
  plainConfirm(docs, 'P-9101');
  assert.match(await errOf(propose({ ...NIB, evidence: LIKELY })), /certain/, 'Claude must be certain');
  assert.match(await errOf(propose({ ...NIB, evidence: undefined })), /evidence/i);
  assert.match(await errOf(propose({ ...NIB, code: 'copy' })), /suggest-undo/);
  assert.match(await errOf(propose({ ...NIB, code: 'someone' })), /lineKey/);
  const p = docs[`${S}/payments/P-9101`], keep = structuredClone(p), try_ = async (more) => { Object.assign(p, more); const e = await errOf(propose(NIB)); for (const k of Object.keys(p)) delete p[k]; Object.assign(p, structuredClone(keep)); return e; };
  assert.match(await try_({ method: 'Cash to an admin', source: 'cash' }), /cash handed to an admin/);
  assert.match(await try_({ topUpOf: 'P-9100' }), /top-up of P-9100/);
  assert.match(await try_({ restored: { at: new Date() } }), /restored by two admins/);
  // Another payment of the same member and amount near it: that is a copy, for suggest-undo.
  docs[`${S}/payments/P-9110`] = pay(9110, A, 75, '2026-11-16');
  assert.match(await errOf(propose(NIB)), /looks like a copy of P-9110: use suggest-undo/);
  delete docs[`${S}/payments/P-9110`];
  // A free line of that amount, or no saved statement over all of its days.
  const free = bank([['2026-11-16', 'INVENTED PAYER', 75]]).lines[0];
  docs[`${S}/bankLines/${free.key}`] = free;
  assert.match(await errOf(propose(NIB)), /may be this money/);
  delete docs[`${S}/bankLines/${free.key}`];
  p.paidOn = TO;
  assert.match(await errOf(propose(NIB)), /do not hold every day/);
  p.paidOn = keep.paidOn;
  // Owing a contribution past its due time would put support on hold for days already past: an admin decides.
  Object.assign(docs[`${S}/calls/L-9002`], { openedAt: at('2026-11-08'), due: at('2026-11-16') });
  assert.match(await errOf(propose(NIB)), /past its due time/);
});

test('undoCounted: release 2 refuses first, in its own words; the approver is never the member it is about, nor the other member', async (t) => {
  const f = { p: { no: 'P-9101', bp: A, status: 'confirmed', amount: 75, paidOn: '2026-11-15' }, member: member(A), reverse: { ok: false, refuse: 'A reason of the reverse plan.' },
    statements: [{ from: '2026-11-01', to: '2026-11-30', count: 1, keys: ['x'] }] };
  assert.deepStrictEqual(U.countedPlan({ target: { payNo: 'P-9101' }, change: { code: 'bank' } }, f).why, 'A reason of the reverse plan.');
  const tick = clock(t), { docs, key } = await others(tick), r = await propose({ kind: 'undoCounted', payNo: 'P-9101', code: 'someone', lineKey: key, reason: 'bank line names BP-9102' });
  await adminProposalDecide(as('two', { step: 'accept', no: r.no }));
  assert.match(await errOf(adminProposalDecide(as('two', { step: 'confirm', no: r.no }))), /./);
  docs[`${S}/admins/three@test.local`].bp = B;
  assert.match(await errOf(adminProposalOpen(as('three', { no: r.no, what: 'line' })).then(() => adminProposalDecide(as('three', { step: 'confirm', no: r.no })))), /own membership/i);
  assert.strictEqual(docs[`${S}/payments/P-9101`].status, 'confirmed');
});

/* ---------------- pairCorrection ---------------- */

/** Two payments captured as R150 each for lines of R75, and one money out of R150 an admin recorded to put it right. */
async function tooHigh(tick, { far = false, how = 'admins', out = 150 } = {}) {
  const b = bank([['2026-11-10', eft(A), 75], ['2026-11-12', eft(B), 75]]);
  const k = kase({ ...b, members: [member(A), member(B)], calls: [call(9001, '2026-11-08')], payments: [pay(9101, A, 150, '2026-11-10', { status: 'to-check' }), pay(9102, B, 150, '2026-11-12', { status: 'to-check' })] });
  const docs = await world(k, tick, { 'P-9101': '', 'P-9102': '' });
  b.lines.forEach((l, i) => { docs[`${S}/statementLines/${l.key}`] = tie(l, [`P-910${i + 1}`], { how }); }); // tied when it was captured so
  const o = await adminOtherAdd(as('one', { dir: 'out', amount: out, day: far ? '2026-10-30' : '2026-11-25', reason: 'Correction: captured too high', bankRef: 'none' }));
  tick();
  await adminOtherDecide(as('two', { no: o.no, decision: 'confirmed' }));
  tick();
  return { docs, no: o.no, keys: b.lines.map((l) => l.key).sort() };
}
const PAIR = { kind: 'pairCorrection', payNos: ['P-9102', 'P-9101'], reason: 'captured R75 too much' };

test('pairCorrection: the same mistake on both sides becomes explained; no ledger entry; put back by two admins', async (t) => {
  const tick = clock(t), { docs, no, keys } = await tooHigh(tick), before = await gapNow(), entries = Object.keys(docs).filter((k) => k.includes('/ledger/')).length;
  assert.deepStrictEqual([groups(before).differs, groups(before).outApp], [-15000, 15000]);
  const r = await propose({ ...PAIR, no });
  assert.strictEqual(r.words, `${no}: R150 money out paired with P-9101, P-9102, counted R150 too high`);
  const { seen, after } = await yes(docs, r, ['line']);
  assert.deepStrictEqual([seen[0].line.key, ...seen[0].more.map((l) => l.key)], keys, 'B sees the bank line of every payment');
  assert.deepStrictEqual(after.sides, { bankMore: 0, appMore: 0, explained: 0 });
  assert.deepStrictEqual(docs[`${S}/others/${no}`].corrects.payNos, ['P-9101', 'P-9102']);
  assert.strictEqual(Object.keys(docs).filter((k) => k.includes('/ledger/')).length, entries, 'records only');
  // While paired it is not undone as other money, and it is in one pair only.
  assert.match(await errOf(adminOtherUndo(as('one', { no, reason: 'recorded by mistake' }))), /paired with P-9101, P-9102/);
  assert.match(await errOf(propose({ ...PAIR, no })), /already paired/);
  const ask = await adminProposalPutBack(as('two', { no: r.no, reason: 'the pair is wrong' }));
  tick();
  await adminProposalOpen(as('three', { no: ask.no, what: 'line' }));
  await adminProposalDecide(as('three', { step: 'confirm', no: ask.no }));
  assert.strictEqual(docs[`${S}/others/${no}`].corrects, null);
  assert.strictEqual(docs[`${S}/proposals/${r.no}`].putBack, ask.no);
  assert.deepStrictEqual(groups(await gapNow()), groups(before));
});

test('pairCorrection over two statements: each shows its own part as explained, and the parts add up', async (t) => {
  for (const how of ['admins', 'app']) {
    t.mock.timers.reset();
    const tick = clock(t), { docs, no } = await tooHigh(tick, { far: true, how }), r = await propose({ ...PAIR, no });
    const { after } = await yes(docs, r, ['line']);
    assert.deepStrictEqual(after.sides, { bankMore: 0, appMore: 0, explained: -15000 }, how);
    const row = (await gapNow()).groups.find((g) => g.id === 'paired').rows;
    assert.match(row[0].why, new RegExp(`^${no} corrects P-9101, P-9102, counted too high\\. The other part is in another statement`));
  }
});

test('pairCorrection must be exact to the cent, and a pair that stops being exact hides nothing', async (t) => {
  const tick = clock(t), { docs, no } = await tooHigh(tick);
  assert.match(await errOf(propose({ ...PAIR, no, payNos: ['P-9101'] })), /R75\.00 more than the bank, and M-\d+ is R150\.00: a pair must be exact/);
  assert.match(C.cleanPairing({ no, payNos: ['P-9101', 'P-9101'], reason: 'twice' }).error, /each once/);
  assert.match(C.cleanPairing({ no: 'P-9101', payNos: ['P-9101'], reason: 'twice' }).error, /like M-0004/);
  await yes(docs, await propose({ ...PAIR, no }), ['line']);
  // One of its payments is later undone: both sides show again, by themselves.
  docs[`${S}/payments/P-9102`].status = 'undone';
  docs[`${S}/ledger/pay-P-9102-undo`] = { ...docs[`${S}/ledger/pay-P-9102`], id: 'pay-P-9102-undo', amount: -150, day: '2026-11-25', undo: true, reverses: 'pay-P-9102' };
  const g = groups(await gapNow());
  assert.deepStrictEqual([g.outApp, g.differs, g.undone, g.paired], [15000, -7500, 7500, undefined]);
});

test('pairCorrection refuses money that really left the bank, money in, and a payment with no bank line or a shared one', () => {
  const p = (n, more) => ({ no: `P-${n}`, bp: A, amount: 150, status: 'confirmed', ...more }), o = { no: 'M-9001', dir: 'out', amount: 75, day: '2026-11-25', status: 'confirmed', reason: 'x' };
  const K1 = `L${'1'.repeat(16)}`, facts = (more = {}, ties = [{ key: K1, amount: 75, payNos: ['P-9101'] }]) => {
    const pays = new Map([['P-9101', p(9101)], ['P-9109', p(9109)]]);
    return { o, entry: { id: 'oth-M-9001', dir: 'out', amount: 75, kind: 'other' }, bankLines: [], others: [], pays, entriesOf: (n) => [entry(pays.get(n))], feeOf: () => 0, saved: new Map([[K1, { in: 75 }]]), backing: C.lineBacking({ ties, payOf: (n) => pays.get(n) }), ...more };
  };
  const run = (f, payNos = ['P-9101']) => C.pairPlan({ change: { no: 'M-9001', payNos } }, f);
  assert.deepStrictEqual([run(facts()).state, run(facts()).amount], ['ok', 75]);
  assert.match(run(facts({ bankLines: [K1] })).why, /money out in the bank/);
  assert.match(run(facts({ o: { ...o, dir: 'in' } })).why, /money in/);
  assert.match(run(facts({}, [])).why, /has no bank line/);
  assert.match(run(facts({}, [{ key: K1, amount: 75, payNos: ['P-9101', 'P-9109'] }])).why, /is also P-9109/);
  assert.match(run(facts({ saved: new Map() })).why, /not saved/);
  assert.match(run(facts({ boss: A })).why, /admin Claude works for/);
  assert.match(run(facts({ others: [{ no: 'M-9002', corrects: { payNos: ['P-9101'] } }] })).why, /already paired with M-9002/);
});

test('both are off until switched on, need two admins, and show in Approvals in plain words', async (t) => {
  for (const k of ['undoCounted', 'pairCorrection']) {
    const d = P.kindOf(k);
    assert.deepStrictEqual([P.neverKind(k), d.approvers, d.defaultOff, P.switchedOn({ on: true }, k)], ['', 2, true, false], k);
  }
  assert.strictEqual(!!P.kindOf('undoCounted').putBack, false);
  const tick = clock(t), { docs, no } = await tooHigh(tick), r = await propose({ ...PAIR, no });
  const rows = (await adminApprovals(as('three', {}))).rows.filter((x) => x.no === r.no);
  assert.strictEqual(rows.length, 1);
  const ev = await adminApprovalOpen(as('three', { key: rows[0].key }));
  assert.strictEqual(ev.lines.length, 2);
  docs[`${S}/private/proposals`].kinds.pairCorrection.on = false;
  assert.match(await errOf(propose({ ...PAIR, no })), /off/i);
});

test('cases 1 and 4 end even too, with what Claude may already suggest', async (t) => {
  let tick = clock(t);
  // 1. One slip recorded twice: the copy is undone (suggest-undo); undoCounted sends Claude there.
  const one = oneSlipTwice();
  let docs = await world(one, tick);
  await tieLater(one.lines[0].key, ['P-9001']);
  const asCredit = (no, bp, credit) => { docs[`${S}/payments/${no}`].applied = { paid: [], credit: 75 }; docs[`${S}/members/${bp}`].credit = credit; }; // what it did when it was confirmed: money paid ahead
  asCredit('P-9002', 'BP-9001', 75);
  assert.match(await errOf(propose({ kind: 'undoCounted', payNo: 'P-9002', code: 'bank', reason: 'one slip recorded twice' })), /copy of P-9001: use suggest-undo/);
  await repair({ kind: 'undo', payNo: 'P-9002', sameAs: 'P-9001', evidence: 'same slip, one bank line R75' });
  assert.deepStrictEqual((await now(docs)).sides, { bankMore: 0, appMore: 0, explained: 0 });
  // 4. Money added by hand, then recorded as a payment: the payment is undone, its line put back and tied to the money added by hand.
  t.mock.timers.reset(); tick = clock(t);
  const k = handCredit();
  docs = await world(k, tick);
  docs[`${S}/private/proposals`].kinds.tieHandMoney = { on: true };
  docs[`${S}/stats/roster`] = { list: [{ bp: 'BP-9005', n: 'Made', s: 'Up05' }] };
  asCredit('P-9007', 'BP-9005', 150);
  await repair({ kind: 'undo', payNo: 'P-9007', sameAs: 'hand credit 2026-11-13 R75', evidence: 'money added by hand, one bank line R75' });
  await adminTiePutBack(as('one', { key: k.lines[0].key }));
  tick();
  await yes(docs, await propose({ kind: 'tieHandMoney', bp: 'BP-9005', entry: k.entries.find((e) => e.kind === 'credit').id, lineKey: k.lines[0].key, reason: 'bank line R75 is the money added by hand' }), ['line'], 'BP-9005');
  assert.deepStrictEqual((await now(docs)).sides, { bankMore: 0, appMore: 0, explained: 0 });
});

test('case 3 in plain records: the bank line of an undone payment shows by itself, whenever it was undone', async () => {
  const k = wrongLine(), docs = store(k), p = docs[`${S}/payments/P-9005`];
  Object.assign(p, { status: 'undone', memberWhy: 'someone', reversed: { steps: [] } });
  for (const day of ['2026-11-25', '2026-12-05']) {
    docs[`${S}/ledger/pay-P-9005-undo`] = { ...entry(p), id: 'pay-P-9005-undo', amount: -75, day, undo: true, reverses: 'pay-P-9005' };
    const g = await gapNow();
    assert.strictEqual(groups(g).undone, 7500, day);
    assert.strictEqual(g.sum, g.apart, day);
  }
});
