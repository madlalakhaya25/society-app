// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.1, "More by-hand fixes as Claude's proposals" (morekinds.js, adminmorekinds.js, linemove.js): Claude proposes setting a paid date
// to the bank line's or the slip's (setPaidDate), and moving a payment to a cash deposit line up to R10 more (moveToLine); a full admin
// accepts (A), a different full admin opens the evidence and confirms (B); each is put back within 30 days. 2.91.7: undoInsideCopy and
// untieSecondLine are retired (the normal undo and Put back on This statement do the same jobs). Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as K from '../../supabase/functions/api/lib/morekinds.js';
import * as M from '../../supabase/functions/api/lib/linemove.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { CASH_FEE, bankTies, smallerThanLine, topUpPlan } from '../../supabase/functions/api/lib/topup.js';
import { adminProposalAdd, adminProposals, adminProposalOpen, adminProposalDecide, adminProposalPutBack } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL, robotWhat } from '../../supabase/functions/api/lib/robot.js';
import { weekNumbers, weekText } from '../../supabase/functions/api/lib/week.js';
import { groupOf } from '../../supabase/functions/api/lib/approvals.js';
import { PROOF } from './evidence.mjs';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const KA = 'L00000000000000a1', KB1 = 'L00000000000000b1', KB2 = 'L00000000000000b2', KD = 'L00000000000000d1';
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const applied = (amount) => ({ paid: [], credit: amount, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: amount, extra: 0 } });
const people = [{ bp: 'BP-0001', n: 'Made', s: 'Up' }, { bp: 'BP-0002', n: 'Also', s: 'Invented' }, { bp: 'BP-0003', n: 'Third', s: 'Person' }];
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const prop = (no) => docs[`${S}/proposals/${no}`];
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);

/**
 * BP-0001: P-0101 confirmed R75 and P-0102 confirmed R300, both tied to bank line KA (12 days ago, R300).
 * BP-0002: P-0201 confirmed R100 tied to KB1 (R100, its money) and to KB2 (R50, another day). BP-0003: P-0301 confirmed R75 paid on
 * 2026-11-12 (fixed dates: the same month), tied to KD dated 2026-11-10. No contribution is open. setPaidDate and moves are switched on, and
 * the two kinds retired in 2.91.7 too (a switch saved before; it is no longer used).
 */
function world() {
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/admins/rec@test.local`]: adm('rec'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/private/proposals`]: { on: true, kinds: { undoInsideCopy: { on: true }, untieSecondLine: { on: true }, setPaidDate: { on: true }, moveToLine: { on: true } } },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 375, creditLog: [], family: [] },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 100, creditLog: [], family: [] },
    [`${S}/members/BP-0003`]: { bp: 'BP-0003', name: 'Third', surname: 'Person', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 75, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: people },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 75, status: 'confirmed', method: 'EFT', paidOn: day(12), items: [], recordedBy: 'rec@test.local', decidedBy: 'Admin two',
      applied: applied(75), receivedAt: ago(12), decidedAt: ago(11) },
    [`${S}/payments/P-0102`]: { no: 'P-0102', bp: 'BP-0001', amount: 300, status: 'confirmed', method: 'EFT', paidOn: day(12), items: [], recordedBy: 'rec@test.local', decidedBy: 'Admin two',
      applied: applied(300), receivedAt: ago(12), decidedAt: ago(11) },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 75, day: day(12), bp: 'BP-0001', ref: 'P-0101' },
    [`${S}/ledger/pay-P-0102`]: { id: 'pay-P-0102', dir: 'in', kind: 'payment', amount: 300, day: day(12), bp: 'BP-0001', ref: 'P-0102' },
    [`${S}/bankLines/${KA}`]: { key: KA, d: day(12), desc: 'BP0001 PAYMENT RECEIVED', in: 300, out: 0, fee: 0, bal: 900 },
    [`${S}/statementLines/${KA}`]: { key: KA, d: day(12), desc: 'BP0001 PAYMENT RECEIVED', amount: 300, payNos: ['P-0102', 'P-0101'], bp: 'BP-0001', how: 'admin' },
    [`${S}/payments/P-0201`]: { no: 'P-0201', bp: 'BP-0002', amount: 100, status: 'confirmed', method: 'EFT', paidOn: day(15), items: [], recordedBy: 'rec@test.local', decidedBy: 'Admin two',
      applied: applied(100), receivedAt: ago(15), decidedAt: ago(14) },
    [`${S}/bankLines/${KB1}`]: { key: KB1, d: day(15), desc: 'BP0002 PAYMENT RECEIVED', in: 100, out: 0, fee: 0, bal: 1000 },
    [`${S}/statementLines/${KB1}`]: { key: KB1, d: day(15), desc: 'BP0002 PAYMENT RECEIVED', amount: 100, payNos: ['P-0201'], bp: 'BP-0002', how: 'admin' },
    [`${S}/bankLines/${KB2}`]: { key: KB2, d: day(17), desc: 'PAYMENT RECEIVED', in: 50, out: 0, fee: 0, bal: 950 },
    [`${S}/statementLines/${KB2}`]: { key: KB2, d: day(17), desc: 'PAYMENT RECEIVED', amount: 50, payNos: ['P-0201'], bp: 'BP-0002', how: 'app' },
    [`${S}/payments/P-0301`]: { no: 'P-0301', bp: 'BP-0003', amount: 75, status: 'confirmed', method: 'EFT', paidOn: '2026-11-12', items: [], recordedBy: 'rec@test.local', decidedBy: 'Admin two',
      applied: applied(75), receivedAt: new Date('2026-11-12T08:00:00Z'), decidedAt: new Date('2026-11-13T08:00:00Z') },
    [`${S}/ledger/pay-P-0301`]: { id: 'pay-P-0301', dir: 'in', kind: 'payment', amount: 75, day: '2026-11-12', bp: 'BP-0003', ref: 'P-0301' },
    [`${S}/bankLines/${KD}`]: { key: KD, d: '2026-11-10', desc: 'BP0003 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 1100 },
    [`${S}/statementLines/${KD}`]: { key: KD, d: '2026-11-10', desc: 'BP0003 PAYMENT RECEIVED', amount: 75, payNos: ['P-0301'], bp: 'BP-0003', how: 'admin' },
    [`${S}/private/counters`]: { nextPay: 400 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(1) }] },
  };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
}
async function twoAdmins(no, what, a = 'one', b = 'two') {
  await adminProposalDecide(as(a, { step: 'accept', no }));
  for (const w of what) await adminProposalOpen(as(b, { no, what: w }));
  return adminProposalDecide(as(b, { step: 'confirm', no }));
}

