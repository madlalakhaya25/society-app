// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.37.0: restore a payment undone by mistake as a copy ("same money"). One made-up slip for R150 became two R75 payments; the
// second was undone as a copy of the first. A super admin asks, a different full admin approves. With the small in-memory store
// (memdb.mjs). All names, numbers and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminRestorePayment } from '../../supabase/functions/api/lib/adminrestore.js';
import * as restore from '../../supabase/functions/api/lib/restore.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { bankLineNos } from '../../supabase/functions/api/lib/banked.js';
import { Timestamp } from '../../supabase/functions/api/lib/store.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', B = 'b@test.local', C = 'c@test.local';
const t = (s) => new Date(s);
const T0 = t('2026-12-06T07:12:00Z'); // when the second payment reached the app
const DUE2 = t('2026-12-13T08:00:00Z'); // L-0002 due (5 days after it opened)

/**
 * A made-up society: a super admin (the owner), two other full admins and one member. P-0101 (A) and P-0102 (B) are R75 each from one
 * R150 slip; A went to credit, which paid L-0001 (now closed); B was undone as a copy of A. L-0002 opened later and the member is on
 * hold for it from its due time, although B's money was there from the start.
 */
function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: false, openedAt: t('2026-12-07T08:00:00Z'), due: t('2026-12-12T08:00:00Z'), person: 'First Pretend' },
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, openedAt: t('2026-12-08T08:00:00Z'), due: DUE2, person: 'Second Pretend' },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-11-01'), regFee: { status: 'paid' },
      credit: 0, calls: { 'L-0001': 'credit' }, onHold: { since: DUE2, callId: 'L-0002', fromDue: true },
      creditLog: [{ amount: 75, reason: 'Paid 1 contribution in advance (P-0101)', ref: 'P-0101', at: t('2026-12-06T09:00:00Z') },
        { amount: -75, reason: 'Used for L-0001', by: 'The app', at: t('2026-12-07T08:00:00Z') },
        { amount: 75, reason: 'Paid 1 contribution in advance (P-0102)', ref: 'P-0102', at: t('2026-12-06T09:05:00Z') },
        { amount: -75, reason: 'Undone: P-0102 (same slip as P-0101)', ref: 'P-0102', at: t('2026-12-06T10:00:00Z') }] },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0042', amount: 75, items: ['ADV1'], paidOn: '2026-12-06', method: 'EFT', status: 'confirmed', decidedBy: 'Admin C',
      receivedAt: t('2026-12-06T07:10:00Z'), applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } },
    [`${S}/payments/P-0102`]: { no: 'P-0102', bp: 'BP-0042', amount: 75, items: ['ADV1'], paidOn: '2026-12-06', method: 'EFT', status: 'undone', decidedBy: 'Admin C',
      receivedAt: T0, applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } },
      undonePair: 'P-0101', undoneBy: 'Admin B', undoneAt: t('2026-12-06T10:00:00Z'), undoneReason: 'same slip as P-0101', undoOwes: [] },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 75, cents: true, ref: 'P-0101', day: '2026-12-06' },
    [`${S}/ledger/pay-P-0102`]: { id: 'pay-P-0102', dir: 'in', kind: 'payment', amount: 75, cents: true, ref: 'P-0102', day: '2026-12-06' },
    [`${S}/ledger/pay-P-0102-undo`]: { id: 'pay-P-0102-undo', dir: 'in', kind: 'payment', amount: -75, cents: true, ref: 'P-0102', day: '2026-12-06' },
    [`${S}/doubleChecks/P-0101+P-0102`]: { key: 'P-0101+P-0102', pair: ['P-0101', 'P-0102'], bp: 'BP-0042', decision: 'undone', undone: 'P-0102', reason: 'same slip as P-0101', by: 'Admin B' },
    // The bank line: one R150 deposit, recorded as P-0101 (2.30.0: one bank line, one payment).
    [`${S}/deposits/line1`]: { id: 'line1', date: '2026-12-06', desc: 'MADE UP BANK LINE', amount: 150, status: 'assigned', bp: 'BP-0042', payNo: 'P-0101' },
  };
}

let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const ms = rules.whenMs;
const pay = (no) => docs[`${S}/payments/${no}`];
const member = () => docs[`${S}/members/BP-0042`];

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => {} };
  docs = world();
  env.db = memDb(docs);
});

test('only a super admin asks; Claude and other full admins cannot', async () => {
  await assert.rejects(adminRestorePayment(as(B, { no: 'P-0102', reason: 'Slip shows R150', dryRun: true })), /Only a super admin/);
  await assert.rejects(adminRestorePayment({ auth: { token: { robot: true, email: 'robot@test.local' } }, data: { sid: SID, no: 'P-0102', reason: 'x', dryRun: true } }), { code: 'permission-denied' });
});

