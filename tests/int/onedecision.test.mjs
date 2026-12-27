// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// One admin, one decision (2.6.0): the 10-minute claim on a payment (a transaction: of two admins exactly one gets it), the owner's
// take-over with a reason, Confirm refused while another admin holds it or while a possible double is undecided, the 3-day rule
// (paid ahead right after a payment of about the same amount needs a reason and the bank line), a member's upload held but never
// refused, a picture fingerprint that never blocks, and Claude (the robot) unchanged. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, codeHash, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';
import { LOCAL_TEST_KEY, ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';

const SID = newSid('onedec');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const S = client(), A = client(), B = client(), R = client();
const cell = (n) => `08212370${String(n).padStart(2, '0')}`;
// Everyone has paid L-0002 already except BP-0007, so a second R75 becomes money paid ahead (the pattern behind the doubles).
const member = (n, extra) => ({ bp: `BP-00${String(n).padStart(2, '0')}`, name: `Member${n}`, surname: 'Onedectest', cell: cell(n), status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: { 'L-0002': 'paid' }, family: [], ...extra });
const bp = (n) => `BP-00${String(n).padStart(2, '0')}`;
const doc = (p) => readDoc(`societies/${SID}/${p}`);
const H = 36e5;
const members = {};
const asMember = async (n) => {
  if (!members[n]) { members[n] = client(); members[n].asMember((await members[n].call('memberSignIn', { sid: SID, bp: bp(n), cell: cell(n), code: '1234' })).token); }
  return members[n];
};
const upload = async (n, extra = {}) => (await asMember(n)).call('submitPayment', { amount: 75, paidOn: '2026-12-05', method: 'EFT', file: freshPdf(), ...extra });

test.before(async () => {
  const docs = {
    [`societies/${SID}`]: { name: 'One Decision Test', regFee: 65, levy: 75, maxMembers: 20, popiaVersion: '2026-11', owners: [E.s] },
    [`societies/${SID}/admins/${E.s}`]: { email: E.s, name: 'Sipho Super', role: 'full', super: true },
    [`societies/${SID}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`societies/${SID}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Made Up One', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    [`societies/${SID}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, person: 'Made Up Two', openedAt: new Date('2026-12-01'), due: new Date(Date.now() + 5 * 864e5) },
    [`societies/${SID}/private/counters`]: { nextPay: 0 },
  };
  for (let n = 1; n <= 11; n++) {
    docs[`societies/${SID}/members/${bp(n)}`] = member(n, n === 7 ? { calls: { 'L-0001': 'paid' } } : n === 10 ? { calls: { 'L-0001': 'paid', 'L-0002': 'paid' } } : {});
    docs[`societies/${SID}/private/codes/members/${bp(n)}`] = { hash: await codeHash(SID, bp(n), '1234') };
  }
  // BP-0007: L-0001 paid yesterday, L-0002 sent today (two deaths, the same R75): a possible double, decided with one tap.
  docs[`societies/${SID}/payments/P-0901`] = { no: 'P-0901', bp: 'BP-0007', amount: 75, items: ['L-0001'], status: 'confirmed', applied: { paid: ['L-0001'], credit: 0 }, paidOn: '2026-12-04', method: 'EFT', receivedAt: new Date(Date.now() - 24 * H) };
  docs[`societies/${SID}/payments/P-0902`] = { no: 'P-0902', bp: 'BP-0007', amount: 75, items: ['L-0002'], plan: { paid: ['L-0002'], credit: 0 }, status: 'to-check', paidOn: '2026-12-05', method: 'EFT', receivedAt: new Date() };
  // BP-0010: L-0001 confirmed two hours ago; Claude then records an R75 from the statement for the same member.
  docs[`societies/${SID}/payments/P-0903`] = { no: 'P-0903', bp: 'BP-0010', amount: 75, items: ['L-0001'], status: 'confirmed', applied: { paid: ['L-0001'], credit: 0 }, paidOn: '2026-12-05', method: 'EFT', receivedAt: new Date(Date.now() - 2 * H) };
  await seed(docs);
  const signIn = async (who, email) => { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); };
  await signIn(S, E.s); await signIn(A, E.a); await signIn(B, E.b);
  R.asRobot(LOCAL_TEST_KEY);
});

test('the claim: two admins open a payment at the same moment, exactly one gets it; the other cannot decide it for 10 minutes', async () => {
  const { payNo } = await upload(1);
  const [ra, rb] = await Promise.all([A.call('adminChecking', { sid: SID, no: payNo }), B.call('adminChecking', { sid: SID, no: payNo })]);
  assert.strictEqual([ra, rb].filter((r) => r.mine === true).length, 1, `exactly one claim: ${JSON.stringify([ra, rb])}`);
  const [holder, other, holderName] = ra.mine ? [A, B, 'Admin A'] : [B, A, 'Admin B'];
  const lost = ra.mine ? rb : ra;
  assert.strictEqual(lost.by, holderName, 'the other admin is told who has it');
  assert.ok(new Date(lost.until).getTime() > Date.now() + 9 * 60e3, 'for 10 minutes');
  const p = await doc(`payments/${payNo}`);
  assert.strictEqual(p.checking.by, holderName);
  for (const decision of ['confirmed', 'rejected']) {
    assert.match(await errOf(other.call('adminDecidePayment', { sid: SID, no: payNo, decision })), new RegExp(`${holderName} is checking this payment \\(since 0 min\\)\\. Ask them, or wait \\d+ min`));
  }
  assert.strictEqual((await doc(`payments/${payNo}`)).status, 'to-check');
  // Opening it again keeps it the holder's; the other is still told who has it.
  assert.ok((await holder.call('adminChecking', { sid: SID, no: payNo })).mine);
  assert.strictEqual((await other.call('adminChecking', { sid: SID, no: payNo })).by, holderName);
  // After 10 minutes the claim has run out: the other admin may confirm it.
  await seed({ [`societies/${SID}/payments/${payNo}`]: { checking: { by: holderName, email: holderName === 'Admin A' ? E.a : E.b, at: new Date(Date.now() - 11 * 60e3), until: new Date(Date.now() - 60e3) } } }, true);
  await other.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  assert.strictEqual((await doc(`payments/${payNo}`)).status, 'confirmed');
});

test('after 10 minutes another admin takes it over by opening it (logged); the owner may take over at any time, with a reason', async () => {
  const { payNo } = await upload(2);
  assert.ok((await A.call('adminChecking', { sid: SID, no: payNo })).mine);
  // Admin B cannot take it over early; only the owner (super admin) can, and only with a reason.
  assert.match(await errOf(B.call('adminChecking', { sid: SID, no: payNo, takeOver: true, reason: 'in a hurry' })), /Only a super admin can take a payment over/);
  assert.match(await errOf(S.call('adminChecking', { sid: SID, no: payNo, takeOver: true, reason: '' })), /Say why you are taking it over/);
  const t = await S.call('adminChecking', { sid: SID, no: payNo, takeOver: true, reason: 'Admin A is offline' });
  assert.deepStrictEqual([t.mine, t.tookOver], [true, true]);
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), /Sipho Super is checking this payment/);
  const logs = (await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Took over a payment']] })).docs.map((d) => d.data);
  assert.ok(logs.some((x) => x.admin === 'Sipho Super' && x.details === `${payNo} BP-0002 from Admin A, while they were still checking it: Admin A is offline`), JSON.stringify(logs));
  // Giving it back: only the holder's own claim is released.
  assert.ok(!(await A.call('adminChecking', { sid: SID, no: payNo, release: true })).released, 'Admin A cannot give back the owner\'s claim');
  assert.strictEqual((await S.call('adminChecking', { sid: SID, no: payNo, release: true })).released, true);
  // Given back: Admin A opens it again, and after 10 minutes Admin B takes it over by opening it.
  assert.ok((await A.call('adminChecking', { sid: SID, no: payNo })).mine);
  await seed({ [`societies/${SID}/payments/${payNo}`]: { checking: { by: 'Admin A', email: E.a, at: new Date(Date.now() - 12 * 60e3), until: new Date(Date.now() - 2 * 60e3) } } }, true);
  assert.ok((await B.call('adminChecking', { sid: SID, no: payNo })).mine);
  const logs2 = (await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Took over a payment']] })).docs.map((d) => d.data);
  assert.ok(logs2.some((x) => x.admin === 'Admin B' && x.details === `${payNo} BP-0002 from Admin A (their 10 minutes had run out)`));
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'rejected' })), /Admin B is checking this payment/);
  await B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  // A decided payment cannot be claimed any more.
  assert.ok(!(await A.call('adminChecking', { sid: SID, no: payNo })).mine);
});

