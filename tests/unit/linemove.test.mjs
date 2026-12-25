// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.86.0, "Move a payment to its own bank line" (linemove.js, adminlinemove.js): Claude proposes moving a confirmed payment from the bank
// line it is on to its own free line; a full admin accepts (A), a different full admin opens both bank lines (and the slip) and confirms
// (B); no money moves; it can be put back within 30 days. Two shapes from the money check of 24 Dec, with invented data:
//   A  a payment on a line that is really money an admin added by hand that day, its own line 4 days later free (statement line record);
//   B  a payment recorded from the wrong day's line (a deposit recorded from that line), its own line free.
// Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as M from '../../supabase/functions/api/lib/linemove.js';
import { depositId } from '../../supabase/functions/api/lib/banklines.js';
import { adminProposalAdd, adminProposals, adminProposalOpen, adminProposalDecide, adminProposalPutBack } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL, robotWhat } from '../../supabase/functions/api/lib/robot.js';
import { weekNumbers, weekText } from '../../supabase/functions/api/lib/week.js';
import { bankTies } from '../../supabase/functions/api/lib/topup.js';
import { adminRecordFromStatement, adminDepositAdd, lineHeld } from '../../supabase/functions/api/lib/adminpay.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const KX = 'L00000000000000a1', KY = 'L00000000000000b2', KX2 = 'L00000000000000c3', KY2 = 'L00000000000000d4', KZ = 'L00000000000000e5';
const HAND_AT = new Date(`${day(25)}T08:00:00Z`), ENTRY = `crd-BP-0001-${HAND_AT.getTime()}`;
const LINE_X2 = { key: KX2, d: day(30), desc: 'BP0002 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 500 };
const OLD_X2 = await depositId(LINE_X2);
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const applied = (amount) => ({ paid: [], credit: amount, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: amount, extra: 0 } });
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const prop = (no) => docs[`${S}/proposals/${no}`];
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);

/**
 * Shape A, BP-0001: P-0101 confirmed R150 (paid and slip day 21 days ago), tied by the app to bank line KX (25 days ago, R150): that line is
 * really the R150 Admin rec added by hand that day. Its own line KY (21 days ago, R150, names BP0001) is free.
 * Shape B, BP-0002: P-0202 confirmed R75 (paid 26 days ago), recorded from bank line KX2 (30 days ago: a deposit recorded from it); its own
 * line KY2 (26 days ago, R75, names BP0002) is free. Line KZ (21 days ago, R150) names nobody. The kind is switched on (it starts off).
 */
function world() {
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/admins/rec@test.local`]: adm('rec'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/private/proposals`]: { on: true, kinds: { moveToLine: { on: true } } },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 300, family: [],
      creditLog: [{ amount: 150, reason: 'Paid ahead (bank deposit)', by: 'Admin rec', at: HAND_AT }] },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 75, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Up' }, { bp: 'BP-0002', n: 'Also', s: 'Invented' }, { bp: 'BP-0003', n: 'Third', s: 'Person' }] },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', method: 'EFT', paidOn: day(21), items: [], recordedBy: 'rec@test.local', decidedBy: 'Admin two',
      applied: applied(150), receivedAt: ago(21), decidedAt: ago(20), source: 'proof', file: 'payments/P-0101 BP-0001.jpg', proofRead: { amounts: [150], dates: [day(21)] } },
    [`${S}/payments/P-0202`]: { no: 'P-0202', bp: 'BP-0002', amount: 75, status: 'confirmed', method: 'Bank deposit', paidOn: day(26), items: [], recordedBy: 'one@test.local', decidedBy: 'Admin two',
      applied: applied(75), receivedAt: ago(26), decidedAt: ago(25), source: 'statement' },
    [`${S}/bankLines/${KX}`]: { key: KX, d: day(25), desc: 'BP0001 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 150 },
    [`${S}/statementLines/${KX}`]: { key: KX, d: day(25), desc: 'BP0001 PAYMENT RECEIVED', amount: 150, payNos: ['P-0101'], bp: 'BP-0001', how: 'app' },
    [`${S}/bankLines/${KY}`]: { key: KY, d: day(21), desc: 'BP0001 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 725 },
    [`${S}/bankLines/${KX2}`]: LINE_X2,
    [`${S}/deposits/${OLD_X2}`]: { id: OLD_X2, date: day(30), desc: 'BP0002 PAYMENT RECEIVED', amount: 75, status: 'assigned', bp: 'BP-0002', payNo: 'P-0202', by: 'Admin one', lineKey: KX2 },
    [`${S}/bankLines/${KY2}`]: { key: KY2, d: day(26), desc: 'BP0002 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 575 },
    [`${S}/bankLines/${KZ}`]: { key: KZ, d: day(21), desc: 'PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 875 },
    [`${S}/ledger/${ENTRY}`]: { id: ENTRY, dir: 'in', kind: 'credit', amount: 150, day: day(25), bp: 'BP-0001', ref: 'BP-0001' },
    [`${S}/private/counters`]: { nextPay: 300 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(1) }] },
  };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
}
const WHY = `P-0101 sits on bank line ${day(25)} R150, money added by hand; its own line ${day(21)} R150 is free, slip read R150`;
const proposeA = (extra = {}) => adminProposalAdd(robot({ kind: 'moveToLine', payNo: 'P-0101', fromKey: KX, lineKey: KY, reason: WHY, ...extra }));
const proposeB = (extra = {}) => adminProposalAdd(robot({ kind: 'moveToLine', payNo: 'P-0202', fromKey: KX2, lineKey: KY2, reason: `bank line ${day(26)} R75 is its own; recorded from bank line ${day(30)}`, ...extra }));

