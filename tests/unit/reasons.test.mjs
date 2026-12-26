// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The common reasons admins can choose, and "Other: type it" (web/admin/reasons.js): the lists pass the server's own checks, the
// control sends plain text in the same field as before, and the places where the typed words are the check still ask for typing.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { REASONS, OTHER, startOf, reasonHtml, reasonPicked, reasonEl } from '../../web/admin/reasons.js';
import { PAY_REASONS } from '../../web/admin/payreasons.js';
import { TOOLS } from '../../web/admin/fixtext.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { REASON_MIN } from '../../supabase/functions/api/lib/extratime.js';

const dir = new URL('../../web/admin/', import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), 'utf8');
const all = Object.entries(REASONS).flatMap(([place, words]) => words.map((w) => [place, w]));

test('each place has 3 to 6 short reasons that pass the server checks', () => {
  for (const [place, words] of Object.entries(REASONS)) {
    assert.ok(words.length >= 3 && words.length <= 6, `${place}: ${words.length}`);
    assert.strictEqual(new Set(words).size, words.length, `${place}: the same reason twice`);
  }
  for (const [place, w] of all) {
    // The shortest limit is 120 letters; the longest minimum for these places is 5 letters (extra time, more than 2 new people, a name hold).
    assert.ok(w.length <= 60 && w.replace(/[^A-Za-z]/g, '').length >= Math.max(5, REASON_MIN) && w === w.trim() && w !== OTHER, `${place}: ${w}`);
  }
});

test('the lists have no names or numbers, no words we never use, and nothing about health', () => {
  for (const [place, w] of all) {
    assert.doesNotMatch(w, /\d{3,}|BP-|P-\d|@/, `${place}: ${w}`);
    assert.doesNotMatch(w, /fraud|insur|premium|polic(y|ies)|claim|payout|\bcover|guarantee|forfeit/i, `${place}: ${w}`);
    assert.doesNotMatch(w, /sick|\bill\b|hospital|health|clinic|disab|pregnan/i, `${place}: ${w}`);
  }
});

test('a chosen reason is never read by the app as something else', () => {
  // A person who passed away is never "removed": the server refuses a reason that says so, so the list must not say so.
  for (const w of [...REASONS.remove, ...REASONS.replace]) assert.ok(!rules.deathReason(w), w);
  // The words the app itself writes in the family list and in the credit history, and reads back.
  for (const w of REASONS.remove) assert.doesNotMatch(w, /^(Merged|Moved to)/);
  for (const w of [...REASONS.creditOff, ...REASONS.undo]) assert.doesNotMatch(w, /^(Used for|Undone: P-|Paid .* in advance|Correction|Given back|Help to finish)|put back to unpaid/i);
});

