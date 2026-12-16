// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Report a death > Your requests (2.11.0): a signed-in member reads their own support requests through memberRequests, and
// never another member's, whatever they send. Only the safe fields come back: no ID number, cellphone, notes or bank details.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, errOf, adminToken } from './helpers.mjs';

const SID = newSid('myreq'), OTHER = newSid('myreq2');
const ADMIN = `full-${SID.slice(-6)}@test.local`;
const mem = (bp, cell) => ({ bp, name: 'Made', surname: 'Up ' + bp, cell, status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] });
const req = (no, bp, extra = {}) => ({
  no, bp, member: `Made Up ${bp}`, personId: 'f1', person: `Person${no.slice(-1)} Madeupsurname`, relationship: 'Son', dateOfDeath: '2026-11-30',
  claimant: 'Made Up Claimant', claimantCell: '0829990001', loginCell: '0829990002', file: `societies/${SID}/requests/${no}/x.pdf`, checks: 'Claimant cellphone differs',
  idHash: 'hash-made-up', idLast4: '0086', certName: 'Made Up Certname', certNo: 'B7654321', notes: ['Admin: phoned'], status: 'pending', receivedAt: new Date('2026-12-01T08:00:00Z'), ...extra,
});

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'My Requests Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11' },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001', '0821110001'),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002', '0821110002'),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
    [`societies/${SID}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '4821') },
    [`societies/${SID}/requests/C-0001`]: req('C-0001', 'BP-0001', { status: 'approved', approvedAt: new Date('2026-12-02T08:00:00Z'), callId: 'L-0001' }),
    [`societies/${SID}/requests/C-0002`]: req('C-0002', 'BP-0002', { status: 'paid', paidAmount: 15000, paidAt: new Date('2026-12-05T08:00:00Z'), payout: { account: 'Sample Bank 1234567890' } }),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Made Up', amount: 75, openedAt: new Date('2026-12-02T08:00:00Z'), due: new Date('2026-12-07T08:00:00Z'), collected: 9000 }, // 5 days to pay
    [`societies/${SID}/admins/${ADMIN}`]: { email: ADMIN, name: 'Full', role: 'full', popia: { version: '2026-11' } },
    [`societies/${OTHER}`]: { name: 'Other society', popiaVersion: '2026-11' },
    [`societies/${OTHER}/requests/C-0001`]: req('C-0001', 'BP-0001'),
  });
});

async function signIn(bp, cell) {
  const c = client();
  c.asMember((await c.call('memberSignIn', { sid: SID, bp, cell, code: '4821' })).token);
  return c;
}

test('a member sees only their own requests, with only the safe fields', async () => {
  const a = await signIn('BP-0001', '0821110001');
  // Asking for another member's BP number or another society changes nothing: the token decides.
  const r = await a.call('memberRequests', { sid: OTHER, bp: 'BP-0002', no: 'C-0002' });
  assert.deepStrictEqual(r.requests.map((x) => x.no), ['C-0001']);
  assert.deepStrictEqual(r.requests[0], { no: 'C-0001', status: 'approved', person: 'Person1', received: '2026-12-01T08:00:00.000Z', checked: '2026-12-02T08:00:00.000Z', due: '2026-12-07T08:00:00.000Z', paid: '', amount: 0, letter: '', canLetter: true });
  const text = JSON.stringify(r);
  for (const secret of ['0086', 'hash-made-up', '0829990001', '0829990002', 'B7654321', 'Certname', 'Madeupsurname', 'phoned', '9000', 'C-0002']) assert.ok(!text.includes(secret), `left out: ${secret}`);
  const b = await signIn('BP-0002', '0821110002');
  const rb = await b.call('memberRequests', { bp: 'BP-0001' });
  assert.deepStrictEqual(rb.requests.map((x) => [x.no, x.status, x.amount]), [['C-0002', 'paid', 15000]]);
  assert.ok(!JSON.stringify(rb).includes('Sample Bank'));
});

test('a member cannot read a request document directly, their own or another member\'s', async () => {
  const a = await signIn('BP-0001', '0821110001');
  for (const path of [`societies/${SID}/requests/C-0001`, `societies/${SID}/requests/C-0002`]) assert.match(await errOf(a.read({ path })), /permissions/, path);
  assert.match(await errOf(a.read({ parent: `societies/${SID}/requests`, where: [['bp', '==', 'BP-0001']] })), /permissions/);
});

test('not signed in, or signed in as an admin: refused', async () => {
  assert.match(await errOf(client().call('memberRequests', { sid: SID, bp: 'BP-0001' })), /sign in again/);
  const ad = client(); ad.asAdmin(await adminToken(ADMIN));
  assert.match(await errOf(ad.call('memberRequests', { sid: SID, bp: 'BP-0001' })), /sign in again/);
});
