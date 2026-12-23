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
import { read } from '../../supabase/functions/api/lib/reads.js';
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
const decide = (who, id, approve = true, why = '') => go(adminDecideApproval, who, { id, approve, ...(why ? { reason: why } : {}) });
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

/* ---------------- a wrong relationship, birth date or removal put right ---------------- */

const baby = (x = {}) => child({ id: 'b1', name: 'Lwazi Mokoena', relationship: 'Child', addedAt: ago(2), ...x });

test('a relationship, birth date or birth certificate is corrected by two admins, with old and new in the log', async () => {
  world({ 'BP-0001': { family: [baby()] } });
  assert.strictEqual(waiting.supportedFrom(m().family[0], START), day(-28), 'added without the certificate: waits');
  const fix = { personId: 'b1', person: { relationship: 'Child', born: day(10), bornSeen: true } };
  const r = await fam('a', 'BP-0001', 'correct', fix);
  assert.ok(r.second);
  assert.strictEqual(m().family[0].born, undefined, 'nothing changed yet');
  assert.match(await says(fam('a', 'BP-0001', 'correct', fix)), /already waiting/);
  assert.match(await says(decide('a', r.approvalId)), /You keyed this in yourself/);
  assert.match(await says(decide('l', r.approvalId)), /Only a full admin/);
  await decide('b', r.approvalId);
  const p = m().family[0];
  assert.deepStrictEqual([p.born, p.bornSeen, p.correctedBy], [day(10), true, 'Admin A and Admin B']);
  assert.strictEqual(waiting.supportedFrom(p, START), day(2), 'the certificate was seen: no wait');
  assert.match(logs(), new RegExp(`Corrected a person's details: BP-0001: Lwazi Mokoena\\. Was: Child, no date of birth\\. Now: Child, born ${day(10)}, birth certificate seen`));
  // Corrected after the death: a ✗, so a second full admin looks at it.
  const review = (dod) => rules.requestReview({ member: m(), person: p, dod, claimantCell: '0820000001', society: docs[S] });
  assert.ok(review(day(1)).warn.some((t) => /was corrected after the death/.test(t)));
  assert.match(await says(fam('a', 'BP-0001', 'correct', { personId: 'b1', person: { relationship: 'Child', born: day(10), bornSeen: true } })), /Nothing is different/);
});

test('a name fix never changes the relationship, and a person with a support request is not corrected', async () => {
  world({ 'BP-0001': { family: [baby({ relationship: 'Grandchild', born: day(10), bornSeen: true }), child({ requestNo: 'C-0001' })] } });
  assert.match(await says(fam('l', 'BP-0001', 'fix', { personId: 'b1', person: { name: 'Lwazi Mokoena', relationship: 'Child' } })), /Correct relationship or birth date/);
  assert.strictEqual(m().family[0].relationship, 'Grandchild');
  assert.match(await says(fam('a', 'BP-0001', 'correct', { personId: 'c1', person: { relationship: 'Sibling' } })), /has a support request/);
});

test('a person removed by mistake is put back by two full admins, with the old dates and no place used', async () => {
  world({ 'BP-0001': { family: [child()] } });
  await fam('a', 'BP-0001', 'remove', { personId: 'c1', reason: 'Added by mistake' });
  const ask = (who, reason = 'Removed by mistake') => fam(who, 'BP-0001', 'putback', { personId: 'c1', reason });
  assert.match(await says(ask('l')), /Only full admins/);
  assert.match(await says(ask('a', '')), /why/i);
  const r = await ask('a');
  assert.match(await says(decide('a', r.approvalId)), /You keyed this in yourself/);
  assert.match(await says(decide('l', r.approvalId)), /Only a full admin/);
  await decide('b', r.approvalId);
  const p = m().family[0];
  assert.deepStrictEqual([m().family.length, m().removed.length, p.id, p.reason, p.removedBy], [1, 0, 'c1', undefined, undefined]);
  assert.strictEqual(waiting.supportedFrom(p, START), day(300));
  assert.strictEqual(waiting.newThisYear(m(), START), 0);
  assert.match(logs(), /Put a person back on the list: BP-0001: Thandi Mokoena.*Removed by mistake/);
  // A death while they were off the list is still a stop, as it was when they had to be added again.
  const review = (off, dod) => rules.requestReview({ member: m(), person: { ...child(), offList: [{ removedAt: ago(off), backAt: ago(1) }] }, dod, claimantCell: '0820000001', society: docs[S] });
  assert.ok(review(5, day(3)).stop.some((t) => /while this person was off the family list/.test(t)));
  assert.ok(review(5, day(5)).warn.some((t) => /the day this person was taken off/.test(t)) && !review(5, day(5)).stop.length);
  assert.deepStrictEqual(review(5, day(8)).stop, []);
  assert.ok(review(9, day(0)).warn.some((t) => /Put back on the family list on .* less than 3 months before the death/.test(t)), 'two full admins look');
  // The member's own page gets the dates, never who did it.
  const mine = await read({ sid: 'demo', bp: 'BP-0001', role: 'member', cv: 0 }, { path: `${S}/members/BP-0001` });
  assert.deepStrictEqual([mine.data.family[0].id, mine.data.family[0].offList], ['c1', undefined]);
});

