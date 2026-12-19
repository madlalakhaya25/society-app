// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0 against the local stack: extra time stops the hold until the new time (2.34.0: given at once by one full admin; it needed
// two different full admins before); the payer
// register backfill (super admin) suggests only, and one full admin confirms; This week and the To do lists answer full admins.
// All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('rel226');
const S = `societies/${SID}`;
const A = client(), B = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const DAY = 864e5, T0 = Date.now();
const member = (bp, extra) => ({ bp, name: 'Invented', surname: 'Reltest', cell: '0821230000', status: 'active', joinedAt: new Date(T0 - 90 * DAY),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0, family: [], ...extra });

test.before(async () => {
  await seed({
    [S]: { name: 'Release 2.26 Test Society', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL.a] },
    [`${S}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full', super: true },
    [`${S}/admins/${EMAIL.b}`]: { email: EMAIL.b, name: 'Admin B', role: 'full' },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Made Up Person', amount: 75, openedAt: new Date(T0 - DAY), due: new Date(T0 + 4 * DAY) },
    [`${S}/members/BP-0001`]: member('BP-0001'),
    [`${S}/members/BP-0002`]: member('BP-0002', { calls: { 'L-0000': 'P-0001' } }),
    [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0002', amount: 75, items: ['L-0000'], paidOn: '2026-12-10', status: 'confirmed', receivedAt: new Date(T0 - 9 * DAY), decidedAt: new Date(T0 - 9 * DAY) },
    [`${S}/statementLines/k1`]: { desc: 'FNB Bp0001 T Pretend', d: '2026-12-10', amount: 75, payNos: ['P-0001'] },
    [`${S}/private/counters`]: { nextBp: 2 },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, EMAIL.a); await signIn(B, EMAIL.b);
});

test('2.34.0: extra time is given at once by one full admin, within the limits; once per contribution; kept on the member', async () => {
  assert.match(await errOf(A.call('adminExtraTime', { sid: SID, op: 'ask', bp: 'BP-0001', callId: 'L-0001', days: 4, reason: 'Four days please' })), /Choose 1 to 3/);
  const r = await A.call('adminExtraTime', { sid: SID, op: 'ask', bp: 'BP-0001', callId: 'L-0001', days: 2, reason: 'Paid on Friday when she gets paid' });
  assert.strictEqual(r.status, 'given');
  const m = await readDoc(`${S}/members/BP-0001`);
  assert.deepStrictEqual([m.extra['L-0001'].days, m.extra['L-0001'].givenBy], [2, 'Admin A']);
  const ask = await readDoc(`${S}/extraTime/L-0001_BP-0001`);
  assert.deepStrictEqual([ask.status, ask.askedByEmail, ask.decidedByEmail, ask.oneAdmin], ['given', EMAIL.a, EMAIL.a, true]);
  assert.match(await errOf(B.call('adminExtraTime', { sid: SID, op: 'ask', bp: 'BP-0001', callId: 'L-0001', days: 1, reason: 'One more day please' })), /once per contribution/);
});

test('the payer register: the dry run saves nothing; saving suggests; one full admin confirms', async () => {
  const dry = await A.call('adminPayerBackfill', { sid: SID, dryRun: true });
  assert.deepStrictEqual([dry.dryRun, dry.counts.links, dry.counts.refDiffers], [true, 1, 1]);
  assert.match(await errOf(B.call('adminPayerBackfill', { sid: SID, dryRun: true })), /Only a super admin/);
  await A.call('adminPayerBackfill', { sid: SID });
  const list = await B.call('adminPayers', { sid: SID });
  assert.deepStrictEqual(list.suggestions.map((s) => [s.bp, s.refSays]), [['BP-0002', ['BP-0001']]], 'for the member the money was confirmed for');
  assert.deepStrictEqual(list.payers, [], 'nothing linked yet');
  const done = await B.call('adminPayerDecide', { sid: SID, key: list.suggestions[0].key, decision: 'confirm' });
  const p = await readDoc(`${S}/payers/${done.id}`);
  assert.deepStrictEqual([p.pays, p.links[0].confirmedBy], [['BP-0002'], 'Admin B']);
});

test('This week and the To do lists answer a full admin', async () => {
  const w = await A.call('adminThisWeek', { sid: SID });
  assert.strictEqual(w.days.length, 7);
  assert.match(w.text, /this week/);
  const more = await A.call('adminTodoMore', { sid: SID });
  assert.ok(Array.isArray(more.remind) && Array.isArray(more.extra) && Array.isArray(more.payerLinks));
  assert.ok(!('flags' in more), '2.34.0: warnings are not in To do any more');
});
