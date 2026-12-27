// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.38.0: the one-time repair "Credit used for a contribution, missing from the history" (usedline.js, adminusedline.js). Credit paid
// a contribution, the credit went down, but no "Used for L-…" line was written. A super admin checks and asks, a different full
// admin approves, and one line is added for each member who meets every rule. With the small in-memory store (memdb.mjs). All
// names, numbers and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminFixDecide, TWO_ADMIN_FIXES, fixKinds } from '../../supabase/functions/api/lib/fixes.js';
import { adminUsedLineRepair } from '../../supabase/functions/api/lib/adminusedline.js';
import * as used from '../../supabase/functions/api/lib/usedline.js';
import * as credits from '../../supabase/functions/api/lib/credits.js';
import { moneyChecks } from '../../supabase/functions/api/lib/nightcheck.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { memDb } from './memdb.mjs';
import { canon } from '../../supabase/functions/api/lib/same.js'; // the database does not keep the order of an object's keys

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', B = 'b@test.local', C = 'c@test.local';
const t = (s) => new Date(s);
const OPENED = t('2026-11-25T08:00:00Z'); // when made-up L-0001 opened
const CREDIT_AT = t('2026-11-27T10:00:00Z'); // when credit ended a made-up hold for L-0001
const ahead = (amount, no, at = t('2026-11-20T09:00:00Z')) => ({ amount, reason: `Paid R${amount} in advance (${no})`, ref: no, by: 'Admin C', at });
const usedFor = (id, at = OPENED) => ({ amount: -75, reason: `Used for ${id}`, by: 'The app', at });
const member = (bp, extra) => ({ bp, name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 0, calls: {}, creditLog: [], ...extra });

/**
 * A made-up society. Fixed: BP-0001 (its paid-ahead line is a credit document only, from 2.30.0) and BP-0002 (credit ended its
 * hold, so that time is known). Not fixed: BP-0003 (L-0001 marked paid by a payment; the gap has another cause), BP-0004 (the gap is
 * not the R75), BP-0005 (its "Used for" line is there; something else made the gap), BP-0007 (part-paid first), BP-0008 (two
 * lines missing), BP-0009 (no such contribution), BP-0010 (the super admin's own membership). BP-0006 adds up: not listed.
 */
function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, bp: 'BP-0010', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: false, openedAt: OPENED, person: 'First Pretend' },
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, openedAt: t('2026-12-10T08:00:00Z'), person: 'Second Pretend' },
    [`${S}/members/BP-0001`]: member('BP-0001', { credit: 75, calls: { 'L-0001': 'credit' }, creditKept: true }),
    [`${S}/credits/BP-0001-1`]: { id: 'BP-0001-1', bp: 'BP-0001', ...ahead(150, 'P-0001') },
    [`${S}/members/BP-0002`]: member('BP-0002', { calls: { 'L-0001': 'credit' }, creditLog: [ahead(75, 'P-0002', t('2026-11-26T09:00:00Z'))],
      holds: [{ callId: 'L-0001', since: t('2026-11-26T08:00:00Z'), until: CREDIT_AT, endedBy: 'credit', ref: '' }] }),
    [`${S}/members/BP-0003`]: member('BP-0003', { calls: { 'L-0001': 'paid' }, creditLog: [{ amount: 75, reason: 'Correction: paid twice', by: 'Admin B', at: t('2026-11-28T09:00:00Z') }] }),
    [`${S}/payments/P-0003`]: { no: 'P-0003', bp: 'BP-0003', amount: 75, items: ['L-0001'], status: 'confirmed', paidOn: '2026-11-26', applied: { paid: ['L-0001'], credit: 0 } },
    [`${S}/members/BP-0004`]: member('BP-0004', { calls: { 'L-0001': 'credit' }, creditLog: [ahead(150, 'P-0004')] }),
    [`${S}/members/BP-0005`]: member('BP-0005', { calls: { 'L-0001': 'credit' }, creditLog: [ahead(150, 'P-0005'), usedFor('L-0001')] }),
    [`${S}/members/BP-0006`]: member('BP-0006', { calls: { 'L-0001': 'credit' }, creditLog: [ahead(75, 'P-0006'), usedFor('L-0001')] }),
    [`${S}/members/BP-0007`]: member('BP-0007', { calls: { 'L-0001': 'credit' }, partBeforeCredit: { 'L-0001': 25 }, creditLog: [ahead(50, 'P-0007')] }),
    [`${S}/members/BP-0008`]: member('BP-0008', { calls: { 'L-0001': 'credit', 'L-0002': 'credit' }, creditLog: [ahead(150, 'P-0008')] }),
    [`${S}/members/BP-0009`]: member('BP-0009', { calls: { 'L-0009': 'credit' }, creditLog: [ahead(75, 'P-0009')] }),
    [`${S}/members/BP-0010`]: member('BP-0010', { calls: { 'L-0001': 'credit' }, creditLog: [ahead(75, 'P-0010')] }),
    [`${S}/ledger/pay-P-0003`]: { id: 'pay-P-0003', dir: 'in', kind: 'payment', amount: 75, ref: 'P-0003', day: '2026-11-26' },
  };
}

