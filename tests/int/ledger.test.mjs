// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The money ledger: every rand in and out of the fund, added once and never changed. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, bankIt } from './helpers.mjs';

const SID = newSid('ledger');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), B = client(), C = client();
const member = (n, extra) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Ledgertest', cell: `082123400${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });
const pay = (no, bp, amount, items, status, extra) => ({ no, bp, amount, items, status, paidOn: '2026-11-24', method: 'EFT', receivedAt: new Date('2026-11-24T08:00:00Z'), ...extra });

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Ledger Test', regFee: 65, levy: 75, payout: 15000, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: member(1),
    [`societies/${SID}/members/BP-0002`]: member(2),
    [`societies/${SID}/members/BP-0003`]: member(3),
    // Money from before the ledger: a joining fee and a family already paid.
    [`societies/${SID}/payments/P-0001`]: pay('P-0001', 'BP-0001', 65, ['REG'], 'confirmed', { decidedBy: 'Admin B', decidedAt: new Date('2026-11-24T12:00:00Z') }),
    [`societies/${SID}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0003', person: 'Old Person', status: 'paid', paidAmount: 1000, bankRef: 'OLD PAYOUT', paidBy: 'Admin B', paidAt: new Date('2026-11-25T09:00:00Z') },
    // Waiting now.
    [`societies/${SID}/payments/P-0002`]: pay('P-0002', 'BP-0002', 75, ['L-0001'], 'to-check'),
    [`societies/${SID}/payments/P-0003`]: pay('P-0003', 'BP-0001', 150, ['ADV2'], 'to-check'),
    [`societies/${SID}/payments/P-0004`]: pay('P-0004', 'BP-0003', 80, ['L-0001'], 'to-check'),
    [`societies/${SID}/payments/P-0005`]: pay('P-0005', 'BP-0003', 75, ['L-0001'], 'to-check'),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', requestNo: 'C-0002', openedAt: new Date('2026-11-27') },
    [`societies/${SID}/requests/C-0002`]: { no: 'C-0002', bp: 'BP-0002', person: 'New Person', status: 'approved', callId: 'L-0001', approvedBy: 'Admin A', approvedByEmail: E.a },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c);
});

const entry = (id) => readDoc(`societies/${SID}/ledger/${id}`);

test('only the owner adds the earlier money; a dry run saves nothing; running it again adds nothing', async () => {
  assert.match(await errOf(B.call('adminLedgerBackfill', { sid: SID, dry: true })), /owner/);
  assert.match(await errOf(C.call('adminLedgerBackfill', { sid: SID, dry: true })), /full admins/);
  const dry = await A.call('adminLedgerBackfill', { sid: SID, dry: true });
  assert.deepStrictEqual([dry.added, dry.payments, dry.payouts, dry.totals.in, dry.totals.out, dry.totals.reg], [2, 1, 1, 65, 1000, 65]);
  assert.strictEqual(await entry('pay-P-0001'), null, 'the dry run saved nothing');
  const real = await A.call('adminLedgerBackfill', { sid: SID });
  assert.strictEqual(real.added, 2);
  const e = await entry('pay-P-0001');
  assert.deepStrictEqual([e.dir, e.kind, e.amount, e.parts.reg, e.day, e.by], ['in', 'payment', 65, 65, '2026-11-24', 'Admin B']);
  assert.deepStrictEqual([(await entry('out-C-0001')).amount, (await entry('out-C-0001')).dir], [1000, 'out']);
  assert.strictEqual((await A.call('adminLedgerBackfill', { sid: SID })).added, 0);
});

test('confirming a payment adds its entry, split into what it was for; a rejected payment adds nothing', async () => {
  await A.call('adminDecidePayment', { sid: SID, no: 'P-0002', decision: 'confirmed' });
  await A.call('adminDecidePayment', { sid: SID, no: 'P-0003', decision: 'confirmed' });
  await A.call('adminDecidePayment', { sid: SID, no: 'P-0004', decision: 'rejected' });
  const p2 = await entry('pay-P-0002'), p3 = await entry('pay-P-0003');
  assert.deepStrictEqual([p2.amount, p2.parts.contrib, p2.parts.extra, p2.bp, p2.by], [75, 75, 0, 'BP-0002', 'Admin A']);
  assert.deepStrictEqual([p3.amount, p3.parts.ahead, p3.parts.contrib], [150, 150, 0]);
  assert.strictEqual(await entry('pay-P-0004'), null);
});

test('a payment whose entry already exists is not confirmed at all (nothing half-saved)', async () => {
  // 2.31.0: a ledger entry can never be deleted again (append-only), so this uses a made-up society of its own.
  const S2 = newSid('ledger-dup');
  await seed({
    [`societies/${S2}`]: { name: 'Ledger Dup Test', regFee: 65, levy: 75, payout: 15000, maxMembers: 10, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${S2}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full', popia: { version: '2026-11', at: new Date() } },
    [`societies/${S2}/members/BP-0003`]: member(3),
    [`societies/${S2}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', requestNo: 'C-0002', openedAt: new Date('2026-11-27') },
    [`societies/${S2}/payments/P-0005`]: pay('P-0005', 'BP-0003', 75, ['L-0001'], 'to-check'),
    [`societies/${S2}/ledger/pay-P-0005`]: { id: 'pay-P-0005', dir: 'in', kind: 'payment', amount: 75 },
  });
  assert.match(await errOf(A.call('adminDecidePayment', { sid: S2, no: 'P-0005', decision: 'confirmed' })), /went wrong/);
  assert.strictEqual((await readDoc(`societies/${S2}/payments/P-0005`)).status, 'to-check', 'the payment was not changed');
  assert.ok(!(await readDoc(`societies/${S2}/members/BP-0003`)).calls['L-0001'], 'the member was not changed');
});

