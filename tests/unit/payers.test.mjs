// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: the payer register. Claude (the robot) only suggests a link; one full admin confirms or rejects it. A reference that names
// one member while the register says the account pays for another is a warning, never a choice. All names and numbers are made up.
import test from 'node:test';
import assert from 'node:assert';
import * as P from '../../supabase/functions/api/lib/payers.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { adminPayers, adminPayerSuggest, adminPayerDecide, adminPayerBackfill, adminPayerSave, payerNote, payerLearn, payerUnlearn } from '../../supabase/functions/api/lib/adminpayers.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';

const REG = [{ id: 'PY-0001', bank: 'ABSA', last4: '', names: ['N PRETEND'], refs: [], pays: ['BP-0939'] }];

test('a bank line: the bank, the name and the BP number in the reference; a cash deposit is never a payer', () => {
  const f = P.lineFacts('ABSA BANK Bp0907 N Pretend');
  assert.deepStrictEqual([f.bank, f.name, f.bps], ['ABSA', 'N PRETEND', ['BP-0907']]);
  assert.ok(P.canRecognise(f));
  assert.deepStrictEqual(P.refBps('bp-0939 and Bpoo42'), ['BP-0939', 'BP-0042'], 'the letter o as members type it');
  assert.strictEqual(P.canRecognise(P.lineFacts('Bpoo42 ATM DEPOSIT Town')), false, 'cash at an ATM: no payer to know again');
  assert.strictEqual(P.canRecognise({ bank: '', last4: '', name: '', ref: 'BP0907', bps: ['BP-0907'] }), false, 'a BP number alone');
});

test('2.27.2: the account digits are never read as a BP number ("****0123", "acc 0456"), so there is no false warning', () => {
  for (const [line, last4] of [['ABSA ****0123 N PRETEND', '0123'], ['ABSA acc 0456 N PRETEND', '0456'], ['ABSA a/c no: 0456 N Pretend', '0456'], ['ABSA ...0123 N Pretend', '0123']]) {
    const f = P.lineFacts(line);
    assert.deepStrictEqual([f.bank, f.last4, f.name, f.bps, f.ref], ['ABSA', last4, 'N PRETEND', [], 'N PRETEND'], line);
    assert.strictEqual(P.payerCheck(f, REG, 'BP-0939').warn, '', `${line}: the account pays for BP-0939, nothing else named`);
  }
  assert.deepStrictEqual(P.refBps('ABSA ****0123 N PRETEND'), [], 'refBps takes the masked digits out too');
  assert.deepStrictEqual(P.lineFacts('ABSA ****0123 Bp0907 N Pretend').bps, ['BP-0907'], 'a BP number written as one still counts');
  assert.deepStrictEqual(P.lineFacts('ABSA ****0123 0907 N Pretend').bps, ['BP-0907'], 'and a bare one that is not the account digits');
  assert.deepStrictEqual(P.refBps('0123 N Pretend', '0123'), [], 'the last digits on their own are skipped when known');
  assert.strictEqual(P.payerCheck(P.lineFacts('ABSA acc 0456 Bp0907 N Pretend'), REG, 'BP-0907').warn, 'Reference says BP-0907 but this account pays for BP-0939', 'the warning that helps stays');
});

test('the reference says BP-0907 but the register says this account pays for BP-0939: a warning, and no choice made', () => {
  const c = P.payerCheck(P.lineFacts('ABSA BANK Bp0907 N Pretend'), REG, 'BP-0907');
  assert.strictEqual(c.warn, 'Reference says BP-0907 but this account pays for BP-0939');
  assert.deepStrictEqual([c.known, c.pays, c.suggest], [true, ['BP-0939'], ['BP-0939']]);
  assert.strictEqual(P.payerCheck(P.lineFacts('ABSA N Pretend'), REG, 'BP-0907').warn, 'Recorded for BP-0907 but this account pays for BP-0939');
  assert.strictEqual(P.payerCheck(P.lineFacts('ABSA Bp0939 N Pretend'), REG, 'BP-0939').warn, '', 'reference and register agree');
  const unknown = P.payerCheck(P.lineFacts('FNB T Madeup Bp0911'), REG, 'BP-0911');
  assert.deepStrictEqual([unknown.known, unknown.warn, unknown.newPayer && unknown.newPayer.bank], [false, '', 'FNB'], 'an unknown payer: a new entry to suggest');
  assert.strictEqual(P.slipFacts({ payer: 'MR N PRETEND', reference: 'bp0907' }).name, 'N PRETEND', 'a title on the slip is not part of the name');
});