test('the dry run shows what it pays, the credit, the holds and the proof, and saves nothing', async () => {
  const before = JSON.stringify(docs);
  const { dry } = await adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true }));
  assert.deepStrictEqual([dry.no, dry.pair, dry.amount, dry.paid, dry.credit, dry.creditNow], ['P-0102', 'P-0101', 75, ['L-0002'], 0, 0]);
  assert.strictEqual(ms(dry.receivedAt), T0.getTime(), 'the time it reached the app is kept');
  assert.deepStrictEqual(dry.holds.map((h) => [h.callId, h.current, h.how]), [['L-0002', true, 'void']]);
  assert.deepStrictEqual([dry.proof.how, dry.proof.total], ['bank', 150]);
  assert.match(dry.proof.words, /bank line of P-0101 shows R150 \(2026-12-06\); P-0102 is tied to it/);
  assert.strictEqual(JSON.stringify(docs), before, 'nothing saved');
});

test('stored times (store.js Timestamp, as the real store gives them) are read as times: the hold is still void', () => {
  // memdb copies documents with structuredClone, which turns a Timestamp into a plain object, so this is checked on the rules.
  // (2.37.0 found in CI: the dry run had copied the member with structuredClone and every hold looked as if it began at no time.)
  const ts = (d) => Timestamp.fromDate(d);
  const m = { ...member(), onHold: { since: ts(DUE2), callId: 'L-0002', fromDue: true }, joinedAt: ts(t('2026-11-01')) };
  const calls = [{ id: 'L-0002', amount: 75, open: true, openedAt: ts(t('2026-12-08T08:00:00Z')), due: ts(DUE2) }];
  const plan = restore.restorePlan(m, { ...pay('P-0102'), receivedAt: ts(T0) }, { calls, society: { levy: 75, regFee: 65 }, at: new Date() });
  assert.deepStrictEqual(plan.holds.map((h) => [h.callId, h.current, h.how]), [['L-0002', true, 'void']]);
  assert.deepStrictEqual(structuredClone(ts(DUE2)).toMillis, undefined, 'why the dry run must not copy the member with structuredClone');
});