test('what the family received goes into the ledger when the payout is recorded', async () => {
  await A.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a, E.b] });
  // 2.20.1: R150 is left when collection ended (R500 or less): all of it is held back, two admins finish the final part, and it is
  // released as one payment 7 days later.
  await A.call('adminPayoutFinish', { sid: SID, no: 'C-0002' });
  assert.strictEqual((await B.call('adminPayoutFinish', { sid: SID, no: 'C-0002' })).held, 150);
  // P-0004 (for L-0001) was rejected in an earlier test, today: that starts the 7 days again. Move both back: 10 and 9 days ago.
  assert.match(await errOf(A.call('adminPayoutPrepare', { sid: SID, no: 'C-0002', amount: 150, paidTo: 'Member Two', account: 'Bank 12345678' })), /R150 held until/);
  await seed({ [`societies/${SID}/requests/C-0002`]: { heldBack: { from: new Date(Date.now() - 10 * 864e5) } },
    [`societies/${SID}/payments/P-0004`]: { decidedAt: new Date(Date.now() - 9 * 864e5) } }, true);
  const { version } = await A.call('adminPayoutPrepare', { sid: SID, no: 'C-0002', amount: 150, paidTo: 'Member Two', account: 'Bank 12345678' });
  await A.call('adminPayoutApprove', { sid: SID, no: 'C-0002', version });
  await B.call('adminPayoutApprove', { sid: SID, no: 'C-0002', version });
  // 2.31.0: the release is capped at money seen in the bank: P-0002 and P-0003 (whose credit paid L-0001) have a bank line.
  await bankIt(SID, 'L-0001', { nos: ['P-0002', 'P-0003'] });
  await B.call('adminPayoutPaid', { sid: SID, no: 'C-0002', bankRef: 'L-0001 PAYOUT' });
  const e = await entry('out-C-0002-p1'); // 2.20.0: one line per part (here the release of the held amount, part 1)
  assert.deepStrictEqual([e.dir, e.kind, e.amount, e.callId, e.by], ['out', 'payout', 150, 'L-0001', 'Admin B']);
  assert.match(e.note, /L-0001 PAYOUT/);
  assert.strictEqual((await readDoc(`societies/${SID}/requests/C-0002`)).status, 'paid');
  assert.strictEqual((await readDoc(`societies/${SID}/calls/L-0001`)).paidAmount, 150);
});

test('other money counts only once a different full admin confirms it', async () => {
  assert.match(await errOf(C.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 500, day: '2026-11-23', reason: 'Admin costs', bankRef: 'COSTS 1' })), /full admins/);
  assert.match(await errOf(A.call('adminOtherAdd', { sid: SID, dir: 'up', amount: 500, day: '2026-11-23', reason: 'Admin costs', bankRef: 'COSTS 1' })), /money in or money out/);
  assert.match(await errOf(A.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 12.555, day: '2026-11-23', reason: 'Admin costs', bankRef: 'COSTS 1' })), /rands and cents/);
  assert.match(await errOf(A.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 500, day: '2026-11-23', reason: '', bankRef: 'COSTS 1' })), /what the money was for/);
  assert.match(await errOf(A.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 500, day: '2026-11-23', reason: 'Admin costs', bankRef: '' })), /reference/);
  const { no } = await A.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 500, day: '2026-11-23', reason: 'Admin costs', bankRef: 'COSTS 1' });
  assert.strictEqual(no, 'M-0001');
  assert.strictEqual(await entry('oth-M-0001'), null, 'not counted yet');
  assert.match(await errOf(A.call('adminOtherDecide', { sid: SID, no, decision: 'confirmed' })), /different admin/);
  await B.call('adminOtherDecide', { sid: SID, no, decision: 'confirmed' });
  assert.match(await errOf(B.call('adminOtherDecide', { sid: SID, no, decision: 'confirmed' })), /already dealt with/);
  const e = await entry('oth-M-0001');
  assert.deepStrictEqual([e.dir, e.kind, e.amount, e.day, e.recordedBy, e.by], ['out', 'other', 500, '2026-11-23', 'Admin A', 'Admin B']);
  const r = await B.call('adminOtherAdd', { sid: SID, dir: 'in', amount: 20, day: '2026-11-28', reason: 'Bank interest', bankRef: 'INT' });
  assert.match(await errOf(A.call('adminOtherDecide', { sid: SID, no: r.no, decision: 'rejected' })), /why/);
  await A.call('adminOtherDecide', { sid: SID, no: r.no, decision: 'rejected', note: 'Not on the statement' });
  assert.strictEqual(await entry(`oth-${r.no}`), null);
});

