// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.0, auto-linking (options 1 and 4): the second certain rule (t1: same member, same amount, in date order), the rule and its
// facts on every tie the app makes, the switch, the money check's "Save this check" through the same tiers, Put back for good, "Ties
// to look at", and cash batches. A tie never confirms a payment and never moves money. All names, numbers and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { tieMatch, RULE_VERSION } from '../../supabase/functions/api/lib/tiematch.js';
import { codesIn, cleanPick, batchMatch, codeOf, CODE } from '../../supabase/functions/api/lib/cashbatch.js';
import { refBps } from '../../supabase/functions/api/lib/payers.js';
import { tiesToLook } from '../../supabase/functions/api/lib/tielook.js';
import { adminSaveBankLines, adminBankGap, adminAutoTie, adminTiePutBack, adminSetAutoTie, adminTiesToLook, nightAutoTie } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminCashBatch, adminCashBatches } from '../../supabase/functions/api/lib/admincash.js';
import { adminSettleLines } from '../../supabase/functions/api/lib/money.js';
import { logLine } from '../../supabase/functions/api/lib/nightcheck.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { invented } from './autotiesim.mjs';
import { memDb } from './memdb.mjs';

const pay = (no, bp, amount, paidOn, status = 'confirmed', method = 'EFT') => ({ no, bp, amount, paidOn, status, method });
const ln = (key, d, inn, desc) => ({ key, d, in: inn, desc });

/* ---------------- t1: same member, same amount, in date order ---------------- */

test('t1: two lines and two payments of one member and amount are certain, paired oldest with oldest', () => {
  const lines = [ln('La', '2026-12-03', 75, 'PAYMENT RECEIVED BP0042'), ln('Lb', '2026-12-04', 75, 'PAYMENT RECEIVED BP0042')];
  const pays = [pay('P-0002', 'BP-0042', 75, '2026-12-04'), pay('P-0001', 'BP-0042', 75, '2026-12-03')];
  const m = tieMatch({ lines, pays });
  assert.deepStrictEqual(m.certain.map((t) => [t.keys[0], t.payNos[0], t.rule, t.ruleV]), [['La', 'P-0001', 't1', RULE_VERSION], ['Lb', 'P-0002', 't1', RULE_VERSION]]);
  assert.deepStrictEqual(m.certain[0].facts, { days: 0, bank: 7500, app: 7500, bpInRef: true, ev: 'bp', cash: false, pairs: 2 });
  assert.ok(!/BP0042|RECEIVED/.test(JSON.stringify(m.certain.map((t) => [t.why, t.facts]))), 'the why and facts carry no line words');
  // The old rule alone (one line, one payment) is t0.
  const one = tieMatch({ lines: [lines[0]], pays: [pays[1]] });
  assert.deepStrictEqual(one.certain.map((t) => t.rule), ['t0']);
});

test('t1 never crosses members, and stays likely when anything else could fit', () => {
  const two = [ln('La', '2026-12-03', 75, 'PAYMENT RECEIVED BP0042'), ln('Lb', '2026-12-04', 75, 'PAYMENT RECEIVED BP0042')];
  const mine = [pay('P-0001', 'BP-0042', 75, '2026-12-03'), pay('P-0002', 'BP-0042', 75, '2026-12-04')];
  // Another member's same-amount payment the payer register links to this payer: the line could be theirs.
  const payers = [{ id: 'PY-1', pays: ['BP-0042', 'BP-0043'], names: [], bank: '', last4: '' }];
  const fam = tieMatch({ lines: [...two, ln('Lc', '2026-12-04', 75, 'PAYMENT RECEIVED BP0042 BP0043')], pays: [...mine, pay('P-0003', 'BP-0043', 75, '2026-12-04')], payers });
  assert.ok(fam.certain.every((t) => t.bps.length === 1 && t.payNos.every((n) => ['P-0001', 'P-0002'].includes(n)) === (t.bps[0] === 'BP-0042')), 'never another member');
  // A payment of the member still waiting for a check: the line could be it.
  assert.deepStrictEqual(tieMatch({ lines: two, pays: mine, waiting: [pay('P-0009', 'BP-0042', 75, '2026-12-04', 'to-check')] }).certain, []);
  // Three lines, two payments: not as many lines as payments.
  assert.deepStrictEqual(tieMatch({ lines: [...two, ln('Ld', '2026-12-05', 75, 'PAYMENT RECEIVED BP0042')], pays: mine }).certain, []);
  // The second line names two members: it is not the member's alone, so only the first pair could be certain (and it is not unique).
  const m2 = tieMatch({ lines: [two[0], ln('Le', '2026-12-04', 75, 'BP0042 BP0050')], pays: mine });
  assert.ok(m2.certain.every((t) => t.rule !== 't1'));
  // Two pairs a week apart: each line could be either payment (within 10 days), and they are not one set: nothing is certain.
  const far = tieMatch({ lines: [ln('La', '2026-12-01', 75, 'BP0042'), ln('Lb', '2026-12-09', 75, 'BP0042')], pays: [pay('P-0001', 'BP-0042', 75, '2026-12-02'), pay('P-0002', 'BP-0042', 75, '2026-12-08')] });
  assert.deepStrictEqual(far.certain, []);
  assert.strictEqual(far.likely.length, 2);
});

