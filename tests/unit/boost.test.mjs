// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.0, help to finish (the "boost", boost.js): when it can start, the amount each member is asked, who sees it, giving with a
// payment or from money paid ahead, never a hold, closing at R15,000 (with the boost pot too), giving back from late contributions
// in proportion, the 90-day write-off, and that the ledger and every member's credit still add up. Made-up names and data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { boostEach, startBlock, askable, askFor, boostState, backPlan, endOf, openAt, adminBoost, memberBoost, settleBoost, settleBoosts, boostBusy, shortName,
  giftBlock, windowAsked, familyPaid, undoBlock, BOOST_SHORT, BOOST_MOST, BOOST_MONTH, BOOST_WINDOW, BACK_DAYS } from '../../supabase/functions/api/lib/boost.js';
import { familyMoney, partRoom } from '../../supabase/functions/api/lib/parts.js';
import { adminPot } from '../../supabase/functions/api/lib/pot.js';
import { submitPayment } from '../../supabase/functions/api/lib/member.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminPayoutPaid, adminPayoutPrepare } from '../../supabase/functions/api/lib/payout.js';
import { payoutEntry } from '../../supabase/functions/api/lib/ledger.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminUndoClosedPayment } from '../../supabase/functions/api/lib/adminclosedundo.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { bankEvidence, bankedWith, creditUse, seenIn } from '../../supabase/functions/api/lib/banked.js';
import { advanceFigures } from '../../supabase/functions/api/lib/advance.js';
import { undoPlan } from '../../supabase/functions/api/lib/rules.js';
import { canRead } from '../../supabase/functions/api/lib/reads.js';

/** The nightly check, on a night the backup ran (2.103.0: it checks that too). */
const nightCheck = () => { docs['societies/demo/stats/storage'] = { backupAt: new Date() }; return runMoneyCheck('demo'); };
const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), limit = 15000;
const bpOf = (n) => `BP-${String(n).padStart(4, '0')}`;
let docs;
const admin = (data, email = 'one@test.local') => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
const me = (bp, data, extra = {}) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp, ...extra } }, data });
const ON = { op: 'on', why: 'WhatsApp poll, 5 to 12 January: 140 yes, 9 no' };
const member = (bp) => docs[`${S}/members/${bp}`];
const boost = () => docs[`${S}/boosts/C-0001`];

/**
 * A made-up society: 20 members (BP-0001 to BP-0020), all active with the joining fee paid. The late Gogo Testing's contribution
 * (L-0001, R750 each so the numbers stay small) ended 10 days ago: 18 paid it (R13,500, R1,500 short), each with a payment seen in
 * the bank and in the ledger. BP-0019 is on hold; BP-0020 has not paid. The request C-0001 is BP-0021's (the family's own member).
 */
function setup({ society = {}, paid = 18, each = 750 } = {}) {
  docs = { [S]: { levy: 75, payout: limit, adminCount: 2, payoutApprovers: [{ email: 'one@test.local', name: 'one' }, { email: 'two@test.local', name: 'two' }], ...society },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: each, person: 'Gogo Testing', requestNo: 'C-0001', openedAt: ago(20), closedAt: ago(10), due: ago(15) },
    [`${S}/requests/C-0001`]: { no: 'C-0001', bp: 'BP-0021', callId: 'L-0001', status: 'approved', person: 'Gogo Testing', claimant: 'Sipho Test' } };
  for (let n = 1; n <= 21; n++) {
    const bp = bpOf(n);
    docs[`${S}/members/${bp}`] = { bp, name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, family: [], credit: 0, creditLog: [], calls: {},
      popia: { version: '1', acceptedAt: ago(30) }, popiaAt: ago(30), popiaVersion: '1' };
    if (n <= paid) latePay(n, each, 'L-0001', ago(12));
  }
  member('BP-0019').onHold = { since: ago(5), callId: 'L-0000' };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
/** A confirmed payment for a contribution, seen in the bank, with its ledger entry. */
function latePay(n, amount, callId, at = ago(1)) {
  const bp = bpOf(n), no = `P-${String(n).padStart(4, '0')}`;
  docs[`${S}/members/${bp}`].calls[callId] = 'paid';
  docs[`${S}/payments/${no}`] = { no, bp, amount, status: 'confirmed', paidOn: at.toISOString().slice(0, 10), items: [callId], applied: { paid: [callId], credit: 0, roundup: 0, parts: { contrib: amount } }, seenOnStatement: { at }, receivedAt: at, decidedAt: at };
  docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, parts: { contrib: amount }, ref: no, day: at.toISOString().slice(0, 10) };
}
/** Money paid ahead from a payment seen in the bank (as adminDecidePayment keeps it). */
function ahead(n, amount) {
  const bp = bpOf(n), no = `P-1${String(n).padStart(3, '0')}`, at = ago(3);
  docs[`${S}/payments/${no}`] = { no, bp, amount, status: 'confirmed', paidOn: at.toISOString().slice(0, 10), items: ['ADV1'], applied: { paid: [], credit: amount, roundup: 0, parts: { ahead: amount } }, seenOnStatement: { at }, receivedAt: at, decidedAt: at };
  docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, parts: { ahead: amount }, ref: no, day: at.toISOString().slice(0, 10) };
  Object.assign(member(bp), { credit: amount, creditLog: [{ amount, reason: `Paid R${amount} in advance (${no})`, ref: no, by: 'Admin two', at }] });
}
const startIt = async () => { await adminBoost(admin(ON)); return adminBoost(admin({ op: 'start', no: 'C-0001' }, 'two@test.local')); };
const checksFail = async () => (await nightCheck()).checks.filter((c) => c.status !== 'ok').map((c) => `${c.id}: ${c.items.join('; ')}`);

/* ---------- the rules, pure ---------- */

test('the amount: what is missing shared by the members asked, rounded UP to R5, at most R30, at most R50 a month', () => {
  const e = (short, asked, monthAsked) => boostEach({ short, asked, monthAsked });
  assert.deepStrictEqual([e(1500, 200), e(1500, 300), e(1500, 100), e(1501, 100), e(1500, 151), e(3000, 50)], [10, 5, 15, 20, 10, BOOST_MOST]);
  assert.deepStrictEqual([e(3000, 50, 30), e(3000, 50, 45), e(3000, 50, 47), e(3000, 50, 50), e(3000, 50, 60)], [20, 5, 0, 0, 0], 'never past R50 in a month');
  assert.deepStrictEqual([e(1500, 0), e(0, 100), e(-5, 100)], [0, 0, 0]);
  assert.strictEqual(BOOST_MONTH, 50);
});

