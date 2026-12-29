// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.1: after a restore, every later hold of the member is checked again with all her confirmed money (holdchain.js), in the
// restore itself (restore.js, adminrestore.js) and in a one-time repair for members restored before (adminholdchain.js). With the
// small in-memory store (memdb.mjs). All names, numbers, dates and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminFixDecide, TWO_ADMIN_FIXES, fixKinds } from '../../supabase/functions/api/lib/fixes.js';
import { adminRestorePayment } from '../../supabase/functions/api/lib/adminrestore.js';
import { adminHoldChainRepair, holdChainPlan, restoredMembers } from '../../supabase/functions/api/lib/adminholdchain.js';
import * as restore from '../../supabase/functions/api/lib/restore.js';
import * as chain from '../../supabase/functions/api/lib/holdchain.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { holdChainText } from '../../web/admin/holdchain.js';
import { memDb } from './memdb.mjs';
import { canon } from '../../supabase/functions/api/lib/same.js'; // the database does not keep the order of an object's keys

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', B = 'b@test.local', C = 'c@test.local';
const t = (s) => new Date(s);
const ms = rules.whenMs;
const SOC = { levy: 75, regFee: 65 };
const admins = () => ({
  [S]: { name: 'Demo', ...SOC, popiaVersion: '2' },
  [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, bp: 'BP-0010', popia: { version: '2' } },
  [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
  [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
  [`${S}/stats/roster`]: { list: [] },
});
const ahead = (no, bp, amount, at, more = {}) => ({ no, bp, amount, items: ['ADV1'], paidOn: at.toISOString().slice(0, 10), method: 'EFT', status: 'confirmed', decidedBy: 'Admin C', receivedAt: at,
  applied: { paid: [], credit: amount, short: {}, roundup: 0, parts: { reg: 0, contrib: 0, ahead: amount, extra: 0 } }, ...more });
const paid = (no, bp, id, at, more = {}) => ({ no, bp, amount: 75, items: [id], paidOn: at.toISOString().slice(0, 10), method: 'EFT', status: 'confirmed', decidedBy: 'Admin C', receivedAt: at,
  applied: { paid: [id], credit: 0, short: {}, roundup: 0, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } }, ...more });
const person = (bp, extra) => ({ bp, name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-11-01'), regFee: { status: 'paid' }, credit: 0, ...extra });

/*
 * World A, the shape of the owner's case: two R75 payments on day 1 (30 Nov, one R150 slip), one undone as a copy by mistake. Her
 * credit paid L-0001 when it opened; L-0002 found no credit, so she was on hold from its due time (8 Dec) until her next payment
 * (P-0203, 10 Dec), which paid it; L-0003 then found no credit either, and she is on hold for it from 17 Dec. With the undone R75
 * back, credit would have paid L-0002 too and P-0203 would have been credit when L-0003 opened: neither hold was deserved.
 */
const T1 = t('2026-11-30T09:05:00Z'); // when the undone payment reached the app
function worldA(bAmount = 75) {
  return {
    ...admins(),
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: false, openedAt: t('2026-12-01T08:00:00Z'), due: t('2026-12-06T08:00:00Z'), person: 'First Pretend' },
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, openedAt: t('2026-12-03T08:00:00Z'), due: t('2026-12-08T08:00:00Z'), person: 'Second Pretend' },
    [`${S}/calls/L-0003`]: { id: 'L-0003', amount: 75, open: true, openedAt: t('2026-12-12T08:00:00Z'), due: t('2026-12-17T08:00:00Z'), person: 'Third Pretend' },
    [`${S}/members/BP-0051`]: person('BP-0051', { calls: { 'L-0001': 'credit', 'L-0002': 'paid' },
      holds: [{ callId: 'L-0002', since: t('2026-12-08T08:00:00Z'), until: t('2026-12-10T09:00:00Z'), endedBy: 'payment', ref: 'P-0203' }],
      onHold: { since: t('2026-12-17T08:00:00Z'), callId: 'L-0003', fromDue: true },
      creditLog: [{ amount: 75, reason: 'Paid 1 contribution in advance (P-0201)', ref: 'P-0201', at: t('2026-11-30T10:00:00Z') },
        { amount: bAmount, reason: `Paid R${bAmount} in advance (P-0202)`, ref: 'P-0202', at: t('2026-11-30T10:01:00Z') },
        { amount: -bAmount, reason: 'Undone: P-0202 (same slip as P-0201)', ref: 'P-0202', at: t('2026-11-30T11:00:00Z') },
        { amount: -75, reason: 'Used for L-0001', by: 'The app', at: t('2026-12-01T08:00:00Z') }] }),
    [`${S}/payments/P-0201`]: ahead('P-0201', 'BP-0051', 75, t('2026-11-30T09:00:00Z')),
    [`${S}/payments/P-0202`]: ahead('P-0202', 'BP-0051', bAmount, T1, { status: 'undone', undonePair: 'P-0201', undoneBy: 'Admin B', undoneAt: t('2026-11-30T11:00:00Z'), undoneReason: 'same slip as P-0201', undoOwes: [] }),
    [`${S}/payments/P-0203`]: paid('P-0203', 'BP-0051', 'L-0002', t('2026-12-10T09:00:00Z')),
    [`${S}/ledger/pay-P-0201`]: { id: 'pay-P-0201', dir: 'in', kind: 'payment', amount: 75, cents: true, ref: 'P-0201', day: '2026-11-30' },
    [`${S}/ledger/pay-P-0202`]: { id: 'pay-P-0202', dir: 'in', kind: 'payment', amount: bAmount, cents: true, ref: 'P-0202', day: '2026-11-30' },
    [`${S}/ledger/pay-P-0202-undo`]: { id: 'pay-P-0202-undo', dir: 'in', kind: 'payment', amount: -bAmount, cents: true, ref: 'P-0202', day: '2026-11-30' },
    [`${S}/ledger/pay-P-0203`]: { id: 'pay-P-0203', dir: 'in', kind: 'payment', amount: 75, cents: true, ref: 'P-0203', day: '2026-12-10' },
    [`${S}/doubleChecks/P-0201+P-0202`]: { key: 'P-0201+P-0202', pair: ['P-0201', 'P-0202'], bp: 'BP-0051', decision: 'undone', undone: 'P-0202', reason: 'same slip as P-0201', by: 'Admin B' },
    [`${S}/deposits/line1`]: { id: 'line1', date: '2026-11-30', desc: 'MADE UP BANK LINE', amount: 75 + bAmount, status: 'assigned', bp: 'BP-0051', payNo: 'P-0201' },
  };
}

/*
 * World R, a member restored the 2.37.0 way (before this release), the shape of the case of 20 December with made-up numbers: L-0003
 * and L-0004 opened two minutes apart and were due together on 11 Dec, so she owed both, and one hold was kept, for L-0003, until
 * P-0320 (15 Dec). Restoring P-0312 voided that hold ("paid in time": its R75 paid one contribution) although she was still one short,
 * and it ended her later L-0004 hold (from 15 Dec 20:00) only at the restore, although by then her payments had paid everything.
 */
const T2 = t('2026-12-04T07:10:00Z'); // when the restored payment reached the app
const RESTORED_AT = t('2026-12-20T10:00:00Z');
function worldR() {
  return {
    ...admins(),
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: false, openedAt: t('2026-11-26T08:00:00Z'), due: t('2026-11-28T08:00:00Z'), person: 'First Pretend' },
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: false, openedAt: t('2026-12-01T08:00:00Z'), due: t('2026-12-03T08:00:00Z'), person: 'Second Pretend' },
    [`${S}/calls/L-0003`]: { id: 'L-0003', amount: 75, open: true, openedAt: t('2026-12-06T10:00:00Z'), due: t('2026-12-11T10:00:00Z'), person: 'Third Pretend' },
    [`${S}/calls/L-0004`]: { id: 'L-0004', amount: 75, open: true, openedAt: t('2026-12-06T10:02:00Z'), due: t('2026-12-11T10:02:00Z'), person: 'Fourth Pretend' },
    [`${S}/members/BP-0071`]: person('BP-0071', { calls: { 'L-0001': 'paid', 'L-0002': 'credit', 'L-0003': 'paid', 'L-0004': 'paid' },
      holds: [
        { callId: 'L-0002', since: t('2026-12-03T08:30:00Z'), until: t('2026-12-04T08:00:00Z'), endedBy: 'credit', ref: '' },
        { callId: 'L-0003', since: t('2026-12-11T10:15:00Z'), until: t('2026-12-11T10:15:00Z'), endedBy: 'paid-in-time', void: true, ref: 'P-0312',
          restored: { from: 'P-0312', at: RESTORED_AT, was: { until: t('2026-12-15T12:00:00Z'), endedBy: 'payment', ref: 'P-0320', void: false } } },
        { callId: 'L-0004', since: t('2026-12-15T20:00:00Z'), until: RESTORED_AT, endedBy: 'payment', ref: 'P-0312' }],
      creditLog: [{ amount: 75, reason: 'Paid R75 in advance (P-0311)', ref: 'P-0311', at: t('2026-12-04T08:00:00Z') }, { amount: -75, reason: 'Used for L-0002', by: 'The app', at: t('2026-12-04T08:00:00Z') }] }),
    [`${S}/payments/P-0301`]: paid('P-0301', 'BP-0071', 'L-0001', t('2026-11-27T09:00:00Z'), { applied: undefined }),
    [`${S}/payments/P-0311`]: ahead('P-0311', 'BP-0071', 75, t('2026-12-04T07:00:00Z')),
    [`${S}/payments/P-0312`]: paid('P-0312', 'BP-0071', 'L-0004', T2, { round: 2, restored: { at: RESTORED_AT, by: 'Owner Person', approvedBy: 'Admin C', pair: 'P-0311' } }),
    [`${S}/payments/P-0320`]: paid('P-0320', 'BP-0071', 'L-0003', t('2026-12-15T12:00:00Z')),
    // A restored member whose later holds are right: not listed.
    [`${S}/members/BP-0072`]: person('BP-0072', { calls: { 'L-0001': 'paid' }, holds: [] }),
    [`${S}/payments/P-0330`]: paid('P-0330', 'BP-0072', 'L-0001', t('2026-11-27T09:00:00Z'), { restored: { at: RESTORED_AT } }),
    // Open support requests of BP-0071: a death on 13 Dec (stopped again once the hold is put back) and on 21 Dec (no stop any more).
    [`${S}/requests/C-0021`]: { no: 'C-0021', bp: 'BP-0071', status: 'pending', dateOfDeath: '2026-12-13' },
    [`${S}/requests/C-0022`]: { no: 'C-0022', bp: 'BP-0071', status: 'pending', dateOfDeath: '2026-12-21', holdClash: { lines: ['SUPPORT WAS ON HOLD …'] } },
  };
}

