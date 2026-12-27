// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.2, the quick wins on the admin money pages (the owner, 26 Dec 2026): one Approvals number, one title and one button per check, the
// server's old page names put right, and a greyed fix that says why. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { newNames, caseView, goButton } from '../../web/admin/casetext.js';
import { checkGo, CHECK_ROW } from '../../web/admin/fixtext.js';
import { offWhy } from '../../web/admin/superwhy.js';
import { pageCounts, tabCounts, allItems } from '../../web/admin/aprows.js';
import { VIEW_SCREENS } from '../../supabase/functions/api/lib/usage.js';

const src = (f) => readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
/** The code without its comments (they keep the history, old names included). */
const code = (f) => src(f).split('\n').filter((l) => !/^\s*(\/\/|\/\*\*|\*)/.test(l)).map((l) => l.replace(/\s\/\/ .*$/, '')).join('\n');

test('the server\'s case texts say today\'s page names', () => {
  assert.strictEqual(newNames('Look at the slips, then use Bank lines'), 'Look at the slips, then open the statement in Bank and app');
  assert.strictEqual(newNames('Costs and bank charges not in the ledger yet. Book them in Fix the money, Money out.'), 'Costs and bank charges not in the ledger yet. Write them down in Checks on all records.');
  assert.strictEqual(newNames('Upload the statement in Bank vs app first.'), 'Upload the statement in Bank and app first.');
  assert.strictEqual(newNames('A different full admin approves it in To do, Needs your approval (F-0018).'), 'A different full admin approves it in Approvals (F-0018).');
  assert.match(caseView({ text: 'P-0440 R150 paid 2026-11-22: probably on bank line L1a2b3c (R300, 2026-11-23). Look at the slips, then use Bank lines', bps: ['BP-0101'], facts: [['Bank line', 'None linked']] }).why, /open the statement in Bank and app$/);
  for (const f of ['web/admin/nightcheck.js', 'web/admin/super.js', 'web/admin/fixmoney.js']) assert.doesNotMatch(code(f), /at the top of this page|Approvals \(To do\)|To do, Needs your approval/, f);
});

test('a check\'s one button lands on the thing: the statement at its section, the member by BP', () => {
  assert.deepStrictEqual(checkGo('bank', ['BP-0101', 'BP-0103']), { label: 'Open the statement', go: 'bankgap', tab: 'find' });
  assert.deepStrictEqual(checkGo('statement'), { label: 'Open Bank and app', go: 'bankgap' });
  assert.deepStrictEqual(checkGo('credit', ['BP-0102']), { label: 'Open BP-0102', bp: 'BP-0102' });
  assert.strictEqual(checkGo('credit', ['BP-0102', 'BP-0104']), null, 'several members: their BP numbers are the buttons');
  assert.deepStrictEqual(checkGo('fee', []), { label: 'Find the member', go: 'find' });
  assert.strictEqual(checkGo('nothing-known'), null);
  assert.match(goButton(checkGo('credit', ['BP-0102'])), /data-bp="BP-0102">Open BP-0102</);
  assert.match(goButton(checkGo('bank')), /data-go="bankgap" data-tab="find">Open the statement</);
  assert.strictEqual(goButton(null), '');
});

