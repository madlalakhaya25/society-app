// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.0: payments to check fold out with the member's payment history, warnings worked out on the server, and "Robot, read this"
// (a queue for the robot's next run, never an AI call from the app). The rules (payhistory.js), the two calls (adminhistory.js) and
// the robot's list (adminrobot.js), with the small in-memory store (memdb.mjs). All names, numbers and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as ph from '../../supabase/functions/api/lib/payhistory.js';
import { adminPayHistory, adminRobotAsk } from '../../supabase/functions/api/lib/adminhistory.js';
import { adminRobotQueue, adminRobotSuggest } from '../../supabase/functions/api/lib/adminrobot.js';
import { ROBOT_ACTIONS } from '../../supabase/functions/api/lib/robot.js';
import { historyHtml, robotAskHtml, histPointer, paidWords, owesLine } from '../../web/admin/payhist.js';
import { memDb } from './memdb.mjs';

const SID = 'demo', S = `societies/${SID}`;
const A = 'a@test.local', B = 'b@test.local', L = 'l@test.local';
const t = (s) => new Date(s);
const pay = (no, more) => ({ no, bp: 'BP-0042', amount: 150, paidOn: '2026-12-10', status: 'to-check', receivedAt: t('2026-12-10T08:00:00Z'), ...more });

/* ---------- the warning rules (pure) ---------- */

test('the same amount within 7 days of the paid date warns, in any status apart from rejected', () => {
  const p = pay('P-0762');
  const pays = [p,
    pay('P-0760', { status: 'confirmed', paidOn: '2026-12-07' }), // 3 days before
    pay('P-0761', { status: 'undone', paidOn: '2026-12-17' }), // 7 days after: still near
    pay('P-0759', { status: 'rejected', paidOn: '2026-12-09' }), // rejected: never counts
    pay('P-0758', { status: 'confirmed', paidOn: '2026-12-02' }), // 8 days before: not near
    pay('P-0757', { status: 'confirmed', paidOn: '2026-12-10', amount: 75 }), // another amount
    pay('P-0756', { status: 'confirmed', paidOn: '2026-12-10', restored: { pair: 'P-0001' } })]; // the same day, restored
  const w = ph.payWarnings(p, { pays });
  assert.deepStrictEqual(w.map((x) => [x.kind, x.no]), [['amount', 'P-0760'], ['amount', 'P-0761'], ['amount', 'P-0756']]);
  assert.strictEqual(w[0].text, 'R150 confirmed, paid 3 days before (P-0760)');
  assert.strictEqual(w[1].text, 'R150 undone, paid 7 days after (P-0761)');
  assert.strictEqual(w[2].text, 'R150 restored, paid the same day (P-0756)');
  assert.deepStrictEqual(ph.payWarnings(pay('P-0762', { amount: 75.5 }), { pays: [pay('P-0001', { amount: 75.5, status: 'confirmed', paidOn: '2026-12-11' })] }).map((x) => x.text), ['R75.50 confirmed, paid 1 day after (P-0001)']);
});

test('the same slip (file or fileHash) on another payment warns, also for another member; rejected is ignored', () => {
  const p = pay('P-0762', { file: 'societies/demo/payments/P-0762/slip.jpg', fileHash: 'h1' });
  const sameFile = [pay('P-0300', { bp: 'BP-0099', fileHash: 'h1', status: 'confirmed', paidOn: '2026-11-01', amount: 75 }),
    pay('P-0301', { fileHash: 'h1', status: 'rejected' }), pay('P-0302', { fileHash: 'other', status: 'confirmed' }), p];
  const w = ph.payWarnings(p, { sameFile });
  assert.deepStrictEqual(w.map((x) => [x.kind, x.no]), [['slip', 'P-0300']]);
  assert.strictEqual(w[0].text, 'The same slip is on P-0300 (BP-0099), confirmed');
  // The same file path without a hash (one slip sent for two payments) counts too; listed once.
  const q = pay('P-0763', { file: 'f.jpg' });
  assert.strictEqual(ph.payWarnings(q, { sameFile: [pay('P-0301', { file: 'f.jpg' }), pay('P-0301', { file: 'f.jpg' })] }).length, 1);
});

