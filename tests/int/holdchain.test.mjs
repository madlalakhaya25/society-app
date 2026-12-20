// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.1: the one-time repair "Support holds after a restore, checked again", end to end. A made-up member was restored the 2.37.0
// way: two contributions were due together, the restore voided the hold she had while still one short, and her later hold only
// ended at the restore although her payments had paid everything by then. A super admin checks (the dry run) and asks; the asker
// cannot approve; a different full admin approves; the hold records change and nothing else. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf } from './helpers.mjs';

const SID = newSid('holdchain');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, c: `c-${tag}@test.local` };
const SU = client(), A = client(), C = client();
const S = `societies/${SID}`;
const t = (s) => new Date(s);
const RESTORED_AT = t('2026-12-20T10:00:00Z');
const msOf = (v) => new Date((v && v.$date) || v).getTime();
const parts = (contrib, ahead) => ({ reg: 0, contrib, ahead, extra: 0 });
const pay = (no, at, applied, extra = {}) => ({ no, bp: 'BP-0001', amount: 75, items: applied.paid.length ? applied.paid : ['ADV1'], status: 'confirmed', paidOn: at.slice(0, 10), method: 'EFT',
  receivedAt: t(at), decidedBy: 'Admin A', applied: { credit: 0, short: {}, roundup: 0, ...applied }, ...extra });