test('one name for the checks: To do\'s line and Money\'s row say Checks and open Checks on all records (2.92.6)', () => {
  const night = src('web/admin/nightcheck.js');
  assert.match(night, /<span class="tl">Checks<small>/);
  assert.match(src('web/admin/calls.js'), /listRow\('fixmoney', 'Checks', checksSub\(l\)/);
  assert.doesNotMatch(code('web/admin/nightcheck.js'), /export function moneyCheckView|function paint\(/, 'the Nightly check page is folded into Checks on all records');
  assert.ok(CHECK_ROW.bank[0] === 'Payments not seen in the bank');
});

test('a check line (2.92.6): no "What happens", "About this fix" or "Tap a line"; one button closed, one per thing opened; facts behind Facts; one How this works', () => {
  const fm = src('web/admin/fixmoney.js');
  assert.doesNotMatch(code('web/admin/fixmoney.js'), /What happens|About this fix|Tap a line to see its facts/);
  const line = fm.slice(fm.indexOf('function lineHtml('), fm.indexOf('function goMini('));
  assert.match(line, /<div class="ckgo">/, 'the one button of a closed line');
  const item = fm.slice(fm.indexOf('function itemHtml('), fm.indexOf('function rowHtml('));
  assert.ok(item.indexOf('goMini(x.go)') < item.indexOf('<summary>Facts</summary>'), 'each thing has its own button; its facts behind Facts');
  const how = (/export const HOW = '([^']+)'/.exec(fm) || [])[1];
  assert.ok(how && how.split(/\s+/).length <= 80, `How this works: ${how && how.split(/\s+/).length} words`);
});

test('the line by line fold is "Totals and Excel" with no upload of its own, and avoids the words members never read', () => {
  // 2.92.4: the fold is all that is left of the line by line check (its words in stmttotals.js).
  const bg = src('web/admin/bankgap.js'), mc = src('web/admin/stmttotals.js') + src('web/admin/moneycheck.js');
  const fold = bg.slice(bg.indexOf('const totalsFold'), bg.indexOf('</details>`;', bg.indexOf('const totalsFold')));
  assert.match(fold, /<span>Totals and Excel<\/span>/);
  assert.doesNotMatch(fold, /Choose the statement|for="bg-f"/);
  const shown = mc.split('\n').filter((l) => !/^\s*(\/\/|\/\*\*|\*)/.test(l)).join('\n');
  assert.doesNotMatch(shown, /cover started|The claim|claim<|from advance|Advance received|for calls|on calls/);
});

test('Bank shows Bank, App and apart under the headline', () => {
  assert.match(src('web/admin/bankgap.js'), /Bank \$\{rc\(g\.bank\)\}<\/span> · <span class="nw">App \$\{rc\(g\.app\)\}<\/span> · <span class="nw">\$\{g\.apart \? `\$\{rc\(g\.apart\)\} apart` : 'the same'\}/);
});

test('one Approvals number: To do and Money count what the page\'s For me tab counts', () => {
  const rows = [{ key: 'prop:Q-1', group: 'prop', kind: 'setAmount', next: 'accept', mayAccept: 'yes', state: 'accept' },
    { key: 'prop:Q-2', group: 'prop', kind: 'setAmount', next: 'confirm', state: 'yours' },
    { key: 'tie:L1', group: 'tie', next: 'accept', mayAccept: 'yes', state: 'accept' }];
  const p = { fixes: [{ x: { no: 'F-0001', kind: 'undoPayment' }, i: 0, mine: false }, { x: { no: 'F-0002', kind: 'undoPayment' }, i: 1, mine: true }], old: [], cells: [], credits: [], extra: [], payers: 2 };
  const c = pageCounts(rows, p, [], [], { email: 'a@example.com' });
  assert.deepStrictEqual(c, tabCounts(allItems(rows, p), []));
  assert.deepStrictEqual(c, { me: 5, others: 2 }, 'two to accept, one fix, two payer links; mine and my accept are with others');
  const todo = src('web/admin/todo.js'), calls = src('web/admin/calls.js');
  assert.match(todo, /pageCounts\(S\.approvals\.rows, approvalParts\(\)/);
  assert.match(todo, /rowsNow\(\)\.filter\(\(r\) => !line \|\| r\.key !== 'second'\)/, 'Needs your approval is in the one number');
  assert.match(calls, /listRow\('inbox', 'Approvals', c \? approvalsSub\(c\) : '', c \? c\.me : 0\)/);
  assert.match(src('web/admin/approvals.js'), /S\.approvals = \{ at: Date\.now\(\), counts: last\.counts \|\| \{\}, rows: last\.rows \|\| \[\] \}/);
});

test('a greyed fix on the member page says why, in one line', () => {
  assert.deepStrictEqual(offWhy({ status: 'confirmed' }), { reopen: 'Only for a payment that was rejected or undone.', undo: '', reopenClosed: '', restore: 'Only for a payment that was undone.' });
  assert.deepStrictEqual(offWhy({ status: 'undone', undonePair: 'P-0001' }), { reopen: 'Undone as the same money as another: use Restore instead.', undo: 'Only for a confirmed payment.', reopenClosed: 'Only for a confirmed payment.', restore: '' });
  assert.strictEqual(offWhy({ status: 'undone', undonePair: 'P-0001', restored: true }).restore, 'Restored already: a payment is restored only once.');
  assert.strictEqual(offWhy({ status: 'undone' }).restore, 'Only for a payment undone as the same money as another.');
  // 2.93.0: Re-open and Restore are one Bring it back (bringback.js says why it is off).
  for (const id of ['su-back', 'su-undo', 'su-reopen-closed']) assert.match(src('web/admin/super.js'), new RegExp(`id="${id}-why"`));
  assert.match(src('web/admin/super.js'), /\['su-back', backOff\(p, \{ isSuper: true \}\)\]/);
});

test('the screen counter counts every screen of today', () => {
  for (const v of ['me', 'history', 'buddy', 'paylink']) assert.ok(VIEW_SCREENS.m.includes(v), v);
  for (const v of ['bankgap', 'fixmoney', 'inbox', 'proposals', 'nightcheck', 'cash', 'joinfees', 'reftip', 'payers', 'topay', 'thisweek', 'society', 'othertools', 'health', 'how', 'look']) assert.ok(VIEW_SCREENS.a.includes(v), v);
  // Each new admin screen name here is one navTo opens (older names stay: a link to one opens another screen, which is counted).
  const app = src('web/admin/app.js');
  // 2.92.6: nightcheck and othertools open Checks on all records (adminnav.js moved), which is counted.
  // 2.106.0: proposals opens Society settings at that part (moved), which is counted.
  for (const v of ['bankgap', 'fixmoney', 'inbox', 'cash', 'joinfees', 'reftip', 'payers', 'topay', 'thisweek', 'society', 'health', 'how', 'look']) assert.match(app, new RegExp(`v === '${v}'`), v);
});