test('credit of the same amount added by hand within 7 days warns; credit from a payment or the app does not', () => {
  const p = pay('P-0762');
  const credits = [
    { amount: 150, reason: 'Advance payment', by: 'Admin B', at: t('2026-12-12T09:00:00Z') }, // by hand, 2 days after
    { amount: 150, reason: 'Paid R150 in advance (more than due on P-0700)', ref: 'P-0700', by: 'Admin B', at: t('2026-12-10T09:00:00Z') },
    { amount: 150, reason: 'Paid 2 contributions in advance (P-0701)', by: 'Admin B', at: t('2026-12-10T09:00:00Z') },
    { amount: 150, reason: 'Paid R150 in advance (restored P-0702)', ref: 'P-0702', by: 'Admin B', at: t('2026-12-10T09:00:00Z') },
    { amount: -150, reason: 'Used for L-0010', by: 'The app', at: t('2026-12-10T09:00:00Z') },
    { amount: 150, reason: 'Advance payment', by: 'Admin B', at: t('2026-11-30T09:00:00Z') }, // 10 days before
    { amount: 75, reason: 'Advance payment', by: 'Admin B', at: t('2026-12-10T09:00:00Z') }, // another amount
  ];
  const w = ph.payWarnings(p, { credits });
  assert.deepStrictEqual(w.map((x) => [x.kind, x.text]), [['credit', 'R150 credit added by hand 2 days after ("Advance payment")']]);
  assert.ok(ph.byHand(credits[0]) && !ph.byHand(credits[1]) && !ph.byHand(credits[2]) && !ph.byHand(credits[3]) && !ph.byHand(credits[4]));
});

test('a bank line of this payment that is also tied to another payment warns; a rejected other payment is ignored', () => {
  const p = pay('P-0762');
  const deposits = [{ id: 'line1', date: '2026-12-10', amount: 150, status: 'assigned', payNo: 'P-0762', alsoPays: ['P-0761'] },
    { id: 'line2', date: '2026-12-10', amount: 150, status: 'open' }];
  const lines = [{ key: 'L1', d: '2026-12-10', amount: 150, payNos: ['P-0762', 'P-0759'] }, { key: 'L2', d: '2026-12-10', amount: 75, payNos: ['P-0001'] }];
  const tied = ph.tiedLines(p, { deposits, lines });
  assert.deepStrictEqual(tied.map((l) => l.nos), [['P-0762', 'P-0761'], ['P-0762', 'P-0759']]);
  const statusOf = (n) => ({ 'P-0761': 'confirmed', 'P-0759': 'rejected' })[n] || '';
  const w = ph.payWarnings(p, { lines: tied, statusOf });
  assert.deepStrictEqual(w.map((x) => [x.kind, x.no, x.text]), [['line', 'P-0761', 'Its bank line of 2026-12-10 (R150) is also tied to P-0761']]);
  // A line tied only to this payment, and a payment whose line is not known, say nothing.
  assert.deepStrictEqual(ph.payWarnings(pay('P-0001'), { lines: ph.tiedLines(pay('P-0001'), { lines }) }), []);
  assert.deepStrictEqual(ph.payWarnings(pay('P-0999'), { lines: ph.tiedLines(pay('P-0999'), { deposits, lines }) }), []);
});

test('the history: newest first, the last 10 with how many more, statuses in words, this one marked, no private fields', () => {
  const p = pay('P-0762');
  const pays = Array.from({ length: 12 }, (_, k) => pay(`P-07${String(k + 10)}`, { status: k % 2 ? 'confirmed' : 'undone', paidOn: `2026-11-${String(k + 10).padStart(2, '0')}`, applied: { paid: ['L-0010'], credit: 75 }, member: 'Made Up', from: '0820000000', file: 'x.jpg', robotRead: { amount: 1 } }))
    .concat([{ ...p, items: ['L-0011', 'REG'], member: 'Made Up' }]);
  const h = ph.historyOf(p, { member: { credit: 75, name: 'Made', cell: '0820000000' }, pays, credits: [{ amount: 75, reason: 'Paid R75 in advance (P-0711)', at: t('2026-11-11T09:00:00Z') }], owes: [{ no: 'L-0011', amount: 75, label: 'for the late Pretend' }, { no: 'REG', amount: 65 }] });
  assert.strictEqual(h.payments.length, ph.HISTORY_SHOWN);
  assert.strictEqual(h.morePayments, 3);
  assert.deepStrictEqual(h.payments[0], { no: 'P-0762', paidOn: '2026-12-10', receivedAt: '2026-12-10T08:00:00.000Z', amount: 150, status: 'waiting', paid: ['L-0011', 'REG'], credit: 0, here: true });
  assert.deepStrictEqual(h.payments.slice(1, 3).map((x) => [x.no, x.status, x.paid, x.credit]), [['P-0721', 'confirmed', ['L-0010'], 75], ['P-0720', 'undone', [], 0]]);
  assert.deepStrictEqual([h.credit, h.owesTotal, h.owes], [75, 140, [{ no: 'L-0011', amount: 75 }, { no: 'REG', amount: 65 }]]);
  const text = JSON.stringify(h);
  for (const no of ['Made', '0820000000', 'x.jpg', 'robotRead', 'Pretend']) assert.ok(!text.includes(no), `${no} is not sent`);
  assert.strictEqual(ph.historyOf(p, { pays }, true).payments.length, 13, 'Show all: every row');
  assert.strictEqual(ph.statusWord({ status: 'confirmed', restored: {} }), 'restored');
});