test('2.25.0: a heartbeat keeps the claim; with none for 3 minutes another admin takes it ("the other admin was not active"), and a late heartbeat does not take it back', async () => {
  const { payNo } = await upload(11);
  const ms = (v) => Date.parse(v && v.$date ? v.$date : v);
  const path = `societies/${SID}/payments/${payNo}`;
  const o = await A.call('adminChecking', { sid: SID, no: payNo, live: true });
  assert.ok(o.mine && o.seen, JSON.stringify(o));
  // Admin B's heartbeat does not extend Admin A's claim; Admin B is told who has it.
  const before = (await doc(`payments/${payNo}`)).checking;
  const notB = await B.call('adminChecking', { sid: SID, no: payNo, beat: true });
  assert.deepStrictEqual([notB.mine, notB.by], [undefined, 'Admin A']);
  assert.deepStrictEqual((await doc(`payments/${payNo}`)).checking, before);
  // Admin A's heartbeat, 2 minutes after the last one: seen is now, until is seen + 3 minutes, and it is still Admin A's.
  await seed({ [path]: { checking: { by: 'Admin A', email: E.a, at: new Date(Date.now() - 5 * 60e3), seen: new Date(Date.now() - 2 * 60e3), until: new Date(Date.now() + 60e3) } } }, true);
  assert.ok((await A.call('adminChecking', { sid: SID, no: payNo, beat: true })).mine);
  const c = (await doc(`payments/${payNo}`)).checking;
  assert.ok(Math.abs(ms(c.seen) - Date.now()) < 60e3, 'seen is the server\'s time now');
  assert.strictEqual(ms(c.until) - ms(c.seen), 3 * 60e3);
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' })), /Admin A is checking this payment now \(active/);
  // Admin A walked away: no heartbeat for 4 minutes. Admin B takes it by opening it, and the log says why.
  await seed({ [path]: { checking: { by: 'Admin A', email: E.a, at: new Date(Date.now() - 7 * 60e3), seen: new Date(Date.now() - 4 * 60e3), until: new Date(Date.now() - 60e3) } } }, true);
  assert.ok((await B.call('adminChecking', { sid: SID, no: payNo, live: true })).mine);
  const logs = (await B.read({ parent: `societies/${SID}/log`, where: [['action', '==', 'Took over a payment']] })).docs.map((d) => d.data);
  assert.ok(logs.some((x) => x.admin === 'Admin B' && x.details === `${payNo} BP-0011 from Admin A (the other admin was not active)`), JSON.stringify(logs));
  // Admin A comes back: the heartbeat does not take it back, and says who is checking it now.
  const back = await A.call('adminChecking', { sid: SID, no: payNo, beat: true });
  assert.deepStrictEqual([back.mine, back.lost, back.text], [undefined, true, 'Admin B is checking this now.']);
  assert.strictEqual((await doc(`payments/${payNo}`)).checking.email, E.b);
  await B.call('adminDecidePayment', { sid: SID, no: payNo, decision: 'confirmed' });
  assert.strictEqual((await doc(`payments/${payNo}`)).status, 'confirmed');
});

