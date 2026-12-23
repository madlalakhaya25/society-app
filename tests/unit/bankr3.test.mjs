// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.59.0, Bank vs app R3: the payer memory (learned only from approved ties, never certain on its own, forgotten by an admin, never
// readable by a browser or Claude, never logged), a member's cellphone number in the reference and what was read from the slip (both
// only "likely"), and Claude's tie suggestions in the same queue (Claude suggests with a reason; a person ticks and sends it; a different
// full admin approves; Claude never ties, asks or approves; never a tie to the asker's own membership). Pure rules first, then the
// server with the small in-memory store (memdb.mjs). Every name, cellphone number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { canRead } from '../../supabase/functions/api/lib/reads.js';
import { payerText, memoryKey, memoryLearn, memoryUnlearn, memoryForget, memoryMap } from '../../supabase/functions/api/lib/payers.js';
import { tieMatch, whoOf, cellsIn, payRow } from '../../supabase/functions/api/lib/tiematch.js';
import { adminSaveBankLines, adminBankGap, adminTieAsk, adminTiePutBack, adminAutoTie, cleanWhy } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminPayerForget, adminPayerMemory } from '../../supabase/functions/api/lib/adminpayers.js';
import { adminBankSplit } from '../../supabase/functions/api/lib/adminbankfix.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

/* ---------------- pure rules ---------------- */

test('the payer text: case, spaces, bank words, references and numbers out; the order of the words does not matter', () => {
  const same = ['IMMEDIATE PAYMENT CAPITEC T INVENTEDSON BP0042', 'Immediate Payment Received:  t   inventedson  ref 7731', 'Capitec INVENTEDSON T 0042', 'PAYSHAP PAYMENT RECEIVED Inventedson T 12/12/2026 R75.00'];
  assert.deepStrictEqual([...new Set(same.map(payerText))], ['INVENTEDSON T']);
  assert.strictEqual(memoryKey(payerText(same[0])), memoryKey('INVENTEDSON T'));
  assert.match(memoryKey('X Y'), /^pm[0-9a-f]{16}$/);
  // Nothing is learned from a line with no person's name in it (a reference, a bank, a surname alone, a cash deposit's town words).
  assert.deepStrictEqual(['PAYMENT RECEIVED BP0042', 'CAPITEC IMMEDIATE PAYMENT', 'PAYMENT INVENTEDSON', '0821234567'].map(payerText), ['', '', '', '']);
});

test('the memory learns each bank line once per member, unlearns a put-back line, and forgets a member for good', () => {
  let e = memoryLearn(null, { text: 'INVENTEDSON T', bp: 'BP-0001', line: 'L1', day: '2026-12-02' });
  assert.deepStrictEqual(e.bps['BP-0001'], { n: 1, first: '2026-12-02', last: '2026-12-02', lines: ['L1'] });
  assert.strictEqual(memoryLearn(e, { text: 'INVENTEDSON T', bp: 'BP-0001', line: 'L1', day: '2026-12-02' }), null, 'the same line counts once');
  e = memoryLearn(e, { text: 'INVENTEDSON T', bp: 'BP-0001', line: 'L2', day: '2026-12-09' });
  e = memoryLearn(e, { text: 'INVENTEDSON T', bp: 'BP-0002', line: 'L3', day: '2026-12-05' });
  assert.deepStrictEqual(memoryMap([e]).get('INVENTEDSON T'), [{ bp: 'BP-0001', n: 2, last: '2026-12-09' }, { bp: 'BP-0002', n: 1, last: '2026-12-05' }]);
  assert.strictEqual(memoryLearn(e, { text: '', bp: 'BP-0001', line: 'L9' }), null);
  assert.strictEqual(memoryLearn(e, { text: 'INVENTEDSON T', bp: 'nobody', line: 'L9' }), null);
  // Put back: the line no longer counts.
  const u = memoryUnlearn(e, 'L2', ['BP-0001']);
  assert.strictEqual(u.bps['BP-0001'].n, 1);
  assert.strictEqual(memoryUnlearn(e, 'L7', ['BP-0001']), null);
  // Forget: gone, and its lines never teach it again; a new line can.
  const f = memoryForget(e, 'BP-0002', 'Admin B');
  assert.deepStrictEqual([Object.keys(f.bps), f.forgot['BP-0002'].lines, f.forgot['BP-0002'].by], [['BP-0001'], ['L3'], 'Admin B']);
  assert.strictEqual(memoryLearn(f, { text: 'INVENTEDSON T', bp: 'BP-0002', line: 'L3', day: '2026-12-05' }), null);
  assert.strictEqual(memoryLearn(f, { text: 'INVENTEDSON T', bp: 'BP-0002', line: 'L4', day: '2026-12-20' }).bps['BP-0002'].n, 1);
  assert.strictEqual(memoryForget(f, 'BP-0002'), null);
});

