// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.0, "Claude proposes, two admins approve" (the owner's decisions of 24 Dec 2026): each rule on its own (proposals.js, pure), then
// the whole way on the small in-memory store with the server's own code: Claude proposes, a full admin accepts (A), a different full
// admin confirms (B); the payment, the member's money paid ahead and the ledger are right; then it is put back the same way.
// Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { adminProposalAdd, adminProposals, adminProposalOpen, adminProposalDecide, adminProposalPutBack, adminProposalSwitch } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_ACTIONS, ROBOT_EMAIL, robotWhat } from '../../supabase/functions/api/lib/robot.js';
import { read, memberCreditLine } from '../../supabase/functions/api/lib/reads.js';
import { weekNumbers, weekText } from '../../supabase/functions/api/lib/week.js';
import { FIX_DAYS } from '../../supabase/functions/api/lib/fixes.js';
import { PROOF } from './evidence.mjs';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, DAY = 864e5, t = (s) => new Date(s);
const KEY = 'L0123456789abcdef', KEY2 = 'Lfedcba9876543210';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const REASON = 'bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150';
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const prop = (no) => docs[`${S}/proposals/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const entries = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/ledger/`)).map(([, d]) => d);
const payments = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/payments/`)).map(([, d]) => d);

/** A member who paid R150 for L-0001 (R75) and R75 ahead, recorded by Admin rec, where the bank shows R75. */
function world({ credit = 75, calls = {}, extra = {} } = {}) {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/admins/c@test.local`]: adm('c', { bp: 'BP-0001' }), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/admins/sup2@test.local`]: adm('sup2', { super: true }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/private/proposals`]: { on: true },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, openedAt: t('2026-11-20') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit, creditLog: [], calls: { 'L-0001': 'paid', ...calls }, ...extra },
    [`${S}/members/BP-0009`]: { bp: 'BP-0009', name: 'Own', surname: 'Er', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 0, creditLog: [], calls: {} },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', source: 'statement', recordedBy: 'rec@test.local',
      decidedBy: 'Admin a', decidedByEmail: 'a@test.local', decidedAt: t('2026-12-04'), applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
  };
  env.db = memDb(docs);
  env.files = { signedUrl: async (p) => `https://files.invalid/${encodeURIComponent(p)}`, upload: async () => {} };
}
const propose = (extra = {}) => adminProposalAdd(robot({ kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON, ...extra }));

/* ---------------- the rules, one by one (pure) ---------------- */

test('the caps: R500 a proposal, 100 waiting, 100 made a day, R2,000 confirmed a day; 10 confirmed at once; 7 days as a fix', () => {
  assert.deepStrictEqual([P.CAP_EACH, P.CAP_DAY, P.CAP_WAITING, P.CAP_MADE, P.CONFIRM_MAX, P.PUT_BACK_DAYS], [500, 2000, 100, 100, 10, 30]);
  assert.strictEqual(P.EXPIRE_DAYS, FIX_DAYS);
  assert.strictEqual(P.capBlock({ amount: 500, waiting: 99, made: 99 }), '');
  assert.match(P.capBlock({ amount: 500.01 }), /more than R500, the most one proposal may change\. An admin fixes it by hand\./);
  assert.match(P.capBlock({ amount: -600 }), /R600 is more than R500/, 'a change down counts the same');
  assert.match(P.capBlock({ amount: 75, waiting: 100 }), /100 proposals are already waiting/);
  assert.match(P.capBlock({ amount: 75, made: 100 }), /already made 100 proposals today/);
  assert.strictEqual(P.dayCapBlock(75, 1925), '');
  assert.match(P.dayCapBlock(75.01, 1925), /R1,925 of changes were already confirmed today; R75\.01 more is over R2,000 a day/);
});

test('Claude may never propose these kinds, whatever else the name says; a kind that changes money needs two admins', () => {
  for (const k of ['payoutPart', 'approveDeath', 'rejectDeath', 'nameHoldClear', 'putHoldOn', 'liftHold', 'extendHold', 'familyAdd', 'markLeft', 'refundPay', 'nextOfKin',
    'cellChange', 'newCode', 'signInLink', 'payLink', 'buddyLink', 'adminRole', 'settingChange', 'switchOff', 'helpToFinish', 'potGive', 'messageSend', 'sponsorFix', 'memberEdit', 'creditAdd'])
    assert.match(P.neverKind(k), /Claude may never propose this/, k);
  for (const k of ['setAmount', 'putBack', 'flagNote', 'doubleNote']) assert.strictEqual(P.neverKind(k), '', k);
  assert.throws(() => P.registerKind('liftHold', { changes: 'records', approvers: 2 }), /may never propose/);
  assert.throws(() => P.registerKind('setThing', { changes: 'money', approvers: 1 }), /needs two admins/);
  assert.throws(() => P.registerKind('setThing', { changes: 'records', approvers: 1 }), /needs two admins/);
  assert.throws(() => P.registerKind('setThing', { changes: 'money', approvers: 3 }), /approvers must be 1 or 2/);
  assert.throws(() => P.registerKind('setThing', { changes: 'anything', approvers: 2 }), /money, records or notes/);
  assert.strictEqual(P.kindOf('setAmount').approvers, 2);
  assert.strictEqual(P.kindOf('setAmount').changes, 'money');
  assert.strictEqual(P.approversOf({ kind: 'setAmount' }), 2);
  assert.strictEqual(P.approversOf({ kind: 'nothingLikeThis' }), 2, 'an unknown kind never needs fewer than two');
});

