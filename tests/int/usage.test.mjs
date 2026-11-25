// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The "How the app is doing" numbers: sign-ins that worked and failed are counted, and nothing personal is returned.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, codeHash, newSid, adminToken } from './helpers.mjs';

const SID = newSid('usage');
const A = client(), M = client(), X = client();
const EMAIL = `a-${SID.slice(-6)}@test.local`;
const mem = (bp, name) => ({ bp, name, surname: 'Usagetest', cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Usage Test', regFee: 65, levy: 65, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL] },
    [`societies/${SID}/admins/${EMAIL}`]: { email: EMAIL, name: 'Admin A', role: 'full', popia: { version: '2026-11' } },
    [`societies/${SID}/members/BP-0001`]: mem('BP-0001', 'One'),
    [`societies/${SID}/members/BP-0002`]: mem('BP-0002', 'Two'),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
  });
});

test('sign-ins are counted, and the report holds counts only', async () => {
  await X.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '9999' }).catch(() => {});
  const { token } = await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '1234' });
  assert.ok(token);
  A.asAdmin(await adminToken(EMAIL)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  const r = await A.call('adminUsage', { sid: SID });
  assert.match(r.version, /^\d+\.\d+\.\d+$/);
  assert.strictEqual(r.signIns.ok24h, 1);
  assert.strictEqual(r.signIns.fail24h, 1);
  assert.strictEqual(r.rates.signInSuccess7d, 50);
  assert.strictEqual(r.members.active, 2);
  assert.strictEqual(r.members.seenEver, 1);
  assert.strictEqual(r.members.seen24h, 1);
  const text = JSON.stringify(r);
  assert.ok(!text.includes('0821230000') && !text.includes('Usagetest'), 'no cellphone numbers or names in the report');
});

test('each failed sign-in counts its reason (counts only), and the message the member sees never changes', async () => {
  const { readDoc } = await import('./helpers.mjs');
  const { errOf } = await import('./helpers.mjs');
  const day = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  const before = (await readDoc(`societies/${SID}/usage/${day}`)) || {};
  const n = (k) => (before[k] || 0);
  const same = /We could not match those details/;
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0099', cell: '0821230000', code: '1234' })), same);   // no such member
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0829999999', code: '1234' })), same);   // cellphone does not match
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821230000', code: '0000' })), same);   // wrong code
  for (let i = 0; i < 5; i++) await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821230000', code: '1111' }));
  assert.match(await errOf(X.call('memberSignIn', { sid: SID, bp: 'BP-0002', cell: '0821230000', code: '1111' })), /Too many wrong tries/); // blocked
  const after = await readDoc(`societies/${SID}/usage/${day}`);
  assert.strictEqual((after.failNoMember || 0) - n('failNoMember'), 1);
  assert.strictEqual((after.failCell || 0) - n('failCell'), 1);
  assert.strictEqual((after.failCode || 0) - n('failCode'), 1 + 5 - 0, 'the wrong code on BP-0001 and the five on BP-0002 (no code on file)');
  assert.strictEqual((after.failBlocked || 0) - n('failBlocked'), 1);
  assert.ok(!JSON.stringify(after).includes('BP-0099'), 'no BP number is kept for failures');
});

test('the help number: public, digits only, and only full admins can set it', async () => {
  const pub = client();
  assert.deepStrictEqual(await pub.call('helpInfo', { sid: SID }), { helpCell: '' });
  await A.call('adminSetHelpCell', { sid: SID, cell: '+27 82 555 0101' });
  assert.deepStrictEqual(await pub.call('helpInfo', { sid: SID }), { helpCell: '0825550101' });
  const { errOf } = await import('./helpers.mjs');
  assert.match(await errOf(A.call('adminSetHelpCell', { sid: SID, cell: '123' })), /valid cellphone/);
  await A.call('adminSetHelpCell', { sid: SID, cell: '' });
  assert.deepStrictEqual(await pub.call('helpInfo', { sid: SID }), { helpCell: '' });
});
