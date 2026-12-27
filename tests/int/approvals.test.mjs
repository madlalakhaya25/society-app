// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.87.0, "One approvals inbox", end to end through the real server: Claude proposes two fixes and suggests undoing a copy; Admin A
// accepts all three in one tap; Admin B cannot confirm before opening them; B opens each (its slip and bank line, kept on the server)
// and confirms all three in one tap; the money is right. Claude can never use the inbox; it reads what admins asked it to fix and
// answers one by proposal. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';
import { PROOF } from '../unit/evidence.mjs';

const SID = newSid('approvals');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), R = client();
const S = `societies/${SID}`;
const K1 = 'L0a1b2c3d4e5f6a7b', K2 = 'L1a1b2c3d4e5f6a7b';
const conf = (no, bp, amount, extra = {}) => ({ no, bp, amount, status: 'confirmed', method: 'EFT', items: ['ADV1'], paidOn: '2026-12-03', recordedBy: E.rec,
  applied: { paid: [], credit: amount, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: amount, extra: 0 } }, ...extra });
const entry = (no, bp, amount) => ({ id: `pay-${no}`, dir: 'in', kind: 'payment', amount, cents: true, parts: { reg: 0, contrib: 0, ahead: amount, extra: 0 }, day: '2026-12-03', ref: no, bp });

test.before(async () => {
  await seed({
    [S]: { name: 'Approvals Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/private/proposals`]: { on: true },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, credit: 150, creditLog: [], calls: {} },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', regFee: { status: 'paid' }, credit: 200, creditLog: [], calls: {} },
    [`${S}/payments/P-0101`]: conf('P-0101', 'BP-0001', 150),
    [`${S}/ledger/pay-P-0101`]: entry('P-0101', 'BP-0001', 150),
    [`${S}/bankLines/${K1}`]: { key: K1, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${K1}`]: { key: K1, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
    [`${S}/payments/P-0201`]: conf('P-0201', 'BP-0002', 100),
    [`${S}/ledger/pay-P-0201`]: entry('P-0201', 'BP-0002', 100),
    [`${S}/bankLines/${K2}`]: { key: K2, d: '2026-12-03', desc: 'ANOTHER INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1150 },
    [`${S}/statementLines/${K2}`]: { key: K2, d: '2026-12-03', amount: 75, payNos: ['P-0201'], how: 'admins' },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b);
  R.asRobot(LOCAL_TEST_KEY);
});

test('expand, then confirm in one tap: A accepts, B must open each, then B confirms both; Claude never decides', async () => {
  const q1 = await R.call('adminProposalAdd', { sid: SID, kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: K1, reason: 'bank line 3 Dec R75; P-0101 captured as R150' });
  const q2 = await R.call('adminProposalAdd', { sid: SID, kind: 'setAmount', evidence: PROOF, payNo: 'P-0201', to: 75, read: 75, lineKey: K2, reason: 'bank line 3 Dec R75; P-0201 captured as R100' });
  const keys = [`prop:${q1.no}`, `prop:${q2.no}`];
  for (const fn of ['adminApprovals', 'adminApprovalOpen', 'adminApprovalsDecide']) assert.match(await errOf(R.call(fn, { sid: SID, key: keys[0], keys, step: 'accept' })), /Claude \(the robot\) cannot do this|not allowed/);

  const list = await A.call('adminApprovals', { sid: SID });
  assert.deepStrictEqual(list.rows.map((r) => [r.key, r.next, r.mayAccept]).sort(), keys.map((k) => [k, 'accept', 'yes']).sort());
  assert.deepStrictEqual(list.groups.map((g) => [g.key, g.n]), [['prop:setAmount', 2]]);
  const acc = await A.call('adminApprovalsDecide', { sid: SID, step: 'accept', keys });
  assert.strictEqual(acc.done, 2);

  const before = await B.call('adminApprovalsDecide', { sid: SID, step: 'confirm', keys });
  assert.strictEqual(before.done, 0);
  for (const r of before.results) assert.match(r.error, /first \(tap its line\)/);
  assert.strictEqual((await readDoc(`${S}/payments/P-0101`)).amount, 150, 'nothing changed');

  for (const key of keys) {
    const ev = await B.call('adminApprovalOpen', { sid: SID, key });
    assert.strictEqual(ev.lines[0].in, 75);
  }
  assert.ok((await readDoc(`${S}/approvalOpens/prop_${q1.no}`)).opened.some((o) => o.email === E.b));
  assert.match(await errOf(A.call('adminApprovalsDecide', { sid: SID, step: 'confirm', keys: [keys[0]] }).then((r) => { if (!r.results[0].ok) throw new Error(r.results[0].error); })), /first|You accepted/);
  const done = await B.call('adminApprovalsDecide', { sid: SID, step: 'confirm', keys });
  assert.deepStrictEqual(done.results.map((r) => [r.key, r.ok]), keys.map((k) => [k, true]), JSON.stringify(done.results));
  assert.deepStrictEqual([(await readDoc(`${S}/payments/P-0101`)).amount, (await readDoc(`${S}/payments/P-0201`)).amount], [75, 75]);
  assert.deepStrictEqual([(await readDoc(`${S}/members/BP-0001`)).credit, (await readDoc(`${S}/members/BP-0002`)).credit], [75, 175]);
  const log = (await listDocs(`${S}/log`)).map((d) => d.action);
  for (const a of ['Opened in Approvals', "Opened for Claude's proposal", 'Approvals', "Confirmed Claude's proposal"]) assert.ok(log.includes(a), a);
});

test('Ask Claude to fix this: an admin asks, Claude reads the ask and answers it only by proposal', async () => {
  const ask = await A.call('adminClaudeAsk', { sid: SID, what: 'line', key: K1, note: 'looks recorded twice' });
  assert.match(await errOf(R.call('adminClaudeAsk', { sid: SID, what: 'line', key: K2 })), /Claude \(the robot\) cannot do this|not allowed/);
  const open = (await R.call('adminClaudeAsks', { sid: SID })).asks;
  assert.deepStrictEqual(open.map((a) => [a.no, a.what, a.ref, a.status]), [[ask.no, 'line', K1, 'open']]);
  assert.ok(!('askedBy' in open[0]));
  assert.match(await errOf(A.call('adminClaudeAsks', { sid: SID, op: 'answer', no: ask.no, by: 'cannot', why: 'hand' })), /Only Claude answers/);
  const r = await R.call('adminClaudeAsks', { sid: SID, op: 'answer', no: ask.no, by: 'cannot', why: 'nothing' });
  assert.strictEqual(r.status, 'cannot');
  const rows = (await B.call('adminApprovals', { sid: SID })).rows;
  assert.ok(rows.some((x) => x.key === `ask:${ask.no}` && /nothing wrong/.test(x.why)));
  assert.match(await errOf(A.read({ path: `${S}/claudeAsks/${ask.no}` })), /permissions/);
});
