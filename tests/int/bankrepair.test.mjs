// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.40.0: the bulk bank-line repair end to end, through the real server. Claude (the robot) suggests rows and reads the slips of
// confirmed payments not seen in the bank; a super admin checks them again (the dry run) and asks; the asker cannot approve; when
// the records change, approving changes nothing; a different full admin approves; the robot can never apply. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('bankrepair');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client();
const S = `societies/${SID}`;
const DAY = 864e5, NOW = Date.now();
const day = (n) => new Date(NOW - n * DAY + 2 * 36e5).toISOString().slice(0, 10);
const LA = 'L00000000000000a1', LB = 'L00000000000000b2', LC = 'L00000000000000c3';
const conf = (no, applied) => ({ no, bp: 'BP-0001', amount: 75, items: applied.paid.length ? applied.paid : ['ADV1'], paidOn: day(10), method: 'EFT', status: 'confirmed', decidedBy: 'Admin A',
  receivedAt: new Date(NOW - 10 * DAY), file: `${S}/payments/${no}/${no}.pdf`, applied: { credit: 0, short: {}, roundup: 0, ...applied } });
const paysL1 = { paid: ['L-0001'], parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } };
const ahead = { paid: [], credit: 75, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } };
const line = (key, payNos) => ({ key, d: day(10), desc: 'MADE UP PAYER 75', amount: 75, payNos, bp: 'BP-0001', note: '', by: 'Admin A' });

test.before(async () => {
  await seed({
    [S]: { name: 'Bank Repair Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/stats/statements`]: { list: [{ from: day(30), to: day(1), opening: 1000, closing: 2000 }] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Pretend Person', openedAt: new Date(NOW - 12 * DAY), due: new Date(NOW - 7 * DAY) },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Member1', surname: 'Banktest', cell: '0821239001', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' },
      popia: { version: '2026-11' }, family: [], credit: 75, calls: { 'L-0001': 'paid' }, creditLog: [{ amount: 75, reason: 'Paid R75 in advance (P-0102)', ref: 'P-0102', at: new Date(NOW - 10 * DAY) }] },
    // P-0101 paid L-0001; its bank line LA is tied to P-0105 (which has LB too). P-0102 is the same money as P-0101. P-0103's line LC is on P-0106.
    [`${S}/payments/P-0101`]: conf('P-0101', paysL1),
    [`${S}/payments/P-0102`]: conf('P-0102', ahead),
    [`${S}/payments/P-0103`]: conf('P-0103', paysL1),
    [`${S}/payments/P-0105`]: conf('P-0105', paysL1),
    [`${S}/payments/P-0106`]: conf('P-0106', paysL1),
    [`${S}/ledger/pay-P-0102`]: { id: 'pay-P-0102', dir: 'in', kind: 'payment', amount: 75, cents: true, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 }, day: day(10), ref: 'P-0102', bp: 'BP-0001', at: new Date(NOW - 10 * DAY) },
    [`${S}/statementLines/${LA}`]: line(LA, ['P-0105']),
    [`${S}/statementLines/${LB}`]: line(LB, ['P-0105']),
    [`${S}/statementLines/${LC}`]: line(LC, ['P-0106']),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a);
  R.asRobot(LOCAL_TEST_KEY);
});

const ROWS = [
  { kind: 'move', payNo: 'P-0101', lineKey: LA, fromPayNo: 'P-0105', toPayNo: 'P-0101', evidence: 'same line R75, ref BP-0001' },
  { kind: 'move', payNo: 'P-0103', lineKey: LC, fromPayNo: 'P-0106', toPayNo: 'P-0103', evidence: 'line R75 tied to P-0106 by mistake' },
  { kind: 'undo', payNo: 'P-0102', sameAs: 'P-0101', evidence: 'same slip as P-0101, one bank line R75' },
];

