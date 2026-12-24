// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.78.0: confirming a payment answers at once. Everything about the money is saved before the answer; what the app only learns from it
// (who pays for whom) runs after it. A failure there is kept as a fault and the nightly run does what was missed. Real actions on the
// small in-memory store; every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env, afterAnswer } from '../../supabase/functions/api/lib/core.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { nightLearn, NIGHT_AFTER_MS } from '../../supabase/functions/api/lib/afterpay.js';
import { dailyCheck } from '../../supabase/functions/api/lib/daily.js';
import { canRead } from '../../supabase/functions/api/lib/reads.js';
import { memoryKey } from '../../supabase/functions/api/lib/payers.js';
import { opLabel } from '../../web/admin/adminnav.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), LATER = NOW + 3600e3;
const as = (data, email = 'two@test.local') => ({ auth: { token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) } });
const mem = (bp, name, surname) => ({ bp, name, surname, cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [], onHold: { since: ago(2), callId: 'L-0001', fromDue: true } });
const pay = (no, bp) => ({ no, bp, member: 'Test Member', amount: 75, items: ['L-0001'], status: 'to-check', receivedAt: ago(1), paidOn: ago(1).toISOString().slice(0, 10), recordedBy: 'one@test.local' });
const KEY = 'L00000000000000a1', payer = 'IMMEDIATE PAYMENT CAPITEC T INVENTEDSON';
let docs, broken, gate, after;
/** broken: reads and saves of these collections fail; gate: they wait for this promise. */
function world(name = ['Test', 'Member']) {
  docs = { [S]: { levy: 75, payout: 15000, popiaVersion: '1' }, [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, amount: 75, person: 'Test One', openedAt: ago(8), due: ago(3) },
    [`${S}/members/BP-0001`]: mem('BP-0001', ...name), [`${S}/payments/P-0001`]: pay('P-0001', 'BP-0001'),
    [`${S}/deposits/${KEY}`]: { status: 'assigned', payNo: 'P-0001', bp: 'BP-0001', amount: 75, desc: payer, date: ago(1).toISOString().slice(0, 10), lineKey: KEY } };
  broken = []; gate = null; after = [];
  const base = memDb(docs), stop = (path) => { if (broken.some((c) => path.includes(`/${c}`))) throw new Error('Database error 57014: statement timeout'); };
  const slow = (path, q) => new Proxy(q, { get: (t, k) => (k === 'get' ? async () => { if (gate && /\/payers$/.test(path)) await gate; stop(path); return t.get(); }
    : ['where', 'limit', 'page', 'orderBy'].includes(k) ? (...a) => slow(path, t[k](...a)) : t[k]) });
  env.db = { ...base, collection: (p) => slow(p, base.collection(p)),
    runTransaction: (fn) => base.runTransaction((tx) => fn({ ...tx, get: async (r) => { stop(r.path); return tx.get(r); } })) };
  env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {} };
  env.waitUntil = (p) => after.push(p);
}
test.afterEach(() => { env.waitUntil = null; });
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);
const decide = (no = 'P-0001', decision = 'confirmed') => adminDecidePayment(as({ no, decision }));
/** Everything that is money, a hold or a record of them. */
const money = () => structuredClone(Object.fromEntries(Object.entries(docs).filter(([k]) => /\/(members|payments|ledger|calls|credits|requests|stats|deposits)\//.test(k) || k === S)));
const logged = (action) => of('log').filter((l) => l.action === action);

test('the answer does not wait for the learning, and everything about the money is saved before it', async () => {
  world();
  let open; gate = new Promise((r) => { open = r; });
  const r = await decide(); // would never finish if the answer waited for the learning
  assert.strictEqual(r.ok, true);
  const then = money();
  assert.strictEqual(then[`${S}/payments/P-0001`].status, 'confirmed');
  assert.strictEqual(then[`${S}/ledger/pay-P-0001`].amount, 75);
  assert.deepStrictEqual([then[`${S}/members/BP-0001`].calls['L-0001'], then[`${S}/members/BP-0001`].onHold], ['paid', undefined]);
  assert.strictEqual(logged('Payment confirmed').length, 1);
  assert.deepStrictEqual([of('payerLinks').length, of('learnQueue').map((n) => n.no)], [0, ['P-0001']], 'only noted so far');
  open(); await Promise.all(after);
  assert.deepStrictEqual([of('payerLinks').length, Object.keys(docs[`${S}/payerMemory/${memoryKey('INVENTEDSON T')}`].bps), of('learnQueue')], [1, ['BP-0001'], []]);
  assert.deepStrictEqual(money(), then, 'nothing about the money moved after the answer');
});

test('without a platform that can work after the answer, the learning is done before it, as before', async () => {
  world(); env.waitUntil = null;
  await decide();
  assert.deepStrictEqual([of('payerLinks').length, of('learnQueue').length], [1, 0]);
  let ran = false; env.waitUntil = () => { throw new Error('not here'); };
  await afterAnswer(async () => { await new Promise((r) => { setTimeout(r, 20); }); ran = true; });
  assert.ok(ran, 'nor is it lost when the platform refuses it');
});

test('a failure after the answer is kept as a fault, the decision stands, and the nightly run learns what was missed', async () => {
  world(); broken = ['payers'];
  assert.strictEqual((await decide()).ok, true);
  await Promise.all(after);
  const f = of('errors');
  assert.deepStrictEqual(f.map((x) => [x.op, x.level, x.cause]), [['after:learn', 'fault', 'timeout']]);
  assert.ok(!/INVENTEDSON|Inventedson/.test(JSON.stringify(f)), 'no name in it');
  assert.deepStrictEqual([of('payerLinks').length, of('payerMemory').length, of('learnQueue').length], [0, 0, 1]);
  assert.strictEqual(docs[`${S}/payments/P-0001`].status, 'confirmed');
  const then = money();
  broken = [];
  assert.deepStrictEqual(await nightLearn('demo', NOW + NIGHT_AFTER_MS / 2), [], 'one that may still be at work is left');
  await dailyCheck(LATER);
  assert.deepStrictEqual([of('payerLinks').map((l) => [l.bp, l.status]), of('payerMemory').length, of('learnQueue').length], [[['BP-0001', 'suggested']], 1, 0]);
  assert.deepStrictEqual(logged('Payer learning caught up').map((l) => /^P-0001: .*No money changed$/.test(l.details)), [true]);
  assert.deepStrictEqual(money()[`${S}/members/BP-0001`], then[`${S}/members/BP-0001`]);
  assert.deepStrictEqual(money()[`${S}/ledger/pay-P-0001`], then[`${S}/ledger/pay-P-0001`]);
  await dailyCheck(LATER + DAY);
  assert.deepStrictEqual([logged('Payer learning caught up').length, of('payerLinks').length], [1, 1], 'nothing twice');
  assert.strictEqual(opLabel('after:learn'), 'Learning who paid, after a payment was decided');
});

test('the nightly run: one that still fails keeps its note and one fault, and does not stop the others', async () => {
  world(); broken = ['payers'];
  await decide(); await Promise.all(after);
  docs[`${S}/learnQueue/P-0000`] = { no: 'P-0000', key: 'k', by: 'Admin one', byEmail: '', at: ago(1) }; // a payment no longer there
  broken = ['payerMemory'];
  await assert.rejects(nightLearn('demo', LATER), /timeout/);
  assert.deepStrictEqual(of('learnQueue').map((n) => n.no), ['P-0001']);
  await dailyCheck(LATER);
  assert.ok(of('errors').some((x) => x.op === 'night:learn' && x.level === 'fault'));
  broken = [];
  assert.deepStrictEqual(await nightLearn('demo', LATER + DAY), ['P-0001']);
});

test('stopped halfway: the night finishes the own-name link; a payment undone meanwhile teaches nothing', async () => {
  world(['Themba', 'Inventedson']);
  broken = ['payers/']; // the suggestion is saved, then linking the payer fails
  await decide(); await Promise.all(after);
  assert.deepStrictEqual([of('payerLinks').map((l) => l.status), of('payers').length, of('errors').length], [['suggested'], 0, 1]);
  broken = [];
  await nightLearn('demo', LATER);
  assert.deepStrictEqual([of('payerLinks').map((l) => l.status), of('payers').map((p) => p.pays)], [['confirmed'], [['BP-0001']]]);
  world();
  let open; gate = new Promise((r) => { open = r; });
  await decide();
  await new Promise((r) => { setImmediate(r); }); // the learning has read the payment as confirmed and waits
  docs[`${S}/payments/P-0001`].status = 'undone';
  open(); await Promise.all(after);
  assert.deepStrictEqual([of('payerLinks').map((l) => l.status), of('learnQueue').length], [['withdrawn'], 0]);
});

test('a rejected payment takes back its suggestion after the answer; a newer decision keeps its own note', async () => {
  world();
  docs[`${S}/payerLinks/pl1`] = { key: 'pl1', bp: 'BP-0001', status: 'suggested', payer: { name: 'T INVENTEDSON', bank: 'CAPITEC' }, from: [{ kind: 'statement', pay: 'P-0001' }] };
  await decide('P-0001', 'rejected');
  await Promise.all(after);
  assert.deepStrictEqual([docs[`${S}/payerLinks/pl1`].status, docs[`${S}/payerLinks/pl1`].withdrawnWhy, of('learnQueue').length], ['withdrawn', 'P-0001 was rejected', 0]);
  assert.strictEqual(logged('Payer link withdrawn')[0].admin, 'Admin two', 'in the name of who decided');
  world();
  let open; gate = new Promise((r) => { open = r; });
  await decide();
  await new Promise((r) => { setImmediate(r); });
  docs[`${S}/learnQueue/P-0001`] = { ...docs[`${S}/learnQueue/P-0001`], key: 'newer' };
  open(); await Promise.all(after);
  assert.deepStrictEqual(of('learnQueue').map((n) => n.key), ['newer']);
});

test('no browser reads the notes', async () => {
  world();
  const token = { email: 'two@test.local', email_verified: true };
  assert.strictEqual(await canRead(token, `${S}/payments/P-0001`, docs[`${S}/payments/P-0001`]), true);
  assert.strictEqual(await canRead(token, `${S}/learnQueue/P-0001`, { no: 'P-0001' }), false);
});

test('2.78.0: the two-admin rule is as before: the admin who recorded it cannot confirm it, and a refused confirm saves and notes nothing', async () => {
  world();
  const before = money();
  await assert.rejects(adminDecidePayment(as({ no: 'P-0001', decision: 'confirmed' }, 'one@test.local')), /A different admin must confirm it/);
  await assert.rejects(adminDecidePayment(as({ no: 'P-0001', decision: 'confirmed' }, 'ONE@test.local')), /A different admin must confirm it/, 'whatever its capitals');
  docs[`${S}/payments/P-0001`].recordedVia = 'claude';
  await assert.rejects(adminDecidePayment(as({ no: 'P-0001', decision: 'confirmed' }, 'one@test.local')), /Claude recorded this payment for you/);
  delete docs[`${S}/payments/P-0001`].recordedVia;
  assert.deepStrictEqual(money(), before, 'nothing about the money moved');
  assert.deepStrictEqual([of('learnQueue').length, after.length, logged('Payment confirmed').length], [0, 0, 0], 'nothing noted, nothing left to run after');
  assert.strictEqual((await decide()).ok, true, 'a different admin confirms it');
  await Promise.all(after);
  assert.deepStrictEqual([docs[`${S}/payments/P-0001`].status, docs[`${S}/payments/P-0001`].decidedByEmail, of('learnQueue').length], ['confirmed', 'two@test.local', 0]);
});
