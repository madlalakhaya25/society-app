// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.74.0 (the owner, 24 Dec 2026), the buddy link before a hold, end to end through the real server: a member who owes but is not on
// hold makes a link and their buddy pays once (oldest first, waiting for an admin); nothing owed, a death in the family or asking to
// leave: no link; once in 6 months; a member on hold still gets a link for what is late, as before. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, errOf, freshPdf } from './helpers.mjs';

const SID = newSid('buddyowe');
const S = `societies/${SID}`;
const DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const today = new Date(NOW + 2 * 36e5).toISOString().slice(0, 10);
const M = [1, 2, 3, 4, 5].map(() => client()), nobody = client();
const bp = (n) => `BP-000${n}`;
const cell = (n) => `082555000${n}`;
// L-0001 was due 10 days ago (paid by everyone but BP-0004 and BP-0005, who are on hold for it); L-0002 opened yesterday, due in 4 days.
const member = (n, extra = {}) => ({ bp: bp(n), name: `Invented${n} Person`, surname: 'Buddytest', cell: cell(n), status: 'active', joinedAt: ago(100),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, rules: { version: '2026-11-01' }, calls: { 'L-0001': 'paid' }, credit: 0, family: [], ...extra });
const held = { calls: {}, onHold: { since: ago(9), callId: 'L-0001' } };

test.before(async () => {
  await seed({
    [S]: { name: 'Buddy Owe Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', rulesVersion: '2026-11-01', bank: { bank: 'Test Bank', accountNumber: '000' } },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Made Up One', amount: 75, openedAt: ago(15), due: ago(10) },
    [`${S}/calls/L-0002`]: { id: 'L-0002', open: true, person: 'Made Up Two', amount: 75, openedAt: ago(1), due: new Date(NOW + 4 * DAY) },
    [`${S}/members/BP-0001`]: member(1), // owes L-0002, not on hold
    [`${S}/members/BP-0002`]: member(2, { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } }), // owes nothing
    [`${S}/members/BP-0003`]: member(3), // owes L-0002, and the death they reported is being checked
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0003', member: 'Invented3 Person', person: 'Made Up Three', status: 'pending', dateOfDeath: today },
    [`${S}/members/BP-0004`]: member(4, held), // on hold, asked to leave
    [`${S}/pledges/BP-0004`]: { bp: 'BP-0004', choice: 'leave', at: ago(1), items: ['L-0001'], amount: 75 },
    [`${S}/members/BP-0005`]: member(5, held), // on hold: the path as before
    ...Object.fromEntries(await Promise.all([1, 2, 3, 4, 5].map(async (n) => [`${S}/private/codes/members/${bp(n)}`, { hash: await codeHash(SID, bp(n), '2468') }]))),
  });
  for (const n of [1, 2, 3, 4, 5]) M[n - 1].asMember((await M[n - 1].call('memberSignIn', { sid: SID, bp: bp(n), cell: cell(n), code: '2468' })).token);
});

test('owes but not on hold: a link for what is owed; the buddy pays once; then not again for 6 months', async () => {
  const r = await M[0].call('memberBuddy', {});
  assert.deepStrictEqual([r.amount, r.late], [75, false]);
  const info = await nobody.call('buddyInfo', { sid: SID, token: r.token });
  assert.deepStrictEqual([info.name, info.bp, info.amount, info.late], ['Invented1', 'BP-0001', 75, false]);
  const { payNo } = await nobody.call('buddyPay', { sid: SID, token: r.token, rid: `bo${Date.now()}aaaaaa`, from: 'Zanele Helper', amount: 75, paidOn: today, file: freshPdf() });
  const p = await readDoc(`${S}/payments/${payNo}`);
  assert.deepStrictEqual([p.bp, p.status, p.buddy, p.plan.paid], ['BP-0001', 'to-check', 'Zanele Helper', ['L-0002']]);
  assert.ok(!(await readDoc(`${S}/members/BP-0001`)).onHold);
  assert.match(await errOf(nobody.call('buddyInfo', { sid: SID, token: r.token })), /does not work any more/);
  assert.match(await errOf(M[0].call('memberBuddy', {})), /Nothing to pay right now/, 'the payment waiting for a check covers it');
});

test('nothing owed, a death the family is dealing with, or asked to leave: no link', async () => {
  assert.match(await errOf(M[1].call('memberBuddy', {})), /Nothing to pay right now/);
  assert.match(await errOf(M[2].call('memberBuddy', {})), /speak to an admin/);
  assert.match(await errOf(M[3].call('memberBuddy', {})), /change your mind first/);
});

test('on hold: a link for what is late, as before; the 6 months count from a buddy\'s payment', async () => {
  const r = await M[4].call('memberBuddy', {});
  assert.deepStrictEqual([r.amount, r.late], [75, true]);
  const info = await nobody.call('buddyInfo', { sid: SID, token: r.token });
  assert.deepStrictEqual([info.amount, info.late], [75, true]);
  await nobody.call('buddyPay', { sid: SID, token: r.token, rid: `bo${Date.now()}bbbbbb`, from: 'Sipho Helper', amount: 150, paidOn: today, file: freshPdf() });
  assert.ok((await readDoc(`${S}/members/BP-0005`)).onHold, 'a payment never ends a hold before it is checked');
  // BP-0001's buddy paid in the first test: L-0002 is covered by that payment, so a new contribution shows the 6-month limit.
  await seed({ [`${S}/calls/L-0003`]: { id: 'L-0003', open: true, person: 'Made Up Four', amount: 75, openedAt: ago(0), due: new Date(NOW + 5 * DAY) } });
  assert.match(await errOf(M[0].call('memberBuddy', {})), /last 6 months/);
});
