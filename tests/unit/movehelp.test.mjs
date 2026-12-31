// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.118.0, "Move help from another family" (movehelp.js): a small equal part of what members gave family A (C-0004 here) goes to family B (C-0003),
// which is still short. A super admin asks, a different full admin approves. What is checked: the figures of both families, that no credit or ledger
// changes, every state family A can be in, who is left out, two moves in a row, giving back, bank-seen money, undoing, and what the pages show.
// Made-up names, numbers and data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminBoost, askFor, baseOf, earlyGiven, gaveAsk, helperMonths, memberBoost, settleBoost, ungiveBlock } from '../../supabase/functions/api/lib/boost.js';
import { adminEarly } from '../../supabase/functions/api/lib/early.js';
import { adminEarlyMore } from '../../supabase/functions/api/lib/earlymore.js';
import { adminMoveHelp, cutToFit, moveRows, spareFor } from '../../supabase/functions/api/lib/movehelp.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { submitPayment } from '../../supabase/functions/api/lib/member.js';
import { adminStopCall } from '../../supabase/functions/api/lib/callstop.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { creditUse, seenIn } from '../../supabase/functions/api/lib/banked.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { advanceFigures } from '../../supabase/functions/api/lib/advance.js';
import { memberCreditLine } from '../../supabase/functions/api/lib/reads.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { earlyGifts, giftRows, helpMoves, lessMoved } from '../../web/member/memberux.js';
import { aheadGifts, payGifts } from '../../web/admin/helprows.js';

/** The nightly check, on a night the backup ran (2.103.0: it checks that too). */
const nightCheck = () => { docs['societies/demo/stats/storage'] = { backupAt: new Date() }; return runMoneyCheck('demo'); };
const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), limit = 15000;
const bpOf = (n) => `BP-${String(n).padStart(4, '0')}`;
let docs;
const admin = (data, email = 'one@test.local') => ({ auth: { uid: 'a', token: { email, email_verified: true } }, data: { sid: 'demo', ...data } });
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popiaAt: ago(30), popia: { version: '1', acceptedAt: ago(30) }, ...more });
const me = (bp, data) => ({ auth: { uid: 'm', token: { role: 'member', sid: 'demo', bp } }, data });
const member = (bp) => docs[`${S}/members/${bp}`];
const boost = (no) => docs[`${S}/boosts/${no}`];
const lines = (bp) => member(bp).creditLog.map((e) => [e.amount, e.reason]);
const checksFail = async () => (await nightCheck()).checks.filter((c) => c.status !== 'ok').map((c) => `${c.id}: ${c.items.join('; ')}`);
const ON = { op: 'on', why: 'WhatsApp poll, 21 December: most voted yes' };

/**
 * A made-up society: BP-0001 to BP-0020 active, joining fee paid; BP-0019 on hold. Two deaths whose contributions ended short: C-0003
 * (L-0003, the family of BP-0021) R300 short and C-0004 (L-0004, the family of BP-0022) R400 short. With 20 members asked that is R15
 * and R20 each. Every contribution was paid by a payment seen in the bank, with its ledger entry.
 */
