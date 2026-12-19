// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Admin "one place per job" (2.10.0, web/admin/adminnav.js): old screen names open their new place, the To do rows and their
// counts (limited admins never see money rows), the next list, the ledger by month and Find's filter counts. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { moved, NAV_GROUP, todoRows, waitingCount, nextList, byMonth, findCounts, FIN_LISTS } from '../../web/admin/adminnav.js';

const FULL = { full: true, owner: false }, OWNER = { full: true, owner: true }, LIMITED = { full: false, owner: false };

test('old screen names open their new place', () => {
  assert.deepStrictEqual(moved('home', FULL), { v: 'todo' });
  assert.deepStrictEqual(moved('reg', FULL), { v: 'find', filter: 'fee' });
  assert.deepStrictEqual(moved('nofam', LIMITED), { v: 'find', filter: 'nofam' });
  assert.deepStrictEqual(moved('paused', FULL), { v: 'find', filter: 'paused' });
  assert.deepStrictEqual(moved('dups', LIMITED), { v: 'todo', tab: 'doubles' });
  assert.deepStrictEqual(moved('deposits', FULL), { v: 'reconcile', at: 'deposits' });
  assert.deepStrictEqual(moved('report', FULL), { v: 'ledger', mode: 'month' });
  assert.deepStrictEqual(moved('money', FULL), { v: 'calls' });
  // 2.9.0 names still work.
  assert.deepStrictEqual(moved('send', FULL), { v: 'find' });
  assert.deepStrictEqual(moved('bank', FULL), { v: 'reconcile' });
  assert.deepStrictEqual(moved('week', OWNER), { v: 'usage' });
  assert.deepStrictEqual(moved('week', FULL), { v: 'more' });
  // Screens that stay are left alone.
  for (const v of ['todo', 'find', 'calls', 'quick', 'reconcile', 'ledger', 'add', 'more', 'log', 'pin']) assert.deepStrictEqual(moved(v, OWNER), { v });
});

test('limited admins are never sent to a money screen by an old link', () => {
  assert.deepStrictEqual(moved('deposits', LIMITED), { v: 'todo' });
  assert.deepStrictEqual(moved('report', LIMITED), { v: 'todo' });
  assert.deepStrictEqual(moved('bank', LIMITED), { v: 'todo' });
  for (const v of ['quick', 'reconcile', 'ledger']) assert.deepStrictEqual(moved(v, LIMITED), { v: 'todo' });
  assert.deepStrictEqual(moved('add', LIMITED), { v: 'find' });
  assert.deepStrictEqual(moved('usage', FULL), { v: 'more' }, 'Insights is the owner\'s page');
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
  assert.deepStrictEqual(n, { payments: 3, approvals: 1, requests: 0, phone: 1, remind: 0, codes: 1, credits: 0, cells: 0, fixes: 0, extra: 0, doubles: 4, copies: 0, payerlinks: 0, flags: 0, onward: 0 });
  assert.strictEqual(rows[0].sub, '2 already seen in the bank');
  assert.strictEqual(waitingCount(rows), 10, 'an old server answer with notSeen adds nothing (2.11.2)');
  assert.strictEqual(nextList(rows), 'payments', 'Start with the next one: the first row with something waiting');
  assert.strictEqual(nextList(rows, 'payments'), 'approvals');
  assert.strictEqual(nextList(rows, 'approvals'), 'phone', 'rows with nothing waiting are skipped');
  assert.strictEqual(nextList(rows, 'phone'), 'codes', 'Phone the family (2.17.0) comes after Support requests');
  assert.strictEqual(nextList(rows, 'onward'), 'payments', 'after the last row, back to the top');
  const one = todoRows({ approvals: [{ id: 'a' }] }, null, true);
  assert.strictEqual(nextList(one, 'approvals'), '', 'nothing else waiting');
  assert.strictEqual(waitingCount(todoRows({}, null, true)), 0);
});

test('2.11.2: confirmed payments are not a "Not found in the bank" row (the bank statement check still lists them)', () => {
  const rows = todoRows(todo, extra, true);
  assert.ok(rows.every((r) => r.key !== 'notseen' && !/found in the bank/i.test(r.label)), 'no Not found in the bank row');
  assert.ok(!FIN_LISTS.includes('notseen'));
  assert.deepStrictEqual(rows.map((r) => r.key), ['payments', 'approvals', 'requests', 'phone', 'remind', 'codes', 'credits', 'cells', 'fixes', 'extra', 'doubles', 'copies', 'payerlinks', 'flags', 'onward']);
});

