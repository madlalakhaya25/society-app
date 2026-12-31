// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.97.0: seven pages say what is wrong, why, and what to do, in place of a plain warning or error box. The parts with no page: which
// failure is which, the words for each reason a payment was not accepted, the size of the bars, the two stops on Families to pay and the
// comparison on Possible doubles. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { yr } from './year.mjs';
import { readFileSync } from 'node:fs';
import { failKind, failCard, FAIL_WORDS, UNCHANGED, clearStop } from '../../web/member/ui.js';
import { PAY_REASONS, PAY_NEXT, NEXT_NONE, payNext } from '../../web/member/payreasons.js';
import { waitBar } from '../../web/member/memberux.js';
import { waitFor, WAIT_DAYS } from '../../web/member/waiting.js';
import { seenBar, seenStop, accountStop } from '../../web/admin/moneystop.js';
import { dblCard, dblTable } from '../../web/admin/doubles.js';

const read = (p) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const err = (message, o = {}) => Object.assign(new Error(message), o);
const words = (html) => html.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

/* ---------- a page that cannot load ---------- */

const REACH = 'We could not reach the system. Please check your internet connection and try again.', SORRY = 'Something went wrong on our side. Please try again in a moment. If it keeps happening, tell an admin.';
test('which failure is which: no signal, our side, signed out, or the server\'s own words', () => {
  assert.strictEqual(failKind(err(REACH, { network: true }), false), 'offline');
  assert.strictEqual(failKind(err(REACH, { network: true }), true), 'weak', 'the phone has a connection but nothing came back');
  assert.strictEqual(failKind(err(SORRY, { network: true, status: 502 }), true), 'system', 'backend.js marks a 5xx as network too: never "no signal"');
  assert.strictEqual(failKind(err(SORRY, { network: true, status: 502 }), false), 'system');
  assert.strictEqual(failKind(err(SORRY, { code: 'internal' })), 'system');
  assert.strictEqual(failKind(err('Your sign-in has ended. Please sign in again.', { code: 'unauthenticated' })), 'out');
  assert.strictEqual(failKind(err('You do not have access to that.', { code: 'permission-denied' })), 'said');
  assert.strictEqual(failKind(null), 'system');
  // A bug in the page is our side too, and its raw words are never shown; a page file that did not arrive is the connection.
  const bug = new TypeError("Cannot read properties of undefined (reading 'x')");
  assert.strictEqual(failKind(bug), 'system'); assert.doesNotMatch(failCard(bug), /Cannot read|undefined/);
  assert.strictEqual(failKind(new TypeError('Failed to fetch dynamically imported module: https://x/y.js'), false), 'offline');
});

test('the card: one button, "Nothing was changed." only where it is certain, and never the server\'s markup', () => {
  const off = failCard(err(REACH, { network: true }), { sure: true, online: false });
  assert.strictEqual(words(off), 'No signal right now Nothing was changed. Check your data or Wi-Fi. Try again');
  assert.match(off, /role="alert"/); assert.strictEqual((off.match(/<button/g) || []).length, 1);
  assert.ok(!words(failCard(err(REACH, { network: true }), { online: false })).includes(UNCHANGED), 'a list drawn again after a save');
  const sys = words(failCard(err(SORRY, { network: true, status: 500 }), { sure: true }));
  assert.match(sys, /^Something is wrong on our side Nothing was changed\. It is not your phone or your data\./);
  assert.doesNotMatch(sys, /signal|Wi-Fi/);
  const out = failCard(err('x', { code: 'unauthenticated' }), { sure: true });
  assert.match(out, /data-fail="in">Sign in</); assert.doesNotMatch(out, /Try again|Nothing was changed/);
  assert.match(failCard(err('Only <b>full</b> admins.')), /Only &lt;b&gt;full&lt;\/b&gt; admins\./);
  assert.match(clearStop('bad', '<i>x</i>', '<p>y</p>'), /^<section class="hbox bad"><h3>.*<span>&lt;i&gt;x&lt;\/i&gt;<\/span><\/h3><div class="hbin"><p>y<\/p><\/div><\/section>$/);
});

