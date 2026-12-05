// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A member changes their own secret code: the current code is needed, easy codes are refused, wrong tries count, and other phones sign out.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, codeHash, errOf } from './helpers.mjs';

const SID = newSid('mycode');
const M = client(), P = client();
const mem = (bp) => ({ bp, name: 'Code', surname: 'Changer', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'My Code Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11' },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001'),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002'),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
    [`societies/${SID}/private/codes/members/BP-0002`]: { hash: await codeHash(SID, 'BP-0002', '4821') },
  });
});

test('a member changes their code; the old one stops working and the new one signs in', async () => {
  const { token } = await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '4821', trusted: true });
  M.asMember(token);
  assert.match(await errOf(M.call('memberChangeCode', { oldCode: '9999', newCode: '7305' })), /current secret code is not right/);
  assert.match(await errOf(M.call('memberChangeCode', { oldCode: '4821', newCode: '1111' })), /too easy to guess/);
  assert.match(await errOf(M.call('memberChangeCode', { oldCode: '4821', newCode: '2345' })), /too easy to guess/);
  assert.match(await errOf(M.call('memberChangeCode', { oldCode: '4821', newCode: '5678' })), /too easy to guess/);
  assert.match(await errOf(M.call('memberChangeCode', { oldCode: '4821', newCode: '12' })), /4 to 6 digits/);
  assert.match(await errOf(M.call('memberChangeCode', { oldCode: '4821', newCode: '4821' })), /same as the old one/);
  assert.match(await errOf(M.call('memberChangeCode', { oldCode: '4821', newCode: '590000' })), /too easy to guess/); // ends like the cellphone number (0821230000)
  const r = await M.call('memberChangeCode', { oldCode: '4821', newCode: '7305' });
  assert.ok(r.token && r.trusted === true);
  assert.match(await errOf(P.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '4821' })), /could not match/);
  assert.ok((await P.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '7305' })).token);
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).cv, 1);
  M.asMember(r.token); // this phone carries on with the fresh session
  assert.ok(await M.call('memberChangeCode', { oldCode: '7305', newCode: '8426' }));
});

test('wrong current codes are counted and block the member, and another member is not affected', async () => {
  const { token } = await M.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821230000', code: '4821' });
  M.asMember(token);
  for (let i = 0; i < 5; i++) await errOf(M.call('memberChangeCode', { oldCode: '0000', newCode: '7305' }));
  assert.match(await errOf(M.call('memberChangeCode', { oldCode: '4821', newCode: '7305' })), /Too many wrong tries/);
  assert.ok((await P.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '8426' })).token);
});

test('someone not signed in cannot change a code', async () => {
  assert.match(await errOf(client().call('memberChangeCode', { sid: SID, bp: 'BP-0001', oldCode: '8426', newCode: '7305' })), /sign in|unauthenticated/i);
});