test('when it can start: switched on, approved, collection ended below R15,000 (2.55.2: any amount), once per death, never with the pot', () => {
  const call = { open: false, openedAt: ago(20) }, r = { status: 'approved' }, ok = { r, call, collected: 13500, limit, on: true };
  assert.strictEqual(startBlock(ok), '');
  assert.match(startBlock({ ...ok, on: false }), /off/, 'switched off by default');
  // 2.55.2 (the owner, 22 December 2026, for now): any amount short of R15,000, no longer R1,500 or more.
  assert.deepStrictEqual([13501, 14925, 14995, 14999.5].map((collected) => startBlock({ ...ok, collected })), ['', '', '', '']);
  assert.match(startBlock({ ...ok, collected: 15075 }), /nothing is missing/);
  assert.match(startBlock({ ...ok, collected: 15000 }), /nothing is missing/);
  assert.match(startBlock({ ...ok, call: { open: true, openedAt: ago(3) }, collected: 9000 }), /still contributing/, 'collection has not ended');
  assert.strictEqual(startBlock({ ...ok, call: { open: true, openedAt: ago(8) }, collected: 9000 }), '', 'day 7 has passed: collection ended');
  assert.match(startBlock({ ...ok, r: { ...r, boost: { stopped: true } } }), /once per death/, 'even when it was stopped');
  assert.match(startBlock({ ...ok, r: { ...r, potTop: { amount: 500 } } }), /boost pot/);
  assert.match(startBlock({ ...ok, r: { status: 'paid' } }), /approved/);
  assert.match(startBlock({ ...ok, r: { ...r, partsStop: { stopped: true } } }), /stopped/);
  assert.strictEqual(BOOST_SHORT, 0, 'the least that must be missing: none');
});

test('who is asked: active, joining fee paid, not on hold, not the family\'s own member, and not one who already helped', () => {
  const soc = { regFee: 50, boost: { on: true } }, b = { bp: 'BP-0021', each: 30, opensAt: ago(1), closesAt: new Date(Date.now() + 6 * DAY), gifts: { 'BP-0003': { amount: 30 } } };
  const m = (more) => ({ bp: 'BP-0001', status: 'active', regFee: { status: 'paid' }, ...more });
  assert.deepStrictEqual([m(), m({ onHold: { since: ago(1) } }), m({ bp: 'BP-0021' }), m({ status: 'left' }), m({ regFee: { status: 'unpaid' } }), m({ bp: 'BP-0003' })].map((x) => askFor(x, soc, b)),
    [30, 0, 0, 0, 0, 0]);
  assert.strictEqual(askable(m(), soc, 'BP-0021'), true);
  assert.strictEqual(askFor(m(), { boost: { on: false } }, b), 0, 'switched off: nobody sees it');
  assert.strictEqual(askFor(m(), soc, { ...b, closesAt: ago(0.01) }), 0, 'its days are over');
  assert.strictEqual(askFor(m(), soc, { ...b, full: true }), 0, 'the family can receive R15,000');
  assert.strictEqual(askFor(m(), soc, { ...b, stopped: { at: ago(0.5) } }), 0);
  assert.deepStrictEqual(boostState({ ...b, opensAt: new Date(Date.now() + DAY) }), { open: false, why: 'waits' }, 'it opens with the contribution in line');
  // A payment that reached the app while it was open still counts when it is confirmed after it closed.
  assert.deepStrictEqual([openAt(b, ago(0.5)), openAt(b, ago(2)), openAt({ ...b, stopped: { at: ago(0.7) } }, ago(0.5))], [true, false, false]);
  assert.strictEqual(shortName('Gogo Thandi Testing'), 'Gogo T.', 'members see a first name and an initial only');
});

test('giving back: in proportion to what each gave, only what the family did not need, never more than was given', () => {
  const gifts = { 'BP-0001': { amount: 30 }, 'BP-0002': { amount: 20 }, 'BP-0003': { amount: 10 } };
  const p = (seen, back) => backPlan({ gifts, back, seen, limit });
  assert.deepStrictEqual(p(14900).all.map((x) => x.add), [0, 0, 0], 'the family still needs it all');
  assert.deepStrictEqual(p(15030).all.map((x) => [x.bp, x.want]), [['BP-0001', 15], ['BP-0002', 10], ['BP-0003', 5]], 'half came in late: half back to each');
  assert.deepStrictEqual(p(15040, { 'BP-0001': 15, 'BP-0002': 10, 'BP-0003': 5 }).all.map((x) => x.add), [5, 3.33, 1.66], 'only what is new, down to the cent');
  assert.deepStrictEqual([p(99999).total, p(99999).all.map((x) => x.want)], [60, [30, 20, 10]], 'never more than was given');
  assert.deepStrictEqual(p(15060, { 'BP-0001': 30 }).all.map((x) => x.add), [0, 20, 10], 'nothing is ever taken back');
});

test('the end: everything back, or after 90 days the rest is written off; it is never promised', () => {
  const b = { opensAt: ago(BACK_DAYS + 1) }, young = { opensAt: ago(10) };
  assert.deepStrictEqual([endOf(young, { given: 60, total: 60, closed: true }), endOf(young, { given: 60, total: 30, closed: true }), endOf(b, { given: 60, total: 30, closed: true }),
    endOf(b, { given: 0, total: 0, closed: true }), endOf(b, { given: 60, total: 30, closed: false })], ['back', '', 'off', 'none', '']);
});

test('the R15,000 limit: what members gave is added to what was collected, never above it, with the pot too', () => {
  assert.deepStrictEqual([familyMoney({ collected: 13500, limit, boost: 600 }), familyMoney({ collected: 14700, limit, boost: 600 }), familyMoney({ collected: 16000, limit, boost: 600 })], [14100, 15000, 15000]);
  assert.strictEqual(familyMoney({ collected: 13500, limit, top: { amount: 1000, collected: 13500 }, boost: 1000 }), 15000, 'pot and help together: never above R15,000');
  assert.strictEqual(familyMoney({ collected: 16000, limit }), 16000, 'no help: as before');
  assert.strictEqual(partRoom({ collected: familyMoney({ collected: 13500, limit, boost: 600 }), limit, ended: true }).room, 14100, '2.119.0: nothing is held back');
});

/* ---------- the server, with a made-up store ---------- */

