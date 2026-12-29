// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.119.0, the owner's decision of 29 December 2026 ("let's not hold"): nothing is held back from a family's last payment. The final part is
// everything collected up to R15,000 less what was already paid, and the request is then paid and closed. It waits for help to finish, as the
// release did; more that came in meanwhile stays to be paid; an amount held back before 2.119.0 is still released. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminBoost, memberBoost, settleBoost, giftBlock } from '../../supabase/functions/api/lib/boost.js';
import { adminPayoutPaid, adminPayoutPrepare, adminPayoutFinish } from '../../supabase/functions/api/lib/payout.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), limit = 15000;
const bpOf = (n) => `BP-${String(n).padStart(4, '0')}`;
let docs;
const as = (n) => (data) => ({ auth: { uid: n, token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', no: 'C-0001', ...data } });
const one = as('one'), two = as('two'), TO = { paidTo: 'Sipho Test', account: 'FNB 62 0000 1111' };
const me = (bp, data) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp } }, data });
const request = () => docs[`${S}/requests/C-0001`], call = () => docs[`${S}/calls/L-0001`], boost = () => docs[`${S}/boosts/C-0001`], member = (n) => docs[`${S}/members/${bpOf(n)}`];

/** 21 made-up members; paid of them paid R750 each for L-0001, which ended 10 days ago; all of it was seen in the bank. */
function setup({ paid = 18, early = 0 } = {}) {
  docs = { [S]: { levy: 75, payout: limit, adminCount: 2, payoutApprovers: ['one', 'two'].map((n) => ({ email: `${n}@test.local`, name: n })) },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 750, person: 'Gogo Testing', requestNo: 'C-0001', openedAt: ago(20), closedAt: ago(10), due: ago(15) },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0021', callId: 'L-0001', status: 'approved', person: 'Gogo Testing', claimant: 'Sipho Test' } };
  for (const n of ['one', 'two']) docs[`${S}/admins/${n}@test.local`] = { name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, super: n === 'one', popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) } };
  for (let n = 1; n <= 21; n++) docs[`${S}/members/${bpOf(n)}`] = { bp: bpOf(n), name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, family: [], credit: 0, creditLog: [], calls: {},
    popia: { version: '1', acceptedAt: ago(30) }, popiaAt: ago(30), popiaVersion: '1' };
  for (let n = 1; n <= paid; n++) pays(n, ago(12));
  if (early) Object.assign(request(), { parts: [{ n: 1, final: false, amount: early, ...TO, bankRef: 'REF 1', paidAt: ago(11), proof: { file: 'p1.pdf' } }], paidSoFar: early });
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
/** A confirmed payment for the contribution, seen in the bank. */
function pays(n, at = new Date()) {
  member(n).calls['L-0001'] = 'paid';
  docs[`${S}/payments/P-${String(n).padStart(4, '0')}`] = { no: `P-${String(n).padStart(4, '0')}`, bp: bpOf(n), amount: 750, status: 'confirmed', items: ['L-0001'], applied: { paid: ['L-0001'], credit: 0 }, seenOnStatement: { at }, receivedAt: at, decidedAt: at };
}
/** R30 paid ahead by a payment seen in the bank. */
function ahead(n) {
  docs[`${S}/payments/P-1${String(n).padStart(3, '0')}`] = { no: `P-1${String(n).padStart(3, '0')}`, bp: bpOf(n), amount: 30, status: 'confirmed', items: ['ADV1'], applied: { paid: [], credit: 30 }, seenOnStatement: { at: ago(3) }, receivedAt: ago(3), decidedAt: ago(3) };
  Object.assign(member(n), { credit: 30, creditLog: [{ amount: 30, reason: `Paid R30 in advance (P-1${String(n).padStart(3, '0')})`, ref: `P-1${String(n).padStart(3, '0')}`, by: 'Admin two', at: ago(3) }] });
}
const fill = (amount) => adminPayoutPrepare(one({ amount, ...TO }));
const approve = () => { const p = request().payout; p.approvals = ['one', 'two'].map((n) => ({ name: `Admin ${n}`, email: `${n}@test.local`, version: p.version, at: new Date() })); };
const pay = (bankRef) => adminPayoutPaid(two({ bankRef }));
const proof = () => { const l = request().parts; l[l.length - 1].proof = { file: 'p.pdf' }; };

test('the final part is everything collected less what was paid; the request is then paid and closed', async () => {
  setup({ early: 9000 });
  await assert.rejects(fill(4501), /at most R4,500: R13,500 was collected \(up to the limit\), and R9,000 was already paid to the family\.$/);
  await fill(4500); approve();
  const out = await pay('REF 2');
  assert.deepStrictEqual([out.final, out.held, out.rest, out.paidSoFar], [true, 0, 0, 13500]);
  const r = request();
  assert.deepStrictEqual([r.status, r.paidAmount, r.heldBack, r.payout, r.parts[1].final, r.parts[1].keep], ['paid', 13500, undefined, null, true, 0]);
  assert.deepStrictEqual([call().paidAmount, call().heldBack, call().partsPaid], [13500, undefined, 2]);
  assert.deepStrictEqual([docs[`${S}/ledger/out-C-0001-p2`].amount, docs[`${S}/ledger/out-C-0001-p2`].final], [4500, true]);
  assert.strictEqual(giftBlock(r), 'paid', 'no more help is taken for this family');
});