test('measured on an invented statement shaped like the live one: no certain tie ever goes to another member', () => {
  let lines = 0, t0 = 0, t1 = 0, wrong = 0, wrongT1 = 0, swaps = 0;
  for (const seed of [1, 2, 3, 4, 5]) {
    const w = invented(seed);
    const status = new Map(w.pays.map((p) => [p.no, p]));
    const m = tieMatch({ lines: w.lines, pays: w.pays.filter((p) => p.status === 'confirmed'), waiting: w.pays.filter((p) => p.status === 'to-check'), people: w.people });
    lines += w.lines.length;
    for (const t of m.certain) {
      const real = w.truth.get(t.keys[0]), p = status.get(t.payNos[0]), q = status.get(real);
      if (t.rule === 't1') t1 += 1; else t0 += 1;
      if (real === t.payNos[0]) continue;
      if (q && q.bp === p.bp && q.amount === p.amount) { swaps += 1; continue; } // the same member and amount: the same money
      wrong += 1; if (t.rule === 't1') wrongT1 += 1;
    }
  }
  const share = (n) => Math.round((n / lines) * 1000) / 10;
  // For the report (aggregates of invented data only).
  console.log(`invented: ${lines} lines; certain t0 ${share(t0)}%, t1 ${share(t1)}%, together ${share(t0 + t1)}%; swaps inside one member ${swaps}; wrong t0 ${wrong - wrongT1}, wrong t1 ${wrongT1}`);
  assert.strictEqual(wrongT1, 0, 't1 never ties a line to another member');
  assert.ok(share(t1) > 2, 't1 adds certain ties');
  assert.ok(share(t0 + t1) > 35 && share(t0 + t1) < 70);
  assert.ok(wrong - wrongT1 <= Math.ceil(lines * 0.005), 't0 doubt stays at about 0.5% or less (references that name another member)');
});

/* ---------------- cash batches: the pure rules ---------------- */

test('a batch code is never a BP number, and is read from the reference however it was typed', () => {
  assert.strictEqual(codeOf(1001), 'CB-1001');
  assert.ok(CODE.test('CB-1001') && !CODE.test('CB-0042') && !CODE.test('CB-42'));
  for (const t of ['CASH DEPOSIT CB1001', 'ATM CASH DEPOSIT cb 1001 TOWN', 'Cash Dep: CB-1001']) {
    assert.deepStrictEqual(codesIn(t), ['CB-1001'], t);
    assert.deepStrictEqual(refBps(t), [], `${t} names no BP number`);
  }
  assert.deepStrictEqual(codesIn('BP0042 PAYMENT'), []);
  assert.deepStrictEqual(codesIn('ACB1001'), [], 'not inside a word');
});

