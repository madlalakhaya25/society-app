// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin "one place per job" (2.10.0, web/admin/adminnav.js): old screen names open their new place, the To do rows and their
// counts (limited admins never see money rows), the next list, the ledger by month and Find's filter counts. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { moved, NAV_GROUP, todoRows, waitingCount, nextList, byMonth, otherMoney, findCounts, FIN_LISTS, todoTab, partsOf, toPayCount, TODO_ROWS, TWO_ADMIN_FIXES, needsSecond, fixTwo, tapTwice, OTHER_TASKS, isOther, mainRows, otherRows, waitingForOther } from '../../web/admin/adminnav.js';
import * as fixes from '../../supabase/functions/api/lib/fixes.js';

const FULL = { full: true, owner: false }, OWNER = { full: true, owner: true, super: true }, LIMITED = { full: false, owner: false };

test('old screen names open their new place', () => {
  assert.deepStrictEqual(moved('home', FULL), { v: 'todo' });
  assert.deepStrictEqual(moved('reg', FULL), { v: 'find', filter: 'fee' });
  assert.deepStrictEqual(moved('nofam', LIMITED), { v: 'find', filter: 'nofam' });
  assert.deepStrictEqual(moved('paused', FULL), { v: 'find', filter: 'paused' });
  assert.deepStrictEqual(moved('dups', LIMITED), { v: 'todo', tab: 'doubles' });
  assert.deepStrictEqual(moved('deposits', FULL), { v: 'bankgap', at: 'olddeps' }); // 2.92.8: its open deposits are rows on This statement
  assert.deepStrictEqual(moved('report', FULL), { v: 'ledger', mode: 'month' });
  assert.deepStrictEqual(moved('money', FULL), { v: 'calls' });
  // 2.9.0 names still work.
  assert.deepStrictEqual(moved('send', FULL), { v: 'find' });
  assert.deepStrictEqual(moved('bank', FULL), { v: 'bankgap', at: 'totals' });
  assert.deepStrictEqual(moved('reconcile', FULL), { v: 'bankgap', at: 'totals' }, '2.90.0: the bank statement check is in Bank and app');
  assert.deepStrictEqual(moved('moneycheck', FULL), { v: 'bankgap', at: 'totals' }, '2.92.4: its Totals and Excel fold');
  // 2.32.0: This week and Insights are one page, for every full admin; old names open it. 2.91.2: the problems list (errors) and
  // the owner's numbers (usage) are in App health for super admins and the owner.
  for (const v of ['week', 'errors', 'usage', 'thisweek']) {
    assert.deepStrictEqual(moved(v, FULL), { v: 'thisweek' }, v);
    assert.deepStrictEqual(moved(v, LIMITED), { v: 'more' }, v);
  }
  assert.deepStrictEqual(['week', 'thisweek'].map((v) => moved(v, OWNER)), [{ v: 'thisweek' }, { v: 'thisweek' }]);
  assert.deepStrictEqual(moved('errors', OWNER), { v: 'health', at: 'problems' });
  assert.deepStrictEqual(moved('usage', OWNER), { v: 'health', at: 'numbers' });
  assert.deepStrictEqual(moved('usage', { full: true, super: true }), { v: 'health', at: 'problems' }, 'the numbers are the owner\'s');
  // 2.32.0: Waiting period is part of Society settings (super admins).
  assert.deepStrictEqual(moved('waiting', OWNER), { v: 'society' });
  assert.deepStrictEqual(moved('society', OWNER), { v: 'society' });
  assert.deepStrictEqual(moved('waiting', FULL), { v: 'more' });
  // Screens that stay are left alone.
  for (const v of ['todo', 'find', 'calls', 'quick', 'bankgap', 'fixmoney', 'cash', 'payers', 'ledger', 'add', 'more', 'log', 'pin']) assert.deepStrictEqual(moved(v, OWNER), { v });
});

test('limited admins are never sent to a money screen by an old link', () => {
  assert.deepStrictEqual(moved('deposits', LIMITED), { v: 'todo' });
  assert.deepStrictEqual(moved('report', LIMITED), { v: 'todo' });
  assert.deepStrictEqual(moved('bank', LIMITED), { v: 'todo' });
  for (const v of ['quick', 'reconcile', 'bankgap', 'fixmoney', 'tools', 'cash', 'ledger']) assert.deepStrictEqual(moved(v, LIMITED), { v: 'todo' });
  assert.deepStrictEqual(moved('add', LIMITED), { v: 'find' });
  assert.deepStrictEqual(moved('payers', LIMITED), { v: 'more' });
  // 2.32.0: an old To do list name opens its group at that part; a money group is not opened for a limited admin.
  assert.deepStrictEqual(moved('todo', LIMITED, 'credits'), { v: 'todo', tab: '' });
  assert.deepStrictEqual(moved('todo', LIMITED, 'payments'), { v: 'todo', tab: '' });
  assert.deepStrictEqual(moved('todo', LIMITED, 'phone'), { v: 'todo', tab: 'requests', at: 'phone' }, 'every admin can phone the family');
});

