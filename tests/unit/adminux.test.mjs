// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.1 (the hands-on review of the admin site, 23 Dec 2026): the small rules the admin pages follow (web/admin/adminux.js), the
// phone's Back button and the bottom sheets (web/admin/sheet.js), and where the pages use them. Every name and number is made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { yr } from './year.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminDecideApproval } from '../../supabase/functions/api/lib/adminfamily.js';
import * as ux from '../../web/admin/adminux.js';
import { sheetNav, goneWords } from '../../web/admin/sheet.js';
import { todoRows, moved, partsOf } from '../../web/admin/adminnav.js';
import { REASONS } from '../../web/admin/reasons.js';
import { remindMsg, dueLine } from '../../web/admin/remindmsg.js';
import { partAmountError } from '../../web/admin/parts.js';

const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
const DAY = 864e5, NOW = Date.parse('2026-12-23T10:00:00+02:00');
const A = { email: 'a@example.test', name: 'Admin A' }, B = { email: 'b@example.test', name: 'Admin B' }, C = { email: 'c@example.test', name: 'Admin C' };
const LIST = [A, B, C];
const req = (payout, more = {}) => ({ no: 'C-0101', bp: 'BP-0101', person: 'Made Up Person', status: 'approved', callId: 'L-0101', payout, ...more });
const pay = (approvals = [], more = {}) => ({ amount: 5000, version: 2, preparedBy: 'Admin A', preparedByEmail: A.email, preparedAt: NOW - DAY, approvals, ...more });
const ok = (who, version = 2) => ({ email: who.email, name: who.name, version, at: NOW });

test('item 4: the second tap keeps the label as it was ("Tap again: I approve this payout")', () => {
  assert.strictEqual(ux.tapAgain('I approve this payout'), 'Tap again: I approve this payout');
  assert.strictEqual(ux.tapAgain('Approve this request'), 'Tap again: Approve this request');
  assert.doesNotMatch(src('shell.js'), /toLowerCase\(\);\s*\n?.*Tap again|'Tap again to '/, 'never lowercased');
  assert.match(src('shell.js'), /b\.textContent = tapAgain\(t\)/);
});

