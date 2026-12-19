// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// An admin keys in several people for one member at once: all are sent for approval, or none.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('fmany');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const A = client(), B = client();
const P = (name, rel, role) => ({ name, surname: 'Manytest', relationship: rel, role });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Many Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'One', surname: 'Manytest', cell: '0821230001', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, family: [] },
  });
});

test('several people go for approval together, and a different admin approves them', async () => {
  for (const [who, email] of [[A, E.a], [B, E.b]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  const r = await A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'addMany', persons: [{ ...P('Ayanda', 'Child', 'next-of-kin'), cell: '082 123 4567' }, P('Lerato', 'Child', 'dependent'), P('Thabo', 'Sibling', 'dependent')] });
  assert.strictEqual(r.count, 3);
  assert.strictEqual(r.ids.length, 3);
  assert.match(await errOf(A.call('adminDecideApproval', { sid: SID, id: r.ids[0], approve: true })), /different admin/);
  for (const id of r.ids) await B.call('adminDecideApproval', { sid: SID, id, approve: true });
  const m = (await A.read({ path: `societies/${SID}/members/BP-0001` })).data;
  assert.deepStrictEqual(m.family.map((p) => p.name).sort(), ['Ayanda Manytest', 'Lerato Manytest', 'Thabo Manytest']);
  assert.strictEqual(m.family.filter((p) => p.role === 'next-of-kin').length, 1);
  assert.strictEqual(m.family.find((p) => p.role === 'next-of-kin').cell, '0821234567');
});

test('nothing is sent if one person is wrong, if there are two next of kin, or if the list would overflow', async () => {
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'addMany', persons: [P('Nomsa', 'Child', 'dependent'), { name: 'X', surname: 'Manytest', relationship: 'Son' }] })), /name and surname/);
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'addMany', persons: [P('Nomsa', 'Child', 'next-of-kin')] })), /already a next of kin/);
  const many = Array.from({ length: 12 }, (_, i) => P('Person' + String.fromCharCode(97 + i), 'Cousin', 'dependent'));
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'addMany', persons: many })), /only 11 more can be added/);
});

test('the next of kin cellphone can be changed (2.29.0: when a different full admin confirms it); a bad one is refused, only for the next of kin', async () => {
  const m0 = (await A.read({ path: `societies/${SID}/members/BP-0001` })).data;
  const nok = m0.family.find((p) => p.role === 'next-of-kin'), dep = m0.family.find((p) => p.role !== 'next-of-kin');
  const ask = await A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'cell', personId: nok.id, person: { cell: '+27 83 555 1212' } });
  assert.ok(ask.second && /^N-\d{4}$/.test(ask.cellChange), 'waits for a second full admin');
  assert.strictEqual((await A.read({ path: `societies/${SID}/members/BP-0001` })).data.family.find((p) => p.id === nok.id).cell, '0821234567', 'not changed yet');
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'cell', personId: nok.id, person: { cell: '0835551213' } })), /already waiting/);
  assert.match(await errOf(A.call('adminCellDecide', { sid: SID, no: ask.cellChange, decision: 'confirmed' })), /different full admin/);
  const done = await B.call('adminCellDecide', { sid: SID, no: ask.cellChange, decision: 'confirmed' });
  assert.ok(done.wa.startsWith('https://wa.me/27821234567'), 'a WhatsApp notice for the OLD number');
  assert.ok(!decodeURIComponent(done.wa).includes('0835551212') && decodeURIComponent(done.wa).includes('1212'), 'only the last 4 digits of the new number');
  const m1 = (await A.read({ path: `societies/${SID}/members/BP-0001` })).data;
  assert.strictEqual(m1.family.find((p) => p.id === nok.id).cell, '0835551212');
  assert.match(await errOf(B.call('adminCellDecide', { sid: SID, no: ask.cellChange, decision: 'confirmed' })), /already dealt with/);
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'cell', personId: nok.id, person: { cell: '12345' } })), /valid cellphone/);
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'cell', personId: dep.id, person: { cell: '0835551212' } })), /next of kin/);
});

test('approving several at once applies each one, and skips (with the reason) one the same admin keyed in', async () => {
  const mine = await A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'addMany', persons: [P('Bulka', 'Child', 'dependent'), P('Bulkb', 'Child', 'dependent'), P('Bulkc', 'Child', 'dependent')] });
  const other = await B.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'addMany', persons: [P('Bulkz', 'Child', 'dependent')] });
  const r = await B.call('adminDecideApproval', { sid: SID, ids: [...mine.ids, ...other.ids], approve: true });
  assert.strictEqual(r.done, 3);
  assert.strictEqual(r.skipped, 1);
  const bad = r.results.find((x) => !x.ok);
  assert.strictEqual(bad.id, other.ids[0]);
  assert.match(bad.reason, /different admin/);
  const names = (await A.read({ path: `societies/${SID}/members/BP-0001` })).data.family.map((p) => p.name);
  for (const n of ['Bulka', 'Bulkb', 'Bulkc']) assert.ok(names.includes(n + ' Manytest'));
  assert.ok(!names.includes('Bulkz Manytest'));
  assert.match(await errOf(B.call('adminDecideApproval', { sid: SID, ids: Array.from({ length: 31 }, (_, i) => 'x' + i), approve: true })), /30 or fewer/);
});