test('off by default; only a super admin switches it on, writing down the vote; members cannot read it', async () => {
  setup();
  const s = await adminBoost(admin({ op: 'see' }));
  assert.deepStrictEqual([s.on, s.everOn, s.list, s.can], [false, false, [], {}]);
  await assert.rejects(adminBoost(admin({ op: 'start', no: 'C-0001' })), /off/);
  await assert.rejects(adminBoost(admin({ op: 'on', why: 'yes' })), /how the members voted/);
  await assert.rejects(adminBoost(admin(ON, 'two@test.local')), /Only a super admin/);
  assert.deepStrictEqual((await memberBoost(me('BP-0001', { op: 'see' }))).asks, []);
  await adminBoost(admin(ON));
  assert.deepStrictEqual(docs[S].boost, { on: true }, 'members see only that it is on');
  assert.match(docs[`${S}/private/boost`].vote, /140 yes/);
  assert.strictEqual(docs[S].pot, undefined, 'the boost pot is a different thing and stays off');
  for (const path of [`${S}/boosts/C-0001`, `${S}/private/boost`]) assert.strictEqual(await canRead({ role: 'member', sid: 'demo', bp: 'BP-0001' }, path, {}), false, path);
});

test('check first, then start: the server works out every figure; once per death; never for your own family or with the pot', async () => {
  setup();
  await adminBoost(admin(ON));
  assert.deepStrictEqual((await adminBoost(admin({ op: 'see' }))).can, { 'C-0001': { short: 1500, asked: 19, each: 30 } });
  const ck = await adminBoost(admin({ op: 'check', no: 'C-0001' }));
  // R1,500 ÷ 19 members (20 less the one on hold; the family's own member is not asked) = R78.95, rounded up to R80, at most R30.
  assert.deepStrictEqual([ck.short, ck.asked, ck.each, ck.most, ck.closesAt - ck.opensAt], [1500, 19, 30, 570, 7 * DAY]);
  docs[`${S}/admins/two@test.local`].bp = 'BP-0021';
  await assert.rejects(adminBoost(admin({ op: 'start', no: 'C-0001' }, 'two@test.local')), /own membership/);
  delete docs[`${S}/admins/two@test.local`].bp;
  const r = await adminBoost(admin({ op: 'start', no: 'C-0001' }, 'two@test.local'));
  assert.deepStrictEqual([r.each, r.asked, boost().each, boost().given, docs[`${S}/requests/C-0001`].boost.given], [30, 19, 30, 0, 0]);
  await assert.rejects(adminBoost(admin({ op: 'start', no: 'C-0001' })), /once per death/);
  assert.ok(Object.values(docs).some((x) => x.action === 'Started help to finish' && /R1,500 missing; 19 members asked R30 each/.test(x.details)));
  // The pot cannot help this family as well, and a family with the pot cannot get help to finish.
  docs[`${S}/private/pot`] = { on: true, base: {}, vote: 'x', v: 1 }; docs[S].pot = { on: true };
  await assert.rejects(adminPot(admin({ op: 'add', no: 'C-0001' })), /help to finish/);
});

test('2.55.1: the R50 limit counts every help to finish opening within 30 days, not by calendar month', async () => {
  setup();
  docs[`${S}/boosts/C-0009`] = { no: 'C-0009', callId: 'L-0009', each: 30, month: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 7), opensAt: ago(3), closesAt: ago(-4), gifts: {}, given: 0, back: {} };
  await adminBoost(admin(ON));
  assert.strictEqual((await adminBoost(admin({ op: 'check', no: 'C-0001' }))).each, 20, 'R50 less the R30 already asked');
  docs[`${S}/boosts/C-0009`].each = 50;
  await assert.rejects(adminBoost(admin({ op: 'check', no: 'C-0001' })), /at most R50 in any 30 days/);
  // Across a month boundary (the 28th and the 2nd): still counted. 31 days apart: not counted.
  const d = (iso) => Date.parse(iso);
  const b28 = [{ no: 'C-0009', each: 30, month: '2027-01', opensAt: new Date('2027-01-28T08:00:00Z') }];
  assert.deepStrictEqual([windowAsked(b28, d('2027-02-02T08:00:00Z')), windowAsked(b28, d('2027-02-28T09:00:00Z')), windowAsked(b28, d('2027-01-20T08:00:00Z'))], [30, 0, 30], 'either side, 30 days');
  assert.strictEqual(boostEach({ short: 3000, asked: 50, monthAsked: windowAsked(b28, d('2027-02-02T08:00:00Z')) }), 20, 'R30 on the 28th and R30 on the 2nd is past R50');
  assert.strictEqual(BOOST_WINDOW, 30);
});

test('members see it only when asked: never on hold, never the family\'s own member, never after helping; view-as cannot give', async () => {
  setup();
  ahead(1, 30); ahead(19, 30);
  await startIt();
  const see = async (bp) => (await memberBoost(me(bp, { op: 'see' }))).asks;
  assert.deepStrictEqual(await see('BP-0001'), [{ no: 'C-0001', person: 'Gogo T.', amount: 30, until: boost().closesAt.getTime(), credit: true }]);
  assert.deepStrictEqual([(await see('BP-0002'))[0].credit, await see('BP-0019'), await see('BP-0021')], [false, [], []], 'no money paid ahead; on hold; the family');
  await assert.rejects(memberBoost(me('BP-0001', { op: 'give', no: 'C-0001' }, { viewAs: 'one@test.local' })), /read only/);
  await assert.rejects(memberBoost(me('BP-0019', { op: 'give', no: 'C-0001' })), /closed/, 'on hold: not asked');
  await assert.rejects(memberBoost(me('BP-0002', { op: 'give', no: 'C-0001' })), /not have enough money paid ahead/);
});

