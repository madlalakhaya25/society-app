// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The bank: a restored payment or a pair that is two real payments is never undone as a copy; one bank line is not two payments; a
// refund of credit is known in Money out; an unlinked deposit is free again when its payment is rejected or undone. With the small
// in-memory store (memdb.mjs). All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as mo from '../../supabase/functions/api/lib/moneyout.js';
import { moneyChecks } from '../../supabase/functions/api/lib/nightcheck.js';
import { copyBlock, copyRows } from '../../supabase/functions/api/lib/robotread.js';
import { adminRobotSuggestUndo } from '../../supabase/functions/api/lib/adminrobot.js';
import { adminDoubles, adminUndoRobotCopies } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminBookOut, adminBookOutSuggest } from '../../supabase/functions/api/lib/adminmoneyout.js';
import { adminReopenPayment } from '../../supabase/functions/api/lib/adminsuper.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import { keyHash } from '../../supabase/functions/api/lib/robot.js';
import { adminDecidePayment, adminDepositAssign, adminDeposits, adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';

const S = 'societies/demo', t = (s) => new Date(s), DAY = '2026-12-03';
let docs;
const as = (data, who = 'one') => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
const member = (bp) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', joinedAt: t('2026-10-01'), credit: 0, creditLog: [], calls: {}, regFee: { status: 'paid' } });
const pay = (no) => docs[`${S}/payments/${no}`], dep = (id) => docs[`${S}/deposits/${id}`];
const logs = () => JSON.stringify(Object.entries(docs).filter(([k]) => k.includes('/log/')));

test.beforeEach(() => {
  docs = { [S]: { levy: 75, regFee: 65, coverFrom: '2026-11-01' }, [`${S}/stats/roster`]: { list: [] },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two') };
  for (const bp of ['BP-0001', 'BP-0002', 'BP-0003']) docs[`${S}/members/${bp}`] = member(bp);
  env.db = memDb(docs); env.secret = async () => 'made-up'; env.files = { upload: async () => {} };
});

/* ---------- BANK-1: never undone as a copy again ---------- */

const LINE = { date: DAY, amount: 75, bal: 500 };
/** P-0101 and P-0102, both confirmed; Claude once said P-0102 copies P-0101. */
function twoPays(more = {}) {
  const p = (no, x = {}) => ({ no, bp: 'BP-0001', member: 'Made Up1', amount: 75, items: ['ADV1'], paidOn: DAY, status: 'confirmed', receivedAt: t('2026-12-03T09:00:00Z'), applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } }, ...x });
  docs[`${S}/members/BP-0001`].credit = 150;
  docs[`${S}/payments/P-0101`] = p('P-0101');
  docs[`${S}/payments/P-0102`] = p('P-0102', { robotUndo: { copyOf: 'P-0101', line: LINE, reason: 'same bank line as P-0101', by: 'Claude', at: t('2026-12-04') }, ...more });
  for (const no of ['P-0101', 'P-0102']) docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount: 75, cents: true, ref: no, day: DAY };
}

test('a restored payment is off the list of copies, and cannot be undone or suggested as one', async () => {
  twoPays({ restored: { by: 'Admin one', approvedBy: 'Admin two', at: t('2026-12-05') } });
  assert.deepStrictEqual((await adminDoubles(as({}))).copies, []);
  const r = await adminUndoRobotCopies(as({ nos: ['P-0102'] }, 'two'));
  assert.match(r.results[0].error, /P-0102 was restored by two admins as real money, so it is not a copy/);
  assert.strictEqual(pay('P-0102').status, 'confirmed');
  await assert.rejects(adminRobotSuggestUndo(as({ no: 'P-0102', copyOf: 'P-0101', line: LINE, reason: 'same bank line' })), /restored by two admins/);
});