let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const member = (bp) => docs[`${S}/members/${bp}`];
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);
const calls = () => pick('calls');
const use = (w) => { docs = w; env.db = memDb(docs); };

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => {} };
  use(worldA());
});

test('the restore follows the chain: two R75 on day 1, one undone, a later payment paid the next contribution; restored, both later holds are void', async () => {
  const { dry } = await adminRestorePayment(as(OWNER, { no: 'P-0202', dryRun: true }));
  // The dry run lists both: L-0002 (its own rands) and L-0003 (the chain: P-0203 would have been credit when L-0003 opened).
  assert.deepStrictEqual(dry.holds.map((h) => [h.callId, h.current, h.how, !!h.chain]), [['L-0002', false, 'void', false], ['L-0003', true, 'void', true]]);
  assert.match(dry.holds[1].why, /payments had paid every contribution due when it began/);
  assert.deepStrictEqual(dry.paid, ['L-0003'], 'the money is applied as of now, as before: it pays what she owes now');
  // 2.37.0 (without her other payments): the L-0003 hold only ended at the restore.
  const old = restore.restorePlan(structuredClone(member('BP-0051')), docs[`${S}/payments/P-0202`], { calls: calls(), society: SOC, at: new Date() });
  assert.deepStrictEqual(old.holds.map((h) => [h.callId, h.how]), [['L-0002', 'void'], ['L-0003', 'ends']]);

  const asked = await adminRestorePayment(as(OWNER, { no: 'P-0202', reason: 'One R150 slip, both are real' }));
  assert.match(docs[`${S}/fixes/${asked.no}`].summary, /holds: L-0002: void \(paid in time\); current hold L-0003: void \(paid in time\)/);
  await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }));
  const m = member('BP-0051');
  assert.deepStrictEqual([m.onHold, m.calls['L-0003'], m.credit], [undefined, 'paid', 0], 'nothing about the money changes: P-0202 pays L-0003 as before');
  const by = Object.fromEntries(m.holds.map((h) => [h.callId, h]));
  assert.deepStrictEqual([by['L-0002'].void, by['L-0002'].endedBy, by['L-0002'].ref], [true, 'paid-in-time', 'P-0202']);
  assert.deepStrictEqual([by['L-0003'].void, by['L-0003'].endedBy, by['L-0003'].ref, by['L-0003'].chain.from, by['L-0003'].chain.how, by['L-0003'].chain.was.void], [true, 'paid-in-time', 'P-0202', 'P-0202', 'void', false]);
  assert.strictEqual(ms(by['L-0003'].since), ms(t('2026-12-17T08:00:00Z')), 'kept in the record, from when it began');
  for (const d of ['2026-12-09', '2026-12-18', '2026-12-21']) assert.deepStrictEqual(rules.holdStops(m, d), [], `no stop on ${d}`);
  const l = logs().filter((x) => x.action === 'Support hold put right after a restore').map((x) => x.details);
  assert.strictEqual(l.length, 2);
  assert.match(l.find((x) => /L-0003/.test(x)), /^BP-0051: L-0003 \(current hold\), on hold from 17 Dec 10:00: void, paid in time \(P-0202 reached the app 30 Nov 11:05\); checked again with all the member's payments: /);
});

