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