test('2.32.0: the old To do list names open their group at that part, so old links and Back keep working', () => {
  const at = (name) => moved('todo', FULL, name);
  // 2.34.0: what one full admin confirms is in Confirm with one tap; only fixes and cellphone numbers stay in Needs your approval.
  assert.deepStrictEqual(at('credits'), { v: 'todo', tab: 'confirm', at: 'credits' });
  assert.deepStrictEqual(at('cells'), { v: 'todo', tab: 'second', at: 'cells' });
  assert.deepStrictEqual(at('fixes'), { v: 'todo', tab: 'second', at: 'fixes' });
  assert.deepStrictEqual(at('extra'), { v: 'todo', tab: 'confirm', at: 'extra' });
  assert.deepStrictEqual(at('payerlinks'), { v: 'todo', tab: 'confirm', at: 'payerlinks' });
  assert.deepStrictEqual(at('oldfixes'), { v: 'todo', tab: 'confirm', at: 'oldfixes' });
  // 2.34.0: Check these is gone. Family payment proof is under Support requests; a link to Claude's warnings opens the rows.
  assert.deepStrictEqual(at('onward'), { v: 'todo', tab: 'requests', at: 'onward' });
  assert.deepStrictEqual(at('flags'), { v: 'todo', tab: '' });
  assert.deepStrictEqual(at('check'), { v: 'todo', tab: '' });
  assert.deepStrictEqual(at('copies'), { v: 'todo', tab: 'payments', at: 'copies' });
  assert.deepStrictEqual(at('phone'), { v: 'todo', tab: 'requests', at: 'phone' });
  for (const g of ['payments', 'approvals', 'requests', 'second', 'confirm', 'doubles', 'codes', 'talk']) assert.deepStrictEqual(at(g), { v: 'todo', tab: g }, g);
  // 2.93.0: Remind today and On hold are one group, Talk to them today; the old names open their part (Reference reminders is its last part).
  assert.deepStrictEqual([at('remind'), at('holds')], [{ v: 'todo', tab: 'talk', at: 'remind' }, { v: 'todo', tab: 'talk', at: 'holds' }]);
  assert.deepStrictEqual(partsOf('talk').map(([p]) => p), ['remind', 'holds', 'refs']);
  assert.deepStrictEqual(at('notseen'), { v: 'todo', tab: '' }, 'a list that is gone opens the rows');
  assert.deepStrictEqual(todoTab('dups'), { tab: '' });
  assert.deepStrictEqual(moved('todo', FULL), { v: 'todo' }, 'no list: the rows');
  // Every part belongs to one of the 8 groups, and every group has its own part first or only named ones.
  assert.strictEqual(TODO_ROWS.length, 8, '2.51.0: On hold; 2.93.0: Remind today and On hold are one row');
  for (const [g] of TODO_ROWS) assert.ok(partsOf(g).length >= 1, g);
  assert.deepStrictEqual(partsOf('second').map(([p]) => p), ['fixes', 'cells', 'payouts'], '2.56.1: family payments to approve');
  assert.deepStrictEqual(partsOf('confirm').map(([p]) => p), ['payerlinks', 'oldfixes', 'credits', 'extra']);
  assert.deepStrictEqual(partsOf('requests').map(([p]) => p), ['phone', 'requests', 'onward', 'kin'], 'Phone the family first; who takes over the membership last');
  assert.ok(!partsOf('check').length && !TODO_ROWS.some((r) => r[0] === 'check'), '2.34.0: no Check these');
});

test('2.32.0: Families to pay (approved support requests) is counted for Money, not in To do', () => {
  const requests = [{ no: 'C-0001', status: 'approved' }, { no: 'C-0002', status: 'pending' }, { no: 'C-0003', status: 'approved' }, { no: 'C-0004', status: 'disputed' }, null];
  assert.strictEqual(toPayCount({ requests }), 2);
  assert.strictEqual(toPayCount(null), 0);
  const req = todoRows({ requests }, null, true).find((r) => r.key === 'requests');
  assert.strictEqual(req.n, 2, 'only pending and disputed are To do work');
  assert.strictEqual(NAV_GROUP.topay, 'calls', 'Families to pay lights the Money button');
  assert.strictEqual(NAV_GROUP.society, 'more');
});

test('every screen lights one of the four bottom-bar buttons', () => {
  assert.deepStrictEqual([...new Set(Object.values(NAV_GROUP))].sort(), ['calls', 'find', 'more', 'todo']);
  assert.strictEqual(NAV_GROUP.home, undefined, 'there is no Home button any more');
  const html = readFileSync(new URL('../../web/admin/index.html', import.meta.url), 'utf8');
  const bar = html.match(/<nav id="botnav"[\s\S]*?<\/nav>/)[0];
  assert.deepStrictEqual([...bar.matchAll(/data-nav="(\w+)"/g)].map((m) => m[1]), ['todo', 'find', 'calls', 'more']);
});

const todo = {
  payments: [{ no: 'P-0001', seenOnStatement: { at: 1 } }, { no: 'P-0002' }, { no: 'P-0003', seenOnStatement: { at: 1 } }],
  approvals: [{ id: 'a1' }], requests: [], phone: [{ no: 'C-0009' }], codes: [{ sent: true }, { sent: false }], credits: [], doubles: [{ a: {}, b: {} }],
};
const extra = { alerts: { notSeen: [{ no: 'P-0009' }], notSeenBy: [{ name: 'Admin A', count: 1 }], same: [{ a: 'BP-0001', b: 'BP-0002' }], onward: [], certs: {} }, dups: { pairs: [{ key: 'k' }, { key: 'l' }], total: 2 } };

test('To do rows: counts, the grey line, and the order they are worked', () => {
  const rows = todoRows(todo, extra, true);
  const n = Object.fromEntries(rows.map((r) => [r.key, r.n]));
  assert.deepStrictEqual(n, { payments: 3, approvals: 1, requests: 1, second: 0, confirm: 0, doubles: 4, codes: 1, talk: 0 });
  assert.strictEqual(rows[0].sub, '2 already seen in the bank');
  assert.strictEqual(waitingCount(rows), 10, 'an old server answer with notSeen adds nothing (2.11.2)');
  assert.strictEqual(nextList(rows), 'payments', 'Start with the next one: the first row with something waiting');
  assert.strictEqual(nextList(rows, 'payments'), 'approvals');
  assert.strictEqual(nextList(rows, 'approvals'), 'requests', 'Phone the family (2.17.0) is part of Support requests (2.32.0)');
  assert.strictEqual(nextList(rows, 'requests'), 'doubles', 'rows with nothing waiting are skipped');
  assert.strictEqual(nextList(rows, 'doubles'), 'codes');
  assert.strictEqual(nextList(rows, 'talk'), 'payments', 'after the last row, back to the top');
  const one = todoRows({ approvals: [{ id: 'a' }] }, null, true);
  assert.strictEqual(nextList(one, 'approvals'), '', 'nothing else waiting');
  assert.strictEqual(waitingCount(todoRows({}, null, true)), 0);
});

