// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin sign-in with name + PIN (as in the old app). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { createHash } from 'node:crypto';
import { client, seed, readDoc, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('pin'), OTHER = newSid('pin2');
const tag = SID.slice(-6);
const OWNER = `owner-${tag}@test.local`, LUNGI = `lungi-${tag}@test.local`, OUT = `out-${tag}@test.local`;
const legacy = (pin) => createHash('sha256').update('bp-admin-2026|' + pin).digest('hex');
const anon = client();
const withToken = (token) => { const c = client(); c.asAdminPin(token); return c; };
/**
 * 2.29.0: the owner resets another admin's PIN with a one-time link; the admin chooses the new PIN with it. The owner never sees it.
 * Returns the PIN chosen here.
 */
async function resetPin(O, email, pin = '581302') {
  const r = await O.call('adminNewPin', { sid: SID, email });
  assert.ok(!('pin' in r) && /^[a-z0-9]{20}$/.test(r.link), 'a link, never the PIN');
  await anon.call('adminPinLinkSet', { sid: SID, k: r.link, pin });
  return pin;
}

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'PIN Test Society', popiaVersion: '1', owners: [OWNER] },
    [`societies/${SID}/admins/${OWNER}`]: { email: OWNER, name: 'Owner', role: 'full', popia: { version: '1' } },
    [`societies/${SID}/admins/${LUNGI}`]: { email: LUNGI, name: 'Lungi', role: 'limited', popia: { version: '1' }, legacyPinHash: legacy('2468') },
    [`societies/${SID}/admins/${OUT}`]: { email: OUT, name: 'No PIN yet', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'A', status: 'active' },
    [`societies/${OTHER}`]: { name: 'Other', popiaVersion: '1' },
    [`societies/${OTHER}/admins/${LUNGI}`]: { email: LUNGI, name: 'Lungi', role: 'full', popia: { version: '1' } },
    [`societies/${OTHER}/members/BP-0001`]: { bp: 'BP-0001', name: 'B', status: 'active' },
  });
});

test('the sign-in list shows names of admins with a PIN, and nothing else', async () => {
  assert.deepStrictEqual(await anon.call('adminNames', { sid: SID }), { names: ['Lungi'] });
});

test('the PIN from the old app works once, then is re-stored with the stronger hashing', async () => {
  assert.match(await errOf(anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin: '1111' })), /Wrong PIN/);
  const r = await anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin: '2468' });
  assert.match(r.token, /^a\./);
  const doc = await readDoc(`societies/${SID}/admins/${LUNGI}`);
  assert.ok(doc.pinHash && !doc.legacyPinHash, 'old hash replaced');
  assert.ok((await anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin: '2468' })).token, 'same PIN still works');

  const L = withToken(r.token);
  const act = await L.call('adminActivate', {});
  assert.deepStrictEqual(act.societies.map((s) => [s.sid, s.role]), [[SID, 'limited']], 'a PIN sign-in covers only its own society');
  assert.ok((await L.read({ path: `societies/${SID}/members/BP-0001` })).exists);
  assert.match(await errOf(L.read({ path: `societies/${OTHER}/members/BP-0001` })), /permissions/);
  assert.match(await errOf(L.call('adminRebuildRoster', { sid: OTHER })), /not an admin/);
  assert.match(await errOf(L.call('adminRebuildRoster', { sid: SID })), /Only full admins/, 'role rules still apply');
});

test('PIN hashes never reach a browser', async () => {
  const O = client(); O.asAdmin(await adminToken(OWNER));
  const rows = (await O.read({ parent: `societies/${SID}/admins` })).docs.map((d) => d.data);
  assert.ok(rows.every((a) => !('pinHash' in a) && !('legacyPinHash' in a)));
  assert.deepStrictEqual(rows.filter((a) => a.hasPin).map((a) => a.name), ['Lungi']);
});

test('five wrong PINs lock that admin; the owner resets the PIN with a link the admin uses to choose a new one, which also unlocks', async () => {
  for (let i = 0; i < 5; i++) assert.match(await errOf(anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin: '0000' })), /Wrong PIN/);
  assert.match(await errOf(anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin: '2468' })), /Too many wrong PINs/);
  const O = client(); O.asAdmin(await adminToken(OWNER));
  const { link } = await O.call('adminNewPin', { sid: SID, email: LUNGI });
  assert.match(await errOf(anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin: '2468' })), /Wrong PIN|Choose your name/, 'the old PIN stops working at once');
  assert.match(await errOf(anon.call('adminPinLinkSet', { sid: SID, k: link, pin: '111111' })), /too easy/);
  const set = await anon.call('adminPinLinkSet', { sid: SID, k: link, pin: '736205' });
  assert.ok(set.token && set.email === LUNGI);
  assert.match(await errOf(anon.call('adminPinLinkSet', { sid: SID, k: link, pin: '736205' })), /expired or was already used/, 'the link works once');
  const r = await anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin: '736205' });
  assert.match(await errOf(withToken(r.token).call('adminNewPin', { sid: SID, email: OWNER })), /Only the society owner/);
  assert.match(await errOf(withToken(r.token).call('adminNewPin', { sid: SID })), /sign in with Google/, 'a new PIN for oneself needs a Google sign-in');
  const log = (await O.read({ parent: `societies/${SID}/log` })).docs.map((d) => d.data.action);
  assert.ok(log.includes("Reset an admin's PIN") && log.includes('Chose a new PIN with a link'), 'the admin can see it was done');
});