test.before(async () => {
  await seed({
    [S]: { name: 'Hold Chain Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'limited' },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: false, person: 'First Person', openedAt: t('2026-11-26T08:00:00Z'), due: t('2026-11-28T08:00:00Z') },
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: false, person: 'Second Person', openedAt: t('2026-12-01T08:00:00Z'), due: t('2026-12-03T08:00:00Z') },
    [`${S}/calls/L-0003`]: { id: 'L-0003', amount: 75, open: true, person: 'Third Person', openedAt: t('2026-12-06T10:00:00Z'), due: t('2026-12-11T10:00:00Z') },
    [`${S}/calls/L-0004`]: { id: 'L-0004', amount: 75, open: true, person: 'Fourth Person', openedAt: t('2026-12-06T10:02:00Z'), due: t('2026-12-11T10:02:00Z') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Member1', surname: 'Holdchaintest', cell: '0821239001', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' },
      popia: { version: '2026-11' }, family: [], credit: 0, calls: { 'L-0001': 'paid', 'L-0002': 'credit', 'L-0003': 'paid', 'L-0004': 'paid' },
      creditLog: [{ amount: 75, reason: 'Paid R75 in advance (P-0011)', ref: 'P-0011', at: t('2026-12-04T08:00:00Z') }, { amount: -75, reason: 'Used for L-0002', by: 'The app', at: t('2026-12-04T08:00:00Z') }],
      holds: [
        { callId: 'L-0002', since: t('2026-12-03T08:30:00Z'), until: t('2026-12-04T08:00:00Z'), endedBy: 'credit', ref: '' },
        { callId: 'L-0003', since: t('2026-12-11T10:15:00Z'), until: t('2026-12-11T10:15:00Z'), endedBy: 'paid-in-time', void: true, ref: 'P-0012',
          restored: { from: 'P-0012', at: RESTORED_AT, was: { until: t('2026-12-15T12:00:00Z'), endedBy: 'payment', ref: 'P-0020', void: false } } },
        { callId: 'L-0004', since: t('2026-12-15T20:00:00Z'), until: RESTORED_AT, endedBy: 'payment', ref: 'P-0012' }] },
    [`${S}/payments/P-0001`]: pay('P-0001', '2026-11-27T09:00:00Z', { paid: ['L-0001'], parts: parts(75, 0) }),
    [`${S}/payments/P-0011`]: pay('P-0011', '2026-12-04T07:00:00Z', { paid: [], credit: 75, parts: parts(0, 75) }),
    [`${S}/payments/P-0012`]: pay('P-0012', '2026-12-04T07:10:00Z', { paid: ['L-0004'], parts: parts(75, 0) }, { round: 2, restored: { at: RESTORED_AT, by: 'Super Person', approvedBy: 'Admin A', pair: 'P-0011' } }),
    [`${S}/payments/P-0020`]: pay('P-0020', '2026-12-15T12:00:00Z', { paid: ['L-0003'], parts: parts(75, 0) }),
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(SU, E.s); await signIn(A, E.a); await signIn(C, E.c);
});

const holds = async () => (await readDoc(`${S}/members/BP-0001`)).holds;

test('only a super admin checks; the dry run lists the holds it would change, numbers only, and saves nothing', async () => {
  assert.match(await errOf(A.call('adminHoldChainRepair', { sid: SID, dryRun: true })), /Only a super admin/);
  assert.match(await errOf(C.call('adminHoldChainRepair', { sid: SID, dryRun: true })), /super admin|full admins|Only full/);
  const before = JSON.stringify(await holds());
  const r = await SU.call('adminHoldChainRepair', { sid: SID, dryRun: true });
  assert.deepStrictEqual(r.fix.map((f) => [f.bp, f.from, f.changes.map((c) => [c.callId, c.how])]), [['BP-0001', 'P-0012', [['L-0003', 'back'], ['L-0004', 'void']]]]);
  assert.strictEqual(msOf(r.fix[0].changes[0].until), t('2026-12-15T12:00:00Z').getTime(), 'put back to end when P-0020 reached the app');
  assert.ok(!/Member1|Holdchaintest/.test(JSON.stringify(r)), 'numbers only, never a name');
  assert.strictEqual(JSON.stringify(await holds()), before, 'nothing saved');
});

test('asked by the super admin, refused for the asker, approved by a different full admin: only the holds change', async () => {
  assert.match(await errOf(SU.call('adminHoldChainRepair', { sid: SID, reason: '' })), /Say why/);
  const asked = await SU.call('adminHoldChainRepair', { sid: SID, reason: 'Holds after the restore of P-0012' });
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.strictEqual((await holds())[2].void, undefined, 'nothing changes until it is approved');
  assert.match(await errOf(SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  assert.match(await errOf(C.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /full admins|Only full/);
  const m0 = await readDoc(`${S}/members/BP-0001`);
  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.deepStrictEqual(r.holds.map((h) => [h.callId, h.how]), [['L-0003', 'back'], ['L-0004', 'void']]);
  const m = await readDoc(`${S}/members/BP-0001`);
  assert.deepStrictEqual([m.credit, m.calls, m.creditLog.length], [m0.credit, m0.calls, m0.creditLog.length], 'money, credit and contributions unchanged');
  const [, h3, h4] = m.holds;
  assert.deepStrictEqual([!!h3.void, h3.endedBy, h3.ref, msOf(h3.until), h3.repair, h3.chain.approvedBy], [false, 'payment', 'P-0020', t('2026-12-15T12:00:00Z').getTime(), 'hold-after-restore-2.39.1', 'Admin A']);
  assert.deepStrictEqual([h4.void, h4.endedBy, h4.repair, msOf(h4.chain.was.until)], [true, 'paid-in-time', 'hold-after-restore-2.39.1', RESTORED_AT.getTime()]);
  const log = await listDocs(`${S}/log`);
  assert.strictEqual(log.filter((x) => x.action === 'Support hold put right after a restore').length, 2);
  assert.strictEqual(log.filter((x) => x.action === 'Repair: support holds after a restore, checked again').length, 1);
});

test('run again, it finds nothing to change (and asking is refused)', async () => {
  const again = await SU.call('adminHoldChainRepair', { sid: SID, dryRun: true });
  assert.deepStrictEqual(again.fix, []);
  assert.match(await errOf(SU.call('adminHoldChainRepair', { sid: SID, reason: 'Once more' })), /Nothing to change/);
});
