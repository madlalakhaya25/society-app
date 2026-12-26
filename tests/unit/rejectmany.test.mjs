// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1, reject several payments at once (adminrejectmany.js, web/admin/rejectrows.js and rejectmany.js). Each payment goes through the
// single Reject (adminDecidePayment 'rejected'): its own save and log line, the member's reason, holds and money paid ahead exactly as one
// Reject; one it refuses is refused on its own row. At most 25 a call, batches and the true count as in Approvals. Full admins only, never
// Claude. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminRejectPayments, bulkRejectPlan, BULK_MAX } from '../../supabase/functions/api/lib/adminrejectmany.js';
import { timeBudget } from '../../supabase/functions/api/lib/budget.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import { payReasonText } from '../../supabase/functions/api/lib/payreasons.js';
import { sendInBatches } from '../../web/admin/apbatch.js';
import { payTicks, doubleTicks, tickProblem, rejectSummary, BULK_MAX as PAGE_MAX } from '../../web/admin/rejectrows.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const wait = (no, bp, extra = {}) => ({ no, bp, member: 'Made Up', amount: 75, items: ['L-0002'], paidOn: '2026-12-12', status: 'to-check', receivedAt: t('2026-12-12T08:00:00Z'), recordedBy: 'rec@test.local', method: 'EFT', ...extra });
const fakeBudget = (perRow = 100) => () => { let n = 0; const b = timeBudget({ wall: () => n, cpu: () => n }); return { ...b, row() { n += perRow; b.row(); } }; };

let docs;
/**
 * BP-0042 owes nothing: P-0102 waits. BP-0050 was kept owing the closed L-0001 because P-0201 was to pay it (arrears undone): rejecting
 * P-0201 puts support on hold, as one Reject does. BP-0060's P-0301 is being checked by Admin c right now: Reject refuses it. BP-0070's
 * P-0401 waits and is the same money as its confirmed P-0400 (a pair in Possible doubles), with its bank line.
 */
