// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.30.0, the money safety release, against the real store: one bank line is one payment (two admins at once); R70 for one
// contribution ahead is R70 of credit; cents are kept; the credit history is kept past 20 lines; a money read that cannot read
// every row fails loudly; holds start at the member's own due time. All names, numbers and dates are made up.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, newSid, adminToken, errOf, listDocs, API } from './helpers.mjs';

const SID = newSid('m230');
const A = client(), B = client();
const tag = SID.slice(-6);
const EMAIL = { a: `a-${tag}@test.local`, b: `b-${tag}@test.local` };
const D = 864e5, H = 36e5, NOW = Date.now();
const member = (bp, extra) => ({ bp, name: 'Invented', surname: `Moneytest${bp.slice(-2)}`, cell: '0821230000', status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: {}, family: [], ...extra });
const oldLines = Array.from({ length: 20 }, (_, i) => ({ amount: 5, reason: `Made-up old line ${i + 1}`, by: 'Admin Old', at: new Date(Date.UTC(2026, 5, i + 1)) }));
// L-0001 opened 8 days ago, due 3 days ago: past due.
const DUE = NOW - 3 * D;

test.before(async () => {
  await seed({
    [`societies/${SID}`]: { name: 'Money Safety Test', regFee: 65, levy: 75, maxMembers: 30, popiaVersion: '2026-11', owners: [EMAIL.a] },
    [`societies/${SID}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full', super: true },
    [`societies/${SID}/admins/${EMAIL.b}`]: { email: EMAIL.b, name: 'Admin B', role: 'full' },
    [`societies/${SID}/calls/L-0001`]: { id: 'L-0001', open: true, person: 'Pretend Person', amount: 75, openedAt: new Date(NOW - 8 * D), due: new Date(DUE) },
    [`societies/${SID}/members/BP-0001`]: member('BP-0001', { calls: { 'L-0001': 'paid' } }),
    [`societies/${SID}/members/BP-0002`]: member('BP-0002', { calls: { 'L-0001': 'paid' } }),
    [`societies/${SID}/members/BP-0003`]: member('BP-0003', { calls: { 'L-0001': 'paid' }, credit: 0, creditLog: oldLines }),
    [`societies/${SID}/members/BP-0004`]: member('BP-0004'),
    // Holds: BP-0010 has not paid; BP-0011's payment reached the app a day before the due time and waits for a check; BP-0012 was
    // given extra time until yesterday.
    [`societies/${SID}/members/BP-0010`]: member('BP-0010'),
    [`societies/${SID}/members/BP-0011`]: member('BP-0011'),
    [`societies/${SID}/payments/P-0950`]: { no: 'P-0950', bp: 'BP-0011', amount: 75, items: ['L-0001'], plan: { paid: ['L-0001'], credit: 0 }, paidOn: '2026-12-01',
      method: 'EFT', status: 'to-check', receivedAt: new Date(DUE - D) },
    [`societies/${SID}/members/BP-0012`]: member('BP-0012', { extra: { 'L-0001': { until: new Date(NOW - D), days: 2, by: 'Admin A' } } }),
    [`societies/${SID}/private/counters`]: { nextBp: 12, nextPay: 0 },
  });
  for (const [who, email] of [[A, EMAIL.a], [B, EMAIL.b]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
});

const mem = (bp) => readDoc(`societies/${SID}/members/${bp}`);
const pay = (no) => readDoc(`societies/${SID}/payments/${no}`);
const ms = (v) => (v && v.$date ? Date.parse(v.$date) : 0);

test('the same bank line recorded by two admins at the same moment is one payment; the second is told its number', async () => {
  const line = '14/12/2026 BP0001 INVENTED MONEYTEST 75.00 2 075.00';
  const args = { sid: SID, bp: 'BP-0001', amount: 75, date: '2026-12-14', line, amounts: [75, 2075], items: ['ADV1'], allowDup: true };
  const both = await Promise.allSettled([A.call('adminRecordFromStatement', args), B.call('adminRecordFromStatement', args)]);
  const ok = both.filter((x) => x.status === 'fulfilled'), no = both.filter((x) => x.status === 'rejected');
  assert.strictEqual(ok.length, 1, 'one is saved');
  assert.strictEqual(no.length, 1, 'the other is refused');
  assert.match(no[0].reason.message, new RegExp(`already recorded as ${ok[0].value.payNo}`));
  const pays = await listDocs(`societies/${SID}/payments`, [['bp', '==', 'BP-0001']]);
  assert.strictEqual(pays.length, 1, 'one payment for the line');
  // And again later, from another download of the statement: still refused, with the number.
  assert.match(await errOf(A.call('adminRecordFromStatement', { ...args, line: '14/12/2026 BP0001 INVENTED 75.00 2 075.00' })), new RegExp(`already recorded as ${ok[0].value.payNo}`));
});

test('R70 for one contribution ahead is R70 of credit, not R75', async () => {
  const p = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0002', items: ['ADV1'], amount: 70, paidOn: '2026-12-14', method: 'Cash to an admin' });
  await B.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' });
  const m = await mem('BP-0002');
  assert.strictEqual(m.credit, 70);
  assert.deepStrictEqual([(await pay(p.payNo)).applied.credit, (await pay(p.payNo)).applied.roundup], [70, 0]);
  assert.deepStrictEqual((await readDoc(`societies/${SID}/ledger/pay-${p.payNo}`)).parts, { reg: 0, contrib: 0, ahead: 70, extra: 0 });
});

test('cents are kept: R75.50 from the statement is R75.50 on the payment and in the ledger; other money takes cents', async () => {
  const r = await A.call('adminRecordFromStatement', { sid: SID, bp: 'BP-0004', amount: 75.5, date: '2026-12-15', line: '15/12/2026 BP0004 INVENTED 75.50 2 150.50', amounts: [75.5, 2150.5] });
  assert.strictEqual((await pay(r.payNo)).amount, 75.5);
  await B.call('adminDecidePayment', { sid: SID, no: r.payNo, decision: 'confirmed' });
  const e = await readDoc(`societies/${SID}/ledger/pay-${r.payNo}`);
  assert.deepStrictEqual([e.amount, e.cents], [75.5, true]);
  assert.strictEqual((await mem('BP-0004')).calls['L-0001'], 'paid');
  const o = await A.call('adminOtherAdd', { sid: SID, dir: 'out', amount: 7.25, day: '2026-12-15', reason: 'Bank charges', bankRef: 'FEE' });
  await B.call('adminOtherDecide', { sid: SID, no: o.no, decision: 'confirmed' });
  assert.strictEqual((await readDoc(`societies/${SID}/ledger/oth-${o.no}`)).amount, 7.25);
  const l = await A.call('adminLedger', { sid: SID });
  assert.strictEqual(l.complete, true);
  assert.ok(l.check.ok, JSON.stringify(l.check));
});

test('the credit history is kept past 20 lines: every line is its own record, the member keeps the last 20', async () => {
  for (const [items, amount] of [[['ADV1'], 75], [['ADV2'], 150]]) {
    const p = await A.call('adminRecordCash', { sid: SID, bp: 'BP-0003', items, amount, paidOn: '2026-12-15', method: 'Cash to an admin' });
    await B.call('adminDecidePayment', { sid: SID, no: p.payNo, decision: 'confirmed' });
  }
  const m = await mem('BP-0003');
  assert.strictEqual(m.credit, 225);
  assert.strictEqual(m.creditLog.length, 20, 'the member keeps 20');
  assert.ok(!m.creditLog.some((e) => e.reason === 'Made-up old line 1'), 'the oldest fell off the member');
  const kept = await listDocs(`societies/${SID}/credits`, [['bp', '==', 'BP-0003']]);
  assert.strictEqual(kept.length, 22, '20 old lines copied, and both new ones');
  assert.ok(kept.some((e) => e.reason === 'Made-up old line 1' && e.copied));
  assert.ok(kept.some((e) => e.amount === 150 && e.balance === 225));
  // Repair tools > Credit history: nothing left to copy for this member; super admins only.
  assert.match(await errOf(B.call('adminCreditHistory', { sid: SID, dryRun: true })), /super admin/i);
  const dry = await A.call('adminCreditHistory', { sid: SID, dryRun: true });
  assert.strictEqual(dry.dryRun, true);
  const again = await listDocs(`societies/${SID}/credits`, [['bp', '==', 'BP-0003']]);
  assert.strictEqual(again.length, 22, 'a check saves nothing');
});

test('holds start at the member\'s own due time; a payment that reached the app before it keeps the member off hold', async () => {
  await A.call('adminRunHoldCheck', { sid: SID });
  const m10 = await mem('BP-0010'), m11 = await mem('BP-0011'), m12 = await mem('BP-0012');
  assert.strictEqual(m10.onHold.callId, 'L-0001');
  assert.strictEqual(ms(m10.onHold.since), DUE, 'from the due time, not when the check ran');
  assert.strictEqual(m10.onHold.fromDue, true);
  assert.ok(!m11.onHold, 'paid before the due time, waiting for a check: not on hold');
  assert.strictEqual(ms(m12.onHold.since), NOW - D, 'from the end of the extra time');
  // The 15-minute job needs the database's key.
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-key': 'not-the-key' }, body: JSON.stringify({ fn: 'holdCheck' }) });
  assert.strictEqual(r.status, 403);
});

test('a money read that cannot read every row fails loudly and shows no total', async () => {
  const S2 = newSid('m230cap');
  await seed({
    [`societies/${S2}`]: { name: 'Many Ledger Rows Test', regFee: 65, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [EMAIL.a] },
    [`societies/${S2}/admins/${EMAIL.a}`]: { email: EMAIL.a, name: 'Admin A', role: 'full' },
  });
  // 5,001 entries: past the database's 5,000-row limit for one read, so the ledger is read page by page.
  const rows = Object.fromEntries(Array.from({ length: 5001 }, (_, i) => {
    const id = `oth-T-${String(i + 1).padStart(5, '0')}`;
    return [`societies/${S2}/ledger/${id}`, { id, dir: 'in', kind: 'other', amount: 1, cents: true, day: '2026-12-01', ref: id }];
  }));
  const all = Object.entries(rows);
  for (let i = 0; i < all.length; i += 500) await seed(Object.fromEntries(all.slice(i, i + 500)));
  await A.call('adminActivate', {});
  await A.call('adminAcceptPopia', { sid: S2, agree: true });
  const l = await A.call('adminLedger', { sid: S2 });
  assert.deepStrictEqual([l.totals.count, l.totals.in, l.entries.length], [5001, 5001, 5001], 'every entry, past 5,000');
  // An entry the paged read cannot reach (no id): the page says so and shows no totals.
  await seed({ [`societies/${S2}/ledger/broken`]: { dir: 'in', kind: 'other', amount: 1, day: '2026-12-01' } });
  assert.match(await errOf(A.call('adminLedger', { sid: S2 })), /Only 5001 of 5002 ledger could be read\. Nothing was shown, so no total is wrong/);
});