test('the ledger page: totals, balance, the check and what is waiting; full admins only', async () => {
  assert.match(await errOf(C.call('adminLedger', { sid: SID })), /full admins/);
  await A.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 40, day: '2026-11-29', reason: 'Bank charges', bankRef: 'FEE' });
  const L = await A.call('adminLedger', { sid: SID });
  const t = L.totals;
  assert.deepStrictEqual([t.in, t.out, t.balance, t.reg, t.contrib, t.ahead, t.payouts, t.otherOut, t.count], [290, 1650, -1360, 65, 75, 150, 1150, 500, 6]);
  assert.deepStrictEqual(L.check, { ok: true, missing: [], wrong: [], extra: [] });
  assert.strictEqual(L.held, 75, 'money paid ahead still held: 150 paid, 75 used for L-0001');
  assert.deepStrictEqual(L.waiting.map((w) => [w.no, w.amount, w.mine]), [['M-0003', 40, true]]);
  assert.deepStrictEqual(L.rejected.map((w) => w.no), ['M-0002']);
  assert.strictEqual(L.entries[0].day >= L.entries[L.entries.length - 1].day, true, 'newest first');
  const B2 = await B.call('adminLedger', { sid: SID });
  assert.strictEqual(B2.waiting[0].mine, false, 'another admin can confirm it');
});

test('the check notices a confirmed payment with no entry', async () => {
  await seed({ [`societies/${SID}/payments/P-0009`]: pay('P-0009', 'BP-0002', 75, ['ADV1'], 'confirmed') });
  const L = await A.call('adminLedger', { sid: SID });
  assert.deepStrictEqual([L.check.ok, L.check.missing], [false, ['pay-P-0009']]);
});

test('nobody reads the ledger through the general read', async () => {
  assert.match(await errOf(A.read({ parent: `societies/${SID}/ledger` })), /./);
  assert.match(await errOf(A.read({ parent: `societies/${SID}/others` })), /./);
});

test('money added as credit by hand: the owner lists it, unticks what is not real money, adds the rest once', async () => {
  const at = (d) => new Date(`2026-11-${d}T09:00:00Z`);
  await seed({ [`societies/${SID}/members/BP-0004`]: member(4, { credit: 300, creditLog: [
    { amount: 150, reason: 'Advance payments', ref: 'Member4 name', by: 'Admin B', at: at(26) }, // real money in, paid ahead
    { amount: 25, reason: 'Slip shows R100 instead of R75', ref: 'CASH DEPOSIT', by: 'Admin B', at: at(27) }, // paid more than recorded
    { amount: 100, reason: 'Advance', ref: '', by: 'Admin B', at: at(28) }, // the owner unticks this one
    { amount: 65, reason: 'Paid twice', ref: 'P-0001', by: 'Admin B', at: at(29) }, // points at a payment: already in the ledger
    { amount: 150, reason: 'Paid 2 contributions in advance (P-0003)', by: 'Admin B', at: at(29) }, // from a confirmed advance payment
    { amount: 75, reason: 'Correction: taken off by mistake', by: 'Khaya (owner)', at: at(30) }, // our own correction
    { amount: -75, reason: 'Used for L-0001', by: 'The app', at: at(30) },
  ] }) });
  assert.match(await errOf(B.call('adminLedgerCredits', { sid: SID, dry: true })), /owner/);
  const d = await A.call('adminLedgerCredits', { sid: SID, dry: true });
  const mine = d.found.filter((c) => c.bp === 'BP-0004');
  assert.deepStrictEqual(mine.map((c) => [c.amount, c.kind]), [[150, 'ahead'], [25, 'extra'], [100, 'ahead']]);
  const before = (await A.call('adminLedger', { sid: SID })).totals;
  const skip = [mine[2].id, ...d.found.filter((c) => c.bp !== 'BP-0004').map((c) => c.id)];
  const r = await A.call('adminLedgerCredits', { sid: SID, skip });
  assert.deepStrictEqual([r.added, r.total], [2, 175]);
  const L = await A.call('adminLedger', { sid: SID });
  assert.deepStrictEqual([L.totals.in - before.in, L.totals.ahead - before.ahead, L.totals.extra - before.extra], [175, 150, 25]);
  assert.ok(!L.check.extra.some((id) => id.startsWith('crd-')), 'the check does not count these as unknown entries');
  // Running it again finds only the one that was left out; nothing is added twice.
  const again = (await A.call('adminLedgerCredits', { sid: SID, dry: true })).found.filter((c) => c.bp === 'BP-0004');
  assert.deepStrictEqual(again.map((c) => c.amount), [100]);
});