test('2.29.0: Cellphone changes is a money row for full admins; a change I asked for myself is not mine to confirm', () => {
  assert.ok(FIN_LISTS.includes('cells'), 'limited admins never see it');
  const cells = [{ no: 'N-0001', askedByEmail: 'me@example.org' }, { no: 'N-0002', askedByEmail: 'other@example.org' }, { no: 'N-0003', askedByEmail: 'other@example.org', done: 'confirmed' }];
  assert.strictEqual(todoRows({ cells }, null, true, 'me@example.org').find((r) => r.key === 'cells').n, 1);
  assert.strictEqual(todoRows({ cells }, null, true, 'me@example.org').find((r) => r.key === 'cells').sub, 'Waiting for a second admin');
  assert.ok(!todoRows({ cells }, null, false, 'me@example.org').some((r) => r.key === 'cells'));
});

test('2.26.0: Remind today, Extra time, Payer links and Flags count from adminTodoMore; extra time I asked myself is not mine to confirm', () => {
  const more = { remind: [{ bp: 'BP-0001', reminded: false }, { bp: 'BP-0002', reminded: true }], extra: [{ askedByEmail: 'me@example.org' }, { askedByEmail: 'other@example.org' }],
    payerLinks: [{ key: 'pl1' }], flags: [{ status: 'open' }, { status: 'kept' }, { status: 'open' }] };
  const n = Object.fromEntries(todoRows({}, { more }, true, 'me@example.org').map((r) => [r.key, r.n]));
  assert.deepStrictEqual([n.remind, n.extra, n.payerlinks, n.flags], [1, 1, 1, 2]);
  const lim = Object.fromEntries(todoRows({}, { more }, false, 'me@example.org').map((r) => [r.key, r.n]));
  assert.deepStrictEqual([lim.remind || 0, lim.extra || 0, lim.payerlinks || 0, lim.flags || 0], [0, 0, 0, 0], 'limited admins: none of these');
});

test('limited admins get no money rows, and their doubles are only people listed twice', () => {
  const rows = todoRows({ ...todo, payments: [], codes: [], doubles: [] }, extra, false);
  assert.deepStrictEqual(rows.map((r) => r.key), ['approvals', 'requests', 'phone', 'doubles'], 'every admin can phone the family');
  assert.ok(rows.every((r) => !FIN_LISTS.includes(r.key)));
  assert.strictEqual(rows.find((r) => r.key === 'doubles').n, 2, 'alerts (same person) are for full admins only');
  assert.strictEqual(rows.find((r) => r.key === 'doubles').sub, 'The same name on two family lists, or twice on one');
});

test('2.19.0: the next of kin listed again as a dependant counts in Possible doubles, until a merge is waiting', () => {
  const twice = [{ key: 'a' }, { key: 'b', waiting: 'Admin A' }, { key: 'c' }];
  assert.strictEqual(todoRows({}, { dups: { pairs: [], total: 0, twice } }, false).find((r) => r.key === 'doubles').n, 2, 'the waiting one is in Family changes');
  assert.strictEqual(todoRows({ doubles: [{}] }, { dups: { pairs: [{}], total: 1, twice } }, true).find((r) => r.key === 'doubles').n, 4);
});

test("2.22.0: Undo the robot's copies is a money row: full admins only, counted from the suggestions the server sent", () => {
  assert.ok(FIN_LISTS.includes('copies'), 'limited admins never see it');
  const copies = [{ no: 'P-0102' }, { no: 'P-0202' }];
  const rows = todoRows({ copies }, null, true);
  assert.strictEqual(rows.find((r) => r.key === 'copies').n, 2);
  assert.strictEqual(rows.find((r) => r.key === 'copies').label, "Undo the robot's copies");
  assert.strictEqual(waitingCount(rows), 2);
  assert.ok(!todoRows({ copies }, null, false).some((r) => r.key === 'copies'), 'not for a limited admin, even if the list came');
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
    'hold:Name hold:true:C-0003@2,C-0005@4', 'pending:Pending:true:C-0002@1', 'disputed:Disputed:true:C-0007@6',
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
  const fixes = [{ no: 'F-0001', askedByEmail: 'a@example.test' }, { no: 'F-0002', askedByEmail: 'B@example.test' }, { no: 'F-0003', askedByEmail: 'b@example.test', done: true }];
  const n = (me) => todoRows({ fixes }, null, true, me).find((r) => r.key === 'fixes').n;
  assert.strictEqual(n('a@example.test'), 1, 'my own ask is for a different admin');
  assert.strictEqual(n('c@example.test'), 2);
  assert.ok(!todoRows({ fixes }, null, false, 'c@example.test').some((r) => r.key === 'fixes'), 'limited admins cannot approve fixes: no row');
  assert.strictEqual(nextList(todoRows({ fixes }, null, true, 'c@example.test'), 'cells'), 'fixes');
});