test('giving from money paid ahead: one tap, a credit line, never a hold and never a contribution; only once', async () => {
  setup();
  ahead(1, 50);
  await startIt();
  const before = structuredClone(member('BP-0001'));
  const r = await memberBoost(me('BP-0001', { op: 'give', no: 'C-0001' }));
  const m = member('BP-0001');
  assert.deepStrictEqual([r.amount, r.credit, m.credit, m.calls, m.onHold, m.creditLog.at(-1).amount, m.creditLog.at(-1).reason], [30, 20, 20, before.calls, undefined, -30, 'Help to finish L-0001 (C-0001)']);
  assert.deepStrictEqual([boost().given, boost().givers, boost().gifts['BP-0001'].via, docs[`${S}/requests/C-0001`].boost.given], [30, 1, 'credit', 30]);
  assert.deepStrictEqual((await memberBoost(me('BP-0001', { op: 'see' }))).asks, [], 'helped: not asked again');
  assert.deepStrictEqual((await memberBoost(me('BP-0001', { op: 'see' }))).mine, [{ no: 'C-0001', person: 'Gogo T.', gave: 30, back: 0, state: 'giving', at: new Date(boost().gifts['BP-0001'].at).getTime() }]);
  // 2.112.0: the helper bead of the month this one opened in: only the member who gave is told, and only the month.
  assert.deepStrictEqual((await memberBoost(me('BP-0001', { op: 'see' }))).beads, [boost().month]);
  for (const bp of ['BP-0002', 'BP-0019', 'BP-0021']) assert.deepStrictEqual((await memberBoost(me(bp, { op: 'see' }))).beads, [], bp);
  await assert.rejects(memberBoost(me('BP-0001', { op: 'give', no: 'C-0001' })), /already helped/);
  // Money paid ahead pays the member's own contributions first: with something owed, it cannot be given.
  ahead(2, 75);
  docs[`${S}/calls/L-0002`] = { id: 'L-0002', open: true, amount: 75, person: 'Made Up', openedAt: ago(1) };
  await assert.rejects(memberBoost(me('BP-0002', { op: 'give', no: 'C-0001' })), /pay what you owe first/);
  assert.deepStrictEqual(await checksFail(), [], 'the ledger, every credit and help to finish still add up');
});

test('giving with a payment: it goes through the usual check, an admin confirms it, and the gift is taken then', async () => {
  setup();
  await startIt();
  const slip = { type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('made-up slip boost')]).toString('base64'), name: 's.png' };
  const r = await submitPayment(me('BP-0002', { rid: 'rid-made-up-boost-0001', amount: 30, paidOn: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), method: 'EFT', file: slip, boost: 'C-0001' }));
  const p = docs[`${S}/payments/${r.payNo}`];
  // 2.62.0: the new shape (a payment can help several families): helps and plan.helps.
  assert.deepStrictEqual([p.status, p.helps, p.items, p.plan.helps, p.plan.credit, p.boost], ['to-check', ['C-0001'], [], { 'C-0001': 30 }, 0, undefined]);
  assert.match(p.checks, /R30 of this is to help finish for C-0001 \(the member's choice\)/);
  assert.strictEqual(boost().given, 0, 'nothing is given before an admin confirms it');
  await adminDecidePayment(admin({ no: r.payNo, decision: 'confirmed' }, 'two@test.local'));
  const m = member('BP-0002'), q = docs[`${S}/payments/${r.payNo}`], e = docs[`${S}/ledger/pay-${r.payNo}`];
  assert.deepStrictEqual([q.status, q.applied.credit, q.applied.boost, e.amount, e.parts.ahead, m.credit], ['confirmed', 30, 30, 30, 30, 0]);
  assert.deepStrictEqual(m.creditLog.map((x) => [x.amount, x.ref]), [[30, r.payNo], [-30, r.payNo]]);
  assert.deepStrictEqual([boost().given, boost().gifts['BP-0002'].via], [30, r.payNo]);
  assert.deepStrictEqual(await checksFail(), [], 'the ledger matches the payment; credit and help to finish add up');
  // The gift took that payment's own money: seen in the bank only once the payment is.
  const seen = (on) => creditUse(m.creditLog, seenIn([{ ...q, ...(on ? { seenOnStatement: { at: ago(0) } } : {}) }], new Set()))['help:L-0001'];
  assert.deepStrictEqual([seen(false), seen(true)], [{ used: 30, banked: 0 }, { used: 30, banked: 30 }]);
  // The paid-ahead figures show it apart, and still balance.
  const f = advanceFigures({ members: Object.entries(docs).filter(([k]) => k.startsWith(`${S}/members/`)).map(([, x]) => x), calls: [], payments: [], levy: 75, today: '2026-12-22' });
  assert.deepStrictEqual([f.pot.helped, f.pot.receivedMember, f.pot.balanced], [30, 30, true]);
  // An undo would take the money from the member's other credit: it is done by hand.
  assert.match(undoPlan(m, q, [], 75).error, /gave R30 to help finish for C-0001\. Undo it by hand\./);
});

test('a payment without the room: what is owed comes first, and only what is still missing is given; the rest stays credit', async () => {
  setup();
  await startIt();
  Object.assign(boost(), { given: 1490 }); docs[`${S}/requests/C-0001`].boost.given = 1490;
  docs[`${S}/payments/P-0900`] = { no: 'P-0900', bp: 'BP-0003', amount: 30, status: 'to-check', items: [], boost: 'C-0001', plan: { boost: 30, paid: [], took: {}, credit: 0, roundup: 0, short: {}, parts: {} }, paidOn: '2026-12-21', receivedAt: new Date() };
  await adminDecidePayment(admin({ no: 'P-0900', decision: 'confirmed' }, 'two@test.local'));
  assert.deepStrictEqual([member('BP-0003').credit, boost().gifts['BP-0003'].amount, boost().given, boost().full], [20, 10, 1500, true]);
  assert.ok(Object.values(docs).some((x) => x.action === 'Help to finish: kept as credit' && /R20 of R30 stays money paid ahead/.test(x.details)));
  assert.deepStrictEqual((await memberBoost(me('BP-0004', { op: 'see' }))).asks, [], 'the family can receive R15,000: it closed');
  // A payment that reached the app after it closed gives nothing: all of it is money paid ahead.
  docs[`${S}/payments/P-0901`] = { ...docs[`${S}/payments/P-0900`], no: 'P-0901', bp: 'BP-0004', status: 'to-check', receivedAt: new Date() };
  Object.assign(boost(), { full: false, given: 0, gifts: {} });
  boost().closesAt = ago(0.05);
  await adminDecidePayment(admin({ no: 'P-0901', decision: 'confirmed' }, 'two@test.local'));
  assert.deepStrictEqual([member('BP-0004').credit, boost().gifts['BP-0004']], [30, undefined]);
});

test('the last payment to the family waits while it is open: the final part (2.119.0), and the release of an amount held before that', async () => {
  setup();
  await startIt();
  const r = docs[`${S}/requests/C-0001`];
  assert.match(await boostBusy('demo', r), /still open for this family.* The final part waits until it closes/);
  assert.match(await boostBusy('demo', { ...r, heldBack: { amount: 500 } }), /The release of the held amount waits until it closes/);
  boost().closesAt = ago(0.01);
  assert.strictEqual(await boostBusy('demo', r), '');
});

