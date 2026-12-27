// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.83.0, "Top up a payment": a confirmed payment smaller than its bank line or slip gets a top-up for the difference, asked by one full
// admin and confirmed by a different one; Claude only suggests. The rules (topup.js) and the real actions on the small in-memory store.
// Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as tu from '../../supabase/functions/api/lib/topup.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminTopUp, adminTopUps, adminTopUpSuggest, adminTopUpDismiss } from '../../supabase/functions/api/lib/admintopup.js';
import { givenMarks } from '../../supabase/functions/api/lib/alreadygiven.js';
import { notSeenInBank } from '../../supabase/functions/api/lib/nightcheck.js';
import { bankLineNos } from '../../supabase/functions/api/lib/banked.js';
import { bankGap } from '../../supabase/functions/api/lib/bankgap.js';
import { overLines } from '../../supabase/functions/api/lib/linetotals.js';
import { ROBOT_ACTIONS, ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { topUpWords } from '../../web/member/money.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const KEY = 'L00000000000000a1', KEY2 = 'L00000000000000b2';

/* ---------------- the rules ---------------- */

const conf = (no, amount, more = {}) => ({ no, bp: 'BP-0001', amount, status: 'confirmed', method: 'EFT', paidOn: day(10), file: `payments/${no}/${no} BP-0001.jpg`, ...more });
const line = (amount, nos, more = {}) => ({ kind: 'line', id: KEY, key: KEY, amount, nos, day: day(10), desc: 'BP0001 INVENTED', ...more });
const own = (...ps) => Object.fromEntries(ps.map((p) => [p.no, { bp: p.bp, status: p.status, topUpOf: p.topUpOf || '' }]));

test('the real amount must be the bank line, larger, at most R1,000 more; one open top-up per payment', () => {
  const p = conf('P-0001', 75);
  const base = { p, payments: [p], ties: [line(90, ['P-0001'])], owners: own(p) };
  assert.deepStrictEqual(tu.topUpPlan({ ...base, total: 90 }), { diff: 15, now: 75, total: 90, basis: 'line', line: 90, ties: [{ kind: 'line', id: KEY, key: KEY }], key: KEY, cash: false, fee: 0, day: day(10) });
  assert.match(tu.topUpPlan({ ...base, total: 100 }).stop, /shows R90\. The real amount must be exactly that/);
  assert.match(tu.topUpPlan({ ...base, total: 75 }).stop, /must be more than R75/);
  const big = { ...base, ties: [line(1200, ['P-0001'])] };
  assert.match(tu.topUpPlan({ ...big, total: 1200 }).stop, /at most R1,000/);
  const open = { no: 'P-0002', bp: 'BP-0001', amount: 15, status: 'to-check', topUpOf: 'P-0001' };
  assert.match(tu.topUpPlan({ ...base, payments: [p, open], total: 90 }).stop, /P-0002, a top-up of P-0001, is waiting for a check/);
  // A confirmed top-up counts: the next one is only what is still missing.
  const done = { ...open, status: 'confirmed', amount: 10 };
  assert.strictEqual(tu.topUpPlan({ ...base, payments: [p, done], owners: own(p, done), ties: [line(90, ['P-0001', 'P-0002'])], total: 90 }).diff, 5);
  assert.match(tu.topUpPlan({ ...base, p: { ...p, status: 'undone' }, total: 90 }).stop, /Only a confirmed payment/);
  assert.match(tu.topUpPlan({ ...base, p: { ...p, topUpOf: 'P-0000' }, total: 90 }).stop, /Top up P-0000 instead/);
});

test('the owner\'s R5 rule: R5 or less more on a cash deposit is the cash deposit fee, kept by the society; not on an EFT', () => {
  const cash = conf('P-0001', 75, { method: 'Cash deposit' });
  const base = { p: cash, payments: [cash], owners: own(cash) };
  assert.match(tu.topUpPlan({ ...base, ties: [line(80, ['P-0001'])], total: 80 }).stop, /R5 more on a cash deposit is the cash deposit fee \(R5, kept by the society\)/);
  assert.match(tu.topUpPlan({ ...base, ties: [line(70, ['P-0001'])], p: { ...cash, amount: 65 }, total: 70 }).stop, /cash deposit fee/);
  // An ATM line counts as a cash deposit whatever the method says.
  const eft = conf('P-0001', 75);
  assert.match(tu.topUpPlan({ p: eft, payments: [eft], owners: own(eft), ties: [line(78, ['P-0001'], { desc: 'ATM CASH DEPOSIT BP0001' })], total: 78 }).stop, /cash deposit fee/);
  assert.strictEqual(tu.topUpPlan({ p: eft, payments: [eft], owners: own(eft), ties: [line(80, ['P-0001'])], total: 80 }).diff, 5, 'R5 on an EFT is a top-up');
  // More than R5: R5 comes off once per cash line (the owner, on the review of #326): R155 cash captured as R75 is R75 more, not R80.
  assert.strictEqual(tu.topUpPlan({ ...base, ties: [line(90, ['P-0001'])], total: 90 }).diff, 10, 'R15 on a cash deposit is R10 more');
  const big = tu.topUpPlan({ ...base, ties: [line(155, ['P-0001'])], total: 155 });
  assert.deepStrictEqual([big.diff, big.fee], [75, 5]);
  const two = tu.topUpPlan({ ...base, ties: [line(80, ['P-0001'], { id: 'A', key: 'A' }), line(80, ['P-0001'], { id: 'B', key: 'B' })], total: 160 });
  assert.deepStrictEqual([two.diff, two.fee], [75, 10], 'two cash lines: R5 each');
  // Once the fee was taken by a confirmed top-up, nothing more is left on that line.
  const done = { no: 'P-0002', bp: 'BP-0001', amount: 75, status: 'confirmed', topUpOf: 'P-0001' };
  assert.match(tu.topUpPlan({ ...base, payments: [cash, done], owners: own(cash, done), ties: [line(155, ['P-0001', 'P-0002'])], total: 155 }).stop, /cash deposit fee/);
});

test('a line tied to another member, or a waiting copy of the same line, is refused and named', () => {
  const p = conf('P-0001', 75), q = { no: 'P-0009', bp: 'BP-0002', amount: 75, status: 'confirmed' };
  assert.match(tu.topUpPlan({ p, payments: [p], owners: own(p, q), ties: [line(150, ['P-0001', 'P-0009'])], total: 150 }).stop, /another member's payment too \(P-0009 of BP-0002\)/);
  const copy = { no: 'P-0010', bp: 'BP-0001', amount: 90, status: 'to-check' };
  const deps = [{ id: `line${'a'.repeat(24)}`, status: 'assigned', payNo: 'P-0010', date: day(10), amount: 90, lineKey: KEY }];
  const copies = tu.copiesOf({ key: KEY, day: day(10), amount: 90 }, deps, own(p, copy));
  assert.deepStrictEqual(copies.map((x) => x.no), ['P-0010']);
  assert.match(tu.topUpPlan({ p, payments: [p], owners: own(p, copy), ties: [line(90, ['P-0001'])], copies, total: 90 }).stop, /P-0010 was recorded from this bank line and waits for a check\. It is the same money: withdraw it .* or reject it first/);
});

test('a chosen free line must name the member (or a payer known as theirs), be free, and be near the paid date', () => {
  const p = conf('P-0001', 75);
  const base = { p, payments: [p], owners: own(p), total: 90 };
  const ch = (desc, d = day(10)) => ({ key: KEY2, d, desc, in: 90 });
  assert.strictEqual(tu.topUpPlan({ ...base, chosen: ch('BP0001 INVENTED') }).basis, 'chosen');
  assert.match(tu.topUpPlan({ ...base, chosen: ch('BP0002 OTHER') }).stop, /names BP-0002/);
  assert.match(tu.topUpPlan({ ...base, chosen: ch('IMMEDIATE PAYMENT T INVENTEDSON') }).stop, /does not name BP-0001/);
  assert.strictEqual(tu.topUpPlan({ ...base, chosen: ch('IMMEDIATE PAYMENT T INVENTEDSON'), payers: [{ names: ['T INVENTEDSON'], pays: ['BP-0001'] }] }).basis, 'chosen', 'a payer linked to the member');
  assert.match(tu.topUpPlan({ ...base, chosen: ch('BP0001 INVENTED', day(30)) }).stop, /20 days from P-0001/);
  const other = { no: 'P-0011', bp: 'BP-0003', amount: 90, status: 'confirmed' };
  assert.match(tu.topUpPlan({ ...base, owners: own(p, other), chosen: ch('BP0001 INVENTED'), chosenTie: { payNos: ['P-0011'] } }).stop, /tied to another member's payment \(P-0011 of BP-0003\)/);
  assert.match(tu.topUpPlan({ ...base, chosen: ch('BP0001 INVENTED'), chosenTie: { payNos: [], note: 'dealt with' } }).stop, /already has a note/);
});

test('a slip: only an amount a read of the slip shows (never only typed), once per payment, with a reason; no slip and no line is refused', () => {
  const p = conf('P-0001', 75, { proofRead: { amounts: [150] } });
  assert.strictEqual(tu.topUpPlan({ p, payments: [p], why: 'The slip shows R150', total: 150 }).basis, 'slip');
  assert.match(tu.topUpPlan({ p, payments: [p], why: 'short', total: 150 }).stop, /at least 10 letters/);
  const sure = conf('P-0001', 75, { robotRead: { amount: 150, confidence: 'high' } });
  assert.strictEqual(tu.topUpPlan({ p: sure, payments: [sure], why: 'Claude read R150 on it', total: 150 }).diff, 75, 'Claude\'s sure read counts');
  const unsure = conf('P-0001', 75, { robotRead: { amount: 150, confidence: 'low' } });
  assert.match(tu.topUpPlan({ p: unsure, payments: [unsure], why: 'The slip shows R150', total: 150 }).stop, /No read of the slip of P-0001 shows R150\. Tie its bank line first/);
  const q = conf('P-0001', 75);
  assert.match(tu.topUpPlan({ p: q, payments: [q], why: 'The slip shows R150.00 paid', total: 150 }).stop, /No read of the slip/, 'what an admin types is not enough');
  const was = { no: 'P-0002', bp: 'BP-0001', amount: 10, status: 'confirmed', topUpOf: 'P-0001', topUp: { basis: 'slip' } };
  assert.match(tu.topUpPlan({ p, payments: [p, was], why: 'The slip shows R150', total: 150 }).stop, /already had a top-up from its slip \(P-0002\)/);
  const none = conf('P-0001', 75, { file: '' });
  assert.match(tu.topUpPlan({ p: none, payments: [none], why: 'The slip shows R150', total: 150 }).stop, /no bank line and no slip/);
});

test('all top-ups of one payment give at most R1,000 together; a parked line or a line held for another top-up is refused', () => {
  const p = conf('P-0001', 75);
  const t1 = { no: 'P-0002', bp: 'BP-0001', amount: 900, status: 'confirmed', topUpOf: 'P-0001' };
  const ties = [line(1175, ['P-0001', 'P-0002'])];
  assert.match(tu.topUpPlan({ p, payments: [p, t1], owners: own(p, t1), ties, total: 1175 }).stop, /after R900 in top-ups already\. Top-ups of one payment give at most R1,000 in all/);
  assert.match(tu.topUpPlan({ p, payments: [p], owners: own(p), ties: [line(90, ['P-0001'])], parked: [KEY], total: 90 }).stop, /parked in Bank vs app/);
  const ch = { key: KEY2, d: day(10), desc: 'BP0001 INVENTED', in: 90 };
  assert.match(tu.topUpPlan({ p, payments: [p], owners: own(p), chosen: { ...ch, park: true }, total: 90 }).stop, /parked/);
  assert.match(tu.topUpPlan({ p, payments: [p], owners: own(p), chosen: { ...ch, pendingTopUp: 'P-0007' }, total: 90 }).stop, /held for top-up P-0007/);
  assert.strictEqual(tu.topUpHold('P-0001', [p, { ...t1, status: 'to-check' }]), 'P-0001 has a top-up (P-0002). Undo or reject it first, then undo P-0001.');
  assert.strictEqual(tu.topUpHold('P-0001', [p, { ...t1, status: 'rejected' }]), '');
});

test('credit added by hand that day for the same difference is a warning', () => {
  // The South African day (the rule's own days), so the test reads the same at any hour. 2.109.0: the rule is in alreadygiven.js.
  const p = conf('P-0001', 75, { decidedAt: ago(9), paidOn: rules.saDay(NOW - 10 * DAY) });
  const row = { no: 'P-0001', bp: 'BP-0001', amount: 75, line: 90, diff: 15, fee: 0, d: p.paidOn, lines: [{ d: p.paidOn, amount: 90 }] };
  const ask = (c) => (givenMarks([row], { payOf: () => p, creditOf: () => ({ log: [c] }) }).get('P-0001') || {}).ask || '';
  assert.match(ask({ amount: 15, at: ago(10), by: 'Admin one', reason: 'R15 extra on the deposit' }), /^R15 was added by hand as money paid ahead on .*\. If that was this money, do not top up/);
  assert.doesNotMatch(ask({ amount: 15, at: ago(10), by: 'Admin one', reason: 'R15 extra on the deposit' }), /Admin one/, 'the warning goes to the log: no name');
  assert.strictEqual(ask({ amount: 15, at: ago(20), by: 'Admin one', reason: 'x' }), '', 'another day');
  assert.strictEqual(ask({ amount: 20, at: ago(10), by: 'Admin one', reason: 'x' }), '', 'another amount');
  assert.strictEqual(ask({ amount: 15, at: ago(10), by: 'The app', ref: 'P-0005', reason: 'Paid R15 in advance (P-0005)' }), '', 'from a payment');
});

test('a payment and its top-up are never "the same money", and a waiting top-up never keeps a member off hold', () => {
  const p = conf('P-0001', 75, { receivedAt: ago(1) }), t = { no: 'P-0002', bp: 'BP-0001', amount: 75, status: 'to-check', paidOn: day(10), topUpOf: 'P-0001', receivedAt: ago(1) };
  assert.deepStrictEqual(rules.possibleDoubles(t, [p]), []);
  assert.deepStrictEqual(rules.possibleDoubles({ ...t, topUpOf: '' }, [p]).map((x) => x.no), ['P-0001'], 'without it, it would look like a double');
  assert.deepStrictEqual(rules.doubleStops({ ...t, items: ['ADV1'] }, { mine: [p] }), []);
  const m = { bp: 'BP-0001', status: 'active', calls: {}, regFee: { status: 'paid' } }, call = { id: 'L-0002', amount: 75, due: ago(0.5) };
  const sent = { ...t, items: ['L-0002'], plan: { paid: ['L-0002'] } };
  assert.strictEqual(rules.paidInTime(m, call, [{ ...sent, topUpOf: '' }], [call], {}), true);
  assert.strictEqual(rules.paidInTime(m, call, [sent], [call], {}), false);
});

test('Payments smaller than their bank line: the list leaves out the cash deposit fee, a line shared with another member and the top-ups', () => {
  const pays = [conf('P-0001', 75), conf('P-0002', 75, { method: 'Cash deposit' }), conf('P-0003', 75), conf('P-0004', 75, { bp: 'BP-0004' }), conf('P-0005', 65),
    { no: 'P-0006', bp: 'BP-0001', amount: 10, status: 'to-check', topUpOf: 'P-0005' }];
  const lines = [{ id: 'L1', payNos: ['P-0001'], amount: 90, d: day(10), desc: 'BP0001' }, { id: 'L2', payNos: ['P-0002'], amount: 80, d: day(9), desc: 'CASH' },
    { id: 'L3', payNos: ['P-0003', 'P-0004'], amount: 200, d: day(8) }, { id: 'L4', payNos: ['P-0005'], amount: 80, d: day(7), desc: 'BP0001' }];
  // The saved bank lines (2.84.1: the money is what the bank shows, each line once).
  const bank = { lines: lines.map((l) => ({ key: l.id, d: l.d, desc: l.desc || '', in: l.amount })), depKey: new Map() };
  const rows = tu.smallerThanLine(pays, [], lines, bank);
  assert.deepStrictEqual(rows.map((r) => [r.no, r.line, r.diff, r.open]), [['P-0001', 90, 15, ''], ['P-0005', 80, 15, 'P-0006']]);
});

test('the bank line shared by a payment and its top-up is one line: nothing "not seen in the bank", no gap, never over the line', () => {
  const p = conf('P-0001', 75), t = { no: 'P-0002', bp: 'BP-0001', amount: 15, status: 'confirmed', paidOn: day(10), method: 'EFT', topUpOf: 'P-0001' };
  const st = [{ key: KEY, d: day(10), amount: 90, payNos: ['P-0001', 'P-0002'] }];
  assert.ok(bankLineNos([], st).has('P-0002'));
  const nsb = notSeenInBank({ payments: [p, t], deposits: [], statementLines: st, statements: [{ from: day(30), to: day(1) }] }, NOW);
  assert.deepStrictEqual(nsb.payments, []);
  assert.deepStrictEqual(overLines(st.map((l) => ({ ...l })), [], [p, t]), []);
  assert.strictEqual(overLines([{ key: KEY, amount: 90, payNos: ['P-0001', 'P-0002'] }], [], [p, { ...t, amount: 20 }]).length, 1, 'more than the line is stopped');
  const entry = (q) => ({ id: `pay-${q.no}`, dir: 'in', kind: 'payment', amount: q.amount, day: day(10), ref: q.no, bp: 'BP-0001' });
  const g = bankGap({ statement: { id: 's', from: day(30), to: day(1), opening: 0, closing: 90 }, lines: [{ key: KEY, d: day(10), desc: 'BP0001', in: 90, out: 0, fee: 0, bal: 90 }],
    entries: [entry(p), entry(t)], payments: [p, t], ties: st });
  assert.strictEqual(g.apart, 0);
  assert.deepStrictEqual(g.groups.filter((x) => x.fix).map((x) => x.id), [], 'no group to fix: not "differs", not "not seen"');
});

test('the member reads where the difference went', () => {
  const t = (applied, paidByCredit) => ({ status: 'confirmed', amount: 15, applied, ...(paidByCredit ? { paidByCredit } : {}), topUp: { of: 'P-0001', total: 90, day: '2026-12-01' } });
  assert.deepStrictEqual(topUpWords(t({ credit: 15, parts: { ahead: 15 } })), { key: 'R{amount} added to your money paid ahead (your R{paid} payment on {date}).', vars: { amount: 15, paid: 90, date: '2026-12-01' } });
  assert.strictEqual(topUpWords(t({ credit: 0, parts: { contrib: 15 }, paid: ['L-0002'] })).key, 'R{amount} paid what you owed (your R{paid} payment on {date}).');
  assert.strictEqual(topUpWords(t({ credit: 15, parts: { ahead: 15 } }, ['L-0002'])).key, 'R{amount} paid what you owed (your R{paid} payment on {date}).');
  assert.strictEqual(topUpWords(t({ credit: 60, parts: { contrib: 75, ahead: 60 } })).key, 'R{amount} paid what you owed, and the rest was added to your money paid ahead (your R{paid} payment on {date}).');
  assert.strictEqual(topUpWords({ ...t({}), status: 'to-check' }), null);
});

/* ---------------- the real actions ---------------- */

const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (data, who = 'one') => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const asRobot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL } }, data: { sid: 'demo', ...data } });
let docs;
function world({ owes = true, hold = false } = {}) {
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, person: 'Invented One', openedAt: ago(20), due: ago(15) },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Thandi', surname: 'Inventedson', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' },
      calls: { 'L-0001': 'paid' }, credit: 0, creditLog: [], family: [], ...(hold ? { onHold: { since: ago(2), callId: 'L-0002', fromDue: true } } : {}) },
    [`${S}/payments/P-0001`]: { ...conf('P-0001', 75), items: ['L-0001'], applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } },
      receivedAt: ago(10), decidedAt: ago(9), recordedBy: '', decidedBy: 'Admin two' },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: day(10), desc: 'BP0001 INVENTED', amount: 90, payNos: ['P-0001'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: day(10), desc: 'BP0001 INVENTED', in: 90, out: 0, fee: 0, bal: 90 },
    [`${S}/private/counters`]: { nextPay: 1 },
  };
  if (owes) docs[`${S}/calls/L-0002`] = { id: 'L-0002', open: true, amount: 75, person: 'Invented Two', openedAt: ago(hold ? 8 : 1), due: hold ? ago(3) : new Date(NOW + 4 * DAY) };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {} }; env.waitUntil = null;
}
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);
const logged = (action) => of('log').filter((l) => l.action === action);
const err = (p) => p.then(() => '', (e) => String(e.message || e));

