// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.75.0, cash deposit slips, end to end through the real server: a statement with cash deposit lines and the app's cash deposit
// payments gives the right ties (automatic with the BP number, rule cd-ref with the rules version and numbers-only facts, and only while
// "Tie certain lines automatically" is on; likely, for two admins, with the depositor's name or the slip times in the bank's order), a
// "Bank deposit" (recorded from a statement line) is never a cash deposit, Put back stops the app tying the line again, a deposit
// slip's time, place and depositor are kept from "Read the proof", a payment sent as EFT whose slip is a deposit slip is asked about,
// and a full admin (never Claude, never for their own membership) sets it to a cash deposit.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('cashdep');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client();
const S = `societies/${SID}`;

let bal = 100000;
const row = (d, inn, out, fee, desc) => { bal += Math.round(inn * 100) - Math.round(out * 100) - Math.round(fee * 100); return { d, in: inn, out, fee, bal: bal / 100, desc }; };
const ROWS = [
  row('2026-12-03', 70, 0, 0, 'ATM CASH DEPOSIT BP0001'), // automatic: P-0001 (slip of 2 Dec, one day later; its own amount, so no other line fits it)
  row('2026-12-05', 75, 0, 0, 'CASH DEPOSIT'), // likely by the slip times: the earlier slip (P-0002, 09:12)
  row('2026-12-05', 0, 40, 0, 'TRANSFER PRINTING'),
  row('2026-12-05', 75, 0, 0, 'ATM CASH DEPOSIT'), // ... and the later one (P-0003, 15:40)
  row('2026-12-08', 150, 0, 0, 'CASH DEPOSIT PRETEND KHUMALO'), // likely by the depositor's name: P-0004
  row('2026-12-14', 60, 0, 0, 'CASH DEPOSIT INVENTED SIPHO'), // P-0007 is a "Bank deposit": never a cash deposit tie
];
const STATEMENT = { from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: bal / 100, issues: [], lines: ROWS };
const pay = (no, bp, amount, paidOn, method, more = {}) => ({ no, bp, amount, paidOn, status: 'confirmed', method, items: [], ...more });
const PAYS = [
  pay('P-0001', 'BP-0001', 70, '2026-12-02', 'Cash deposit', { proofRead: { amounts: [70], dates: ['2026-12-02'], times: ['10:00'], time: '10:00', kind: 'deposit' } }),
  pay('P-0002', 'BP-0002', 75, '2026-12-05', 'Cash deposit', { proofRead: { amounts: [75], dates: ['2026-12-05'], times: ['09:12'], time: '09:12', kind: 'deposit' } }),
  pay('P-0003', 'BP-0003', 75, '2026-12-05', 'Cash deposit', { robotRead: { amount: 75, date: '2026-12-05', time: '15:40', kind: 'deposit', confidence: 'high' } }),
  pay('P-0004', 'BP-0004', 150, '2026-12-08', 'Cash deposit', { proofRead: { amounts: [150], dates: ['2026-12-08'], kind: 'deposit', depositor: 'Pretend Khumalo' } }),
  pay('P-0005', 'BP-0005', 75, '2026-12-10', 'EFT', { status: 'to-check', file: `${S}/payments/P-0005/x.jpg` }),
  pay('P-0006', 'BP-0006', 75, '2026-12-10', 'EFT', { status: 'to-check' }),
  pay('P-0007', 'BP-0007', 60, '2026-12-14', 'Bank deposit', { proofRead: { amounts: [60], dates: ['2026-12-14'], kind: 'deposit', depositor: 'Invented Sipho' } }),
];

