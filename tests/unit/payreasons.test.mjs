// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.6: rejecting or undoing a payment asks for a reason from a short list. The member reads that sentence, translated, on Home and
// in Your payments; what an admin types, and another member's BP number, never reach the phone, also on older records.
// With the small in-memory store. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { read, memberCreditLine } from '../../supabase/functions/api/lib/reads.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { PAY_REASONS, NO_REASON, payReasonText, isPayReason } from '../../web/member/payreasons.js';

const S = 'societies/demo', A = 'a@test.local', B = 'b@test.local';
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const admin = (email, name) => ({ email, name, role: 'full', popia: { version: '2' } });
const at = (h) => new Date(Date.parse('2026-12-03T08:00:00Z') + h * 36e5);
let docs;
test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper'; env.files = { upload: async () => {} };
  docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${A}`]: admin(A, 'Admin A'), [`${S}/admins/${B}`]: admin(B, 'Admin B'), [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, openedAt: at(-100) },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, credit: 0, calls: { 'L-0001': 'paid' }, family: [] },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0042', amount: 75, items: ['L-0001'], paidOn: '2026-12-03', status: 'confirmed', decidedBy: 'Admin B', receivedAt: at(0), applied: { paid: ['L-0001'], credit: 0, roundup: 0 } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: 'P-0101' },
    // Waiting, with everything the admins' side keeps on it, naming another member.
    [`${S}/payments/P-0102`]: { no: 'P-0102', bp: 'BP-0042', member: 'Made Up', amount: 75, items: ['L-0001'], paidOn: '2026-12-04', status: 'to-check', receivedAt: at(20), recordedBy: A, method: 'EFT',
      from: 'Admin: Admin A', file: `${S}/payments/P-0102/P-0102 BP-0042.jpg`, checks: 'Same proof file as P-0077 (BP-0099, R75)', doubles: [{ no: 'P-0077', bp: 'BP-0099', file: 'x/P-0077 BP-0099.jpg' }],
      held: { pairs: ['P-0077'] }, fixes: [{ reason: 'typed by an admin for BP-0099' }], earlier: [{ undoneReason: 'typed: BP-0099' }], reopened: { reason: 'BP-0099' }, robotRead: { ref: 'BP-0099' }, payerCheck: { bp: 'BP-0099' }, buddy: 'BP-0099', buddyNote: 'BP-0099' },
  };
  env.db = memDb(docs);
});
const phone = async (path) => (await read({ role: 'member', sid: 'demo', bp: 'BP-0042' }, { path: `${S}/${path}` })).data;

test('the phone gets only what the page shows: no notes, no other payment, no other BP number', async () => {
  const p = await phone('payments/P-0102');
  assert.ok(!/BP-0099|P-0077|typed|Admin A|test\.local/.test(JSON.stringify(p)), JSON.stringify(p));
  assert.deepStrictEqual([p.no, p.status, p.held, p.recordedBy, p.amount, p.items], ['P-0102', 'to-check', true, true, 75, ['L-0001']]);
});

test('a rejection keeps the reason from the list; the note goes to the log only', async () => {
  await assert.rejects(adminDecidePayment(as(B, { no: 'P-0102', decision: 'rejected', memberWhy: 'because she is late' })), /from the list/);
  await adminDecidePayment(as(B, { no: 'P-0102', decision: 'rejected', memberWhy: 'someone', note: 'It is BP-0099 money' }));
  const p = await phone('payments/P-0102');
  assert.deepStrictEqual([p.status, p.memberWhy], ['rejected', 'someone']);
  assert.ok(!JSON.stringify(p).includes('BP-0099'));
  const line = Object.values(docs).find((d) => d.action === 'Payment rejected');
  assert.strictEqual(line.details, 'P-0102 BP-0042 R75: It is BP-0099 money');
});

test('from a page not yet updated, and on older records: no reason, so the fixed sentence', async () => {
  await adminDecidePayment(as(B, { no: 'P-0102', decision: 'rejected' }));
  assert.strictEqual((await phone('payments/P-0102')).memberWhy, undefined);
  Object.assign(docs[`${S}/payments/P-0102`], { status: 'undone', undoneReason: 'typed: BP-0099 money', memberWhy: 'typed by hand' });
  const p = await phone('payments/P-0102');
  assert.deepStrictEqual([p.status, p.memberWhy, p.undoneReason], ['undone', undefined, undefined]);
  assert.strictEqual(payReasonText(p.memberWhy), NO_REASON);
});

test('an undo: the reason goes with it to the second admin and onto the payment; the credit line has no typed words', async () => {
  docs[`${S}/members/BP-0042`].credit = 75; docs[`${S}/members/BP-0042`].calls = {};
  docs[`${S}/payments/P-0101`] = { ...docs[`${S}/payments/P-0101`], items: ['ADV1'], applied: { paid: [], credit: 75, roundup: 0 } };
  await assert.rejects(adminUndoPayment(as(A, { no: 'P-0101', reason: 'It is BP-0099 money', memberWhy: 'x' })), /from the list/);
  const r = await adminUndoPayment(as(A, { no: 'P-0101', reason: 'It is BP-0099 money', memberWhy: 'someone' }));
  const no = Object.values(docs).find((d) => d.kind === 'undoPayment').no;
  assert.ok(r.waiting || no);
  await adminFixDecide(as(B, { no, decision: 'confirmed' }));
  const p = await phone('payments/P-0101'), m = await phone('members/BP-0042');
  assert.deepStrictEqual([p.status, p.memberWhy], ['undone', 'someone']);
  assert.strictEqual(m.creditLog.at(-1).reason, 'Undone: P-0101');
  assert.ok(!/BP-0099/.test(JSON.stringify([p, m])));
  assert.match(docs[`${S}/members/BP-0042`].creditLog.at(-1).reason, /BP-0099/, 'the admins still read why');
});

test('undone as a double: "counted twice" unless the admin chose another', async () => {
  await adminUndoPayment(as(A, { no: 'P-0101', reason: 'Same money', pair: 'P-0102' }));
  await adminFixDecide(as(B, { no: Object.values(docs).find((d) => d.kind === 'undoPayment').no, decision: 'confirmed' }));
  assert.strictEqual((await phone('payments/P-0101')).memberWhy, 'double');
});

test('every kind of line under Paid ahead has fixed words; an admin\'s own words never', () => {
  const say = (amount, reason) => memberCreditLine({ amount, reason, by: 'Admin A', at: 1 });
  assert.deepStrictEqual(say(-75, 'Used for L-0001'), { amount: -75, at: 1, reason: 'Used for L-0001' });
  assert.deepStrictEqual([[-75, 'Undone: P-0456 (this was Thandi\'s money)'], [75, 'L-0001 owed again: it was paid from P-0456, now undone'], [75, 'Paid 1 contribution in advance (P-0457)'], [35, 'Paid R35 in advance (more than due on P-0458)'],
    [-30, 'Help to finish L-0002 (C-0001)'], [30, 'Given back: help to finish L-0002 (C-0001)'], [-75, 'Given back after leaving (K-1)'], [-75, 'added for BP-0099 by mistake'], [75, 'Money of BP-0099'], [75, undefined]].map(([n, r]) => say(n, r).reason),
  ['Undone: P-0456', 'Owed again: L-0001', 'Paid ahead: P-0457', 'Paid ahead: P-0458', 'Help to finish: L-0002', 'Help to finish given back: L-0002', 'Given back after leaving', 'Taken off by an admin', 'Added by an admin', 'Added by an admin']);
});

test('every reason is translated, and the pages ask for one and show it', async () => {
  for (const l of ['zu', 'xh', 'st', 'tn']) {
    const d = (await import(`../../web/member/lang/${l}.js`)).default;
    assert.deepStrictEqual([...PAY_REASONS.map((r) => r[2]), NO_REASON, 'Undone'].filter((s) => !d[s]), [], l);
  }
  assert.ok(isPayReason('other') && !isPayReason('') && !isPayReason('constructor'));
  const src = (f) => readFileSync(new URL('../../web/' + f, import.meta.url), 'utf8');
  assert.match(src('admin/todo.js'), /const got = await askReject\(x\.no\)/);
  assert.match(src('admin/super.js'), /memberWhy: got\.memberWhy/);
  assert.match(src('admin/todoitems.js'), /pair: other\.no, memberWhy: got\.memberWhy/);
  assert.match(src('member/app.js'), /esc\(creditTxt\(c\.reason\)\)/);
  assert.match(src('member/app.js'), /\$\{creditHtml\(c\)\}/, '2.104.0: with the name, where the page knows it');
});

test('a person taken off the family list: the member\'s phone never gets why, or which admin did it (2.55.7)', async () => {
  const m = docs[`${S}/members/BP-0042`];
  docs[`${S}/members/BP-0042`] = { ...m, removed: [{ id: 'p9', name: 'Test Person', addedAt: '2026-12-01', removedAt: '2026-12-02', removedBy: 'Admin A', reason: 'No longer in the family' }] };
  assert.deepStrictEqual((await phone('members/BP-0042')).removed, [{ id: 'p9', name: 'Test Person', addedAt: '2026-12-01', removedAt: '2026-12-02' }]);
});
