// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.124.0: adminOwed says for which contribution the next hold check would put a member on hold (holdNext), also when money sent after the due
// time covers it and waits for a check; then the check itself does the same. Only for those who may see what a member owes. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('holdnext'), tag = SID.slice(-6), H = 36e5, D = 24 * H, NOW = Date.now(), DUE = NOW - 1 * D;
const A = client(), L = client(), E = { a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };
const member = (bp, extra) => ({ bp, name: 'Next', surname: 'Holdtest' + bp.slice(-1), cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });
const sent = (no, bp, at) => ({ [`societies/${SID}/payments/${no}`]: { no, bp, member: 'Next Holdtest', amount: 75, items: ['L-0001'], plan: { paid: ['L-0001'], took: { 'L-0001': 75 }, short: {}, credit: 0 }, status: 'to-check', method: 'EFT', receivedAt: new Date(at), paidOn: '2026-12-02' } });

test('holdNext: the same answer as the hold check gives, before it ran', async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Hold Next Test', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11' },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' }, [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
  });
  for (const [c, e] of [[A, E.a], [L, E.l]]) { c.asAdmin(await adminToken(e)); await c.call('adminActivate', {}); await c.call('adminAcceptPopia', { sid: SID, agree: true }); }
  // Put in after signing in, which runs the hold check.
  await seed({
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Gogo Test', amount: 75, openedAt: new Date(NOW - 6 * D), due: new Date(DUE) },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001'), [`societies/${SID}/members/BP-0002`]: member('BP-0002'), [`societies/${SID}/members/BP-0003`]: member('BP-0003', { calls: { 'L-0001': 'paid' } }),
    ...sent('P-0001', 'BP-0001', DUE - 5 * H), ...sent('P-0002', 'BP-0002', DUE + 5 * H),
  });
  const owed = (bp) => A.call('adminOwed', { sid: SID, bp });
  const [inTime, late, paid] = [await owed('BP-0001'), await owed('BP-0002'), await owed('BP-0003')];
  assert.deepStrictEqual([inTime.owed, late.owed, paid.owed], [[], [], []], 'what they sent covers it');
  assert.deepStrictEqual([inTime.holdNext, late.holdNext, paid.holdNext], ['', 'L-0001', '']);
  assert.match(await errOf(L.call('adminOwed', { sid: SID, bp: 'BP-0002' })), /full admin/i);
  assert.ok(!(await readDoc(`societies/${SID}/members/BP-0002`)).onHold, 'reading it changes nothing');

  await A.call('adminRunHoldCheck', { sid: SID });
  const hold = async (bp) => ((await readDoc(`societies/${SID}/members/${bp}`)).onHold || {}).callId || '';
  assert.deepStrictEqual([await hold('BP-0001'), await hold('BP-0002'), await hold('BP-0003')], ['', 'L-0001', '']);
  assert.strictEqual((await owed('BP-0002')).holdNext, '', 'on hold now: that is on the record');
});
