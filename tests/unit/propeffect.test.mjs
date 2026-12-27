// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0 (WO-08), "If you do this" and Claude's evidence: for every kind Claude may propose, what the admin is shown before is what the
// app then really does, to the member and to Bank vs app. Every payment, credit and tie here is made by the app's own calls (confirmed,
// tied at the confirm or later by two admins), so the effect is checked against records written in each of those ways. Then the rules:
// evidence is required, an effect that changed is not accepted, one Claude is not certain of is decided on its own, and a proposal saved
// before 2.105.0 still opens, is decided and is put back. Every name, number and amount is invented (cases/build.mjs).
import test from 'node:test';
import assert from 'node:assert';
import { as, at, bank, call, CASH, eft, fromStore, kase, member, pay, S, ST, store, tie } from './cases/build.mjs';
import { LIKELY, PROOF } from './evidence.mjs';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import * as ledger from '../../supabase/functions/api/lib/ledger.js';
import * as E from '../../supabase/functions/api/lib/propeffect.js';
import '../../supabase/functions/api/lib/app.js'; // every kind is registered
import { adminBankGap, adminTieAsk } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminProposalAdd, adminProposalDecide, adminProposalOpen, adminProposalPutBack, adminProposals } from '../../supabase/functions/api/lib/adminproposals.js';
import { adminApprovalOpen, adminApprovals, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';

const BP = 'BP-9101', KINDS = ['setAmount', 'removeCopy', 'tieHandMoney', 'setMethod', 'moveToLine', 'setPaidDate'];
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const propose = (data) => adminProposalAdd(robot({ evidence: PROOF, ...data }));
const errOf = (p) => p.then(() => '', (e) => String(e.message || e));
/** 25 November 2026, and a minute later each time (the app reads the order from these times). */
const clock = (t) => { t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-11-25T08:00:00Z') }); return () => t.mock.timers.tick(60e3); };

/** A case in the store with every kind on, and its waiting payments confirmed by the app: ok: { 'P-9101': lineKey | '' (typed reason) }. */
async function world(k, tick, ok = {}) {
  const docs = store(k);
  docs[`${S}/private/proposals`] = { on: true, kinds: Object.fromEntries(KINDS.map((x) => [x, { on: true }])) };
  for (const [no, lineKey] of Object.entries(ok)) { tick(); await adminDecidePayment(as('one', { no, decision: 'confirmed', handOk: true, ...(lineKey ? { lineKey } : { noLineWhy: 'invented: the line comes later' }) })); }
  tick();
  return docs;
}
/** The way a tie comes later: asked by one admin, approved by another. */
async function tieLater(key, no) { const r = await adminTieAsk(as('one', { ties: [{ keys: [key], payNos: [no] }], reason: 'invented tie' })); await adminFixDecide(as('two', { no: r.no, decision: 'confirmed' })); }
/** A payment worth more than its line (no tie of it can be asked today): the tie as the app wrote it when it was captured so. */
const tiedAsCaptured = (docs, l, no) => { docs[`${S}/statementLines/${l.key}`] = tie(l, [no]); };
/** What the app says now of the member and of Bank vs app. */
async function now(docs, bp = BP) {
  const { gap } = await adminBankGap(as('super', { id: ST }));
  return { member: E.memberNow(docs[`${S}/members/${bp}`], docs[S], fromStore(docs, {}).calls), sides: gap.sides };
}
/** Proposed, accepted and confirmed; the effect kept on it is what was before and what is after. Returns { q, before, after, lines }. */
async function check(docs, data, opens = ['line'], bp = BP) {
  const before = await now(docs, bp), r = await propose(data), q = () => docs[`${S}/proposals/${r.no}`], e = q().effect;
  assert.deepStrictEqual([e.member.before, e.sides.before], [before.member, before.sides], 'before');
  assert.deepStrictEqual(r.effect, E.effectLines(e));
  await adminProposalDecide(as('two', { step: 'accept', no: r.no }));
  for (const what of opens) await adminProposalOpen(as('three', { no: r.no, what }));
  await adminProposalDecide(as('three', { step: 'confirm', no: r.no }));
  assert.strictEqual(q().status, 'confirmed');
  const after = await now(docs, bp);
  assert.deepStrictEqual([e.member.after, e.sides.after], [after.member, after.sides], 'after: what the admin was shown is what the app did');
  return { q: q(), before, after, lines: r.effect };
}

/* ---------------- what is shown is what happens, for every kind ---------------- */

const tooMuch = (more = {}) => { const b = bank([['2026-11-10', eft(BP), 75]]); return kase({ ...b, members: [member(BP)], calls: [call(9001, '2026-11-08')], payments: [pay(9101, BP, 150, '2026-11-10', { status: 'to-check', ...more })] }); };

test('setAmount: the money paid ahead that comes off, and R75 less more in the app', async (t) => {
  const tick = clock(t), k = tooMuch(), docs = await world(k, tick, { 'P-9101': '' });
  tiedAsCaptured(docs, k.lines[0], 'P-9101');
  const r = await check(docs, { kind: 'setAmount', payNo: 'P-9101', to: 75, read: 75, lineKey: k.lines[0].key, reason: 'bank line R75, captured as R150' });
  assert.deepStrictEqual([r.before.member.credit, r.after.member.credit, r.before.sides.appMore, r.after.sides.appMore], [75, 0, 7500, 0]);
  assert.deepStrictEqual(r.lines, [`${BP} still owes nothing.`, 'Money paid ahead is R75 now, then R0.', 'Support is not on hold, before or after.', 'The app has more: R75 now, then R0.', '(Bank vs app, statement to 30 Nov.)']);
});

test('setAmount: a contribution that money paid ahead paid is owed again, and it says so', async (t) => {
  const tick = clock(t), k = { ...tooMuch(), calls: [call(9001, '2026-11-08'), call(9002, '2026-11-24', { due: at('2026-12-01') })] }, docs = await world(k, tick, { 'P-9101': '' });
  tiedAsCaptured(docs, k.lines[0], 'P-9101');
  const r = await check(docs, { kind: 'setAmount', payNo: 'P-9101', to: 75, read: 75, lineKey: k.lines[0].key, reason: 'bank line R75, captured as R150' });
  assert.deepStrictEqual([r.before.member.owes, r.after.member.owes], [[], [{ no: 'L-9002', amount: 75 }]]);
  assert.strictEqual(r.lines[0], `${BP} owes nothing now, then R75 (L-9002).`);
});

test('removeCopy: a waiting copy of a confirmed payment changes nothing for the member', async (t) => {
  const tick = clock(t), b = bank([['2026-11-10', eft(BP), 75]]);
  const k = kase({ ...b, members: [member(BP)], calls: [call(9001, '2026-11-08')], payments: [pay(9101, BP, 75, '2026-11-10', { status: 'to-check' }), pay(9102, BP, 75, '2026-11-12', { status: 'to-check', source: 'statement', receivedAt: at('2026-11-20') })] });
  const docs = await world(k, tick, { 'P-9101': b.lines[0].key });
  docs[`${S}/deposits/dep-9102`] = { id: 'dep-9102', date: '2026-11-10', desc: b.lines[0].desc, amount: 75, status: 'assigned', bp: BP, payNo: 'P-9102', lineKey: b.lines[0].key }; // recorded again from the same line
  const r = await check(docs, { kind: 'removeCopy', payNo: 'P-9102', lineKey: b.lines[0].key, copyOf: 'P-9101', reason: 'same line R75 recorded twice' });
  assert.deepStrictEqual(r.lines, [`Nothing changes for ${BP}: what they owe, money paid ahead and hold stay the same.`, 'Bank vs app stays the same (statement to 30 Nov).']);
});

/** R75 added by hand as money paid ahead, the way the app wrote it while admins could (money.js, until 2.91.8). */
function handMoney(docs, tick) {
  tick();
  const when = new Date(), m = docs[`${S}/members/${BP}`], id = ledger.creditEntryId(BP, when.getTime());
  m.credit += 75; m.creditLog = [...m.creditLog, { amount: 75, reason: 'Paid ahead (bank deposit)', by: 'Admin one', at: when }];
  docs[`${S}/ledger/${id}`] = { id, dir: 'in', kind: 'credit', amount: 75, day: '2026-11-25', ref: BP, bp: BP };
  tick();
  return id;
}
test('tieHandMoney: money added by hand and its bank line are both explained', async (t) => {
  const tick = clock(t), b = bank([['2026-11-24', eft(BP), 75]]), k = kase({ ...b, members: [member(BP)], calls: [] });
  const docs = await world(k, tick), entry = handMoney(docs, tick);
  const r = await check(docs, { kind: 'tieHandMoney', bp: BP, entry, lineKey: b.lines[0].key, reason: 'bank line R75 matches money added by hand' });
  assert.deepStrictEqual([r.before.sides, r.after.sides], [{ bankMore: 7500, appMore: 7500, explained: 0 }, { bankMore: 0, appMore: 0, explained: 0 }]);
});

test('removeCopy of money added by hand: its line is tied to the hand money in the same save, and it is shown', async (t) => {
  const tick = clock(t), b = bank([['2026-11-25', eft(BP), 75]]);
  const k = kase({ ...b, members: [member(BP)], calls: [], payments: [pay(9101, BP, 75, '2026-11-25', { status: 'to-check', source: 'statement', items: ['ADV1'] })],
    deposits: [{ id: 'dep-9101', date: '2026-11-25', desc: b.lines[0].desc, amount: 75, status: 'assigned', bp: BP, payNo: 'P-9101', lineKey: b.lines[0].key }] });
  const docs = await world(k, tick), entry = handMoney(docs, tick);
  const r = await check(docs, { kind: 'removeCopy', payNo: 'P-9101', lineKey: b.lines[0].key, copyOf: entry, reason: 'same line R75 added by hand' });
  assert.deepStrictEqual(r.after.sides, { bankMore: 0, appMore: 0, explained: 0 });
});

test('setMethod: only how it was paid changes; the R5 deposit fee stays explained', async (t) => {
  const tick = clock(t), b = bank([['2026-11-10', CASH, 80]]);
  const k = kase({ ...b, members: [member(BP)], calls: [call(9001, '2026-11-08')], payments: [pay(9101, BP, 75, '2026-11-10', { status: 'to-check', method: 'Cash to an admin', source: 'cash' })] });
  const docs = await world(k, tick, { 'P-9101': '' });
  await tieLater(b.lines[0].key, 'P-9101');
  const r = await check(docs, { kind: 'setMethod', payNo: 'P-9101', lineKey: b.lines[0].key, method: 'Cash deposit', reason: 'bank line shows cash deposit' });
  assert.deepStrictEqual([r.before, r.after.sides], [r.after, { bankMore: 0, appMore: 0, explained: 500 }]);
});

test('moveToLine: to its own line, and the old line is tied to money added by hand in the same save', async (t) => {
  const tick = clock(t), b = bank([['2026-11-19', eft(BP), 75], ['2026-11-24', eft(BP), 75]]);
  const k = kase({ ...b, members: [member(BP)], calls: [], payments: [pay(9101, BP, 75, '2026-11-19', { status: 'to-check', items: ['ADV1'] })] });
  const docs = await world(k, tick, { 'P-9101': b.lines[1].key });
  handMoney(docs, tick);
  const r = await check(docs, { kind: 'moveToLine', payNo: 'P-9101', fromKey: b.lines[1].key, lineKey: b.lines[0].key, reason: 'its own line is 2026-11-19 R75' }, ['line', 'from']);
  assert.deepStrictEqual([r.before.sides, r.after.sides], [{ bankMore: 7500, appMore: 7500, explained: 0 }, { bankMore: 0, appMore: 0, explained: 0 }]);
});

test('setPaidDate: nothing for the member, and the same money on another day of the statement', async (t) => {
  const tick = clock(t), b = bank([['2026-11-10', eft(BP), 75]]);
  const docs = await world(kase({ ...b, members: [member(BP)], calls: [], payments: [pay(9101, BP, 75, '2026-11-12', { status: 'to-check', items: ['ADV1'] })] }), tick, { 'P-9101': '' });
  await tieLater(b.lines[0].key, 'P-9101');
  await check(docs, { kind: 'setPaidDate', payNo: 'P-9101', date: '2026-11-10', lineKey: b.lines[0].key, reason: 'bank line 2026-11-10 R75' });
});

/* ---------------- the evidence ---------------- */

test('the evidence (pure): what agrees, how sure and what else it could be are all needed; numbers and plain words only', () => {
  const key = 'L00000000000000a1', no = (v) => P.cleanProof(v, [key]).error;
  assert.deepStrictEqual(P.cleanProof({ ...PROOF, lineKey: key }, [key]).proof, { agrees: ['amount', 'date'], sure: 'certain', rival: 'none found' });
  assert.deepStrictEqual(P.cleanProof(LIKELY).proof.rival, { what: 'P-0900', why: 'same amount and date' });
  assert.match(no(undefined), /Without it nothing is proposed/);
  assert.match(no({ ...PROOF, agrees: [] }), /Say what agrees/);
  assert.match(no({ ...PROOF, agrees: ['amount', 'feeling'] }), /Say what agrees/);
  assert.match(no({ ...PROOF, sure: 'very' }), /how sure/);
  assert.match(no({ ...PROOF, rival: undefined }), /what else it could be/);
  assert.match(no({ ...PROOF, rival: { what: 'another member', why: 'same amount' } }), /what else it could be/);
  assert.match(no({ ...PROOF, rival: { what: 'P-0900', why: 'Thandi said so' } }), /never a name/);
  assert.match(no({ ...PROOF, lineKey: 'L00000000000000b2' }), /not about/);
});

test('without evidence, or with a slip that is not there, nothing is proposed', async (t) => {
  const tick = clock(t), k = tooMuch(), docs = await world(k, tick, { 'P-9101': '' });
  tiedAsCaptured(docs, k.lines[0], 'P-9101');
  const data = { kind: 'setAmount', payNo: 'P-9101', to: 75, read: 75, lineKey: k.lines[0].key, reason: 'bank line R75, captured as R150' }, was = structuredClone(docs);
  assert.match(await errOf(propose({ ...data, evidence: undefined })), /^Not proposed: Say what agrees/);
  assert.match(await errOf(propose({ ...data, evidence: { ...PROOF, agrees: ['amount', 'slip'] } })), /P-9101 has no slip/);
  assert.deepStrictEqual(docs, was);
});

/* ---------------- worked out again when it is accepted ---------------- */

test('it would do something else by then: not accepted; the new one is kept, shown, and accepted the next time', async (t) => {
  const tick = clock(t), k = tooMuch(), docs = await world(k, tick, { 'P-9101': '' });
  tiedAsCaptured(docs, k.lines[0], 'P-9101');
  const { no } = await propose({ kind: 'setAmount', payNo: 'P-9101', to: 75, read: 75, lineKey: k.lines[0].key, reason: 'bank line R75, captured as R150' }), q = () => docs[`${S}/proposals/${no}`];
  const v = AP.versionOf(`prop:${no}`, q());
  // A contribution opens meanwhile and the R75 paid ahead pays it: taking the R75 off now makes it owed again.
  docs[`${S}/calls/L-9002`] = call(9002, '2026-11-25', { due: at('2026-12-02') }); const m = docs[`${S}/members/${BP}`];
  m.calls = { ...m.calls, 'L-9002': 'credit' }; m.credit = 0; m.creditLog = [...m.creditLog, { amount: -75, reason: 'Paid L-9002 from credit', ref: 'L-9002', by: 'The app', at: new Date() }];
  tick();
  assert.match(await errOf(adminProposalDecide(as('two', { step: 'accept', no }))), new RegExp(`^${no} would do something else now than it showed: what it does to the member changed\\. Nothing changed\\.`));
  assert.strictEqual(q().status, 'proposed');
  assert.deepStrictEqual(q().effect.member.after.owes, [{ no: 'L-9002', amount: 75 }]);
  assert.notStrictEqual(AP.versionOf(`prop:${no}`, q()), v, 'an opening of the old one does not count any more');
  tick();
  await adminProposalDecide(as('two', { step: 'accept', no }));
  assert.strictEqual(q().status, 'accepted');
});

test('effectMoved (pure): other fixes change the totals, not what this one does; only that stops it', () => {
  const e = (before, after, sides) => ({ member: { bp: BP, before: { credit: before, hold: '', owes: [] }, after: { credit: after, hold: '', owes: [] } }, sides });
  const s = (a, b) => ({ before: { bankMore: 0, appMore: a, explained: 0 }, after: { bankMore: 0, appMore: b, explained: 0 } });
  assert.strictEqual(E.effectMoved(e(75, 0, s(7500, 0)), e(75, 0, s(30000, 22500))), '', 'the same R75 less');
  assert.strictEqual(E.effectMoved(e(75, 0, s(7500, 0)), e(75, 0, s(7500, 7500))), 'what it does to Bank vs app');
  assert.strictEqual(E.effectMoved(e(75, 0, s(7500, 0)), e(150, 75, s(7500, 0))), 'what it does to the member');
  assert.strictEqual(E.effectMoved(e(75, 75, null), e(150, 150, null)), '', 'the member paid something: this one never touches them');
  assert.strictEqual(E.effectMoved(e(75, 75, null), e(75, 75, s(0, 0))), 'what it does to Bank vs app', 'a statement was saved meanwhile: it is shown first');
  assert.deepStrictEqual([E.effectMoved(undefined, e(0, 0, null)), E.effectLines(undefined), E.proofLines(undefined), E.isLikely({})], ['', [], [], false], 'saved before 2.105.0');
});

/* ---------------- one Claude is not certain of ---------------- */

/** Two payments captured as cash whose lines show a transfer: P-9101 and P-9102, each with its own proposal. */
async function two(t, second = LIKELY) {
  const tick = clock(t), b = bank([['2026-11-10', eft(BP), 75], ['2026-11-12', eft('BP-9102'), 80]]);
  const B2 = 'BP-9102', p = (n, bp, amount, day) => pay(n, bp, amount, day, { status: 'to-check', method: 'Cash to an admin', source: 'cash', items: ['ADV1'] });
  const docs = await world(kase({ ...b, members: [member(BP), member(B2)], calls: [], payments: [p(9101, BP, 75, '2026-11-10'), p(9102, B2, 80, '2026-11-12')] }), tick, { 'P-9101': '', 'P-9102': '' });
  await tieLater(b.lines[0].key, 'P-9101'); await tieLater(b.lines[1].key, 'P-9102');
  const of = (n, i, evidence) => propose({ kind: 'setMethod', payNo: `P-${n}`, lineKey: b.lines[i].key, method: 'EFT', reason: 'bank line shows payment received', evidence });
  return { docs, tick, sure: (await of(9101, 0, PROOF)).no, likely: (await of(9102, 1, second)).no };
}
const row = async (who, no) => (await adminApprovals(as(who, {}))).rows.find((r) => r.key === `prop:${no}`);

test('a likely one is never decided with others: not on the proposals call, not in Approvals, and it is left out of "Tick all"', async (t) => {
  const { docs, sure, likely } = await two(t), keys = [`prop:${sure}`, `prop:${likely}`];
  assert.match(await errOf(adminProposalDecide(as('two', { step: 'confirm', nos: [sure, likely] }))), new RegExp(`not certain of ${likely}`));
  for (const step of ['accept', 'confirm', 'reject']) assert.match(await errOf(adminApprovalsDecide(as('two', { step, keys, chip: 'unsure' }))), new RegExp(`not certain of ${likely}`), step);
  assert.deepStrictEqual([sure, likely].map((n) => docs[`${S}/proposals/${n}`].status), ['proposed', 'proposed']);
  const [a, b] = [await row('two', sure), await row('two', likely)];
  assert.deepStrictEqual([a.likely, a.skipAll, b.likely, b.skipAll, b.tick], [undefined, false, true, true, 'accept']);
  assert.match(b.proof[0], /Claude is NOT certain, only likely/);
  assert.strictEqual(b.proof[1], 'What else it could be: P-0900 (same amount and date).');
});

test('a likely one is opened first, then accepted by itself; the confirm needs the other admin to open it too', async (t) => {
  const { docs, tick, likely } = await two(t), key = `prop:${likely}`, decide = async (who, step) => (await adminApprovalsDecide(as(who, { step, keys: [key] }))).results[0];
  assert.match((await decide('two', 'accept')).error, /Open Q-0002 first/);
  await adminApprovalOpen(as('two', { key }));
  assert.strictEqual((await decide('two', 'accept')).ok, true);
  tick();
  assert.strictEqual((await adminApprovalOpen(as('three', { op: 'inline', keys: [key] })).catch((e) => ({ refused: [{ why: e.message }] }))).refused.length, 1, 'never shown on its line with others');
  assert.match((await decide('three', 'confirm')).error, /Open Q-0002 first/);
  await adminApprovalOpen(as('three', { key }));
  assert.strictEqual((await decide('three', 'confirm')).ok, true);
  assert.strictEqual(docs[`${S}/payments/P-9102`].method, 'EFT');
});

test('Approvals: the row says "If you do this"; the short words on the row only when something changes', async (t) => {
  const tick = clock(t), k = tooMuch(), docs = await world(k, tick, { 'P-9101': '' });
  tiedAsCaptured(docs, k.lines[0], 'P-9101');
  const { no } = await propose({ kind: 'setAmount', payNo: 'P-9101', to: 75, read: 75, lineKey: k.lines[0].key, reason: 'bank line R75, captured as R150' });
  const r = await row('two', no);
  assert.deepStrictEqual(r.does, E.effectLines(docs[`${S}/proposals/${no}`].effect));
  assert.strictEqual(r.doesShort, 'paid ahead R75, then R0; the app has R75 more, then R0');
  assert.deepStrictEqual(r.proof, ['Claude says the amount and the date agree. Claude is certain.', 'It looked for other money this could be: none found.']);
});
test('Approvals: a row that only puts a record right has no short words on it, and still says "Nothing changes" when opened', async (t) => {
  const { sure } = await two(t), r = await row('two', sure);
  assert.strictEqual(r.doesShort, undefined);
  assert.match(r.does[0], /^Nothing changes for BP-9101/);
});

/* ---------------- saved before 2.105.0 ---------------- */

test('a proposal saved before 2.105.0 (no evidence, no effect) opens, is accepted in a batch, confirmed and put back', async (t) => {
  const { docs, tick, sure, likely } = await two(t, PROOF);
  for (const n of [sure, likely]) { const p = docs[`${S}/proposals/${n}`]; delete p.effect; for (const f of ['agrees', 'sure', 'rival']) delete p.evidence[f]; }
  const r = await row('two', sure);
  assert.deepStrictEqual([r.does, r.proof, r.likely, r.skipAll], [undefined, undefined, undefined, false]);
  const keys = [`prop:${sure}`, `prop:${likely}`];
  assert.strictEqual((await adminApprovalsDecide(as('two', { step: 'accept', keys }))).done, 2);
  tick();
  for (const key of keys) await adminApprovalOpen(as('three', { key }));
  assert.strictEqual((await adminApprovalsDecide(as('three', { step: 'confirm', keys }))).done, 2);
  assert.strictEqual(docs[`${S}/payments/P-9101`].method, 'EFT');
  tick();
  const back = await adminProposalPutBack(as('two', { no: sure, reason: 'invented reason' }));
  assert.match((await adminProposals(as('two', {}))).list.find((p) => p.no === back.no).words, /P-9101/);
  await adminProposalOpen(as('three', { no: back.no, what: 'line' })).catch(() => {});
  const c = await adminProposalDecide(as('three', { step: 'confirm', no: back.no }));
  assert.deepStrictEqual([c.results[0].error, docs[`${S}/payments/P-9101`].method], [undefined, 'Cash to an admin']);
});