test('negative: the money really was short (the restored payment was R50), so the later holds stay', async () => {
  use(worldA(50));
  const { dry } = await adminRestorePayment(as(OWNER, { no: 'P-0202', dryRun: true }));
  assert.deepStrictEqual(dry.holds.map((h) => [h.callId, h.current, h.how]), [['L-0003', true, 'stays']]);
  const asked = await adminRestorePayment(as(OWNER, { no: 'P-0202', reason: 'Slip shows R125' }));
  await adminFixDecide(as(B, { no: asked.no, decision: 'confirmed' }));
  const m = member('BP-0051');
  assert.deepStrictEqual([m.onHold && m.onHold.callId, m.holds.length, m.holds[0].void, m.holds[0].ref], ['L-0003', 1, undefined, 'P-0203'], 'the L-0002 hold and the current one stay');
  assert.strictEqual(rules.holdStops(m, '2026-12-09').length, 1, 'a death on 9 Dec is still stopped');
  assert.strictEqual(logs().filter((x) => x.action === 'Support hold put right after a restore').length, 0);
});

test('two contributions due at once: the restore no longer voids a hold while she was still one short, and voids the later one', () => {
  // World R as it was before the restore: P-0312 undone, the L-0003 hold ended by P-0320, on hold now for L-0004.
  use(worldR());
  const m = member('BP-0071');
  m.calls = { 'L-0001': 'paid', 'L-0002': 'credit', 'L-0003': 'paid' };
  m.holds = [m.holds[0], { callId: 'L-0003', since: t('2026-12-11T10:15:00Z'), until: t('2026-12-15T12:00:00Z'), endedBy: 'payment', ref: 'P-0320' }];
  m.onHold = { since: t('2026-12-15T20:00:00Z'), callId: 'L-0004' };
  const b = { ...docs[`${S}/payments/P-0312`], status: 'undone', restored: null, applied: { paid: [], credit: 75, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } };
  const pays = pick('payments').filter((p) => p.bp === 'BP-0071');
  const plan = restore.restorePlan(m, b, { calls: calls(), society: SOC, at: RESTORED_AT, payments: pays });
  assert.deepStrictEqual(plan.holds.map((h) => [h.callId, h.current, h.how]), [['L-0004', true, 'void']]);
  assert.deepStrictEqual([m.holds[1].void, ms(m.holds[1].until)], [undefined, ms(t('2026-12-15T12:00:00Z'))], 'the L-0003 hold stays: she still owed L-0004');
  assert.strictEqual(rules.holdStops(m, '2026-12-13').length, 1, 'a death on 13 Dec is stopped');
  assert.strictEqual(rules.holdStops(m, '2026-12-18').length, 1, 'and up to 72 hours after she caught up');
  assert.deepStrictEqual(rules.holdStops(m, '2026-12-19'), []);
  assert.deepStrictEqual(rules.holdStops(m, '2026-12-21'), [], 'the L-0004 hold is void');
});