test('ask, then a different admin confirms: the difference pays what is owed, the line holds both, it counts from the confirm', async () => {
  world();
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 100 }))), /shows R90/);
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  assert.strictEqual(r.diff, 15);
  const t = docs[`${S}/payments/${r.payNo}`];
  assert.deepStrictEqual([t.status, t.amount, t.topUpOf, t.recordedBy, t.source, t.method, t.paidOn, t.items], ['to-check', 15, 'P-0001', 'one@test.local', 'topup', 'EFT', day(10), ['L-0002']]);
  assert.match(t.checks, /Top-up of P-0001: its bank line shows R90; P-0001 counts R75, so R15 more\. Asked by Admin one/);
  assert.strictEqual(docs[`${S}/payments/P-0001`].topUpOpen, r.payNo);
  assert.strictEqual(logged('Top-up asked').length, 1);
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90 }, 'two'))), /is waiting for a check/, 'one open top-up per payment');
  // The asker never confirms it, Claude never confirms it.
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }))), /You asked for this top-up\. A different admin must confirm it\./);
  assert.match(await err(adminDecidePayment(asRobot({ no: r.payNo, decision: 'confirmed' }))), /Claude \(the robot\) cannot do this/);
  assert.match(await err(adminTopUp(asRobot({ no: 'P-0001', total: 90 }))), /Claude \(the robot\) cannot do this/);
  const asked = docs[`${S}/payments/${r.payNo}`].receivedAt;
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'));
  const d = docs[`${S}/payments/${r.payNo}`], m = docs[`${S}/members/BP-0001`];
  assert.strictEqual(d.status, 'confirmed');
  assert.ok(d.receivedAt.getTime() >= asked.getTime() && Date.now() - d.receivedAt.getTime() < 60e3, 'counts from the confirm');
  assert.strictEqual(m.part['L-0002'], 15, 'R15 towards L-0002, the rest still owed');
  assert.deepStrictEqual(docs[`${S}/statementLines/${KEY}`].payNos, ['P-0001', r.payNo]);
  assert.deepStrictEqual([docs[`${S}/payments/P-0001`].topUpOpen, docs[`${S}/payments/P-0001`].topUps, docs[`${S}/payments/P-0001`].amount], [null, [r.payNo], 75], 'the first payment keeps its amount');
  assert.strictEqual(docs[`${S}/ledger/pay-${r.payNo}`].amount, 15);
  assert.match(logged('Payment confirmed')[0].details, new RegExp(`${r.payNo} BP-0001 R15 · top-up of P-0001, counted from now`));
  // Topped up to the line: nothing more to top up, and nothing left on the list.
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90 }, 'two'))), /must be more than R90/);
  assert.deepStrictEqual((await adminTopUps(as({}))).rows, []);
});

