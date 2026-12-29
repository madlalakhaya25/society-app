// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.120.0, "Final early payment" (finalearly.js): a family took the part it was paid as its last payment. A super admin asks, a different full
// admin approves; the request is closed as paid at that amount, on the day of that part. What is checked: both amounts of the dry run, that money
// that was here by that day never goes to helpers, that late money goes to them first and only once, who may do it, what stops it, and the words.
// Made-up names, numbers and data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminBoost, memberBoost, settleBoost } from '../../supabase/functions/api/lib/boost.js';
import { adminFinalEarly, finalBlock } from '../../supabase/functions/api/lib/finalearly.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminPayoutPrepare, adminPayoutFinish } from '../../supabase/functions/api/lib/payout.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { potLine } from '../../supabase/functions/api/lib/pot.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), NO = 'C-0001';
const bpOf = (n) => `BP-${String(n).padStart(4, '0')}`, pno = (n) => `P-${String(n).padStart(4, '0')}`;
let docs;
const as = (n) => (data) => ({ auth: { uid: n, token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', no: NO, ...data } });
const one = as('one'), two = as('two'), three = as('three');
const me = (n, data) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp: bpOf(n) } }, data });
const request = () => docs[`${S}/requests/${NO}`], call = () => docs[`${S}/calls/L-0001`], boost = () => docs[`${S}/boosts/${NO}`], member = (n) => docs[`${S}/members/${bpOf(n)}`];
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const see = (who = one) => adminFinalEarly(who({ op: 'see' }));
const ask = (more = {}, who = one) => adminFinalEarly(who({ op: 'ask', paid: 9000, how: 'voice', why: 'The family chose to take it as the final payment', ...more }));
const yes = (no, who = two) => adminFixDecide(who({ no, decision: 'confirmed' }));
const close = async () => (await yes((await ask()).no)).result;
const ledgerNow = () => JSON.stringify(Object.keys(docs).filter((k) => k.includes('/ledger/')).sort().map((k) => docs[k]));

/** 22 made-up members (BP-0021 is the family's); paid of them paid R750 each 12 days ago; one part of R9,000 was paid 11 days ago. */
function setup({ paid = 14, part = 9000 } = {}) {
  docs = { [S]: { levy: 75, payout: 15000, adminCount: 3, payoutApprovers: ['one', 'two'].map((n) => ({ email: `${n}@test.local`, name: n })) },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: true, amount: 750, person: 'Gogo Testing', requestNo: NO, openedAt: ago(14), due: ago(9), paidSoFar: part, partsPaid: 1 },
    [`${S}/requests/${NO}`]: { no: NO, bp: 'BP-0021', callId: 'L-0001', status: 'approved', person: 'Gogo Testing', claimant: 'Sipho Test',
      ...(part ? { parts: [{ n: 1, final: false, amount: part, paidTo: 'Sipho Test', account: 'FNB 62 0000 1111', bankRef: 'REF 1', paidAt: ago(11), proof: { file: 'p1.pdf' } }], paidSoFar: part } : {}) } };
  if (part) docs[`${S}/ledger/out-C-0001-p1`] = { id: 'out-C-0001-p1', dir: 'out', kind: 'payout', amount: part, ref: NO, callId: 'L-0001', part: 1, day: ago(11).toISOString().slice(0, 10) };
  for (const n of ['one', 'two', 'three']) docs[`${S}/admins/${n}@test.local`] = { name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, super: n === 'one', popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) } };
  for (let n = 1; n <= 22; n++) docs[`${S}/members/${bpOf(n)}`] = { bp: bpOf(n), name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, family: [], credit: 0, creditLog: [], calls: {},
    popia: { version: '1', acceptedAt: ago(30) }, popiaAt: ago(30), popiaVersion: '1' };
  for (let n = 1; n <= paid; n++) pays(n, ago(12));
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
/** A confirmed payment for the contribution, seen in the bank. */
function pays(n, came = new Date(), more = {}) {
  member(n).calls['L-0001'] = 'paid';
  docs[`${S}/payments/${pno(n)}`] = { no: pno(n), bp: bpOf(n), amount: 750, status: 'confirmed', items: ['L-0001'], applied: { paid: ['L-0001'], credit: 0, parts: { contrib: 750 } }, seenOnStatement: { at: came }, receivedAt: came, decidedAt: came, ...more };
}
/** Help to finish, started 5 days ago; each of ns gave amount from money paid ahead that was seen in the bank. */
function help(ns, amount = 30, more = {}) {
  const gifts = {}, at = ago(4), given = ns.length * amount;
  for (const n of ns) {
    const no = `P-1${String(n).padStart(3, '0')}`;
    docs[`${S}/payments/${no}`] = { no, bp: bpOf(n), amount, status: 'confirmed', items: ['ADV1'], applied: { paid: [], credit: amount }, seenOnStatement: { at }, receivedAt: at, decidedAt: at };
    member(n).creditLog = [{ amount, reason: `Paid R${amount} in advance (${no})`, ref: no, by: 'Admin two', at }, { amount: -amount, reason: `Help to finish L-0001 (${NO})`, by: `Member ${bpOf(n)}`, at: ago(3) }];
    gifts[bpOf(n)] = { amount, at: ago(3), via: 'credit' };
  }
  docs[S].boost = { on: true };
  docs[`${S}/boosts/${NO}`] = { no: NO, callId: 'L-0001', person: 'Gogo Testing', bp: 'BP-0021', short: 4500, asked: 20, each: 30, month: '2026-12', opensAt: ago(5), closesAt: new Date(Date.now() + 2 * DAY), at: ago(5), by: 'Admin one', gifts, given, givers: ns.length, back: {}, active: true, ...more };
  request().boost = { at: ago(5), each: 30, short: 4500, opensAt: ago(5), closesAt: new Date(Date.now() + 2 * DAY), given };
}
const credits = (ns) => ns.map((n) => member(n).credit);