let n = 0;
const L = (d, amount, desc) => ({ key: `L${String(++n).padStart(16, '0')}`, d, in: amount, desc });
const P = (no, bp, amount, paidOn, more = {}) => ({ no, bp, amount, paidOn, method: 'EFT', ...more });

test('payer memory: likely only, never certain on its own; certain only with the payment\'s own reference in the line too', () => {
  const memory = memoryMap([memoryLearn(null, { text: 'INVENTEDSON T', bp: 'BP-0001', line: 'Lx', day: '2026-11-02' })]);
  const l = L('2026-12-05', 75, 'IMMEDIATE PAYMENT T INVENTEDSON'), p = P('P-0001', 'BP-0001', 75, '2026-12-05');
  let r = tieMatch({ lines: [l], pays: [p], memory });
  assert.deepStrictEqual([r.certain.length, r.likely.length, r.likely[0].strong], [0, 1, true], 'the only pair, exact, same day: still only likely');
  assert.match(r.likely[0].why, /this payer paid for this member before \(1 tie\)$/);
  assert.deepStrictEqual(r.likely[0].mem, { key: memoryKey('INVENTEDSON T'), bp: 'BP-0001' });
  assert.ok(!JSON.stringify(r.likely).includes('INVENTEDSON'), 'the payer\'s words are not in a tie');
  // Without the memory: only the same amount on the same day (not ticked).
  r = tieMatch({ lines: [l], pays: [p] });
  assert.deepStrictEqual([r.likely.length, r.likely[0].strong], [1, false]);
  // The memory and the payment's own reference both in the line, the amount, the dates and nothing else: certain.
  const l2 = L('2026-12-06', 75, 'IMMEDIATE PAYMENT T INVENTEDSON REF 7731');
  r = tieMatch({ lines: [l2], pays: [P('P-0002', 'BP-0001', 75, '2026-12-06', { bankRef: 'REF 7731' })], memory });
  assert.deepStrictEqual([r.certain.length, r.certain[0].why], [1, 'Same amount, 0 days apart, this payer paid for this member before, and the reference on the slip is in the line']);
  // ...but not when a second payment could be the line.
  r = tieMatch({ lines: [l2], pays: [P('P-0002', 'BP-0001', 75, '2026-12-06', { bankRef: 'REF 7731' }), P('P-0003', 'BP-0001', 75, '2026-12-05')], memory });
  assert.strictEqual(r.certain.length, 0);
  // The reference alone (no memory) stays likely, as before.
  assert.strictEqual(tieMatch({ lines: [l2], pays: [P('P-0002', 'BP-0001', 75, '2026-12-06', { bankRef: 'REF 7731' })] }).certain.length, 0);
});