/* ---------------- the rules (pure) ---------------- */

const people = [{ bp: 'BP-0001', n: 'Made', s: 'Up' }, { bp: 'BP-0002', n: 'Also', s: 'Invented' }, { bp: 'BP-0003', n: 'Third', s: 'Person' }];
const moveProp = { no: 'Q-0001', kind: 'moveToLine', target: { payNo: 'P-0101', bp: 'BP-0001' }, change: { fromKey: KX, lineKey: KY } };
/** Shape A as facts: P-0101 on KX alone (an app tie), KY free. */
const facts = (more = {}) => ({
  p: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', paidOn: day(21), proofRead: { dates: [day(21)] } },
  member: { bp: 'BP-0001', status: 'active' }, ties: [{ key: KX, nos: ['P-0101'], day: day(25) }], loose: [],
  from: { key: KX, d: day(25), desc: 'BP0001 PAYMENT RECEIVED', in: 150, out: 0 }, fromTies: [{ key: KX, payNos: ['P-0101'], how: 'app' }], fromDeps: [],
  to: { key: KY, d: day(21), desc: 'BP0001 PAYMENT RECEIVED', in: 150, out: 0 }, toTie: null, toDeps: [], fitDeps: [], owners: {}, people, payments: [], tied: new Set(['P-0101']),
  credits: [{ amount: 150, reason: 'Paid ahead (bank deposit)', by: 'Admin rec', at: HAND_AT, entry: ENTRY }], handTies: {}, ...more,
});

test('moveToLine is registered: records, two admins, off until switched on, put back possible; Claude sends numbers only', () => {
  const d = P.kindOf('moveToLine');
  assert.deepStrictEqual([d.changes, d.approvers, d.defaultOff, d.putBack], ['records', 2, true, true]);
  assert.strictEqual(P.neverKind('moveToLine'), '');
  assert.strictEqual(P.switchedOn({ on: true }, 'moveToLine'), false, 'off until a super admin switches this kind on');
  assert.deepStrictEqual(M.cleanMove({ payNo: 'P-0101', fromKey: KX, lineKey: KY, reason: WHY }), { payNo: 'P-0101', fromKey: KX, lineKey: KY, reason: WHY });
  assert.match(M.cleanMove({ payNo: 'P-0101', fromKey: KX, lineKey: KX, reason: WHY }).error, /same bank line/);
  assert.match(M.cleanMove({ payNo: 'P-0101', fromKey: 'nope', lineKey: KY, reason: WHY }).error, /fromKey/);
  assert.match(M.cleanMove({ payNo: 'P-0101', fromKey: KX, lineKey: KY, reason: 'Thandi paid on the 3rd' }).error, /never a name|numbers/i);
  assert.strictEqual(robotWhat('adminProposalAdd', { kind: 'moveToLine', payNo: 'P-0101', fromKey: KX, lineKey: KY, reason: 'never kept' }), `moveToLine P-0101 ${KY.slice(0, 7)}`);
  assert.strictEqual(robotWhat('adminProposals', { op: 'candidates', what: 'moves' }), 'candidates moves');
});

