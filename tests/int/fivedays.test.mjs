// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 5 days to pay a death contribution (2.16.0, up from 48 hours). Contributions already open get the 5 days too: the hold check
// moves their due time later (never earlier) and keeps the first one, and a member on hold only for a contribution that is now
// not due yet comes off hold. Anyone held for something else stays on hold. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken } from './helpers.mjs';

const SID = newSid('fivedays');
const A = client();
const tag = SID.slice(-6);
const EMAIL = `a-${tag}@test.local`;
const D = 864e5, H = 36e5, NOW = Date.now();
// L-0001 opened 8 days ago with 48 hours: past due even with 5 days. L-0002 opened 3 days ago with 48 hours: with 5 days, due in 2 days.
const L1 = { opened: NOW - 8 * D, due: NOW - 6 * D };
const L2 = { opened: NOW - 3 * D, due: NOW - 1 * D };
const member = (bp, extra) => ({ bp, name: 'Five', surname: 'Daytest' + bp.slice(-1), cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Five Days Test', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11' },
    [`societies/${SID}/admins/${EMAIL}`]: { email: EMAIL, name: 'Admin A', role: 'full' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Gogo Older', amount: 75, openedAt: new Date(L1.opened), due: new Date(L1.due) },
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', open: true, person: 'Mkhulu Newer', amount: 75, openedAt: new Date(L2.opened), due: new Date(L2.due) },
    // On hold only for L-0002, after its 48 hours: with 5 days it is not due yet, so the hold comes off.
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', { calls: { 'L-0001': 'paid' }, onHold: { since: new Date(NOW - 20 * H), callId: 'L-0002' } }),
    // On hold for the older L-0001, still not paid: stays on hold.
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', { calls: { 'L-0002': 'paid' }, onHold: { since: new Date(NOW - 5 * D), callId: 'L-0001' } }),
    // On hold for L-0002 but also owes L-0001, past its due time: stays on hold.
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', { onHold: { since: new Date(NOW - 20 * H), callId: 'L-0002' } }),
    // Paid L-0001, not L-0002: with 48 hours this member would go on hold now; with 5 days, not yet.
    [`societies/${SID}/members/BP-0004`]: member('BP-0004', { calls: { 'L-0001': 'paid' } }),
    // Joined after L-0002's first due time, before the new one: does not start owing it because of the extra days.
    [`societies/${SID}/members/BP-0005`]: member('BP-0005', { joinedAt: new Date(NOW - 12 * H) }),
  });
});

test('open contributions get 5 days; a hold only for a contribution not due yet ends; other holds stay', async () => {
  A.asAdmin(await adminToken(EMAIL));
  await A.call('adminActivate', {}); // signing in runs the hold check too
  await A.call('adminAcceptPopia', { sid: SID, agree: true });
  await A.call('adminRunHoldCheck', { sid: SID });

  const c1 = await readDoc(`societies/${SID}/calls/L-0001`), c2 = await readDoc(`societies/${SID}/calls/L-0002`);
  assert.strictEqual(Date.parse(c2.due.$date), L2.opened + 5 * D, 'L-0002 is due 5 days after it opened');
  assert.strictEqual(Date.parse(c2.firstDue.$date), L2.due, 'its first due time is kept');
  assert.strictEqual(Date.parse(c1.due.$date), L1.opened + 5 * D, 'L-0001 gets the 5 days too (already past)');
  assert.strictEqual(Date.parse(c1.firstDue.$date), L1.due);

  const m = async (bp) => readDoc(`societies/${SID}/members/${bp}`);
  assert.ok(!(await m('BP-0001')).onHold, 'held only for L-0002, not due yet: hold lifted');
  assert.strictEqual((await m('BP-0002')).onHold.callId, 'L-0001', 'held for the older unpaid L-0001: still on hold');
  assert.strictEqual((await m('BP-0003')).onHold.callId, 'L-0002', 'also owes L-0001, past due: still on hold');
  assert.ok(!(await m('BP-0004')).onHold, 'L-0002 is not due yet: not put on hold');
  assert.ok(!(await m('BP-0005')).onHold);
  assert.deepStrictEqual((await A.call('adminOwed', { sid: SID, bp: 'BP-0005' })).owed, [], 'joined after the first due time: owes nothing');
  assert.deepStrictEqual((await A.call('adminOwed', { sid: SID, bp: 'BP-0004' })).owed.map((o) => o.no), ['L-0002'], 'still owes L-0002, by the new due time');

  const logs = async (action) => (await A.read({ parent: `societies/${SID}/log`, where: [['action', '==', action]] })).docs.map((d) => d.data.details);
  const lifted = await logs('Support hold lifted');
  assert.deepStrictEqual(lifted.map((x) => x.slice(0, 7)), ['BP-0001']);
  assert.match(lifted[0], /^BP-0001: Payment time is now 5 days, so L-0002 is not due until /);
  const moved = await logs('Contribution given more time');
  assert.deepStrictEqual(moved.map((x) => x.slice(0, 6)).sort(), ['L-0001', 'L-0002'], 'each contribution is moved once, however often the check runs');
  assert.ok(moved.every((x) => / Payment time is now 5 days\. /.test(x)));

  // Running the check again changes nothing.
  assert.strictEqual((await A.call('adminRunHoldCheck', { sid: SID })).onHold, 0);
  assert.strictEqual(Date.parse((await readDoc(`societies/${SID}/calls/L-0002`)).due.$date), L2.opened + 5 * D);
  assert.strictEqual((await logs('Contribution given more time')).length, 2);
});

test('once the 5 days are over, a member who has not paid goes on hold', async () => {
  await seed({ [`societies/${SID}/calls/L-0002`]: { openedAt: new Date(NOW - 6 * D), due: new Date(NOW - D - H) } }, true);
  await A.call('adminRunHoldCheck', { sid: SID });
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0004`)).onHold.callId, 'L-0002');
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).onHold.callId, 'L-0002');
  assert.ok(!(await readDoc(`societies/${SID}/members/BP-0005`)).onHold, 'joined after the first due time: never owed it');
});
