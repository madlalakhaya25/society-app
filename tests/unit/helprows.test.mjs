// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0 (the owner, 27 Dec 2026): Help to finish given from money paid ahead shows in the member's "Your payments", once, with the name; early
// help is named on the row of the payment it was kept from. Display only: what the server sends of a credit line, and how the member page
// shows it (the page's own functions, cut from web/member/app.js). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memberCreditLine } from '../../supabase/functions/api/lib/reads.js';
import { keepInTx, takeEarly } from '../../supabase/functions/api/lib/earlyrules.js';
import { giveInTx } from '../../supabase/functions/api/lib/boost.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { callPerson, earlyGifts, earlyKept, giftRows } from '../../web/member/memberux.js';
import { memDb } from './memdb.mjs';

const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
/** One top-level function or const of the page, as it is written there. */
const cut = (name) => { const i = app.search(new RegExp(`^(?:const ${name} =|function ${name}\\()`, 'm')); assert.ok(i >= 0, name); const s = app.slice(i); return s.slice(0, s.startsWith('function') ? s.indexOf('\n}\n') + 2 : s.search(/;(?: \/\/.*)?\n/) + 1); };
const NAMES = ['num', 'esc', 'ms', 'historyList', 'callWho', 'codeTag', 'forHtml', 'appliedTxt', 'PAY_LABEL', 'statusTxt', 'payRow', 'creditTxt', 'creditHtml', 'newestPayment', 'paymentsBox'];
const T = (d) => ({ toMillis: () => Date.parse(d) });
/** The page for this member: { list, row (as words), credit, newest, box }. names: { 'L-…': who }, or none read. */
function page(me, payments = [], names = {}) {
  const t = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  const f = new Function('ME', 'SOC', 'ACCT', 'OWED', 't', 'rand', 'mask', 'shortDay', 'sc', 'topUpTxt', 'whyTxt', 'callPerson', 'giftRows', 'earlyGifts', 'earlyKept',
    `${NAMES.map(cut).join('\n')}\nreturn { historyList, payRow, creditHtml, newestPayment, paymentsBox };`)(me, { levy: 75 }, { payments, calls: [], allCalls: Object.entries(names).map(([id, person]) => ({ id, person })) }, [], t, (n) => `R${n}`, (x) => x, (d) => String(d), (x) => x, () => '', () => '', callPerson, giftRows, earlyGifts, earlyKept);
  const words = (h) => h.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '|').replace(/\|[|\s]*/g, ' | ').replace(/ +/g, ' ').trim(), list = f.historyList();
  return { list, rows: list.map((p) => words(f.payRow(p))), credit: (me.creditLog || []).map((c) => words(f.creditHtml(c))), newest: f.newestPayment(list), box: words(f.paymentsBox(list)) };
}
const sent = (log) => log.map(memberCreditLine);
const pay = (no, more) => ({ no, amount: 75, items: ['L-9001'], status: 'confirmed', paidOn: '2026-12-01', receivedAt: T('2026-12-01T08:00Z'), decidedAt: T('2026-12-01T09:00Z'), applied: { paid: ['L-9001'], credit: 0, short: {} }, ...more });
const WHO = { 'L-9001': 'Mavis N.', 'L-9002': 'Oupa T.' };

test('what the server sends: one more plain fact, only on a gift from money paid ahead; never the payment, the family number or who', () => {
  const at = T('2026-12-20T10:00Z');
  assert.deepStrictEqual(memberCreditLine({ amount: -20, reason: 'Help to finish L-9002 (C-9002)', by: 'Member BP-9001', at }), { amount: -20, at, reason: 'Help to finish: L-9002', fromAhead: true });
  for (const [say, c] of Object.entries({ 'with a payment, or from early help': { amount: -20, reason: 'Help to finish L-9002 (C-9002)', ref: 'P-9001' }, 'taken back in an undo': { amount: 20, reason: 'Help to finish L-9002 (C-9002)', ref: 'P-9001' },
    'given back': { amount: 20, reason: 'Given back: help to finish L-9002 (C-9002)' }, 'used for a contribution': { amount: -75, reason: 'Used for L-9002' }, 'taken off by an admin': { amount: -20, reason: 'Wrong Help to finish L-9002' } })) {
    assert.deepStrictEqual(Object.keys(memberCreditLine(c)), ['amount', 'at', 'reason'], say);
  }
});

