// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The held amount (2.20.1 to 2.118.0; since 2.119.0 nothing is held back any more, the owner's decision of 29 December 2026). A family whose
// amount was held back before that still gets it: one last payment, through the same four steps, once no payment for the contribution was
// undone or rejected for 7 days after collection ended. The release is the held amount less anything undone since then, never negative, has
// no minimum, and is not one of the 3 payments. The holds are put in here as they were saved then (hold). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf, bankIt } from './helpers.mjs';

const SID = newSid('held');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local` };
const A = client(), B = client(), C = client(), M = client();
const DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY);
// Members 1-6 paid L-0001 (R1,550 each: R9,300); members 1-32 paid L-0002 (R250 each: R8,000); members 1-5 paid L-0003 (R1,000 each).
const paidCalls = (n) => Object.fromEntries([[1, 'L-0001', 6], [2, 'L-0002', 32], [3, 'L-0003', 5]].filter(([, , most]) => n <= most).map(([, id]) => [id, 'paid']));
const member = (n, calls = paidCalls(n)) => ({ bp: `BP-${String(n).padStart(4, '0')}`, name: `Member${n}`, surname: 'Heldtest', cell: `08212391${String(n).padStart(2, '0')}`,
  status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls, family: [] });
const request = (no, callId, bp) => ({ no, bp, person: `Late Person ${no}`, claimant: 'Member1 Heldtest', claimantCell: '0821239101', loginCell: '0821239101',
  status: 'approved', callId, approvedBy: 'Admin A', approvedByEmail: E.a });
const call = (id, amount, no, openedDaysAgo) => ({ id, amount, open: true, person: `Late Person ${no}`, requestNo: no, openedAt: ago(openedDaysAgo), due: new Date(Date.now() + 3 * DAY) });
const req = (no) => readDoc(`societies/${SID}/requests/${no}`);
const callDoc = (id) => readDoc(`societies/${SID}/calls/${id}`);
const ask = () => ({ file: freshPdf(), how: 'whatsapp', fromCell: true });
const ACC = 'Sample Bank 62000009911';
const pay = (no, amount, extra = {}) => ({ sid: SID, no, amount, paidTo: 'Member1 Heldtest', account: ACC, ...extra });

/** One payment through every step: filled in by A, approved by A and B, paid by C, proof by B. */
async function payPart(no, amount, bankRef, extra = {}) {
  const r = await A.call('adminPayoutPrepare', pay(no, amount, extra));
  for (const who of [A, B]) await who.call('adminPayoutApprove', { sid: SID, no, version: r.version, part: r.part });
  const paid = await C.call('adminPayoutPaid', { sid: SID, no, bankRef });
  await B.call('adminPayoutProof', { sid: SID, no, file: freshPdf(), part: paid.part });
  return paid;
}
/** An amount held back before 2.119.0, as the final part (or finishing it) saved it on the request and the contribution. paid: the family's total by then. */
const hold = (no, callId, amount, from, paid, finalPart) => { const heldBack = { amount, from, at: from, finalPart, cap: paid + amount };
  return seed({ [`societies/${SID}/requests/${no}`]: { heldBack }, [`societies/${SID}/calls/${callId}`]: { heldBack, paidSoFar: paid, paidAmount: paid } }, true); };
/** A made-up undone payment for a contribution, with its two ledger lines (in, and taken back out), so the ledger check holds. */
async function undone(pno, bp, callId, amount, at) {
  await seed({
    [`societies/${SID}/payments/${pno}`]: { no: pno, bp, amount, items: [callId], status: 'undone', applied: { paid: [callId] }, undoneAt: at, undoneBy: 'Admin B', undoneReason: 'Not on the bank statement', undoOwes: [callId] },
    [`societies/${SID}/ledger/pay-${pno}`]: { id: `pay-${pno}`, dir: 'in', kind: 'payment', amount, day: '2026-12-01', ref: pno, parts: { reg: 0, contrib: amount, ahead: 0, extra: 0 } },
    [`societies/${SID}/ledger/pay-${pno}-undo`]: { id: `pay-${pno}-undo`, dir: 'in', kind: 'payment', amount: -amount, day: '2026-12-02', ref: pno, parts: { reg: 0, contrib: -amount, ahead: 0, extra: 0 } },
  });
}

test.before(async () => {
  const docs = {
    [`societies/${SID}`]: { name: 'Held Test', regFee: 65, levy: 75, payout: 15000, maxMembers: 50, popiaVersion: '2026-11', supportOpen: true, owners: [E.a] },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.c}`]: { email: E.c, name: 'Admin C', role: 'full' },
    [`societies/${SID}/calls/L-0001`]: call('L-0001', 1550, 'C-0001', 2),
    [`societies/${SID}/calls/L-0002`]: call('L-0002', 250, 'C-0002', 2),
    [`societies/${SID}/calls/L-0003`]: call('L-0003', 1000, 'C-0003', 2),
    [`societies/${SID}/requests/C-0001`]: request('C-0001', 'L-0001', 'BP-0001'),
    [`societies/${SID}/requests/C-0002`]: request('C-0002', 'L-0002', 'BP-0002'),
    [`societies/${SID}/requests/C-0003`]: request('C-0003', 'L-0003', 'BP-0003'),
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '4821') },
  };
  for (let n = 1; n <= 34; n++) docs[`societies/${SID}/members/${member(n).bp}`] = member(n);
  await seed(docs);
  // 2.31.0: the final part and the release are capped at money seen in the bank: every member's payment has a bank line here
  // (made-up payments with their ledger entries; payoutcap.test.mjs tests the cap itself).
  const bps = (most) => Array.from({ length: most }, (_, i) => member(i + 1).bp);
  await bankIt(SID, 'L-0001', { bps: bps(6), amount: 1550 });
  await bankIt(SID, 'L-0002', { bps: bps(32), amount: 250 });
  await bankIt(SID, 'L-0003', { bps: bps(5), amount: 1000 });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(A, E.a); await signIn(B, E.b); await signIn(C, E.c);
  await A.call('adminSetPayoutApprovers', { sid: SID, emails: [E.a, E.b] });
  M.asMember((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821239101', code: '4821' })).token);
});

