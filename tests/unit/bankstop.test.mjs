// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Confirm asks for the bank line" (claim.js bankStop, confirmline.js, the admin site's lineask.js). When a saved statement covers a
// payment's paid date and the 3 days after it, every way of confirming needs its bank line or a typed reason. Every name, number and amount
// is invented (cases/build.mjs).
import test from 'node:test';
import assert from 'node:assert';
import { yr } from './year.mjs';
import { as, bank, call, CASH, eft, fromStore, gapOf, hasLine, kase, member, pay, S, store, tie } from './cases/build.mjs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import '../../supabase/functions/api/lib/app.js';
import { adminDecidePayment, adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';
import { adminPayHistory } from '../../supabase/functions/api/lib/adminhistory.js';
import { adminTieAsk, adminTiePutBack } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminRestorePayment } from '../../supabase/functions/api/lib/adminrestore.js';
import { adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminTopUp } from '../../supabase/functions/api/lib/admintopup.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { tiesToLook } from '../../supabase/functions/api/lib/tielook.js';
import { asksLine, lineAskHtml, seenPlan } from '../../web/admin/lineask.js';

const TEXT = `The statement to Mon, 30 Nov${yr(2026)} covers this date, but this payment has no bank line. Choose its line, or say why there is none.`;
const WHY = 'The bank says it is on the way';
const confirm = (who, no, more = {}) => adminDecidePayment(as(who, { no, decision: 'confirmed', ...more }));
const M = 'BP-9001';
/** One member's payment of R75 paid 10 Nov, waiting, with these bank lines. */
const world = (rows = [['2026-11-10', eft(M), 75]], p = {}, more = {}) => kase({ members: [member(M), member('BP-9002')], calls: [call(9001, '2026-11-08')], payments: [pay(9001, M, 75, '2026-11-10', { status: 'to-check', ...p }), ...(more.payments || [])], ties: more.ties, deposits: more.deposits, ...bank(rows) });
const P = (docs, no = 'P-9001') => docs[`${S}/payments/${no}`];
const lastLog = (docs, action) => Object.entries(docs).filter(([k, d]) => k.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d.details).pop() || '';

test('covered: a saved statement from the paid date or before to at least 3 days after it', () => {
  const st = [{ from: '2026-11-01', to: '2026-11-30' }], p = (d, more) => ({ paidOn: d, ...more });
  assert.deepStrictEqual(['2026-10-31', '2026-11-01', '2026-11-27', '2026-11-28', '2026-12-01', ''].map((d) => rules.coveredTo(p(d), st)), ['', '2026-11-30', '2026-11-30', '', '', '']);
  assert.strictEqual(rules.coveredTo(p('2026-11-10'), [...st, { from: '2026-11-05', to: '2026-12-15' }, { from: '2026-11-09', to: '2026-11-12' }]), '2026-12-15', 'the one that goes furthest');
  assert.strictEqual(rules.coveredTo(p('2026-11-10', { method: 'Cash to an admin' }), st), '', 'cash handed to an admin reaches the bank later, with other cash');
  assert.deepStrictEqual([rules.coveredTo(null, st), rules.coveredTo(p('2026-11-10'))], ['', '']);
});

test('bankStop: nothing to say when it is not covered or has a line, else the sentence; the reason needs 10 letters', () => {
  const p = { no: 'P-9001' };
  assert.strictEqual(rules.bankStop(p, { covered: '2026-11-30', tiedKeys: [] }), TEXT);
  assert.deepStrictEqual([rules.bankStop(p, {}), rules.bankStop(p, { covered: '2026-11-30', tiedKeys: ['L1'] }), rules.bankStop(p)], ['', '', '']);
  assert.match(rules.noLineStop('too short'), /at least 10 letters/);
  assert.match(rules.noLineStop('   short     '), /at least 10 letters/);
  assert.strictEqual(rules.noLineStop('long enough'), '');
  assert.ok(asksLine(TEXT) && asksLine(`Error: ${TEXT}`) && !asksLine('The bank line shows R80, but this payment is R75.'));
});

