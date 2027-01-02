// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.127.0: on a weak signal a save goes through and its answer is lost, so the admin presses again. The same admin's same decision within 10 minutes is
// answered "Already saved" and nothing is done a second time; another admin, another decision, another amount, reason, bank line or reference is refused
// as before. Also: errors say today's page names, and the result of a run in Approvals names each row as its list does. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminRejectPayments } from '../../supabase/functions/api/lib/adminrejectmany.js';
import { adminPayoutPaid, adminPayoutPrepare } from '../../supabase/functions/api/lib/payout.js';
import { newNames } from '../../web/admin/casetext.js';
import { rowTitle, rowCode } from '../../web/admin/aprows.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), bpOf = (n) => `BP-${String(n).padStart(4, '0')}`, read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
let docs;
const as = (n) => (data) => ({ auth: { uid: n, token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const one = as('one'), two = as('two'), TO = { paidTo: 'Sipho Test', account: 'FNB 62 0000 1111' }, pay = (no) => docs[`${S}/payments/${no}`], request = () => docs[`${S}/requests/C-0001`];
/** 20 members; 18 of them paid R750 each for L-0001 (ended), all of it seen in the bank; a family to pay, and two payments waiting for a check. */
function setup() {
  docs = { [S]: { levy: 75, regFee: 65, payout: 15000, adminCount: 2, payoutApprovers: ['one', 'two'].map((n) => ({ email: `${n}@test.local`, name: n })) }, [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 750, person: 'Gogo Testing', requestNo: 'C-0001', openedAt: ago(20), closedAt: ago(10), due: ago(15) },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0020', callId: 'L-0001', status: 'approved', person: 'Gogo Testing', claimant: 'Sipho Test' } };
  for (const n of ['one', 'two']) docs[`${S}/admins/${n}@test.local`] = { name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) } };
  for (let n = 1; n <= 20; n++) {
    docs[`${S}/members/${bpOf(n)}`] = { bp: bpOf(n), name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, family: [], credit: 0, creditLog: [], calls: n <= 18 ? { 'L-0001': 'paid' } : {} };
    if (n <= 18) docs[`${S}/payments/P-${1000 + n}`] = { no: `P-${1000 + n}`, bp: bpOf(n), amount: 750, status: 'confirmed', items: ['L-0001'], applied: { paid: ['L-0001'], credit: 0 }, seenOnStatement: { at: ago(12) }, receivedAt: ago(12), decidedAt: ago(12) };
  }
  for (const [no, bp, amount] of [['P-2001', 'BP-0019', 75], ['P-2002', 'BP-0020', 150]]) docs[`${S}/payments/${no}`] = { no, bp, amount, items: ['ADV1'], method: 'EFT', paidOn: ago(1).toISOString().slice(0, 10), status: 'to-check', receivedAt: ago(1) };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
test.beforeEach(setup);
const copy = () => JSON.stringify(docs), DEALT = /Another admin already dealt with this payment/, CONFIRM = { no: 'P-2001', decision: 'confirmed', sawAmount: 75 };
/** The same call again is a success and changes nothing at all. */
async function same(fn, ask) { const before = copy(), r = await fn(ask); assert.deepStrictEqual([r.ok, r.already], [true, true]); assert.strictEqual(copy(), before, 'not one record changed: no credit, ledger or log line'); return r; }

test('a payment: the same confirm again is "Already saved", with nothing done twice', async () => {
  const first = await adminDecidePayment(one(CONFIRM)); assert.ok(first.ok && !first.already);
  assert.strictEqual(docs[`${S}/members/BP-0019`].credit, 75);
  await same(adminDecidePayment, one(CONFIRM)); await same(adminDecidePayment, one({ no: 'P-2001', decision: 'confirmed' }));
  assert.strictEqual(docs[`${S}/members/BP-0019`].credit, 75);
});

test('a payment: every real clash is refused as before', async () => {
  await adminDecidePayment(one(CONFIRM));
  await assert.rejects(adminDecidePayment(two(CONFIRM)), DEALT, 'another admin');
  await assert.rejects(adminDecidePayment(one({ ...CONFIRM, decision: 'rejected' })), DEALT, 'another decision');
  await assert.rejects(adminDecidePayment(one({ ...CONFIRM, sawAmount: 150 })), DEALT, 'another amount');
  await assert.rejects(adminDecidePayment(one({ ...CONFIRM, lineKey: 'L00000000000000a1' })), /bank line|already dealt/, 'a bank line that is not its own');
  docs[`${S}/statementLines/L00000000000000a1`] = { key: 'L00000000000000a1', payNos: ['P-2001'], d: '2026-12-01', desc: 'MADE UP', amount: 75 };
  await same(adminDecidePayment, one({ ...CONFIRM, lineKey: 'L00000000000000a1' }));
  pay('P-2001').decidedAt = new Date(Date.now() - 11 * 60e3);
  await assert.rejects(adminDecidePayment(one(CONFIRM)), DEALT, 'after 10 minutes');
  Object.assign(pay('P-2001'), { decidedAt: new Date(), status: 'undone' });
  await assert.rejects(adminDecidePayment(one(CONFIRM)), DEALT, 'undone since');
});

test('two presses at the same moment: the second sees the first one in its own save', async () => {
  const run = env.db.runTransaction.bind(env.db); let once = true, before = '';
  env.db.runTransaction = async (fn) => { if (once) { once = false; await adminDecidePayment(one(CONFIRM)); before = copy(); } return run(fn); };
  const r = await adminDecidePayment(one(CONFIRM));
  assert.deepStrictEqual([r.ok, r.already, docs[`${S}/members/BP-0019`].credit], [true, true, 75]);
  const still = JSON.parse(copy()), was = JSON.parse(before); for (const x of [still, was]) delete x[`${S}/stats/roster`]; // the members list is saved again, the same
  assert.deepStrictEqual(still, was);
});

test('a rejection: the same reason again is saved already, one at a time or together; another reason is not', async () => {
  const NO = { no: 'P-2002', decision: 'rejected', memberWhy: 'slip' };
  await adminDecidePayment(one(NO)); await same(adminDecidePayment, one(NO));
  await assert.rejects(adminDecidePayment(one({ ...NO, memberWhy: 'double' })), DEALT, 'the member would read the other one');
  const many = { nos: ['P-2001', 'P-2002'], memberWhy: 'slip' }, r = await adminRejectPayments(one(many));
  assert.deepStrictEqual([r.done, r.results.map((x) => !!x.already)], [2, [false, true]]);
  const logs = () => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === 'Payments rejected together').map(([, d]) => d.details);
  assert.strictEqual(logs().length, 1); assert.match(logs()[0], /^1 of 2 rejected .*: P-2001 · saved before: P-2002$/);
  await adminRejectPayments(one(many)); assert.strictEqual(logs().length, 1, 'no second line when nothing was done');
});

test('a family payment: the same part, amount and reference by the same admin is saved already; any other is refused', async () => {
  await adminPayoutPrepare(one({ no: 'C-0001', amount: 13500, ...TO }));
  const y = request().payout; y.approvals = ['one', 'two'].map((n) => ({ name: `Admin ${n}`, email: `${n}@test.local`, version: y.version, at: new Date() }));
  const PAID = { no: 'C-0001', bankRef: 'FNB ref 77', part: y.part, amount: y.amount };
  const first = await adminPayoutPaid(two(PAID)); assert.ok(first.ok && !first.already);
  const r = await same(adminPayoutPaid, two({ ...PAID, bankRef: 'fnb REF-77' })); assert.deepStrictEqual([r.part, r.final, r.paidSoFar], [1, true, 13500]);
  for (const [other, why] of [[one(PAID), 'another admin'], [two({ ...PAID, bankRef: 'FNB ref 78' }), 'another reference'], [two({ ...PAID, amount: 13000 }), 'another amount'], [two({ ...PAID, part: 2 }), 'another part'], [two({ no: 'C-0001', bankRef: 'FNB ref 77' }), 'a page from before 2.127.0']])
    await assert.rejects(adminPayoutPaid(other), /There is no payout to record/, why);
  request().parts[0].paidAt = new Date(Date.now() - 11 * 60e3);
  await assert.rejects(adminPayoutPaid(two(PAID)), /There is no payout to record/, 'after 10 minutes');
  assert.match(read('web/admin/payouts.js'), /part: x\.payout\.part, amount: x\.payout\.amount/); assert.match(read('web/admin/payouts.js'), /r\.already \? `Already saved/);
});

test('today\'s page names: in the server\'s own words, in errors, and on the button to the next list', () => {
  for (const f of ['adminhandjoin', 'adminreverse', 'admindoubles', 'fixes', 'admincells', 'kin', 'finalearly', 'closestate']) assert.doesNotMatch(read(`supabase/functions/api/lib/${f}.js`).replace(/^\s*(?:\/\/|\*|\/\*).*$/gm, ''), /Needs your approval|To do, Approvals/, f);
  assert.match(read('web/admin/shell.js'), /new Error\(newNames\(e\.message\) \|\|/);
  assert.strictEqual(newNames('That bank line is parked in Bank vs app.'), 'That bank line is parked in Bank and app.');
  assert.match(read('web/admin/adminnav.js'), /\['second', 'Approvals',/);
});

test('after a run in Approvals each row has the name it has in the list, never its own key', () => {
  const src = read('web/admin/approvals.js'), at = src.indexOf('function said('), fn = src.slice(at, src.indexOf('\n}\n', at) + 2), box = {};
  const said = new Function('$', 'esc', 'toast', 'summaryText', 'batchWords', 'rowTitle', 'rowCode', 'newNames', `${fn}\nreturn said;`)(() => box, String, () => {}, () => '', (w, n) => `${n} ${w}`, rowTitle, rowCode, newNames);
  const move = { key: 'rep:move-L1df0a2b3c4d5e6f7-3', group: 'rep', no: 'move-L1df0a2b3c4d5e6f7-3', what: 'Move bank line L1df0a2 from P-2001 to P-2002' }, prop = { key: 'prop:Q-0007', group: 'prop', no: 'Q-0007', what: 'Q-0007 A made-up change' };
  said({ results: [{ key: move.key, ok: false, error: 'It is parked in Bank vs app.' }, { key: prop.key, ok: true }, { key: 'flag:F-0001', ok: false, error: 'No.' }] }, 'accepted', '', new Map([move, prop].map((r) => [r.key, r])));
  assert.ok(box.innerHTML.includes('<b>On the wrong bank line · P-2001</b>: It is parked in Bank and app.'), box.innerHTML);
  assert.doesNotMatch(box.innerHTML, /move-L1df/); assert.match(box.innerHTML, /<p class="muted">Q-0007<\/p>/); assert.match(box.innerHTML, /<b>F-0001<\/b>: No\./);
  assert.match(src, /\.text : '', byKey\);/);
});