test('a pair decided "Both are real" is off the list of copies, and cannot be undone or suggested as one', async () => {
  twoPays();
  assert.strictEqual((await adminDoubles(as({}))).copies.length, 1, 'not decided yet: still shown');
  docs[`${S}/doubleChecks/P-0101+P-0102`] = { key: 'P-0101+P-0102', pair: ['P-0101', 'P-0102'], decision: 'both-real', by: 'Admin two', at: t('2026-12-05') };
  assert.deepStrictEqual((await adminDoubles(as({}))).copies, []);
  const r = await adminUndoRobotCopies(as({ nos: ['P-0102'] }, 'two'));
  assert.match(r.results[0].error, /An admin decided that P-0102 and P-0101 are both real/);
  assert.strictEqual(pay('P-0102').status, 'confirmed');
  await assert.rejects(adminRobotSuggestUndo(as({ no: 'P-0102', copyOf: 'P-0101', line: LINE, reason: 'same bank line' })), /both real/);
  // Decided as an undo, or only a note: the suggestion stands.
  docs[`${S}/doubleChecks/P-0101+P-0102`] = { key: 'P-0101+P-0102', pair: ['P-0101', 'P-0102'], robotNote: { text: 'x' } };
  assert.strictEqual((await adminUndoRobotCopies(as({ nos: ['P-0102'] }))).results[0].accepted, true); // 2.89.0: one accepts, another undoes
  assert.strictEqual((await adminUndoRobotCopies(as({ nos: ['P-0102'] }, 'two'))).results[0].ok, true);
  assert.strictEqual(pay('P-0102').status, 'undone');
});

test('copyBlock and copyRows with a pair kept as two real payments', () => {
  const s = { copyOf: 'P-0101', line: LINE }, p = { no: 'P-0102', bp: 'BP-0001', amount: 75, status: 'confirmed', robotUndo: s }, o = { ...p, no: 'P-0101', robotUndo: null };
  assert.strictEqual(copyBlock(p, o, s), '');
  assert.match(copyBlock(p, o, s, true), /both real/);
  assert.strictEqual(copyRows([p, o]).length, 1);
  assert.strictEqual(copyRows([p, o], new Set(['P-0101+P-0102'])).length, 0);
});

/* ---------- BANK-7: an unlinked deposit whose payment was rejected or undone ---------- */

// 2.92.8: "Add a deposit" is gone; a deposit typed by hand before it (made up) is written as it was saved.
let handNo = 0;
const add = async (more = {}, who = 'one') => { const id = `hand${++handNo}`; docs[`${S}/deposits/${id}`] = { id, date: DAY, amount: 75, desc: 'ATM CASH DEPOSIT X', status: 'open', addedBy: `Admin ${who}`, at: t('2026-12-04'), ...more }; return { id }; };
const link = (id, bp, more = {}, who = 'one') => adminDepositAssign(as({ id, bp, ...more }, who));
const reject = (no, note = 'wrong member') => adminDecidePayment(as({ no, decision: 'rejected', note }, 'two'));

test('a deposit linked to the wrong member is free again when its payment is rejected, and one line is still one payment', async () => {
  const { id } = await add();
  const a = await link(id, 'BP-0001');
  assert.strictEqual((await adminDeposits(as({}))).open.length, 0);
  await assert.rejects(link(id, 'BP-0002'), new RegExp(`already been dealt with \\(recorded as ${a.payNo}\\)`));
  await reject(a.payNo);
  const l = await adminDeposits(as({}));
  assert.deepStrictEqual([l.open.length, l.total, l.done, l.open[0].was, l.open[0].status], [1, 75, 0, a.payNo, 'open']);
  const b = await link(id, 'BP-0002');
  assert.notStrictEqual(b.payNo, a.payNo);
  assert.deepStrictEqual([dep(id).payNo, dep(id).bp, dep(id).before], [b.payNo, 'BP-0002', [a.payNo]]);
  assert.strictEqual((await adminDeposits(as({}))).open.length, 0);
  // The first payment cannot come back while the line is on the second one.
  await assert.rejects(adminReopenPayment(as({ no: a.payNo, reason: 'it was right' })), new RegExp(`bank line of ${a.payNo} is on ${b.payNo} now`));
  await reject(b.payNo);
  await adminReopenPayment(as({ no: a.payNo, reason: 'it was right' }));
  assert.strictEqual(pay(a.payNo).status, 'to-check');
  assert.strictEqual(dep(id).payNo, a.payNo);
  assert.strictEqual((await adminDeposits(as({}))).open.length, 0);
});