/* ---------------- registered as asked ---------------- */

test('setPaidDate is registered: off until switched on, two admins, put back; the asked-for names "undoPartCopy" and "untieExtraLine" are never allowed', () => {
  const d = P.kindOf('setPaidDate');
  assert.deepStrictEqual([d.changes, d.approvers, d.defaultOff, d.putBack], ['records', 2, true, true]);
  assert.strictEqual(P.neverKind('setPaidDate'), '');
  assert.strictEqual(P.switchedOn({ on: true }, 'setPaidDate'), false, 'starts off');
  assert.strictEqual(groupOf({ group: 'prop', kind: 'setPaidDate' }).key, 'prop:setPaidDate');
  assert.ok(!/^Proposals: setPaidDate$/.test(groupOf({ group: 'prop', kind: 'setPaidDate' }).label), 'a short name, not the kind');
  assert.match(P.neverKind('undoPartCopy'), /part/);
  assert.match(P.neverKind('untieExtraLine'), /extra/);
  assert.strictEqual(robotWhat('adminProposalAdd', { kind: 'setPaidDate', payNo: 'P-0301', date: '2026-11-10', lineKey: KD, reason: 'never kept' }), `setPaidDate P-0301 ${KD.slice(0, 7)} 2026-11-10`);
  assert.match(K.cleanPaidDate({ payNo: 'P-0301', date: '10 Nov', reason: 'line date' }).error, /YYYY-MM-DD/);
  assert.match(K.cleanPaidDate({ payNo: 'P-0301', date: '2026-11-10', reason: 'Thandi paid then' }).error, /never a name|numbers/i);
});