test('nothing owed: the difference becomes money paid ahead; a rejected top-up frees the payment for another ask', async () => {
  world({ owes: false });
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  await adminDecidePayment(as({ no: r.payNo, decision: 'rejected', memberWhy: 'other' }, 'two'));
  assert.strictEqual(docs[`${S}/payments/P-0001`].topUpOpen, null);
  assert.deepStrictEqual(docs[`${S}/statementLines/${KEY}`].payNos, ['P-0001'], 'a rejected top-up is not tied');
  const r2 = await adminTopUp(as({ no: 'P-0001', total: 90 }, 'two'));
  await adminDecidePayment(as({ no: r2.payNo, decision: 'confirmed' }));
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 15);
  assert.match(docs[`${S}/members/BP-0001`].creditLog.at(-1).reason, new RegExp(`Paid R15 in advance .*${r2.payNo}`));
});

test('a hold is never back-dated: it ends when the top-up is confirmed, not when it was asked for', async () => {
  world({ hold: true });
  const r = await adminTopUp(as({ no: 'P-0001', total: 150 }, 'two'), {}).catch((e) => e);
  assert.match(String(r.message || ''), /shows R90/);
  docs[`${S}/statementLines/${KEY}`].amount = 150; docs[`${S}/bankLines/${KEY}`].in = 150;
  const ok = await adminTopUp(as({ no: 'P-0001', total: 150 }, 'two'));
  docs[`${S}/payments/${ok.payNo}`].receivedAt = ago(2.5); // asked before the hold began
  await adminDecidePayment(as({ no: ok.payNo, decision: 'confirmed' }));
  const m = docs[`${S}/members/BP-0001`];
  assert.strictEqual(m.calls['L-0002'], 'paid');
  assert.ok(!m.onHold, 'the hold ended');
  const h = m.holds.at(-1);
  assert.ok(Date.now() - rules.whenMs(h.until) < 60e3, `ended at the confirm, not at the ask (${h.until})`);
  assert.notStrictEqual(h.how || h.endedBy, 'paid-in-time');
});