/* ---------- "Robot, read this": the queue flag (pure) ---------- */

test('the robot ask: only a waiting payment with a slip not read yet, once; asked ones first; a read clears it', () => {
  const p = pay('P-0762', { file: 'slip.jpg' });
  assert.strictEqual(ph.robotAskBlock(p), '');
  assert.match(ph.robotAskBlock({ ...p, status: 'confirmed' }), /no longer waiting/);
  assert.match(ph.robotAskBlock({ ...p, file: '' }), /no slip/);
  assert.match(ph.robotAskBlock({ ...p, robotRead: { amount: 150 } }), /already read/);
  assert.match(ph.robotAskBlock({ ...p, robotAsk: { by: 'Admin B', at: t('2026-12-10T09:00:00Z') } }), /Admin B already asked Claude to read P-0762/);
  const list = [pay('P-0001', { receivedAt: t('2026-12-01') }), pay('P-0002', { receivedAt: t('2026-12-09'), robotAsk: { at: t('2026-12-10T09:05:00Z') } }),
    pay('P-0003', { receivedAt: t('2026-12-08'), robotAsk: { at: t('2026-12-10T09:00:00Z') } }), pay('P-0004', { receivedAt: t('2026-11-30') })];
  assert.deepStrictEqual(ph.robotQueueOrder(list).map((x) => x.no), ['P-0003', 'P-0002', 'P-0004', 'P-0001']);
  const read = { amount: 150, confidence: 'high' };
  assert.deepStrictEqual(ph.afterRead({ robotAsk: { by: 'Admin B', byEmail: B, at: 'x' } }, read), { robotRead: { ...read, asked: { by: 'Admin B', at: 'x' } }, robotAsk: null });
  assert.deepStrictEqual(ph.afterRead({}, read), { robotRead: read }, 'a payment nobody asked for: only the read');
});

/* ---------- the calls, with the in-memory store ---------- */

function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${A}`]: { email: A, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${L}`]: { email: L, name: 'Limited L', role: 'limited', popia: { version: '2' } },
    [`${S}/calls/L-0010`]: { id: 'L-0010', amount: 75, open: true, openedAt: t('2026-12-08T08:00:00Z'), due: t('2026-12-13T08:00:00Z'), person: 'Pretend Person' },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Made', surname: 'Up', cell: '0821111111', status: 'active', joinedAt: t('2026-11-01'), regFee: { status: 'paid' }, calls: {}, credit: 150,
      creditLog: [{ amount: 150, reason: 'Advance payment', by: 'Admin B', at: t('2026-12-09T09:00:00Z') }] },
    [`${S}/payments/P-0762`]: pay('P-0762', { file: `${S}/payments/P-0762/slip.jpg`, fileHash: 'h1', items: ['L-0010'], member: 'Made Up', from: '0821111111' }),
    [`${S}/payments/P-0760`]: pay('P-0760', { status: 'confirmed', paidOn: '2026-12-07', applied: { paid: [], credit: 150 } }),
    [`${S}/payments/P-0300`]: pay('P-0300', { bp: 'BP-0099', fileHash: 'h1', status: 'to-check', file: `${S}/payments/P-0300/slip.jpg`, receivedAt: t('2026-12-01T08:00:00Z') }),
    [`${S}/deposits/line1`]: { id: 'line1', date: '2026-12-10', amount: 300, status: 'assigned', payNo: 'P-0762', alsoPays: ['P-0300'] },
  };
}
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: 'robot:claude' } }, data: { sid: SID, ...data } });
test.beforeEach(() => { env.secret = async () => 'unit-test-pepper'; env.files = { signedUrl: async (p) => `https://files.test/${p}` }; docs = world(); env.db = memDb(docs); });

