// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.89.0: each waiting thing is counted once on To do and on its button, and the doors: links on To do to approvals that are only on their
// own page (a family's payments to stop, restart or finish; credit to pay back). They open that page and approve nothing. Pure rules.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { todoRows, waitingCount, mainRows, approvalsLeft, doorsOf, waitingForOther } from '../../web/admin/adminnav.js';
import { refundsWaiting } from '../../supabase/functions/api/lib/refunds.js';
import { countsOf } from '../../supabase/functions/api/lib/approvals.js';

const ME = 'a@test.local', B = 'b@test.local';
const n = (rows, key) => rows.find((r) => r.key === key).n;
const row = (group, next, may = 'yes') => ({ group, next, mayAccept: next === 'accept' ? may : '', mayConfirm: next === 'confirm' ? may : '' });

test('a fix sent from Approvals is counted once on To do: in Needs your approval, not on the Approvals line too', () => {
  const fix = { no: 'F-0009', kind: 'tieLines', approvals: true, askedByEmail: B };
  const rows = todoRows({ fixes: [fix] }, {}, true, ME);
  const line = approvalsLeft(countsOf([row('prop', 'accept'), row('fix', 'confirm')]));
  assert.deepStrictEqual([n(rows, 'second'), line.n, line.toAccept, line.toConfirm, line.below], [1, 1, 1, 0, 1]);
  assert.strictEqual(line.sub, '1 to accept · 1 more counted in the lists below');
  assert.strictEqual(waitingCount(mainRows(rows)) + line.n, 2, 'two things wait, and two are counted');
});

test('a fix this admin asked for is counted under With another admin only', () => {
  const t = { fixes: [{ no: 'F-0009', kind: 'bankRepair', approvals: true, askedByEmail: ME }] };
  assert.strictEqual(waitingForOther(t, ME), 1);
  assert.strictEqual(n(todoRows(t, {}, true, ME), 'second'), 0);
  assert.strictEqual(approvalsLeft(countsOf([row('fix', 'confirm', 'You asked for this yourself.')])).n, 0);
});

test('a top-up to confirm and a payment recorded twice are counted in their lists only; one that waits for another admin stays on the line', () => {
  const line = approvalsLeft(countsOf([row('tuw', 'confirm'), row('tuw', 'confirm', 'You asked for it.'), row('undo', 'accept'), row('undo', 'confirm', 'You accepted P-0101.')]));
  assert.deepStrictEqual([line.n, line.below, line.toAccept, line.toConfirm], [1, 3, 0, 0]);
  assert.strictEqual(line.sub, '1 waiting for another admin · 3 more counted in the lists below');
});

test('the line stays, with no number, when all of it is counted below; it goes when nothing waits', () => {
  const line = approvalsLeft(countsOf([row('fix', 'confirm'), row('tuw', 'confirm')]));
  assert.deepStrictEqual([line.n, line.sub], [0, '2 counted in the lists below']);
  assert.strictEqual(approvalsLeft(countsOf([])), null);
  assert.strictEqual(approvalsLeft(null), null);
  // A count kept by the server before 2.89.0 has no below: the line is as it was.
  assert.deepStrictEqual(approvalsLeft({ n: 3, mine: 2, toAccept: 2, toConfirm: 0 }), { n: 3, toAccept: 2, toConfirm: 0, below: 0, sub: '2 to accept' });
});

test('a pair Claude says is recorded twice is not in Possible doubles as well, unless it stops a waiting payment', () => {
  const copies = [{ no: 'P-0012', copyOf: 'P-0011', step: 'accept', notYou: '' }];
  const doubles = [{ key: 'P-0011+P-0012', stops: [] }, { key: 'P-0020+P-0021', stops: [] }];
  const rows = todoRows({ copies, doubles }, {}, true, ME);
  assert.deepStrictEqual([n(rows, 'payments'), n(rows, 'doubles')], [1, 1]);
  assert.strictEqual(n(todoRows({ copies, doubles: [{ key: 'P-0011+P-0012', stops: ['P-0012'] }] }, {}, true, ME), 'doubles'), 1);
  assert.strictEqual(n(todoRows({ copies: [], doubles }, {}, true, ME), 'doubles'), 2, 'said "Not a copy": it counts there again');
});

test('a main member who passed away counts once: as the takeover to approve once it was asked', () => {
  const extra = { more: { kin: [{ bp: 'BP-0001' }, { bp: 'BP-0002' }] } };
  const rows = todoRows({ fixes: [{ no: 'F-0001', kind: 'kinTakeover', bp: 'BP-0001', askedByEmail: B }] }, extra, true, ME);
  assert.deepStrictEqual([n(rows, 'requests'), n(rows, 'second')], [1, 1]);
});

const asked = (extra) => ({ no: 'C-0001', status: 'approved', ...extra });
test('the doors: a family payment to stop, restart or finish, and credit to pay back; only while something waits', () => {
  assert.deepStrictEqual(doorsOf({ requests: [asked({}), asked({ partsStop: { stopped: true, ask: null } })] }, [], ME), []);
  assert.deepStrictEqual(doorsOf(null, null, ME), []);
  const list = doorsOf({ requests: [asked({ partsStop: { ask: { op: 'stop', by: 'Admin B', byEmail: B } } }), { no: 'C-0002', status: 'approved', finishAsk: { by: 'Admin A', byEmail: ME.toUpperCase() } },
    { no: 'C-0003', status: 'paid', finishAsk: { by: 'Admin B', byEmail: B } }] }, refundsWaiting([
    { bp: 'BP-0002', name: 'Made', surname: 'Up', refund: { amount: 150, account: 'M Up, Bank, 0000', preparedBy: 'Admin B', preparedByEmail: B } },
    { bp: 'BP-0003', refund: { amount: 75, preparedBy: 'Admin B', preparedByEmail: B, paidAt: 1 } }, { bp: 'BP-0004' }]), ME);
  assert.deepStrictEqual(refundsWaiting([{ bp: 'BP-0002', name: 'Made', cell: '0', refund: { amount: 150, account: 'x', preparedBy: 'Admin B', preparedByEmail: B } }]), [{ bp: 'BP-0002', amount: 150 }], 'the number and the amount only');
  assert.deepStrictEqual(list, [
    { label: "Stop a family's payments · C-0001", sub: 'Asked by Admin B. Open it to decide.', go: 'topay', open: 'C-0001' },
    { label: 'Finish paying a family · C-0002', sub: 'You asked. A different full admin confirms.', go: 'topay', open: 'C-0002' },
    { label: 'Pay back credit · BP-0002 · R150', sub: 'It is filled in. Open it to pay, or to see who does.', bp: 'BP-0002' }]);
  assert.ok(!JSON.stringify(list).includes('0000') && !JSON.stringify(list).includes('Made'), 'never the account or a name');
  assert.strictEqual(doorsOf({ requests: [asked({ partsStop: { ask: { op: 'restart', by: 'Admin B', byEmail: B } } })] }, [], ME)[0].label, "Restart a family's payments · C-0001");
});

test('the doors are links only, for full admins only, never counted, and the page reads no member record for them', () => {
  const t = readFileSync(new URL('../../web/admin/todo.js', import.meta.url), 'utf8');
  const f = t.slice(t.indexOf('function doorsHtml'), t.indexOf('function approvalsLine'));
  assert.match(f, /full\(\) \? doorsOf\(/);
  assert.ok(!/run\(|class="btn|badge/.test(f), 'opens a page, nothing else');
  assert.ok(!/refund\.|\/members'/.test(t), 'the server gives the numbers (todoextras.js)');
});
