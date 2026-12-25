// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.2, "Claude flags for admins", end to end through the real server: Claude (the robot key) leaves a flag on a death report whose
// certificate it read with another date of death; a full admin sees it on that request; Claude can never dismiss it; a member and a
// browser can never read it; a full admin dismisses it with why, and the activity log has both steps. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf, codeHash } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('cflags');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };
const SU = client(), A = client(), L = client(), R = client(), M = client();
const S = `societies/${SID}`;

test.before(async () => {
  await seed({
    [S]: { name: 'Flags Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', cell: '0821111111', status: 'active', regFee: { status: 'paid' }, calls: {},
      family: [{ id: 'p1', name: 'Pretend Up', relationship: 'Son', addedAt: new Date('2026-10-02') }] },
    [`${S}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', personId: 'p1', person: 'Pretend Up', status: 'pending', dateOfDeath: '2026-12-10', receivedAt: new Date('2026-12-12'),
      file: `${S}/requests/C-0001/cert.jpg`, robotRead: { dateOfDeath: '2026-12-01', names: 'Pretend', surname: 'Up', confidence: 'high' } },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(L, E.l);
  R.asRobot(LOCAL_TEST_KEY);
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821111111', code: '1234' })).token);
});

test('Claude adds a flag; it is shown on the request; Claude cannot dismiss; members and browsers never read it; a full admin dismisses it', async () => {
  assert.match(await errOf(A.call('adminFlagAdd', { sid: SID, kind: 'cert', why: 'date', no: 'C-0001' })), /Only Claude leaves flags/);
  const r = await R.call('adminFlagAdd', { sid: SID, items: [{ kind: 'cert', why: 'date', no: 'C-0001' }, { kind: 'cert', why: 'date', no: 'C-0001' }] });
  assert.deepStrictEqual(r.saved.map((x) => x.id), ['F-0001']);
  assert.match(r.refused[0].why, /already open for the same thing/);

  // Shown: the request's flags, for a full admin.
  const shown = (await A.call('adminClaudeFlags', { sid: SID, no: 'C-0001' })).flags;
  assert.deepStrictEqual(shown.map((f) => [f.id, f.kind, f.status]), [['F-0001', 'cert', 'open']]);
  assert.strictEqual(shown[0].reason, 'The date of death read on the certificate (2026-12-01) is not the date on the report (2026-12-10).');

  // Never: Claude dismissing, a limited admin, a member, a browser.
  assert.match(await errOf(R.call('adminFlagDismiss', { sid: SID, id: 'F-0001', why: 'fine' })), /Claude \(the robot\) cannot do this/);
  assert.match(await errOf(L.call('adminClaudeFlags', { sid: SID })), /Only full admins/);
  assert.match(await errOf(M.call('adminClaudeFlags', { sid: SID })), /sign in/i);
  assert.match(await errOf(M.read({ path: `${S}/claudeFlags/F-0001` })), /permissions/);
  assert.match(await errOf(A.read({ path: `${S}/claudeFlags/F-0001` })), /permissions/);
  assert.match(await errOf(SU.read({ path: `${S}/private/claudeFlags` })), /permissions/);

  // Dismissed by a full admin, with why.
  await A.call('adminFlagDismiss', { sid: SID, id: 'F-0001', why: 'Phoned the family: a typing slip on the report' });
  const f = await readDoc(`${S}/claudeFlags/F-0001`);
  assert.deepStrictEqual([f.status, f.dismissed.by], ['dismissed', 'Admin A']);
  assert.deepStrictEqual((await A.call('adminClaudeFlags', { sid: SID, no: 'C-0001' })).flags, []);
  const logs = await listDocs(`${S}/log`), log = logs.map((d) => d.action);
  for (const a of ['Flagged by Claude', "Claude's flag dismissed"]) assert.ok(log.includes(a), a);
  // The log has the flag's numbers only: never the reason or the admin's words (limited admins and Claude read it).
  for (const d of logs.filter((x) => /Claude's flag|Flagged by Claude/.test(x.action))) assert.ok(!/2026-12-01|Phoned/.test(d.details), d.details);
  // Not flagged again for 30 days after a dismissal.
  assert.match((await R.call('adminFlagAdd', { sid: SID, kind: 'cert', why: 'date', no: 'C-0001' })).refused[0].why, /not flagged again for 30 days/);
  // The flag decided nothing: the request is as it was.
  assert.strictEqual((await readDoc(`${S}/requests/C-0001`)).status, 'pending');
  // The month in numbers (counts only), for Claude and the admins.
  const month = await R.call('adminClaudeFlags', { sid: SID, op: 'month' });
  assert.deepStrictEqual([month.flags.raised, month.flags.dismissed, month.flags.open], [1, 1, 0]);
});