test('Claude suggests, a full admin asks for it, a different full admin confirms; Claude never asks or confirms', async () => {
  world();
  assert.ok(ROBOT_ACTIONS.has('adminTopUpSuggest') && !ROBOT_ACTIONS.has('adminTopUp') && !ROBOT_ACTIONS.has('adminTopUpDismiss'));
  assert.match(await err(adminTopUpSuggest(as({ items: [{ no: 'P-0001', total: 90 }] }))), /Only Claude suggests/);
  const s = await adminTopUpSuggest(asRobot({ items: [{ no: 'P-0001', total: 90, why: 'Bank line 90, payment 75' }, { no: 'P-0001', total: 80 }] }));
  assert.deepStrictEqual(s.saved, [{ no: 'P-0001', diff: 15 }]);
  assert.match(s.refused[0].why, /shows R90/);
  assert.strictEqual(docs[`${S}/payments/P-0001`].topUpSuggest.by, 'Claude for Admin');
  assert.strictEqual(logged('Top-up suggested by Claude').length, 1);
  const list = await adminTopUps(as({}));
  assert.deepStrictEqual(list.rows.map((x) => [x.no, x.diff, !!x.suggest]), [['P-0001', 15, true]]);
  const robotList = await adminTopUps(asRobot({}));
  assert.deepStrictEqual(Object.keys(robotList.rows[0].suggest).sort(), ['at', 'total'], 'Claude reads numbers only');
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  const t = docs[`${S}/payments/${r.payNo}`];
  assert.deepStrictEqual([t.recordedBy, t.topUp.suggestedBy, docs[`${S}/payments/P-0001`].topUpSuggest], ['one@test.local', 'Claude for Admin', null]);
  assert.match(t.checks, /suggested by Claude for Admin/);
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }))), /You asked for this top-up/);
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'));
  assert.strictEqual(docs[`${S}/payments/${r.payNo}`].status, 'confirmed');
});

