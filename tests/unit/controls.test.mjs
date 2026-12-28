// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: the nightly money check (each check broken on purpose with made-up records), the money
// seen in the bank for a payout, correction entries in the money ledger, and Claude's reasons for bank lines with no payment.
// Pure functions only, no store. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { moneyChecks, logLine, CHECKS, MAX_ITEMS } from '../../supabase/functions/api/lib/nightcheck.js';
import { bankedFor, creditUse, seenIn, bankLineNos, overBankedText, isCash } from '../../supabase/functions/api/lib/banked.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import { ROBOT_LINE_REASONS, robotLineReason } from '../../supabase/functions/api/lib/robotlines.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';

const NOW = Date.parse('2026-12-19T10:00:00Z');
const at = (day) => new Date(`${day}T08:00:00Z`);

/**
 * A made-up society whose records agree: BP-0101 paid the joining fee and L-0001 in one payment (P-0001); BP-0102 paid the fee
 * (P-0002) and R100 ahead (P-0003), and R75 of that credit paid L-0001. Every payment has a bank line; the statement agrees.
 */
function clean() {
  return {
    society: { levy: 75, regFee: 65 },
    members: [
      { bp: 'BP-0101', status: 'active', credit: 0, creditLog: [], calls: { 'L-0001': 'paid' }, regFee: { status: 'paid', paymentNo: 'P-0001' } },
      { bp: 'BP-0102', status: 'active', credit: 25, calls: { 'L-0001': 'credit' }, regFee: { status: 'paid', paymentNo: 'P-0002' },
        creditLog: [{ amount: 100, reason: 'Paid 1 contribution in advance (P-0003)', ref: 'P-0003', at: at('2026-12-02') }, { amount: -75, reason: 'Used for L-0001', by: 'The app', at: at('2026-12-05') }] },
    ],
    payments: [
      { no: 'P-0001', bp: 'BP-0101', amount: 140, status: 'confirmed', paidOn: '2026-12-01', items: ['REG', 'L-0001'], applied: { paid: ['REG', 'L-0001'], credit: 0 } },
      { no: 'P-0002', bp: 'BP-0102', amount: 65, status: 'confirmed', paidOn: '2026-12-01', items: ['REG'], applied: { paid: ['REG'], credit: 0 } },
      { no: 'P-0003', bp: 'BP-0102', amount: 100, status: 'confirmed', paidOn: '2026-12-02', items: ['ADV1'], applied: { paid: [], credit: 100 } },
    ],
    ledger: [
      { id: 'pay-P-0001', dir: 'in', kind: 'payment', amount: 140, cents: true, day: '2026-12-01', ref: 'P-0001' },
      { id: 'pay-P-0002', dir: 'in', kind: 'payment', amount: 65, cents: true, day: '2026-12-01', ref: 'P-0002' },
      { id: 'pay-P-0003', dir: 'in', kind: 'payment', amount: 100, cents: true, day: '2026-12-02', ref: 'P-0003' },
    ],
    requests: [{ no: 'C-0001', bp: 'BP-0101', status: 'approved' }],
    calls: [{ id: 'L-0001', amount: 75, open: true, requestNo: 'C-0001' }],
    others: [],
    deposits: [],
    statementLines: [{ key: 'L0123456789abcdef', d: '2026-12-01', amount: 205, payNos: ['P-0001', 'P-0002'], by: 'Admin A' }, { key: 'L00000000000000aa', d: '2026-12-02', amount: 100, payNos: ['P-0003'], by: 'Admin A' }],
    statements: [{ from: '2026-12-01', to: '2026-12-10', opening: 1000, closing: 1305 }],
    outside: { on: true, count: 0, list: [] }, // 2.103.0: nothing changed outside the app
    backup: { at: at('2026-12-19') }, // 2.103.0: last night's backup ran
  };
}
const run = (d, o = {}) => moneyChecks(d, { now: NOW, ...o });
const byId = (r) => Object.fromEntries(r.checks.map((c) => [c.id, c]));
const failing = (r) => r.checks.filter((c) => c.status !== 'ok').map((c) => c.id);