let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const m = (bp) => docs[`${S}/members/${bp}`];
const lines = (bp) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/credits/`) && d.bp === bp).map(([, d]) => d);
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);
const not = (r) => r.refuse.map((x) => `${x.bp}${x.id ? ' ' + x.id : ''}`);

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => {} };
  docs = world();
  env.db = memDb(docs);
});

test('the rules: fixed only when marked credit, no "Used for" line, the gap is exactly the amount and the contribution exists', () => {
  const calls = { 'L-0001': { id: 'L-0001', amount: 75, openedAt: OPENED } };
  const p = (x) => used.memberPlan(x, calls, 75);
  // Fixed: dated when the contribution opened (the credit's own time is not known).
  assert.deepStrictEqual(p(member('BP-0101', { credit: 25, calls: { 'L-0001': 'credit' }, creditLog: [ahead(100, 'P-0101')] })).fix,
    [{ bp: 'BP-0101', id: 'L-0001', amount: 75, at: OPENED.getTime(), dated: 'opened' }]);
  // Fixed, dated when credit ended the hold for it.
  assert.deepStrictEqual(p(m('BP-0002')).fix.map((f) => [f.at, f.dated]), [[CREDIT_AT.getTime(), 'credit']]);
  // The society's levy when the contribution has no amount of its own.
  assert.strictEqual(used.memberPlan(member('BP-0102', { calls: { 'L-0001': 'credit' }, creditLog: [ahead(75, 'P-0102')] }), { 'L-0001': { id: 'L-0001', openedAt: OPENED } }, 75).fix[0].amount, 75);
  // Refused: marked paid (not from credit); the gap is not the amount; the line is there; part-paid first; two missing; no contribution.
  const why = (x) => { const r = p(x); assert.deepStrictEqual(r.fix, []); return r.refuse.map((y) => y.why).join(' | '); };
  assert.match(why(m('BP-0003')), /credit R0, its credit history adds up to R75, but every contribution paid from credit has its "Used for" line/);
  assert.match(why(m('BP-0004')), /R150 apart, not the R75 of L-0001: check by hand/);
  assert.match(why(m('BP-0005')), /every contribution paid from credit has its "Used for" line/);
  assert.match(why(m('BP-0007')), /R50 apart, not the R75 of L-0001 \(R25 was part-paid before credit paid the rest\)/);
  assert.match(why(member('BP-0103', { calls: { 'L-0009': 'credit' }, creditLog: [ahead(75, 'P-0103')] })), /there is no contribution L-0009/);
  // Two lines missing: neither is guessed.
  const two = used.memberPlan(m('BP-0008'), { ...calls, 'L-0002': { id: 'L-0002', amount: 75, openedAt: OPENED } }, 75);
  assert.deepStrictEqual([two.fix, two.refuse.map((y) => y.id)], [[], ['L-0001', 'L-0002']]);
  // Net of "owed again": credit used, given back when it was owed again, then marked from credit once more without a line.
  const again = member('BP-0104', { credit: 75, calls: { 'L-0001': 'credit' }, creditLog: [ahead(150, 'P-0104'), usedFor('L-0001'), { amount: 75, reason: 'L-0001 owed again: it was paid from P-0104, now undone', ref: 'P-0104', at: t('2026-11-30') }] });
  assert.deepStrictEqual(p(again).fix.map((f) => f.id), ['L-0001'], 'the line was given back, so it is missing again');
  // Adds up and nothing missing: not listed at all.
  assert.deepStrictEqual(p(m('BP-0006')), { fix: [], refuse: [] });
});

test('only a super admin checks or asks; Claude cannot', async () => {
  await assert.rejects(adminUsedLineRepair(as(B, { dryRun: true })), /Only a super admin/);
  await assert.rejects(adminUsedLineRepair({ auth: { token: { robot: true, email: 'robot@test.local' } }, data: { sid: SID, dryRun: true } }), { code: 'permission-denied' });
});

test('the check lists who is fixed (member, contribution, amount, date) and who is not and why, and saves nothing', async () => {
  const before = JSON.stringify(docs);
  const r = await adminUsedLineRepair(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual(r.fix.map((f) => [f.bp, f.id, f.amount, f.dated]), [['BP-0001', 'L-0001', 75, 'opened'], ['BP-0002', 'L-0001', 75, 'credit']]);
  assert.deepStrictEqual(r.fix.map((f) => f.at.getTime()), [OPENED.getTime(), CREDIT_AT.getTime()]);
  assert.deepStrictEqual(not(r), ['BP-0003', 'BP-0004 L-0001', 'BP-0005', 'BP-0007 L-0001', 'BP-0008 L-0001', 'BP-0008 L-0002', 'BP-0009 L-0009', 'BP-0010 L-0001']);
  assert.match(r.refuse.find((x) => x.bp === 'BP-0010').why, /your own membership/);
  assert.strictEqual(r.summary, '2 "Used for" lines to add, credit not changed · L-0001 (R75 each): BP-0001, BP-0002 · 7 not fixed, check by hand: BP-0003, BP-0004, BP-0005, BP-0007, BP-0008, BP-0009, BP-0010');
  assert.strictEqual(r.waiting, '');
  assert.strictEqual(JSON.stringify(docs), before, 'nothing saved');
});

test('asked with a reason, approved by a different full admin: one line each, credit, contributions, payments and ledger unchanged', async () => {
  await assert.rejects(adminUsedLineRepair(as(OWNER, { reason: '' })), /Say why/);
  const asked = await adminUsedLineRepair(as(OWNER, { reason: 'Nightly check: L-0001 paid from credit, no line' }));
  assert.ok(asked.waiting);
  const fix = docs[`${S}/fixes/${asked.no}`];
  assert.deepStrictEqual([fix.kind, fix.label, fix.bps, fix.data.items], ['usedLine', used.LABEL, ['BP-0001', 'BP-0002'],
    [{ bp: 'BP-0001', id: 'L-0001', amount: 75 }, { bp: 'BP-0002', id: 'L-0001', amount: 75 }]]);
  assert.deepStrictEqual(lines('BP-0002'), [], 'nothing changes until it is approved');
  await assert.rejects(adminUsedLineRepair(as(OWNER, { reason: 'Again' })), /already waiting/);
  assert.strictEqual((await adminUsedLineRepair(as(OWNER, { dryRun: true }))).waiting, asked.no);
  await assert.rejects(adminFixDecide(as(OWNER, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const keep = ['payments/P-0003', 'ledger/pay-P-0003'].map((p) => JSON.stringify(docs[`${S}/${p}`]));
  const before = Object.fromEntries(['BP-0001', 'BP-0002'].map((bp) => [bp, { credit: m(bp).credit, calls: { ...m(bp).calls }, holds: canon(m(bp).holds || []) }]));
  const r = (await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }))).result;
  assert.deepStrictEqual([r.added.map((x) => [x.bp, x.id, x.amount, x.dated]), r.skipped, r.notFixed], [[['BP-0001', 'L-0001', 75, 'opened'], ['BP-0002', 'L-0001', 75, 'credit']], [], 7]);
  for (const bp of ['BP-0001', 'BP-0002']) {
    assert.deepStrictEqual({ credit: m(bp).credit, calls: m(bp).calls, holds: canon(m(bp).holds || []) }, before[bp], `${bp}: only the history changes`);
    const l = lines(bp).filter((d) => d.reason === 'Used for L-0001');
    assert.strictEqual(l.length, 1, `${bp}: one line`);
    assert.deepStrictEqual([l[0].amount, l[0].by, l[0].repair, l[0].repairedBy, l[0].approvedBy, l[0].callId, 'balance' in l[0]], [-75, 'The app', used.REPAIR, 'Owner Person', 'Admin C', 'L-0001', false]);
  }
  assert.strictEqual(lines('BP-0001').find((d) => d.reason === 'Used for L-0001').approx, true, 'dated when the contribution opened: marked approx');
  assert.strictEqual(rules.whenMs(lines('BP-0002').find((d) => d.reason === 'Used for L-0001').at), CREDIT_AT.getTime());
  // In the member's last 20 too, in its place by time (BP-0002: after the paid-ahead line of the day before).
  assert.deepStrictEqual(m('BP-0002').creditLog.map((e) => e.reason), ['Paid R75 in advance (P-0002)', 'Used for L-0001']);
  assert.deepStrictEqual(['payments/P-0003', 'ledger/pay-P-0003'].map((p) => JSON.stringify(docs[`${S}/${p}`])), keep, 'payments and the ledger are not touched');
  for (const bp of ['BP-0003', 'BP-0004', 'BP-0005', 'BP-0007', 'BP-0008', 'BP-0009', 'BP-0010']) assert.deepStrictEqual(lines(bp), [], `${bp} not touched`);
  // One log line per member and one summary line.
  const l = logs();
  assert.deepStrictEqual(l.filter((x) => x.action === 'Credit history line added').map((x) => x.details.slice(0, 7)).sort(), ['BP-0001', 'BP-0002']);
  const sum = l.filter((x) => x.action === 'Repair: credit used for a contribution, missing from the history');
  assert.strictEqual(sum.length, 1);
  assert.match(sum[0].details, /^2 "Used for" lines added \(BP-0001 L-0001, BP-0002 L-0001\); not fixed, check by hand: BP-0003, .*BP-0010\. Nobody's credit changed/);
  assert.match(l.find((x) => x.action === 'Credit history line added').admin, /Owner Person, approved by Admin C/);
});

test('run again, it finds nothing to fix (and asking is refused)', async () => {
  const asked = await adminUsedLineRepair(as(OWNER, { reason: 'Nightly check' }));
  await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }));
  const again = await adminUsedLineRepair(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual(again.fix, []);
  assert.ok(!not(again).includes('BP-0001') && !not(again).includes('BP-0002 L-0001'));
  await assert.rejects(adminUsedLineRepair(as(OWNER, { reason: 'Once more' })), /Nothing to fix/);
});

test('when the records changed after it was asked, approving changes nothing and says who', async () => {
  const asked = await adminUsedLineRepair(as(OWNER, { reason: 'Nightly check' }));
  // Meanwhile an admin put BP-0002's credit right another way: its history now adds up.
  docs[`${S}/members/BP-0002`].creditLog.push(usedFor('L-0001', CREDIT_AT));
  await assert.rejects(adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' })), /BP-0002 L-0001 no longer meets every rule.*Nothing was changed/);
  assert.deepStrictEqual([lines('BP-0001'), lines('BP-0002')].map((x) => x.filter((d) => /^Used for/.test(d.reason)).length), [0, 0]);
  assert.strictEqual(docs[`${S}/fixes/${asked.no}`].status, 'to-check', 'it waits, with why, for the approver to turn it down');
});

test('the approver cannot approve a repair of their own membership', async () => {
  docs[`${S}/admins/${C}`].bp = 'BP-0002';
  const asked = await adminUsedLineRepair(as(OWNER, { reason: 'Nightly check' }));
  await assert.rejects(adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' })), /BP-0002 is your own membership/);
  assert.deepStrictEqual(lines('BP-0002'), []);
});

test('after the repair the money check finds nothing for those members: credit, calls and collected pass', async () => {
  // Only the two members with the missing line, one that adds up and the member paid by a payment (with its own gap taken away).
  for (const bp of ['BP-0004', 'BP-0005', 'BP-0007', 'BP-0008', 'BP-0009', 'BP-0010']) delete docs[`${S}/members/${bp}`];
  docs[`${S}/members/BP-0003`].creditLog = [];
  const check = () => {
    const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`)).map(([, d]) => d);
    const data = { society: docs[S], payments: pick('payments'), members: credits.withFullCredit(pick('members'), pick('credits')), ledger: pick('ledger'), requests: [],
      calls: pick('calls'), others: [], deposits: [], statementLines: [], statements: [] };
    return Object.fromEntries(moneyChecks(data).checks.filter((c) => ['credit', 'calls', 'collected'].includes(c.id)).map((c) => [c.id, c.items]));
  };
  const was = check();
  assert.deepStrictEqual([was.credit.length, was.calls.length, was.collected], [2, 2, ['L-0001: R300 counted for the family, R150 from confirmed payments and credit']]);
  const asked = await adminUsedLineRepair(as(OWNER, { reason: 'Nightly check' }));
  await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }));
  assert.deepStrictEqual(check(), { credit: [], calls: [], collected: [] });
});

