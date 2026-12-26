// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.0, "Claude proposes the by-hand fixes", end to end through the real server: Claude (the robot key) proposed turning down a bank test
// of R2 waiting for its check (declinePending) and booking bank interest from its saved statement line (bookBankLine). 2.91.7 (the owner,
// 26 Dec 2026, "use one"): Claude no longer proposes either; the admins use Reject in To do, and Record other money or Money out. Here: through
// the real server, Claude's proposal, its candidates and the kind's switch are all refused, and nothing is changed. Old ones are still read,
// decided and put back (tests/unit/handkinds.test.mjs). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';
import { LOCAL_TEST_KEY } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('handkinds');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, rec: `r-${tag}@test.local` };
const SU = client(), A = client(), B = client(), REC = client(), R = client();
const S = `societies/${SID}`;
const KT = 'L1a1b2c3d4e5f6a7b', KI = 'L1b2c3d4e5f6a7b8c';

test.before(async () => {
  await seed({
    [S]: { name: 'Hand Kinds Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/admins/${E.rec}`]: { email: E.rec, name: 'Admin Rec', role: 'full' },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Up' }] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-01', to: '2026-12-20' }] },
    // The statement with its lines saved (Bank vs app): the security review of #340 counts only these.
    [`${S}/bankStatements/2026-11-01_2026-12-20`]: { id: '2026-11-01_2026-12-20', from: '2026-11-01', to: '2026-12-20', count: 2, keys: [KI, KT] },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, calls: {}, credit: 0 },
    [`${S}/payments/P-0401`]: { no: 'P-0401', bp: 'BP-0001', amount: 2, status: 'to-check', method: 'EFT', source: 'statement', items: [], paidOn: '2026-12-03', recordedBy: E.rec, receivedAt: new Date('2026-12-03T10:00:00Z') },
    [`${S}/bankLines/${KT}`]: { key: KT, d: '2026-12-03', desc: 'BP0001 PAYMENT RECEIVED', in: 2, out: 0, fee: 0, bal: 1002 },
    [`${S}/statementLines/${KT}`]: { key: KT, d: '2026-12-03', desc: 'BP0001 PAYMENT RECEIVED', amount: 2, payNos: ['P-0401'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KI}`]: { key: KI, d: '2026-12-01', desc: 'INTEREST RECEIVED', in: 18.65, out: 0, fee: 0, bal: 1000 },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(B, E.b); await signIn(REC, E.rec);
  R.asRobot(LOCAL_TEST_KEY);
});

test('2.91.7: Claude can no longer propose a bank test turned down or bank interest booked, even with the main switch on', async () => {
  await SU.call('adminProposalSwitch', { sid: SID, on: true });
  for (const kind of ['declinePending', 'bookBankLine']) {
    assert.match(await errOf(SU.call('adminProposalSwitch', { sid: SID, on: true, kind })), /Claude no longer proposes this/, kind);
  }
  assert.match(await errOf(R.call('adminProposalAdd', { sid: SID, kind: 'declinePending', payNo: 'P-0401', code: 'test', lineKey: KT, reason: 'bank line 2026-12-03 R2 is a test' })),
    /Claude no longer proposes this/);
  assert.match(await errOf(R.call('adminProposalAdd', { sid: SID, kind: 'bookBankLine', lineKey: KI, reasonCode: 'interest', reason: 'bank line 2026-12-01 R18.65 interest' })),
    /Claude no longer proposes this/);
  for (const what of ['declines', 'bookings']) assert.match(await errOf(R.call('adminProposals', { sid: SID, op: 'candidates', what })), /Claude no longer proposes these/, what);
  const list = await R.call('adminProposals', { sid: SID });
  assert.ok(!list.kinds.some((k) => ['declinePending', 'bookBankLine'].includes(k.kind)), 'not in the list of kinds');
  assert.deepStrictEqual([(await readDoc(`${S}/payments/P-0401`)).status, (await listDocs(`${S}/proposals`)).length, (await listDocs(`${S}/others`)).length], ['to-check', 0, 0]);
});