test('the backfill plan: only confirmed payments, for the member the money was confirmed for, never the one in the reference', () => {
  const payments = [
    { no: 'P-0958', bp: 'BP-0939', amount: 75, status: 'confirmed', paidOn: '2026-12-16' },
    { no: 'P-0959', bp: 'BP-0907', amount: 75, status: 'to-check', paidOn: '2026-12-16' },
    { no: 'P-0960', bp: 'BP-0911', amount: 75, status: 'confirmed', from: 'Bank statement: Bpoo42 ATM DEPOSIT Town' },
  ];
  const statementLines = [{ desc: 'ABSA BANK Bp0907 N Pretend', d: '2026-12-16', amount: 75, payNos: ['P-0958', 'P-0959'] }];
  const plan = P.backfillPlan({ payments, statementLines, payers: [], links: [] });
  assert.strictEqual(plan.suggestions.length, 1);
  const s = plan.suggestions[0];
  assert.deepStrictEqual([s.bp, s.payer.bank, s.payer.name, s.refSays, s.from[0].pay], ['BP-0939', 'ABSA', 'N PRETEND', ['BP-0907'], 'P-0958']);
  assert.deepStrictEqual(plan.counts, { payments: 2, lines: 2, slips: 0, unclear: 1, payers: 1, links: 1, already: 0, rejected: 0, waiting: 0, refDiffers: 1 });
  // Already in the register, or rejected before: never suggested again.
  assert.strictEqual(P.backfillPlan({ payments, statementLines, payers: REG }).counts.already, 1);
  assert.strictEqual(P.backfillPlan({ payments, statementLines, links: [{ key: s.key, status: 'rejected' }] }).counts.rejected, 1);
  assert.strictEqual(P.linkKey(s.ident, 'BP-0939'), s.key, 'the same payer and member: the same key');
});

test('a buddy who helped once is never suggested as the member\'s payer, from the slip or the bank line', () => {
  const pay = { no: 'P-0970', bp: 'BP-0939', amount: 75, status: 'confirmed', paidOn: '2026-12-20', robotRead: { payer: 'Z Sample', bank: 'FNB' } };
  const deposits = [{ payNo: 'P-0970', desc: 'FNB Z Sample Bp0939', date: '2026-12-20', amount: 75 }];
  assert.ok(P.backfillPlan({ payments: [pay], deposits }).suggestions.length > 0, 'an ordinary payment is learned from');
  const b = P.backfillPlan({ payments: [{ ...pay, buddy: 'Zanele Sample' }], deposits });
  assert.deepStrictEqual([b.suggestions.length, b.counts.lines, b.counts.slips], [0, 0, 0]);
});