test('never more than R15,000, and never more than the bank has shown', async () => {
  setup({ paid: 21, early: 9000 });
  await assert.rejects(fill(6001), /at most R6,000/);
  delete docs[`${S}/payments/P-0001`].seenOnStatement; delete docs[`${S}/payments/P-0002`].seenOnStatement;
  await fill(6000); approve();
  await assert.rejects(pay('REF 2'), /only R14,250 of the R15,750 collected has been seen in the bank/);
  assert.strictEqual(request().status, 'approved');
  // What the bank has shown can be paid now; the request stays open for the rest, and the thank-you waits.
  await fill(5250); approve();
  const out = await pay('REF 2');
  assert.deepStrictEqual([out.final, out.rest, request().status, request().parts[1].final, call().paidAmount, call().paidSoFar], [false, 750, 'approved', false, undefined, 14250]);
  docs[`${S}/payments/P-0001`].seenOnStatement = { at: new Date() }; proof();
  await fill(750); approve();
  assert.deepStrictEqual([(await pay('REF 3')).final, request().status, request().paidAmount], [true, 'paid', 15000]);
});

test('filled in before 2.119.0 (R500 less), or more came in since: nothing is lost, the rest is paid in the next payment', async () => {
  setup();
  await fill(13000); approve(); Object.assign(request().payout, { keep: 500 });
  pays(19); // confirmed while the payment waited
  const out = await pay('REF 1');
  assert.deepStrictEqual([out.final, out.rest, request().status, request().heldBack, call().paidAmount], [false, 1250, 'approved', undefined, undefined]);
  proof();
  assert.strictEqual((await fill(1250)).final, true);
  approve(); await pay('REF 2');
  assert.deepStrictEqual([request().status, request().paidAmount], ['paid', 14250]);
});

test('the final part waits while help to finish is open, or a payment for it waits for a check', async () => {
  setup({ early: 9000 }); ahead(1);
  await adminBoost(one({ op: 'on', why: 'WhatsApp poll, 5 to 12 January: 140 yes, 9 no' }));
  await fill(4500);
  await assert.rejects(adminBoost(two({ op: 'start' })), /last payment is already filled in, so help to finish cannot start/);
  request().payout = null;
  await adminBoost(two({ op: 'start' }));
  await memberBoost(me('BP-0001', { op: 'give', no: 'C-0001' }));
  await assert.rejects(fill(4530), /Help to finish is still open.* The final part waits until it closes/);
  // A final part that was already filled in is not paid either.
  request().payout = { version: 9, part: 2, final: true, amount: 4530, ...TO, preparedBy: 'Admin one', preparedByEmail: 'one@test.local', preparedAt: new Date() }; approve();
  await assert.rejects(pay('REF 2'), /The final part waits until it closes/);
  request().payout = null; boost().closesAt = ago(0.01);
  docs[`${S}/payments/P-0901`] = { no: 'P-0901', bp: 'BP-0002', amount: 30, status: 'to-check', items: [], boost: 'C-0001', plan: { boost: 30 }, receivedAt: ago(0.5) };
  await assert.rejects(fill(4530), /still waiting for a check\. Confirm or reject it first, then fill in the final part/);
  docs[`${S}/payments/P-0901`].status = 'rejected';
  await fill(4530); approve(); await pay('REF 2');
  assert.deepStrictEqual([request().status, request().paidAmount], ['paid', 13530], 'with what members gave');
  // Late money after the last payment goes back to the helper first.
  assert.strictEqual((await settleBoost('demo', 'C-0001')).added, 0);
  request().paidAt = ago(0.01); request().parts[1].paidAt = ago(0.01);
  pays(20);
  assert.deepStrictEqual([(await settleBoost('demo', 'C-0001')).added, member(1).credit], [30, 30]);
});

test('full before its days are over: the final part does not wait', async () => {
  setup({ early: 9000 });
  request().boost = { given: 0 }; docs[`${S}/boosts/C-0001`] = { no: 'C-0001', callId: 'L-0001', active: true, gifts: {}, given: 0, opensAt: ago(1), closesAt: ago(-5), full: true };
  assert.strictEqual((await fill(4500)).final, true);
});

test('an amount held back before 2.119.0 is still released, after its 7 days, as one last payment', async () => {
  setup();
  Object.assign(request(), { parts: [{ n: 1, final: true, amount: 13000, ...TO, bankRef: 'REF 1', paidAt: ago(3), proof: { file: 'p.pdf' } }], paidSoFar: 13000, heldBack: { amount: 500, from: ago(3), at: ago(3), finalPart: 1, cap: 13500 } });
  call().heldBack = request().heldBack;
  await assert.rejects(fill(500), /R500 held until/);
  request().heldBack = { ...request().heldBack, from: ago(8) };
  await assert.rejects(fill(501), /release can be at most R500/);
  await fill(500); approve();
  const out = await pay('REF 2');
  assert.deepStrictEqual([out.release, request().status, request().paidAmount, request().heldBack.released.amount, call().paidAmount], [true, 'paid', 13500, 500, 13500]);
});

test('everything was paid in early parts: two admins finish it, nothing is held', async () => {
  setup({ early: 13500 });
  await assert.rejects(fill(1), /already paid in parts/);
  assert.strictEqual((await adminPayoutFinish(one({}))).asked, true);
  await assert.rejects(adminPayoutFinish(one({})), /different full admin/);
  assert.deepStrictEqual([(await adminPayoutFinish(two({}))).held, request().status, request().paidAmount, request().heldBack], [0, 'paid', 13500, undefined]);
});
