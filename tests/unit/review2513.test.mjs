// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.13, the money review of 23 December (2.55.11): early help never eats a contribution (marking, changing the amount, confirming),
// collecting and closing at the same moment, a family paid more than was collected, part payments checked each night, p.early cleared
// once kept, refunds never for your own membership, a fix that stopped part way is not made twice, a late payment confirmed before
// the hold check ran, and a hold ended by credit that came later. Help to finish's give-back is in boost.test.mjs. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminEarly } from '../../supabase/functions/api/lib/early.js';
import { spareOf } from '../../supabase/functions/api/lib/earlyrules.js';
import { adminFixDecide, approveBlock, RUNNING_MS } from '../../supabase/functions/api/lib/fixes.js';
import { adminDecidePayment, adminFixAmount } from '../../supabase/functions/api/lib/adminpay.js';
import { adminUndoPayment, adminCloseCall, adminAddCredit } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminRunHoldCheck } from '../../supabase/functions/api/lib/adminmembers.js';
import { adminRefundPrepare, adminRefundPaid } from '../../supabase/functions/api/lib/refunds.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';

/** The nightly check, on a night the backup ran (2.103.0: it checks that too). */
const nightCheck = () => { docs['societies/demo/stats/storage'] = { backupAt: new Date() }; return runMoneyCheck('demo'); };
const S = 'societies/demo', DAY = 864e5, HOUR = 36e5, ago = (d) => new Date(Date.now() - d * DAY), limit = 15000;
const bpOf = (n) => `BP-${String(n).padStart(4, '0')}`;
let docs;
const admin = (data, email = 'one@test.local') => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
const member = (bp) => docs[`${S}/members/${bp}`];
const pay = (no) => docs[`${S}/payments/${no}`];
const checks = async () => Object.fromEntries((await nightCheck()).checks.map((c) => [c.id, c]));
const logs = (action) => Object.entries(docs).filter(([k, v]) => k.startsWith(`${S}/log/`) && v.action === action).map(([, v]) => v.details);

/**
 * A made-up society: BP-0001 to BP-0020 active with the joining fee paid. L-0005 (R75, the request C-0005) is open, due in four days
 * (or due already: late). Nobody has paid it yet. Admin two's own membership is BP-0008.
 */