test('a second copy that becomes paid ahead is held: Confirm waits for "Both are real" with why and the bank line', async () => {
  const first = await upload(3);
  // Admin A records the same R75 from the member's WhatsApp proof: asked first, then saved anyway, and held.
  assert.match(await errOf(A.call('adminRecordCash', { sid: SID, bp: 'BP-0003', amount: 75, paidOn: '2026-12-05' })), /Possible duplicate: BP-0003 already has/);
  const second = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0003', amount: 75, paidOn: '2026-12-05', allowDup: true });
  assert.deepStrictEqual([second.items, second.held], [['ADV1'], [first.payNo]]);
  const p = await doc(`payments/${second.payNo}`);
  assert.deepStrictEqual([p.held.pairs, p.held.line, p.held.kinds.sort()], [[first.payNo], true, ['double', 'second']]);
  assert.match(p.checks, new RegExp(`Held: decide on the Doubles page before confirming \\(${first.payNo}\\)`));
  // The first one is never held back by the second.
  await B.call('adminDecidePayment', { sid: SID, no: first.payNo, decision: 'confirmed' });
  const msg = await errOf(B.call('adminDecidePayment', { sid: SID, no: second.payNo, decision: 'confirmed' }));
  assert.match(msg, new RegExp(`^${second.payNo} may be the same money as ${first.payNo} \\(BP-0003, R75: same amount, becomes paid ahead within 3 days\\)\\. Decide on the Doubles page first: "Both are real" with why and the bank line`));
  // The Doubles page lists it, says what it holds back and that a bank line is needed.
  const x = (await B.call('adminDoubles', { sid: SID })).open.find((o) => o.key === [first.payNo, second.payNo].sort().join('+'));
  assert.deepStrictEqual([x.stops, x.line, x.kinds.includes('second')], [[second.payNo], true, true]);
  assert.match(await errOf(B.call('adminDoubleKeep', { sid: SID, a: first.payNo, b: second.payNo, note: '' })), /Say why both are real/);
  assert.match(await errOf(B.call('adminDoubleKeep', { sid: SID, a: first.payNo, b: second.payNo, note: 'Paid ahead with a second slip' })), /Copy the bank statement line/);
  await B.call('adminDoubleKeep', { sid: SID, a: first.payNo, b: second.payNo, note: 'Paid ahead with a second slip', line: '05/12/2026 BP0003 MEMBER3 75.00' });
  const c = await doc(`doubleChecks/${[first.payNo, second.payNo].sort().join('+')}`);
  assert.deepStrictEqual([c.decision, c.reason, c.line, c.by], ['both-real', 'Paid ahead with a second slip', '05/12/2026 BP0003 MEMBER3 75.00', 'Admin B']);
  // The two-admin rule still comes first for the admin who recorded it; another admin now confirms it.
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: second.payNo, decision: 'confirmed' })), /You recorded this cash yourself/);
  await B.call('adminDecidePayment', { sid: SID, no: second.payNo, decision: 'confirmed' });
  assert.strictEqual((await doc('members/BP-0003')).credit, 75);
});