test.before(async () => {
  await seed({
    [S]: { name: 'Cash Deposit Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', bp: 'BP-0006' },
    [`${S}/stats/roster`]: { list: ['0001', '0002', '0003', '0004', '0005', '0006', '0007'].map((x) => ({ bp: `BP-${x}`, n: `Name${x.replace(/0/g, 'o')}`, s: `Madeup${x.replace(/0/g, 'o')}` })) },
    ...Object.fromEntries(PAYS.map((p) => [`${S}/payments/${p.no}`, p])),
    ...Object.fromEntries(PAYS.filter((p) => p.status === 'confirmed').map((p) => [`${S}/ledger/pay-${p.no}`, { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp }])),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a);
  R.asRobot(LOCAL_TEST_KEY);
});

test('switched off, the cash deposit rule ties nothing by itself: it waits for two admins', async () => {
  await SU.call('adminSetAutoTie', { sid: SID, on: false, reason: 'Checking cash deposits' });
  const r = await A.call('adminSaveBankLines', { sid: SID, statement: STATEMENT });
  assert.deepStrictEqual([r.lines, r.tied || 0], [6, 0]);
  assert.strictEqual((await listDocs(`${S}/statementLines`)).length, 0);
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  const t = g.ties.find((x) => x.payNos[0] === 'P-0001');
  assert.deepStrictEqual([t.rule, t.tier], ['cd-ref', 'likely']);
});

test('switched on: the app ties the BP line by itself, on the cash deposit rule, with its version and facts in numbers', async () => {
  await SU.call('adminSetAutoTie', { sid: SID, on: true });
  const r = await A.call('adminAutoTie', { sid: SID });
  assert.strictEqual(r.tied, 1);
  const ties = await listDocs(`${S}/statementLines`);
  assert.deepStrictEqual(ties.map((t) => [t.payNos, t.how, t.rule, t.ruleV]), [[['P-0001'], 'app', 'cd-ref', 3]]);
  assert.match(ties[0].note, /^Tied by the app: Cash deposit: same amount, 1 day from the slip, the BP number in the reference/);
  assert.deepStrictEqual(ties[0].facts, { bank: 7000, app: 7000, deposit: true, days: 1, ev: 'bp', bpInRef: true, ref: false, name: false, slipDate: true });
  assert.ok((await listDocs(`${S}/log`)).some((x) => x.action === 'Bank lines tied by the app' && /cash deposit: bp number or the slip reference, the only pair; rules version 3/.test(x.details)));
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  assert.deepStrictEqual(g.byApp.rows.map((x) => [x.refs, x.rule]), [[['P-0001'], 'cd-ref']], '"1 tied by the app", with its rule');
  // Nothing about the money changed.
  assert.deepStrictEqual((await listDocs(`${S}/payments`)).map((p) => p.status), ['confirmed', 'confirmed', 'confirmed', 'confirmed', 'to-check', 'to-check', 'confirmed']);
});

test('the slip times and the depositor\'s name give likely ties, for two admins; rows say "Cash deposit"', async () => {
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  const likely = g.ties.filter((t) => t.tier === 'likely');
  const keyOf = new Map(STATEMENT.lines.map((l, i) => [i, g.groups.flatMap((x) => x.rows).find((x) => x.d === l.d && Math.abs(x.amount) === Math.round(l.in * 100) && (x.desc || '') === l.desc)]));
  const byNo = new Map(likely.map((t) => [t.payNos[0], t]));
  assert.deepStrictEqual(['P-0002', 'P-0003', 'P-0004'].map((n) => byNo.get(n) && byNo.get(n).rule), ['cd-time', 'cd-time', 'cd-name']);
  assert.deepStrictEqual(byNo.get('P-0002').keys, keyOf.get(1).keys, 'the earlier slip, the earlier line');
  assert.deepStrictEqual(byNo.get('P-0003').keys, keyOf.get(3).keys);
  assert.deepStrictEqual(byNo.get('P-0004').keys, keyOf.get(4).keys);
  assert.ok(likely.filter((t) => /^cd-/.test(t.rule || '')).every((t) => t.cash && t.ruleV === 3));
  // The "Bank deposit" (recorded from a statement line) never gets a cash deposit tie, whatever its slip says.
  assert.ok(!g.ties.some((t) => t.payNos.includes('P-0007') && /^cd-/.test(t.rule || '')));
  assert.ok(!g.groups.flatMap((x) => x.rows).some((x) => (x.refs || []).includes('P-0007') && x.cash), 'nor the Cash deposit label');
  assert.ok(g.groups.flatMap((x) => x.rows).filter((x) => x.amount > 0 && /CASH/.test(x.desc || '') && !(x.refs || []).includes('P-0007')).every((x) => x.cash), 'cash rows are marked');
  // Claude sees numbers only: no line words, and the evidence of a tie holds no words either.
  const robot = await R.call('adminBankGap', { sid: SID });
  assert.ok(!/PRETEND|KHUMALO|CASH DEPOSIT/.test(JSON.stringify(robot)));
  // One admin asks, a different full admin approves.
  const asked = await A.call('adminTieAsk', { sid: SID, ties: likely.filter((t) => /^cd-/.test(t.rule || '')).map((t) => ({ keys: t.keys, payNos: t.payNos })), reason: 'Bank vs app: cash deposit slips' });
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const ok = await SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  assert.strictEqual(ok.result.tied, 3);
  const ties = await listDocs(`${S}/statementLines`);
  assert.deepStrictEqual(ties.map((t) => t.payNos[0]).sort(), ['P-0001', 'P-0002', 'P-0003', 'P-0004']);
});

test('Read the proof keeps a deposit slip\'s time, place and depositor, and asks about EFT once', async () => {
  const facts = { amounts: [75], dates: ['2026-12-10'], times: ['14:32'], time: '14:32', ref: 'BP0005', kind: 'deposit', where: 'ATM S1234!', depositor: 'N Madeup<b>' };
  const r = await SU.call('adminSaveProofFacts', { sid: SID, no: 'P-0005', facts });
  assert.strictEqual(r.askKind, true);
  const p = await readDoc(`${S}/payments/P-0005`);
  assert.deepStrictEqual([p.proofRead.time, p.proofRead.kind, p.proofRead.where, p.proofRead.depositor, p.proofRead.ref], ['14:32', 'deposit', 'ATM S1234', 'N Madeup b', 'BP0005']);
  // An EFT slip: not asked.
  assert.strictEqual((await SU.call('adminSaveProofFacts', { sid: SID, no: 'P-0006', facts: { amounts: [75], times: ['09:00'] } })).askKind, undefined);
});

test('a full admin sets EFT or cash deposit; never Claude, never for their own membership; logged; the money does not change', async () => {
  assert.match(await errOf(R.call('adminSetPayMethod', { sid: SID, no: 'P-0005', method: 'Cash deposit' })), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(A.call('adminSetPayMethod', { sid: SID, no: 'P-0006', method: 'Cash deposit' })), /BP-0006 is your own membership/);
  assert.match(await errOf(A.call('adminSetPayMethod', { sid: SID, no: 'P-0005', method: 'Cash to an admin' })), /Choose EFT or Cash deposit/);
  assert.match(await errOf(A.call('adminSetPayMethod', { sid: SID, no: 'P-0007', method: 'Cash deposit' })), /Only a payment sent as EFT or a cash deposit/);
  const before = await readDoc(`${S}/payments/P-0005`);
  assert.deepStrictEqual(await A.call('adminSetPayMethod', { sid: SID, no: 'P-0005', method: 'Cash deposit' }), { ok: true, method: 'Cash deposit' });
  const after = await readDoc(`${S}/payments/P-0005`);
  assert.deepStrictEqual([after.method, after.methodChecked.by, after.methodChecked.was, after.amount, after.status], ['Cash deposit', 'Admin A', 'EFT', before.amount, 'to-check']);
  // Answered: not asked again.
  assert.strictEqual((await SU.call('adminSaveProofFacts', { sid: SID, no: 'P-0005', facts: { amounts: [75], kind: 'deposit' } })).askKind, undefined);
  assert.ok((await listDocs(`${S}/log`)).some((x) => x.action === 'Payment method set' && /P-0005 BP-0005: EFT to Cash deposit/.test(x.details)));
});

test('Put back: the app never ties a cash deposit line again', async () => {
  const t = (await listDocs(`${S}/statementLines`)).find((x) => x.payNos[0] === 'P-0001');
  await SU.call('adminTiePutBack', { sid: SID, key: t.key });
  assert.strictEqual((await A.call('adminAutoTie', { sid: SID })).tied, 0);
  assert.ok(!(await listDocs(`${S}/statementLines`)).some((x) => x.key === t.key));
  const g = (await A.call('adminBankGap', { sid: SID })).gap;
  assert.ok(!g.ties.some((x) => x.keys.includes(t.key) && x.tier === 'certain'), 'only ever likely now');
});