test('2.91.7: undoInsideCopy and untieSecondLine are retired: not registered, never proposed (even switched on), no candidates; their names still read', async () => {
  for (const k of ['undoInsideCopy', 'untieSecondLine']) {
    assert.strictEqual(P.kindOf(k), null, k);
    assert.strictEqual(P.mayPropose(k), false, k);
    assert.ok(P.labelOf(k).length > 10 && P.labelOf(k) !== k, 'a label in words');
    assert.ok(!/^Proposals: (undoInsideCopy|untieSecondLine)$/.test(groupOf({ group: 'prop', kind: k }).label), 'an old row still reads');
    assert.throws(() => P.registerKind(k, { changes: 'records', approvers: 2 }), /retired/);
  }
  world();
  assert.match(await err(adminProposalAdd(robot({ kind: 'undoInsideCopy', payNo: 'P-0101', copyOf: 'P-0102', lineKey: KA, reason: 'bank line holds P-0102 only' }))), /Claude no longer proposes this \(Undo a payment whose money is inside another payment\)/);
  assert.match(await err(adminProposalAdd(robot({ kind: 'untieSecondLine', payNo: 'P-0201', fromKey: KB2, lineKey: KB1, reason: `bank line ${day(17)} R50` }))), /Claude no longer proposes this/);
  for (const what of ['insides', 'unties']) assert.match(await err(adminProposals(robot({ op: 'candidates', what }))), /Claude no longer proposes these/);
  assert.ok(!of('proposals').length);
  assert.deepStrictEqual(Object.keys((await adminProposals(robot({}))).sw.kinds).sort(), ['moveToLine', 'setPaidDate'], 'the switches saved for retired kinds are not used');
  assert.deepStrictEqual(Object.keys(docs[`${S}/private/proposals`].kinds).sort(), ['moveToLine', 'setPaidDate', 'undoInsideCopy', 'untieSecondLine'], 'and never changed');
});

/* ---------------- moveToLine on a cash deposit line (the owner's decision of 25 Dec, relayed) ---------------- */

const KX = 'L00000000000000f1', KY = 'L00000000000000f2';
const moveProp = { no: 'Q-0001', kind: 'moveToLine', target: { payNo: 'P-0501', bp: 'BP-0001' }, change: { fromKey: KX, lineKey: KY } };
const moveFacts = (to = {}) => ({
  p: { no: 'P-0501', bp: 'BP-0001', amount: 150, status: 'confirmed', paidOn: day(17), proofRead: { dates: [day(17)] } },
  member: { bp: 'BP-0001', status: 'active' }, ties: [{ key: KX, nos: ['P-0501'], day: day(22) }], loose: [],
  from: { key: KX, d: day(22), desc: 'BP0001 PAYMENT RECEIVED', in: 150, out: 0 }, fromTies: [{ key: KX, payNos: ['P-0501'], how: 'app' }], fromDeps: [],
  to: { key: KY, d: day(17), desc: 'CASH DEPOSIT BP0001', in: 160, out: 0, ...to }, toTie: null, toDeps: [], fitDeps: [], owners: {}, people, payments: [], tied: new Set(['P-0501']), credits: [], handTies: {},
});

test('the shape of 8 Dec: R150 moved to a R160 cash deposit line is accepted (R10 kept as the fee); R161 is refused; R160 on an EFT line is refused', () => {
  assert.strictEqual(M.MOVE_CASH_EXTRA, 10);
  assert.strictEqual(CASH_FEE, 5, 'a top-up still waits for R5 more: unchanged');
  const ok = M.movePlan(moveProp, moveFacts());
  assert.strictEqual(ok.state, 'ok', ok.why);
  assert.deepStrictEqual([ok.amount, ok.to.in, ok.fee, ok.diff], [150, 160, 10, 0]);
  assert.match(M.movePlan(moveProp, moveFacts({ in: 161 })).why, /R161, P-0501 is R150: more than R10 more/);
  assert.match(M.movePlan(moveProp, moveFacts({ desc: 'BP0001 PAYMENT RECEIVED' })).why, /R160, P-0501 is R150: more, and it is not a cash deposit line/);
  assert.match(M.movePlan(moveProp, moveFacts({ desc: 'BP0001 ATM CASH PAYMENT RECEIVED' })).why, /not a cash deposit line/, 'words that say both: a person decides');
  assert.strictEqual(M.movePlan(moveProp, moveFacts({ desc: 'ATM DEPOSIT BP0001', in: 155 })).fee, 5);
  assert.strictEqual(M.movePlan(moveProp, moveFacts({ in: 150 })).fee, undefined, 'the same amount: no fee');
  assert.match(M.movePlan(moveProp, moveFacts({ in: 140 })).why, /not the same amount/);
  // Another payment of that member with no bank line that the cash line could hold: a person decides.
  const rival = M.movePlan(moveProp, { ...moveFacts(), payments: [{ no: 'P-0502', bp: 'BP-0001', amount: 155, status: 'confirmed', paidOn: day(17) }] });
  assert.match(rival.why, /P-0502 .* may be bank line/);
  // The hints offer the cash line too, with its fee.
  const hints = M.moveHints({ pays: [moveFacts().p], tiesOf: () => ({ ties: moveFacts().ties, loose: [] }), free: [moveFacts().to], people });
  assert.deepStrictEqual(hints.map((h) => [h.payNo, h.lineKey, h.fee]), [['P-0501', KY, 10]]);
});