test('asked by the super admin, approved by a different full admin: confirmed again with its own time and date, money applied now, hold void, a new ledger entry, the bank line tied', async () => {
  const asked = await adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'One R150 slip, both are real' }));
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.match(asked.note, /approves it in Approvals/);
  const fix = docs[`${S}/fixes/${asked.no}`];
  assert.deepStrictEqual([fix.kind, fix.bp], ['restorePayment', 'BP-0042']);
  assert.match(fix.summary, /^P-0102 BP-0042 R75, undone as a copy of P-0101: confirmed again from 6 Dec 09:12 · pays L-0002 · holds: current hold L-0002: void \(paid in time\) · proof: the bank line/);
  assert.strictEqual(pay('P-0102').status, 'undone', 'nothing changes until it is approved');
  await assert.rejects(adminFixDecide(as(OWNER, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'Again' })), /already waiting/);

  const r = (await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }))).result;
  assert.deepStrictEqual([r.restored, r.paid, r.credit], [true, ['L-0002'], 0]);
  const p = pay('P-0102');
  assert.deepStrictEqual([p.status, p.round, p.paidOn, ms(p.receivedAt), p.undonePair, p.items], ['confirmed', 2, '2026-12-06', T0.getTime(), null, ['L-0002']]);
  assert.deepStrictEqual([p.restored.by, p.restored.approvedBy, p.restored.pair, p.restored.proof, p.restored.line], ['Owner Person', 'Admin C', 'P-0101', 'bank', 'line1']);
  assert.strictEqual(p.decidedBy, 'Owner Person, approved by Admin C');
  assert.deepStrictEqual(p.earlier.map((e) => [e.round, e.undonePair, e.undoneBy]), [[1, 'P-0101', 'Admin B']], 'the mistaken undo is kept with the payment');
  // The member: L-0002 paid by this money, the hold void (paid in time): it never stops a death.
  const m = member();
  assert.deepStrictEqual([m.calls['L-0002'], m.onHold, m.credit], ['paid', undefined, 0]);
  const h = m.holds[m.holds.length - 1];
  assert.deepStrictEqual([h.callId, h.endedBy, h.void, h.ref, ms(h.since), ms(h.until)], ['L-0002', 'paid-in-time', true, 'P-0102', DUE2.getTime(), DUE2.getTime()]);
  assert.deepStrictEqual(rules.holdStops(m, '2026-12-14'), [], 'a death on 14 Dec is no longer stopped');
  // The ledger: a new entry (round 2), the first one and the undo unchanged; the ledger agrees with the payments.
  const e = docs[`${S}/ledger/pay-P-0102-r2`];
  assert.deepStrictEqual([e.amount, e.dir, e.ref, e.day], [75, 'in', 'P-0102', rules.saDay(Date.now())]);
  assert.match(e.note, /Restored: undone by mistake as a copy of P-0101 \(paid 2026-12-06\)/);
  assert.deepStrictEqual([docs[`${S}/ledger/pay-P-0102`].amount, docs[`${S}/ledger/pay-P-0102-undo`].amount], [75, -75]);
  const entries = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/ledger/`)).map(([, v]) => v);
  const payments = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/payments/`)).map(([, v]) => v);
  assert.deepStrictEqual(ledger.ledgerCheck(entries, payments, []), { ok: true, missing: [], wrong: [], extra: [] });
  // The bank line: tied to both, so the money check and the bank figures see P-0102 as banked.
  assert.deepStrictEqual(docs[`${S}/deposits/line1`].alsoPays, ['P-0102']);
  assert.ok(bankLineNos([docs[`${S}/deposits/line1`]], []).has('P-0102'));
  // The pair on the Doubles page: both are real now, with what it said before.
  const d = docs[`${S}/doubleChecks/P-0101+P-0102`];
  assert.deepStrictEqual([d.decision, d.was.decision, d.was.undone], ['both-real', 'undone', 'P-0102']);
  // The log: one line for the restore and one for the hold.
  const logs = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/log/`)).map(([, v]) => v);
  assert.ok(logs.some((l) => l.action === 'Restored a payment undone by mistake' && /P-0102 BP-0042 R75 \(undone as a copy of P-0101\)/.test(l.details)));
  assert.ok(logs.some((l) => l.action === 'Support hold put right after a restore' && /L-0002 \(current hold\).*void, paid in time/.test(l.details)));
});

test('never restored twice: refused once restored, also if it is undone again later', async () => {
  const asked = await adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'One R150 slip, both are real' }));
  await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }));
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'Again', dryRun: true })), /already restored once/);
  docs[`${S}/payments/P-0102`] = { ...pay('P-0102'), status: 'undone', undonePair: 'P-0101' };
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'Again', dryRun: true })), /already restored once/);
});

test('refused: undone for another reason, still confirmed, the pair not confirmed, another member\'s pair, the super admin\'s own membership', async () => {
  const p = pay('P-0102');
  docs[`${S}/payments/P-0102`] = { ...p, undonePair: undefined };
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true })), /undone for another reason \("same slip as P-0101"\), not as the same money/);
  docs[`${S}/payments/P-0102`] = { ...p, status: 'confirmed' };
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true })), /Only an undone payment can be restored. P-0102 is confirmed/);
  docs[`${S}/payments/P-0102`] = p;
  docs[`${S}/payments/P-0101`] = { ...pay('P-0101'), status: 'undone' };
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true })), /P-0101, the payment P-0102 was paired with, is undone/);
  docs[`${S}/payments/P-0101`] = { ...pay('P-0101'), status: 'confirmed', bp: 'BP-0043' };
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true })), /different members/);
  docs[`${S}/payments/P-0101`] = { ...pay('P-0101'), bp: 'BP-0042' };
  docs[`${S}/admins/${OWNER}`].bp = 'BP-0042';
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'One R150 slip' })), /your own membership/);
});

test('the bank line cap (2.30.0): a R75 line of the pair cannot back the restored R75 too', async () => {
  docs[`${S}/deposits/line1`].amount = 75;
  const { dry } = await adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true }));
  assert.match(dry.proof.error, /The bank line of P-0101 \(R75 on 2026-12-06\) cannot also hold P-0102: with it, it would back R150/);
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'Slip shows R150', slipShowsAll: true })), /cannot also hold P-0102/);
  // A statement line saved in the money check with both and another payment: R225 on a R150 line.
  delete docs[`${S}/deposits/line1`];
  docs[`${S}/payments/P-0109`] = { no: 'P-0109', bp: 'BP-0050', amount: 75, status: 'confirmed' };
  docs[`${S}/statementLines/Laaaa000000000000`] = { key: 'Laaaa000000000000', d: '2026-12-06', amount: 150, payNos: ['P-0101', 'P-0109'] };
  assert.match((await adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true }))).dry.proof.error, /would back R225/);
  // The same line without the other payment holds both: P-0102 is added to it when the restore is made.
  docs[`${S}/statementLines/Laaaa000000000000`].payNos = ['P-0101'];
  const asked = await adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'One R150 slip' }));
  await adminFixDecide(as(B, { no: asked.no, decision: 'confirmed' }));
  assert.deepStrictEqual(docs[`${S}/statementLines/Laaaa000000000000`].payNos, ['P-0101', 'P-0102']);
});

test('no bank line: the slip read as R150 is the proof; otherwise the asker ticks and names the amount', async () => {
  delete docs[`${S}/deposits/line1`];
  let { dry } = await adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true }));
  assert.deepStrictEqual([dry.proof.needsTick, dry.proof.total], [true, 150]);
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'Both are real' })), /tick "The slip shows the full amount"/);
  await assert.rejects(adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'Both are real', slipShowsAll: true })), /say so in the reason/);
  const ok = await adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'Slip shows R150 for both', slipShowsAll: true }));
  assert.strictEqual(ok.dry.proof.how, 'asker');
  assert.strictEqual(docs[`${S}/fixes/${ok.no}`].data.slipShowsAll, true);
  const r = (await adminFixDecide(as(B, { no: ok.no, decision: 'confirmed' }))).result;
  assert.strictEqual(r.proof, 'asker');
  // The slip read on the phone shows R150: that is the proof, no tick needed.
  docs = world(); env.db = memDb(docs);
  delete docs[`${S}/deposits/line1`];
  docs[`${S}/payments/P-0101`].proofRead = { amounts: [150], dates: ['2026-12-06'] };
  ({ dry } = await adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true })));
  assert.strictEqual(dry.proof.how, 'slip');
});

test('past holds: a hold that began after the money reached the app is void; each rand counts once; the open request is cleared', async () => {
  // She paid L-0002 later with P-0103 (it reached the app 15 Dec); that hold is in her history. Then a second hold, L-0003.
  const m = member();
  delete m.onHold;
  m.calls = { ...m.calls, 'L-0002': 'paid', 'L-0003': 'paid' };
  m.holds = [{ callId: 'L-0002', since: DUE2, until: t('2026-12-15T10:00:00Z'), endedBy: 'payment', ref: 'P-0103' },
    { callId: 'L-0003', since: t('2026-12-17T08:00:00Z'), until: t('2026-12-18T10:00:00Z'), endedBy: 'payment', ref: 'P-0104' }];
  docs[`${S}/calls/L-0003`] = { id: 'L-0003', amount: 75, open: true, openedAt: t('2026-12-12T08:00:00Z'), due: t('2026-12-17T08:00:00Z'), person: 'Third Pretend' };
  docs[`${S}/requests/C-0009`] = { no: 'C-0009', bp: 'BP-0042', status: 'pending', dateOfDeath: '2026-12-14', holdClash: { lines: ['SUPPORT WAS ON HOLD …'] } };
  assert.strictEqual(rules.holdStops(m, '2026-12-14').length, 1, 'a death on 14 Dec is stopped before');
  const { dry } = await adminRestorePayment(as(OWNER, { no: 'P-0102', dryRun: true }));
  assert.deepStrictEqual([dry.paid, dry.credit], [[], 75], 'nothing owed now: the money is paid ahead');
  assert.deepStrictEqual(dry.holds.map((h) => [h.callId, h.how]), [['L-0002', 'void']], 'R75 covers one R75 hold, the oldest');
  const asked = await adminRestorePayment(as(OWNER, { no: 'P-0102', reason: 'One R150 slip' }));
  const r = (await adminFixDecide(as(B, { no: asked.no, decision: 'confirmed' }))).result;
  assert.strictEqual(r.requests, 1);
  const after = member();
  assert.deepStrictEqual([after.credit, after.holds[0].void, after.holds[0].endedBy, after.holds[0].ref, after.holds[0].restored.was.ref], [75, true, 'paid-in-time', 'P-0102', 'P-0103']);
  assert.deepStrictEqual([after.holds[1].void, after.holds[1].ref], [undefined, 'P-0104'], 'the later hold stays as it was');
  assert.deepStrictEqual(rules.holdStops(after, '2026-12-14'), []);
  assert.strictEqual(rules.holdStops(after, '2026-12-18').length, 1);
  assert.strictEqual(docs[`${S}/requests/C-0009`].holdClash, null);
  const credit = after.creditLog[after.creditLog.length - 1];
  assert.deepStrictEqual([credit.amount, credit.ref, credit.reason], [75, 'P-0102', 'Paid R75 in advance (restored P-0102)']);
});

test('holds, the rules: paid in time against the due time, a hold that began before the money ends at it, an older hold first', () => {
  const calls = [{ id: 'L-0002', amount: 75, due: DUE2, openedAt: t('2026-12-08T08:00:00Z') }, { id: 'L-0003', amount: 75, due: t('2026-12-17T08:00:00Z') }];
  const b = { no: 'P-0102', amount: 75, receivedAt: T0 };
  // A hold from before 2.30.0 (put on at the check, after the due time): void only when the money came before the due time.
  let c = restore.holdsCovered({ holds: [{ callId: 'L-0002', since: t('2026-12-14T10:00:00Z'), until: t('2026-12-15T10:00:00Z') }] }, b, calls, 75);
  assert.deepStrictEqual(c.past.map((x) => x.void), [true]);
  c = restore.holdsCovered({ holds: [{ callId: 'L-0002', since: t('2026-12-14T10:00:00Z'), until: t('2026-12-15T10:00:00Z') }] }, { ...b, receivedAt: t('2026-12-14T09:00:00Z') }, calls, 75);
  assert.deepStrictEqual(c.past.map((x) => x.void), [false], 'after the due time: not void, it ends when the money came (never before it began)');
  const m = { holds: [{ callId: 'L-0002', since: t('2026-12-14T10:00:00Z'), until: t('2026-12-15T10:00:00Z'), endedBy: 'payment', ref: 'P-0103' }] };
  restore.rightPastHolds(m, { ...b, receivedAt: t('2026-12-14T09:00:00Z') }, restore.holdsCovered(m, { ...b, receivedAt: t('2026-12-14T09:00:00Z') }, calls, 75), new Date());
  assert.deepStrictEqual([m.holds[0].endedBy, m.holds[0].void, ms(m.holds[0].until)], ['payment', undefined, t('2026-12-14T10:00:00Z').getTime()]);
  // A hold that began before the money reached the app is not void: the current one, paid now, ends when the money reached the app.
  const cur = { onHold: { since: t('2026-12-05T08:00:00Z'), callId: 'L-0002', fromDue: true } };
  assert.deepStrictEqual(restore.holdsCovered(cur, b, calls, 75), { past: [], current: null, pot: 75 });
  assert.deepStrictEqual(restore.currentEnd(cur, b, { past: [], current: null }, new Date()), { why: 'payment', at: T0, ref: 'P-0102' });
  // R75 counted for an older hold: a current hold after it is not void, and if paid now it ends now.
  const two = { holds: [{ callId: 'L-0002', since: DUE2, until: t('2026-12-15T10:00:00Z') }], onHold: { since: t('2026-12-17T08:00:00Z'), callId: 'L-0003', fromDue: true } };
  c = restore.holdsCovered(two, b, calls, 75);
  assert.deepStrictEqual([c.past.length, c.current, c.pot], [1, null, 0]);
  const now = new Date();
  assert.strictEqual(restore.currentEnd(two, b, c, now).at, now);
  // R150 covers both.
  c = restore.holdsCovered(two, { ...b, amount: 150 }, calls, 75);
  assert.deepStrictEqual([c.past.length, c.current], [1, { void: true }]);
});

test('the proof rules and the amount named in the reason', () => {
  const a = { no: 'P-0101', amount: 75, status: 'confirmed' }, b = { no: 'P-0102', amount: 75 };
  assert.ok(restore.amountIn('Slip shows R150', 150) && restore.amountIn('slip: 150.00', 150) && !restore.amountIn('Slip shows R75', 150));
  assert.deepStrictEqual(restore.restoreProof(a, b, [], {}, {}).needsTick, true);
  const own = [{ kind: 'line', id: 'L1', amount: 75, nos: ['P-0102'], day: '' }];
  assert.strictEqual(restore.restoreProof(a, b, own, { 'P-0101': a }).how, 'bank', 'a line of its own that holds it');
  assert.strictEqual(restore.restoreProof(a, b, [{ kind: 'line', id: 'L1', amount: 0, nos: ['P-0101'], day: '' }], { 'P-0101': a }).needsTick, true, 'a line with no amount is no proof');
  assert.strictEqual(restore.slipAmounts({ robotRead: { amount: 150, confidence: 'low' } }).length, 0, "Claude's low read does not count");
  // An undone payment on the line does not take room on it.
  const t2 = [{ kind: 'line', id: 'L1', amount: 150, nos: ['P-0101', 'P-0108'], day: '' }];
  assert.strictEqual(restore.restoreProof(a, b, t2, { 'P-0101': a, 'P-0108': { amount: 75, status: 'undone' } }).how, 'bank');
});