test('the dry run shows both amounts: what was here and not paid out is the fund\'s, what came after goes to helpers first', async () => {
  setup(); help([1, 2, 3, 4]); pays(15); // R10,500 by the day of the part; R750 after it; R120 of help
  const d = await see();
  assert.deepStrictEqual([d.paid, d.parts, d.collected, d.before, d.notPaid, d.late, d.lateN, d.lateWaits], [9000, 1, 11250, 10500, 1500, 750, 1, 0]);
  assert.deepStrictEqual([d.help, d.givers, d.had, d.back, d.backN, d.more, d.fund], [120, 4, 0, 120, 4, 0, 2250]);
  assert.strictEqual(d.fund, 11250 + 120 - 9000 - 120, 'every rand is somewhere');
  const was = { ledger: ledgerNow(), paidAt: request().parts[0].paidAt };
  const r = await ask();
  assert.deepStrictEqual([r.waiting, request().status, credits([1, 2])], [true, 'approved', [0, 0]], 'nothing changes before it is approved');
  assert.strictEqual(docs[`${S}/fixes/${r.no}`].summary, 'Close C-0001 (L-0001) as paid at R9,000, the family\'s final payment. Not paid out: R1,500. Came in after it: R750, of which R120 goes back to helpers now. R2,250 stays with the society fund');
  assert.strictEqual((await see()).waiting, r.no);
  const { result } = await yes(r.no);
  assert.deepStrictEqual(result, { finalEarly: true, no: NO, paid: 9000, back: 120, backN: 4, fund: 2250 });
  const x = request();
  assert.deepStrictEqual([x.status, x.paidAmount, x.paidSoFar, x.parts.length, x.heldBack, x.finalEarly.how, x.finalEarly.reason], ['paid', 9000, 9000, 1, undefined, 'voice', 'The family chose to take it as the final payment']);
  assert.strictEqual(+x.paidAt, +was.paidAt, 'paid on the day of the last part, not today');
  assert.deepStrictEqual([call().paidAmount, +call().paidAt, call().finalEarly, call().open], [9000, +was.paidAt, true, true], 'the contribution stays open for members who still owe it');
  assert.strictEqual(ledgerNow(), was.ledger, 'no ledger entry');
  assert.deepStrictEqual(credits([1, 2, 3, 4, 5]), [30, 30, 30, 30, 0]);
  // Never twice, also when more late money comes in.
  assert.strictEqual((await settleBoost('demo', NO) || { added: 0 }).added, 0);
  pays(16); await settleBoost('demo', NO);
  assert.deepStrictEqual(credits([1, 2, 3, 4]), [30, 30, 30, 30]);
});