test('the cash fee on the small store: the moved line keeps R10 as the fee, on the card and in the log; put back as before', async () => {
  world();
  docs[`${S}/payments/P-0501`] = { no: 'P-0501', bp: 'BP-0001', amount: 150, status: 'confirmed', method: 'Cash deposit', paidOn: day(17), items: [], recordedBy: 'rec@test.local', decidedBy: 'Admin two',
    applied: applied(150), receivedAt: ago(17), decidedAt: ago(16) };
  docs[`${S}/bankLines/${KX}`] = { key: KX, d: day(22), desc: 'BP0001 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 150 };
  docs[`${S}/statementLines/${KX}`] = { key: KX, d: day(22), desc: 'BP0001 PAYMENT RECEIVED', amount: 150, payNos: ['P-0501'], bp: 'BP-0001', how: 'app' };
  docs[`${S}/bankLines/${KY}`] = { key: KY, d: day(17), desc: 'CASH DEPOSIT BP0001', in: 161, out: 0, fee: 0, bal: 311 };
  const add = () => adminProposalAdd(robot({ kind: 'moveToLine', evidence: PROOF, payNo: 'P-0501', fromKey: KX, lineKey: KY, reason: `bank line ${day(17)} R160 cash deposit is its own, R10 fee` }));
  assert.match(await err(add()), /more than R10 more/);
  docs[`${S}/bankLines/${KY}`] = { ...docs[`${S}/bankLines/${KY}`], in: 160 };
  const r = await add();
  assert.strictEqual(prop(r.no).change.fee, 10);
  await twoAdmins(r.no, ['from', 'line']);
  const y = docs[`${S}/statementLines/${KY}`];
  assert.deepStrictEqual([y.payNos, y.amount, y.keptFee], [['P-0501'], 160, 10]);
  assert.match(y.note, /R10 more is the cash deposit fee, kept by the society/);
  assert.ok(of('log').some((l) => /R10 is the cash deposit fee, kept by the society/.test(l.details || '')), 'in the log');
  assert.strictEqual(pay('P-0501').amount, 150, 'no money moved');
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'the cash line was not this payment' }));
  for (const w of ['from', 'line']) await adminProposalOpen(as('two', { no: pb.no, what: w }));
  await adminProposalDecide(as('two', { step: 'confirm', no: pb.no }));
  assert.deepStrictEqual([docs[`${S}/statementLines/${KY}`], docs[`${S}/statementLines/${KX}`].payNos], [undefined, ['P-0501']]);
});

/* ---------------- setPaidDate ---------------- */

const dateProp = { no: 'Q-0004', kind: 'setPaidDate', target: { payNo: 'P-0301', bp: 'BP-0003' }, change: { date: '2026-11-10', lineKey: KD } };
const dateFacts = (more = {}) => ({
  p: { no: 'P-0301', bp: 'BP-0003', amount: 75, status: 'confirmed', paidOn: '2026-11-12', receivedAt: new Date('2026-11-12T08:00:00Z') }, ties: [{ key: KD, nos: ['P-0301'] }], loose: [],
  line: { key: KD, d: '2026-11-10', in: 75, out: 0 }, calls: [], payEntry: { id: 'pay-P-0301', day: '2026-11-12' }, now: NOW, ...more,
});