test('ticking a batch: cash to an admin only, confirmed or waiting, no bank line, never in two live batches', () => {
  const pays = new Map([['P-0001', pay('P-0001', 'BP-0001', 75, '2026-12-01', 'confirmed', 'Cash to an admin')], ['P-0002', pay('P-0002', 'BP-0002', 75, '2026-12-01', 'to-check', 'Cash to an admin')],
    ['P-0003', pay('P-0003', 'BP-0003', 75, '2026-12-01', 'confirmed', 'EFT')]]);
  assert.deepStrictEqual(cleanPick(['P-0002', 'P-0001', 'P-0001'], { pays }), { nos: ['P-0001', 'P-0002'], total: 15000 });
  assert.match(cleanPick(['P-0003'], { pays }).error, /not cash handed to an admin/);
  assert.match(cleanPick(['P-0001'], { pays, lineNos: new Set(['P-0001']) }).error, /already has a bank line/);
  assert.match(cleanPick(['P-0001'], { pays, taken: new Map([['P-0001', 'CB-1001']]) }).error, /already in CB-1001/);
  assert.deepStrictEqual(cleanPick(['P-0001'], { pays, taken: new Map([['P-0001', 'CB-1001']]), mine: 'CB-1001' }).nos, ['P-0001'], 'its own batch, when changed');
  assert.match(cleanPick([], { pays }).error, /Tick 1 to/);
});

test('matching batches: code and exact total certain; waiting; another amount; total only is likely and only when unique', () => {
  const status = new Map([['P-0001', 'confirmed'], ['P-0002', 'confirmed'], ['P-0003', 'to-check'], ['P-0004', 'confirmed'], ['P-0005', 'confirmed'], ['P-0006', 'confirmed']]);
  const b = (no, payNos, total, day) => ({ no, payNos, total, day });
  const m = batchMatch({ status, lines: [ln('L1', '2026-12-04', 150, 'CASH DEPOSIT CB1001'), ln('L2', '2026-12-05', 75, 'CASH DEPOSIT CB1002'), ln('L3', '2026-12-06', 140, 'CASH DEPOSIT TOWN')],
    batches: [b('CB-1001', ['P-0001', 'P-0002'], 15000, '2026-12-04'), b('CB-1002', ['P-0003'], 7500, '2026-12-05'), b('CB-1003', ['P-0004', 'P-0005'], 14000, '2026-12-05')] });
  assert.deepStrictEqual(m.certain.map((t) => [t.no, t.key, t.payNos, t.rule]), [['CB-1001', 'L1', ['P-0001', 'P-0002'], 'code']]);
  assert.deepStrictEqual(m.waiting, [{ no: 'CB-1002', key: 'L2', nos: ['P-0003'] }]);
  assert.deepStrictEqual(m.likely.map((t) => [t.no, t.key, t.rule]), [['CB-1003', 'L3', 'total']]);
  // The code but another amount: an issue, never tied.
  const off = batchMatch({ status, lines: [ln('L1', '2026-12-04', 145, 'CASH DEPOSIT CB1001')], batches: [b('CB-1001', ['P-0001', 'P-0002'], 15000, '2026-12-04')] });
  assert.deepStrictEqual([off.certain.length, off.likely.length], [0, 0]);
  assert.match(off.issues[0].why, /R145\.00, the batch is R150\.00/);
  // Total only: two lines of the total, or two batches of the same total, or a line naming a BP number, or 4 days away: nothing.
  const two = batchMatch({ status, lines: [ln('L4', '2026-12-05', 140, 'CASH DEPOSIT'), ln('L5', '2026-12-06', 140, 'CASH DEPOSIT')], batches: [b('CB-1003', ['P-0004', 'P-0005'], 14000, '2026-12-05')] });
  assert.deepStrictEqual(two.likely, []);
  const twoB = batchMatch({ status, lines: [ln('L4', '2026-12-05', 140, 'CASH DEPOSIT')], batches: [b('CB-1003', ['P-0004', 'P-0005'], 14000, '2026-12-05'), b('CB-1004', ['P-0006', 'P-0002'], 14000, '2026-12-06')] });
  assert.deepStrictEqual(twoB.likely, []);
  assert.deepStrictEqual(batchMatch({ status, lines: [ln('L4', '2026-12-05', 140, 'CASH DEPOSIT BP0007')], batches: [b('CB-1003', ['P-0004', 'P-0005'], 14000, '2026-12-05')] }).likely, []);
  assert.deepStrictEqual(batchMatch({ status, lines: [ln('L4', '2026-12-09', 140, 'CASH DEPOSIT')], batches: [b('CB-1003', ['P-0004', 'P-0005'], 14000, '2026-12-05')] }).likely, []);
});

