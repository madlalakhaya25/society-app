// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Reverse a payment": the plan (reverse.js), its preview for a super admin (adminreverse.js) and how the page shows it
// (web/admin/reverseview.js). Every payment here is confirmed by the app itself, so the records are the ones it really makes. Every
// name, number and amount is invented (cases/build.mjs).
import test from 'node:test';
import assert from 'node:assert';
import { as, call, eft, bank, fromStore, kase, member, pay, S, store } from './cases/build.mjs';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import '../../supabase/functions/api/lib/app.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminReversePayment, adminReversePreview, reverseFacts, reversePayment, reversePlanOf } from '../../supabase/functions/api/lib/adminreverse.js';
import { reversePlan } from '../../supabase/functions/api/lib/reverse.js';
import { adminReopenPayment } from '../../supabase/functions/api/lib/adminsuper.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';
import { byHand, reverseAsk, reverseHtml } from '../../web/admin/reverseview.js';

const BP = 'BP-9001', DAYS = ['2026-11-02', '2026-11-04', '2026-11-06'];
const CALLS = () => DAYS.map((d, i) => call(9001 + i, d));
/** The day it is, and a minute later each time something is confirmed (the app reads the order from these times). */
const clock = (t, day = '2026-11-20T08:00:00Z') => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse(day) }); return () => t.mock.timers.tick(60e3); };
/** A member and their payments ([number, amount, items, more]), confirmed one after the other. */
async function made(tick, list, { who = {}, calls = CALLS(), society = {}, more = {} } = {}) {
  const k = kase({ members: [member(BP, who)], calls, payments: list.map(([n, amount, items, x = {}]) => pay(n, BP, amount, '2026-11-20', { status: 'to-check', items, doubles: [], ...x })) });
  const docs = store(k, society); Object.assign(docs, more);
  for (const [n] of list) { tick(); await adminDecidePayment(as('one', { no: `P-${n}`, decision: 'confirmed', handOk: true })); }
  tick();
  return docs;
}
const M = (docs) => docs[`${S}/members/${BP}`];
const plan = (docs, n) => { const x = fromStore(docs, {}); return reversePlan(M(docs), docs[`${S}/payments/P-${n}`], x.calls, x.payments.filter((p) => p.no !== `P-${n}`), docs[S], { at: new Date() }); };
const state = (m) => ({ reg: rules.regPaid(m), calls: m.calls || {}, part: m.part || {}, before: m.partBeforeCredit || {}, credit: Number(m.credit || 0) });
const UNPAID = { regFee: { status: 'unpaid', due: new Date('2026-11-10T08:00:00Z') } };

test('the joining fee: owed again, with the days to pay it from the day of the reverse; the rest it paid comes off too', async (t) => {
  const docs = await made(clock(t), [[9001, 140, ['REG', 'L-9001']]], { who: UNPAID }), was = structuredClone(docs), r = plan(docs, 9001);
  assert.deepStrictEqual([r.ok, r.refuse, r.owed], [true, '', ['L-9001']]);
  const { regFee } = r.member.after;
  assert.deepStrictEqual([regFee.status, regFee.paymentNo, regFee.paidAt], ['unpaid', undefined, undefined]);
  assert.strictEqual(regFee.due.getTime(), Date.now() + 7 * 864e5, 'the society has no regDays: 7');
  assert.deepStrictEqual(r.steps, ['The joining fee is owed again. The 7 days to pay it start again on the day this is approved.', 'L-9001 is owed again.', 'R140 comes out of the money record with a new entry. The first entry stays.']);
  assert.deepStrictEqual(docs, was, 'the plan changes nothing it was given');
  const off = await made(() => 0, [[9001, 65, ['REG']]], { who: UNPAID });
  assert.deepStrictEqual(reversePlan(M(off), off[`${S}/payments/P-9001`], [], [], { ...off[S], regFeeLive: false }).member.after.regFee, { status: 'unpaid' }, 'no deadline while the fee is not running');
});

test('the joining fee paid in two parts: the last one first, and only its own share', async (t) => {
  const docs = await made(clock(t), [[9001, 25, ['REG']], [9002, 40, ['REG']]], { who: UNPAID });
  assert.match(plan(docs, 9001).refuse, /^P-9002 was confirmed after P-9001 and also went towards the joining fee\. Reverse P-9002 first, then P-9001\.$/);
  const r = plan(docs, 9002);
  assert.deepStrictEqual([state(r.member.after).part, r.member.after.regFee.status], [{ REG: 25 }, 'unpaid']);
  assert.match(r.steps[0], /^The joining fee is owed again\. R25 paid before it still counts\./);
});

