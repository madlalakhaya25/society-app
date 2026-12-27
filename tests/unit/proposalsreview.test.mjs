// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.0, the security review of #327 and 2.83.0 (Top up) merged in: Claude's top-up proposals go through the top-up's own checks, a
// decided proposal is never marked out of date, the caps hold in the save, the switch only ever turns off by itself, a put-back is
// checked again for its 30 days. 2.91.7 (the owner, 26 Dec 2026): the kind topUp is retired (never used; Claude's top-up suggestion
// does the same job), so the caps, the switch, a stuck confirm and a slip in Drive are tested with setAmount; a top-up asked from a proposal
// before 2.91.7 (none was) is made as askedBefore below, and To do still decides it safely. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { adminProposalAdd, adminProposals, adminProposalOpen, adminProposalDecide, adminProposalPutBack, adminProposalSwitch } from '../../supabase/functions/api/lib/adminproposals.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { askTopUp } from '../../supabase/functions/api/lib/admintopup.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { weekNumbers } from '../../supabase/functions/api/lib/week.js';
import { PROOF } from './evidence.mjs';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const KEY = 'L00000000000000a1', KEY2 = 'L00000000000000b2';
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const WHY = 'bank line 3 Dec R90 and slip read R90 agree; P-0001 captured as R75';
const SET_WHY = 'bank line 5 Dec R75 and slip read R75 agree; P-0002 captured as R150';
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const prop = (no) => docs[`${S}/proposals/${no}`];
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);

/**
 * P-0001 was confirmed as R75; its one bank line shows R90. P-0002 was confirmed as R150 (R75 of it paid ahead); its one bank line (KEY2)
 * shows R75. L-0002 (R75) is owed. The boss (Claude works for) is a super admin.
 */