test('cellphone numbers: every South African format; the member as likely, never certain; never read as a BP number; never in a tie', () => {
  assert.deepStrictEqual(cellsIn('0821234567 · 082 123 4567 · 082-123-4567 · 0821 234 567 · 27821234567 · +27 82 123 4567 · +27821234567'), ['0821234567']);
  assert.deepStrictEqual(cellsIn('acc 1234567890123 and 08212345678 and BP 0042 0611112222'), ['0611112222']);
  const people = [{ bp: 'BP-0002', n: 'Nomsa', s: 'Madeup', c: '0821234567' }];
  const w = whoOf('PAYMENT RECEIVED 0821 234 567', { people });
  assert.deepStrictEqual([w.bps, w.cells], [[], ['BP-0002']], '"0821" is not BP-0821');
  const l = L('2026-12-03', 75, 'PAYMENT RECEIVED +27 82 123 4567'), p = P('P-0010', 'BP-0002', 75, '2026-12-03');
  const r = tieMatch({ lines: [l], pays: [p], people });
  assert.deepStrictEqual([r.certain.length, r.likely.length, r.likely[0].strong], [0, 1, true]);
  assert.match(r.likely[0].why, /the member's cellphone number in the reference$/);
  assert.ok(!/082|0821|4567/.test(JSON.stringify(r.likely)), 'no cellphone number in a tie');
  // One number for two members (a shared phone): lower, still likely for the one whose payment fits.
  const two = tieMatch({ lines: [l], pays: [p], people: [...people, { bp: 'BP-0003', c: '0821234567' }] });
  assert.match(two.likely[0].why, /several members/);
});

test('slip reads: the amount and a date within 3 days make it likely; ticked only when it is the only slip pair on both sides', () => {
  const pay = (no, bp, more) => payRow({ no, bp, amount: 150, paidOn: '2026-12-01', method: 'EFT', ...more });
  const l = L('2026-12-04', 150, 'PAYMENT RECEIVED SOMEBODY');
  const a = pay('P-0020', 'BP-0005', { proofRead: { amounts: [150], dates: ['2026-12-04'] } });
  let r = tieMatch({ lines: [l], pays: [a] });
  assert.deepStrictEqual([r.certain.length, r.likely.length, r.likely[0].strong], [0, 1, true]);
  assert.match(r.likely[0].why, /the amount and date read from the slip, and nothing else fits$/);
  // Claude's read counts too (not when Claude said it was unsure: low).
  const b = pay('P-0021', 'BP-0006', { robotRead: { amount: 150, date: '2026-12-06', confidence: 'high' } });
  assert.strictEqual(tieMatch({ lines: [l], pays: [b] }).likely[0].strong, true);
  assert.strictEqual(tieMatch({ lines: [l], pays: [pay('P-0022', 'BP-0006', { robotRead: { amount: 150, date: '2026-12-04', confidence: 'low' } })] }).likely[0]?.strong ?? false, false);
  // Two slips fit one line: shown, not ticked.
  r = tieMatch({ lines: [l], pays: [a, b] });
  assert.deepStrictEqual([r.likely.length, r.likely[0].strong], [1, false]);
  assert.match(r.likely[0].why, /another slip or line fits too/);
  // 4 days from the bank's date: not from the slip.
  const far = pay('P-0023', 'BP-0007', { proofRead: { amounts: [150], dates: ['2026-11-30'] } });
  assert.strictEqual(tieMatch({ lines: [l], pays: [far] }).likely.every((t) => !/slip/.test(t.why)), true);
  // The payer name Claude read on the slip is the same person as the bank line: the slip's name (likely, ticked).
  const nm = tieMatch({ lines: [L('2026-12-04', 150, 'IMMEDIATE PAYMENT T INVENTEDSON')], pays: [pay('P-0024', 'BP-0008', { robotRead: { payer: 'Thandi Inventedson', confidence: 'medium' } })] });
  assert.match(nm.likely[0].why, /the name or reference on the slip$/);
});

test('Claude\'s reason: numbers and plain words only, never a name or a cellphone number', () => {
  assert.deepStrictEqual(cleanWhy('same amount and date as the slip, ref 4471 on both'), { why: 'same amount and date as the slip, ref 4471 on both' });
  assert.match(cleanWhy('paid by Thandi Inventedson').error, /never a name/);
  for (const v of ['cellphone 0821234567', 'ref 082 123 4567', 'from +27 82 123 4567']) assert.match(cleanWhy(v).error, /never|may not hold a cellphone/, v);
  assert.ok(cleanWhy('ref 4471, R150 on 4 Dec, 1234567890123').why, 'other numbers are fine');
  assert.strictEqual(cleanWhy('').why, 'Claude read the statement and the slips');
});

/* ---------------- the server ---------------- */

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
const T1 = line('2026-12-02', 75, 'PAYMENT RECEIVED BP0001 T INVENTEDSON'); // certain for P-0001: the app ties it and learns the payer
const T2 = line('2026-12-12', 75, 'IMMEDIATE PAYMENT CAPITEC T INVENTEDSON'); // P-0005: likely, from the payer memory only
const CELL = line('2026-12-03', 75, 'PAYMENT RECEIVED 082 123 4567'); // P-0002: the member's cellphone number
const SLIP = line('2026-12-06', 150, 'PAYMENT RECEIVED SOMEBODY'); // P-0003: the slip's amount and date
const OWN = line('2026-12-07', 75, 'PAYMENT RECEIVED OWNERS FAMILY'); // P-0007 is the owner's own membership
const SPLIT = line('2026-12-10', 150, 'PAYMENT RECEIVED N MADEUPMOM'); // split for BP-0004 and BP-0006
const LINES = [T1, CELL, SLIP, OWN, SPLIT, T2].sort((a, b) => (a.d < b.d ? -1 : 1));
// The balances above were made in the order written; the statement lists them by date, so rebuild them in that order.
let run = 100000;
for (const l of LINES) { run += Math.round(l.in * 100); l.bal = run / 100; l.key = lineKey(l); }
const STATEMENT = { from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: run / 100, issues: [], lines: LINES.map(({ key, ...l }) => l) };
const pay = (no, bp, amount, paidOn, more = {}) => ({ no, bp, amount, paidOn, status: 'confirmed', method: 'EFT', ...more });
const PAYS = [pay('P-0001', 'BP-0001', 75, '2026-12-02'), pay('P-0002', 'BP-0002', 75, '2026-12-03'), pay('P-0003', 'BP-0003', 150, '2026-12-01', { proofRead: { amounts: [150], dates: ['2026-12-06'] } }),
  pay('P-0005', 'BP-0001', 75, '2026-12-12'), pay('P-0007', 'BP-0010', 75, '2026-12-07')];
const member = (bp) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', joinedAt: new Date('2026-10-01'), credit: 0, creditLog: [], calls: {}, regFee: { status: 'paid' } });

let docs;
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);
test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, bp: 'BP-0010', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0002', n: 'Nomsa', s: 'Madeup', c: '0821234567' }] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-01', to: '2026-11-30', opening: 900, closing: 1000 }] },
    ...Object.fromEntries(PAYS.map((p) => [`${S}/payments/${p.no}`, p])),
    ...Object.fromEntries(PAYS.map((p) => [`${S}/ledger/pay-${p.no}`, { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp }])),
  };
  for (const bp of ['BP-0001', 'BP-0002', 'BP-0003', 'BP-0004', 'BP-0006', 'BP-0010']) docs[`${S}/members/${bp}`] = member(bp);
  env.db = memDb(docs);
});
const likely = (g) => g.ties.filter((t) => t.tier === 'likely');

