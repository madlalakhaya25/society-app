// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.59.0, Bank vs app R3, end to end through the real server: a statement from Capitec's CSV file (read on the phone by
// web/admin/bankcsv.js) is kept and the app ties the certain line by itself; a member's cellphone number in a reference is only likely;
// a CSV whose balances do not add up is refused before anything is sent and again by the server; Claude suggests a tie with its reason
// (it can never ask, approve or tie), a person sends it, and a different full admin approves it in one tap; the payer memory learns
// from it, is never readable from a browser or by Claude, and is forgotten by a full admin. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { parseCsvStatement } from '../../web/admin/bankcsv.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { memoryKey } from '../../supabase/functions/api/lib/payers.js';

const SID = newSid('bankr3');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const SU = client(), A = client(), B = client(), R = client();
const S = `societies/${SID}`;

// Capitec's layout, newest first, invented rows: R1,000.00 to start.
const CSV = `Nr,Account,Posting Date,Transaction Date,Description,Original Description,Parent Category,Category,Money In,Money Out,Fee,Balance
5,9999,12/12/2026,12/12/2026,Payment,Immediate Payment Capitec T Inventedson,Income,Other,75.00,,,"1,375.00"
4,9999,06/12/2026,06/12/2026,Transfer,Transfer Printing Invented,Transfers,Other,,-400.00,,"1,300.00"
3,9999,04/12/2026,04/12/2026,Payment,Payment Received 082 555 0101,Income,Other,75.00,,,"1,700.00"
2,9999,03/12/2026,03/12/2026,Payment,Payment Received Somebody Else,Income,Other,550.00,,,"1,625.00"
1,9999,02/12/2026,02/12/2026,Payment,Payment Received Bp0001 T Inventedson,Income,Other,75.00,,,"1,075.00"
`;
const pay = (no, bp, amount, paidOn) => ({ no, bp, amount, paidOn, status: 'confirmed', method: 'EFT', items: [] });
const PAYS = [pay('P-0001', 'BP-0001', 75, '2026-12-02'), pay('P-0002', 'BP-0002', 75, '2026-12-04'), pay('P-0003', 'BP-0003', 550, '2026-12-03'), pay('P-0005', 'BP-0001', 75, '2026-12-12')];
const parsed = parseCsvStatement(CSV);
const keyOf = (d) => lineKey(parsed.lines.find((l) => l.d === d));

test.before(async () => {
  await seed({
    [S]: { name: 'Bank R3 Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0002', n: 'Nandi', s: 'Madeup', c: '0825550101' }] },
    ...Object.fromEntries(PAYS.map((p) => [`${S}/payments/${p.no}`, p])),
    ...Object.fromEntries(PAYS.map((p) => [`${S}/ledger/pay-${p.no}`, { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp }])),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b);
  R.asRobot(LOCAL_TEST_KEY);
});

test('a CSV whose balances do not add up is refused on the phone, and by the server if it is sent anyway', async () => {
  assert.ok(!parsed.error, parsed.error);
  const bad = parseCsvStatement(CSV.replace('"1,700.00"', '"1,701.00"'));
  assert.match(bad.error, /^Row 4 \(4 Dec 2026\) does not add up/);
  const forced = { ...parsed, lines: parsed.lines.map((l) => (l.d === '2026-12-04' ? { ...l, in: 76 } : l)) };
  assert.match(await errOf(A.call('adminSaveBankLines', { sid: SID, statement: forced })), /does not add up/);
  assert.strictEqual((await listDocs(`${S}/bankLines`)).length, 0);
});

