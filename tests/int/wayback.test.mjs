// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The way back (the owner, 24 Dec 2026), through the api and the database: To do > On hold in order (one contribution late first),
// the three answers an admin saves (1 a day, at most 14 days; 2 needs help; 3 a note only), and Remind today on day 1 of a new hold,
// with "N reminded, N paid". A limited admin can do none of it. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('wayback');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), Lim = client();
const DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const day = (d) => new Date(NOW + d * DAY + 2 * 36e5).toISOString().slice(0, 10);
const saDay = (t) => new Date(t + 2 * 36e5).toISOString().slice(0, 10);
// A hold that began yesterday (South African days): day 1 of the hold today.
const yesterday = Date.parse(saDay(NOW - DAY) + 'T12:00:00+02:00');
const member = (bp, more = {}) => ({ bp, name: 'Invented', surname: `Waytest${bp.slice(-1)}`, cell: `08212311${bp.slice(-2)}`, status: 'active', joinedAt: ago(200),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], credit: 0, ...more });
const call = (id, opened) => ({ id, person: `Gogo ${id}`, amount: 75, open: true, openedAt: new Date(opened), due: new Date(opened + 5 * DAY) });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Way Back Test', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', super: true },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Limited L', role: 'limited' },
    [`societies/${SID}/calls/L-0001`]: call('L-0001', yesterday - 5 * DAY),
    [`societies/${SID}/calls/L-0002`]: call('L-0002', yesterday - 6 * DAY),
    // Owes two (never paid one: "Phone them"), owes one (paid L-0002 before), and one whose hold is new: day 1.
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', { onHold: { since: ago(4), callId: 'L-0002' } }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', { calls: { 'L-0002': 'paid' }, onHold: { since: new Date(yesterday), callId: 'L-0001', fromDue: true } }),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(Lim, E.l);
});

test('On hold: one contribution late first, "Phone them" for one who never paid; Remind today on day 1 of the new hold', async () => {
  const more = await A.call('adminTodoMore', { sid: SID });
  assert.deepStrictEqual(more.holds.map((r) => [r.bp, r.kind, r.owes, r.helped, r.amount, r.levy]), [['BP-0002', 'silent', 1, 1, 75, 75], ['BP-0001', 'silent', 2, 0, 150, 75]]);
  assert.deepStrictEqual(more.remind.map((r) => [r.bp, r.why, r.hold, r.callId, r.call.id]), [['BP-0002', 'hold1', true, 'L-0001', 'L-0001']], 'BP-0001: day 4 of its hold, so it is in On hold only');
  assert.deepStrictEqual(more.remindScore, { reminded: 0, paid: 0 });
  await A.call('adminMarkReminded', { sid: SID, callId: 'L-0001', bp: 'BP-0002' });
  const again = await A.call('adminTodoMore', { sid: SID });
  assert.deepStrictEqual([again.remind[0].reminded, again.remindScore], [true, { reminded: 1, paid: 0 }]);
});

test('the answers: 1 their day (at most 14 days), 2 needs help, 3 a note; a limited admin cannot', async () => {
  assert.match(await errOf(Lim.call('adminPledge', { sid: SID, op: 'help', bp: 'BP-0001' })), /full admin|not allowed|permission/i);
  assert.match(await errOf(A.call('adminPledge', { sid: SID, op: 'agree', bp: 'BP-0001', until: day(15), said: 1 })), /next 14 days/);
  await A.call('adminPledge', { sid: SID, op: 'said3', bp: 'BP-0001' });
  let p = await readDoc(`societies/${SID}/pledges/BP-0001`);
  assert.deepStrictEqual([p.choice, p.leaveSaidBy, p.toldBy], [undefined, 'Admin A', 'Admin A']);
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).status, 'active', 'nobody leaves by an admin\'s note');
  await A.call('adminPledge', { sid: SID, op: 'help', bp: 'BP-0001' });
  p = await readDoc(`societies/${SID}/pledges/BP-0001`);
  assert.deepStrictEqual([p.choice, p.helpBy], ['help', 'Admin A']);
  await A.call('adminPledge', { sid: SID, op: 'agree', bp: 'BP-0002', until: day(14), said: 1 });
  p = await readDoc(`societies/${SID}/pledges/BP-0002`);
  assert.deepStrictEqual([p.choice, p.until, p.said], ['stay', day(14), 1]);
  const more = await A.call('adminTodoMore', { sid: SID });
  assert.deepStrictEqual(more.holds.map((r) => [r.bp, r.kind]), [['BP-0001', 'help'], ['BP-0002', 'stay']]);
  assert.deepStrictEqual(more.remind, [], 'a member who answered is not reminded on the days of the hold');
  assert.ok((await readDoc(`societies/${SID}/members/BP-0002`)).onHold, 'an answer never ends a hold');
});
