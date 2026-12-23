// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.42.1: money-out bank lines that together make up one other money entry (booked by hand as one entry in Record other money) are
// already in the ledger. They are matched when read (moneyout.js inLedger: a small, bounded, always-the-same search; the lines add up
// to the entry exactly, to the cent; a line belongs to one entry only), never suggested or booked again (by a person or by Claude),
// not counted by the nightly statement check, and shown under All clear in Fix the money. With the small in-memory store (memdb.mjs).
// All names, numbers, dates and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminSaveOutLines, adminBookOutSuggest, adminBookOut } from '../../supabase/functions/api/lib/adminmoneyout.js';
import { adminFixMoney } from '../../supabase/functions/api/lib/adminfixmoney.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { CHECKS } from '../../supabase/functions/api/lib/nightcheck.js';
import * as mo from '../../supabase/functions/api/lib/moneyout.js';
import * as fm from '../../supabase/functions/api/lib/fixmoney.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', B = 'b@test.local';
const KEY = 'unit-test-robot-key-not-a-secret-0123456789';

// Made-up statement lines: four on 23 Nov that make R11,000, three on 26 Nov that make R3,000, a R400 line matched by one entry
// on its own, and a R750 cost nobody booked.
let bal = 60000;
const L = (d, out, fee = 0) => { bal = Math.round((bal - out - fee) * 100) / 100; const l = { d, in: 0, out, fee, bal, desc: 'TRANSFER MADE UP' }; return { ...l, key: lineKey(l) }; };
const A1 = L('2026-11-23', 2500), A2 = L('2026-11-23', 2500), A3 = L('2026-11-23', 1000), A4 = L('2026-11-23', 5000);
const B1 = L('2026-11-26', 1000), B2 = L('2026-11-26', 1000), B3 = L('2026-11-26', 1000, 2.5);
const ONE = L('2026-12-02', 400), FREE = L('2026-12-09', 750);
const FOUR = [A1, A2, A3, A4], THREE = [B1, B2, B3];
const LINES = [...FOUR, ...THREE, ONE, FREE];
const other = (no, amount, day, more = {}) => ({ no, dir: 'out', amount, day, status: 'confirmed', reason: 'Invented costs', ...more });
const M4 = other('M-0004', 11000, '2026-11-23'), M5 = other('M-0005', 3000, '2026-11-26'), M6 = other('M-0006', 400, '2026-12-03');
const OTHERS = [M4, M5, M6];
const keysOf = (g) => [...g.keys].sort();
const sorted = (ls) => ls.map((l) => l.key).sort();

/* ---------------- the pure rules ---------------- */

test('4 lines that add up to one entry are matched; 3 lines are matched; one line still matches one entry as before', () => {
  const k = mo.inLedger(LINES, { others: OTHERS });
  assert.deepStrictEqual(k.groups.map((g) => [g.no, g.amount, g.day, g.keys.length]), [['M-0004', 11000, '2026-11-23', 4], ['M-0005', 3000, '2026-11-26', 3]]);
  assert.deepStrictEqual(keysOf(k.groups[0]), sorted(FOUR));
  assert.deepStrictEqual(keysOf(k.groups[1]), sorted(THREE), 'the R1,000 lines of 26 Nov, not the one of 23 Nov (3 days away)');
  assert.strictEqual(k.single.get(ONE.key).no, 'M-0006', 'one line of the same amount within 3 days, as in 2.41.0');
  assert.ok(!k.byKey.has(FREE.key) && !k.single.has(FREE.key));
  assert.strictEqual(mo.inLedgerWords(k.groups[0]), 'Already in the ledger as M-0004 (R11,000, 4 bank lines)');
  // The same answer whatever order the lines and entries come in.
  const again = mo.inLedger([...LINES].reverse(), { others: [...OTHERS].reverse() });
  assert.deepStrictEqual(again.groups.map(keysOf), k.groups.map(keysOf));
  // What each line is now: the 7 are other money already recorded; only the R750 is open.
  const st = mo.outState(LINES, { others: OTHERS });
  assert.deepStrictEqual([st.total, st.other, st.open.map((p) => [p.d, p.part, p.amount])], [10, 8, [['2026-11-26', 'fee', 2.5], ['2026-12-09', 'out', 750]]]);
  assert.deepStrictEqual(st.groups, [{ no: 'M-0004', amount: 11000, day: '2026-11-23', lines: 4 }, { no: 'M-0005', amount: 3000, day: '2026-11-26', lines: 3 }]);
  // Before 2.42.1 these 7 lines (R14,000) looked open.
  const old = mo.outState(LINES, { others: [M6] });
  assert.deepStrictEqual([old.open.filter((p) => p.part === 'out').length, old.groups], [8, []]);
});