test('giving back: late contributions go back to the helpers in proportion, as credit that pays their next contribution', async () => {
  setup();
  ahead(1, 30); ahead(2, 30); ahead(3, 75);
  await startIt();
  for (const n of [1, 2, 3]) await memberBoost(me(bpOf(n), { op: 'give', no: 'C-0001' }));
  assert.strictEqual(boost().given, 90);
  // One late member (R750): the family still needs everything: nothing goes back yet.
  latePay(20, 750, 'L-0001');
  assert.deepStrictEqual((({ total, added }) => ({ total, added }))(await settleBoost('demo', 'C-0001')), { total: 0, added: 0 });
  // The member on hold pays too: R15,000 was collected, so all R90 goes back, R30 each. BP-0003 has R75 again: it pays the open one.
  docs[`${S}/calls/L-0002`] = { id: 'L-0002', open: true, amount: 75, person: 'Made Up', openedAt: ago(1) };
  latePay(19, 750, 'L-0001');
  const out = await settleBoost('demo', 'C-0001');
  // The family can now receive R15,000 from contributions alone, so it closed, and everything was given back: it ended.
  assert.deepStrictEqual([out.total, out.added, out.members, out.end, boost().full, boost().active, boost().done.back], [90, 90, 3, 'back', true, false, 90]);
  assert.deepStrictEqual(['BP-0001', 'BP-0002', 'BP-0003'].map((bp) => [member(bp).credit, member(bp).calls['L-0002'] || '']), [[30, ''], [30, ''], [0, 'credit']]);
  assert.deepStrictEqual(member('BP-0001').creditLog.at(-1).reason, 'Given back: help to finish L-0001 (C-0001)');
  assert.strictEqual(await settleBoost('demo', 'C-0001'), null, 'run again: it ended, nothing twice');
  assert.deepStrictEqual(await checksFail(), [], 'the ledger, credit, contributions and help to finish add up');
  assert.deepStrictEqual(await settleBoosts('demo'), [], 'the nightly run leaves an ended one alone');
  assert.deepStrictEqual((await memberBoost(me('BP-0002', { op: 'see' }))).mine, [{ no: 'C-0001', person: 'Gogo T.', gave: 30, back: 30, state: 'back', at: new Date(boost().done.at).getTime() }]);
  // 2.112.0: the helper bead stays: when it all came back, when help to finish is switched off, and long after it ended.
  boost().done.at = ago(400); docs[S].boost = { ...docs[S].boost, on: false };
  const later = await memberBoost(me('BP-0002', { op: 'see' }));
  assert.deepStrictEqual([later.mine, later.beads], [[], [boost().month]]);
});

test('giving back: a contribution first paid by a copy that was undone counts once the real payment was seen (2.112.0)', async () => {
  for (const real of [false, true]) {
    setup();
    ahead(1, 30); ahead(2, 30);
    await startIt();
    for (const n of [1, 2]) await memberBoost(me(bpOf(n), { op: 'give', no: 'C-0001' }));
    latePay(20, 750, 'L-0001');
    // BP-0019 paid ahead; the money was recorded twice, and the copy (undone since) had paid the contribution.
    const line = (amount, reason, days, ref) => ({ amount, reason, by: 'Admin two', at: ago(days), ...(ref ? { ref } : {}) });
    const pay = (no, status, seen) => { docs[`${S}/payments/${no}`] = { no, bp: 'BP-0019', amount: 750, status, items: ['ADV1'], applied: { paid: [], credit: 750 }, receivedAt: ago(4), decidedAt: ago(4), ...(seen ? { seenOnStatement: { at: ago(1) } } : {}) }; };
    pay('P-2001', 'undone', false); pay('P-2002', 'confirmed', real);
    Object.assign(member('BP-0019'), { calls: { 'L-0001': 'credit' }, credit: 0, creditLog: [line(750, 'Paid 1 contribution in advance (P-2001)', 4, 'P-2001'), line(-750, 'Used for L-0001', 3.5),
      line(750, 'Paid 1 contribution in advance (P-2002)', 3, 'P-2002'), line(-750, 'Undone: P-2001 (same money as P-2002)', 2, 'P-2001')] });
    const members = Object.entries(docs).filter(([k]) => k.startsWith(`${S}/members/`)).map(([, m]) => m).filter((m) => m.calls['L-0001']);
    const b = bankedWith(await bankEvidence('demo'), { callId: 'L-0001', amount: 750, members });
    assert.deepStrictEqual([b.collected, b.banked, b.unseen], real ? [15000, 15000, []] : [15000, 14250, ['P-2001', 'P-2002']]);
    const out = await settleBoost('demo', 'C-0001');
    assert.deepStrictEqual([out.total, out.added], real ? [60, 60] : [0, 0], 'the helpers get back what the bank shows, not more');
  }
});

test('after 90 days what late members did not pay is written off, and each helper is told', async () => {
  setup();
  ahead(1, 30); ahead(2, 30);
  await startIt();
  for (const n of [1, 2]) await memberBoost(me(bpOf(n), { op: 'give', no: 'C-0001' }));
  latePay(20, 750, 'L-0001'); latePay(19, 750, 'L-0001'); // R15,000 collected
  docs[`${S}/members/BP-0019`].calls['L-0001'] = 'paid';
  // One late payment was never seen in the bank: the money for that death in the bank is not past R15,000, so nothing comes back.
  docs[`${S}/payments/P-0019`].seenOnStatement = null;
  boost().closesAt = ago(0.01);
  const now = Date.now() + (BACK_DAYS + 1) * DAY;
  const out = await settleBoost('demo', 'C-0001', now);
  assert.deepStrictEqual([out.total, out.end, boost().done.kind, boost().done.off], [0, 'off', 'off', 60]);
  assert.match(Object.values(docs).find((x) => x.action === 'Help to finish: given back').details, /written off after 90 days/);
  const mine = (await memberBoost(me('BP-0001', { op: 'see' }))).mine;
  assert.deepStrictEqual(mine, [{ no: 'C-0001', person: 'Gogo T.', gave: 30, back: 0, state: 'off', at: new Date(boost().done.at).getTime() }]);
});

