// 2.76.0: stopping a wrongly approved death request (callstop.js), the whole way: real confirmations, the ask, a different admin's
// approval, and the money checks before and after. A small made-up society: invented members and money only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as cs from '../../supabase/functions/api/lib/callstop.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminUpdateRequest, approveOnce, applyCredit, freeRequestNo } from '../../supabase/functions/api/lib/admincalls.js';
import { adminCloseCall, adminUndoPayment, undoDry } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { maybeApplyHolds, adminRunHoldCheck } from '../../supabase/functions/api/lib/adminmembers.js';
import { moneyChecks } from '../../supabase/functions/api/lib/nightcheck.js';
import { bankedFor, creditUse } from '../../supabase/functions/api/lib/banked.js';
import { advanceFigures, boostPlan } from '../../supabase/functions/api/lib/advance.js';
import { withFullCredit } from '../../supabase/functions/api/lib/credits.js';
import { calls as rosterCalls } from '../../supabase/functions/api/lib/adminroster.js';
import { memberCreditLine } from '../../supabase/functions/api/lib/reads.js';
import { potFor } from '../../supabase/functions/api/lib/pot.js';
import { weekNumbers, remindToday } from '../../supabase/functions/api/lib/week.js';
import { undoLeft } from '../../supabase/functions/api/lib/leftundo.js';
import { moneyFigures } from '../../supabase/functions/api/lib/money.js';
import { lineDoc } from '../../supabase/functions/api/lib/credits.js';
import { chainPlan } from '../../supabase/functions/api/lib/holdchain.js';
import { applyMoney } from '../../supabase/functions/api/lib/restore.js';
import { choiceOf } from '../../supabase/functions/api/lib/pledge.js';
import { startBlock, giveInTx, mineOf } from '../../supabase/functions/api/lib/boost.js';

