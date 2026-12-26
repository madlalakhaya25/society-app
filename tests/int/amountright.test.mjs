// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, fewer money tools, end to end through the real server. Put the amount right (less): admin A asks, A cannot confirm, admin B
// opens the bank line and confirms; the payment counts what the bank shows and the ledger adds up. Money in with no member (bank
// interest) is booked with Money out: a super admin asks, a different full admin approves, and the ledger has it. Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, codeHash, newSid, adminToken, errOf, freshPdf } from './helpers.mjs';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';

const SID = newSid('amountright');
const tag = SID.slice(-6);
const E = { s: `s-${tag}@test.local`, a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const SU = client(), A = client(), B = client(), M1 = client();
const S = `societies/${SID}`;
const doc = (p) => readDoc(`${S}/${p}`);
const KEY = 'L00000000000000e5';
const INT = (() => { const l = { d: '2026-11-30', in: 18.65, out: 0, fee: 0, bal: 1093.65, desc: 'INTEREST RECEIVED' }; return { ...l, key: lineKey(l) }; })();

test.before(async () => {
  await seed({
    [S]: { name: 'Amount Right Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.s] },
    [`${S}/admins/${E.s}`]: { email: E.s, name: 'Super Person', role: 'full', super: true },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Member1', surname: 'Rightamount', cell: '0821270001', status: 'active', joinedAt: new Date('2026-10-01'),
      regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [] },
    [`${S}/private/codes/members/BP-0001`]: { hash: await codeHash(SID, 'BP-0001', '1234') },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'New Person', openedAt: new Date('2026-11-30'), due: new Date(Date.now() + 5 * 864e5) },
    [`${S}/private/counters`]: { nextPay: 0 },
    [`${S}/stats/statements`]: { list: [{ from: '2026-11-01', to: '2026-12-20', opening: 0, closing: 2000 }] },
  });
  for (const [c, e] of [[SU, E.s], [A, E.a], [B, E.b]]) { c.asAdmin(await adminToken(e)); await c.call('adminActivate', {}); await c.call('adminAcceptPopia', { sid: SID, agree: true }); }
  M1.asMember((await M1.call('memberSignIn', { sid: SID, bp: 'BP-0001', cell: '0821270001', code: '1234' })).token);
});

test('less in the bank: A asks, A cannot confirm, B opens the line and confirms; the payment is what the bank shows', async () => {
  // R150 recorded and confirmed (R75 for L-0001, R75 paid ahead); the bank line shows R75.
  const p = await M1.call('submitPayment', { amount: 150, paidOn: '2026-12-01', method: 'EFT', file: freshPdf() });
  await SU.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' });
  // The slip was read as R75 (the setAmount rule: a slip that shows another amount stops it).
  await seed({ [`${S}/payments/${p.payNo}`]: { proofRead: { amounts: [75], dates: ['2026-12-01'], times: [], ref: '' } } }, true);
  await seed({
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-01', desc: 'BP0001 TEST', amount: 75, payNos: [p.payNo], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-01', desc: 'BP0001 TEST', in: 75, out: 0, fee: 0, bal: 75 },
  });
  assert.match(await errOf(A.call('adminAmountRight', { sid: SID, no: p.payNo, to: 160, why: 'The bank line shows more' })), /top-up/);
  assert.match(await errOf(A.call('adminAmountRight', { sid: SID, no: p.payNo, to: 75, why: '' })), /Say why/);
  const r = await A.call('adminAmountRight', { sid: SID, no: p.payNo, to: 75, why: 'The bank line shows R75' });
  assert.match(r.no, /^Q-\d{4}$/);
  assert.match(await errOf(A.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /You accepted/);
  assert.match(await errOf(B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no })), /Open the slip and the bank line/);
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'slip' });
  await B.call('adminProposalOpen', { sid: SID, no: r.no, what: 'line' });
  const done = await B.call('adminProposalDecide', { sid: SID, step: 'confirm', no: r.no });
  assert.strictEqual(done.results[0].status, 'confirmed');
  assert.strictEqual((await doc(`payments/${p.payNo}`)).amount, 75);
  assert.strictEqual((await doc('members/BP-0001')).calls['L-0001'], 'paid', 'what it paid stays paid');
  const mine = (await listDocs(`${S}/ledger`)).filter((e) => e.ref === p.payNo);
  assert.deepStrictEqual(mine.map((e) => e.amount).sort((x, y) => x - y), [-75, 150], 'the first entry stays; the difference is its own entry');
});

test('bank interest: booked with Money out by a super admin and a different full admin, in the ledger once', async () => {
  const { d, in: i, out, fee, bal, desc, key } = INT;
  await seed({ [`${S}/bankLines/${key}`]: { d, in: i, out, fee, bal, desc, key } });
  const s = await SU.call('adminBookOutSuggest', { sid: SID, rows: [{ kind: 'moneyIn', lineKey: key, amount: 18.65, reason: 'Bank interest, from the bank statement' }] });
  assert.strictEqual(s.saved.length, 1);
  const asked = await SU.call('adminBookOut', { sid: SID, reason: 'Interest on the November statement' });
  assert.match(await errOf(SU.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })), /You asked for this yourself/);
  const r = (await A.call('adminFixDecide', { sid: SID, no: asked.no, decision: 'confirmed' })).result;
  assert.strictEqual(r.totalIn, 18.65);
  const others = (await listDocs(`${S}/others`)).filter((o) => o.line === key);
  assert.deepStrictEqual(others.map((o) => [o.dir, o.amount, o.status]), [['in', 18.65, 'confirmed']]);
  assert.strictEqual((await doc(`statementLines/${key}`)).how, 'booked');
  const again = await SU.call('adminBookOutSuggest', { sid: SID, rows: [{ kind: 'moneyIn', lineKey: key, amount: 18.65, reason: 'Bank interest, from the bank statement' }] });
  assert.deepStrictEqual(again.skipped.map((x) => x.status), ['done'], 'booked once');
});
