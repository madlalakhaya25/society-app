// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.21.1 end to end: when the member asked for a person. An admin keys in the day, how and (for an earlier day) the proof; the
// approving admin sees them; it counts for the waiting period only after a super admin verified it ("Fix the date a person was asked
// for", super admins only, logged with before and after, old values kept, open requests checked again). Members never see the proof
// or who verified it. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf, approved } from './helpers.mjs';

const SID = newSid('asked');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const S = client(), A = client(), B = client(), M = client();
const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
const dayAgo = (d) => saDay(Date.now() - d * DAY);
const START = '2026-11-30';
const member = (n, family, extra = {}) => ({ bp: `BP-000${n}`, name: 'Member' + n, surname: 'Askedtest', cell: `082000010${n}`, status: 'active', joinedAt: new Date('2026-09-01T08:00:00Z'),
  regFee: { status: 'paid' }, popia: { version: '1' }, calls: {}, family, ...extra });
const fam = async (bp) => (await readDoc(`societies/${SID}/members/${bp}`)).family;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Asked Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '1', supportOpen: true, coverFrom: '2026-01-01', owners: [E.s], waitFrom: START },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true, popia: { version: '1' } },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', popia: { version: '1' } },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full', popia: { version: '1' } },
    // Added 3 days ago (after the start date), died yesterday: in the wait, the open request is marked.
    [`societies/${SID}/members/BP-0001`]: member(1, [{ id: 'k1', name: 'Zanele Askedtest', role: 'next-of-kin', relationship: 'Sibling', cell: '0821110101', addedAt: new Date('2026-10-01T08:00:00Z') },
      { id: 'p1', name: 'Nandi Askedtest', role: 'dependent', relationship: 'Sibling', addedAt: ago(3), requestNo: 'C-0001' }]),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', personId: 'p1', person: 'Nandi Askedtest', claimant: 'Member1 Askedtest', claimantCell: '0820000101', loginCell: '0820000101',
      dateOfDeath: dayAgo(1), status: 'pending', submittedAt: new Date(), waitBlock: { from: 'x', listed: dayAgo(3), at: new Date() } },
    [`societies/${SID}/members/BP-0002`]: member(2, [{ id: 'k2', name: 'Thabo Askedtest', role: 'next-of-kin', relationship: 'Sibling', cell: '0821110102', addedAt: new Date('2026-10-01T08:00:00Z') }]),
  });
  S.asAdmin(await adminToken(E.s)); A.asAdmin(await adminToken(E.a)); B.asAdmin(await adminToken(E.b));
  await A.call('adminRebuildRoster', { sid: SID });
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0820000101', code: '1234' })).token);
});

const args = (extra = {}) => ({ sid: SID, bp: 'BP-0001', personId: 'p1', askedOn: '2026-11-25', askedHow: 'WhatsApp', note: 'WhatsApp to Admin A on 25 Nov at 09:14', ...extra });
const fix = (who, extra = {}) => who.call('adminFixAsked', args(extra));
/** 2.31.0: asked by the super admin, made when a different full admin approves it (More, Other tasks, Needs a second admin). */
const fixOk = (approver, extra = {}) => approved(S, approver, 'adminFixAsked', args(extra));
const BY = 'Sipho Super, approved by Admin A';

test('only a super admin can fix the date asked, and the date is checked', async () => {
  assert.match(await errOf(fix(A)), /Only a super admin/);
  assert.match(await errOf(fix(S, { askedOn: dayAgo(0) })), /cannot be after the day Nandi Askedtest was added/);
  assert.match(await errOf(fix(S, { askedOn: '2026-08-31' })), /cannot be before BP-0001 joined \(2026-09-01\)/);
  assert.match(await errOf(fix(S, { note: 'too short' })), /at least 10 letters/);
  assert.match(await errOf(fix(S, { askedHow: 'SMS' })), /Choose how the member asked/);
  assert.strictEqual((await fam('BP-0001')).find((p) => p.id === 'p1').askedOn, undefined, 'nothing was saved');
});