function setup({ late = false, open = true } = {}) {
  docs = { [S]: { levy: 75, payout: limit, adminCount: 3, payoutApprovers: [{ email: 'one@test.local', name: 'one' }, { email: 'two@test.local', name: 'two' }] },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two', { bp: 'BP-0008' }), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/requests/C-0005`]: { no: 'C-0005', bp: 'BP-0021', callId: 'L-0005', status: 'approved', person: 'Made Up Person', claimant: 'Made Up' } };
  if (open) docs[`${S}/calls/L-0005`] = { id: 'L-0005', open: true, amount: 75, person: 'Made Up Person', requestNo: 'C-0005', openedAt: ago(late ? 8 : 1), due: late ? ago(3) : new Date(Date.now() + 4 * DAY) };
  for (let n = 1; n <= 21; n++) {
    const bp = bpOf(n);
    docs[`${S}/members/${bp}`] = { bp, name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, family: [], credit: 0, creditLog: [], calls: {},
      popia: { version: '1', acceptedAt: ago(30) }, popiaAt: ago(30), popiaVersion: '1' };
  }
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
/** A payment waiting for a check that reached the app at "at". */
function waiting(n, no, amount, items, at = ago(0.1), more = {}) {
  docs[`${S}/payments/${no}`] = { no, bp: bpOf(n), amount, status: 'to-check', items, paidOn: at.toISOString().slice(0, 10), receivedAt: at, method: 'EFT', ...more };
}
/** A confirmed payment that paid L-0005, seen in the bank, with its ledger entry. */
function paidIt(n, no, at = ago(0.5)) {
  const bp = bpOf(n);
  member(bp).calls['L-0005'] = 'paid';
  docs[`${S}/payments/${no}`] = { no, bp, amount: 75, status: 'confirmed', paidOn: at.toISOString().slice(0, 10), items: ['L-0005'], applied: { paid: ['L-0005'], credit: 0, roundup: 0, parts: { contrib: 75 } }, seenOnStatement: { at }, receivedAt: at, decidedAt: at };
  docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: no, day: at.toISOString().slice(0, 10) };
}
const confirm = (no) => adminDecidePayment(admin({ no, decision: 'confirmed' }, 'three@test.local'));
/** A super admin marks early help, a different full admin approves. */
async function mark(no, amount = 40) {
  const r = await adminEarly(admin({ op: 'ask', no, amount, fams: '', why: 'The member said it is for the families' }));
  return adminFixDecide(admin({ no: r.no, decision: 'confirmed' }, 'two@test.local'));
}
/** The store, with fn called after each query of a collection whose path ends with tail (a change "at the same moment"). */
function spyQueries(tail, fn) {
  const base = memDb(docs);
  const wrap = (q, path) => ({ ...q, where: (...a) => wrap(q.where(...a), path), limit: (k) => wrap(q.limit(k), path), orderBy: (f) => wrap(q.orderBy(f), path),
    // Each record as it was when read (memdb's data() reads the store when it is called).
    get: async () => { const out = (await q.get()).docs.map((d) => { const v = d.data(); return { ...d, data: () => structuredClone(v) }; }); if (path.endsWith(tail)) fn(path); return { docs: out }; } });
  env.db = { ...base, collection: (path) => { const c = base.collection(path); return { ...wrap(c, path), add: c.add, doc: c.doc }; } };
}

/* ---------- 1. early help on a waiting payment never eats what it was sent to pay ---------- */

test('1. marking: only what a waiting payment leaves over after its contributions can be kept (R75 for L-0005: nothing; R115: R40)', async () => {
  setup();
  waiting(6, 'P-9070', 75, ['L-0005']); waiting(7, 'P-9071', 115, ['L-0005']);
  await assert.rejects(adminEarly(admin({ op: 'check', no: 'P-9070', amount: 40, fams: '' })), /P-9070 pays L-0005: nothing of it is left over, so nothing can be kept/);
  await assert.rejects(adminEarly(admin({ op: 'check', no: 'P-9071', amount: 50, fams: '' })), /P-9071 pays L-0005 first: only R40 of it is left over, so at most R40 can be kept/);
  const c = await adminEarly(admin({ op: 'check', no: 'P-9071', amount: 40, fams: '' }));
  assert.strictEqual(c.dry.spare, 40);
  assert.strictEqual(spareOf({ amount: 115, items: ['L-0005'] }, { calls: {}, regFee: { status: 'paid' } }, { levy: 75, callAmounts: { 'L-0005': 75 } }), 40);
  assert.strictEqual(spareOf({ amount: 115, items: ['L-0005'] }, { calls: { 'L-0005': 'paid' }, regFee: { status: 'paid' } }, { levy: 75, callAmounts: { 'L-0005': 75 } }), 115, 'paid already: all of it is left over');
});

test('1. confirming: a mark that does not fit (made before 2.55.13) is cut to what is left over; the contribution is paid in full', async () => {
  setup();
  waiting(6, 'P-9072', 75, ['L-0005'], ago(0.1), { early: { amount: 40, fams: [], by: 'Admin one', approvedBy: 'Admin two', at: ago(0.05) } });
  await confirm('P-9072');
  assert.deepStrictEqual([member('BP-0006').calls['L-0005'], member('BP-0006').credit, ((member('BP-0006').early || {}).left) || 0], ['paid', 0, 0], 'L-0005 paid; nothing kept');
  assert.deepStrictEqual([pay('P-9072').early, pay('P-9072').earlyDone.kept, pay('P-9072').applied.early || 0], [null, 0, 0]);
  assert.match(logs('Early help not kept')[0], /P-9072 BP-0006: R40 marked, but P-9072 pays what it was sent to pay and nothing is left over, so nothing is kept/);
  waiting(7, 'P-9073', 100, ['L-0005'], ago(0.1), { early: { amount: 40, fams: [], by: 'Admin one', approvedBy: 'Admin two', at: ago(0.05) } });
  await confirm('P-9073');
  assert.deepStrictEqual([member('BP-0007').calls['L-0005'], member('BP-0007').early.left, pay('P-9073').earlyDone.kept], ['paid', 25, 25], 'R25 of R40 kept');
});

test('1. changing the amount: a mark that no longer fits is taken off (or cut) and the check note says so', async () => {
  setup();
  waiting(9, 'P-9074', 115, ['L-0005']); waiting(10, 'P-9075', 115, ['L-0005']);
  await mark('P-9074'); await mark('P-9075');
  assert.deepStrictEqual([pay('P-9074').early.amount, pay('P-9075').early.amount], [40, 40]);
  const r = await adminFixAmount(admin({ no: 'P-9074', amount: 75 }, 'three@test.local'));
  assert.match(r.early, /The R40 marked as early help no longer fits R75/);
  assert.deepStrictEqual([pay('P-9074').early, pay('P-9074').earlyRemoved.amount], [null, 40]);
  assert.match(pay('P-9074').checks, /no longer fits R75/);
  await adminFixAmount(admin({ no: 'P-9075', amount: 100 }, 'three@test.local'));
  assert.deepStrictEqual([pay('P-9075').early.amount, /Only R25 of the R40 marked as early help fits R100/.test(pay('P-9075').checks)], [40, true]);
  await adminDecidePayment(admin({ no: 'P-9075', decision: 'confirmed' }, 'two@test.local')); // a different admin from the one who changed it
  assert.deepStrictEqual([member('BP-0010').calls['L-0005'], member('BP-0010').early.left], ['paid', 25]);
});

/* ---------- 2. collecting and closing at the same moment ---------- */

test('2. confirming reads the contributions in its own transaction (a close at the same moment makes it run again)', async () => {
  setup();
  waiting(5, 'P-9076', 75, ['L-0005']);
  const base = memDb(docs), read = [];
  env.db = { ...base, runTransaction: (fn) => base.runTransaction((tx) => fn({ ...tx, get: (r) => { read.push(r.path); return tx.get(r); }, getAll: (...rs) => { read.push(...rs.map((r) => r.path)); return tx.getAll(...rs); } })) };
  await confirm('P-9076');
  assert.ok(read.includes(`${S}/calls/L-0005`), 'L-0005 is read in the transaction');
});

test('2. an undo while the contribution is being closed: read again in the transaction, it is refused (closed: undone by hand)', async () => {
  setup();
  paidIt(5, 'P-9077');
  const r = await adminUndoPayment(admin({ no: 'P-9077', reason: 'Recorded for the wrong member' }));
  let closed = false;
  spyQueries('/calls', () => { if (!closed) { closed = true; Object.assign(docs[`${S}/calls/L-0005`], { open: false, closedAt: new Date() }); } });
  await assert.rejects(adminFixDecide(admin({ no: r.no, decision: 'confirmed' }, 'two@test.local')), /P-9077 paid L-0005, which is closed\. Undo it by hand/);
  assert.deepStrictEqual([pay('P-9077').status, member('BP-0005').calls['L-0005']], ['confirmed', 'paid'], 'nothing undone');
});

test('2. closing: a member who owes it again (an undo at the same moment) after the members were looked at is still kept owing', async () => {
  setup();
  paidIt(5, 'P-9078');
  let undone = false;
  // The waiting payments are read after the members: the undo lands between them and the close.
  spyQueries('/payments', () => { if (!undone) { undone = true; delete member('BP-0005').calls['L-0005']; } });
  const out = await adminCloseCall(admin({ callId: 'L-0005', others: 'keep' }));
  assert.ok(out.kept.includes('BP-0005'), 'BP-0005 is kept owing too');
  assert.deepStrictEqual([docs[`${S}/calls/L-0005`].open, docs[`${S}/calls/L-0005`].keptOwing.includes('BP-0005'), !!(member('BP-0005').arrears || {})['L-0005']], [false, true, true]);
  assert.match(logs('Closed contribution')[0], /BP-0005 owed it again while it was being closed/);
  await assert.rejects(adminCloseCall(admin({ callId: 'L-0005', others: 'keep' })), /already closed/);
});

/* ---------- 3. a family paid more than was collected ---------- */

test('3. the undo check warns when the family was already paid; the nightly check shows a family paid more than collected', async () => {
  setup();
  for (let n = 1; n <= 20; n++) paidIt(n, `P-91${String(n).padStart(2, '0')}`);
  Object.assign(docs[`${S}/requests/C-0005`], { parts: [{ n: 1, amount: 1500, paidAt: ago(0.2) }], paidSoFar: 1500 });
  docs[`${S}/ledger/out-C-0005-p1`] = { id: 'out-C-0005-p1', dir: 'out', kind: 'payout', amount: 1500, ref: 'C-0005', day: ago(0.2).toISOString().slice(0, 10) };
  assert.strictEqual((await checks()).paidOut.status, 'ok', 'R1,500 collected, R1,500 paid');
  const dry = await adminUndoPayment(admin({ no: 'P-9101', dryRun: true }));
  assert.deepStrictEqual(dry.familyPaid.map((x) => [x.no, x.paid, x.after]), [['C-0005', 1500, 1425]]);
  assert.match(dry.familyPaid[0].text, /The family for L-0005 \(C-0005\) was already paid R1,500\. After this undo R1,425 is collected for it: R75 more than that was paid out/);
  delete member('BP-0001').calls['L-0005']; // as the undo does
  const c = (await checks()).paidOut;
  assert.deepStrictEqual([c.status, c.items], ['fail', ['C-0005 (L-0005): the family received R1,500, R75 more than the R1,425 collected now']]);
});

/* ---------- 4. part payments checked each night ---------- */

test('4. the nightly check counts part payments again from confirmed payments, as the repair does', async () => {
  setup();
  waiting(11, 'P-9079', 30, ['L-0005']);
  await confirm('P-9079');
  assert.strictEqual(member('BP-0011').part['L-0005'], 30);
  pay('P-9079').seenOnStatement = { at: new Date() };
  assert.strictEqual((await checks()).parts.status, 'ok');
  member('BP-0011').part['L-0005'] = 50;
  member('BP-0012').part = { 'L-0005': 20 };
  const c = (await checks()).parts;
  assert.strictEqual(c.status, 'fail');
  assert.ok(c.items.some((x) => x.startsWith('BP-0011 L-0005: R50 kept as a part payment, R30 by its confirmed payments')), c.items.join('; '));
  assert.ok(c.items.some((x) => x.startsWith('BP-0012 L-0005')), 'a part with no confirmed payment behind it');
});

/* ---------- 6. early help is kept once ---------- */

test('6. once kept, the mark leaves the payment; one dealt with before (given back, removed) is not kept again', async () => {
  setup();
  waiting(12, 'P-9080', 40, []);
  await mark('P-9080');
  await confirm('P-9080');
  assert.deepStrictEqual([pay('P-9080').early, pay('P-9080').earlyDone.kept, member('BP-0012').early.left], [null, 40, 40]);
  // Confirmed before 2.55.13, given back, then undone and checked again: its old mark is still on it.
  waiting(13, 'P-9081', 40, [], ago(0.1), { early: { amount: 40, fams: [], by: 'Admin one', approvedBy: 'Admin two', at: ago(2) } });
  member('BP-0013').early = { left: 0, marks: [{ pay: 'P-9081', amount: 40, left: 0, done: 'removed', at: ago(2) }] };
  await confirm('P-9081');
  assert.deepStrictEqual([member('BP-0013').credit, member('BP-0013').early.left, pay('P-9081').earlyDone.kept], [40, 0, 0], 'R40 stays money paid ahead');
  assert.match(logs('Early help not kept').at(-1), /early help on P-9081 was already dealt with/);
});

/* ---------- 7. refunds ---------- */

test('7. a refund is never filled in or paid by an admin for their own membership', async () => {
  setup({ open: false });
  Object.assign(member('BP-0008'), { status: 'left', credit: 40, creditLog: [{ amount: 40, reason: 'Paid R40 in advance (P-9082)', ref: 'P-9082', at: ago(5) }] });
  await assert.rejects(adminRefundPrepare(admin({ bp: 'BP-0008', account: 'Made Up, Test Bank, 0000000000' }, 'two@test.local')), /your own membership/);
  await adminRefundPrepare(admin({ bp: 'BP-0008', account: 'Made Up, Test Bank, 0000000000' }));
  await assert.rejects(adminRefundPaid(admin({ bp: 'BP-0008', bankRef: 'REF-0001' }, 'two@test.local')), /your own membership/);
  assert.strictEqual(member('BP-0008').refund.status === 'paid', false);
});

/* ---------- 8. a fix that stopped part way ---------- */

test('8. a fix that stopped while it was made: never again by a plain Approve; Run again makes it once (its record says it was made)', async () => {
  const f = { status: 'running', runAt: new Date(Date.now() - RUNNING_MS - 1000), runBy: 'Admin two', kind: 'takeCredit', askedByEmail: 'one@test.local' };
  assert.match(approveBlock(f, { email: 'three@test.local' }), /This stopped while Admin two was making it\. .*choose Run again/);
  assert.strictEqual(approveBlock(f, { email: 'three@test.local' }, Date.now(), true), '');
  assert.match(approveBlock({ ...f, runAt: new Date() }, { email: 'three@test.local' }, Date.now(), true), /approving this right now/);
  setup({ open: false });
  Object.assign(member('BP-0004'), { credit: 100, creditLog: [{ amount: 100, reason: 'Paid R100 in advance (P-9083)', ref: 'P-9083', at: ago(5) }] });
  const a = await adminAddCredit(admin({ bp: 'BP-0004', amount: -30, reason: 'Recorded twice by mistake' }));
  await adminFixDecide(admin({ no: a.no, decision: 'confirmed' }, 'two@test.local'));
  assert.strictEqual(member('BP-0004').credit, 70);
  // The server stopped after the change was saved but before the fix was marked done.
  Object.assign(docs[`${S}/fixes/${a.no}`], { status: 'running', runAt: new Date(Date.now() - 5 * 60e3), runBy: 'Admin two' });
  await assert.rejects(adminFixDecide(admin({ no: a.no, decision: 'confirmed' }, 'three@test.local')), /Run again/);
  const again = await adminFixDecide(admin({ no: a.no, decision: 'confirmed', again: true }, 'three@test.local'));
  assert.deepStrictEqual([again.result, member('BP-0004').credit, docs[`${S}/fixes/${a.no}`].status], [{ already: true }, 70, 'done'], 'taken off once');
  // One that stopped before anything was saved is made by Run again.
  const b = await adminAddCredit(admin({ bp: 'BP-0004', amount: -20, reason: 'Recorded twice by mistake' }));
  Object.assign(docs[`${S}/fixes/${b.no}`], { status: 'running', runAt: new Date(Date.now() - 5 * 60e3), runBy: 'Admin two' });
  await adminFixDecide(admin({ no: b.no, decision: 'confirmed', again: true }, 'three@test.local'));
  assert.deepStrictEqual([member('BP-0004').credit, docs[`${S}/fixes/${b.no}`].status, docs[`${S}/fixes/${b.no}`].runAgain.was], [50, 'done', 'Admin two']);
  // Not accepted is always possible for it.
  const c = await adminAddCredit(admin({ bp: 'BP-0004', amount: -10, reason: 'Recorded twice by mistake' }));
  Object.assign(docs[`${S}/fixes/${c.no}`], { status: 'running', runAt: new Date(Date.now() - 5 * 60e3), runBy: 'Admin two' });
  await adminFixDecide(admin({ no: c.no, decision: 'rejected', note: 'It was made' }, 'three@test.local'));
  assert.deepStrictEqual([member('BP-0004').credit, docs[`${S}/fixes/${c.no}`].status], [50, 'rejected']);
});

/* ---------- 9. a late payment confirmed before the hold check ran ---------- */

test('9. two members who paid equally late get the same hold, whether or not the hold check ran before the confirm', async () => {
  setup({ late: true });
  const sent = ago(1);
  waiting(12, 'P-9084', 75, ['L-0005'], sent); waiting(13, 'P-9085', 75, ['L-0005'], sent);
  waiting(14, 'P-9086', 75, ['L-0005'], ago(4)); // reached the app in time
  const call = docs[`${S}/calls/L-0005`];
  member('BP-0012').onHold = rules.holdStart(member('BP-0012'), { ...call }, Date.now(), docs[S]); // the check ran for BP-0012 only
  for (const no of ['P-9084', 'P-9085', 'P-9086']) await confirm(no);
  const rec = (bp) => (member(bp).holds || []).map((h) => [h.callId, +new Date(h.since), +new Date(h.until), h.endedBy, !!h.void]);
  assert.deepStrictEqual(rec('BP-0013'), rec('BP-0012'));
  assert.deepStrictEqual(rec('BP-0013'), [['L-0005', +call.due, +sent, 'payment', false]], 'on hold from the due time until the payment reached the app');
  assert.ok(!member('BP-0013').onHold && !member('BP-0012').onHold);
  assert.deepStrictEqual([member('BP-0014').holds, member('BP-0014').onHold], [undefined, undefined], 'in time: no hold');
  assert.match(logs('Support on hold').join('\n'), /BP-0013: L-0005 not paid in 5 days .*P-9085 reached the app after that/);
});

/* ---------- 10. a hold ended by money paid ahead that came later ---------- */

test('10. a contribution finished by money paid ahead: the hold ends when that money reached the app, not at the payment', async () => {
  setup({ late: true });
  const due = +docs[`${S}/calls/L-0005`].due;
  waiting(15, 'P-9087', 35, ['L-0005'], new Date(due + HOUR)); // part of it, an hour late
  waiting(15, 'P-9088', 40, [], new Date(due + 2 * HOUR)); // money paid ahead, two hours late
  await adminRunHoldCheck(admin({}));
  assert.strictEqual(member('BP-0015').onHold.callId, 'L-0005');
  await confirm('P-9088'); // confirmed first: R40 money paid ahead, not enough for L-0005
  assert.deepStrictEqual([member('BP-0015').credit, !!member('BP-0015').onHold], [40, true]);
  await confirm('P-9087'); // R35 towards L-0005; the R40 finishes it
  const h = member('BP-0015').holds.at(-1);
  assert.deepStrictEqual([member('BP-0015').calls['L-0005'], member('BP-0015').onHold, h.endedBy, +new Date(h.until)], ['credit', undefined, 'payment', due + 2 * HOUR], 'ended when the R40 reached the app');
});

test('10. the rule: the end moves to when the old credit came to what was needed, and a hold is no longer made void as paid in time', () => {
  const since = new Date('2026-12-10T08:00:00Z'), early = new Date('2026-12-09T08:00:00Z'), later = new Date('2026-12-11T08:00:00Z');
  const m = { holds: [{ callId: 'L-0005', since, until: since, endedBy: 'paid-in-time', void: true, ref: 'P-1' }] };
  const log = [{ amount: 40, reason: 'Paid R40 in advance (more than due on P-2)', ref: 'P-2', at: new Date('2026-12-12T08:00:00Z') }];
  const rec = rules.creditEnd(m, { held0: 0, ref: 'P-1', endAt: early, used: 40, own: 0, oldCredit: 40, log, mine: [{ no: 'P-2', receivedAt: later }] });
  assert.deepStrictEqual([rec.endedBy, rec.void, +rec.until], ['payment', undefined, +later]);
  assert.strictEqual(rules.creditEnd({ holds: [{ ref: 'P-1', endedBy: 'payment', since, until: since }] }, { ref: 'P-1', endAt: since, used: 40, own: 40, oldCredit: 0, log }), null, 'this payment\'s own money: no change');
  assert.strictEqual(rules.creditEnoughAt([{ amount: 40, at: later }, { amount: 30, at: early }], 70, 31), +later);
  assert.strictEqual(rules.creditEnoughAt([{ amount: 40, at: later }, { amount: 30, at: early }], 70, 20), +early, 'R30 was there before the last R40');
  assert.strictEqual(rules.creditEnoughAt([{ amount: 40, at: later }, { amount: 30, at: early }], 100, 20), 0, 'there before every line kept');
});