test('a sum off by R1 (or by 1 cent) is not matched; lines more than 3 days away, booked, or confirmed elsewhere are not used', () => {
  const off = mo.inLedger(LINES, { others: [{ ...M4, amount: 11001 }, { ...M5, amount: 2999 }] });
  assert.deepStrictEqual(off.groups, []);
  assert.deepStrictEqual(mo.inLedger(LINES, { others: [{ ...M4, amount: 11000.01 }] }).groups, []);
  assert.strictEqual(mo.outState(LINES, { others: [{ ...M4, amount: 11001 }] }).open.filter((p) => p.part === 'out' && p.d === '2026-11-23').length, 4);
  // An entry 4 days after the lines is too far; one waiting for a second admin, or money in, is not in the ledger.
  assert.deepStrictEqual(mo.inLedger(FOUR, { others: [{ ...M4, day: '2026-11-27' }] }).groups, []);
  assert.deepStrictEqual(mo.inLedger(FOUR, { others: [{ ...M4, status: 'to-check' }, { ...M5, dir: 'in' }] }).groups, []);
  assert.strictEqual(mo.inLedger(FOUR, { others: [{ ...M4, day: '2026-11-26' }] }).groups.length, 1, 'within 3 days of the entry is enough');
  // A line already booked from the statement is not used again.
  const booked = FOUR.map((l, i) => (i === 0 ? { ...l, booked: { out: 'cost-00000000' } } : l));
  assert.deepStrictEqual(mo.inLedger(booked, { others: [M4] }).groups, []);
  // A line that is a payment to a family (marked paid, with its fee) is never part of other money.
  const pay = { no: 'C-0009', n: 0, amount: 2450, fee: 50, day: '2026-11-23', words: 'the payment to the family for C-0009' };
  assert.deepStrictEqual(mo.inLedger(FOUR, { others: [M4], payouts: [pay] }).groups, []);
});

test('one line can never be used by two entries', () => {
  // Three R1,000 lines and two R2,000 entries on the same day: the first entry takes two lines; one is left, not enough for the second.
  const k = mo.inLedger(THREE, { others: [other('M-0011', 2000, '2026-11-26'), other('M-0012', 2000, '2026-11-26')] });
  assert.deepStrictEqual(k.groups.map((g) => [g.no, g.keys.length]), [['M-0011', 2]]);
  const st = mo.outState(THREE, { others: [other('M-0011', 2000, '2026-11-26'), other('M-0012', 2000, '2026-11-26')] });
  assert.deepStrictEqual(st.open.filter((p) => p.part === 'out').length, 1);
  // With R11,000 and R3,000 both 3 days from the 26 Nov lines, every line is still in one group only.
  const all = mo.inLedger(LINES, { others: OTHERS });
  const used = all.groups.flatMap((g) => g.keys);
  assert.strictEqual(new Set(used).size, used.length);
  // A line matched on its own is not used for a group either: R400 = M-0006, so M-0013 (R1,400) cannot take it with R1,000.
  const lone = mo.inLedger([ONE, L('2026-12-02', 1000)], { others: [M6, other('M-0013', 1400, '2026-12-02')] });
  assert.deepStrictEqual([lone.single.size, lone.groups], [1, []]);
});

test('the search is bounded and always the same', () => {
  assert.deepStrictEqual(mo.sumTo([250000, 250000, 100000, 500000], 1100000), [0, 1, 2, 3]);
  assert.deepStrictEqual(mo.sumTo([100000, 100000, 100000], 300000), [0, 1, 2]);
  assert.strictEqual(mo.sumTo([300000], 300000), null, 'one line is not a group (it is matched on its own)');
  assert.strictEqual(mo.sumTo([100, 100], 300), null);
  assert.strictEqual(mo.sumTo([0, 100, 200], 300), null, 'amounts must be whole cents above 0');
  assert.strictEqual(mo.sumTo(Array(9).fill(100), 900), null, `at most ${mo.GROUP_MAX} lines in one entry`);
  assert.deepStrictEqual(mo.sumTo(Array(8).fill(100), 800), [0, 1, 2, 3, 4, 5, 6, 7]);
  // 24 lines that never add up: it stops after GROUP_STEPS tries, with no answer.
  const t0 = Date.now();
  assert.strictEqual(mo.sumTo(Array.from({ length: 24 }, (_, i) => 1000 + i * 2), 10001), null);
  assert.ok(Date.now() - t0 < 1000);
  assert.strictEqual(mo.sumTo([100, 200, 300], 300, { steps: 1 }), null, 'out of tries: no answer, never a guess');
});

