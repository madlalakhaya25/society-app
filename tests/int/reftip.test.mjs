// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.70.0, the BP number as the bank reference, end to end through the real server: a member whose last bank line had no BP number
// is told so (yes or no, never the line's words), another member is not, the admins' list counts it for full admins only, and a
// limited admin and a member cannot read the list. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('reftip');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), L = client(), M1 = client(), M2 = client();
const S = `societies/${SID}`;
const today = new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
const member = (bp, name, cell) => ({ bp, name, surname: 'Madeup', cell, status: 'active', regFee: { status: 'paid' }, popia: { version: '2026-11' }, rules: { version: '2026-11-01' }, family: [] });
const pay = (no, bp) => ({ no, bp, amount: 75, paidOn: today, status: 'confirmed', method: 'EFT', items: [] });
const line = (key, desc, no, bp) => ({ key, d: today, desc, amount: 75, payNos: [no], bp, note: '', by: 'Admin A' });

test.before(async () => {
  await seed({
    [S]: { name: 'Ref Tip Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', rulesVersion: '2026-11-01' },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`${S}/members/BP-0001`]: member('BP-0001', 'Thandi', '0821110001'),
    [`${S}/members/BP-0002`]: member('BP-0002', 'Sipho', '0821110002'),
    [`${S}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`${S}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '5678') },
    [`${S}/payments/P-0001`]: pay('P-0001', 'BP-0001'), [`${S}/payments/P-0002`]: pay('P-0002', 'BP-0002'),
    [`${S}/statementLines/L00000000000000a1`]: line('L00000000000000a1', 'Payment Received: Zodwa Inventedpayer Acc ...4321', 'P-0001', 'BP-0001'),
    [`${S}/statementLines/L00000000000000a2`]: line('L00000000000000a2', 'Payment Received: Bp0002 S Madeup', 'P-0002', 'BP-0002'),
    [`${S}/bankLines/L00000000000000a1`]: { key: 'L00000000000000a1', d: today, desc: 'Payment Received: Zodwa Inventedpayer Acc ...4321', in: 75, out: 0, fee: 0, bal: 75 },
    [`${S}/bankLines/L00000000000000a2`]: { key: 'L00000000000000a2', d: today, desc: 'Payment Received: Bp0002 S Madeup', in: 75, out: 0, fee: 0, bal: 150 },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(L, E.l);
  M1.asMember((await M1.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821110001', code: '1234' })).token);
  M2.asMember((await M2.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821110002', code: '5678' })).token);
});

test('a member whose last bank line had no BP number is told yes, with nothing of the line; one whose line had it is told no', async () => {
  const r1 = await M1.call('memberRefTip', {});
  assert.deepStrictEqual(r1, { show: true, bp: 'BP-0001', no: 'P-0001' });
  assert.ok(!/Zodwa|Inventedpayer|4321|Received/.test(JSON.stringify(r1)));
  assert.deepStrictEqual(await M2.call('memberRefTip', {}), { show: false, bp: 'BP-0002' });
});

test('the reminder list: full admins only, with counts and the share, never a line\'s words', async () => {
  const r = await A.call('adminRefTips', { sid: SID });
  assert.deepStrictEqual(r.rows.map((x) => [x.bp, x.lines, x.without, x.lastHad]), [['BP-0001', 1, 1, false]]);
  assert.deepStrictEqual([r.share.now.lines, r.share.now.bp, r.share.now.pct], [2, 1, 50]);
  assert.ok(!/Zodwa|Inventedpayer|4321/.test(JSON.stringify(r)));
  assert.match(await errOf(L.call('adminRefTips', { sid: SID })), /full admin|not allowed|only/i);
  assert.ok(await errOf(M1.call('adminRefTips', { sid: SID })));
});