test('2.11.2: confirmed payments are not a "Not found in the bank" row (the bank statement check still lists them)', () => {
  const rows = todoRows(todo, extra, true);
  assert.ok(rows.every((r) => r.key !== 'notseen' && !/found in the bank/i.test(r.label)), 'no Not found in the bank row');
  assert.ok(!FIN_LISTS.includes('notseen'));
  assert.deepStrictEqual(rows.map((r) => r.key), ['payments', 'approvals', 'requests', 'second', 'confirm', 'doubles', 'codes', 'talk'], '2.32.0: 15 rows became 8 groups (2.34.0: Confirm with one tap, no Check these; 2.93.0: one Talk to them today)');
  assert.deepStrictEqual(rows.map((r) => r.label), ['Payments to check', 'Family changes', 'Support requests', 'Approvals', 'Confirm with one tap', 'Possible doubles', 'Sign-in links to send', 'Talk to them today']);
});

test('2.32.0: a request on a name hold is in Support requests and in Phone the family, and is counted once', () => {
  const t = { requests: [{ no: 'C-0001', status: 'pending', nameHold: { by: 'x' } }, { no: 'C-0002', status: 'pending' }], phone: [{ no: 'C-0001' }, { no: 'C-0003' }] };
  const req = todoRows(t, null, false).find((r) => r.key === 'requests');
  assert.deepStrictEqual([req.n, req.hold, req.parts], [3, 1, { phone: 2, requests: 2, onward: 0, kin: 0 }], 'C-0001, C-0002 and C-0003');
});

test('2.34.0: family payment proof is counted under Support requests (full admins), with a grey line', () => {
  const alerts = { onward: [{ no: 'C-0005', via: 'Admin Two', paidAt: '2026-11-21' }] };
  const req = todoRows({ requests: [{ no: 'C-0002', status: 'pending' }] }, { alerts }, true).find((r) => r.key === 'requests');
  assert.deepStrictEqual([req.n, req.parts.onward, req.sub], [2, 1, 'Death reports to check, and families to phone · Family payment proof 1']);
  assert.strictEqual(todoRows({ requests: [{ no: 'C-0002', status: 'pending' }] }, { alerts }, false).find((r) => r.key === 'requests').n, 1, 'limited admins: the alerts are for full admins');
});

test('a main member who passed away is counted under Support requests, for full admins', () => {
  const more = { kin: [{ bp: 'BP-0001' }] }, req = (isFull) => todoRows({}, { more }, isFull).find((r) => r.key === 'requests');
  assert.deepStrictEqual([req(true).n, req(true).parts.kin, req(false).n], [1, 1, 0]);
});

test('2.29.0: Cellphone changes are for full admins (2.34.0: in Needs your approval); a change I asked for myself is not mine to confirm', () => {
  assert.ok(FIN_LISTS.includes('second'), 'limited admins never see it (2.34.0: in Needs your approval)');
  const cells = [{ no: 'N-0001', askedByEmail: 'me@example.org' }, { no: 'N-0002', askedByEmail: 'other@example.org' }, { no: 'N-0003', askedByEmail: 'other@example.org', done: 'confirmed' }];
  const second = todoRows({ cells }, null, true, 'me@example.org').find((r) => r.key === 'second');
  assert.deepStrictEqual([second.n, second.parts.cells, second.sub], [1, 1, 'Cellphone changes 1']);
  assert.ok(!todoRows({ cells }, null, false, 'me@example.org').some((r) => r.key === 'second'));
});

test('2.26.0: Remind today, Extra time and Payer links count from adminTodoMore (2.34.0: extra time asked before 2.34.0 counts for every full admin; flags never count)', () => {
  const more = { remind: [{ bp: 'BP-0001', reminded: false }, { bp: 'BP-0002', reminded: true }], extra: [{ askedByEmail: 'me@example.org' }, { askedByEmail: 'other@example.org' }],
    payerLinks: [{ key: 'pl1' }], flags: [{ status: 'open' }, { status: 'kept' }, { status: 'open' }] };
  const rows = todoRows({}, { more }, true, 'me@example.org'), r = (k) => rows.find((x) => x.key === k);
  assert.deepStrictEqual([r('talk').n, r('talk').parts.remind, r('confirm').parts.extra, r('confirm').parts.payerlinks], [1, 1, 2, 1], 'my own ask from before 2.34.0 is mine to confirm too');
  assert.strictEqual(r('talk').sub, 'Remind today 1', '2.93.0: the part with something waiting, by name');
  assert.deepStrictEqual([r('second').n, r('confirm').n], [0, 3]);
  assert.strictEqual(r('confirm').sub, 'Who pays for whom 1 · Extra days asked before this update 2');
  // 2.34.0: Claude's warnings feed no To do count, even when an old server still sends them.
  assert.ok(rows.every((x) => !('flags' in x.parts)), 'no part counts flags');
  assert.strictEqual(waitingCount(rows), 4, 'remind 1 + extra 2 + payer link 1; the 3 flags add nothing');
  const lim = todoRows({}, { more }, false, 'me@example.org').map((x) => x.key);
  assert.ok(!lim.includes('talk') && !lim.includes('second') && !lim.includes('confirm'), 'limited admins: none of these');
});