/* ---------------- ties to look at ---------------- */

test('ties to look at: an old one-tap tie when a line of the paid date names the member; never a swap, the app or two admins', () => {
  const lines = [ln('Lold', '2026-12-01', 75, 'PAYMENT RECEIVED N INVENTED'), ln('Lnew', '2026-12-05', 75, 'PAYMENT RECEIVED BP0042'),
    ln('Lx', '2026-12-03', 75, 'BP0050'), ln('Ly', '2026-12-05', 75, 'BP0050'), ln('Lz', '2026-12-05', 75, 'BP0050 AGAIN')];
  const payments = [pay('P-0001', 'BP-0042', 75, '2026-12-05'), pay('P-0002', 'BP-0050', 75, '2026-12-05'), pay('P-0003', 'BP-0050', 75, '2026-12-05')];
  const ties = [{ key: 'Lold', payNos: ['P-0001'] }, { key: 'Lx', payNos: ['P-0002'] }, { key: 'Ly', payNos: ['P-0003'] }];
  const rows = tiesToLook({ lines, ties, payments });
  assert.deepStrictEqual(rows.map((r) => [r.no, r.tied.key, r.tied.days, r.tied.names, r.better.key, r.better.tiedTo]), [['P-0001', 'Lold', -4, false, 'Lnew', ''], ['P-0002', 'Lx', -2, true, 'Lz', '']]);
  // Ly is tied to P-0003 of the same member and amount and Lx names BP-0050: for P-0002 that is only a swap, so Lz (free) is shown instead.
  // Made by the app or two admins: never listed.
  assert.deepStrictEqual(tiesToLook({ lines, ties: ties.map((t) => ({ ...t, how: 'app' })), payments }), []);
  assert.ok(!/INVENTED|RECEIVED/.test(JSON.stringify(rows)), 'numbers only');
});

/* ---------------- on the server (the small in-memory store) ---------------- */
const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', B = 'b@test.local', C = 'c@test.local';
const KEY = 'unit-test-robot-key-not-a-secret-0123456789';
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
async function asRobot(fn, data) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) }));
  return { status: r.status, body: await r.json() };
}
let bal = 100000;
const line = (d, inn, desc) => { bal += Math.round(inn * 100); const l = { d, in: inn, out: 0, fee: 0, bal: bal / 100, desc }; return { ...l, key: lineKey(l) }; };
const L1 = line('2026-12-02', 75, 'PAYMENT RECEIVED BP0001 INVENTED'); // t0: P-0001
const L2 = line('2026-12-03', 75, 'PAYMENT RECEIVED BP0002'); // t1 with L3: P-0002, P-0003
const L3 = line('2026-12-04', 75, 'PAYMENT RECEIVED BP0002');
const L4 = line('2026-12-05', 75, 'PAYMENT RECEIVED N INVENTEDNAME'); // the money check matched it by name: likely only
const L5 = line('2026-12-06', 150, 'CASH DEPOSIT CB1001'); // a cash batch with its code
const L6 = line('2026-12-08', 140, 'CASH DEPOSIT TOWN'); // a cash batch total, no code
const LINES = [L1, L2, L3, L4, L5, L6];
const STATEMENT = { from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: bal / 100, issues: [], lines: LINES.map(({ key, ...l }) => l) };
const PAYS = [pay('P-0001', 'BP-0001', 75, '2026-12-02'), pay('P-0002', 'BP-0002', 75, '2026-12-03'), pay('P-0003', 'BP-0002', 75, '2026-12-04'), pay('P-0004', 'BP-0004', 75, '2026-12-05'),
  pay('P-0011', 'BP-0011', 75, '2026-12-05', 'confirmed', 'Cash to an admin'), pay('P-0012', 'BP-0012', 75, '2026-12-05', 'confirmed', 'Cash to an admin'),
  pay('P-0013', 'BP-0013', 75, '2026-12-06', 'confirmed', 'Cash to an admin'), pay('P-0014', 'BP-0014', 65, '2026-12-06', 'confirmed', 'Cash to an admin'),
  pay('P-0015', 'BP-0015', 75, '2026-12-06', 'to-check', 'Cash to an admin')];