test('money check: records that agree pass every check, and the result keeps numbers only', () => {
  const r = run(clean());
  assert.deepStrictEqual(r.checks.map((c) => [c.id, c.status]), CHECKS.map((c) => [c.id, 'ok']));
  assert.deepStrictEqual([r.failed, r.unchecked, r.passed], [0, 0, CHECKS.length]);
  assert.strictEqual(byId(r).statement.note, 'Statement 2026-12-01 to 2026-12-10.');
  assert.strictEqual(logLine(r), `${CHECKS.length} of ${CHECKS.length} checks passed`);
});

test('money check: each check finds its own break, with record numbers and no names', () => {
  const cases = [
    ['ledger', (d) => { d.ledger = d.ledger.filter((e) => e.id !== 'pay-P-0003'); d.statements[0].closing = 1205; }, ['pay-P-0003: no ledger entry']],
    ['credit', (d) => { d.members[1].credit = 30; }, ['BP-0102: credit R30, its credit history adds up to R25']],
    ['calls', (d) => { d.members[0].calls['L-0002'] = 'paid'; }, ['BP-0101 L-0002: marked paid, but no confirmed payment paid it']],
    ['fee', (d) => { d.members.push({ bp: 'BP-0103', status: 'active', credit: 0, creditLog: [], calls: {}, regFee: { status: 'paid' } }); }, ['BP-0103: joining fee marked paid, but no confirmed payment paid it']],
    ['collected', (d) => { d.members[1].creditLog[1].amount = -80; d.members[1].credit = 20; }, ['L-0001: R150 counted for the family, R155 from confirmed payments and credit']],
    // 2.55.13: the family of C-0001 was paid R200 (its ledger entry dated after the statement), but L-0001 has collected R150 now.
    ['paidOut', (d) => { Object.assign(d.requests[0], { callId: 'L-0001', parts: [{ n: 1, amount: 200 }], paidSoFar: 200 }); d.ledger.push({ id: ledger.partEntryId('C-0001', 1), dir: 'out', kind: 'payout', amount: 200, cents: true, day: '2026-12-15', ref: 'C-0001' }); },
      ['C-0001 (L-0001): the family received R200, R50 more than the R150 collected now']],
    // 2.55.13: R30 is kept towards L-0001 as a part payment, but BP-0101 has paid it.
    ['parts', (d) => { d.members[0].part = { 'L-0001': 30 }; }, ['BP-0101 L-0001: R30 kept as a part payment, but L-0001 is paid']],
    ['statement', (d) => { d.statements[0].closing = 1400; }, ['2026-12-01 to 2026-12-10: the bank went up R400, the ledger up R305: R95 apart']],
    // 2.107.0: a month that was closed with the bank R20 up on the app; the two sides now are not that.
    ['closed', (d) => { d.bankStatements = [{ id: '2026-12-01_2026-12-10', from: '2026-12-01', to: '2026-12-10', opening: 1000, closing: 1305, keys: d.statementLines.map((l) => l.key), closed: { sides: { bankMore: 2000, appMore: 0 } } }]; d.bankLines = d.statementLines.map((l) => ({ key: l.key, d: l.d, in: l.amount, out: 0, fee: 0, desc: 'INVENTED' })); },
      ['The month 1 Dec to 10 Dec was closed at R20.00 and R0.00; now it is R0.00 and R0.00.']],
    ['bank', (d) => { d.statementLines[1].payNos = []; d.statementLines[1].note = 'checked'; }, ['P-0003 R100 paid 2026-12-02: confirmed but not seen in the bank']],
    ['twoOpen', (d) => { d.calls.push({ id: 'L-0002', amount: 75, open: true, requestNo: 'C-0001' }); }, ['C-0001: L-0001 and L-0002 are both open']],
    // 2.76.0: L-0003 was stopped, but BP-0101 is still kept owing it.
    ['stopped', (d) => { d.calls.push({ id: 'L-0003', amount: 75, open: false, requestNo: 'C-0003', stopped: { no: 'C-0003', doneAt: at('2026-12-18') } }); d.members[0].arrears = { 'L-0003': { amount: 75 } }; },
      ['BP-0101 L-0003: still kept owing, but it was stopped']],
    ['robotLines', (d) => { d.statementLines.push({ key: 'L00000000000000bb', d: '2026-12-04', amount: 12.5, payNos: [], robot: true, reasonCode: 'bank-charges', note: 'Bank charges or fees' }); },
      ['Line 000000 · R12.50 on 2026-12-04: Bank charges or fees. A person should look at it']],
    // 2.55.0: help to finish says BP-0102 gave R20, but the member's credit history has no such line.
    ['boost', (d) => { d.boosts = [{ no: 'C-0001', callId: 'L-0001', given: 20, gifts: { 'BP-0102': { amount: 20 } }, back: {} }]; d.requests[0].boost = { given: 20 }; },
      ['BP-0102 C-0001: gave R20, the credit history shows R0']],
    // 2.55.8: early help says BP-0102 has R20 kept for Help to finish, but the credit history has no line that kept it.
    ['early', (d) => { d.members[1].early = { left: 20, marks: [{ pay: 'P-0002', amount: 20, left: 20, gave: {}, back: 0, fams: [] }] }; },
      ['BP-0102 P-0002: R20 kept, the credit history shows R0']],
    // 2.103.0: a record changed straight in the database, and one of the society itself; the times are South African.
    ['outside', (d) => { d.outside = { on: true, count: 1, list: [{ at: '2026-12-18T12:05:00Z', op: 'UPDATE', path: 'societies/demo/members/BP-0101' }] }; }, ['Changed 2026-12-18 at 14:05: record members/BP-0101']],
    // 2.103.0: the last backup is 58 hours old: at least one night was missed.
    ['backup', (d) => { d.backup = { at: new Date('2026-12-17T00:00:00Z') }; }, ['No backup since 2026-12-17 at 02:00']],
  ];
  assert.deepStrictEqual(cases.map((c) => c[0]).sort(), CHECKS.map((c) => c.id).sort(), 'every check is broken once');
  for (const [id, breakIt, items] of cases) {
    const d = clean();
    breakIt(d);
    const r = run(d);
    assert.deepStrictEqual(failing(r), [id], `${id}: only this check fails`);
    assert.deepStrictEqual(byId(r)[id].items, items, id);
    assert.strictEqual(byId(r)[id].count, items.length);
    assert.ok(!JSON.stringify(r).match(/Invented|Made|Person/), 'no names');
  }
});