test('limited admins get no money rows, and their doubles are only people listed twice', () => {
  const rows = todoRows({ ...todo, payments: [], codes: [], doubles: [] }, extra, false);
  assert.deepStrictEqual(rows.map((r) => r.key), ['approvals', 'requests', 'doubles'], 'every admin can phone the family (in Support requests)');
  assert.strictEqual(rows.find((r) => r.key === 'requests').n, 1);
  assert.ok(rows.every((r) => !FIN_LISTS.includes(r.key)));
  assert.strictEqual(rows.find((r) => r.key === 'doubles').n, 2, 'alerts (same person) are for full admins only');
  assert.strictEqual(rows.find((r) => r.key === 'doubles').sub, 'The same name on two family lists, or twice on one');
});

test('2.19.0: the next of kin listed again as a dependant counts in Possible doubles, until a merge is waiting', () => {
  const twice = [{ key: 'a' }, { key: 'b', waiting: 'Admin A' }, { key: 'c' }];
  assert.strictEqual(todoRows({}, { dups: { pairs: [], total: 0, twice } }, false).find((r) => r.key === 'doubles').n, 2, 'the waiting one is in Family changes');
  assert.strictEqual(todoRows({ doubles: [{}] }, { dups: { pairs: [{}], total: 1, twice } }, true).find((r) => r.key === 'doubles').n, 4);
});

test('2.22.0: Payments recorded twice (was "Undo the robot\'s copies") is in Payments to check: full admins only, counted from the suggestions the server sent', () => {
  assert.ok(FIN_LISTS.includes('payments'), 'limited admins never see it');
  const copies = [{ no: 'P-0102' }, { no: 'P-0202' }];
  const rows = todoRows({ copies }, null, true), pay = rows.find((r) => r.key === 'payments');
  assert.deepStrictEqual([pay.n, pay.parts, pay.sub], [2, { payments: 0, copies: 2 }, 'Payments recorded twice 2']);
  assert.strictEqual(waitingCount(rows), 2);
  assert.ok(!todoRows({ copies }, null, false).some((r) => r.key === 'payments'), 'not for a limited admin, even if the list came');
});

test('people listed twice count the server total, not only the pairs sent', () => {
  const rows = todoRows({}, { dups: { pairs: [{}, {}], total: 250 } }, false);
  assert.strictEqual(rows.find((r) => r.key === 'doubles').n, 250);
  assert.strictEqual(todoRows({}, { dups: { pairs: [], total: 0 } }, false).find((r) => r.key === 'doubles').n, 0);
});

test('the ledger by month: money in, payments and money out, newest month first', () => {
  const rows = byMonth([
    { day: '2026-11-03', dir: 'in', amount: 75, kind: 'payment' },
    { day: '2026-11-04', dir: 'in', amount: 65.5, kind: 'payment' },
    { day: '2026-11-20', dir: 'out', amount: 15000, kind: 'payout' },
    { day: '2026-12-01', dir: 'in', amount: 150, kind: 'credit' },
    { day: '2026-12-02', dir: 'out', amount: 12, kind: 'other' },
    { day: '', dir: 'in', amount: 10, kind: 'other' },
  ]);
  assert.deepStrictEqual(rows, [
    { month: '2026-12', in: 150, out: 12, n: 0 },
    { month: '2026-11', in: 140.5, out: 15000, n: 2 },
    { month: 'unknown', in: 10, out: 0, n: 0 },
  ]);
  const all = rows.reduce((t, r) => ({ in: t.in + r.in, out: t.out + r.out }), { in: 0, out: 0 });
  assert.deepStrictEqual(all, { in: 300.5, out: 15012 }, 'the months add up to the ledger totals');
  assert.deepStrictEqual(byMonth([]), []);
});

test('2.99.5: Other money in the ledger is every entry that is not a payment, credit or money to a family', () => {
  const rows = [{ kind: 'payment', ref: 'P-0101' }, { kind: 'other', ref: 'M-0002' }, { kind: 'credit', ref: '' }, { kind: 'payout', ref: 'C-0002' },
    { kind: 'other', ref: 'M-0002', undo: true }, { kind: 'otherFix', ref: 'M-0004' }, { kind: 'correction', ref: 'P-0101' }, { kind: 'other', ref: 'Bank charges Nov' }];
  assert.deepStrictEqual(otherMoney(rows), [rows[1], rows[4], rows[5], rows[7]], 'in the order given');
  assert.deepStrictEqual(otherMoney(), []);
});

test('Find counts come from the roster summary', () => {
  assert.deepStrictEqual(findCounts({ all: 212, fee: 200, nofam: 8, paused: 2, hold: 59, waiting: 3, active: 210 }), { fee: 12, nofam: 8, paused: 2, hold: 59, waiting: 3 });
  assert.deepStrictEqual(findCounts(null), { fee: 0, nofam: 0, paused: 0, hold: 0, waiting: 0 });
});