test('a newer reset link replaces the older one; only the owner resets another admin\'s PIN', async () => {
  const O = client(); O.asAdmin(await adminToken(OWNER));
  const first = (await O.call('adminNewPin', { sid: SID, email: LUNGI })).link;
  const second = (await O.call('adminNewPin', { sid: SID, email: LUNGI })).link;
  assert.match(await errOf(anon.call('adminPinLinkSet', { sid: SID, k: first, pin: '736205' })), /expired or was already used/);
  await anon.call('adminPinLinkSet', { sid: SID, k: second, pin: '736205' });
});

test('a 7-day (trusted) PIN session stops working after a new PIN or a changed PIN', async () => {
  const O = client(); O.asAdmin(await adminToken(OWNER));
  const pin = await resetPin(O, LUNGI);
  const trusted = (await anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin, trusted: true })).token;
  const L = withToken(trusted);
  assert.deepStrictEqual((await L.call('adminActivate', {})).societies.map((x) => x.sid), [SID], 'works while the PIN is unchanged');
  await O.call('adminNewPin', { sid: SID, email: LUNGI });
  assert.match(await errOf(L.call('adminRebuildRoster', { sid: SID })), /PIN was changed/, 'a reset signs out every phone at once');
  assert.deepStrictEqual((await L.call('adminActivate', {})).societies, [], 'no society is listed for the old token');
  assert.match(await errOf(L.read({ path: `societies/${SID}/members/BP-0001` })), /permissions/);
});

test('removing an admin ends their PIN session at once; forged tokens are refused', async () => {
  const O = client(); O.asAdmin(await adminToken(OWNER));
  const pin = await resetPin(O, LUNGI, '529417');
  const L = withToken((await anon.call('adminPinSignIn', { sid: SID, name: 'Lungi', pin })).token);
  await O.call('adminSetAdmin', { sid: SID, email: LUNGI, role: null });
  assert.match(await errOf(L.read({ path: `societies/${SID}/members/BP-0001` })), /permissions/);
  assert.match(await errOf(withToken('a.eyJyb2xlIjoiYWRtaW4ifQ.AAAA').call('adminActivate', {})), /sign in/i);
  assert.match(await errOf(O.call('adminSetAdmin', { sid: SID, email: OUT, name: 'Owner', role: 'full' })), /already has this name/);
});

test('change my PIN: the current PIN is needed; Google-only admins can set a first PIN', async () => {
  const O = client(); O.asAdmin(await adminToken(OWNER));
  assert.match(await errOf(O.call('adminChangePin', { sid: SID, newPin: '12' })), /6 to 8 digits/);
  for (const newPin of ['111111', '123456']) assert.match(await errOf(O.call('adminChangePin', { sid: SID, newPin })), /too easy to guess/, '2.55.6: as for a member\'s code');
  await O.call('adminChangePin', { sid: SID, newPin: '135790' });
  assert.match(await errOf(O.call('adminChangePin', { sid: SID, oldPin: '000000', newPin: '246800' })), /current PIN is wrong/);
  await O.call('adminChangePin', { sid: SID, oldPin: '135790', newPin: '246800' });
  assert.ok((await anon.call('adminPinSignIn', { sid: SID, name: 'Owner', pin: '246800' })).token);
  // An owner who forgot their PIN signs in with Google and makes themselves a new one (shown only to them).
  const own = await O.call('adminNewPin', { sid: SID, email: OWNER });
  assert.match(own.pin, /^\d{6}$/);
  assert.ok((await anon.call('adminPinSignIn', { sid: SID, name: 'Owner', pin: own.pin })).token);
});

test('POPIA acceptance list: owners only', async () => {
  const O = client(); O.asAdmin(await adminToken(OWNER));
  const r = await O.call('adminPopiaStats', { sid: SID });
  assert.deepStrictEqual([r.active, r.accepted, r.missing.map((m) => m.bp)], [1, 0, ['BP-0001']]);
  const X = client(); X.asAdmin(await adminToken(OUT));
  assert.match(await errOf(X.call('adminPopiaStats', { sid: SID })), /owner|POPIA/);
});
