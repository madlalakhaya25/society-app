// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Reverse a payment", end to end through the real server and the real database: a payment the usual undo leaves to be done by
// hand (a joining fee, a part, money paid ahead that was used for a closed contribution) is previewed, asked by a super admin, approved
// by a different full admin, and recorded again. The ledger nets to R0 for it, and the entries that were there stay. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('reverse');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const SU = client(), A = client(), B = client(), R = client();
const S = `societies/${SID}`, D = (s) => new Date(s);
const mem = (bp, more = {}) => ({ bp, name: 'Made', surname: 'Up', cell: `08200000${bp.slice(-2)}`, status: 'active', joinedAt: D('2026-10-01T08:00:00Z'), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], popia: { version: '2026-11' }, family: [], ...more });
const pay = (no, bp, amount, items, more = {}) => ({ no, bp, member: 'Made Up', items, amount, paidOn: '2026-11-20', method: 'EFT', status: 'to-check', receivedAt: D('2026-11-20T10:00:00Z'), ...more });
const call = (id, day, open) => ({ id, amount: 75, open, person: 'Invented Person', openedAt: D(`${day}T08:00:00Z`), due: D('2027-12-01T08:00:00Z') });

test.before(async () => {
  await seed({
    [S]: { name: 'Reverse Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/calls/L-0001`]: call('L-0001', '2026-11-08', true), [`${S}/calls/L-0002`]: call('L-0002', '2026-11-09', true),
    [`${S}/members/BP-0001`]: mem('BP-0001', { regFee: { status: 'unpaid', due: D('2026-11-28T08:00:00Z') } }),
    [`${S}/members/BP-0002`]: mem('BP-0002'), [`${S}/members/BP-0003`]: mem('BP-0003'), [`${S}/members/BP-0004`]: mem('BP-0004'),
    [`${S}/payments/P-0001`]: pay('P-0001', 'BP-0001', 65, ['REG']),
    [`${S}/payments/P-0002`]: pay('P-0002', 'BP-0002', 50, ['L-0001']),
    [`${S}/payments/P-0003`]: pay('P-0003', 'BP-0003', 150, ['L-0001']),
    [`${S}/payments/P-0004`]: pay('P-0004', 'BP-0004', 75, ['L-0001']),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b);
  R.asRobot(LOCAL_TEST_KEY);
  for (const no of ['P-0001', 'P-0002', 'P-0003', 'P-0004']) await A.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed' });
});

const doc = (p) => readDoc(`${S}/${p}`);
const see = (who, no) => who.call('adminReversePreview', { sid: SID, no });
const ask = (who, no) => who.call('adminReversePayment', { sid: SID, no, reason: 'Recorded for the wrong member', memberWhy: 'other' });
const decide = (who, no) => who.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' });
const entriesOf = async (no) => (await listDocs(`${S}/ledger`)).filter((e) => e.ref === no);
/** Reversed: undone with its steps, two entries that net to R0, and the first one as it was. */
async function reversed(no, was) {
  const p = await doc(`payments/${no}`), list = await entriesOf(no);
  assert.deepStrictEqual([p.status, p.undoneBy, p.reversed.steps.length > 0], ['undone', 'Super Person, approved by Admin B', true]);
  assert.deepStrictEqual([list.length, list.reduce((x, e) => x + (e.dir === 'in' ? 1 : -1) * e.amount, 0)], [2, 0]);
  assert.deepStrictEqual(list.find((e) => e.id === was.id), was);
}

test('the preview: super admins only, and nothing is saved', async () => {
  assert.match(await errOf(see(A, 'P-0001')), /super admin/i);
  assert.match(await errOf(see(R, 'P-0001')), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(ask(R, 'P-0001')), /Claude \(the robot\) cannot do this/);
  const m = await doc('members/BP-0001'), r = await see(SU, 'P-0001');
  assert.deepStrictEqual([r.ok, r.usual, r.after.owes.find((o) => o.no === 'REG')], [true, false, { no: 'REG', amount: 65 }]);
  assert.deepStrictEqual([await doc('members/BP-0001'), (await doc('payments/P-0001')).status], [m, 'confirmed']);
});

test('a joining fee: asked, refused for the one who asked, approved by another full admin; then recorded again', async () => {
  const [was] = await entriesOf('P-0001'), f = await ask(SU, 'P-0001');
  assert.match(await errOf(decide(SU, f.no)), /You asked for this yourself/);
  await decide(B, f.no);
  await reversed('P-0001', was);
  const m = await doc('members/BP-0001');
  assert.deepStrictEqual([m.regFee.status, m.regFee.paymentNo, m.credit], ['unpaid', undefined, 0]);
  await seed({ [`${S}/payments/P-0011`]: pay('P-0011', 'BP-0001', 65, ['REG'], { paidOn: '2026-11-21' }) });
  await A.call('adminDecidePayment', { sid: SID, no: 'P-0011', decision: 'confirmed' });
  assert.strictEqual((await doc('members/BP-0001')).regFee.status, 'paid');
});

test('a part of a contribution: only its share comes off', async () => {
  const [was] = await entriesOf('P-0002');
  assert.deepStrictEqual((await doc('members/BP-0002')).part, { 'L-0001': 50 });
  await decide(B, (await ask(SU, 'P-0002')).no);
  await reversed('P-0002', was);
  assert.deepStrictEqual((await doc('members/BP-0002')).part || {}, {});
});

test('money paid ahead that was used for a contribution closed since: owed again, kept owing, and money paid ahead is R0', async () => {
  const [was] = await entriesOf('P-0003');
  assert.deepStrictEqual((await doc('members/BP-0003')).calls, { 'L-0001': 'paid', 'L-0002': 'credit' });
  await seed({ [`${S}/calls/L-0002`]: call('L-0002', '2026-11-09', false) });
  // Two admins press Approve at the same moment: it is made once.
  const f = await ask(SU, 'P-0003'), both = await Promise.allSettled([decide(B, f.no), decide(A, f.no)]);
  assert.strictEqual(both.filter((r) => r.status === 'fulfilled').length, 1);
  const p = await doc('payments/P-0003'), m = await doc('members/BP-0003'), list = await entriesOf('P-0003');
  assert.deepStrictEqual([p.status, list.length, list.find((e) => e.id === was.id)], ['undone', 2, was]);
  assert.deepStrictEqual([m.calls, m.credit, m.arrears['L-0002'].amount], [{}, 0, 75]);
});

test('refused: the usual undo works for it, or it is in a joining fees group', async () => {
  assert.match(await errOf(ask(SU, 'P-0004')), /The usual undo works for P-0004/);
  await seed({ [`${S}/payments/P-0004`]: { ...(await doc('payments/P-0004')), joinGroup: 'JF-0001' } });
  assert.match((await see(SU, 'P-0004')).refuse, /in the joining fees group JF-0001/);
  assert.match(await errOf(ask(SU, 'P-0004')), /in the joining fees group JF-0001/);
});