test('shape A: a free line of the same member and money, 3 days or less from the slip, naming them: accepted, with the next step', () => {
  const ok = M.movePlan(moveProp, facts());
  assert.strictEqual(ok.state, 'ok', ok.why);
  assert.deepStrictEqual([ok.amount, ok.from.key, ok.to.key, ok.diff], [150, KX, KY, 0]);
  // The old line fits R150 added by hand that day, naming BP-0001: tieHandMoney is offered next.
  assert.deepStrictEqual(ok.next, { kind: 'tieHandMoney', bp: 'BP-0001', entry: ENTRY, lineKey: KX, amount: 150, day: day(25) });
  // No hand money on the old line: no next step.
  assert.strictEqual(M.movePlan(moveProp, facts({ credits: [] })).next, null);
  // The slip date alone is enough (the paid date may be the old line's).
  assert.strictEqual(M.movePlan(moveProp, facts({ p: { ...facts().p, paidOn: day(25), proofRead: { dates: [day(21)] } } })).state, 'ok');
});

test('refused when the new line is held by a waiting copy, and the copy is named', () => {
  const r = M.movePlan(moveProp, facts({ toTie: { key: KY, payNos: ['P-0108'] }, owners: { 'P-0108': { bp: 'BP-0001', status: 'to-check' } } }));
  assert.deepStrictEqual([r.state, r.why], ['hand', `bank line ${KY.slice(0, 7)} holds P-0108, waiting for a check: remove or reject P-0108 first`]);
  // The same through a deposit recorded from the line.
  const d = M.movePlan(moveProp, facts({ toDeps: [{ id: 'line000', status: 'assigned', payNo: 'P-0108' }], owners: { 'P-0108': { bp: 'BP-0001', status: 'to-check' } } }));
  assert.match(d.why, /remove or reject P-0108 first/);
});

