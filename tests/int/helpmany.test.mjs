// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.62.0, through the real API: one payment helps two families' Help to finish; confirmed, each family gets its own gift; undone
// (asked by one full admin, approved by another), both gifts go back and both families ask the member again; the money check adds up
// before and after. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, PDF } from './helpers.mjs';

const SID = newSid('helpmany');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client(), M1 = client();
const S = `societies/${SID}`;
const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const member = (n) => ({ bp: `BP-${String(n).padStart(4, '0')}`, name: `Member${n}`, surname: 'Manytest', cell: `08212398${String(n).padStart(2, '0')}`, status: 'active', joinedAt: new Date('2026-06-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, credit: 0, family: [], calls: n <= 10 ? { 'L-0001': 'paid', 'L-0002': 'paid' } : {} });
const death = (n, person) => ({
  [`${S}/calls/L-000${n}`]: { id: `L-000${n}`, amount: 1350, open: false, person, requestNo: `C-000${n}`, openedAt: ago(20), closedAt: ago(10) },
  [`${S}/requests/C-000${n}`]: { no: `C-000${n}`, bp: 'BP-0012', status: 'approved', callId: `L-000${n}`, person, claimant: 'Member12 Manytest' },
});

test.before(async () => {
  // Two made-up deaths, R1,350 each so the numbers stay small: 10 of 12 members paid each (R13,500): R1,500 missing for each family.
  const docs = {
    [S]: { name: 'Many Test', regFee: 0, levy: 75, payout: 15000, maxMembers: 20, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', super: true },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    ...death(1, 'Gogo Manytest'), ...death(2, 'Baba Manytest'),
  };
  for (let n = 1; n <= 12; n++) docs[`${S}/members/BP-${String(n).padStart(4, '0')}`] = member(n);
  docs[`${S}/private/codes/members/BP-0001`] = { hash: await codeHash(SID, 'BP-0001', '1234') };
  await seed(docs);
  for (const [who, email] of [[A, E.a], [B, E.b]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  M1.asMember((await M1.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821239801', code: '1234' })).token);
  await A.call('adminBoost', { sid: SID, op: 'on', why: 'WhatsApp poll, made up: 9 yes' });
  await B.call('adminBoost', { sid: SID, op: 'start', no: 'C-0001' }); // R30 each (at most R30)
  await B.call('adminBoost', { sid: SID, op: 'start', no: 'C-0002' }); // R20 each (R50 in 30 days at most)
});

test('one payment helps two families: confirmed, both asks get their help; undone, both come back; the money check adds up', async () => {
  await M1.call('acceptPopia', { agree: true }).catch(() => {});
  const asks = (await M1.call('memberBoost', { op: 'see' })).asks;
  assert.deepStrictEqual(asks.map((a) => [a.no, a.amount]), [['C-0001', 30], ['C-0002', 20]]);
  const { payNo, helps } = await M1.call('submitPayment', { rid: `r-many-${tag}`, amount: 50, paidOn: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), method: 'EFT',
    file: { type: 'application/pdf', data: PDF }, helps: ['C-0001', 'C-0002'], boost: 'C-0001' });
  assert.deepStrictEqual(helps, { 'C-0001': 30, 'C-0002': 20 });
  const seen = await M1.call('memberBoost', { op: 'see' });
  assert.deepStrictEqual([seen.asks, seen.checking.map((x) => [x.no, x.amount])], [[], [['C-0001', 30], ['C-0002', 20]]]);
  // The member reads their payment with what it helps (and nothing else of the record).
  assert.deepStrictEqual((await M1.read({ path: `${S}/payments/${payNo}` })).data.helps, ['C-0001', 'C-0002']);

  await A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  const [b1, b2, p, m] = await Promise.all([readDoc(`${S}/boosts/C-0001`), readDoc(`${S}/boosts/C-0002`), readDoc(`${S}/payments/${payNo}`), readDoc(`${S}/members/BP-0001`)]);
  assert.deepStrictEqual([b1.given, b1.gifts['BP-0001'].via, b2.given, b2.gifts['BP-0001'].via], [30, payNo, 20, payNo]);
  assert.deepStrictEqual([(await readDoc(`${S}/requests/C-0001`)).boost.given, (await readDoc(`${S}/requests/C-0002`)).boost.given], [30, 20]);
  assert.deepStrictEqual([p.applied.boost, p.applied.helps, m.credit], [50, { 'C-0001': 30, 'C-0002': 20 }, 0]);
  const ok = async () => {
    const { check } = await A.call('adminMoneyCheck', { sid: SID, run: true });
    const x = Object.fromEntries(check.checks.map((c) => [c.id, c]));
    return [x.boost.status, x.credit.status, x.ledger.status];
  };
  assert.deepStrictEqual(await ok(), ['ok', 'ok', 'ok']);

  // The undo: one full admin asks, a different one approves; both gifts go back first, then the payment is undone.
  const dry = await A.call('adminUndoPayment', { sid: SID, no: payNo, dryRun: true });
  assert.deepStrictEqual(dry.helpBack, [{ no: 'C-0001', amount: 30 }, { no: 'C-0002', amount: 20 }]);
  const asked = await A.call('adminUndoPayment', { sid: SID, no: payNo, reason: 'Made up: the slip was for another payment' });
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await B.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  const [c1, c2, q, m2] = await Promise.all([readDoc(`${S}/boosts/C-0001`), readDoc(`${S}/boosts/C-0002`), readDoc(`${S}/payments/${payNo}`), readDoc(`${S}/members/BP-0001`)]);
  assert.deepStrictEqual([q.status, c1.given, c1.gifts, c2.given, c2.gifts, m2.credit], ['undone', 0, {}, 0, {}, 0]);
  assert.deepStrictEqual((await M1.call('memberBoost', { op: 'see' })).asks.map((a) => a.no), ['C-0001', 'C-0002'], 'both families ask again');
  assert.deepStrictEqual(await ok(), ['ok', 'ok', 'ok']);
});
