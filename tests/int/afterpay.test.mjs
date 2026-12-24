// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.78.0: a payment confirmed through the api: the money is saved when the answer comes, what the app learns from it follows by
// itself, and the nightly run does what was missed (a note left over). Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { client, adminToken, seed, readDoc, listDocs, newSid, errOf, API, cronKey } from './helpers.mjs';

const SID = newSid('afterpay'), S = `societies/${SID}`, tag = SID.slice(-6);
const E = { a: `afa-${tag}@test.local`, b: `afb-${tag}@test.local` };
const A = client(), B = client();
const pay = (no, bp, more = {}) => ({ no, bp, member: 'Test Member', amount: 75, items: ['L-0001'], status: 'to-check', receivedAt: new Date(), paidOn: '2026-12-02', recordedBy: E.a, ...more });
const mem = (bp) => ({ bp, name: 'Test', surname: `Member ${bp}`, status: 'active', regFee: { status: 'paid' }, calls: {}, credit: 0, family: [] });
const dep = (no, bp, desc) => ({ status: 'assigned', payNo: no, bp, amount: 75, desc, date: '2026-12-02' });
/** Waits for something the server does after its answer (at most 15 seconds). */
async function until(what, ready) {
  for (let i = 0; i < 60; i++) { if (await ready()) return; await new Promise((r) => { setTimeout(r, 250); }); }
  assert.fail(`never happened: ${what}`);
}

test.before(async () => {
  await seed({
    [S]: { name: 'After Pay Test', regFee: 0, levy: 75, maxMembers: 10, popiaVersion: '2026-11', owners: [E.a] },
    [`${S}/admins/${E.a}`]: { email: E.a, name: 'Admin A', role: 'full' }, [`${S}/admins/${E.b}`]: { email: E.b, name: 'Admin B', role: 'full' },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, amount: 75, person: 'Test Person', openedAt: new Date(Date.now() - 864e5), due: new Date(Date.now() + 4 * 864e5) },
    [`${S}/members/BP-0001`]: mem('BP-0001'), [`${S}/members/BP-0002`]: { ...mem('BP-0002'), calls: { 'L-0001': 'paid' } },
    [`${S}/payments/P-0001`]: pay('P-0001', 'BP-0001'), [`${S}/payments/P-0002`]: pay('P-0002', 'BP-0002', { status: 'confirmed' }),
    [`${S}/deposits/d1`]: dep('P-0001', 'BP-0001', 'IMMEDIATE PAYMENT CAPITEC T INVENTEDSON'), [`${S}/deposits/d2`]: dep('P-0002', 'BP-0002', 'IMMEDIATE PAYMENT CAPITEC N MADEUPSON'),
    [`${S}/learnQueue/P-0002`]: { no: 'P-0002', key: 'left-over', by: 'Admin B', byEmail: E.b, at: new Date(Date.now() - 864e5) },
  });
  for (const [who, email] of [[A, E.a], [B, E.b]]) { who.asAdmin(await adminToken(email)); await who.call('adminActivate', {}); await who.call('adminAcceptPopia', { sid: SID, agree: true }); }
});

test('confirming: the money is saved with the answer; the payer is learned after it; the same rules decide who may confirm', async () => {
  assert.match(await errOf(A.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' })), /different|recorded/i);
  assert.deepStrictEqual((await listDocs(`${S}/learnQueue`)).map((n) => n.no), ['P-0002'], 'a refused decision leaves no note');
  assert.strictEqual((await B.call('adminDecidePayment', { sid: SID, no: 'P-0001', decision: 'confirmed' })).ok, true);
  const [p, m, l] = [await readDoc(`${S}/payments/P-0001`), await readDoc(`${S}/members/BP-0001`), await readDoc(`${S}/ledger/pay-P-0001`)];
  assert.deepStrictEqual([p.status, m.calls['L-0001'], l.amount], ['confirmed', 'paid', 75]);
  await until('the note is gone', async () => !(await listDocs(`${S}/learnQueue`)).some((n) => n.no === 'P-0001'));
  assert.deepStrictEqual((await listDocs(`${S}/payerLinks`)).map((x) => [x.bp, x.status]), [['BP-0001', 'suggested']]);
  assert.deepStrictEqual([await readDoc(`${S}/members/BP-0001`), await readDoc(`${S}/ledger/pay-P-0001`)], [m, l], 'no money moved after the answer');
  assert.match(await errOf(B.read({ path: `${S}/learnQueue/P-0002` })), /permissions/);
});

test('the nightly run learns what was missed, once', async () => {
  const key = await cronKey();
  const night = async () => { const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-cron-key': key }, body: JSON.stringify({ fn: 'dailyCheck' }) }); await r.text(); assert.strictEqual(r.status, 200); };
  await night(); await night();
  assert.deepStrictEqual(await listDocs(`${S}/learnQueue`), []);
  assert.ok((await listDocs(`${S}/payerLinks`)).some((x) => x.bp === 'BP-0002'));
  assert.strictEqual((await listDocs(`${S}/log`)).filter((x) => x.action === 'Payer learning caught up').length, 1);
});