test('the app learns the payer from its certain tie; the next line of that payer is likely (two admins), never tied by itself', async () => {
  const r = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  assert.strictEqual(r.tied, 1, 'only T1 is certain');
  assert.deepStrictEqual(docs[`${S}/statementLines/${T1.key}`].payNos, ['P-0001']);
  const mem = pick('payerMemory');
  assert.deepStrictEqual(mem.map((m) => [m.text, Object.keys(m.bps), m.bps['BP-0001'].n]), [['INVENTEDSON T', ['BP-0001'], 1]]);
  const g = (await adminBankGap(as(B, {}))).gap;
  const t = likely(g).find((x) => x.keys.includes(T2.key));
  assert.deepStrictEqual([t.payNos, t.strong, t.mem], [['P-0005'], true, { key: memoryKey('INVENTEDSON T'), bp: 'BP-0001' }]);
  assert.ok(!docs[`${S}/statementLines/${T2.key}`], 'not tied by the app');
  // "Tie them now" does not tie it either.
  await adminAutoTie(as(B, {}));
  assert.ok(!docs[`${S}/statementLines/${T2.key}`]);
  // Claude reads the same gap without the memory's record and without any line's words.
  const rb = await asRobot('adminBankGap', {});
  assert.strictEqual(rb.status, 200);
  assert.ok(!/INVENTEDSON|SOMEBODY|MADEUP|082 123/.test(JSON.stringify(rb.body)), 'no words, no cellphone number');
  assert.ok(likely(rb.body.result.gap).every((x) => !x.mem), 'no memory record for Claude');
  // Logs: numbers only.
  assert.ok(!/INVENTEDSON|082 123|0821234567/.test(JSON.stringify(pick('log'))));
});

