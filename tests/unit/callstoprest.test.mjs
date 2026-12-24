// 2.76.0: stopping a wrongly approved request (callstop.js) and the rest of the app: only members it is about are written, and running it
// again writes nothing (2.65.0); To do says the same (2.63.1); a buddy is not asked for a stopped contribution
// (2.74.0); a member who left gets back all of their money (refunds.js refundSplit); Home's reference card says the same (2.70.0).
// Invented members and money only.
import test from 'node:test';
import assert from 'node:assert';
import { countDb } from './countdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as cs from '../../supabase/functions/api/lib/callstop.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as roster from '../../supabase/functions/api/lib/roster.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { memberBuddy, buddyInfo, buddyPay } from '../../supabase/functions/api/lib/buddy.js';
import { adminRefundPrepare, adminRefundPaid, refundSplit } from '../../supabase/functions/api/lib/refunds.js';
import { memberRefTip } from '../../supabase/functions/api/lib/adminreftip.js';
import { adminTodoExtras } from '../../supabase/functions/api/lib/todoextras.js';

const SID = 'demo', S = `societies/${SID}`, DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const today = new Date(NOW + 2 * 36e5).toISOString().slice(0, 10), A = 'a@test.local', B = 'b@test.local';
let docs, store;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const me = (n) => ({ auth: { uid: 'm', token: { role: 'member', sid: SID, bp: `BP-00${n}` } }, data: {} });
const anyone = (data) => ({ auth: null, data: { sid: SID, ...data } });
const M = (n) => docs[`${S}/members/BP-00${n}`], P = (no) => docs[`${S}/payments/${no}`];
async function pay(n, bp, amount, more = {}) {
  docs[`${S}/payments/P-00${n}`] = { no: `P-00${n}`, bp: `BP-00${bp}`, amount, items: ['L-0009'], paidOn: day(2), method: 'EFT', status: 'to-check', receivedAt: ago(2), file: 'x', ...more };
  await adminDecidePayment(as(B, { no: `P-00${n}`, decision: 'confirmed' }));
}
const stopIt = async () => { const q = await cs.adminStopCall(as(A, { no: 'C-0005', op: 'ask', reason: 'Approved by mistake' })); store.reset(); return (await adminFixDecide(as(B, { no: q.no, decision: 'confirmed' }))).result; };

test.beforeEach(async () => {
  env.secret = async () => 'unit-test-pepper'; env.files = { upload: async () => {} };
  const admin = (email, name) => ({ email, name, role: 'full', popia: { version: '2' } });
  docs = {
    [S]: { name: 'Demo', levy: 75, payout: 15000, popiaVersion: '2', supportOpen: true, bank: { bank: 'Test Bank', accountNumber: '000' } },
    [`${S}/admins/${A}`]: admin(A, 'Admin A'), [`${S}/admins/${B}`]: admin(B, 'Admin B'),
    [`${S}/calls/L-0009`]: { id: 'L-0009', amount: 75, open: true, person: 'Gogo Invented', requestNo: 'C-0005', bp: 'BP-0010', openedAt: ago(3), due: ago(-2) },
    [`${S}/requests/C-0005`]: { no: 'C-0005', bp: 'BP-0010', member: 'Made Up', person: 'Gogo Invented', personId: 'k1', dateOfDeath: day(5), status: 'approved', callId: 'L-0009', approvedAt: ago(3), approvedBy: 'Admin B', approvedByEmail: B, phoned: true },
    [`${S}/private/calls/requests/C-0005`]: { callId: 'L-0009', requestNo: 'C-0005' }, [`${S}/private/counters`]: { nextCall: 9, nextPayment: 90 }, [`${S}/private/line`]: { waiting: [], callId: 'L-0009' },
  };
  for (let n = 10; n < 30; n++) docs[`${S}/members/BP-00${n}`] = { bp: `BP-00${n}`, name: 'Made', surname: `Up${n}`, cell: `08200000${n}`, status: 'active', joinedAt: ago(300), popia: { version: '2', acceptedAt: ago(90) }, credit: 0, creditLog: [], calls: {}, family: [] };
  M(10).family = [{ id: 'k1', name: 'Gogo Invented', relationship: 'parent', requestNo: 'C-0005', deceasedAt: day(5) }];
  store = countDb(docs); env.db = store.db;
  await roster.rebuild(SID);
});