test('refused when the new line is another member\'s, more than 3 days away, another amount, or names nobody', () => {
  const why = (more) => M.movePlan(moveProp, facts(more)).why;
  assert.match(why({ toTie: { key: KY, payNos: ['P-0303'] }, owners: { 'P-0303': { bp: 'BP-0003', status: 'confirmed' } } }), /another member's payment \(P-0303 BP-0003\)/);
  assert.match(why({ to: { ...facts().to, desc: 'BP0003 PAYMENT RECEIVED' } }), /does not point at BP-0001 alone/);
  assert.match(why({ to: { ...facts().to, desc: 'BP0001 BP0003 PAYMENT RECEIVED' } }), /does not point at BP-0001 alone/);
  assert.match(why({ to: { ...facts().to, d: day(16) } }), /more than 3 days apart/);
  assert.match(why({ to: { ...facts().to, in: 75 } }), /not the same amount/);
  assert.match(why({ to: { ...facts().to, desc: 'PAYMENT RECEIVED' } }), /does not point at BP-0001 alone/);
});

test('refused when the new line is not free, or the payment is not on the old line alone', () => {
  const why = (more) => M.movePlan(moveProp, facts(more)).why;
  assert.match(why({ to: { ...facts().to, park: { by: 'Admin one' } } }), /parked/);
  assert.match(why({ to: { ...facts().to, handTie: { entry: ENTRY } } }), /tied to money added by hand/);
  assert.match(why({ toTie: { key: KY, payNos: [] } }), /dealt with already \(a note\)/);
  assert.match(why({ toDeps: [{ id: 'dep-0009', status: 'open' }] }), /held by a deposit added by hand/);
  assert.match(why({ fitDeps: [{ id: 'dep-0010', status: 'open', amount: 150, date: day(21) }] }), /may be bank line/);
  assert.match(why({ to: { ...facts().to, suggest: { payNos: ['P-0105'] } } }), /suggested for P-0105/);
  assert.strictEqual(M.movePlan(moveProp, facts({ to: { ...facts().to, suggest: { payNos: ['P-0101'] } } })).state, 'ok', 'a suggestion of this same move');
  assert.match(why({ ties: [{ key: KX, nos: ['P-0101', 'P-0107'], day: day(25) }] }), /not tied to P-0101 alone/);
  assert.match(why({ ties: [{ key: KX, nos: ['P-0101'] }, { key: KZ, nos: ['P-0101'] }] }), /2 bank lines/);
  assert.match(why({ fromDeps: [{ id: 'dep-0011', status: 'assigned', payNo: 'P-0101' }] }), /deposit added by hand .*a person moves it/);
  assert.match(why({ fromTies: [{ key: KX, payNos: ['P-0101'], how: 'split' }] }), /split/);
  assert.match(why({ p: { ...facts().p, topUps: ['P-0120'] } }), /has a top-up/);
  assert.match(why({ boss: 'BP-0001' }), /admin Claude works for/);
  assert.match(why({ payments: [{ no: 'P-0109', bp: 'BP-0001', amount: 150, status: 'confirmed', paidOn: day(22) }] }), /P-0109 .* may be bank line/);
  assert.strictEqual(M.movePlan(moveProp, facts({ p: { ...facts().p, status: 'undone' } })).state, 'stale');
});

/* ---------------- end to end on the in-memory store ---------------- */

/** A accepts, B opens what the card asks (both bank lines and the slip), B confirms. */
async function twoAdmins(no, a = 'one', b = 'two', what = ['from', 'line', 'slip']) {
  await adminProposalDecide(as(a, { step: 'accept', no }));
  for (const w of what) await adminProposalOpen(as(b, { no, what: w }));
  return adminProposalDecide(as(b, { step: 'confirm', no }));
}

test('shape A: Claude proposes, A accepts, B opens both lines and the slip, confirms; the old line is tied to the money added by hand in the same save', async () => {
  world();
  docs[`${S}/private/proposals`] = { on: true };
  assert.match(await err(proposeA()), /off/i, 'off until a super admin switches the kind on');
  world();
  const c = await adminProposals(robot({ op: 'candidates', what: 'moves' }));
  assert.deepStrictEqual(c.list.map((x) => [x.payNo, x.fromKey, x.lineKey]), [['P-0101', KX, KY], ['P-0202', KX2, KY2]]);
  assert.match(await err(proposeA({ lineKey: KZ })), /Not proposed: .*does not point at BP-0001 alone/);
  const r = await proposeA();
  assert.match(r.words, /P-0101 BP-0001: R150 moved from bank line L000000 \(.*\) to bank line L000000/);
  const q = prop(r.no);
  assert.deepStrictEqual([q.change.amount, q.change.diff, q.recorders, q.needSlip, q.slots], [150, 0, ['rec@test.local'], true, ['P-0101', `line:${KY}`, `line:${KX}`]]);
  assert.match(await err(proposeA()), /P-0101 already has a proposal waiting/);
  assert.match(await err(adminProposalAdd(as('one', { kind: 'moveToLine', payNo: 'P-0101', fromKey: KX, lineKey: KY, reason: WHY }))), /Only Claude/);
  assert.match(await err(adminProposalDecide(robot({ step: 'accept', no: r.no }))), /robot|cannot/i);
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  // B: never A, never the admin Claude works for, never who recorded the payment; and only after opening both lines and the slip.
  assert.match(await err(adminProposalDecide(as('one', { step: 'confirm', no: r.no }))), /You accepted/);
  assert.match(await err(adminProposalDecide(as('boss', { step: 'confirm', no: r.no }))), /Claude works for you/);
  for (const w of ['from', 'line', 'slip']) await adminProposalOpen(as('rec', { no: r.no, what: w }));
  assert.match(await err(adminProposalDecide(as('rec', { step: 'confirm', no: r.no }))), /You recorded or added/);
  await adminProposalOpen(as('two', { no: r.no, what: 'line' }));
  await adminProposalOpen(as('two', { no: r.no, what: 'slip' }));
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: r.no }))), /Open the slip and both bank lines/);
  const old = await adminProposalOpen(as('two', { no: r.no, what: 'from' }));
  assert.deepStrictEqual([old.old, old.line.key, old.line.d], [true, KX, day(25)]);
  const done = await adminProposalDecide(as('two', { step: 'confirm', no: r.no }));
  assert.strictEqual(done.results[0].status, 'confirmed');
  // The old line holds nothing of P-0101 (never counted twice); the new line holds it alone; no money moved.
  assert.strictEqual(docs[`${S}/statementLines/${KX}`], undefined);
  const y = docs[`${S}/statementLines/${KY}`];
  assert.deepStrictEqual([y.payNos, y.bp, y.how, y.prop, y.movedFrom, y.amount], [['P-0101'], 'BP-0001', 'moved', r.no, KX, 150]);
  const bank = { lines: of('bankLines'), depKey: new Map() };
  assert.deepStrictEqual(bankTies('P-0101', of('deposits'), of('statementLines').map((l) => ({ ...l, id: l.key })), bank).ties.map((t) => t.key), [KY]);
  assert.deepStrictEqual([docs[`${S}/bankLines/${KX}`].noAuto, docs[`${S}/bankLines/${KX}`].noAutoWith], [true, ['P-0101']]);
  const p = pay('P-0101');
  assert.deepStrictEqual([p.amount, p.status, p.lineMoves[0].from, p.lineMoves[0].to, p.lineMoves[0].ties[0].payNos], [150, 'confirmed', KX, KY, ['P-0101']]);
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 300, 'no money moved');
  assert.strictEqual(docs[`${S}/private/proposalDays`].confirmed, 150, 'the money it is about counts in the R2,000 a day');
  // The review of #335: the old line fits the R150 added by hand that day (tieHandMoney's rule, in the same save): tied there now, so it is
  // never free to be recorded again; no separate tieHandMoney step.
  assert.deepStrictEqual(prop(r.no).result.tied, { entry: ENTRY, amount: 150, day: day(25) });
  const hx = docs[`${S}/bankLines/${KX}`].handTie;
  assert.deepStrictEqual([hx.entry, hx.prop, hx.move, docs[`${S}/private/handTies`].ties[ENTRY].key], [ENTRY, r.no, 'P-0101', KX]);
  const seen = (await adminProposals(robot({}))).list.find((x) => x.no === r.no);
  assert.strictEqual(seen.tied.entry, ENTRY, 'Claude reads what happened to the old line (numbers only)');
  assert.deepStrictEqual((await adminProposals(robot({ op: 'candidates', what: 'ties' }))).list, [], 'nothing left to tie');
  const logs = of('log').map((l) => `${l.action}: ${l.details || ''}`).join('\n');
  assert.match(logs, /Payment moved to its own bank line: .*P-0101 BP-0001 R150.*tied to R150 added by hand on .* in the same save \(no tieHandMoney step needed\)\. No money moved/);
  const w = weekNumbers({ payments: of('payments'), proposals: of('proposals'), now: Date.now() });
  assert.strictEqual(w.bankTools.moves, 1);
  assert.match(weekText(w), /1 payment moved to its own bank line/);
  // Not proposed again: the payment is on its own line now.
  assert.deepStrictEqual((await adminProposals(robot({ op: 'candidates', what: 'moves' }))).list.map((x) => x.payNo), ['P-0202']);

  // Put back within 30 days: a person asks (A), a different admin opens both lines and the slip and confirms (B): as it was.
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'the first line was right' }));
  assert.deepStrictEqual([prop(pb.no).ofKind, prop(pb.no).kind], ['moveToLine', 'putBack']);
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: pb.no }))), /both bank lines/);
  for (const x of ['from', 'line', 'slip']) await adminProposalOpen(as('two', { no: pb.no, what: x }));
  await adminProposalDecide(as('two', { step: 'confirm', no: pb.no }));
  assert.strictEqual(docs[`${S}/statementLines/${KY}`], undefined);
  assert.deepStrictEqual([docs[`${S}/statementLines/${KX}`].payNos, docs[`${S}/statementLines/${KX}`].how], [['P-0101'], 'app']);
  assert.deepStrictEqual([docs[`${S}/bankLines/${KX}`].noAuto, docs[`${S}/bankLines/${KX}`].noAutoWith, docs[`${S}/bankLines/${KX}`].movedOff], [false, [], null]);
  assert.deepStrictEqual([pay('P-0101').lineMoves[0].back, prop(r.no).putBack], [pb.no, pb.no]);
  assert.deepStrictEqual([docs[`${S}/bankLines/${KX}`].handTie, docs[`${S}/private/handTies`].ties[ENTRY]], [null, undefined], 'the tie the move made is taken off');
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 300, 'no money moved');
});

