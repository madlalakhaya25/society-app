// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app on the server, with the small in-memory store (memdb.mjs): saving a statement keeps every line (refused when the
// lines do not add up), the app ties the certain lines and Put back undoes one for good, likely ties are asked at once and approved by
// a different full admin (made once), Claude only suggests, one key per bank line (a deposit's line is never tied to another payment),
// and the one-time key on old deposits has a dry run and is safe to run twice. All names, numbers and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminSaveBankLines, adminBankGap, adminAutoTie, adminTieAsk, adminTiePutBack, adminBankKeys, nightAutoTie, cleanTies } from '../../supabase/functions/api/lib/adminbankgap.js';
import { depositId } from '../../supabase/functions/api/lib/banklines.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', B = 'b@test.local', C = 'c@test.local';
const KEY = 'unit-test-robot-key-not-a-secret-0123456789';
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
async function asRobot(fn, data) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) }));
  return { status: r.status, body: await r.json() };
}

// A made-up statement: 1 to 20 December, R1,000.00 to start.
let bal = 100000;
const line = (d, inn, out, fee, desc) => { bal += Math.round(inn * 100) - Math.round(out * 100) - Math.round(fee * 100); const l = { d, in: inn, out, fee, bal: bal / 100, desc }; return { ...l, key: lineKey(l) }; };
const L1 = line('2026-12-02', 75, 0, 0, 'PAYMENT RECEIVED BP0001 INVENTED'); // certain for P-0001
const L2 = line('2026-12-03', 75, 0, 0, 'PAYMENT RECEIVED N INVENTEDNAME'); // likely for P-0002 (the name)
const L3 = line('2026-12-04', 80, 0, 5, 'CASH DEPOSIT BP0003 TOWN'); // certain for P-0003 (R5 cash)
const L4 = line('2026-12-05', 75, 0, 0, 'PAYMENT RECEIVED BP0004'); // recorded as a deposit for P-0004
const L5 = line('2026-12-06', 0, 400, 0, 'TRANSFER PRINTING'); // money out
const LINES = [L1, L2, L3, L4, L5];
const STATEMENT = { from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: bal / 100, issues: [], lines: LINES.map(({ key, ...l }) => l) };
const pay = (no, bp, amount, paidOn, status = 'confirmed') => ({ no, bp, amount, paidOn, status, method: 'EFT' });
const entry = (p) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp });
const PAYS = [pay('P-0001', 'BP-0001', 75, '2026-12-02'), pay('P-0002', 'BP-0002', 75, '2026-12-04'), pay('P-0003', 'BP-0003', 75, '2026-12-04'), pay('P-0004', 'BP-0004', 75, '2026-12-05')];

let docs;
test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  const dep = await depositId(L4);
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, bp: 'BP-0010', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0002', n: 'Nomsa', s: 'Inventedname' }] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-01', to: '2026-11-30', opening: 900, closing: 1000 }] },
    ...Object.fromEntries(PAYS.map((p) => [`${S}/payments/${p.no}`, p])),
    ...Object.fromEntries(PAYS.map((p) => [`${S}/ledger/pay-${p.no}`, entry(p)])),
    // Recorded from the statement before 2.56.0: the old id, no lineKey.
    [`${S}/deposits/${dep}`]: { id: dep, date: L4.d, desc: L4.desc, amount: 75, status: 'assigned', bp: 'BP-0004', payNo: 'P-0004' },
  };
  env.db = memDb(docs);
});
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);

test('saving a statement: refused when the lines do not add up; kept once, with its record; the warning stays', async () => {
  const bad = { ...STATEMENT, lines: STATEMENT.lines.map((l, i) => (i === 1 ? { ...l, in: 76 } : l)) };
  await assert.rejects(adminSaveBankLines(as(B, { statement: bad })), /Line 2 \(2026-12-03\) does not add up/);
  assert.strictEqual(pick('bankLines').length, 0, 'nothing kept');
  await assert.rejects(adminSaveBankLines(as(B, { statement: { ...STATEMENT, issues: ['a row'] } })), /could not be read exactly/);
  const r = await adminSaveBankLines(as(B, { statement: { ...STATEMENT, opening: 1000 } }));
  assert.deepStrictEqual([r.lines, r.saved, r.warnings, r.tied], [5, 5, [], 2]);
  assert.deepStrictEqual(docs[`${S}/bankStatements/2026-12-01_2026-12-20`].keys, LINES.map((l) => l.key));
  // Saved again: nothing new, nothing tied twice.
  const again = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  assert.deepStrictEqual([again.saved, again.tied], [0, 0]);
  // Does not carry on: the warning is still given.
  docs[`${S}/stats/statements`].list[0].closing = 999;
  assert.match((await adminSaveBankLines(as(B, { statement: STATEMENT }))).warnings[0], /Opening balance R1,000 does not match the closing balance R999 /);
  // The log has numbers only, never the words of a line.
  assert.ok(!pick('log').some((x) => /INVENTED|PRINTING|TOWN/.test(x.details)), 'no line words in the log');
  // Claude cannot save a statement.
  const rb = await asRobot('adminSaveBankLines', { statement: STATEMENT });
  assert.strictEqual(rb.status, 403);
});