test('the robot reads only the slips of confirmed payments on the bank list; any other confirmed payment is refused', async () => {
  const q = await R.call('adminRobotBankQueue', { sid: SID });
  assert.deepStrictEqual(q.payments.map((p) => p.no), ['P-0101', 'P-0102', 'P-0103']);
  assert.ok(q.payments.every((p) => p.proofs.length === 1 && p.proofs[0].ext === '.pdf'), 'each with its slip (a short link)');
  assert.ok(!/Member1|Banktest|MADE UP/.test(JSON.stringify(q)), 'no names');
  const before = await readDoc(`${S}/payments/P-0101`);
  await R.call('adminRobotSuggest', { sid: SID, kind: 'payment', no: 'P-0101', fields: { amount: 75, date: day(10), reference: 'BP0001' }, confidence: 'high' });
  const { robotRead, ...rest } = await readDoc(`${S}/payments/P-0101`);
  assert.strictEqual(robotRead.amount, 75);
  assert.deepStrictEqual(rest, before, 'only the read is saved on a confirmed payment');
  assert.match(await errOf(R.call('adminRobotSuggest', { sid: SID, kind: 'payment', no: 'P-0105', fields: { amount: 75 } })), /not on the "Confirmed payments seen in the bank" list/);
  assert.match(await errOf(R.call('adminFileLink', { sid: SID, path: `${S}/payments/P-0105/P-0105.pdf` })), /Claude \(the robot\) cannot do this/);
});

test('the robot suggests rows; it cannot check, ask, drop or approve', async () => {
  const r = await R.call('adminBankRepairSuggest', { sid: SID, rows: ROWS });
  assert.deepStrictEqual(r.saved.sort(), [`move-${LA}-P-0101`, `move-${LC}-P-0103`, 'undo-P-0102']);
  assert.strictEqual((await readDoc(`${S}/bankRepairs/undo-P-0102`)).robot, true);
  for (const fn of ['adminBankRepair', 'adminBankRepairDrop', 'adminFixDecide']) {
    assert.match(await errOf(R.call(fn, { sid: SID, dryRun: true, id: 'undo-P-0102', reason: 'robot tries', no: 'F-0001', decision: 'confirmed' })), /Claude \(the robot\) cannot do this/, fn);
  }
});

test('dry run, ask, the asker refused, records changed refused, then a different full admin approves', async () => {
  assert.match(await errOf(A.call('adminBankRepair', { sid: SID, dryRun: true })), /Only a super admin/);
  const dry = await SU.call('adminBankRepair', { sid: SID, dryRun: true });
  assert.deepStrictEqual(dry.okRows.map((x) => x.id), [`move-${LA}-P-0101`, `move-${LC}-P-0103`, 'undo-P-0102']);
  assert.deepStrictEqual([dry.okRows[1].notSeen, dry.okRows[2].took], [true, 75]);
  assert.deepStrictEqual((await readDoc(`${S}/statementLines/${LA}`)).payNos, ['P-0105'], 'the dry run saves nothing');

  const asked = await SU.call('adminBankRepair', { sid: SID, reason: 'Nightly bank check' });
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.match(await errOf(SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);

  await seed({ [`${S}/statementLines/${LC}`]: { payNos: ['P-0105'] } }, true);
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /The records changed since this was asked.*Nothing was changed/);
  assert.strictEqual((await readDoc(`${S}/payments/P-0102`)).status, 'confirmed');
  await seed({ [`${S}/statementLines/${LC}`]: { payNos: ['P-0106'] } }, true);

  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual([r.moved.map((m) => `${m.from}>${m.to}`), r.undone.map((u) => u.no), r.skipped], [['P-0105>P-0101', 'P-0106>P-0103'], ['P-0102'], []]);
  const la = await readDoc(`${S}/statementLines/${LA}`);
  assert.deepStrictEqual([la.payNos, la.moved[0].repair], [['P-0101'], `move-${LA}-P-0101`]);
  assert.deepStrictEqual((await readDoc(`${S}/statementLines/${LB}`)).payNos, ['P-0105']);
  const p = await readDoc(`${S}/payments/P-0102`);
  assert.deepStrictEqual([p.status, p.undonePair, (await readDoc(`${S}/members/BP-0001`)).credit], ['undone', 'P-0101', 0]);
  for (const id of [`move-${LA}-P-0101`, `move-${LC}-P-0103`, 'undo-P-0102']) assert.strictEqual((await readDoc(`${S}/bankRepairs/${id}`)).status, 'done', id);
  const log = await listDocs(`${S}/log`);
  assert.strictEqual(log.filter((x) => x.action === 'Moved a bank statement line to another payment').length, 2);
  assert.strictEqual(log.filter((x) => x.action === 'Repair: bank lines moved and undone').length, 1);
  // Checked again: nothing left to ask.
  const again = await SU.call('adminBankRepair', { sid: SID, dryRun: true });
  assert.deepStrictEqual(again.okRows, []);
  assert.match(await errOf(SU.call('adminBankRepair', { sid: SID, reason: 'Once more' })), /Nothing to ask for/);
});