test('the rule: short times, paid late with no other hold keeps the 72-hour gap, money taken off by hand counts, the joining fee does not', () => {
  const cs = [{ id: 'L-0001', amount: 75, due: t('2026-12-01T08:00:00Z') }, { id: 'L-0002', amount: 75, due: t('2026-12-08T08:00:00Z') }];
  const m = person('BP-0081', { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } });
  const pays = [{ no: 'P-1', bp: 'BP-0081', status: 'confirmed', amount: 140, items: ['REG', 'L-0001'], receivedAt: t('2026-11-30T08:00:00Z') },
    paid('P-2', 'BP-0081', 'L-0002', t('2026-12-09T10:00:00Z'))];
  assert.deepStrictEqual(chain.moneyIn(m, pays, SOC, cs).map((x) => x.amount), [75, 75], 'R140 with the joining fee is R75 for contributions');
  const short = chain.shortTimes(chain.moneyIn(m, pays, SOC, cs), chain.owedCalls(m, cs, SOC));
  assert.deepStrictEqual(short.map((s) => [s.from, s.to]), [[ms(cs[1].due), ms(t('2026-12-09T10:00:00Z'))]]);
  // A hold put on by an old check after she paid late (9 Dec 12:00): she was not short then, but no other hold shows the late
  // payment, so it is not made void (the 72-hour gap after paying late stays).
  m.holds = [{ callId: 'L-0002', since: t('2026-12-09T12:00:00Z'), until: t('2026-12-09T12:00:00Z'), endedBy: 'payment', ref: 'P-2' }];
  let p = chain.chainPlan(m, { payments: pays, calls: cs, society: SOC });
  assert.deepStrictEqual(p.changes, []);
  assert.match(p.keep[0].why, /paid late before it began .* no other hold shows it, so the 72-hour gap stays/);
  // With a kept hold that shows it (from the due time to the payment), the later one is void.
  m.holds.unshift({ callId: 'L-0002', since: cs[1].due, until: t('2026-12-09T10:00:00Z'), endedBy: 'payment', ref: 'P-2' });
  p = chain.chainPlan(m, { payments: pays, calls: cs, society: SOC });
  assert.deepStrictEqual(p.changes.map((c) => [c.i, c.how]), [[1, 'void']]);
  // R75 taken off her credit by hand before the hold began: she was short again, so nothing is void.
  m.creditLog = [{ amount: -75, reason: 'Given back after leaving (K-0001)', at: t('2026-12-09T11:00:00Z') }];
  assert.deepStrictEqual(chain.chainPlan(m, { payments: pays, calls: cs, society: SOC }).changes, []);
  // Holds that began before the restored payment, and holds the app lifted itself, are never looked at.
  m.creditLog = [];
  assert.deepStrictEqual(chain.chainPlan(m, { payments: pays, calls: cs, society: SOC, after: ms(t('2026-12-10T00:00:00Z')) }), { changes: [], keep: [] });
  m.holds = [{ callId: 'L-0002', since: t('2026-12-09T12:00:00Z'), until: t('2026-12-09T13:00:00Z'), endedBy: 'not-due', void: true }];
  assert.deepStrictEqual(chain.chainPlan(m, { payments: pays, calls: cs, society: SOC }), { changes: [], keep: [] });
});

