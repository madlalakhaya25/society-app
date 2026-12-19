// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Joining, family lists filled in by members, WhatsApp work lists, weekly summary, people listed twice.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('feat');
const tag = SID.slice(-6);
const FULL = `full-${tag}@test.local`, LIM = `lim-${tag}@test.local`;
const anon = client(), A = client(), L = client(), M = client();
const linkFrom = (wa) => new URL(decodeURIComponent(wa.split('?text=')[1]).match(/https:\/\/\S+/)[0]).searchParams.get('k');

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Feature Test Society', memberUrl: 'https://members.example.org', regFee: 65, levy: 65, maxMembers: 50, popiaVersion: '1', supportOpen: true, owners: [FULL] },
    [`societies/${SID}/admins/${FULL}`]: { email: FULL, name: 'Full', role: 'full', popia: { version: '1' } },
    [`societies/${SID}/admins/${LIM}`]: { email: LIM, name: 'Limited', role: 'limited', popia: { version: '1' } },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Thandi', surname: 'Testone', cell: '0821111111', status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'paid' }, popia: { version: '1' }, calls: {}, family: [], invite: { group: 'A', sentAt: new Date('2026-11-01') } },
    [`societies/${SID}/members/BP-0002`]: { bp: 'BP-0002', name: 'Sipho', surname: 'Testtwo', cell: '0822222222', status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'paid' }, calls: {}, family: [{ id: 'x1', name: 'Ayanda Common', role: 'dependent', relationship: 'Niece' }] },
    [`societies/${SID}/members/BP-0003`]: { bp: 'BP-0003', name: 'Lindi', surname: 'Testthree', cell: '0823333333', status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'paid' }, calls: {}, family: [{ id: 'y1', name: 'Common Ayanda', role: 'dependent', relationship: 'Daughter' }] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/counters`]: { nextBp: 3 },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Test Person', amount: 65, openedAt: new Date(), due: new Date(Date.now() + 5 * 864e5) },
  });
  A.asAdmin(await adminToken(FULL));
  L.asAdmin(await adminToken(LIM));
  await A.call('adminRebuildRoster', { sid: SID });
});

test('join page: new member gets the next BP number with their real name; joining twice finds the same number', async () => {
  const info = await anon.call('joinInfo', { sid: SID });
  assert.deepStrictEqual([info.full, info.max, info.waiting], [false, 50, undefined], 'room on the main list: no waiting count');
  const r = await anon.call('joinSociety', { sid: SID, name: '  Nomvula  Grace ', surname: 'Testfour', cell: '083 444 4444' });
  assert.deepStrictEqual([r.bp, r.status, r.place], ['BP-0004', 'active', undefined]);
  assert.match(r.code, /^\d{6}$/, 'the secret code is shown on the join page (2.29.0: 6 digits)');
  const m = await readDoc(`societies/${SID}/members/BP-0004`);
  assert.deepStrictEqual([m.name, m.surname, m.cell, m.joinedOnline, m.invite.group, m.invite.by], ['Nomvula Grace', 'Testfour', '0834444444', true, 'D', 'Shown on the join page']);
  assert.ok(m.invite.sentAt, 'not on the admins\' invite list');
  assert.ok(m.regFee.due, 'gets a pay-by date');
  const me = client();
  me.asMember((await anon.call('memberSignIn', { sid: SID, bp: 'BP-0004', cell: '0834444444', code: r.code })).token);
  assert.strictEqual((await me.read({ path: `societies/${SID}/members/BP-0004` })).data.bp, 'BP-0004', 'signs in with the code at once');
  // The same cellphone and surname again: only the BP number, never a code (no account takeover by joining).
  assert.deepStrictEqual(await anon.call('joinSociety', { sid: SID, name: 'Nomvula', surname: 'Testfour', cell: '0834444444' }), { bp: 'BP-0004', already: true });
  assert.strictEqual(await anon.call('memberSignIn', { sid: SID, bp: 'BP-0004', cell: '0834444444', code: r.code }).then(() => 'ok'), 'ok', 'the first code still works');
  for (let i = 0; i < 3; i++) await anon.call('joinSociety', { sid: SID, name: 'Nomvula', surname: 'Testfour', cell: '0834444444' });
  assert.match(await errOf(anon.call('joinSociety', { sid: SID, name: 'X', surname: 'Y', cell: '0834444444' })), /Too many tries/);
});

test('add a member (admin): the saved name is the name typed', async () => {
  const r = await A.call('adminAddMember', { sid: SID, name: 'Bongani', surname: 'Testfive', cell: '0835555555' });
  const m = await readDoc(`societies/${SID}/members/${r.bp}`);
  assert.deepStrictEqual([m.name, m.surname], ['Bongani', 'Testfive']);
});

test('family list: members fill it in directly the first time; then it closes until an admin allows changes', async () => {
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821111111', code: '1234' })).token);
  const people = [
    { role: 'next-of-kin', name: 'Sipho', surname: 'Testone', relationship: 'Son', cell: '0829990000' },
    { role: 'dependent', name: 'Ayanda', surname: 'Testone', relationship: 'Daughter' },
  ];
  assert.match(await errOf(M.call('memberSaveFamily', { people })), /tick the box/);
  assert.match(await errOf(M.call('memberSaveFamily', { people: [people[0], people[0]], confirm: true })), /only one next of kin/);
  assert.deepStrictEqual(await M.call('memberSaveFamily', { people, confirm: true }), { ok: true, added: 2 });
  const fam = (await readDoc(`societies/${SID}/members/BP-0001`)).family;
  assert.deepStrictEqual(fam.map((p) => [p.name, p.role, p.cell || '']), [['Sipho Testone', 'next-of-kin', '0829990000'], ['Ayanda Testone', 'dependent', '']]);
  const extra = [{ role: 'dependent', name: 'Lwazi', surname: 'Testone', relationship: 'Grandchild' }];
  assert.match(await errOf(M.call('memberSaveFamily', { people: extra, confirm: true })), /closed for changes/);
  const r = await L.call('adminAllowFamily', { sid: SID, bp: 'BP-0001' });
  assert.ok(r.wa.startsWith('https://wa.me/27821111111'));
  assert.deepStrictEqual(await M.call('memberSaveFamily', { people: extra, confirm: true }), { ok: true, added: 1 });
  assert.match(await errOf(M.call('memberSaveFamily', { people: [{ role: 'next-of-kin', name: 'Two', surname: 'Kin', relationship: 'Brother' }], confirm: true })), /already a next of kin/);
  const many = Array.from({ length: 12 }, (_, i) => ({ role: 'dependent', name: 'Child' + 'abcdefghijkl'[i], surname: 'Testone', relationship: 'Grandchild' }));
  assert.match(await errOf(M.call('memberSaveFamily', { people: many, confirm: true })), /14 people. You can add 11 more/);
  assert.strictEqual((await readDoc(`societies/${SID}/stats/roster`)).list.find((e) => e.bp === 'BP-0001').fam, 3);
});

test('WhatsApp work list (2.29.0: full admins only): invites give a sign-in link that works, never a code; family reminders are ticked off', async () => {
  assert.match(await errOf(L.call('adminSendList', { sid: SID, kind: 'invite' })), /Only full admins/, 'the list has members\' cellphone numbers');
  assert.match(await errOf(L.call('adminSendInvite', { sid: SID, bp: 'BP-0002' })), /Only full admins/);
  const inv = (await A.call('adminSendList', { sid: SID, kind: 'invite' })).list.map((x) => x.bp);
  assert.ok(!inv.includes('BP-0001'), 'invite already sent (from the old app) is not repeated');
  assert.ok(!inv.includes('BP-0004'), 'joined online: the code was shown on the join page');
  assert.ok(inv.includes('BP-0002'));
  assert.deepStrictEqual((await A.call('adminSendList', { sid: SID, kind: 'invite', group: 'D' })).list.map((x) => x.bp), []);
  const r = await A.call('adminSendInvite', { sid: SID, bp: 'BP-0002' });
  assert.ok(r.wa.startsWith('https://wa.me/27822222222'));
  assert.ok(!('code' in r) && !/secret code is \d/.test(decodeURIComponent(r.wa)), 'no code in the invite');
  assert.ok((await anon.call('memberLinkSignIn', { sid: SID, bp: 'BP-0002', k: linkFrom(r.wa), last4: '2222', newCode: '396184' })).token, 'the link in the invite works');
  assert.ok(!(await A.call('adminSendList', { sid: SID, kind: 'invite' })).list.some((x) => x.bp === 'BP-0002'));
  const fam = (await A.call('adminSendList', { sid: SID, kind: 'family' })).list.map((x) => x.bp);
  assert.ok(fam.includes('BP-0004') && !fam.includes('BP-0001'));
  await A.call('adminMarkSent', { sid: SID, bp: 'BP-0004' });
  assert.ok(!(await A.call('adminSendList', { sid: SID, kind: 'family' })).list.some((x) => x.bp === 'BP-0004'), 'not again this week');
});

test('weekly summary and contribution reminder ticks', async () => {
  const { text } = await A.call('adminWeekly', { sid: SID });
  assert.match(text, /Active members: 5 of 50/);
  assert.match(text, /Payments to check: 0/);
  assert.match(text, /Members who signed in this week: \d+/);
  assert.match(text, /Sign-in success this week: /);
  assert.match(text, /Payments sent by members themselves: /);
  assert.match(text, /Items still waiting: \d+/);
  assert.doesNotMatch((await L.call('adminWeekly', { sid: SID })).text, /Payments to check/, 'limited admins do not see money');
  assert.doesNotMatch((await L.call('adminWeekly', { sid: SID })).text, /Payments sent by members/, 'nor the payment figures');
  await L.call('adminMarkReminded', { sid: SID, callId: 'L-0001', bp: 'BP-0002' });
  assert.ok((await readDoc(`societies/${SID}/calls/L-0001`)).reminded['BP-0002']);
});

test('people listed twice: found across lists (names in any order); "not the same" hides the pair', async () => {
  const r = await L.call('adminDuplicates', { sid: SID });
  const pair = r.pairs.find((p) => [p.a.bp, p.b.bp].sort().join() === 'BP-0002,BP-0003');
  assert.ok(pair);
  await L.call('adminNotDuplicate', { sid: SID, key: pair.key });
  assert.ok(!(await L.call('adminDuplicates', { sid: SID })).pairs.some((p) => p.key === pair.key));
});