test('a suggestion can be dismissed with why; the guards are the same for Claude', async () => {
  world();
  docs[`${S}/payments/P-0001`].method = 'Cash deposit';
  docs[`${S}/statementLines/${KEY}`].amount = 80; docs[`${S}/bankLines/${KEY}`].in = 80;
  const s = await adminTopUpSuggest(asRobot({ items: [{ no: 'P-0001', total: 80 }] }));
  assert.match(s.refused[0].why, /cash deposit fee \(R5, kept by the society\)/);
  world();
  await adminTopUpSuggest(asRobot({ items: [{ no: 'P-0001', total: 90 }] }));
  await adminTopUpDismiss(as({ no: 'P-0001', why: 'Checked: R15 was the member\'s own mistake' }));
  assert.deepStrictEqual([docs[`${S}/payments/P-0001`].topUpSuggest, docs[`${S}/payments/P-0001`].topUpSuggestDone.dismissed], [null, true]);
  assert.strictEqual(logged('Top-up suggestion dismissed').length, 1);
});

test('the hand-credit warning stops the ask until the admin says go on; never the admin\'s own membership', async () => {
  world();
  docs[`${S}/members/BP-0001`].creditLog = [{ amount: 15, reason: 'Extra on the deposit', by: 'Admin two', at: ago(10) }];
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90 }))), /^Possible double: R15 was added by hand as money paid ahead/);
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, handOk: true }));
  assert.match(docs[`${S}/payments/${r.payNo}`].checks, /added by hand/);
  world();
  docs[`${S}/admins/one@test.local`].bp = 'BP-0001';
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90 }))), /your own membership/);
});

test('the first payment undone meanwhile, or the line tied to someone else: the confirm is refused', async () => {
  world();
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  docs[`${S}/payments/P-0009`] = { no: 'P-0009', bp: 'BP-0002', amount: 15, status: 'confirmed' };
  docs[`${S}/statementLines/${KEY}`].payNos = ['P-0001', 'P-0009'];
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))), /also tied to P-0009/);
  docs[`${S}/statementLines/${KEY}`].payNos = ['P-0001'];
  docs[`${S}/payments/P-0001`].status = 'undone';
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))), /is undone now\. Reject this top-up/);
  assert.strictEqual(docs[`${S}/payments/${r.payNo}`].status, 'to-check');
});