const SID = 'demo', S = `societies/${SID}`, DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const A = 'a@test.local', B = 'b@test.local', C = 'c@test.local';
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const M = (n) => docs[`${S}/members/BP-00${n}`], P = (n) => docs[`${S}/payments/P-00${n}`], R = () => docs[`${S}/requests/C-0005`], L = (n = 9) => docs[`${S}/calls/L-000${n}`];
const list = (c) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${c}/`) && p.split('/').length === 4).map(([, d]) => d);

/** L-0009 opened openedAgo days ago for C-0005 (the family of BP-0010). */
function world(openedAgo = 3) {
  const admin = (email, name, bp) => ({ email, name, role: 'full', popia: { version: '2' }, ...(bp ? { bp } : {}) });
  docs = {
    [S]: { name: 'Demo', levy: 75, payout: 15000, popiaVersion: '2', supportOpen: true, boost: { on: true } },
    [`${S}/admins/${A}`]: admin(A, 'Admin A'), [`${S}/admins/${B}`]: admin(B, 'Admin B'), [`${S}/admins/${C}`]: admin(C, 'Admin C', 'BP-0010'),
    [`${S}/calls/L-0009`]: { id: 'L-0009', amount: 75, open: true, person: 'Gogo Invented', requestNo: 'C-0005', bp: 'BP-0010', openedAt: ago(openedAgo), due: ago(openedAgo - 5) },
    [`${S}/requests/C-0005`]: { no: 'C-0005', bp: 'BP-0010', member: 'Made Up', person: 'Gogo Invented', personId: 'k1', dateOfDeath: day(openedAgo + 2), status: 'approved', callId: 'L-0009', approvedAt: ago(openedAgo), approvedBy: 'Admin B', approvedByEmail: B, phoned: true, firstApproval: { by: 'Admin A', email: A } },
    [`${S}/private/calls/requests/C-0005`]: { callId: 'L-0009', requestNo: 'C-0005' },
    [`${S}/private/counters`]: { nextCall: 9 }, [`${S}/private/line`]: { waiting: [], callId: 'L-0009' }, [`${S}/stats/roster`]: { list: [] },
  };
  for (let n = 10; n < 21; n++) docs[`${S}/members/BP-00${n}`] = { bp: `BP-00${n}`, name: 'Made', surname: `Up${n}`, cell: `08200000${n}`, status: 'active', joinedAt: ago(300), credit: 0, creditLog: [], calls: {}, family: [] };
  M(10).family = [{ id: 'k1', name: 'Gogo Invented', relationship: 'parent', requestNo: 'C-0005', deceasedAt: day(openedAgo + 2) }];
  env.db = memDb(docs);
}
/** A payment sent and confirmed as in the app. */
async function pay(n, bp, amount, items, sent = 2, more = {}) {
  docs[`${S}/payments/P-00${n}`] = { no: `P-00${n}`, bp: `BP-00${bp}`, amount, items, paidOn: day(sent), status: 'to-check', receivedAt: ago(sent), file: 'x', ...more };
  if (more.wait) return;
  await adminDecidePayment(as(B, { no: `P-00${n}`, decision: 'confirmed' }));
}
/** Every way members can have paid for L-0009. */
async function everyone() {
  await pay(11, 11, 75, ['L-0009']);
  await pay(12, 12, 30.5, ['L-0009']);
  await pay(13, 13, 30, ['L-0009'], 3); await pay(14, 13, 45, ['L-0009'], 2);
  await pay(15, 14, 160, ['L-0009']); // R85 stays paid ahead
  await pay(16, 15, 30, ['L-0009'], 3); await pay(17, 15, 45, ['ADV1'], 2); // the rest from money paid ahead
  await pay(18, 16, 75, ['L-0009']); M(16).status = 'left'; M(16).leftAt = ago(1);
  await pay(19, 10, 75, ['L-0009']); // the family's own member
  await pay(20, 17, 78, ['L-0009'], 1, { wait: true });
}
const credit = () => Object.fromEntries(list('members').map((m) => [m.bp.slice(-2), m.credit]).filter(([, c]) => c));
const total = () => Math.round(list('members').reduce((t, m) => t + m.credit, 0) * 100) / 100;
const full = () => withFullCredit(list('members').map((m) => structuredClone(m)), list('credits'));
/** What the nightly checks say about these records: the ids that are not ok, with why. */
const checks = () => moneyChecks({ society: docs[S], members: full(), payments: list('payments'), ledger: list('ledger'), requests: list('requests'), calls: list('calls'), boosts: list('boosts'),
  others: [], deposits: [], statementLines: [], statements: [], outBookings: [], bankOut: [], outside: { on: true, count: 0, list: [] }, backup: { at: new Date(NOW) } }, { now: NOW }).checks.filter((c) => c.status !== 'ok').map((c) => `${c.id}: ${(c.items || []).join('; ')}`);
const see = () => cs.adminStopCall(as(A, { no: 'C-0005', op: 'see' })), ask = (email = A) => cs.adminStopCall(as(email, { no: 'C-0005', op: 'ask', reason: 'Approved by mistake' }));
const approve = (no, email = B) => adminFixDecide(as(email, { no, decision: 'confirmed' }));
const stopIt = async () => approve((await ask()).no);

test.beforeEach(() => { env.secret = async () => 'unit-test-pepper'; env.files = { upload: async () => {} }; world(); });

test('one full admin asks, a different one approves, never the family\'s own; then every rand is money paid ahead and all checks pass', async () => {
  await everyone();
  assert.deepStrictEqual(checks(), [], 'the made-up records agree before');
  const before = total(), inFund = list('ledger').reduce((t, e) => t + e.amount, 0), s = await see();
  assert.deepStrictEqual([s.block, s.members, s.total, s.waiting], ['', 7, 480.5, 1]);
  await assert.rejects(ask(C), /own/i);
  await assert.rejects(cs.adminStopCall(as(A, { no: 'C-0005', op: 'ask', reason: '' })), /Say why/);
  const q = await ask();
  assert.ok(L().open && R().status === 'approved', 'nothing changes when it is asked');
  assert.ok(!/Invented|Made|Up1/.test(docs[`${S}/fixes/${q.no}`].summary), 'numbers only, no names');
  assert.strictEqual((await see()).asked, q.no);
  await assert.rejects(ask(B), /already waiting/);
  await assert.rejects(approve(q.no, A), /different full admin/);
  await assert.rejects(approve(q.no, C), /own/i);
  const r = await approve(q.no);
  assert.deepStrictEqual([r.result.members, r.result.total, r.result.done], [7, 480.5, true]);

  assert.deepStrictEqual(credit(), { 10: 75, 11: 75, 12: 30.5, 13: 75, 14: 160, 15: 75, 16: 75 });
  assert.strictEqual(total(), before + 480.5);
  assert.strictEqual(list('ledger').reduce((t, e) => t + e.amount, 0), inFund, 'money in stays money in');
  assert.deepStrictEqual(checks(), [], 'the nightly checks still add up');
  for (const m of list('members')) for (const k of ['calls', 'part', 'partBeforeCredit', 'arrears', 'extra']) assert.ok(!(m[k] || {})['L-0009'], `${m.bp} ${k}`);
  assert.deepStrictEqual([L().open, !!L().stopped.doneAt, L().stopped.members, L().stopped.total], [false, true, 7, 480.5]);
  // The request: more checks needed, no approval left, free to open a new contribution.
  assert.deepStrictEqual([R().status, R().callId, R().approvedAt, R().firstApproval, R().phoned, R().stops[0].callId, R().stops[0].approvedBy], ['disputed', null, null, null, false, 'L-0009', 'Admin B']);
  assert.ok(!(`${S}/private/calls/requests/C-0005` in docs));
  // Again: nothing moves.
  const was = structuredClone(list('members'));
  await cs.runStop(SID, 'L-0009'); await cs.finishStops(SID);
  assert.deepStrictEqual(list('members'), was);
  await assert.rejects(ask(), /Only an approved request/);
});

test('counted nowhere as owed: the roster, money figures, boost planning, and money seen in the bank', async () => {
  await everyone();
  const lineNos = new Set(['P-0011', 'P-0013', 'P-0014', 'P-0015', 'P-0017']), seen = (no) => lineNos.has(no);
  await stopIt();
  const f = advanceFigures({ members: full(), calls: list('calls'), payments: [], levy: 75, today: day(0), society: docs[S] }), c = f.calls[0];
  assert.deepStrictEqual([c.liable, c.notYet, c.covered, c.stopped, f.pot.balanced], [0, 0, 0, true, true]);
  assert.deepStrictEqual(boostPlan({ members: full(), calls: list('calls'), society: docs[S] }).open, []);
  const roster = list('members').map((m) => ({ bp: m.bp, st: m.status, fee: 'paid', c: [] }));
  const row = rosterCalls(roster, list('calls'), docs[S], { owing: true }).calls['L-0009'];
  assert.deepStrictEqual([row.liable, row.oweN, row.owe, row.collected], [0, 0, [], 0]);
  assert.strictEqual(bankedFor({ callId: 'L-0009', amount: 75, members: full(), payments: list('payments'), lineNos }).collected, 0);
  // What comes back is as proven in the bank as it was: used for another contribution it counts only for the payments seen there.
  const used = (bp) => creditUse([...full().find((m) => m.bp === bp).creditLog, { amount: -75, reason: 'Used for L-0010', at: new Date(NOW + DAY) }], seen)['L-0010'];
  assert.deepStrictEqual([used('BP-0011').banked, used('BP-0010').banked, used('BP-0015').banked], [75, 0, 45]);
});

test('credit used and a gift given back are never proof of bank money by themselves', () => {
  const line = (amount, reason, n, ref) => ({ amount, reason, at: new Date(NOW + n), ...(ref ? { ref } : {}) });
  const h = [line(75, 'Paid 1 contribution in advance (P-0001)', 1, 'P-0001'), line(20, 'Paid R20 in advance (P-0002)', 2, 'P-0002'), line(-75, 'Used for L-0009', 3), line(-20, 'Help to finish L-0009 (C-0005)', 4),
    line(75, 'L-0009 was stopped: paid ahead again', 5), line(20, 'Given back: help to finish L-0009 (C-0005), contribution stopped', 6), line(-95, 'Used for L-0010', 7)];
  const u = creditUse(h, (no) => no === 'P-0002');
  assert.deepStrictEqual([u['L-0009'], u['help:L-0009'], u['L-0010']], [{ used: 0, banked: 0 }, { used: 0, banked: 0 }, { used: 95, banked: 20 }]);
  // Used before the money was written down (the lines do not always follow their order): the later money is still counted once.
  const early = creditUse([line(-75, 'Used for L-0009', 1), line(75, 'L-0009 was stopped: paid ahead again', 2), line(75, 'Paid 1 contribution in advance (P-0002)', 3, 'P-0002'), line(-75, 'Used for L-0010', 4)], (no) => no === 'P-0002');
  assert.deepStrictEqual(early['L-0010'], { used: 75, banked: 75 });
});

test('a payment for it that still waits becomes paid ahead in full when it is confirmed later', async () => {
  await everyone();
  await stopIt();
  await adminDecidePayment(as(B, { no: 'P-0020', decision: 'confirmed' }));
  assert.deepStrictEqual([M(17).credit, M(17).calls, P(20).applied.credit, P(20).applied.roundup, P(20).applied.parts.contrib], [78, {}, 78, 0, 0]);
  await pay(21, 18, 3, ['L-0009']); // a few rand only: not a round-up for the fund
  assert.strictEqual(M(18).credit, 3);
  assert.deepStrictEqual(checks(), []);
});

test('undoing or restoring an older payment for it still adds up', async () => {
  await everyone();
  await stopIt();
  const dry = await undoDry(SID, docs[S], 'P-0013');
  assert.ok(!dry.error, 'a payment that had paid only a part can be undone now');
  const q = await adminUndoPayment(as(A, { no: 'P-0011', reason: 'Not on the bank statement', memberWhy: 'other', proof: {} }));
  await approve(q.no);
  assert.deepStrictEqual([M(11).credit, M(11).calls, P(11).status], [0, {}, 'undone']);
  assert.deepStrictEqual(checks(), []);
  // A payment that had been undone before: restored, it is money paid ahead, never a payment for the stopped one.
  const m = structuredClone(M(18)), x = applyMoney(m, { no: 'P-0099', amount: 75 }, { calls: list('calls'), society: docs[S], end: {} });
  assert.deepStrictEqual([m.credit, m.calls, x.applied.paid], [75, {}, []]);
});

test('the server stops half way: run again it goes on, and nothing is given twice', async () => {
  for (const at of [1, 3, 6]) {
    world(); await everyone();
    const q = await ask(), real = env.db;
    let n = 0;
    // Every save after the first `at` transactions fails, as when the server goes away.
    env.db = { ...real, runTransaction: async (fn) => { if (docs[`${S}/calls/L-0009`].stopped && ++n > at) throw new Error('gone'); return real.runTransaction(fn); } };
    await approve(q.no).catch(() => {});
    env.db = real;
    assert.ok(L().stopped && !L().stopped.doneAt, `stopped after ${at}`);
    assert.strictEqual(R().status, 'disputed');
    const f = list('errors').filter((e) => e.op === 'stopCall' || e.op === 'night:stopCall'); // 2.64.0: a fault on the problems list, not one for each member
    assert.ok(f.length >= 1 && f.length <= 2 && f.every((e) => e.level === 'fault'), JSON.stringify(f));
    // The regular check goes on with it.
    await maybeApplyHolds(SID, NOW + 1000, 0);
    assert.deepStrictEqual(credit(), { 10: 75, 11: 75, 12: 30.5, 13: 75, 14: 160, 15: 75, 16: 75 }, `after ${at}`);
    assert.ok(L().stopped.doneAt);
    assert.deepStrictEqual(checks(), []);
  }
});

test('the card\'s figures come from what each member got back: also when the server stopped before saving them, and with two checks at once', async () => {
  await everyone();
  await stopIt();
  const figures = () => [L().stopped.members, L().stopped.total, !!L().stopped.doneAt, L().stopped.stuck];
  assert.deepStrictEqual(figures(), [7, 480.5, true, []]);
  // The server stopped after everyone's money had moved, before the figures were saved: the next look found nobody left to do.
  const bare = () => { const { members: _m, total: _t, givers: _g, gifts: _x, ...s } = L().stopped; L().stopped = { ...s, doneAt: null }; };
  bare();
  await cs.runStop(SID, 'L-0009');
  assert.deepStrictEqual(figures(), [7, 480.5, true, []], 'never R0');
  // Two checks at once, then again: never counted twice.
  bare();
  await Promise.all([cs.runStop(SID, 'L-0009'), cs.finishStops(SID), cs.runStop(SID, 'L-0009')]);
  await cs.finishStops(SID);
  assert.deepStrictEqual(figures(), [7, 480.5, true, []]);
  // A figure an older run saved wrong is put right by the next look.
  Object.assign(L().stopped, { members: 2, total: 150 });
  await cs.finishStops(SID);
  assert.deepStrictEqual(figures(), [7, 480.5, true, []]);
  assert.deepStrictEqual(credit(), { 10: 75, 11: 75, 12: 30.5, 13: 75, 14: 160, 15: 75, 16: 75 }, 'the money itself never moved twice');
  assert.deepStrictEqual(checks(), []);
});

test('the server stopped before the fix was marked done: Run again finishes it, says it was made, and moves nothing twice', async () => {
  await everyone();
  const q = await ask(), f = () => docs[`${S}/fixes/${q.no}`], real = env.db;
  let n = 0;
  env.db = { ...real, runTransaction: async (fn) => { if (docs[`${S}/calls/L-0009`].stopped && ++n > 2) throw new Error('gone'); return real.runTransaction(fn); } };
  await approve(q.no);
  env.db = real;
  assert.ok(total() < 565.5);
  Object.assign(f(), { status: 'running', runAt: ago(1) });
  const again = await adminFixDecide(as(B, { no: q.no, decision: 'confirmed', again: true }));
  assert.deepStrictEqual([again.done, again.result.already, again.result.done, f().status, total()], [true, true, true, 'done', 565.5]);
  assert.strictEqual(R().stops.length, 1);
});

test('everything is checked again on approval', async () => {
  await everyone();
  const q = await ask();
  R().payout = { version: 1, amount: 500, approvals: [] };
  await assert.rejects(approve(q.no), /payment to the family is filled in/);
  R().payout = null; R().parts = [{ part: 1, amount: 500 }];
  await assert.rejects(approve(q.no), /already paid to the family/);
  delete R().parts; M(10).pastMain = [{ mainRequestNo: 'C-0005' }];
  await assert.rejects(approve(q.no), /Put that back first/);
  delete M(10).pastMain; delete P(11).applied;
  await assert.rejects(approve(q.no), /BP-0011 \(P-0011 was confirmed before/);
  assert.ok(L().open && total() === 85, 'nothing moved');
});

test('holds: only for it ends void; another late one keeps support on hold; nobody is held for it again', async () => {
  world(8);
  docs[`${S}/calls/L-0008`] = { id: 'L-0008', amount: 75, open: true, openedAt: ago(9), due: ago(4), requestNo: 'C-0004' };
  for (const m of list('members')) if (!['BP-0012', 'BP-0013'].includes(m.bp)) m.calls = { 'L-0008': 'paid' };
  for (const m of list('members')) if (m.calls['L-0008']) docs[`${S}/payments/P-01${m.bp.slice(-2)}`] = { no: `P-01${m.bp.slice(-2)}`, bp: m.bp, amount: 75, items: ['L-0008'], status: 'confirmed', receivedAt: ago(8), decidedAt: ago(8), applied: { paid: ['L-0008'], credit: 0, short: {}, parts: { contrib: 75 } } };
  M(11).onHold = { since: ago(3), callId: 'L-0009', fromDue: true };
  M(12).onHold = { since: ago(3), callId: 'L-0009', fromDue: true }; // late for L-0008 too, but one hold is kept
  M(13).onHold = { since: ago(4), callId: 'L-0008', fromDue: true };
  M(14).extra = { 'L-0009': { until: new Date(NOW + DAY) } };
  docs[`${S}/extraTime/L-0009_BP-0014`] = { callId: 'L-0009', bp: 'BP-0014', status: 'asked' };
  await stopIt();
  assert.deepStrictEqual([M(11).onHold, M(11).holds.map((h) => [h.callId, h.void, h.endedBy])], [undefined, [['L-0009', true, 'stopped']]]);
  assert.deepStrictEqual(rules.holdStops(M(11), day(2)), []);
  assert.deepStrictEqual([M(12).onHold.callId, +M(12).onHold.since], ['L-0008', +ago(4)]);
  assert.deepStrictEqual([M(13).onHold.callId, M(13).holds], ['L-0008', undefined]);
  assert.deepStrictEqual([M(14).extra, docs[`${S}/extraTime/L-0009_BP-0014`].status], [undefined, 'refused']);
  await adminRunHoldCheck(as(A, {}));
  assert.ok(list('members').every((m) => !rules.holdIds(m.onHold).includes('L-0009')));
  // A promise for the stopped one was not broken.
  const p = { choice: 'stay', until: day(1), items: ['L-0009'], at: ago(2) };
  assert.strictEqual(choiceOf({ ...M(12), onHold: { since: ago(3) } }, p, [{ amount: 75 }]).mayStay, true);
});

test('paid it on time and on hold now for the next one: the money pays that one, and the hold counts as if it never happened', async () => {
  world(8);
  docs[`${S}/calls/L-0010`] = { id: 'L-0010', amount: 75, open: true, openedAt: ago(6), due: ago(1), requestNo: 'C-0006' };
  // BP-0011's money reached the app 7 days ago, before L-0010 was due (it was confirmed only now); BP-0012's an hour after it was due.
  await pay(11, 11, 75, ['L-0009'], 7);
  await pay(12, 12, 75, ['L-0009'], 0.95);
  for (const n of [11, 12]) M(n).onHold = { since: ago(1), callId: 'L-0010', fromDue: true };
  M(12).holds = [{ callId: 'L-0009', since: ago(3), until: ago(0.95), endedBy: 'payment', ref: 'P-0012' }];
  for (const n of [11, 12]) assert.ok(rules.holdStops(M(n), day(0)).length, `BP-00${n}: a death today is stopped before`);
  await stopIt();
  assert.deepStrictEqual([M(11).onHold, M(11).calls, M(11).credit], [undefined, { 'L-0010': 'credit' }, 0]);
  assert.deepStrictEqual(M(11).holds.map((h) => [h.callId, h.void, h.freedBy]), [['L-0010', true, 'L-0009']]);
  assert.deepStrictEqual([rules.holdStops(M(11), day(0)), rules.holdStops(M(11), day(-2))], [[], []]);
  // Late for L-0010 anyway: what came back still pays it, and the 72 hours still count.
  assert.deepStrictEqual([M(12).onHold, M(12).calls], [undefined, { 'L-0010': 'credit' }]);
  assert.ok(M(12).holds.some((h) => h.callId === 'L-0010' && !h.void));
  assert.ok(rules.holdStops(M(12), day(0)).length);
  assert.ok(list('log').some((l) => /BP-0011: the hold for L-0010 counts as if it never happened/.test(`${l.action} ${l.details}`)), JSON.stringify(list('log').map((l) => l.details)));
  assert.deepStrictEqual(checks(), []);
});

test('closed normally before it is stopped: what was kept owing goes too', async () => {
  world(8);
  await pay(11, 11, 75, ['L-0009'], 5);
  await adminCloseCall(as(A, { callId: 'L-0009', others: 'keep' }));
  assert.ok(M(12).arrears['L-0009'] && M(12).onHold);
  await stopIt();
  for (const m of list('members')) assert.deepStrictEqual([m.arrears, m.onHold], [undefined, undefined], m.bp);
  assert.strictEqual(M(11).credit, 75);
});

test('money that comes back pays what the member owes for another open contribution', async () => {
  docs[`${S}/calls/L-0010`] = { id: 'L-0010', amount: 75, open: true, openedAt: ago(1), due: new Date(NOW + 4 * DAY), requestNo: 'C-0006' };
  await pay(11, 11, 75, ['L-0009']);
  await stopIt();
  assert.deepStrictEqual([M(11).calls, M(11).credit], [{ 'L-0010': 'credit' }, 0]);
  assert.deepStrictEqual(checks(), []);
});

test('the next request in line opens, and a new approval of this one opens a new contribution', async () => {
  docs[`${S}/requests/C-0006`] = { no: 'C-0006', bp: 'BP-0019', member: 'Made Up', person: 'Other Invented', certName: 'Other Invented', status: 'approved', inLine: { at: ago(1) }, approvedBy: 'Admin A', dateOfDeath: day(4) };
  docs[`${S}/private/line`] = { waiting: ['C-0006'], callId: 'L-0009' };
  await pay(11, 11, 75, ['L-0009']);
  await stopIt();
  assert.deepStrictEqual([docs[`${S}/requests/C-0006`].callId, L(0) === undefined, docs[`${S}/calls/L-0010`].open], ['L-0010', true, true]);
  assert.strictEqual(M(11).calls['L-0010'], 'credit', 'and money paid ahead pays it, as always');
  docs[`${S}/calls/L-0010`].open = false; docs[`${S}/private/line`] = { waiting: [] };
  const r = await approveOnce(SID, 'C-0005', { ...R() }, { status: 'approved', certName: 'Gogo Invented' }, docs[S], { name: 'Admin A' }, NOW);
  assert.deepStrictEqual(r, { callId: 'L-0011', isNew: true });
  assert.strictEqual(R().callId, 'L-0011');
});

test('one admin can reject it afterwards with a reason, and the person is on the list as before', async () => {
  await stopIt();
  assert.strictEqual(M(10).family[0].deceasedAt, day(5), 'as a request set back today: nothing changes until it is decided');
  await adminUpdateRequest(as(A, { no: 'C-0005', status: 'rejected', reason: 'The certificate was not right' }));
  assert.deepStrictEqual([R().status, M(10).family[0].deceasedAt, M(10).family[0].requestNo], ['rejected', undefined, undefined]);
  const m = { family: [{ id: 'k1', requestNo: 'C-0005', deceasedAt: '2026-12-01' }] };
  freeRequestNo(m, { personId: 'k1', dateOfDeath: '2026-12-01', approvedAt: null }, 'C-0005');
  assert.strictEqual(m.family[0].deceasedAt, '2026-12-01', 'never approved: as before');
});

test('help to finish goes back to the givers once, and cannot start again for this death', async () => {
  await pay(11, 11, 75, ['L-0009']); await pay(12, 12, 100, ['ADV1']); await pay(13, 13, 50, ['ADV1']);
  M(12).credit = 5; M(12).creditLog.push({ amount: -20, reason: 'Help to finish L-0009 (C-0005)', by: 'The app', at: ago(1) });
  M(13).credit = 40; M(13).creditLog.push({ amount: -10, reason: 'Help to finish L-0009 (C-0005)', by: 'The app', at: ago(1) });
  // P-0012 paid L-0009 from money paid ahead (R75), so R5 is left after the gift.
  docs[`${S}/boosts/C-0005`] = { no: 'C-0005', callId: 'L-0009', bp: 'BP-0010', person: 'Gogo Invented', active: true, each: 20, opensAt: ago(1), closesAt: new Date(NOW + DAY), given: 30, givers: 2, back: { 'BP-0013': 0 }, gifts: { 'BP-0012': { amount: 20, at: ago(1), via: 'credit' }, 'BP-0013': { amount: 10, at: ago(1), via: 'credit' } } };
  R().boost = { given: 30 };
  const before = total(), s = await see();
  assert.deepStrictEqual([s.givers, s.gifts], [2, 30], checks().join());
  await stopIt();
  const b = docs[`${S}/boosts/C-0005`];
  assert.strictEqual(total(), before + s.total + 30);
  assert.deepStrictEqual([b.active, b.callStopped, b.done.kind, b.done.back, b.back], [false, true, 'back', 30, { 'BP-0012': 20, 'BP-0013': 10 }]);
  assert.deepStrictEqual(checks(), []);
  await cs.runStop(SID, 'L-0009');
  assert.strictEqual(total(), before + s.total + 30, 'once only');
  assert.match(startBlock({ r: { ...R(), status: 'approved' }, call: L(), collected: 0, limit: 15000, on: true }), /once per death/);
  const m = { bp: 'BP-0014', credit: 50 };
  assert.strictEqual(giveInTx({ update() {} }, SID, { member: m, b, r: { status: 'approved' }, want: 20, room: 100, via: 'credit', at: ago(0), by: 'x' }), 0);
  assert.strictEqual(mineOf(b, 'BP-0012').state, 'back');
});

test('a payment put on it, or an old change made, at the same moment is found by the next look', async () => {
  await stopIt();
  M(18).calls = { 'L-0009': 'credit' }; M(18).credit = 0; M(18).creditLog = [{ amount: 75, reason: 'Added by hand', at: ago(5) }, { amount: -75, reason: 'Used for L-0009', at: ago(0) }];
  M(19).arrears = { 'L-0009': { amount: 75 } }; M(19).onHold = { since: ago(1), callId: 'L-0009' };
  await cs.finishStops(SID, NOW + 60e3);
  assert.deepStrictEqual([M(18).credit, M(18).calls, M(19).arrears, M(19).onHold], [75, {}, undefined, undefined]);
});

test('a member whose money cannot be worked out by then is left alone and named, and the others are done', async () => {
  await pay(11, 11, 75, ['L-0009']); await pay(12, 12, 75, ['L-0009']);
  const q = await ask(), real = env.db;
  let hit = false;
  env.db = { ...real, runTransaction: async (fn) => { const out = await real.runTransaction(fn); if (L().stopped && !hit) { hit = true; P(12).applied.parts.contrib = 20; } return out; } };
  await approve(q.no);
  env.db = real;
  assert.deepStrictEqual([M(11).credit, M(12).credit, M(12).calls['L-0009'], L().stopped.doneAt], [75, 0, 'paid', null]);
  assert.deepStrictEqual(L().stopped.stuck.map((x) => x.bp), ['BP-0012']);
  P(12).applied.parts.contrib = 75;
  await cs.finishStops(SID);
  assert.deepStrictEqual([M(12).credit, L().stopped.stuck, !!L().stopped.doneAt], [75, [], true]);
});

test('a member reads only fixed words: no reason, no admin', () => {
  const w = (reason, amount = 75) => memberCreditLine({ reason, amount }).reason;
  assert.deepStrictEqual([w('Paid R75 in advance (L-0009 was stopped, P-0011)'), w('L-0009 was stopped: paid ahead again'), w('Given back: help to finish L-0009 (C-0005), contribution stopped')], ['Paid ahead: P-0011', 'Stopped: L-0009', 'Help to finish given back: L-0009']);
  const x = { no: 'C-0005', status: 'disputed', person: 'Gogo Invented', stops: [{ why: 'secret', by: 'Admin A' }] };
  assert.strictEqual(rules.memberRequestView(x, null).again, true);
  assert.ok(!/secret|Admin A/.test(JSON.stringify(rules.memberRequestView(x, null))));
  assert.strictEqual(rules.requestStatusText('disputed', x), rules.CHECK_AGAIN_TEXT);
  assert.strictEqual(rules.requestStatusText('disputed', {}), 'On hold. An admin will contact you.');
});

test('money paid ahead never pays a contribution that was stopped at the same moment', async () => {
  await stopIt();
  M(18).credit = 75; M(18).creditLog = [{ amount: 75, reason: 'Added by hand', at: ago(5) }];
  await applyCredit(SID, 'L-0009', 75, docs[S], { id: 'L-0009', amount: 75, open: true, openedAt: ago(3), due: new Date(NOW + 2 * DAY) }); // read as open just before
  assert.deepStrictEqual([M(18).credit, M(18).calls], [75, {}]);
});

test('kept owing from another closed contribution, while on hold for this one: support stays on hold for that one, from its own due time', async () => {
  world(8);
  docs[`${S}/calls/L-0008`] = { id: 'L-0008', amount: 75, open: false, openedAt: ago(12), due: ago(7), closedAt: ago(1), requestNo: 'C-0004' };
  M(12).arrears = { 'L-0008': { amount: 75, openedAt: ago(12), due: ago(7), closedAt: ago(1) } }; M(12).onHold = { since: ago(3), callId: 'L-0009', fromDue: true };
  await stopIt();
  assert.deepStrictEqual([M(12).onHold.callId, +M(12).onHold.since, M(12).holds[0].void], ['L-0008', +ago(7), true]);
});

test('the bank statement check does not list the credit that came back as an admin\'s change, and the lines say what they are about', async () => {
  await pay(17, 15, 75, ['ADV1']);
  M(15).credit = 0; M(15).calls = { 'L-0009': 'credit' };
  if (!M(15).creditLog.some((e) => e.reason === 'Used for L-0009')) M(15).creditLog.push({ amount: -75, reason: 'Used for L-0009', at: ago(1) });
  await stopIt();
  assert.strictEqual(M(15).credit, 75);
  assert.deepStrictEqual((await moneyFigures(SID, docs[S])).creditEntries.filter((e) => !e.auto && !e.used), []);
  const line = lineDoc('BP-0015', { amount: 75, reason: 'L-0009 was stopped: paid ahead again', at: ago(0) }, 'x');
  assert.strictEqual(line.callId, 'L-0009');
});

test('the nightly check finds a gift given back for help to finish that does not exist; a restore never puts a stopped hold back', () => {
  M(12).credit = 20; M(12).creditLog = [{ amount: 20, reason: 'Given back: help to finish L-0009 (C-0077), contribution stopped', at: ago(0) }];
  assert.match(checks().join(), /boost: BP-0012: a help to finish line for L-0009 \(C-0077\)/);
  const hold = { callId: 'L-0009', since: ago(5), until: ago(5), endedBy: 'paid-in-time', ref: 'P-0001', void: true, restored: { from: 'P-0001', was: { until: ago(1), endedBy: 'payment', ref: 'P-0002', void: false } } };
  const c = [{ id: 'L-0008', amount: 75, open: true, openedAt: ago(12), due: ago(7) }], plan = (h) => chainPlan({ ...M(13), holds: [h] }, { payments: [], calls: c, society: docs[S] }).changes.map((x) => x.how);
  assert.deepStrictEqual([plan(hold), plan({ ...hold, stopped: true })], [['back'], []]);
});

test('help from the boost pot goes back to the pot', async () => {
  docs[`${S}/private/pot`] = { on: true, base: {}, off: {} };
  await pay(11, 11, 75, ['L-0009']); await pay(12, 12, 75, ['L-0009']);
  for (let n = 1; n <= 40; n++) docs[`${S}/payments/P-09${String(n).padStart(2, '0')}`] = { no: `P-09${String(n).padStart(2, '0')}`, bp: 'BP-0020', amount: 5, status: 'confirmed', pot: 5, applied: { paid: [], credit: 0, roundup: 5 } };
  R().potTop = { amount: 80, collected: 150 };
  assert.strictEqual((await potFor(SID, docs[S])).balance, 120);
  assert.strictEqual((await see()).pot, 80);
  await stopIt();
  const now = await potFor(SID, docs[S]);
  assert.deepStrictEqual([now.balance, now.out, R().potTop, R().stops[0].potTop.amount], [200, 0, null, 80]);
});

test('early help that was used for this family goes back too, as money paid ahead', async () => {
  await pay(12, 12, 115, ['L-0009']); // R40 more: R20 of it was kept as early help and given
  M(12).credit = 20; M(12).early = { left: 0, marks: [{ pay: 'P-0012', amount: 20, left: 0, gave: { 'C-0005': 20 }, back: 0, fams: ['L-0009'] }] };
  M(12).creditLog.push(...[[-20, 'Kept for Help to finish (P-0012)'], [20, 'Early help used (P-0012)'], [-20, 'Help to finish L-0009 (C-0005)']].map(([amount, reason]) => ({ amount, reason, ref: 'P-0012', by: 'The app', at: ago(1) })));
  docs[`${S}/boosts/C-0005`] = { no: 'C-0005', callId: 'L-0009', bp: 'BP-0010', active: true, opensAt: ago(1), closesAt: new Date(NOW + DAY), given: 20, gifts: { 'BP-0012': { amount: 20, at: ago(1), via: 'P-0012', early: true } }, back: {} };
  R().boost = { given: 20 };
  assert.deepStrictEqual(checks(), []);
  await stopIt();
  assert.strictEqual(M(12).credit, 115);
  assert.deepStrictEqual(checks(), []);
});

test('nobody is reminded of it, This week does not count it, and someone whose wrong "Mark as left" is undone does not owe it', async () => {
  world(8);
  await stopIt();
  assert.deepStrictEqual(remindToday(list('members'), list('calls'), NOW, docs[S]), []);
  assert.deepStrictEqual(weekNumbers({ members: list('members'), calls: list('calls'), payments: [], now: NOW }).deaths || [], []);
  const m = { ...structuredClone(M(18)), status: 'left', leftAt: ago(10) };
  assert.deepStrictEqual([undoLeft(m, list('calls'), docs[S], 'Admin B', 'Our mistake').missed, m.arrears], [[], undefined]);
});