test('put back is refused once the old line was tied to money added by hand by another proposal (put that back first)', async () => {
  world();
  const r = await proposeA();
  await twoAdmins(r.no);
  docs[`${S}/bankLines/${KX}`].handTie = { entry: ENTRY, bp: 'BP-0001', amount: 150, prop: 'Q-0099' };
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'the first line was right' }));
  for (const x of ['from', 'line', 'slip']) await adminProposalOpen(as('two', { no: pb.no, what: x }));
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: pb.no }))), /recorded or tied since the move \(tied to money added by hand by Q-0099\): put that back first/);
  assert.strictEqual(docs[`${S}/statementLines/${KY}`].prop, r.no, 'nothing changed');
});

test('shape B: a payment recorded from the wrong day\'s line moves to its own; its deposit goes and comes back on a put back', async () => {
  world();
  const r = await proposeB();
  assert.strictEqual(prop(r.no).needSlip, false, 'no slip: both bank lines only');
  await twoAdmins(r.no, 'three', 'two', ['from', 'line']);
  assert.strictEqual(docs[`${S}/deposits/${OLD_X2}`], undefined, 'the deposit recorded from the old line is gone');
  assert.deepStrictEqual(docs[`${S}/statementLines/${KY2}`].payNos, ['P-0202']);
  assert.strictEqual(pay('P-0202').lineMoves[0].deposits[0].id, OLD_X2);
  assert.deepStrictEqual(prop(r.no).result.held, { days: 30 }, 'no money added by hand fits the old line: held');
  const pb = await adminProposalPutBack(as('two', { no: r.no, reason: 'the first line was right' }));
  // Admin one recorded P-0202: never B, for the put-back too.
  for (const x of ['from', 'line']) await adminProposalOpen(as('one', { no: pb.no, what: x }));
  assert.match(await err(adminProposalDecide(as('one', { step: 'confirm', no: pb.no }))), /You recorded or added/);
  for (const x of ['from', 'line']) await adminProposalOpen(as('three', { no: pb.no, what: x }));
  await adminProposalDecide(as('three', { step: 'confirm', no: pb.no }));
  assert.deepStrictEqual([docs[`${S}/deposits/${OLD_X2}`].payNo, docs[`${S}/deposits/${OLD_X2}`].status, docs[`${S}/statementLines/${KY2}`]], ['P-0202', 'assigned', undefined]);
});