test('a super admin verifies the day asked: no wait (before the start date), old values kept, logged, the open request checked again', async () => {
  // 2.31.0: asking changes nothing; the super admin cannot approve it; a different full admin does.
  const asked = await fix(S, { file: freshPdf() });
  assert.strictEqual(asked.waiting, true);
  assert.strictEqual((await fam('BP-0001')).find((x) => x.id === 'p1').askedOn, undefined, 'nothing changed yet');
  assert.match(await errOf(S.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.match(await errOf(fix(S)), /already waiting for a second admin/);
  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual([r.ok, r.name, r.counted, r.marked], [true, 'Nandi Askedtest', '2026-11-25', 0]);
  const p = (await fam('BP-0001')).find((x) => x.id === 'p1');
  assert.deepStrictEqual([p.askedOn, p.askedHow, p.askedProof.note, p.askedVerified.by, p.askedVerified.email], ['2026-11-25', 'WhatsApp', 'WhatsApp to Admin A on 25 Nov at 09:14', BY, E.s]);
  assert.match(p.askedProof.file, new RegExp(`^societies/${SID}/members/BP-0001/asked-p1-\\d+\\.pdf$`));
  assert.deepStrictEqual([p.askedWas.length, p.askedWas[0].askedOn, p.askedWas[0].askedVerified, p.askedWas[0].changedBy], [1, null, null, BY]);
  assert.strictEqual((await readDoc(`societies/${SID}/requests/C-0001`)).waitBlock, null, 'no longer in the waiting period');
  const logs = (await A.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Fixed the date a person was asked for']] })).docs.map((d) => d.data);
  assert.strictEqual(logs.length, 1);
  assert.match(logs[0].details, /^BP-0001: Nandi Askedtest\. Asked on: none -> 2026-11-25 \(WhatsApp\), verified by Sipho Super, approved by Admin A\. Proof: WhatsApp to Admin A on 25 Nov at 09:14 \(picture added\)\. Added on \d{4}-\d\d-\d\d; the waiting period counts from 2026-11-25\.$/);
  assert.deepStrictEqual([logs[0].admin, logs[0].email], [BY, E.s]);
  // Changed again: the earlier verified values are kept too, and the log shows them.
  await fixOk(B, { askedOn: '2026-11-26', askedHow: 'phone call', note: 'Phoned Admin B on 26 Nov, noted in the call book' });
  const q = (await fam('BP-0001')).find((x) => x.id === 'p1');
  assert.deepStrictEqual([q.askedWas.length, q.askedWas[1].askedOn, q.askedWas[1].askedVerified.by], [2, '2026-11-25', BY]);
  const logs2 = (await A.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Fixed the date a person was asked for']] })).docs.map((d) => d.data.details);
  assert.ok(logs2.some((d) => /Asked on: 2026-11-25 \(WhatsApp, verified\) -> 2026-11-26 \(phone call\)/.test(d)));
});

test('members see that it was verified, never the proof or who verified it', async () => {
  const me = (await M.read({ path: `societies/${SID}/members/BP-0001` })).data;
  const p = me.family.find((x) => x.id === 'p1');
  assert.deepStrictEqual([p.askedOn, p.askedVerified, p.askedProof, p.askedWas], ['2026-11-26', true, undefined, undefined]);
  assert.ok(!JSON.stringify(me).includes(E.s), 'no admin email');
});

test('an admin keys in when and how the member asked; an earlier day needs proof; it is not verified by the approval', async () => {
  const add = (extra) => A.call('adminFamily', { sid: SID, bp: 'BP-0002', op: 'addMany', persons: [{ name: 'Lindo', surname: 'Askedtest', relationship: 'Cousin', askedOn: dayAgo(2), askedHow: 'WhatsApp', ...extra }] });
  assert.match(await errOf(add({})), /write the proof \(at least 10 letters\)/);
  assert.match(await errOf(add({ askedOn: '2026-08-01', askedProof: { note: 'A long enough proof note' } })), /cannot be before they joined/);
  const r = await add({ askedProof: { note: 'WhatsApp to Admin A two days ago' } });
  const ap = await readDoc(`societies/${SID}/approvals/${r.ids[0]}`);
  assert.deepStrictEqual([ap.person.askedOn, ap.person.askedHow, ap.person.askedProof.note], [dayAgo(2), 'WhatsApp', 'WhatsApp to Admin A two days ago']);
  await B.call('adminDecideApproval', { sid: SID, id: r.ids[0], approve: true });
  const p = (await fam('BP-0002')).find((x) => x.name === 'Lindo Askedtest');
  assert.deepStrictEqual([p.askedOn, p.askedHow, p.askedProof.note, p.askedVerified], [dayAgo(2), 'WhatsApp', 'WhatsApp to Admin A two days ago', undefined]);
  // Without a day (as before 2.21.1): nothing new is stored.
  const r2 = await A.call('adminFamily', { sid: SID, bp: 'BP-0002', op: 'add', person: { name: 'Sizwe', surname: 'Askedtest', relationship: 'Cousin' } });
  await B.call('adminDecideApproval', { sid: SID, id: r2.approvalId, approve: true });
  const s = (await fam('BP-0002')).find((x) => x.name === 'Sizwe Askedtest');
  assert.deepStrictEqual([s.askedOn, s.askedHow, s.askedProof], [undefined, undefined, undefined]);
});
