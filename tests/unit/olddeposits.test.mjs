// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.8, the old deposits list: close and retire. Each open deposit typed by hand gets the saved line(s) it can be (certain, possible or
// none); one full admin links it to its line (as Link to member and Set aside were: never Claude, never a limited admin). Linking closes
// the deposit and nothing else: no payment, no ledger entry, the line stays in Say who paid, Bank vs app adds up to the cent the same, and
// the line can then be recorded for the member as any other. With the small in-memory store (memdb.mjs). All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as O from '../../supabase/functions/api/lib/olddeposits.js';
import { depositKeys, ON_LINE } from '../../supabase/functions/api/lib/banklines.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { adminOldDeposits, adminOldDepositLink } from '../../supabase/functions/api/lib/adminolddeposits.js';
import { adminDepositAssign, adminDeposits, adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';
import { adminBankGap } from '../../supabase/functions/api/lib/adminbankgap.js';

/* ---------- the pure rules ---------- */

const L = (d, amount, desc, bal = 500) => { const l = { d, in: amount, out: 0, fee: 0, bal, desc }; return { ...l, key: lineKey(l) }; };
const D = (id, date, amount, desc = 'PAYMENT RECEIVED') => ({ id, date, amount, desc });
const find = (deposits, lines, more = {}) => O.findLines({ deposits, lines, ...more });

test('the BP number in the typed words and on the line makes one line certain, also a day or two apart', () => {
  const a = L('2026-11-16', 75, 'PayShap BP0012 Invented'), b = L('2026-11-16', 75, 'PayShap BP0040 Madeup', 575), c = L('2026-11-17', 75, 'Payment Received', 650);
  const r = find([D('d1', '2026-11-15', 75, 'payshap bp 12 invented')], [a, b, c]).get('d1');
  assert.strictEqual(r.answer, 'certain');
  assert.deepStrictEqual(r.lines.map((x) => x.key), [a.key]);
  assert.match(r.lines[0].why, /the same BP number, the same name, 1 day apart/);
  assert.strictEqual(r.aside, false, 'a certain match is linked, never set aside');
});

test('the same day alone is certain when only one free line of that amount is on it; two such lines are only possible', () => {
  const a = L('2026-11-18', 150, 'ATM CASH DEPOSIT'), b = L('2026-11-19', 150, 'ATM CASH DEPOSIT', 650);
  assert.strictEqual(find([D('d1', '2026-11-18', 150, 'Cash dep')], [a, b]).get('d1').answer, 'certain');
  const two = find([D('d1', '2026-11-18', 150)], [a, { ...b, d: '2026-11-18', key: 'L0000000000000002' }]).get('d1');
  assert.deepStrictEqual([two.answer, two.lines.length], ['possible', 2]);
  const far = find([D('d1', '2026-11-20', 150)], [a, b]).get('d1');
  assert.deepStrictEqual([far.answer, far.lines.map((x) => x.d)], ['possible', ['2026-11-19', '2026-11-18']], 'nearest first, no BP number or name: an admin picks');
});

test('only the exact amount within 3 days; a line naming another member, or a used line, is never suggested', () => {
  const a = L('2026-11-18', 75, 'BP0012 Invented');
  assert.strictEqual(find([D('d1', '2026-11-18', 75.01)], [a]).get('d1').answer, 'none', 'to the cent');
  assert.strictEqual(find([D('d1', '2026-11-22', 75)], [a]).get('d1').answer, 'none', '4 days apart');
  assert.strictEqual(find([D('d1', '2026-11-21', 75)], [a]).get('d1').answer, 'possible', '3 days apart');
  assert.strictEqual(find([D('d1', '2026-11-18', 75, 'BP0040 Someone')], [a]).get('d1').answer, 'none', 'another BP number');
  const used = find([D('d1', '2026-11-18', 75)], [a], { used: new Map([[a.key, 'P-0123']]) }).get('d1');
  assert.deepStrictEqual([used.answer, used.lines, used.taken], ['none', [], [{ key: a.key, d: '2026-11-18', what: 'P-0123', why: 'the same day' }]], 'said on the row, to help the reason');
  assert.strictEqual(find([D('d1', '2026-11-18', 75)], [{ ...a, in: 0, out: 75 }]).get('d1').answer, 'none', 'money out is never a deposit');
});

test('never certain when a used line fits as well: the deposit may be money recorded already (34 of the 38 had one)', () => {
  const rec = L('2026-11-18', 75, 'PAYSHAP BP0012 INVENTED'), free = L('2026-11-18', 75, 'ATM CASH DEPOSIT', 575), far = L('2026-11-20', 75, 'ATM', 650);
  const used = new Map([[rec.key, 'P-0123']]);
  const r = find([D('d1', '2026-11-18', 75, 'bp12 invented')], [rec, free], { used }).get('d1');
  assert.deepStrictEqual([r.answer, r.lines.map((x) => x.key), r.taken.map((x) => [x.what, x.why])], ['possible', [free.key], [['P-0123', 'the same BP number, the same name, the same day']]]);
  assert.strictEqual(find([D('d1', '2026-11-18', 75, 'Cash')], [rec, free], { used }).get('d1').answer, 'possible', 'a used line of the same day: as good a fit');
  const sure = find([D('d1', '2026-11-18', 75, 'Cash')], [{ ...rec, d: '2026-11-20', key: 'L00000000000000c9' }, free], { used: new Map([['L00000000000000c9', 'P-0124']]) }).get('d1');
  assert.deepStrictEqual([sure.answer, sure.taken], ['certain', []], 'a used line 2 days away fits less well than a free one of the same day');
  assert.strictEqual(find([D('d1', '2026-11-18', 75, 'Cash')], [far, free]).get('d1').answer, 'certain');
});

test('two deposits pointing at one line are both only possible; each gets its own line when there are two', () => {
  const a = L('2026-11-18', 75, 'ATM CASH DEPOSIT'), b = L('2026-11-19', 75, 'ATM CASH DEPOSIT', 575);
  const both = find([D('d1', '2026-11-18', 75), D('d2', '2026-11-18', 75)], [a]);
  assert.deepStrictEqual([...both.values()].map((x) => x.answer), ['possible', 'possible']);
  const own = find([D('d1', '2026-11-18', 75), D('d2', '2026-11-19', 75)], [a, b]);
  assert.deepStrictEqual([...own.values()].map((x) => [x.answer, x.lines[0].key]), [['certain', a.key], ['certain', b.key]]);
  assert.deepStrictEqual(O.countAnswers(both), { certain: 0, possible: 2, none: 0 });
});

test('set aside is never offered where This statement would read it as that free line dealt with', () => {
  const a = L('2026-11-18', 75, 'ATM'), b = L('2026-11-19', 75, 'ATM', 575);
  const deps = [D('d1', '2026-11-18', 75), D('d2', '2026-11-18', 75)];
  assert.strictEqual(find(deps, [a, b]).get('d1').aside, true);
  assert.strictEqual(find(deps, [a, b], { depKey: new Map([['d1', a.key]]) }).get('d1').aside, false);
  assert.strictEqual(find(deps, [a, b], { depKey: new Map([['d1', a.key]]), used: new Map([[a.key, 'P-1']]) }).get('d1').aside, true, 'a used line is counted already');
});

test('linkBlock: only a line found for this open deposit, and the certain one when there is one', () => {
  const f = { answer: 'possible', lines: [{ key: 'L1' }, { key: 'L2' }] };
  assert.strictEqual(O.linkBlock({}, 'L2', f), '');
  assert.match(O.linkBlock({}, 'L3', f), /not one of the lines/);
  assert.match(O.linkBlock({}, 'L1', null), /not an open deposit/);
  assert.match(O.linkBlock(null, 'L1', f), /not an open deposit/);
});

test('a deposit closed into its line claims nothing: no line by date and amount, and no other deposit gets that line', () => {
  const a = L('2026-11-18', 75, 'ATM');
  assert.strictEqual(depositKeys([{ id: 'd1', date: '2026-11-18', amount: 75, status: 'open' }], [a]).get('d1'), a.key, 'open: read as its line (as before)');
  const closed = { id: 'd1', date: '2026-11-18', amount: 75, status: ON_LINE, onLine: { key: a.key } };
  assert.strictEqual(depositKeys([closed], [a]).size, 0);
  assert.strictEqual(depositKeys([closed, { id: 'd2', date: '2026-11-18', amount: 75, status: 'set aside' }], [a]).size, 0);
});

test('a link never changes another deposit\'s line (the review of #365): two R150 lines of one day stay nobody\'s', () => {
  const a = L('2026-11-15', 150, 'ATM CASH DEPOSIT'), b = L('2026-11-15', 150, 'ATM CASH DEPOSIT', 650);
  const aside = { id: 'dx', date: '2026-11-15', amount: 150, status: 'set aside' };
  const open = { id: 'dy', date: '2026-11-15', amount: 150, status: 'open' };
  assert.strictEqual(depositKeys([aside, open], [a, b]).size, 0, 'two lines fit each: nobody\'s');
  const linked = { ...open, status: ON_LINE, onLine: { key: a.key } };
  assert.strictEqual(depositKeys([aside, linked], [a, b]).size, 0, 'after the link the set-aside one still matches nothing (it would be b, a note on This statement)');
  const one = depositKeys([aside, { ...linked, date: '2026-11-15' }], [a]);
  assert.strictEqual(one.size, 0, 'one line, two deposits of its day: still nobody\'s, as while open');
  assert.strictEqual(depositKeys([{ ...aside, status: 'assigned' }, linked], [a, b]).size, 0);
});

/* ---------- the server ---------- */

const S = 'societies/demo', t = (s) => new Date(s);
let docs;
const as = (data, who = 'one') => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
const member = (bp) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', joinedAt: t('2026-10-01'), credit: 0, creditLog: [], calls: {}, regFee: { status: 'paid' } });
const L1 = L('2026-11-17', 75, 'PAYSHAP PAYMENT RECEIVED BP0002 MADEUP', 575), L2 = L('2026-11-20', 80, 'ATM CASH DEPOSIT', 655);
const err = (p) => p.then(() => 'no error', (e) => e.message);
const of = (c) => Object.keys(docs).filter((k) => k.startsWith(`${S}/${c}/`));
const dep = (id) => docs[`${S}/deposits/${id}`];
const hand = (id, date, amount, desc, more = {}) => { docs[`${S}/deposits/${id}`] = { id, date, desc, amount, status: 'open', addedBy: 'Admin two', at: t('2026-11-24'), ...more }; };

test.beforeEach(() => {
  docs = { [S]: { levy: 75, regFee: 65, coverFrom: '2026-11-01' }, [`${S}/stats/roster`]: { list: [] },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/lim@test.local`]: adm('lim', { role: 'limited' }),
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-03', to: '2026-11-30', opening: 500, closing: 655 }] },
    [`${S}/bankStatements/2026-11-03_2026-11-30`]: { id: '2026-11-03_2026-11-30', from: '2026-11-03', to: '2026-11-30', keys: [L1.key, L2.key], count: 2 } };
  for (const l of [L1, L2]) docs[`${S}/bankLines/${l.key}`] = { ...l, st: '2026-11-03_2026-11-30' };
  for (const bp of ['BP-0001', 'BP-0002']) docs[`${S}/members/${bp}`] = member(bp);
  hand('hand01', '2026-11-16', 75, 'PayShap BP0002 Madeup');
  hand('hand02', '2026-11-20', 80, 'Cash deposit');
  hand('hand03', '2026-10-02', 65, 'Payment received: old');
  env.db = memDb(docs); env.secret = async () => 'made-up'; env.files = { upload: async () => {} };
});

test('the rows: each open deposit typed by hand with its line, and whether a saved statement covers its date', async () => {
  const r = await adminOldDeposits(as({}));
  assert.deepStrictEqual(r.open.map((x) => [x.id, x.answer, x.lines.map((l) => l.key).join(), x.covered]),
    [['hand03', 'none', '', false], ['hand01', 'certain', L1.key, true], ['hand02', 'certain', L2.key, true]]);
  assert.deepStrictEqual([r.counts, r.total, r.closed], [{ certain: 2, possible: 0, none: 1 }, 220, 0]);
  assert.match(await err(adminOldDeposits(as({}, 'lim'))), /Only full admins/);
});

test('linking closes the deposit and nothing else: no payment, no ledger entry, the line stays in Say who paid, the gap the same to the cent', async () => {
  // 'unrecorded' (the line names BP-0002) is in Say who paid, with 'unknown' and 'parked' (web/admin/bankplaces.js).
  const before = (await adminBankGap(as({}))).gap;
  const groupOf = (g, key) => g.groups.find((x) => x.rows.some((row) => row.keys.includes(key))).id;
  assert.deepStrictEqual([before.apart, before.sum, groupOf(before, L1.key)], [15500, 15500, 'unrecorded']);
  const ledger = of('ledger').length, pays = of('payments').length;
  assert.deepStrictEqual(await adminOldDepositLink(as({ id: 'hand01', key: L1.key }, 'two')), { ok: true, key: L1.key });
  const d = dep('hand01');
  assert.deepStrictEqual([d.status, d.bp, d.payNo, d.onLine.key, d.onLine.how, d.onLine.by, d.by], [ON_LINE, '', '', L1.key, 'certain', 'Admin two', 'Admin two']);
  assert.strictEqual(docs[`${S}/bankLines/${L1.key}`].oldDeposit, 'hand01');
  assert.deepStrictEqual([of('ledger').length, of('payments').length, of('statementLines').length], [ledger, pays, 0]);
  const after = (await adminBankGap(as({}))).gap;
  assert.deepStrictEqual([after.apart, after.sum, groupOf(after, L1.key)], [before.apart, before.apart, 'unrecorded']);
  assert.deepStrictEqual(after.groups.map((g) => [g.id, g.net]), before.groups.map((g) => [g.id, g.net]));
  // Off the old list; counted as dealt with; the log keeps amounts and dates, not the words.
  const l = await adminDeposits(as({}));
  assert.deepStrictEqual([l.open.map((x) => x.id), l.done], [['hand03', 'hand02'], 1]);
  const logged = JSON.stringify(Object.entries(docs).filter(([k]) => k.includes('/log/')));
  assert.match(logged, /Linked an old deposit to its bank line/);
  assert.doesNotMatch(logged, /MADEUP|Madeup/);
  // The closed one is readable, with its line.
  const c = (await adminOldDeposits(as({ closed: true }))).closedList.find((x) => x.id === 'hand01');
  assert.deepStrictEqual([c.status, c.line, c.by], [ON_LINE, { key: L1.key, d: '2026-11-17' }, 'Admin two']);
});

test('the line is then recorded for the member as any line: before, the open deposit of that day and amount stopped it', async () => {
  const rec = () => adminRecordFromStatement(as({ bp: 'BP-0001', amount: 80, date: '2026-11-20', line: 'ATM CASH DEPOSIT', amounts: [80, 655], key: L2.key }));
  assert.match(await err(rec()), /Same date and amount: R80 on 2026-11-20 is already here as a bank deposit not linked to a member yet/);
  await adminOldDepositLink(as({ id: 'hand02', key: L2.key }));
  const r = await rec();
  assert.strictEqual(docs[`${S}/payments/${r.payNo}`].status, 'to-check', 'a different admin confirms it, as always');
  assert.strictEqual((await adminOldDeposits(as({}))).open.length, 2);
  assert.match(await err(adminOldDepositLink(as({ id: 'hand02', key: L2.key }))), /not an open deposit/);
});

test('one full admin links, as Link to member and Set aside: never a limited admin; only a line found for it; never twice to one line', async () => {
  assert.match(await err(adminOldDepositLink(as({ id: 'hand01', key: L1.key }, 'lim'))), /Only full admins/);
  assert.match(await err(adminOldDepositLink(as({ id: 'hand01', key: L2.key }))), /not one of the lines/);
  assert.match(await err(adminOldDepositLink(as({ id: 'hand01', key: 'nope' }))), /Choose an old deposit/);
  // Another deposit linked to the line meanwhile (between the list and the save): refused in the save.
  docs[`${S}/bankLines/${L1.key}`].oldDeposit = 'handXX';
  assert.match(await err(adminOldDepositLink(as({ id: 'hand01', key: L1.key }))), /Another old deposit was linked to this bank line meanwhile/);
  delete docs[`${S}/bankLines/${L1.key}`].oldDeposit;
  // Tied to a payment meanwhile: refused; with its payment rejected, free again.
  docs[`${S}/payments/P-0007`] = { no: 'P-0007', bp: 'BP-0002', amount: 75, status: 'confirmed' };
  docs[`${S}/statementLines/${L1.key}`] = { key: L1.key, d: L1.d, amount: 75, payNos: ['P-0007'] };
  assert.match(await err(adminOldDepositLink(as({ id: 'hand01', key: L1.key }))), /not one of the lines/, 'never suggested once used');
  assert.strictEqual((await adminOldDeposits(as({}))).open.find((x) => x.id === 'hand01').taken[0].what, 'P-0007');
  docs[`${S}/payments/P-0007`].status = 'rejected';
  assert.strictEqual((await adminOldDepositLink(as({ id: 'hand01', key: L1.key }))).ok, true);
  // Set aside is the old call, unchanged: one full admin with a reason.
  assert.match(await err(adminDepositAssign(as({ id: 'hand03', ignore: true, reason: 'Not a member payment' }, 'lim'))), /Only full admins/);
  await adminDepositAssign(as({ id: 'hand03', ignore: true, reason: 'Not a member payment' }));
  assert.strictEqual(dep('hand03').status, 'set aside');
});

test('a line tied to money added by hand is never suggested nor linked', async () => {
  docs[`${S}/bankLines/${L1.key}`].handTie = { entry: 'cr-BP-0002-1', bp: 'BP-0002', prop: 'Q-0009' };
  const r = (await adminOldDeposits(as({}))).open.find((x) => x.id === 'hand01');
  assert.deepStrictEqual([r.answer, r.taken[0].what], ['none', 'money added by hand']);
  assert.match(await err(adminOldDepositLink(as({ id: 'hand01', key: L1.key }))), /not one of the lines/);
});

test('a deposit linked to a member whose payment was rejected is open again; linked to its line, the payment it was on is kept', async () => {
  hand('hand01', '2026-11-16', 75, 'PayShap BP0002 Madeup', { status: 'assigned', bp: 'BP-0001', payNo: 'P-0005', by: 'Admin one' });
  docs[`${S}/payments/P-0005`] = { no: 'P-0005', bp: 'BP-0001', amount: 75, status: 'rejected' };
  const r = (await adminOldDeposits(as({}))).open.find((x) => x.id === 'hand01');
  assert.deepStrictEqual([r.was, r.answer], ['P-0005', 'certain']);
  await adminOldDepositLink(as({ id: 'hand01', key: L1.key }));
  assert.deepStrictEqual([dep('hand01').status, dep('hand01').payNo, dep('hand01').before], [ON_LINE, '', ['P-0005']]);
  assert.strictEqual(docs[`${S}/payments/P-0005`].status, 'rejected', 'the payment is not touched');
});

/* ---------- the rows on This statement (web/admin/olddeps.js) ---------- */

test('one row per open deposit with one button; nothing when none is open; the words are escaped', async () => {
  const W = await import('../../web/admin/olddepsrows.js');
  const line = { key: 'L00000000000000a1', d: '2026-11-17', desc: 'PAYSHAP <b>X</b>', in: 75, bal: 575, why: 'the same day' };
  const d = { id: 'hand01', date: '2026-11-17', desc: 'Typed <i>', amount: 75, was: '', covered: true, taken: [], aside: true };
  assert.strictEqual(W.oldDepsHtml({ open: [], total: 0 }), '');
  const certain = W.oldRowHtml({ ...d, answer: 'certain', lines: [line] });
  assert.deepStrictEqual([certain.match(/<button/g).length, /data-odlink="hand01" data-key="L00000000000000a1">Link to this line</.test(certain)], [1, true]);
  assert.doesNotMatch(certain, /<b>X<\/b>|<i>/);
  const possible = W.oldRowHtml({ ...d, answer: 'possible', lines: [line, { ...line, key: 'L00000000000000a2', d: '2026-11-18' }] });
  assert.deepStrictEqual([possible.match(/<button/g).length, possible.match(/type="radio"/g).length], [1, 3], 'two lines and None of these');
  assert.strictEqual(W.oldRowHtml({ ...d, answer: 'possible', aside: false, lines: [line] }).match(/type="radio"/g).length, 1, 'no set aside where it would hide the line');
  assert.match(possible, /value="L00000000000000a1" checked/, 'no used line fits: the best is ticked');
  const recorded = W.oldRowHtml({ ...d, answer: 'possible', lines: [line], taken: [{ key: 'L9', d: '2026-11-17', what: 'P-0123', why: 'the same day' }] });
  assert.doesNotMatch(recorded, /checked/, 'a used line fits too: nothing ticked, the admin chooses');
  assert.match(recorded, /P-0123.*the same day/);
  assert.match(recorded, /None of these: set it aside \(it may be recorded already\)/);
  const none = W.oldRowHtml({ ...d, answer: 'none', lines: [], covered: false, taken: [{ key: 'L1', d: '2026-11-17', what: 'P-0123' }] });
  assert.match(none, /data-odaside="hand01">Set aside</);
  assert.match(none, /No saved statement has this date/);
  assert.match(none, /P-0123/);
  const group = W.oldDepsHtml({ open: [{ ...d, answer: 'certain', lines: [line] }], total: 75 });
  assert.match(group, /data-bxsec="olddeps" data-dir="in"[^>]*><summary><span class="bxt">Old deposits: find the bank line<small>1 to look at<\/small>/);
  assert.match(W.closedWords({ status: 'on statement', line: { d: '2026-11-17' } }), /^Linked to the bank line of /);
  assert.strictEqual(W.closedWords({ status: 'set aside', note: 'Not a member payment' }), 'Set aside: Not a member payment');
});

/* ---------- 2.92.4's notes (the review of #362): a note never touches the link ---------- */

test('the link mark is not a note: a note saved on a linked line, and taken off again, leaves the mark and the closed deposit as they are', async () => {
  const { adminSettleLines } = await import('../../supabase/functions/api/lib/money.js');
  const { pureNote } = await import('../../supabase/functions/api/lib/banklines.js');
  await adminOldDepositLink(as({ id: 'hand02', key: L2.key }));
  const mark = () => [docs[`${S}/bankLines/${L2.key}`].oldDeposit, dep('hand02').status, dep('hand02').onLine.key];
  // The mark is on the saved line (bankLines), never on its statement record: a record that carried it would not be a pure note either.
  assert.strictEqual(pureNote({ key: L2.key, note: 'Not member money', payNos: [] }), true);
  assert.strictEqual(pureNote({ key: L2.key, note: 'Not member money', payNos: [], oldDeposit: 'hand02' }), false);
  const line = { key: L2.key, d: L2.d, desc: L2.desc, amount: 80, payNos: [], note: 'Not member money: bank interest' };
  assert.strictEqual((await adminSettleLines(as({ lines: [line] }))).saved, 1);
  assert.deepStrictEqual(mark(), ['hand02', ON_LINE, L2.key], 'a note save never writes over the mark');
  assert.strictEqual((await adminSettleLines(as({ lines: [{ ...line, note: 'Not member money: a refund' }] }, 'two'))).saved, 1, 'a note replaces a note');
  assert.deepStrictEqual(mark(), ['hand02', ON_LINE, L2.key]);
  assert.strictEqual((await adminSettleLines(as({ undo: L2.key }))).removed, 1, 'Take the note off');
  assert.strictEqual(docs[`${S}/statementLines/${L2.key}`], undefined);
  assert.deepStrictEqual(mark(), ['hand02', ON_LINE, L2.key], 'Take the note off never deletes the mark');
  assert.match(await err(adminSettleLines(as({ undo: L2.key }))), /no note on this line/, 'and there is nothing else to take off');
  // The line is free again in Say who paid: recorded for the member as any line (a person never names a payment through notes, 2.92.4).
  assert.match(await err(adminSettleLines(as({ lines: [{ ...line, payNos: ['P-0001'] }] }))), /This statement/);
  const r = await adminRecordFromStatement(as({ bp: 'BP-0001', amount: 80, date: '2026-11-20', line: 'ATM CASH DEPOSIT', amounts: [80, 655], key: L2.key }));
  assert.strictEqual(docs[`${S}/payments/${r.payNo}`].status, 'to-check');
  assert.strictEqual(docs[`${S}/bankLines/${L2.key}`].oldDeposit, 'hand02');
});

test('a line with a note on it is never suggested nor linked; once the note is taken off, it can be', async () => {
  const { adminSettleLines } = await import('../../supabase/functions/api/lib/money.js');
  await adminSettleLines(as({ lines: [{ key: L1.key, d: L1.d, desc: L1.desc, amount: 75, payNos: [], note: 'Asked the bank about this one' }] }));
  const row = async () => (await adminOldDeposits(as({}))).open.find((x) => x.id === 'hand01');
  assert.deepStrictEqual([(await row()).answer, (await row()).taken[0].what], ['none', 'a note']);
  assert.match(await err(adminOldDepositLink(as({ id: 'hand01', key: L1.key }))), /not one of the lines/);
  await adminSettleLines(as({ undo: L1.key }));
  assert.strictEqual((await row()).answer, 'certain');
  assert.strictEqual((await adminOldDepositLink(as({ id: 'hand01', key: L1.key }))).ok, true);
});

test('never set aside a deposit that is a free bank line of its date and amount (the review of #365): refused on the server too', async () => {
  // The line names another member: never suggested (a clash), so the deposit has no line; it is still that line by date and amount.
  const L3 = L('2026-11-25', 150, 'PAYSHAP PAYMENT RECEIVED BP0040 SOMEONE', 805);
  docs[`${S}/bankLines/${L3.key}`] = { ...L3, st: '2026-11-03_2026-11-30' };
  hand('hand04', '2026-11-25', 150, 'PayShap BP0002 Madeup');
  const row = async () => (await adminOldDeposits(as({}))).open.find((x) => x.id === 'hand04');
  assert.deepStrictEqual([(await row()).answer, (await row()).aside], ['none', false]);
  const W = await import('../../web/admin/olddepsrows.js');
  assert.doesNotMatch(W.oldRowHtml(await row()), /data-odaside/, 'no Set aside on the row');
  assert.match(W.oldRowHtml(await row()), /Record that line for its member in Say who paid first/);
  assert.match(await err(adminDepositAssign(as({ id: 'hand04', ignore: true, reason: 'Not a member payment' }))), /This deposit is the bank line of 2026-11-25 \(R150\), which is not recorded yet/);
  assert.strictEqual(dep('hand04').status, 'open', 'nothing saved');
  // Its line recorded for its member first (the open deposit asks why), then it can be set aside: the line is used, never hidden.
  await adminRecordFromStatement(as({ bp: 'BP-0001', amount: 150, date: '2026-11-25', line: L3.desc, amounts: [150, 805], key: L3.key, secondWhy: 'The typed deposit is other money' }));
  assert.strictEqual((await row()).aside, true);
  assert.deepStrictEqual(await adminDepositAssign(as({ id: 'hand04', ignore: true, reason: 'Not this line: recorded already' })), { ok: true });
  // A deposit whose line is used already, or with no line at all, is set aside as before (hand03 has none).
  assert.deepStrictEqual(await adminDepositAssign(as({ id: 'hand03', ignore: true, reason: 'Not a member payment' })), { ok: true });
});
