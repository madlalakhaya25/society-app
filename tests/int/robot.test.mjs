// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Claude (the robot): reads, records from the bank statement and adds proofs (also to a confirmed payment with none); every forbidden action, and a wrong or missing
// key, is refused; what it does counts as done by the super admin it works for, so a different admin confirms it (the two-admin
// rule). Uses the local stack's public test key (robot.js). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';
import { LOCAL_TEST_KEY, ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('robot');
const NOSUPER = newSid('robotnosuper');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, b: `b-${tag}@test.local`, y: `y-${tag}@test.local` };
const S = client(), B = client(), Y = client(), R = client(), X = client();
const member = (n) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Robottest', cell: `082123600${n}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] });
const line = (n) => `02/12/2026 Payment Received: BP000${n} MEMBER${n} 75.00 ${1000 + n * 75}.00`;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Robot Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/admins/${E.y}`]: { email: E.y, name: 'Admin Y', role: 'full' },
    [`societies/${SID}/members/BP-0001`]: member(1),
    [`societies/${SID}/members/BP-0002`]: member(2),
    [`societies/${SID}/members/BP-0003`]: member(3),
    [`societies/${SID}/members/BP-0004`]: member(4),
    [`societies/${SID}/members/BP-0005`]: member(5),
    [`societies/${SID}/members/BP-0006`]: member(6),
    [`societies/${SID}/members/BP-0007`]: member(7),
    [`societies/${SID}/members/BP-0008`]: member(8),
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Made Up Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    [`societies/${NOSUPER}`]: { name: 'No Super', levy: 75, popiaVersion: '2026-11' },
    [`societies/${NOSUPER}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full', popia: { version: '2026-11' } },
  });
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(B, E.b); await signIn(Y, E.y);
  R.asRobot(LOCAL_TEST_KEY);
});

const doc = (p) => readDoc(`societies/${SID}/${p}`);