test('item 1: the payments waiting for my approval, and the stage of each family on Families to pay', () => {
  // Waiting, nobody approved yet: B and C may approve; A filled it in and may approve it too (the server allows it, 2 different people).
  const x = req(pay());
  assert.deepStrictEqual(LIST.map((w) => ux.mayApprovePayout(x, LIST, w)), [true, true, true]);
  assert.deepStrictEqual(ux.payoutStage(x, LIST, B), { key: 'approve', text: 'Waiting for 2 approvals (0 of 2): you', me: true });
  // One approved: the stage counts it; the one who approved is not asked again.
  const one = req(pay([ok(B)]));
  assert.deepStrictEqual(ux.payoutStage(one, LIST, B), { key: 'approve', text: 'Waiting for 2 approvals (1 of 2)', me: false });
  assert.deepStrictEqual(ux.payoutStage(one, LIST, C), { key: 'approve', text: 'Waiting for 2 approvals (1 of 2): you', me: true });
  // An approval of an older version does not count (the payment was filled in again).
  assert.strictEqual(ux.mayApprovePayout(req(pay([ok(B, 1)])), LIST, B), true);
  // Two approved: ready to pay at the bank; nobody else is asked.
  const two = req(pay([ok(B), ok(C)]));
  assert.deepStrictEqual(ux.payoutStage(two, LIST, A), { key: 'pay', text: 'Ready to pay', me: false });
  assert.deepStrictEqual(LIST.map((w) => ux.mayApprovePayout(two, LIST, w)), [false, false, false]);
  // Locked: not an approver, my own membership, payments stopped, a changed account before the phone call, a newer bank letter.
  assert.strictEqual(ux.mayApprovePayout(x, LIST, { email: 'd@example.test' }), false);
  assert.strictEqual(ux.mayApprovePayout(x, LIST, { ...B, bp: 'BP-0101' }), false);
  assert.strictEqual(ux.mayApprovePayout(req(pay(), { partsStop: { stopped: true } }), LIST, B), false);
  assert.strictEqual(ux.mayApprovePayout(req(pay([], { accountChange: 'changed' })), LIST, B), false);
  assert.strictEqual(ux.mayApprovePayout(req(pay(), { bankLetter: { changedAt: NOW } }), LIST, B), false);
  // Nothing waiting: fill in when there is money to pay; the proof first when the last part has none; waits its turn.
  assert.deepStrictEqual(ux.payoutStage(req(null), LIST, B, { canFill: true }), { key: 'fill', text: 'Fill in', me: false });
  assert.strictEqual(ux.payoutStage(req(null), LIST, B, { canFill: false }), null);
  assert.deepStrictEqual(ux.payoutStage(req(null, { parts: [{ n: 1, amount: 3000 }] }), LIST, B, { canFill: true }), { key: 'proof', text: "Add the bank's proof", me: false });
  assert.deepStrictEqual(ux.payoutStage(req(null, { callId: '' }), LIST, B, { line: true }), { key: 'line', text: 'Waits its turn', me: false });
  assert.strictEqual(ux.payoutStage({ ...x, status: 'pending' }, LIST, B), null);
  // Counted under Needs your approval, for full admins only.
  const requests = [x, one, two, req(null, { no: 'C-0102' })];
  assert.deepStrictEqual(ux.payoutsForMe(requests, LIST, C).map((r) => r.no), ['C-0101', 'C-0101']);
  assert.ok(partsOf('second').some(([k]) => k === 'payouts'));
  const row = (me, full = true) => todoRows({ requests }, null, full, me, { approvers: LIST }).find((r) => r.key === 'second');
  assert.deepStrictEqual([row(C.email).parts.payouts, row(C.email).n], [2, 2]);
  assert.strictEqual(row(B.email).parts.payouts, 1, 'B already approved one of them');
  assert.strictEqual(row('d@example.test').parts.payouts, 0, 'not an approver');
  assert.strictEqual(todoRows({ requests }, null, false, C.email, { approvers: LIST }).some((r) => r.key === 'second'), false, 'limited admins have no money rows');
  // The page uses them: the row's stage on Families to pay, and a card with a way to it on Needs your approval.
  assert.match(src('todo.js'), /stagePill\(x\)/);
  assert.match(src('approvals.js'), /familyDoors\(\(S\.todo \|\| \{\}\)\.requests, approvers\(\), me, /);
  // 2.91.0: the card became a door row on Approvals (aprows.js), opening the same card in Families to pay.
  assert.match(src('aprows.js'), /data-go="topay" data-open=/);
});

/** A stand-in for window.history: entries, the current one, and back() that fires popstate. */
function fakeHistory() {
  const h = { list: [{ v: 'todo' }], at: 0, pops: 0 };
  h.pushState = (s) => { h.list = h.list.slice(0, h.at + 1).concat([s]); h.at += 1; };
  h.replaceState = (s) => { h.list[h.at] = s; };
  h.back = () => { if (h.at > 0) { h.at -= 1; h.pops += 1; } };
  Object.defineProperty(h, 'state', { get: () => h.list[h.at] });
  return h;
}

test('item 2: the phone\'s Back closes an open sheet and the page stays; a sheet closed by its own button never needs a second Back', () => {
  const h = fakeHistory(), nav = sheetNav(h);
  nav.push({ v: 'todo', tab: 'payments' });
  nav.opened(); // a sheet: one entry
  assert.deepStrictEqual([h.list.length, h.state.sheet, nav.open], [3, 1, true]);
  // Back: the browser left the sheet's entry; the app closes the sheet and draws nothing.
  h.at -= 1; assert.strictEqual(nav.pop(), 'sheet');
  assert.deepStrictEqual([h.state.tab, nav.open], ['payments', false], 'still on Payments to check');
  // A sheet answered with its own button: its entry becomes a copy of the page, which the next Back skips.
  nav.opened(); nav.closed();
  assert.deepStrictEqual([h.list.length, h.state.dup, h.state.sheet], [3, 1, undefined]);
  h.at -= 1; assert.strictEqual(nav.pop(), 'skip'); assert.strictEqual(h.pops, 1, 'went back once more by itself');
  // A copy entry is taken over by the next screen or sheet (no extra entries pile up).
  const h2 = fakeHistory(), n2 = sheetNav(h2);
  n2.opened(); n2.closed(); n2.push({ v: 'find' });
  assert.deepStrictEqual(h2.list.map((s) => s.v), ['todo', 'find']);
  n2.opened(); n2.closed(); n2.opened();
  assert.deepStrictEqual([h2.list.length, h2.state.sheet], [3, 1]);
  // One sheet in the place of another keeps one entry.
  n2.opened(); assert.strictEqual(h2.list.length, 3);
  assert.strictEqual(nav.pop(), '', 'nothing open: Back works as before');
  assert.strictEqual(goneWords('P-0101'), 'Not saved: open P-0101 again.');
  // The page: every sheet has a Cancel the Back button can press; after a sheet the item is found again by its number.
  for (const f of ['todoitems.js', 'super.js', 'copies.js', 'members.js']) {
    const s = src(f);
    assert.strictEqual((s.match(/d\.id = 'ask'/g) || []).length <= (s.match(/id="ask-no"/g) || []).length, true, f);
  }
  assert.match(src('app.js'), /const sheet = SHEETS\.pop\(\);\n\s*if \(sheet === 'sheet'\) \{ cancelSheet\(\); return; \}/);
  // 2.126.0: by its number and the amount the admin saw, before and after every question (payAsSeen; payseen.test.mjs runs it).
  assert.strictEqual((src('todo.js').match(/x = payAsSeen\(no, amt\); if \(!x\) return;/g) || []).length, 3);
  assert.match(src('todoitems.js'), /toast\(x \? changedWords\(no, x\.amount\) : goneWords\(no\), 'problem'\)/);
  assert.match(src('todo.js'), /S\.cur !== 'todo' \|\| \$\('ask'\)\) return;/, 'the list is not read again under an open sheet');
  assert.match(src('sw.js'), /'adminux\.js', 'sheet\.js'/);
});