test('a joining fee the records do not agree on is refused', async (t) => {
  const docs = await made(clock(t), [[9001, 65, ['REG']]], { who: UNPAID });
  M(docs).regFee.paymentNo = 'P-9009';
  assert.match(plan(docs, 9001).refuse, /record does not say it was this payment\. It stays by hand\./);
});

test('part of a contribution: only this payment\'s share comes off, and what was paid before still counts', async (t) => {
  const docs = await made(clock(t), [[9001, 20, ['L-9001']], [9002, 30, ['L-9001']]]);
  assert.deepStrictEqual(M(docs).part, { 'L-9001': 50 });
  assert.match(plan(docs, 9001).refuse, /P-9002 was confirmed after P-9001 and also went towards L-9001\. Reverse P-9002 first/);
  const r = plan(docs, 9002);
  assert.deepStrictEqual([state(r.member.after).part, r.owed], [{ 'L-9001': 20 }, []]);
  assert.strictEqual(r.steps[0], 'R30 comes off what was paid towards L-9001. R20 paid before it still counts.');
});

test('a part that money paid ahead finished: the contribution is owed again and that money goes back', async (t) => {
  // R25 paid ahead, then R50 towards L-9001: the R25 finishes it.
  const docs = await made(clock(t), [[9001, 100, ['L-9001']], [9002, 50, ['L-9002']]]);
  assert.deepStrictEqual([M(docs).calls, M(docs).partBeforeCredit, M(docs).credit], [{ 'L-9001': 'paid', 'L-9002': 'credit' }, { 'L-9002': 50 }, 0]);
  const r = plan(docs, 9002);
  assert.deepStrictEqual(state(r.member.after), { reg: true, calls: { 'L-9001': 'paid' }, part: {}, before: {}, credit: 25 });
  assert.deepStrictEqual(r.notes.map((x) => x.amount), [25]);
});

test('money paid ahead that was used: what it paid since is owed again, newest first, and no more than needed', async (t) => {
  const tick = clock(t), docs = await made(tick, [[9001, 300, ['L-9001']]]); // R225 ahead pays L-9002 and L-9003, R75 left
  assert.deepStrictEqual(state(M(docs)), { reg: true, calls: { 'L-9001': 'paid', 'L-9002': 'credit', 'L-9003': 'credit' }, part: {}, before: {}, credit: 75 });
  tick();
  const more = await made(tick, [[9001, 150, ['L-9001']], [9002, 75, ['L-9003']]]);
  assert.deepStrictEqual(M(more).calls, { 'L-9001': 'paid', 'L-9002': 'credit', 'L-9003': 'paid' });
  const r = plan(more, 9001);
  assert.deepStrictEqual([r.owed, state(r.member.after)], [['L-9001', 'L-9002'], { reg: true, calls: { 'L-9003': 'paid' }, part: {}, before: {}, credit: 0 }]);
  assert.ok(r.steps.includes('L-9002 was paid from that money: it is owed again, and its R75 goes back to money paid ahead.'));
  const all = plan(docs, 9001);
  assert.deepStrictEqual([all.owed, all.member.after.credit], [['L-9001', 'L-9003', 'L-9002'], 0], 'newest first');
});

test('money paid ahead: used before this payment, or not shown in the credit history, is never taken from', async (t) => {
  const docs = await made(clock(t), [[9001, 75, ['L-9001']]], { who: { credit: 75, creditLog: [{ amount: 75, reason: 'Added by an admin', at: new Date('2026-11-01T08:00:00Z') }] } });
  Object.assign(docs[`${S}/payments/P-9001`].applied, { credit: 30, parts: { reg: 0, contrib: 45, ahead: 30, extra: 0 } });
  assert.match(plan(docs, 9001).refuse, /cannot be worked out for certain/, 'records that do not agree');
  const two = await made(() => 0, [[9001, 150, ['L-9001']]]);
  M(two).creditLog = M(two).creditLog.filter((e) => e.amount < 0);
  assert.match(plan(two, 9001).refuse, /credit history does not show when it was added/);
  const gone = await made(() => 0, [[9001, 150, ['L-9001']]], { calls: [call(9001, '2026-11-02')] });
  M(gone).credit = 0; // taken off by an admin since
  assert.match(plan(gone, 9001).refuse, /^R75 of the money P-9001 paid ahead is no longer there, and the app cannot tell where it went\. It stays by hand\.$/);
});