function world(extra = 0) {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/c@test.local`]: adm('c'), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, openedAt: t('2026-11-20'), closedAt: t('2026-11-27') },
    [`${S}/calls/L-0002`]: { id: 'L-0002', open: true, amount: 75, openedAt: t('2026-12-10') },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Made', surname: 'Up', status: 'active', regFee: { status: 'paid' }, credit: 0, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/members/BP-0050`]: { bp: 'BP-0050', name: 'Also', surname: 'Invented', status: 'active', regFee: { status: 'paid' }, credit: 0, creditLog: [], calls: { 'L-0002': 'credit' },
      arrears: { 'L-0001': { amount: 75, openedAt: t('2026-11-20'), due: t('2026-11-25'), closedAt: t('2026-11-27'), undone: 'P-0201' } } },
    [`${S}/members/BP-0060`]: { bp: 'BP-0060', name: 'Third', surname: 'Pretend', status: 'active', regFee: { status: 'paid' }, credit: 0, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/members/BP-0070`]: { bp: 'BP-0070', name: 'Four', surname: 'Madeup', status: 'active', regFee: { status: 'paid' }, credit: 0, creditLog: [], calls: { 'L-0001': 'paid', 'L-0002': 'paid' } },
    [`${S}/payments/P-0102`]: wait('P-0102', 'BP-0042'),
    [`${S}/payments/P-0201`]: wait('P-0201', 'BP-0050', { items: ['L-0001'] }),
    [`${S}/payments/P-0301`]: wait('P-0301', 'BP-0060', { checking: { by: 'Admin c', email: 'c@test.local', at: new Date(), seen: new Date() } }),
    [`${S}/payments/P-0400`]: { ...wait('P-0400', 'BP-0070'), status: 'confirmed', decidedBy: 'Admin b', applied: { paid: ['L-0002'], credit: 0 } },
    [`${S}/payments/P-0401`]: wait('P-0401', 'BP-0070'),
    [`${S}/deposits/D-0001`]: { id: 'D-0001', status: 'assigned', payNo: 'P-0401', amount: 75, date: '2026-12-12' },
  };
  for (let i = 0; i < extra; i++) {
    const no = `P-${String(1000 + i)}`, bp = `BP-${String(1000 + i)}`;
    docs[`${S}/members/${bp}`] = { bp, name: 'Many', surname: 'Invented', status: 'active', regFee: { status: 'paid' }, credit: 0, creditLog: [], calls: { 'L-0001': 'paid', 'L-0002': 'paid' } };
    docs[`${S}/payments/${no}`] = wait(no, bp);
  }
  env.db = memDb(docs);
  return docs;
}
const pay = (no) => docs[`${S}/payments/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
/** A record with its times taken out, to compare two runs. */
const plain = (x) => JSON.parse(JSON.stringify(x, (k, v) => (v instanceof Date || /At$|^at$|^since$|^seen$/.test(k) ? 'T' : v)));
test.afterEach(() => { env.timeBudget = undefined; });

test('3 rows, 2 rejected and 1 refused on its own row with why; the member reads the reason; a log line each and one for the batch', async () => {
  world();
  const r = await adminRejectPayments(as('a', { nos: ['P-0102', 'P-0301', 'P-0201'], memberWhy: 'double', note: 'Seen on the statement once' }));
  assert.deepStrictEqual(r.results.map((x) => [x.key, x.ok]), [['P-0102', true], ['P-0301', false], ['P-0201', true]]);
  assert.match(r.results[1].error, /Admin c is checking this payment now/);
  assert.deepStrictEqual([pay('P-0102').status, pay('P-0201').status, pay('P-0301').status], ['rejected', 'rejected', 'to-check']);
  assert.deepStrictEqual([pay('P-0102').memberWhy, pay('P-0102').decidedByEmail], ['double', 'a@test.local']);
  // The member's phone: the same reason, the same sentence as the single Reject.
  const phone = (await read({ role: 'member', sid: SID, bp: 'BP-0042' }, { path: `${S}/payments/P-0102` })).data;
  assert.deepStrictEqual([phone.status, phone.memberWhy], ['rejected', 'double']);
  assert.strictEqual(payReasonText('double'), 'This money was already counted in another payment.');
  assert.ok(!/Seen on the statement/.test(JSON.stringify(phone)), 'the admins\' note never reaches the phone');
  assert.deepStrictEqual(logs('Payment rejected').map((l) => l.details).sort(), ['P-0102 BP-0042 R75: Seen on the statement once', 'P-0201 BP-0050 R75: Seen on the statement once']);
  assert.deepStrictEqual(logs('Payments rejected together').map((l) => l.details), ['2 of 3 rejected (the member reads: Counted twice): P-0102, P-0201 · not rejected: P-0301']);
  assert.ok(!/Admin c|Made|Invented/.test(logs('Payments rejected together')[0].details), 'numbers only');
});

test('holds and money paid ahead: exactly what the single Reject does, payment by payment', async () => {
  const run = async (bulk) => {
    world();
    if (bulk) await adminRejectPayments(as('a', { nos: ['P-0201', 'P-0102'], memberWhy: 'bank' }));
    else for (const no of ['P-0201', 'P-0102']) await adminDecidePayment(as('a', { no, decision: 'rejected', memberWhy: 'bank' }));
    return plain({ m50: docs[`${S}/members/BP-0050`], m42: docs[`${S}/members/BP-0042`], p201: pay('P-0201'), p102: pay('P-0102'), held: logs('Support on hold').map((l) => l.details) });
  };
  const one = await run(false), many = await run(true);
  assert.deepStrictEqual(many, one);
  assert.ok(one.m50.onHold && one.m50.onHold.callId === 'L-0001', 'BP-0050 is on hold for L-0001 again, as with one Reject');
  assert.deepStrictEqual(one.held, ['BP-0050: L-0001 is owed again and not paid (P-0201 not accepted)']);
});

test('Possible doubles: the waiting copy, rejected as "Same money as" its pair, which marks its bank line as on the single Reject there', async () => {
  world();
  const r = await adminRejectPayments(as('a', { nos: ['P-0401'], pairs: { 'P-0401': 'P-0400' }, memberWhy: 'double' }));
  assert.ok(r.results[0].ok);
  assert.deepStrictEqual([pay('P-0401').status, pay('P-0400').status, docs[`${S}/deposits/D-0001`].sameAs], ['rejected', 'confirmed', 'P-0400']);
  assert.match(logs('Payment rejected')[0].details, /^P-0401 BP-0070 R75: Same money as P-0400$/);
  // The page's ticks: only the waiting side of a pair whose other side is confirmed, once.
  const side = (no, status) => ({ no, status, bp: 'BP-0070', amount: 75, paidOn: '2026-12-12' });
  const ticks = doubleTicks([{ a: side('P-0400', 'confirmed'), b: side('P-0401', 'to-check') }, { a: side('P-0500', 'to-check'), b: side('P-0501', 'to-check') },
    { a: side('P-0600', 'to-check'), b: side('P-0601', 'confirmed') }, { a: side('P-0600', 'to-check'), b: side('P-0602', 'confirmed') }]);
  assert.deepStrictEqual(ticks.map((x) => [x.no, x.pair]), [['P-0401', 'P-0400']], 'both waiting, or one payment in two pairs: one by one');
});

test('refused before anything is done: Claude, a limited admin, more than 25, no reason from the list, a number in the note, a bad pair', async () => {
  world();
  const nos = ['P-0102'];
  await assert.rejects(adminRejectPayments(robot({ nos, memberWhy: 'double' })), /Claude \(the robot\)/);
  await assert.rejects(adminRejectPayments(as('look', { nos, memberWhy: 'double' })), /Only full admins/);
  await assert.rejects(adminRejectPayments(as('a', { nos: Array.from({ length: 26 }, (_, i) => `P-${2000 + i}`), memberWhy: 'double' })), /At most 25 at a time/);
  await assert.rejects(adminRejectPayments(as('a', { nos, memberWhy: 'because' })), /reason the member reads from the list/);
  await assert.rejects(adminRejectPayments(as('a', { nos, memberWhy: 'double', note: 'Phone 0825550123' })), /cellphone, ID or account number/);
  await assert.rejects(adminRejectPayments(as('a', { nos, memberWhy: 'double', pairs: { 'P-0102': 'P-0102' } })), /not a payment number/);
  await assert.rejects(adminRejectPayments(as('a', { nos: [], memberWhy: 'double' })), /Tick at least one/);
  assert.strictEqual(pay('P-0102').status, 'to-check');
  assert.strictEqual(logs('Payment rejected').length + logs('Payments rejected together').length, 0);
  assert.strictEqual(BULK_MAX, PAGE_MAX);
  assert.deepStrictEqual(bulkRejectPlan({ nos: ['P-0102', 'P-0102'], memberWhy: 'slip' }).rows, [{ no: 'P-0102', note: '' }], 'a number sent twice is done once');
});

test('batches: the server stops for time and answers the rest; the page sends them next, so one tap rejects all 30', async () => {
  world(30);
  env.timeBudget = fakeBudget(100);
  const first = await adminRejectPayments(as('a', { nos: Array.from({ length: 25 }, (_, i) => `P-${1000 + i}`), memberWhy: 'slip' }));
  assert.ok(first.stoppedForTime && first.remaining.length > 0 && first.done + first.remaining.length === 25, JSON.stringify([first.done, first.remaining.length]));
  world(30);
  const keys = Array.from({ length: 30 }, (_, i) => `P-${1000 + i}`), calls = [];
  const out = await sendInBatches('reject', keys.map((key) => ({ key })), { step: 25 }, async (batch) => { calls.push(batch.length); return adminRejectPayments(as('a', { nos: batch, memberWhy: 'slip' })); });
  assert.ok(calls.length >= 2 && calls[0] === 25, JSON.stringify(calls));
  assert.strictEqual(out.stopped, null);
  assert.deepStrictEqual(rejectSummary(out, []).text, '30 of 30 rejected.');
  assert.ok(keys.every((k) => pay(k).status === 'rejected'));
});

test('after a call that failed, To do is read again and the count is the true one, never "0 rejected" when some were', async () => {
  world(30);
  const keys = Array.from({ length: 30 }, (_, i) => `P-${1000 + i}`);
  let n = 0;
  const out = await sendInBatches('reject', keys.map((key) => ({ key })), { step: 25 }, async (batch) => {
    n += 1;
    if (n === 1) { await adminRejectPayments(as('a', { nos: batch.slice(0, 20), memberWhy: 'slip' })); const e = new Error('We could not reach the system.'); e.status = 546; throw e; }
    return adminRejectPayments(as('a', { nos: batch, memberWhy: 'slip' }));
  });
  assert.ok(out.stopped && out.stopped.keys.length === 25);
  const waitingNow = keys.filter((k) => pay(k).status === 'to-check');
  const s = rejectSummary(out, waitingNow);
  assert.strictEqual(s.good, 20);
  assert.match(s.text, /^20 of 30 rejected before it stopped \(We could not reach the system\.\); 10 still wait\./);
  assert.match(rejectSummary(out, null).text, /and maybe more/);
});

test('the page: ticks only where the card has Reject, at most 25 a tap, a reason before sending; the fold is drawn and sent from its own files', () => {
  const list = [{ no: 'P-0102', status: 'to-check', bp: 'BP-0042', amount: 75 }, { no: 'P-0301', status: 'to-check', checking: { by: 'Admin c' } }, { no: 'P-0400', status: 'confirmed' }];
  assert.deepStrictEqual(payTicks(list, { checking: (x) => !!x.checking }).map((x) => x.no), ['P-0102']);
  assert.match(tickProblem([], 'double'), /Tick at least one/);
  assert.match(tickProblem(Array.from({ length: 26 }, (_, i) => `P-${i}`), 'double'), /At most 25 at a time\. Untick 1/);
  assert.match(tickProblem(['P-0102'], ''), /Choose the reason/);
  assert.match(tickProblem(['P-0102'], 'double', 'acc 123456789'), /cellphone, ID or account number/);
  assert.strictEqual(tickProblem(['P-0102'], 'double', 'Seen twice'), '');
  const page = src('web/admin/rejectmany.js');
  assert.match(page, /run\('adminRejectPayments'/);
  assert.match(page, /sendInBatches\('reject'/);
  assert.match(page, /if \(!full\(\) \|\| rows\.length < 2\) return ''/);
  assert.match(src('web/admin/todo.js'), /rejectBar\('pay'\)/);
  assert.match(src('web/admin/todo.js'), /rejectBar\('dbl'\)/);
  for (const f of ['rejectmany.js', 'rejectrows.js']) assert.match(src('web/admin/sw.js'), new RegExp(`'${f.replace('.', '\\.')}'`));
});

// 2.91.1, the review of #356: a pair that may be two real payments never gets a tick in Possible doubles; it stays one by one.
const dside = (no, status, bp = 'BP-0070') => ({ no, status, bp, amount: 75, paidOn: '2026-12-12' });
const pairOf = (extra = {}, bpB = 'BP-0070') => ({ a: dside('P-0400', 'confirmed'), b: dside('P-0401', 'to-check', bpB), ...extra });

test('Possible doubles: no tick when each payment has its own bank line (twoLines)', () => {
  assert.deepStrictEqual(doubleTicks([pairOf()]).map((x) => x.no), ['P-0401'], 'the plain pair still gets one');
  assert.deepStrictEqual(doubleTicks([pairOf({ twoLines: 'P-0400 and P-0401 each have their own bank line.' })]), []);
});

test('Possible doubles: no tick when Claude\'s note says both are real', () => {
  assert.deepStrictEqual(doubleTicks([pairOf({ robotNote: { text: 'Two slips, two days', verdict: 'both-real', at: 1 } })]), []);
  assert.deepStrictEqual(doubleTicks([pairOf({ robotNote: { text: 'Same slip', verdict: 'double', at: 1 } })]).map((x) => x.no), ['P-0401'], 'another verdict does not stop it');
});

test('Possible doubles: no tick when the two payments are different members\'', () => {
  assert.deepStrictEqual(doubleTicks([pairOf({}, 'BP-0071')]), []);
});