test("Claude's reason: numbers and plain words only, never a name (and the refusal never repeats it)", () => {
  assert.deepStrictEqual(P.cleanReason(REASON), { reason: REASON });
  const bad = P.cleanReason('paid by Thandeka Inventedname R75');
  assert.match(bad.error, /never a name/);
  assert.ok(!/Thandeka/.test(bad.error));
  assert.match(P.cleanReason('ok').error, /Give the reason/);
});

test('who: A is any full admin (the owner too), never Claude; B is never A, never the owner Claude works for, never the recorder, never own BP; B opens first', () => {
  const p = { no: 'Q-0001', kind: 'setAmount', status: 'proposed', target: { payNo: 'P-0101', bp: 'BP-0001' } };
  const who = (n, extra) => ({ email: `${n}@test.local`, name: `Admin ${n}`, role: 'full', ...extra });
  assert.strictEqual(P.acceptBlock(p, who('owner', { super: true })), '', 'the admin Claude works for may be A');
  assert.match(P.acceptBlock(p, { robot: true, role: 'robot' }), /Claude \(the robot\) cannot do this/);
  assert.match(P.acceptBlock(p, who('look', { role: 'limited' })), /Only full admins/);
  assert.match(P.acceptBlock(p, who('c', { bp: 'bp-0001' })), /your own membership/);
  const acc = { ...p, status: 'accepted', accepted: { by: 'Admin owner', byEmail: 'owner@test.local' }, opened: [{ email: 'b@test.local', line: t('2026-12-24'), slip: t('2026-12-24') }] };
  const ctx = { bosses: ['owner@test.local'], recorders: ['rec@test.local'], needSlip: true };
  assert.strictEqual(P.confirmBlock(acc, who('b'), ctx), '');
  assert.match(P.confirmBlock(acc, who('owner'), ctx), /You accepted Q-0001/);
  assert.match(P.confirmBlock({ ...acc, accepted: { byEmail: 'a@test.local' } }, who('OWNER'), ctx), /Claude works for you, so you can accept its proposals but never confirm them/);
  assert.match(P.confirmBlock({ ...acc, opened: [{ email: 'rec@test.local', line: 1, slip: 1 }] }, who('rec'), ctx), /You recorded or added what Q-0001 corrects/);
  assert.match(P.confirmBlock({ ...acc, opened: [{ email: 'c@test.local', line: 1, slip: 1 }] }, who('c', { bp: 'BP-0001' }), ctx), /your own membership/);
  assert.match(P.confirmBlock({ ...acc, opened: [{ email: 'b@test.local', line: 1 }] }, who('b'), ctx), /Open the slip and the bank line on the card first/);
  assert.strictEqual(P.confirmBlock({ ...acc, opened: [{ email: 'b@test.local', line: 1 }] }, who('b'), { ...ctx, needSlip: false }), '', 'no slip: the bank line is enough');
  assert.match(P.confirmBlock({ ...acc, opened: [] }, who('b'), { ...ctx, needSlip: false }), /Open the bank line on the card first/);
  assert.match(P.confirmBlock(acc, { robot: true }, ctx), /Claude \(the robot\) cannot do this/);
  assert.match(P.confirmBlock(p, who('b'), ctx), /must be accepted by a full admin first/);
});

test('time: 7 days to wait, then expired; a change can be put back for 30 days, once', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const p = { no: 'Q-0001', status: 'proposed', createdAt: new Date(now - 7 * DAY + 1000) };
  assert.strictEqual(P.statusNow(p, now), 'proposed');
  assert.strictEqual(P.statusNow({ ...p, createdAt: new Date(now - 7 * DAY - 1000) }, now), 'expired');
  assert.strictEqual(P.statusNow({ ...p, status: 'confirmed', createdAt: new Date(now - 40 * DAY) }, now), 'confirmed', 'a decided one never expires');
  const done = { no: 'Q-0002', kind: 'setAmount', status: 'confirmed', confirmed: { at: new Date(now - 29 * DAY) } };
  assert.strictEqual(P.putBackBlock(done, now), '');
  assert.match(P.putBackBlock({ ...done, confirmed: { at: new Date(now - 31 * DAY) } }, now), /more than 30 days ago/);
  assert.match(P.putBackBlock({ ...done, putBack: 'Q-0003' }, now), /already put back/);
  assert.match(P.putBackBlock({ ...done, kind: 'putBack' }, now), /Only a change Claude proposed/);
});