test('only the members who paid are written, each once, with the roster right; run again nothing is written', async () => {
  for (let n = 11; n < 15; n++) await pay(n, n, 75);
  const r = await stopIt(), w = store.n.written, count = (re) => Object.entries(w).filter(([p]) => re.test(p)).map(([p, n]) => [p.split('/').pop(), n]).sort();
  assert.deepStrictEqual([r.members, r.total, r.done], [4, 300, true]);
  assert.deepStrictEqual(count(/\/members\//), [11, 12, 13, 14].map((n) => [`BP-00${n}`, 1]), 'nobody else is saved');
  assert.deepStrictEqual(count(/\/payments\//), [11, 12, 13, 14].map((n) => [`P-00${n}`, 1]));
  // The roster saved a member at a time says what a full rebuild says.
  const kept = structuredClone(docs[`${S}/stats/roster`].list);
  await roster.rebuild(SID);
  const byBp = (l) => structuredClone(l).sort((a, b) => a.bp.localeCompare(b.bp));
  assert.deepStrictEqual(byBp(kept), byBp(docs[`${S}/stats/roster`].list));
  store.reset();
  assert.deepStrictEqual(await cs.finishStops(SID), { ran: true, left: 0 });
  assert.deepStrictEqual(store.n.written, {}, 'the next look writes nothing');
});

test('To do: the same rows as before, and the stopped contribution is not in them', async () => {
  await pay(11, 11, 75);
  const before = await adminTodoExtras(as(A, {}));
  await stopIt();
  const after = await adminTodoExtras(as(A, {}));
  assert.deepStrictEqual([after.dups, after.alerts, after.failed], [before.dups, before.alerts, undefined]);
  assert.ok(!JSON.stringify(after).includes('L-0009'), 'nobody is listed for the stopped contribution');
});

test('a buddy: no link for a stopped contribution; a link made before asks nothing, and money sent with it becomes paid ahead', async () => {
  const l = await memberBuddy(me(12));
  assert.strictEqual(l.amount, 75);
  await stopIt();
  await assert.rejects(memberBuddy(me(13)), /Nothing to pay right now/);
  assert.strictEqual((await buddyInfo(anyone({ token: l.token }))).amount, 0);
  const r = await buddyPay(anyone({ token: l.token, amount: 75, paidOn: today, from: 'Helper Invented', file: { type: 'image/png', data: btoa('\x89PNG\r\n\x1a\nslip') } }));
  assert.deepStrictEqual(P(r.payNo).items, ['ADV1']);
  await adminDecidePayment(as(B, { no: r.payNo, decision: 'confirmed' }));
  assert.deepStrictEqual([M(12).credit, M(12).calls], [75, {}]);
});

test('a buddy payment that waited for the stopped contribution counts towards the next one the member owes', async () => {
  const l = await memberBuddy(me(12));
  const r = await buddyPay(anyone({ token: l.token, amount: 75, paidOn: today, from: 'Helper Invented', file: { type: 'image/png', data: btoa('\x89PNG\r\n\x1a\nslip') } }));
  assert.deepStrictEqual(P(r.payNo).plan.paid, ['L-0009']);
  await stopIt();
  const next = { id: 'L-0010', amount: 75, open: true, person: 'Someone Invented', openedAt: new Date(NOW), due: ago(-5) };
  assert.deepStrictEqual(rules.owedItems(docs[S], M(12), [next], [P(r.payNo)]), [], 'nothing more is asked while it is checked');
  docs[`${S}/calls/L-0010`] = next;
  await adminDecidePayment(as(B, { no: r.payNo, decision: 'confirmed' }));
  assert.deepStrictEqual([M(12).credit, Object.keys(M(12).calls)], [0, ['L-0010']]);
});

test('a member who left: nothing is kept back for a stopped contribution, and what they paid for it is theirs to have back', async () => {
  // BP-0021 left owing L-0009 with R100 paid ahead; BP-0022 paid L-0009 and then left.
  await pay(22, 22, 75);
  Object.assign(M(21), { status: 'left', leftAt: ago(1), credit: 100, creditLog: [{ amount: 100, reason: 'Paid R100 in advance (P-0002)', ref: 'P-0002', at: ago(9) }] });
  Object.assign(M(22), { status: 'left', leftAt: ago(1) });
  const split = (n) => { const x = refundSplit(M(n), Object.keys(docs).filter((p) => p.startsWith(`${S}/calls/`)).map((p) => docs[p]), docs[S]); return [x.owed, x.kept, x.amount]; };
  assert.deepStrictEqual([split(21), split(22)], [[75, 75, 25], [0, 0, 0]]);
  await adminRefundPrepare(as(A, { bp: 'BP-0021', account: 'Test Bank 000111' }));
  assert.deepStrictEqual([M(21).refund.amount, M(21).refund.kept], [25, 75]);
  await stopIt();
  assert.deepStrictEqual([split(21), split(22)], [[0, 0, 100], [0, 0, 75]]);
  // The refund filled in before can still be paid as it was agreed; the R75 kept back stays theirs, and is given back with a new one.
  await adminRefundPaid(as(B, { bp: 'BP-0021', bankRef: 'REF 1' }));
  assert.deepStrictEqual([M(21).credit, split(21)], [75, [0, 0, 75]]);
  await adminRefundPrepare(as(A, { bp: 'BP-0022', account: 'Test Bank 000222' }));
  await adminRefundPaid(as(B, { bp: 'BP-0022', bankRef: 'REF 2' }));
  assert.strictEqual(M(22).credit, 0);
});

test('a refund filled in and not paid yet, for a member who paid for it: the stop is refused with their BP number until it is paid', async () => {
  await pay(22, 22, 95); // R20 paid ahead
  Object.assign(M(22), { status: 'left', leftAt: ago(1) });
  await adminRefundPrepare(as(A, { bp: 'BP-0022', account: 'Test Bank 000222' }));
  await assert.rejects(stopIt(), /BP-0022 \(a refund of their credit is filled in but not paid\)/);
  assert.ok(docs[`${S}/calls/L-0009`].open, 'nothing changed');
  await adminRefundPaid(as(B, { bp: 'BP-0022', bankRef: 'REF 1' }));
  await stopIt();
  assert.strictEqual(M(22).credit, 75);
  await adminRefundPrepare(as(A, { bp: 'BP-0022', account: 'Test Bank 000222' }));
  assert.strictEqual(M(22).refund.amount, 75);
});

test('Home\'s reference card is about the payment and its bank line, so it says the same after a stop', async () => {
  for (const [n, desc] of [[11, 'PAYMENT RECEIVED MADE UP'], [12, 'PAYMENT RECEIVED BP0012']]) {
    await pay(n, n, 75);
    const key = `L${String(n).padStart(16, '0')}`;
    docs[`${S}/statementLines/${key}`] = { key, d: day(2), desc, amount: 75, payNos: [`P-00${n}`], bp: `BP-00${n}` };
  }
  const tips = async () => [await memberRefTip(me(11)), await memberRefTip(me(12))], before = await tips();
  assert.deepStrictEqual(before.map((x) => x.show), [true, false]);
  await stopIt();
  assert.deepStrictEqual(await tips(), before);
});
