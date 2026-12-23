// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.57.2, the smaller open items: a hold the check lifts never hides another late contribution (G), a refund keeps back what a member
// who left still owed (K), the collected figure kept on a paid contribution is labelled as a snapshot, and server amounts read as on
// every page ("R1,500", rand). With the small in-memory store (memdb.mjs). All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';
import { adminRefundPrepare, adminRefundPaid, refundSplit } from '../../supabase/functions/api/lib/refunds.js';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY);
const admin = (data, email) => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
// L-0001 was due 10 days ago and L-0002 4 days ago; both are still open.
const L1 = { id: 'L-0001', open: true, amount: 75, person: 'Gogo Testing', openedAt: ago(15), due: ago(10) };
const L2 = { id: 'L-0002', open: true, amount: 75, person: 'Made Up', openedAt: ago(9), due: ago(4) };
const member = (more = {}) => ({ bp: 'BP-0001', name: 'Test', surname: 'Member', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], ...more });

let docs;
function world(m, more = {}) {
  docs = { [S]: { levy: 75, payout: 15000, adminCount: 3 },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two'),
    ...Object.fromEntries([L1, L2].map((c) => [`${S}/calls/${c.id}`, { ...c }])),
    [`${S}/members/BP-0001`]: m, ...more };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
const me = () => docs[`${S}/members/BP-0001`];

/* ---------- G: the hold check lifts a hold for a contribution the member does not owe, and keeps the one they do ---------- */

test('G: a hold lifted because they joined after it was due stays on for another late contribution they do owe', async () => {
  // Joined 7 days ago: after L-0001 was due (not owed), before L-0002 was due (owed, and 4 days late).
  world(member({ joinedAt: ago(7), onHold: { since: L1.due, callId: 'L-0001', fromDue: true } }));
  await maybeApplyHolds('demo', NOW);
  const h = me().holds.at(-1);
  assert.deepStrictEqual([h.callId, h.endedBy, !!h.void], ['L-0001', 'joined-late', true], 'the wrong hold is kept, void');
  assert.ok(me().onHold, 'still on hold: before, support showed as back until the next check');
  assert.deepStrictEqual([me().onHold.callId, rules.whenMs(me().onHold.since), !!me().onHold.fromDue], ['L-0002', L2.due.getTime(), true], 'from its own due time');
  // Nothing else late: the hold is lifted and nothing takes its place.
  world(member({ joinedAt: ago(7), calls: { 'L-0002': 'paid' }, onHold: { since: L1.due, callId: 'L-0001', fromDue: true } }));
  await maybeApplyHolds('demo', NOW);
  assert.strictEqual(me().onHold, undefined);
});

/* ---------- K: a refund keeps back what a member who left still owed ---------- */

/** Left 2 days ago with R150 paid ahead; L-0001 (opened before they left) not paid, L-0002 paid. */
const leftMember = (more = {}) => member({ status: 'left', leftAt: ago(2), credit: 150, calls: { 'L-0002': 'paid' }, ...more });

test('K: what they owed when they left is kept back from the credit, and only the rest is given back, by two full admins', async () => {
  assert.deepStrictEqual(refundSplit(leftMember(), [L1, L2], { levy: 75 }), { credit: 150, owed: 75, kept: 75, amount: 75 });
  assert.deepStrictEqual(refundSplit(leftMember({ calls: { 'L-0001': 'paid', 'L-0002': 'paid' } }), [L1, L2], { levy: 75 }), { credit: 150, owed: 0, kept: 0, amount: 150 }, 'owed nothing: all of it, as before');
  world(leftMember());
  await adminRefundPrepare(admin({ bp: 'BP-0001', account: 'T Member, Sample Bank, 1234567890' }, 'one@test.local'));
  assert.deepStrictEqual([me().refund.amount, me().refund.kept], [75, 75]);
  await adminRefundPaid(admin({ bp: 'BP-0001', bankRef: 'REF1' }, 'two@test.local'));
  const out = Object.entries(docs).find(([p, d]) => p.startsWith(`${S}/ledger/`) && d.kind === 'refund')[1];
  assert.deepStrictEqual([me().credit, me().creditLog.at(-1).amount, out.amount], [75, -75, 75], 'R75 stays to pay L-0001 if they come back');
  const logs = Object.values(docs).filter((d) => /refund|credit/.test(d.action || '')).map((d) => d.details);
  assert.ok(logs.some((l) => /R75 kept back for what they owe/.test(l)), logs.join(' | '));
  // Again: nothing is left to give back.
  await assert.rejects(adminRefundPrepare(admin({ bp: 'BP-0001', account: 'T Member, Sample Bank, 1234567890' }, 'one@test.local')), /left owing R75, as much as their credit \(R75\), so nothing is given back/);
});

test('K: owing as much as the credit or more: nothing is filled in', async () => {
  world(leftMember({ credit: 50 }));
  await assert.rejects(adminRefundPrepare(admin({ bp: 'BP-0001', account: 'T Member, Sample Bank, 1234567890' }, 'one@test.local')), /left owing R75, as much as their credit \(R50\)/);
  assert.strictEqual(me().refund, undefined);
});

test('K: a refund filled in before 2.57.2 (no amount kept back) is paid as it was', async () => {
  world(leftMember({ refund: { amount: 150, account: 'T Member, Sample Bank, 1234567890', preparedBy: 'Admin one', preparedByEmail: 'one@test.local', at: ago(1) } }));
  await adminRefundPaid(admin({ bp: 'BP-0001', bankRef: 'REF2' }, 'two@test.local'));
  assert.strictEqual(me().credit, 0);
});

/* ---------- the collected figure on a paid contribution is a snapshot ---------- */

test('the collected figure kept when the family was paid is labelled as such where admins see it', async () => {
  const calls = read('web/admin/calls.js'), todo = read('web/admin/todoitems.js');
  assert.match(calls, /'Collected when the family was paid'/);
  assert.match(calls, /\], snapRow\(c\)\]\.filter\(Boolean\)\)/, 'next to Family received on the contribution');
  assert.match(todo, /\['Collected when the family was paid', paid && full\(\) && Number\(x\.collected\) > 0/, 'and on a finished request, full admins only');
});

/* ---------- amounts in server messages read as on every page ---------- */

test('server messages write amounts with rand ("R1,500"), not R${n}', () => {
  // The files tidied in 2.57.2. Bank files are left for the Bank vs app release 2 (see the handoff).
  const tidy = ['adminclosedundo', 'adminmembers', 'adminpay', 'adminsuper', 'banked', 'boost', 'credits', 'early', 'earlyrules', 'member', 'payout', 'pledge', 'pot', 'refunds', 'robot', 'rules'];
  for (const f of tidy) assert.deepStrictEqual(read(`supabase/functions/api/lib/${f}.js`).split('\n').filter((l) => /R\$\{/.test(l)), [], `${f}.js`);
  assert.strictEqual(rules.amountNote(1500, 1425), 'R1,500 paid, R1,425 due: the extra R75 becomes credit');
});
