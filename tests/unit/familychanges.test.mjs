// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Changes to a member and their family list, on the server (23 December 2026): a name can never become another person's in small
// steps or by one admin alone, nobody changes their own membership, and a wrong date, relationship or removal can be put right by
// two admins. With the small in-memory store (memdb.mjs). All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminMember, adminAddMember, joinSociety } from '../../supabase/functions/api/lib/adminmembers.js';
import { adminFamily, adminDecideApproval } from '../../supabase/functions/api/lib/adminfamily.js';
import { fileDeathRequest } from '../../supabase/functions/api/lib/member.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as waiting from '../../supabase/functions/api/lib/waiting.js';
import { memDb } from './memdb.mjs';

const S = 'societies/demo', START = '2026-11-30';
const ago = (n) => new Date(Date.now() - n * 864e5), day = (n) => new Date(Date.now() - n * 864e5 + 2 * 36e5).toISOString().slice(0, 10);
const FILE = { type: 'application/pdf', data: Buffer.from('%PDF-1.4 made up').toString('base64') };
let docs;
/** Admin A and B are full admins, L is a limited admin; Z is a full admin whose own membership is BP-0009. */
function world(members = {}, soc = {}) {
  const admin = (id, name, role = 'full', extra = {}) => [`${S}/admins/${id}@t.x`, { email: `${id}@t.x`, name, role, popia: { version: '2' }, ...extra }];
  const member = (bp, m) => [`${S}/members/${bp}`, { bp, name: 'Nomsa', surname: 'Mokoena', cell: '0820000001', status: 'active', joinedAt: ago(300), popia: { version: '2' }, regFee: { status: 'paid' }, calls: {}, family: [], ...m }];
  docs = { [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2', waitFrom: START, maxMembers: 400, ...soc }, [`${S}/stats/roster`]: { list: [] },
    ...Object.fromEntries([admin('a', 'Admin A'), admin('b', 'Admin B'), admin('l', 'Admin L', 'limited'), admin('z', 'Admin Z', 'full', { bp: 'BP-0009' })]),
    ...Object.fromEntries(Object.entries(members).map(([bp, m]) => member(bp, m))) };
  env.db = memDb(docs); env.secret = async () => 'pep'; env.files = { upload: async () => {} };
}
const child = (x = {}) => ({ id: 'c1', name: 'Thandi Mokoena', role: 'dependent', relationship: 'Child', addedAt: ago(300), ...x });
const nok = (x = {}) => ({ id: 'n1', name: 'Zodwa Dube', role: 'next-of-kin', relationship: 'Sibling', cell: '0820000002', addedAt: ago(300), ...x });
const go = (fn, who, data) => fn({ auth: { token: { email: `${who}@t.x`, email_verified: true } }, data: { sid: 'demo', ...data } });
const says = async (p) => { try { const r = await p; return `OK ${JSON.stringify(r)}`; } catch (e) { return e.message; } };
const fam = (who, bp, op, x = {}) => go(adminFamily, who, { bp, op, ...x });
const details = (who, bp, name, surname, cell = '0820000001') => go(adminMember, who, { bp, op: 'details', data: { name, surname, cell } });
const decide = (who, id, approve = true) => go(adminDecideApproval, who, { id, approve });
const m = (bp = 'BP-0001') => docs[`${S}/members/${bp}`];
const logs = () => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/log/`)).map(([, v]) => `${v.action}: ${v.details}`).join('\n');
const OWN = /BP-0009 is your own membership/;

test('two small spelling fixes in a row never swap a person for another', async () => {
  world({ 'BP-0001': { family: [child()] } });
  assert.match(await says(fam('l', 'BP-0001', 'fix', { personId: 'c1', person: { name: 'Thandi Sipho Mokoena' } })), /^OK/);
  assert.strictEqual(m().family[0].originalName, 'Thandi Mokoena');
  assert.match(await says(fam('l', 'BP-0001', 'fix', { personId: 'c1', person: { name: 'Sipho Mokoena' } })), /first on the list as Thandi Mokoena/, 'a limited admin cannot');
  const r = await fam('a', 'BP-0001', 'fix', { personId: 'c1', person: { name: 'Sipho Mokoena' }, reason: 'The wrong person was added by mistake' });
  assert.strictEqual(r.second, true, 'sent for approval as a new person');
  assert.strictEqual(m().family[0].name, 'Thandi Sipho Mokoena', 'nothing changed yet');
  // A fix that still fits the first name is a fix, and the first name stays kept.
  await fam('l', 'BP-0001', 'fix', { personId: 'c1', person: { name: 'Thandiwe Mokoena' } });
  assert.deepStrictEqual([m().family[0].previousName, m().family[0].originalName], ['Thandi Sipho Mokoena', 'Thandi Mokoena']);
  // A record from before this release has only the name before the last fix.
  assert.strictEqual(waiting.sameEntry({ name: 'Thandi Sipho Mokoena', previousName: 'Thandi Mokoena' }, 'Sipho Mokoena'), false);
  assert.strictEqual(waiting.sameEntry({ name: 'Sipho Mokoena', previousName: 'Lerato Mokoena' }, 'Siphu Mokoena'), true, 'a change already accepted before the rule stays');
});

test('the main member: a spelling fix is kept for a later request, another person needs a second full admin', async () => {
  world({ 'BP-0001': {} });
  await details('a', 'BP-0001', 'Nomsa Grace', 'Mokoena');
  assert.deepStrictEqual([m().name, m().previousName, m().mainOriginalName, m().mainFixedBy], ['Nomsa Grace', 'Nomsa Mokoena', 'Nomsa Mokoena', 'Admin A']);
  // Another person, in one step or in two.
  for (const [n, s] of [['Bongani', 'Khumalo'], ['Grace', 'Mokoena']]) {
    const r = await details('a', 'BP-0001', n, s);
    assert.match(r.note, /different full admin must approve/);
    assert.strictEqual(m().name, 'Nomsa Grace', 'nothing changed yet');
    assert.match(await says(decide('a', r.approvalId)), /You keyed this in yourself/);
  }
  const r = await details('a', 'BP-0001', 'Bongani', 'Khumalo');
  await decide('b', r.approvalId);
  assert.deepStrictEqual([m().name, m().surname, m().previousName, m().mainOriginalName], ['Bongani', 'Khumalo', 'Nomsa Grace Mokoena', 'Nomsa Mokoena']);
  // A death reported after the change shows it, so one admin can never approve it alone.
  const q = await fileDeathRequest('demo', 'BP-0001', { personId: 'main', dateOfDeath: day(3), claimant: 'Zodwa Dube', claimantCell: '0820000001', consent: true, file: FILE }, 'Admin: Admin A');
  assert.match(docs[`${S}/requests/${q.requestNo}`].checks, /The main member's name was changed \d+ days? after the death \(was Nomsa Grace Mokoena, first listed as Nomsa Mokoena\)/);
});

test('an admin never changes their own membership or family list', async () => {
  world({ 'BP-0009': { family: [child(), nok()] } });
  assert.match(await says(details('z', 'BP-0009', 'Nomsa Grace', 'Mokoena')), OWN);
  for (const [op, x] of [['fix', { person: { name: 'Thandiwe Mokoena' } }], ['remove', { reason: 'Added by mistake' }], ['nok', {}]]) assert.match(await says(fam('z', 'BP-0009', op, { personId: 'c1', ...x })), OWN, op);
  assert.deepStrictEqual(m('BP-0009').family, [child({ addedAt: m('BP-0009').family[0].addedAt }), nok({ addedAt: m('BP-0009').family[1].addedAt })]);
  assert.match(await says(fam('z', 'BP-0009', 'add', { person: { name: 'Sipho', surname: 'Mokoena', relationship: 'Child' } })), /^OK/, 'they may ask to add someone: a different admin approves it');
  world({ 'BP-0009': { status: 'left', leftAt: ago(20) } });
  assert.match(await says(go(adminMember, 'z', { bp: 'BP-0009', op: 'back', data: { reason: 'Changed their mind' } })), OWN);
});