test('no late money: nothing goes to helpers, however much was not paid out; late money after it does, as far as it is seen in the bank', async () => {
  setup(); help([1, 2, 3, 4]);
  const d = await see();
  assert.deepStrictEqual([d.notPaid, d.late, d.back, d.more, d.fund], [1500, 0, 0, 120, 1620]);
  assert.strictEqual((await close()).back, 0);
  assert.deepStrictEqual(credits([1, 2, 3, 4]), [0, 0, 0, 0]);
  pays(15, new Date(), { seenOnStatement: null }); await settleBoost('demo', NO);
  assert.deepStrictEqual(credits([1, 2]), [0, 0], 'not seen in the bank yet');
  docs[`${S}/payments/${pno(15)}`].seenOnStatement = { at: new Date() }; await settleBoost('demo', NO);
  assert.deepStrictEqual(credits([1, 2, 3, 4]), [30, 30, 30, 30]);
});

test('a payment that reached the app before the last part but was confirmed after it is not late money', async () => {
  setup(); help([1, 2]);
  pays(15, ago(11.5), { decidedAt: ago(2) }); // here before the part was paid (11 days ago)
  const d = await see();
  assert.deepStrictEqual([d.before, d.notPaid, d.late, d.back], [11250, 2250, 0, 0]);
  await close();
  assert.deepStrictEqual(credits([1, 2]), [0, 0]);
  // A family paid the usual way keeps the rule it had: confirmed after its last payment is late.
  delete request().finalEarly; await settleBoost('demo', NO);
  assert.deepStrictEqual(credits([1, 2]), [30, 30]);
});

test('up to what each still has with this family: help moved away first is not given back here', async () => {
  setup(); help([1, 2, 3]);
  boost().gifts['BP-0001'] = { ...boost().gifts['BP-0001'], amount: 25, out: [{ amount: 5, to: 'C-0002', fix: 'F-0900', at: ago(1) }] };
  boost().gifts['BP-0002'] = { ...boost().gifts['BP-0002'], amount: 0, out: [{ amount: 30, to: 'C-0002', fix: 'F-0900', at: ago(1) }] };
  boost().given = 55; request().boost.given = 55; pays(15);
  assert.deepStrictEqual((({ help: h, givers, back, backN }) => [h, givers, back, backN])(await see()), [55, 2, 55, 2]);
  await close();
  assert.deepStrictEqual(credits([1, 2, 3]), [25, 0, 30]);
});

test('money given back pays what the helper still owes, and never more goes back than they gave', async () => {
  setup(); help([16], 800); pays(15); // BP-0016 gave R800 and still owes L-0001 (R750)
  const d = await see();
  assert.deepStrictEqual([d.late, d.back, d.more], [750, 750, 50]);
  await close();
  assert.deepStrictEqual([boost().back, member(16).calls['L-0001'], member(16).credit], [{ 'BP-0016': 750 }, 'credit', 0], 'it paid what they owed at once');
  // Their own R750 is now a late payment like any other, so the last R50 of what they gave goes back too; then nothing more, ever.
  for (let i = 0; i < 3; i++) await settleBoost('demo', NO);
  assert.deepStrictEqual([boost().back, member(16).credit], [{ 'BP-0016': 800 }, 50]);
});