test('a deposit whose payment was undone is free again, but not when it was the same money as another payment', async () => {
  const { id } = await add();
  const { payNo } = await link(id, 'BP-0001');
  Object.assign(pay(payNo), { status: 'undone', undonePair: 'P-0900', undoneReason: 'same slip' });
  assert.strictEqual((await adminDeposits(as({}))).open.length, 0);
  await assert.rejects(link(id, 'BP-0002'), /already been dealt with/);
  Object.assign(pay(payNo), { undonePair: null, undoneReason: 'Same money as hand credit 2026-11-20 R75 (bank line repair undo-0a)' });
  assert.strictEqual((await adminDeposits(as({}))).open.length, 0, 'the money is the credit added by hand');
  Object.assign(pay(payNo), { undoneReason: 'wrong member' });
  assert.strictEqual((await adminDeposits(as({}))).open.length, 1);
  await adminDepositAssign(as({ id, ignore: true, reason: 'Not a member payment' }));
  assert.strictEqual(dep(id).status, 'set aside');
  assert.strictEqual((await adminDeposits(as({}))).open.length, 0);
});

/* ---------- PAYIN-7: save it anyway ---------- */

test('linking a deposit that may be a double can be saved anyway, and is held for the Doubles page', async () => {
  docs[`${S}/payments/P-0100`] = { no: 'P-0100', bp: 'BP-0001', member: 'Made Up1', amount: 75, items: ['ADV1'], paidOn: DAY, status: 'confirmed', receivedAt: t('2026-12-03T09:00:00Z'), applied: { paid: [], credit: 75 } };
  const { id } = await add();
  await assert.rejects(link(id, 'BP-0001'), /Possible duplicate: /);
  const r = await link(id, 'BP-0001', { allowDup: true });
  assert.match(pay(r.payNo).checks, /Saved anyway by Admin one after the warning/);
});

/* ---------- BANK-2: the same date and amount ---------- */

const record = (bp, more = {}, who = 'one') => adminRecordFromStatement(as({ bp, amount: 75, date: DAY, line: `03/12/2026 PayShap ${bp} 75.00 ${more.bal || 900}.00`, amounts: [75, more.bal || 900], ...more }, who));
const WHY = 'The bank shows it twice, at 09:10 and 14:30';

test('a line added by hand is not recorded again from the statement without a reason', async () => {
  await add();
  await assert.rejects(record('BP-0002'), (e) => /^Same date and amount: R75 on 2026-12-03 is already here as a bank deposit not linked to a member yet \("ATM CASH DEPOSIT X"\)\. If it is the same bank line, stop and link that deposit\./.test(e.message));
  await assert.rejects(record('BP-0002', { secondWhy: 'short' }), /at least 10 letters/);
  assert.ok(!Object.keys(docs).some((k) => k.startsWith(`${S}/payments/`)));
  const r = await record('BP-0002', { secondWhy: WHY });
  assert.match(pay(r.payNo).checks, /Second bank line of the same date and amount, says Admin one: The bank shows it twice/);
  assert.match(logs(), /The bank shows it twice/);
});

test('many members on the same day are still recorded from the statement, one line each', async () => {
  await record('BP-0001', { bal: 900 }); await record('BP-0002', { bal: 975 }); await record('BP-0003', { bal: 1050 });
  assert.strictEqual(Object.keys(docs).filter((k) => k.startsWith(`${S}/payments/`)).length, 3);
});

test('a line already recorded from the statement is not linked again from a deposit typed by hand, without a reason', async () => {
  const r = await record('BP-0002');
  // Asked when it was added: linking it does not ask again, and the admin who checks sees why.
  const recorded = Object.keys(docs).filter((k) => k.startsWith(`${S}/deposits/line`)).map((k) => k.split('/').pop());
  assert.strictEqual(recorded.length, 1);
  const { id } = await add({ second: { why: WHY, of: recorded, by: 'Admin one', byEmail: 'one@test.local', at: t('2026-12-04') } });
  const a = await link(id, 'BP-0001');
  assert.match(pay(a.payNo).checks, /Second bank line of the same date and amount, says Admin one: /);
  assert.ok(r.payNo);
  // A deposit from before (no reason kept) is asked when it is linked.
  docs[`${S}/deposits/old1`] = { id: 'old1', date: DAY, desc: 'CASH', amount: 75, status: 'open' };
  await assert.rejects(link('old1', 'BP-0003'), /Same date and amount: /);
  assert.ok((await link('old1', 'BP-0003', { secondWhy: WHY })).payNo);
  assert.strictEqual(dep('old1').second.why, WHY);
});