test('a stop keeps what was given with the family; the nightly check finds a gift with no credit line', async () => {
  setup();
  ahead(1, 30);
  await startIt();
  await memberBoost(me('BP-0001', { op: 'give', no: 'C-0001' }));
  await assert.rejects(adminBoost(admin({ op: 'stop', no: 'C-0001', why: '' })), /Say why/);
  await adminBoost(admin({ op: 'stop', no: 'C-0001', why: 'The family asked us to stop' }));
  assert.deepStrictEqual([boost().given, docs[`${S}/requests/C-0001`].boost.stopped, (await memberBoost(me('BP-0002', { op: 'see' }))).asks], [30, true, []]);
  const row = (await adminBoost(admin({ op: 'see' }))).list[0];
  assert.deepStrictEqual([row.state, row.given, row.givers, row.back, row.off], ['stopped', 30, 1, 0, 0]);
  member('BP-0001').creditLog = member('BP-0001').creditLog.slice(0, 1); member('BP-0001').credit = 30;
  for (const k of Object.keys(docs)) if (k.startsWith(`${S}/credits/`)) delete docs[k];
  assert.deepStrictEqual(await checksFail(), ['boost: BP-0001 C-0001: gave R30, the credit history shows R0']);
});

/* ---------- 2.55.1: the fixes before it is switched on ---------- */

test('2.55.1: never starts while a payment to the family is filled in (the release above all: gifts would reach nobody)', async () => {
  const call = { open: false, openedAt: ago(20) }, r = { status: 'approved' }, ok = { r, call, collected: 13500, limit, on: true };
  assert.match(startBlock({ ...ok, r: { ...r, payout: { part: 2, release: true, amount: 500 } } }), /release of the held amount is already filled in/);
  assert.match(startBlock({ ...ok, r: { ...r, payout: { part: 1, final: true, amount: 13000 } } }), /last payment is already filled in, so help to finish cannot start/);
  assert.match(startBlock({ ...ok, r: { ...r, payout: { part: 1, final: false, amount: 13000 } } }), /filled in and waiting\. Pay it first/);
  setup();
  Object.assign(docs[`${S}/requests/C-0001`], { parts: [{ n: 1, final: true, amount: 13000 }], heldBack: { amount: 500, from: ago(10), at: ago(9) },
    payout: { version: 1, part: 2, release: true, held: 500, amount: 500, approvals: [], preparedBy: 'Admin one', preparedByEmail: 'one@test.local', preparedAt: ago(1) } });
  await adminBoost(admin(ON));
  await assert.rejects(adminBoost(admin({ op: 'start', no: 'C-0001' }, 'two@test.local')), /release of the held amount is already filled in/);
  assert.strictEqual(boost(), undefined, 'nothing started');
  assert.deepStrictEqual((await adminBoost(admin({ op: 'see' }))).can, {}, 'not offered either');
});

test('2.55.1: the release is checked again when it is paid: not while help to finish is open, nor when it started after the release was filled in', async () => {
  setup();
  await startIt();
  const appr = [{ name: 'Admin one', email: 'one@test.local', version: 1, at: ago(0.5) }, { name: 'Admin two', email: 'two@test.local', version: 1, at: ago(0.5) }];
  // The race the start check cannot see: the release filled in while help to finish was starting.
  Object.assign(docs[`${S}/requests/C-0001`], { parts: [{ n: 1, final: true, amount: 13000, proof: { file: 'x' } }], heldBack: { amount: 500, from: ago(10), at: ago(9) },
    payout: { version: 1, part: 2, release: true, held: 500, amount: 500, paidTo: 'Sipho Test', account: 'FNB 62 0000 1111', approvals: appr, preparedBy: 'Admin one', preparedByEmail: 'one@test.local', preparedAt: ago(1) } });
  await assert.rejects(adminPayoutPaid(admin({ no: 'C-0001', bankRef: 'REL-0001' }, 'two@test.local')), /still open for this family/);
  boost().closesAt = ago(0.01); // closed now, but it started after the release was filled in: its amount leaves out the gifts
  await assert.rejects(adminPayoutPaid(admin({ no: 'C-0001', bankRef: 'REL-0001' }, 'two@test.local')), /started after this payment was filled in\. Fill it in again/);
  assert.strictEqual(docs[`${S}/requests/C-0001`].status, 'approved', 'not paid');
});

test('2.55.1: no gift is taken once the family can no longer be paid (paid, stopped, or the held amount released)', async () => {
  assert.deepStrictEqual([giftBlock({ status: 'approved' }), giftBlock({ status: 'paid' }), giftBlock({ status: 'approved', heldBack: { released: { amount: 500 } } }),
    giftBlock({ status: 'approved', partsStop: { stopped: true } }), giftBlock(null)], ['', 'paid', 'released', 'stopped', 'paid']);
  setup();
  ahead(1, 30); ahead(2, 30);
  await startIt();
  await memberBoost(me('BP-0001', { op: 'give', no: 'C-0001' }));
  // The family's last payment is made while help to finish is still open (as an admin could, before 2.55.1).
  Object.assign(docs[`${S}/requests/C-0001`], { status: 'paid', paidAmount: 13530, heldBack: { amount: 500, released: { amount: 30 } } });
  assert.deepStrictEqual((await memberBoost(me('BP-0002', { op: 'see' }))).asks, [], 'not asked any more');
  await assert.rejects(memberBoost(me('BP-0002', { op: 'give', no: 'C-0001' })), /Help to finish is closed/);
  assert.deepStrictEqual([member('BP-0002').credit, boost().given], [30, 30], 'the money stays theirs');
  // With a payment: confirmed, and all of it stays money paid ahead.
  docs[`${S}/payments/P-0902`] = { no: 'P-0902', bp: 'BP-0003', amount: 30, status: 'to-check', items: [], boost: 'C-0001', plan: { boost: 30, paid: [], took: {}, credit: 0, roundup: 0, short: {}, parts: {} }, paidOn: '2026-12-21', receivedAt: new Date() };
  await adminDecidePayment(admin({ no: 'P-0902', decision: 'confirmed' }, 'two@test.local'));
  assert.deepStrictEqual([member('BP-0003').credit, boost().gifts['BP-0003'], docs[`${S}/payments/P-0902`].applied.boost], [30, undefined, 0]);
});