test('a wrong or missing key is refused', async () => {
  X.asRobot('this-is-not-the-robot-key-but-it-is-long-enough');
  const e1 = await X.call('adminOwed', { sid: SID, bp: 'BP-0001' }).catch((e) => e);
  assert.strictEqual(e1.code, 'unauthenticated');
  X.asRobot('');
  assert.strictEqual((await X.read({ path: `societies/${SID}` }).catch((e) => e)).code, 'unauthenticated');
  X.signOut();
  assert.strictEqual((await X.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-02', line: line(1) }).catch((e) => e)).code, 'unauthenticated');
  assert.strictEqual((await X.read({ path: `societies/${SID}/members/BP-0001` }).catch((e) => e)).code, 'permission-denied');
});

test('the robot reads what a full admin reads, but never private data', async () => {
  assert.strictEqual((await R.read({ path: `societies/${SID}/members/BP-0001` })).data.bp, 'BP-0001');
  const owed = await R.call('adminOwed', { sid: SID, bp: 'BP-0001' });
  assert.deepStrictEqual(owed.owed.map((o) => o.no), ['L-0001']);
  assert.ok((await R.call('adminRoster', { sid: SID, op: 'summary' })));
  assert.match(await errOf(R.read({ path: `societies/${SID}/private/counters` })), /insufficient permissions/);
  // In a society with no super admin the robot has nobody to work for: nothing at all.
  assert.match(await errOf(R.read({ path: `societies/${NOSUPER}` })), /insufficient permissions/);
  assert.match(await errOf(R.call('adminOwed', { sid: NOSUPER, bp: 'BP-0001' })), /works only for a super admin/);
});

test('the robot records from the bank statement as "Claude for <owner>"; the owner cannot confirm it, another full admin can', async () => {
  const r = await R.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-02', line: line(1), amounts: [75, 1075] });
  const p = await doc(`payments/${r.payNo}`);
  // Shown as Claude, but recorded in the owner's name for the two-admin rule (recordedVia says Claude did it).
  assert.deepStrictEqual([p.status, p.recordedBy, p.recordedVia, p.recordedByName, p.source, p.items], ['to-check', E.s, ROBOT_EMAIL, 'Claude for Sipho', 'statement', ['L-0001']]);
  assert.match(p.checks, /Recorded by Claude for Sipho from the bank statement \(BP number/);
  const logs = await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Recorded from the bank statement']] });
  assert.ok(logs.docs.some((x) => x.data.admin === 'Claude for Sipho' && x.data.email === E.s && x.data.via === ROBOT_EMAIL), 'in the log as Claude, for Sipho');
  // The robot never confirms or rejects, not even what it recorded.
  for (const decision of ['confirmed', 'rejected']) assert.match(await errOf(R.call('adminDecidePayment', { sid: SID, no: r.payNo, decision })), /Claude \(the robot\) cannot do this/);
  // Proof: added where there is none; never replaced by the robot.
  await R.call('adminPaymentProof', { sid: SID, no: r.payNo, file: freshPdf() });
  const withProof = await doc(`payments/${r.payNo}`);
  assert.ok(withProof.file);
  assert.strictEqual(withProof.proofAddedBy, 'Claude for Sipho');
  assert.match(await errOf(R.call('adminPaymentProof', { sid: SID, no: r.payNo, file: freshPdf() })), /only add a proof to a payment that has none/);
  // The super admin it works for cannot confirm it (it counts as recorded by them); another full admin can.
  assert.match(await errOf(S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /Claude recorded this payment for you/);
  assert.strictEqual((await doc(`payments/${r.payNo}`)).status, 'to-check', 'not confirmed by the owner');
  await B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  const done = await doc(`payments/${r.payNo}`);
  assert.deepStrictEqual([done.status, done.decidedBy], ['confirmed', 'Admin B']);
  // Once confirmed, the robot still never replaces the proof it added.
  assert.match(await errOf(R.call('adminPaymentProof', { sid: SID, no: r.payNo, file: freshPdf() })), /only add a proof to a payment that has none/);
});

test('the robot adds the statement proof to a payment another admin confirmed first; nothing else changes, and only once', async () => {
  // Recorded from the statement by Claude, confirmed by Admin B before any proof was attached (the owner's 13 payments).
  const r = await R.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0004', amount: 75, date: '2026-12-02', line: line(4), amounts: [75, 1300] });
  await B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  const before = await doc(`payments/${r.payNo}`);
  assert.deepStrictEqual([before.status, before.file || ''], ['confirmed', '']);
  const memberBefore = await doc('members/BP-0004');
  const added = await R.call('adminPaymentProof', { sid: SID, no: r.payNo, file: freshPdf() });
  assert.strictEqual(added.status, 'confirmed');
  const after = await doc(`payments/${r.payNo}`);
  assert.ok(after.file && /^[0-9a-f]{64}$/.test(after.fileHash));
  assert.deepStrictEqual([after.proofAddedBy, after.proofAddedByEmail, after.proofAddedVia], ['Claude for Sipho', E.s, ROBOT_EMAIL]);
  // Only the proof was added: the payment (status, amount, items, who decided) and the member (holds, credit, claims) are as before.
  const PROOF = ['file', 'fileHash', 'proofAddedBy', 'proofAddedByEmail', 'proofAddedVia', 'proofAddedAt'];
  const rest = (p) => JSON.stringify(Object.fromEntries(Object.entries(p).filter(([k]) => !PROOF.includes(k)).sort()));
  assert.strictEqual(rest(after), rest(before), 'nothing but the proof changed on the payment');
  assert.deepStrictEqual(await doc('members/BP-0004'), memberBefore, 'holds, credit and claims unchanged');
  const logs = await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Added the proof of a payment (confirmed)']] });
  assert.ok(logs.docs.some((x) => x.data.details === `${r.payNo} BP-0004` && x.data.admin === 'Claude for Sipho' && x.data.via === ROBOT_EMAIL));
  // A second try is refused: the payment has a proof now, and the robot never replaces one.
  assert.match(await errOf(R.call('adminPaymentProof', { sid: SID, no: r.payNo, file: freshPdf() })), /only add a proof to a payment that has none/);
  assert.strictEqual((await doc(`payments/${r.payNo}`)).file, after.file, 'the first proof stays');
  // Full admins are unchanged: no proof on a confirmed payment through this action (a super admin fixes one with a reason).
  assert.match(await errOf(Y.call('adminPaymentProof', { sid: SID, no: r.payNo, file: freshPdf() })), /only be added while the payment is waiting/);
});

test('a proof the robot adds counts as added by the owner: the owner cannot confirm that payment, another full admin can', async () => {
  // Admin B records cash with no proof; Claude adds the proof for Sipho. B recorded it and Sipho (through Claude) added the
  // proof, so neither may confirm it; a third full admin does.
  const r = await B.call('adminRecordCash', { sid: SID, bp: 'BP-0003', amount: 75, paidOn: '2026-12-02', allowDup: true });
  await R.call('adminPaymentProof', { sid: SID, no: r.payNo, file: freshPdf() });
  const p = await doc(`payments/${r.payNo}`);
  assert.deepStrictEqual([p.proofAddedBy, p.proofAddedByEmail, p.proofAddedVia], ['Claude for Sipho', E.s, ROBOT_EMAIL]);
  assert.match(await errOf(S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /Claude added the proof of this payment for you/);
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /You recorded this cash yourself/);
  assert.strictEqual((await doc(`payments/${r.payNo}`)).status, 'to-check');
  await Y.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  const done = await doc(`payments/${r.payNo}`);
  assert.deepStrictEqual([done.status, done.decidedBy], ['confirmed', 'Admin Y']);
});

test('the robot runs the money check: marks payments seen and saves lines, never over what a person saved, never taking one off', async () => {
  const a = await B.call('adminRecordCash', { sid: SID, bp: 'BP-0005', amount: 75, paidOn: '2026-12-02' });
  const b = await B.call('adminRecordCash', { sid: SID, bp: 'BP-0006', amount: 75, paidOn: '2026-12-02' });
  // A person marked b first (before 2.92.4, when a person still could: made up here): the robot leaves that mark as it is.
  assert.match(await errOf(Y.call('adminMarkSeen', { sid: SID, nos: [b.payNo], from: '2026-12-01', to: '2026-12-05' })), /taken away with "Save this check"/);
  await seed({ [`societies/${SID}/payments/${b.payNo}`]: { seenOnStatement: { at: new Date('2026-12-06'), from: '2026-12-01', to: '2026-12-05', by: 'Admin Y' } } }, true);
  const r = await R.call('adminMarkSeen', { sid: SID, nos: [a.payNo, b.payNo], from: '2026-12-01', to: '2026-12-05' });
  assert.strictEqual(r.marked, 1);
  const sa = (await doc(`payments/${a.payNo}`)).seenOnStatement, sb = (await doc(`payments/${b.payNo}`)).seenOnStatement;
  assert.deepStrictEqual([sa.robot, sa.by], [true, 'Claude for Sipho']);
  assert.deepStrictEqual([sb.robot, sb.by], [undefined, 'Admin Y']);
  assert.strictEqual((await doc(`payments/${a.payNo}`)).status, 'to-check', 'a note only: nothing else changed');
  // 2.92.6: Approvals reads Claude's marks waiting for a person with one filtered query (a dotted field in the store's where); Claude may not.
  const w = await Y.call('adminWaitingMoney', { sid: SID });
  assert.ok(w.seen.some((x) => x.no === a.payNo) && !w.seen.some((x) => x.no === b.payNo), JSON.stringify(w.seen));
  assert.strictEqual(w.counts.seen, w.seen.filter((x) => !x.mine).length);
  assert.match(await errOf(R.call('adminWaitingMoney', { sid: SID })), /Claude \(the robot\) cannot do this/);
  // Lines: the robot saves new ones, skips one a person saved, and can never take a line back off the list.
  const K1 = 'L00000000000000a1', K2 = 'L00000000000000a2';
  await Y.call('adminSettleLines', { sid: SID, lines: [{ key: K2, note: 'Kept by the fund (Admin Y)' }] });
  // 2.31.0: a line with no payment needs a reason from the fixed list (robotlines.js); a free note alone is refused, nothing saved.
  assert.match(await errOf(R.call('adminSettleLines', { sid: SID, lines: [{ key: K1, d: '2026-12-02', desc: 'Payment Received: BP0005', amount: 75, payNos: [a.payNo], bp: 'BP-0005' }, { key: K2, note: 'robot try' }] })),
    /Claude must give a reason from the list for a line without a payment \(L00000000000000a2\): bank-charges, interest/);
  assert.strictEqual(await doc(`statementLines/${K1}`), null, 'nothing saved');
  // 2.72.1 (the owner: "make claude suggest only"): a line with a payment is never tied by Claude. Not on a saved statement: nothing.
  const s0 = await R.call('adminSettleLines', { sid: SID, lines: [{ key: K1, d: '2026-12-02', desc: 'Payment Received: BP0005', amount: 75, payNos: [a.payNo], bp: 'BP-0005' }, { key: K2, reason: 'bank-charges', note: 'robot try' }] });
  assert.deepStrictEqual([s0.saved, s0.skipped, s0.notSaved, s0.suggested, s0.tied], [0, 1, 1, 0, 0]);
  assert.strictEqual(await doc(`statementLines/${K1}`), null, 'no tie');
  // On a saved statement (the line as Bank vs app keeps it): Claude's suggestion on the line, for two admins; still no tie.
  // (A date no deposit of the earlier tests has: a deposit with no key is the one line of its date and amount, banklines.js.)
  await seed({ [`societies/${SID}/bankLines/${K1}`]: { key: K1, d: '2026-12-17', in: 75, out: 0, fee: 0, bal: 1075, desc: 'Payment Received: BP0005' } });
  const s = await R.call('adminSettleLines', { sid: SID, lines: [{ key: K1, d: '2026-12-17', desc: 'Payment Received: BP0005', amount: 75, payNos: [a.payNo], bp: 'BP-0005', why: 'Same amount, BP-0005 in the reference' }] });
  assert.deepStrictEqual([s.saved, s.suggested, s.tied], [0, 1, 0], JSON.stringify(s));
  assert.strictEqual(await doc(`statementLines/${K1}`), null, 'still no tie');
  const sg = (await doc(`bankLines/${K1}`)).suggest;
  assert.deepStrictEqual([sg.payNos, sg.by, sg.why, sg.from], [[a.payNo], 'Claude for Sipho', 'Same amount, BP-0005 in the reference', undefined]);
  assert.strictEqual((await doc(`payments/${a.payNo}`)).status, 'to-check', 'nothing about the payment changed');
  const K3 = 'L00000000000000a3';
  await R.call('adminSettleLines', { sid: SID, lines: [{ key: K3, d: '2026-12-03', desc: 'MONTHLY FEE', amount: -7.5, reason: 'bank-charges', note: 'Monthly account fee' }] });
  const l3 = await doc(`statementLines/${K3}`);
  assert.deepStrictEqual([l3.reasonCode, l3.note, l3.robot], ['bank-charges', 'Bank charges or fees · Monthly account fee', true]);
  // The nightly money check lists it for a person to look at (numbers only).
  const mc = (await Y.call('adminMoneyCheck', { sid: SID, run: true })).check;
  assert.match(mc.checks.find((c) => c.id === 'robotLines').items.join('\n'), /Line 000000 · −R7\.50 on 2026-12-03: Bank charges or fees\. A person should look at it/);
  assert.strictEqual((await doc(`statementLines/${K2}`)).note, 'Kept by the fund (Admin Y)');
  assert.strictEqual((await R.call('adminSettleLines', { sid: SID, undo: K3 }).catch((e) => e)).code, 'permission-denied');
  assert.ok(await doc(`statementLines/${K3}`), 'still on the list');
});

test('every forbidden action is refused for the robot key', async () => {
  const r = await B.call('adminRecordCash', { sid: SID, bp: 'BP-0002', amount: 75, paidOn: '2026-12-02' });
  const no = r.payNo;
  const tries = {
    adminDecidePayment: { no, decision: 'confirmed' }, adminUndoPayment: { no, reason: 'robot try' }, adminCreditDecide: { no: 'K-0001', decision: 'confirmed' },
    adminPayoutPrepare: { requestNo: 'C-0001' }, adminPayoutWithdraw: { no: 'C-0001', version: 1 }, adminPayoutApprove: { requestNo: 'C-0001' }, adminPayoutPaid: { requestNo: 'C-0001' }, adminSetPayoutApprovers: { emails: [E.b] },
    adminRecordCash: { bp: 'BP-0003', amount: 75, paidOn: '2026-12-02' }, adminAddCredit: { bp: 'BP-0003', amount: -5, reason: 'robot try' },
    adminMember: { bp: 'BP-0003', op: 'details', data: { name: 'Changed', surname: 'Byrobot', cell: '0821111111' } }, adminAddMember: { name: 'Robot', surname: 'Added', cell: '0821111112' },
    adminFamily: { bp: 'BP-0003', op: 'addMany', persons: [] }, adminSetAdmin: { email: 'new@test.local', role: 'full', name: 'New' }, adminNewPin: { email: E.b },
    adminViewAs: { bp: 'BP-0003' }, adminFixPaidDate: { no, paidOn: '2026-12-01', reason: 'robot try' }, adminFixProof: { no, file: freshPdf(), reason: 'robot try' },
    adminMoveBankLine: { from: no, to: 'P-0001', reason: 'robot try' }, adminReopenPayment: { no, reason: 'robot try' }, adminSettleLines: { undo: 'pay-P-0001' },
    // 2.72.1: never ties, asks for a tie, takes one off or saves the statement the app ties from.
    adminAutoTie: {}, adminTiePutBack: { key: 'L00000000000000a1' }, adminSetAutoTie: { on: false, reason: 'robot try' }, adminSaveBankLines: { statement: {} }, adminCashFees: {}, adminSetCashFees: { on: true, reason: 'robot try' },
    adminFileLink: { path: `societies/${SID}/payments/${no}/x.pdf` }, submitPayment: { amount: 75 }, adminActivate: {},
    // One admin, one decision (2.6.0): the robot never claims a payment, takes one over, or clears a possible double.
    // The name check (2.17.0): the robot only reads. It never asks to reject, confirms, clears a name hold or rejects a request.
    adminNameHold: { no: 'C-0001', action: 'confirm' }, adminUpdateRequest: { no: 'C-0001', status: 'rejected' },
    adminChecking: { no }, adminDoubleKeep: { a: 'P-0001', b: no, note: 'robot try', line: '02/12/2026 robot try 75.00' }, adminDoubles: {},
    // 2.31.0: the second-admin queue, the money check and the payout cap are for people only.
    adminFixDecide: { no: 'F-0001', decision: 'confirmed' }, adminMoneyCheck: { run: true }, adminPayoutBanked: { no: 'C-0001' }, adminPayoutBankedAsk: { no: 'C-0001', reason: 'robot try' },
  };
  for (const [fn, data] of Object.entries(tries)) {
    const e = await R.call(fn, { sid: SID, ...data }).catch((x) => x);
    assert.strictEqual(e.code, 'permission-denied', `${fn} was not refused: ${e.message || JSON.stringify(e)}`);
  }
  assert.strictEqual((await doc(`payments/${no}`)).status, 'to-check', 'nothing changed');
  assert.ok(!(await doc(`payments/${no}`)).checking, 'not claimed by the robot');
  assert.strictEqual((await doc('members/BP-0003')).name, 'Member3');
  assert.strictEqual(await readDoc(`societies/${SID}/admins/new@test.local`), null);
});

test('robot suggestions: the queue, what it read kept as robotRead with nothing else changed, and a note on a pair that decides nothing', async () => {
  // A payment with a proof waiting for a check, a second R75 from the same member (a possible double, held), and a death report.
  const p1 = await B.call('adminRecordCash', { sid: SID, bp: 'BP-0007', amount: 75, paidOn: '2026-12-02', method: 'EFT', file: freshPdf() });
  const p2 = await B.call('adminRecordCash', { sid: SID, bp: 'BP-0007', amount: 75, paidOn: '2026-12-02', method: 'EFT', file: freshPdf(), allowDup: true });
  const c = await B.call('adminReportDeath', { sid: SID, bp: 'BP-0008', personId: 'main', dateOfDeath: '2026-11-20', claimant: 'Made Up Claimant', claimantCell: '0839990008', consent: true, file: freshPdf() });
  const key = [p1.payNo, p2.payNo].sort().join('+');

  const q = await R.call('adminRobotQueue', { sid: SID });
  const qp = q.payments.find((x) => x.no === p1.payNo), qr = q.requests.find((x) => x.no === c.requestNo), qx = q.pairs.find((x) => x.pair === key);
  assert.ok(qp && qr && qx, 'the payment, the request and the pair are in the queue');
  assert.deepStrictEqual([qp.amount, qp.bp], [75, 'BP-0007']);
  assert.match(await (await fetch(qp.proofs[0].url)).text(), /^%PDF-1\.4 test/, 'the proof downloads through its short link');
  assert.match(await (await fetch(qr.certificate.url)).text(), /^%PDF-1\.4 test/, 'the certificate downloads through its short link');
  assert.ok(!JSON.stringify(q).includes('Member7') && !JSON.stringify(q).includes('Robottest') && !JSON.stringify(q).includes('0821236007'), 'no names or cellphones');

  // What it read is kept on the payment; status, amount and items stay. A field it may not set is left out.
  const before = await doc(`payments/${p1.payNo}`);
  const s = await R.call('adminRobotSuggest', { sid: SID, kind: 'payment', no: p1.payNo, fields: { amount: 100, date: '2026-12-02', reference: 'BP0007', amountCaptured: 100, status: 'confirmed' }, confidence: 'high' });
  assert.deepStrictEqual(s.dropped.sort(), ['amountCaptured', 'status']);
  const after = await doc(`payments/${p1.payNo}`);
  assert.deepStrictEqual([after.status, after.amount, after.items], [before.status, before.amount, before.items], 'the robot cannot change the payment');
  assert.deepStrictEqual([after.robotRead.amount, after.robotRead.reference, after.robotRead.robot, after.robotRead.by], [100, 'BP0007', true, 'Claude for Sipho']);
  assert.match(await errOf(R.call('adminRobotSuggest', { sid: SID, kind: 'payment', no: p1.payNo, fields: { amount: 'R100' } })), /must be a number/);
  assert.ok(!(await R.call('adminRobotQueue', { sid: SID })).payments.some((x) => x.no === p1.payNo), 'read: off the queue');

  // The certificate: the ID only as its last 4 digits and the request hash; the request itself unchanged.
  await R.call('adminRobotSuggest', { sid: SID, kind: 'request', no: c.requestNo, fields: { idNumber: '8001015000086', names: 'Member8', surname: 'Robottest', certNo: 'B 1234567' }, confidence: 'medium' });
  const r = await doc(`requests/${c.requestNo}`);
  assert.deepStrictEqual([r.status, r.robotRead.idLast4, r.robotRead.certNo, r.idHash, r.certNo], ['pending', '0086', 'B1234567', undefined, undefined]);
  assert.ok(!JSON.stringify(r).includes('8001015000086'), 'the full ID number is not kept');

  // The note on the pair: the pair stays open with the note, and the held payment still cannot be confirmed.
  await R.call('adminRobotDoubleNote', { sid: SID, pair: key, text: 'Two different slips: different times on the pictures.', verdict: 'both-real' });
  const open = (await Y.call('adminDoubles', { sid: SID })).open.find((o) => o.key === key);
  assert.deepStrictEqual([open && open.robotNote.verdict, open && open.stops], ['both-real', [p2.payNo]]);
  assert.match(await errOf(Y.call('adminDecidePayment', { sid: SID, no: p2.payNo, decision: 'confirmed' })), /Decide on the Doubles page first/);
  assert.strictEqual((await doc(`payments/${p2.payNo}`)).status, 'to-check');
  // The robot still never confirms.
  assert.match(await errOf(R.call('adminDecidePayment', { sid: SID, no: p1.payNo, decision: 'confirmed' })), /Claude \(the robot\) cannot do this/);
  const logs = await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Robot note on a possible double']] });
  assert.ok(logs.docs.some((x) => x.data.details === `${key.replace('+', ' and ')}: both-real (advice only)` && x.data.via === ROBOT_EMAIL));
});

test('every robot call is kept for the full admins to see; the key never is', async () => {
  const calls = (await B.read({ parent: `societies/${SID}/robotCalls` })).docs.map((d) => d.data);
  assert.ok(calls.some((c) => c.fn === 'adminRecordFromStatement' && c.ok === true && /BP-0001 R75/.test(c.what)));
  assert.ok(calls.some((c) => c.fn === 'adminDecidePayment' && c.ok === false && c.code === 'permission-denied'));
  assert.ok(!JSON.stringify(calls).includes(LOCAL_TEST_KEY));
  const count = await readDoc(`societies/${SID}/private/robot`);
  assert.ok(count.count >= calls.filter((c) => c.ok).length, 'every allowed call was counted for the hourly limit');
});
