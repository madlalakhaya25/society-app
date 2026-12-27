// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12a), "If you do this" on a row of Bank and app (bankeffect.js): what the box says is what the app then really does. Each case
// is made by the app's own calls (recorded from the bank line, confirmed by a different admin, tied by two admins, the paid date set), and
// the member and both sides afterwards are compared with what the box said. Where it cannot know, it says nothing. All of it is invented.
import test from 'node:test';
import assert from 'node:assert';
import { as, at, bank, call, CASH, eft, fromStore, kase, member, pay, S, ST, store, tie } from './cases/build.mjs';
import '../../supabase/functions/api/lib/app.js'; // every kind and fix is registered
import { adminBankGap, adminTieAsk } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminBankEffect, paidMember } from '../../supabase/functions/api/lib/bankeffect.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminDecidePayment, adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';
import { memberNow } from '../../supabase/functions/api/lib/propeffect.js';

const BP = 'BP-9001';
const clock = (t) => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-25T08:00:00Z') }); return () => t.mock.timers.tick(60e3); };
const effect = async (data, who = 'one') => (await adminBankEffect(as(who, { id: ST, ...data }))).effect;
const sides = async () => { const { bankMore, appMore } = (await adminBankGap(as('super', { id: ST }))).gap.sides; return { bankMore, appMore }; };
const owes = (docs, bp = BP) => { const m = memberNow(docs[`${S}/members/${bp}`], docs[S], fromStore(docs, {}).calls); return { owes: m.owes.reduce((t, o) => t + o.amount, 0), credit: m.credit }; };
const record = (l, bp = BP) => adminRecordFromStatement(as('one', { bp, amount: l.in, date: l.d, line: l.desc, amounts: [l.in, l.bal], key: l.key, fee: l.fee }));
const calls = [call(9001, '2026-11-08')];

/** The line recorded and confirmed: the box before, and the app after, are the same. */
async function recorded(t, rows, mem = {}, c = calls) {
  const tick = clock(t), b = bank(rows), docs = store(kase({ ...b, members: [member(BP, mem)], calls: c })), l = b.lines[0], was = { me: owes(docs), sides: await sides() };
  const saved = JSON.stringify(docs), e = await effect({ kind: 'record', key: l.key, bp: BP }); // the same store read twice, in the same order
  assert.deepStrictEqual([e.member.bp, e.member.before, e.sides.before], [BP, was.me, was.sides], 'before');
  assert.strictEqual(JSON.stringify(docs), saved, 'asking changes nothing');
  tick(); const r = await record(l); tick();
  await adminDecidePayment(as('two', { no: r.payNo, decision: 'confirmed' }));
  assert.deepStrictEqual([e.member.after, e.sides.after], [owes(docs), await sides()], 'after: what the box said is what the app did');
  return e;
}

test('record: R75 from the bank pays what the member owes, and the bank has R75 less more', async (t) => {
  const e = await recorded(t, [['2026-11-10', eft(BP), 75], ['2026-11-12', 'PAYMENT RECEIVED SOMEONE INVENTED', 225]]);
  assert.deepStrictEqual(e, { member: { bp: BP, before: { owes: 75, credit: 0 }, after: { owes: 0, credit: 0 } }, sides: { before: { bankMore: 30000, appMore: 0 }, after: { bankMore: 22500, appMore: 0 } } });
});
test('record: more than is owed is paid ahead; the oldest is paid first; nothing owed is all paid ahead', async (t) => {
  await t.test('R150 for one contribution', async (u) => { const e = await recorded(u, [['2026-11-10', eft(BP), 150]]); assert.deepStrictEqual(e.member.after, { owes: 0, credit: 75 }); });
  await t.test('R75 for two', async (u) => { const e = await recorded(u, [['2026-11-18', eft(BP), 75]], {}, [call(9002, '2026-11-15'), call(9001, '2026-11-08')]); assert.deepStrictEqual(e.member.after, { owes: 75, credit: 0 }); });
  await t.test('nothing owed', async (u) => { const e = await recorded(u, [['2026-11-10', eft(BP), 75]], {}, []); assert.deepStrictEqual(e.member.after, { owes: 0, credit: 75 }); });
  await t.test('part of one, and R5 with a cash deposit', async (u) => {
    const e = await recorded(u, [['2026-11-10', eft(BP), 40]]); assert.deepStrictEqual(e.member.after, { owes: 35, credit: 0 });
  });
  await t.test('a cash deposit of R80', async (u) => { const e = await recorded(u, [['2026-11-10', `${CASH} BP9001`, 80]]); assert.deepStrictEqual(e.member.after, { owes: 0, credit: 0 }); });
  await t.test('the joining fee and a contribution', async (u) => { const e = await recorded(u, [['2026-11-10', eft(BP), 140]], { regFee: { status: 'unpaid' } }); assert.deepStrictEqual([e.member.before.owes, e.member.after.owes], [140, 0]); });
  await t.test('money paid ahead that was short finishes the next one', async (u) => { await recorded(u, [['2026-11-10', eft(BP), 75]], { credit: 40 }); });
});