test('2.55.1: late money goes to the family first while it can be paid, then back to the helpers up to what they gave, never to the fund first', () => {
  const gifts = { 'BP-0001': { amount: 30 }, 'BP-0002': { amount: 20 }, 'BP-0003': { amount: 10 } };
  const p = (seen, paid) => backPlan({ gifts, back: {}, seen, limit, paid });
  // Collected R13,500 + R60 given; the family was paid R13,560 (its last payment). A late R30: back to the helpers, half each.
  assert.deepStrictEqual([p(13590, null).total, p(13590, 13560).total, p(13590, 13560).all.map((x) => x.want)], [0, 30, [15, 10, 5]]);
  assert.deepStrictEqual([p(14310, 13560).total, p(14310, null).total], [60, 0], 'a late R750: all R60 back once the family was paid; while it can be paid, it goes to the family');
  assert.deepStrictEqual([p(15100, null).total, p(15100, 15000).total], [60, 60], 'above R15,000: back either way, as before');
  assert.strictEqual(p(13560, 13560).total, 0, 'no late money: nothing back');
  assert.deepStrictEqual([familyPaid({ status: 'approved', paidSoFar: 13000 }), familyPaid({ status: 'paid', paidAmount: 13560 }), familyPaid({ status: 'paid', parts: [{ amount: 13000 }, { amount: 500 }] })], [null, 13560, 13500]);
});

test('2.55.1: after the family\'s last payment, a late contribution below R15,000 goes back to the helpers; undoing it is then refused', async () => {
  setup();
  ahead(1, 30); ahead(2, 30); ahead(3, 30);
  await startIt();
  for (const n of [1, 2, 3]) await memberBoost(me(bpOf(n), { op: 'give', no: 'C-0001' }));
  boost().closesAt = ago(0.01);
  latePay(20, 750, 'L-0001'); // late, while the family can still be paid: it goes to the family (the release grows)
  assert.strictEqual((await settleBoost('demo', 'C-0001')).total, 0);
  // The family's last payment: R14,250 collected + R90 given.
  const parts = [{ n: 1, final: true, amount: 13500 }, { n: 2, release: true, amount: 840 }];
  Object.assign(docs[`${S}/requests/C-0001`], { status: 'paid', paidAmount: 14340, paidSoFar: 14340, parts, heldBack: { amount: 500, released: { amount: 840 } } });
  for (const x of parts) docs[`${S}/ledger/out-C-0001-p${x.n}`] = payoutEntry({ ...docs[`${S}/requests/C-0001`], no: 'C-0001' }, { amount: x.amount, bankRef: `REF-${x.n}`, by: 'Admin two', at: ago(1), part: x });
  assert.strictEqual((await settleBoost('demo', 'C-0001')).total, 0, 'nothing came in after it');
  latePay(19, 750, 'L-0001'); // R15,000 collected now, but the family cannot be paid any more
  const out = await settleBoost('demo', 'C-0001');
  assert.deepStrictEqual([out.total, out.added, out.end, ['BP-0001', 'BP-0002', 'BP-0003'].map((bp) => member(bp).credit)], [90, 90, 'back', [30, 30, 30]]);
  assert.deepStrictEqual(await checksFail(), [], 'the ledger, credit and help to finish add up');
  // F: the late payment that paid for it cannot be undone in the app now; one for another death can.
  const given = { 'L-0001': 'C-0001' };
  assert.match(undoBlock('P-0019', ['L-0001'], given), /P-0019 paid L-0001, and money for that death was already given back to the members who helped finish \(C-0001\)\. Undoing it would give back money that was never paid\. Undo it by hand\./);
  assert.strictEqual(undoBlock('P-0050', ['L-0002'], given), '');
  // L-0001 is closed: the super admin's undo of a payment for a closed contribution (re-open to correct) is refused, check and ask.
  await assert.rejects(adminUndoClosedPayment(admin({ no: 'P-0019', reopen: true, dryRun: true })), /already given back to the members who helped finish/);
  await assert.rejects(adminUndoClosedPayment(admin({ no: 'P-0019', reopen: true, reason: 'Recorded for the wrong member' })), /already given back/);
  // Still open (collection can end at day 7 while the contribution stays open): the usual undo is refused too.
  docs[`${S}/calls/L-0001`].open = true;
  await assert.rejects(adminUndoPayment(admin({ no: 'P-0019', dryRun: true })), /already given back to the members who helped finish/);
  await assert.rejects(adminUndoPayment(admin({ no: 'P-0019', reason: 'Recorded for the wrong member' })), /already given back/);
  assert.deepStrictEqual([docs[`${S}/payments/P-0019`].status, Object.keys(docs).filter((k) => k.startsWith(`${S}/fixes/`))], ['confirmed', []], 'nothing undone or asked');
});

test('2.55.1: a family that already had an early part paid can start help to finish, and the gifts go in a later part', async () => {
  setup();
  ahead(1, 30); ahead(2, 30);
  // Part 1 (R9,150) was asked for and paid while members were still contributing; nothing is filled in now.
  Object.assign(docs[`${S}/requests/C-0001`], { parts: [{ n: 1, final: false, amount: 9150, paidTo: 'Sipho Test', account: 'FNB 62 0000 1111', proof: { file: 'p1.pdf' } }], paidSoFar: 9150 });
  docs[`${S}/ledger/out-C-0001-p1`] = payoutEntry({ ...docs[`${S}/requests/C-0001`], no: 'C-0001' }, { amount: 9150, bankRef: 'REF-1', by: 'Admin two', at: ago(12), part: { n: 1 } });
  assert.strictEqual(startBlock({ r: docs[`${S}/requests/C-0001`], call: docs[`${S}/calls/L-0001`], collected: 13500, limit, on: true }), '', 'an early part already paid does not stop it');
  const r = await startIt();
  assert.deepStrictEqual([r.ok, r.short, r.each], [true, 1500, 30]);
  for (const n of [1, 2]) await memberBoost(me(bpOf(n), { op: 'give', no: 'C-0001' }));
  assert.strictEqual(boost().given, 60);
  // The final part includes what members gave: R13,500 collected + R60 given − R9,150 paid = R4,410 (2.119.0: nothing is held back). It is
  // the family's last payment, so it waits until help to finish has closed.
  const fill = (amount) => adminPayoutPrepare(admin({ no: 'C-0001', amount, paidTo: 'Sipho Test', account: 'FNB 62 0000 1111' }));
  await assert.rejects(fill(4410), /still open for this family/);
  boost().closesAt = ago(0.01);
  await assert.rejects(fill(4411), /at most R4,410/);
  const p = await fill(4410);
  assert.deepStrictEqual([p.ok, p.final, docs[`${S}/requests/C-0001`].payout.amount], [true, true, 4410]);
  // Only a payment filled in and not yet paid stops a start (here shown without the boost already on the request).
  const { boost: _b, ...waiting } = docs[`${S}/requests/C-0001`];
  assert.match(startBlock({ r: waiting, call: docs[`${S}/calls/L-0001`], collected: 13500, limit, on: true }), /last payment is already filled in/);
});