test('an older page that sends neither gets the sentence, and nothing is saved; no statement: confirmed as before', async () => {
  const k = world(), docs = store(k), was = structuredClone(docs);
  await assert.rejects(confirm('one', 'P-9001'), { message: TEXT });
  assert.deepStrictEqual(docs, was);
  delete docs[`${S}/stats/statements`];
  await confirm('one', 'P-9001');
  assert.deepStrictEqual([P(docs).status, P(docs).noLine], ['confirmed', undefined]);
});

test('only a statement whose lines were kept counts, also when its dates were saved again', async () => {
  const dates = (docs) => { docs[`${S}/stats/statements`].list[0].lines = undefined; };
  let docs = store(world()); dates(docs);
  await assert.rejects(confirm('one', 'P-9001'), /has no bank line/, 'its own record has the lines');
  docs = store(world()); dates(docs); delete docs[`${S}/bankStatements/2026-11-01_2026-11-30`];
  await confirm('one', 'P-9001');
  assert.strictEqual(P(docs).status, 'confirmed', 'there is no line to choose from');
});

test('a chosen line is tied in the same save: who, how, and the log; Put back works, and the app does not offer it again', async () => {
  const k = world(), docs = store(k), key = k.lines[0].key;
  await confirm('one', 'P-9001', { lineKey: key });
  const t = docs[`${S}/statementLines/${key}`];
  assert.deepStrictEqual([t.payNos, t.bp, t.how, t.by, t.amount, t.alone, t.facts.ev], [['P-9001'], M, 'confirm', 'Admin one', 75, undefined, 'bp']);
  assert.match(lastLog(docs, 'Payment confirmed'), new RegExp(`bank line of 2026-11-10 \\(${key.slice(0, 7)}\\) chosen`));
  assert.deepStrictEqual(gapOf(fromStore(docs, k)).groups, {}, 'nothing apart');
  await adminTiePutBack(as('two', { key }));
  assert.strictEqual(hasLine(docs, 'P-9001'), false);
  docs[`${S}/payments/P-9001`].status = 'to-check'; // as after an undo and a re-open
  await assert.rejects(confirm('two', 'P-9001', { lineKey: key }), /was put back from P-9001 before/);
  assert.deepStrictEqual((await adminPayHistory(as('two', { no: 'P-9001' }))).bank.lines, []);
});

test('recorded from its bank line: no extra question, with or without the line sent', async () => {
  for (const send of [false, true]) {
    const k = world(undefined, { no: 'P-8000', status: 'rejected' }), docs = store(k), l = k.lines[0];
    delete docs[`${S}/payments/P-8000`];
    const { payNo } = await adminRecordFromStatement(as('one', { bp: M, amount: 75, date: l.d, line: `${l.d} ${l.desc}`, amounts: [l.in, l.bal], key: l.key }));
    assert.strictEqual((await adminPayHistory(as('two', { no: payNo }))).bank, null, 'the card asks nothing');
    await confirm('two', payNo, send ? { lineKey: l.key } : {});
    assert.deepStrictEqual([P(docs, payNo).status, docs[`${S}/statementLines/${l.key}`]], ['confirmed', undefined], 'its deposit is its line');
  }
});