test('setPaidDate (pure): the bank line\'s or the slip\'s date, refused across a month or a contribution\'s opening or due day', () => {
  const ok = K.paidDatePlan(dateProp, dateFacts());
  assert.deepStrictEqual([ok.state, ok.was, ok.now, ok.source, ok.diff], ['ok', '2026-11-12', '2026-11-10', 'line', 0], ok.why);
  const why = (more, pr = dateProp) => K.paidDatePlan(pr, dateFacts(more)).why;
  assert.match(why({ line: { ...dateFacts().line, d: '2026-11-09' } }), /is 2026-11-09, not 2026-11-10/);
  assert.match(why({ p: { ...dateFacts().p, paidOn: '2026-11-02' }, line: { ...dateFacts().line, d: '2026-10-30' } }, { ...dateProp, change: { date: '2026-10-30', lineKey: KD } }), /different months/);
  const call = { id: 'L-0009', openedAt: new Date('2026-11-11T06:00:00Z'), due: new Date('2026-11-25T20:00:00Z') };
  assert.match(why({ calls: [call] }), /L-0009 opened on 2026-11-11, between 2026-11-10 and 2026-11-12: a person checks/);
  assert.match(why({ calls: [{ id: 'L-0008', openedAt: new Date('2026-10-20T06:00:00Z'), due: new Date('2026-11-11T20:00:00Z') }] }), /L-0008 was due on 2026-11-11/);
  assert.strictEqual(K.paidDatePlan(dateProp, dateFacts({ calls: [{ ...call, openedAt: new Date('2026-11-13T06:00:00Z') }] })).state, 'ok', 'a day outside the two dates');
  assert.match(why({ p: { ...dateFacts().p, receivedAt: null } }), /no time it reached the app/);
  assert.match(why({ p: { ...dateFacts().p, topUpOf: 'P-0300' } }), /top-up/);
  assert.match(why({ p: { ...dateFacts().p, boost: 'C-0002', plan: { boost: 25 } } }), /help to a family/);
  assert.match(why({ ties: [{ key: KD, nos: ['P-0301', 'P-0302'] }] }), /tied to P-0302 too/);
  assert.match(why({ ties: [] }), /has no bank line/);
  assert.match(why({ p: { ...dateFacts().p, paidOn: '2026-11-25' }, line: { ...dateFacts().line, d: '2026-11-10' } }), /more than 7 days/);
  assert.match(why({ payEntry: null }), /ledger entry .* is missing/);
  // The slip's date, when the payment has no bank line and every read agrees.
  const slipProp = { ...dateProp, change: { date: '2026-11-10' } };
  const slipped = { ...dateFacts().p, file: 'payments/P-0301.jpg', robotRead: { confidence: 'high', date: '2026-11-10' }, proofRead: { dates: ['2026-11-10'] } };
  assert.strictEqual(K.paidDatePlan(slipProp, dateFacts({ p: slipped, ties: [] })).source, 'slip');
  assert.match(why({ p: { ...slipped, proofRead: { dates: ['2026-11-11'] } }, ties: [] }, slipProp), /not read as one date/);
  assert.match(why({ p: slipped }, slipProp), /has a bank line: its date is the line's/);
});

test('setPaidDate on the small store: the date and an R0 correction entry in the ledger; put back with another', async () => {
  world();
  const c = await adminProposals(robot({ op: 'candidates', what: 'dates' }));
  assert.deepStrictEqual(c.list.map((x) => [x.payNo, x.was, x.date, x.lineKey]), [['P-0301', '2026-11-12', '2026-11-10', KD]]);
  const r = await adminProposalAdd(robot({ kind: 'setPaidDate', evidence: PROOF, payNo: 'P-0301', date: '2026-11-10', lineKey: KD, reason: 'bank line 2026-11-10 R75, paid date 2026-11-12' }));
  assert.match(r.words, /P-0301 BP-0003: paid date 2026-11-12 to 2026-11-10 \(bank line L000000\)/);
  await twoAdmins(r.no, ['line']);
  const p = pay('P-0301');
  assert.deepStrictEqual([p.paidOn, p.amount, p.dateFixes[0].was, p.dateFixes[0].prop, p.fixes.at(-1).what], ['2026-11-10', 75, '2026-11-12', r.no, 'paid date']);
  const corr = of('ledger').filter((e) => e.kind === 'correction');
  assert.deepStrictEqual(corr.map((e) => [e.amount, e.fixes, e.was, e.now]), [[0, 'pay-P-0301', '2026-11-12', '2026-11-10']]);
  assert.strictEqual(docs[`${S}/ledger/pay-P-0301`].day, '2026-11-12', 'the entry itself is never changed');
  assert.strictEqual(ledger.withCorrections(of('ledger')).find((e) => e.id === 'pay-P-0301').day, '2026-11-10');
  assert.strictEqual((docs[`${S}/private/proposalDays`] || {}).confirmed || 0, 0, 'records only');
  // Proposed again: already that date.
  assert.match(await err(adminProposalAdd(robot({ kind: 'setPaidDate', evidence: PROOF, payNo: 'P-0301', date: '2026-11-10', lineKey: KD, reason: 'bank line 2026-11-10' }))), /already has the paid date/);
  await new Promise((ok) => setTimeout(ok, 5)); // a correction entry's id is its time
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'the slip date was right' }));
  await adminProposalOpen(as('two', { no: pb.no, what: 'line' }));
  await adminProposalDecide(as('two', { step: 'confirm', no: pb.no }));
  assert.strictEqual(pay('P-0301').paidOn, '2026-11-12');
  assert.strictEqual(of('ledger').filter((e) => e.kind === 'correction').length, 2);
  assert.strictEqual(ledger.withCorrections(of('ledger')).find((e) => e.id === 'pay-P-0301').day, '2026-11-12');
});