test('money check: confirmed but not in the bank leaves out cash, young payments, payments outside the statement, and ones a person saved', () => {
  const d = clean();
  d.statementLines = [];
  d.payments[0].method = 'Cash to an admin';      // cash: its bank deposit is linked later
  d.payments[1].seenOnStatement = { by: 'Admin A' }; // marked seen on a statement
  d.payments.push({ no: 'P-0004', bp: 'BP-0101', amount: 75, status: 'confirmed', paidOn: '2026-12-17', items: ['L-0001'], applied: { paid: [], credit: 75 } }); // 2 days ago
  d.payments.push({ no: 'P-0005', bp: 'BP-0101', amount: 75, status: 'confirmed', paidOn: '2026-11-20', items: [], applied: { paid: [], credit: 75 } }); // before the statement
  d.payments.push({ no: 'P-0006', bp: 'BP-0101', amount: 75, status: 'to-check', paidOn: '2026-12-03' });
  d.statementLines.push({ key: 'pay-P-0003', payNos: [], note: 'Paid at the till; on the next statement', by: 'Admin A' });
  assert.deepStrictEqual(byId(run(d)).bank.items, [], 'a person looked at P-0003');
  d.statementLines[0].robot = true;
  assert.deepStrictEqual(byId(run(d)).bank.items, ['P-0003 R100 paid 2026-12-02: confirmed but not seen in the bank'], "Claude's mark does not count");
  d.statements = [];
  assert.deepStrictEqual([byId(run(d)).bank.status, byId(run(d)).bank.note], ['ok', 'No bank statement saved yet.']);
});

