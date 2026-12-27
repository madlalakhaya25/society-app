// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: the nightly money check (nightcheck.js). It reads every money record, saves the result
// in stats/moneyCheck (counts and record numbers only), writes one log line, and full admins see it on To do and can run it now.
// Made-up data only, with deliberate breaks.
import test from 'node:test';
import assert from 'node:assert';
import { client, seed, readDoc, listDocs, newSid, adminToken, errOf, API, cronKey } from './helpers.mjs';

const SID = newSid('night');
const tag = SID.slice(-6);
const E = { a: `a-${tag}@test.local`, l: `l-${tag}@test.local` };
const A = client(), L = client();
const S = `societies/${SID}`;
const parts = (contrib) => ({ reg: 0, contrib, ahead: 0, extra: 0 });
const pay = (no, bp, extra = {}) => ({ no, bp, amount: 75, items: ['L-0001'], status: 'confirmed', paidOn: '2026-12-01', method: 'EFT', receivedAt: new Date('2026-12-01T08:00:00Z'),
  applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: parts(75) }, ...extra });
const member = (n, extra = {}) => ({ bp: `BP-000${n}`, name: `Member${n}`, surname: 'Nighttest', cell: `08212396${String(n).padStart(2, '0')}`, status: 'active', joinedAt: new Date('2026-10-01'),
  regFee: { status: 'paid' }, popia: { version: '2026-11' }, calls: { 'L-0001': 'paid' }, credit: 0, family: [], ...extra });

test.before(async () => {
  await seed({
    [S]: { name: 'Night Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' },
    [`${S}/admins/${E.l}`]: { email: E.l, name: 'Admin L', role: 'limited' },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, person: 'Late Person', requestNo: 'C-0001', openedAt: new Date('2026-11-30') },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0001', status: 'approved', callId: 'L-0001' },
    // Break 1 (ledger): P-0002 is confirmed but has no ledger entry. Break 2 (credit): BP-0003 shows R20 credit with no history.
    [`${S}/members/BP-0001`]: member(1), [`${S}/members/BP-0002`]: member(2), [`${S}/members/BP-0003`]: member(3, { calls: {}, credit: 20 }),
    [`${S}/payments/P-0001`]: pay('P-0001', 'BP-0001'), [`${S}/payments/P-0002`]: pay('P-0002', 'BP-0002'),
    [`${S}/ledger/pay-P-0001`]: { id: 'pay-P-0001', dir: 'in', kind: 'payment', amount: 75, cents: true, day: '2026-12-01', ref: 'P-0001', bp: 'BP-0001', parts: parts(75) },
    // Break 3 (bank): neither payment has a bank line, 18 days after it was paid. Break 4 (statement): the bank went up R500.
    [`${S}/stats/statements`]: { list: [{ from: '2026-12-01', to: '2026-12-10', opening: 1000, closing: 1500 }] },
    // Break 5 (twoOpen): a second contribution open for C-0001.
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, person: 'Late Person', requestNo: 'C-0001', openedAt: new Date('2026-12-01') },
    // Claude saved a bank charge as dealt with, with its reason: listed for a person to look at.
    [`${S}/statementLines/L00000000000000d1`]: { key: 'L00000000000000d1', d: '2026-12-02', desc: 'MONTHLY FEE', amount: -7.5, payNos: [], robot: true, reasonCode: 'bank-charges', note: 'Bank charges or fees', by: 'Claude for Admin' },
  });
  A.asAdmin(await adminToken(E.a)); await A.call('adminActivate', {}); await A.call('adminAcceptPopia', { sid: SID, agree: true });
  L.asAdmin(await adminToken(E.l)); await L.call('adminActivate', {}); await L.call('adminAcceptPopia', { sid: SID, agree: true });
});

const byId = (c) => Object.fromEntries(c.checks.map((x) => [x.id, x]));

test('full admins only; before it has run there is nothing to show', async () => {
  assert.match(await errOf(L.call('adminMoneyCheck', { sid: SID })), /Only full admins/);
  assert.deepStrictEqual(await A.call('adminMoneyCheck', { sid: SID }), { check: null });
});