test('member: "Nothing was changed." is never said about payments: it could read as "your payment did not go"', () => {
  assert.doesNotMatch(read('web/member/app.js'), /sure: true/);
});

test('admin: the card is only at calls that read; "sure" only on pages that are not drawn again after a save', () => {
  const files = ['todo', 'more', 'members', 'proposals', 'fixmoney', 'bankgap', 'topup', 'payers', 'olddeps', 'cashbatch', 'kin', 'callstop', 'week', 'health', 'problems', 'storage', 'reftip', 'autoties', 'approvals', 'app'];
  for (const f of files) assert.match(read(`web/admin/${f}.js`), /readFailed\(/, f);
  for (const f of ['todo', 'more', 'proposals', 'fixmoney', 'bankgap', 'topup', 'payers', 'cashbatch', 'kin', 'approvals']) assert.doesNotMatch(read(`web/admin/${f}.js`), /readFailed\([^\n]*sure: true/, `${f}: drawn again after a save`);
  // A failed save keeps its own message (toast), so no card with Try again can send it twice.
  for (const f of files) assert.doesNotMatch(read(`web/admin/${f}.js`), /(?:Save|Decide|Confirm|Approve|Paid|Undo|Reject)'[^\n]*readFailed\(/, f);
});

test('one failure is said once: the card on the page, or the pop-up of 2.96.0, never both; and never over another page', () => {
  const todo = read('web/admin/todo.js'), ap = read('web/admin/approvals.js');
  assert.match(todo, /failed: \(e\) => \{ if \(!bad\) notLoaded\(here, e, rowsView\); \}/);
  assert.strictEqual((todo.match(/if \(bad\) \{ if \(here\(\)\) readFailed\(\$\('todolist'\)/g) || []).length, 2, 'a list and Families to pay');
  assert.match(ap, /if \(bad && !loadErr\) notLoaded\(still, bad,/); assert.match(ap, /loadExtras\(\)\.catch\(\(e\) => \{ if \(!loadErr\) toast\(e\); \}\)/);
  assert.doesNotMatch(read('web/admin/more.js'), /notLoaded/, 'the money ledger has the card');
  assert.match(read('web/member/app.js'), /catch\(\(x\) => alertBox\(x, st\.v\)\)/, 'Back to a page that cannot load says why');
});

/* ---------- a payment that was not accepted ---------- */

test('every reason has its own heading and a next step; sending again only where that is right', () => {
  assert.deepStrictEqual(Object.keys(PAY_NEXT), PAY_REASONS.map(([k]) => k));
  const heads = Object.values(PAY_NEXT).concat([NEXT_NONE]).map((x) => x[0]);
  assert.strictEqual(new Set(heads).size, heads.length, 'each its own');
  for (const [k, x] of Object.entries({ ...PAY_NEXT, '': NEXT_NONE })) {
    assert.ok(x[0].length > 3 && x[0].length <= 34 && !/\.$/.test(x[0]), `${k}: a short heading`); assert.match(x[1], /\.$/, `${k}: a next step`);
  }
  assert.deepStrictEqual(Object.entries(PAY_NEXT).filter(([, x]) => x[2] === 'slip').map(([k]) => k), ['slip', 'amount'], 'the two the member can put right by sending again');
  for (const k of ['bank', 'double', 'someone', 'other', 'test', '', undefined, 'made-up']) assert.ok(['ask', ''].includes(payNext(k).act), String(k));
  assert.deepStrictEqual(payNext('other'), { head: 'An admin will contact you', why: '', next: 'Please do not pay or send it again before you have spoken to them.', act: '' });
  assert.deepStrictEqual([payNext('slip').head, payNext('slip').why], ['Please send this slip again', 'We could not read the slip. Please send a clear one.']);
  assert.deepStrictEqual([payNext('double').head, payNext('double').why], ['Same money as another payment', ''], 'the bar says it already');
  // Nobody pays the same money twice: wherever a member could think of paying again, the words say not to.
  for (const k of ['slip', 'bank', 'amount', 'someone', '']) assert.match(payNext(k).next, /do not pay again/i, k);
  assert.match(payNext('other').next, /do not pay or send it again/); assert.match(payNext('bank').next, /It will not count by itself/);
  const app = read('web/member/app.js'), fn = app.slice(app.indexOf('function notCounted('), app.indexOf('const partTxt'));
  assert.match(fn, /sent = !p\.recordedBy && !p\.topUp;/, 'an admin recorded it, or a top-up: the member did not send it');
  assert.match(fn, /\$\{sent \? step\('ok', 'check', t\('Sent'\)\) : ''\}/); assert.match(fn, /p\.topUp && payNext\(p\.memberWhy\)\.act === 'slip' \? '' : p\.memberWhy/, 'a top-up is never sent again'); assert.doesNotMatch(fn, /undoneReason|rejectNote|p\.reason|p\.note/, 'never what an admin typed');
});

test('the words made from a table have a translation in every language too', async () => {
  const all = [...Object.values(FAIL_WORDS).flatMap((x) => x.slice(1)), UNCHANGED, 'Try again', 'Sign in', ...Object.values(PAY_NEXT).concat([NEXT_NONE]).flatMap((x) => x.slice(0, 2))].filter(Boolean);
  for (const l of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${l}.js`)).default;
    assert.deepStrictEqual([...new Set(all)].filter((s) => !d[s]), [], l);
  }
});

/* ---------- the wait before support ---------- */

const ON = '2026-11-30', at = (day) => Date.parse(day + 'T10:00:00Z');
test('the bar of the wait: the dates of waiting.js, the days that passed and the days to go', () => {
  const p = { addedAt: new Date('2026-12-03T08:00:00Z') }, bar = (day) => waitBar(waitFor(p, ON, at(day)), day);
  assert.deepStrictEqual(bar('2026-12-26'), { start: '2026-12-03', from: '2027-01-02', left: 7, pct: 76.7 });
  assert.deepStrictEqual([bar('2026-12-03').pct, bar('2026-12-03').left], [0, WAIT_DAYS]);
  assert.strictEqual(bar('2027-01-01').left, 1, 'the day before');
  assert.strictEqual(bar('2027-01-02'), null, 'supported: no bar');
  const back = waitFor({ ...p, addedAt: new Date('2026-10-01'), backAt: new Date('2026-12-20T08:00:00Z') }, ON, at('2026-12-26'));
  assert.strictEqual(waitBar(back, '2026-12-26').start, '2026-12-20', 'after a member came back, from that day');
  assert.strictEqual(waitBar(waitFor(p, '', at('2026-12-26')), '2026-12-26'), null, 'the rule is not switched on: nobody waits');
});

test('My family says "supported", and the bar is not on Home', () => {
  const app = read('web/member/app.js'), fn = app.slice(app.indexOf('function waitTag('), app.indexOf('/** Why a death on this day'));
  assert.match(fn, /why = back \? /, 'the family of a member who came back waits for that, also when the person is on another list'); assert.doesNotMatch(fn, /cover/i); assert.match(fn, /role="img" aria-label=/);
  assert.strictEqual((app.match(/waitTag\(/g) || []).length, 2, 'the function, and the family list only');
});

/* ---------- Families to pay ---------- */

const bank = { banked: 9300, collected: 12000, notSeen: 2700, paidSoFar: 0, waiting: 11000, most: 9300 };
test('the bar of the money seen in the bank, from the server\'s figures', () => {
  assert.deepStrictEqual(seenBar(bank), { seen: 77.5, rest: 22.5, mark: 91.7, total: 11000 });
  assert.deepStrictEqual(seenBar({ ...bank, paidSoFar: 5000, waiting: 9000 }), { seen: 77.5, rest: 22.5, mark: 99, total: 14000 }, 'more than was collected: the mark stays inside the bar');
  assert.deepStrictEqual(seenBar({ banked: 0, collected: 0, paidSoFar: 0, waiting: 0 }), { seen: 0, rest: 100, mark: 1, total: 0 });
  const html = seenStop(bank, '<p>more</p>');
  assert.match(html, /<section class="hbox warn hsum ppbank"><h3>.*<span>Do not pay this yet<\/span>/);
  assert.match(html, /role="img" aria-label="R9,300 seen in the bank of R12,000 collected\. This payment is R11,000\."/);
  assert.match(words(html), /Seen in the bank R9,300 Still to be seen R2,700 Most for now \(fill in again first\) R9,300 more$/);
  assert.match(words(seenStop({ ...bank, most: 0 }, '')), /Most for now \(fill in again first\) nothing yet$/);
  assert.match(seenStop({ ...bank, paidSoFar: 5000, waiting: 6000 }, ''), /With this payment the family has R11,000 in all\./);
});

test('the bank account changed: last 4 digits only, the phone button only with a number, and the rule\'s words kept', () => {
  const p = { account: 'Sample Bank 62 1234 9028', accountWas: 'Sample Bank 62 5555 4471', accountChangedBy: 'Admin Two' };
  const html = accountStop(p, { cell: '072 555 0000' });
  assert.match(html, /<section class="hbox bad ppchg">.*The bank account changed/);
  assert.match(html, /aria-label="It was an account ending 4471\. Now an account ending 9028\."/);
  assert.doesNotMatch(html, /1234|5555|Sample Bank/, 'never more of either number');
  assert.match(html, /<a class="btn" href="tel:0725550000">/); assert.match(words(html), /Changed by Admin Two\. Phone the family before you approve\./);
  assert.doesNotMatch(accountStop(p, {}), /tel:/);
  // Not the account on file (rule 8): what is on file and where from, once (the server's sentence when the pair cannot show it), and after the call was confirmed no phone button.
  const f = { account: 'Bank 9028', accountChange: 'Different bank account from part 1 (••••4471)' }, onFile = { last4: '4471', from: 'part' };
  assert.match(words(accountStop(f, { onFile, cell: '0725550000', extra: '<p>x</p>' })), /^This is not the account on file On file, part 1 •••• 4471 Now •••• 9028 Every approver sees this before approving\. Phone the family before you approve\. Phone the family x$/);
  assert.doesNotMatch(accountStop({ ...f, callCheck: { answer: 'confirmed' } }, { onFile, cell: '0725550000' }), /tel:|before you approve/);
  assert.match(accountStop({ ...f, account: 'Other Bank 4471' }, { onFile }), /Different bank account from part 1 \(••••4471\)\. Every approver/, 'the same last 4 digits: the pair alone would not show it');
  assert.match(accountStop(f, { onFile: { last4: '4471', from: 'letter' }, say: 'Phone <1>' }), /On file, bank\u00a0letter: an account ending 4471\. Now an account ending 9028\."[\s\S]*<b>Phone &lt;1&gt;<\/b>/);
  assert.match(accountStop({ account: 'New Bank 4471', accountWas: 'Old Bank 4471' }), /The last 4 digits are the same\./);
  assert.strictEqual(accountStop({ account: 'Bank 9028' }), '');
  const pay = read('web/admin/payouts.js');
  assert.match(pay, /`Phone the claimant on the number on file\$\{[^\n]+ and record what they said\.`/, 'said once, in place of the general line');
  assert.match(pay, /parts\.callLocked\(p\) \? '<p class="lockln"><b>Locked: approval is not possible until the call is recorded/);
  assert.match(pay, /cell: p\.accountChange && iFilled \? '' : x\.claimantCell/, 'who filled it in does not phone: a different admin does');
});

/* ---------- Possible doubles ---------- */

const side = (no, status, o = {}) => ({ no, bp: 'BP-0103', amount: 75, paidOn: '2026-11-29', items: ['L-0007'], by: 'the member', status, file: 'slips/x.jpg', ...o });
test('the two payments side by side: only what is the same is marked, in words', () => {
  const a = side('P-0431', 'confirmed'), b = side('P-0433', 'to-check', { by: 'Admin Two' }), x = { bp: 'BP-0103', member: 'Made Up', a, b, sameFile: true, kinds: ['double', 'file'], stops: ['P-0433'] };
  const t = dblTable(x);
  assert.deepStrictEqual([...t.matchAll(/class="same"><span>([^<]+)</g)].map((m) => m[1]).slice(0, 2), ['The same file', 'R75 on both']);
  assert.match(words(t), /P-0431 P-0433 Slip The same file Amount R75 on both Paid .*29 Nov.* on both Sent by The member Admin Two$/);
  const other = dblTable({ ...x, sameFile: false, kinds: ['second'], b: { ...b, amount: 80, paidOn: '2026-11-30', file: '' } });
  assert.doesNotMatch(other, /class="same"/); assert.match(words(other), /Slip added none \(bank statement\) Amount R75 R80/);
  assert.match(dblTable({ ...x, sameFile: false, kinds: ['slip'] }), /The same slip/);
});
test('what cannot be confirmed is said only for a payment that is held; two bank lines are not "the same money"', () => {
  const a = side('P-0431', 'confirmed'), x = { bp: 'BP-0103', member: 'Made Up', a, b: side('P-0433', 'to-check'), kinds: ['double'], stops: ['P-0433'] };
  assert.match(words(dblCard(x, 0)), /Looks like the same money .*P-0433 cannot be confirmed until you choose\./);
  assert.match(words(dblCard({ ...x, a: { ...a, status: 'to-check' }, stops: ['P-0431', 'P-0433'] }, 0)), /P-0431 and P-0433 cannot be confirmed until you choose\./);
  assert.doesNotMatch(dblCard({ ...x, b: side('P-0433', 'confirmed'), stops: [] }, 0), /until you choose/);
  const real = dblCard({ ...x, twoLines: 'Each has its own bank line.' }, 0);
  assert.match(real, /hbox warn/); assert.match(words(real), /Two payments in the bank/); assert.doesNotMatch(words(real), /Looks like the same money/);
  assert.match(words(dblCard({ ...x, kinds: ['second'] }, 0)), /This may be the same money/);
});

/* ---------- nothing is said twice ---------- */

test('what the box says is not said again beside it', () => {
  const a = side('P-0431', 'confirmed', { at: Date.parse('2026-11-29T09:10Z') }), x = { bp: 'BP-0103', member: 'Made Up', a, b: side('P-0433', 'to-check', { by: 'Admin Two' }), kinds: ['double'], stops: ['P-0433'] };
  const card = words(dblCard(x, 0)), n = (re) => (card.match(re) || []).length;
  assert.deepStrictEqual([n(/The member/gi), n(/Admin Two/g), n(new RegExp(`29 Nov${yr(2026)} on both`, 'g')), n(/Paid/g)], [1, 1, 1, 1], 'who sent it and the paid date: in the table only');
  assert.match(card, /Received .*29 Nov.*Contribution L-0007/, 'when it reached us and what it paid for: only on the payment');
  assert.doesNotMatch(card, /On the list for/, 'the table marks the same amount already');
  assert.match(words(dblCard({ ...x, kinds: ['second'] }, 0)), /On the list for: paid ahead within 3 days/, 'a reason the table does not mark');
  const app = read('web/member/app.js');
  assert.match(app, /all\.map\(\(p\) => payRow\(p, p === newest && !beads\)\)/, 'the reason of a payment in the box is not in its row');
  assert.match(app, /!boxed && \['rejected', 'undone'\]\.includes\(p\.status\) \? `<div class="muted">\$\{esc\(whyTxt\(p\)\)\}/, 'a row without a box keeps its reason');
  assert.match(app, /\$\{said\.has\(why\) \? '' : ' ' \+ esc\(why\)\}/, 'the 30 days are explained once, not for every person');
  assert.match(read('web/member/theme.css'), /body:has\(\[data-why="offline"\]:not\(\.hide \*\)\)>\.offbar\{display:none!important\}/, 'no offline bar over a page that says there is no signal');
  assert.match(failCard(err(REACH, { network: true }), { online: false }), /data-why="offline"/);
});