test('the three member sentences are translated (drafts) in every language, with their values', async () => {
  const keys = ['R{amount} added to your money paid ahead (your R{paid} payment on {date}).', 'R{amount} paid what you owed (your R{paid} payment on {date}).',
    'R{amount} paid what you owed, and the rest was added to your money paid ahead (your R{paid} payment on {date}).'];
  for (const code of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${code}.js`)).default;
    for (const k of keys) assert.ok(d[k] && ['{amount}', '{paid}', '{date}'].every((v) => d[k].includes(v)), `${code}: ${k}`);
  }
  // Never the words the society avoids with members.
  for (const k of keys) assert.ok(!/\b(cover|covered|claim|payout|premium|insurance|guaranteed)\b/i.test(k));
});

test('the member never reads a top-up before it is confirmed (waiting or not accepted); once confirmed, only where it went', async () => {
  const { hiddenFromMember } = await import('../../supabase/functions/api/lib/reads.js');
  const tok = { role: 'member', sid: 'demo', bp: 'BP-0001' }, path = `${S}/payments/P-0002`;
  const t = { no: 'P-0002', bp: 'BP-0001', topUpOf: 'P-0001', topUp: { total: 90, day: '2026-12-01', why: 'x', by: 'Admin one' } };
  assert.strictEqual(hiddenFromMember(tok, path, { ...t, status: 'to-check' }), true);
  assert.strictEqual(hiddenFromMember(tok, path, { ...t, status: 'rejected' }), true);
  assert.strictEqual(hiddenFromMember(tok, path, { ...t, status: 'confirmed' }), false);
  assert.strictEqual(hiddenFromMember({ role: 'admin' }, path, { ...t, status: 'to-check' }), false);
  assert.strictEqual(hiddenFromMember(tok, path, { no: 'P-0003', status: 'rejected' }), false, 'any other payment as before');
});

/* ---------------- the review of #326 ---------------- */

import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { adminRecordFromStatement, adminFixAmount } from '../../supabase/functions/api/lib/adminpay.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminReopenPayment } from '../../supabase/functions/api/lib/adminsuper.js';
import { confirmBlock } from '../../supabase/functions/api/lib/claim.js';

/** P-0001 with no bank line tied, and a free bank line of BP-0001 (R90) the admin chooses for its top-up. */
function chosenWorld() {
  world();
  delete docs[`${S}/statementLines/${KEY}`]; delete docs[`${S}/bankLines/${KEY}`];
  const d = day(10), key = lineKey({ d, in: 90, out: 0, fee: 0, bal: 990 });
  docs[`${S}/bankLines/${key}`] = { key, d, desc: 'BP0001 INVENTED', in: 90, out: 0, fee: 0, bal: 990 };
  return { key, d };
}

test('a chosen bank line is held from the ask: nobody records it meanwhile; a reject gives it back; a confirm keeps both on it', async () => {
  const { key, d } = chosenWorld();
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, key }));
  assert.deepStrictEqual([docs[`${S}/statementLines/${key}`].payNos, docs[`${S}/statementLines/${key}`].pendingTopUp], [['P-0001', r.payNo], r.payNo]);
  assert.match(await err(adminRecordFromStatement(as({ bp: 'BP-0002', amount: 90, date: d, line: 'BP0001 INVENTED 90.00 990.00', amounts: [90, 990], key }, 'two'))), new RegExp(`already tied to P-0001 and ${r.payNo}`));
  await adminDecidePayment(as({ no: r.payNo, decision: 'rejected', memberWhy: 'other' }, 'two'));
  assert.ok(!(`${S}/statementLines/${key}` in docs), 'given back: the record made for it is gone');
  const r2 = await adminTopUp(as({ no: 'P-0001', total: 90, key }, 'two'));
  await adminDecidePayment(as({ no: r2.payNo, decision: 'confirmed' }));
  const st = docs[`${S}/statementLines/${key}`];
  assert.deepStrictEqual([st.payNos, st.pendingTopUp, docs[`${S}/payments/${r2.payNo}`].status], [['P-0001', r2.payNo], null, 'confirmed']);
});

test('the confirm reads the bank records again: a record made from the chosen line, or a line tied to the first payment meanwhile, stops it', async () => {
  const { key, d } = chosenWorld();
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, key }));
  docs[`${S}/payments/P-0009`] = { no: 'P-0009', bp: 'BP-0002', amount: 90, status: 'to-check' };
  docs[`${S}/deposits/line${'c'.repeat(24)}`] = { id: `line${'c'.repeat(24)}`, date: d, amount: 90, status: 'assigned', payNo: 'P-0009', bp: 'BP-0002', lineKey: key };
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))), /also tied to P-0009/);
  // A slip top-up, and the first payment tied to a line meanwhile: ask again on that line.
  world();
  delete docs[`${S}/statementLines/${KEY}`];
  docs[`${S}/payments/P-0001`].proofRead = { amounts: [90] };
  const s = await adminTopUp(as({ no: 'P-0001', total: 90, why: 'The slip shows R90' }));
  assert.strictEqual(docs[`${S}/payments/${s.payNo}`].topUp.basis, 'slip');
  docs[`${S}/statementLines/${KEY}`] = { key: KEY, d: day(10), amount: 90, payNos: ['P-0001'] };
  assert.match(await err(adminDecidePayment(as({ no: s.payNo, decision: 'confirmed' }, 'two'))), /P-0001 was tied to a bank line meanwhile\. Reject this top-up and ask again from that line/);
  // The tie record no longer names the first payment.
  world();
  const t = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  docs[`${S}/statementLines/${KEY}`].payNos = [];
  assert.match(await err(adminDecidePayment(as({ no: t.payNo, decision: 'confirmed' }, 'two'))), /no longer tied to it/);
});

test('a payment with a top-up that counts or waits is never undone or re-opened on its own; a top-up\'s amount is never changed', async () => {
  world({ owes: false });
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  assert.match(await err(adminUndoPayment(as({ no: 'P-0001', reason: 'same money', dryRun: true }, 'two'))), new RegExp(`P-0001 has a top-up \\(${r.payNo}\\)\\. Undo or reject it first, then undo P-0001`));
  assert.match(await err(adminFixAmount(as({ no: r.payNo, amount: 20 }, 'two'))), /The amount of a top-up is the difference/);
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'));
  assert.match(await err(adminUndoPayment(as({ no: 'P-0001', reason: 'same money' }, 'two'))), /has a top-up/);
  assert.match(await err(adminUndoPayment(as({ no: r.payNo, reason: 'check it', again: true }, 'two'))), /is not checked again/);
});

test('a rejected top-up re-opened is the open top-up of its payment again', async () => {
  world();
  docs[`${S}/admins/boss@test.local`].super = true;
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  await adminDecidePayment(as({ no: r.payNo, decision: 'rejected', memberWhy: 'other' }, 'two'));
  assert.strictEqual(docs[`${S}/payments/P-0001`].topUpOpen, null);
  await adminReopenPayment(as({ no: r.payNo, reason: 'rejected by mistake' }, 'boss'));
  assert.strictEqual(docs[`${S}/payments/P-0001`].topUpOpen, r.payNo);
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90 }, 'two'))), /is waiting for a check/);
});

test('the owner\'s decision: Claude suggested it, so the admin Claude works for may ask for it but never confirm it', async () => {
  world();
  await adminTopUpSuggest(asRobot({ items: [{ no: 'P-0001', total: 90 }] }));
  assert.strictEqual(docs[`${S}/payments/P-0001`].topUpSuggest.byEmail, 'boss@test.local');
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  assert.strictEqual(docs[`${S}/payments/${r.payNo}`].topUp.suggestedByEmail, 'boss@test.local');
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'boss'))), /Claude suggested this top-up for you, so a different admin must confirm it/);
  assert.strictEqual(confirmBlock('two@test.local', docs[`${S}/payments/${r.payNo}`]), '');
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'));
  // The admin Claude works for asks for it; a different admin confirms.
  world();
  await adminTopUpSuggest(asRobot({ items: [{ no: 'P-0001', total: 90 }] }));
  const b = await adminTopUp(as({ no: 'P-0001', total: 90 }, 'boss'));
  assert.match(await err(adminDecidePayment(as({ no: b.payNo, decision: 'confirmed' }, 'boss'))), /You asked for this top-up/);
  await adminDecidePayment(as({ no: b.payNo, decision: 'confirmed' }, 'one'));
});

test('the hand-credit warning: the admin who confirms says it is not the same money too', async () => {
  world();
  docs[`${S}/members/BP-0001`].creditLog = [{ amount: 15, reason: 'Extra on the deposit', by: 'Admin two', at: docs[`${S}/payments/P-0001`].decidedAt }];
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, handOk: true }));
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))), /^Possible double: R15 was added by hand/);
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed', handOk: true }, 'two'));
  assert.strictEqual(docs[`${S}/payments/${r.payNo}`].status, 'confirmed');
});

test('a cash line: R5 comes off once (R155 cash captured as R75 gives R75); the confirm never counts more than the line less the fee', async () => {
  world({ owes: false });
  docs[`${S}/payments/P-0001`].method = 'Cash deposit';
  docs[`${S}/statementLines/${KEY}`].amount = 155; docs[`${S}/bankLines/${KEY}`].in = 155;
  const r = await adminTopUp(as({ no: 'P-0001', total: 155 }));
  assert.deepStrictEqual([r.diff, docs[`${S}/payments/${r.payNo}`].topUp.fee], [75, 5]);
  assert.match(docs[`${S}/payments/${r.payNo}`].checks, /less the cash deposit fee \(R5, kept by the society\)/);
  docs[`${S}/payments/${r.payNo}`].amount = 80; // as if changed some other way: the confirm still stops it
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))), /more than the bank line holds \(R155, less the cash deposit fee of R5\)/);
  docs[`${S}/payments/${r.payNo}`].amount = 75;
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'));
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 75);
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 155 }))), /cash deposit fee/);
});

/* ---------------- the re-review of #326 ---------------- */

import { moveBankLine } from '../../supabase/functions/api/lib/adminsuper.js';
import { restoreBlock } from '../../supabase/functions/api/lib/restore.js';

test('a held line is never moved; a reject gives back only what the hold added, so a tie made meanwhile stays', async () => {
  const { key } = chosenWorld();
  const boss = { name: 'Admin boss', email: 'boss@test.local' };
  docs[`${S}/payments/P-0009`] = { no: 'P-0009', bp: 'BP-0001', amount: 90, status: 'confirmed', paidOn: day(10) };
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, key }));
  assert.match(await err(moveBankLine('demo', boss, { from: 'P-0001', to: 'P-0009', reason: 'wrong payment' })), new RegExp(`held for top-up ${r.payNo}, waiting for a check\\. Decide it first`));
  // A move made some other way meanwhile (the line now names P-0009): the reject takes off only the hold's own payments.
  docs[`${S}/statementLines/${key}`].payNos = ['P-0009', r.payNo];
  await adminDecidePayment(as({ no: r.payNo, decision: 'rejected', memberWhy: 'other' }, 'two'));
  const st = docs[`${S}/statementLines/${key}`];
  assert.deepStrictEqual([st.payNos, st.pendingTopUp, st.how], [['P-0009'], null, 'admin'], 'P-0009 keeps its tie');
  // A line that named a payment before the hold gets exactly that back.
  const w2 = chosenWorld();
  docs[`${S}/payments/P-0008`] = { no: 'P-0008', bp: 'BP-0001', amount: 90, status: 'rejected' };
  docs[`${S}/statementLines/${w2.key}`] = { key: w2.key, d: w2.d, amount: 90, payNos: ['P-0008'], how: 'admin', note: 'was P-0008' };
  const r2 = await adminTopUp(as({ no: 'P-0001', total: 90, key: w2.key }));
  await adminDecidePayment(as({ no: r2.payNo, decision: 'rejected', memberWhy: 'other' }, 'two'));
  assert.deepStrictEqual([docs[`${S}/statementLines/${w2.key}`].payNos, docs[`${S}/statementLines/${w2.key}`].note], [['P-0008'], 'was P-0008']);
});

test('a top-up on a chosen line is never re-opened, and a top-up is never restored', async () => {
  const { key } = chosenWorld();
  docs[`${S}/admins/boss@test.local`].super = true;
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, key }));
  await adminDecidePayment(as({ no: r.payNo, decision: 'rejected', memberWhy: 'other' }, 'two'));
  assert.match(await err(adminReopenPayment(as({ no: r.payNo, reason: 'rejected by mistake' }, 'boss'))), /a bank line chosen for it\. Ask for a new top-up of P-0001 instead/);
  const t = { no: 'P-0002', bp: 'BP-0001', amount: 15, status: 'undone', undonePair: 'P-0001', topUpOf: 'P-0001', receivedAt: ago(1) };
  assert.match(restoreBlock(t, { no: 'P-0001', bp: 'BP-0001', status: 'confirmed' }), /P-0002 is a top-up of P-0001/);
});

/* ---------------- 2.84.1: each bank money counted once ---------------- */

import { depositId, depositIds, depositKeys } from '../../supabase/functions/api/lib/banklines.js';
import { oneLine } from '../../supabase/functions/api/lib/proposals.js';

/** A saved bank line and the id a deposit recorded from it had before 2.56.0 (no lineKey). */
async function oldLine(amount, d = day(10), bal = 1000 + amount) {
  const l = { key: lineKey({ d, in: amount, out: 0, fee: 0, bal }), d, desc: 'BP0001 INVENTED', in: amount, out: 0, fee: 0, bal };
  return { l, old: await depositId(l) };
}

test('an old deposit (no lineKey) and its statement line are one money; a record that is no saved line is never counted', async () => {
  const a = await oldLine(75), b = await oldLine(90, day(9)), c = await oldLine(75, day(8)), e = await oldLine(90, day(7));
  const pays = [conf('P-0001', 75), conf('P-0002', 75), conf('P-0003', 75), conf('P-0004', 75)];
  const deposits = [
    { id: a.old, status: 'assigned', payNo: 'P-0001', date: a.l.d, amount: 75 }, // the same R75 as statement line a
    { id: b.old, status: 'assigned', payNo: 'P-0002', date: b.l.d, amount: 90 }, // the same R90 as statement line b
    { id: `line${'d'.repeat(24)}`, status: 'assigned', payNo: 'P-0004', date: e.l.d, amount: 90, lineKey: 'L00000000000000ff' }, // its line is not saved
  ];
  const lines = [{ id: a.l.key, payNos: ['P-0001'], amount: 75, d: a.l.d }, { id: b.l.key, payNos: ['P-0002'], amount: 90, d: b.l.d },
    { id: c.l.key, payNos: ['P-0003'], amount: 75, d: c.l.d }, { id: 'L00000000000000ee', payNos: ['P-0003'], amount: 75, d: c.l.d }]; // a leftover under an old key
  const saved = [a.l, b.l, c.l, e.l];
  const bank = { lines: saved, depKey: depositKeys(deposits, saved, await depositIds(saved)) };
  // Before 2.84.1 P-0001 read as R150 on a R75 line (R75 "more"), P-0003 as R150, P-0004 as R90.
  assert.deepStrictEqual(tu.smallerThanLine(pays, deposits, lines, bank).map((r) => [r.no, r.line, r.diff]), [['P-0002', 90, 15]], 'only the real R15, counted once');
  const t1 = tu.bankTies('P-0001', deposits, lines, bank);
  assert.deepStrictEqual([t1.ties.length, t1.ties[0].amount, t1.ties[0].kind, t1.ties[0].recs.length, t1.loose], [1, 75, 'line', 2, []]);
  const p1 = pays[0];
  assert.match(tu.topUpPlan({ p: p1, payments: [p1], owners: own(p1), ties: t1.ties, loose: t1.loose, total: 150 }).stop, /shows R75\. The real amount must be exactly that/);
  // A leftover record under an old key, or a deposit whose line cannot be found: no top-up at all (not from a line, a chosen line or a slip).
  for (const no of ['P-0003', 'P-0004']) {
    const t = tu.bankTies(no, deposits, lines, bank), p = pays.find((x) => x.no === no);
    assert.strictEqual(t.loose.length, 1);
    assert.match(tu.topUpPlan({ p, payments: [p], owners: own(p), ...t, total: 90, why: 'The slip shows R90' }).stop, new RegExp(`${no} has a bank record that is not a line of a saved bank statement .*A top-up needs a real bank line`));
  }
  // Claude's set-to-its-amount (2.84.0) uses the same count: one line, and never with a loose record.
  assert.strictEqual(oneLine('P-0001', a.l.key, 75, t1.ties, t1.loose), '');
  assert.match(oneLine('P-0003', c.l.key, 75, ...Object.values(tu.bankTies('P-0003', deposits, lines, bank))), /not a line of a saved bank statement/);
});

/** BP-0001's P-0001 (R75), its bank line of R75, tied twice: an old deposit (no lineKey) and the statement line record. */
async function twiceWorld(amount = 75) {
  world({ owes: false });
  delete docs[`${S}/statementLines/${KEY}`]; delete docs[`${S}/bankLines/${KEY}`];
  const { l, old } = await oldLine(amount);
  docs[`${S}/bankLines/${l.key}`] = l;
  docs[`${S}/statementLines/${l.key}`] = { key: l.key, d: l.d, desc: l.desc, amount, payNos: ['P-0001'], bp: 'BP-0001', how: 'admin' };
  docs[`${S}/deposits/${old}`] = { id: old, date: l.d, amount, status: 'assigned', payNo: 'P-0001', bp: 'BP-0001', desc: l.desc };
  return { l, old };
}

test('an old deposit and its statement line for the same R75: not listed, the ask is refused, and a top-up asked before 2.84.1 cannot be confirmed', async () => {
  const { l, old } = await twiceWorld();
  assert.deepStrictEqual((await adminTopUps(as({}))).rows, [], 'not "smaller than its bank line"');
  const one = await adminTopUps(as({ no: 'P-0001' }));
  assert.deepStrictEqual(one.line, { total: 75, d: l.d }, 'the line counted once');
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 150 }))), /shows R75\. The real amount must be exactly that/);
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 75 }))), /must be more than R75/);
  const s = await adminTopUpSuggest(asRobot({ items: [{ no: 'P-0001', total: 150 }] }));
  assert.deepStrictEqual([s.saved, /shows R75/.test(s.refused[0].why)], [[], true], 'Claude cannot suggest it either');
  // A top-up asked while the line was counted twice (as 2.84.0 did: R150 from the two records, R75 more), waiting for a check.
  const dep = docs[`${S}/deposits/${old}`];
  delete docs[`${S}/deposits/${old}`]; docs[`${S}/bankLines/${l.key}`].in = 150; docs[`${S}/statementLines/${l.key}`].amount = 150;
  const r = await adminTopUp(as({ no: 'P-0001', total: 150 }));
  docs[`${S}/deposits/${old}`] = dep; docs[`${S}/bankLines/${l.key}`].in = 75; docs[`${S}/statementLines/${l.key}`].amount = 75;
  Object.assign(docs[`${S}/payments/${r.payNo}`].topUp, { line: 150, ties: [{ kind: 'deposit', id: old }, { kind: 'line', id: l.key }] });
  assert.strictEqual(docs[`${S}/payments/${r.payNo}`].amount, 75);
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))),
    /This top-up was worked out from R150, but the bank line of P-0001 holds R75: the same bank money was counted twice .*Reject this top-up/);
  assert.strictEqual(docs[`${S}/payments/${r.payNo}`].status, 'to-check');
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 0, 'no money counted twice');
  // It can be rejected as usual.
  await adminDecidePayment(as({ no: r.payNo, decision: 'rejected', memberWhy: 'other' }, 'two'));
  assert.deepStrictEqual([docs[`${S}/payments/P-0001`].topUpOpen, docs[`${S}/statementLines/${l.key}`].payNos, docs[`${S}/deposits/${old}`].alsoPays], [null, ['P-0001'], undefined]);
});

test('an old deposit and its statement line for a real R90: R15 is topped up once, tied to the statement line only', async () => {
  const { l, old } = await twiceWorld(90);
  assert.deepStrictEqual((await adminTopUps(as({}))).rows.map((x) => [x.no, x.line, x.diff]), [['P-0001', 90, 15]]);
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  assert.strictEqual(r.diff, 15);
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'));
  assert.deepStrictEqual([docs[`${S}/payments/${r.payNo}`].status, docs[`${S}/members/BP-0001`].credit], ['confirmed', 15]);
  assert.deepStrictEqual([docs[`${S}/statementLines/${l.key}`].payNos, docs[`${S}/deposits/${old}`].alsoPays], [['P-0001', r.payNo], undefined], 'one record per bank line');
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90 }))), /must be more than R90/);
});

test('a leftover statement line record under an old key, or a deposit with no saved line: not listed, no ask, no confirm', async () => {
  world({ owes: false });
  docs[`${S}/statementLines/L00000000000000ee`] = { key: 'L00000000000000ee', d: day(10), amount: 90, payNos: ['P-0001'] };
  assert.deepStrictEqual((await adminTopUps(as({}))).rows, []);
  const one = await adminTopUps(as({ no: 'P-0001' }));
  assert.match(one.preview.stop, /not a line of a saved bank statement/);
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90 }))), /P-0001 has a bank record that is not a line of a saved bank statement \(statement line L000000\)/);
  // The same leftover added after a top-up was asked: the confirm stops too.
  world({ owes: false });
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  docs[`${S}/deposits/manual1`] = { id: 'manual1', date: day(40), amount: 90, status: 'assigned', payNo: 'P-0001' };
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))), /P-0001 has a bank record that is not a line of a saved bank statement \(manual1\).*a top-up needs a real bank line/);
  // A slip with no line at all, and a deposit with no saved line: no slip top-up either.
  world({ owes: false });
  delete docs[`${S}/statementLines/${KEY}`];
  docs[`${S}/payments/P-0001`].proofRead = { amounts: [90] };
  docs[`${S}/deposits/manual2`] = { id: 'manual2', date: day(40), amount: 90, status: 'assigned', payNo: 'P-0001' };
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90, why: 'The slip shows R90' }))), /deposit manual2/);
});