test('the app ties the certain lines (logged "by the app"); Put back undoes one and the app never ties it again', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const t1 = docs[`${S}/statementLines/${L1.key}`], t3 = docs[`${S}/statementLines/${L3.key}`];
  assert.deepStrictEqual([t1.payNos, t1.how, t1.by, t3.payNos], [['P-0001'], 'app', 'The app', ['P-0003']]);
  assert.ok(!docs[`${S}/statementLines/${L2.key}`], 'the name alone is only likely');
  assert.ok(!docs[`${S}/statementLines/${L4.key}`], 'a line recorded as a deposit is not tied again');
  assert.ok(pick('log').some((x) => x.action === 'Bank lines tied by the app' && /^2 lines \(R155\.00\): the amount, the BP number or a linked payer, and the dates agree, and nothing else fits/.test(x.details)));
  // A tie never moves money: the payments and the ledger are as they were.
  assert.deepStrictEqual(PAYS.map((p) => docs[`${S}/payments/${p.no}`].status), ['confirmed', 'confirmed', 'confirmed', 'confirmed']);
  assert.strictEqual(pick('ledger').length, 4);
  const back = await adminTiePutBack(as(C, { key: L1.key }));
  assert.deepStrictEqual(back.was, ['P-0001']);
  assert.ok(!docs[`${S}/statementLines/${L1.key}`] && docs[`${S}/bankLines/${L1.key}`].noAuto);
  assert.deepStrictEqual((await adminAutoTie(as(B, {}))).tied, 0, 'never tied by the app again');
  assert.deepStrictEqual((await nightAutoTie(SID)).tied, 0);
  // On the screen it is now likely, for two admins.
  const g = (await adminBankGap(as(B, {}))).gap;
  assert.ok(g.groups.find((x) => x.id === 'likely').rows.some((r) => r.keys.includes(L1.key)));
  assert.strictEqual((await asRobot('adminTiePutBack', { key: L3.key })).status, 403, 'Claude cannot put a line back');
});

test('2.99.4: Put back by payment number: a line a person tied, whose amounts agree, is in no group', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const at = `${S}/statementLines/${L1.key}`;
  docs[at] = { ...docs[at], payNos: ['P-0001', 'P-0002'], by: 'Admin', how: undefined }; delete docs[at].how;
  const before = JSON.stringify(docs[at]);
  const dry = (await adminTiePutBack(as(C, { no: 'P-0001', dryRun: true }))).dry;
  assert.deepStrictEqual([dry.key, dry.d, dry.payNos], [L1.key, docs[at].d, ['P-0001', 'P-0002']], 'it names every payment on the line');
  assert.strictEqual(JSON.stringify(docs[at]), before, 'the dry run writes nothing');
  await assert.rejects(adminTiePutBack(as(C, { no: 'P-0099', dryRun: true })), /No bank line is tied to P-0099/);
  await assert.rejects(adminTiePutBack(as(C, { no: 'x' })), /Payment not found/);
  docs[at].pendingTopUp = 'P-0050';
  await assert.rejects(adminTiePutBack(as(C, { no: 'P-0001' })), /held for top-up P-0050/);
  delete docs[at].pendingTopUp;
  assert.strictEqual((await asRobot('adminTiePutBack', { no: 'P-0001' })).status, 403, 'Claude cannot');
  assert.deepStrictEqual((await adminTiePutBack(as(C, { no: 'P-0001' }))).was, ['P-0001', 'P-0002']);
  assert.ok(!docs[at] && docs[`${S}/bankLines/${L1.key}`].noAuto, 'free again, and never tied to them by the app');
  assert.deepStrictEqual(docs[`${S}/bankLines/${L1.key}`].noAutoWith, ['P-0001', 'P-0002']);
});

test('the screen: the headline and the groups add up to the gap; Claude reads numbers only', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const r = await adminBankGap(as(B, {}));
  const g = r.gap;
  assert.strictEqual(g.sum, g.apart);
  assert.strictEqual(g.groups.reduce((t, x) => t + x.net, 0), g.apart);
  assert.match(g.head.text, /^The bank has R[\d,]+\.\d\d more, the app has R[\d,]+\.\d\d more · Bank R[\d,]+\.\d\d · App R[\d,]+\.\d\d$/); // 2.103.0: both sides
  assert.strictEqual(g.sides.bankMore - g.sides.appMore + g.sides.explained, g.apart);
  assert.deepStrictEqual(r.statements.map((x) => [x.id, x.lines]), [['2026-12-01_2026-12-20', 5], ['2026-11-01_2026-11-30', 0]]);
  assert.ok(g.groups.find((x) => x.id === 'outBank'), 'the R400 transfer is money out not in the ledger');
  const rb = await asRobot('adminBankGap', {});
  assert.strictEqual(rb.status, 200, JSON.stringify(rb.body));
  assert.ok(!/INVENTED|PRINTING|TOWN/.test(JSON.stringify(rb.body)), 'no line words for Claude');
});

