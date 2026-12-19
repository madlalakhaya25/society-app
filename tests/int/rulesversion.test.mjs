// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.27.0: a super admin asks every member to accept the updated rules (the 30-day waiting period). Only a super admin can save it,
// only the version the member page shows now is saved, saving again changes nothing, members never see who saved it, and a member
// who accepted the old rules must tick the rules again before paying. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('rulesv');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local` };
const S = client(), A = client(), M = client();
const PDF = Buffer.from('%PDF-1.4\n% made-up test proof\n').toString('base64');

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Rules Version Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11-20', rulesVersion: '2026-11-27', owners: [E.s, E.a] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true, popia: { version: '2026-11-20' } },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', popia: { version: '2026-11-20' } },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Member1', surname: 'Rulestest', cell: '0820000001', status: 'active', joinedAt: new Date('2026-09-01'),
      regFee: { status: 'paid' }, popia: { version: '2026-11-20' }, rules: { version: '2026-11-27' }, calls: {}, family: [] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
  });
  S.asAdmin(await adminToken(E.s)); A.asAdmin(await adminToken(E.a));
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0820000001', code: '1234' })).token);
});

test('the owner sees the version the member page shows now; only a super admin can ask members to accept it', async () => {
  const st = await A.call('adminPopiaStats', { sid: SID });
  assert.deepStrictEqual([st.rulesVersion, st.latestRules, st.rulesAccepted, st.active], ['2026-11-27', '2026-12-19', 1, 1]);
  assert.match(await errOf(A.call('adminSetRulesVersion', { sid: SID })), /super admin/);
  assert.strictEqual((await readDoc(`societies/${SID}`)).rulesVersion, '2026-11-27', 'nothing changed');
});

test('saving asks every member again, is logged, and saving again changes nothing', async () => {
  const r = await S.call('adminSetRulesVersion', { sid: SID, version: '2099-01-01' }); // a version sent by the page is ignored
  assert.deepStrictEqual([r.ok, r.rulesVersion, r.was], [true, '2026-12-19', '2026-11-27']);
  const soc = await readDoc(`societies/${SID}`);
  assert.deepStrictEqual([soc.rulesVersion, soc.rulesSet.by, soc.rulesSet.email, soc.rulesSet.was], ['2026-12-19', 'Sipho Super', E.s, '2026-11-27']);
  assert.strictEqual((await S.call('adminSetRulesVersion', { sid: SID })).same, true);
  const st = await A.call('adminPopiaStats', { sid: SID });
  assert.deepStrictEqual([st.rulesVersion, st.rulesAccepted, st.missing.map((m) => [m.bp, m.privacy, m.rules])], ['2026-12-19', 0, [['BP-0001', true, false]]]);
});

test('members see the rules version but never who saved it, and must accept the new rules before paying', async () => {
  const soc = (await M.read({ path: `societies/${SID}` })).data;
  assert.strictEqual(soc.rulesVersion, '2026-12-19');
  assert.strictEqual(soc.rulesSet, undefined, 'who saved it is for the admins');
  const pay = { items: ['REG'], amount: 65, paidOn: '2026-12-16', method: 'EFT', rid: 'rv1', file: { type: 'application/pdf', data: PDF } };
  assert.match(await errOf(M.call('submitPayment', pay)), /privacy notice/);
  assert.match(await errOf(M.call('acceptPopia', { agree: true })), /accept the updated rules/);
  await M.call('acceptPopia', { agree: true, rules: true });
  assert.strictEqual((await readDoc(`societies/${SID}/members/BP-0001`)).rules.version, '2026-12-19');
});