test('confirm: a payment that waits, found in the bank or recorded from it', async (t) => {
  for (const tied of [false, true]) await t.test(tied ? 'recorded from the line' : 'found by the matching', async (u) => {
    const tick = clock(u), b = bank([['2026-11-10', eft(BP), 75]]), p = pay(9001, BP, 75, '2026-11-10', { status: 'to-check' });
    const docs = store(kase({ ...b, members: [member(BP)], calls, payments: [p], ties: tied ? [tie(b.lines[0], ['P-9001'])] : [] })), was = await sides();
    const e = await effect({ kind: 'confirm', key: b.lines[0].key, nos: ['P-9001'] });
    assert.deepStrictEqual([e.member.before, e.sides.before], [owes(docs), was]);
    tick(); await adminDecidePayment(as('two', { no: 'P-9001', decision: 'confirmed', ...(tied ? {} : { lineKey: b.lines[0].key }) }));
    assert.deepStrictEqual([e.member.after, e.sides.after], [owes(docs), await sides()]);
    assert.deepStrictEqual([e.member.after.owes, e.sides.after.bankMore], [0, 0]);
  });
});

test('tie: nothing changes for the member, and the sides are what they are after two admins tied it', async (t) => {
  const tick = clock(t), b = bank([['2026-11-10', 'PAYMENT RECEIVED INVENTED ONE', 80]]), p = pay(9001, BP, 75, '2026-11-10');
  const docs = store(kase({ ...b, members: [member(BP)], calls, payments: [p] })), e = await effect({ kind: 'tie', keys: [b.lines[0].key], nos: ['P-9001'] });
  assert.deepStrictEqual([e.member, e.same], [null, [BP]]);
  tick(); const r = await adminTieAsk(as('one', { ties: [{ keys: [b.lines[0].key], payNos: ['P-9001'] }], reason: 'invented tie' }));
  await adminFixDecide(as('two', { no: r.no, decision: 'confirmed' }));
  assert.deepStrictEqual(e.sides.after, await sides());
  assert.ok(docs[`${S}/statementLines/${b.lines[0].key}`], 'tied');
});

test('it says nothing when it cannot know: help to finish, early help, a top-up, a stopped contribution, a line already tied, an unknown member', async (t) => {
  clock(t);
  const b = bank([['2026-11-10', eft(BP), 75], ['2026-11-11', CASH, 75]]), soc = { regFee: 65, levy: 75 }, m = member(BP), p = pay(9001, BP, 75, '2026-11-10', { status: 'to-check' });
  assert.ok(paidMember(m, p, soc, calls));
  for (const more of [{ topUpOf: 'P-9002' }, { early: { amount: 40 } }, { joinGroup: 'JF-9001' }, { boost: 'C-9001', plan: { boost: 10 } }, { plan: { helps: { 'C-9001': 10 } } }]) assert.strictEqual(paidMember(m, { ...p, ...more }, soc, calls), null, JSON.stringify(more));
  assert.strictEqual(paidMember(m, p, soc, [{ ...calls[0], open: false, stopped: { at: at('2026-11-20') } }]), null);
  assert.deepStrictEqual(m, member(BP), 'the member is never changed');
  store(kase({ ...b, members: [m], calls, payments: [p, pay(9003, BP, 75, '2026-11-11')], ties: [tie(b.lines[1], ['P-9003'])] }));
  for (const ask of [{ kind: 'record', key: b.lines[0].key, bp: 'BP-9999' }, { kind: 'confirm', nos: ['P-9999'] }, { kind: 'confirm', nos: ['P-9003'] }, { kind: 'tie', keys: [b.lines[1].key], nos: ['P-9003'] }, { kind: 'tie', keys: [], nos: [] }, { kind: 'date', key: b.lines[0].key, nos: ['P-9003'] }]) assert.strictEqual(await effect(ask), null, JSON.stringify(ask));
  await assert.rejects(effect({ kind: 'reject' }), /Unknown row/);
});
