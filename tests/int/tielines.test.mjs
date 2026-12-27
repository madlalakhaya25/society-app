// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app, end to end through the real server: a statement is kept whole (refused when its lines do not add up), the app ties
// the certain lines itself, likely ties are asked for at once and approved by a different full admin in one tap (never the asker), Put
// back takes a tie off for good, and Claude (the robot) can only suggest. A tie never moves money. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('tielines');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client();
const S = `societies/${SID}`;

let bal = 100000;
const row = (d, inn, out, fee, desc) => { bal += Math.round(inn * 100) - Math.round(out * 100) - Math.round(fee * 100); return { d, in: inn, out, fee, bal: bal / 100, desc }; };
const ROWS = [
  row('2026-12-02', 75, 0, 0, 'PAYMENT RECEIVED BP0001 MADEUP'), // certain: P-0001
  row('2026-12-03', 75, 0, 0, 'PAYMENT RECEIVED N MADEUPNAME'), // likely: P-0002 (the name)
  row('2026-12-04', 150, 0, 0, 'PAYMENT RECEIVED BP0003 BP0004'), // likely: one line for P-0003 and P-0004
  row('2026-12-06', 0, 400, 0, 'TRANSFER PRINTING'),
];
const STATEMENT = { from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: bal / 100, issues: [], lines: ROWS };
const pay = (no, bp, amount, paidOn) => ({ no, bp, amount, paidOn, status: 'confirmed', method: 'EFT', items: [] });
const PAYS = [pay('P-0001', 'BP-0001', 75, '2026-12-02'), pay('P-0002', 'BP-0002', 75, '2026-12-04'), pay('P-0003', 'BP-0003', 75, '2026-12-04'), pay('P-0004', 'BP-0004', 75, '2026-12-04')];

test.before(async () => {
  await seed({
    [S]: { name: 'Tie Lines Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0002', n: 'Nandi', s: 'Madeupname' }] },
    ...Object.fromEntries(PAYS.map((p) => [`${S}/payments/${p.no}`, p])),
    ...Object.fromEntries(PAYS.map((p) => [`${S}/ledger/pay-${p.no}`, { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp }])),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a);
  R.asRobot(LOCAL_TEST_KEY);
});

test('a statement whose lines do not add up is refused; a whole one is kept and the app ties the certain line', async () => {
  const bad = { ...STATEMENT, lines: ROWS.map((l, i) => (i === 0 ? { ...l, in: 76 } : l)) };
  assert.match(await errOf(A.call('adminSaveBankLines', { sid: SID, statement: bad })), /does not add up/);
  assert.strictEqual((await listDocs(`${S}/bankLines`)).length, 0);
  assert.match(await errOf(R.call('adminSaveBankLines', { sid: SID, statement: STATEMENT })), /Claude \(the robot\) cannot do this/);
  const r = await A.call('adminSaveBankLines', { sid: SID, statement: STATEMENT });
  assert.deepStrictEqual([r.lines, r.saved, r.tied], [4, 4, 1]);
  const ties = await listDocs(`${S}/statementLines`);
  assert.deepStrictEqual(ties.map((t) => [t.payNos, t.how, t.by]), [[['P-0001'], 'app', 'The app']]);
  // Nothing about the money changed.
  assert.deepStrictEqual((await listDocs(`${S}/payments`)).map((p) => p.status), ['confirmed', 'confirmed', 'confirmed', 'confirmed']);
  assert.strictEqual((await listDocs(`${S}/ledger`)).length, 4);
});

test('the robot reads numbers only and only suggests; it cannot tie, approve or put back', async () => {
  const g = await R.call('adminBankGap', { sid: SID });
  assert.ok(!/MADEUP|PRINTING/.test(JSON.stringify(g)), 'no line words for Claude');
  const likely = g.gap.ties.filter((t) => t.tier === 'likely');
  assert.strictEqual(likely.length, 2);
  const s = await R.call('adminTieAsk', { sid: SID, ties: likely.map((t) => ({ keys: t.keys, payNos: t.payNos })) });
  assert.strictEqual(s.suggested, 2);
  assert.strictEqual((await listDocs(`${S}/fixes`)).length, 0, 'no fix asked');
  for (const fn of ['adminAutoTie', 'adminTiePutBack', 'adminFixDecide', 'adminBankKeys']) {
    assert.match(await errOf(R.call(fn, { sid: SID, key: likely[0].keys[0], no: 'F-0001', decision: 'confirmed' })), /Claude \(the robot\) cannot do this/, fn);
  }
});

test('likely ties: asked at once, the asker cannot approve, a different full admin approves in one tap', async () => {
  const g = await A.call('adminBankGap', { sid: SID });
  assert.match(g.gap.head.text, /^The bank has R[\d,]+\.\d\d more, the app has R[\d,]+\.\d\d more · Bank R[\d,]+\.\d\d · App R[\d,]+\.\d\d$/); // 2.103.0: both sides
  assert.strictEqual(g.gap.sum, g.gap.apart);
  const likely = g.gap.ties.filter((t) => t.tier === 'likely');
  const asked = await A.call('adminTieAsk', { sid: SID, ties: likely.map((t) => ({ keys: t.keys, payNos: t.payNos })), reason: 'Bank vs app, statement 1 to 20 Dec' });
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const ok = await SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  assert.deepStrictEqual([ok.result.tied, ok.result.lines], [2, 2]);
  const t = await readDoc(`${S}/statementLines/${likely[1].keys[0]}`);
  assert.deepStrictEqual([t.how, t.by], ['admins', 'Admin A, approved by Super Person']);
  assert.ok(await readDoc(`${S}/fixRuns/${asked.no}`), 'made once');
  // Every money-in line is tied now: what is left is the R400 money out.
  const after = (await A.call('adminBankGap', { sid: SID })).gap;
  assert.deepStrictEqual(after.groups.filter((x) => x.fix).map((x) => x.id), ['outBank']);
});

test('Put back takes a tie off, and the app never ties that line by itself again', async () => {
  const key = (await listDocs(`${S}/statementLines`)).find((t) => t.how === 'app').key;
  await A.call('adminTiePutBack', { sid: SID, key });
  assert.ok(!(await listDocs(`${S}/statementLines`)).some((t) => t.key === key), 'the tie is gone');
  assert.strictEqual((await readDoc(`${S}/bankLines/${key}`)).noAuto, true);
  assert.strictEqual((await A.call('adminAutoTie', { sid: SID })).tied, 0);
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  assert.ok(g.ties.some((x) => x.tier === 'likely' && x.keys.includes(key)), 'now likely, for two admins');
  assert.ok((await listDocs(`${S}/log`)).some((x) => x.action === 'Bank line put back'));
});