test('adminPayHistory: full admins only (not limited admins, not Claude); the warnings and history of one payment', async () => {
  await assert.rejects(adminPayHistory(as(L, { no: 'P-0762' })), { code: 'permission-denied' });
  await assert.rejects(adminPayHistory(robot({ no: 'P-0762' })), { code: 'permission-denied' });
  assert.ok(!ROBOT_ACTIONS.has('adminPayHistory') && !ROBOT_ACTIONS.has('adminRobotAsk'), 'not in the robot\'s list either');
  const h = await adminPayHistory(as(B, { no: 'P-0762' }));
  assert.deepStrictEqual(h.warnings.map((w) => w.kind).sort(), ['amount', 'credit', 'line', 'slip']);
  assert.deepStrictEqual(h.payments.map((p) => [p.no, p.status]), [['P-0762', 'waiting'], ['P-0760', 'confirmed']], 'only this member\'s payments');
  assert.deepStrictEqual([h.credit, h.owesTotal, h.credits.length], [150, 75, 1]);
  for (const s of ['Made Up', '0821111111', 'slip.jpg', 'Pretend']) assert.ok(!JSON.stringify(h).includes(s), `${s} is not sent`);
  await assert.rejects(adminPayHistory(as(B, { no: 'P-9999' })), /Payment not found/);
});

test('adminPayHistory with nos: only how many warnings each has, for the closed fold-outs', async () => {
  const r = await adminPayHistory(as(B, { nos: ['P-0762', 'P-0300', 'nonsense'] }));
  assert.deepStrictEqual(r, { counts: { 'P-0762': 4, 'P-0300': 2 } }); // P-0300: the same slip and the same bank line
  await assert.rejects(adminPayHistory(as(L, { nos: ['P-0762'] })), { code: 'permission-denied' });
});

test('Robot, read this: set once by a full admin, first in the robot\'s list, cleared once Claude read it', async () => {
  await assert.rejects(adminRobotAsk(as(L, { no: 'P-0762' })), { code: 'permission-denied' });
  await assert.rejects(adminRobotAsk(robot({ no: 'P-0762' })), { code: 'permission-denied' });
  const r = await adminRobotAsk(as(B, { no: 'P-0762' }));
  assert.deepStrictEqual([r.robotAsk.by, docs[`${S}/payments/P-0762`].robotAsk.byEmail], ['Admin B', B]);
  await assert.rejects(adminRobotAsk(as(A, { no: 'P-0762' })), /Admin B already asked Claude to read P-0762/, 'one press per payment');
  const before = { ...docs[`${S}/payments/P-0762`] };
  // Nothing else on the payment changed.
  assert.deepStrictEqual(Object.keys(before).sort(), Object.keys(pay('P-0762', { file: 1, fileHash: 1, items: 1, member: 1, from: 1, robotAsk: 1 })).sort());
  // The robot's list: the asked one first (P-0300 reached the app earlier, so it would have been first), marked asked.
  const q = await adminRobotQueue(robot({}));
  assert.deepStrictEqual(q.payments.map((p) => p.no), ['P-0762', 'P-0300']);
  assert.deepStrictEqual([q.payments[0].asked.by, !!q.payments[1].asked], ['Admin B', false]);
  // Claude reads it: the ask is cleared and kept on the read; it is not in the list again, and cannot be asked again.
  await adminRobotSuggest(robot({ kind: 'payment', no: 'P-0762', fields: { amount: 150, date: '2026-12-10', reference: 'BP-0042' }, confidence: 'high' }));
  const p = docs[`${S}/payments/P-0762`];
  assert.strictEqual(p.robotAsk, null);
  assert.deepStrictEqual([p.robotRead.amount, p.robotRead.asked.by], [150, 'Admin B']);
  assert.deepStrictEqual((await adminRobotQueue(robot({}))).payments.map((x) => x.no), ['P-0300']);
  await assert.rejects(adminRobotAsk(as(B, { no: 'P-0762' })), /Claude already read P-0762/);
  assert.match(await adminRobotAsk(as(B, { no: 'P-0300' })).then(() => 'ok'), /ok/);
});