test('the switch: off unless switched on; a kind can be off; a kind switches itself off after 2 put back or over 20% wrong in 30 days', () => {
  assert.strictEqual(P.switchedOn(null), false);
  assert.strictEqual(P.switchedOn({ on: true }, 'setAmount'), true);
  assert.strictEqual(P.switchedOn({ on: true, kinds: { setAmount: { on: false } } }, 'setAmount'), false);
  assert.match(P.offText({ on: true, kinds: { setAmount: { on: false, auto: true } } }, 'setAmount'), /by themselves/);
  const now = Date.parse('2026-12-24T10:00:00Z'), at = new Date(now - DAY), old = new Date(now - 40 * DAY);
  const ok = (n) => Array.from({ length: n }, () => ({ status: 'confirmed', confirmed: { at } }));
  const wrong = { status: 'rejected', rejected: { at, chip: 'wrong' } };
  assert.strictEqual(P.autoOff([...ok(4), wrong], [], now), '', '1 of 5 is 20%: not more');
  assert.match(P.autoOff([...ok(3), wrong], [], now), /1 of 4 decided in 30 days were turned down as wrong/);
  assert.strictEqual(P.autoOff([...ok(3), { status: 'rejected', rejected: { at, chip: 'unsure' } }], [], now), '', 'not sure is not wrong');
  assert.strictEqual(P.autoOff([...ok(3), { status: 'rejected', rejected: { at: old, chip: 'wrong' } }], [], now), '', 'only the last 30 days');
  assert.strictEqual(P.autoOff(ok(5), [{ status: 'confirmed', confirmed: { at } }], now), '');
  assert.match(P.autoOff(ok(5), [{ status: 'confirmed', confirmed: { at } }, { status: 'confirmed', confirmed: { at } }], now), /2 of its changes were put back/);
});

test('owing more: never while the family has an open request or in 30 days after a death, never in the first 7 days on hold', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const m = { bp: 'BP-0001', status: 'active', family: [] };
  assert.strictEqual(P.oweMoreBlock(m, [], now), '');
  assert.match(P.oweMoreBlock(m, [{ status: 'pending' }], now), /dealing with a death/);
  assert.match(P.oweMoreBlock({ ...m, family: [{ deceasedAt: new Date(now - 29 * DAY) }] }, [], now), /dealing with a death/);
  assert.strictEqual(P.oweMoreBlock({ ...m, family: [{ deceasedAt: new Date(now - 31 * DAY) }] }, [], now), '');
  assert.match(P.oweMoreBlock({ ...m, onHold: { since: new Date(now - 6 * DAY) } }, [], now), /first 7 days on hold/);
  assert.strictEqual(P.oweMoreBlock({ ...m, onHold: { since: new Date(now - 8 * DAY) } }, [], now), '');
});