test('lines that cannot be chosen: each says why, and nothing is saved', async () => {
  const other = pay(9002, 'BP-9002', 75, '2026-11-10');
  const cases = [
    ['another member', world([['2026-11-10', eft('BP-9002'), 75]]), /names BP-9002, another member/],
    ['two members', world([['2026-11-10', `${eft(M)} BP9002`, 75]]), /names BP-9002, another member/],
    ['less money', world([['2026-11-10', eft(M), 70]]), /less than P-9001/],
    ['more than R5 over', world([['2026-11-10', eft(M), 85]]), /at most R5 apart/],
    ['too far away', world([['2026-11-20', eft(M), 75]]), /more than 7 days/],
    ['parked', world(), /parked/, (docs, key) => { docs[`${S}/bankLines/${key}`].park = { note: 'x' }; }],
    ['tied', world(), /already tied to P-9002/, (docs, key, k) => { docs[`${S}/payments/P-9002`] = other; docs[`${S}/statementLines/${key}`] = tie(k.lines[0], ['P-9002']); }],
    ['recorded', world(), /was recorded as P-9002/, (docs, key) => { docs[`${S}/payments/P-9002`] = other; docs[`${S}/deposits/x1`] = { id: 'x1', status: 'assigned', payNo: 'P-9002', lineKey: key, amount: 75, date: '2026-11-10' }; }],
    ['money added by hand', world(), /tied to money paid ahead/, (docs, key) => { docs[`${S}/bankLines/${key}`].handTie = { entry: 'credit-BP-9001-1' }; }],
    ['moved off', world(), /moved off/, (docs, key) => { docs[`${S}/bankLines/${key}`].movedOff = { payNo: 'P-9002', at: new Date() }; }],
  ];
  for (const [name, k, says, change] of cases) {
    const docs = store(k), key = k.lines[0].key; if (change) change(docs, key, k);
    const was = structuredClone(docs);
    await assert.rejects(confirm('one', 'P-9001', { lineKey: key }), says, name);
    assert.deepStrictEqual(docs, was, name);
    assert.deepStrictEqual((await adminPayHistory(as('one', { no: 'P-9001' }))).bank.lines, [], `${name}: not offered`);
    await confirm('one', 'P-9001', { noLineWhy: WHY });
    assert.strictEqual(P(docs).noLine.why, WHY, `${name}: the reason is the way on`);
  }
  store(world());
  for (const bad of ['x', 'L0000000000000000']) await assert.rejects(confirm('one', 'P-9001', { lineKey: bad }), /Unknown bank line|not saved/);
});

test('a line or a payment in a tie that waits for a second admin is not chosen here too', async () => {
  const k = world([['2026-11-10', eft(M), 75]], {}, { payments: [pay(9003, M, 75, '2026-11-11')] }), docs = store(k), key = k.lines[0].key;
  await adminTieAsk(as('one', { ties: [{ keys: [key], payNos: ['P-9003'] }], reason: 'invented' }));
  docs[`${S}/payments/P-9003`].doubles = [];
  await assert.rejects(confirm('two', 'P-9001', { lineKey: key }), /already asked by Admin one|may be the same money/);
});

test('R5 more: the cash deposit fee on cash; on a transfer the amount is asked about first', async () => {
  let k = world([['2026-11-10', CASH, 80]], { method: 'Cash deposit' }), docs = store(k);
  await confirm('one', 'P-9001', { lineKey: k.lines[0].key });
  assert.strictEqual(hasLine(docs, 'P-9001'), true);
  k = world([['2026-11-10', eft(M), 80]]); docs = store(k);
  await assert.rejects(confirm('one', 'P-9001', { lineKey: k.lines[0].key }), /The bank line shows R80, but this payment is R75\. Correct the amount/);
  await confirm('one', 'P-9001', { lineKey: k.lines[0].key, amountWhy: 'the slip says R75, checked' });
  assert.strictEqual(P(docs).status, 'confirmed');
});

test('the two-admin rules are the same: who recorded it still cannot confirm it, with a line or without; a double still waits', async () => {
  const k = world(undefined, { recordedBy: 'one@test.local' }), docs = store(k);
  for (const more of [{ lineKey: k.lines[0].key }, { noLineWhy: WHY }]) await assert.rejects(confirm('one', 'P-9001', more), /different admin/);
  assert.strictEqual(hasLine(docs, 'P-9001'), false);
  await confirm('two', 'P-9001', { lineKey: k.lines[0].key });
  assert.strictEqual(P(docs).status, 'confirmed');
});

test('a super admin who confirms alone still gives the line, and the tie says it was one person', async () => {
  const k = world(undefined, { recordedBy: 'super@test.local' }), docs = store(k, { superAlone: { on: true } });
  Object.entries(docs).forEach(([key, d]) => { if (key.startsWith(`${S}/admins/super`)) d.notMember = true; }); // the app must know which member an admin is, or that they are none
  await assert.rejects(confirm('super', 'P-9001'), /has no bank line/);
  await confirm('super', 'P-9001', { lineKey: k.lines[0].key });
  assert.deepStrictEqual([docs[`${S}/statementLines/${k.lines[0].key}`].alone, !!P(docs).alone], [true, true]);
});

