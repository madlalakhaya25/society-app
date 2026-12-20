// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.0: a payment's fold-out in To do > Payments to check, through the api: the member's payment history and the warnings
// (adminPayHistory), who may read them, and "Robot, read this" (adminRobotAsk) with the robot's list and its read. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('payhist');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local` };
const S = client(), B = client(), Lim = client(), R = client();
const day = (s) => new Date(s);
const member = (n, more = {}) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Histtest', cell: `082123700${n}`, status: 'active', joinedAt: day('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], credit: 0, ...more });
const pay = (no, bp, more) => ({ no, bp, member: 'Member Histtest', amount: 150, paidOn: '2026-12-10', method: 'EFT', status: 'to-check', receivedAt: day('2026-12-10T08:00:00Z'), items: ['L-0001'], ...more });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'History Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.l}`]: { email: E.l, name: 'Limited L', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: member(1, { credit: 150, creditLog: [{ amount: 150, reason: 'Advance payment', by: 'Admin B', at: day('2026-12-08T09:00:00Z') }] }),
    [`societies/${SID}/members/BP-0002`]: member(2),
    // More than BP-0001's credit, so the app does not pay it from the credit when an admin signs in (applyHolds pays an open
    // contribution from credit that covers it), and the credit history stays as seeded.
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 200, open: true, person: 'Made Up Person', openedAt: day('2026-12-05'), due: new Date(Date.now() + 5 * 864e5) },
    // The payment to check, an earlier one of the same amount 3 days before, a rejected one the same day (never counts), another
    // member's payment with the same slip, and the bank line of the first tied to that one too.
    [`societies/${SID}/payments/P-0010`]: pay('P-0010', 'BP-0001', { file: `societies/${SID}/payments/P-0010/slip.jpg`, fileHash: `hash-${tag}` }),
    [`societies/${SID}/payments/P-0009`]: pay('P-0009', 'BP-0001', { status: 'confirmed', paidOn: '2026-12-07', applied: { paid: [], credit: 150 } }),
    [`societies/${SID}/payments/P-0008`]: pay('P-0008', 'BP-0001', { status: 'rejected', receivedAt: day('2026-12-10T07:00:00Z') }),
    [`societies/${SID}/payments/P-0007`]: pay('P-0007', 'BP-0002', { fileHash: `hash-${tag}`, file: `societies/${SID}/payments/P-0007/slip.jpg`, receivedAt: day('2026-12-01T08:00:00Z') }),
    [`societies/${SID}/deposits/line-${tag}`]: { id: `line-${tag}`, date: '2026-12-10', desc: 'MADE UP LINE', amount: 300, status: 'assigned', bp: 'BP-0001', payNo: 'P-0010', alsoPays: ['P-0007'] },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(B, E.b); await signIn(Lim, E.l);
  R.asRobot(LOCAL_TEST_KEY);
});

test('a limited admin and Claude cannot read a payment\'s history or press Robot, read this', async () => {
  for (const who of [Lim, R]) {
    for (const [fn, data] of [['adminPayHistory', { no: 'P-0010' }], ['adminPayHistory', { nos: ['P-0010'] }], ['adminRobotAsk', { no: 'P-0010' }]]) {
      const e = await who.call(fn, { sid: SID, ...data }).catch((x) => x);
      assert.strictEqual(e.code, 'permission-denied', `${fn} refused`);
    }
  }
});

test('a full admin reads the history and the warnings, worked out on the server, without the member\'s private details', async () => {
  const h = await B.call('adminPayHistory', { sid: SID, no: 'P-0010' });
  assert.deepStrictEqual(h.warnings.map((w) => w.kind).sort(), ['amount', 'credit', 'line', 'slip']);
  assert.ok(h.warnings.some((w) => w.text === 'R150 confirmed, paid 3 days before (P-0009)'));
  assert.ok(!h.warnings.some((w) => /P-0008/.test(w.text)), 'the rejected payment is ignored');
  assert.deepStrictEqual(h.payments.map((p) => [p.no, p.status, !!p.here]), [['P-0010', 'waiting', true], ['P-0008', 'rejected', false], ['P-0009', 'confirmed', false]]);
  // Owes R50: the R200 contribution less the R150 credit, which counts towards it (rules.creditTowards, 2.30.0).
  assert.deepStrictEqual([h.credit, h.owesTotal, h.credits[0].reason], [150, 50, 'Advance payment']);
  const text = JSON.stringify(h);
  for (const s of ['Member1', 'Histtest', '0821237001', 'slip.jpg', E.b]) assert.ok(!text.includes(s), `${s} is not sent`);
  const counts = await B.call('adminPayHistory', { sid: SID, nos: ['P-0010', 'P-0007'] });
  assert.deepStrictEqual(counts.counts, { 'P-0010': 4, 'P-0007': 2 });
  assert.match(await errOf(B.call('adminPayHistory', { sid: SID, no: 'P-0999' })), /Payment not found/);
});

test('Robot, read this: once per payment, first in the robot\'s list, cleared when Claude reads it', async () => {
  const r = await B.call('adminRobotAsk', { sid: SID, no: 'P-0010' });
  assert.strictEqual(r.robotAsk.by, 'Admin B');
  assert.match(await errOf(S.call('adminRobotAsk', { sid: SID, no: 'P-0010' })), /Admin B already asked Claude to read P-0010/);
  assert.match(await errOf(B.call('adminRobotAsk', { sid: SID, no: 'P-0009' })), /no longer waiting for a check/);
  const p0 = await readDoc(`societies/${SID}/payments/P-0010`);
  assert.deepStrictEqual([p0.status, p0.amount, p0.robotAsk.by, p0.robotAsk.byEmail], ['to-check', 150, 'Admin B', E.b], 'only the ask was added');
  const q = await R.call('adminRobotQueue', { sid: SID });
  assert.deepStrictEqual(q.payments.map((p) => p.no), ['P-0010', 'P-0007'], 'the asked one first, although P-0007 is older');
  assert.strictEqual(q.payments[0].asked.by, 'Admin B');
  await R.call('adminRobotSuggest', { sid: SID, kind: 'payment', no: 'P-0010', fields: { amount: 150, date: '2026-12-10', reference: 'BP-0001' }, confidence: 'high' });
  const p1 = await readDoc(`societies/${SID}/payments/P-0010`);
  assert.strictEqual(p1.robotAsk, null);
  assert.deepStrictEqual([p1.robotRead.amount, p1.robotRead.asked.by], [150, 'Admin B']);
  assert.deepStrictEqual((await R.call('adminRobotQueue', { sid: SID })).payments.map((p) => p.no), ['P-0007']);
  assert.match(await errOf(B.call('adminRobotAsk', { sid: SID, no: 'P-0010' })), /Claude already read P-0010/);
});
