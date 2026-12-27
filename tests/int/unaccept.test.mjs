// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.9, "Take back your accept, and mark an admin away", end to end through the real server: a super admin marks a full admin away
// (only a super admin, never Claude), and the warnings stop counting that admin; the admin who accepted one of Claude's proposals takes
// the accept back (never Claude, never another admin who is not a super admin; a super admin with a reason); it waits to be accepted
// again, by anyone. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { PROOF } from '../unit/evidence.mjs';

const SID = newSid('unaccept');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), REC = client(), R = client();
const S = `societies/${SID}`;
const KEY = 'L0a1b2c3d4e5f6a7c';
const REASON = 'bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150';
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);

test.before(async () => {
  await seed({
    [S]: { name: 'Unaccept Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75 },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, credit: 75, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', method: 'EFT', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', recordedBy: E.rec,
      applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(REC, E.rec);
  R.asRobot(LOCAL_TEST_KEY);
  await SU.call('adminProposalSwitch', { sid: SID, on: true });
});

const row = async (who) => (await who.call('adminProposals', { sid: SID })).list.find((p) => p.no === 'Q-0001');

test('a super admin marks an admin away (never another admin, never Claude), and the count stops including them', async () => {
  await R.call('adminProposalAdd', { sid: SID, kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON });
  // If the super admin accepts: A and B could confirm (the recorder never, Claude works for him).
  assert.strictEqual((await row(SU)).confirmers, 2);
  const until = saDay(Date.now() + 2 * 864e5);
  assert.match(await errOf(A.call('adminSetAway', { sid: SID, email: E.b, until })), /Only a super admin/);
  assert.ok(await errOf(R.call('adminSetAway', { sid: SID, email: E.b, until })));
  assert.match(await errOf(SU.call('adminSetAway', { sid: SID, email: E.b, until: saDay(Date.now() + 40 * 864e5) })), /At most 30 days ahead/);
  const r = await SU.call('adminSetAway', { sid: SID, email: E.b, until });
  assert.strictEqual(r.until, until);
  assert.strictEqual((await readDoc(`${S}/admins/${E.b}`)).away.until, until);
  assert.strictEqual((await row(SU)).confirmers, 1, 'B is away: only A');
});

test('the accepter takes the accept back; nobody else but a super admin with a reason; Claude never; anyone may accept it again', async () => {
  await SU.call('adminProposalDecide', { sid: SID, step: 'accept', no: 'Q-0001' });
  assert.strictEqual((await row(SU)).mayUnaccept, 'own');
  assert.ok(!('mayUnaccept' in (await row(A))));
  assert.match(await errOf(R.call('adminProposalDecide', { sid: SID, step: 'unaccept', no: 'Q-0001' })), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(A.call('adminProposalDecide', { sid: SID, step: 'unaccept', no: 'Q-0001' })), /Only the admin who accepted Q-0001/);
  // 2.88.10 (the security review of #350): A opens it in Approvals first; the take-back clears that opening too.
  await A.call('adminApprovalOpen', { sid: SID, key: 'prop:Q-0001' });
  assert.ok((await readDoc(`${S}/approvalOpens/prop_Q-0001`)).opened.some((o) => o.email === E.a));
  assert.ok(((await readDoc(`${S}/proposals/Q-0001`)).opened || []).some((o) => o.email === E.a && o.line));
  await SU.call('adminProposalDecide', { sid: SID, step: 'unaccept', no: 'Q-0001' });
  const p = await readDoc(`${S}/proposals/Q-0001`);
  assert.deepStrictEqual([p.status, p.accepted, (p.opened || []).length, p.unaccepted.length], ['proposed', null, 0, 1]);
  assert.deepStrictEqual((await readDoc(`${S}/approvalOpens/prop_Q-0001`)).opened, [], "the row's openings in Approvals are cleared too");
  const seen = await row(A);
  assert.ok(!('unaccepted' in seen) && seen.unacceptedN === 1, 'a count only, never who');
  // A accepts it now; the super admin takes A's accept back, with a reason.
  await A.call('adminProposalDecide', { sid: SID, step: 'accept', no: 'Q-0001' });
  assert.strictEqual((await row(SU)).mayUnaccept, 'super');
  assert.match(await errOf(SU.call('adminProposalDecide', { sid: SID, step: 'unaccept', no: 'Q-0001' })), /at least 10 letters/);
  await SU.call('adminProposalDecide', { sid: SID, step: 'unaccept', no: 'Q-0001', why: 'A asked me to, B is away this week' });
  assert.strictEqual((await readDoc(`${S}/proposals/Q-0001`)).status, 'proposed');
  // B is marked back by hand.
  await SU.call('adminSetAway', { sid: SID, email: E.b, until: null });
  assert.strictEqual((await readDoc(`${S}/admins/${E.b}`)).away, null);
});
