// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The one-time sign-in link, and the 30-day "own phone" sign-in that a new secret code ends.
// 2.29.0 (the owner's decision of 19 Dec 2026: admins no longer see members' secret codes): "Send sign-in link" gives the admin a
// link, never a code. The member opens it, types the last 4 digits of their cellphone number and chooses their own secret code.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken, errOf, readDoc, codeHash } from './helpers.mjs';

const SID = newSid('link');
const tag = SID.slice(-6);
const OWNER = `own-${tag}@test.local`;
const A = client(), pub = client();
const mem = (bp, name, extra = {}) => ({ bp, name, surname: 'Linktest', cell: '0821234567', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [], ...extra });
const NO = /link has expired or did not work/;
const tokenFrom = (wa) => { const text = new URL(wa).searchParams.get('text'); const m = text.match(/[?&]k=([a-z0-9]+)/); return m && m[1]; };
const sendLink = (bp) => A.call('adminMember', { sid: SID, bp, op: 'link' });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Link Test', memberUrl: 'https://members.example.org', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [OWNER] },
    [`societies/${SID}/admins/${OWNER}`]: { email: OWNER, name: 'Owner', role: 'full', popia: { version: '2026-11' } },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001', 'One', { family: [{ id: 'k1', name: 'Kin Linktest', role: 'next-of-kin', cell: '0839876543' }] }),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002', 'Two'),
    [`societies/${SID}/members/BP-0003`]: mem('BP-0003', 'Three'),
    [`societies/${SID}/private/codes/members/BP-0003`]: { hash: await codeHash(SID, 'BP-0003', '4821') },
  });
  A.asAdmin(await adminToken(OWNER)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
});

test('"Send sign-in link": only the BP number and a one-time key, and never a secret code', async () => {
  const r = await sendLink('BP-0001');
  const text = new URL(r.wa).searchParams.get('text');
  assert.match(text, /https:\/\/members\.example\.org\/\?bp=0001&k=[a-z0-9]{20}/);
  assert.strictEqual(r.link, text.match(/https:\/\/\S+/)[0], 'the link alone, to copy');
  assert.ok(!('code' in r), 'no secret code is sent back to the admin');
  assert.ok(!/\d{4,}/.test(text.replace(/https:\/\/\S+/, '')), 'no code in the message');
  assert.ok(!text.includes('0821234567') && !text.includes('4567'), 'the cellphone number is not in the link');
  // The older name of the action (op 'code', from an admin page not yet updated) does the same.
  const old = await A.call('adminMember', { sid: SID, bp: 'BP-0001', op: 'code' });
  assert.ok(old.wa && !('code' in old));
  // 2.55.6: tapping the older link, however often, never uses up the newer one.
  for (let i = 0; i < 5; i++) assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k: tokenFrom(r.wa), last4: '4567', newCode: '583920' })), NO, 'a newer link replaces the older one');
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k: tokenFrom(old.wa), last4: '4567' })), /choose your own secret code/, 'the newer one still works');
});

test('the link works once with the last 4 digits (own or next of kin number) and a code the member chooses; every failure looks the same', async () => {
  const k = tokenFrom((await sendLink('BP-0001')).wa);
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '0000', newCode: '583920' })), NO);       // wrong digits
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k: 'wrongkeywrongkeywrong', last4: '4567', newCode: '583920' })), NO); // wrong key
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0099', k, last4: '4567', newCode: '583920' })), NO);      // no such member
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '6543' })), /choose your own secret code/, 'right, but no code chosen: the link is kept');
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '6543', newCode: '123456' })), /easy to guess|6 digits/i, 'a weak code is refused before the link is used');
  // 2.55.6: a code that ends like the cellphone number is named only to someone with the right link and digits.
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k: 'wrongkeywrongkeywrong', last4: '0000', newCode: '584567' })), NO);
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '6543', newCode: '584567' })), /end of your cellphone number/);
  const r = await pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '6543', newCode: '583920' });                      // the next of kin's number
  assert.match(r.token, /^m\./);
  assert.strictEqual(r.codeSet, true);
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0001', k, last4: '4567', newCode: '583920' })), NO);       // used up
  const M = client(); M.asMember(r.token);
  assert.strictEqual((await M.read({ path: `societies/${SID}/members/BP-0001` })).data.name, 'One');
  assert.match((await pub.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821234567', code: '583920' })).token, /^m\./, 'the code the member chose signs them in');
});

test('five wrong tries use the link up', async () => {
  const k = tokenFrom((await sendLink('BP-0002')).wa);
  for (let i = 0; i < 5; i++) assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0002', k, last4: '1111', newCode: '583920' })), NO);
  assert.match(await errOf(pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0002', k, last4: '4567', newCode: '583920' })), NO, 'even the right digits no longer work');
});

test('a sign-in lasts 30 days on the own phone; a new code the member chooses ends every session, 12-hour ones too; the old 4-digit code works until then', async () => {
  const t1 = (await pub.call('memberSignIn', { sid: SID, bp: 'BP-0003', cell: '0821234567', code: '4821', trusted: true })).token;
  const payload = JSON.parse(Buffer.from(t1.split('.')[1], 'base64url').toString());
  assert.ok(payload.trusted && payload.exp - Date.now() > 29 * 864e5, 'about 30 days');
  const M = client(); M.asMember(t1);
  assert.strictEqual((await M.read({ path: `societies/${SID}/members/BP-0003` })).data.name, 'Three');
  const plain = (await pub.call('memberSignIn', { sid: SID, bp: 'BP-0003', cell: '0821234567', code: '4821' })).token;
  assert.ok(JSON.parse(Buffer.from(plain.split('.')[1], 'base64url').toString()).exp - Date.now() < 13 * 36e5, 'a normal sign-in is still 12 hours');
  const P = client(); P.asMember(plain);
  const k = tokenFrom((await sendLink('BP-0003')).wa);
  assert.strictEqual((await M.read({ path: `societies/${SID}/members/BP-0003` })).data.name, 'Three', 'sending a link alone signs nobody out');
  await pub.call('memberLinkSignIn', { sid: SID, bp: 'BP-0003', k, last4: '4567', newCode: '740395' });
  assert.match(await errOf(M.read({ path: `societies/${SID}/members/BP-0003` })), /sign in|permission|unauth|access/i);
  assert.match(await errOf(P.read({ path: `societies/${SID}/members/BP-0003` })), /sign in|permission|unauth|access/i, '2.29.0: the 12-hour sign-in ends too');
  assert.match(await errOf(pub.call('memberSignIn', { sid: SID, bp: 'BP-0003', cell: '0821234567', code: '4821' })), /could not match/, 'the old code no longer works');
  assert.strictEqual((await readDoc(`societies/${SID}/private/codes/members/BP-0003`)).digits, 6);
});