test('Help to finish was given from it: refused, however it was given', async (t) => {
  const tick = clock(t), one = [call(9001, '2026-11-02')];
  const docs = await made(tick, [[9001, 115, ['L-9001']]], { calls: one }), p = docs[`${S}/payments/P-9001`];
  p.applied = { ...p.applied, helps: { 'C-0005': 40 }, boost: 40 };
  assert.match(plan(docs, 9001).refuse, /^Help to finish was given from it \(R40 to help finish for C-0005\)\. That money is with the family\. It stays by hand\.$/);
  const later = await made(tick, [[9001, 115, ['L-9001']]], { calls: one });
  Object.assign(M(later), { credit: 0, creditLog: M(later).creditLog.concat([{ amount: -40, reason: 'Help to finish L-9009 (C-0009)', at: new Date() }]) });
  assert.match(plan(later, 9001).refuse, /^Help to finish was given from it: R40 of the money it paid ahead went to a family/);
});

test('refused with why: a group, a top-up, a refund being paid, another status, another member', async (t) => {
  const docs = await made(clock(t), [[9001, 75, ['L-9001']]]), p = docs[`${S}/payments/P-9001`], x = fromStore(docs, {}), of = (m, q, others = []) => reversePlan(m, q, x.calls, others, docs[S]).refuse;
  assert.match(of(M(docs), { ...p, joinGroup: 'JF-9001' }), /P-9001 is in the joining fees group JF-9001\. Take it out there first/);
  assert.match(of(M(docs), p, [{ no: 'P-9002', bp: BP, topUpOf: 'P-9001', status: 'to-check' }]), /has a top-up \(P-9002\)\. Undo or reject it first, then reverse P-9001/);
  assert.match(of({ ...M(docs), refund: { amount: 10 } }, p), /refund of this member's money paid ahead/);
  assert.match(of(M(docs), { ...p, status: 'undone' }), /Only a confirmed payment/);
  assert.match(of({ ...M(docs), bp: 'BP-9002' }, p), /not this member's payment/);
  assert.match(of(M(docs), { ...p, amount: 80 }), /P-9001 is R80, but the app kept where R75 of it went/);
});

test('confirmed before the app kept where its money went: only when it is certain', async (t) => {
  const docs = await made(clock(t), [[9001, 150, ['L-9001']]], { calls: CALLS().slice(0, 1) });
  delete docs[`${S}/payments/P-9001`].applied;
  assert.deepStrictEqual(state(plan(docs, 9001).member.after), { reg: true, calls: {}, part: {}, before: {}, credit: 0 });
  docs[`${S}/payments/P-9002`] = { ...pay(9002, BP, 75, '2026-11-20'), applied: undefined };
  assert.match(plan(docs, 9001).refuse, /cannot be worked out for certain\. It stays by hand\./, 'two payments for one contribution');
});

test('a closed contribution is kept owing by an active member, and a hold it ended is on again from its first day', async (t) => {
  const since = new Date('2026-11-08T06:00:00Z'), docs = await made(clock(t), [[9001, 75, ['L-9001']]], { who: { onHold: { callId: 'L-9001', since } }, calls: [call(9001, '2026-11-02', { person: 'Pretend Person' })] });
  assert.ok(!M(docs).onHold);
  docs[`${S}/calls/L-9001`].open = false;
  const r = plan(docs, 9001), a = r.member.after;
  assert.deepStrictEqual([r.closed, a.arrears['L-9001'].amount, a.arrears['L-9001'].undone, new Date(a.onHold.since).toISOString()], [['L-9001'], 75, 'P-9001', since.toISOString()]);
  assert.deepStrictEqual(r.steps.slice(0, 2), ['L-9001 is owed again (closed: kept owing).', 'Support is on hold again for L-9001, from 8 Nov 08:00.']);
  assert.doesNotMatch(r.steps.join(' '), /Pretend/, 'no names in the steps');
  M(docs).status = 'left';
  assert.strictEqual(plan(docs, 9001).member.after.arrears, undefined);
});

/** What the member's record says was paid in all: it is always the confirmed payments, to the cent. */
const paidIn = (m) => (rules.regPaid(m) ? 65 : 0) + Object.keys(m.calls || {}).length * 75 + Object.values(m.part || {}).reduce((x, y) => x + y, 0) + Number(m.credit || 0);
test('property: after a reverse the record is a member built without the payment (last one), and holds exactly the other payments\' money (any one)', async (t) => {
  const tick = clock(t);
  let seed = 9001; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const amounts = [20, 25.5, 40, 50, 65, 75, 90, 140, 150, 215, 300], items = ['REG', 'L-9001', 'L-9002', 'L-9003', 'ADV1'];
  let ok = 0, refused = 0;
  for (let round = 0; round < 60; round++) {
    const left = amounts.slice(); // each amount once: two of the same wait on the Doubles page
    const list = Array.from({ length: 1 + rnd(4) }, (_, i) => [9001 + i, left.splice(rnd(left.length), 1)[0], [...new Set([items[rnd(5)], items[rnd(5)]])]]), who = rnd(2) ? UNPAID : {};
    const start = who === UNPAID ? 0 : 65, docs = await made(tick, list, { who }), total = list.reduce((x, y) => x + y[1], start), says = JSON.stringify(list);
    assert.strictEqual(Math.round(paidIn(M(docs)) * 100) / 100, total, says);
    for (const [n, amount] of list) {
      const r = plan(docs, n), last = n === list[list.length - 1][0];
      if (!r.ok) { refused += 1; assert.ok(!last, `the last payment can always be reversed: ${r.refuse} ${says}`); assert.match(r.refuse, /Reverse P-\d+ first/, says); continue; }
      ok += 1;
      assert.strictEqual(Math.round(paidIn(r.member.after) * 100) / 100, Math.round((total - amount) * 100) / 100, `${n} ${says}`);
      assert.ok(r.member.after.credit >= 0);
      if (!last) continue;
      // The joining fee also let the member's own earlier money paid ahead pay contributions: those stay paid, it is not this payment's money.
      const without = M(await made(tick, list.slice(0, -1), { who })), after = r.member.after;
      if (rules.regPaid(M(docs)) === rules.regPaid(after)) assert.deepStrictEqual(state(after), state(without), says);
      else assert.ok(!rules.regPaid(without) && Object.keys(without.calls || {}).every((id) => after.calls[id]) && after.credit <= Number(without.credit || 0), says);
    }
  }
  assert.ok(ok > 60 && refused > 5, `both happen: ${ok} reversed, ${refused} refused`);
});

test('the preview: super admins only, never Claude or their own membership; it saves nothing and has no names', async (t) => {
  const docs = await made(clock(t), [[9001, 65, ['REG']]], { who: UNPAID }), was = structuredClone(docs), see = (who, no = 'P-9001') => adminReversePreview(as(who, { no }));
  await assert.rejects(see('one'), { code: 'permission-denied' });
  await assert.rejects(adminReversePreview({ auth: { token: { robot: true, email: 'robot:claude' } }, data: { sid: 'demo', no: 'P-9001' } }), { code: 'permission-denied' });
  const r = await see('super');
  assert.deepStrictEqual([r.ok, r.usual, r.before.owes.some((o) => o.no === 'REG'), r.after.owes.find((o) => o.no === 'REG')], [true, false, false, { no: 'REG', amount: 65 }]);
  assert.doesNotMatch(JSON.stringify(r), /Made|Up01|0720/);
  assert.deepStrictEqual(docs, was);
  await assert.rejects(see('super', 'P-9999'), /Payment not found/);
  docs[`${S}/admins/super@test.local`].bp = BP;
  await assert.rejects(see('super'), /your own|own membership/i);
  delete docs[`${S}/admins/super@test.local`].bp;
  // Money for that death already went back to the helpers: refused, as the usual undo does.
  const two = await made(() => 0, [[9001, 75, ['L-9001']]], { more: { [`${S}/boosts/C-9001`]: { no: 'C-9001', callId: 'L-9001', back: { 'BP-9002': 20 } } } });
  assert.match((await see('super')).refuse, /already given back to the members who helped finish/);
  delete two[`${S}/boosts/C-9001`];
  assert.strictEqual((await see('super')).usual, true, 'the usual undo works for this one');
});

test('the page: asks only when the usual undo says by hand, and shows the steps or why not', () => {
  assert.ok(byHand('P-9014 paid the joining fee. Undo it by hand.') && !byHand('Another admin already undid this payment.'));
  const html = reverseHtml({ ok: true, no: 'P-9001', steps: ['L-9001 is owed again.'], before: { credit: 0, owes: [] }, after: { credit: 0, owes: [{ no: 'L-9001', amount: 75 }] }, familyPaid: [] });
  for (const w of ['The app cannot undo this the usual way. This is what a full reverse would do:', 'L-9001 is owed again.', 'Now: owes nothing. Money paid ahead R0', 'After: owes Contribution L-9001 R75', 'Nothing is changed yet.']) assert.ok(html.includes(w), w);
  assert.match(reverseHtml({ ok: false, no: 'P-9001', refuse: 'It stays by <hand>.' }), /cannot reverse P-9001 either: It stays by &lt;hand&gt;\./);
  assert.strictEqual(reverseHtml(null), '');
});

// The reverse itself (2.104.0): asked by a super admin, approved by a different full admin, made in one save.
const WHY = { reason: 'Recorded for the wrong member', memberWhy: 'other' };
const ask = (who = 'super', no = 'P-9001', more = {}) => adminReversePayment(as(who, { no, ...WHY, ...more }));
const decide = (who, no, more = {}) => adminFixDecide(as(who, { no, decision: 'confirmed', ...more }));
const net = (docs, no) => Object.values(docs).filter((d) => d && d.ref === no && d.dir).reduce((x, e) => x + (e.dir === 'in' ? 1 : -1) * e.amount, 0);
const logs = (docs) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/log/`)).map(([, d]) => `${d.action}: ${d.details}`);

test('asked and approved: the member is what the plan said, the ledger nets to R0, both names are kept, and it can be recorded again', async (t) => {
  const tick = clock(t), docs = await made(tick, [[9001, 140, ['REG', 'L-9001']]], { who: UNPAID }), was = structuredClone(docs);
  const want = plan(docs, 9001).member.after, f = await ask();
  assert.ok(f.waiting);
  for (const k of ['members/BP-9001', 'payments/P-9001']) assert.deepStrictEqual(docs[`${S}/${k}`], was[`${S}/${k}`], 'asking changes nothing');
  await assert.rejects(decide('super', f.no), /You asked for this yourself/);
  await assert.rejects(ask(), new RegExp(`already waiting for a second admin.*${f.no}`));
  const old = structuredClone(docs[`${S}/ledger/pay-P-9001`]);
  tick();
  const r = await decide('two', f.no), p = docs[`${S}/payments/P-9001`], m = M(docs);
  assert.deepStrictEqual(r.result, { ok: true, owes: ['L-9001'], where: 'undone' });
  assert.deepStrictEqual(state(m), state(want));
  assert.strictEqual(m.regFee.due.getTime(), Date.now() + 7 * 864e5, 'the days start again when it is approved, not when it was asked');
  assert.deepStrictEqual([p.status, p.undoneBy, p.memberWhy, p.undoOwes, p.reversed.steps.length, p.fixes.at(-1).what], ['undone', 'Admin super, approved by Admin two', 'other', ['L-9001'], 3, 'reverse']);
  assert.deepStrictEqual([net(docs, 'P-9001'), docs[`${S}/ledger/pay-P-9001`]], [0, old], 'a new entry; the first one is as it was');
  assert.ok(logs(docs).some((x) => /^Payment reversed: P-9001 BP-9001 R140: Recorded for the wrong member\. The joining fee is owed again/.test(x)));
  await assert.rejects(decide('three', f.no), /already|decided|no longer/i);
  // Recorded again, for the right amount: the member is as if only that one was ever paid.
  docs[`${S}/payments/P-9002`] = pay(9002, BP, 65, '2026-11-20', { status: 'to-check', items: ['REG'], doubles: [] });
  await adminDecidePayment(as('one', { no: 'P-9002', decision: 'confirmed', handOk: true }));
  assert.deepStrictEqual([state(M(docs)), net(docs, 'P-9002')], [{ reg: true, calls: {}, part: {}, before: {}, credit: 0 }, 65]);
});

test('money paid ahead that was used: every credit line is there and adds up', async (t) => {
  const tick = clock(t), docs = await made(tick, [[9001, 215, ['L-9001']]]), at0 = M(docs).credit;
  docs[`${S}/calls/L-9002`].open = false; // the usual undo cannot give this one back
  const sum = (m) => Math.round(m.creditLog.reduce((x, e) => x + e.amount, 0) * 100) / 100;
  assert.deepStrictEqual([at0, sum(M(docs)), M(docs).calls], [65, 65, { 'L-9001': 'paid', 'L-9002': 'credit' }]);
  const f = await ask(); tick(); await decide('two', f.no);
  const m = M(docs);
  assert.deepStrictEqual([m.credit, sum(m), m.calls, m.arrears['L-9002'].amount], [0, 0, {}, 75]);
  assert.deepStrictEqual(docs[`${S}/payments/P-9001`].undoClosed, ['L-9002']);
  assert.match(m.creditLog.map((e) => e.reason).join('\n'), /Undone: P-9001 \(Recorded for the wrong member\)/);
});

test('the records changed after it was asked: nothing is made, and the fix can be turned down and asked again', async (t) => {
  const tick = clock(t), docs = await made(tick, [[9001, 140, ['REG', 'L-9001']]], { who: UNPAID }), f = await ask();
  tick(); docs[`${S}/calls/L-9001`].open = false; // closed in between: it would be kept owing now
  const was = structuredClone(docs);
  await assert.rejects(decide('two', f.no), /^Error: The records changed since this was asked, so reversing P-9001 would do something else now\. Nothing was changed\. Turn this down and ask again\.$/);
  for (const k of ['members/BP-9001', 'payments/P-9001']) assert.deepStrictEqual(docs[`${S}/${k}`], was[`${S}/${k}`]);
  assert.deepStrictEqual([docs[`${S}/fixes/${f.no}`].status, net(docs, 'P-9001')], ['to-check', 140]);
  await decide('two', f.no, { decision: 'rejected', note: 'It changed' });
  const again = await ask(); tick(); await decide('two', again.no);
  assert.deepStrictEqual([M(docs).arrears['L-9001'].amount, net(docs, 'P-9001')], [75, 0]);
});

test('reversed by mistake: Bring it back sends it to To do, another admin confirms it, and it can be reversed again', async (t) => {
  const tick = clock(t), docs = await made(tick, [[9001, 65, ['REG']]], { who: UNPAID });
  tick(); await decide('two', (await ask()).no);
  tick(); await adminReopenPayment(as('super', { no: 'P-9001', reason: 'The money is on the bank statement' }));
  const p = () => docs[`${S}/payments/P-9001`];
  assert.deepStrictEqual([p().status, p().reversed, p().earlier[0].reversed.steps.length], ['to-check', null, 2]);
  tick(); await adminDecidePayment(as('one', { no: 'P-9001', decision: 'confirmed', handOk: true }));
  assert.deepStrictEqual([M(docs).regFee.status, net(docs, 'P-9001')], ['paid', 65]);
  tick(); await decide('two', (await ask()).no);
  assert.deepStrictEqual([M(docs).regFee.status, net(docs, 'P-9001'), Object.values(docs).filter((d) => d && d.ref === 'P-9001' && d.dir).length], ['unpaid', 0, 4]);
});

test('who may: a super admin asks; not without both reasons, not when the usual undo works, not one that must stay by hand', async (t) => {
  const docs = await made(clock(t), [[9001, 65, ['REG']], [9002, 75, ['L-9001']]], { who: UNPAID });
  await assert.rejects(ask('one'), { code: 'permission-denied' });
  await assert.rejects(ask('super', 'P-9001', { reason: 'x' }), /reason|why/i);
  await assert.rejects(ask('super', 'P-9001', { memberWhy: 'because' }), /Choose the reason the member reads/);
  await assert.rejects(ask('super', 'P-9002'), /The usual undo works for P-9002/);
  docs[`${S}/payments/P-9001`].joinGroup = 'JF-9001';
  await assert.rejects(ask(), /in the joining fees group JF-9001/);
  assert.ok(!Object.keys(docs).some((k) => k.startsWith(`${S}/fixes/`)));
});

test('"Super admin confirms alone": the super admin who asked may approve it while it is on, marked as confirmed alone', async (t) => {
  const tick = clock(t), docs = await made(tick, [[9001, 65, ['REG']]], { who: UNPAID, society: { superAlone: { on: true } } });
  docs[`${S}/admins/super@test.local`].notMember = true;
  const f = await ask(); tick(); await decide('super', f.no);
  assert.deepStrictEqual([docs[`${S}/payments/P-9001`].status, !!docs[`${S}/fixes/${f.no}`].alone], ['undone', true]);
});

test('the pages: the button to ask only when the usual undo does not work; the second admin sees each step', () => {
  const d = { ok: true, no: 'P-9001', steps: ['One.', 'Two.'], before: {}, after: {}, familyPaid: [{ text: 'The family was paid.' }] };
  assert.match(reverseHtml(d, '<select id="ask-w"></select>'), /ask-w.*Reverse this payment.*Another full admin approves it/s);
  assert.doesNotMatch(reverseHtml({ ...d, usual: true }, '<select id="ask-w"></select>'), /su-rev-go/);
  assert.deepStrictEqual(reverseAsk({ kind: 'reversePayment', data: { steps: d.steps } }), [['Step 1', 'One.'], ['Step 2', 'Two.']]);
  assert.deepStrictEqual(reverseAsk({ kind: 'undoPayment', data: {} }), []);
});

// 2.117.0: a payment confirmed before the app kept where its money went, that was only the joining fee.
/** The joining fee paid with P-9001, as confirmed before the app kept p.applied. */
async function oldFee(tick, opts = {}) {
  const docs = await made(tick, [[9001, 65, ['REG']]], { who: UNPAID, ...opts });
  delete docs[`${S}/payments/P-9001`].applied;
  return docs;
}
const HANDS = /cannot be worked out for certain\. It stays by hand\.$/;

test('an old payment that was only the joining fee: a super admin asks, another admin approves, and it can be brought back', async (t) => {
  const tick = clock(t), docs = await oldFee(tick), see = await adminReversePreview(as('super', { no: 'P-9001' }));
  assert.match(plan(docs, 9001).refuse, HANDS, 'off unless asked for');
  assert.deepStrictEqual([see.ok, see.usual, see.steps], [true, false, ['The joining fee is owed again. The 7 days to pay it start again on the day this is approved.', 'R65 comes out of the money record with a new entry. The first entry stays.']]);
  const f = await ask(); tick(); await decide('two', f.no);
  assert.deepStrictEqual([state(M(docs)), M(docs).regFee.due.getTime(), net(docs, 'P-9001'), docs[`${S}/payments/P-9001`].status], [{ reg: false, calls: {}, part: {}, before: {}, credit: 0 }, Date.now() + 7 * 864e5, 0, 'undone']);
  tick(); await adminReopenPayment(as('super', { no: 'P-9001', reason: 'The money is on the bank statement' }));
  tick(); await adminDecidePayment(as('one', { no: 'P-9001', decision: 'confirmed', handOk: true }));
  assert.deepStrictEqual([M(docs).regFee.status, M(docs).regFee.paymentNo, net(docs, 'P-9001')], ['paid', 'P-9001', 65]);
});

test('an old joining fee payment: each thing that is not certain keeps it by hand', async (t) => {
  const tick = clock(t), docs = await oldFee(tick), see = async (change, words) => {
    const was = structuredClone(docs); change(docs[`${S}/payments/P-9001`], M(docs), docs[S]);
    const r = await adminReversePreview(as('super', { no: 'P-9001' }));
    assert.strictEqual(r.ok, false); assert.match(r.refuse, words); await assert.rejects(ask(), words);
    for (const k of Object.keys(docs)) if (k in was) docs[k] = was[k]; else delete docs[k];
  };
  await see((p) => { p.items = ['REG', 'L-9001']; }, HANDS);
  await see((p) => { p.items = ['L-9001']; }, HANDS);
  await see((p) => { p.items = []; }, HANDS);
  await see((p) => { p.amount = 65.01; }, HANDS);
  await see((p) => { p.amount = 64.99; }, HANDS);
  await see((p, m, soc) => { soc.regFee = 100; }, HANDS);
  await see((p, m, soc) => { delete soc.regFee; }, HANDS);
  await see((p, m) => { m.regFee.paymentNo = 'P-9009'; }, HANDS);
  await see((p, m) => { delete m.regFee.paymentNo; }, HANDS);
  await see((p, m) => { m.regFee.status = 'unpaid'; }, HANDS);
  await see((p) => { p.joinGroup = 'JF-9001'; }, /in the joining fees group JF-9001/);
  await see(() => { docs[`${S}/payments/P-9002`] = pay(9002, BP, 65, '2026-11-20', { items: ['REG'] }); }, /P-9002 was confirmed before the app kept where its money went\. It stays by hand/); // another old payment for the joining fee
  assert.strictEqual((await adminReversePreview(as('super', { no: 'P-9001' }))).ok, true, 'and as it was, it can');
});

test("Claude's undoCounted never has it: not the plan it makes, and not the save, whatever it is given", async (t) => {
  const docs = await oldFee(clock(t)), was = structuredClone(docs), f = await reverseFacts('demo', 'P-9001'), admin = { name: 'Admin two', email: 'two@test.local' };
  assert.match(reversePlanOf(f, docs[S], { byPay: {}, byCall: {} }).refuse, HANDS);
  await assert.rejects(reversePayment('demo', admin, docs[S], { no: 'P-9001', reason: 'the money is not in the bank', memberWhy: 'bank', prop: 'Q-9001', oldFee: true }), HANDS);
  await assert.rejects(reversePayment('demo', admin, docs[S], { no: 'P-9001', reason: 'the money is not in the bank', memberWhy: 'bank' }), HANDS, 'off unless asked for');
  assert.deepStrictEqual(docs, was);
});

const LATE = () => DAYS.map((d, i) => call(9001 + i, d, { due: new Date(Date.parse(`${d}T06:00:00Z`) + 5 * 864e5) }));
test('only the joining fee reversed for a member on hold: the hold stays as it is, and none is put on or lifted while the fee is owed', async (t) => {
  const tick = clock(t), since = new Date('2026-11-07T06:00:00Z'), hold = { callId: 'L-9001', since, fromDue: true }, past = [{ callId: 'L-9000', since: new Date('2026-10-01T08:00:00Z'), until: new Date('2026-10-03T08:00:00Z'), endedBy: 'payment', ref: 'P-9000' }];
  const docs = await oldFee(tick, { society: { regFeeLive: true }, calls: LATE() }), check = async () => { tick(); await maybeApplyHolds('demo', Date.now(), 0); };
  Object.assign(M(docs), { onHold: structuredClone(hold), holds: structuredClone(past) });
  for (const n of [9002, 9003]) docs[`${S}/calls/L-${n}`].open = false;
  const same = (says) => assert.deepStrictEqual([M(docs).onHold, M(docs).holds], [hold, past], says);
  tick(); await decide('two', (await ask()).no);
  same('the reverse'); await check(); same('the hold check, with the fee unpaid');
  tick(); await adminReopenPayment(as('super', { no: 'P-9001', reason: 'The money is on the bank statement' }));
  tick(); await adminDecidePayment(as('one', { no: 'P-9001', decision: 'confirmed', handOk: true }));
  same('the fee confirmed again'); await check(); same('the hold check after it');
  // One who is late but was not on hold yet: none while the fee is owed; paid again, from then on and never back-dated.
  const other = await oldFee(tick, { society: { regFeeLive: true }, calls: LATE() });
  await decide('two', (await ask()).no); await maybeApplyHolds('demo', Date.now(), 0);
  assert.strictEqual(M(other).onHold, undefined);
  tick(); await adminReopenPayment(as('super', { no: 'P-9001', reason: 'The money is on the bank statement' }));
  tick(); await adminDecidePayment(as('one', { no: 'P-9001', decision: 'confirmed', handOk: true })); const now = Date.now(); await maybeApplyHolds('demo', now, 0);
  assert.deepStrictEqual([M(other).onHold.callId, rules.whenMs(M(other).onHold.since) >= now, M(other).onHold.fromDue], ['L-9001', true, undefined]);
});

// 2.117.0: the box says which payment it is.
test('the preview says the paid date and the bank line tied to it: the date and the money in, never its words', async (t) => {
  const b = bank([['2026-11-19', eft(BP), 65]]), l = b.lines[0], docs = await made(clock(t), [[9001, 65, ['REG']]], { who: UNPAID }), see = () => adminReversePreview(as('super', { no: 'P-9001' }));
  assert.deepStrictEqual([(await see()).paidOn, (await see()).lines], ['2026-11-20', []]);
  docs[`${S}/statementLines/${l.key}`] = { key: l.key, d: l.d, desc: l.desc, amount: l.in, payNos: ['P-9001'], how: 'admins' };
  docs[`${S}/bankLines/${l.key}`] = l;
  const r = await see();
  assert.deepStrictEqual(r.lines, [{ d: '2026-11-19', in: 65 }]);
  assert.doesNotMatch(JSON.stringify(r), /INVENTED|PAYMENT RECEIVED/);
  docs[`${S}/payments/P-9001`].joinGroup = 'JF-9001';
  const no = await see();
  assert.deepStrictEqual([no.ok, no.paidOn, no.lines], [false, '2026-11-20', [{ d: '2026-11-19', in: 65 }]], 'also when it cannot be reversed');
});

test('the box: which payment first, in bold, and a warning when its money is in the bank; it can still go on', async () => {
  const d = { ok: true, no: 'P-9001', amount: 150, paidOn: '2026-11-04', lines: [{ d: '2026-11-04', in: 150 }], steps: ['One.'], before: {}, after: {}, familyPaid: [] };
  const html = reverseHtml(d, '<select id="ask-w"></select>'), warn = '<p class="msg warn">This money is in the bank: line of 4 Nov 2026, R150. If you meant another payment, choose it above.</p>';
  assert.match(html, /^<div class="revbox" role="status"><p><b>P-9001 · R150 · paid 4 Nov 2026<\/b><\/p>/);
  assert.ok(html.includes(warn) && html.includes('su-rev-go'));
  assert.doesNotMatch(reverseHtml({ ...d, lines: [] }), /in the bank/);
  const no = reverseHtml({ ok: false, no: 'P-9001', amount: 150, paidOn: '2026-11-04', lines: d.lines, refuse: 'It stays by hand.' });
  assert.ok(no.includes('<b>P-9001 · R150 · paid 4 Nov 2026</b>') && no.includes(warn));
  // Another payment chosen above: the box is emptied, and a late answer for the old one is not shown.
  const src = await (await import('node:fs/promises')).readFile(new URL('../../web/admin/super.js', import.meta.url), 'utf8');
  assert.match(src, /\$\('su-rev'\)\.innerHTML = ''/);
  assert.match(src, /\$\('su-p'\)\.onchange = paint/);
  assert.match(src, /sel\(\)\.no !== /);
});