test('2.118.0: help moved to another family was given before: it is not money out again', () => {
  const at = t('2026-12-09T11:00:00Z'), log = [{ amount: 20, reason: 'Paid R20 in advance (made up)', at }, { amount: -20, reason: 'Help to finish L-0002 (C-0002)', at }];
  const both = [{ amount: 5, reason: 'Help to finish L-0002 (C-0002), moved to L-0001 (C-0001)', at }, { amount: -5, reason: 'Help to finish L-0001 (C-0001), moved from L-0002 (C-0002)', at }];
  const sum = (creditLog) => chain.moneyIn({ bp: 'BP-0001', creditLog, calls: {} }, [], SOC, []).reduce((n, x) => n + x.amount, 0);
  assert.strictEqual(sum([...log, ...both]), sum(log));
});

test('the repair, rules: for members restored before, a hold voided while she was short is put back and the later one is void', () => {
  use(worldR());
  assert.deepStrictEqual(restoredMembers(pick('payments')).map((r) => [r.bp, r.from, r.after]), [['BP-0071', 'P-0312', ms(T2)], ['BP-0072', 'P-0330', ms(t('2026-11-27T09:00:00Z'))]]);
  const plan = holdChainPlan(pick('members'), pick('payments'), calls(), SOC);
  assert.deepStrictEqual(plan.fix.map((f) => [f.bp, f.from, f.changes.map((c) => [c.callId, c.how, ms(c.until)])]),
    [['BP-0071', 'P-0312', [['L-0003', 'back', ms(t('2026-12-15T12:00:00Z'))], ['L-0004', 'void', ms(t('2026-12-15T20:00:00Z'))]]]]);
  assert.match(plan.fix[0].changes[0].why, /a contribution short when it began \(from 11 Dec 12:02 to 15 Dec 14:00\)/);
  assert.match(plan.fix[0].changes[1].why, /shown by an earlier hold/);
  // The super admin's own membership is never in what they ask.
  const own = holdChainPlan(pick('members'), pick('payments'), calls(), SOC, { own: 'BP-0071' });
  assert.deepStrictEqual([own.fix, own.refuse.map((r) => r.bp)], [[], ['BP-0071']]);
});