test('item 3: a death report is decided with plain buttons; Approve and Reject take two taps; Save note keeps the status', () => {
  const all = ['pending', 'approved', 'disputed', 'rejected'];
  assert.deepStrictEqual(ux.requestButtons('pending', all), { approve: true, reject: true, dispute: true, pending: false });
  assert.deepStrictEqual(ux.requestButtons('disputed', all), { approve: true, reject: true, dispute: false, pending: true });
  assert.deepStrictEqual(ux.requestButtons('pending', ['pending', 'disputed']), { approve: false, reject: false, dispute: true, pending: false }, 'a name hold');
  assert.deepStrictEqual(ux.requestButtons('approved', ['approved']), { approve: false, reject: false, dispute: false, pending: false }, 'the contribution is open');
  const card = src('todoitems.js'), app = src('app.js');
  for (const w of ['Approve this request', 'Reject this request', 'Something is wrong (dispute)', 'Back to pending', '>Save note<']) assert.ok(card.includes(w), w);
  assert.ok(!/<select id="st\$\{i\}"/.test(card), 'no Status list');
  assert.match(app, /if \(to === 'approved' \|\| to === 'rejected'\) return twoStep\(btn, send\);/);
  assert.match(app, /x\.no !== no\)\) return toast\(goneWords/, 'never another request by mistake');
  assert.match(app, /\.\.\.idChecks\(v\('ik'\), i\)/, 'the boxes are checked on the page before the second tap');
  assert.match(src('deathform.js'), /\['id' \+ i, 'digits13'/, 'a South African ID number has 13 digits');
});