test('This week counts each kind; the log carries numbers only', async () => {
  world();
  const r = await adminProposalAdd(robot({ kind: 'setPaidDate', evidence: PROOF, payNo: 'P-0301', date: '2026-11-10', lineKey: KD, reason: 'bank line 2026-11-10 R75' }));
  await twoAdmins(r.no, ['line']);
  const w = weekNumbers({ proposals: of('proposals'), now: Date.now() });
  const tools = (w.claude || w.props || {}).bankTools || w.bankTools || {};
  assert.strictEqual(tools.dates, 1, JSON.stringify(w).slice(0, 400));
  assert.match(weekText(w), /1 paid date set/);
  for (const l of of('log')) assert.ok(!/Made|Invented|Third|Person/.test(JSON.stringify(l)), JSON.stringify(l));
});

/* ---------------- the security review of #341 ---------------- */

test('review 3: a top-up never takes the fee a move kept on a cash line again', () => {
  const p = { no: 'P-0501', bp: 'BP-0001', amount: 150, status: 'confirmed', method: 'Cash deposit', paidOn: day(17) };
  const lines = (amount, more = {}) => [{ key: KY, id: KY, d: day(17), desc: 'CASH DEPOSIT BP0001', amount, payNos: ['P-0501'], ...more }];
  const bank = (amount) => ({ lines: [{ key: KY, d: day(17), desc: 'CASH DEPOSIT BP0001', in: amount, out: 0 }], depKey: new Map() });
  assert.deepStrictEqual(smallerThanLine([p], [], lines(160, { keptFee: 10 }), bank(160)), [], 'R10 kept: nothing to top up');
  assert.deepStrictEqual(smallerThanLine([p], [], lines(160), bank(160)).map((x) => x.diff), [5], 'without the move\'s fee, R5 as before');
  assert.deepStrictEqual(smallerThanLine([p], [], lines(165, { keptFee: 10 }), bank(165)).map((x) => x.diff), [5]);
  const ties = bankTies('P-0501', [], lines(160, { keptFee: 10 }), bank(160)).ties;
  assert.strictEqual(ties[0].keptFee, 10);
  const plan = (total, t = ties) => topUpPlan({ p, payments: [p], total, ties: t, owners: { 'P-0501': p } });
  assert.match(plan(160).stop, /R10 more on a cash deposit is the cash deposit fee \(R10, kept by the society\)/);
  assert.strictEqual(plan(165, bankTies('P-0501', [], lines(165, { keptFee: 10 }), bank(165)).ties).diff, 5);
});

test('review 4: a slip date needs the phone\'s read; Claude\'s read alone is not enough', () => {
  const slip = { file: 'payments/P-0301.jpg', robotRead: { confidence: 'high', date: '2026-11-10' } };
  assert.strictEqual(K.slipDate(slip), '');
  assert.strictEqual(K.slipDate({ ...slip, proofRead: { dates: ['2026-11-10'] } }), '2026-11-10');
  assert.strictEqual(K.slipDate({ ...slip, proofRead: { dates: ['2026-11-11'] } }), '', 'they disagree');
  assert.strictEqual(K.slipDate({ file: 'x.jpg', proofRead: { dates: ['2026-11-10'] } }), '2026-11-10', 'the phone alone');
  const slipProp = { ...dateProp, change: { date: '2026-11-10' } };
  assert.match(K.paidDatePlan(slipProp, dateFacts({ p: { ...dateFacts().p, ...slip }, ties: [] })).why, /not read as one date/);
});

test('review 5: a due day on the earlier date counts as crossed; one on the later date does not', () => {
  const due = (d) => [{ id: 'L-0011', openedAt: new Date('2026-10-01T06:00:00Z'), due: new Date(`${d}T20:00:00Z`) }];
  assert.match(K.boundaryBetween('2026-11-12', '2026-11-10', due('2026-11-10')), /L-0011 was due on 2026-11-10/);
  assert.strictEqual(K.boundaryBetween('2026-11-12', '2026-11-10', due('2026-11-12')), '');
  assert.match(K.boundaryBetween('2026-11-10', '2026-11-12', due('2026-11-11')), /was due on 2026-11-11/);
});