test('"Run it now": each break is found, with record numbers only; saved and logged', async () => {
  const { check: c } = await A.call('adminMoneyCheck', { sid: SID, run: true });
  const x = byId(c);
  assert.deepStrictEqual(x.ledger.items, ['pay-P-0002: no ledger entry']);
  assert.deepStrictEqual(x.credit.items, ['BP-0003: credit R20, its credit history adds up to R0']);
  assert.deepStrictEqual(x.bank.items, ['P-0001 R75 paid 2026-12-01: confirmed but not seen in the bank', 'P-0002 R75 paid 2026-12-01: confirmed but not seen in the bank']);
  assert.deepStrictEqual(x.statement.items, ['2026-12-01 to 2026-12-10: the bank went up R500, the ledger up R75: R425 apart',
    'Known: 2 confirmed payments (R150) not seen in the bank yet']); // 2.48.0: how much of it is known
  assert.deepStrictEqual(x.twoOpen.items, ['C-0001: L-0001 and L-0002 are both open']);
  assert.deepStrictEqual(x.robotLines.items, ['Line 000000 · −R7.50 on 2026-12-02: Bank charges or fees. A person should look at it']);
  // 2.103.0: no backup is known for this society; every write so far went through the app's own way in, so none is listed.
  assert.deepStrictEqual([x.backup.items, x.outside.status, x.outside.items], [['No backup found'], 'ok', []]);
  // 2.55.0: help to finish; 2.55.8: early help; 2.55.13: no family paid more than collected, and part payments; 2.76.0: a stopped contribution.
  assert.deepStrictEqual([x.calls.status, x.fee.status, x.collected.status, x.boost.status, x.early.status, x.paidOut.status, x.parts.status, x.stopped.status], ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok']);
  assert.deepStrictEqual([c.failed, c.unchecked, c.passed, c.by, c.counts], [7, 0, 10, 'Admin A', { payments: 2, members: 3, entries: 1 }]);
  assert.ok(!/Member\d|Nighttest/.test(JSON.stringify(c)), 'never a name');
  const saved = await readDoc(`${S}/stats/moneyCheck`);
  assert.deepStrictEqual([saved.failed, saved.by], [7, 'Admin A']);
  const logs = (await listDocs(`${S}/log`)).filter((l) => l.action === 'Money check');
  assert.strictEqual(logs.length, 1);
  assert.match(logs[0].details, /^10 of 17 checks passed\. Failed: The money ledger matches payments, payouts, other money and refunds \(1\); .*One contribution per support request \(1\)/);
  // At most every 5 minutes: sooner gives the last one, and when it can run again.
  const again = await A.call('adminMoneyCheck', { sid: SID, run: true });
  assert.ok(again.again > Date.now());
  assert.strictEqual((await listDocs(`${S}/log`)).filter((l) => l.action === 'Money check').length, 1);
});

test('only full admins can read the saved result', async () => {
  assert.strictEqual((await A.read({ path: `${S}/stats/moneyCheck` })).data.failed, 7);
  assert.match(await errOf(L.read({ path: `${S}/stats/moneyCheck` })), /insufficient permissions/);
});

test('the midnight check runs it once a night, as System, after the hold check', async () => {
  const key = await cronKey();
  const run = () => fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-key': key }, body: JSON.stringify({ fn: 'dailyCheck' }) });
  await run();
  const first = await readDoc(`${S}/stats/moneyCheck`);
  assert.strictEqual(first.by, 'System');
  await run();
  assert.strictEqual((await readDoc(`${S}/stats/moneyCheck`)).at.$date || String((await readDoc(`${S}/stats/moneyCheck`)).at), first.at.$date || String(first.at), 'not twice in a night');
  assert.strictEqual((await listDocs(`${S}/log`)).filter((l) => l.action === 'Money check' && l.admin === 'System').length, 1);
});
