// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.10: help to finish added to a payment counts only when the payment covers everything the member owes plus the help. Pay says
// so before the payment is sent: below the total there is no help line, only "nothing goes to help this time" and a button for the
// whole amount. The rule is one function (helpCounts), the same on the server (rules.js) and on the member's page (money.js), and
// the two agree on what is owed. Made-up members and names only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as page from '../../web/member/money.js';
import * as adminPage from '../../web/admin/money.js';
import { boostChoice } from '../../web/member/boostpick.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const SA = (s) => new Date(s.replace(' ', 'T') + ':00+02:00');
const SOC = { regFee: 65, levy: 75 };
const L1 = { id: 'L-0001', open: true, person: 'Test One', amount: 75, openedAt: SA('2026-12-01 09:00'), due: SA('2026-12-06 09:00') };
const L2 = { id: 'L-0002', open: true, person: 'Test Two', amount: 75, openedAt: SA('2026-12-03 09:00'), due: SA('2026-12-08 09:00') };
const mem = (more = {}) => ({ bp: 'BP-0904', status: 'active', regFee: { status: 'paid' }, calls: {}, ...more });
/** A payment waiting for a check, as saveSlip saves it. */
const waitingPay = (amount, member, calls) => {
  const owed = rules.owedItems(SOC, member, calls, []), items = rules.defaultItems(owed, amount, SOC.levy);
  return { no: 'P-0001', bp: member.bp, status: 'to-check', amount, items, plan: rules.planFor(amount, items, owed, SOC) };
};
/** What the member's page owes (app.js owedNow, without the page): the joining fee, then each open contribution, then stillOwed. */
function pageOwed(member, calls, waiting) {
  const part = (no) => Math.max(0, Number((member.part || {})[no] || 0)), out = [];
  if (SOC.regFee > 0 && member.status === 'active' && (member.regFee || {}).status !== 'paid') out.push({ no: 'REG', amount: SOC.regFee - part('REG'), full: SOC.regFee, part: part('REG') });
  calls.forEach((c) => { if (!(member.calls || {})[c.id]) out.push({ no: c.id, amount: c.amount - part(c.id), full: c.amount, part: part(c.id) }); });
  return page.stillOwed(out, waiting, member.credit, SOC.regFee > 0 && (member.regFee || {}).status !== 'paid');
}

test('one rule: the server, the member page and the admin page have the same helpCounts', () => {
  assert.strictEqual(page.helpCounts.toString(), rules.helpCounts.toString());
  assert.strictEqual(adminPage.helpCounts.toString(), rules.helpCounts.toString());
  // saveSlip uses it; the page uses it for the help line, the warning and what is sent.
  const member = read('../../supabase/functions/api/lib/member.js'), app = read('../../web/member/app.js');
  assert.match(member, /const give = rules\.helpCounts\(amount, want, owed\);/);
  assert.match(app, /const helpGive = \(\) => helpCounts\(payAmount\(\), boostAdd\(\), OWED\);/);
  assert.match(app, /const payPlanItems = \(\) => \{ const rest = Math\.round\(\(payAmount\(\) - helpGive\(\)\) \* 100\) \/ 100; return rest > 0\.004 \? defaultItems\(OWED, rest, SOC\.levy\) : \[\]; \};/,
    'only the money that is not help pays what is owed; a payment of the help alone pays nothing else (as saveSlip)');
  assert.match(member, /ask = rest > 0\.004 \? rules\.defaultItems\(owed, rest, society\.levy\) : \[\];/);
});

test('owing R75 with R20 help: below R95 nothing goes to help; R95 or more, the R20 counts', () => {
  const owed = [{ no: 'L-0001', amount: 75 }];
  for (const [amount, help] of [[0, 0], [20, 0], [74.99, 0], [75, 0], [90, 0], [94.99, 0], [95, 20], [100, 20], [170, 20]]) {
    assert.strictEqual(rules.helpCounts(amount, 20, owed), help, `R${amount}`);
  }
  assert.strictEqual(rules.helpCounts(95, 0, owed), 0, 'help not ticked');
});

test('owing nothing: the help alone counts; less than the help is all paid ahead', () => {
  assert.deepStrictEqual([10, 19.99, 20, 25].map((a) => rules.helpCounts(a, 20, [])), [0, 0, 20, 20]);
  assert.strictEqual(rules.helpCounts(20, 20, null), 20);
});

test('two families: the one chosen on Home is what is asked, and the same rule decides', () => {
  const A = { no: 'C-0003', person: 'Test A.', amount: 15 }, B = { no: 'C-0004', person: 'Test B.', amount: 20 };
  const { ask } = boostChoice([A, B], 'C-0004'), owed = [{ no: 'L-0001', amount: 75 }];
  assert.strictEqual(ask, B);
  assert.deepStrictEqual([90, 94, 95].map((a) => page.helpCounts(a, ask.amount, owed)), [0, 0, 20], 'R90 would cover the first family (R15), not the one chosen');
});

