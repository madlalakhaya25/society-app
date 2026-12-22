// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.0, help to finish (boost.js), through the real API: off until a super admin switches it on with the vote; a full admin checks
// and starts it; a member gives from money paid ahead in one tap, another with a payment an admin confirms; members cannot read it;
// the money check still adds up. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, PDF } from './helpers.mjs';

const SID = newSid('boost');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), C = client(), M1 = client(), M2 = client(), M3 = client();
const S = `societies/${SID}`;
const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const member = (n, extra = {}) => ({ bp: `BP-${String(n).padStart(4, '0')}`, name: `Member${n}`, surname: 'Boosttest', cell: `08212397${String(n).padStart(2, '0')}`, status: 'active', joinedAt: new Date('2026-06-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, credit: 0, family: [], calls: n <= 10 ? { 'L-0001': 'paid' } : {}, ...extra });

test.before(async () => {
  const docs = {
    [S]: { name: 'Boost Test', regFee: 0, levy: 75, payout: 15000, maxMembers: 20, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', super: true },
    [`${S}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    // The late Gogo Boosttest: R1,350 each so the numbers stay small. 10 of 12 members paid (R13,500): R1,500 is missing.
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 1350, open: false, person: 'Gogo Boosttest', requestNo: 'C-0001', openedAt: ago(20), closedAt: ago(10) },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0012', status: 'approved', callId: 'L-0001', person: 'Gogo Boosttest', claimant: 'Member12 Boosttest' },
  };
  for (let n = 1; n <= 12; n++) docs[`${S}/members/BP-${String(n).padStart(4, '0')}`] = member(n);
  docs[`${S}/members/BP-0001`] = member(1, { credit: 50, creditLog: [{ amount: 50, reason: 'Paid R50 in advance (made up)', by: 'Admin C', at: ago(3) }] });
  for (const n of [1, 2, 12]) docs[`${S}/private/codes/members/BP-${String(n).padStart(4, '0')}`] = { hash: await codeHash(SID, `BP-${String(n).padStart(4, '0')}`, '1234') };
  await seed(docs);
  for (const [who, email] of [[A, E.a], [C, E.c]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  for (const [who, n] of [[M1, 1], [M2, 2], [M3, 12]]) who.asMember((await who.call('memberSignIn', { sid: SID, bp: `BP-${String(n).padStart(4, '0')}`, cell: `08212397${String(n).padStart(2, '0')}`, code: '1234' })).token);
});

test('off until a super admin switches it on with the vote; a full admin checks, then starts it', async () => {
  assert.match(await errOf(C.call('adminBoost', { sid: SID, op: 'start', no: 'C-0001' })), /off/);
  assert.deepStrictEqual((await M1.call('memberBoost', { op: 'see' })).asks, []);
  assert.match(await errOf(C.call('adminBoost', { sid: SID, op: 'on', why: 'WhatsApp poll, 5 to 12 January: 9 yes' })), /Only a super admin/);
  await A.call('adminBoost', { sid: SID, op: 'on', why: 'WhatsApp poll, 5 to 12 January: 9 yes' });
  assert.deepStrictEqual((await readDoc(S)).boost, { on: true });
  const ck = await C.call('adminBoost', { sid: SID, op: 'check', no: 'C-0001' });
  assert.deepStrictEqual([ck.short, ck.asked, ck.each], [1500, 11, 30]);
  await C.call('adminBoost', { sid: SID, op: 'start', no: 'C-0001' });
  assert.match(await errOf(A.call('adminBoost', { sid: SID, op: 'start', no: 'C-0001' })), /once per death/);
});

test('members: the family\'s own member is not asked; one gives from money paid ahead, one with a payment; nobody reads the record', async () => {
  assert.deepStrictEqual((await M3.call('memberBoost', { op: 'see' })).asks, [], 'the family\'s own member');
  const ask = (await M1.call('memberBoost', { op: 'see' })).asks[0];
  assert.deepStrictEqual([ask.no, ask.person, ask.amount, ask.credit], ['C-0001', 'Gogo B.', 30, true]);
  const g = await M1.call('memberBoost', { op: 'give', no: 'C-0001' });
  assert.deepStrictEqual([g.amount, g.credit], [30, 20]);
  assert.match(await errOf(M1.call('memberBoost', { op: 'give', no: 'C-0001' })), /already helped/);
  assert.match(await errOf(M1.read({ path: `${S}/boosts/C-0001` })), /permissions/);
  assert.match(await errOf(M1.read({ path: `${S}/requests/C-0001` })), /permissions/);

  await M2.call('acceptPopia', { agree: true }).catch(() => {});
  const { payNo } = await M2.call('submitPayment', { rid: `r-boost-${tag}`, amount: 30, paidOn: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), method: 'EFT', file: { type: 'application/pdf', data: PDF }, boost: 'C-0001' });
  assert.strictEqual((await readDoc(`${S}/boosts/C-0001`)).given, 30, 'not given before an admin confirms it');
  await A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  const b = await readDoc(`${S}/boosts/C-0001`), m2 = await readDoc(`${S}/members/BP-0002`);
  assert.deepStrictEqual([b.given, b.givers, b.gifts['BP-0002'].via, m2.credit, m2.onHold || null], [60, 2, payNo, 0, null]);
  assert.strictEqual((await readDoc(`${S}/requests/C-0001`)).boost.given, 60);
  assert.strictEqual((await readDoc(`${S}/ledger/pay-${payNo}`)).amount, 30, 'the payment is in the ledger as usual');
});

test('admins see asked and given; the money check adds up', async () => {
  const row = (await A.call('adminBoost', { sid: SID, op: 'see' })).list[0];
  assert.deepStrictEqual([row.no, row.state, row.each, row.asked, row.given, row.givers, row.back], ['C-0001', 'open', 30, 11, 60, 2, 0]);
  const { check } = await A.call('adminMoneyCheck', { sid: SID, run: true });
  const x = Object.fromEntries(check.checks.map((c) => [c.id, c]));
  assert.deepStrictEqual([x.boost.status, x.credit.status, x.ledger.status], ['ok', 'ok', 'ok']);
});
