// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// When things go wrong, people get a plain message and the system stays safe: no technical words, no data leaks.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, errOf } from './helpers.mjs';

const SID = newSid('neg');
const mem = (bp) => ({ bp, name: 'Neg', surname: 'Tester', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] });
const TECHNICAL = /TypeError|undefined|SQL|stack|ECONN|null value|violates|\bat \w+\./i;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Negative Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11' },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001'),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002'),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
  });
});

test('an unknown action is refused politely', async () => {
  const msg = await errOf(client().call('noSuchAction', { sid: SID }));
  assert.match(msg, /Unknown action/);
  assert.doesNotMatch(msg, TECHNICAL);
});

test('a forged or missing sign-in is refused without leaking anything', async () => {
  const forged = client(); forged.asMember('m.forged.token');
  for (const c of [forged, client()]) {
    const msg = await errOf(c.call('submitPayment', { items: ['REG'], amount: 65 }));
    assert.match(msg, /sign in/i);
    assert.doesNotMatch(msg, TECHNICAL);
    assert.doesNotMatch(msg, /Neg|Tester|0821230000/);
  }
});

test('bad input gives a plain message, never a crash', async () => {
  const M = client();
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' })).token);
  for (const data of [{}, { items: 'x' }, { items: ['REG'], amount: -5 }, { items: ['REG'], amount: 65, file: { type: 'text/html', data: 'AAAA' } }]) {
    const msg = await errOf(M.call('submitPayment', data));
    assert.ok(msg.length > 3, 'there is a message');
    assert.doesNotMatch(msg, TECHNICAL);
  }
});

test('too many wrong codes lock that BP number for a while, with a clear message', async () => {
  const X = client();
  for (let i = 0; i < 5; i++) await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821230000', code: '000' + i }));
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821230000', code: '1111' })), /Too many wrong tries/);
});