test('the payer memory: admins only (no browser, no member, no Claude); a full admin forgets a wrong member', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const key = memoryKey('INVENTEDSON T'), path = `${S}/payerMemory/${key}`;
  assert.strictEqual(await canRead({ email: B, email_verified: true }, path, docs[path]), false, 'not even a full admin\'s browser');
  assert.strictEqual(await canRead({ robot: true, email: 'robot:claude' }, path, docs[path]), false);
  assert.strictEqual(await canRead({ role: 'member', sid: SID, bp: 'BP-0001' }, path, docs[path]), false);
  for (const fn of ['adminPayerMemory', 'adminPayerForget']) assert.strictEqual((await asRobot(fn, { key, bp: 'BP-0001' })).status, 403, fn);
  const list = await adminPayerMemory(as(B, {}));
  assert.deepStrictEqual(list.rows.map((x) => [x.key, x.text, x.bps.map((b) => [b.bp, b.n])]), [[key, 'INVENTEDSON T', [['BP-0001', 1]]]]);
  const f = await adminPayerForget(as(C, { key, bp: 'BP-0001' }));
  assert.deepStrictEqual([f.bp, f.was], ['BP-0001', 1]);
  await assert.rejects(adminPayerForget(as(C, { key, bp: 'BP-0001' })), /does not remember/);
  const g = (await adminBankGap(as(B, {}))).gap;
  const t = likely(g).find((x) => x.keys.includes(T2.key));
  assert.ok(!t || (!t.mem && !t.strong), 'after Forget, only the same amount on the same day (not ticked)');
  assert.deepStrictEqual(docs[`${S}/statementLines/${T1.key}`].payNos, ['P-0001'], 'the tie it learned from stays');
  const logs = JSON.stringify(pick('log'));
  assert.match(logs, /Payer memory forgotten/);
  assert.ok(!/INVENTEDSON/.test(logs));
});

test('Put back: the line no longer counts in the memory', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const path = `${S}/payerMemory/${memoryKey('INVENTEDSON T')}`;
  assert.strictEqual(docs[path].bps['BP-0001'].n, 1);
  await adminTiePutBack(as(B, { key: T1.key }));
  assert.deepStrictEqual(docs[path].bps, {});
  const g = (await adminBankGap(as(B, {}))).gap;
  assert.ok(likely(g).every((t) => !t.mem), 'nothing is suggested from it any more');
});

test('cellphone and slip: likely, ticked, with plain reasons; never certain', async () => {
  const r = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  assert.ok(!docs[`${S}/statementLines/${CELL.key}`] && !docs[`${S}/statementLines/${SLIP.key}`], 'never tied by the app');
  const g = (await adminBankGap(as(B, {}))).gap;
  const c = likely(g).find((x) => x.keys.includes(CELL.key)), s = likely(g).find((x) => x.keys.includes(SLIP.key));
  assert.deepStrictEqual([c.payNos, c.strong, s.payNos, s.strong], [['P-0002'], true, ['P-0003'], true]);
  assert.match(c.why, /cellphone number in the reference/);
  assert.match(s.why, /amount and date read from the slip/);
  assert.ok(r.tied === 1);
});

