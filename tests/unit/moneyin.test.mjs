// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, fewer money tools: Money out (bookOut) is the one path for any statement line that is no member's money, so it books money
// IN with no member too (bank interest; moneyin.js, adminmoneyin.js). The same steps as money out: a super admin (or Claude for them)
// suggests it, a super admin checks and asks with a reason, a different full admin approves (never the one who suggested it). Made, it
// is other money in (M-…) with its line, its ledger entry carrying the line, and the line marked booked: the ledger check, the nightly
// "ledger" check and Bank and fixes all add up to the cent. With the small in-memory store (memdb.mjs). Every number is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminBookOutSuggest, adminBookOut } from '../../supabase/functions/api/lib/adminmoneyout.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { CHECKS } from '../../supabase/functions/api/lib/nightcheck.js';
import { bankGap } from '../../supabase/functions/api/lib/bankgap.js';
import { undoOtherBlock } from '../../supabase/functions/api/lib/otherundo.js';
import * as mo from '../../supabase/functions/api/lib/moneyout.js';
import { inCheck, cleanIn, inHints, robotStop, INTEREST, KIND } from '../../supabase/functions/api/lib/moneyin.js';
import { adminBankGap } from '../../supabase/functions/api/lib/adminbankgap.js';
import { rowFixButtons } from '../../web/admin/bankfix.js';
import * as kase from './cases/build.mjs';