test('never put back: a merged, moved or replaced entry, a full list, a name already there; one next of kin', async () => {
  const gone = (id, reason, x = {}) => child({ id, name: `Zanele${id} Mokoena`, removedAt: ago(5), removedBy: 'Admin A', reason, ...x });
  const removed = [gone('r1', 'Merged a person listed twice: kept as the next of kin (n1)'), gone('r2', "Moved to a parent's family list", { moved: true }), gone('r3', 'Replaced by Sipho Mokoena (a different person, not a spelling fix)'),
    gone('r4', 'Added by mistake', { name: 'Thandi Mokoena' }), gone('r5', 'Added by mistake', { role: 'next-of-kin', cell: '0820000003' })];
  world({ 'BP-0001': { family: [child(), nok()], removed } });
  const ask = (id) => fam('a', 'BP-0001', 'putback', { personId: id, reason: 'Removed by mistake' });
  for (const id of ['r1', 'r2', 'r3']) assert.match(await says(ask(id)), /cannot be put back/, id);
  assert.match(await says(ask('r4')), /already on BP-0001's family list/);
  await decide('b', (await ask('r5')).approvalId);
  const p = m().family.find((x) => x.id === 'r5');
  assert.deepStrictEqual([p.role, p.cell, m().family.filter((x) => x.role === 'next-of-kin').length], ['dependent', undefined, 1]);
  world({ 'BP-0001': { family: Array.from({ length: 14 }, (_, k) => child({ id: `p${k}`, name: `Person${'abcdefghijklmn'[k]} Mokoena` })), removed: [gone('r6', 'Added by mistake')] } });
  assert.match(await says(ask('r6')), /full \(14 people\)/);
});

test('put back after the member left and came back: they wait like the rest of the family', async () => {
  world({ 'BP-0001': { rejoinedAt: ago(3), pastLeaving: [{ leftAt: ago(30), backAt: ago(3), familyWaits: true }], family: [child({ backAt: ago(3) })], removed: [child({ id: 'r1', name: 'Zanele Mokoena', removedAt: ago(40), removedBy: 'Admin A', reason: 'Added by mistake' })] } });
  await decide('b', (await fam('a', 'BP-0001', 'putback', { personId: 'r1', reason: 'Removed by mistake' })).approvalId);
  assert.strictEqual(waiting.supportedFrom(m().family.find((x) => x.id === 'r1'), START), day(-27));
});

test('nothing is approved for a member who has left, except a protected name', async () => {
  world({ 'BP-0001': { family: [child()] } });
  const r = await fam('a', 'BP-0001', 'add', { person: { name: 'Sipho', surname: 'Mokoena', relationship: 'Child' } });
  Object.assign(m(), { status: 'left', leftAt: new Date() });
  assert.match(await says(decide('b', r.approvalId)), /has left/);
  assert.match(await says(decide('b', r.approvalId, false, 'The member has left')), /^OK/, 'it can still be rejected');
  assert.strictEqual(m().family.length, 1);
});

test('a person who passed away, or has a support request, is never made next of kin', async () => {
  world({ 'BP-0001': { family: [nok(), child({ deceasedAt: day(5) }), child({ id: 'c2', name: 'Lerato Mokoena', requestNo: 'C-0001' }), child({ id: 'c3', name: 'Anele Mokoena', requestNo: 'C-0002' })] } });
  docs[`${S}/requests/C-0001`] = { no: 'C-0001', status: 'pending' }; docs[`${S}/requests/C-0002`] = { no: 'C-0002', status: 'rejected' };
  assert.match(await says(fam('a', 'BP-0001', 'nok', { personId: 'c1' })), /has passed away/);
  assert.match(await says(fam('a', 'BP-0001', 'nok', { personId: 'c2' })), /has a support request \(C-0001\)/);
  assert.strictEqual(m().family[0].role, 'next-of-kin');
  assert.match(await says(fam('a', 'BP-0001', 'nok', { personId: 'c3' })), /^OK/, 'a request that was not approved no longer holds them');
});

test('an addition says when the person is already on another list, so the card shows the wait the server will use', async () => {
  world({ 'BP-0001': { family: [child()] }, 'BP-0002': { name: 'Gogo', cell: '0820000005', family: [baby({ relationship: 'Grandchild', addedAt: ago(4) })] } });
  const p = { name: 'Lwazi', surname: 'Mokoena', relationship: 'Child', born: day(10), bornSeen: true };
  const one = docs[`${S}/approvals/${(await fam('a', 'BP-0001', 'add', { person: p })).approvalId}`];
  assert.deepStrictEqual(one.alsoOn, { since: day(4) });
  assert.strictEqual(waiting.newbornNoWait({ ...one.person, addedAt: Date.now(), alsoOn: one.alsoOn }), false);
  assert.doesNotMatch(JSON.stringify(one), /BP-0002/, 'never which member');
  world({ 'BP-0001': { family: [child()] }, 'BP-0002': { name: 'Gogo', cell: '0820000005', family: [baby({ relationship: 'Grandchild', addedAt: ago(4) })] } });
  const many = await fam('a', 'BP-0001', 'addMany', { persons: [p, { name: 'Sipho', surname: 'Mokoena', relationship: 'Child' }] });
  assert.deepStrictEqual(many.ids.map((id) => docs[`${S}/approvals/${id}`].alsoOn), [{ since: day(4) }, undefined]);
});

/* ---------------- someone who left owing money ---------------- */

const call = (id, opened, extra = {}) => ({ id, amount: 75, person: 'Made Up', open: false, openedAt: ago(opened), due: ago(opened - 5), closedAt: ago(opened - 20), ...extra });
/** BP-0003 left 40 days ago owing L-0001 (kept owing) and L-0002 (open when they left); L-0003 opened after they had left. */
function leftWorld(member = {}) {
  world({ 'BP-0003': { cell: '0820000003', status: 'left', leftAt: ago(40), arrears: { 'L-0001': { amount: 75 } }, ...member } });
  for (const c of [call('L-0001', 100), call('L-0002', 45), call('L-0003', 30)]) docs[`${S}/calls/${c.id}`] = c;
}
const join = (who = {}) => joinSociety({ data: { sid: 'demo', name: 'Nomsa', surname: 'Mokoena', cell: '0820000003', ...who }, ip: '10.0.0.1' });

test('someone who left owing money comes back on the old BP number, never as a new member', async () => {
  leftWorld();
  assert.strictEqual(rules.owedWhenLeft(m('BP-0003'), [call('L-0001', 100), call('L-0002', 45), call('L-0003', 30)], docs[S]), 150);
  const add = () => go(adminAddMember, 'a', { name: 'Nomsa', surname: 'Mokoena', cell: '0820000003' });
  assert.match(await says(add()), /BP-0003 \(Nomsa Mokoena\) left owing R150.*Bring back/);
  // The Join page: the BP number, never the amount or that money is owed. No code, no new member.
  const r = await join();
  assert.deepStrictEqual(r, { bp: 'BP-0003', already: true, left: true });
  assert.strictEqual(docs[`${S}/members/BP-0001`], undefined);
  // The way back: the old number, what they owe on their account, and support on hold until it is paid.
  const back = await go(adminMember, 'a', { bp: 'BP-0003', op: 'back', data: { reason: 'Asked to come back and will pay what was missed' } });
  assert.deepStrictEqual(back.owes.map((x) => x.id), ['L-0002', 'L-0003']);
  assert.deepStrictEqual([m('BP-0003').status, Object.keys(m('BP-0003').arrears).length, !!m('BP-0003').onHold], ['active', 3, true]);
});

test('someone who left owing nothing may still join again', async () => {
  leftWorld({ arrears: {}, calls: { 'L-0001': 'P-0001', 'L-0002': 'P-0002' } }); // L-0003 opened after they had left: not owed then
  const r = await join();
  assert.strictEqual(r.already, undefined);
  assert.ok(r.code && r.bp !== 'BP-0003');
  leftWorld({ regFee: { status: 'unpaid' }, arrears: {} });
  assert.ok((await join()).code, 'never fully joined: no contribution was owed');
  leftWorld();
  assert.ok((await join({ cell: '0820000007' })).code, 'another cellphone number: the ID number shows it');
});

test('an ID number saved for a new member tells the admin when that person left owing money', async () => {
  leftWorld();
  const id = '8001015009087';
  docs[`${S}/members/BP-0004`] = { bp: 'BP-0004', name: 'Nomsa', surname: 'Mokoena', cell: '0820000007', status: 'active', joinedAt: ago(1), family: [], calls: {} };
  Object.assign(m('BP-0003'), { status: 'active' });
  await go(adminMember, 'a', { bp: 'BP-0003', op: 'idnumber', data: { idNumber: id } });
  Object.assign(m('BP-0003'), { status: 'left' });
  const r = await go(adminMember, 'a', { bp: 'BP-0004', op: 'idnumber', data: { idNumber: id } });
  assert.deepStrictEqual([r.same, r.leftOwing], [[], [{ bp: 'BP-0003', amount: 150 }]]);
  assert.match(logs(), /same ID as BP-0003, who left owing R150/);
});