test('the checks run again in the save: a waiting copy recorded on the new line after A accepted stops the confirm, named', async () => {
  world();
  const r = await proposeA();
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  for (const w of ['from', 'line', 'slip']) await adminProposalOpen(as('two', { no: r.no, what: w }));
  docs[`${S}/payments/P-0108`] = { no: 'P-0108', bp: 'BP-0001', amount: 150, status: 'to-check', paidOn: day(21), source: 'statement', recordedBy: 'one@test.local' };
  docs[`${S}/statementLines/${KY}`] = { key: KY, d: day(21), amount: 150, payNos: ['P-0108'], bp: 'BP-0001', how: 'group' };
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: r.no }))), /holds P-0108, waiting for a check: remove or reject P-0108 first/);
  assert.deepStrictEqual([docs[`${S}/statementLines/${KX}`].payNos, prop(r.no).status], [['P-0101'], 'accepted'], 'nothing changed; it waits');
  // And Claude cannot propose it while the copy holds the line.
  world();
  docs[`${S}/payments/P-0108`] = { no: 'P-0108', bp: 'BP-0001', amount: 150, status: 'to-check', paidOn: day(21), source: 'statement', recordedBy: 'one@test.local' };
  docs[`${S}/statementLines/${KY}`] = { key: KY, d: day(21), amount: 150, payNos: ['P-0108'], bp: 'BP-0001', how: 'group' };
  assert.match(await err(proposeA()), /Not proposed: bank line L000000 holds P-0108, waiting for a check: remove or reject P-0108 first/);
});