/* ---------- the server, with a small in-memory store ---------- */

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', A = 'a@test.local', L = 'l@test.local';
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const asRobot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL } }, data: { sid: SID, ...data } });
const links = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/payerLinks/`)).map(([, d]) => d);
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${L}`]: { email: L, name: 'Admin L', role: 'limited', popia: { version: '2' } },
    [`${S}/payments/P-0958`]: { no: 'P-0958', bp: 'BP-0939', amount: 75, status: 'confirmed', paidOn: '2026-12-16' },
    [`${S}/statementLines/k1`]: { desc: 'ABSA BANK Bp0907 N Pretend', d: '2026-12-16', amount: 75, payNos: ['P-0958'] },
    [`${S}/payments/P-0961`]: { no: 'P-0961', bp: 'BP-0911', amount: 75, status: 'confirmed', paidOn: '2026-12-17' },
    [`${S}/payments/P-0962`]: { no: 'P-0962', bp: 'BP-0911', amount: 75, status: 'confirmed', paidOn: '2026-12-18' },
    // 2.27.2: a payment recorded from a bank line, waiting for a check. Its reference names BP-0907; the money is for BP-0939.
    [`${S}/calls/L-0907`]: { id: 'L-0907', amount: 75, open: true, openedAt: new Date(Date.now() - 48 * 36e5) },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0939`]: { bp: 'BP-0939', name: 'Made', surname: 'Up', status: 'active', credit: 0, regFee: { status: 'paid' }, calls: {} },
    [`${S}/payments/P-0970`]: { no: 'P-0970', bp: 'BP-0939', amount: 75, items: ['L-0907'], paidOn: '2026-12-18', status: 'to-check', receivedAt: new Date(Date.now() - 36e5),
      from: 'Bank statement: FNB T Madeup Bp0907', recordedBy: OWNER, recordedVia: 'robot' },
    [`${S}/deposits/line1`]: { id: 'line1', date: '2026-12-18', desc: 'FNB T Madeup Bp0907', amount: 75, status: 'assigned', bp: 'BP-0939', payNo: 'P-0970' },
  };
  env.db = memDb(docs);
});

test('the robot suggests a link and reads the register; it can never confirm or reject one', async () => {
  const r = await adminPayerSuggest(asRobot({ bp: 'BP-0939', payer: { bank: 'ABSA', name: 'N Pretend' }, from: { kind: 'statement', ref: 'ABSA BANK Bp0907 N Pretend', pay: 'P-0958' } }));
  assert.strictEqual(r.saved, true);
  assert.deepStrictEqual(links().map((l) => [l.status, l.bp, l.robot]), [['suggested', 'BP-0939', true]]);
  assert.strictEqual((await adminPayers(asRobot({}))).suggestions.length, 1);
  await assert.rejects(adminPayerDecide(asRobot({ key: r.key, decision: 'confirm' })), /Claude \(the robot\) cannot do this/);
  await assert.rejects(adminPayerSave(asRobot({ op: 'add', bp: 'BP-0939', payer: { bank: 'ABSA', name: 'N Pretend' } })), /Claude \(the robot\) cannot do this/);
  await assert.rejects(adminPayerBackfill(asRobot({ dryRun: true })), /Claude \(the robot\) cannot do this/);
  assert.deepStrictEqual(links().map((l) => l.status), ['suggested'], 'still only a suggestion');
  assert.strictEqual(Object.keys(docs).filter((p) => p.startsWith(`${S}/payers/`)).length, 0, 'nothing in the register');
  await assert.rejects(adminPayers(as(L, {})), /full admin|Full admins|permission/i, 'limited admins do not see the register');
});

test('one full admin confirms: the payer is added with who confirmed it, when and where from; a rejected one is never made again', async () => {
  const { key } = await adminPayerSuggest(as(A, { bp: 'BP-0939', payer: { bank: 'ABSA', name: 'N Pretend' }, from: { kind: 'statement', ref: 'ABSA BANK Bp0907 N Pretend', pay: 'P-0958' } }));
  const done = await adminPayerDecide(as(A, { key, decision: 'confirm' }));
  assert.strictEqual(done.id, 'PY-0001');
  const p = docs[`${S}/payers/PY-0001`];
  assert.deepStrictEqual([p.bank, p.names, p.pays, p.links[0].confirmedBy, p.links[0].from.kind], ['ABSA', ['N PRETEND'], ['BP-0939'], 'Admin A', 'statement']);
  assert.ok(p.links[0].confirmedAt instanceof Date);
  await assert.rejects(adminPayerDecide(as(OWNER, { key, decision: 'reject' })), /already confirmed/);
  // Another suggestion, rejected: the same pair is not suggested again.
  const two = await adminPayerSuggest(as(A, { bp: 'BP-0911', payer: { bank: 'FNB', name: 'T Madeup' }, from: { kind: 'slip', ref: 'P-0961', pay: 'P-0961' } }));
  await adminPayerDecide(as(OWNER, { key: two.key, decision: 'reject', note: 'Not this member' }));
  const again = await adminPayerSuggest(as(A, { bp: 'BP-0911', payer: { bank: 'FNB', name: 'T Madeup' }, from: { kind: 'slip', ref: 'P-0962', pay: 'P-0962' } }));
  assert.strictEqual(again.saved, false);
  assert.ok(logs().some((l) => l.action === 'Payer link confirmed') && logs().some((l) => l.action === 'Payer link rejected'));
  // Taking a member off needs a reason; the old link is kept.
  await assert.rejects(adminPayerSave(as(A, { op: 'unlink', id: 'PY-0001', bp: 'BP-0939' })), /Say why/);
  await adminPayerSave(as(A, { op: 'unlink', id: 'PY-0001', bp: 'BP-0939', reason: 'Paid once for a friend' }));
  assert.deepStrictEqual([docs[`${S}/payers/PY-0001`].pays, docs[`${S}/payers/PY-0001`].removedLinks[0].why], [[], 'Paid once for a friend']);
});

test('the backfill: super admins only; the dry run counts and saves nothing; saving twice suggests nothing twice', async () => {
  await assert.rejects(adminPayerBackfill(as(A, { dryRun: true })), /Only a super admin/);
  const before = structuredClone(docs);
  const dry = await adminPayerBackfill(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual([dry.dryRun, dry.counts.links, dry.counts.refDiffers], [true, 1, 1]);
  assert.deepStrictEqual(docs, before, 'a dry run saves nothing');
  const saved = await adminPayerBackfill(as(OWNER, {}));
  assert.strictEqual(saved.counts.saved, 1);
  assert.deepStrictEqual(links().map((l) => [l.status, l.bp, l.refSays, l.backfill]), [['suggested', 'BP-0939', ['BP-0907'], true]]);
  assert.strictEqual((await adminPayerBackfill(as(OWNER, {}))).counts.saved, 0);
  assert.strictEqual(Object.keys(docs).filter((p) => p.startsWith(`${S}/payers/`)).length, 0, 'nothing linked until an admin confirms');
});

test('2.27.2: a suggestion must come from a confirmed payment for that same member; otherwise it is refused', async () => {
  const ask = (bp, from) => adminPayerSuggest(asRobot({ bp, payer: { bank: 'ABSA', name: 'N Pretend' }, from }));
  await assert.rejects(ask('BP-0939', { kind: 'statement', ref: 'ABSA BANK Bp0907 N Pretend' }), /confirmed payment this comes from/);
  await assert.rejects(ask('BP-0939', { kind: 'statement', pay: 'P-0999' }), /P-0999 was not found/);
  await assert.rejects(ask('BP-0939', { kind: 'statement', pay: 'P-0970' }), /P-0970 is not confirmed \(to check\)/);
  await assert.rejects(ask('BP-0907', { kind: 'statement', pay: 'P-0958' }), /P-0958 was confirmed for BP-0939, not BP-0907/);
  assert.deepStrictEqual(links(), [], 'nothing saved');
  const ok = await ask('BP-0939', { kind: 'statement', pay: 'p-0958' });
  assert.strictEqual(ok.saved, true);
  assert.deepStrictEqual(links().map((l) => [l.bp, l.from[0].pay, l.from[0].day]), [['BP-0939', 'P-0958', '2026-12-16']]);
});

test('2.27.2: the register learns only when a payment is confirmed, for the member it was confirmed for; an undo withdraws it', async () => {
  // While it waits for a check: the register says nothing about an unknown payer, and nothing is suggested.
  const note = await payerNote(SID, { name: 'Claude for Owner Person', email: OWNER, robot: true }, { kind: 'statement', text: 'FNB T Madeup Bp0907', bp: 'BP-0939' });
  assert.deepStrictEqual([note.known, note.warn], [false, '']);
  assert.deepStrictEqual(links(), [], 'no suggestion from a payment still waiting');
  // Admin A (not the owner Claude recorded it for) confirms it: one suggestion, for BP-0939, never BP-0907 from the reference.
  await adminDecidePayment(as(A, { no: 'P-0970', decision: 'confirmed' }));
  assert.deepStrictEqual(links().map((l) => [l.status, l.bp, l.payer.bank, l.payer.name, l.refSays, l.from[0].pay, l.robot]),
    [['suggested', 'BP-0939', 'FNB', 'T MADEUP', ['BP-0907'], 'P-0970', true]]);
  assert.ok(logs().some((l) => l.action === 'Payer link suggested' && /from P-0970, confirmed/.test(l.details)));
  assert.strictEqual(await payerLearn(SID, docs[`${S}/payments/P-0970`]), 0, 'never suggested twice');
  // The payment is undone: the suggestion that came only from it is withdrawn, and logged.
  assert.strictEqual(await payerUnlearn(SID, { name: 'Admin A', email: A }, 'P-0970', 'was undone'), 1);
  assert.deepStrictEqual(links().map((l) => [l.status, l.withdrawnWhy]), [['withdrawn', 'P-0970 was undone']]);
  assert.ok(logs().some((l) => l.action === 'Payer link withdrawn'));
  assert.strictEqual((await adminPayers(as(A, {}))).suggestions.length, 0, 'no longer in To do');
  // Confirmed again later: it may be suggested again.
  assert.strictEqual(await payerLearn(SID, { ...docs[`${S}/payments/P-0970`], status: 'confirmed' }), 1);
  assert.deepStrictEqual(links().map((l) => l.status), ['suggested']);
  // The undo code calls it (admindoubles undoPayment), and rejecting a payment does too (adminDecidePayment).
  assert.match(readFileSync(new URL('../../supabase/functions/api/lib/admindoubles.js', import.meta.url), 'utf8'), /await payerUnlearn\(sid, admin, no, 'was undone'\);/);
});

test('2.27.2: a suggestion made by 2.26.0 from a payment that is then rejected is withdrawn; one from two payments keeps the other', async () => {
  const two = { key: 'pl00000000000000aa', ident: 'FNB|n:T MADEUP', payer: { bank: 'FNB', last4: '', name: 'T MADEUP', ref: '' }, payerId: '', bp: 'BP-0939', status: 'suggested', by: 'Robot (payer check)', robot: true,
    from: [{ kind: 'statement', ref: 'x', pay: 'P-0970' }, { kind: 'statement', ref: 'y', pay: 'P-0958' }], refSays: [] };
  docs[`${S}/payerLinks/${two.key}`] = two;
  docs[`${S}/payerLinks/pl00000000000000bb`] = { ...two, key: 'pl00000000000000bb', bp: 'BP-0907', from: [{ kind: 'statement', ref: 'x', pay: 'P-0970' }] };
  await adminDecidePayment(as(A, { no: 'P-0970', decision: 'rejected', note: 'Not our money' }));
  assert.strictEqual(docs[`${S}/payerLinks/pl00000000000000bb`].status, 'withdrawn', 'it came only from the rejected payment');
  assert.deepStrictEqual([docs[`${S}/payerLinks/${two.key}`].status, docs[`${S}/payerLinks/${two.key}`].from.map((f) => f.pay)], ['suggested', ['P-0958']]);
  assert.deepStrictEqual(links().filter((l) => l.status === 'suggested').length, 1, 'nothing new is suggested from a rejected payment');
});
