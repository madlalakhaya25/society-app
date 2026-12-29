// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.0, help to finish (boost.js), through the real API: off until a super admin switches it on with the vote; a full admin checks
// and starts it; a member gives from money paid ahead in one tap, another with a payment an admin confirms; members cannot read it;
// the money check still adds up. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, PDF } from './helpers.mjs';

const SID = newSid('boost');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), C = client(), M1 = client(), M2 = client(), M3 = client(), M4 = client();
const S = `societies/${SID}`;
const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
const member = (n, extra = {}) => ({ bp: `BP-${String(n).padStart(4, '0')}`, name: `Member${n}`, surname: 'Boosttest', cell: `08212397${String(n).padStart(2, '0')}`, status: 'active', joinedAt: new Date('2026-06-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, credit: 0, family: [], calls: n <= 10 ? { 'L-0001': 'paid' } : {}, ...extra });

test.before(async () => {
  const docs = {
    [S]: { name: 'Boost Test', regFee: 0, levy: 75, payout: 15000, maxMembers: 20, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', super: true },
    [`${S}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    // The late Gogo Boosttest: R1,350 each so the numbers stay small. 10 of 12 members paid (R13,500): R1,500 is missing.
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 1350, open: false, person: 'Gogo Boosttest', requestNo: 'C-0001', openedAt: ago(20), closedAt: ago(10) },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0012', status: 'approved', callId: 'L-0001', person: 'Gogo Boosttest', claimant: 'Member12 Boosttest' },
  };
  for (let n = 1; n <= 12; n++) docs[`${S}/members/BP-${String(n).padStart(4, '0')}`] = member(n);
  docs[`${S}/members/BP-0001`] = member(1, { credit: 50, creditLog: [{ amount: 50, reason: 'Paid R50 in advance (made up)', by: 'Admin C', at: ago(3) }] });
  docs[`${S}/members/BP-0003`] = member(3, { credit: 50, creditLog: [{ amount: 50, reason: 'Paid R50 in advance (made up)', by: 'Admin C', at: ago(3) }] });
  for (const n of [1, 2, 3, 12]) docs[`${S}/private/codes/members/BP-${String(n).padStart(4, '0')}`] = { hash: await codeHash(SID, `BP-${String(n).padStart(4, '0')}`, '1234') };
  await seed(docs);
  for (const [who, email] of [[A, E.a], [C, E.c]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
  for (const [who, n] of [[M1, 1], [M2, 2], [M3, 12], [M4, 3]]) who.asMember((await who.call('memberSignIn', { sid: SID, bp: `BP-${String(n).padStart(4, '0')}`, cell: `08212397${String(n).padStart(2, '0')}`, code: '1234' })).token);
});

test('off until a super admin switches it on with the vote; a full admin checks, then starts it', async () => {
  assert.match(await errOf(C.call('adminBoost', { sid: SID, op: 'start', no: 'C-0001' })), /off/);
  assert.deepStrictEqual((await M1.call('memberBoost', { op: 'see' })).asks, []);
  assert.match(await errOf(C.call('adminBoost', { sid: SID, op: 'on', why: 'WhatsApp poll, 5 to 12 January: 9 yes' })), /Only a super admin/);
  await A.call('adminBoost', { sid: SID, op: 'on', why: 'WhatsApp poll, 5 to 12 January: 9 yes' });
  assert.deepStrictEqual((await readDoc(S)).boost, { on: true });
  const ck = await C.call('adminBoost', { sid: SID, op: 'check', no: 'C-0001' });
  assert.deepStrictEqual([ck.short, ck.asked, ck.each], [1500, 11, 30]);
  await C.call('adminBoost', { sid: SID, op: 'start', no: 'C-0001' });
  assert.match(await errOf(A.call('adminBoost', { sid: SID, op: 'start', no: 'C-0001' })), /once per death/);
});

test('members: the family\'s own member is not asked; one gives from money paid ahead, one with a payment; nobody reads the record', async () => {
  assert.deepStrictEqual((await M3.call('memberBoost', { op: 'see' })).asks, [], 'the family\'s own member');
  const ask = (await M1.call('memberBoost', { op: 'see' })).asks[0];
  assert.deepStrictEqual([ask.no, ask.person, ask.amount, ask.credit], ['C-0001', 'Gogo B.', 30, true]);
  const g = await M1.call('memberBoost', { op: 'give', no: 'C-0001' });
  assert.deepStrictEqual([g.amount, g.credit], [30, 20]);
  assert.match(await errOf(M1.call('memberBoost', { op: 'give', no: 'C-0001' })), /already helped/);
  assert.match(await errOf(M1.read({ path: `${S}/boosts/C-0001` })), /permissions/);
  assert.match(await errOf(M1.read({ path: `${S}/requests/C-0001` })), /permissions/);

  await M2.call('acceptPopia', { agree: true }).catch(() => {});
  const { payNo } = await M2.call('submitPayment', { rid: `r-boost-${tag}`, amount: 30, paidOn: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), method: 'EFT', file: { type: 'application/pdf', data: PDF }, boost: 'C-0001' });
  assert.strictEqual((await readDoc(`${S}/boosts/C-0001`)).given, 30, 'not given before an admin confirms it');
  const wait = await M2.call('memberBoost', { op: 'see' });
  assert.deepStrictEqual([wait.asks, wait.checking.map((x) => [x.no, x.amount])], [[], [['C-0001', 30]]], 'being checked: not asked again');
  assert.match(await errOf(M2.call('memberBoost', { op: 'give', no: 'C-0001' })), /is being checked/);
  await A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  const b = await readDoc(`${S}/boosts/C-0001`), m2 = await readDoc(`${S}/members/BP-0002`);
  assert.deepStrictEqual([b.given, b.givers, b.gifts['BP-0002'].via, m2.credit, m2.onHold || null], [60, 2, payNo, 0, null]);
  assert.strictEqual((await readDoc(`${S}/requests/C-0001`)).boost.given, 60);
  assert.strictEqual((await readDoc(`${S}/ledger/pay-${payNo}`)).amount, 30, 'the payment is in the ledger as usual');
});

test('admins see asked and given; the money check adds up', async () => {
  const row = (await A.call('adminBoost', { sid: SID, op: 'see' })).list[0];
  assert.deepStrictEqual([row.no, row.state, row.each, row.asked, row.given, row.givers, row.back], ['C-0001', 'open', 30, 11, 60, 2, 0]);
  // 2.61.0: the progress bar's figures: what was collected and the limit, and still missing is what is left of the limit.
  assert.deepStrictEqual([typeof row.collected, row.limit, row.room], ['number', 15000, Math.max(0, 15000 - row.collected - row.given)]);
  const { check } = await A.call('adminMoneyCheck', { sid: SID, run: true });
  const x = Object.fromEntries(check.checks.map((c) => [c.id, c]));
  assert.deepStrictEqual([x.boost.status, x.credit.status, x.ledger.status], ['ok', 'ok', 'ok']);
});

test('2.55.1: it never starts while the release of the held amount is filled in; once the family is paid, no gift is taken', async () => {
  await seed({
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 1350, open: false, person: 'Other Boosttest', requestNo: 'C-0002', openedAt: ago(20), closedAt: ago(10) },
    [`${S}/requests/C-0002`]: { no: 'C-0002', bp: 'BP-0011', status: 'approved', callId: 'L-0002', person: 'Other Boosttest', claimant: 'Member11 Boosttest',
      parts: [{ n: 1, final: true, amount: 12000 }], paidSoFar: 12000, heldBack: { amount: 500, from: ago(10), at: ago(9) },
      payout: { version: 1, part: 2, release: true, held: 500, amount: 500, paidTo: 'Member11 Boosttest', account: 'Bank 12345678', approvals: [], preparedBy: 'Admin A', preparedByEmail: E.a, preparedAt: ago(1) } },
  });
  assert.match(await errOf(C.call('adminBoost', { sid: SID, op: 'start', no: 'C-0002' })), /release of the held amount is already filled in/);
  assert.ok(!(await readDoc(`${S}/boosts/C-0002`)), 'nothing started');
  // Nobody approved it yet: a full admin takes it back, and nothing is waiting on the request any more.
  assert.match(await errOf(C.call('adminPayoutWithdraw', { sid: SID, no: 'C-0002', version: 2 })), /changed/);
  await C.call('adminPayoutWithdraw', { sid: SID, no: 'C-0002', version: 1 });
  assert.deepStrictEqual((({ payout, status }) => [payout, status])(await readDoc(`${S}/requests/C-0002`)), [null, 'approved']);
  // C-0001's family had its last payment while its help to finish was still open: nothing more is asked or taken.
  await seed({ [`${S}/requests/C-0001`]: { status: 'paid', paidAmount: 13560, heldBack: { amount: 500, released: { amount: 60 } } } }, true);
  assert.deepStrictEqual((await M4.call('memberBoost', { op: 'see' })).asks, []);
  assert.match(await errOf(M4.call('memberBoost', { op: 'give', no: 'C-0001' })), /closed/);
  assert.deepStrictEqual([(await readDoc(`${S}/members/BP-0003`)).credit, (await readDoc(`${S}/boosts/C-0001`)).given], [50, 60]);
});

test('2.55.2: any amount short of R15,000 can start (R150 here); exactly R15,000 is refused', async () => {
  // Members 1 to 10 paid everything; member 11 paid only L-0003 (a merge replaces the whole calls map).
  const paid = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`${S}/members/BP-${String(i + 1).padStart(4, '0')}`, { calls: { 'L-0003': 'paid', ...(i < 10 ? { 'L-0001': 'paid', 'L-0004': 'paid' } : {}) } }]));
  const death = (n, amount) => ({
    [`${S}/calls/L-000${n}`]: { id: `L-000${n}`, amount, open: false, person: 'Small Boosttest', requestNo: `C-000${n}`, openedAt: ago(20), closedAt: ago(10) },
    [`${S}/requests/C-000${n}`]: { no: `C-000${n}`, bp: 'BP-0012', status: 'approved', callId: `L-000${n}`, person: 'Small Boosttest', claimant: 'Member12 Boosttest' },
  });
  await seed({ ...death(3, 1350), ...death(4, 1500), ...paid }, true); // R14,850 for C-0003 and R15,000 for C-0004
  const ck = await C.call('adminBoost', { sid: SID, op: 'check', no: 'C-0003' });
  // R150 ÷ 11 members = R13.64, rounded up to R15 (R20 is left of the R50 after C-0001's R30); never more in all than is missing.
  assert.deepStrictEqual([ck.short, ck.asked, ck.each, ck.most], [150, 11, 15, 150]);
  assert.strictEqual((await C.call('adminBoost', { sid: SID, op: 'start', no: 'C-0003' })).ok, true);
  assert.match(await errOf(C.call('adminBoost', { sid: SID, op: 'start', no: 'C-0004' })), /R15,000 was collected: nothing is missing/);
});

test('2.55.8 early help: a super admin marks R40 a member paid early, a different admin approves; the member can make it money paid ahead again', async () => {
  const at = ago(1);
  await seed({
    [`${S}/payments/P-9050`]: { no: 'P-9050', bp: 'BP-0003', amount: 40, status: 'confirmed', paidOn: at.toISOString().slice(0, 10), items: [], applied: { paid: [], credit: 40, roundup: 0, parts: { ahead: 40 } }, receivedAt: at, decidedAt: at },
    [`${S}/members/BP-0003`]: { credit: 90, creditLog: [{ amount: 50, reason: 'Paid R50 in advance (made up)', by: 'Admin C', at: ago(3) }, { amount: 40, reason: 'Paid R40 in advance (more than due on P-9050)', ref: 'P-9050', by: 'Admin C', at }] },
  }, true);
  const ask = { sid: SID, op: 'ask', no: 'P-9050', amount: 40, fams: 'L-0004', why: 'The member said it is for the families' };
  assert.match(await errOf(C.call('adminEarly', ask)), /Only a super admin/);
  assert.match(await errOf(M4.call('adminEarly', ask)), /./, 'members cannot');
  // 2.110.0: what is left over of it, for a family (earlymore.js).
  assert.match(await errOf(C.call('adminEarlyMore', { sid: SID, op: 'see', no: 'C-0003' })), /Only a super admin/);
  assert.match(await errOf(M4.call('adminEarlyMore', { sid: SID, op: 'see', no: 'C-0003' })), /./, 'members cannot');
  // 2.118.0: moving help from one family to another (movehelp.js).
  assert.match(await errOf(C.call('adminMoveHelp', { sid: SID, op: 'see', no: 'C-0003' })), /Only a super admin/);
  assert.match(await errOf(M4.call('adminMoveHelp', { sid: SID, op: 'see', no: 'C-0003' })), /./, 'members cannot');
  const asked = await A.call('adminEarly', ask);
  assert.ok(asked.waiting);
  assert.strictEqual((await readDoc(`${S}/members/BP-0003`)).credit, 90, 'nothing before a second admin approves');
  assert.match(await errOf(A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await C.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' });
  const m = await readDoc(`${S}/members/BP-0003`);
  assert.deepStrictEqual([m.credit, m.early.left, m.early.marks[0].fams], [50, 40, ['L-0004']]);
  assert.deepStrictEqual((await C.call('adminEarly', { sid: SID, op: 'see' })).totals.kept, 40, 'full admins see counts');
  await M4.call('memberBoost', { op: 'unkeep' });
  const after = await readDoc(`${S}/members/BP-0003`);
  assert.deepStrictEqual([after.credit, after.early.left, after.creditLog.at(-1).reason], [90, 0, 'Early help back to money paid ahead (P-9050)']);
});