test('item 5 and 6: forms are checked on the page, with words under each box; a new member is asked once more', () => {
  assert.deepStrictEqual(['0721234567', '072 123 4567', '+27 72 123 4567', '27721234567', '12345', '0721234', '1721234567', ''].map(ux.cellOk), [true, true, true, true, false, false, false, false]);
  assert.deepStrictEqual(ux.formProblems([['n', 'Thandi', 'text'], ['s', 'M', 'text', 'Type the surname.'], ['c', '12345', 'cell'], ['r', 'ok', 'reason'], ['x', 'Paid late', 'letters:5'], ['a', 'R0', 'amount'], ['k', '12345', 'min:6']]),
    [{ key: 's', words: 'Type the surname.' }, { key: 'c', words: ux.CELL_WORDS }, { key: 'r', words: 'Please fill this in.' }, { key: 'a', words: 'Please fill this in.' }, { key: 'k', words: 'Please fill this in.' }]);
  assert.deepStrictEqual(ux.formProblems([['a', 'R2,500', 'amount'], ['i', '8001015009087', 'digits13'], ['x', 'Gets paid later', 'letters:5']]), []);
  assert.strictEqual(ux.addMemberAsk(' Thandi ', 'Mokoena', '+27 72 123 4560'), 'Add Thandi Mokoena, 072 123 4560?');
  assert.match(src('shell.js'), /export function pageCheck\(rules\)/);
  assert.match(src('calls.js'), /pageCheck\(\[\['nm-n', 'text'.*\['nm-c', 'cell'\]\]\)/);
  assert.match(src('calls.js'), /ask\.textContent = addMemberAsk\(/);
  assert.match(src('members.js'), /pageCheck\(\[\['ed-n'.*\['ed-c', 'cell'\]\]\) && run\('adminMember'/, 'Edit details: the cellphone');
  assert.match(src('members.js'), /pageCheck\(\[\['lf-r', 'reason'.*\]\) && twoStep\(/, 'Mark as left: the reason before it is armed');
  assert.match(src('todomore.js'), /pageCheck\(\[\['xt-r', 'letters:5'/, 'Extra time: the reason');
  assert.match(src('payouts.js'), /if \(!t\.dataset\.armed && !pageCheck\(\[\['br' \+ i, 'reason'/, 'the bank reference before it is armed');
});

test('item 9: a family change is rejected with why; it is kept on the change and in the log', async () => {
  const S = 'societies/demo', at = new Date(NOW - DAY);
  const admin = (e, name) => ({ name, email: e, role: 'full', active: true, popia: { version: '1', acceptedAt: at } });
  const docs = { [S]: { name: 'Made Up Society' }, [`${S}/admins/${A.email}`]: admin(A.email, 'Admin A'), [`${S}/admins/${B.email}`]: admin(B.email, 'Admin B'),
    [`${S}/members/BP-0101`]: { bp: 'BP-0101', name: 'Thandi', surname: 'Madeup', status: 'active', family: [] },
    [`${S}/approvals/AP1`]: { id: 'AP1', bp: 'BP-0101', kind: 'add', person: { name: 'Lwazi Madeup', relationship: 'Child' }, status: 'waiting', keyedBy: 'Admin A', keyedByEmail: A.email, submittedAt: at } };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper';
  const as = (who, data) => ({ auth: { uid: who.email, token: { email: who.email, email_verified: true } }, data: { sid: 'demo', ...data } });
  await assert.rejects(adminDecideApproval(as(B, { id: 'AP1', approve: false })), /Say why it is rejected/);
  await assert.rejects(adminDecideApproval(as(B, { id: 'AP1', approve: false, reason: ' x ' })), /Say why it is rejected/);
  assert.strictEqual(docs[`${S}/approvals/AP1`].status, 'waiting', 'nothing changed');
  await adminDecideApproval(as(B, { id: 'AP1', approve: false, reason: 'Listed twice' }));
  assert.deepStrictEqual([docs[`${S}/approvals/AP1`].status, docs[`${S}/approvals/AP1`].rejectedWhy], ['rejected', 'Listed twice']);
  const log = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/log/`)).map(([, v]) => v).find((l) => l.action === 'Rejected family change');
  assert.ok(log && /BP-0101: Lwazi Madeup: Listed twice/.test(log.details), JSON.stringify(log));
  // The admin who keyed it in reads why on To do, once (7 days, until they tap OK).
  const mine = [{ ...docs[`${S}/approvals/AP1`], decidedBy: 'Admin B', decidedAt: new Date(NOW - 2 * DAY) }, { id: 'old', status: 'rejected', decidedAt: new Date(NOW - 9 * DAY) }];
  assert.deepStrictEqual(ux.rejectedForMe(mine, [], NOW).map((a) => a.id), ['AP1']);
  assert.deepStrictEqual(ux.rejectedForMe(mine, ['AP1'], NOW), []);
  assert.strictEqual(ux.rejectedLine(ux.rejectedForMe(mine, [], NOW)[0]), 'BP-0101: Lwazi Madeup was not approved by Admin B: Listed twice');
  assert.ok(REASONS.rejectFamily.length >= 4);
  assert.match(src('todo.js'), /reasons: 'rejectFamily'/);
  assert.match(src('todo.js'), /\.\.\.\(ok \? \{\} : \{ reason \}\)/);
});

test('item 10: a change that makes the list longer than 14 is never offered to approve', () => {
  assert.deepStrictEqual([13, 14, 15].map(ux.tooManyAfter), [false, false, true]);
  assert.strictEqual(ux.TOO_MANY, 'Too many people: reject, or remove someone first.');
  assert.match(src('todoitems.js'), /const approveOrStop = \(i, n\) => \(tooManyAfter\(n\) \?/);
  assert.match(src('todo.js'), /!idx\.some\(\(i\) => tooManyAfter\(listAfter\(list\[i\], i\)\)\)/, 'no Approve all either');
});

test('items 14, 15 and 19: plain words', () => {
  const rows = [{ kind: 'help' }, { kind: 'passed' }, { kind: 'leave', ready: true }, { kind: 'leave' }, ...Array.from({ length: 10 }, () => ({ kind: 'silent' })), { kind: 'silent', told: true }, { kind: 'help', told: true }];
  assert.strictEqual(ux.holdsLine(rows), '3 answered, 10 not contacted yet');
  assert.strictEqual(ux.holdsLine([{ kind: 'silent' }]), '1 not contacted yet');
  assert.strictEqual(ux.checkWords('Claimant cellphone differs from login cellphone'), "Reported from a cellphone that is not the member's");
  assert.strictEqual(ux.checkWords('Something else'), 'Something else');
  assert.deepStrictEqual(['full', 'limited', 'helper', undefined].map(ux.roleWord), ['Full admin', 'Limited admin', 'Limited admin', 'Limited admin']);
  assert.deepStrictEqual([1, 2].map(ux.removedLabel), ['1 member removed (before 23 Dec 2026)', '2 members removed (before 23 Dec 2026)']);
  const items = src('todoitems.js');
  assert.ok(!/>Not accepted</.test(items) && !/>Not accepted</.test(src('more.js')), 'one word: Reject');
  assert.match(items, /'Disputed \(more checks needed\)'/);
  assert.match(src('calls.js'), /foldTile\('boost', 'How much is short \(estimate\)'/);
  assert.ok(!/(foldTile\(|<h2>)[^\n]*Boost planning/.test(src('calls.js')));
});

test('items 7, 16, 18 and the money check row: amounts with a comma, readable dates, the day to pay by', () => {
  assert.strictEqual(partAmountError(1999, { room: 6000, final: false }), 'A part must be at least R2,000. Only the final part can be smaller.');
  assert.match(partAmountError(9301, { room: 9300, cap: 9300, paid: 0 }), /^This part can be at most R9,300: R9,300 was collected/);
  for (const f of ['payouts.js', 'todoitems.js']) assert.ok(!/[^A-Za-z]R\$\{/.test(src(f)), `${f}: no amount written without rand()`);
  for (const f of ['adminclosedundo.js', 'admindoubles.js', 'early.js', 'payout.js']) {
    const s = readFileSync(new URL(`../../supabase/functions/api/lib/${f}`, import.meta.url), 'utf8');
    assert.ok(!s.split('\n').some((l) => /summary: `/.test(l) && /[^A-Za-z]R\$\{/.test(l)), `${f}: a fix's summary uses rand()`);
  }
  assert.match(src('alerts.js'), /on \$\{esc\(fmtDate\(x\.paidAt\) \|\| x\.paidAt\)\}/);
  assert.ok(!/on \$\{esc\(x\.paidAt\)\}/.test(src('alerts.js')));
  assert.match(src('checklines.js'), /at = fmtWhen\(c\.at\) \|\| fmtDate\(c\.day\) \|\| c\.day/); // 2.103.0: with the time, still a readable date
  const now = Date.parse('2026-12-19T10:00:00+02:00');
  assert.match(dueLine({ due: '2026-12-21' }, now), new RegExp(`^ Please pay by \\w{3}, 21 Dec${yr(2026)}\\.$`));
  assert.match(dueLine({ due: '2026-12-15' }, now), new RegExp(`^ It was due on \\w{3}, 15 Dec${yr(2026)}: please pay as soon as you can\\.$`));
  assert.strictEqual(dueLine({}, now), '');
  const m = remindMsg({ name: 'Made Up Society' }, { id: 'L-0101', person: 'made up', amount: 75, due: '2026-12-21' }, { n: 'thandi', bp: 'BP-0101' }, null, now);
  assert.match(m, new RegExp(`is due\\. Please pay by \\w{3}, 21 Dec${yr(2026)}\\.\\n\\nYour payment reference: BP-0101`));
  assert.match(m, /Tip: you can pay ahead/, 'the tip stays (the owner) for a member not on hold (2.78.0: dropped when on hold, holdwords.test.mjs)');
});

test('items 12, 13, 17, 20 and 21', () => {
  const undo = src('todoitems.js').slice(src('todoitems.js').indexOf('export function askUndo'));
  assert.match(undo.slice(0, 4000), /<summary>What is the difference\?<\/summary>/);
  assert.match(src('members.js'), /id="qk-x">Not a payment: skip this slip<\/button>/);
  assert.match(src('members.js'), /\$\('qk-skip'\)\.innerHTML = closeBtn;/, 'under the form, not between the slip and the form');
  assert.match(src('style.css'), /\.pwall \.link,\.pwall \.phgo\{min-height:44px;/);
  assert.match(src('style.css'), /details\.how video\{[^}]*max-height:70vh/);
  assert.match(src('more.js'), /poster="logo\.jpg"/);
  assert.match(src('more.js'), /not switched on yet/);
  const FULL = { full: true, owner: false }, OWNER = { full: true, owner: true };
  assert.deepStrictEqual([moved('admins', FULL), moved('admins', OWNER), moved('popiastats', FULL), moved('popiastats', OWNER)], [{ v: 'more' }, { v: 'admins' }, { v: 'more' }, { v: 'popiastats' }]);
});