test('a booking that names a line already in the ledger is gone, with the entry; one matched on its own is by hand as before', () => {
  const lines = new Map(LINES.map((l) => [l.key, l]));
  const f = { lines, requests: new Map(), others: OTHERS, payouts: [], entries: new Set() };
  const cost = (l, amount = l.out) => mo.cleanRow({ kind: 'cost', lineKey: l.key, amount, reason: 'society cost' }).row;
  const c = mo.rowCheck(cost(A4), f);
  assert.deepStrictEqual([c.state, c.why], ['gone', `Already in the ledger as M-0004 (R11,000, 4 bank lines): bank line ${mo.shortKey(A4.key)} (2026-11-23, R5,000) is one of them, so it is never booked again`]);
  assert.match(mo.rowCheck(cost(B1), f).why, /^Already in the ledger as M-0005 \(R3,000, 3 bank lines\)/);
  // Bank charges that name a line's money out are refused too; its fee column is the bank's charge and can still be booked.
  const chg = (part) => mo.cleanRow({ kind: 'charges', month: '2026-11', lines: [{ key: B3.key, part }], amount: part === 'fee' ? 2.5 : 1000, reason: 'bank charges' }).row;
  assert.strictEqual(mo.rowCheck(chg('out'), f).state, 'gone');
  assert.strictEqual(mo.rowCheck(chg('fee'), f).state, 'ok');
  // Unchanged: one line of the same amount as other money nearby is by hand; a line nobody booked is OK.
  assert.match(mo.rowCheck(cost(ONE), f).why, /^M-0006 is R400 money out on 2026-12-03 already: it may be this money/);
  assert.strictEqual(mo.rowCheck(cost(FREE), f).state, 'ok');
  // planRows leaves them out of what can be asked.
  const plan = mo.planRows([cost(A1), cost(B2), cost(FREE)], f);
  assert.deepStrictEqual([plan.ok.map((r) => r.items[0].key), plan.gone.length], [[FREE.key], 2]);
});

test('Fix the money: the words under All clear', () => {
  assert.strictEqual(fm.inLedgerLine([{ no: 'M-0004', amount: 11000, lines: 4 }, { no: 'M-0005', amount: 3000, lines: 3 }]),
    'Already in the ledger: M-0004 R11,000 (4 bank lines), M-0005 R3,000 (3 bank lines)');
  assert.strictEqual(fm.inLedgerLine([]), '');
  assert.strictEqual(fm.inLedgerLine(undefined), '');
  const o = fm.overview({ dries: { moneyOut: { counts: { open: 0, lines: 7, inLedger: [{ no: 'M-0004', amount: 11000, day: '2026-11-23', lines: 4 }, { no: 'M-0005', amount: 3000, day: '2026-11-26', lines: 3 }] } } } });
  assert.deepStrictEqual([o.tools, o.clear, o.clearNotes], [[], ['Money out not in the ledger'], ['Already in the ledger: M-0004 R11,000 (4 bank lines), M-0005 R3,000 (3 bank lines)']]);
  // Other money-out lines still open: the tool shows them, and the grouped lines are still named as clear.
  const busy = fm.overview({ dries: { moneyOut: { counts: { open: 1, openTotal: 750, lines: 9, inLedger: [{ no: 'M-0004', amount: 11000, lines: 4 }] } } } });
  assert.deepStrictEqual([busy.tools.map((t) => [t.id, t.count]), busy.clearNotes], [[['moneyOut', 1]], ['Already in the ledger: M-0004 R11,000 (4 bank lines)']]);
});

/* ---------------- the server, with the in-memory store ---------------- */

let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
async function asRobot(fn, data) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) }));
  return { status: r.status, body: await r.json() };
}
const sent = (l) => ({ d: l.d, in: l.in, out: l.out, fee: l.fee, bal: l.bal, desc: l.desc, key: l.key });
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);

test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, bp: 'BP-0010', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-03', to: '2026-12-20', opening: 60000, closing: bal }] },
    ...Object.fromEntries(OTHERS.map((o) => [`${S}/others/${o.no}`, o])),
  };
  env.db = memDb(docs);
  await adminSaveOutLines(as(B, { lines: LINES.map(sent) }));
});