test('the repair is a second-admin fix on both sites', () => {
  assert.ok(TWO_ADMIN_FIXES.includes('usedLine') && fixKinds().includes('usedLine'));
  assert.deepStrictEqual(used.repairLine({ bp: 'BP-0001', id: 'L-0001', amount: 75, at: OPENED.getTime(), dated: 'opened' }, { by: 'A', approvedBy: 'B', at: CREDIT_AT }),
    { amount: -75, reason: 'Used for L-0001', by: 'The app', at: OPENED, repair: used.REPAIR, repairedBy: 'A', approvedBy: 'B', repairedAt: CREDIT_AT, approx: true });
});

// 2.41.0: a contribution paid from credit with no "Used for" line, then put back to unpaid by an admin's correction that gave the
// credit back, and later paid by a payment. The credit is right; the history is the R75 too high. One line is added before the
// correction (just after the credit it came from); the credit does not change. A made-up member, BP-0106.
const PUT_BACK_AT = t('2026-12-01T09:23:48Z'), SOURCE_AT = t('2026-11-29T09:03:12Z');
const putBack = () => member('BP-0106', { credit: 105, calls: { 'L-0001': 'paid' }, creditLog: [
  { amount: 80, reason: 'Advance payments', by: 'Admin B', at: t('2026-11-28T08:00:00Z') },
  { amount: 75, reason: 'Paid 1 contribution in advance (P-0711)', ref: 'P-0711', at: SOURCE_AT },
  { amount: -80, reason: 'Correction: the R80 added as credit on 28 Nov is not on the bank statement', by: 'Admin B', at: t('2026-12-01T09:20:00Z') },
  { amount: 75, reason: 'Correction: L-0001 put back to unpaid; it had been paid from credit that came from P-0711', by: 'Admin B', at: PUT_BACK_AT },
  { amount: -45, reason: 'Correction: P-0711 proof shows R30, not the R75 recorded', by: 'Admin B', at: t('2026-12-01T09:30:00Z') },
  { amount: 75, reason: 'Paid 1 contribution in advance (P-0712)', ref: 'P-0712', at: t('2026-12-16T08:00:00Z') }] });