test('money already paid at the bank: R9,300 collected, nothing paid, collection open: an early part of R9,150 is recorded', async () => {
  // No keep-back on an early part: up to everything collected and confirmed.
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0001', 9301, { ask: ask() }))), /at most R9,300: R9,300 was collected/);
  const r = await A.call('adminPayoutPrepare', pay('C-0001', 9150, { ask: ask() }));
  assert.deepStrictEqual([r.part, r.final], [1, false]);
  for (const who of [A, B]) await who.call('adminPayoutApprove', { sid: SID, no: 'C-0001', version: r.version, part: 1 });
  // The reference of the payment made earlier at the bank; the paid date is when it is recorded (no date is typed).
  const paid = await C.call('adminPayoutPaid', { sid: SID, no: 'C-0001', bankRef: 'SAMPLE EFT 1012 2256' });
  assert.deepStrictEqual([paid.part, paid.final, paid.held, paid.paidSoFar], [1, false, 0, 9150]);
  const x = await req('C-0001');
  assert.deepStrictEqual([x.status, x.paidSoFar, x.parts[0].amount, x.parts[0].keep, x.heldBack], ['approved', 9150, 9150, 0, undefined]);
  await B.call('adminPayoutProof', { sid: SID, no: 'C-0001', file: freshPdf(), part: 1 });
});

test('R150 held back before 2.119.0: the request stays approved, and the family is not told of it', async () => {
  await seed({ [`societies/${SID}/calls/L-0001`]: { open: false, closedAt: ago(1) } }, true);
  // 2.78.0: the 7 days for To do, counted from the members (no roster yet) and from the roster: the same answer.
  const byMembers = await A.call('adminPayoutHeld', { sid: SID, nos: ['C-0001', 'C-0002'] });
  await A.call('adminRebuildRoster', { sid: SID });
  assert.deepStrictEqual(await A.call('adminPayoutHeld', { sid: SID, nos: ['C-0001', 'C-0002'] }), byMembers);
  assert.deepStrictEqual(Object.keys(byMembers.held), ['C-0001'], 'C-0002 is still collecting');
  assert.ok(Math.abs(byMembers.held['C-0001'].fromMs - ago(1).getTime()) < 60e3);
  // Since 2.119.0 the R150 that is left can be paid at once, and nothing is finished without it.
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0001', 151))), /final part can be at most R150: R9,300 was collected \(up to the limit\), and R9,150 was already paid to the family\.$/);
  assert.match(await errOf(A.call('adminPayoutFinish', { sid: SID, no: 'C-0001' })), /still money to pay to this family/);
  await hold('C-0001', 'L-0001', 150, ago(1), 9150, 0);
  const c = await callDoc('L-0001');
  assert.deepStrictEqual([c.paidAmount, c.heldBack.amount], [9150, 150], 'the thank-you does not wait for the release');
  // The family: what was sent, not "still contributing", and never the held amount.
  const mine = (await M.call('memberRequests', {})).requests.find((y) => y.no === 'C-0001');
  assert.deepStrictEqual([mine.status, mine.sent, mine.ended], ['approved', 9150, true]);
  assert.strictEqual((await client().call('requestStatus', { sid: SID, no: 'C-0001', cell: '0821239101' })).status, 'Approved. Money has been sent.');
  // The request stays approved: it cannot be disputed while the amount is held.
  assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no: 'C-0001', status: 'disputed' })), /stays approved/);
});

