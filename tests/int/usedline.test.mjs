// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.38.0: the one-time repair "Credit used for a contribution, missing from the history", end to end. Three made-up members had
// L-0001 paid from credit with no "Used for L-0001" line (one of them with its credit history only as credit documents, from
// 2.30.0); one has L-0001 paid by a payment and a R75 gap from a correction (never touched); one adds up. A super admin checks and
// asks, a different full admin approves, and the money check then passes for the three. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('usedline');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, c: `c-${tag}@test.local` };
const SU = client(), A = client(), C = client();
const S = `societies/${SID}`;
const OPENED = new Date('2026-11-25T08:00:00Z');
const ahead = (amount, no) => ({ amount, reason: `Paid R${amount} in advance (${no})`, ref: no, by: 'Admin A', at: new Date('2026-11-20T09:00:00Z') });
const member = (n, extra = {}) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Usedlinetest', cell: `08212397${String(n).padStart(2, '0')}`, status: 'active',
  joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: { 'L-0001': 'credit' }, credit: 0, family: [], ...extra });

test.before(async () => {
  await seed({
    [S]: { name: 'Used Line Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited' },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: false, person: 'Late Person', openedAt: OPENED },
    // Missing the line: R150 paid ahead, R75 credit left, no "Used for L-0001".
    [`${S}/members/BP-0001`]: member(1, { credit: 75, creditLog: [ahead(150, 'P-0901')] }),
    [`${S}/members/BP-0002`]: member(2, { credit: 0, creditLog: [ahead(75, 'P-0902')] }),
    // Its history is only credit documents (2.30.0), none on the member.
    [`${S}/members/BP-0003`]: member(3, { credit: 0, creditLog: [], creditKept: true }),
    [`${S}/credits/BP-0003-made-up`]: { id: 'BP-0003-made-up', bp: 'BP-0003', ...ahead(75, 'P-0903') },
    // L-0001 paid by a payment; a correction added R75 to the history that the credit never had: not this repair's.
    [`${S}/members/BP-0004`]: member(4, { calls: { 'L-0001': 'paid' }, creditLog: [{ amount: 75, reason: 'Correction: paid twice', by: 'Admin A', at: new Date('2026-11-28T09:00:00Z') }] }),
    [`${S}/payments/P-0904`]: { no: 'P-0904', bp: 'BP-0004', amount: 75, items: ['L-0001'], status: 'confirmed', paidOn: '2026-11-26', method: 'EFT', receivedAt: new Date('2026-11-26T08:00:00Z'),
      decidedBy: 'Admin A', applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } } },
    [`${S}/ledger/pay-P-0904`]: { id: 'pay-P-0904', dir: 'in', kind: 'payment', amount: 75, cents: true, day: '2026-11-26', ref: 'P-0904', bp: 'BP-0004', parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } },
    // Adds up: its line is there.
    [`${S}/members/BP-0005`]: member(5, { creditLog: [ahead(75, 'P-0905'), { amount: -75, reason: 'Used for L-0001', by: 'The app', at: OPENED }] }),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(C, E.c);
});

const doc = (p) => readDoc(`${S}/${p}`);
const usedLines = async (bp) => (await listDocs(`${S}/credits`)).filter((d) => d.bp === bp && d.reason === 'Used for L-0001');

test('only a super admin checks; the check lists who is fixed and who is not, and changes nothing', async () => {
  assert.match(await errOf(A.call('adminUsedLineRepair', { sid: SID, dryRun: true })), /Only a super admin/);
  assert.match(await errOf(C.call('adminUsedLineRepair', { sid: SID, dryRun: true })), /super admin|full admins|Only full/);
  const r = await SU.call('adminUsedLineRepair', { sid: SID, dryRun: true });
  assert.deepStrictEqual(r.fix.map((f) => [f.bp, f.id, f.amount, f.dated]), [['BP-0001', 'L-0001', 75, 'opened'], ['BP-0002', 'L-0001', 75, 'opened'], ['BP-0003', 'L-0001', 75, 'opened']]);
  assert.deepStrictEqual(r.refuse.map((x) => x.bp), ['BP-0004']);
  assert.match(r.refuse[0].why, /every contribution paid from credit has its "Used for" line/);
  assert.ok(!/Member\d|Usedlinetest/.test(JSON.stringify(r)), 'numbers only, never a name');
  assert.deepStrictEqual(await usedLines('BP-0001'), []);
});

test('asked by the super admin, approved by a different full admin: one line each, credit and contributions unchanged', async () => {
  assert.match(await errOf(SU.call('adminUsedLineRepair', { sid: SID, reason: '' })), /Say why/);
  const asked = await SU.call('adminUsedLineRepair', { sid: SID, reason: 'Money check: L-0001 paid from credit, no line' });
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.deepStrictEqual(await usedLines('BP-0002'), [], 'nothing changes until it is approved');
  assert.match(await errOf(SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.match(await errOf(C.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /full admins|Only full/);
  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual([r.added.map((x) => x.bp), r.skipped, r.notFixed], [['BP-0001', 'BP-0002', 'BP-0003'], [], 1]);
  for (const [bp, credit] of [['BP-0001', 75], ['BP-0002', 0], ['BP-0003', 0]]) {
    const m = await doc(`members/${bp}`);
    assert.deepStrictEqual([m.credit, m.calls], [credit, { 'L-0001': 'credit' }], `${bp}: credit and contributions unchanged`);
    const l = await usedLines(bp);
    assert.deepStrictEqual(l.map((x) => [x.amount, x.by, x.repair, x.repairedBy, x.approvedBy, x.approx]), [[-75, 'The app', 'credit-used-line-2.38.0', 'Super Person', 'Admin A', true]]);
    assert.strictEqual(new Date(l[0].at.$date || l[0].at).getTime(), OPENED.getTime(), 'dated when the contribution opened');
  }
  assert.deepStrictEqual((await doc('members/BP-0004')).creditLog.length, 1, 'the member paid by a payment is not touched');
  assert.deepStrictEqual(await usedLines('BP-0004'), []);
  const log = await listDocs(`${S}/log`);
  assert.strictEqual(log.filter((x) => x.action === 'Credit history line added').length, 3);
  assert.strictEqual(log.filter((x) => x.action === 'Repair: credit used for a contribution, missing from the history').length, 1);
});

test('after it, the money check passes for them; run again, the repair finds nothing to fix', async () => {
  const { check } = await A.call('adminMoneyCheck', { sid: SID, run: true });
  const x = Object.fromEntries(check.checks.map((c) => [c.id, c]));
  assert.deepStrictEqual(x.credit.items, ['BP-0004: credit R0, its credit history adds up to R75'], 'only the member left for a hand check');
  assert.deepStrictEqual([x.calls.status, x.collected.status], ['ok', 'ok']);
  const again = await SU.call('adminUsedLineRepair', { sid: SID, dryRun: true });
  assert.deepStrictEqual([again.fix, again.refuse.map((r) => r.bp)], [[], ['BP-0004']]);
  assert.match(await errOf(SU.call('adminUsedLineRepair', { sid: SID, reason: 'Once more' })), /Nothing to fix/);
});