test('Claude suggests ties with a reason, into the same queue; a person sends them; a different full admin approves; the memory learns', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  // Claude: a suggestion with a reason is kept on the line; a reason with a name is refused; nothing is asked or tied.
  let r = await asRobot('adminTieAsk', { ties: [{ keys: [T2.key], payNos: ['P-0005'], why: 'same amount and date, same payer as P-0001 on 2 Dec' }, { keys: [CELL.key], payNos: ['P-0002'], why: 'cellphone of Nomsa' }] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual([r.body.result.suggested, r.body.result.refused.length], [1, 1]);
  assert.match(r.body.result.refused[0].why, /never a name/);
  assert.ok(!JSON.stringify(r.body).includes('Nomsa'), 'the refusal does not repeat the words');
  assert.deepStrictEqual(docs[`${S}/bankLines/${T2.key}`].suggest.why, 'same amount and date, same payer as P-0001 on 2 Dec');
  assert.ok(!pick('fixes').length && !docs[`${S}/statementLines/${T2.key}`], 'Claude never asks or ties');
  // Claude cannot tie, ask for a person, approve, put back or tie certain lines.
  for (const fn of ['adminAutoTie', 'adminTiePutBack', 'adminFixDecide', 'adminBankGroup', 'adminBankSplit', 'adminDecidePayment']) {
    assert.strictEqual((await asRobot(fn, { key: T2.key, keys: [T2.key, CELL.key], payNo: 'P-0005', no: 'F-0001', decision: 'confirmed' })).status, 403, fn);
  }
  const g = await adminBankGap(as(B, {}));
  assert.deepStrictEqual(g.suggest.map((s) => [s.keys, s.payNos, s.why]), [[[T2.key], ['P-0005'], 'same amount and date, same payer as P-0001 on 2 Dec']]);
  // A person sends it (with the app's own likely tie for the slip) as the two-admin tie; never their own membership's payment.
  const asked = await adminTieAsk(as(OWNER, { ties: [{ keys: [T2.key], payNos: ['P-0005'] }, { keys: [OWN.key], payNos: ['P-0007'] }], reason: 'Bank vs app, Claude suggested' }));
  assert.ok(asked.waiting);
  assert.deepStrictEqual(asked.refused.map((x) => x.why), ['P-0007: BP-0010 is your own membership, so you cannot tie a bank line for it. A different admin must do it.']);
  await assert.rejects(adminFixDecide(as(OWNER, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const ok = await adminFixDecide(as(C, { no: asked.no, decision: 'confirmed' }));
  assert.deepStrictEqual([ok.result.tied, docs[`${S}/statementLines/${T2.key}`].how], [1, 'admins']);
  // The memory counts the second approved line of that payer.
  assert.strictEqual(docs[`${S}/payerMemory/${memoryKey('INVENTEDSON T')}`].bps['BP-0001'].n, 2);
  // Approved, the suggestion leaves the queue.
  assert.deepStrictEqual((await adminBankGap(as(B, {}))).suggest, []);
  // The owner's own payment: a different admin may send it, and the owner cannot approve it.
  const other = await adminTieAsk(as(B, { ties: [{ keys: [OWN.key], payNos: ['P-0007'] }], reason: 'Bank vs app' }));
  await assert.rejects(adminFixDecide(as(OWNER, { no: other.no, decision: 'confirmed' })), /your own membership/);
});

test('a split line teaches the memory each member once their payment is confirmed by a different admin', async () => {
  await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const s = await adminBankSplit(as(B, { key: SPLIT.key, parts: [{ bp: 'BP-0004', amount: 75 }, { bp: 'BP-0006', amount: 75 }] }));
  assert.deepStrictEqual(s.payNos.map((no) => docs[`${S}/payments/${no}`].lineKeys), [[SPLIT.key], [SPLIT.key]]);
  const key = `${S}/payerMemory/${memoryKey('MADEUPMOM N')}`;
  assert.ok(!docs[key], 'nothing learned while the payments wait for a check');
  await adminDecidePayment(as(C, { no: s.payNos[0], decision: 'confirmed' }));
  assert.deepStrictEqual(Object.keys(docs[key].bps), ['BP-0004']);
  await adminDecidePayment(as(C, { no: s.payNos[1], decision: 'confirmed' }));
  assert.deepStrictEqual(Object.keys(docs[key].bps).sort(), ['BP-0004', 'BP-0006']);
  assert.ok(!/MADEUPMOM/.test(JSON.stringify(pick('log'))));
});

test('a buddy\'s payment teaches the memory nothing (someone who helped once is not the member\'s payer)', async () => {
  docs[`${S}/payments/P-0001`] = { ...docs[`${S}/payments/P-0001`], buddy: { link: 'invented' } };
  const r = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  assert.strictEqual(r.tied, 1, 'the line is still tied');
  assert.deepStrictEqual(pick('payerMemory'), []);
});
