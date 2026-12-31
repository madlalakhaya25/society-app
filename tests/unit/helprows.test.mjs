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
import { callPerson, earlyGifts, earlyKept, giftRows, helpMoves, lessMoved, payHelps } from '../../web/member/memberux.js';
import { stageLine, stageList } from '../../web/member/beads.js';
import { memDb } from './memdb.mjs';

const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
/** One top-level function or const of the page, as it is written there. */
const cut = (name) => { const i = app.search(new RegExp(`^(?:const ${name} =|function ${name}\\()`, 'm')); assert.ok(i >= 0, name); const s = app.slice(i); return s.slice(0, s.startsWith('function') ? s.indexOf('\n}\n') + 2 : s.search(/;(?: \/\/.*)?\n/) + 1); };
const NAMES = ['myAcct', 'num', 'esc', 'ms', 'historyList', 'callWho', 'codeTag', 'helpsNow', 'movedTxt', 'movedOf', 'helpsHtml', 'forHtml', 'appliedTxt', 'PAY_LABEL', 'statusTxt', 'payRow', 'creditTxt', 'creditHtml', 'newestPayment', 'paymentsBox', 'receiptCard', 'payThread', 'trackCard'];
const T = (d) => ({ toMillis: () => Date.parse(d) });
/** The page for this member: { list, row (as words), credit, newest, box }. names: { 'L-…': who }, or none read. */
function page(me, payments = [], names = {}, helped = []) {
  const t = (s, v = {}) => s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
  const f = new Function('ME', 'SOC', 'ACCT', 'OWED', 't', 'rand', 'mask', 'shortDay', 'sc', 'topUpTxt', 'whyTxt', 'callPerson', 'giftRows', 'earlyGifts', 'earlyKept', 'payHelps', 'helpMoves', 'lessMoved', 'HELPED', 'beadIcon', 'msOf', 'stageLine', 'stageList', 'getLang',
    `${NAMES.map(cut).join('\n')}\nreturn { historyList, payRow, creditHtml, newestPayment, paymentsBox, receiptCard, trackCard };`)(me, { levy: 75 }, { bp: me.bp, payments, calls: [], allCalls: Object.entries(names).map(([id, person]) => ({ id, person })) }, [], t, (n) => `R${n}`, (x) => x, (d) => String(d), (x) => x, () => '', () => '', callPerson, giftRows, earlyGifts, earlyKept, payHelps, helpMoves, lessMoved, helped, () => '', (x) => x, stageLine, stageList, () => 'en');
  const words = (h) => h.replace(/<br>/g, ' ').replace(/<[^>]+>/g, '|').replace(/\|[|\s]*/g, ' | ').replace(/ +/g, ' ').trim(), list = f.historyList();
  return { list, rows: list.map((p) => words(f.payRow(p))), credit: (me.creditLog || []).map((c) => words(f.creditHtml(c))), newest: f.newestPayment(list), box: words(f.paymentsBox(list)), html: list.map((p) => f.payRow(p)), receipt: (i) => words(f.receiptCard(list[i])), track: (i) => words(f.trackCard(list[i])) };
}
const sent = (log) => log.map(memberCreditLine);
const pay = (no, more) => ({ no, amount: 75, items: ['L-9001'], status: 'confirmed', paidOn: '2026-12-01', receivedAt: T('2026-12-01T08:00Z'), decidedAt: T('2026-12-01T09:00Z'), applied: { paid: ['L-9001'], credit: 0, short: {} }, ...more });
const FAMS = [{ no: 'C-9001', call: 'L-9001', person: 'Mavis N.' }, { no: 'C-9002', call: 'L-9002', person: 'Oupa T.' }]; // memberBoost 'families'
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
  assert.deepStrictEqual(r.rows, ['| Help to finish for the late Oupa T. | L-9002 | R20 | 2026-12-20 | Paid from money paid ahead |', '| P-9001 | R75 | For the late Mavis N. | L-9001 | 2026-12-01 | Confirmed |']);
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
  const r = page({ calls: {}, creditLog: sent(log) }, [p], WHO, FAMS);
  assert.strictEqual(r.rows.length, 1);
  assert.match(r.rows[0], /P-9003 \| R95 \| For the late Mavis N\. \| L-9001 \| , R20 to help finish for the late Oupa T\. \| L-9002/);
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
  assert.deepStrictEqual(r.rows, ['| Help to finish | L-9002 | R20 | 2026-12-20 | Paid from money paid ahead |', '| L-9001 | R75 | Contribution L-9001 | 2026-12-10 | Paid from money paid ahead |']);
  assert.deepStrictEqual(r.credit, ['Used for contribution L-9001', 'Help to finish: L-9002']);
  assert.strictEqual(page(me, [], WHO).credit[0], 'For the late Mavis N. | L-9001 |');
  assert.deepStrictEqual([giftRows(undefined), earlyGifts(undefined, 'P-9001')], [[], []]);
});