test('put back to unpaid by a correction, with no "Used for" line: one line, dated just after the credit came in; never guessed', () => {
  const calls = { 'L-0001': { id: 'L-0001', amount: 75, openedAt: OPENED }, 'L-0002': { id: 'L-0002', amount: 75, openedAt: t('2026-12-10T08:00:00Z') } };
  const x = putBack();
  assert.deepStrictEqual(used.putBackGaps(x.creditLog), [{ id: 'L-0001', amount: 75, at: PUT_BACK_AT.getTime(), from: 'P-0711' }]);
  assert.deepStrictEqual(used.memberPlan(x, calls, 75), { fix: [{ bp: 'BP-0106', id: 'L-0001', amount: 75, at: SOURCE_AT.getTime() + 1000, dated: 'source', putBack: true }], refuse: [] });
  // When credit ended a hold for it, that time; else when the contribution opened; else a minute before the correction.
  const held = { ...x, holds: [{ callId: 'L-0001', since: OPENED, until: CREDIT_AT, endedBy: 'credit' }] };
  assert.deepStrictEqual(used.memberPlan(held, calls, 75).fix.map((f) => f.dated), ['credit']);
  const noSource = { ...x, creditLog: x.creditLog.map((e) => (e.ref === 'P-0711' ? { ...e, ref: 'P-0799', reason: 'Paid 1 contribution in advance (P-0799)' } : e)) };
  assert.deepStrictEqual(used.memberPlan(noSource, calls, 75).fix.map((f) => [f.dated, f.at]), [['opened', OPENED.getTime()]]);
  assert.deepStrictEqual(used.memberPlan(noSource, { 'L-0001': { id: 'L-0001', amount: 75 } }, 75).fix.map((f) => [f.dated, f.at]), [['before', PUT_BACK_AT.getTime() - 60e3]]);
  // Its "Used for" line is there already: nothing to do (the history adds up).
  const fixed = { ...x, creditLog: [...x.creditLog, { amount: -75, reason: 'Used for L-0001', by: 'The app', at: new Date(SOURCE_AT.getTime() + 1000) }] };
  assert.deepStrictEqual(used.memberPlan(fixed, calls, 75), { fix: [], refuse: [] });
  // Not guessed: two contributions put back, or a gap that is not the amount put back.
  const two = { ...x, credit: 30, creditLog: [...x.creditLog, { amount: 75, reason: 'Correction: L-0002 put back to unpaid; it had been paid from credit that came from P-0712', at: t('2026-12-17T08:00:00Z') }] };
  assert.deepStrictEqual(used.memberPlan(two, calls, 75).refuse.map((r) => r.id), ['L-0001', 'L-0002']);
  assert.match(used.memberPlan({ ...x, credit: 85 }, calls, 75).refuse[0].why, /R95 apart, not the R75 put back for L-0001: check by hand/);
  // The line it adds: dated before the correction, marked as such.
  assert.deepStrictEqual((({ amount, reason, approx, putBack: pb }) => ({ amount, reason, approx, pb }))(used.repairLine(used.memberPlan(x, calls, 75).fix[0])), { amount: -75, reason: 'Used for L-0001', approx: true, pb: true });
});

