// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// End-to-end admin journeys against the local Supabase stack (made-up data only).
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, PDF, freshPdf, bothReal, bankIt } from './helpers.mjs';

const SID = newSid('admin');
const A = client(), B = client(), C = client(), M = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local`, c: `c-${tag}@test.local` };
const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); return who.call('adminActivate', {}); };
const roster = async () => (await readDoc(`societies/${SID}/stats/roster`)).list; // straight from the database: browsers cannot read it

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Admin Test Society', memberUrl: 'https://members.example.org', regFee: 65, levy: 65, maxMembers: 3, popiaVersion: '2026-11', supportOpen: true, owners: [EMAIL.a] },
    [`societies/${SID}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.b}`]: { email: EMAIL.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${EMAIL.c}`]: { email: EMAIL.c, name: 'Admin C', role: 'limited' },
    [`societies/${SID}/members/BP-0001`]: { bp: 'BP-0001', name: 'Thandi', surname: 'Testone', cell: '0821234567', status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'unpaid' }, popia: { version: '2026-11' }, calls: {}, family: [{ id: 'p1', name: 'Sipho Testone', role: 'next-of-kin', relationship: 'Son', addedAt: new Date('2026-11-01') }] },
    [`societies/${SID}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`societies/${SID}/private/counters`]: { nextBp: 0 }, // deliberately behind: BP-0001 already exists
  });
});

test('admins sign in with Google; privacy acceptance comes first; roster rebuilds', async () => {
  const r = await signIn(A, EMAIL.a);
  assert.deepStrictEqual(r.societies.map((s) => [s.sid, s.role, s.popiaOk, s.owner]), [[SID, 'full', false, true]]);
  assert.match(await errOf(A.call('adminRebuildRoster', { sid: SID })), /POPIA/);
  assert.match(await errOf(A.call('adminAcceptPopia', { sid: SID })), /tick the box/);
  await A.call('adminAcceptPopia', { sid: SID, agree: true });
  await signIn(B, EMAIL.b); await B.call('adminAcceptPopia', { sid: SID, agree: true });
  await signIn(C, EMAIL.c); await C.call('adminAcceptPopia', { sid: SID, agree: true });
  assert.strictEqual((await A.call('adminRebuildRoster', { sid: SID })).members, 1);
  const list = await roster();
  assert.strictEqual(list[0].bp, 'BP-0001');
  assert.strictEqual(list[0].g, 'A', 'the roster carries the messaging group for the admin filter');
  const soc = (await A.read({ path: `societies/${SID}` })).data;
  assert.strictEqual(soc.counts.active, 1, 'members can see society totals (no names) on their home page');
  await A.call('adminSetNotice', { sid: SID, text: 'Meeting on Sunday at 2pm' });
  assert.strictEqual((await A.read({ path: `societies/${SID}` })).data.notice.text, 'Meeting on Sunday at 2pm');
  await A.call('adminSetNotice', { sid: SID, text: '' });
  assert.strictEqual((await A.read({ path: `societies/${SID}` })).data.notice, null);
  assert.strictEqual(list[0].fa, false);
});

test('the member list stays on the server: browsers cannot read it, and screens ask adminRoster for what they show', async () => {
  assert.match(await errOf(A.read({ path: `societies/${SID}/stats/roster` })), /permissions/);
  assert.match(await errOf(C.read({ parent: `societies/${SID}/stats` })), /permissions/, 'not through a collection read either');
  const f = await A.call('adminRoster', { sid: SID, op: 'find', q: 'testone' });
  assert.deepStrictEqual([f.total, f.list.map((e) => e.bp)], [1, ['BP-0001']]);
  assert.ok(!('pc' in f.list[0]) && !('cr' in f.list[0]), 'paid contributions and credit stay on the server');
  assert.deepStrictEqual((await C.call('adminRoster', { sid: SID, op: 'find', q: 'x' })).list, [], 'one letter finds nothing');
  assert.strictEqual((await C.call('adminRoster', { sid: SID, op: 'summary' })).all, 1, 'limited admins get the numbers');
  assert.deepStrictEqual((await C.call('adminRoster', { sid: SID, op: 'quick', q: 'thandi' })).list.map((e) => e.bp), ['BP-0001']);
  assert.deepStrictEqual((await A.call('adminRoster', { sid: SID, op: 'list', kind: 'reg' })).list.map((e) => e.bp), ['BP-0001']);
  assert.deepStrictEqual((await A.call('adminRoster', { sid: SID, op: 'brief', bps: ['BP-0001', 'BP-0404'] })).list.map((e) => e.bp), ['BP-0001']);
  const slip = await A.call('adminRoster', { sid: SID, op: 'slip', text: 'Payment to Admin Test Society. Ref BP 1. Amount R65.00' });
  assert.deepStrictEqual(slip.list.map((x) => [x.bp, x.n]), [['BP-0001', 'Thandi']]);
  assert.match(await errOf(C.call('adminRoster', { sid: SID, op: 'reconcile', parsed: { lines: [] } })), /Only full admins/, 'the money check is for full admins');
  assert.ok((await A.call('adminRoster', { sid: SID, op: 'reconcile', parsed: { lines: [] } })).result.groups);
  assert.match(await errOf(A.call('adminRoster', { sid: SID, op: 'nope' })), /Unknown request/);
  assert.match(await errOf(M.call('adminRoster', { sid: SID, op: 'find', q: 'thandi' })), /sign in/i, 'not for members or anyone signed out');
});

test('payment: limited admin cannot confirm; full admin confirms; member becomes fully active', async () => {
  await seed({ [`societies/${SID}/members/BP-0001`]: { family: [{ id: 'p1', name: 'Sipho Testone', role: 'next-of-kin', relationship: 'Son', cell: '0839998888' }] } }, true);
  assert.ok((await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '083 999 8888', code: '1234' })).token, 'next of kin cellphone also signs in, as in the old app');
  const { token } = await M.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821234567', code: '1234' });
  M.asMember(token);
  const { payNo } = await M.call('submitPayment', { items: ['REG'], amount: 65, paidOn: '2026-11-19', method: 'EFT', file: { type: 'application/pdf', data: PDF } });
  assert.match(await errOf(C.read({ path: `societies/${SID}/payments/${payNo}` })), /permissions/, 'limited admins cannot read payments');
  assert.match(await errOf(C.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), /Only full admins/);
  const file = (await A.read({ path: `societies/${SID}/payments/${payNo}` })).data.file;
  assert.match(await errOf(C.call('adminFileLink', { sid: SID, path: file })), /Only full admins/);
  const link = await A.call('adminFileLink', { sid: SID, path: file });
  assert.strictEqual(await (await fetch(link.url)).text(), '%PDF-1.4 test', 'the uploaded slip opens through a short-lived link');
  const r = await A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  assert.ok(r.thanks.wa.startsWith('https://wa.me/27821234567'));
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), /already dealt with/);
  const list = await roster();
  assert.deepStrictEqual([list[0].fee, list[0].fa], ['paid', true]);
});

test('family: whoever keys in a change cannot approve it', async () => {
  const { approvalId } = await A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'add', person: { name: 'Ayanda', surname: 'Testone', relationship: 'Daughter' } });
  assert.match(await errOf(A.call('adminDecideApproval', { sid: SID, id: approvalId, approve: true })), /different admin/);
  await C.call('adminDecideApproval', { sid: SID, id: approvalId, approve: true });
  const m = (await A.read({ path: `societies/${SID}/members/BP-0001` })).data;
  assert.deepStrictEqual(m.family.map((p) => p.name), ['Sipho Testone', 'Ayanda Testone']);
  const req = await M.call('memberRequestAddPerson', { name: 'Lwazi', surname: 'Testone', relationship: 'Grandchild' });
  // 2.56.1: a rejection says why; the reason is kept on the change and in the log, for the admin who keyed it in.
  assert.match(await errOf(A.call('adminDecideApproval', { sid: SID, id: req.id, approve: false })), /Say why it is rejected/);
  assert.strictEqual((await readDoc(`societies/${SID}/approvals/${req.id}`)).status, 'waiting', 'nothing changed without a reason');
  await A.call('adminDecideApproval', { sid: SID, id: req.id, approve: false, reason: 'Listed twice' });
  const done = await readDoc(`societies/${SID}/approvals/${req.id}`);
  assert.deepStrictEqual([done.status, done.rejectedWhy], ['rejected', 'Listed twice']);
});

test('support request: approve opens a contribution; a different admin pays; the 5-day rule puts non-payers on hold', async () => {
  const { requestNo } = await M.call('submitRequest', { personId: 'p1', dateOfDeath: '2026-11-18', claimant: 'Thandi Testone', consent: true, file: { type: 'application/pdf', data: PDF } });
  assert.match(await errOf(C.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009087' })), /Only full admins/);
  assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved', idNumber: '8001015009087' })), /Phone the member/);
  assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009088' })), /13-digit ID/);
  const r0 = await readDoc(`societies/${SID}/requests/${requestNo}`);
  assert.strictEqual(typeof r0.passed, 'string', 'passed checks are stored for the organiser (their wording is covered by the unit tests)');
  assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009087' })), /surname and the first names/);
  // 2.17.0: names that do not match put the request on a name hold (never approved as it is); an admin who finds the names were
  // misread clears it with names that match (that admin may still give the first approval, never the final one).
  const held = await A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009087', certName: 'Peter Other' });
  assert.deepStrictEqual([held.held, (await readDoc(`societies/${SID}/requests/${requestNo}`)).status], [true, 'pending']);
  assert.match(held.text, /does not match/);
  assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009087', certName: 'Sipho Bongani Testone' })), /The names are on hold/);
  await A.call('adminNameHold', { sid: SID, no: requestNo, action: 'misread', certSurname: 'Testone', certNames: 'Sipho Bongani' });
  const ok = { sid: SID, no: requestNo, status: 'approved', phoned: true, idNumber: '8001015009087', certName: 'Sipho Bongani Testone' };
  assert.match(await errOf(A.call('adminUpdateRequest', ok)), /death certificate number/);
  // 2.7.0: the joining fee was confirmed after the date of death (a ✗): one admin writes why, a different full admin approves too.
  assert.match(await errOf(A.call('adminUpdateRequest', { ...ok, certNo: 'B 1234567' })), /1 warning\. Write why/);
  const first = await A.call('adminUpdateRequest', { ...ok, certNo: 'B 1234567', reason: 'Fee was paid in time, confirmed late' });
  assert.deepStrictEqual([first.second, first.callId], [true, undefined]);
  assert.match(first.warns.join(' '), /Joining fee was confirmed after the date of death/);
  const fa = (await readDoc(`societies/${SID}/requests/${requestNo}`));
  assert.deepStrictEqual([fa.status, fa.firstApproval.by, fa.firstApproval.certNo], ['pending', 'Admin A', 'B1234567']);
  assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved' })), /different full admin/);
  const { callId } = await B.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'approved' });
  assert.match(callId, /^L-\d{4}$/);
  const ap = await readDoc(`societies/${SID}/requests/${requestNo}`);
  assert.deepStrictEqual([ap.status, ap.approvedBy, ap.secondApprovalBy, ap.certNo, ap.idLast4], ['approved', 'Admin B', 'Admin B', 'B1234567', '9087']);
  const p1 = (await readDoc(`societies/${SID}/members/BP-0001`)).family.find((p) => p.id === 'p1');
  assert.strictEqual(p1.name, 'Sipho Bongani Testone', 'the list takes the names on the certificate');
  assert.strictEqual(p1.previousName, 'Sipho Testone');
  const opened = await readDoc(`societies/${SID}/calls/${callId}`);
  assert.strictEqual(opened.bp, 'BP-0001', 'the call knows the member for the group message');
  assert.strictEqual(Date.parse(opened.due.$date) - Date.parse(opened.openedAt.$date), 5 * 864e5, 'members have 5 days to pay (2.16.0)');
  assert.match(await errOf(B.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'paid', bankRef: 'X1', paidAmount: 10 })), /Pay the family/, 'paying goes through the approvers now');
  assert.match(await errOf(A.call('adminPayoutPrepare', { sid: SID, no: requestNo, amount: 10, paidTo: 'Thandi Testone', account: 'Capitec 1234567890' })), /choose who approves/);
  await A.call('adminSetPayoutApprovers', { sid: SID, emails: [EMAIL.a, EMAIL.b] });
  assert.match(await errOf(A.call('adminPayoutPrepare', { sid: SID, no: requestNo, amount: 10, paidTo: 'Thandi Testone', account: 'Capitec 1234567890' })), /Nothing can be paid to the family yet/, 'nothing collected yet, nothing to pay');

  // A member who has not paid registration does not owe the contribution, so is not put on hold (same rule as the admin counts).
  await seed({ [`societies/${SID}/members/BP-0090`]: { bp: 'BP-0090', name: 'Unpaid', surname: 'Testreg', cell: '0830000090', status: 'active', joinedAt: new Date('2026-10-01'), regFee: { status: 'unpaid', due: new Date(Date.now() + 5 * 864e5) }, calls: {}, family: [] } });
  // Later: it was due an hour ago, and it opened 8 days ago, so collection has ended (2.20.0: 7 days) and the family is paid at once.
  await seed({ [`societies/${SID}/calls/${callId}`]: { openedAt: new Date(Date.now() - 8 * 864e5), due: new Date(Date.now() - 36e5) } }, true);
  assert.strictEqual((await A.call('adminRunHoldCheck', { sid: SID })).onHold, 1);
  assert.ok((await readDoc(`societies/${SID}/members/BP-0001`)).onHold);
  assert.ok(!(await readDoc(`societies/${SID}/members/BP-0090`)).onHold, 'registration not paid: not on hold');
  await seed({ [`societies/${SID}/members/BP-0090`]: { status: 'left' } }, true);
  const { payNo } = await M.call('submitPayment', { items: [callId], amount: 65, paidOn: '2026-11-20', method: 'EFT', file: freshPdf() });
  // R65 again a day after the R65 registration: a possible double, so it waits until an admin decides on the Doubles page (2.6.0).
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), new RegExp(`^${payNo} may be the same money as P-\\d+ \\(BP-0001, R65: same amount\\)\\. Decide on the Doubles page first`));
  await bothReal(A, SID, payNo);
  await B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  assert.ok(!(await readDoc(`societies/${SID}/members/BP-0001`)).onHold, 'paying lifts the hold');
  // 2.20.1: R65 is left when collection ended (R500 or less): all of it is held back. Two full admins finish the final part, and
  // 7 days later (no payment undone) it is released to the family as one payment.
  assert.match(await errOf(B.call('adminPayoutPrepare', { sid: SID, no: requestNo, amount: 65, paidTo: 'Thandi Testone', account: 'Capitec 1234567890' })), /R65 is left: all of it is held back/);
  await B.call('adminPayoutFinish', { sid: SID, no: requestNo });
  assert.strictEqual((await A.call('adminPayoutFinish', { sid: SID, no: requestNo })).held, 65);
  assert.match(await errOf(B.call('adminPayoutPrepare', { sid: SID, no: requestNo, amount: 65, paidTo: 'Thandi Testone', account: 'Capitec 1234567890' })), /R65 held until/);
  await seed({ [`societies/${SID}/requests/${requestNo}`]: { heldBack: { from: new Date(Date.now() - 8 * 864e5) } } }, true);
  assert.match(await errOf(B.call('adminPayoutPrepare', { sid: SID, no: requestNo, amount: 100, paidTo: 'Thandi Testone', account: 'Capitec 1234567890' })), /at most R65/);
  const { version } = await B.call('adminPayoutPrepare', { sid: SID, no: requestNo, amount: 65, paidTo: 'Thandi Testone', account: 'Capitec 1234567890' });
  await A.call('adminPayoutApprove', { sid: SID, no: requestNo, version });
  await B.call('adminPayoutApprove', { sid: SID, no: requestNo, version });
  await bankIt(SID, callId, { nos: [payNo] }); // 2.31.0: the release is capped at money seen in the bank (payoutcap.test.mjs)
  await A.call('adminPayoutPaid', { sid: SID, no: requestNo, bankRef: 'CAPITEC-123' }); // B filled it in, so A records it paid
  assert.match(await errOf(A.call('adminUpdateRequest', { sid: SID, no: requestNo, status: 'rejected' })), /can no longer be changed/);
  const call = await readDoc(`societies/${SID}/calls/${callId}`);
  assert.deepStrictEqual([call.paidAmount, call.collected, call.contributors], [65, 65, 1], 'the call keeps what was collected and paid, for the note to members');
});

test('a person who died cannot be removed; removed people stay on record; an admin can report a death for the member', async () => {
  await seed({ [`societies/${SID}/members/BP-0001`]: { family: [
    { id: 'p1', name: 'Sipho Bongani Testone', role: 'next-of-kin', relationship: 'Son', deceasedAt: '2026-11-18' },
    { id: 'p2', name: 'Gogo Testone', role: 'dependent', relationship: 'Mother', addedAt: new Date('2026-11-01') },
    { id: 'p3', name: 'Cousin Testone', role: 'dependent', relationship: 'Cousin', addedAt: new Date('2026-11-01') }] } }, true);
  assert.match(await errOf(A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'remove', personId: 'p2', reason: 'She passed away last week' })), /Report a death/);
  await A.call('adminFamily', { sid: SID, bp: 'BP-0001', op: 'remove', personId: 'p3', reason: 'Asked to be taken off' });
  const m = await readDoc(`societies/${SID}/members/BP-0001`);
  assert.ok(!m.family.some((p) => p.id === 'p3'));
  assert.deepStrictEqual(m.removed.map((p) => [p.name, p.removedBy, p.reason]), [['Cousin Testone', 'Admin A', 'Asked to be taken off']]);
  assert.match(await errOf(A.call('adminReportDeath', { sid: SID, bp: 'BP-0001', personId: 'p2', dateOfDeath: '2026-11-20', claimant: 'Thandi Testone', file: { type: 'application/pdf', data: PDF } })), /Tick the box/);
  const r = await A.call('adminReportDeath', { sid: SID, bp: 'BP-0001', personId: 'p2', dateOfDeath: '2026-11-20', claimant: 'Thandi Testone', consent: true, file: { type: 'application/pdf', data: PDF } });
  const q = await readDoc(`societies/${SID}/requests/${r.requestNo}`);
  assert.strictEqual(q.keyedBy, 'Admin: Admin A');
  assert.strictEqual(q.person, 'Gogo Testone');
  assert.match(await errOf(C.call('adminReportDeath', { sid: SID, bp: 'BP-0001', personId: 'p2', dateOfDeath: '2026-11-20', claimant: 'X Y', consent: true, file: { type: 'application/pdf', data: PDF } })), /full admin|not an admin|Only full/);
});

test('cash: the admin who recorded it cannot confirm it', async () => {
  await seed({ [`societies/${SID}/calls/L-9000`]: { id: 'L-9000', open: true, person: 'Test Person', amount: 65, openedAt: new Date(), due: new Date(Date.now() + 5 * 864e5) } });
  // BP-0001 paid R65 in the test above, minutes ago: a possible double, so the admin is asked first and says "Save anyway".
  assert.match(await errOf(A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['L-9000'], amount: 65, paidOn: '2026-11-20' })), /Possible duplicate: BP-0001 already has P-\d+ for R65 \(from the member, less than an hour ago\)\. Same slip\?/);
  const { payNo } = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['L-9000'], amount: 65, paidOn: '2026-11-20', allowDup: true });
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), /different admin/);
  await bothReal(B, SID, payNo);
  await B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
});

test('EFT for a member: the admin adds the proof the member sent; without it nothing is saved', async () => {
  await seed({ [`societies/${SID}/calls/L-9001`]: { id: 'L-9001', open: true, person: 'Test Person Two', amount: 65, openedAt: new Date(), due: new Date(Date.now() + 5 * 864e5) } });
  assert.match(await errOf(A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['L-9001'], amount: 65, paidOn: '2026-11-21', method: 'EFT' })), /proof of payment/);
  const { payNo } = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['L-9001'], amount: 65, paidOn: '2026-11-21', method: 'EFT', file: { type: 'application/pdf', data: PDF }, allowDup: true });
  const p = await readDoc(`societies/${SID}/payments/${payNo}`);
  assert.strictEqual(p.method, 'EFT');
  assert.match(p.file, new RegExp(`payments/${payNo}/${payNo} BP-0001\\.pdf$`));
  assert.match(p.checks, /bank statement/);
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), /different admin/);
  await bothReal(B, SID, payNo);
  await B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
});

test('an advance confirmed after a contribution opened pays that contribution straight away', async () => {
  await seed({ [`societies/${SID}/calls/L-9002`]: { id: 'L-9002', open: true, person: 'Test Person Three', amount: 65, openedAt: new Date(), due: new Date(Date.now() + 5 * 864e5) } });
  const before = Number((await readDoc(`societies/${SID}/members/BP-0001`)).credit || 0);
  const { payNo } = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['ADV1'], amount: 65, paidOn: '2026-11-28', method: 'EFT', file: { type: 'application/pdf', data: PDF }, allowDup: true });
  // Paid ahead minutes after another R65: "Both are real" needs why and the bank line (2.6.0).
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), /becomes paid ahead within 3 days\)[^.]*\. Decide on the Doubles page first: "Both are real" with why and the bank line/);
  await bothReal(B, SID, payNo, '28/11/2026 BP0001 MEMBER 65.00');
  await B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  const m = await readDoc(`societies/${SID}/members/BP-0001`);
  assert.strictEqual(m.calls['L-9002'], 'credit');
  assert.strictEqual(Number(m.credit || 0), before);
  const used = (m.creditLog || []).filter((e) => e.reason === 'Used for L-9002');
  assert.strictEqual(used.length, 1, 'the use of credit is written to the credit history, with its date');
  assert.strictEqual(used[0].amount, -65);
});

test('duplicates: the same proof twice, or a contribution already paid, is caught before saving', async () => {
  const other = (tag) => Buffer.from(Buffer.from(PDF, 'base64').toString('binary') + `\n% ${tag}`, 'binary').toString('base64');
  const f1 = { type: 'application/pdf', data: other('dup-one') };
  // BP-0001 already has R65 payments from the tests above (minutes ago): a possible double, so the admin says "Save anyway".
  assert.match(await errOf(A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['ADV1'], amount: 65, paidOn: '2026-11-25', method: 'EFT', file: f1 })), /Possible duplicate: BP-0001 already has P-\d+ for R65 \(recorded by .+, less than an hour ago\)\. Same slip\?/);
  const first = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['ADV1'], amount: 65, paidOn: '2026-11-25', method: 'EFT', file: f1, allowDup: true });
  const fp = await readDoc(`societies/${SID}/payments/${first.payNo}`);
  assert.ok(fp.doubles.length >= 1, 'the possible doubles are kept on the payment for the admin who confirms it');
  assert.match(fp.checks, /Possible double of P-\d+ \(R65, recorded by /);
  assert.match(await errOf(A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['ADV1'], amount: 65, paidOn: '2026-11-26', method: 'EFT', file: f1 })), new RegExp(`Possible duplicate: this proof was already used for ${first.payNo}`));
  assert.match(await errOf(A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['ADV1'], amount: 65, paidOn: '2026-11-25', method: 'EFT', file: { type: 'application/pdf', data: other('dup-two') } })), /Possible duplicate: BP-0001 already has/);
  const again = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['ADV1'], amount: 65, paidOn: '2026-11-25', method: 'EFT', file: f1, allowDup: true });
  assert.ok(again.payNo, 'an admin can still save it after checking');
  assert.ok((await readDoc(`societies/${SID}/payments/${again.payNo}`)).doubles.some((d) => d.no === first.payNo));
  assert.match(await errOf(A.call('adminRecordCash', { sid: SID, bp: 'BP-0001', items: ['L-9001'], amount: 65, paidOn: '2026-11-27', method: 'Cash to an admin' })), /already paid L-9001/);
  for (const no of [first.payNo, again.payNo]) await B.call('adminDecidePayment', { sid: SID, no, decision: 'rejected' });
});

test('bank statement: a line with a BP number becomes a payment once (advance when nothing is owed)', async () => {
  await seed({ [`societies/${SID}/calls/L-9003`]: { open: false } }, true);
  for (const id of ['L-9000', 'L-9001', 'L-9002']) await seed({ [`societies/${SID}/calls/${id}`]: { open: false } }, true);
  const line = '27/11/2026 BP0001 THANDI TESTONE 65.00';
  // BP-0001 has another R65 waiting from earlier in this file: the admin saves it anyway after the warning.
  assert.match(await errOf(A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 65, date: '2026-11-27', line })), /Possible duplicate/);
  const r = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 65, date: '2026-11-27', line, allowDup: true });
  const p = await readDoc(`societies/${SID}/payments/${r.payNo}`);
  assert.deepStrictEqual([p.method, p.items.length, p.status], ['Bank deposit', 1, 'to-check']);
  assert.match(p.items[0], /^(ADV1|REG)$/, 'pays what is owed, otherwise an advance');
  assert.match(await errOf(A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 65, date: '2026-11-27', line, allowDup: true })), /already recorded/);
  await B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'rejected' });
});

test('new members get a sign-in link and choose their own code (2.29.0: the admin never sees it); the cap sends extras to the waiting list', async () => {
  const one = await A.call('adminAddMember', { sid: SID, name: 'Nomsa', surname: 'Testtwo', cell: '0830000001' });
  assert.strictEqual(one.bp, 'BP-0002', 'never reuses an existing BP number');
  assert.strictEqual(one.status, 'active');
  assert.match(one.invite, /^https:\/\/wa\.me\/27830000001/);
  assert.ok(!('code' in one), 'no secret code for the admin');
  const k = new URL(one.link).searchParams.get('k');
  const signIn = await M.call('memberLinkSignIn', { sid: SID, bp: one.bp, k, last4: '0001', newCode: '850362' });
  assert.ok(signIn.token);
  assert.ok((await M.call('memberSignIn', { sid: SID, bp: one.bp, cell: '0830000001', code: '850362' })).token, 'then the code they chose works');
  await A.call('adminAddMember', { sid: SID, name: 'Peter', surname: 'Testthree', cell: '0830000002' });
  const four = await A.call('adminAddMember', { sid: SID, name: 'Zanele', surname: 'Testfour', cell: '0830000003' });
  assert.strictEqual(four.status, 'waiting', 'cap of 3 reached');
  assert.match(await errOf(A.call('adminAddMember', { sid: SID, name: 'Nomsa', surname: 'Testtwo', cell: '0830000001' })), /already exists/);
});

test('join page when the main list is full: says so, shows how many wait, and gives the joiner their place and a code', async () => {
  const anon = client();
  const info = await anon.call('joinInfo', { sid: SID });
  assert.deepStrictEqual([info.full, info.max, info.waiting], [true, 3, 1]);
  const r = await anon.call('joinSociety', { sid: SID, name: 'Lerato', surname: 'Testwait', cell: '0830000044' });
  assert.deepStrictEqual([r.status, r.place], ['waiting', 2]);
  assert.match(r.code, /^\d{6}$/, '2.29.0: 6 digits, shown only to the person who joined');
  assert.ok((await M.call('memberSignIn', { sid: SID, bp: r.bp, cell: '0830000044', code: r.code })).token, 'a waiting joiner can sign in too');
  assert.strictEqual((await anon.call('joinInfo', { sid: SID })).waiting, 2);
});

test('only the owner manages admins; a removed admin loses access at once', async () => {
  assert.match(await errOf(B.call('adminSetAdmin', { sid: SID, email: EMAIL.c, role: null })), /owner/);
  // 2.56.1 (item 21 of the admin review): the page hides Admins and PINs from a full admin who is not the owner; the server refuses too.
  assert.match(await errOf(B.call('adminNewPin', { sid: SID, email: EMAIL.a })), /Only the society owner/);
  assert.match(await errOf(B.call('adminSetPayoutApprovers', { sid: SID, emails: [EMAIL.a, EMAIL.b] })), /Only the society owner/);
  assert.match(await errOf(B.call('adminSetCertMonths', { sid: SID, months: 12 })), /Only the society owner/);
  assert.match(await errOf(B.call('adminPopiaStats', { sid: SID })), /Only the society owner/);
  await A.call('adminSetAdmin', { sid: SID, email: EMAIL.c, role: null });
  assert.match(await errOf(C.call('adminDecideApproval', { sid: SID, id: 'x', approve: true })), /not an admin/);
});

test('registration fee: new active members get 7 days to pay; full admins can extend for everyone unpaid', async () => {
  await seed({ [`societies/${SID}`]: { maxMembers: 50 } }, true); // room on the main list after the cap test
  const before = Date.now();
  const r = await A.call('adminAddMember', { sid: SID, name: 'Dumisani', surname: 'Testsix', cell: '0830000077' });
  assert.strictEqual(r.status, 'active');
  const due = Date.parse((await readDoc(`societies/${SID}/members/${r.bp}`)).regFee.due.$date);
  assert.ok(Math.abs(due - (before + 7 * 864e5)) < 60e3);
  assert.match(await errOf(C.call('adminRegExtend', { sid: SID, days: 3 })), /Only full admins|not an admin/); // C was removed above
  const x = await A.call('adminRegExtend', { sid: SID, days: 3 });
  assert.ok(x.n >= 1);
  const due2 = Date.parse((await readDoc(`societies/${SID}/members/${r.bp}`)).regFee.due.$date);
  assert.strictEqual(due2 - due, 3 * 864e5);
  assert.ok((await roster()).find((e) => e.bp === r.bp).fd === due2);
  // 2.55.6: a member who is already late gets the days from today, not on top of a due time long past.
  await seed({ [`societies/${SID}/members/${r.bp}`]: { regFee: { status: 'unpaid', due: new Date(Date.now() - 30 * 864e5) } } }, true);
  await A.call('adminRegExtend', { sid: SID, days: 3 });
  assert.ok(Math.abs(Date.parse((await readDoc(`societies/${SID}/members/${r.bp}`)).regFee.due.$date) - (Date.now() + 3 * 864e5)) < 60e3);
});
