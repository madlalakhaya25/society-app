// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.58.0, Bank vs app R2, end to end through the real server: one bank line split across two members (each share a payment waiting
// for a check, then confirmed by a different admin; the line is explained to the cent), and money out with the wrong amount corrected
// to its bank line (asked by one full admin, approved by a different one, with a new ledger entry; the first entry stays). Claude (the
// robot) can do neither. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('bankfix');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client();
const S = `societies/${SID}`;

let bal = 100000;
const row = (d, inn, out, desc) => { bal += Math.round(inn * 100) - Math.round(out * 100); return { d, in: inn, out, fee: 0, bal: bal / 100, desc }; };
const ROWS = [row('2026-12-02', 225, 0, 'PAYMENT RECEIVED FOR TWO MADEUP'), row('2026-12-09', 0, 380, 'TRANSFER PRINTING MADEUP')];
const STATEMENT = { from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: bal / 100, issues: [], lines: ROWS };
const member = (n) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Bankfixtest', cell: `08212398${String(n).padStart(2, '0')}`, status: 'active',
  joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0, family: [] });

test.before(async () => {
  await seed({
    [S]: { name: 'Bank Fix Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/members/BP-0001`]: member(1), [`${S}/members/BP-0002`]: member(2),
    // Printing typed as R400; the bank shows R380.
    [`${S}/others/M-0003`]: { no: 'M-0003', dir: 'out', amount: 400, day: '2026-12-09', reason: 'Printing', bankRef: 'PRINT', status: 'confirmed', recordedBy: 'Admin A' },
    [`${S}/ledger/oth-M-0003`]: { id: 'oth-M-0003', dir: 'out', kind: 'other', amount: 400, cents: true, day: '2026-12-09', ref: 'M-0003' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a);
  R.asRobot(LOCAL_TEST_KEY);
  await A.call('adminSaveBankLines', { sid: SID, statement: STATEMENT });
});

const keyOf = async (amount) => (await listDocs(`${S}/bankLines`)).find((l) => l.in === amount || l.out === amount).key;
const gap = async () => (await A.call('adminBankGap', { sid: SID })).gap;

test('split: one line, two members; the shares must add up; a different admin confirms each; the line is explained', async () => {
  const key = await keyOf(225);
  assert.match(await errOf(A.call('adminBankSplit', { sid: SID, key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0002', amount: 140 }] })), /add up to R215\.00, but the bank line is R225\.00/);
  assert.match(await errOf(R.call('adminBankSplit', { sid: SID, key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0002', amount: 150 }] })), /Claude \(the robot\) cannot do this/);
  const r = await A.call('adminBankSplit', { sid: SID, key, parts: [{ bp: 'BP-0001', amount: 75 }, { bp: 'BP-0002', amount: 150 }] });
  assert.strictEqual(r.payNos.length, 2);
  const ps = await Promise.all(r.payNos.map((n) => readDoc(`${S}/payments/${n}`)));
  assert.deepStrictEqual(ps.map((p) => [p.bp, p.amount, p.status]), [['BP-0001', 75, 'to-check'], ['BP-0002', 150, 'to-check']]);
  assert.deepStrictEqual((await readDoc(`${S}/statementLines/${key}`)).payNos, r.payNos);
  assert.ok((await gap()).groups.find((x) => x.id === 'waiting').rows.some((x) => x.keys.includes(key)));
  for (const no of r.payNos) {
    assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed' })), /different admin|recorded/i);
    await SU.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed' });
  }
  const g = await gap();
  assert.ok(!g.groups.some((x) => x.fix && x.rows.some((y) => y.keys.includes(key))), 'R225 in the bank, R75 + R150 in the app');
  assert.strictEqual(g.sum, g.apart);
});

test('money out with the wrong amount: one full admin asks, a different one approves; a new entry, the first stays', async () => {
  const key = await keyOf(380), st = '2026-12-01_2026-12-20';
  assert.match(await errOf(R.call('adminOtherCorrect', { sid: SID, no: 'M-0003', how: 'correct', amount: 380, key, st, reason: 'The bank shows R380' })), /Claude \(the robot\) cannot do this/);
  const asked = await A.call('adminOtherCorrect', { sid: SID, no: 'M-0003', how: 'correct', amount: 380, key, st, reason: 'The bank shows R380' });
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  const e = await readDoc(`${S}/ledger/oth-M-0003-fix1`);
  assert.deepStrictEqual([e.kind, e.dir, e.amount, e.line], ['otherFix', 'out', -20, key]);
  assert.strictEqual((await readDoc(`${S}/ledger/oth-M-0003`)).amount, 400, 'the first entry is never changed');
  assert.ok(await readDoc(`${S}/fixRuns/${asked.no}`), 'made once');
  const g = await gap();
  assert.deepStrictEqual(g.groups.filter((x) => x.fix).map((x) => x.id), [], 'bank and app agree');
  assert.strictEqual(g.apart, 0);
  assert.ok((await listDocs(`${S}/log`)).every((x) => !/MADEUP|PRINTING/.test(JSON.stringify(x))), 'numbers only in the log');
});
