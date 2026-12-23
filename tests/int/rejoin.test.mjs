// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A member who left is brought back with the same BP number: every contribution missed while away is owed, and support
// stays on hold until it is all paid. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('rejoin');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), L = client();
const member = (bp, extra) => ({ bp, name: 'Nomsa', surname: 'Backtest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-09-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Rejoin Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11' },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Helper', role: 'limited' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: false, person: 'Gogo One', amount: 75, openedAt: new Date('2026-11-01'), due: new Date('2026-11-05'), closedAt: new Date('2026-11-10T10:00:00Z'), removedAtClose: ['BP-0001'] },
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', open: false, person: 'Gogo Two', amount: 75, openedAt: new Date('2026-11-15'), due: new Date('2026-11-20'), closedAt: new Date('2026-11-25T10:00:00Z') },
    [`societies/${SID}/calls/L-0003`]: { id: 'L-0003', open: true, person: 'Gogo Three', amount: 75, openedAt: new Date('2026-12-01'), due: new Date('2030-01-01') },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', { status: 'left', leftAt: new Date('2026-11-10T10:00:00Z'), leftReason: 'Did not pay (L-0001 not paid)', family: [{ id: 'f1', name: 'Zodwa Backtest', role: 'dependent', relationship: 'Child', addedAt: new Date('2026-09-02') }] }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002'),
  });
  for (const [who, e] of [[A, E.a], [L, E.l]]) { who.asAdmin(await adminToken(e)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
});

test('someone who left owing money is never added again as a new member', async () => {
  await seed({ [`societies/${SID}/members/BP-0003`]: member('BP-0003', { cell: '0821230003', status: 'left', leftAt: new Date('2026-11-10T10:00:00Z') }) });
  assert.match(await errOf(A.call('adminAddMember', { sid: SID, name: 'Nomsa', surname: 'Backtest', cell: '0821230003' })), /BP-0003 \(Nomsa Backtest\) left owing R75.*Bring back/);
  assert.deepStrictEqual(await client().call('joinSociety', { sid: SID, name: 'Nomsa', surname: 'Backtest', cell: '0821230003' }), { bp: 'BP-0003', already: true, left: true });
});

test('a member who left is brought back and owes what they missed, on hold until paid', async () => {
  const back = (who, bp, reason) => who.call('adminMember', { sid: SID, bp, op: 'back', data: { reason } });
  assert.match(await errOf(back(L, 'BP-0001', 'Explained why she could not be reached')), /full admin/i);
  assert.match(await errOf(back(A, 'BP-0001', '')), /Say why/);
  assert.match(await errOf(back(A, 'BP-0002', 'Explained')), /Only a member who left/);
  const r = await back(A, 'BP-0001', 'Explained why she could not be reached');
  assert.deepStrictEqual(r.owes, [{ id: 'L-0001', amount: 75 }, { id: 'L-0002', amount: 75 }]);
  const m = await readDoc(`societies/${SID}/members/BP-0001`);
  assert.deepStrictEqual([m.status, m.leftAt, m.onHold.callId, Object.keys(m.arrears).sort()], ['active', undefined, 'L-0002', ['L-0001', 'L-0002']]);
  assert.strictEqual(m.pastLeaving[0].reason, 'Did not pay (L-0001 not paid)');
  // The whole family waits 30 days again from the day they came back; the day added stays (waiting.js).
  const f1 = m.family[0];
  assert.deepStrictEqual([!!f1.backAt, m.pastLeaving[0].familyWaits, String(f1.addedAt.$date || f1.addedAt).slice(0, 10)], [true, true, '2026-09-02']);
  const owed = (await A.call('adminOwed', { sid: SID, bp: 'BP-0001' })).owed.map((o) => o.no);
  assert.deepStrictEqual(owed, ['L-0001', 'L-0002', 'L-0003']);
  assert.match(await errOf(back(A, 'BP-0001', 'Again')), /Only a member who left/);
});