const entry = (p) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp });

let docs;
test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0004', n: 'Nandi', s: 'Inventedname' }] },
    ...Object.fromEntries(PAYS.map((p) => [`${S}/payments/${p.no}`, p])),
    ...Object.fromEntries(PAYS.filter((p) => p.status === 'confirmed').map((p) => [`${S}/ledger/pay-${p.no}`, entry(p)])),
  };
  env.db = memDb(docs);
});
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);
const tieOf = (l) => docs[`${S}/statementLines/${l.key}`];
const moneyAsWas = () => {
  assert.deepStrictEqual(PAYS.map((p) => docs[`${S}/payments/${p.no}`].status), PAYS.map((p) => p.status), 'no payment confirmed or changed');
  assert.strictEqual(pick('ledger').length, PAYS.filter((p) => p.status === 'confirmed').length, 'no money moved');
};

test('saving a statement: t0 and t1 tied by the app with the rule, its version and numbers-only facts; nothing confirmed, no money moves', async () => {
  const r = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  assert.strictEqual(r.tied, 3);
  assert.deepStrictEqual([tieOf(L1).payNos, tieOf(L1).how, tieOf(L1).rule, tieOf(L1).ruleV], [['P-0001'], 'app', 't0', RULE_VERSION]);
  assert.deepStrictEqual([tieOf(L2).payNos, tieOf(L3).payNos, tieOf(L2).rule, tieOf(L3).rule], [['P-0002'], ['P-0003'], 't1', 't1']);
  assert.deepStrictEqual(tieOf(L2).facts, { days: 0, bank: 7500, app: 7500, bpInRef: true, ev: 'bp', cash: false, pairs: 2 });
  assert.ok(!tieOf(L4), 'a name alone is never tied by the app');
  moneyAsWas();
  const lg = pick('log').find((x) => x.action === 'Bank lines tied by the app');
  assert.match(lg.details, /^3 lines \(R225\.00\): .*\(1 bp number \(or a linked payer\), the only pair; 2 same member, same amount, in date order; rules version 3\)/);
  // Bank vs app: "3 tied by the app", and the rule on each row.
  const g = (await adminBankGap(as(B, {}))).gap;
  assert.deepStrictEqual([g.byApp.lines, g.byApp.amount, g.byApp.rows.map((x) => x.rule)], [3, 22500, ['t0', 't1', 't1']]);
  const rb = await asRobot('adminBankGap', {});
  assert.ok(!/INVENTED|RECEIVED|CASH/.test(JSON.stringify(rb.body)), 'Claude reads numbers only');
});

test('Put back: the tie is off, the line and its payments are kept as never again, and the app does not tie it again', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  await adminTiePutBack(as(C, { key: L2.key }));
  const l = docs[`${S}/bankLines/${L2.key}`];
  assert.deepStrictEqual([l.noAuto, l.noAutoWith], [true, ['P-0002']]);
  assert.strictEqual((await adminAutoTie(as(B, {}))).tied, 0);
  assert.ok(!tieOf(L2));
  assert.match(pick('log').find((x) => x.action === 'Bank line put back').details, /by the app \(rule t1, version 3\)/);
  moneyAsWas();
});

test('the switch: off, the app ties nothing (save, night, Tie now) and nothing is certain on the screen; on again, it does', async () => {
  await assert.rejects(adminSetAutoTie(as(B, { on: false, reason: 'Checking' })), /Only a super admin/);
  await assert.rejects(adminSetAutoTie(as(OWNER, { on: false })), /Say why/);
  await adminSetAutoTie(as(OWNER, { on: false, reason: 'Checking a wrong tie' }));
  assert.deepStrictEqual(docs[S].autoTie.on, false);
  const r = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  assert.strictEqual(r.tied, 0);
  assert.deepStrictEqual(await nightAutoTie(SID), { tied: 0, amount: 0, off: true });
  assert.match(logLine({ checks: [], passed: 0 }, null, { tied: 0, amount: 0, off: true }), /Tying certain bank lines automatically is switched off$/);
  await assert.rejects(adminAutoTie(as(B, {})), /switched off/);
  const g = (await adminBankGap(as(B, {}))).gap;
  assert.ok(g.ties.length && g.ties.every((t) => t.tier === 'likely') && g.auto === false);
  assert.strictEqual(pick('statementLines').length, 0);
  await adminSetAutoTie(as(OWNER, { on: true }));
  assert.strictEqual((await adminAutoTie(as(B, {}))).tied, 3);
  assert.match(logLine({ checks: [], passed: 0 }, null, { tied: 3, amount: 22500 }), /The app tied 3 bank lines tonight \(R225\)$/);
  assert.strictEqual((await asRobot('adminSetAutoTie', { on: false, reason: 'robot try' })).status, 403);
});