const S = 'societies/demo';
const KI = 'L00000000000000c3', KP = 'L00000000000000a1', KB = 'L00000000000000b2';
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const people = [{ bp: 'BP-0001', n: 'Made', s: 'Up' }];
let docs;
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`) && k.split('/').length === 4).map(([, v]) => v);

/** KI: R18.65 interest on 30 Nov; KP: a member's R75 tied to P-0101; KB: R250 in with no words, not interest. A statement 1 to 30 Nov. */
function world() {
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/boss@test.local`]: adm('boss', { super: true, bp: 'BP-0009' }), [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/stats/roster`]: { list: people },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 75, status: 'confirmed', method: 'EFT', paidOn: '2026-11-12', items: [], recordedBy: 'one@test.local', decidedBy: 'Admin two' },
    [`${S}/bankLines/${KP}`]: { key: KP, d: '2026-11-12', desc: 'BP0001 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KP}`]: { key: KP, d: '2026-11-12', desc: 'BP0001 PAYMENT RECEIVED', amount: 75, payNos: ['P-0101'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KI}`]: { key: KI, d: '2026-11-30', desc: 'INTEREST RECEIVED', in: 18.65, out: 0, fee: 0, bal: 1093.65 },
    [`${S}/bankLines/${KB}`]: { key: KB, d: '2026-11-20', desc: 'CASH DEPOSIT', in: 250, out: 0, fee: 0, bal: 1325 },
    [`${S}/private/counters`]: { nextPay: 300, nextOther: 0 },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-01', to: '2026-11-30' }] },
    [`${S}/bankStatements/2026-11-01_2026-11-30`]: { id: '2026-11-01_2026-11-30', from: '2026-11-01', to: '2026-11-30', count: 3, keys: [KP, KB, KI] },
  };
  // P-0101's ledger entry, as a confirmed payment has (so the ledger check starts clean).
  docs[`${S}/ledger/${ledger.payEntryId('P-0101', 1)}`] = { id: ledger.payEntryId('P-0101', 1), kind: 'payment', dir: 'in', amount: 75, cents: true, day: '2026-11-12', ref: 'P-0101', bp: 'BP-0001' };
  env.db = memDb(docs); env.secret = () => 'x'; env.waitUntil = null;
}
const line = (k) => ({ ...docs[`${S}/bankLines/${k}`] });
const INTEREST_ROW = { kind: KIND, lineKey: KI, amount: 18.65, reason: 'bank interest for November' };

/* ---------------- the pure rules ---------------- */

test('a money-in booking is cleaned: a line key, rands and cents, a reason; its id is the line and amount', () => {
  const why = mo.cleanReason('bank interest for November');
  const c = cleanIn(INTEREST_ROW, why, mo.hash8);
  assert.deepStrictEqual([c.row.kind, c.row.amount, c.row.items], [KIND, 18.65, [{ key: KI, part: 'in' }]]);
  assert.match(c.row.id, /^in-[0-9a-f]{8}$/);
  assert.strictEqual(cleanIn(INTEREST_ROW, why, mo.hash8).row.id, c.row.id, 'the same line and amount: the same id, never saved twice');
  assert.match(cleanIn({ ...INTEREST_ROW, lineKey: 'nope' }, why, mo.hash8).error, /lineKey/);
  assert.match(cleanIn({ ...INTEREST_ROW, amount: 18.655 }, why, mo.hash8).error, /rands and cents/);
  assert.match(cleanIn({ ...INTEREST_ROW, amount: 0 }, why, mo.hash8).error, /rands and cents/);
});

test('checked: exactly the line, money in alone, no member named, nothing else holds it; Claude only the bank\'s interest up to R100', () => {
  world();
  const r = { id: 'in-00000001', kind: KIND, amount: 18.65, reason: 'bank interest', items: [{ key: KI, part: 'in' }] };
  const f = { line: line(KI), people };
  assert.deepStrictEqual(inCheck(r, f).state, 'ok');
  assert.deepStrictEqual(inCheck({ ...r, robot: true }, f).state, 'ok', 'Claude: the bank\'s own interest wording, R18.65');
  assert.match(inCheck(r, { people }).why, /not saved/);
  assert.match(inCheck({ ...r, amount: 18.6 }, f).why, /is R18.65 in, not R18.60/);
  assert.match(inCheck(r, { ...f, line: { ...line(KI), out: 5 } }).why, /not money in alone/);
  assert.match(inCheck(r, { ...f, line: { ...line(KI), fee: 1 } }).why, /not money in alone/);
  assert.match(inCheck(r, { ...f, line: { ...line(KI), desc: 'INTEREST BP0001' } }).why, /names a member/);
  assert.match(inCheck({ ...r, robot: true }, { ...f, line: { ...line(KI), desc: 'CASH DEPOSIT' } }).why, /bank's own interest wording/);
  assert.match(inCheck({ ...r, robot: true, amount: 150 }, { ...f, line: { ...line(KI), in: 150 } }).why, /^bank line L000000 is R150: interest over R100 is suggested by a person: on This statement, open this line and tap Money out$/);
  assert.strictEqual(inCheck({ ...r, amount: 150 }, { ...f, line: { ...line(KI), in: 150 } }).state, 'ok', 'a super admin may suggest more');
  assert.match(inCheck(r, { ...f, lineTie: { payNos: ['P-0101'] } }).why, /tied to a payment/);
  assert.match(inCheck(r, { ...f, deps: [{ id: 'd1', status: 'confirmed' }] }).why, /recorded as a deposit/);
  assert.match(inCheck(r, { ...f, line: { ...line(KI), park: { by: 'x' } } }).why, /set aside/);
  assert.match(inCheck(r, { ...f, others: [{ no: 'M-0004', dir: 'in', amount: 18.65, day: '2026-11-28', status: 'confirmed' }] }).why, /M-0004 .* may be this money/);
  assert.match(inCheck(r, { ...f, payments: [{ no: 'P-0200', amount: 18.65, paidOn: '2026-12-02', status: 'to-check' }] }).why, /P-0200 .* may be this money/);
  assert.strictEqual(inCheck(r, { ...f, payments: [{ no: 'P-0200', amount: 18.65, paidOn: '2026-12-09', status: 'to-check' }] }).state, 'ok', 'more than 3 days away');
  assert.strictEqual(inCheck(r, { ...f, others: [{ no: 'M-0001', line: KI, status: 'confirmed', dir: 'in', amount: 18.65 }] }).state, 'gone');
  assert.strictEqual(inCheck(r, { ...f, lineTie: { how: 'booked', other: 'M-0001' } }).state, 'gone');
  for (const d of ['INTEREST', 'Interest Received', 'CREDIT INTEREST', 'interest earned']) assert.ok(INTEREST.test(d), d);
  for (const d of ['INTEREST ON LOAN FROM UNCLE', 'PAYSHAP INTEREST', 'Interest 0821234567']) assert.ok(!INTEREST.test(d), d);
});

test('hints: free money-in lines with the bank\'s interest wording only', () => {
  world();
  const lines = [line(KI), line(KB), line(KP)];
  assert.deepStrictEqual(inHints({ lines, busy: new Set([KP]), people }).map((h) => [h.key, h.amount, h.part]), [[KI, 18.65, 'in']]);
  assert.deepStrictEqual(inHints({ lines, busy: new Set([KP]), named: new Set([KI]), people }), [], 'named by an open booking');
});

/* ---------------- suggested, asked, approved: booked to the cent ---------------- */

test('an interest line booked with Money out: other money in with its line, in the ledger, and Bank vs app to the cent', async () => {
  world();
  // Bank vs app before: the R18.65 is in the bank and not in the app.
  const st = { from: '2026-11-01', to: '2026-11-30', opening: 1000, closing: 1093.65 };
  const gapNow = () => bankGap({ statement: st, lines: [line(KP), line(KI)], entries: of('ledger'), payments: of('payments'), others: of('others'), ties: of('statementLines'), people });
  const before = gapNow();
  assert.strictEqual(before.apart, 1865, 'R18.65 apart, in cents');

  const s = await adminBookOutSuggest(as('boss', { rows: [INTEREST_ROW] }));
  assert.strictEqual(s.saved.length, 1);
  const id = s.saved[0];
  assert.match(await err(adminBookOutSuggest(as('one', { rows: [INTEREST_ROW] }))), /Only a super admin/);
  const dry = await adminBookOut(as('boss', { dryRun: true }));
  assert.deepStrictEqual(dry.okRows.map((r) => [r.id, r.kind, r.amount]), [[id, KIND, 18.65]]);
  assert.match(dry.summary, /^Book R18\.65 of money in in the ledger: 1 money in with no member \(R18\.65\)/);
  assert.match(dry.okRows[0].words, /money in, no member R18\.65 \(bank line L000000\) · bank interest for November/);
  const ask = await adminBookOut(as('boss', { reason: 'Bank interest on the November statement' }));
  assert.match(ask.no, /^F-/);
  assert.match(await err(adminFixDecide(as('boss', { no: ask.no, decision: 'confirmed' }))), /You asked for this yourself/);
  await adminFixDecide(as('one', { no: ask.no, decision: 'confirmed' }));

  const o = docs[`${S}/others/M-0001`];
  assert.deepStrictEqual([o.dir, o.amount, o.day, o.status, o.line, o.booking, o.recordedBy, o.decidedBy], ['in', 18.65, '2026-11-30', 'confirmed', KI, id, 'Admin boss', 'Admin one']);
  const e = docs[`${S}/ledger/${ledger.otherEntryId('M-0001')}`];
  assert.deepStrictEqual([e.kind, e.dir, e.amount, e.day, e.line, e.booking], ['other', 'in', 18.65, '2026-11-30', KI, undefined]);
  const sl = docs[`${S}/statementLines/${KI}`];
  assert.deepStrictEqual([sl.how, sl.other, sl.booking, sl.amount], ['booked', 'M-0001', id, 18.65]);
  const b = docs[`${S}/outBookings/${id}`];
  assert.deepStrictEqual([b.status, b.other, b.entry], ['done', 'M-0001', undefined]);

  // The ledger: the totals have exactly R18.65 more money in; the ledger check and the nightly check (with the bookings) are clean.
  assert.strictEqual(ledger.ledgerTotals(of('ledger')).in, 93.65);
  const chk = ledger.ledgerCheck(of('ledger'), of('payments'), [], { others: of('others'), bookings: of('outBookings') });
  assert.deepStrictEqual([chk.missing, chk.wrong, chk.extra], [[], [], []]);
  const night = CHECKS.find((c) => c.id === 'ledger').run({ ledger: of('ledger'), payments: of('payments'), requests: [], others: of('others'), members: [], outBookings: of('outBookings') });
  assert.deepStrictEqual(night, []);
  // Bank vs app: nothing apart, and the line is in no group (it and its entry belong together).
  const after = gapNow();
  assert.strictEqual(after.apart, 0, 'to the cent');
  assert.deepStrictEqual(after.groups.filter((g) => g.rows.some((r) => (r.ids || []).includes(KI) || (r.ids || []).includes(e.id))).map((g) => g.id), []);
  // Booked once: suggesting it again is kept as done, the dry run has nothing, and undoing the record alone is refused (its line stays with it).
  assert.deepStrictEqual((await adminBookOutSuggest(as('boss', { rows: [INTEREST_ROW] }))).skipped, [{ id, status: 'done' }]);
  assert.deepStrictEqual((await adminBookOut(as('boss', { dryRun: true }))).okRows, []);
  assert.match(undoOtherBlock(o, e), /booked from a bank line with Money out/);
});

test('Claude suggests interest only; a line that is not interest waits for a person; the suggester never approves', async () => {
  world();
  const s = await adminBookOutSuggest(robot({ rows: [INTEREST_ROW, { kind: KIND, lineKey: KB, amount: 250, reason: 'money in no member' }] }));
  assert.strictEqual(s.saved.length, 1);
  assert.match(s.refused.map((r) => `${r.i} ${r.why}`).join(' | '), /^1 bank line L000000 is not the bank's own interest wording: a super admin suggests it, if it is no member's money\.$/); // 2.125.1
  const dry = await adminBookOut(as('boss', { dryRun: true }));
  assert.deepStrictEqual([dry.okRows.map((r) => r.amount), dry.hand], [[18.65], []]);
  // Asked and approved: only the interest is booked; the R250 is for a person (a super admin suggests it).
  const ask = await adminBookOut(as('boss', { reason: 'Bank interest on the November statement' }));
  await adminFixDecide(as('two', { no: ask.no, decision: 'confirmed' }));
  assert.strictEqual(docs[`${S}/others/M-0001`].amount, 18.65);
  assert.strictEqual(docs[`${S}/others/M-0002`], undefined, 'the R250 is not booked');
});

test('the line changed after the ask (tied to a payment): approving changes nothing', async () => {
  world();
  await adminBookOutSuggest(as('boss', { rows: [INTEREST_ROW] }));
  const ask = await adminBookOut(as('boss', { reason: 'Bank interest on the November statement' }));
  docs[`${S}/statementLines/${KI}`] = { key: KI, payNos: ['P-0101'], bp: 'BP-0001', how: 'admin' };
  assert.match(await err(adminFixDecide(as('one', { no: ask.no, decision: 'confirmed' }))), /changed since this was asked/);
  assert.deepStrictEqual(of('others'), []);
});

/* ---------------- 2.93.0, the review of #366: Record other money never books the same money twice ---------------- */

test('Record other money refuses money in that Money out booked from its line (3 days or less away); the other order is refused by the booking', async () => {
  const { adminOtherAdd, adminOtherDecide } = await import('../../supabase/functions/api/lib/money.js');
  const { bookedAs } = await import('../../supabase/functions/api/lib/moneyin.js');
  world();
  // Money out books the interest line first.
  const s = await adminBookOutSuggest(as('boss', { rows: [INTEREST_ROW] }));
  const ask = await adminBookOut(as('boss', { reason: 'Bank interest on the November statement' }));
  await adminFixDecide(as('one', { no: ask.no, decision: 'confirmed' }));
  assert.strictEqual(docs[`${S}/others/M-0001`].booking, s.saved[0]);
  const hand = (day, amount = 18.65) => adminOtherAdd(as('two', { dir: 'in', amount, day, reason: 'Bank interest', bankRef: 'INTEREST' }));
  for (const day of ['2026-11-30', '2026-11-27', '2026-12-03']) assert.match(await err(hand(day)), /^R18\.65 in on 2026-11-30 is already booked from the bank statement as M-0001\. It is not recorded again\.$/, day);
  // Another amount, 4 days away, or money out: recorded as before.
  for (const [day, amount, dir] of [['2026-11-30', 18.66, 'in'], ['2026-12-04', 18.65, 'in'], ['2026-11-30', 18.65, 'out']]) {
    const r = await adminOtherAdd(as('two', { dir, amount, day, reason: 'Bank interest', bankRef: 'INTEREST' }));
    assert.match(r.no, /^M-\d{4}$/, `${day} ${amount} ${dir}`);
  }
  // A hand entry saved before a booking (an old one) is not confirmed after it: turned down instead.
  docs[`${S}/others/M-0099`] = { no: 'M-0099', dir: 'in', amount: 18.65, day: '2026-11-29', reason: 'Bank interest', bankRef: 'INT', status: 'to-check', recordedBy: 'Admin two', recordedByEmail: 'two@test.local' };
  assert.match(await err(adminOtherDecide(as('one', { no: 'M-0099', decision: 'confirmed' }))), /^M-0099: R18\.65 in on 2026-11-30 is already booked from the bank statement as M-0001\. It is not recorded again\. Turn M-0099 down instead\.$/);
  await adminOtherDecide(as('one', { no: 'M-0099', decision: 'rejected', note: 'Booked from the statement' }));
  assert.strictEqual(bookedAs('in', 18.65, '2026-11-30', [{ dir: 'in', amount: 18.65, day: '2026-11-30', line: KI, booking: 'in-x', status: 'confirmed', no: 'M-0001' }]).length > 0, true);
  assert.strictEqual(bookedAs('in', 18.65, '2026-11-30', [{ dir: 'in', amount: 18.65, day: '2026-11-30', status: 'confirmed', no: 'M-0002' }]), '', 'money recorded by hand is not a booking');

  // The other order: money recorded by hand first stops the booking (inCheck).
  world();
  await adminOtherAdd(as('two', { dir: 'in', amount: 18.65, day: '2026-11-29', reason: 'Bank interest', bankRef: 'INTEREST' }));
  await adminBookOutSuggest(as('boss', { rows: [INTEREST_ROW] }));
  const dry = await adminBookOut(as('boss', { dryRun: true }));
  assert.deepStrictEqual(dry.okRows, []);
  assert.match(JSON.stringify(dry.hand), /M-0001 \(R18\.65 in on 2026-11-29\) may be this money/);
});

/* ---------------- 2.125.1: interest over R100 that Claude suggested never stands in a person's way ---------------- */

const BIG_ROW = { kind: KIND, lineKey: KI, amount: 150.4, reason: 'bank interest for the month' };
const rowsNow = () => of('outBookings'), logged = (re) => of('log').filter((l) => re.test(l.action));
/** KI is R150.40 of interest. was: the suggestion already there for it (as an older version saved Claude's), changed by more. */
function bigWorld(was) {
  world();
  docs[`${S}/bankLines/${KI}`] = { ...line(KI), in: 150.4, bal: 1225.4 };
  const { row } = cleanIn(BIG_ROW, mo.cleanReason('bank interest', { robot: true }), mo.hash8), path = `${S}/outBookings/${row.id}`;
  if (was) docs[path] = { ...row, status: 'open', by: 'Claude', byEmail: 'boss@test.local', robot: true, at: new Date('2026-12-05T10:00:00Z'), ...was };
  return { id: row.id, path };
}

test('robotStop: Claude may suggest the bank\'s own interest wording, R100 or less', () => {
  assert.deepStrictEqual([robotStop(100, 'INTEREST RECEIVED'), robotStop(0.05, ' interest ')], ['', '']);
  assert.match(robotStop(100.01, 'INTEREST RECEIVED'), /^is R100\.01: interest over R100 is suggested by a person: on This statement, open this line and tap Money out$/);
  assert.match(robotStop(5, 'CASH DEPOSIT'), /^is not the bank's own interest wording/);
});

test('Claude over R100 is refused and nothing is saved; R100 exactly is saved, as before', async () => {
  bigWorld();
  const r = await adminBookOutSuggest(robot({ rows: [BIG_ROW] }));
  assert.deepStrictEqual([r.saved, r.skipped, r.refused.length], [[], [], 1]);
  assert.match(r.refused[0].why, /^bank line L000000 is R150\.40: interest over R100 is suggested by a person: on This statement, open this line and tap Money out\.$/);
  assert.deepStrictEqual([rowsNow(), of('log')], [[], []], 'nothing saved, nothing logged');
  docs[`${S}/bankLines/${KI}`].in = 100;
  const ok = await adminBookOutSuggest(robot({ rows: [{ ...BIG_ROW, amount: 100 }] }));
  assert.deepStrictEqual([ok.saved.length, ok.refused, rowsNow().map((b) => [b.amount, b.robot, b.status])], [1, [], [[100, true, 'open']]]);
});

test('a super admin takes over Claude\'s stuck suggestion: theirs, OK, and booked by a different full admin', async () => {
  const { id, path } = bigWorld({});
  const stuck = await adminBookOut(as('boss', { dryRun: true }));
  assert.deepStrictEqual([stuck.okRows, stuck.hand.map((r) => r.id)], [[], [id]]);
  assert.match(stuck.hand[0].why, /tap Money out$/, 'by hand, and what to do');
  assert.deepStrictEqual((await adminBookOutSuggest(robot({ rows: [BIG_ROW] }))).saved, [], 'Claude never takes it over');
  assert.match(await err(adminBookOutSuggest(as('one', { rows: [BIG_ROW] }))), /Only a super admin/);
  assert.strictEqual(docs[path].robot, true);

  const s = await adminBookOutSuggest(as('boss', { rows: [BIG_ROW] }));
  assert.deepStrictEqual([s.saved, s.skipped, s.refused], [[id], [], []], 'saved, not "Already suggested"');
  const b = docs[path];
  assert.deepStrictEqual([b.status, b.by, b.byEmail, b.reason, 'robot' in b, b.amount, b.items], ['open', 'Admin boss', 'boss@test.local', 'bank interest for the month', false, 150.4, [{ key: KI, part: 'in' }]]);
  assert.ok(new Date(b.at) > new Date('2026-12-05T10:00:00Z'), 'its own time');
  const took = logged(/taken over from Claude/);
  assert.strictEqual(took.length, 1);
  assert.match(took[0].details, new RegExp(`^${id}, R150\\.40: .*suggested by Admin boss`));
  assert.deepStrictEqual((await adminBookOutSuggest(as('boss', { rows: [BIG_ROW] }))).skipped, [{ id, status: 'open' }], 'once: a person\'s own is never written over');

  assert.deepStrictEqual((await adminBookOut(as('boss', { dryRun: true }))).okRows.map((r) => [r.id, r.amount, r.by]), [[id, 150.4, 'Admin boss']]);
  const ask = await adminBookOut(as('boss', { reason: 'Bank interest on the statement' }));
  assert.match(await err(adminFixDecide(as('boss', { no: ask.no, decision: 'confirmed' }))), /You asked for this yourself/);
  await adminFixDecide(as('one', { no: ask.no, decision: 'confirmed' }));
  assert.deepStrictEqual([docs[path].status, docs[`${S}/others/M-0001`].amount, docs[`${S}/others/M-0001`].line], ['done', 150.4, KI]);
});

test('who took it over never approves it, also when another super admin asked', async () => {
  bigWorld({ byEmail: 'two@test.local' });
  docs[`${S}/admins/sue@test.local`] = adm('sue', { super: true });
  await adminBookOutSuggest(as('boss', { rows: [BIG_ROW] }));
  const ask = await adminBookOut(as('sue', { reason: 'Bank interest on the statement' }));
  assert.match(await err(adminFixDecide(as('boss', { no: ask.no, decision: 'confirmed' }))), /You suggested in-/);
  assert.deepStrictEqual(of('others'), []);
});

test('a fix asked before the takeover still does exactly what was asked', async () => {
  const { id, path } = bigWorld({});
  docs[`${S}/bankLines/${KB}`] = { ...line(KB), desc: 'INTEREST', in: 12 };
  await adminBookOutSuggest(as('boss', { rows: [{ kind: KIND, lineKey: KB, amount: 12, reason: 'bank interest' }] }));
  const ask = await adminBookOut(as('boss', { reason: 'Bank interest on the statement' }));
  await new Promise((r) => { setTimeout(r, 5); }); // the takeover is later than the ask
  assert.deepStrictEqual((await adminBookOutSuggest(as('boss', { rows: [BIG_ROW] }))).saved, [id]);
  await adminFixDecide(as('one', { no: ask.no, decision: 'confirmed' }));
  assert.deepStrictEqual([of('others').map((o) => o.amount), docs[path].status], [[12], 'open'], 'the one taken over waits for its own ask');
});

test('every other suggestion already there is never written over: done, dropped, a person\'s, or Claude\'s that is OK', async () => {
  for (const [was, status] of [[{ status: 'done', other: 'M-0001' }, 'done'], [{ status: 'dropped', dropReason: 'not now' }, 'dropped'], [{ robot: undefined, by: 'Admin sue', byEmail: 'sue@test.local' }, 'open']]) {
    const { id, path } = bigWorld(was), before = structuredClone(docs[path]);
    const s = await adminBookOutSuggest(as('boss', { rows: [BIG_ROW] }));
    assert.deepStrictEqual([s.saved, s.skipped, docs[path], of('log')], [[], [{ id, status }], before, []], status);
  }
  // Claude's own that is OK (R18.65 of interest) may be in a fix that waits: it stays Claude's.
  world();
  const [id] = (await adminBookOutSuggest(robot({ rows: [INTEREST_ROW] }))).saved, before = structuredClone(docs[`${S}/outBookings/${id}`]);
  assert.deepStrictEqual((await adminBookOutSuggest(as('boss', { rows: [INTEREST_ROW] }))).skipped, [{ id, status: 'open' }]);
  assert.deepStrictEqual([docs[`${S}/outBookings/${id}`], before.robot], [before, true]);
});

test('This statement still has "Money out" on the line for a super admin while Claude\'s stuck suggestion is there', async () => {
  const b = kase.bank([['2026-11-30', 'INTEREST RECEIVED', 150.4]]), key = b.lines[0].key;
  docs = kase.store(kase.kase(b));
  const { row } = cleanIn({ ...BIG_ROW, lineKey: key }, mo.cleanReason('bank interest', { robot: true }), mo.hash8);
  docs[`${S}/outBookings/${row.id}`] = { ...row, status: 'open', by: 'Claude', byEmail: 'super@test.local', robot: true, at: new Date('2026-12-05T10:00:00Z') };
  const { gap } = await adminBankGap(kase.as('super', { id: kase.ST }));
  const x = gap.groups.find((g) => g.id === 'unknown').rows.find((r) => r.keys[0] === key);
  assert.match(rowFixButtons('unknown', x, 0, { super: true }).join(''), /data-bgbookin="unknown:0"[^>]*>Money out</);
  assert.doesNotMatch(rowFixButtons('unknown', x, 0, { super: false }).join(''), /data-bgbookin/);
});