test('a member\'s own upload that looks like a double is saved, never refused, and held until an admin decides', async () => {
  const first = await upload(4);
  const again = await upload(4, { paidOn: '2026-12-06' }); // another picture of the same money, a day later
  assert.strictEqual(again.held, true, 'saved and held');
  const mine = (await (await asMember(4)).read({ parent: `societies/${SID}/payments`, where: [['bp', '==', 'BP-0004']] })).docs.map((d) => d.data).find((x) => x.no === again.payNo);
  assert.deepStrictEqual([mine.status, mine.held, mine.doubles, mine.checks], ['to-check', true, undefined, undefined], 'the member\'s page can say it is being checked against the other; 2.55.6: not which one, or the notes');
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: again.payNo, decision: 'confirmed' })), /may be the same money as/);
  // Rejecting is always allowed: here the earlier one was the mistake. Rejecting it frees the later one.
  await A.call('adminDecidePayment', { sid: SID, no: first.payNo, decision: 'rejected', memberWhy: 'double', note: 'Made-up note for the admins' });
  const no1 = (await (await asMember(4)).read({ path: `societies/${SID}/payments/${first.payNo}` })).data;
  assert.deepStrictEqual([no1.status, no1.memberWhy], ['rejected', 'double']); assert.ok(!JSON.stringify(no1).includes('Made-up note'));
  await A.call('adminDecidePayment', { sid: SID, no: again.payNo, decision: 'confirmed' });
  assert.strictEqual((await doc(`payments/${again.payNo}`)).status, 'confirmed');
});

