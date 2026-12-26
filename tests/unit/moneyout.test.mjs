// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0: money out from the bank statement, booked in the ledger (moneyout.js, adminmoneyout.js), and Fix the money (fixmoney.js,
// adminfixmoney.js, web/admin/fixtext.js). The money-out lines are saved; Claude or a super admin suggests bookings (a society cost,
// one month's bank charges, the bank fee on a payment to a family); a super admin checks them again and asks; a different full admin
// approves, never the one who suggested; each bank line is booked once, for its exact amount. With the small in-memory store
// (memdb.mjs). All names, numbers, dates and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { adminFixDecide, TWO_ADMIN_FIXES } from '../../supabase/functions/api/lib/fixes.js';
import { adminSaveOutLines, adminBookOutSuggest, adminBookOutDrop, adminBookOut } from '../../supabase/functions/api/lib/adminmoneyout.js';
import { adminFixMoney } from '../../supabase/functions/api/lib/adminfixmoney.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { ledgerCheck } from '../../supabase/functions/api/lib/ledger.js';
import { CHECKS } from '../../supabase/functions/api/lib/nightcheck.js';
import * as mo from '../../supabase/functions/api/lib/moneyout.js';
import * as fm from '../../supabase/functions/api/lib/fixmoney.js';
import * as site from '../../web/admin/fixtext.js';
import { TWO_ADMIN_FIXES as SITE_FIXES, moved, NAV_GROUP } from '../../web/admin/adminnav.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`;
const OWNER = 'o@test.local', B = 'b@test.local', Z = 'z@test.local';
const KEY = 'unit-test-robot-key-not-a-secret-0123456789';

// The statement lines (made up): three society costs on 3 Dec, a fee-column charge in November and a fee line in December, a
// payment to a family of R15,000 sent as R15,050 (a R50 bank fee), and R9,200 for part 1 of another family's support (R9,150 to the
// family, not marked paid yet).
const L = (d, out, fee, bal, desc) => { const l = { d, in: 0, out, fee, bal, desc }; return { ...l, key: lineKey(l) }; };
const COST1 = L('2026-12-03', 400, 0, 30000, 'TRANSFER PRINTING'), COST2 = L('2026-12-03', 550, 0, 29450, 'TRANSFER VENUE'), COST3 = L('2026-12-03', 150, 0, 29300, 'TRANSFER AIRTIME');
const FEE_NOV = L('2026-11-30', 0, 7.5, 20000, 'PAYSHAP RECEIVED'), FEE_DEC = L('2026-12-15', 35.4, 0, 25000, 'MONTHLY SERVICE FEE');
const PAY3 = L('2026-12-06', 15050, 0, 14250, 'IMMEDIATE PAYMENT MADE UP'), PAY5 = L('2026-12-11', 9200, 0, 5000, 'IMMEDIATE PAYMENT INVENTED');
const LINES = [COST1, COST2, COST3, FEE_NOV, FEE_DEC, PAY3, PAY5];
const sent = (l) => ({ d: l.d, in: l.in, out: l.out, fee: l.fee, bal: l.bal, desc: l.desc, key: l.key });

function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, bp: 'BP-0010', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${Z}`]: { email: Z, name: 'Zed Super', role: 'full', super: true, bp: 'BP-0020', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-03', to: '2026-12-20', opening: 0, closing: 35178.82 }] },
    [`${S}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0003', status: 'paid', paidAmount: 15000, payoutFee: 0, paidAt: new Date('2026-12-06T10:00:00Z') },
    [`${S}/requests/C-0005`]: { no: 'C-0005', bp: 'BP-0005', status: 'approved', payout: { amount: 9150, fee: 0, part: 1, via: 'Admin B' } },
  };
}

