// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The admin suggestion box: any admin can add, only full admins can change the status.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('ideas');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), C = client();

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Ideas Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited' },
  });
});

test('ideas can be added and listed by any admin; only full admins set the status', async () => {
  for (const [who, email] of [[A, E.a], [C, E.c]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  assert.match(await errOf(C.call('adminIdeaAdd', { sid: SID, title: 'x' })), /short title/);
  const { id } = await C.call('adminIdeaAdd', { sid: SID, kind: 'bug', title: 'The list is slow on my phone', details: 'Takes long to open' });
  const { items } = await A.call('adminIdeas', { sid: SID });
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].status, 'new');
  assert.match(await errOf(C.call('adminIdeaSet', { sid: SID, id, status: 'done' })), /Only full admins/);
  assert.match(await errOf(A.call('adminIdeaSet', { sid: SID, id, status: 'whatever' })), /status/);
  await A.call('adminIdeaSet', { sid: SID, id, status: 'planned', note: 'Next release' });
  assert.strictEqual((await C.call('adminIdeas', { sid: SID })).items[0].status, 'planned');
});