test('setAmount: all three agree on a lower amount; only money paid ahead it made; a higher amount is a top-up; a hold is never started in the past', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  const p = { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', applied: { paid: ['L-0001'], credit: 75, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } };
  const member = { bp: 'BP-0001', status: 'active', credit: 75, calls: { 'L-0001': 'paid' }, family: [] };
  const prop = { target: { payNo: 'P-0101', bp: 'BP-0001' }, before: P.paySnapshot(p), change: { to: 75, lineKey: KEY } };
  const tie = (o = {}) => ({ kind: 'line', id: KEY, key: KEY, amount: 75, nos: ['P-0101'], day: '2026-12-03', desc: '', ...o });
  const facts = { p, member, line: { key: KEY, in: 75, out: 0 }, ties: [tie()], payEntry: { amount: 150 }, calls: [{ id: 'L-0001', open: false, amount: 75 }], levy: 75, now };
  const ok = P.setAmountPlan(prop, facts);
  assert.strictEqual(ok.state, 'ok');
  assert.deepStrictEqual([ok.diff, ok.credit, ok.unpay, ok.parts], [75, 0, [], { reg: 0, contrib: 0, ahead: -75, extra: 0 }]);
  assert.match(P.setAmountPlan({ ...prop, change: { to: 160, lineKey: KEY } }, facts).why, /top-up/);
  assert.match(P.setAmountPlan({ ...prop, change: { to: 50, lineKey: KEY } }, facts).why, /only R75 of P-0101 became money paid ahead/);
  assert.match(P.setAmountPlan(prop, { ...facts, line: { key: KEY, in: 70, out: 0 } }).why, /is R70, not R75/);
  assert.match(P.setAmountPlan(prop, { ...facts, ties: [tie({ nos: ['P-0101', 'P-0102'] })] }).why, /not tied to P-0101 alone/);
  assert.strictEqual(P.setAmountPlan(prop, { ...facts, ties: [{ kind: 'deposit', id: 'D-1', key: KEY, amount: 75, nos: ['P-0101'] }] }).state, 'ok', 'a deposit with the line key ties it too');
  // The review of #327: a payment over two bank lines (R100 and R50) is never "set" to one of them.
  const split = { ...prop, change: { to: 100, lineKey: KEY } }, splitLine = { key: KEY, in: 100, out: 0 };
  assert.match(P.setAmountPlan(split, { ...facts, line: splitLine, ties: [tie({ amount: 100 }), tie({ id: 'Lbbbbbbbbbbbbbbbb', key: 'Lbbbbbbbbbbbbbbbb', amount: 50 })] }).why, /2 bank records, not one/);
  assert.match(P.setAmountPlan(split, { ...facts, line: splitLine, ties: [tie({ amount: 100 }), { kind: 'deposit', id: 'D-2', amount: 50, nos: ['P-0101'] }] }).why, /2 bank records, not one/, 'a line and a cash deposit: two records');
  assert.match(P.setAmountPlan(prop, { ...facts, ties: [] }).why, /no bank line tied/);
  assert.match(P.setAmountPlan(prop, { ...facts, ties: [tie({ amount: 70 })] }).why, /tied as R70, not R75/);
  // Its own ledger entry must be there and match it (the review of #327), or a person fixes it by hand.
  assert.match(P.setAmountPlan(prop, { ...facts, payEntry: null }).why, /ledger entry of P-0101 is missing/);
  assert.match(P.setAmountPlan(prop, { ...facts, payEntry: { amount: 140 } }).why, /ledger entry of P-0101 does not match/);
  // 2.83.0: a payment with a top-up, or a top-up itself, is fixed by hand.
  for (const q of [{ ...p, topUpOf: 'P-0099' }, { ...p, topUps: ['P-0102'] }, { ...p, topUpOpen: 'P-0102' }]) {
    assert.match(P.setAmountPlan({ ...prop, before: P.paySnapshot(q) }, { ...facts, p: q }).why, /top-up/, 'a top-up: by hand');
    assert.strictEqual(P.setAmountPlan({ ...prop, before: P.paySnapshot(q) }, { ...facts, p: q }).state, 'hand');
  }
  // A phone read of the slip must agree too: Claude's own read is never the only check when a person read it otherwise.
  const phoneNo = { ...p, file: 'x.jpg', robotRead: { amount: 75, confidence: 'high' }, proofRead: { amounts: [150] } };
  assert.match(P.setAmountPlan({ ...prop, before: P.paySnapshot(phoneNo) }, { ...facts, p: phoneNo }).why, /slip of P-0101 was not read as R75/);
  const phoneOnly = { ...p, file: 'x.jpg', proofRead: { amounts: [75] } };
  assert.strictEqual(P.setAmountPlan({ ...prop, before: P.paySnapshot(phoneOnly) }, { ...facts, p: phoneOnly }).state, 'ok', 'read on a phone as R75 alone is enough');
  const unread = { ...p, file: 'x.jpg' };
  assert.match(P.setAmountPlan({ ...prop, before: P.paySnapshot(unread) }, { ...facts, p: unread }).why, /slip of P-0101 was not read as R75/, 'a slip nobody read: by hand');
  assert.match(P.setAmountPlan(prop, { ...facts, p: { ...p, file: 'x.jpg', robotRead: { amount: 150, confidence: 'high' } }, }).why, /changed since Claude proposed this|was not read as R75/);
  const withSlip = { ...p, file: 'x.jpg', robotRead: { amount: 150, confidence: 'high' } };
  assert.match(P.setAmountPlan({ ...prop, before: P.paySnapshot(withSlip) }, { ...facts, p: withSlip }).why, /slip of P-0101 was not read as R75/);
  const slipOk = { ...withSlip, robotRead: { amount: 75, confidence: 'medium' } };
  assert.strictEqual(P.setAmountPlan({ ...prop, before: P.paySnapshot(slipOk) }, { ...facts, p: slipOk }).state, 'ok');
  assert.strictEqual(P.setAmountPlan(prop, { ...facts, p: { ...p, amount: 140 } }).state, 'stale', 'its amount changed: out of date');
  assert.strictEqual(P.setAmountPlan(prop, { ...facts, p: { ...p, status: 'undone' } }).state, 'stale');
  assert.match(P.setAmountPlan(prop, { ...facts, boss: 'BP-0001' }).why, /admin Claude works for/);
  assert.match(P.setAmountPlan(prop, { ...facts, member: { ...member, status: 'left' } }).why, /not an active member/);
  // The R75 paid ahead already paid L-0002: it is owed again only when it is not yet due, the family is not grieving or paid, and
  // the member is not in the first 7 days on hold.
  const used = { ...member, credit: 0, calls: { 'L-0001': 'paid', 'L-0002': 'credit' } };
  const open = (due) => [{ id: 'L-0001', open: false, amount: 75 }, { id: 'L-0002', open: true, amount: 75, openedAt: new Date(due - 30 * DAY), due: new Date(due) }];
  const owe = P.setAmountPlan(prop, { ...facts, member: used, calls: open(now + 3 * DAY) });
  assert.strictEqual(owe.state, 'ok');
  assert.deepStrictEqual([owe.unpay, owe.credit], [['L-0002'], 0]);
  assert.match(P.setAmountPlan(prop, { ...facts, member: used, calls: open(now - DAY) }).why, /past its due time, so owing it again would put support on hold for days already past/);
  assert.match(P.setAmountPlan(prop, { ...facts, member: used, calls: open(now + 3 * DAY), requests: [{ status: 'approved' }] }).why, /dealing with a death/);
  assert.match(P.setAmountPlan(prop, { ...facts, member: { ...used, onHold: { since: new Date(now - DAY) } }, calls: open(now + 3 * DAY) }).why, /first 7 days on hold/);
  assert.match(P.setAmountPlan(prop, { ...facts, member: used, calls: open(now + 3 * DAY), callRequests: [{ callId: 'L-0002', status: 'approved', parts: [{ n: 1, amount: 2000 }] }] }).why, /family for L-0002 was already paid/);
  assert.match(P.setAmountPlan(prop, { ...facts, p: { ...p, boost: 5 } }).why, /help to finish/);
  assert.match(P.cleanSetAmount({ payNo: 'P-0101', to: 75, read: 70, lineKey: KEY, reason: REASON }).error, /must be the same as "to"/);
});