test('a gift from money paid ahead: one row, with the name and the day; never the newest payment', () => {
  const me = { calls: {}, creditLog: sent([{ amount: 75, reason: 'Paid 1 contribution in advance (P-9001)', at: T('2026-12-01T09:00Z') }, { amount: -20, reason: 'Help to finish L-9002 (C-9002)', at: T('2026-12-20T10:00Z') }]) };
  const r = page(me, [pay('P-9001')], WHO);
  assert.deepStrictEqual(r.rows, ['| Help to finish | R20 | For the late Oupa T. | L-9002 | 2026-12-20 | Paid from money paid ahead |', '| P-9001 | R75 | For the late Mavis N. | L-9001 | 2026-12-01 | Confirmed |']);
  assert.strictEqual(r.newest.no, 'P-9001', 'the receipt and the steps stay with the last real payment');
  assert.match(r.box, /Your payments \| P-9001 · Confirmed/);
  assert.strictEqual(r.credit[1], 'Help to finish for the late Oupa T. | L-9002 |');
  // Only the gift: the row on Pay is there, with no newest payment on it.
  const only = page({ ...me, creditLog: me.creditLog.slice(1) }, [], WHO);
  assert.deepStrictEqual([only.newest, only.box], [undefined, '| Your payments |']);
});

test('given back later: the row of the gift stays, and the money back is only in the Paid ahead list', () => {
  const r = page({ calls: {}, creditLog: sent([{ amount: -20, reason: 'Help to finish L-9002 (C-9002)', at: T('2026-12-20T10:00Z') }, { amount: 20, reason: 'Given back: help to finish L-9002 (C-9002)', at: T('2026-12-24T10:00Z') }]) }, [], WHO);
  assert.strictEqual(r.rows.length, 1);
  assert.deepStrictEqual(r.credit[1], 'Help to finish given back: L-9002 | For the late Oupa T. |');
});

test('a gift that came with a payment is on that payment only, also one undone since', () => {
  const p = pay('P-9003', { amount: 95, boost: 'C-9002', applied: { paid: ['L-9001'], credit: 20, boost: 20, short: {} } });
  const log = [{ amount: 20, reason: 'Paid R20 in advance (more than due on P-9003)', ref: 'P-9003', at: T('2026-12-01T09:00Z') }, { amount: -20, reason: 'Help to finish L-9002 (C-9002)', ref: 'P-9003', at: T('2026-12-01T09:00Z') }];
  const r = page({ calls: {}, creditLog: sent(log) }, [p], WHO);
  assert.strictEqual(r.rows.length, 1);
  assert.match(r.rows[0], /P-9003 \| R95 \| For the late Mavis N\. \| L-9001 \| , Help to finish · R20 to help finish/);
  const undone = page({ calls: {}, creditLog: sent([...log, { amount: 20, reason: 'Help to finish L-9002 (C-9002)', ref: 'P-9003', at: T('2026-12-02T09:00Z') }]) }, [{ ...p, status: 'undone' }], WHO);
  assert.strictEqual(undone.rows.length, 1);
});