function setup() {
  docs = { [S]: { levy: 75, payout: limit, adminCount: 3, payoutApprovers: [{ email: 'one@test.local', name: 'one' }, { email: 'two@test.local', name: 'two' }] },
    [`${S}/admins/one@test.local`]: adm('one', { super: true }), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/calls/L-0003`]: { id: 'L-0003', open: false, amount: 735, person: 'Gogo Testing', requestNo: 'C-0003', openedAt: ago(20), closedAt: ago(10), due: ago(15) },
    [`${S}/calls/L-0004`]: { id: 'L-0004', open: false, amount: 730, person: 'Mkhulu Testing', requestNo: 'C-0004', openedAt: ago(19), closedAt: ago(10), due: ago(14) },
    [`${S}/requests/C-0003`]: { no: 'C-0003', bp: 'BP-0021', callId: 'L-0003', status: 'approved', person: 'Gogo Testing', claimant: 'Made Up' },
    [`${S}/requests/C-0004`]: { no: 'C-0004', bp: 'BP-0022', callId: 'L-0004', status: 'approved', person: 'Mkhulu Testing', claimant: 'Made Up' } };
  for (let n = 1; n <= 22; n++) {
    const bp = bpOf(n);
    docs[`${S}/members/${bp}`] = { bp, name: 'Test', surname: `Member${n}`, cell: '0720000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, family: [], credit: 0, creditLog: [], calls: {},
      popia: { version: '1', acceptedAt: ago(30) }, popiaAt: ago(30), popiaVersion: '1' };
    if (n <= 20) { paid(n, 735, 'L-0003', 'P-0'); paid(n, 730, 'L-0004', 'P-1'); }
  }
  member('BP-0019').onHold = { since: ago(5), callId: 'L-0000' };
  env.db = memDb(docs); env.secret = () => 'made-up-pepper'; env.files = { upload: async () => {} };
}
function paid(n, amount, callId, pre) {
  const bp = bpOf(n), no = `${pre}${String(n).padStart(3, '0')}`, at = ago(12);
  docs[`${S}/members/${bp}`].calls[callId] = 'paid';
  docs[`${S}/payments/${no}`] = { no, bp, amount, status: 'confirmed', paidOn: at.toISOString().slice(0, 10), items: [callId], applied: { paid: [callId], credit: 0, roundup: 0, parts: { contrib: amount } }, seenOnStatement: { at }, receivedAt: at, decidedAt: at };
  docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, parts: { contrib: amount }, ref: no, day: at.toISOString().slice(0, 10) };
}
/** A confirmed payment that became money paid ahead (made-up R40, or R115), sent on 21 December or later, seen in the bank. */
function early(n, no, amount = 40) {
  const bp = bpOf(n), at = ago(1);
  docs[`${S}/payments/${no}`] = { no, bp, amount, status: 'confirmed', paidOn: at.toISOString().slice(0, 10), items: [], applied: { paid: [], credit: amount, roundup: 0, parts: { ahead: amount } }, seenOnStatement: { at }, receivedAt: at, decidedAt: at };
  docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, parts: { ahead: amount }, ref: no, day: at.toISOString().slice(0, 10) };
  Object.assign(member(bp), { credit: Number(member(bp).credit || 0) + amount, creditLog: [...member(bp).creditLog, { amount, reason: `Paid R${amount} in advance (more than due on ${no})`, ref: no, by: 'Admin two', at }] });
}
/** A super admin marks, a different full admin approves (the two-admin steps). */
async function mark(no, amount = 40, fams = 'L-0003, L-0004') {
  const r = await adminEarly(admin({ op: 'ask', no, amount, fams, why: 'The member said it is for the families' }));
  assert.ok(r.waiting, 'sent for approval');
  return adminFixDecide(admin({ no: r.no, decision: 'confirmed' }, 'two@test.local'));
}
const startBoost = (no) => adminBoost(admin({ op: 'start', no }, 'three@test.local'));


const A = 'C-0004', B = 'C-0003', TO = 'Help to finish L-0004 (C-0004), moved to L-0003 (C-0003)', FROM = 'Help to finish L-0003 (C-0003), moved from L-0004 (C-0004)';
const see = (more = {}, email) => adminMoveHelp(admin({ op: 'see', no: B, ...more }, email));
const ask = (picks, amount = 5, more = {}, email) => adminMoveHelp(admin({ op: 'ask', no: B, from: A, amount, picks, why: 'The members were told and agreed', ...more }, email));
const yes = (no, email = 'two@test.local', more = {}) => adminFixDecide(admin({ no, decision: 'confirmed', ...more }, email));
const picks = (ns, amount = 5) => ns.map((n) => ({ bp: bpOf(n), amount }));
const move = async (ns, amount = 5) => (await yes((await ask(picks(ns, amount), amount)).no)).result;
const gift = (n, no) => (boost(no).gifts || {})[bpOf(n)];
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const given = () => [boost(A).given, boost(A).givers, boost(B).given, boost(B).givers];
const ledgerNow = () => JSON.stringify(Object.keys(docs).filter((k) => k.includes('/ledger/')).sort().map((k) => docs[k]));
const all = () => Object.keys(docs).filter((k) => k.startsWith(`${S}/members/`)).map((k) => docs[k]);
/** BP-0005 to BP-0008 gave R20 to A and, without onlyA, R15 to B, from money paid ahead (R40 each, seen in the bank): R5 of it is left. */
async function world({ onlyA = false, ns = [5, 6, 7, 8] } = {}) {
  setup();
  await adminBoost(admin(ON)); await startBoost(A); if (!onlyA) await startBoost(B);
  for (const n of ns) {
    early(n, `P-90${50 + n}`);
    await memberBoost(me(bpOf(n), { op: 'give', no: A })); if (!onlyA) await memberBoost(me(bpOf(n), { op: 'give', no: B }));
    boost(A).gifts[bpOf(n)].at = ago(5 - n / 10); // BP-0005 gave first
  }
  if (onlyA) { await startBoost(B); }
}

test('R5 of each helper goes to the other family: only the gifts change; no credit, no ledger entry; every check adds up', async () => {
  await world();
  const d = await see();
  assert.deepStrictEqual([d.short, d.amount, d.from, d.most, d.waiting, d.families], [240, 5, A, 80, '', [{ no: A, callId: 'L-0004', person: 'Mkhulu Testing', given: 80, givers: 4 }]]);
  assert.deepStrictEqual(d.rows, [5, 6, 7, 8].map((n) => ({ bp: bpOf(n), name: `Test Member${n}`, gave: 20, has: 15, why: '' })));
  const was = { ledger: ledgerNow(), credit: member('BP-0005').credit, a: structuredClone(boost(A)), ra: structuredClone(docs[`${S}/requests/${A}`]) };
  const r = await ask(picks([5, 6, 7])); // BP-0008 said no
  assert.deepStrictEqual([r.waiting, given(), (await see()).waiting], [true, [80, 4, 60, 4], r.no], 'nothing changes before it is approved');
  assert.strictEqual(docs[`${S}/fixes/${r.no}`].summary, 'Move R15 of the help 3 members gave C-0004 (L-0004) to C-0003 (L-0003). C-0003 is R240 short, R225 after it. C-0004 has R80 of help, R65 after it');
  assert.doesNotMatch(JSON.stringify(docs[`${S}/fixes/${r.no}`]), /Member5|Testing/, 'BP numbers only, never a name');
  assert.match(await err(ask(picks([8]))), /already waiting for a second admin/);
  assert.match(await err(yes(r.no, 'one@test.local')), /You asked for this yourself/);
  const { result } = await yes(r.no);
  assert.deepStrictEqual(result, { moveHelp: true, no: B, from: A, members: 3, amount: 15, asked: 15, out: 0, skipped: [] });
  assert.deepStrictEqual([given(), docs[`${S}/requests/${A}`].boost.given, docs[`${S}/requests/${B}`].boost.given], [[65, 4, 75, 4], 65, 75]);
  assert.deepStrictEqual([gift(5, A).amount, gift(5, A).out.map((x) => [x.amount, x.to, x.fix]), gift(5, B).amount, gift(5, B).extra.map((x) => [x.amount, x.from, x.fix])], [15, [[5, B, r.no]], 20, [[5, A, r.no]]]);
  assert.deepStrictEqual([gift(8, A), gift(8, B).amount], [was.a.gifts['BP-0008'], 15], 'the one who said no');
  assert.deepStrictEqual(lines('BP-0005').slice(-2), [[5, TO], [-5, FROM]]);
  assert.deepStrictEqual([member('BP-0005').credit, ledgerNow()], [was.credit, was.ledger]);
  // Nothing else about family A changes.
  const { gifts: g1, given: n1, ...a1 } = was.a, { gifts: g2, given: n2, ...a2 } = boost(A), { boost: b1, ...ra1 } = was.ra, { boost: b2, ...ra2 } = docs[`${S}/requests/${A}`];
  assert.deepStrictEqual([a2, ra2, { ...b2, given: 80 }], [a1, ra1, b1]);
  assert.deepStrictEqual(await checksFail(), []);
  const pot = advanceFigures({ members: all(), calls: [], payments: [], levy: 75, today: '2026-12-29' }).pot;
  assert.deepStrictEqual([pot.helped, pot.balanced], [140, true]);
  assert.deepStrictEqual((await memberBoost(me('BP-0005', { op: 'see' }))).mine.map((x) => [x.no, x.gave]).sort(), [[B, 20], [A, 15]]);
  const said = Object.keys(docs).filter((k) => k.includes('/log/')).map((k) => docs[k]).filter((x) => /moved to another family/.test(x.action));
  assert.deepStrictEqual(said.map((x) => x.details), [`C-0004 to C-0003: R15 from 3 members (${r.no})`]);
  assert.deepStrictEqual([earlyGiven(boost(B)), earlyGiven(boost(A))], [{ n: 0, amount: 0 }, { n: 0, amount: 0 }], 'moved help is not early help');
});

test('two moves one after the other: two helpers their whole R20, then R5 of the rest, cut to what the family still needs', async () => {
  await world();
  // The family is R48 short: R240 less R192 that another helper gave.
  boost(B).gifts['BP-0001'] = { amount: 192, at: ago(0), via: 'credit' }; boost(B).given = 252; boost(B).givers = 5; docs[`${S}/requests/${B}`].boost.given = 252;
  member('BP-0001').creditLog.push({ amount: 192, reason: 'Paid R192 in advance (P-0001)', ref: 'P-0001', at: ago(1) }, { amount: -192, reason: 'Help to finish L-0003 (C-0003)', at: ago(0) });
  assert.strictEqual((await see()).short, 48);
  const one = await move([5, 6], 20);
  assert.deepStrictEqual([one.amount, given(), gift(5, A).amount, gift(5, B).amount], [40, [40, 2, 292, 5], 0, 35]);
  assert.deepStrictEqual((await memberBoost(me('BP-0005', { op: 'see' }))).mine.map((x) => x.no), [B], 'nothing of theirs is left with the first family');
  const d = await see();
  assert.deepStrictEqual([d.short, d.waiting, d.rows.map((r) => [r.bp, r.gave])], [8, '', [['BP-0007', 20], ['BP-0008', 20]]], 'a gift that is R0 now is not listed again');
  assert.match(await err(ask(picks([5]))), /BP-0005 cannot move R5 \(nothing is left of what they gave\)/);
  assert.match(await err(ask(picks([7, 8]))), /What the family is short changed/, 'the last one must be cut, as the page shows it');
  const { result } = await yes((await ask([{ bp: 'BP-0007', amount: 5 }, { bp: 'BP-0008', amount: 3 }])).no);
  assert.deepStrictEqual([result.amount, given(), gift(7, A).amount, gift(8, A).amount, gift(8, B).amount], [8, [32, 2, 300, 5], 15, 17, 18]);
  assert.deepStrictEqual([boost(B).full, docs[`${S}/requests/${B}`].boost.full, (await see()).short], [true, true, 0]);
  assert.match(await err(ask(picks([7]))), /can receive the full amount now/);
  assert.deepStrictEqual(await checksFail(), []);
  // The one who gave family A its R20 is not asked again, though none of it is there now.
  assert.deepStrictEqual([gaveAsk(boost(A), 'BP-0005'), askFor(member('BP-0005'), docs[S], boost(A), Date.now())], [true, 0]);
  assert.match(await err(memberBoost(me('BP-0005', { op: 'give', no: A }))), /already helped/);
});

test('whatever state family A is in: closed by its days, stopped by an admin, its further payments stopped, or paid; only family B must be payable', async () => {
  const states = { 'its days are over': () => { boost(A).closesAt = ago(0.01); }, 'stopped by an admin': () => { Object.assign(boost(A), { stopped: { at: ago(0), by: 'x', why: 'x' } }); },
    'further payments stopped': () => { docs[`${S}/requests/${A}`].partsStop = { stopped: true }; }, 'paid, but less than it has': () => { Object.assign(docs[`${S}/requests/${A}`], { status: 'paid', paidAmount: 14000, payout: { amount: 14000 } }); },
    'both closed, and the switch off': () => { boost(A).closesAt = boost(B).closesAt = ago(0.01); docs[S].boost = { on: false }; } };
  for (const [say, change] of Object.entries(states)) {
    await world(); change(); const was = structuredClone({ ...docs[`${S}/requests/${A}`], boost: null, stopped: boost(A).stopped, closesAt: boost(A).closesAt });
    assert.strictEqual((await move([5, 6])).amount, 10, say);
    assert.deepStrictEqual([given(), { ...docs[`${S}/requests/${A}`], boost: null, stopped: boost(A).stopped, closesAt: boost(A).closesAt }], [[70, 4, 70, 4], was], say);
  }
});

test('refused: family B stopped, paid, settled or with its last payment filled in; family A stopped, settled or with nothing to spare', async () => {
  const cases = { 'was stopped, so nothing can be moved': () => { boost(B).callStopped = true; }, 'can no longer be paid': () => { docs[`${S}/requests/${B}`].status = 'paid'; }, 'already settled': () => { Object.assign(boost(B), { active: false, done: { kind: 'off', at: ago(0) } }); },
    'last payment to this family is filled in': () => { docs[`${S}/requests/${B}`].payout = { amount: 500, release: true }; }, 'that family was stopped': () => { boost(A).callStopped = true; }, 'that family has ended': () => { Object.assign(boost(A), { active: false, done: { kind: 'off', at: ago(0) } }); },
    'Nothing can leave C-0004': () => { Object.assign(docs[`${S}/requests/${A}`], { status: 'paid', paidAmount: 14680 }); } };
  for (const [why, change] of Object.entries(cases)) {
    await world(); const r = await ask(picks([5, 6])); change(); const was = JSON.stringify([boost(A), boost(B)]);
    assert.match(await err(yes(r.no)), new RegExp(why));
    assert.deepStrictEqual([docs[`${S}/fixes/${r.no}`].status, JSON.stringify([boost(A), boost(B)])], ['to-check', was], why);
    assert.match(await err(ask(picks([5, 6]))), /./);
  }
  // The last payment to family B, whole or the final part; an early part leaves a later payment for what was moved.
  for (const [payout, ok] of [[{ amount: 900 }, false], [{ part: 1, final: true, amount: 900 }, false], [{ part: 1, amount: 900 }, true]]) {
    await world(); docs[`${S}/requests/${B}`].payout = payout;
    assert.strictEqual(await err(see()) === '', ok, JSON.stringify(payout));
  }
});

test('family A never keeps less than it was paid (pure): parts, one payout, and one that is filled in', () => {
  const a = { given: 80 };
  assert.deepStrictEqual([spareFor(a, { status: 'approved' }, 14600), spareFor(a, { status: 'paid', paidAmount: 14650, payout: { amount: 14650 } }, 14600), spareFor(a, { status: 'approved', payout: { amount: 14680 } }, 14600), spareFor(a, { status: 'paid', paidAmount: 14680 }, 14600)], [80, 30, 0, 0]);
  assert.deepStrictEqual(cutToFit(['a', 'b', 'c'], 5, 8), [{ bp: 'a', amount: 5 }, { bp: 'b', amount: 3 }]);
});

test('the amount: whole rands, R1 up to what each gave; who is left out and why', async () => {
  await world();
  for (const bad of [0, -5, 2.5, 'x', null]) assert.match(await err(ask(picks([5]), bad)), /whole rands/);
  assert.match(await err(ask(picks([5], 21), 21)), /gave R20, less than R21/);
  assert.match(await err(ask([])), /Tick at least one/);
  assert.match(await err(ask([...picks([5]), ...picks([5])])), /once/);
  assert.match(await err(ask(picks([9]))), /BP-0009 cannot move R5 \(nothing is left/);
  assert.match(await err(ask(picks([5]), 5, { why: '' })), /Say why/);
  assert.match(await err(ask(picks([5]), 5, { from: B })), /Choose the other family/);
  const r = await ask(picks([5, 6, 7, 8]));
  // Meanwhile: one left, one got something back, one gave less than is asked.
  member('BP-0005').status = 'left'; boost(A).back = { 'BP-0006': 2 }; gift(7, A).amount = 4;
  const { result } = await yes(r.no);
  assert.deepStrictEqual([result.members, result.amount, result.skipped], [1, 5, [{ why: 'not an active member', bps: ['BP-0005'] }, { why: 'some of it was already given back to them', bps: ['BP-0006'] }, { why: 'gave R4, less than R5', bps: ['BP-0007'] }]]);
  // Pure: the family's own membership, and the order (the first gift first).
  const g = (d) => ({ amount: 20, at: ago(d) }), m = (bp) => ({ bp, name: 'T', surname: bp, status: 'active' });
  assert.deepStrictEqual(moveRows({ a: { gifts: { 'BP-0001': g(1), 'BP-0002': g(3), 'BP-0021': g(2) }, back: {} }, b: { bp: 'BP-0021', gifts: {} }, members: ['BP-0001', 'BP-0002', 'BP-0021', 'BP-0003'].map(m) }).map((x) => [x.bp, x.why]), [['BP-0002', ''], ['BP-0021', 'the family\'s own membership'], ['BP-0001', '']]);
});

test('who: a super admin; never the asker\'s or approver\'s own membership or either family; never Claude; alone only while that is on', async () => {
  await world();
  assert.match(await err(see({}, 'two@test.local')), /Only a super admin/);
  assert.match(await err(ask(picks([5]), 5, {}, 'two@test.local')), /Only a super admin/);
  assert.ok(!robot.robotMay('adminMoveHelp'));
  docs[`${S}/admins/one@test.local`].bp = 'BP-0005';
  assert.match((await see()).rows[0].why, /your own membership/);
  assert.match(await err(ask(picks([5, 6]))), /BP-0005 is your own membership/);
  const r = await ask(picks([6, 7]));
  docs[`${S}/admins/two@test.local`].bp = 'BP-0006';
  assert.deepStrictEqual((await yes(r.no)).result.skipped, [{ why: 'the membership of the admin who asked or approved', bps: ['BP-0006'] }]);
  for (const own of ['BP-0021', 'BP-0022']) { // the family of B, then of A
    await world(); docs[`${S}/admins/one@test.local`].bp = own;
    assert.match(await err(ask(picks([5]))), /your own membership/);
    delete docs[`${S}/admins/one@test.local`].bp; const q = await ask(picks([5])); docs[`${S}/admins/two@test.local`].bp = own;
    assert.match(await err(yes(q.no)), /your own membership/); assert.deepStrictEqual(given(), [80, 4, 60, 4]);
  }
  await world(); const q = await ask(picks([5]));
  Object.assign(docs[`${S}/admins/one@test.local`], { bp: 'BP-0001' }); docs[S].superAlone = { on: true };
  assert.strictEqual((await yes(q.no, 'one@test.local')).result.amount, 5);
});

test('run twice: who moved before it stopped does not move again; the rest do', async () => {
  await world();
  const r = await ask(picks([5, 6])), was = structuredClone([member('BP-0006'), gift(6, A), gift(6, B)]);
  await yes(r.no);
  [docs[`${S}/members/BP-0006`], boost(A).gifts['BP-0006'], boost(B).gifts['BP-0006']] = was;
  boost(A).given = 75; boost(B).given = 65; docs[`${S}/requests/${A}`].boost.given = 75; docs[`${S}/requests/${B}`].boost.given = 65;
  const stopped = () => Object.assign(docs[`${S}/fixes/${r.no}`], { status: 'running', runBy: 'Admin two', runAt: ago(1) }), five = JSON.stringify([gift(5, A), gift(5, B), member('BP-0005')]);
  stopped();
  const { result } = await yes(r.no, 'two@test.local', { again: true });
  assert.deepStrictEqual([result.members, result.amount, given(), JSON.stringify([gift(5, A), gift(5, B), member('BP-0005')])], [2, 10, [70, 4, 70, 4], five]);
  stopped(); docs[`${S}/requests/${B}`].status = 'paid';
  assert.deepStrictEqual([(await yes(r.no, 'two@test.local', { again: true })).result.amount, given()], [10, [70, 4, 70, 4]], 'it only reports what it did');
});

test('a helper who gave family B nothing: the moved R5 is a gift of its own, and they can still give what it asks (one tap, a payment, early help)', async () => {
  await world({ onlyA: true });
  boost(B).month = '2099-01'; // as if family B's help opened in another month (never the month this test runs in)
  assert.strictEqual((await move([5, 6, 7])).amount, 15);
  assert.deepStrictEqual([gift(5, B).via, gift(5, B).amount, baseOf(gift(5, B)), gaveAsk(boost(B), 'BP-0005'), given()], ['moved', 5, 0, false, [65, 4, 15, 3]]);
  assert.deepStrictEqual(helperMonths([boost(A), boost(B)], 'BP-0005'), [boost(A).month], 'moved help brings no new bead, and takes none away');
  const s = await memberBoost(me('BP-0005', { op: 'see' }));
  assert.deepStrictEqual([s.asks.map((x) => [x.no, x.amount]), s.mine.map((x) => [x.no, x.gave]).sort()], [[[B, 15]], [[B, 5], [A, 15]]]);
  await memberBoost(me('BP-0005', { op: 'give', no: B })); // R20 of their money paid ahead was left
  assert.deepStrictEqual([gift(5, B).amount, gift(5, B).via, baseOf(gift(5, B)), given(), member('BP-0005').credit], [20, 'credit', 15, [65, 4, 30, 3], 5]);
  assert.match(await err(memberBoost(me('BP-0005', { op: 'give', no: B }))), /already helped/);
  assert.deepStrictEqual(helperMonths([boost(A), boost(B)], 'BP-0005'), [boost(A).month, '2099-01'].sort());
  // With a payment.
  const slip = { type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('made-up slip move')]).toString('base64'), name: 's.png' };
  const { payNo } = await submitPayment(me('BP-0006', { rid: 'rid-made-up-move-0001', amount: 15, paidOn: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), method: 'EFT', file: slip, boost: B }));
  await adminDecidePayment(admin({ no: payNo, decision: 'confirmed' }, 'two@test.local'));
  assert.deepStrictEqual([gift(6, B).amount, gift(6, B).via, docs[`${S}/payments/${payNo}`].applied.boost], [20, payNo, 15]);
  // From early help kept later: given by itself, and the left-over R5 can be added too.
  early(7, 'P-9101'); await mark('P-9101', 20, 'L-0003');
  await adminBoost(admin({ op: 'early', no: B }));
  assert.deepStrictEqual([gift(7, B).amount, gift(7, B).early, member('BP-0007').early.left, earlyGiven(boost(B))], [20, true, 5, { n: 1, amount: 15 }]);
  const row = (await adminEarlyMore(admin({ op: 'see', no: B }))).rows[0];
  assert.deepStrictEqual([row.bp, row.can], ['BP-0007', 5]);
  docs[`${S}/payments/${payNo}`].seenOnStatement = { at: ago(0) };
  assert.deepStrictEqual(await checksFail(), []);
});

test('late payments go back for each family as its gifts are now, never more than that and never twice', async () => {
  await world(); await move([5, 6, 7, 8]);
  for (const n of [21, 22]) { paid(n, 735, 'L-0003', 'P-0'); paid(n, 730, 'L-0004', 'P-1'); }
  boost(A).closesAt = boost(B).closesAt = ago(0.01);
  const a = await settleBoost('demo', A), b = await settleBoost('demo', B);
  assert.deepStrictEqual([a.given, a.added, a.end, b.given, b.added, b.end], [60, 60, 'back', 80, 80, 'back']);
  assert.deepStrictEqual([boost(A).back['BP-0005'], boost(B).back['BP-0005'], member('BP-0005').credit], [15, 20, 40], 'the R35 they gave, and the R5 they had');
  assert.strictEqual((await settleBoost('demo', A) || {}).added || 0, 0);
  assert.deepStrictEqual(await checksFail(), []);
});

test('a contribution stopped after a move: each family gives back what it has', async () => {
  for (const [no, back] of [[A, 15], [B, 20]]) {
    await world(); await move([5, 6]);
    Object.assign(docs[`${S}/admins/two@test.local`], { super: true });
    const q = await adminStopCall(admin({ no, op: 'ask', reason: 'Approved by mistake' }, 'two@test.local'));
    const { result } = await adminFixDecide(admin({ no: q.no, decision: 'confirmed' }, 'three@test.local'));
    assert.ok(result, no);
    assert.deepStrictEqual([boost(no).back['BP-0005'], boost(no === A ? B : A).back['BP-0005']], [back, undefined]);
    assert.deepStrictEqual((await checksFail()).filter((x) => /help/i.test(x)), []);
    assert.match(await err(see()), no === B ? /was stopped/ : /^$/);
  }
});

test('money seen in the bank is never counted for both families, in any order of the lines', () => {
  const at = (d) => new Date(Date.UTC(2026, 11, d)), pay = (no) => ({ no, status: 'confirmed', seenOnStatement: { at: at(2) } });
  const h = [{ amount: 20, reason: 'Paid R20 in advance (P-0001)', ref: 'P-0001', at: at(1) }, { amount: -20, reason: 'Help to finish L-0004 (C-0004)', at: at(3) }, { amount: 20, reason: 'Paid R20 in advance (P-0002)', ref: 'P-0002', at: at(4) },
    { amount: 5, reason: TO, at: at(5) }, { amount: -5, reason: FROM, at: at(5) }, { amount: -15, reason: 'Help to finish L-0003 (C-0003)', at: at(6) }];
  const use = (seen, list = h) => { const u = creditUse(list, seenIn(seen.map(pay), new Set())); return [u['help:L-0004'], u['help:L-0003']]; };
  for (const list of [h, [...h].reverse(), [h[4], h[3], h[0], h[5], h[2], h[1]]]) {
    assert.deepStrictEqual(use(['P-0001'], list), [{ used: 15, banked: 15 }, { used: 20, banked: 5 }], 'the first payment only: R20 in all');
    assert.deepStrictEqual(use(['P-0002'], list), [{ used: 15, banked: 0 }, { used: 20, banked: 15 }]);
    assert.deepStrictEqual(use(['P-0001', 'P-0002'], list), [{ used: 15, banked: 15 }, { used: 20, banked: 20 }]);
    assert.deepStrictEqual(use([], list), [{ used: 15, banked: 0 }, { used: 20, banked: 0 }]);
  }
});

test('undo: a payment whose help was moved, or had moved help added to it, is undone by hand', () => {
  const r = { status: 'approved' }, base = { no: A, active: true, back: {} }, at = ago(1), p = (b) => ungiveBlock({ b: { ...base, ...b }, r, bp: 'BP-0001', pay: 'P-0300', amount: 20 });
  assert.match(p({ gifts: { 'BP-0001': { amount: 15, via: 'P-0300', at, out: [{ amount: 5, to: B, fix: 'F-0001', at }] } } }), /R5 of it was moved to help finish for C-0003/);
  assert.match(p({ gifts: { 'BP-0001': { amount: 25, via: 'P-0300', at, extra: [{ amount: 5, from: B, fix: 'F-0001', at }] } } }), /R5 moved from another family was added to it for C-0004/);
  assert.match(p({ callStopped: true, back: { 'BP-0001': 15 }, gifts: { 'BP-0001': { amount: 15, via: 'P-0300', at, out: [{ amount: 5, to: B, fix: 'F-0001', at }] } } }), /was moved/, 'the rest came back in the stop; the R5 did not');
  assert.strictEqual(p({ gifts: { 'BP-0001': { amount: 20, via: 'P-0300', at } } }), '');
});

test('early help that was moved: the marks still add up, the payment says where it is now, and it cannot be undone alone', async () => {
  setup(); early(5, 'P-9054'); await mark('P-9054'); await adminBoost(admin(ON)); await startBoost(A); await startBoost(B);
  assert.deepStrictEqual([gift(5, A).early, gift(5, A).amount, gift(5, B).amount], [true, 20, 15]);
  await move([5]);
  assert.deepStrictEqual([member('BP-0005').early.left, member('BP-0005').early.marks[0].gave, member('BP-0005').credit], [5, { [B]: 15, [A]: 20 }, 0]);
  assert.deepStrictEqual([earlyGiven(boost(A)), earlyGiven(boost(B))], [{ n: 1, amount: 15 }, { n: 1, amount: 15 }]);
  assert.deepStrictEqual(await checksFail(), []);
  assert.strictEqual(member('BP-0005').creditLog.at(-1).ref, 'P-9054');
  const said = payGifts(docs[`${S}/payments/P-9054`], member('BP-0005'));
  assert.deepStrictEqual(said, ['Early help: R15 for L-0003 (C-0003), R15 for L-0004 (C-0004), R5 still kept', 'Moved: R5 from L-0004 (C-0004) to L-0003 (C-0003)']);
  const log = member('BP-0005').creditLog.map(memberCreditLine), moves = helpMoves(log, 'P-9054');
  assert.deepStrictEqual([moves.map(({ at, ...x }) => x), helpMoves(log)], [[{ from: 'L-0004', to: 'L-0003', amount: 5 }], []]);
  assert.deepStrictEqual(lessMoved(earlyGifts(log, 'P-9054'), moves).map((g) => [g.no, g.amount]).sort(), [['L-0003', 15], ['L-0004', 15]]);
  assert.match(await err(adminUndoPayment(admin({ no: 'P-9054', reason: 'The slip was false' }, 'two@test.local'))), /by hand/);
});

test('what the pages read: fixed words for the member, one row for each family, and the admin\'s list, ticks and totals', async () => {
  const at = ago(1);
  assert.deepStrictEqual([memberCreditLine({ amount: 5, reason: TO, by: 'The app', at }), memberCreditLine({ amount: -5, reason: FROM, ref: 'P-0001', by: 'The app', at })],
    [{ amount: 5, at, reason: 'Help moved: L-0004 to L-0003' }, { amount: -5, at, reason: 'Help moved here: L-0004 to L-0003', pay: 'P-0001' }]);
  await world(); await move([5]); await move([5], 15);
  assert.deepStrictEqual(giftRows(member('BP-0005').creditLog.map(memberCreditLine)).map((g) => [g.no, g.amount, g.from]), [['L-0003', 15, undefined], ['L-0003', 20, 'L-0004']]);
  await world(); await move([5]);
  assert.deepStrictEqual(aheadGifts(member('BP-0005').creditLog).map((g) => [g.no, g.amount, g.from]), [[B, 5, 'L-0004 (C-0004)'], [B, 15, undefined], [A, 15, undefined]]);

  const pre = "const R = (n) => 'R' + n; const esc = (s) => String(s ?? '');\n", w = await import(`data:text/javascript,${encodeURIComponent(pre + readFileSync(new URL('../../web/admin/movehelp.js', import.meta.url), 'utf8').replace(/^import .*$/gm, ''))}`);
  const row = (n, gave, why = '') => ({ bp: bpOf(n), name: `Test ${n}`, gave, has: 0, why }), d = { short: 12, spare: 80, most: 12, rows: [row(1, 20), row(2, 20), row(3, 3), row(4, 20), row(5, 20), row(6, 20, 'not an active member')] };
  assert.deepStrictEqual([...w.moveTicks(d, 5)], ['BP-0001', 'BP-0002', 'BP-0004'], 'as many as are needed, the first gifts first');
  assert.deepStrictEqual([...w.moveTicks(d, 20)], ['BP-0001'], 'another amount, other ticks');
  assert.deepStrictEqual(w.movePlan(d, 5, w.moveTicks(d, 5)).map((x) => x.amount), [5, 5, 2]);
  assert.strictEqual(w.moveTotal(d, w.movePlan(d, 5, new Set())), 'R0 from 0 members. This family is R12 short now, R12 after it.');
  assert.match(w.moveTotal(d, w.movePlan(d, 5, new Set(['BP-0001', 'BP-0002', 'BP-0004', 'BP-0005']))), /^R12 from 3 members\. .* R0 after it\. 1 member ticked too many/);
  const html = w.moveList(d, 5, w.moveTicks(d, 5));
  assert.deepStrictEqual([...html.matchAll(/data-mh="(BP-\d+)"( checked)?/g)].map((m) => [m[1], !!m[2]]), [['BP-0001', true], ['BP-0002', true], ['BP-0004', true], ['BP-0005', false]]);
  assert.match(html, /2 members left out/); assert.match(html, /gave R3, less than R5/); assert.match(html, /not an active member/);
  assert.match(readFileSync(new URL('../../web/admin/movehelp.js', import.meta.url), 'utf8'), /id="mh-none">Tick none</);
  assert.deepStrictEqual(w.moveAsk({ kind: 'moveHelp', data: { picks: [{ bp: 'BP-0001', amount: 5 }, { bp: 'BP-0002', amount: 2 }] } }), [['Members', 'R2 each: BP-0002. R5 each: BP-0001']]);
  assert.strictEqual(w.moveDone({ from: A, no: B, amount: 5, asked: 10, members: 1, out: 1, skipped: [{ why: 'x', bps: ['BP-0003'] }] }), 'R5 moved from C-0004 to C-0003, from 1 member (R10 was asked). Left out: BP-0003 (x).');
  const x = { status: 'approved' }, b = { no: B, room: 240, given: 0 }, o = { no: A, given: 80 };
  assert.deepStrictEqual([w.canMoveTo(b, x, [b, o]), w.canMoveTo({ ...b, room: 0 }, x, [b, o]), w.canMoveTo({ ...b, callStopped: true }, x, [b, o]), w.canMoveTo(b, { status: 'paid' }, [b, o]), w.canMoveTo(b, x, [b, { ...o, given: 0 }])], [true, false, false, false, false]);
});

test('gifts seen in the bank stay the same in all', async () => {
  await world();
  const payments = Object.keys(docs).filter((k) => k.includes('/payments/')).map((k) => docs[k]);
  const seen = () => { const s = seenIn(payments, new Set()); return all().reduce((t, m) => { const u = creditUse(m.creditLog, s); return t + ((u['help:L-0003'] || {}).banked || 0) + ((u['help:L-0004'] || {}).banked || 0); }, 0); };
  const was = seen(); await move([5, 6, 7, 8]);
  assert.deepStrictEqual([was, seen()], [140, 140]);
});