// 2.92.4: "Save this check" was removed, and with it a person naming a payment on a bank line here (the review of #362): bank proof for
// a payment comes only from a tie two admins make (adminTieAsk), or the app's own certain tie. Before 2.92.4 a person's match went
// through the tiers (2.72.0); now the server refuses it, and nothing is tied or suggested.
test('a person cannot name a payment in adminSettleLines (no tie, no suggestion); a payment on an app payment\'s line is refused for everyone', async () => {
  await adminSetAutoTie(as(OWNER, { on: false, reason: 'Save the statement first' }));
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  await adminSetAutoTie(as(OWNER, { on: true }));
  // Even a certain match (L1, t0) and a loose one: refused, nothing written.
  await assert.rejects(adminSettleLines(as(B, { lines: [{ key: L1.key, payNos: ['P-0001'], bp: 'BP-0001' }, { key: L4.key, payNos: ['P-0004'], bp: 'BP-0004' }] })), /Tie a bank line to a payment in Bank and fixes, This statement/);
  assert.ok(!tieOf(L1) && !tieOf(L4), 'nothing tied');
  assert.ok(!docs[`${S}/bankLines/${L4.key}`].suggest, 'nothing suggested');
  // A payment on an app payment's line would count it as seen in the bank: refused for a person too.
  await assert.rejects(adminSettleLines(as(B, { lines: [{ key: 'pay-P-0004', payNos: ['P-0004'], note: 'In the bank' }] })), /cannot be named on an app payment's line/);
  assert.ok(!docs[`${S}/statementLines/pay-P-0004`]);
  // A note with no payment is saved as before.
  const n = await adminSettleLines(as(B, { lines: [{ key: 'pay-P-0004', note: 'EFT arrives tomorrow' }] }));
  assert.strictEqual(n.saved, 1);
  assert.deepStrictEqual(docs[`${S}/statementLines/pay-P-0004`].payNos, []);
});

test('2.72.1, "make claude suggest only": Claude\'s settle never writes a tie, even a certain one; each is its suggestion for two admins', async () => {
  // The statement saved with the app switched off, so every line is free; then on again (t0 for linked payers stays automatic).
  await adminSetAutoTie(as(OWNER, { on: false, reason: 'Save the statement first' }));
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  await adminSetAutoTie(as(OWNER, { on: true }));
  const why = 'Same amount and date, the reference 4471 on slip and line';
  // L1 is certain (t0), L4 only likely; L2 already has a person's match from the money check; one line is not on a saved statement.
  // (A person's match from the money check, saved before 2.92.4, when a person could still send one.)
  docs[`${S}/bankLines/${L2.key}`].suggest = { keys: [L2.key], payNos: ['P-0003'], by: 'Admin B', from: 'check', why: 'The money check matched it (a BP number or a name, within R5 and 10 days)', at: new Date() };
  const r = await asRobot('adminSettleLines', { lines: [{ key: L1.key, payNos: ['P-0001'], bp: 'BP-0001', why }, { key: L4.key, payNos: ['P-0004'], bp: 'BP-0004' },
    { key: L2.key, payNos: ['P-0002'], bp: 'BP-0002', why }, { key: 'L00000000000000ee', payNos: ['P-0004'], why }] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const s = r.body.result || r.body;
  assert.deepStrictEqual([s.tied, s.suggested, s.kept, s.notSaved, s.saved], [0, 2, 1, 1, 0]);
  assert.strictEqual(pick('statementLines').length, 0, 'no tie written, not even the certain one');
  const sg = docs[`${S}/bankLines/${L1.key}`].suggest;
  assert.deepStrictEqual([sg.payNos, sg.by, sg.why, sg.from], [['P-0001'], 'Claude for Owner', why, undefined]);
  assert.strictEqual(docs[`${S}/bankLines/${L4.key}`].suggest.why, 'Claude read the statement and the slips', 'no reason: a plain one');
  assert.strictEqual(docs[`${S}/bankLines/${L2.key}`].suggest.from, 'check', "a person's match is left as it is");
  // In the likely list, "Suggested by Claude" (no from), for one admin to tick and a different full admin to approve.
  const g = await adminBankGap(as(B, {}));
  assert.ok(g.suggest.some((x) => x.key === L1.key && !x.from && x.why === why));
  const lg = pick('log').filter((x) => x.action === 'Claude suggests bank line ties');
  assert.strictEqual(lg.length, 1);
  assert.match(lg[0].details, /^2 ties from the money check, none tied, 1 left as a person sent them, 1 not on a saved statement\. A person ticks them in Bank vs app; a different full admin approves$/);
  assert.ok(!pick('log').some((x) => /RECEIVED|INVENTED/.test(x.details)), 'no line words in the log');
  // A reason with a name is refused for that line; a payment on an app payment's line is refused outright; nothing is written.
  const bad = await asRobot('adminSettleLines', { lines: [{ key: L3.key, payNos: ['P-0002'], why: 'Paid by Thandi Inventedname' }] });
  const b = bad.body.result || bad.body;
  assert.deepStrictEqual([b.suggested, b.refused.length], [0, 1]);
  assert.ok(!docs[`${S}/bankLines/${L3.key}`].suggest);
  const pk = await asRobot('adminSettleLines', { lines: [{ key: 'pay-P-0004', payNos: ['P-0004'] }] });
  assert.strictEqual(pk.status, 400);
  assert.match(pk.body.error.message, /A payment cannot be named on an app payment's line/);
  // Its notes (no payment, a reason from the list) are saved as before.
  const L7 = 'L00000000000000a7';
  const n = await asRobot('adminSettleLines', { lines: [{ key: L7, d: '2026-12-09', desc: 'MONTHLY FEE', amount: -7.5, reason: 'bank-charges' }] });
  assert.strictEqual((n.body.result || n.body).saved, 1);
  assert.deepStrictEqual([docs[`${S}/statementLines/${L7}`].robot, docs[`${S}/statementLines/${L7}`].reasonCode, docs[`${S}/statementLines/${L7}`].payNos], [true, 'bank-charges', []]);
  // The app still ties the certain line by itself (t0), with Claude's suggestion on it; a person ties the rest with two admins.
  assert.strictEqual((await adminAutoTie(as(B, {}))).tied, 3);
  assert.deepStrictEqual([tieOf(L1).how, tieOf(L1).rule, tieOf(L1).by], ['app', 't0', 'The app']);
  assert.ok(!tieOf(L4), 'the likely one waits for two admins');
  moneyAsWas();
});

test('cash batches: make (CB-1001), the app ties its code and total; total only is two admins; change, delete, all logged; never Claude', async () => {
  // Two cash payments paid in as one deposit with the code; two more with no code.
  const a = await adminCashBatch(as(B, { op: 'make', payNos: ['P-0011', 'P-0012'], day: '2026-12-06' }));
  assert.deepStrictEqual([a.batch.no, a.batch.total, a.batch.payNos], ['CB-1001', 15000, ['P-0011', 'P-0012']]);
  await assert.rejects(adminCashBatch(as(C, { op: 'make', payNos: ['P-0012'], day: '2026-12-06' })), /already in CB-1001/);
  await assert.rejects(adminCashBatch(as(B, { op: 'make', payNos: ['P-0001'], day: '2026-12-06' })), /not found among the cash handed to an admin/);
  const b = await adminCashBatch(as(B, { op: 'make', payNos: ['P-0013', 'P-0015'], day: '2026-12-07' }));
  assert.strictEqual(b.batch.no, 'CB-1002');
  await assert.rejects(adminCashBatch(as(B, { op: 'edit', no: 'CB-1002', payNos: ['P-0013', 'P-0014'], day: '2026-12-07' })), /Say why/);
  await adminCashBatch(as(C, { op: 'edit', no: 'CB-1002', payNos: ['P-0013', 'P-0014'], day: '2026-12-07', reason: 'P-0015 was not paid in' }));
  assert.deepStrictEqual([docs[`${S}/cashBatches/CB-1002`].total, docs[`${S}/cashBatches/CB-1002`].edits.length], [140, 1]);
  assert.strictEqual((await asRobot('adminCashBatch', { op: 'make', payNos: ['P-0015'] })).status, 403, 'Claude may not make a batch');
  // The statement: CB1001 with R150 (code and total: the app), R140 with no code (likely).
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  assert.deepStrictEqual([tieOf(L5).payNos, tieOf(L5).batch, tieOf(L5).how, tieOf(L5).rule], [['P-0011', 'P-0012'], 'CB-1001', 'app', 'batch-code']);
  assert.strictEqual(docs[`${S}/cashBatches/CB-1001`].status, 'tied');
  assert.ok(!tieOf(L6), 'total only: never by the app');
  const list = await adminCashBatches(as(B, {}));
  const open = list.batches.find((x) => x.no === 'CB-1002');
  assert.deepStrictEqual(open.likely.map((x) => [x.key, x.bank]), [[L6.key, 14000]]);
  assert.ok(list.cash.some((p) => p.no === 'P-0015' && !p.batch));
  const asked = await adminCashBatch(as(B, { op: 'ask', no: 'CB-1002', key: L6.key }));
  assert.ok(asked.waiting);
  await assert.rejects(adminFixDecide(as(B, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }));
  assert.deepStrictEqual([tieOf(L6).payNos, tieOf(L6).how, tieOf(L6).rule, docs[`${S}/cashBatches/CB-1002`].status], [['P-0013', 'P-0014'], 'admins', 'batch-total', 'tied']);
  await assert.rejects(adminCashBatch(as(B, { op: 'delete', no: 'CB-1002', reason: 'Wrong' })), /put the line back first/);
  // Put back opens the batch again; then it can be deleted, with a reason.
  await adminTiePutBack(as(B, { key: L6.key }));
  assert.strictEqual(docs[`${S}/cashBatches/CB-1002`].status, 'open');
  await adminCashBatch(as(B, { op: 'delete', no: 'CB-1002', reason: 'Paid in as two deposits' }));
  assert.strictEqual(docs[`${S}/cashBatches/CB-1002`].status, 'deleted');
  await adminCashBatch(as(B, { op: 'make', payNos: ['P-0013'], day: '2026-12-08' })); // its payments are free again
  moneyAsWas();
  const acts = pick('log').map((x) => x.action);
  for (const w of ['Cash batch made', 'Cash batch changed', 'Cash batch deleted', 'Asked a second admin']) assert.ok(acts.includes(w), w);
  assert.ok(!pick('log').some((x) => /CASH DEPOSIT|TOWN/.test(x.details)), 'no line words in the log');
});

test('ties to look at: super admins only, numbers only', async () => {
  await adminSetAutoTie(as(OWNER, { on: false, reason: 'Old ties first' }));
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  // An old one-tap tie (no how): L4 (a name, 2 days before) holds P-0002; L2 (BP0002, the paid date) is free.
  docs[`${S}/statementLines/${L4.key}`] = { key: L4.key, d: L4.d, desc: L4.desc, amount: 75, payNos: ['P-0004'], bp: 'BP-0004', by: 'Admin B' };
  docs[`${S}/statementLines/${L1.key}`] = { key: L1.key, d: L1.d, desc: L1.desc, amount: 75, payNos: ['P-0002'], bp: 'BP-0002', by: 'Admin B' };
  await assert.rejects(adminTiesToLook(as(B, {})), /Only a super admin/);
  const r = await adminTiesToLook(as(OWNER, {}));
  assert.deepStrictEqual(r.rows.map((x) => [x.no, x.tied.key, x.better.key, x.better.tiedTo]), [['P-0002', L1.key, L2.key, '']]);
  assert.ok(!/INVENTED|RECEIVED/.test(JSON.stringify(r)));
  assert.strictEqual((await asRobot('adminTiesToLook', {})).status, 403);
});
