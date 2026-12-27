// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Confirm asks for the bank line", end to end through the real server: with a saved statement that covers the paid date, a payment
// with no bank line is refused, then confirmed with its line (tied in the same save) or with a typed reason; one that the statement does not
// cover is confirmed with no question; one line never goes to two payments, also when two admins press at the same moment. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('confirmline');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const SU = client(), A = client(), R = client();
const S = `societies/${SID}`;

let bal = 100000;
const row = (d, inn, desc) => { bal += Math.round(inn * 100); return { d, in: inn, out: 0, fee: 0, bal: bal / 100, desc }; };
const ROWS = [row('2026-11-10', 75, 'PAYMENT RECEIVED BP0001 MADEUP'), row('2026-11-11', 75, 'PAYMENT RECEIVED BP0002 MADEUP'), row('2026-11-12', 75, 'PAYMENT RECEIVED INVENTED')];
const STATEMENT = { from: '2026-11-01', to: '2026-11-30', opening: 1000, closing: bal / 100, issues: [], lines: ROWS };
const pay = (no, bp, paidOn) => ({ no, bp, member: 'Made Up', items: ['L-0001'], amount: 75, paidOn, method: 'EFT / app', status: 'to-check', recordedBy: '', from: '0820000000', receivedAt: new Date(`${paidOn}T08:00:00Z`) });
const mem = (bp) => ({ bp, name: 'Made', surname: 'Up', cell: `08200000${bp.slice(-2)}`, status: 'active', joinedAt: new Date('2026-10-01T08:00:00Z'), regFee: { status: 'paid' }, calls: {}, credit: 0 });
const BPS = ['BP-0001', 'BP-0002', 'BP-0003', 'BP-0004', 'BP-0005'];

test.before(async () => {
  await seed({
    [S]: { name: 'Confirm Line Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, openedAt: new Date('2026-11-08T08:00:00Z'), due: new Date('2026-11-13T08:00:00Z') },
    ...Object.fromEntries(BPS.map((bp) => [`${S}/members/${bp}`, mem(bp)])),
    [`${S}/payments/P-0001`]: pay('P-0001', 'BP-0001', '2026-11-10'), [`${S}/payments/P-0002`]: pay('P-0002', 'BP-0002', '2026-11-20'),
    [`${S}/payments/P-0003`]: pay('P-0003', 'BP-0003', '2026-11-29'), [`${S}/payments/P-0004`]: pay('P-0004', 'BP-0004', '2026-11-12'), [`${S}/payments/P-0005`]: pay('P-0005', 'BP-0005', '2026-11-12'),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a);
  R.asRobot(LOCAL_TEST_KEY);
  await A.call('adminSaveBankLines', { sid: SID, statement: STATEMENT });
});
const confirm = (who, no, more = {}) => who.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed', ...more });
const keyOf = async (d) => (await listDocs(`${S}/bankLines`)).find((l) => l.d === d).key;

test('refused with the plain sentence, then confirmed with its bank line, tied in the same save', async () => {
  assert.match(await errOf(confirm(A, 'P-0001')), /^The statement to .*30 Nov.* covers this date, but this payment has no bank line\. Choose its line, or say why there is none\.$/);
  assert.strictEqual((await readDoc(`${S}/payments/P-0001`)).status, 'to-check');
  const { bank } = await A.call('adminPayHistory', { sid: SID, no: 'P-0001' }), key = await keyOf('2026-11-10');
  assert.deepStrictEqual([bank.lines[0].key, bank.lines[0].says, bank.lines.some((l) => l.d === '2026-11-11')], [key, 'names this member', false], 'the line of another member is not offered');
  assert.match(await errOf(confirm(A, 'P-0001', { lineKey: await keyOf('2026-11-11') })), /another member/);
  assert.match(await errOf(R.call('adminPayHistory', { sid: SID, no: 'P-0001' })), /Claude \(the robot\) cannot do this/);
  await confirm(A, 'P-0001', { lineKey: key });
  const t = await readDoc(`${S}/statementLines/${key}`);
  assert.deepStrictEqual([t.payNos, t.how, t.by], [['P-0001'], 'confirm', 'Admin A']);
  assert.strictEqual((await readDoc(`${S}/members/BP-0001`)).calls['L-0001'], 'paid');
});

test('no line: a typed reason, kept on the payment; the bank check still lists it as not seen', async () => {
  assert.match(await errOf(confirm(A, 'P-0002', { noLineWhy: 'no' })), /at least 10 letters/);
  await confirm(A, 'P-0002', { noLineWhy: 'The slip is real, the bank is late' });
  const p = await readDoc(`${S}/payments/P-0002`);
  assert.deepStrictEqual([p.status, p.noLine.why, p.noLine.by], ['confirmed', 'The slip is real, the bank is late', 'Admin A']);
  const { gap } = await A.call('adminBankGap', { sid: SID });
  assert.ok(JSON.stringify(gap.groups.find((g) => g.id === 'notSeen') || {}).includes('P-0002'));
});

test('a date the statement does not cover is confirmed with no question', async () => {
  await confirm(A, 'P-0003');
  assert.deepStrictEqual([(await readDoc(`${S}/payments/P-0003`)).status, (await readDoc(`${S}/payments/P-0003`)).noLine], ['confirmed', undefined]);
});

test('two admins choose the same line for two payments at the same moment: only one gets it', async () => {
  const key = await keyOf('2026-11-12');
  const r = await Promise.allSettled([confirm(A, 'P-0004', { lineKey: key }), confirm(SU, 'P-0005', { lineKey: key })]);
  assert.deepStrictEqual(r.map((x) => x.status).sort(), ['fulfilled', 'rejected']);
  const ps = await Promise.all(['P-0004', 'P-0005'].map((n) => readDoc(`${S}/payments/${n}`)));
  assert.deepStrictEqual(ps.map((p) => p.status).sort(), ['confirmed', 'to-check']);
  assert.deepStrictEqual((await readDoc(`${S}/statementLines/${key}`)).payNos, [ps.find((p) => p.status === 'confirmed').no]);
});
