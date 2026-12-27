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
import { adminReversePreview } from '../../supabase/functions/api/lib/adminreverse.js';
import { reversePlan } from '../../supabase/functions/api/lib/reverse.js';
import { byHand, reverseHtml } from '../../web/admin/reverseview.js';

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