test('the CSV is kept; the app ties the certain line and learns its payer; the cellphone line and the memory line are only likely', async () => {
  const r = await A.call('adminSaveBankLines', { sid: SID, statement: parsed });
  assert.deepStrictEqual([r.lines, r.saved, r.tied], [5, 5, 1]);
  assert.deepStrictEqual((await readDoc(`${S}/statementLines/${keyOf('2026-12-02')}`)).payNos, ['P-0001']);
  const mem = await readDoc(`${S}/payerMemory/${memoryKey('INVENTEDSON T')}`);
  assert.strictEqual(mem.bps['BP-0001'].n, 1);
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  assert.strictEqual(g.sum, g.apart);
  const likely = g.ties.filter((t) => t.tier === 'likely');
  const cell = likely.find((t) => t.keys.includes(keyOf('2026-12-04'))), memo = likely.find((t) => t.keys.includes(keyOf('2026-12-12')));
  assert.deepStrictEqual([cell.payNos, cell.strong, memo.payNos, memo.strong], [['P-0002'], true, ['P-0005'], true]);
  assert.match(cell.why, /cellphone number in the reference/);
  assert.ok(!/0825550101|082 555/.test(JSON.stringify(g.ties)), 'no cellphone number in the ties');
  assert.ok(memo.mem && memo.mem.bp === 'BP-0001');
  // Nobody reads the memory from a browser, and Claude cannot list or forget it.
  assert.match(await errOf(A.read({ path: `${S}/payerMemory/${memoryKey('INVENTEDSON T')}` })), /permissions/);
  assert.match(await errOf(R.call('adminPayerMemory', { sid: SID })), /Claude \(the robot\) cannot do this/);
  assert.ok(!(await listDocs(`${S}/log`)).some((x) => /Inventedson|INVENTEDSON|0825550101/.test(x.details)), 'logs: numbers only');
});

test('Claude suggests a tie with its reason; it cannot ask or approve; a person sends it; a different full admin approves', async () => {
  const line = keyOf('2026-12-03');
  const s = await R.call('adminTieAsk', { sid: SID, ties: [{ keys: [line], payNos: ['P-0003'], why: 'same amount R550 and date 3 Dec as the slip' }] });
  assert.strictEqual(s.suggested, 1);
  assert.strictEqual((await listDocs(`${S}/fixes`)).length, 0, 'no fix asked by Claude');
  for (const fn of ['adminAutoTie', 'adminTiePutBack', 'adminFixDecide']) {
    assert.match(await errOf(R.call(fn, { sid: SID, key: line, no: 'F-0001', decision: 'confirmed' })), /Claude \(the robot\) cannot do this/, fn);
  }
  const g = await A.call('adminBankGap', { sid: SID });
  assert.deepStrictEqual(g.suggest.map((x) => [x.keys, x.payNos, x.why]), [[[line], ['P-0003'], 'same amount R550 and date 3 Dec as the slip']]);
  const asked = await A.call('adminTieAsk', { sid: SID, ties: [{ keys: [line], payNos: ['P-0003'] }], reason: 'Bank vs app: Claude suggested it' });
  assert.ok(asked.waiting);
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const ok = await B.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  assert.strictEqual(ok.result.tied, 1);
  const t = await readDoc(`${S}/statementLines/${line}`);
  assert.deepStrictEqual([t.payNos, t.how], [['P-0003'], 'admins']);
  assert.deepStrictEqual((await A.call('adminBankGap', { sid: SID })).suggest, [], 'it leaves the queue');
  // Nothing about the money changed.
  assert.deepStrictEqual((await listDocs(`${S}/payments`)).map((p) => p.status), ['confirmed', 'confirmed', 'confirmed', 'confirmed']);
});

test('a full admin forgets a payer the app learned wrongly; the line is no longer suggested from it', async () => {
  const key = memoryKey('INVENTEDSON T');
  const list = await A.call('adminPayerMemory', { sid: SID });
  assert.deepStrictEqual(list.rows.find((x) => x.key === key).bps.map((b) => b.bp), ['BP-0001']);
  assert.ok(list.rows.some((x) => x.bps.some((b) => b.bp === 'BP-0003')), 'it learned from the tie two admins approved too');
  await A.call('adminPayerForget', { sid: SID, key, bp: 'BP-0001' });
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  assert.ok(g.ties.every((t) => !t.mem), 'no tie from the memory now');
  assert.ok((await listDocs(`${S}/log`)).some((x) => x.action === 'Payer memory forgotten' && /BP-0001/.test(x.details)));
});