test('money check: a check whose records could not be read, or that breaks while running, says "could not check"; the others still run', () => {
  const r = run(clean(), { missing: ['statements'] });
  assert.deepStrictEqual(r.checks.filter((c) => c.status === 'unchecked').map((c) => c.id), ['statement', 'bank']);
  assert.strictEqual(byId(r).bank.note, 'Could not check: some records could not be read.');
  assert.deepStrictEqual([r.unchecked, r.failed, r.passed], [2, 0, CHECKS.length - 2]);
  const d = clean();
  d.calls = null; // reading the contributions went wrong in a way nobody expected
  const r2 = run(d);
  assert.deepStrictEqual(r2.checks.filter((c) => c.status === 'unchecked').map((c) => c.id), ['collected', 'paidOut', 'parts', 'twoOpen', 'stopped']);
  assert.strictEqual(byId(r2).twoOpen.note, 'Could not check: something went wrong while checking.');
  assert.match(logLine(r2), /^12 of 17 checks passed\. Could not check: What each contribution collected matches the money for it; No family was paid more than was collected; Part payments match confirmed payments; One contribution per support request; Nothing is left on a stopped contribution$/);
});

test('2.103.0: changed outside the app: a list that is not kept is "could not check"; more than 50 are still counted; backups: 36 hours', () => {
  const o = (outside) => byId(run({ ...clean(), outside })).outside, b = (at2) => byId(run({ ...clean(), backup: { at: at2 } })).backup;
  for (const w of [null, undefined, { on: false, count: 0, list: [] }]) assert.strictEqual(o(w).status, 'unchecked');
  assert.strictEqual(byId(run(clean(), { missing: ['outside', 'backup'] })).backup.status, 'unchecked');
  const x = (op, path) => ({ at: '2026-12-18T22:30:00Z', op, path });
  const many = o({ on: true, count: 73, list: Array.from({ length: 50 }, () => x('INSERT', 'societies/demo/fixes/F-0001')) });
  assert.deepStrictEqual([many.status, many.count, many.items.length, many.items[0]], ['fail', 73, MAX_ITEMS, 'Added 2026-12-19 at 00:30: record fixes/F-0001']);
  assert.strictEqual(o({ on: true, count: 1, list: [x('DELETE', 'societies/demo')] }).items[0], 'Deleted 2026-12-19 at 00:30: record societies/demo');
  assert.deepStrictEqual([b(new Date(NOW - 36 * 36e5)).status, b(new Date(NOW - 36 * 36e5 - 1)).status, b(null).items], ['ok', 'fail', ['No backup found']]);
});