test('the lines offered: free, of its amount, within 3 days, best first; the line of another member is never offered', async () => {
  const k = world([['2026-11-09', 'PAYMENT RECEIVED INVENTED', 75], ['2026-11-10', eft('BP-9002'), 75], ['2026-11-11', eft(M), 75], ['2026-11-12', CASH, 80], ['2026-11-14', eft(M), 75], ['2026-11-10', eft(M), 150]]);
  store(k);
  const { bank: b } = await adminPayHistory(as('one', { no: 'P-9001' }));
  assert.deepStrictEqual([b.stop, b.to], [TEXT, '2026-11-30']);
  assert.deepStrictEqual(b.lines.map((l) => [l.d, l.amount, l.says]), [['2026-11-11', 75, 'names this member'], ['2026-11-09', 75, 'names nobody'], ['2026-11-12', 80, 'names nobody, R5 more (the cash deposit fee)']]);
  const html = lineAskHtml({ no: 'P-9001', amount: 75, paidOn: '2026-11-10' }, b);
  assert.strictEqual(html.split('This is its bank line</button>').length - 1, 3);
  assert.match(html, /No bank line: say why/);
  assert.match(lineAskHtml({ no: 'P-9001', amount: 75, paidOn: '2026-11-10' }, { stop: TEXT, lines: [] }), /No free line of R75 within 3 days/);
});

test('"Confirm the N on the statement": the line the statement check found goes with each payment; the rest wait on their card', async () => {
  const k = kase({ members: [member(M), member('BP-9002'), member('BP-9003')], calls: [call(9001, '2026-11-08')],
    payments: [pay(9001, M, 75, '2026-11-10', { status: 'to-check' }), pay(9002, 'BP-9002', 75, '2026-11-10', { status: 'to-check' }), pay(9003, 'BP-9003', 75, '2026-11-29', { status: 'to-check' })],
    ...bank([['2026-11-10', eft(M), 75], ['2026-11-11', 'PAYMENT RECEIVED INVENTED', 75]]) });
  const docs = store(k), nos = k.payments.map((p) => p.no);
  const { lines } = await adminPayHistory(as('one', { nos, lines: true }));
  assert.deepStrictEqual(lines, { 'P-9001': { stop: TEXT, key: k.lines[0].key }, 'P-9002': { stop: TEXT } }, 'P-9003 is not covered yet: nothing is asked');
  const plan = seenPlan(k.payments, lines);
  assert.deepStrictEqual([plan.go.map((g) => [g.x.no, g.more]), plan.left.map((x) => x.no)], [[['P-9001', { lineKey: k.lines[0].key }], ['P-9003', {}]], ['P-9002']]);
  assert.strictEqual(plan.words, '1 is tied to the bank line the statement check found. P-9002: open it and choose its bank line, or say why there is none.');
  for (const g of plan.go) await confirm('one', g.x.no, g.more);
  assert.deepStrictEqual(nos.map((n) => P(docs, n).status), ['confirmed', 'to-check', 'confirmed']);
  await assert.rejects(adminPayHistory({ auth: { token: { robot: true, email: 'robot:claude' } }, data: { sid: 'demo', nos, lines: true } }), { code: 'permission-denied' });
});

