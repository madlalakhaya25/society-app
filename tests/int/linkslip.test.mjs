// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.102.0, "We already have this payment", against the local stack: recorded from the statement, then the member's slip. Linked when the
// member says so, or by an admin; saved as a normal payment in every other case. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, codeHash, listDocs, errOf, freshPdf } from './helpers.mjs';

const SID = newSid('linkslip');
const tag = SID.slice(-6), E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client();
const member = (n) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Linktest', cell: `082124100${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] });
const NS = [1, 2, 3, 4, 5, 6, 7];
const doc = (p) => readDoc(`societies/${SID}/${p}`), pay = (no) => doc(`payments/${no}`);
const mine = async (bp) => (await listDocs(`societies/${SID}/payments`)).filter((p) => p.bp === bp);
const M = {};

test.before(async () => {
  const docs = {
    [`societies/${SID}`]: { name: 'Link Test Society', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/private/counters`]: { nextPay: 0, nextBp: 8 },
  };
  for (const n of NS) { docs[`societies/${SID}/members/BP-000${n}`] = member(n); docs[`societies/${SID}/private/codes/members/BP-000${n}`] = { hash: await codeHash(SID, `BP-000${n}`, '1234') }; }
  await seed(docs);
  for (const [who, email] of [[A, E.a], [B, E.b]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  for (const n of NS) { M[n] = client(); M[n].asMember((await M[n].call('memberSignIn', { sid: SID, bp: `BP-000${n}`, cell: `082124100${n}`, code: '1234' })).token); }
});
const record = async (n, day) => (await A.call('adminRecordFromStatement', { sid: SID, bp: `BP-000${n}`, amount: 75, date: day, line: `${day} BP000${n} LINKTEST 75.00` })).payNo;
const slip = (n, day, more = {}) => M[n].call('submitPayment', { amount: 75, paidOn: day, method: 'EFT', file: freshPdf(), ...more });

test('the member says it is the same payment: the slip is on it, no second payment, the money stays; also once it is confirmed', async () => {
  const no = await record(1, '2026-12-05');
  await B.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed' });
  const before = await pay(no), who = await doc('members/BP-0001');
  // Their phone is told which payment has no slip, and nothing of the bank's words.
  const seen = (await M[1].read({ path: `societies/${SID}/payments/${no}` })).data;
  assert.strictEqual(seen.noSlip, true);
  assert.ok(!JSON.stringify(seen).includes('LINKTEST'));
  const rid = 'made-up-rid-link-0001', data = { amount: 75, paidOn: '2026-12-04', method: 'EFT', file: freshPdf(), sameAs: no, rid };
  const r = await M[1].call('submitPayment', data);
  assert.deepStrictEqual([r.payNo, r.linked, r.status], [no, true, 'confirmed']);
  assert.strictEqual((await M[1].call('submitPayment', data)).payNo, no, 'sent twice with a weak signal: the same answer');
  const after = await pay(no);
  for (const k of ['amount', 'items', 'plan', 'status', 'paidOn', 'receivedAt', 'decidedAt', 'applied']) assert.deepStrictEqual(after[k], before[k], k);
  assert.ok(after.file && after.fileHash && after.slipLink);
  assert.deepStrictEqual((await doc('members/BP-0001')).credit, who.credit);
  assert.strictEqual((await mine('BP-0001')).length, 1);
  assert.strictEqual((await listDocs(`societies/${SID}/log`)).filter((x) => x.action === 'Member sent the slip of a recorded payment').length, 1);
  assert.strictEqual((await M[1].read({ path: `societies/${SID}/payments/${no}` })).data.noSlip, undefined, 'it has a slip now: not asked again');
});

test('another payment, someone else\'s, one with a slip, another amount or date, an undone one: a normal payment to check, never refused', async () => {
  const own = await record(2, '2026-12-05'), theirs = await record(3, '2026-12-05');
  const normal = async (n, day, more, words) => { const r = await slip(n, day, more); assert.ok(!r.linked); const p = await pay(r.payNo); assert.strictEqual(p.status, 'to-check'); assert.match(p.checks, words); return r; };
  const no = await normal(2, '2026-12-05', { notSame: [own] }, new RegExp(`The member says this is not ${own}`));
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: no.payNo, decision: 'confirmed' })), /Doubles/);
  const other = await normal(2, '2026-12-05', { sameAs: theirs }, /not one of their payments/);
  assert.ok(!JSON.stringify(other).includes(theirs));
  await normal(2, '2026-12-05', { sameAs: own, amount: 150 }, /the amount or the date is not the same/);
  await normal(2, '2026-11-20', { sameAs: own }, /the amount or the date is not the same/);
  assert.strictEqual((await slip(3, '2026-12-06', { sameAs: theirs })).linked, true);
  await normal(3, '2026-12-06', { sameAs: theirs }, /it has a slip already/);
  assert.ok(!(await pay(own)).slipLink);
  await A.call('adminWithdrawPayment', { sid: SID, no: own, why: 'Recorded by mistake, invented' });
  await normal(2, '2026-12-05', { sameAs: own }, /it no longer counts/);
});

test('two slips sent at the same moment for one recorded payment: one is linked, the other is a payment to check', async () => {
  const no = await record(4, '2026-12-05');
  const out = await Promise.all([slip(4, '2026-12-05', { sameAs: no }), slip(4, '2026-12-05', { sameAs: no })]);
  assert.strictEqual(out.filter((r) => r.linked).length, 1);
  const rest = out.find((r) => !r.linked);
  assert.match((await pay(rest.payNo)).checks, /it has a slip already/);
});

test('an older app does not ask: an admin links the slip in To do, and the member never reads a payment that was not accepted', async () => {
  const to = await record(5, '2026-12-05');
  await B.call('adminDecidePayment', { sid: SID, no: to, decision: 'confirmed' });
  const { payNo: from } = await slip(5, '2026-12-08');
  const open = (await B.call('adminDoubles', { sid: SID })).open.filter((x) => x.bp === 'BP-0005');
  assert.deepStrictEqual(open.map((x) => x.link), [{ from, to }]);
  const far = await record(6, '2026-12-05');
  assert.match(await errOf(B.call('adminLinkSlip', { sid: SID, no: from, to: far })), /two different members/);
  assert.ok(await errOf(M[5].call('adminLinkSlip', { sid: SID, no: from, to })), 'never a member');
  const before = await pay(to), who = await doc('members/BP-0005');
  assert.deepStrictEqual(await B.call('adminLinkSlip', { sid: SID, no: from, to }), { ok: true });
  const closed = await pay(from), after = await pay(to);
  assert.deepStrictEqual([closed.status, closed.withdrawn.linkedTo, after.slipLink.from, after.file], ['withdrawn', to, from, closed.file]);
  for (const k of ['amount', 'items', 'status', 'paidOn', 'receivedAt', 'decidedAt']) assert.deepStrictEqual(after[k], before[k], k);
  assert.deepStrictEqual((await doc('members/BP-0005')).credit, who.credit);
  const seen = await M[5].read({ parent: `societies/${SID}/payments`, where: [['bp', '==', 'BP-0005']] });
  assert.deepStrictEqual(seen.docs.map((x) => [x.id, x.data.slipOf]), [[to, from]]);
  assert.deepStrictEqual((await B.call('adminDoubles', { sid: SID })).open.filter((x) => x.bp === 'BP-0005'), []);
  assert.match(await errOf(B.call('adminLinkSlip', { sid: SID, no: from, to })), /is closed already/);
});

test('both confirmed: refused, one is undone first; and a bank line whose slip waits says which payment it is', async () => {
  const to = await record(7, '2026-12-05'), { payNo: from } = await slip(7, '2026-12-05', { notSame: [to] });
  await A.call('adminDoubleKeep', { sid: SID, a: to, b: from, note: 'Two payments in the bank, invented', line: '05/12/2026 BP0007 75.00' });
  for (const no of [to, from]) await B.call('adminDecidePayment', { sid: SID, no, decision: 'confirmed' });
  assert.match(await errOf(B.call('adminLinkSlip', { sid: SID, no: from, to })), /is confirmed.*undo one of them first/);
  const late = await slip(6, '2026-12-15');
  assert.match(await errOf(A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0006', amount: 75, date: '2026-12-12', line: '2026-12-12 BP0006 LINKTEST 75.00' })),
    new RegExp(`already has ${late.payNo} for R75 \\(from the member, .*waiting for a check\\. This bank line may be that payment`));
});