test('money check: at most 50 numbers are kept for one check; the count says how many there are', () => {
  const d = clean();
  for (let i = 0; i < 60; i += 1) d.members.push({ bp: `BP-${2000 + i}`, status: 'active', credit: 5, creditLog: [], calls: {} });
  const c = byId(run(d)).credit;
  assert.deepStrictEqual([c.status, c.count, c.items.length], ['fail', 60, MAX_ITEMS]);
  assert.match(logLine(run(d)), /Failed: Each member's credit adds up \(60\)/);
});

test('money check: the ledger check counts other money, refunds and correction entries', () => {
  const d = clean();
  d.others = [{ no: 'M-0001', dir: 'out', amount: 40, status: 'confirmed' }, { no: 'M-0002', dir: 'in', amount: 10, status: 'to-check' }];
  d.ledger.push({ id: 'oth-M-0001', dir: 'out', kind: 'other', amount: 40, day: '2026-12-03' });
  d.members[0].refund = { amount: 20, paidAt: at('2026-12-06') };
  d.ledger.push({ id: 'ref-BP-0101-1', dir: 'out', kind: 'refund', amount: 20, bp: 'BP-0101', day: '2026-12-06' });
  d.ledger.push(ledger.paidDateCorrection(d.payments[0], 'pay-P-0001', { day: '2026-12-02', was: '2026-12-01', reason: 'Slip says 2 Dec', by: 'Admin A', byEmail: 'a@test.local', at: at('2026-12-07') }));
  d.statements[0].closing = 1245;
  assert.deepStrictEqual(failing(run(d)), []);
  const broken = structuredClone(d);
  broken.ledger.find((e) => e.id === 'oth-M-0001').amount = 45;           // other money with the wrong amount
  broken.ledger.push({ id: 'oth-M-0002', dir: 'in', kind: 'other', amount: 10, day: '2026-12-03' }); // not confirmed yet
  broken.ledger = broken.ledger.filter((e) => e.kind !== 'refund');       // a refund paid with no entry
  broken.ledger.push({ ...broken.ledger.find((e) => e.kind === 'correction'), id: 'fix-P-0009-1', fixes: 'pay-P-0009' }); // points at nothing
  const items = byId(run(broken)).ledger.items;
  assert.deepStrictEqual(items.sort(), ['fix-P-0009-1: the amount is not the same as the record', 'oth-M-0001: the amount is not the same as the record',
    'oth-M-0002: a ledger entry with no record behind it', 'refund BP-0101: no ledger entry'].sort());
});

/* ---------- correction entries: the ledger is never edited ---------- */

test('a corrected paid date is its own R0 entry; the pages show the payment on the latest corrected day, and totals do not change', () => {
  const p = { no: 'P-0001', bp: 'BP-0101', amount: 140, paidOn: '2026-12-01' };
  const e = { id: 'pay-P-0001', dir: 'in', kind: 'payment', amount: 140, day: '2026-12-01' };
  const c1 = ledger.paidDateCorrection(p, e.id, { day: '2026-12-03', was: '2026-12-01', reason: 'The slip says 3 Dec', by: 'Admin A, approved by Admin B', byEmail: 'a@test.local', at: at('2026-12-05') });
  assert.deepStrictEqual([c1.id, c1.kind, c1.amount, c1.fixes, c1.field, c1.was, c1.now, c1.day], [`fix-P-0001-${at('2026-12-05').getTime()}`, 'correction', 0, 'pay-P-0001', 'day', '2026-12-01', '2026-12-03', '2026-12-03']);
  assert.strictEqual(c1.note, 'Paid date of P-0001 corrected from 2026-12-01 to 2026-12-03: The slip says 3 Dec');
  const c2 = ledger.paidDateCorrection(p, e.id, { day: '2026-12-02', was: '2026-12-03', reason: 'Checked again', by: 'Admin B', at: at('2026-12-06') });
  const shown = ledger.withCorrections([c2, e, c1]);
  assert.deepStrictEqual(shown.find((x) => x.id === 'pay-P-0001'), { ...e, day: '2026-12-02', dayWas: '2026-12-01' }, 'the latest correction wins');
  assert.deepStrictEqual(e.day, '2026-12-01', 'the entry itself is not changed');
  assert.strictEqual(shown.reduce((t, x) => t + x.amount, 0), 140);
  assert.deepStrictEqual(ledger.withCorrections([e]), [e]);
});

/* ---------- the payout cap: money seen in the bank ---------- */

const seenAll = (payments, nos) => seenIn(payments, new Set(nos));

test('creditUse: credit used for a contribution is banked when the money behind it was; the oldest money is used first', () => {
  const payments = [{ no: 'P-0010', status: 'confirmed' }, { no: 'P-0011', status: 'confirmed' }];
  const history = [
    { amount: 50, reason: 'Paid ahead (P-0010)', ref: 'P-0010', at: at('2026-12-01') },
    { amount: 100, reason: 'Paid ahead (P-0011)', ref: 'P-0011', at: at('2026-12-02') },
    { amount: 10, reason: 'Added by Admin A: correction', at: at('2026-12-02') },
    { amount: -75, reason: 'Used for L-0001', at: at('2026-12-03') },
    { amount: -75, reason: 'Used for L-0002', at: at('2026-12-04') },
  ];
  // Only P-0010 has a bank line: L-0001 used its R50 and R25 of P-0011's.
  assert.deepStrictEqual(creditUse(history, seenAll(payments, ['P-0010'])), { 'L-0001': { used: 75, banked: 50 }, 'L-0002': { used: 75, banked: 0 } });
  assert.deepStrictEqual(creditUse(history, seenAll(payments, ['P-0010', 'P-0011'])), { 'L-0001': { used: 75, banked: 75 }, 'L-0002': { used: 75, banked: 75 } });
  // An undo of P-0010 takes its own credit back first, so L-0001 is paid from P-0011's money.
  const undo = [history[0], history[1], { amount: -50, reason: 'P-0010 undone', ref: 'P-0010', at: at('2026-12-02T09') }, history[3]].map((e, i) => ({ ...e, at: new Date(Date.parse('2026-12-01T08:00:00Z') + i * 864e5) }));
  assert.deepStrictEqual(creditUse(undo, seenAll(payments, ['P-0011'])), { 'L-0001': { used: 75, banked: 75 } });
  // A payment paying ahead whose credit pays an open contribution at once: the "Used for" line has the time the payment reached
  // the app, earlier than the "Paid … in advance" line. The money is still the payment's.
  const atOnce = [{ amount: -75, reason: 'Used for L-0003', at: at('2026-11-24') }, { amount: 150, reason: 'Paid 2 contributions in advance (P-0011)', ref: 'P-0011', at: at('2026-12-19') }];
  assert.deepStrictEqual(creditUse(atOnce, seenAll(payments, ['P-0011'])), { 'L-0003': { used: 75, banked: 75 } });
  assert.deepStrictEqual(creditUse(atOnce, seenAll(payments, [])), { 'L-0003': { used: 75, banked: 0 } });
  // The rest of that money is still there for the next contribution.
  assert.deepStrictEqual(creditUse([...atOnce, { amount: -75, reason: 'Used for L-0004', at: at('2026-12-20') }], seenAll(payments, ['P-0011'])),
    { 'L-0003': { used: 75, banked: 75 }, 'L-0004': { used: 75, banked: 75 } });
});

test('bankedFor: banked of collected; cash counts only once its bank deposit is linked; payments with no bank line are named by number', () => {
  const members = [
    { bp: 'BP-0201', calls: { 'L-0005': 'paid' } },
    { bp: 'BP-0202', calls: { 'L-0005': 'paid' } },
    { bp: 'BP-0203', calls: { 'L-0005': 'credit' }, creditLog: [{ amount: 75, ref: 'P-0023', reason: 'Paid ahead (P-0023)', at: at('2026-12-01') }, { amount: -75, reason: 'Used for L-0005', at: at('2026-12-04') }] },
    { bp: 'BP-0204', calls: { 'L-0005': 'paid' } },
    { bp: 'BP-0205', calls: {} },
  ];
  const payments = [
    { no: 'P-0021', bp: 'BP-0201', amount: 75, status: 'confirmed', applied: { paid: ['L-0005'] } },
    { no: 'P-0022', bp: 'BP-0202', amount: 75, status: 'confirmed', method: 'Cash to an admin', seenOnStatement: { by: 'Admin A' }, applied: { paid: ['L-0005'] } },
    { no: 'P-0023', bp: 'BP-0203', amount: 75, status: 'confirmed', applied: { paid: [], credit: 75 } },
    { no: 'P-0024', bp: 'BP-0204', amount: 75, status: 'undone', applied: { paid: ['L-0005'] } },
  ];
  const b = bankedFor({ callId: 'L-0005', amount: 75, members, payments, lineNos: new Set(['P-0021']) });
  assert.deepStrictEqual(b, { collected: 300, banked: 75, notSeen: 225, cash: 75, members: 4, unseen: ['P-0022', 'P-0023'], noPayment: 1 });
  assert.ok(isCash(payments[1]));
  // The cash deposit is linked and P-0023 has a bank line: all but BP-0204 (no confirmed payment) is banked.
  const b2 = bankedFor({ callId: 'L-0005', amount: 75, members, payments, lineNos: new Set(['P-0021', 'P-0022', 'P-0023']) });
  assert.deepStrictEqual([b2.banked, b2.notSeen, b2.cash, b2.unseen], [225, 75, 0, []]);
  // A non-cash payment marked seen on a statement counts.
  payments[0].seenOnStatement = { by: 'Claude' };
  assert.strictEqual(bankedFor({ callId: 'L-0005', amount: 75, members, payments, lineNos: new Set() }).banked, 75);
  assert.deepStrictEqual([...bankLineNos([{ payNo: 'P-0001', status: 'assigned' }, { payNo: 'P-0002', status: 'new' }], [{ payNos: ['P-0003'] }])], ['P-0001', 'P-0003']);
});

test('the words when a final payout would be more than the money seen in the bank: calm, with what to do', () => {
  const t = overBankedText({ banked: 300, collected: 450, notSeen: 150, cash: 75 }, { paidSoFar: 200, amount: 250 });
  assert.strictEqual(t, 'This would pay the family R450 in all, but only R300 of the R450 collected has been seen in the bank (R150 still to be seen, of which R75 is cash handed to an admin). '
    + 'Up to R100 can be paid now. Upload a newer bank statement in the bank statement check and link its lines, then try again. To pay it anyway, ask a second admin (Pay more than banked).');
  assert.doesNotMatch(overBankedText({ banked: 100, collected: 450, notSeen: 350, cash: 0 }, { paidSoFar: 100, amount: 50 }), /Up to|cash/);
});

/* ---------- Claude (the robot) ---------- */

test("Claude's reasons for a bank line with no payment are a fixed list; anything else is no reason", () => {
  assert.deepStrictEqual(Object.keys(ROBOT_LINE_REASONS), ['bank-charges', 'interest', 'payout', 'refund', 'other-money', 'reversal', 'own-transfer']);
  assert.strictEqual(robotLineReason('interest'), 'interest');
  for (const bad of ['', 'Interest', 'toString', '__proto__', 'constructor', 'free text', null, undefined]) assert.strictEqual(robotLineReason(bad), '', String(bad));
  assert.ok(Object.isFrozen(ROBOT_LINE_REASONS));
});

test('2.31.0 gives Claude nothing new: none of the new actions is open to the robot', () => {
  for (const fn of ['adminFixDecide', 'adminMoneyCheck', 'adminPayoutBanked', 'adminPayoutBankedAsk']) assert.ok(!robot.robotMay(fn), fn);
  // The list as it was in 2.30.0, exactly (2.40.0 added two of its own: suggesting bank line repairs and the bank list's slips;
  // 2.41.0 two more: saving money-out bank lines and suggesting how they are booked; 2.56.0 two: reading Bank vs app, numbers only,
  // and suggesting ties a person ticks; 2.83.0 two: reading and suggesting top-ups; 2.84.0 two: proposing a fix two admins approve, and reading the proposals;
  // 2.84.2 two: leaving a flag for the admins, and reading the flags; 2.87.0 one: reading what admins asked it to fix and marking one answered;
  // 2.111.0 one: a new statement picture that waits for a super admin).
  assert.deepStrictEqual([...robot.ROBOT_ACTIONS].filter((f) => !['adminBankRepairSuggest', 'adminRobotBankQueue', 'adminSaveOutLines', 'adminBookOutSuggest', 'adminEarlySuggest', 'adminBankGap', 'adminTieAsk', 'adminTopUps', 'adminTopUpSuggest', 'adminProposalAdd', 'adminProposals', 'adminFlagAdd', 'adminClaudeFlags', 'adminClaudeAsks', 'adminNewPicture'].includes(f)).sort(), ['adminDeposits', 'adminMarkSeen', 'adminMoneyFigures', 'adminOwed', 'adminPayerSuggest', 'adminPayers', 'adminPaymentProof',
    'adminRecordFromStatement', 'adminRobotDoubleNote', 'adminRobotQueue', 'adminRobotSuggest', 'adminRobotSuggestUndo', 'adminRoster', 'adminSettleLines']);
});