test('the admin service worker keeps every admin page file', () => {
  const sw = readFileSync(new URL('../../web/admin/sw.js', import.meta.url), 'utf8');
  const list = JSON.parse(sw.match(/const SHELL = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  for (const f of ['adminnav.js', 'todo.js', 'alerts.js', 'members.js', 'calls.js', 'moneycheck.js', 'nightcheck.js', 'more.js']) assert.ok(list.includes(f), f);
  for (const f of list.filter((x) => x.endsWith('.js'))) readFileSync(new URL('../../web/admin/' + f, import.meta.url)); // each one exists
});

// 2.20.2: Support requests in groups (made-up requests): work first, finished last; the place in the list is kept for the buttons.
test('support requests are grouped by status, work first', async () => {
  const { requestGroups, requestGroup, REQUEST_GROUPS } = await import('../../web/admin/adminnav.js');
  const list = [
    { no: 'C-0001', status: 'approved' }, { no: 'C-0002', status: 'pending' }, { no: 'C-0003', status: 'pending', nameHold: { result: 'mismatch' } },
    { no: 'C-0004', status: 'paid' }, { no: 'C-0005', status: 'disputed', nameHold: { result: 'soft' } }, { no: 'C-0006', status: 'rejected' },
    { no: 'C-0007', status: 'disputed' }, { no: 'C-0008', status: 'approved' }, null,
  ];
  const g = requestGroups(list);
  assert.deepStrictEqual(g.map((x) => `${x.key}:${x.label}:${x.open}:${x.items.map((it) => it.x.no + '@' + it.i).join(',')}`), [
    'hold:Names do not match:true:C-0003@2,C-0005@4', 'pending:Pending:true:C-0002@1', 'disputed:Disputed:true:C-0007@6',
    'approved:Approved:true:C-0001@0,C-0008@7', 'paid:Paid:false:C-0004@3', 'rejected:Rejected:false:C-0006@5',
  ]);
  // A rejected request is never in the name hold group (a rejection clears the hold anyway).
  assert.strictEqual(requestGroup({ status: 'rejected', nameHold: { result: 'mismatch' } }), 'rejected');
  // Empty groups are left out, and a status the app does not know yet is still shown, open, at the end.
  assert.deepStrictEqual(requestGroups([{ no: 'C-0009', status: 'on-ice' }, { no: 'C-0010', status: 'pending' }]).map((x) => [x.key, x.label, x.open]), [['pending', 'Pending', true], ['on-ice', 'On ice', true]]);
  assert.deepStrictEqual(requestGroups([]), []);
  // Only Paid and Rejected start closed.
  assert.deepStrictEqual(REQUEST_GROUPS.filter((r) => !r[2]).map((r) => r[0]), ['paid', 'rejected']);
});

test('2.31.0: Second admin is a row for full admins; a fix I asked for myself, or one already done, is not counted', () => {
  const fixes = [{ no: 'F-0001', kind: 'undoPayment', askedByEmail: 'a@example.test' }, { no: 'F-0002', kind: 'moveLine', askedByEmail: 'B@example.test' }, { no: 'F-0003', kind: 'waitFrom', askedByEmail: 'b@example.test', done: true }];
  const n = (me) => todoRows({ fixes }, null, true, me).find((r) => r.key === 'second').parts.fixes;
  assert.strictEqual(n('a@example.test'), 1, 'my own ask is for a different admin');
  assert.strictEqual(n('c@example.test'), 2);
  assert.ok(!todoRows({ fixes }, null, false, 'c@example.test').some((r) => r.key === 'second'), 'limited admins cannot approve fixes: no row');
  // 2.47.0: it is one of To do's rows again, so the button at the end of a list can open it.
  assert.strictEqual(nextList(todoRows({ fixes }, null, true, 'c@example.test'), 'requests'), 'second');
  assert.strictEqual(nextList(todoRows({ fixes }, null, true, 'c@example.test'), 'confirm'), '');
  // What I asked for myself, and is not decided yet, is counted apart.
  assert.deepStrictEqual(['a@example.test', 'b@example.test', 'c@example.test', ''].map((me) => waitingForOther({ fixes, cells: [{ askedByEmail: 'b@example.test' }, { askedByEmail: 'b@example.test', done: 'confirmed' }] }, me)), [1, 2, 0, 0]);
  assert.strictEqual(waitingForOther({ fixes: [{ kind: 'memberLeft', askedByEmail: 'a@example.test' }] }, 'a@example.test'), 0, 'one that needs only one admin is in Confirm with one tap');
});

test('2.47.0: Needs your approval is on To do; only Confirm with one tap is off it, on the More button', () => {
  assert.deepStrictEqual([...OTHER_TASKS], ['confirm']);
  assert.ok(isOther('confirm') && !isOther('second') && !isOther('payments') && !isOther(''));
  const fixes = [{ no: 'F-0001', kind: 'undoPayment', askedByEmail: 'b@example.test' }];
  const more = { payerLinks: [{ key: 'pl1' }], extra: [{ askedByEmail: 'a@example.test' }] };
  const rows = todoRows({ ...todo, fixes, cells: [{ no: 'N-0001', askedByEmail: 'b@example.test' }] }, { ...extra, more }, true, 'a@example.test');
  assert.deepStrictEqual(mainRows(rows).map((r) => r.key), ['payments', 'approvals', 'requests', 'second', 'doubles', 'codes', 'talk']);
  assert.deepStrictEqual(otherRows(rows).map((r) => [r.key, r.n]), [['confirm', 2]]);
  assert.strictEqual(waitingCount(mainRows(rows)), 12, 'To do counts the two approvals too');
  assert.strictEqual(waitingCount(otherRows(rows)), 2, 'the number on the More button');
  assert.strictEqual(waitingCount(rows), 14, 'nothing is lost: the two add up to every row');
  // The "Next thing to do" card: payments first (the oldest is first in the list), then down To do's rows.
  assert.strictEqual(nextList(rows), 'payments');
  assert.strictEqual(nextList(todoRows({ fixes }, null, true, 'a@example.test')), 'second', 'only an approval waiting: it is the next thing to do');
  assert.strictEqual(nextList(rows, 'talk'), 'payments', 'To do wraps to its own top');
  assert.strictEqual(nextList(rows, 'confirm'), '', 'Confirm with one tap has no next list: it goes back to More');
  // Old links still open: the two groups, the old Other tasks page, and the tools that were at the end of Fix the money.
  assert.deepStrictEqual(moved('todo', FULL, 'second'), { v: 'todo', tab: 'second' });
  assert.deepStrictEqual(moved('todo', FULL, 'credits'), { v: 'todo', tab: 'confirm', at: 'credits' });
  assert.deepStrictEqual(moved('othertasks', FULL), { v: 'todo', tab: 'confirm' });
  assert.deepStrictEqual(moved('othertasks', LIMITED), { v: 'more' }, 'limited admins never see it');
  // 2.92.6: Other tools is a fold at the end of Checks on all records (super admins); the old name opens it there.
  assert.deepStrictEqual([OWNER, FULL, LIMITED].map((w) => moved('othertools', w)), [{ v: 'fixmoney', at: 'tools' }, { v: 'more' }, { v: 'more' }], 'Other tools is for super admins');
  assert.strictEqual(NAV_GROUP.othertools, 'calls');
  // 2.92.6: the Nightly check page is folded into Checks on all records; the old name opens it (full admins).
  assert.deepStrictEqual([FULL, LIMITED].map((w) => moved('nightcheck', w)), [{ v: 'fixmoney' }, { v: 'todo' }]);
  // Who may approve what is the same: my own ask stays out of Needs your approval, and the two groups stay for full admins.
  assert.strictEqual(todoRows({ fixes }, null, true, 'b@example.test').find((r) => r.key === 'second').n, 0);
  assert.ok(FIN_LISTS.includes('second') && FIN_LISTS.includes('confirm'));
});

test('2.47.0: the admin site draws Needs your approval above the next card, what I asked for at the end, and one place to approve', () => {
  const read = (f) => readFileSync(new URL('../../web/admin/' + f, import.meta.url), 'utf8');
  const todoJs = read('todo.js'), shell = read('shell.js'), app = read('app.js'), html = read('index.html'), fix = read('fixmoney.js');
  assert.match(todoJs, /export const todoCount = \(\) => \(S\.me \? waitingCount\(mainRows\(rowsNow\(\)\)\) : 0\);/, 'the To do button and the tab title count To do only');
  assert.match(todoJs, /\nconst otherCount = \(\) => \(S\.me \? waitingCount\(otherRows\(rowsNow\(\)\)\) : 0\);/);
  assert.ok(todoJs.indexOf('appr && appr.n && appr !== r0') < todoJs.indexOf('    ${nextCard}\n'), 'above the card');
  assert.match(todoJs, /<h2 class="sec">Also waiting<\/h2>/);
  assert.doesNotMatch(todoJs, /quiet\('confirm'/, '2.106.0: Confirm with one tap is a part of Approvals only');
  assert.match(read('nightcheck.js'), /if \(!l\.red\) return old;/, '2.49.0: the money check row only when something is wrong (2.127.0: or when the check itself is old)');
  assert.match(todoJs, /With another admin \(\$\{asked\}\)/);
  // 2.106.0 (WO-12c): Confirm with one tap is not in More any more, nor counted on its button: it is a part of Approvals, in its number.
  assert.doesNotMatch(shell + html, /nb-more/);
  assert.doesNotMatch(app, /'Confirm with one tap', 'fin'/);
  assert.doesNotMatch(app, /\['othertools', 'Other tools', 'super'\]/, '2.92.6: Other tools is a fold on Checks on all records');
  assert.match(fix, /Other tools \(super admin\)/);
  assert.doesNotMatch(fix, /adminFixDecide/, 'fixes are approved in To do, not in Fix the money');
  assert.doesNotMatch(read('week.js'), /Open contributions|Boost planning/, 'contributions are only on Money');
});

test('2.35.0, 2.126.0: the payment keeps every action: Slide to Confirm, Payment History, Reject, and the Details with the two-admin fixes', () => {
  const items = readFileSync(new URL('../../web/admin/todoitems.js', import.meta.url), 'utf8');
  const card = items.slice(items.indexOf('export function payCard('), items.indexOf('/** What the app and the slip say'));
  // The slip first, what the app and the slip say beside it, every warning, then the slide; its history, Details (fix the amount, proof) and Reject after.
  const at = (t) => { const i = card.indexOf(t); assert.ok(i >= 0, t); return i; };
  assert.ok(at('>${slip}<') < at('${slipLineHtml(x)}') && at('${slipLineHtml(x)}') < at('${payWarn(x)}') && at('${payWarn(x)}') < at('<div class="pact">${payActions(x, i)}</div>'));
  assert.ok(at('<div class="pact">') < at('<details class="fold pdet">') && at('<details class="fold pdet">') < at('${fixOpen(x, i)}${fixAmount(x, i)}${addProof}') && at('${addProof}') < at('</details>${reject}'));
  const acts = items.slice(items.indexOf('function payActions('), items.indexOf('export function heldNow('));
  assert.match(card, /const reject = checking \? '' : `<button type="button" class="fdoor preject" data-pay="\$\{i\}" data-d="rejected"><span class="t">Reject This Payment</);
  assert.match(acts, /swipe\('pay', i, 'confirmed', `Slide to Confirm \$\{R\(x\.amount\)\}`, \{ no: x\.no, amt: x\.amount \}\)/);
  assert.doesNotMatch(items, /Not received|Ask a question/, 'the mockup\'s placeholder buttons are not added');
});

test('2.34.0: Needs your approval keeps risky undo and repair kinds; what was asked before 2.34.0 that now needs one admin is for everyone, the asker too', () => {
  // The same list on the admin site and on the server.
  assert.deepStrictEqual([...TWO_ADMIN_FIXES], [...fixes.TWO_ADMIN_FIXES]);
  assert.deepStrictEqual([...TWO_ADMIN_FIXES].sort(), ['askedDay', 'bankRepair', 'bookOut', 'closeMonth', 'earlyBack', 'earlyHelp', 'earlyMore', 'finalEarly', 'holdChain', 'joinFees', 'joinHand', 'kinTakeover', 'kinUndo', 'leftUndo', 'moveHelp', 'moveLine', 'otherCorrect', 'overBanked', 'reopenMonth', 'restorePayment', 'reversePayment', 'stopCall', 'takeCredit', 'tieBatch', 'tieLines', 'undoClosedPayment', 'undoOther', 'undoPayment', 'untieHand', 'usedLine', 'wait3From', 'waitFrom']);
  for (const k of TWO_ADMIN_FIXES) assert.ok(needsSecond({ kind: k }) && fixes.needsSecond(k), k);
  for (const k of ['undoCopies', 'closeRemove', 'memberLeft', 'paidDate', 'fixProof']) assert.ok(!needsSecond({ kind: k }) && !fixes.needsSecond(k), k);
  assert.ok(needsSecond({}), 'a fix with no kind stays with a second admin (the safe side)');
  // Approving: tap twice for the five and for the destructive old ones (undo Claude's copies, mark as left, close with removals).
  assert.deepStrictEqual(['undoPayment', 'moveLine', 'undoCopies', 'memberLeft', 'closeRemove', 'paidDate', 'fixProof'].map((k) => tapTwice({ kind: k })), [true, true, true, true, true, false, false]);
  const all = [
    { no: 'F-0001', kind: 'undoPayment', askedByEmail: 'me@example.test' }, { no: 'F-0002', kind: 'overBanked', askedByEmail: 'b@example.test' },
    { no: 'F-0003', kind: 'paidDate', askedByEmail: 'me@example.test' }, { no: 'F-0004', kind: 'memberLeft', askedByEmail: 'b@example.test' },
    { no: 'F-0005', kind: 'undoCopies', askedByEmail: 'me@example.test', done: 'confirmed' },
  ];
  const credits = [{ no: 'K-0001', recordedByEmail: 'me@example.test' }, { no: 'K-0002', recordedByEmail: 'b@example.test' }];
  const cells = [{ no: 'N-0001', askedByEmail: 'me@example.test' }, { no: 'N-0002', askedByEmail: 'b@example.test' }];
  const rows = todoRows({ fixes: all, credits, cells }, null, true, 'me@example.test'), r = (k) => rows.find((x) => x.key === k);
  assert.deepStrictEqual([r('second').label, r('second').parts], ['Approvals', { fixes: 1, cells: 1, payouts: 0 }], 'the two-admin ones I did not ask');
  assert.deepStrictEqual(r('confirm').parts, { payerlinks: 0, oldfixes: 2, credits: 2, extra: 0 }, 'the old one-admin ones, mine included; a done one is not counted');
  assert.strictEqual(r('confirm').n, 4);
  // Hidden when empty, as before.
  assert.strictEqual(todoRows({ fixes: [all[2]] }, null, true, 'me@example.test').find((x) => x.key === 'second').n, 0);
});

test('2.91.0: an undo of Claude\'s copies is counted with the two-admin fixes, as Approvals shows it (fixTwo)', () => {
  assert.ok(fixTwo({ kind: 'undoCopies' }) && fixTwo({ kind: 'undoPayment' }) && fixTwo({}), 'undoCopies, the two-admin kinds and a fix with no kind');
  for (const k of ['closeRemove', 'memberLeft', 'paidDate', 'fixProof']) assert.ok(!fixTwo({ kind: k }), k);
  const all = [{ no: 'F-0001', kind: 'undoCopies', askedByEmail: 'b@example.test' }, { no: 'F-0002', kind: 'undoCopies', askedByEmail: 'me@example.test' }, { no: 'F-0003', kind: 'paidDate', askedByEmail: 'b@example.test' }];
  const rows = todoRows({ fixes: all }, null, true, 'me@example.test'), r = (k) => rows.find((x) => x.key === k);
  assert.strictEqual(r('second').parts.fixes, 1, 'the one another admin asked waits for me');
  assert.strictEqual(r('confirm').parts.oldfixes, 1, 'only the paid date is for one admin');
  assert.strictEqual(waitingForOther({ fixes: all }, 'me@example.test'), 1, 'the one I asked waits for another admin');
});

/* ---------- 2.91.2: tidier screens (More 14 items to 11, Society settings for every admin, App health, This week's four numbers) ---------- */
const read = (f) => readFileSync(new URL('../../web/admin/' + f, import.meta.url), 'utf8');
test('2.91.2: Member notice and Help number open Society settings at their part, for the admins who could open them before', () => {
  for (const who of [OWNER, FULL, LIMITED]) assert.deepStrictEqual(moved('society', who), { v: 'society' }, 'every admin opens Society settings');
  assert.deepStrictEqual(moved('notice', LIMITED), { v: 'society', at: 'notice' });
  assert.deepStrictEqual(moved('notice', FULL), { v: 'society', at: 'notice' });
  assert.deepStrictEqual(moved('helpcell', FULL), { v: 'society', at: 'help' });
  assert.deepStrictEqual(moved('helpcell', LIMITED), { v: 'society', at: 'notice' }, 'a limited admin never had the help number');
  assert.strictEqual(NAV_GROUP.notice, undefined); assert.strictEqual(NAV_GROUP.helpcell, undefined);
  const app = read('app.js');
  assert.match(app, /\['society', 'Society settings', 'all'\]/);
  assert.doesNotMatch(app, /\['notice', 'Member notice'|\['helpcell', 'Help number'/, 'no longer items of their own in More');
  // Who may change each part is as before: the notice every admin, the help number full admins, the loading picture super admins.
  const fm = read('formembers.js');
  assert.match(fm, /\['notice', 'Member notice'/); assert.match(fm, /full\(\) && \['help', 'Help number'/); assert.match(fm, /superAdmin\(\) && \['loader', 'Loading picture'/);
  assert.doesNotMatch(read('pictures.js'), /Loading picture|helpCellView/, 'gone from Colours and writing and the old Help number page');
  assert.match(read('super.js'), /<h1>Society settings<\/h1>\$\{forMembersHtml\(\)\}/);
});

test('2.91.2: Errors and slow calls and Storage and backups are one App health page, with the owner\'s numbers from This week', () => {
  const SUPER = { full: true, super: true };
  assert.deepStrictEqual(moved('health', SUPER), { v: 'health' });
  assert.deepStrictEqual(moved('health', { full: true, owner: true }), { v: 'health' });
  assert.deepStrictEqual(moved('health', FULL), { v: 'more' });
  assert.deepStrictEqual(moved('problems', { full: true, owner: true }), { v: 'health', at: 'problems' });
  assert.deepStrictEqual(moved('storage', SUPER), { v: 'health', at: 'storage' });
  assert.deepStrictEqual(moved('storage', { full: true, owner: true }), { v: 'more' }, 'storage stays for super admins');
  assert.strictEqual(NAV_GROUP.health, 'more');
  const app = read('app.js'), h = read('health.js');
  assert.match(app, /\['health', 'App health', 'superOrOwner'\]/);
  assert.match(app, /if \(v === 'health'\) return healthView\(to\.at \|\| tab\);/);
  assert.match(h, /\(sup \|\| owner\) && \['problems'/); assert.match(h, /sup && \['storage'/); assert.match(h, /owner && \['numbers'/);
  // More has 9 items now (14 before; 2.92.6: Other tools is on Checks on all records; 2.106.0: Confirm with one tap is in Approvals).
  const more = app.slice(app.indexOf('const MORE = ['), app.indexOf('const mayOpen'));
  assert.strictEqual([...more.matchAll(/\['\w+', '[^']+', '\w+'\]/g)].length, 9);
});

test('2.91.2: This week keeps four numbers at the top; the owner\'s numbers are in App health', async () => {
  const { signInTrouble, weekTiles } = await import('../../web/admin/adminnav.js');
  const wk = read('week.js');
  assert.doesNotMatch(wk, /moreNumbersHtml|wk-more/, 'More numbers is not on This week');
  assert.match(wk, /weekTiles\(w, trouble\)/);
  {
    assert.strictEqual(signInTrouble('x\nSign-in success this week: 92%\ny'), 8);
    assert.strictEqual(signInTrouble('Sign-in success this week: no sign-ins yet'), null);
    const t = weekTiles({ moneyIn: 150, moneyN: 2, waiting: { n: 1, oldestHours: 50 }, onHold: 3, newHolds: 1 }, 8);
    assert.deepStrictEqual(t.map((x) => x[0]), ['Money in', 'Payments waiting', 'On hold', 'Sign-in problems']);
    assert.deepStrictEqual(t[1].slice(1), ['1', 'oldest 2 days']);
    assert.strictEqual(weekTiles({ moneyIn: 0, moneyN: 0, waiting: { n: 0 }, onHold: 0, newHolds: 0 }, null)[3][2], 'no sign-ins yet');
    assert.deepStrictEqual(t[3].slice(1), ['8%', 'of sign-ins did not work']);
  }
});

test('2.124.0: the member page: the name card, what needs attention, three buttons, then four tabs; every part has its place', () => {
  const m = read('members.js'), page = m.slice(m.indexOf('export async function memberView'), m.indexOf('again = () => { if (page.isConnected) memberView(bp); };'));
  const at = (t) => { const i = page.indexOf(t); assert.ok(i > 0, t); return i; };
  const tabs = at('role="tablist"'), pay = at("panel('pay'"), fam = at("panel('fam'"), req = at("panel('req'"), more = at("panel('more'");
  assert.ok(at('class="scard idc"') < at('clueSlot(bp)') && at('clueSlot(bp)') < at('id="act-go"') && at('id="act-go"') < at('class="act3"') && at('class="act3"') < at('id="rec-fold"') && at('id="rec-fold"') < tabs && tabs < pay && pay < fam && fam < req && req < more);
  assert.ok(at('${kinNow ? kin :') < tabs, 'the card of a member who died is above the tabs');
  assert.ok(at('payRow(p, m, own)') > pay && at('payRow(p, m, own)') < fam);
  assert.ok(at('<h2>Add People</h2>') > fam && at('<h2>Add People</h2>') < req);
  assert.ok(at('<h2>Report a Death</h2>') > req && at('<h2>Report a Death</h2>') < more);
  for (const h of ['Edit Details', 'Help Them Sign In', 'Their Own Pay Link', 'Credit (Correct)', 'Credit History', 'ID Number', 'Bring Back', 'Mark as Left', 'Removed from the List']) assert.ok(page.lastIndexOf(`<h2>${h}`) > more, `${h} is in More`);
  for (const t of ['refundHtml(m)', 'id="m-warn"', 'id="m-extra"', 'id="m-more"', '${holdsFold(m)}', '${leftCard(m, own)}', 'superHtml(m, pays)']) assert.ok(page.lastIndexOf(t) > more, t);
  // Credit to give back, rules not accepted and warnings are first in More, and the tab is marked.
  assert.ok(page.indexOf('refundHtml(m)', more) < page.indexOf('rulesHtml(m, pOk, rOk)', more) && page.indexOf('id="m-warn"') < page.indexOf('>Details</h2>'));
  assert.match(page, /\['more', 'More', 0, full\(\) && \(refundOpen \|\| !pOk \|\| !rOk\)\]/); assert.match(page, /\$\('md-more'\)|id="md-\$\{k\}"/);
  assert.match(page, /refundOpen \? 'more' : tabs\[0\]\[0\]/, 'and it opens by itself for credit to give back');
  assert.match(read('todomore.js'), /const xb = at\('m-extra'\);/);
  // Two taps at most: no fold is inside another fold (the tab, then the fold).
  assert.doesNotMatch(page, /id="m-fold"/);
});

test('2.124.0: the tabs work with the keyboard and a screen reader, and say in words what a dot means', () => {
  const m = read('members.js');
  for (const t of ['role="tablist"', 'role="tab"', 'role="tabpanel"', 'aria-controls="mp-', 'aria-labelledby="mt-', 'aria-selected=', 'ArrowRight', 'ArrowLeft', ', needs attention']) assert.ok(m.includes(t), t);
  assert.match(m, /aria-label="Download for Excel" title="Download for Excel"/);
  const css = read('style.css');
  for (const c of ['.icob{', '.mtabs button{']) assert.match(css.slice(css.indexOf(c), css.indexOf('}', css.indexOf(c))), /(min-)?height:44px/, c);
});