test('a matched line is refused as a cost by the server, for a super admin and for Claude (book-out), with a plain reason', async () => {
  const mine = await adminBookOutSuggest(as(OWNER, { rows: [{ kind: 'cost', lineKey: A2.key, amount: 2500, reason: 'Printing' }, { kind: 'cost', lineKey: FREE.key, amount: 750, reason: 'Venue for the meeting' }] }));
  assert.deepStrictEqual(mine.refused.map((x) => [x.i, x.why]), [[0, `Already in the ledger as M-0004 (R11,000, 4 bank lines): bank line ${mo.shortKey(A2.key)} (2026-11-23, R2,500) is one of them, so it is never booked again.`]]);
  assert.strictEqual(mine.saved.length, 1, 'the line nobody booked can still be suggested');
  const r = await asRobot('adminBookOutSuggest', { rows: [
    { kind: 'cost', lineKey: B3.key, amount: 1000, reason: 'society cost' },
    { kind: 'charges', month: '2026-11', lines: [{ key: B1.key, part: 'out' }], amount: 1000, reason: 'bank charges' },
    { kind: 'charges', month: '2026-11', lines: [B3.key], amount: 2.5, reason: 'bank charges' },
  ] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(r.body.result.refused.map((x) => [x.i, /^Already in the ledger as M-0005 \(R3,000, 3 bank lines\)/.test(x.why)]), [[0, true], [1, true]]);
  assert.strictEqual(r.body.result.saved.length, 1, 'the fee column of a grouped line is the bank\'s charge: it can still be suggested');
  assert.deepStrictEqual(pick('outBookings').map((b) => [b.kind, b.items[0].key, b.items[0].part]).sort(), [['charges', B3.key, 'auto'], ['cost', FREE.key, 'out']], 'nothing saved for the matched lines');
});

test('a booking suggested before 2.42.1 for a matched line is gone at the check and is never booked; the rest still needs a second admin', async () => {
  // Suggested before this release (saved as it was then): a R5,000 cost on a line that is part of M-0004.
  const old = mo.cleanRow({ kind: 'cost', lineKey: A4.key, amount: 5000, reason: 'Society cost: invented' }).row;
  docs[`${S}/outBookings/${old.id}`] = { ...old, status: 'open', by: 'Owner Person', byEmail: OWNER, at: new Date('2026-12-20T10:00:00Z') };
  await adminBookOutSuggest(as(OWNER, { rows: [{ kind: 'cost', lineKey: FREE.key, amount: 750, reason: 'Venue for the meeting' }] }));
  const dry = await adminBookOut(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual(dry.okRows.map((x) => x.amount), [750]);
  assert.deepStrictEqual(dry.gone.map((x) => [x.id, /^Already in the ledger as M-0004 \(R11,000, 4 bank lines\)/.test(x.why)]), [[old.id, true]]);
  assert.deepStrictEqual(dry.counts.inLedger, [{ no: 'M-0004', amount: 11000, day: '2026-11-23', lines: 4 }, { no: 'M-0005', amount: 3000, day: '2026-11-26', lines: 3 }]);
  assert.strictEqual(dry.counts.open, 2, 'the R750 and the R2.50 fee column');
  const asked = await adminBookOut(as(OWNER, { reason: 'Bank statement 3 Nov to 20 Dec' }));
  assert.ok(!pick('ledger').length, 'nothing booked until a second admin approves');
  await assert.rejects(adminFixDecide(as(OWNER, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const r = (await adminFixDecide(as(B, { no: asked.no, decision: 'confirmed' }))).result;
  assert.deepStrictEqual(r.booked.map((b) => b.amount), [750]);
  assert.strictEqual(docs[`${S}/outBookings/${old.id}`].status, 'open', 'the old booking is never made');
  assert.ok(!docs[`${S}/bankOut/${A4.key}`].booked);
});

test('the nightly statement check no longer counts matched lines as not in the ledger; Fix the money lists them under All clear', async () => {
  const run = (others) => CHECKS.find((c) => c.id === 'statement').run({ ledger: [], statements: docs[`${S}/stats/statements`].list, bankOut: pick('bankOut'), requests: [], others });
  const now = run(OTHERS);
  assert.match(now.note, /Money out in the bank: 10 saved, 0 booked, 0 paid to families, 8 other money already recorded, 2 not in the ledger yet\. Already in the ledger as one entry each: M-0004 R11,000 \(4 bank lines\), M-0005 R3,000 \(3 bank lines\)\.$/);
  assert.match(now.items[1], /^2 money-out bank lines \(R752\.50\) not in the ledger yet/);
  assert.match(run([M6]).items[1], /^9 money-out bank lines \(R14,752\.50\) not in the ledger yet/, 'without the entries, the 7 lines (R14,000) are open');
  // With the R750 and the fee booked, Money out is all clear and says why the 7 lines are.
  for (const l of [FREE, B3]) docs[`${S}/bankOut/${l.key}`].booked = l === FREE ? { out: 'cost-00000001' } : { fee: 'chg-2026-11-00000002' };
  const o = await adminFixMoney(as(OWNER, {}));
  assert.ok(!o.tools.some((t) => t.id === 'moneyOut'));
  assert.ok(o.clear.includes('Money out not in the ledger'));
  assert.deepStrictEqual(o.clearNotes, ['Already in the ledger: M-0004 R11,000 (4 bank lines), M-0005 R3,000 (3 bank lines)']);
  assert.ok(!/TRANSFER/.test(JSON.stringify(o)), 'numbers only, never a bank line\'s words');
  assert.deepStrictEqual((await adminFixMoney(as(B, {}))).clearNotes, [], 'only a super admin\'s page runs the checks');
});
