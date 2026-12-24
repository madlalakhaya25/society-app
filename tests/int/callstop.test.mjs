// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.76.0: two full admins stop a wrongly approved death request before the family is paid (callstop.js), on the real server and store:
// what members paid is money paid ahead, the holds for it are void, the next request in line opens, and nothing moves twice.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('stp'), tag = SID.slice(-6), S = `societies/${SID}`;
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, l: `l-${tag}@test.local`, f: `f-${tag}@test.local` };
const A = client(), B = client(), L = client(), F = client(), M = client();
const ago = (d) => new Date(Date.now() - d * 864e5), day = (d) => ago(d).toISOString().slice(0, 10);
const member = (n, x = {}) => ({ [`${S}/members/BP-000${n}`]: { bp: `BP-000${n}`, name: 'Made', surname: `Up${n}`, cell: `082123456${n}`, status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, popia: { version: '2026-11' }, credit: 0, creditLog: [], calls: {}, family: [], ...x } });
const paid = (no, bp, amount, applied, items = ['L-0001']) => ({
  [`${S}/payments/${no}`]: { no, bp, amount, items, status: 'confirmed', paidOn: day(5), receivedAt: ago(5), decidedAt: ago(5), decidedBy: 'Admin B', applied },
  [`${S}/ledger/pay-${no}`]: { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, cents: true, day: day(5), ref: no, bp } });

test.before(async () => {
  await seed({
    [S]: { name: 'Stop Test Society', levy: 75, payout: 15000, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    ...Object.fromEntries([[E.a, 'Admin A', 'full', ''], [E.b, 'Admin B', 'full', ''], [E.l, 'Limited L', 'limited', ''], [E.f, 'Family F', 'full', 'BP-0001']].map(([email, name, role, bp]) => [`${S}/admins/${email}`, { email, name, role, ...(bp ? { bp } : {}) }])),
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Gogo Invented', requestNo: 'C-0001', bp: 'BP-0001', openedAt: ago(7), due: ago(2) },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', member: 'Made Up1', person: 'Gogo Invented', personId: 'k1', status: 'approved', callId: 'L-0001', dateOfDeath: day(9), approvedAt: ago(7), approvedBy: 'Admin B' },
    [`${S}/requests/C-0002`]: { no: 'C-0002', bp: 'BP-0005', member: 'Made Up5', person: 'Other Invented', personId: 'k2', certName: 'Other Invented', status: 'approved', inLine: { at: ago(1) }, dateOfDeath: day(4), approvedAt: ago(1), approvedBy: 'Admin A' },
    [`${S}/private/calls/requests/C-0001`]: { callId: 'L-0001', requestNo: 'C-0001' },
    [`${S}/private/counters`]: { nextCall: 1 }, [`${S}/private/line`]: { waiting: ['C-0002'], callId: 'L-0001' },
    ...member(1, { family: [{ id: 'k1', name: 'Gogo Invented', relationship: 'parent', requestNo: 'C-0001', deceasedAt: day(9), addedAt: ago(200) }] }),
    ...member(2, { calls: { 'L-0001': 'paid' } }), ...paid('P-0001', 'BP-0002', 75, { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: { contrib: 75 } }),
    ...member(3, { part: { 'L-0001': 30.5 }, onHold: { since: ago(2), callId: 'L-0001', fromDue: true } }), ...paid('P-0002', 'BP-0003', 30.5, { paid: [], credit: 0, roundup: 0, short: { 'L-0001': 44.5 }, parts: { contrib: 30.5 } }),
    ...member(4, { calls: { 'L-0001': 'credit' }, creditLog: [{ amount: 75, reason: 'Paid 1 contribution in advance (P-0003)', ref: 'P-0003', at: ago(6) }, { amount: -75, reason: 'Used for L-0001', by: 'The app', at: ago(5) }] }), ...paid('P-0003', 'BP-0004', 75, { paid: [], credit: 75, roundup: 0, short: {}, parts: { ahead: 75 } }, ['ADV1']),
    ...member(5),
    [`${S}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '1234') },
  });
  for (const [who, email] of [[A, E.a], [B, E.b], [L, E.l], [F, E.f]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821234562', code: '1234' })).token);
});

test('a full admin asks, a different full admin approves; the money is money paid ahead and the next request opens', async () => {
  const ask = { sid: SID, no: 'C-0001', op: 'ask', reason: 'The wrong request was approved' };
  assert.match(await errOf(L.call('adminStopCall', ask)), /Only full admins/);
  assert.ok(await errOf(F.call('adminStopCall', ask)), 'never for their own family');
  const s = await A.call('adminStopCall', { sid: SID, no: 'C-0001', op: 'see' });
  assert.deepStrictEqual([s.block, s.members, s.total], ['', 3, 180.5]);
  const { no } = await A.call('adminStopCall', ask);
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.strictEqual((await readDoc(`${S}/calls/L-0001`)).open, true, 'nothing changes before the second admin');
  const { result } = await B.call('adminFixDecide', { sid: SID, no, decision: 'confirmed' });
  assert.deepStrictEqual([result.members, result.total, result.done], [3, 180.5, true]);
  const [m2, m3, m4, r, c] = await Promise.all(['members/BP-0002', 'members/BP-0003', 'members/BP-0004', 'requests/C-0001', 'calls/L-0001'].map((p) => readDoc(`${S}/${p}`)));
  assert.deepStrictEqual([r.status, r.callId, r.stops.length, c.open, !!c.stopped.doneAt], ['disputed', null, 1, false, true]);
  // C-0002 waited in line: its contribution opened now, and the money paid ahead paid it, as always.
  assert.strictEqual((await readDoc(`${S}/requests/C-0002`)).callId, 'L-0002');
  assert.deepStrictEqual([m2, m3, m4].map((m) => [m.credit, m.calls['L-0001'] || '', m.calls['L-0002'] || '']), [[0, '', 'credit'], [30.5, '', ''], [0, '', 'credit']]);
  assert.deepStrictEqual([m3.onHold || null, m3.holds[0].void, m3.part || {}], [null, true, {}]);
  assert.match(await errOf(A.call('adminStopCall', ask)), /approved request/);
});

test('the member sees that it was stopped, never why or who; one admin can reject the request', async () => {
  const m = (await M.read({ path: `${S}/members/BP-0002` })).data, c = (await M.read({ path: `${S}/calls/L-0001` })).data;
  assert.deepStrictEqual([m.callStops[0].callId, m.callStops[0].amount, c.stopped], ['L-0001', 75, true]);
  assert.doesNotMatch(JSON.stringify([m, c]), /wrong request|Admin A|Admin B/);
  await A.call('adminUpdateRequest', { sid: SID, no: 'C-0001', status: 'rejected', reason: 'The wrong request was approved' });
  const p = (await readDoc(`${S}/members/BP-0001`)).family[0];
  assert.deepStrictEqual([p.requestNo, p.deceasedAt], [undefined, undefined]);
});

test('the money check finds nothing left on it, and the money still adds up', async () => {
  const { check } = await A.call('adminMoneyCheck', { sid: SID, run: true }), by = Object.fromEntries(check.checks.map((x) => [x.id, x]));
  for (const id of ['ledger', 'credit', 'calls', 'collected', 'parts', 'paidOut', 'stopped']) assert.deepStrictEqual([id, by[id].status, by[id].items], [id, 'ok', []]);
});