test('a top-up from a slip needs a reason; Approvals says where to give it; one from the bank line asks nothing', async () => {
  const slip = { file: 'x.jpg', proofRead: { amounts: [150], dates: ['2026-11-10'] }, decidedAt: new Date('2026-11-10T12:00:00Z') };
  const k = world([['2026-11-01', 'OTHER', 10]], { status: 'confirmed', ...slip }), docs = store(k);
  const t = await adminTopUp(as('one', { no: 'P-9001', total: 150, why: 'The slip shows R150' }));
  await adminApprovalOpen(as('two', { key: `tuw:${t.payNo}` }));
  const r = await adminApprovalsDecide(as('two', { step: 'confirm', keys: [`tuw:${t.payNo}`] }));
  assert.match(r.results[0].error, new RegExp(`has no bank line.* Do that in To do, on ${t.payNo}\\.`));
  await assert.rejects(confirm('two', t.payNo, { lineKey: k.lines[0].key }), /is a top-up: its bank line is the one of P-9001/);
  await confirm('two', t.payNo, { noLineWhy: WHY });
  assert.deepStrictEqual([P(docs, t.payNo).status, P(docs, t.payNo).noLine.by], ['confirmed', 'Admin two']);
  // From the bank line of its first payment.
  const k2 = world([['2026-11-10', eft(M), 90]], { status: 'confirmed' }); k2.ties = [tie(k2.lines[0], ['P-9001'])];
  const docs2 = store(k2), t2 = await adminTopUp(as('one', { no: 'P-9001', total: 90, why: 'The bank line shows R90' }));
  await confirm('two', t2.payNo);
  assert.strictEqual(P(docs2, t2.payNo).status, 'confirmed');
});

test('a restore shown by the slip alone says why there is no bank line, checked again when it is approved', async () => {
  const at = new Date('2026-11-10T08:00:00Z'), slip = { proofRead: { amounts: [150] }, receivedAt: at };
  const made = (rows, ties) => { const k = world(rows, { status: 'confirmed', ...slip }, { payments: [pay(9002, M, 75, '2026-11-10', { status: 'undone', undonePair: 'P-9001', undoneReason: 'Same money as P-9001', ...slip, applied: { paid: [], credit: 75, parts: { ahead: 75 } } })] }); if (ties) k.ties = [tie(k.lines[0], ['P-9001'])]; return [k, store(k)]; };
  let [, docs] = made([['2026-11-01', 'OTHER', 10]]);
  const ask = (more) => adminRestorePayment(as('super', { no: 'P-9002', reason: 'both are real', ...more }));
  assert.match((await ask({ dryRun: true })).dry.noLine, /has no bank line\. .* tie it to P-9001 in Bank and app first/);
  await assert.rejects(ask(), /has no bank line/);
  await assert.rejects(ask({ noLineWhy: 'short' }), /at least 10 letters/);
  const f = await ask({ noLineWhy: WHY });
  assert.match(docs[`${S}/fixes/${f.no}`].summary, /no bank line: The bank says/, 'the second admin sees it');
  await adminFixDecide(as('two', { no: f.no, decision: 'confirmed' }));
  assert.deepStrictEqual([P(docs, 'P-9002').status, P(docs, 'P-9002').noLine.why], ['confirmed', WHY]);
  // Asked before the statement was saved: the approval says it, and nothing changes.
  [, docs] = made([['2026-11-01', 'OTHER', 10]]);
  const st = docs[`${S}/stats/statements`]; delete docs[`${S}/stats/statements`];
  const g = await ask(); docs[`${S}/stats/statements`] = st;
  await assert.rejects(adminFixDecide(as('two', { no: g.no, decision: 'confirmed' })), /has no bank line/);
  assert.strictEqual(P(docs, 'P-9002').status, 'undone');
  // Its pair's bank line holds both: nothing is asked.
  [, docs] = made([['2026-11-10', eft(M), 150]], true);
  const h = await ask();
  await adminFixDecide(as('two', { no: h.no, decision: 'confirmed' }));
  assert.deepStrictEqual([P(docs, 'P-9002').status, P(docs, 'P-9002').noLine], ['confirmed', undefined]);
});

test('"Ties to look at" also checks a line chosen at the confirm', () => {
  const b = bank([['2026-11-08', 'PAYMENT RECEIVED INVENTED', 75], ['2026-11-10', eft(M), 75]]), p = pay(9001, M, 75, '2026-11-10');
  const look = (how) => tiesToLook({ lines: b.lines, ties: [tie(b.lines[0], ['P-9001'], { how })], payments: [p] }).map((r) => r.no);
  assert.deepStrictEqual([look('confirm'), look('admins'), look('app')], [['P-9001'], [], []]);
});
