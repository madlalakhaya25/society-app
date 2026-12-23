// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.12 (the owner, 23 Dec 2026): a member who owes nothing and opens Pay from Home's "Add it to a payment" sees only the help:
// no "You are up to date. Pay ahead…" line and no "1 ahead R75" quick amounts. Unticking the help brings them back; Pay opened by
// itself shows them as before; a member who owes something is unchanged. Made-up names only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { boostChoice, helpOnly } from '../../web/member/boostpick.js';

const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
const A = { no: 'C-0006', person: 'Mavis N.', amount: 20 };
/** Pay as renderPay draws it: what boostChoice gives, then the box ticked or not. */
const pay = ({ owed = 0, pick = '', untick = false }) => {
  const choice = boostChoice([A], pick);
  return helpOnly({ owed, fromHelp: choice.ticked, ticked: choice.ticked && !untick });
};

test('2.55.12: Pay for the help alone hides the pay-ahead prompts, and only then', () => {
  assert.strictEqual(pay({ pick: 'C-0006' }), true, 'owing nothing, from Add it to a payment: only the help');
  assert.strictEqual(pay({ pick: 'C-0006', untick: true }), false, 'the help unticked: the pay-ahead line and amounts come back');
  assert.strictEqual(pay({}), false, 'Pay opened by itself: as before');
  assert.strictEqual(pay({ owed: 1, pick: 'C-0006' }), false, 'owing something: unchanged');
  assert.strictEqual(pay({ owed: 2, pick: 'C-0006' }), false);
  assert.strictEqual(helpOnly({ owed: 0, fromHelp: false, ticked: true }), false, 'ticked by hand on a normal Pay: as before');
  assert.strictEqual(pay({ pick: 'C-0009' }), false, 'the family chosen is no longer asked: nothing ticked, as before');
});

test('2.55.12: Pay uses the rule for both the line and the quick amounts, and again when the help is ticked or unticked', () => {
  const body = app.slice(app.indexOf('async function renderPay()'), app.indexOf('function payGo('));
  const show = body.slice(body.indexOf('const aheadShow'), body.indexOf('aheadShow();'));
  // 2.62.0: with the boxes as they are now (one for each family asked: boostAdd adds every ticked one).
  assert.ok(/helpOnly\(\{ owed: OWED\.length, fromHelp: choice\.ticked\.length > 0, ticked: boostAdd\(\) > 0 \}\)/.test(show), 'the rule, with the box as it is now');
  assert.ok(show.includes("$('pay-uptodate').classList.toggle('hide', !(OWED.length === 0 && canAhead) || only)"), 'the "Pay ahead" line');
  assert.ok(show.includes("$('pay-quick').classList.toggle('hide', only)"), 'the "1 ahead" quick amounts');
  assert.ok(/\$\('pay-boost'\)\.onchange = \(\) => \{ aheadShow\(\);/.test(body), 'ticking or unticking the help draws them again');
  assert.strictEqual((body.match(/\$\('pay-uptodate'\)\.classList\.toggle/g) || []).length, 1, 'one place decides when the line shows');
  // The amount is still the help alone when the member owes nothing and the help is ticked.
  assert.ok(body.includes('const start = () => (owedTotal || (boostAdd() ? 0 : first)) + potAdd() + boostAdd()'));
});