test('the robot may propose and read, nothing else; its calls are kept with numbers only', () => {
  assert.ok(ROBOT_ACTIONS.has('adminProposalAdd') && ROBOT_ACTIONS.has('adminProposals'));
  for (const f of ['adminProposalOpen', 'adminProposalDecide', 'adminProposalPutBack', 'adminProposalSwitch']) assert.ok(!ROBOT_ACTIONS.has(f), f);
  assert.strictEqual(robotWhat('adminProposalAdd', { kind: 'setAmount', payNo: 'P-0101', to: 75, reason: 'never kept' }), 'setAmount P-0101 R75');
  // A view as a member changes nothing (app.js VIEW_CALLS): none of these is allowed in a view.
  const viewCalls = src('supabase/functions/api/lib/app.js').match(/const VIEW_CALLS = new Set\(\[([^\]]*)\]\)/)[1];
  assert.ok(!/Proposal/.test(viewCalls));
});

/* ---------------- the whole way, on the store ---------------- */

test('Claude proposes, A accepts, B confirms: the payment is R75, money paid ahead R0, the ledger adds up; then put back the same way', async () => {
  world();
  // A person cannot propose; the robot cannot accept, confirm, open, put back or switch.
  await assert.rejects(adminProposalAdd(as('a', { kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON })), /Only Claude makes proposals/);
  await assert.rejects(adminProposalAdd(robot({ kind: 'liftHold', payNo: 'P-0101' })), /Claude may never propose this/);
  await assert.rejects(propose({ reason: 'the member Thandeka said so' }), /never a name/);
  const r = await propose();
  assert.deepStrictEqual(r, { ok: true, no: 'Q-0001', words: 'P-0101 BP-0001: R150 to R75 (bank line L012345)',
    effect: ['BP-0001 still owes nothing.', 'Money paid ahead is R75 now, then R0.', 'Support is not on hold, before or after.', 'No saved bank statement holds this, so Bank vs app is not worked out.'] }); // 2.105.0
  assert.strictEqual(prop('Q-0001').status, 'proposed');
  assert.strictEqual(prop('Q-0001').forEmail, 'owner@test.local');
  assert.strictEqual(logs("Claude proposed a fix")[0].via, ROBOT_EMAIL);
  await assert.rejects(propose(), /already has a proposal waiting \(Q-0001\)/);
  for (const [fn, data] of [[adminProposalDecide, { step: 'accept', no: 'Q-0001' }], [adminProposalDecide, { step: 'confirm', no: 'Q-0001' }], [adminProposalOpen, { no: 'Q-0001', what: 'line' }],
    [adminProposalPutBack, { no: 'Q-0001', reason: 'test' }], [adminProposalSwitch, { on: false, reason: 'test' }]])
    await assert.rejects(fn(robot(data)), { code: 'permission-denied' });
  await assert.rejects(adminProposalDecide(as('look', { step: 'accept', no: 'Q-0001' })), { code: 'permission-denied' });

  // A: the owner Claude works for may accept it. B: not the owner, not the recorder, not A, and only after opening the line.
  await adminProposalDecide(as('owner', { step: 'accept', no: 'Q-0001' }));
  assert.strictEqual(prop('Q-0001').status, 'accepted');
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no: 'Q-0001' })), /You accepted Q-0001/);
  await assert.rejects(adminProposalDecide(as('rec', { step: 'confirm', no: 'Q-0001' })), /You recorded or added what Q-0001 corrects/);
  await assert.rejects(adminProposalDecide(as('c', { step: 'confirm', no: 'Q-0001' })), /your own membership/);
  await assert.rejects(adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0001' })), /Open the bank line on the card first/);
  const opened = await adminProposalOpen(as('b', { no: 'Q-0001', what: 'line' }));
  assert.deepStrictEqual(opened.line, { key: KEY, d: '2026-12-03', in: 75, bal: 1075, desc: 'INVENTED LINE' });
  await assert.rejects(adminProposalOpen(as('b', { no: 'Q-0001', what: 'slip' })), /has no slip/);
  const done = await adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0001' }));
  assert.strictEqual(done.results[0].status, 'confirmed');
  // The review of #327: a second Confirm changes nothing (never "out of date"), and it can still be put back.
  await assert.rejects(adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0001' })), /Q-0001 is confirmed now/);
  await assert.rejects(adminProposalDecide(as('sup2', { step: 'confirm', no: 'Q-0001' })), /Q-0001 is confirmed now/);
  assert.strictEqual(prop('Q-0001').status, 'confirmed');
  assert.strictEqual(prop('Q-0001').staleWhy, undefined);

  // The amounts: R75 now, R75 taken off money paid ahead, one new ledger entry of -R75 on the payment's day; the first one unchanged.
  assert.strictEqual(pay('P-0101').amount, 75);
  assert.strictEqual(pay('P-0101').applied.credit, 0);
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 0);
  assert.strictEqual(docs[`${S}/ledger/pay-P-0101`].amount, 150);
  const e1 = docs[`${S}/ledger/pay-P-0101-set1`];
  assert.deepStrictEqual([e1.amount, e1.day, e1.parts.ahead, e1.kind, e1.ref], [-75, '2026-12-03', -75, 'payment', 'P-0101']);
  assert.ok(ledger.ledgerCheck(entries(), payments(), []).ok, JSON.stringify(ledger.ledgerCheck(entries(), payments(), [])));
  assert.strictEqual(ledger.ledgerTotals(entries()).in, 75);
  assert.strictEqual(logs('Payment set to its real amount').length, 1);
  assert.match(logs('Payment set to its real amount')[0].details, /^Q-0001 P-0101 BP-0001: R150 to R75, R75 off money paid ahead$/);
  assert.match(logs('Payment set to its real amount')[0].admin, /^Admin owner, approved by Admin b$/);
  assert.strictEqual(docs[`${S}/private/proposalDays`].confirmed, 75);

  // The member sees R75, that it was corrected, and a fixed line under money paid ahead. Never Claude, a proposal or who.
  const mem = { role: 'member', sid: SID, bp: 'BP-0001' };
  const seen = (await read(mem, { path: `${S}/payments/P-0101` })).data;
  assert.deepStrictEqual([seen.amount, seen.corrected, 'amountSets' in seen, 'fixes' in seen], [75, true, false, false]);
  const lines = (await read(mem, { path: `${S}/members/BP-0001` })).data.creditLog;
  assert.deepStrictEqual(lines.map((l) => l.reason), ['Corrected: P-0101']);
  assert.ok(!JSON.stringify(seen).includes('Claude') && !JSON.stringify(lines).includes('Claude'));
  await assert.rejects(read(mem, { path: `${S}/proposals/Q-0001` }), /permissions/);
  await assert.rejects(read({ role: 'admin', sid: SID, email: 'a@test.local', email_verified: true }, { path: `${S}/private/proposals` }), /permissions/);
  assert.strictEqual(memberCreditLine({ amount: 75, reason: 'Corrected: P-0101 (put back to R150)' }).reason, 'Corrected: P-0101');

  // Put back: a full admin asks (A), a different full admin confirms (B), after opening the line.
  await assert.rejects(adminProposalPutBack(as('a', { no: 'Q-0001', reason: '' })), /Say why/);
  const pb = await adminProposalPutBack(as('a', { no: 'Q-0001', reason: 'the bank line was the other payment' }));
  assert.strictEqual(pb.no, 'Q-0002');
  // Claude never reads a person's words on a put-back.
  const robotList = (await adminProposals(robot({}))).list;
  assert.strictEqual(robotList.find((x) => x.no === 'Q-0002').reason, undefined);
  assert.strictEqual(robotList.find((x) => x.no === 'Q-0001').reason, REASON);
  await assert.rejects(adminProposalPutBack(as('b', { no: 'Q-0001', reason: 'again' })), /already waiting \(Q-0002\)/);
  await assert.rejects(adminProposalDecide(as('a', { step: 'confirm', no: 'Q-0002' })), /You accepted Q-0002/);
  await adminProposalOpen(as('sup2', { no: 'Q-0002', what: 'line' }));
  // Switched off: Claude's proposals freeze, a put-back a person asked for does not.
  await adminProposalSwitch(as('owner', { on: false, reason: 'checking the first ones' }));
  await adminProposalDecide(as('sup2', { step: 'confirm', no: 'Q-0002' }));
  assert.strictEqual(pay('P-0101').amount, 150);
  assert.strictEqual(pay('P-0101').applied.credit, 75);
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 75);
  assert.strictEqual(docs[`${S}/ledger/pay-P-0101-set2`].amount, 75);
  assert.strictEqual(prop('Q-0001').putBack, 'Q-0002');
  assert.ok(ledger.ledgerCheck(entries(), payments(), []).ok);
  assert.strictEqual(ledger.ledgerTotals(entries()).in, 150);
  assert.strictEqual((await read(mem, { path: `${S}/payments/P-0101` })).data.corrected, undefined, 'back as it was: no note');
  await assert.rejects(adminProposalPutBack(as('a', { no: 'Q-0001', reason: 'again' })), /already put back/);
  // A put-back is not counted in the R2,000 a day (the review of #327).
  assert.strictEqual(docs[`${S}/private/proposalDays`].confirmed, 75);
  // Claude may not propose the same payment again once a change of it was put back: a person fixes it.
  await adminProposalSwitch(as('owner', { on: true }));
  await assert.rejects(propose(), /was put back before/);

  // Undone later: the undo takes out what it is now, so the payment, its changes and the undo add up to R0.
  const undo = ledger.undoEntry(pay('P-0101'), docs[`${S}/ledger/pay-P-0101`], { reason: 'test', by: 'x', at: new Date() });
  assert.strictEqual(undo.amount, -150);
  const cut = { ...pay('P-0101'), amountSets: pay('P-0101').amountSets.slice(0, 1), amount: 75 };
  assert.strictEqual(ledger.undoEntry(cut, docs[`${S}/ledger/pay-P-0101`], { reason: 'test', by: 'x', at: new Date() }).amount, -75);
  assert.ok(ledger.ledgerCheck([docs[`${S}/ledger/pay-P-0101`], docs[`${S}/ledger/pay-P-0101-set1`], { id: 'pay-P-0101-undo', kind: 'payment', amount: -75, cents: true }], [{ ...cut, status: 'undone' }], []).ok);

  // This week: counts and rands only.
  const w = weekNumbers({ payments: payments(), proposals: Object.entries(docs).filter(([p]) => p.startsWith(`${S}/proposals/`)).map(([, d]) => d), now: Date.now() });
  assert.deepStrictEqual(w.proposals, { made: 1, confirmed: 1, amount: 75, asked: 0, rejected: 0, putBack: 1, expired: 0 });
  assert.match(weekText(w), /Claude's proposals: 1 made, 1 confirmed \(R75\), 0 turned down, 1 put back\./);
});