/* ---------- 2.55.2: any amount short of R15,000 (the owner, 22 December 2026, for now) ---------- */

test('2.55.2: a small gap (R5, R75, and one with cents): asked R5, never more given than is missing, closes when full, late money goes back', async () => {
  // 20 members paid: R14,995, R14,925 and R14,997.60. 20 are asked less the one on hold.
  for (const [each, gap, helpers] of [[749.75, 5, 1], [746.25, 75, 15], [749.88, 2.4, 1]]) {
    setup({ paid: 20, each });
    for (let n = 1; n <= helpers + 1; n++) ahead(n, 10);
    await adminBoost(admin(ON));
    assert.deepStrictEqual((await adminBoost(admin({ op: 'see' }))).can, { 'C-0001': { short: gap, asked: 19, each: 5 } }, `R${gap}`);
    const ck = await adminBoost(admin({ op: 'check', no: 'C-0001' }));
    assert.deepStrictEqual([ck.short, ck.each, ck.most], [gap, 5, gap], 'at most what is missing, not R5 from everyone');
    await adminBoost(admin({ op: 'start', no: 'C-0001' }, 'two@test.local'));
    // BP-0018 sends R5 for it with a payment while it is open; an admin confirms it only after it has closed.
    const slip = { type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(`made-up slip gap ${gap}`)]).toString('base64'), name: 's.png' };
    const late = await submitPayment(me('BP-0018', { rid: `rid-made-up-gap-${gap * 10}-0001`, amount: 5, paidOn: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), method: 'EFT', file: slip, boost: 'C-0001' }));
    let given = 0;
    for (let n = 1; n <= helpers; n++) {
      const want = Math.min(5, Math.round((gap - given) * 100) / 100), g = await memberBoost(me(bpOf(n), { op: 'give', no: 'C-0001' }));
      assert.deepStrictEqual([g.amount, g.credit], [want, 10 - want], 'the rest stays the member\'s money paid ahead');
      given += want;
    }
    assert.deepStrictEqual([boost().given, boost().full, docs[`${S}/requests/C-0001`].boost.given], [gap, true, gap]);
    assert.strictEqual(familyMoney({ collected: limit - gap, limit, boost: boost().given }), limit, 'exactly R15,000 for the family');
    // Closed: nobody else is asked, and money that comes after stays the member's own.
    const next = bpOf(helpers + 1);
    assert.deepStrictEqual((await memberBoost(me(next, { op: 'see' }))).asks, []);
    await assert.rejects(memberBoost(me(next, { op: 'give', no: 'C-0001' })), /closed/);
    await adminDecidePayment(admin({ no: late.payNo, decision: 'confirmed' }, 'two@test.local'));
    assert.deepStrictEqual([member('BP-0018').credit, boost().given, docs[`${S}/payments/${late.payNo}`].applied.boost], [5, gap, 0], 'R5 stays money paid ahead');
    // One late contribution is more than everything given: each helper gets all of their gift back, and no more.
    latePay(21, each, 'L-0001');
    const back = await settleBoost('demo', 'C-0001');
    assert.deepStrictEqual([back.total, back.members, back.end], [gap, helpers, 'back']);
    for (let n = 1; n <= helpers; n++) assert.strictEqual(member(bpOf(n)).credit, 10);
    assert.deepStrictEqual(await checksFail(), [], `R${gap}: the ledger, every credit and help to finish add up`);
  }
});

test('2.55.2: exactly R15,000 collected (or more) is still refused, and nothing is started', async () => {
  setup({ paid: 20 });
  await adminBoost(admin(ON));
  assert.deepStrictEqual((await adminBoost(admin({ op: 'see' }))).can, {});
  for (const op of ['check', 'start']) await assert.rejects(adminBoost(admin({ op, no: 'C-0001' })), /R15,000 was collected: nothing is missing/);
  assert.strictEqual(boost(), undefined);
});

test('2.55.13: after the family\'s last payment, only money for contributions paid after it goes back, not on-time money the bank showed later', async () => {
  setup();
  ahead(1, 30); ahead(2, 30); ahead(3, 30);
  await startIt();
  for (const n of [1, 2, 3]) await memberBoost(me(bpOf(n), { op: 'give', no: 'C-0001' }));
  boost().closesAt = ago(0.01);
  // P-0017 and P-0018 were confirmed in time (12 days ago) but the bank had not shown them yet when the family was paid what the bank
  // showed: 16 x R750 + R90 given = R12,090.
  for (const no of ['P-0017', 'P-0018']) delete docs[`${S}/payments/${no}`].seenOnStatement;
  const at = ago(0.5), parts = [{ n: 1, final: true, amount: 12090, paidAt: at }];
  Object.assign(docs[`${S}/requests/C-0001`], { status: 'paid', paidAmount: 12090, paidSoFar: 12090, paidAt: at, parts });
  docs[`${S}/ledger/out-C-0001-p1`] = payoutEntry({ ...docs[`${S}/requests/C-0001`], no: 'C-0001' }, { amount: 12090, bankRef: 'REF-1', by: 'Admin two', at, part: parts[0] });
  assert.strictEqual((await settleBoost('demo', 'C-0001')).total, 0);
  // The bank shows them now: no member paid late, so nothing goes back (before 2.55.13, R90 did: R1,500 more "seen").
  for (const no of ['P-0017', 'P-0018']) docs[`${S}/payments/${no}`].seenOnStatement = { at: new Date() };
  assert.deepStrictEqual([(await settleBoost('demo', 'C-0001')).total, ['BP-0001', 'BP-0002', 'BP-0003'].map((bp) => member(bp).credit)], [0, [0, 0, 0]]);
  // A member who really pays late, after the family's last payment: that goes back.
  latePay(19, 750, 'L-0001', new Date());
  const out = await settleBoost('demo', 'C-0001');
  assert.deepStrictEqual([out.total, out.added, ['BP-0001', 'BP-0002', 'BP-0003'].map((bp) => member(bp).credit)], [90, 90, [30, 30, 30]]);
  assert.deepStrictEqual(backPlan({ gifts: { a: { amount: 90 } }, back: {}, seen: 15090, limit, paid: 12090, late: 40 }).total, 40, 'never more than the late money');
  assert.deepStrictEqual(backPlan({ gifts: { a: { amount: 90 } }, back: {}, seen: 15090, limit, paid: 12090 }).total, 90, 'unknown: as before');
});