test('members never read the robot ask (reads.js), and the app never calls an AI service or holds a key for one', () => {
  const reads = readFileSync(new URL('../../supabase/functions/api/lib/reads.js', import.meta.url), 'utf8');
  // 2.55.6: members read only the fields their page uses (tests/unit/payreasons.test.mjs reads one with all of these on it).
  const list = (reads.match(/const MEMBER_PAY_FIELDS = \[(.*?)\]/s) || [])[1] || '';
  assert.match(list, /'status'/); assert.doesNotMatch(list, /robot|payerCheck|checks|doubles|held|Reason|decidedBy/);
  for (const f of ['supabase/functions/api/lib/adminhistory.js', 'supabase/functions/api/lib/payhistory.js', 'web/admin/payhist.js', 'web/admin/todoitems.js']) {
    const src = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    assert.ok(!/anthropic|api\.openai|x-api-key|claude-[0-9]/i.test(src), `${f}: no AI service`);
  }
});

/* ---------- the admin page's pieces (payhist.js) ---------- */

test('the pointer to its warnings, the history and the robot line', () => {
  const x = { no: 'P-0762', bp: 'BP-0042', amount: 150, paidOn: '2026-12-10', member: 'Made Up', file: 'slip.jpg' };
  assert.strictEqual(histPointer(0, 1), '');
  assert.match(histPointer(2, 1), /data-histgo="1" aria-label="2 warnings: see Payment History"><svg class="i iw" aria-hidden="true"><use href="#ic-warn"\/><\/svg>2 warnings</);
  const h = { warnings: [{ kind: 'amount', text: 'R150 confirmed, paid 3 days before (P-0760)' }], payments: [{ no: 'P-0760', paidOn: '2026-12-07', amount: 150, status: 'confirmed', paid: ['L-0010', 'REG'], credit: 75 }],
    morePayments: 4, credit: 75, credits: [{ amount: -75, reason: 'Used for L-0010', at: '2026-12-08T08:00:00Z' }], moreCredits: 0, owes: [], owesTotal: 0 };
  const html = historyHtml(h, 3);
  for (const bit of ['R150 confirmed, paid 3 days before (P-0760)', 'Advice only', '<dt>Owes Now</dt><dd>Nothing</dd>', '<dt>Paid Ahead</dt><dd>R75</dd>', '<b class="ok">Confirmed</b>', 'L-0010, Joining fee, R75 credit', 'data-histall="3"', 'Show All (4 More Payments)', '−R75']) assert.ok(html.includes(bit), bit);
  assert.match(historyHtml({ ...h, warnings: [] }, 3), /No warnings/);
  // 2.126.0: on a laptop the history stands beside the warning box, so its warnings are not said a second time; that there are none still is.
  assert.doesNotMatch(historyHtml(h, 3, { warn: false }), /R150 confirmed, paid 3 days before|No warnings/);
  assert.match(historyHtml(h, 3, { warn: false }), /Show All \(4 More Payments\)/);
  assert.match(historyHtml({ ...h, warnings: [] }, 3, { warn: false }), /No warnings/);
  assert.strictEqual(owesLine({ ...h, owes: [{ no: 'L-0010', amount: 75 }], owesTotal: 75 }), 'Owes R75 now, paid ahead R75');
  assert.strictEqual(owesLine(h), 'Owes nothing now, paid ahead R75'); assert.match(owesLine(null), /What they owe/);
  assert.strictEqual(paidWords({ paid: ['ADV2'], credit: 0 }), '2 contributions paid in advance');
  assert.match(robotAskHtml(x, 0, true), /data-robotask="0"[^>]*>Robot, Read This</);
  assert.strictEqual(robotAskHtml(x, 0, false), '', 'only a full admin presses it');
  assert.match(robotAskHtml({ ...x, robotAsk: { by: 'Admin B', at: '2026-12-10T09:00:00Z' } }, 0, true), /Waiting for the robot \(asked by Admin B, at /);
  assert.strictEqual(robotAskHtml({ ...x, robotRead: { amount: 150 } }, 0, true), '', 'read already: the reading shows instead');
  assert.strictEqual(robotAskHtml({ ...x, file: '' }, 0, true), '', 'no slip, nothing to read');
});
