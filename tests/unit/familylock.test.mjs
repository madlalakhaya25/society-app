// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.5, the owner's decision of 23 December 2026: once family lists are locked (society.familyLockAt), a member who never had
// anybody on their list saves their first list themselves, once. After that only an admin adds or changes people.
// With the small in-memory store (memdb.mjs). All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { familyOpen, memberSaveFamily, adminAllowFamily } from '../../supabase/functions/api/lib/family.js';
import { memberRequestAddPerson, LISTS_CLOSED } from '../../supabase/functions/api/lib/adminfamily.js';
import { firstListOf, listsLocked } from '../../supabase/functions/api/lib/waiting.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), PAST = NOW - DAY, AHEAD = NOW + DAY;
const paid = { regFee: { status: 'paid' } }, kin = { id: 'k', name: 'Kin Pretend' };
const died = { ...kin, deceasedAt: '2026-12-01' }, week = { familyOpenUntil: new Date(NOW + 5 * DAY) };

test('lists are locked from the lock time on, and never while there is none', () => {
  assert.deepStrictEqual([listsLocked(0, NOW), listsLocked(AHEAD, NOW), listsLocked(NOW, NOW), listsLocked(PAST, NOW)], [false, false, true, true]);
});

test('locked: open only for a member who never had anybody on their list', () => {
  const open = (m) => familyOpen(m, NOW, PAST);
  assert.strictEqual(open({}), true);
  assert.strictEqual(open({ family: [], removed: [] }), true);
  assert.strictEqual(open({ family: [], ...week }), true); // no list yet: the 7 days change nothing
  assert.strictEqual(open({ family: [kin], ...paid }), false);
  assert.strictEqual(open({ family: [died], ...paid }), false); // the only person passed away
  assert.strictEqual(open({ family: [], removed: [kin], ...paid }), false); // everybody was removed
  assert.strictEqual(open({ family: [kin], ...paid, ...week }), false); // the lock beats an admin's 7 days
});

test('before the lock (or with none) nothing changed', () => {
  for (const lock of [0, AHEAD]) {
    assert.strictEqual(familyOpen({ family: [died] }, NOW, lock), true);
    assert.strictEqual(familyOpen({ family: [kin] }, NOW, lock), false);
    assert.strictEqual(familyOpen({ family: [kin], ...week }, NOW, lock), true);
  }
  assert.deepStrictEqual([familyOpen({ family: [kin], ...paid }, NOW, 0), familyOpen({ family: [kin], ...paid }, NOW, AHEAD)], [false, true]);
});

let docs;
const me = (data) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: 'BP-0001' } }, data });
const boss = { auth: { uid: 'a', token: { email: 'one@test.local', email_verified: true } }, data: { sid: 'demo', bp: 'BP-0001' } };
const person = (name, role = 'dependent') => ({ name, surname: 'Pretend', relationship: 'Son', role });
const save = (...people) => memberSaveFamily(me({ people, confirm: true }));
const family = () => docs[`${S}/members/BP-0001`].family;

test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', popiaVersion: '1', waitFrom: '2026-11-30', familyLockAt: new Date(PAST) },
    [`${S}/admins/one@test.local`]: { name: 'Admin One', email: 'one@test.local', role: 'full', popia: { version: '1' } },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Test', surname: 'Member', cell: '0710000001', status: 'active', joinedAt: new Date(PAST), regFee: { status: 'unpaid' }, family: [] },
  };
  env.db = memDb(docs);
});

test('locked: a first list is saved once, marked as the first list, and the second save is refused', async () => {
  assert.deepStrictEqual(await save(person('Ayanda', 'next-of-kin'), person('Lwazi'), person('Sipho')), { ok: true, added: 3 });
  assert.deepStrictEqual(family().map((p) => [p.name, p.role, p.firstList, p.keyedBy]), [['Ayanda Pretend', 'next-of-kin', true, 'Member'], ['Lwazi Pretend', 'dependent', true, 'Member'], ['Sipho Pretend', 'dependent', true, 'Member']]);
  await assert.rejects(save(person('Thabo')), { message: LISTS_CLOSED });
  assert.strictEqual(family().length, 3);
});

test('locked: the other checks stay (14 people, one next of kin, twice, the tick)', async () => {
  await assert.rejects(memberSaveFamily(me({ people: [person('Lwazi')] })), /tick the box/);
  await assert.rejects(save(person('Ayanda', 'next-of-kin'), person('Lwazi', 'next-of-kin')), /only one next of kin/);
  await assert.rejects(save(person('Lwazi'), person('Lwazi')), /Lwazi Pretend/);
  await assert.rejects(save(...Array.from({ length: 15 }, (_, i) => person('Child' + 'abcdefghijklmno'[i]))), /14 people/);
  assert.strictEqual(family().length, 0);
});

test('locked: a person an admin sent in and still waiting is not a list, but the same name twice is refused', async () => {
  docs[`${S}/approvals/a1`] = { id: 'a1', bp: 'BP-0001', kind: 'add', status: 'waiting', person: { name: 'Lwazi Pretend', relationship: 'Son', role: 'dependent' } };
  await assert.rejects(save(person('Lwazi')), /Lwazi Pretend/);
  assert.strictEqual((await save(person('Sipho'))).added, 1);
});

test('locked: a member never asks for one person, and an admin cannot open the list for 7 days', async () => {
  await assert.rejects(memberRequestAddPerson(me(person('Lwazi'))), { message: LISTS_CLOSED });
  await assert.rejects(adminAllowFamily(boss), /Family lists are closed.*Nothing was saved/);
  assert.strictEqual(docs[`${S}/members/BP-0001`].familyOpenUntil, undefined);
  docs[S].familyLockAt = new Date(AHEAD);
  assert.ok((await adminAllowFamily(boss)).wa.includes('27710000001'));
});

test('the member page uses the same rule, and its words outside t() are translated', async () => {
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  assert.match(app, /function familyOpen\(\) \{\n {2}if \(listsLocked\(lockAt\(\)\)\) return firstListOf\(ME\);/);
  assert.strictEqual(firstListOf({ family: [] }), true);
  for (const code of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    for (const s of [LISTS_CLOSED, 'Family lists are closed', 'Add your next of kin and the people you want supported (14 people at most).']) assert.ok(d[s], `${code}: ${s}`);
  }
});
