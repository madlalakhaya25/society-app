// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Changes to who controls the money wait 48 hours, are shown to every full admin, and can be stopped. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('guard');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local`, n: `n-${tag}@test.local` };
const A = client(), B = client(), C = client();

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Guard Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a, E.b] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Owner A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Owner B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c);
});

test('a new admin waits 48 hours; only one change waits at a time; any full admin can stop it', async () => {
  const r = await A.call('adminSetAdmin', { sid: SID, email: E.n, name: 'New Person', role: 'full' });
  assert.strictEqual(r.waiting, true);
  assert.ok(await readDoc(`societies/${SID}/admins/${E.n}`).then((d) => !d, () => true), 'not an admin yet');
  const s = await readDoc(`societies/${SID}`);
  assert.strictEqual(s.pendingChange.admin.email, E.n);
  assert.ok(s.pendingChange.applyAtMs - Date.now() > 47 * 36e5);
  assert.match(await errOf(A.call('adminSetAdmin', { sid: SID, email: E.c, name: 'Admin C', role: 'full' })), /already waiting/);
  assert.match(await errOf(C.call('adminStopChange', { sid: SID, id: s.pendingChange.id })), /full admins/);
  await B.call('adminStopChange', { sid: SID, id: s.pendingChange.id });
  const after = await readDoc(`societies/${SID}`);
  assert.strictEqual(after.pendingChange, null);
  assert.match(after.recentChange.text, /Stopped by Owner B/);
});

test('a second owner confirms at once; the owner who asked cannot', async () => {
  await A.call('adminSetAdmin', { sid: SID, email: E.c, name: 'Admin C', role: 'full' });
  const { pendingChange } = await readDoc(`societies/${SID}`);
  assert.match(await errOf(A.call('adminConfirmChange', { sid: SID, id: pendingChange.id })), /different owner/);
  await B.call('adminConfirmChange', { sid: SID, id: pendingChange.id });
  assert.strictEqual((await readDoc(`societies/${SID}/admins/${E.c}`)).role, 'full');
  assert.match((await readDoc(`societies/${SID}`)).recentChange.text, /^Done:/);
});

test('taking power away is at once, and a due change is made when an admin signs in', async () => {
  await A.call('adminSetAdmin', { sid: SID, email: E.c, name: 'Admin C', role: 'limited' });
  assert.strictEqual((await readDoc(`societies/${SID}/admins/${E.c}`)).role, 'limited');
  await A.call('adminSetAdmin', { sid: SID, email: E.n, name: 'New Person', role: 'limited' });
  const { pendingChange } = await readDoc(`societies/${SID}`);
  await seed({ [`societies/${SID}`]: { pendingChange: { ...pendingChange, applyAtMs: Date.now() - 1000 } } }, true);
  await B.call('adminActivate', {});
  assert.strictEqual((await readDoc(`societies/${SID}/admins/${E.n}`)).role, 'limited');
});