test('the put-back plan: only the last move, the new line still this move alone, the old line still free', () => {
  const orig = { no: 'Q-0001' };
  const p = { no: 'P-0101', status: 'confirmed', amount: 150, lineMoves: [{ prop: 'Q-0001', from: KX, to: KY }] };
  const toTie = { prop: 'Q-0001', payNos: ['P-0101'] };
  assert.strictEqual(M.moveBackPlan(orig, { p, toTie }).state, 'ok');
  assert.strictEqual(M.moveBackPlan(orig, { p: { ...p, lineMoves: [...p.lineMoves, { prop: 'Q-0002' }] }, toTie }).state, 'stale');
  assert.match(M.moveBackPlan(orig, { p, toTie: { ...toTie, payNos: ['P-0101', 'P-0120'] } }).why, /was changed after Q-0001/);
  assert.match(M.moveBackPlan(orig, { p, toTie, fromTie: { payNos: ['P-0130'] } }).why, /recorded or tied since the move \(tied to P-0130\)/);
  assert.match(M.moveBackPlan(orig, { p, toTie, fromDeps: [{ id: 'line1', status: 'assigned', payNo: 'P-0140' }] }).why, /recorded or tied since the move \(recorded as P-0140\)/);
  assert.match(M.moveBackPlan(orig, { p, toTie, fromDeps: [{ id: 'dep-1', status: 'open' }] }).why, /a deposit dep-1/);
  assert.strictEqual(M.moveBackPlan(orig, { p, toTie, fromLine: { handTie: { entry: 'crd-x', prop: 'Q-0001' } } }).state, 'ok', 'a hand tie this move made is taken off with it');
  assert.strictEqual(M.moveBackPlan(orig, { p: { ...p, status: 'undone' }, toTie }).state, 'stale');
});

test('2.85.4 holds for a move: the super admin Claude works for may be B only with a reason and the tick, after opening both lines', async () => {
  world();
  const r = await proposeA();
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  await adminProposalOpen(as('boss', { no: r.no, what: 'line' }));
  await adminProposalOpen(as('boss', { no: r.no, what: 'slip' }));
  const over = { why: 'the third admin is off sick today', own: true };
  assert.match(await err(adminProposalDecide(as('boss', { step: 'confirm', no: r.no }))), /Claude works for you/);
  assert.match(await err(adminProposalDecide(as('boss', { step: 'confirm', no: r.no, override: over }))), /both bank lines/);
  const row = (await adminProposals(as('boss', {}))).list.find((x) => x.no === r.no);
  assert.deepStrictEqual([row.needFrom, row.mayOverride], [true, true]);
  await adminProposalOpen(as('boss', { no: r.no, what: 'from' }));
  const done = await adminProposalDecide(as('boss', { step: 'confirm', no: r.no, override: over }));
  assert.strictEqual(done.results[0].status, 'confirmed');
  assert.deepStrictEqual(docs[`${S}/statementLines/${KY}`].payNos, ['P-0101']);
});

test('the card for an admin who can never be B names both bank lines', async () => {
  const { cantConfirmText } = await import('../../web/admin/propwait.js');
  assert.match(cantConfirmText('You accepted Q-0001.', true, true), /opens the slip and both bank lines on their own phone/);
  assert.match(cantConfirmText('You accepted Q-0001.', false, false), /opens the bank line on their own phone/);
});

/* ---------------- the review of #335 ---------------- */