test('put back, end to end: checked, approved by a different full admin; the credit and the money check agree, credit unchanged', async () => {
  for (const p of Object.keys(docs)) if (p.startsWith(`${S}/members/`) || p.startsWith(`${S}/payments/`) || p.startsWith(`${S}/ledger/`)) delete docs[p];
  docs[`${S}/members/BP-0106`] = putBack();
  const dry = await adminUsedLineRepair(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual(dry.fix.map((f) => [f.bp, f.id, f.dated, f.putBack]), [['BP-0106', 'L-0001', 'source', true]]);
  const asked = await adminUsedLineRepair(as(OWNER, { reason: 'Money check: BP-0106 history R75 too high' }));
  const r = (await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }))).result;
  assert.deepStrictEqual(r.added.map((x) => [x.bp, x.id]), [['BP-0106', 'L-0001']]);
  const mem = credits.withFullCredit([m('BP-0106')], Object.entries(docs).filter(([p]) => p.startsWith(`${S}/credits/`)).map(([, d]) => d))[0];
  assert.strictEqual(mem.credit, 105, 'the credit does not change');
  assert.strictEqual(mem.creditLog.reduce((s, e) => s + e.amount, 0), 105, 'the history adds up now');
  const data = { society: docs[S], payments: [], members: [mem], ledger: [], requests: [], calls: Object.entries(docs).filter(([p]) => p.startsWith(`${S}/calls/`)).map(([, d]) => d), others: [], deposits: [], statementLines: [], statements: [] };
  assert.deepStrictEqual(moneyChecks(data).checks.find((c) => c.id === 'credit').items, []);
  assert.match(logs().map((l) => l.details).join(' | '), /it had been put back to unpaid by a correction/);
});