test('who: a super admin asks, a different full admin approves, always two people, never their own family', async () => {
  setup();
  assert.match(await err(see(two)), /Only a super admin/);
  const r = await ask();
  assert.match(await err(yes(r.no, one)), /You asked for this yourself/);
  docs[S].superAlone = { on: true }; docs[`${S}/admins/one@test.local`].notMember = { by: 'one', at: ago(1) };
  assert.match(await err(yes(r.no, one)), /You asked for this yourself/, 'also while a super admin confirms alone');
  docs[`${S}/admins/two@test.local`].bp = 'BP-0021';
  assert.match(await err(yes(r.no)), /your own membership/i);
  assert.strictEqual(request().status, 'approved');
  assert.strictEqual((await yes(r.no, three)).done, true);
  setup(); docs[`${S}/admins/one@test.local`].bp = 'BP-0021';
  assert.match(await err(see()), /your own membership/i);
});

test('what stops it, when asked and again when approved', async () => {
  setup({ part: 0 }); assert.match(await err(see()), /Nothing was paid to this family yet/);
  setup(); request().payout = { version: 1, part: 2, amount: 1500 }; assert.match(await err(see()), /payment to this family is filled in/);
  setup(); request().parts[0].proof = null; assert.match(await err(see()), /Part 1's proof must be uploaded first/);
  setup(); request().heldBack = { amount: 500, from: ago(2) }; assert.match(await err(see()), /held back for this family/);
  setup(); delete request().parts[0].paidAt; assert.match(await err(see()), /not known/);
  setup({ paid: 12 }); Object.assign(call(), { open: false, closedAt: ago(5) }); assert.match(await err(see()), /already received everything/);
  assert.match(finalBlock({ status: 'paid' }), /not finished yet/);
  for (const data of [{ no: NO, from: 'C-0002' }, { no: 'C-0002', from: NO }]) { // help on its way to or from the family
    setup(); docs[`${S}/fixes/F-0900`] = { no: 'F-0900', kind: 'moveHelp', status: 'to-check', data };
    assert.match(await err(see()), /waiting to be moved or added \(F-0900/);
  }
  setup(); assert.match(await err(ask({ how: '' })), /how the family was told/); assert.match(await err(ask({ why: '' })), /Say why/); assert.match(await err(ask({ paid: 8000 })), /changed/);
  let r = await ask(); docs[`${S}/fixes/F-0900`] = { no: 'F-0900', kind: 'moveHelp', status: 'to-check', data: { no: 'C-0002', from: NO } };
  assert.match(await err(yes(r.no)), /waiting to be moved/); delete docs[`${S}/fixes/F-0900`];
  request().payout = { version: 1, part: 2, amount: 1500 }; assert.match(await err(yes(r.no)), /is filled in/); request().payout = null;
  request().parts.push({ n: 2, amount: 1000, paidAt: ago(1), proof: { file: 'p2.pdf' } }); request().paidSoFar = 10000;
  assert.match(await err(yes(r.no)), /Another payment was made/);
  assert.deepStrictEqual([request().status, call().paidAmount], ['approved', undefined]);
});

test('it works with help to finish open, stopped or closed, with further payments stopped, and with none; no payment and no help after it', async () => {
  for (const more of [{}, { stopped: { at: ago(1), by: 'Admin one', why: 'Test' } }, { closesAt: ago(1) }, null]) {
    setup(); if (more) help([1, 2], 30, more);
    request().partsStop = { stopped: true, ask: { op: 'restart', by: 'Admin two', byEmail: 'two@test.local', at: ago(1), reason: 'Test' } };
    await close();
    assert.deepStrictEqual([request().status, request().partsStop.ask], ['paid', null]);
    assert.match(await err(adminPayoutPrepare(one({ amount: 1500, paidTo: 'Sipho Test', account: 'FNB 62 0000 1111' }))), /Only an approved request can be paid/);
    assert.match(await err(adminPayoutFinish(two({}))), /changed this request/);
    assert.match(await err(see()), /not finished yet/);
    if (more) assert.deepStrictEqual((await memberBoost(me(5, { op: 'see' }))).asks, []);
  }
  // Open until now: the member was asked, and is not any more.
  setup(); help([1]); assert.strictEqual((await memberBoost(me(5, { op: 'see' }))).asks.length, 1);
  await close(); assert.deepStrictEqual((await memberBoost(me(5, { op: 'see' }))).asks, []);
  assert.match(await err(memberBoost(me(5, { op: 'give', no: NO }))), /closed/);
  assert.match(await err(adminBoost(one({ op: 'start' }))), /Only an approved request/);
});

test('approving it again after the server stopped: closed once, and the helpers get theirs', async () => {
  setup(); help([1, 2]); pays(15);
  const r = await ask(); await yes(r.no);
  const paidAt = +request().paidAt, back = { ...boost().back };
  Object.assign(docs[`${S}/fixes/${r.no}`], { status: 'running', runAt: ago(1), runBy: 'Admin two' });
  assert.strictEqual((await adminFixDecide(two({ no: r.no, decision: 'confirmed', again: true }))).done, true);
  assert.deepStrictEqual([+request().paidAt, boost().back, credits([1, 2])], [paidAt, back, [30, 30]]);
});

test('the nightly check has nothing new to say, and the boost pot does not take what the family left for the fund', async () => {
  setup(); help([1, 2]); pays(15);
  docs[`${S}/stats/storage`] = { backupAt: new Date() };
  const bad = async () => (await runMoneyCheck('demo')).checks.filter((c) => c.status !== 'ok').map((c) => [c.id, c.items]);
  const before = await bad(); await close();
  assert.deepStrictEqual(await bad(), before);
  assert.strictEqual(potLine({ collected: 11250 }, request(), 15000).extra, 0);
  assert.strictEqual(potLine({ collected: 15750 }, request(), 15000).extra, 750, 'above the limit as before');
});

test('the family reads that it was the final payment, and no other amount, reason or name', async () => {
  setup(); await close();
  const v = rules.memberRequestView(request(), call());
  assert.deepStrictEqual([v.status, v.amount, v.final, v.sent], ['paid', 9000, true, undefined]);
  assert.doesNotMatch(JSON.stringify(v), /chose|voice|Admin|1500|10500/);
  assert.strictEqual(rules.memberRequestView({ ...request(), finalEarly: undefined }, call()).final, undefined);
  const app = readFileSync(new URL('../../web/member/app.js', import.meta.url), 'utf8');
  assert.strictEqual(app.match(/finalWords\(r\)/g).length, 3, 'the words, on Report a death and on the quiet Home');
  assert.match(app, /r\.status === 'paid' && r\.final \? t\('This was the final payment, as agreed with your family\. We are keeping you in our thoughts\.'\)/);
});

test('the admin page: every figure in words, and what it did', async () => {
  const pre = "const R = (n) => 'R' + n; const esc = (s) => String(s ?? ''); const fmtDate = () => '3 Dec 2026';\n";
  const w = await import(`data:text/javascript,${encodeURIComponent(pre + readFileSync(new URL('../../web/admin/finalearly.js', import.meta.url), 'utf8').replace(/^import .*$/gm, ''))}`);
  setup(); help([1, 2, 3, 4]); pays(15);
  const d = await see(), r = await ask();
  assert.deepStrictEqual(w.finalRows(d), [['Paid to the family', 'R9000 in 1 part, the last on 3 Dec 2026'], ['Here by that day, not paid out', 'R1500: stays with the society fund'],
    ['Came in after that day', 'R750 from 1 member'], ['Help members gave', 'R120 from 4 members'], ['Goes back to them now', 'R120 to 4 members, as money paid ahead'], ['Left for the society fund', 'R2250']]);
  assert.deepStrictEqual(w.finalAsk(docs[`${S}/fixes/${r.no}`]), [['The family was told', 'WhatsApp voice note'], ...w.finalRows(d)], 'the second admin sees the same');
  assert.strictEqual(w.finalDone((await yes(r.no)).result), 'C-0001 is closed: the family received R9000, its final payment. R120 went back to 4 members who helped. R2250 stays with the society fund.');
  assert.deepStrictEqual(Object.keys(w.TOLD), ['voice', 'whatsapp', 'phone', 'person', 'written']);
});