function world() {
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/admins/sup@test.local`]: adm('sup', { super: false }),
    [`${S}/private/proposals`]: { on: true },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, person: 'Invented One', openedAt: ago(40), due: ago(15) },
    [`${S}/calls/L-0002`]: { id: 'L-0002', open: true, amount: 75, person: 'Invented Two', openedAt: ago(1), due: new Date(NOW + 4 * DAY) },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: { 'L-0001': 'paid' }, credit: 75, creditLog: [], family: [] },
    [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, status: 'confirmed', method: 'EFT', paidOn: day(10), items: ['L-0001'], recordedBy: '', decidedBy: 'Admin two',
      file: 'payments/P-0001/P-0001 BP-0001.jpg', robotRead: { amount: 90, confidence: 'high' },
      applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } }, receivedAt: ago(10), decidedAt: ago(9) },
    [`${S}/ledger/pay-P-0001`]: { id: 'pay-P-0001', dir: 'in', kind: 'payment', amount: 75, cents: true, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 }, day: day(10), ref: 'P-0001', bp: 'BP-0001' },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: day(10), desc: 'BP0001 INVENTED', amount: 90, payNos: ['P-0001'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: day(10), desc: 'BP0001 INVENTED', in: 90, out: 0, fee: 0, bal: 90 },
    [`${S}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0001', amount: 150, status: 'confirmed', method: 'EFT', paidOn: day(8), items: [], recordedBy: '', decidedBy: 'Admin two',
      file: 'payments/P-0002/P-0002 BP-0001.jpg', robotRead: { amount: 75, confidence: 'high' },
      applied: { paid: [], credit: 150, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: 150, extra: 0 } }, receivedAt: ago(8), decidedAt: ago(7) },
    [`${S}/ledger/pay-P-0002`]: { id: 'pay-P-0002', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 0, ahead: 150, extra: 0 }, day: day(8), ref: 'P-0002', bp: 'BP-0001' },
    [`${S}/statementLines/${KEY2}`]: { key: KEY2, d: day(8), desc: 'BP0001 INVENTED', amount: 75, payNos: ['P-0002'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KEY2}`]: { key: KEY2, d: day(8), desc: 'BP0001 INVENTED', in: 75, out: 0, fee: 0, bal: 165 },
    [`${S}/private/counters`]: { nextPay: 1 },
  };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
}
const proposeTopUp = (extra = {}) => adminProposalAdd(robot({ kind: 'topUp', payNo: 'P-0001', to: 90, read: 90, lineKey: KEY, reason: WHY, ...extra }));
const proposeSet = (extra = {}) => adminProposalAdd(robot({ kind: 'setAmount', evidence: PROOF, payNo: 'P-0002', to: 75, read: 75, lineKey: KEY2, reason: SET_WHY, ...extra }));
/**
 * A top-up Claude proposed and an admin accepted before 2.91.7 (none was): the proposal reads asked and the top-up waits in To do, as
 * adminproposals.js askedOne left them (the top-up asked as A through admintopup.js askTopUp, R15 counted in today's R2,000).
 */
async function askedBefore() {
  docs[`${S}/proposals/Q-0001`] = { no: 'Q-0001', kind: 'topUp', label: P.RETIRED_KINDS.topUp, approvers: 2, payNo: 'P-0001', target: { payNo: 'P-0001', bp: 'BP-0001' },
    change: { from: 75, to: 90, lineKey: KEY, diff: 15 }, reason: WHY, status: 'proposed', createdAt: new Date(), expiresAt: P.expiresAt(Date.now()), by: 'Claude for Admin', forEmail: 'boss@test.local' };
  const r = await askTopUp('demo', { name: 'Admin one', email: 'one@test.local', role: 'full' }, docs[S], { no: 'P-0001', total: 90, key: '', why: `${WHY} (Claude, Q-0001)`,
    suggestion: { by: 'Claude for Admin', byEmail: 'boss@test.local', total: 90, why: WHY, proposal: 'Q-0001' } });
  const d = new Date().toISOString().slice(0, 10);
  docs[`${S}/private/proposalDays`] = { day: docs[`${S}/private/proposalDays`] ? docs[`${S}/private/proposalDays`].day : d, made: 1, confirmed: 15 };
  Object.assign(docs[`${S}/proposals/Q-0001`], { status: 'asked', accepted: { by: 'Admin one', byEmail: 'one@test.local', at: new Date() }, asked: { topUpNo: r.payNo, by: 'Admin one', byEmail: 'one@test.local', at: new Date(), day: docs[`${S}/private/proposalDays`].day, amount: 15 } });
  return r.payNo;
}

test('2.91.7: the kind topUp is retired: never proposed (even with a switch saved for it), not registered; its words still read', async () => {
  world();
  docs[`${S}/private/proposals`] = { on: true, kinds: { topUp: { on: true } } };
  assert.match(await err(proposeTopUp()), /Claude no longer proposes this \(Top up a confirmed payment to its bank line\)/);
  assert.strictEqual(P.kindOf('topUp'), null);
  assert.ok(!(await adminProposals(as('two', {}))).kinds.some((k) => k.kind === 'topUp'));
  assert.match(await err(adminProposalSwitch(as('boss', { on: false, kind: 'topUp', reason: 'checking' }))), /Claude no longer proposes this/);
  assert.strictEqual(P.propWords({ kind: 'topUp', target: { payNo: 'P-0001', bp: 'BP-0001' }, change: { diff: 15, to: 90, lineKey: KEY } }), 'P-0001 BP-0001: top-up of R15 to R90 (bank line L000000)');
  assert.ok(!of('proposals').length);
});

test('a decided proposal is never marked out of date or expired; the 100 waiting and one a payment hold in the save', async () => {
  world();
  // 100 waiting (kept in private/proposalsOpen): the 101st is refused; a decided one listed there does not count.
  const open = {};
  for (let i = 1; i <= 100; i += 1) {
    const no = `Q-${String(100 + i).padStart(4, '0')}`;
    docs[`${S}/proposals/${no}`] = { no, kind: 'setAmount', status: 'proposed', payNo: `P-0${500 + i}`, target: { payNo: `P-0${500 + i}` }, createdAt: new Date() };
    open[no] = { payNo: `P-0${500 + i}`, kind: 'setAmount' };
  }
  docs[`${S}/private/proposalsOpen`] = { open };
  assert.match(await err(proposeSet()), /100 proposals are already waiting/);
  docs[`${S}/proposals/Q-0101`].status = 'rejected';
  const r = await proposeSet();
  assert.ok(docs[`${S}/private/proposalsOpen`].open[r.no], 'the new one is listed');
  assert.ok(!docs[`${S}/private/proposalsOpen`].open['Q-0101'], 'the decided one is dropped');
  // An old decided one: accepting or confirming it again never turns it into expired or out of date.
  docs[`${S}/proposals/Q-0102`] = { ...docs[`${S}/proposals/Q-0102`], status: 'rejected', createdAt: ago(9) };
  assert.match(await err(adminProposalDecide(as('one', { step: 'accept', no: 'Q-0102' }))), /rejected|turned down|is not waiting|cannot/i);
  assert.strictEqual(prop('Q-0102').status, 'rejected');
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: 'Q-0102' }))), /Q-0102 is rejected now/);
  assert.strictEqual(prop('Q-0102').status, 'rejected');
});

test('the switch: a super admin changes only what they asked; a kind only ever switches itself off', async () => {
  world();
  await adminProposalSwitch(as('boss', { on: false, kind: 'setAmount', reason: 'checking' }));
  await adminProposalSwitch(as('boss', { on: false, reason: 'all off' }));
  await adminProposalSwitch(as('boss', { on: true }));
  const sw = docs[`${S}/private/proposals`];
  assert.deepStrictEqual([sw.on, sw.kinds.setAmount.on], [true, false], 'the main switch did not touch the kind');
  assert.match(await err(proposeSet()), /switched off/);
});

test('a put-back is checked again for its 30 days when it is confirmed, is not in the R2,000 a day, and is allowed while switched off', () => {
  const def = P.kindOf('putBack');
  const p = { no: 'P-0101', bp: 'BP-0001', amount: 75, status: 'confirmed', amountSets: [{ n: 1, now: 75, was: 150, prop: 'Q-0001' }] };
  const orig = { no: 'Q-0001', kind: 'setAmount', status: 'confirmed', confirmed: { at: ago(31) }, target: { payNo: 'P-0101', bp: 'BP-0001' }, change: { from: 150, to: 75, diff: -75 } };
  const pb = { no: 'Q-0002', kind: 'putBack', of: 'Q-0001', target: { payNo: 'P-0101', bp: 'BP-0001' }, before: P.paySnapshot(p) };
  assert.strictEqual(def.plan(pb, { p, orig }).state, 'hand');
  assert.match(def.plan(pb, { p, orig }).why, /more than 30 days ago/);
  assert.strictEqual(def.noDayCap, true);
  assert.strictEqual(def.person, true, 'a person asks it: never frozen by the switch');
  assert.ok(P.kindOf('setAmount').putBack && !P.kindOf('putBack').putBack);
});

test('kinds are frozen; a reason never holds 9 or more digits; a top-up and a set on the same member add up in the ledger', () => {
  assert.ok(Object.isFrozen(P.kindOf('setAmount')) && Object.isFrozen(P.kindOf('setMethod')));
  assert.throws(() => { P.kindOf('setAmount').approvers = 1; });
  assert.throws(() => P.registerKind('moneyOne', { label: 'x', changes: 'money', approvers: 1, facts: async () => ({}), plan: () => ({}), apply: async () => ({}) }));
  const clean = (reason) => P.cleanSetAmount({ payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason });
  assert.match(clean('paid from 0712345678 per the slip line').error, /9 or more digits/);
  assert.match(clean('account 1234 5678 9 and 123.456.789 more').error || clean('account 123.456.789 on the slip here').error, /9 or more digits/);
  assert.ok(!clean(`bank line ${KEY} shows R75 and slip R75`).error, 'a bank line key is fine');
  assert.ok(!clean('bank line 3 Dec R1,500 and slip R1,500 agree').error, 'amounts are fine');
  // The ledger: P-0001 R75 with a top-up P-0002 R15; P-0003 R150 set to R75 (-R75). Top-up ids never clash with -setN.
  const entries = [
    { id: 'pay-P-0001', dir: 'in', kind: 'payment', amount: 75, cents: true, ref: 'P-0001' },
    { id: 'pay-P-0002', dir: 'in', kind: 'payment', amount: 15, cents: true, ref: 'P-0002' },
    { id: 'pay-P-0003', dir: 'in', kind: 'payment', amount: 150, cents: true, ref: 'P-0003' },
    { id: ledger.setEntryId('P-0003', 0, 1), dir: 'in', kind: 'payment', amount: -75, cents: true, ref: 'P-0003' },
  ];
  const pays = [
    { no: 'P-0001', bp: 'BP-0001', amount: 75, status: 'confirmed', topUps: ['P-0002'] },
    { no: 'P-0002', bp: 'BP-0001', amount: 15, status: 'confirmed', topUpOf: 'P-0001' },
    { no: 'P-0003', bp: 'BP-0001', amount: 75, status: 'confirmed', amountSets: [{ n: 1, round: 0, was: 150, now: 75, change: -75, entry: ledger.setEntryId('P-0003', 0, 1) }] },
  ];
  assert.ok(ledger.ledgerCheck(entries, pays, []).ok, JSON.stringify(ledger.ledgerCheck(entries, pays, [])));
  assert.strictEqual(ledger.ledgerTotals(entries).in, 165);
  assert.ok(!/-set/.test(ledger.payEntryId('P-0002', 0)), 'a top-up has its own pay entry');
});

/* ---------------- the re-review of #327 ---------------- */

const days = () => docs[`${S}/private/proposalDays`];
const logged = (action) => of('log').filter((l) => l.action === action);
/** The state a claim leaves when the server stops right after it (before the top-up is asked, or before it is marked). */
function stopAfterClaim(no, { runFrom = 'proposed', amount = 15 } = {}) {
  Object.assign(docs[`${S}/proposals/${no}`], { status: 'running', runBy: 'Admin one', runByEmail: 'one@test.local', runAt: new Date(Date.now() - 3 * 60e3), runId: 'x1', runFrom, runDay: days().day, runAmount: amount });
  delete docs[`${S}/proposals/${no}`].asked;
}

test('a stuck proposal is put right: not made -> it waits again with the count back; a running one not stuck yet is left alone', async () => {
  world();
  const r = await proposeSet();
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  // The server stopped between the claim (R75 counted) and the change.
  days().confirmed = 75;
  stopAfterClaim(r.no, { runFrom: 'accepted', amount: 75 });
  const row = (await adminProposals(as('two', {}))).list.find((x) => x.no === r.no);
  assert.deepStrictEqual([row.status, prop(r.no).status, days().confirmed], ['accepted', 'accepted', 0], "it waits again; today's count given back");
  assert.strictEqual(logged("Claude's proposal put right after a stop").length, 1);
  assert.strictEqual(pay('P-0002').amount, 150, 'nothing was made');
  // A running one that is not stuck yet is left alone.
  stopAfterClaim(r.no, { runFrom: 'accepted', amount: 75 }); docs[`${S}/proposals/${r.no}`].runAt = new Date();
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: r.no }))), /being confirmed now/);
});

test("B of a top-up Claude proposed before 2.91.7, in To do: opened the line and the slip, never the first payment's recorder, never while switched off", async () => {
  world();
  pay('P-0001').recordedBy = 'sup@test.local';
  const tno = await askedBefore();
  assert.deepStrictEqual([pay(tno).topUp.origBy, pay(tno).topUp.needSlip], [['sup@test.local'], true]);
  assert.match(await err(adminDecidePayment(as('sup', { no: tno, decision: 'confirmed' }))), /You recorded or added what this top-up corrects/);
  assert.match(await err(adminDecidePayment(as('two', { no: tno, decision: 'confirmed' }))), /Open the bank line on this top-up first/);
  await adminProposalOpen(as('two', { no: 'Q-0001', what: 'line' }));
  assert.match(await err(adminDecidePayment(as('two', { no: tno, decision: 'confirmed' }))), /Open the slip on this top-up first/);
  await adminProposalOpen(as('two', { no: 'Q-0001', what: 'slip' }));
  // Switched off: not confirmed (rejecting stays possible). 2.91.7: the main switch (the kind's own switch is not used any more).
  await adminProposalSwitch(as('boss', { on: false, reason: 'checking' }));
  assert.match(await err(adminDecidePayment(as('two', { no: tno, decision: 'confirmed' }))), /Claude's proposals are switched off; decide this after they are back on, or reject it/);
  await adminProposalSwitch(as('boss', { on: true }));
  // The review of #360: topUp is retired, so a switch saved off for it before 2.91.7 never freezes the old top-up (the main switch only).
  docs[`${S}/private/proposals`].kinds = { topUp: { on: false, auto: true } };
  await adminDecidePayment(as('two', { no: tno, decision: 'confirmed' }));
  assert.strictEqual(pay(tno).status, 'confirmed');
});

test('a top-up Claude proposed before 2.91.7, rejected in To do: the proposal reads turned down, the count comes back; no switch for a retired kind', async () => {
  world();
  const tno = await askedBefore();
  assert.strictEqual(days().confirmed, 15);
  await adminDecidePayment(as('two', { no: tno, decision: 'rejected', memberWhy: 'other' }));
  assert.deepStrictEqual([prop('Q-0001').status, prop('Q-0001').rejected.chip, days().confirmed], ['rejected', 'wrong', 0]);
  assert.strictEqual((docs[`${S}/private/proposals`].kinds || {}).topUp, undefined, 'a retired kind never switches itself off (its switch is not used)');
  // autoOff counts a top-up asked as decided.
  const now = Date.now(), at = new Date(now);
  const asked = (n) => Array.from({ length: n }, () => ({ status: 'asked', asked: { at } }));
  assert.match(P.autoOff([...asked(1), { status: 'rejected', rejected: { chip: 'wrong', at } }], [], now), /1 of 2 decided/);
  assert.strictEqual(P.autoOff([...asked(4), { status: 'rejected', rejected: { chip: 'wrong', at } }], [], now), '', '1 of 5 is 20%, not more');
});

test('a slip kept in Google Drive is opened there and counts; reasons refuse spaced-out numbers; the list is newest first by number', async () => {
  world();
  Object.assign(pay('P-0002'), { file: null, archived: { driveId: 'abcdefghijklmnop', deletedAt: ago(1), from: 'payments/P-0002/x.jpg' }, driveUrl: 'https://drive.google.com/file/d/abcdefghijklmnop/view' });
  const r = await proposeSet();
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: r.no }))), /slip/i, 'a slip in Drive is a slip: B opens it first');
  const o = await adminProposalOpen(as('two', { no: r.no, what: 'slip' }));
  assert.strictEqual(o.drive, 'https://drive.google.com/file/d/abcdefghijklmnop/view');
  assert.ok(prop(r.no).opened.find((x) => x.email === 'two@test.local').slip);
  const clean = (reason) => P.cleanSetAmount({ payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason });
  assert.match(clean('slip read 071 234 5678 bank line').error, /9 or more digits/);
  assert.match(clean('slip read 0712 345 678 bank line').error, /9 or more digits/);
  assert.ok(!clean(`bank line ${KEY} 3 Dec R75 and slip read R75 agree`).error);
  for (const no of ['Q-9999', 'Q-10000']) docs[`${S}/proposals/${no}`] = { no, kind: 'topUp', status: 'rejected', payNo: 'P-0002', target: { payNo: 'P-0002', bp: 'BP-0001' }, change: {}, createdAt: new Date(), rejected: { chip: 'sure', at: new Date() } };
  const order = (await adminProposals(as('two', {}))).list.map((x) => x.no);
  assert.deepStrictEqual(order.slice(0, 3), ['Q-10000', 'Q-9999', r.no]);
});
