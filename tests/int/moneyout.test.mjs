// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0: money out from the bank statement, booked in the ledger, end to end through the real server. Claude (the robot) saves the
// money-out lines and suggests bookings; a super admin checks them again (the dry run) and asks; the asker cannot approve; a
// different full admin approves; each line is booked once; Fix the money lists it; the robot can never check, ask or approve.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

const SID = newSid('moneyout');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client();
const S = `societies/${SID}`;
const L = (d, out, fee, bal, desc) => { const l = { d, in: 0, out, fee, bal, desc }; return { ...l, key: lineKey(l) }; };
const COST = L('2026-12-03', 400, 0, 3000, 'TRANSFER PRINTING'), CHG = L('2026-12-15', 35.4, 0, 2900, 'MONTHLY SERVICE FEE'), PAY = L('2026-12-06', 1050, 0, 1850, 'IMMEDIATE PAYMENT MADE UP');

test.before(async () => {
  await seed({
    [S]: { name: 'Money Out Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-03', to: '2026-12-20', opening: 0, closing: 5000 }] },
    [`${S}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0003', status: 'paid', paidAmount: 1000, payoutFee: 0, paidAt: new Date('2026-12-06T10:00:00Z') },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a);
  R.asRobot(LOCAL_TEST_KEY);
});

const ROWS = [
  { kind: 'cost', lineKey: COST.key, amount: 400, reason: 'society cost printing' },
  { kind: 'charges', month: '2026-12', lines: [CHG.key], amount: 35.4, reason: 'monthly bank charges' },
  { kind: 'payoutFee', lineKey: PAY.key, request: 'C-0003', part: 0, amount: 50, reason: 'bank fee on the payment for C-0003' },
];

test('the robot saves the lines and suggests; it cannot check, drop, ask or approve', async () => {
  const sent = [COST, CHG, PAY].map(({ d, in: i, out, fee, bal, desc, key }) => ({ d, in: i, out, fee, bal, desc, key }));
  const s = await R.call('adminSaveOutLines', { sid: SID, lines: sent });
  assert.deepStrictEqual([s.saved, s.refused], [3, []]);
  assert.strictEqual((await readDoc(`${S}/bankOut/${COST.key}`)).robot, true);
  const r = await R.call('adminBookOutSuggest', { sid: SID, rows: ROWS });
  assert.strictEqual(r.saved.length, 3);
  assert.match(await errOf(A.call('adminBookOutSuggest', { sid: SID, rows: ROWS })), /Only a super admin/);
  for (const fn of ['adminBookOut', 'adminBookOutDrop', 'adminFixDecide', 'adminFixMoney']) {
    assert.match(await errOf(R.call(fn, { sid: SID, dryRun: true, id: r.saved[0], reason: 'robot tries', no: 'F-0001', decision: 'confirmed' })), /Claude \(the robot\) cannot do this/, fn);
  }
});

test('dry run, ask, the asker refused, then a different full admin approves: booked once, in the ledger, Fix the money says so', async () => {
  assert.match(await errOf(A.call('adminBookOut', { sid: SID, dryRun: true })), /Only a super admin/);
  const dry = await SU.call('adminBookOut', { sid: SID, dryRun: true });
  assert.deepStrictEqual([dry.okRows.length, dry.hand, dry.wait, dry.counts.open], [3, [], [], 3]);
  const fm = await SU.call('adminFixMoney', { sid: SID });
  assert.deepStrictEqual(fm.tools.filter((t) => t.id === 'moneyOut').map((t) => [t.count, t.ready]), [[3, 3]]);

  const asked = await SU.call('adminBookOut', { sid: SID, reason: 'Bank statement 3 Nov to 20 Dec' });
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.match(await errOf(SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.deepStrictEqual((await A.call('adminFixMoney', { sid: SID })).waiting.map((w) => [w.no, w.kind, w.mine]), [[asked.no, 'bookOut', false]]);

  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual([r.booked.length, r.total, r.skipped], [3, 485.4, []]);
  const fee = await readDoc(`${S}/ledger/bank-fee-C-0003`);
  assert.deepStrictEqual([fee.kind, fee.ref, fee.amount, fee.day, fee.dir], ['payout', 'C-0003', 50, '2026-12-06', 'out']);
  assert.ok((await readDoc(`${S}/bankOut/${COST.key}`)).booked.out);
  assert.strictEqual((await listDocs(`${S}/log`)).filter((x) => x.action === 'Money out booked').length, 3);
  // Checked again: nothing left to ask; the ledger's own check is fine with the bookings.
  const again = await SU.call('adminBookOut', { sid: SID, dryRun: true });
  assert.deepStrictEqual([again.okRows, again.counts.open], [[], 0]);
  assert.match(await errOf(SU.call('adminBookOut', { sid: SID, reason: 'Once more' })), /Nothing to ask for/);
  const led = await SU.call('adminLedger', { sid: SID });
  assert.ok(!((led.check && led.check.extra) || []).some((id) => /^bank-/.test(id)), 'booked entries are not extra');
});

// 2.42.1: two lines that together make up one other money entry booked by hand (Record other money) are already in the ledger.
test('lines that together are one other money entry: refused as a cost (person and robot) and shown under All clear', async () => {
  const G = [L('2026-11-23', 600, 0, 8400, 'TRANSFER MADE UP'), L('2026-11-23', 400, 0, 8000, 'TRANSFER MADE UP')];
  await seed({ [`${S}/others/M-0004`]: { no: 'M-0004', dir: 'out', amount: 1000, day: '2026-11-23', reason: 'Invented costs', status: 'confirmed' } });
  const s = await R.call('adminSaveOutLines', { sid: SID, lines: G.map(({ d, in: i, out, fee, bal, desc, key }) => ({ d, in: i, out, fee, bal, desc, key })) });
  assert.deepStrictEqual([s.saved, s.refused], [2, []]);
  const rows = G.map((l) => ({ kind: 'cost', lineKey: l.key, amount: l.out, reason: 'society cost' }));
  const r = await R.call('adminBookOutSuggest', { sid: SID, rows });
  assert.deepStrictEqual([r.saved, r.refused.map((x) => x.i)], [[], [0, 1]]);
  assert.match(r.refused[0].why, /^Already in the ledger as M-0004 \(R1,000, 2 bank lines\)/);
  const p = await SU.call('adminBookOutSuggest', { sid: SID, rows: [{ ...rows[0], reason: 'Printing' }] });
  assert.match(p.refused[0].why, /^Already in the ledger as M-0004/);
  const dry = await SU.call('adminBookOut', { sid: SID, dryRun: true });
  assert.deepStrictEqual([dry.counts.open, dry.counts.inLedger], [0, [{ no: 'M-0004', amount: 1000, day: '2026-11-23', lines: 2 }]]);
  const fm = await SU.call('adminFixMoney', { sid: SID });
  assert.ok(fm.clear.includes('Money out not in the ledger'));
  assert.deepStrictEqual(fm.clearNotes, ['Already in the ledger: M-0004 R1,000 (2 bank lines)']);
});
