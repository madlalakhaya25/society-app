// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.102.0, "We already have this payment": a payment is recorded from the bank statement and the member sends its slip later. The slip is
// linked to the recorded payment (the member says so on Pay, or an admin in To do), never counted twice and never shown as not accepted.
// Checked with the server's own code and the small in-memory store (memdb.mjs). Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { submitPayment } from '../../supabase/functions/api/lib/member.js';
import { adminRecordFromStatement, adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminDoubles, adminDoubleKeep } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminLinkSlip } from '../../supabase/functions/api/lib/adminlinkslip.js';
import { adminLineIsPayment } from '../../supabase/functions/api/lib/adminbankfix.js';
import { withdrawBlock } from '../../supabase/functions/api/lib/claim.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { CASH_FEE } from '../../supabase/functions/api/lib/topup.js';
import { MATCH_DAYS, CASH_DIFF, isSlip, wantsSlip, slipFits, recordedFor, linkPair } from '../../supabase/functions/api/lib/slipmatch.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { bankGap } from '../../supabase/functions/api/lib/bankgap.js';
import { doubleTicks } from '../../web/admin/rejectrows.js';
import { dblCard, linkText } from '../../web/admin/doubles.js';
import { WAITS } from '../../web/admin/record.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s), copy = (x) => structuredClone(x);
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const me = (bp, data) => ({ auth: { uid: bp, token: { role: 'member', sid: SID, bp } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const member = (bp, extra) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, cell: '0720000001', status: 'active', joinedAt: t('2026-10-01'), credit: 0, creditLog: [], calls: {}, family: [], regFee: { status: 'paid' }, popia: { version: '1', acceptedAt: t('2026-10-01') }, ...extra });
const ymd = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10); // n days ago
let docs, stored, removed, onUpload;
const pay = (no) => docs[`${S}/payments/${no}`];
const pays = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/payments/`)).map(([, d]) => d);
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/admins/look@test.local`]: adm('look', { role: 'view' }), [`${S}/admins/${ROBOT_EMAIL}`]: adm('robot', { name: 'Claude', email: ROBOT_EMAIL, robot: true }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0001`]: member('BP-0001'), [`${S}/members/BP-0002`]: member('BP-0002'),
  };
  stored = []; removed = []; onUpload = null;
  env.db = memDb(docs); env.secret = () => 'made-up-pepper';
  env.files = { upload: async (p) => { stored.push(p); if (onUpload) onUpload(p); }, remove: async (p) => { removed.push(p); }, signedUrl: async () => 'https://example.test/x' };
});
let slips = 0;
const slip = () => ({ type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`made-up slip ${slips += 1}`)]).toString('base64'), name: 's.png' });
const send = (bp, amount, paidOn, more = {}) => { const file = slip(); return submitPayment(me(bp, { rid: `rid-made-up-link-${String(slips).padStart(4, '0')}`, amount, paidOn, method: 'EFT', file, ...more })); };
const fromLine = (who, bp, amount, d, extra) => adminRecordFromStatement(as(who, { bp, amount, date: d, line: `${d} PAYMENT RECEIVED ${bp.replace('-', '')} INVENTED ${amount}.00`, ...extra }));
const confirm = (who, no) => adminDecidePayment(as(who, { no, decision: 'confirmed' }));
/** What must never change on the recorded payment. */
const money = (p) => copy([p.amount, p.items, p.plan, p.status, p.paidOn, p.receivedAt, p.decidedAt || null, p.applied || null, p.due]);
const person = (bp) => copy(docs[`${S}/members/${bp}`]);

/* ---------------- the rules (slipmatch.js, the same file on the member site) ---------------- */

test('which payment a slip may belong to: recorded from the bank, no slip yet, the same money, within 3 days', () => {
  assert.strictEqual(MATCH_DAYS, 3);
  assert.strictEqual(CASH_DIFF, CASH_FEE, 'the cash deposit fee is the same as for a top-up');
  const rec = { no: 'P-0101', bp: 'BP-0001', amount: 75, paidOn: '2026-12-05', status: 'confirmed', source: 'statement', from: 'Bank statement: PAYMENT RECEIVED INVENTED' };
  const s = (extra) => ({ amount: 75, paidOn: '2026-12-05', method: 'EFT', ...extra });
  const fits = (r, x) => recordedFor(x, [r]).length === 1;
  assert.ok(fits(rec, s()));
  for (const [d, ok] of [['2026-12-02', true], ['2026-12-08', true], ['2026-12-01', false], ['2026-12-09', false], ['', false]]) assert.strictEqual(fits(rec, s({ paidOn: d })), ok, d);
  assert.ok(!fits(rec, s({ amount: 70 })), 'R5 less is not the same money for a transfer');
  assert.ok(fits({ ...rec, amount: 70, from: 'Bank statement: ATM CASH DEPOSIT' }, s()), 'R5 is the cash deposit fee');
  assert.ok(fits({ ...rec, amount: 70 }, s({ method: 'Cash deposit' })));
  assert.ok(!fits({ ...rec, amount: 69 }, s({ method: 'Cash deposit' })));
  for (const status of ['undone', 'rejected', 'withdrawn']) assert.ok(!fits({ ...rec, status }, s()), status);
  for (const source of ['cash', 'proof', 'topup', undefined]) assert.ok(!fits({ ...rec, source }, s()), String(source));
  assert.ok(!fits({ ...rec, file: 'x' }, s()), 'a file: it has a slip');
  assert.ok(fits({ ...rec, file: 'x', proofAddedVia: ROBOT_EMAIL }, s()), "Claude's picture of the bank line is not the member's slip");
  assert.ok(!fits({ ...rec, file: 'x', proofAddedVia: ROBOT_EMAIL, slipLink: { by: 'the member' } }, s()));
  assert.ok(!fits({ ...rec, topUpOf: 'P-0100' }, s()), 'never a top-up');
  // The date read on the slip counts too (Claude's or the phone's read), when the member left another date.
  assert.ok(slipFits(rec, s({ paidOn: '2026-12-20', proofRead: { dates: ['2026-12-05'] } })));
  assert.ok(slipFits(rec, s({ paidOn: '2026-12-20', robotRead: { date: '2026-12-06' } })));
  // The closest date first; what the server tells the member's phone (noSlip) is enough there.
  assert.deepStrictEqual(recordedFor(s(), [{ no: 'P-2', amount: 75, paidOn: '2026-12-07', noSlip: true }, { no: 'P-1', amount: 75, paidOn: '2026-12-05', noSlip: true }, { no: 'P-3', amount: 75, paidOn: '2026-12-05' }]).map((p) => p.no), ['P-1', 'P-2']);
  // A pair for the admins: one slip that waits, one recorded from the bank, of one member.
  const up = { no: 'P-0105', bp: 'BP-0001', amount: 75, paidOn: '2026-12-05', status: 'to-check', file: 'f' };
  assert.deepStrictEqual(linkPair(rec, up), { from: 'P-0105', to: 'P-0101' });
  assert.deepStrictEqual(linkPair(up, rec), { from: 'P-0105', to: 'P-0101' });
  for (const bad of [{ status: 'confirmed' }, { bp: 'BP-0002' }, { source: 'cash' }, { source: 'statement' }, { file: '' }, { amount: 80 }]) assert.strictEqual(linkPair(rec, { ...up, ...bad }), null, JSON.stringify(bad));
  assert.ok(isSlip(up) && !isSlip(rec) && wantsSlip(rec) && !wantsSlip(up));
});

/* ---------------- the member says it is the same payment ---------------- */

test('Yes: no new payment, the slip is on the recorded one, and nothing about the money changes (waiting, and confirmed)', async () => {
  for (const [bp, done] of [['BP-0001', false], ['BP-0002', true]]) {
    const { payNo } = await fromLine('one', bp, 75, ymd(5));
    if (done) await confirm('two', payNo);
    const before = money(pay(payNo)), who = person(bp), n = pays().length;
    const r = await send(bp, 75, ymd(6), { sameAs: payNo });
    assert.deepStrictEqual([r.payNo, r.linked, r.amount, r.status], [payNo, true, 75, done ? 'confirmed' : 'to-check']);
    const p = pay(payNo);
    assert.strictEqual(pays().length, n, 'no second payment');
    assert.deepStrictEqual(money(p), before, 'amount, items, status and dates stay');
    assert.deepStrictEqual(person(bp), who, 'credit, contributions and holds stay');
    assert.ok(p.file && stored.includes(p.file) && p.fileHash);
    assert.deepStrictEqual([p.slipLink.by, p.slipLink.said], ['the member', { amount: 75, paidOn: ymd(6), method: 'EFT' }]);
    assert.ok(p.slipLink.at instanceof Date);
    assert.strictEqual(logs('Member sent the slip of a recorded payment').filter((l) => l.details.startsWith(payNo)).length, 1);
  }
  assert.match(pay('P-0001').checks, /The member sent the slip of this payment \(R75, paid /);
});

test('Yes, on a payment that has only the picture of the bank line: the picture is kept beside the slip', async () => {
  const { payNo } = await fromLine('one', 'BP-0001', 75, ymd(5));
  Object.assign(pay(payNo), { file: 'line.png', fileHash: 'made-up', proofAddedBy: 'Claude for Admin one', proofAddedByEmail: 'one@test.local', proofAddedVia: ROBOT_EMAIL });
  assert.strictEqual((await send('BP-0001', 75, ymd(5), { sameAs: payNo })).linked, true);
  assert.strictEqual(pay(payNo).bankPicture.file, 'line.png');
  assert.notStrictEqual(pay(payNo).file, 'line.png');
  assert.ok(withdrawBlock('one@test.local', pay(payNo)), "a payment with the member's slip is not withdrawn by one admin");
});

test('a Yes the server does not agree with is never refused: the slip is saved as a payment to check, with a note for the admins', async () => {
  const { payNo: mine } = await fromLine('one', 'BP-0001', 75, ymd(5)), { payNo: theirs } = await fromLine('one', 'BP-0002', 75, ymd(5));
  const other = async (amount, day, no, why, extra) => {
    const was = copy(pay(no)), r = await send('BP-0001', amount, day, { sameAs: no, ...extra });
    assert.ok(!r.linked && r.payNo !== no, why);
    assert.match(pay(r.payNo).checks, new RegExp(`The slip was not linked: ${why}`));
    assert.deepStrictEqual(pay(no), was, 'the recorded payment is as it was');
    delete docs[`${S}/payments/${r.payNo}`];
    return r;
  };
  const r = await other(75, ymd(5), theirs, 'it is not one of their payments');
  assert.ok(!JSON.stringify(r).includes(theirs), "the member reads nothing about someone else's payment");
  await other(150, ymd(5), mine, 'the amount or the date is not the same');
  await other(75, ymd(20), mine, 'the amount or the date is not the same');
  pay(mine).file = 'a slip';
  await other(75, ymd(5), mine, 'it has a slip already');
  delete pay(mine).file; pay(mine).status = 'undone';
  await other(75, ymd(5), mine, 'it no longer counts');
});

test('undone, or given a slip, while the slip was on its way: decided again in the save, and the copy of the file is taken away', async () => {
  for (const [change, why, day] of [[{ status: 'undone' }, 'it no longer counts', ymd(5)], [{ file: 'other slip' }, 'it has a slip already', ymd(6)]]) {
    const { payNo } = await fromLine('one', 'BP-0001', 75, day);
    onUpload = (p) => { if (p.includes(`/${payNo}/`)) Object.assign(pay(payNo), change); };
    const r = await send('BP-0001', 75, day, { sameAs: payNo });
    assert.ok(!r.linked);
    assert.match(pay(r.payNo).checks, new RegExp(why));
    assert.ok(!pay(payNo).slipLink);
    assert.strictEqual(removed.filter((p) => p.includes(`/${payNo}/`)).length, 1);
    onUpload = null;
    for (const no of [payNo, r.payNo]) delete docs[`${S}/payments/${no}`];
  }
});

test('No: a normal payment, held, with a note; and only their own numbers are named', async () => {
  const { payNo } = await fromLine('one', 'BP-0001', 75, ymd(5)), { payNo: theirs } = await fromLine('one', 'BP-0002', 75, ymd(5));
  const r = await send('BP-0001', 75, ymd(3), { notSame: [payNo, theirs, 'nonsense'] });
  assert.match(pay(r.payNo).checks, new RegExp(`^The member says this is not ${payNo}(;|$)`));
  assert.ok(!pay(r.payNo).checks.includes(theirs));
  assert.ok(!r.linked && !pay(payNo).slipLink);
  assert.match(await confirm('two', r.payNo).then(() => '', (e) => e.message), /Doubles/, 'an admin still decides');
});

/* ---------------- an app that does not ask, and the admin's button ---------------- */

test('an older app sends no answer: the payment waits, is held 3 days apart, and Possible doubles offers the link', async () => {
  for (const n of [1, 2]) docs[`${S}/calls/L-000${n}`] = { id: `L-000${n}`, open: true, amount: 75, person: 'Gogo Testing', requestNo: `C-000${n}`, openedAt: t('2026-12-01'), due: t('2027-01-30') };
  const { payNo } = await fromLine('one', 'BP-0001', 75, ymd(10));
  await confirm('two', payNo);
  pay(payNo).receivedAt = new Date(Date.now() - 9 * 864e5); // recorded days before the slip: no other rule would hold the slip's payment
  const r = await send('BP-0001', 75, ymd(7));
  assert.match(await confirm('three', r.payNo).then(() => '', (e) => e.message), /Doubles/);
  const { open } = await adminDoubles(as('two', {}));
  assert.deepStrictEqual(open.map((x) => [x.kinds, x.link]), [[['bank'], { from: r.payNo, to: payNo }]]);
  assert.deepStrictEqual(doubleTicks(open), [], 'never ticked for "reject many": the member would read a rejection');
  // Four days apart: not the same payment by these rules, and not held.
  delete docs[`${S}/payments/${r.payNo}`];
  await send('BP-0001', 75, ymd(6));
  assert.deepStrictEqual((await adminDoubles(as('two', {}))).open, []);
});

test('"Same payment": the slip moves, the uploaded one is closed quietly, and the money stays as it was', async () => {
  const { payNo: to } = await fromLine('one', 'BP-0001', 75, ymd(10));
  await confirm('two', to);
  const { payNo: from } = await send('BP-0001', 75, ymd(9));
  const before = money(pay(to)), who = person('BP-0001'), file = pay(from).file;
  assert.deepStrictEqual(await adminLinkSlip(as('three', { no: from, to })), { ok: true });
  assert.deepStrictEqual([pay(from).status, pay(from).withdrawn.linkedTo, pay(from).withdrawn.by], ['withdrawn', to, 'Admin three']);
  assert.deepStrictEqual([pay(to).file, pay(to).slipLink.from, pay(to).slipLink.by], [file, from, 'Admin three']);
  assert.deepStrictEqual(money(pay(to)), before);
  assert.deepStrictEqual(person('BP-0001'), who);
  assert.strictEqual(logs('Linked a slip to a recorded payment').length, 1);
  // The member reads one payment, with the number their slip had; never a payment that was not accepted, nor who linked it.
  const seen = await read({ role: 'member', sid: SID, bp: 'BP-0001' }, { parent: `${S}/payments`, where: [['bp', '==', 'BP-0001']] });
  assert.deepStrictEqual(seen.docs.map((x) => [x.id, x.data.status, x.data.slipOf]), [[to, 'confirmed', from]]);
  assert.ok(!/slipLink|Admin three|withdrawn/.test(JSON.stringify(seen)));
  const after = await adminDoubles(as('two', {}));
  assert.deepStrictEqual(after.open, []);
  assert.deepStrictEqual(after.done.map((d) => [d.decision, d.linked]), [['linked', { from, to }]]);
  // Twice does nothing more.
  await assert.rejects(adminLinkSlip(as('three', { no: from, to })), /is closed already/);
});

test('who may link, and what stops it: never two payments that both counted', async () => {
  const { payNo: to } = await fromLine('one', 'BP-0001', 75, ymd(10)), { payNo: far } = await fromLine('one', 'BP-0002', 75, ymd(10));
  const { payNo: from } = await send('BP-0001', 75, ymd(9));
  const stop = (who, data, words) => assert.rejects(adminLinkSlip(as(who, data)), words);
  await stop('look', { no: from, to }, /./);
  await assert.rejects(adminLinkSlip({ auth: { uid: 'robot', token: { email: ROBOT_EMAIL, email_verified: true, robot: true } }, data: { sid: SID, no: from, to } }), /./, 'Claude never links one');
  await stop('two', { no: from, to: far }, /two different members/);
  docs[`${S}/admins/two@test.local`].bp = 'BP-0001';
  await stop('two', { no: from, to }, /own/i);
  delete docs[`${S}/admins/two@test.local`].bp;
  const tryWith = async (no, change, words) => { const was = copy(pay(no)); Object.assign(pay(no), change); const all = copy(docs); await stop('two', { no: from, to }, words); assert.deepStrictEqual(docs, all, 'nothing is saved'); docs[`${S}/payments/${no}`] = was; env.db = memDb(docs); };
  await tryWith(from, { status: 'confirmed' }, /undo one of them first/);
  await tryWith(from, { reopened: { byEmail: 'two@test.local' } }, /decided before/);
  await tryWith(from, { amount: 150 }, /must be the same amount/);
  await tryWith(from, { paidOn: ymd(20), receivedAt: t('2026-10-01') }, /more than 3 days apart/);
  await tryWith(from, { early: { amount: 75 } }, /also gives help/);
  await tryWith(to, { status: 'undone' }, /no longer counts/);
  await tryWith(to, { file: 'a slip' }, /has a slip already/);
  await tryWith(to, { source: 'cash' }, /was not recorded from the bank statement/);
  // A bank line of its own: two payments in the bank, so not the same one.
  docs[`${S}/statementLines/L1`] = { key: 'L1', keys: ['L1'], payNos: [from], how: 'group', by: 'Admin one' };
  await stop('two', { no: from, to }, /bank line/);
  delete docs[`${S}/statementLines/L1`];
  // On hold, and the slip reached the app first: support comes back from the slip, so it is not closed.
  Object.assign(docs[`${S}/members/BP-0001`], { onHold: true }); pay(from).receivedAt = t('2026-10-02');
  await stop('two', { no: from, to }, /support comes back from/);
  assert.strictEqual(pay(from).status, 'to-check');
});

test('linked while the recorded one waits: it still needs an admin who did not record it, and "Both are real" still works instead', async () => {
  const { payNo: to } = await fromLine('one', 'BP-0001', 75, ymd(10)), { payNo: from } = await send('BP-0001', 75, ymd(9));
  await adminLinkSlip(as('one', { no: from, to }));
  assert.strictEqual(pay(to).status, 'to-check');
  await assert.rejects(confirm('one', to), /./, 'who recorded it does not confirm it');
  await confirm('two', to);
  assert.strictEqual(pay(to).status, 'confirmed');
  const { payNo: rec } = await fromLine('one', 'BP-0002', 75, ymd(10)), { payNo: real } = await send('BP-0002', 75, ymd(8));
  await adminDoubleKeep(as('two', { a: rec, b: real, note: 'Two lines in the bank', line: `${ymd(8)} BP0002 75.00` }));
  await confirm('two', rec); await confirm('three', real);
  assert.deepStrictEqual([pay(rec).status, pay(real).status], ['confirmed', 'confirmed']);
});

/* ---------------- the other way round: the slip waits, and an admin records the bank line ---------------- */

test('recording a bank line whose money waits as a slip: the admin is told which payment, and can say it is that one', async () => {
  const day = ymd(10), l = { d: day, in: 75, out: 0, fee: 0, bal: 1000, desc: 'PAYMENT RECEIVED INVENTED NAME' }, key = lineKey(l);
  docs[`${S}/bankLines/${key}`] = { ...l, key };
  const { payNo } = await send('BP-0001', 75, ymd(8));
  pay(payNo).receivedAt = new Date(Date.now() - 5 * 864e5); // sent days ago
  const said = await fromLine('one', 'BP-0001', 75, day).then(() => '', (e) => e.message);
  assert.match(said, new RegExp(`^Possible duplicate: BP-0001 already has ${payNo} for R75 \\(from the member, .*\\), waiting for a check\\. This bank line may be that payment\\.$`));
  assert.strictEqual((said.match(WAITS) || [])[1], payNo, 'the form reads the number from the same words');
  const n = pays().length, before = money(pay(payNo));
  await assert.rejects(adminLineIsPayment(as('one', { key, no: 'P-9999' })), /not found/);
  assert.deepStrictEqual(await adminLineIsPayment(as('one', { key, no: payNo })), { ok: true });
  assert.strictEqual(pays().length, n, 'nothing is recorded');
  assert.deepStrictEqual(money(pay(payNo)), before, 'and nothing is confirmed');
  const s = docs[`${S}/bankLines/${key}`].suggest;
  assert.deepStrictEqual([s.from, s.payNos, s.by], ['admin', [payNo], 'Admin one']);
  assert.strictEqual(pay(payNo).seenOnStatement.from, day);
  assert.strictEqual(logs('Bank line of a payment that waits').length, 1);
  // A different amount is not that line; a decided payment is not offered.
  pay(payNo).amount = 90;
  await assert.rejects(adminLineIsPayment(as('one', { key, no: payNo })), /not the same money/);
  pay(payNo).amount = 75; pay(payNo).status = 'confirmed';
  await assert.rejects(adminLineIsPayment(as('one', { key, no: payNo })), /not a slip waiting/);
});

test('This statement: the line waits with the payment an admin named, and is only free to record when that payment falls away', () => {
  const l = { d: '2026-12-06', in: 75, out: 0, fee: 0, bal: 1075, desc: 'PAYMENT RECEIVED INVENTED NAME' };
  const p = { no: 'P-0105', bp: 'BP-0001', amount: 75, paidOn: '2026-12-09', status: 'to-check', method: 'EFT' };
  const where = (line, status = 'to-check') => {
    const g = bankGap({ statement: { id: 's', from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: 1075 }, lines: [{ ...line, key: lineKey(l) }], payments: [{ ...p, status }] });
    assert.strictEqual(g.sum, g.apart, 'the list still adds up to the gap');
    return g.groups.filter((x) => x.count).map((x) => [x.id, x.rows[0].refs || []]);
  };
  const said = { ...l, suggest: { keys: [lineKey(l)], payNos: ['P-0105'], by: 'Admin one', from: 'admin' } };
  assert.deepStrictEqual(where(l), [['unknown', []]]);
  assert.deepStrictEqual(where(said), [['waiting', ['P-0105']]]);
  for (const s of ['rejected', 'withdrawn']) assert.deepStrictEqual(where(said, s), [['unknown', []]], s);
});

/* ---------------- the pages ---------------- */

test('Pay asks before it sends, remembers the answer for that slip, and the words are kind', () => {
  const app = src('web/member/app.js');
  assert.ok(app.indexOf('if (plain && paySameAsked(slip)) return;') > app.indexOf('if (await payKindAsked(how.value)) return;'), 'after the cash deposit question');
  assert.match(app, /return \{ amount: payAmount\(\), paidOn: [^\n]*method: how \? how\.value : '', \.\.\.said,/);
  assert.match(app, /const form = \{ \.\.\.payForm\(said\), amount, method: how\.value \};[^\n]*\n\s+const data = \{ rid: sameRid\('pay', \[bp, form\], PICK\.pay\), \.\.\.form, file \};/, 'the answer goes with the payment, also when it is kept on the phone');
  for (const w of ['We may already have this payment.', 'Yes, it is the same', 'No, this is another payment', 'Your slip is saved']) assert.ok(app.includes(`t('${w}')`), w);
  const mine = app.slice(app.indexOf('let SAME_SAID'), app.indexOf('function payBigAsk('));
  assert.match(mine, /if \(answered \|\| PICK\.pay !== f\) return;\s*answered = true;/, 'two taps send once');
  assert.ok(!/duplicate|fraud|reject/i.test(mine.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
  assert.ok(src('web/member/sw.js').includes("'slipmatch.js'"), 'kept for use with no signal');
});

test("the pair's card: one button links the slip, Reject stays plain, and the recorded one is not offered for Reject", () => {
  const side = (no, status, more = {}) => ({ no, bp: 'BP-0001', amount: 75, paidOn: '2026-12-05', status, member: 'Made Up', items: [], ...more });
  const x = { key: 'P-0101+P-0105', bp: 'BP-0001', kinds: ['bank'], a: side('P-0101', 'to-check'), b: side('P-0105', 'to-check', { file: 'f' }), link: { from: 'P-0105', to: 'P-0101' } };
  const html = dblCard(x, 0);
  assert.strictEqual((html.match(/data-dlink="P-0105:P-0101">Same payment: link the slip to P-0101</g) || []).length, 1);
  assert.strictEqual((html.match(/data-dreject=/g) || []).length, 1);
  assert.match(html, /Reject P-0105/);
  assert.ok(!dblCard({ ...x, link: undefined }, 0).includes('data-dlink'));
  assert.match(linkText('P-0105', 'P-0101', 'BP-0001'), /not told that a payment was not accepted/);
});
