// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.23.0: a death while support was on hold, or less than 72 hours after it ended (2.24.0; 48 hours in 2.23.0), is a hard stop.
// Confirming a payment keeps the hold (ended when the payment reached the app), reporting the death marks a Hold clash at once,
// approval is refused. (2.91.8: the super admin's one-off rebuild of past holds is gone.) All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, PDF } from './helpers.mjs';

const SID = newSid('holdgap');
const S = `societies/${SID}`;
const A = client(), B = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const ON = SA('2026-12-12 20:21'), PAID = SA('2026-12-16 09:08');
const member = (bp, extra) => ({ bp, name: 'Invented', surname: 'Holdtest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, credit: 0,
  family: [{ id: 'f1', name: 'Pretend Holdtest', role: 'dependent', relationship: 'Aunt', addedAt: new Date('2026-10-02'), approved: true }], ...extra });

test.before(async () => {
  await seed({
    [S]: { name: 'Hold Gap Test Society', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL.a] },
    [`${S}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full', super: true },
    [`${S}/admins/${EMAIL.b}`]: { email: EMAIL.b, name: 'Admin B', role: 'full' },
    [`${S}/calls/L-0003`]: { id: 'L-0003', open: true, person: 'Made Up Person', amount: 75, openedAt: SA('2026-12-07 15:00'), due: SA('2026-12-12 15:00') },
    // BP-0001 is on hold; P-0900 reached the app 16 Dec 09:08 (the slip says 10 Dec) and waits for a check.
    [`${S}/members/BP-0001`]: member('BP-0001', { onHold: { since: ON, callId: 'L-0003' } }),
    [`${S}/payments/P-0900`]: { no: 'P-0900', bp: 'BP-0001', amount: 75, items: ['L-0003'], paidOn: '2026-12-10', status: 'to-check', receivedAt: PAID },
    // BP-0003: a hold that ended 4 Dec 09:00 (kept in holds). 72 hours later is 7 Dec 09:00: a death on 7 Dec is stopped, 8 Dec is fine.
    [`${S}/members/BP-0003`]: member('BP-0003', { calls: { 'L-0003': 'paid' },
      holds: [{ callId: 'L-0003', since: SA('2026-12-01 10:00'), until: SA('2026-12-04 09:00'), endedBy: 'payment', ref: 'P-0902' }],
      family: [{ id: 'f1', name: 'Pretend Inside', role: 'dependent', relationship: 'Aunt', addedAt: new Date('2026-10-02'), approved: true },
        { id: 'f2', name: 'Pretend Outside', role: 'dependent', relationship: 'Uncle', addedAt: new Date('2026-10-02'), approved: true }] }),
    [`${S}/private/counters`]: { nextBp: 3 },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, EMAIL.a); await signIn(B, EMAIL.b);
});

const mem = (bp) => readDoc(`${S}/members/${bp}`);
const iso = (d) => (d && d.$date) || d;

test('confirming the payment keeps the hold, ended when the payment reached the app (not when confirmed, not the slip date)', async () => {
  await B.call('adminDecidePayment', { sid: SID, no: 'P-0900', decision: 'confirmed' });
  const m = await mem('BP-0001');
  assert.strictEqual(m.onHold, undefined);
  assert.deepStrictEqual(m.holds.map((h) => [h.callId, iso(h.since), iso(h.until), h.endedBy, h.ref]), [['L-0003', ON.toISOString(), PAID.toISOString(), 'payment', 'P-0900']]);
});

test('a death during the hold is marked Hold clash when reported, and approval is refused', async () => {
  const r = await A.call('adminReportDeath', { sid: SID, bp: 'BP-0001', personId: 'f1', dateOfDeath: '2026-12-14', claimant: 'Made Up Reporter', consent: true, file: { type: 'application/pdf', data: PDF } });
  const q = await readDoc(`${S}/requests/${r.requestNo}`);
  assert.deepStrictEqual(q.holdClash.lines.map((l) => l.replace(/ Dec 2026/g, ' Dec')), ['SUPPORT WAS ON HOLD on the date of death, or the hold ended less than 72 hours before the death (L-0003: on hold 12 Dec to 16 Dec 09:08)']);
  assert.match(await errOf(B.call('adminUpdateRequest', { sid: SID, no: r.requestNo, status: 'approved', phoned: true })), /SUPPORT WAS ON HOLD/);
});

test('72 hours: a death 3 days after the hold ended (just inside) is a Hold clash; the day after (just outside) is not', async () => {
  const file = { type: 'application/pdf', data: PDF };
  const inside = await A.call('adminReportDeath', { sid: SID, bp: 'BP-0003', personId: 'f1', dateOfDeath: '2026-12-07', claimant: 'Made Up Reporter', consent: true, file });
  const q = await readDoc(`${S}/requests/${inside.requestNo}`);
  assert.deepStrictEqual(q.holdClash.lines.map((l) => l.replace(/ Dec 2026/g, ' Dec')), ['SUPPORT WAS ON HOLD on the date of death, or the hold ended less than 72 hours before the death (L-0003: on hold 1 Dec to 4 Dec 09:00)']);
  assert.match(await errOf(B.call('adminUpdateRequest', { sid: SID, no: inside.requestNo, status: 'approved', phoned: true })), /SUPPORT WAS ON HOLD/);
  const outside = await A.call('adminReportDeath', { sid: SID, bp: 'BP-0003', personId: 'f2', dateOfDeath: '2026-12-08', claimant: 'Made Up Reporter', consent: true, file });
  assert.ok(!(await readDoc(`${S}/requests/${outside.requestNo}`)).holdClash, '8 Dec: more than 72 hours after, no Hold clash');
});

// 2.91.8: the one-off rebuild of past holds (adminRebuildHolds, run on 16 Dec 2026) is gone, with its test.