test('likely ties: one admin asks for many at once, a different full admin approves in one tap; never the asker; made once', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const g = (await adminBankGap(as(B, {}))).gap;
  const likely = g.ties.filter((t) => t.tier === 'likely');
  assert.deepStrictEqual(likely.map((t) => [t.keys, t.payNos]), [[[L2.key], ['P-0002']]]);
  // A tie that is not right: a payment that already has a bank line.
  const asked = await adminTieAsk(as(B, { ties: [{ keys: likely[0].keys, payNos: likely[0].payNos }, { keys: [L5.key], payNos: ['P-0001'] }], reason: 'Bank statement 1 to 20 Dec' }));
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.deepStrictEqual([asked.asked, asked.refused.map((x) => x.why)], [1, ['P-0001: only money-in lines are tied to payments']]);
  assert.ok(!docs[`${S}/statementLines/${L2.key}`], 'nothing until a second admin approves');
  await assert.rejects(adminFixDecide(as(B, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const ok = await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }));
  assert.deepStrictEqual([ok.done, ok.result.tied], [true, 1]);
  const t = docs[`${S}/statementLines/${L2.key}`];
  assert.deepStrictEqual([t.payNos, t.how, t.by, t.approvedBy], [['P-0002'], 'admins', 'Admin B, approved by Admin C', 'Admin C']);
  assert.ok(docs[`${S}/fixRuns/${asked.no}`], 'made once (fixOnce)');
  // Asked again: refused, the line is tied already.
  await assert.rejects(adminTieAsk(as(B, { ties: [{ keys: [L2.key], payNos: ['P-0002'] }], reason: 'Again' })), /already tied or has a note/);
  assert.match(cleanTies([{ keys: [L1.key], payNos: ['P-0001'] }, { keys: [L1.key], payNos: ['P-0002'] }]).error, /in two ties/);
});

test('Claude only suggests (kept on the line); it cannot ask, approve or tie', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const r = await asRobot('adminTieAsk', { ties: [{ keys: [L2.key], payNos: ['P-0002'] }] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.result.suggested, 1);
  assert.deepStrictEqual(docs[`${S}/bankLines/${L2.key}`].suggest.payNos, ['P-0002']);
  assert.ok(!pick('fixes').length && !docs[`${S}/statementLines/${L2.key}`], 'no fix asked, nothing tied');
  for (const fn of ['adminFixDecide', 'adminAutoTie', 'adminBankKeys']) assert.strictEqual((await asRobot(fn, { no: 'F-0001', decision: 'confirmed' })).status, 403, fn);
  // 2.59.0: with the whole tie (its lines) and Claude's reason (a plain one when Claude gave none).
  assert.deepStrictEqual((await adminBankGap(as(B, {}))).suggest, [{ key: L2.key, keys: [L2.key], payNos: ['P-0002'], by: 'Claude for Owner', why: 'Claude read the statement and the slips' }]);
});

test('one key per bank line: a deposit recorded from a line keeps it from being tied to another payment', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  await assert.rejects(adminTieAsk(as(B, { ties: [{ keys: [L4.key], payNos: ['P-0002'] }], reason: 'Wrong one' })), /recorded as another payment/);
  // On the screen the deposit's line is tied to its payment (the old key is read too).
  const g = (await adminBankGap(as(B, {}))).gap;
  assert.ok(!g.groups.some((x) => x.rows.some((r) => r.keys.includes(L4.key))), 'tied to P-0004, nothing left over');
});

test('old deposits get their line key: a dry run first (a count, nothing saved), then safe to run twice', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const dep = await depositId(L4);
  await assert.rejects(adminBankKeys(as(B, { dry: true })), /Only a super admin/);
  const dry = await adminBankKeys(as(OWNER, { dry: true }));
  assert.deepStrictEqual([dry.dry, dry.add, dry.have, dry.left], [true, 1, 0, 0]);
  assert.ok(!docs[`${S}/deposits/${dep}`].lineKey, 'the dry run saves nothing');
  const run = await adminBankKeys(as(OWNER, {}));
  assert.deepStrictEqual([run.added, docs[`${S}/deposits/${dep}`].lineKey], [1, L4.key]);
  const twice = await adminBankKeys(as(OWNER, {}));
  assert.deepStrictEqual([twice.added, twice.have], [0, 1], 'running it again changes nothing');
  assert.strictEqual(docs[`${S}/deposits/${dep}`].id, dep, 'the deposit keeps its own id');
});