test('switched off, waiting ones are frozen; expired after 7 days; out of date when the payment changed; turned down with a reason', async () => {
  world();
  await adminProposalSwitch(as('owner', { on: false, reason: 'not yet' }));
  await assert.rejects(propose(), /switched off/);
  await assert.rejects(adminProposalSwitch(as('a', { on: true })), /Only a super admin/);
  await assert.rejects(adminProposalSwitch(as('owner', { on: false })), /Say why/);
  await adminProposalSwitch(as('owner', { on: true }));
  await propose();
  await adminProposalSwitch(as('owner', { on: false, kind: 'setAmount', reason: 'one kind off' }));
  await assert.rejects(adminProposalDecide(as('a', { step: 'accept', no: 'Q-0001' })), /of this kind are switched off/);
  await adminProposalSwitch(as('owner', { on: true, kind: 'setAmount' }));
  // 8 days later: expired, nothing changes.
  docs[`${S}/proposals/Q-0001`].createdAt = new Date(Date.now() - 8 * DAY);
  await assert.rejects(adminProposalDecide(as('a', { step: 'accept', no: 'Q-0001' })), /has expired; nothing changed/);
  assert.strictEqual(prop('Q-0001').status, 'expired');
  // A new one, then the payment changes before B confirms: out of date.
  await propose();
  await adminProposalDecide(as('a', { step: 'accept', no: 'Q-0002' }));
  await adminProposalOpen(as('b', { no: 'Q-0002', what: 'line' }));
  docs[`${S}/payments/P-0101`].amount = 140;
  await assert.rejects(adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0002' })), /Out of date: P-0101 changed since Claude proposed this: its amount is R140 now/);
  assert.strictEqual(prop('Q-0002').status, 'stale');
  assert.strictEqual(pay('P-0101').amount, 140, 'nothing else changed');
  docs[`${S}/payments/P-0101`].amount = 150;
  // Turned down as wrong: one of one decided is more than 20%, so the kind switches itself off.
  await propose();
  await assert.rejects(adminProposalDecide(as('a', { step: 'reject', no: 'Q-0003' })), /Choose why/);
  await adminProposalDecide(as('a', { step: 'reject', no: 'Q-0003', chip: 'wrong', note: 'the line is for P-0102' }));
  assert.strictEqual(prop('Q-0003').rejected.chip, 'wrong');
  assert.deepStrictEqual([docs[`${S}/private/proposals`].kinds.setAmount.on, docs[`${S}/private/proposals`].kinds.setAmount.auto], [false, true]);
  assert.strictEqual(logs("Claude's proposals switched off by themselves").length, 1);
  await assert.rejects(propose(), /switched off by themselves/);
});

test('caps on the store: R500 a proposal, R2,000 confirmed a day, 100 made a day; the membership of the owner is never touched', async () => {
  world();
  docs[`${S}/payments/P-0101`].amount = 650;
  docs[`${S}/payments/P-0101`].applied.credit = 575;
  docs[`${S}/members/BP-0001`].credit = 575;
  await assert.rejects(propose(), /R575 is more than R500/);
  docs[`${S}/members/BP-0001`].credit = 0;
  docs[`${S}/payments/P-0101`].amount = 150; docs[`${S}/payments/P-0101`].applied.credit = 75;
  await assert.rejects(propose(), (e) => /^Not proposed: .*[^.]\.$/.test(e.message), 'one full stop at the end');
  docs[`${S}/members/BP-0001`].credit = 575;
  docs[`${S}/payments/P-0101`].amount = 150; docs[`${S}/payments/P-0101`].applied.credit = 75; docs[`${S}/members/BP-0001`].credit = 75;
  docs[`${S}/private/proposalDays`] = { day: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), made: 100, confirmed: 0 };
  await assert.rejects(propose(), /already made 100 proposals today/);
  docs[`${S}/private/proposalDays`].made = 0;
  await propose();
  await adminProposalDecide(as('a', { step: 'accept', no: 'Q-0001' }));
  await adminProposalOpen(as('b', { no: 'Q-0001', what: 'line' }));
  docs[`${S}/private/proposalDays`].confirmed = 1950;
  await assert.rejects(adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0001' })), /over R2,000 a day/);
  assert.strictEqual(prop('Q-0001').status, 'accepted');
  // The owner's own membership: Claude never proposes anything about it.
  docs[`${S}/payments/P-0201`] = { ...pay('P-0101'), no: 'P-0201', bp: 'BP-0009' };
  docs[`${S}/statementLines/${KEY2}`] = { key: KEY2, amount: 75, payNos: ['P-0201'] };
  docs[`${S}/bankLines/${KEY2}`] = { key: KEY2, d: '2026-12-05', in: 75, out: 0, fee: 0, bal: 2075 };
  await assert.rejects(adminProposalAdd(robot({ kind: 'setAmount', evidence: PROOF, payNo: 'P-0201', to: 75, read: 75, lineKey: KEY2, reason: REASON })), /membership of the admin Claude works for/);
  // B confirms at most 10 at once.
  await assert.rejects(adminProposalDecide(as('b', { step: 'confirm', nos: Array.from({ length: 11 }, (_, i) => `Q-${String(i + 1).padStart(4, '0')}`) })), /at most 10 at a time/);
});

test('a kind that changes notes only needs one admin (owner, 24 Dec); still never Claude', async () => {
  world();
  let made = 0;
  P.registerKind('noteTest', { label: 'A note (test)', changes: 'notes', approvers: 1, facts: async () => ({}), plan: () => ({ state: 'ok', diff: 0 }), apply: async () => { made += 1; return { noted: true }; }, needSlip: () => false, recorders: () => [] });
  docs[`${S}/proposals/Q-0050`] = { no: 'Q-0050', kind: 'noteTest', status: 'proposed', target: { bp: 'BP-0001' }, change: { diff: 0 }, createdAt: new Date() };
  await assert.rejects(adminProposalDecide(robot({ step: 'accept', no: 'Q-0050' })), { code: 'permission-denied' });
  const r = await adminProposalDecide(as('a', { step: 'accept', no: 'Q-0050' }));
  assert.deepStrictEqual([r.results[0].status, made, prop('Q-0050').accepted.one], ['confirmed', 1, true]);
  assert.strictEqual(logs("Accepted Claude's proposal (one admin)").length, 1);
});

test('the list: what each admin may do, the switch and the caps; the robot reads it too', async () => {
  world();
  await propose();
  const forA = await adminProposals(as('a', {}));
  assert.deepStrictEqual([forA.on, forA.list.length, forA.list[0].mayAccept, forA.caps.each, forA.today.made], [true, 1, 'yes', 500, 1]);
  const forC = await adminProposals(as('c', {}));
  assert.match(forC.list[0].mayAccept, /your own membership/);
  const forRobot = await adminProposals(robot({}));
  assert.match(forRobot.list[0].mayAccept, /Claude \(the robot\) cannot do this/);
  assert.ok(!/@test\.local|Admin /.test(JSON.stringify(forRobot)), 'Claude reads no admin email or name');
});

test('the re-review of #327: a stuck setAmount is put right (not made: it waits again, the count back; made: it reads confirmed)', async () => {
  world();
  await propose();
  await adminProposalDecide(as('a', { step: 'accept', no: 'Q-0001' }));
  await adminProposalOpen(as('b', { no: 'Q-0001', what: 'line' }));
  const days = docs[`${S}/private/proposalDays`];
  // The server stopped after the claim (R75 counted), before the change.
  Object.assign(prop('Q-0001'), { status: 'running', runBy: 'Admin b', runByEmail: 'b@test.local', runAt: new Date(Date.now() - 3 * 60e3), runId: 'x', runFrom: 'accepted', runDay: days.day, runAmount: 75 });
  days.confirmed = 75;
  const r = await adminProposalDecide(as('b', { step: 'confirm', no: 'Q-0001' }));
  assert.strictEqual(r.results[0].status, 'confirmed', 'put back to accepted (count given back), then confirmed once');
  assert.deepStrictEqual([pay('P-0101').amount, pay('P-0101').amountSets.length, days.confirmed], [75, 1, 75]);
  assert.strictEqual(logs("Claude's proposal put right after a stop").length, 1);
  // Stopped after the change, before it was marked: a read marks it confirmed and makes nothing again.
  Object.assign(prop('Q-0001'), { status: 'running', runAt: new Date(Date.now() - 3 * 60e3), runFrom: 'accepted', runDay: days.day, runAmount: 75 });
  const row = (await adminProposals(as('a', {}))).list.find((x) => x.no === 'Q-0001');
  assert.strictEqual(row.status, 'confirmed');
  assert.deepStrictEqual([pay('P-0101').amountSets.length, days.confirmed], [1, 75]);
});
