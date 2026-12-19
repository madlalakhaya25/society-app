// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: the payer register. Claude (the robot) only suggests a link; one full admin confirms or rejects it. A reference that names
// one member while the register says the account pays for another is a warning, never a choice. All names and numbers are made up.
import test from 'node:test';
import assert from 'node:assert';
import * as P from '../../supabase/functions/api/lib/payers.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { adminPayers, adminPayerSuggest, adminPayerDecide, adminPayerBackfill, adminPayerSave } from '../../supabase/functions/api/lib/adminpayers.js';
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
  };
  env.db = memDb(docs);
});

test('the robot suggests a link and reads the register; it can never confirm or reject one', async () => {
  const r = await adminPayerSuggest(asRobot({ bp: 'BP-0939', payer: { bank: 'ABSA', name: 'N Pretend' }, from: { kind: 'statement', ref: 'ABSA BANK Bp0907 N Pretend' } }));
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
  const { key } = await adminPayerSuggest(as(A, { bp: 'BP-0939', payer: { bank: 'ABSA', name: 'N Pretend' }, from: { kind: 'statement', ref: 'ABSA BANK Bp0907 N Pretend' } }));
  const done = await adminPayerDecide(as(A, { key, decision: 'confirm' }));
  assert.strictEqual(done.id, 'PY-0001');
  const p = docs[`${S}/payers/PY-0001`];
  assert.deepStrictEqual([p.bank, p.names, p.pays, p.links[0].confirmedBy, p.links[0].from.kind], ['ABSA', ['N PRETEND'], ['BP-0939'], 'Admin A', 'statement']);
  assert.ok(p.links[0].confirmedAt instanceof Date);
  await assert.rejects(adminPayerDecide(as(OWNER, { key, decision: 'reject' })), /already confirmed/);
  // Another suggestion, rejected: the same pair is not suggested again.
  const two = await adminPayerSuggest(as(A, { bp: 'BP-0911', payer: { bank: 'FNB', name: 'T Madeup' }, from: { kind: 'slip', ref: 'P-0961' } }));
  await adminPayerDecide(as(OWNER, { key: two.key, decision: 'reject', note: 'Not this member' }));
  const again = await adminPayerSuggest(as(A, { bp: 'BP-0911', payer: { bank: 'FNB', name: 'T Madeup' }, from: { kind: 'slip', ref: 'P-0962' } }));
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