test('early help: the payment says which family it went to, and what is still kept; no row of its own', () => {
  // The lines as the app writes them: R40 kept from P-9004, R15 of it given later (early.js, boost.js applyEarly).
  const docs = {}; env.db = memDb(docs);
  const m = { bp: 'BP-9001', status: 'active', credit: 40, creditLog: [] }, at = new Date('2026-12-20T10:00:00Z');
  keepInTx(m, { pay: 'P-9004', amount: 40, by: 'Admin one', approvedBy: 'Admin two' }, new Date('2026-12-10T10:00:00Z'));
  const { amount, pay: via } = takeEarly(m, { no: 'C-9002', callId: 'L-9002', want: 15, at });
  assert.strictEqual(giveInTx({ update() {} }, 'demo', { member: m, b: { no: 'C-9002', callId: 'L-9002', gifts: {} }, r: { no: 'C-9002', status: 'approved' }, want: amount, room: 500, via, at, by: 'The app', early: true }), 15);
  const log = sent(m.creditLog).map((c) => ({ ...c, at: T(c.at.toISOString()) }));
  assert.deepStrictEqual(earlyGifts(log, 'P-9004'), [{ no: 'L-9002', amount: 15 }]);
  assert.deepStrictEqual(earlyGifts(log, 'P-9005'), []);
  const p = pay('P-9004', { amount: 115, applied: { paid: ['L-9001'], credit: 40, early: 40, short: {} } });
  const r = page({ calls: {}, creditLog: log }, [p], WHO);
  assert.strictEqual(r.rows.length, 1);
  assert.match(r.rows[0], /· R15 to help finish for the late Oupa T\. · R25 kept for Help to finish/);
  assert.match(page({ calls: {}, creditLog: log }, [p]).rows[0], /· R15 to help finish · R25 kept/, 'no names read');
  assert.match(page({ calls: {}, creditLog: [] }, [p], WHO).rows[0], / · R40 kept for Help to finish/, 'nothing given yet');
  // Kept from two payments, given together: each payment says its own part.
  const two = [{ amount: 10, reason: 'Early help used: P-9004', at: T('2026-12-20T10:00Z') }, { amount: 5, reason: 'Early help used: P-9005', at: T('2026-12-20T10:00Z') }, { amount: -15, reason: 'Help to finish: L-9002', at: T('2026-12-20T10:00Z') }];
  assert.deepStrictEqual([earlyGifts(two, 'P-9004'), earlyGifts(two, 'P-9005')], [[{ no: 'L-9002', amount: 10 }], [{ no: 'L-9002', amount: 5 }]]);
});

test('early help marked after the payment was confirmed (the payment itself does not say so): its row still names the families', () => {
  const at = T('2026-12-23T10:00Z'), p = pay('P-9006', { amount: 40, items: ['ADV1'], applied: { paid: [], credit: 40, short: {} } });
  const log = sent([{ amount: 40, reason: 'Paid R40 in advance (P-9006)', ref: 'P-9006', at }, { amount: -40, reason: 'Kept for Help to finish (P-9006)', ref: 'P-9006', at },
    { amount: 15, reason: 'Early help used (P-9006)', ref: 'P-9006', at }, { amount: -15, reason: 'Help to finish L-9001 (C-9001)', ref: 'P-9006', at },
    { amount: 20, reason: 'Early help used (P-9006)', ref: 'P-9006', at }, { amount: -20, reason: 'Help to finish L-9002 (C-9002)', ref: 'P-9006', at }]);
  const row = (more = []) => page({ calls: {}, creditLog: log.concat(sent(more)) }, [p], WHO).rows;
  assert.strictEqual(row().length, 1, 'no row of its own');
  assert.match(row()[0], /in advance · R15 to help finish for the late Mavis N\. · R20 to help finish for the late Oupa T\. · R5 kept for Help to finish \|/);
  assert.doesNotMatch(row()[0], /kept as credit/, 'the R40 is not called credit too');
  // What was left goes back to money paid ahead: then it is credit again, and nothing is still kept.
  const back = row([{ amount: 5, reason: 'Early help back to money paid ahead (P-9006)', ref: 'P-9006', at: T('2026-12-27T10:00Z') }])[0];
  assert.match(back, /R5 was kept as credit · R15 to help finish/); assert.doesNotMatch(back, /kept for Help/);
  assert.deepStrictEqual([earlyKept(log, 'P-9007', 0), earlyKept([], 'P-9006', 40), earlyKept(undefined, 'P-9006')], [0, 40, 0]);
});

test('no names read: the number stands alone, and the contributions paid from money paid ahead stay as they were', () => {
  const me = { calls: { 'L-9001': 'credit' }, creditLog: sent([{ amount: -75, reason: 'Used for L-9001', at: T('2026-12-10T10:00Z') }, { amount: -20, reason: 'Help to finish L-9002 (C-9002)', at: T('2026-12-20T10:00Z') }]) };
  const r = page(me);
  assert.deepStrictEqual(r.rows, ['| Help to finish | R20 | Contribution L-9002 | 2026-12-20 | Paid from money paid ahead |', '| L-9001 | R75 | Contribution L-9001 | 2026-12-10 | Paid from money paid ahead |']);
  assert.deepStrictEqual(r.credit, ['Used for contribution L-9001', 'Help to finish: L-9002']);
  assert.strictEqual(page(me, [], WHO).credit[0], 'For the late Mavis N. | L-9001 |');
  assert.deepStrictEqual([giftRows(undefined), earlyGifts(undefined, 'P-9001')], [[], []]);
});