test('the control: a list tied to its label, and the same text box as before under Other', () => {
  const h = reasonHtml('lf-r', 'left', { label: 'Reason', attrs: 'maxlength="200"' });
  assert.match(h, /^<label for="lf-r-w">Reason<\/label><select id="lf-r-w" data-why="lf-r"><option value="" selected>Choose one<\/option>/);
  assert.match(h, /<option value="other">Other: type it<\/option><\/select><div id="lf-r-o" hidden><label for="lf-r">Type the reason<\/label><input id="lf-r" autocomplete="off" maxlength="200" value=""><\/div>$/);
  assert.strictEqual((h.match(/<option/g) || []).length, REASONS.left.length + 2);
  assert.match(reasonHtml('a', 'remove'), /Now on another member&#39;s list/, 'escaped like everywhere on the page');
});

test('a value filled in already: in the list it is chosen, else Other opens with the text', () => {
  assert.deepStrictEqual([startOf('remove', 'Listed twice'), startOf('undo', 'Same money as P-0431'), startOf('undo')], ['Listed twice', OTHER, '']);
  const listed = reasonHtml('ask-i', 'remove', { value: 'Listed twice' });
  assert.match(listed, /<option value="Listed twice" selected>/); assert.match(listed, /id="ask-i-o" hidden>/); assert.match(listed, /<input id="ask-i"[^>]* value="Listed twice">/);
  const other = reasonHtml('ask-i', 'undo', { value: 'Same money as P-0431 "x"' });
  assert.match(other, /<option value="other" selected>/); assert.match(other, /id="ask-i-o"><label/, 'the text box shows'); assert.match(other, / value="Same money as P-0431 &quot;x&quot;">/);
});

test('choosing puts the words in the text box; Other opens it, and what was typed comes back', () => {
  const s = { value: '' }, input = { value: '', dataset: {} }, box = { hidden: true };
  const pick = (v) => { s.value = v; reasonPicked(s, input, box); return [input.value, box.hidden]; };
  assert.deepStrictEqual(pick('Listed twice'), ['Listed twice', true]);
  assert.deepStrictEqual(pick(OTHER), ['', false], 'a chosen reason is not left behind as typed words');
  input.value = 'My own words';
  assert.deepStrictEqual(pick('Added by mistake'), ['Added by mistake', true]);
  assert.deepStrictEqual(pick(OTHER), ['My own words', false]);
  assert.deepStrictEqual(pick(''), ['', true], 'nothing chosen: nothing is sent, so the check for a reason still stops it');
  const page = { 'x-o': box, 'x-w': 'list', x: 'text' };
  assert.strictEqual(reasonEl('x', (id) => page[id]), 'list'); box.hidden = false;
  assert.strictEqual(reasonEl('x', (id) => page[id]), 'text');
});

test('every list is used, and every place asked for has a list', () => {
  const src = readdirSync(dir).filter((f) => f.endsWith('.js') && f !== 'reasons.js').map(read).join('\n');
  const used = new Set([...src.matchAll(/reasons: '(\w+)'/g)].map((m) => m[1]).concat([...src.matchAll(/reasonHtml\([^,]+, '(\w+)'/g)].map((m) => m[1]),
    ['restartParts', 'stopParts'].filter((k) => src.includes(`'${k}'`)), TOOLS.map((t) => t[0])));
  assert.deepStrictEqual([...used].sort(), Object.keys(REASONS).sort());
  assert.match(src, /reasonHtml\(`fmw-\$\{id\}`, id,/, 'Fix the money: one list for each fix');
  assert.match(read('todoitems.js'), /closest\('\[data-why\]'\)[\s\S]{0,160}reasonPicked\(el, \$\(id\), \$\(id \+ '-o'\)\)/, 'one listener for every list');
  assert.doesNotMatch(read('todoitems.js'), /[^.\w]prompt\(/, "never the browser's own pop-up box");
  assert.match(read('sw.js'), /'reasons\.js'/);
});

test('typing only where the typed words are the check', () => {
  const items = read('todoitems.js'), bank = read('moneycheck.js') + read('bankgap.js'), sup = read('super.js');
  const asks = [items, bank, read('fixmoney.js')].flatMap((s) => s.split('\n').filter((l) => /askText\(/.test(l)));
  // 2.72.0: "The payment is more than the bank line" went with the money check's one-tap tie (the tiers send it to Bank vs app now).
  // 2.92.4: "What is this line?" went with the line by line check: This statement's "Add a note" asks "What is this bank line?".
  for (const words of ['as super admin?', 'Check the amount of', 'What is this bank line?', 'Is this a second bank line?', 'What was this cost?']) {
    const line = asks.find((l) => l.includes(words));
    assert.ok(line && !/reasons:/.test(line), words);
  }
  assert.match(items, /<label for="rs\$\{i\}">Why approve with the warnings above[^<]*<\/label><input id="rs/);
  assert.match(items, /<label for="ask-l">The bank statement line of the second payment<\/label><input id="ask-l"/);
  assert.match(read('payouts.js'), /<label for="pbr\$\{i\}">Why pay more than the bank has shown<\/label><input id="pbr/);
  for (const id of ['sa-n', 'po-w', 'bo-w', 'wf-r']) assert.match(sup, new RegExp(`<label for="${id}">[^<]*</label><input id="${id}"`), id);
  assert.match(read('members.js'), /<input id="aqp\$\{i\}"/);
});

test('the reason the member reads stays its own fixed list, first in the question, and says so', () => {
  assert.deepStrictEqual(PAY_REASONS.map(([k]) => k), ['slip', 'bank', 'amount', 'double', 'someone', 'other', 'test']); // 2.88.0: test (a bank test under R5)
  const items = read('todoitems.js'), undo = items.slice(items.indexOf('export function askUndo'), items.indexOf('export function dblProof'));
  assert.ok(undo.indexOf('whyPick(') < undo.indexOf("reasonHtml('ask-i', 'undo'"));
  assert.match(undo, /Note for the admins \(the member does not see it\)/);
  assert.match(items, /Why\? \(the member reads this\)/);
  const pick = items.slice(items.indexOf('const whyPick'), items.indexOf('function wireWhy'));
  assert.doesNotMatch(pick, /reasonHtml|<input/, 'no typed words to a member');
});