test('the same proof file on two members: the second waits; "Both are real" (one slip for two members) frees it', async () => {
  const file = freshPdf();
  const one = await upload(5, { file });
  const two = await upload(6, { file });
  assert.strictEqual(two.held, true);
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: two.payNo, decision: 'confirmed' })), /\(BP-0005, R75: same proof file\)/);
  const x = (await B.call('adminDoubles', { sid: SID })).open.find((o) => o.key === [one.payNo, two.payNo].sort().join('+'));
  assert.deepStrictEqual([x.a.bp, x.b.bp, x.sameFile, x.stops, x.line], ['BP-0005', 'BP-0006', true, [two.payNo], false]);
  assert.match(await errOf(B.call('adminDoubleKeep', { sid: SID, a: one.payNo, b: 'P-0901', note: 'Same slip' })), /not for the same member/, 'unrelated members are still refused');
  await B.call('adminDoubleKeep', { sid: SID, a: one.payNo, b: two.payNo, note: 'One R150 slip for mother and daughter' });
  await B.call('adminDecidePayment', { sid: SID, no: two.payNo, decision: 'confirmed' });
  assert.strictEqual((await doc(`payments/${two.payNo}`)).status, 'confirmed');
});

test('a picture fingerprint alone never holds a payment back', async () => {
  const a = await upload(8, { file: { ...freshPdf(), phash: 'aaaaaaaaaaaaaaaa' } });
  const b = await upload(9, { file: { ...freshPdf(), phash: 'aaaaaaaaaaaaaaab' } });
  const p = await doc(`payments/${b.payNo}`);
  assert.match(p.checks, new RegExp(`Slip picture looks like ${a.payNo}`), 'still a note for the admin');
  assert.ok(!p.held && !b.held, 'not held');
  await B.call('adminDecidePayment', { sid: SID, no: b.payNo, decision: 'confirmed' });
  assert.strictEqual((await doc(`payments/${b.payNo}`)).status, 'confirmed');
});

test('two deaths a day apart (L-0001 then L-0002, R75 each): one tap on the Doubles page, no bank line needed', async () => {
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: 'P-0902', decision: 'confirmed' })), /P-0902 may be the same money as P-0901 \(BP-0007, R75: same amount\)/);
  const x = (await B.call('adminDoubles', { sid: SID })).open.find((o) => o.key === 'P-0901+P-0902');
  assert.deepStrictEqual([x.stops, x.line, x.kinds], [['P-0902'], false, ['double']]);
  await B.call('adminDoubleKeep', { sid: SID, a: 'P-0901', b: 'P-0902', note: 'Two deaths, two payments' });
  await B.call('adminDecidePayment', { sid: SID, no: 'P-0902', decision: 'confirmed' });
  assert.strictEqual((await doc('members/BP-0007')).calls['L-0002'], 'paid');
});

test('Claude (the robot): its recording is held by the same rules, it counts as the owner\'s, and it can never claim, decide or clear', async () => {
  const line = '05/12/2026 Payment Received: BP0010 MEMBER10 75.00 2075.00';
  assert.match(await errOf(R.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0010', amount: 75, date: '2026-12-05', line, amounts: [75, 2075] })), /Possible duplicate/);
  const r = await R.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0010', amount: 75, date: '2026-12-05', line, amounts: [75, 2075], allowDup: true });
  const p = await doc(`payments/${r.payNo}`);
  assert.deepStrictEqual([p.recordedBy, p.recordedVia, p.items, p.held.pairs, p.held.line], [E.s, ROBOT_EMAIL, ['ADV1'], ['P-0903'], true]);
  for (const [fn, data] of [['adminChecking', { no: r.payNo }], ['adminChecking', { no: r.payNo, takeOver: true, reason: 'robot try' }], ['adminDecidePayment', { no: r.payNo, decision: 'confirmed' }],
    ['adminDoubleKeep', { a: 'P-0903', b: r.payNo, note: 'robot try', line }], ['adminDoubles', {}]]) {
    const e = await R.call(fn, { sid: SID, ...data }).catch((x) => x);
    assert.strictEqual(e.code, 'permission-denied', `${fn} was not refused`);
  }
  // The owner it works for still cannot confirm it (two-admin rule first); another admin cannot until the pair is decided.
  assert.match(await errOf(S.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /Claude recorded this payment for you/);
  assert.match(await errOf(B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' })), /may be the same money as P-0903/);
  await A.call('adminDoubleKeep', { sid: SID, a: 'P-0903', b: r.payNo, note: 'Member paid ahead', line });
  await B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  assert.deepStrictEqual([(await doc(`payments/${r.payNo}`)).status, (await doc('members/BP-0010')).credit], ['confirmed', 75]);
});