test('the held amount is not released before 7 days after collection ended; then it is, as one last payment', async () => {
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0001', 150))), /R150 held until \d{4}-\d{2}-\d{2}: released if no payment is undone/);
  const h = await A.call('adminPayoutHeld', { sid: SID, nos: ['C-0001'] });
  assert.ok(Math.abs(h.held['C-0001'].fromMs - ago(1).getTime()) < 60e3, 'from when collection ended (closed)');
  assert.strictEqual(h.held['C-0001'].lastUndoMs, 0);
  await seed({ [`societies/${SID}/requests/C-0001`]: { heldBack: { from: ago(8) } } }, true);
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0001', 151))), /release can be at most R150: R150 was held back/);
  const paid = await payPart('C-0001', 150, 'SAMPLE EFT RELEASE 1');
  assert.deepStrictEqual([paid.part, paid.release, paid.final, paid.paidSoFar], [2, true, false, 9300]);
  const x = await req('C-0001');
  assert.deepStrictEqual([x.status, x.paidAmount, x.parts.map((p) => p.amount), x.parts[1].release, x.heldBack.released.amount], ['paid', 9300, [9150, 150], true, 150]);
  assert.strictEqual((await callDoc('L-0001')).paidAmount, 9300);
  const e = await readDoc(`societies/${SID}/ledger/out-C-0001-p2`);
  assert.deepStrictEqual([e.amount, e.release, e.final], [150, true, false]);
  assert.match(e.note, /^Release of the held amount of the support for C-0001/);
});

test('three payments, R500 held back before 2.119.0, an undo restarts the 7 days and makes the release smaller; the release is a 4th payment', async () => {
  await payPart('C-0002', 3000, 'SAMPLE C2 P1', { ask: ask() });
  await payPart('C-0002', 3000, 'SAMPLE C2 P2', { ask: ask() });
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0002', 2000, { ask: ask() }))), /Two parts were already paid/);
  await seed({ [`societies/${SID}/calls/L-0002`]: { open: false, closedAt: ago(1) } }, true);
  // The final part: R8,000 − R6,000; nothing is held back. For less than that, it is one more part and the request stays open.
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0002', 2001))), /final part can be at most R2,000: .* R6,000 was already paid to the family\.$/);
  const fin = await payPart('C-0002', 1500, 'SAMPLE C2 FINAL');
  assert.deepStrictEqual([fin.part, fin.final, fin.held, fin.rest, fin.paidSoFar], [3, false, 0, 500, 7500]);
  assert.deepStrictEqual([(await req('C-0002')).status, (await callDoc('L-0002')).paidAmount], ['approved', undefined], 'the thank-you waits for the last payment');
  // An undo after collection ended: R250 less collected, and the 7 days start again from it.
  await hold('C-0002', 'L-0002', 500, ago(10), 7500, 3);
  await seed({ [`societies/${SID}/members/BP-0032`]: member(32, {}) });
  await undone('P-0902', 'BP-0032', 'L-0002', 250, ago(2));
  const h = await A.call('adminPayoutHeld', { sid: SID, nos: ['C-0002'] });
  assert.ok(Math.abs(h.held['C-0002'].lastUndoMs - ago(2).getTime()) < 60e3);
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0002', 250))), /R500 held until .*: released if no payment is undone/);
  await seed({ [`societies/${SID}/payments/P-0902`]: { undoneAt: ago(8) } }, true);
  // The release is the held R500 less the R250 undone, with no minimum; it is the 4th payment and does not count toward the 3.
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0002', 251))), /at most R250: R500 was held back, less R250 undone since collection ended/);
  const rel = await payPart('C-0002', 250, 'SAMPLE C2 RELEASE');
  assert.deepStrictEqual([rel.part, rel.release, rel.paidSoFar], [4, true, 7750]);
  const x = await req('C-0002');
  assert.deepStrictEqual([x.status, x.paidAmount, x.parts.map((p) => p.amount)], ['paid', 7750, [3000, 3000, 1500, 250]]);
  const L = await A.call('adminLedger', { sid: SID });
  assert.strictEqual(L.check.ok, true, JSON.stringify(L.check));
});

test('never a negative amount: the family already paid more than was finally collected; two admins close it at R0', async () => {
  await seed({ [`societies/${SID}/calls/L-0003`]: { open: false, closedAt: ago(9) } }, true);
  const fin = await payPart('C-0003', 4500, 'SAMPLE C3 FINAL'); // R5,000 collected
  assert.deepStrictEqual([fin.part, fin.rest, fin.held], [1, 500, 0]);
  await hold('C-0003', 'L-0003', 500, ago(9), 4500, 1);
  await seed({ [`societies/${SID}/members/BP-0005`]: member(5, { 'L-0001': 'paid', 'L-0002': 'paid' }) });
  await undone('P-0903', 'BP-0005', 'L-0003', 1000, ago(8));
  // R4,000 collected now, R4,500 paid: nothing to release (never −R500).
  assert.match(await errOf(A.call('adminPayoutPrepare', pay('C-0003', 1))), /Nothing is left to release/);
  assert.strictEqual((await A.call('adminPayoutFinish', { sid: SID, no: 'C-0003' })).asked, true);
  const f = await B.call('adminPayoutFinish', { sid: SID, no: 'C-0003' });
  assert.deepStrictEqual([f.finished, f.held], [true, 0]);
  const x = await req('C-0003');
  assert.deepStrictEqual([x.status, x.paidAmount, x.heldBack.released.amount, x.parts.length], ['paid', 4500, 0, 1]);
  assert.strictEqual(await readDoc(`societies/${SID}/ledger/out-C-0003-p2`), null, 'no bank payment, no ledger line');
});