test('review #335 (high): a put-back is refused when the old line was recorded or added since the move, in any of its records', async () => {
  for (const since of [
    // the deposit a recording from the old line gets (its depositId), recorded for another payment
    () => { docs[`${S}/deposits/${OLD_X2}`] = { id: OLD_X2, date: day(30), amount: 75, status: 'assigned', bp: 'BP-0003', payNo: 'P-0299', lineKey: KX2 }; },
    // a deposit added by hand with the old line's key
    () => { docs[`${S}/deposits/dep-0201`] = { id: 'dep-0201', date: day(30), amount: 75, status: 'open', lineKey: KX2 }; },
    // a deposit added by hand of the old line's date and amount, no line key (Bank vs app reads it as that line)
    () => { docs[`${S}/deposits/dep-0202`] = { id: 'dep-0202', date: day(30), desc: 'BP0002', amount: 75, status: 'set aside' }; },
    // tied by two admins in Bank vs app
    () => { docs[`${S}/statementLines/${KX2}`] = { key: KX2, d: day(30), amount: 75, payNos: ['P-0299'], how: 'admins' }; },
  ]) {
    world();
    const r = await proposeB();
    await twoAdmins(r.no, 'three', 'two', ['from', 'line']);
    since();
    const pb = await adminProposalPutBack(as('two', { no: r.no, reason: 'the first line was right' }));
    for (const x of ['from', 'line']) await adminProposalOpen(as('three', { no: pb.no, what: x }));
    assert.match(await err(adminProposalDecide(as('three', { step: 'confirm', no: pb.no }))), /bank line L000000 was recorded or tied since the move \(.+\): put that back first/);
    assert.deepStrictEqual(docs[`${S}/statementLines/${KY2}`].payNos, ['P-0202'], 'nothing changed: the old line is never counted twice');
  }
});

test('review #335 (medium): an old line that is not tied to money added by hand cannot be recorded while the move can be put back', async () => {
  world();
  const r = await proposeB();
  await twoAdmins(r.no, 'three', 'two', ['from', 'line']);
  const x = docs[`${S}/bankLines/${KX2}`];
  assert.deepStrictEqual([x.movedOff.payNo, x.movedOff.prop, x.handTie], ['P-0202', r.no, undefined]);
  const WHY = new RegExp(`This line had P-0202 moved off it \\(${r.no}\\): tie it to the right money, or put the move back`);
  assert.match(await err(adminRecordFromStatement(as('one', { bp: 'BP-0003', amount: 75, date: day(30), line: 'BP0002 PAYMENT RECEIVED', amounts: [75, 500] }))), WHY);
  assert.match(await err(adminDepositAdd(as('one', { date: day(30), desc: 'BP0002 PAYMENT RECEIVED', amount: 75 }))), WHY);
  assert.match(lineHeld({ payNo: 'P-0299' }, { status: 'rejected' }, x), WHY);
  assert.strictEqual(of('deposits').length, 0, 'nothing recorded');
  // After the 30 days the mark only warns.
  const old = { ...x, movedOff: { ...x.movedOff, at: ago(31) } };
  assert.strictEqual(M.movedOffStop(old), '');
  assert.match(M.movedOffNote(old), /This bank line had P-0202 moved off it/);
  // Tied to money added by hand later (two admins): the tie's own rule holds instead.
  assert.strictEqual(M.movedOffStop({ ...x, handTie: { entry: 'crd-x' } }), '');
});

test('review #335 (medium): hand money that fails tieHandMoney\'s rule in the save is not tied; the old line is held, with why', async () => {
  // The hint (nextTie) fits, but in the save tieHandMoney's rule finds no ledger entry for that money: not tied, held, and why.
  world();
  delete docs[`${S}/ledger/${ENTRY}`];
  let r = await proposeA();
  await twoAdmins(r.no);
  let res = prop(r.no).result;
  assert.strictEqual(res.tied, undefined);
  assert.match(res.held.why, /ledger entry .* is missing/);
  assert.deepStrictEqual([docs[`${S}/bankLines/${KX}`].handTie, docs[`${S}/private/handTies`]], [undefined, undefined]);
  assert.match(M.movedOffStop(docs[`${S}/bankLines/${KX}`]), /This line had P-0101 moved off it/);
  // The admin took R150 off after adding it: the money may not be whole any more (takenOffBlock): no hint, no tie, held.
  world();
  docs[`${S}/members/BP-0001`].creditLog.push({ amount: -150, reason: 'Taken off: added by mistake', by: 'Admin rec', at: ago(22) });
  r = await proposeA();
  await twoAdmins(r.no);
  res = prop(r.no).result;
  assert.deepStrictEqual([res.tied, res.held.days, docs[`${S}/bankLines/${KX}`].handTie], [undefined, 30, undefined]);
});
