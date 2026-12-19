// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// "I forgot my secret code": the same reply for everyone, a request only when the details match, and an admin sends a sign-in link
// (2.29.0: with it the member chooses the new code; the admin never sees it).
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, codeHash, errOf } from './helpers.mjs';

const SID = newSid('codereq');
const tag = SID.slice(-6);
const FULL = `full-${tag}@test.local`, LTD = `ltd-${tag}@test.local`;
const A = client(), L = client(), pub = client(), M = client();
const mem = (bp, name, extra = {}) => ({ bp, name, surname: 'Codetest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [], ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Code Test', memberUrl: 'https://members.example.org', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [FULL] },
    [`societies/${SID}/admins/${FULL}`]: { email: FULL, name: 'Admin Full', role: 'full', popia: { version: '2026-11' } },
    [`societies/${SID}/admins/${LTD}`]: { email: LTD, name: 'Admin Limited', role: 'limited', popia: { version: '2026-11' } },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001', 'One', { family: [{ id: 'k1', name: 'Kin Codetest', role: 'next-of-kin', cell: '0835550001' }] }),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002', 'Two'),
    [`societies/${SID}/members/BP-0003`]: mem('BP-0003', 'Three', { status: 'left' }),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
  });
  for (const [who, email] of [[A, FULL], [L, LTD]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
});

test('the reply is the same for every set of details, and only matching details make a request', async () => {
  const same = { ok: true };
  assert.deepStrictEqual(await pub.call('requestNewCode', { sid: SID, bp: 'BP-0001', cell: '0821230000' }), same);   // a real member and number
  assert.deepStrictEqual(await pub.call('requestNewCode', { sid: SID, bp: 'BP-0099', cell: '0821230000' }), same);   // no such member
  assert.deepStrictEqual(await pub.call('requestNewCode', { sid: SID, bp: 'BP-0002', cell: '0829999999' }), same);   // number does not match
  assert.deepStrictEqual(await pub.call('requestNewCode', { sid: SID, bp: 'BP-0003', cell: '0821230000' }), same);   // a member who has left
  assert.deepStrictEqual(await pub.call('requestNewCode', { sid: SID, bp: 'x', cell: '' }), same);                  // rubbish
  assert.strictEqual((await readDoc(`societies/${SID}/codeRequests/BP-0001`)).status, 'waiting');
  for (const bp of ['BP-0099', 'BP-0002', 'BP-0003']) assert.strictEqual(await readDoc(`societies/${SID}/codeRequests/${bp}`), null, `no request for ${bp}`);
});

test('the next of kin number also works, and a second request within the hour changes nothing', async () => {
  await pub.call('requestNewCode', { sid: SID, bp: 'BP-0002', cell: '0821230000' });
  const first = await readDoc(`societies/${SID}/codeRequests/BP-0002`);
  assert.strictEqual(first.status, 'waiting');
  await pub.call('requestNewCode', { sid: SID, bp: 'BP-0001', cell: '0835550001' });
  const again = await readDoc(`societies/${SID}/codeRequests/BP-0002`);
  assert.deepStrictEqual(again.at, first.at, 'one request per BP number per hour');
});

test('full admins see requests, limited admins do not; sending a sign-in link closes the request; the member chooses the new code and the old one stops working', async () => {
  const q = await A.read({ parent: `societies/${SID}/codeRequests`, where: [['status', '==', 'waiting']] });
  assert.ok(q.docs.some((d) => d.id === 'BP-0001'));
  assert.match(await errOf(L.read({ parent: `societies/${SID}/codeRequests`, where: [['status', '==', 'waiting']] })), /permissions|Missing/i);
  const r = await A.call('adminMember', { sid: SID, bp: 'BP-0001', op: 'link' });
  assert.ok(!('code' in r) && r.wa, 'a link for WhatsApp, never a code');
  assert.strictEqual((await readDoc(`societies/${SID}/codeRequests/BP-0001`)).status, 'done');
  assert.ok((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' })).token, 'the old code works until the member chooses a new one');
  const k = new URL(r.link).searchParams.get('k');
  await pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '0000', newCode: '604917' });
  assert.match(await errOf(M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' })), /could not match/);
  assert.ok((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '604917' })).token);
  await A.call('adminMember', { sid: SID, bp: 'BP-0002', op: 'dismissCodeRequest' });
  assert.strictEqual((await readDoc(`societies/${SID}/codeRequests/BP-0002`)).status, 'dismissed');
});