let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const pick = (pre) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${pre}/`) && p.split('/').length === 4).map(([, d]) => d);
async function asRobot(fn, data) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', 'x-robot-key': KEY }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) }));
  return { status: r.status, body: await r.json() };
}

test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  docs = world();
  env.db = memDb(docs);
});

const SUGGEST = [
  { kind: 'cost', lineKey: COST1.key, amount: 400, reason: 'society cost printing 2026-12-03' },
  { kind: 'cost', lineKey: COST2.key, amount: 550, reason: 'society cost venue for the meeting' },
  { kind: 'cost', lineKey: COST3.key, amount: 150, reason: 'society cost airtime' },
  { kind: 'charges', month: '2026-11', lines: [FEE_NOV.key], amount: 7.5, reason: 'bank charges' },
  { kind: 'charges', month: '2026-12', lines: [FEE_DEC.key], amount: 35.4, reason: 'monthly bank charges' },
  { kind: 'payoutFee', lineKey: PAY3.key, request: 'C-0003', part: 0, amount: 50, reason: 'bank fee on the payment for C-0003' },
  { kind: 'payoutFee', lineKey: PAY5.key, request: 'C-0005', part: 1, amount: 50, reason: 'bank fee on part 1 of C-0005' },
];

/* ---------------- the pure rules ---------------- */

test('a line is cleaned and keyed as the money check keys it; money in and out together, or neither, is refused', () => {
  assert.deepStrictEqual(mo.cleanLine(sent(COST1)).line.key, COST1.key);
  assert.match(mo.cleanLine({ ...sent(COST1), key: COST2.key }).error, /not the one the money check makes/);
  assert.match(mo.cleanLine({ ...sent(COST1), out: 0 }).error, /no money out and no fee/);
  assert.match(mo.cleanLine({ ...sent(COST1), in: 5 }).error, /not both/);
  assert.match(mo.cleanLine({ ...sent(COST1), d: '3 Dec' }).error, /line's date/);
});

test('a booking is cleaned: kinds, amounts in cents, a bank fee at most R250, and Claude\'s reason never holds a name', () => {
  const c = mo.cleanRow(SUGGEST[0], { robot: true }).row;
  assert.deepStrictEqual([c.kind, c.amount, c.items], ['cost', 400, [{ key: COST1.key, part: 'out' }]]);
  assert.match(c.id, /^cost-[0-9a-f]{8}$/);
  assert.strictEqual(mo.cleanRow(SUGGEST[0]).row.id, c.id, 'the same booking always has the same id');
  assert.match(mo.cleanRow(SUGGEST[3]).row.id, /^chg-2026-11-[0-9a-f]{8}$/);
  assert.match(mo.cleanRow(SUGGEST[6]).row.id, /^fee-C-0005-p1-[0-9a-f]{8}$/);
  assert.strictEqual(mo.entryId(mo.cleanRow(SUGGEST[6]).row), 'bank-fee-C-0005-p1');
  assert.strictEqual(mo.entryId(mo.cleanRow(SUGGEST[5]).row), 'bank-fee-C-0003');
  assert.match(mo.cleanRow({ ...SUGGEST[0], kind: 'payout' }).error, /kind must be/);
  assert.match(mo.cleanRow({ ...SUGGEST[0], amount: 400.005 }).error, /rands and cents/);
  assert.match(mo.cleanRow({ ...SUGGEST[5], amount: 300 }).error, /at most R250/);
  assert.match(mo.cleanRow({ ...SUGGEST[3], month: '2026-13' }).error, /month/);
  const named = mo.cleanRow({ ...SUGGEST[0], reason: 'paid to Thandeka for printing' }, { robot: true });
  assert.match(named.error, /never a name/);
  assert.ok(!/Thandeka/.test(named.error));
  assert.strictEqual(mo.cleanRow({ ...SUGGEST[0], reason: 'Printing for the AGM, paid to the print shop' }).row.reason, 'Printing for the AGM, paid to the print shop', 'a person writes freely');
});

const facts = (over = {}) => {
  const requests = new Map(Object.entries(world()).filter(([p]) => p.includes('/requests/')).map(([, r]) => [r.no, r]));
  return { lines: new Map(LINES.map((l) => [l.key, l])), requests, others: [], payouts: mo.payoutsOf([...requests.values()]), entries: new Set(), ...over };
};
const row = (i, more = {}) => mo.cleanRow({ ...SUGGEST[i], ...more }).row;

test('checked again: every amount is exactly the bank line\'s; a cost that may be other money or a family\'s payment is by hand', () => {
  assert.deepStrictEqual(Object.values((({ state, day }) => ({ state, day }))(mo.rowCheck(row(0), facts()))), ['ok', '2026-12-03']);
  assert.match(mo.rowCheck(row(0, { amount: 399 }), facts()).why, /is R400 out, not R399/);
  assert.match(mo.rowCheck(row(0), facts({ lines: new Map() })).why, /is not saved/);
  const other = { no: 'M-0001', status: 'confirmed', dir: 'out', amount: 400, day: '2026-12-04' };
  assert.match(mo.rowCheck(row(0), facts({ others: [other] })).why, /M-0001 is R400 money out on 2026-12-04 already/);
  // The R9,200 line is the approved C-0005 payment (R9,150 plus a fee), not marked paid yet: never a cost.
  const nine = mo.cleanRow({ kind: 'cost', lineKey: PAY5.key, amount: 9200, reason: 'society cost' }).row;
  assert.match(mo.rowCheck(nine, facts()).why, /^C-0005 is approved, R9,150 to the family, not marked paid yet/);
  // The R15,050 line is C-0003 paid (R15,000) plus R50: as a cost of R15,050 it is by hand.
  const fifteen = mo.cleanRow({ kind: 'cost', lineKey: PAY3.key, amount: 15050, reason: 'society cost' }).row;
  assert.strictEqual(mo.rowCheck(fifteen, facts()).state, 'ok', 'R15,050 is not C-0003\'s R15,000 + R0');
  assert.match(mo.rowCheck(fifteen, facts({ payouts: [{ no: 'C-0003', n: 0, amount: 15000, fee: 50, day: '2026-12-06', words: 'the payment to the family for C-0003' }] })).why, /it may be this money/);
});

test('bank charges add up the parts named, all in that month; a payout fee waits until the part is marked paid', () => {
  assert.deepStrictEqual(mo.rowCheck(row(3), facts()).parts, [{ key: FEE_NOV.key, part: 'fee', amount: 7.5 }], 'a bare key books the fee column');
  assert.match(mo.rowCheck(row(3, { amount: 8 }), facts()).why, /up to R7\.50, not R8/);
  assert.match(mo.rowCheck(row(3, { month: '2026-12' }), facts()).why, /not in 2026-12/);
  // C-0003, paid in one go: R15,050 less R15,000 is R50.
  assert.deepStrictEqual(Object.values((({ state, bp }) => ({ state, bp }))(mo.rowCheck(row(5), facts()))), ['ok', 'BP-0003']);
  assert.match(mo.rowCheck(row(5, { amount: 40 }), facts()).why, /R50 apart, not R40/);
  // C-0005 part 1 is not marked paid: wait; once paid (R9,150, no fee) it is OK; with fees recorded already it is by hand.
  assert.match(mo.rowCheck(row(6), facts()).why, /part 1 of C-0005 is not marked paid yet/);
  assert.strictEqual(mo.rowCheck(row(6), facts()).state, 'wait');
  const paid = (fee) => facts({ requests: new Map([['C-0005', { no: 'C-0005', bp: 'BP-0005', status: 'part-paid', parts: [{ n: 1, amount: 9150, fee, paidAt: new Date('2026-12-22T09:00:00Z') }] }]]) });
  assert.strictEqual(mo.rowCheck(row(6), paid(0)).state, 'ok', 'marked paid 11 days after the bank line: inside 30 days');
  assert.match(mo.rowCheck(row(6), paid(50)).why, /already has bank fees of R50 recorded/);
  // Booked already: gone.
  assert.strictEqual(mo.rowCheck(row(5), facts({ entries: new Set(['bank-fee-C-0003']) })).state, 'gone');
  const booked = new Map(LINES.map((l) => [l.key, l.key === COST1.key ? { ...l, booked: { out: 'cost-00000000' } } : l]));
  assert.match(mo.rowCheck(row(0), facts({ lines: booked })).why, /is already booked \(cost-00000000\)/);
});

test('two bookings for the same part of a line, or the same fee, cannot both be right; the asker\'s own family is by hand', () => {
  const twice = mo.cleanRow({ kind: 'charges', month: '2026-12', lines: [{ key: COST1.key, part: 'out' }], amount: 400, reason: 'charges' }).row;
  const p = mo.planRows([row(0), twice], facts());
  assert.strictEqual(p.ok.length, 1);
  assert.match(p.hand[0].why, /is also in .*: one of the two is wrong/);
  const fee2 = row(5, { lineKey: COST2.key, reason: 'bank fee again' });
  assert.match(mo.planRows([row(5), fee2], facts()).hand[0].why, /books the same fee/);
  assert.match(mo.planRows([row(5)], facts(), { own: 'BP-0003' }).hand[0].why, /your own membership/);
});

test('what each line is now: booked, a payout already in the ledger, other money, or open; the words', () => {
  const st = mo.outState(LINES, { requests: [...facts().requests.values()] });
  assert.deepStrictEqual([st.total, st.open.length, st.payout], [7, 7, 0], 'C-0003 was R15,000 with no fee: R15,050 is not it');
  const withFee = mo.outState(LINES, { requests: [{ no: 'C-0003', status: 'paid', paidAmount: 15000, payoutFee: 50, paidAt: new Date('2026-12-06T10:00:00Z') }] });
  assert.deepStrictEqual([withFee.payout, withFee.open.length], [1, 6]);
  const plan = mo.planRows(SUGGEST.map((x) => mo.cleanRow(x).row), facts());
  assert.deepStrictEqual([plan.ok.length, plan.wait.length], [6, 1]);
  assert.strictEqual(mo.summaryOf(plan), "Book R1,192.90 of money out in the ledger: 3 society costs (R1,100), bank charges for Nov 2026 and Dec 2026 (R42.90), 1 bank fee on a family's payment (C-0003, R50) · 1 not booked yet (by hand or waiting)");
  const e = mo.bookEntry(plan.ok.find((r) => r.kind === 'payoutFee'), plan.ok.find((r) => r.kind === 'payoutFee'), { by: 'Owner Person', byEmail: OWNER, at: new Date() });
  assert.deepStrictEqual([e.id, e.kind, e.ref, e.dir, e.amount, e.day, e.bp], ['bank-fee-C-0003', 'payout', 'C-0003', 'out', 50, '2026-12-06', 'BP-0003']);
  const c = plan.ok.find((r) => r.kind === 'charges');
  assert.deepStrictEqual([mo.bookEntry(c, c, {}).kind, mo.bookEntry(c, c, {}).ref], ['other', 'Bank charges Nov 2026']);
});

/* ---------------- end to end, with the in-memory store ---------------- */

test('saving the lines: full admins and Claude, only inside a saved statement, each once and never changed', async () => {
  const r = await asRobot('adminSaveOutLines', { lines: [...LINES.map(sent), { ...sent(COST1), d: '2026-10-15', key: undefined }] });
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual([r.body.result.saved, r.body.result.refused.map((x) => x.i)], [7, [7]]);
  assert.match(r.body.result.refused[0].why, /not inside a saved statement/);
  assert.deepStrictEqual([docs[`${S}/bankOut/${COST1.key}`].robot, docs[`${S}/bankOut/${COST1.key}`].by], [true, 'Claude for Owner']);
  const again = await adminSaveOutLines(as(B, { lines: [{ ...sent(COST1), desc: 'CHANGED' }] }));
  assert.deepStrictEqual([again.saved, again.skipped, docs[`${S}/bankOut/${COST1.key}`].desc], [0, 1, 'TRANSFER PRINTING']);
  delete docs[`${S}/stats/statements`];
  await assert.rejects(adminSaveOutLines(as(B, { lines: [sent(COST1)] })), /Save the bank statement check first/);
});

async function saved() {
  await adminSaveOutLines(as(B, { lines: LINES.map(sent) }));
  return asRobot('adminBookOutSuggest', { rows: SUGGEST });
}

test('suggesting: Claude or a super admin only; never twice; Claude cannot check, drop, ask or approve', async () => {
  const r = await saved();
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.result.saved.length, 7);
  await assert.rejects(adminBookOutSuggest(as(B, { rows: [SUGGEST[0]] })), /Only a super admin/);
  const again = await adminBookOutSuggest(as(OWNER, { rows: [SUGGEST[0]] }));
  assert.deepStrictEqual(again.skipped.map((x) => x.status), ['open']);
  for (const fn of ['adminBookOut', 'adminBookOutDrop', 'adminFixDecide', 'adminFixMoney']) {
    assert.strictEqual((await asRobot(fn, { dryRun: true, id: 'cost-00000000', reason: 'robot tries', no: 'F-0001', decision: 'confirmed' })).status, 403, fn);
  }
  const bad = await adminBookOutSuggest(as(OWNER, { rows: [{ ...SUGGEST[5], request: 'C-0099' }, { ...SUGGEST[0], lineKey: `L${'f'.repeat(16)}` }] }));
  assert.strictEqual(bad.refused.length, 2);
});

test('check, ask, the asker and the suggester refused, then approved by a different full admin: booked once, the statement check counts it', async () => {
  await saved();
  await assert.rejects(adminBookOut(as(B, { dryRun: true })), /Only a super admin/);
  const before = JSON.stringify(docs);
  const dry = await adminBookOut(as(OWNER, { dryRun: true }));
  assert.strictEqual(JSON.stringify(docs), before, 'nothing saved');
  assert.deepStrictEqual([dry.okRows.length, dry.wait.map((x) => x.request), dry.hand.length, dry.counts.open], [6, ['C-0005'], 0, 7]);
  assert.ok(!/TRANSFER|IMMEDIATE|MONTHLY/.test(JSON.stringify(dry.okRows)), 'the bookings show numbers, never a bank line\'s words');
  // A person drops a booking (with why); it is gone, and asking leaves it out.
  await adminBookOutDrop(as(B, { id: dry.okRows.find((x) => x.kind === 'cost' && x.amount === 150).id, reason: 'Paid back by the treasurer' }));
  const asked = await adminBookOut(as(OWNER, { reason: 'Bank statement 3 Nov to 20 Dec' }));
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no));
  assert.strictEqual(docs[`${S}/fixes/${asked.no}`].kind, 'bookOut');
  assert.ok(!pick('ledger').length, 'nothing booked until approved');
  await assert.rejects(adminFixDecide(as(OWNER, { no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const r = (await adminFixDecide(as(B, { no: asked.no, decision: 'confirmed' }))).result;
  assert.deepStrictEqual([r.booked.length, r.total, r.skipped], [5, 1042.9, []]);
  const fee = docs[`${S}/ledger/bank-fee-C-0003`];
  assert.deepStrictEqual([fee.kind, fee.ref, fee.amount, fee.day, fee.dir], ['payout', 'C-0003', 50, '2026-12-06', 'out']);
  assert.deepStrictEqual(docs[`${S}/bankOut/${PAY3.key}`].booked, { out: fee.booking });
  const nov = pick('outBookings').find((b) => b.kind === 'charges' && b.month === '2026-11');
  assert.deepStrictEqual([docs[`${S}/bankOut/${FEE_NOV.key}`].booked, docs[`${S}/ledger/bank-${nov.id}`].ref], [{ fee: nov.id }, 'Bank charges Nov 2026']);
  assert.strictEqual(pick('outBookings').filter((b) => b.status === 'done').length, 5);
  assert.strictEqual(pick('outBookings').find((b) => b.request === 'C-0005').status, 'open', 'the waiting fee stays open');
  // The ledger check knows the bookings: every booked entry has its booking, and nothing extra.
  const chk = ledgerCheck(pick('ledger'), [], [], { bookings: pick('outBookings') });
  assert.deepStrictEqual([chk.ok, chk.missing, chk.wrong, chk.extra], [true, [], [], []]);
  const lost = pick('outBookings').map((b) => (b.status === 'done' && b.kind === 'cost' ? { ...b, entry: 'bank-cost-gone' } : b));
  assert.ok(ledgerCheck(pick('ledger'), [], [], { bookings: lost }).missing.includes('bank-cost-gone'), 'a booking whose entry is missing is found');
  // The nightly statement check counts the entries (on the bank lines' dates) and says what is not in the ledger yet.
  const st = CHECKS.find((c) => c.id === 'statement').run({ ledger: pick('ledger'), statements: docs[`${S}/stats/statements`].list, bankOut: pick('bankOut'), requests: pick('requests'), others: [] });
  assert.match(st.note, /Money out in the bank: 7 saved, 5 booked, 0 paid to families, 0 other money already recorded, 2 not in the ledger yet\./);
  assert.match(st.items[0], /the ledger down R1,042\.90/);
  assert.match(st.items[1], /^2 money-out bank lines \(R9,350\) not in the ledger yet: Fix the money, Money out$/);
  // Booked once: suggesting the same line again as another booking is gone when checked.
  const same = await adminBookOutSuggest(as(OWNER, { rows: [{ kind: 'cost', lineKey: COST1.key, amount: 400, reason: 'Printing, again' }] }));
  assert.deepStrictEqual(same.skipped.map((x) => x.status), ['done'], 'the same booking is never made again');
  await adminBookOutSuggest(as(OWNER, { rows: [{ kind: 'charges', month: '2026-12', lines: [{ key: COST1.key, part: 'out' }], amount: 400, reason: 'Charges, wrongly' }] }));
  const d2 = await adminBookOut(as(OWNER, { dryRun: true }));
  assert.deepStrictEqual([d2.okRows.length, d2.gone.some((x) => /already booked/.test(x.why))], [0, true]);

  // C-0005 part 1 is marked paid (R9,150): its R50 fee is OK now, and it may not be approved by the admin who suggested it.
  docs[`${S}/requests/C-0005`] = { ...docs[`${S}/requests/C-0005`], status: 'part-paid', parts: [{ n: 1, amount: 9150, fee: 0, paidAt: new Date('2026-12-12T09:00:00Z') }] };
  const own = await adminBookOutSuggest(as(Z, { rows: [{ kind: 'cost', lineKey: COST3.key, amount: 150, reason: 'Airtime for the help number' }] }));
  assert.strictEqual(own.saved.length, 0, 'the same booking as the dropped one: never suggested again as it was');
  const asked2 = await adminBookOut(as(Z, { reason: 'C-0005 part 1 bank fee' }));
  await assert.rejects(adminFixDecide(as(OWNER, { no: asked2.no, decision: 'confirmed' })), /You suggested .* \(Claude works for you\)/);
  const r2 = (await adminFixDecide(as(B, { no: asked2.no, decision: 'confirmed' }))).result;
  assert.deepStrictEqual(r2.booked.map((b) => b.entry), ['bank-fee-C-0005-p1']);
  assert.deepStrictEqual([docs[`${S}/ledger/bank-fee-C-0005-p1`].part, docs[`${S}/ledger/bank-fee-C-0005-p1`].ref], [1, 'C-0005']);
});

test('Fix the money: full admins see failed checks and waiting fixes; super admins also see each fix\'s count; Claude cannot', async () => {
  await saved();
  docs[`${S}/stats/moneyCheck`] = { at: new Date(), passed: 7, failed: 1, unchecked: 0, checks: [{ id: 'statement', title: 'The ledger matches the last bank statement (within R50)', status: 'fail', count: 1, items: ['2026-11-03 to 2026-12-20: R1192.90 apart'] }, { id: 'fee', title: 'Fees', status: 'ok', count: 0, items: [] }] };
  const sup = await adminFixMoney(as(OWNER, {}));
  assert.strictEqual(sup.super, true);
  const out = sup.tools.find((t) => t.id === 'moneyOut');
  assert.deepStrictEqual([out.group, out.count, out.ready], ['out', 7, 6]);
  assert.match(out.line, /^7 money-out bank lines are not in the ledger \(R25,392\.90\): 6 ready to send, 1 waiting for a payout to be marked paid\.$/);
  assert.deepStrictEqual(sup.checks.map((c) => [c.id, c.group]), [['statement', 'out']]);
  assert.ok(sup.clear.includes('Bank lines on the wrong payment'));
  const plain = await adminFixMoney(as(B, {}));
  assert.deepStrictEqual([plain.super, plain.tools.length, plain.checks.length], [false, 0, 1]);
  await adminBookOut(as(OWNER, { reason: 'Bank statement 3 Nov to 20 Dec' }));
  const w = (await adminFixMoney(as(B, {}))).waiting;
  assert.deepStrictEqual(w.map((x) => [x.kind, x.group, x.mine]), [['bookOut', 'out', false]]);
  assert.strictEqual((await adminFixMoney(as(OWNER, {}))).waiting[0].mine, true);
});

/* ---------------- Fix the money: the pure rules and the admin site's words ---------------- */

test('the server and the admin site list the same fixes and groups; the new fix is a two-admin fix on both', () => {
  assert.deepStrictEqual(site.TOOLS, fm.TOOLS);
  assert.deepStrictEqual(site.GROUPS, fm.GROUPS);
  assert.ok(TWO_ADMIN_FIXES.includes('bookOut') && SITE_FIXES.includes('bookOut'));
  for (const [id, , , , kind] of fm.TOOLS) assert.ok(TWO_ADMIN_FIXES.includes(kind) && fm.WAITING_KINDS[kind], id);
  // The old Repair tools page opens Fix the money; it is for full admins.
  assert.deepStrictEqual(moved('tools', { full: true }), { v: 'fixmoney' });
  assert.deepStrictEqual(moved('fixmoney', { full: false }), { v: 'todo' });
  assert.deepStrictEqual(moved('tools', { full: false }), { v: 'todo' });
  assert.strictEqual(NAV_GROUP.fixmoney, 'calls'); // 2.90.0: in Money
});

test('each fix\'s line, and the page: only what has something to fix; the rest is All clear', () => {
  assert.deepStrictEqual(fm.toolLine('bankLines', { okRows: [{ kind: 'move' }, { kind: 'undo' }], hand: [{}] }),
    { count: 3, ready: 2, line: '1 bank line is on the wrong payment, 1 payment is the same money as another (1 to check by hand).' });
  assert.deepStrictEqual(fm.toolLine('usedLine', { fix: [{ bp: 'BP-0006' }], refuse: [] }),
    { count: 1, ready: 1, line: '1 member\'s credit history is missing a "Used for" line (the credit stays the same).' });
  assert.strictEqual(fm.toolLine('holdChain', { fix: [], refuse: [] }).count, 0);
  assert.strictEqual(fm.R(10525.4), 'R10,525.40');
  assert.strictEqual(fm.R(1100), 'R1,100');
  const o = fm.overview({ dries: { bankLines: { okRows: [], hand: [] }, usedLine: { fix: [{ bp: 'BP-0006' }] }, holdChain: { error: 'Could not check: boom' }, moneyOut: { counts: { lines: 0 } } },
    check: { passed: 8, failed: 1, checks: [{ id: 'statement', title: 'Statement', status: 'fail', count: 1, items: ['apart'] }] },
    fixes: [{ no: 'F-0002', kind: 'usedLine', status: 'to-check', askedByEmail: 'a@x', summary: 's', reason: 'r' }, { no: 'F-0001', kind: 'memberLeft', status: 'to-check' }], me: 'A@X' });
  assert.deepStrictEqual(o.tools.map((t) => [t.id, t.count, !!t.error, !!t.needLines]), [['moneyOut', 0, false, true], ['usedLine', 1, false, false], ['holdChain', 0, true, false]]);
  assert.deepStrictEqual(o.clear, ['Bank lines on the wrong payment']);
  assert.deepStrictEqual(o.waiting.map((w) => [w.no, w.group, w.mine]), [['F-0002', 'credit', true]], 'only the money fixes, and mine is mine');
  assert.deepStrictEqual(site.groupsOf(o).map((g) => g.id), ['credit', 'holds', 'out']);
  // 2.47.0: the page is one line per problem: the credit fix, the hold fix that could not be checked, then money out; what was sent waits in To do.
  assert.deepStrictEqual(site.problemRows(o).map((r) => [r.key, r.title, r.count, r.waiting]), [['t-usedLine', 'Credit used, but no "Used for" line', 1, false],
    ['t-holdChain', 'Support holds after a restore', 0, false], ['c-statement', 'The bank and the app do not agree', 1, false], ['t-moneyOut', 'Money out not in the ledger', 0, false]]);
  assert.strictEqual(site.problemRows({ tools: [{ id: 'bankLines', group: 'bank', title: 'x', count: 1, waiting: 'F-0003' }] })[0].waiting, true);
  assert.deepStrictEqual([0, 1, 3].map(site.toFix), ['Nothing to fix now', '1 thing to fix', '3 things to fix']);
  assert.strictEqual(site.fineCount(o), 9, '8 nightly checks passed and 1 fix with nothing to do');
  // Every nightly check has its row: a short title, one sentence, and a button to a page.
  for (const c of CHECKS) assert.ok(site.CHECK_ROW[c.id] && site.CHECK_ROW[c.id].length === 4 && site.CHECK_ROW[c.id][0].length <= 34, c.id);
});

test('the shared check list: every fix in the same shape, with Drop only where a suggestion can be dropped; the money-out hints', () => {
  const b = site.checkText('bankLines', { okRows: [{ id: 'undo-P-0102', kind: 'undo', words: 'undo P-0102', bp: 'BP-0001' }], hand: [{ id: 'undo-P-0201', kind: 'undo', words: 'undo P-0201', why: 'by hand' }], gone: [{ id: 'x', why: 'dropped by Admin B: no' }] });
  assert.deepStrictEqual([b.ready, b.ok[0].id, b.parts.map((p) => [p.title, p.items[0].id])], [1, 'undo-P-0102', [['By hand', 'undo-P-0201'], ['Gone: dropped, or the records changed', undefined]]]);
  const m = site.checkText('moneyOut', { okRows: [{ id: 'cost-1', words: '3 Dec 2026: society cost R400', by: 'Claude for Owner' }], wait: [{ id: 'fee-2', words: 'bank fee R50', why: 'not marked paid' }], summary: 'Book R400 of money out in the ledger: 1 society cost (R400)', waiting: '' });
  assert.strictEqual(m.head, '1 booking is OK. Book R400 of money out in the ledger: 1 society cost (R400)');
  assert.strictEqual(m.ok[0].text, 'cost-1 · 3 Dec 2026: society cost R400 · suggested by Claude for Owner');
  assert.deepStrictEqual(m.parts.map((p) => [p.title, p.items[0].id]), [['Waiting for the payout to be marked paid', 'fee-2']]);
  const u = site.checkText('usedLine', { fix: [{ bp: 'BP-0901', id: 'L-0001', amount: 75, at: '2026-11-29T09:03:13Z', dated: 'source', putBack: true }], refuse: [] });
  assert.match(u.ok[0].text, /^BP-0901 · L-0001 · R75 · dated .* \(just after the credit came in\), then put back to unpaid by a correction$/);
  assert.strictEqual(site.checkText('holdChain', {}).ready, 0);
  const h = site.hintRows([
    { key: 'La', part: 'out', d: '2026-12-06', amount: 15050, month: '2026-12', desc: 'IMMEDIATE PAYMENT', fee: { request: 'C-0003', part: 0, amount: 50 }, looksLikeCharge: false },
    { key: 'Lb', part: 'fee', d: '2026-11-30', amount: 7.5, month: '2026-11', desc: '', looksLikeCharge: true },
    { key: 'Lc', part: 'out', d: '2026-12-15', amount: 35.4, month: '2026-12', desc: 'MONTHLY SERVICE FEE', looksLikeCharge: true },
  ]);
  assert.deepStrictEqual(h.lines[0].fee.row, { kind: 'payoutFee', lineKey: 'La', request: 'C-0003', part: 0, amount: 50, reason: 'Bank fee on the payment to the family for C-0003, from the bank statement' });
  assert.strictEqual(h.lines[1].cost, null, 'a fee column is never a society cost');
  assert.deepStrictEqual(h.months.map((x) => [x.text, x.row.lines]), [['Bank charges for Nov 2026: 1 line, R7.50', [{ key: 'Lb', part: 'fee' }]], ['Bank charges for Dec 2026: 1 line, R35.40', [{ key: 'Lc', part: 'out' }]]]);
  for (const x of h.months) assert.ok(mo.cleanRow({ ...x.row, lines: x.row.lines.map((l) => ({ ...l, key: COST1.key })) }).row, 'what the page sends is a booking the server takes');
});