test('the repair: only a super admin checks or asks; Claude cannot; the dry run lists the holds and saves nothing', async () => {
  use(worldR());
  await assert.rejects(adminHoldChainRepair(as(B, { dryRun: true })), /Only a super admin/);
  await assert.rejects(adminHoldChainRepair({ auth: { token: { robot: true, email: 'robot@test.local' } }, data: { sid: SID, dryRun: true } }), { code: 'permission-denied' });
  const before = JSON.stringify(docs);
  const r = await adminHoldChainRepair(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual(r.fix.map((f) => [f.bp, f.changes.map((c) => `${c.callId} ${c.how}`)]), [['BP-0071', ['L-0003 back', 'L-0004 void']]]);
  assert.match(r.summary, /^2 holds to change, no money or credit changes · BP-0071 \(restored P-0312\): L-0003 from 11 Dec 12:15: put back, ends 15 Dec 14:00, L-0004 from 15 Dec 22:00: void \(paid in time\)$/);
  assert.ok(!/Made|Up\b/.test(JSON.stringify(r)), 'numbers only, never a name');
  assert.strictEqual(JSON.stringify(docs), before, 'nothing saved');
  const text = holdChainText(r);
  assert.match(text.head, /^2 holds to change, for 1 member\. No money or credit changes\.$/);
  assert.match(text.fix[1], /^BP-0071 · L-0004 · on hold from .*: void \(paid in time\) \(was until .*\)\. Why: .*Restored payment: P-0312$/);
});

test('the repair: asked by the super admin, never approved by the asker, approved by a different full admin; only the holds change', async () => {
  use(worldR());
  assert.deepStrictEqual(rules.holdStops(member('BP-0071'), '2026-12-13'), [], 'before: a death on 13 Dec is not stopped');
  assert.strictEqual(rules.holdStops(member('BP-0071'), '2026-12-21').length, 1, 'before: a death on 21 Dec is stopped');
  await assert.rejects(adminHoldChainRepair(as(OWNER, { reason: '' })), /Say why/);
  const asked = await adminHoldChainRepair(as(OWNER, { reason: 'Holds after the restore of P-0312' }));
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  const fix = docs[`${S}/fixes/${asked.no}`];
  assert.deepStrictEqual([fix.kind, fix.label, fix.bps], ['holdChain', chain.LABEL, ['BP-0071']]);
  assert.strictEqual(JSON.stringify(member('BP-0071').holds[2].void), undefined, 'nothing changes until it is approved');
  await assert.rejects(adminFixDecide(as(OWNER, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await assert.rejects(adminHoldChainRepair(as(OWNER, { reason: 'Again' })), /already waiting/);

  const keep = canon([pick('payments'), member('BP-0071').calls, member('BP-0071').credit, member('BP-0071').creditLog]);
  const r = (await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }))).result;
  assert.deepStrictEqual(r.holds.map((h) => [h.bp, h.callId, h.how]), [['BP-0071', 'L-0003', 'back'], ['BP-0071', 'L-0004', 'void']]);
  assert.strictEqual(r.requests, 2);
  const m = member('BP-0071');
  assert.strictEqual(canon([pick('payments'), m.calls, m.credit, m.creditLog]), keep, 'money, credit and contributions do not change');
  const [, h3, h4] = m.holds;
  assert.deepStrictEqual([h3.void, h3.endedBy, h3.ref, ms(h3.until), h3.repair, h3.chain.how, h3.chain.was.void, h3.chain.by, h3.chain.approvedBy, h3.restored.from],
    [undefined, 'payment', 'P-0320', ms(t('2026-12-15T12:00:00Z')), 'hold-after-restore-2.39.1', 'back', true, 'Owner Person', 'Admin C', 'P-0312']);
  assert.deepStrictEqual([h4.void, h4.endedBy, h4.ref, h4.repair, h4.chain.how, ms(h4.chain.was.until)], [true, 'paid-in-time', 'P-0312', 'hold-after-restore-2.39.1', 'void', ms(RESTORED_AT)]);
  assert.strictEqual(rules.holdStops(m, '2026-12-13').length, 1, 'after: a death on 13 Dec is stopped again');
  assert.strictEqual(rules.holdStops(m, '2026-12-18').length, 1);
  assert.deepStrictEqual([rules.holdStops(m, '2026-12-19'), rules.holdStops(m, '2026-12-21')], [[], []]);
  assert.strictEqual(docs[`${S}/requests/C-0021`].holdClash.lines.length, 1, 'the open request of 13 Dec gets its Hold clash');
  assert.strictEqual(docs[`${S}/requests/C-0022`].holdClash, null, 'the one of 21 Dec no longer has one');
  const l = logs();
  const lines = l.filter((x) => x.action === 'Support hold put right after a restore').map((x) => x.details);
  assert.strictEqual(lines.length, 2);
  assert.match(lines.find((x) => /L-0004/.test(x)), /^BP-0071: L-0004, on hold from 15 Dec 22:00: void, paid in time \(checked again with all the member's payments after restoring P-0312: .*\); it was until 20 Dec 12:00 \(repair hold-after-restore-/);
  assert.match(l.find((x) => x.action === 'Support hold put right after a restore').admin, /Owner Person, approved by Admin C/);
  assert.strictEqual(l.filter((x) => x.action === `Repair: ${chain.LABEL.toLowerCase()}`).length, 1);
  // Run again: nothing to change.
  const again = await adminHoldChainRepair(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual(again.fix, []);
  await assert.rejects(adminHoldChainRepair(as(OWNER, { reason: 'Once more' })), /Nothing to change/);
});

test('the repair: when the holds changed after it was asked, approving changes nothing', async () => {
  use(worldR());
  const asked = await adminHoldChainRepair(as(OWNER, { reason: 'Holds after the restore of P-0312' }));
  member('BP-0071').holds.pop(); // meanwhile the L-0004 record went (made up)
  await assert.rejects(adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' })), /records changed since this was asked.*Nothing was changed/);
  assert.strictEqual(member('BP-0071').holds[1].void, true);
  assert.strictEqual(docs[`${S}/fixes/${asked.no}`].status, 'to-check');
});

test('the repair is a second-admin fix on both sites', () => {
  assert.ok(TWO_ADMIN_FIXES.includes('holdChain') && fixKinds().includes('holdChain'));
  assert.strictEqual(chain.REPAIR, 'hold-after-restore-2.39.1');
});