test('2.105.0: a payment with help says which family, and how much, on its row, its receipt and its steps', () => {
  const me = { calls: {}, creditLog: [] }, one = pay('P-9010', { amount: 15, items: [], helps: ['C-9001'], applied: { boost: 15, helps: { 'C-9001': 15 }, credit: 15 } });
  const r = page(me, [one], WHO, FAMS);
  assert.strictEqual(r.rows[0], '| P-9010 | R15 | R15 to help finish for the late Mavis N. | L-9001 | 2026-12-01 | Confirmed |');
  assert.match(r.receipt(0), /Payment confirmed \| R15 to help finish for the late Mavis N\. \| L-9001 \| P-9010/, 'the amount once');
  assert.match(r.track(0), /P-9010 \| · R15 · R15 to help finish for the late Mavis N\./);
  // Before 2.62.0: boost, and no helps.
  assert.match(page(me, [pay('P-9011', { amount: 15, items: [], boost: 'C-9002', applied: { boost: 15, credit: 15 } })], WHO, FAMS).rows[0], /R15 to help finish for the late Oupa T\. \| L-9002/);
  // Several families, with a contribution.
  const two = pay('P-9012', { amount: 110, helps: ['C-9001', 'C-9002'], plan: { helps: { 'C-9001': 15, 'C-9002': 20 } }, applied: { paid: ['L-9001'], credit: 35, boost: 35, helps: { 'C-9001': 15, 'C-9002': 20 } } });
  assert.match(page(me, [two], WHO, FAMS).rows[0], /For the late Mavis N\. \| L-9001 \| , R15 to help finish for the late Mavis N\. \| L-9001 \| , R20 to help finish for the late Oupa T\. \| L-9002/);
  // Still waiting: from what it was sent for. Undone: as it was given.
  const w = page(me, [{ ...two, status: 'to-check', applied: undefined }], WHO, FAMS);
  assert.match(w.rows[0], /R15 to help finish for the late Mavis N\..*R20 to help finish for the late Oupa T\..*Being checked/);
  assert.match(w.receipt(0), /P-9012 · .*R20 to help finish for the late Oupa T\./);
  assert.match(page(me, [{ ...one, status: 'undone' }], WHO, FAMS).rows[0], /R15 to help finish for the late Mavis N\. .*Undone/);
  // Only one of the two got it when it was confirmed: only that one is said.
  assert.doesNotMatch(page(me, [{ ...two, applied: { ...two.applied, boost: 15, helps: { 'C-9001': 15, 'C-9002': 0 } } }], WHO, FAMS).rows[0], /Oupa/);
  // No name read (no signal, or an older server): the amount, never a wrong name.
  assert.strictEqual(page(me, [one]).rows[0], '| P-9010 | R15 | R15 to help finish | 2026-12-01 | Confirmed |');
  assert.match(page(me, [{ ...one, helps: ['C-9001'], applied: undefined, status: 'to-check' }]).rows[0], /\| Help to finish \|/);
  assert.deepStrictEqual(payHelps({ status: 'to-check' }, null), []);
});

