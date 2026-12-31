// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Tidier admin screens, part 2 (web/admin/fixpick.js): the member page's "Fix a payment" asks what is wrong first and shows only that
// case's tool. Every tool stays reachable, the reason stays required and is filled in with words that pass the server's check.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { TOOLS, CASES, shownFor, pickLabel, pickHtml, chipsHtml, topUpWhy } from '../../web/admin/fixpick.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const sup = src('web/admin/super.js');

test('every tool of Fix a payment is reachable from a case, and from Show all tools', () => {
  const blocks = [...sup.matchAll(/data-fx="(\w+)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(blocks.slice().sort(), TOOLS.slice().sort(), 'each tool block in super.js is a known tool, once');
  for (const t of TOOLS) assert.ok(CASES.some(([k]) => shownFor(k).tools.includes(t)), t);
  assert.deepStrictEqual(shownFor('', true).tools, TOOLS.slice());
  // The buttons are the same ones as before, wired as before (super.js superWire).
  // 2.93.0 (fewer money tools): Re-open and Restore are one Bring it back (su-back); su-topup is Put the amount right.
  for (const id of ['su-ask', 'su-date', 'su-proof', 'su-move', 'su-back', 'su-undo', 'su-reopen-closed', 'su-topup']) {
    assert.match(sup, new RegExp(`id="${id}"`), id);
    assert.match(sup, new RegExp(`\\$\\('${id}'\\)\\.onclick|data-askclaude="payment"[^>]*id="${id}"|id="${id}" data-askclaude`), id);
  }
  assert.doesNotMatch(sup, /Do it by hand instead/, 'no second fold of every tool');
});

test('the cases from the owner, in the order asked', () => {
  assert.deepStrictEqual(CASES.map(([k, , tools]) => [k, tools]), [
    ['date', ['date']], ['proof', ['proof']], ['line', ['move']], ['notyet', ['undo', 'reopenClosed']], ['counted', ['undo', 'reopenClosed']],
    ['back', ['back']], ['amount', ['topup']], ['claude', ['claude']]]);
  assert.match(sup, /id="su-topup">Put the Amount Right</, '2.93.0: one button for a wrong amount, less or more');
});

test('nothing chosen shows no tool; a case shows its tool, its words and its chips; Ask Claude needs no reason', () => {
  assert.deepStrictEqual(shownFor(''), { tools: [], why: false, chips: [], words: '' });
  assert.deepStrictEqual(shownFor('date'), { tools: ['date'], why: true, chips: CASES[0][3], words: 'Wrong paid date' });
  assert.deepStrictEqual(shownFor('claude'), { tools: ['claude'], why: false, chips: [], words: '' });
  const all = shownFor('back', true);
  assert.ok(all.why && all.words === 'Undone or rejected by mistake' && all.chips.length >= 3);
});

test('the words put in the reason box pass the server check and say nothing private', () => {
  const words = CASES.flatMap(([k, w, , chips]) => (k === 'claude' ? chips : [w, ...chips])).concat(shownFor('', true).chips);
  for (const w of words) {
    // lib/adminsuper.js reasonOf: at least 3 letters, at most 160.
    assert.ok(typeof w === 'string' && w.trim().length >= 3 && w.length <= 160, String(w));
    assert.doesNotMatch(w, /\d{3,}|BP-|P-\d|@/, w);
    assert.doesNotMatch(w, /fraud|insur|premium|polic(y|ies)|claim|payout|\bcover|guarantee|forfeit/i, w);
  }
  for (const [k, , , chips] of CASES) if (k !== 'claude') assert.ok(chips.length >= 3 && chips.length <= 6 && new Set(chips).size === chips.length, k);
});

test('the question names the payment; the reason box is required as before', () => {
  assert.strictEqual(pickLabel('P-0454'), 'What is wrong with P-0454?');
  const h = pickHtml('P-0454');
  assert.match(h, /<label for="su-case" id="su-case-l">What is wrong with P-0454\?<\/label><select id="su-case"><option value="">Choose one<\/option>/);
  assert.strictEqual((h.match(/<option/g) || []).length, CASES.length + 1);
  assert.match(h, /<label for="su-r">Why \(kept in the log\)<\/label>/);
  assert.match(sup, /const need = \(\) => \{ if \(why\(\)\.length >= 3\) return true; toast\('Say why \(it is kept in the log\)\.', 'hint'\)/, 'still required');
  assert.match(chipsHtml(['Recorded twice', "Now on another member's list"], 'Recorded twice'), /^<button type="button" class="chip2 on" data-fxwhy="Recorded twice">Recorded twice<\/button><button type="button" class="chip2" data-fxwhy="Now on another member&#39;s list">/);
});

test('a greyed Top up says why, in one line', () => {
  assert.strictEqual(topUpWhy({ status: 'to-check' }, false), 'Only for a confirmed payment.');
  assert.strictEqual(topUpWhy({ status: 'confirmed', topUpOf: 'P-0001' }, false), 'A top-up is not topped up again: top up the payment it belongs to.');
  assert.strictEqual(topUpWhy({ status: 'confirmed' }, false), 'Not on your own membership: another full admin does it.');
  assert.strictEqual(topUpWhy({ status: 'confirmed' }, true), '');
  assert.match(sup, /\['su-topup', topUpWhy\(p, !!topBtn\(\)\)\]/);
  assert.match(sup, /id="su-topup-why"/);
});

test('the new file is kept on phones', () => {
  assert.match(src('web/admin/sw.js'), /'fixpick\.js'/);
});

test('2.99.4: a payment that paid only money ahead has the normal Undo; re-open for correction names it', async () => {
  const rules = await import('../../supabase/functions/api/lib/rules.js');
  const p = { no: 'P-0101', bp: 'BP-0042', status: 'confirmed', amount: 150, items: ['ADV2'], applied: { paid: [], credit: 150, short: {}, partBefore: {} } };
  const member = { bp: 'BP-0042', credit: 300, calls: { 'L-0001': 'paid' } }, calls = [{ id: 'L-0001', open: false, amount: 75 }];
  assert.match(rules.undoClosedPlan(member, p, calls, 75).error, /did not pay a closed contribution\. Use "Undo this confirmed payment" instead/);
  const r = rules.undoPlan(member, p, calls, 75);
  assert.deepStrictEqual([r.error, r.credit, r.unpay], [undefined, 150, []], 'the money ahead goes down, nothing is owed again');
});
