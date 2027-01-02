// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.127.0: Pay says what to pay in cash at a bank or ATM: what is owed and the R5 cash deposit fee, once for a deposit. Words only: the amount said is the one
// that the server's own plan takes as paid in full with R5 over, never money ahead. The R5 is called the cash deposit fee for cash, and nothing else is.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { CASH_FEE } from '../../supabase/functions/api/lib/topup.js';
import { cashPay } from '../../web/member/memberux.js';
import { CASH_DIFF } from '../../web/member/slipmatch.js';
import { planLines, cashPaid } from '../../web/admin/plan.js';
import zu from '../../web/member/lang/zu.js';

const APP = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
const SOCIETY = { regFee: 65, levy: 75 }, call = (no, amount = 75, full = 75) => ({ no, amount, full, ...(amount < full ? { part: full - amount } : {}) });
const fee = CASH_DIFF;

test('what is said is paid in full by the server\'s plan, with the R5 as the fee and nothing ahead', () => {
  assert.strictEqual(fee, CASH_FEE);
  for (const [owed, total] of [[[call('L-1')], 80], [[call('L-1'), call('L-2')], 155], [[{ no: 'REG', amount: 65, full: 65 }], 70], [[{ no: 'REG', amount: 65, full: 65 }, call('L-1')], 145], [[call('L-1', 5)], 10]]) {
    const sum = owed.reduce((t, o) => t + o.amount, 0); assert.strictEqual(cashPay({ owed: sum, fee }), total);
    const a = rules.planFor(total, rules.defaultItems(owed, total, 75), owed, SOCIETY, { keepRound: rules.keepsRound({ method: 'Cash deposit' }) });
    assert.deepStrictEqual([a.paid, a.short, a.credit, a.roundup], [owed.map((o) => o.no), {}, 0, 5], `R${total}`);
  }
  // Help ticked as well: the help still counts, and the rest is what is owed with the fee.
  const owed = [call('L-1')]; assert.strictEqual(cashPay({ owed: 75, help: 20, fee }), 100); assert.strictEqual(rules.helpCounts(100, 20, owed), 20);
});

test('no amount is said where the R5 would not be the fee', () => {
  assert.strictEqual(cashPay({ owed: 0, fee }), 0, 'nothing owed: nothing is made up');
  assert.strictEqual(cashPay({ owed: 0, help: 20, fee }), 0, 'only help: R5 more would be money paid ahead');
  assert.strictEqual(cashPay({ owed: 150, one: 75, fee }), 0, 'one of two: R5 more goes to the next one');
  assert.strictEqual(cashPay({ owed: 75, pot: 5, fee }), 0, 'with the R5 for the pot, R10 over would be money paid ahead');
});

/** The line on Pay, as the page writes it. */
function line({ owed = 75, help = 0, pot = 0, one = 0, t = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]) } = {}) {
  const src = APP.slice(APP.indexOf('function cashLine() {'), APP.indexOf('/**\n * The top of Pay step 1')), el = {};
  new Function('$', 't', 'esc', 'num', 'cashPay', 'CASH_DIFF', `const ME = { bp: 'BP-9001' }, OWED_TOTAL = ${owed}, PAY_ONE = ${one}, boostAdd = () => ${help}, potAdd = () => ${pot};\n${src}\ncashLine();`)(() => el, t, (s) => s, String, cashPay, fee);
  return el.innerHTML.replace(/<[^>]+>/g, '');
}
test('Pay says it to cash payers only, with the reference and the slip as before', () => {
  assert.strictEqual(line(), 'Paying cash at a bank or ATM? Pay R80: R75 + the R5 cash deposit fee. Use BP-9001 as the reference and take a photo of the slip.');
  assert.match(line({ owed: 150 }), /Pay R155: R150 \+ the R5 cash deposit fee/);
  for (const o of [{ owed: 0 }, { owed: 150, one: 75 }, { pot: 5 }]) assert.strictEqual(line(o), 'Paying cash at a bank or ATM? Use BP-9001 as the reference and take a photo of the slip.');
  assert.match(line({ t: (s, v) => zu[s].replace(/\{(\w+)\}/g, (_, k) => v[k]) }), /R80.*R75.*R5.*BP-9001/);
  assert.match(APP, /function payTop\(\) \{\n  cashLine\(\);/, 'drawn again when the help or one contribution is chosen');
});

test('R5 or less over on a cash deposit is called the cash deposit fee, on both sites; other money keeps its words', () => {
  const plan = { paid: ['L-0001'], took: { 'L-0001': 75 }, roundup: 5 }, last = (cash) => planLines(plan, 75, [], cash).at(-1).text;
  assert.match(last(true), /^R5 {2}cash deposit fee, kept by the society/); assert.match(last(false), /round-up kept by the fund/);
  assert.match(rules.amountNote(80, 75, { cash: true }), /the extra R5 is the cash deposit fee, kept by the society$/);
  assert.match(rules.amountNote(80, 75, { cash: true, keepRound: false }), /came by bank transfer/);
  assert.match(rules.amountNote(90, 75, { cash: true }), /extra R15 becomes credit/);
  for (const p of [{ method: 'Cash deposit' }, { method: 'Bank deposit', from: 'Bank statement: ATM CASH DEPOSIT' }, { method: 'EFT' }, { method: 'Cash to an admin' }, { from: 'Payment Received: A Test' }, null]) assert.strictEqual(cashPaid(p), rules.cashPaid(p));
  assert.deepStrictEqual([{ method: 'Cash deposit' }, { method: 'EFT' }, { method: 'Cash to an admin' }].map(cashPaid), [true, false, false]);
  const own = (how) => { const src = APP.slice(APP.indexOf('function payPlanLines('), APP.indexOf('/** A contribution\'s number, small'));
    return new Function('t', 'num', 'mask', 'OWED', 'SOC', 'potAdd', 'helpGive', `${src}\nreturn payPlanLines({ roundup: 5 }, '${how}')`)((s, v = {}) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]), String, String, [], { levy: 75 }, () => 0, () => 0)[0][1]; };
  assert.strictEqual(own('Cash deposit'), 'R5 cash deposit fee'); assert.strictEqual(own('Cash to an admin'), 'R5 round-up kept by the fund');
});