test('2.118.0: help moved to another family: said once in plain words, on the row it came from; each family with what it has now', () => {
  const at = T('2026-12-29T10:00Z'), two = (ref) => [{ amount: 5, reason: 'Help to finish L-9002 (C-9002), moved to L-9001 (C-9001)', ref, at }, { amount: -5, reason: 'Help to finish L-9001 (C-9001), moved from L-9002 (C-9002)', ref, at }];
  const SAY = 'R5 of your help for the late Oupa T. now helps the family of the late Mavis N.';
  // From money paid ahead: a row for each family.
  const ahead = [{ amount: -20, reason: 'Help to finish L-9002 (C-9002)', at: T('2026-12-20T10:00Z') }];
  const r = page({ calls: {}, creditLog: sent([...ahead, ...two()]) }, [], WHO);
  assert.deepStrictEqual(r.rows, [`| Help to finish for the late Mavis N. | L-9001 | R5 | ${SAY} | 2026-12-29 | Paid from money paid ahead |`, '| Help to finish for the late Oupa T. | L-9002 | R15 | 2026-12-20 | Paid from money paid ahead |']);
  assert.strictEqual(r.credit[1], SAY, 'under Paid ahead: one line, in words');
  assert.match(app, /filter\(\(c\) => !\/\^Help moved here: \/\.test\(c\.reason\)\)/);
  // With a payment: on its row and its receipt.
  const p = pay('P-9010', { amount: 20, items: [], helps: ['C-9002'], applied: { boost: 20, helps: { 'C-9002': 20 }, credit: 20 } });
  const own = page({ calls: {}, creditLog: sent([{ amount: -20, reason: 'Help to finish L-9002 (C-9002)', ref: 'P-9010', at: T('2026-12-01T09:00Z') }, ...two('P-9010')]) }, [p], WHO, FAMS);
  assert.strictEqual(own.rows.length, 1);
  assert.match(own.rows[0], /P-9010 \| R20 \| R15 to help finish for the late Oupa T\. \| L-9002 \| · R5 of your help for the late Oupa T\. now helps the family of the late Mavis N\. \|/);
  assert.match(own.receipt(0), /R20 · R15 to help finish .*now helps the family of the late Mavis N\./);
  // All of it: only the family that has it now.
  const whole = page({ calls: {}, creditLog: sent([...ahead, ...two().map((c) => ({ ...c, amount: c.amount * 4 }))]) }, [], WHO);
  assert.deepStrictEqual(whole.rows, ['| Help to finish for the late Mavis N. | L-9001 | R20 | R20 of your help for the late Oupa T. now helps the family of the late Mavis N. | 2026-12-29 | Paid from money paid ahead |']);
  // Early help kept from a payment: what is still kept does not change.
  const e = pay('P-9004', { amount: 40, items: [], applied: { paid: [], credit: 40, early: 40, short: {} } });
  const log = [{ amount: 20, reason: 'Early help used (P-9004)', ref: 'P-9004', at: T('2026-12-23T10:00Z') }, { amount: -20, reason: 'Help to finish L-9002 (C-9002)', ref: 'P-9004', at: T('2026-12-23T10:00Z') }, ...two('P-9004')];
  assert.match(page({ calls: {}, creditLog: sent(log) }, [e], WHO).rows[0], /· R15 to help finish for the late Oupa T\. · R20 kept for Help to finish · R5 of your help for the late Oupa T\. now helps/);
  // No names read.
  assert.match(page({ calls: {}, creditLog: sent([...ahead, ...two()]) }).rows[0], /R5 of your help now helps another family\./);
});

test('2.105.0: a long name wraps next to the amount at 320 px (the title has its own width)', () => {
  const css = readFileSync(new URL('../../web/member/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.prow \.pgt\{max-width:calc\(100% - 90px\);overflow-wrap:break-word\}/);
  assert.match(page({ calls: {}, creditLog: sent([{ amount: -20, reason: 'Help to finish L-9002 (C-9002)', at: T('2026-12-20T10:00Z') }]) }, [], WHO).html[0], /<b class="pgt">Help to finish for the late Oupa T\. <small/);
});