test('the server and the member page agree, with money paid ahead, part payments and payments waiting for a check', () => {
  const cases = [
    // [what, member, open calls, waiting payments, R help, the smallest amount that gives the help]
    ['owes one contribution', mem(), [L1], [], 20, 95],
    ['owes two', mem(), [L1, L2], [], 20, 170],
    ['owes nothing', mem({ calls: { 'L-0001': 'paid' } }), [L1], [], 20, 20],
    ['R30 paid ahead makes R75 into R45', mem({ credit: 30 }), [L1], [], 20, 65],
    ['R25 part-paid', mem({ part: { 'L-0001': 25 } }), [L1], [], 15, 65],
    ['R50 sent, being checked', mem(), [L1], 'R50', 20, 45],
    ['R75 sent for R150, being checked', mem(), [L1, L2], 'R75', 30, 105],
    ['joining fee open: credit does not count yet', mem({ regFee: { status: 'due' }, credit: 30 }), [L1], [], 20, 160],
  ];
  for (const [what, m, calls, w, help, from] of cases) {
    const waiting = w === 'R50' ? [waitingPay(50, m, calls)] : w === 'R75' ? [waitingPay(75, m, calls)] : w;
    const server = rules.owedItems(SOC, m, calls, waiting), mine = pageOwed(m, calls, waiting);
    assert.deepStrictEqual(mine.map((o) => [o.no, o.amount]), server.map((o) => [o.no, o.amount]), `${what}: the same still owed`);
    for (const amount of [0, 5, from - 20, from - 5, from - 0.01, from, from + 0.01, from + 5, from + 75]) {
      if (amount < 0) continue;
      const s = rules.helpCounts(amount, help, server), p = page.helpCounts(amount, help, mine);
      assert.strictEqual(p, s, `${what}, R${amount}`);
      assert.strictEqual(s, amount >= from ? help : 0, `${what}, R${amount}: help counts from R${from}`);
    }
  }
});

test('Pay: no help line below the total, a plain line and "I paid R{total}"; the help is sent only when it counts', () => {
  const app = read('../../web/member/app.js');
  const lines = app.slice(app.indexOf('function payPlanLines'), app.indexOf('// Drawn icons in front of each line'));
  // 2.62.0: one line for each family ticked.
  assert.match(lines, /if \(helpGive\(\)\) boostTicked\(\)\.forEach\(\(a\) => out\.push\(\['fund', t\('R\{amount\} to help finish for the late \{name\}'/, 'the help line only when it counts');
  assert.doesNotMatch(lines, /if \(boostAdd\(\)\) out\.push/);
  assert.match(lines, /if \(!\(a > 0\) \|\| !boostAdd\(\) \|\| helpGive\(\)\) return '';/, 'the warning only when help is ticked and does not count');
  assert.match(lines, /'R\{amount\} is less than R\{total\}, so nothing goes to help this time\. It pays what you owe first\.'/);
  assert.match(lines, /'R\{amount\} is less than R\{total\}, so nothing goes to help this time\. It is kept as your money paid ahead\.'/);
  assert.match(lines, /t\('I paid R\{total\}', \{ total: num\(total\) \}\)/);
  assert.match(lines, /const total = Math\.round\(\(OWED_TOTAL \+ boostAdd\(\) \+ potAdd\(\)\) \* 100\) \/ 100/);
  const show = app.slice(app.indexOf('function payShow'), app.indexOf('async function renderPay'));
  assert.match(show, /short = helpShort\(a\)/);
  assert.match(show, /fix\.onclick = \(\) => \{ \$\('pay-amt'\)\.value = fix\.dataset\.total; payShow\(\);/, 'the button fills the box; help stays ticked');
  // Exactly what is owed with help ticked: the warning still shows (before 2.55.10 the box was empty).
  assert.match(show, /\{ show\(''\); return; \}/);
  const send = app.slice(app.indexOf("$('b-pay').onclick"), app.indexOf('/* ---------- Payments waiting for signal'));
  // 2.62.0: every family ticked, only when the help counts; the first as boost too, for a server that reads only one.
  assert.match(send, /const help = helpGive\(\) > 0 \? boostTicked\(\) : \[\];/);
  assert.match(send, /\.\.\.\(help\.length \? \{ helps: help\.map\(\(a\) => a\.no\), boost: help\[0\]\.no \} : \{\}\)/);
  assert.match(send, /const helped = r\.helps \? help\.filter\(\(a\) => Number\(r\.helps\[a\.no\]\) > 0\) : r\.boost !== undefined && !\(Number\(r\.boost\) > 0\) \? \[\] : help;/, '"Payment received" follows the server');
  assert.match(send, /what: what\(items, help\)/, 'saved without signal: help named only when it counts');
});

test('the server says what counted, and tells the admin when help was asked but not counted', () => {
  const member = read('../../supabase/functions/api/lib/member.js');
  assert.match(member, /return \{ payNo: no, amount, items, boost: give,/);
  assert.match(member, /else if \(want > 0\) checks\.push\(`Help to finish for \$\{nosTxt\} not counted: /);
});

test('the new member text is in every language, with the agreed words for help to finish', () => {
  const keys = ['R{amount} is less than R{total}, so nothing goes to help this time. It pays what you owe first.',
    'R{amount} is less than R{total}, so nothing goes to help this time. It is kept as your money paid ahead.', 'I paid R{total}'];
  const words = { zu: /osizweni lokuphelelisa/, xh: /kuncedo lokugqibezela/, st: /thusong ya ho phethela/, tn: /thusong ya go feleletsa/ };
  for (const l of ['zu', 'xh', 'st', 'tn']) {
    const s = read(`../../web/member/lang/${l}.js`);
    for (const k of keys) {
      const m = new RegExp(JSON.stringify(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ': ("[^"]+")').exec(s);
      assert.ok(m, `${l}: ${k}`);
      const v = JSON.parse(m[1]);
      for (const slot of k.match(/\{\w+\}/g)) assert.ok(v.includes(slot), `${l}: ${slot} kept`);
      if (k !== 'I paid R{total}') assert.match(v, words[l]);
    }
  }
});