test('saved statement lines count too when a deposit typed by hand is linked, but not one whose payment was rejected', async () => {
  docs[`${S}/payments/P-0100`] = { no: 'P-0100', bp: 'BP-0003', amount: 75, status: 'confirmed' };
  docs[`${S}/statementLines/L0123456789abcdef`] = { key: 'L0123456789abcdef', d: DAY, amount: 75, desc: 'X', payNos: ['P-0100'], bp: 'BP-0003' };
  const { id } = await add();
  await assert.rejects(link(id, 'BP-0001'), /already here as P-0100 for BP-0003/);
  assert.ok((await link((await add({ amount: 80 })).id, 'BP-0001')).payNo);
  docs[`${S}/payments/P-0100`].status = 'rejected';
  assert.ok((await link(id, 'BP-0001', { allowDup: true })).payNo);
});

test('Claude cannot say it is a second line', async () => {
  await add();
  const KEY = 'unit-test-robot-key-bankfixes-0123456789-made-up';
  env.robotKeyHash = await keyHash(KEY);
  const res = await handle(new Request('https://x.test/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY },
    body: JSON.stringify({ fn: 'adminRecordFromStatement', data: { sid: 'demo', bp: 'BP-0002', amount: 75, date: DAY, line: '03/12/2026 PayShap BP-0002 75.00 900.00', amounts: [75, 900], secondWhy: WHY } }) }));
  const text = await res.text();
  assert.match(text, /Same date and amount/);
  assert.doesNotMatch(text, /ATM CASH/, 'the words on the bank line are not sent to Claude');
});

/* ---------- BANK-3: credit given back, in Money out ---------- */

const REF = { id: 'ref-BP-0002-1', dir: 'out', kind: 'refund', amount: 150, day: '2026-12-10', ref: 'BP-0002', bp: 'BP-0002' };
const OUT = mo.cleanLine({ d: '2026-12-10', in: 0, out: 150, fee: 0, bal: 850, desc: 'made up' }).line;

test('a refund in the ledger is known in Money out, and is never booked again as a cost', async () => {
  const others = mo.refundsOf([REF, { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, day: '2026-12-10' }]);
  assert.strictEqual(others.length, 1);
  assert.deepStrictEqual((({ open, other }) => [open.length, other])(mo.outState([OUT], { others })), [0, 1]);
  assert.strictEqual(mo.outState([OUT], { others: mo.refundsOf([{ ...REF, day: '2026-12-01' }]) }).open.length, 1, 'more than 3 days away');
  // Two lines that only add up to it are not it: a refund is one bank payment.
  const half = [100, 50].map((out, i) => mo.cleanLine({ d: '2026-12-10', in: 0, out, fee: 0, bal: 700 + i, desc: 'made up' }).line);
  assert.strictEqual(mo.outState(half, { others }).open.length, 2);
  const { row } = mo.cleanRow({ kind: 'cost', lineKey: OUT.key, amount: 150, reason: 'Society cost: printing' });
  const c = mo.rowCheck(row, { lines: new Map([[OUT.key, OUT]]), others });
  assert.deepStrictEqual([c.state, c.why], ['hand', 'R150 credit given back to BP-0002 on 2026-12-10 is in the ledger already: it may be this money. Check by hand']);
  // On the server: the check on Fix the money.
  docs[`${S}/ledger/${REF.id}`] = REF; docs[`${S}/bankOut/${OUT.key}`] = OUT;
  await adminBookOutSuggest(as({ rows: [{ kind: 'cost', lineKey: OUT.key, amount: 150, reason: 'Society cost: printing' }] }, 'one'));
  const dry = await adminBookOut(as({ dryRun: true }));
  assert.deepStrictEqual([dry.okRows.length, dry.hand.length, dry.counts.open], [0, 1, 0]);
  assert.match(dry.hand[0].why, /credit given back to BP-0002/);
});

test('the nightly statement check does not list the refund\'s bank line as not in the ledger', () => {
  const data = { society: { levy: 75, regFee: 65 }, members: [], requests: [], calls: [], others: [], deposits: [], statementLines: [], outBookings: [], boosts: [], payments: [],
    ledger: [REF], bankOut: [OUT], statements: [{ from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: 700 }] };
  const words = (d) => JSON.stringify(moneyChecks(d, { now: Date.parse('2026-12-21') }).checks.find((c) => c.id === 'statement'));
  assert.match(words(data), /1 other money already recorded, 0 not in the ledger yet/);
  assert.match(words({ ...data, ledger: [] }), /1 money-out bank line \(R150\) not in the ledger yet/);
});
