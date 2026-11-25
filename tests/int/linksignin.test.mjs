// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The one-time sign-in link, and the 30-day "own phone" sign-in that a new secret code ends.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('link');
const tag = SID.slice(-6);
const OWNER = `own-${tag}@test.local`;
const A = client(), pub = client();
const mem = (bp, name, extra = {}) => ({ bp, name, surname: 'Linktest', cell: '0821234567', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [], ...extra });
const NO = /link has expired or did not work/;
const tokenFrom = (invite) => { const text = new URL(invite).searchParams.get('text'); const m = text.match(/[?&]k=([a-z0-9]+)/); return m && m[1]; };

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Link Test', memberUrl: 'https://members.example.org', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [OWNER] },
    [`societies/${SID}/admins/${OWNER}`]: { email: OWNER, name: 'Owner', role: 'full', popia: { version: '2026-11' } },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001', 'One', { family: [{ id: 'k1', name: 'Kin Linktest', role: 'next-of-kin', cell: '0839876543' }] }),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002', 'Two'),
    [`societies/${SID}/members/BP-0003`]: mem('BP-0003', 'Three'),
  });
  A.asAdmin(await adminToken(OWNER)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
});

test('a new code comes with a link that has only the BP number and a one-time key', async () => {
  const r = await A.call('adminMember', { sid: SID, bp: 'BP-0001', op: 'code' });
  const text = new URL(r.invite).searchParams.get('text');
  assert.match(text, /https:\/\/members\.example\.org\/\?bp=0001&k=[a-z0-9]{20}/);
  assert.ok(text.includes(r.code), 'the code is still in the message');
  assert.ok(!text.includes('0821234567') && !text.includes('4567'), 'the cellphone number is not in the link');
});

test('the link works once with the last 4 digits (own or next of kin number); every failure looks the same', async () => {
  const k = tokenFrom((await A.call('adminMember', { sid: SID, bp: 'BP-0001', op: 'code' })).invite);
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '0000' })), NO);       // wrong digits
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k: 'wrongkeywrongkeywrong', last4: '4567' })), NO); // wrong key
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0099', k, last4: '4567' })), NO);      // no such member
  const r = await pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '6543' });                      // the next of kin's number
  assert.match(r.token, /^m\./);
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '4567' })), NO);       // used up
  const M = client(); M.asMember(r.token);
  assert.strictEqual((await M.read({ path: `societies/${SID}/members/BP-0001` })).data.name, 'One');
});

test('five wrong tries use the link up', async () => {
  const k = tokenFrom((await A.call('adminMember', { sid: SID, bp: 'BP-0002', op: 'code' })).invite);
  for (let i = 0; i < 5; i++) assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0002', k, last4: '1111' })), NO);
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0002', k, last4: '4567' })), NO, 'even the right digits no longer work');
});

test('own-phone sign-in lasts 30 days and ends when the member is given a new secret code', async () => {
  const first = await A.call('adminMember', { sid: SID, bp: 'BP-0003', op: 'code' });
  const t1 = (await pub.call('memberSignIn', { sid: SID, bp: 'BP-0003', cell: '0821234567', code: first.code, trusted: true })).token;
  const payload = JSON.parse(Buffer.from(t1.split('.')[1], 'base64url').toString());
  assert.ok(payload.trusted && payload.exp - Date.now() > 29 * 864e5, 'about 30 days');
  const M = client(); M.asMember(t1);
  assert.strictEqual((await M.read({ path: `societies/${SID}/members/BP-0003` })).data.name, 'Three');
  const plain = (await pub.call('memberSignIn', { sid: SID, bp: 'BP-0003', cell: '0821234567', code: first.code })).token;
  assert.ok(JSON.parse(Buffer.from(plain.split('.')[1], 'base64url').toString()).exp - Date.now() < 13 * 36e5, 'a normal sign-in is still 12 hours');
  await A.call('adminMember', { sid: SID, bp: 'BP-0003', op: 'code' }); // a new code ends every phone that stayed signed in
  assert.match(await errOf(M.read({ path: `societies/${SID}/members/BP-0003` })), /sign in|permission|unauth/i);
});
