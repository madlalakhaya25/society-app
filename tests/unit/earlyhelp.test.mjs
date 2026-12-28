// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.8, early help for Help to finish (earlyrules.js, early.js, boost.js applyEarly): a super admin marks money members paid early,
// a different full admin approves; it is kept apart so credit never pays contributions with it; it gives each family's ask when help to
// finish starts (R15 and R20 from R40, R5 back to money paid ahead); the limits; a member on hold and the family's own member; what goes
// back and when; undo refusals; the member's own choice; and every money check still adds up. Made-up names, numbers and data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminBoost, memberBoost, BOOST_MONTH } from '../../supabase/functions/api/lib/boost.js';
import { adminEarly, adminEarlySuggest, earlyNightly, openFamilies } from '../../supabase/functions/api/lib/early.js';
import { EARLY_MOST, EARLY_DAYS, markBlock, famList, suggestions, dueBack, earlyUndoBlock, memberEarly, keepInTx, takeEarly, releaseInTx, earlyLeft, earlyProblems } from '../../supabase/functions/api/lib/earlyrules.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { adminRunHoldCheck } from '../../supabase/functions/api/lib/adminmembers.js';
import { adminRefundPrepare } from '../../supabase/functions/api/lib/refunds.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { memberCreditLine } from '../../supabase/functions/api/lib/reads.js';
import { advanceFigures } from '../../supabase/functions/api/lib/advance.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';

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

/* ---------- the rules, pure ---------- */

test('the most that can be kept is R50 (what a member is asked in 30 days); amounts and families are checked', () => {
  assert.strictEqual(EARLY_MOST, BOOST_MONTH);
  const m = { bp: 'BP-0001', status: 'active', credit: 40, early: { marks: [] } };
  const p = { no: 'P-9054', bp: 'BP-0001', amount: 40, status: 'confirmed', applied: { credit: 40 } };
  assert.strictEqual(markBlock({ p, m, amount: 40 }), '');
  assert.match(markBlock({ p, m, amount: 41 }), /at most R40/);
  assert.match(markBlock({ p: { ...p, amount: 115, applied: { credit: 115 } }, m: { ...m, credit: 115 }, amount: 55 }), /from R1 to R50/);
  assert.match(markBlock({ p, m, amount: 2.5 }), /whole amount/);
  assert.match(markBlock({ p, m: { ...m, credit: 10 }, amount: 40 }), /only R10 paid ahead now.*At most R10/);
  assert.match(markBlock({ p, m: { ...m, credit: 0 }, amount: 40 }), /already used for contributions\. Nothing can be kept/);
  assert.match(markBlock({ p: { ...p, applied: { credit: 0 } }, m, amount: 40 }), /contributions only/);
  assert.match(markBlock({ p: { ...p, status: 'rejected' }, m, amount: 40 }), /not accepted/);
  assert.match(markBlock({ p, m: { ...m, status: 'left' }, amount: 40 }), /not an active member/);
  assert.match(markBlock({ p: { ...p, status: 'to-check', early: { amount: 40 } }, m, amount: 40 }), /already marked/);
  // 2.62.0: a payment that gave to help finish can be marked, but only for what it left over after the help (never the help twice).
  const gave = { ...p, boost: 'C-0003', plan: { boost: 15 }, applied: { credit: 40, boost: 15 } };
  assert.match(markBlock({ p: gave, m, amount: 40 }), /Only R25 of P-9054 became money paid ahead, so at most R25/);
  assert.strictEqual(markBlock({ p: gave, m, amount: 25 }), '');
  assert.match(markBlock({ p: { ...gave, amount: 15, applied: { credit: 15, boost: 15 } }, m, amount: 5 }), /gave R15 to help finish for C-0003 and paid what was owed: nothing of it is left over/);
  assert.strictEqual(markBlock({ p: { ...p, status: 'to-check', applied: null }, m: { ...m, credit: 0 }, amount: 40 }), '', 'waiting for a check: kept when confirmed');
  assert.deepStrictEqual(famList(' l-0004, L-0003;L-0003 C-0001 x'), ['L-0003', 'L-0004']);
});

test('suggestions: R40 (or a contribution and R40) since 21 December, not marked; only a suggestion', () => {
  const at = new Date('2026-12-22T08:00:00+02:00'), old = new Date('2026-12-15T08:00:00+02:00');
  const pays = [{ no: 'P-9054', bp: 'BP-0001', amount: 40, status: 'to-check', receivedAt: at }, { no: 'P-9055', bp: 'BP-0002', amount: 115, status: 'confirmed', receivedAt: at, applied: { credit: 40 } },
    { no: 'P-9056', bp: 'BP-0003', amount: 75, status: 'confirmed', receivedAt: at }, { no: 'P-0900', bp: 'BP-0004', amount: 40, status: 'confirmed', receivedAt: old },
    { no: 'P-9057', bp: 'BP-0005', amount: 40, status: 'rejected', receivedAt: at }, { no: 'P-9058', bp: 'BP-0006', amount: 40, status: 'confirmed', receivedAt: at }];
  const members = { 'BP-0002': { credit: 40 }, 'BP-0006': { early: { marks: [{ pay: 'P-9058', left: 40 }] } } };
  assert.deepStrictEqual(suggestions(pays, { levy: 75, members }).map((x) => [x.no, x.keep, x.credit]), [['P-9055', 40, 40], ['P-9054', 40, null]]);
  assert.ok(robot.robotMay('adminEarlySuggest'), 'Claude may read the suggestions');
  for (const fn of ['adminEarly', 'adminFixDecide']) assert.ok(!robot.robotMay(fn), `Claude never marks or approves: ${fn}`);
});

test('what goes back by itself: a member who left at once; else only once on, never while a family it can help asks', () => {
  const at = ago(40), mk = { pay: 'P-9054', left: 5, fams: ['L-0003', 'L-0004'], at };
  const d = (o) => dueBack(mk, { m: { status: 'active' }, onAt: ago(35).getTime(), ...o });
  assert.strictEqual(dueBack(mk, { m: { status: 'left' } }), 'left');
  assert.strictEqual(dueBack(mk, { m: { status: 'active' }, onAt: 0 }), '', 'Help to finish off: kept');
  assert.strictEqual(d({ asking: (id) => id === 'L-0004' }), '', 'a family it is for is asking');
  assert.strictEqual(d({ done: () => true }), 'families');
  assert.strictEqual(d({ done: (id) => id === 'L-0003' }), 'days', `${EARLY_DAYS} days after it was switched on`);
  assert.strictEqual(d({ onAt: ago(5).getTime() }), '', 'not yet 30 days since it was switched on');
  assert.strictEqual(dueBack({ ...mk, fams: [] }, { m: { status: 'active' }, onAt: ago(35).getTime(), asking: (id) => id === '' }), '', 'for any family: any family asking keeps it');
});

test('keep, take and give back move money paid ahead with a line each, and the nightly check sees them add up', () => {
  const m = { bp: 'BP-0001', status: 'active', credit: 115, creditLog: [{ amount: 115, reason: 'Paid R115 in advance (more than due on P-9055)', ref: 'P-9055', at: ago(2) }] };
  assert.strictEqual(keepInTx(m, { pay: 'P-9055', amount: 40, fams: ['L-0003'], by: 'Admin one', approvedBy: 'Admin two' }, ago(1)), 40);
  assert.deepStrictEqual([m.credit, earlyLeft(m)], [75, 40]);
  assert.deepStrictEqual(takeEarly(m, { no: 'C-0004', callId: 'L-0004', want: 20 }), { amount: 0, pay: '' }, 'only for the families it is for');
  assert.deepStrictEqual(takeEarly(m, { no: 'C-0003', callId: 'L-0003', want: 15 }), { amount: 15, pay: 'P-9055' });
  assert.deepStrictEqual([m.credit, earlyLeft(m)], [90, 25], 'it came back to money paid ahead, for the gift to take it');
  m.credit -= 15; m.creditLog.push({ amount: -15, reason: 'Help to finish L-0003 (C-0003)', ref: 'P-9055' }); // as giveInTx
  assert.strictEqual(releaseInTx(m, { kind: 'back' }), 25);
  assert.deepStrictEqual([m.credit, earlyLeft(m), m.early.told.amount, m.early.marks[0].done], [100, 0, 25, 'back']);
  assert.deepStrictEqual(earlyProblems([m]), []);
  assert.deepStrictEqual(earlyProblems([{ ...m, early: { ...m.early, left: 5 } }]), ['BP-0001: R5 kept for Help to finish, its marks add up to R0']);
  assert.match(earlyUndoBlock(m, 'P-9055'), /gave R15 of early help.*Undo it by hand/);
  const k = { bp: 'BP-0002', credit: 40, creditLog: [] };
  keepInTx(k, { pay: 'P-9056', amount: 40 });
  assert.match(earlyUndoBlock(k, 'P-9056'), /R40 kept for Help to finish\. Give it back first/);
  releaseInTx(k, { kind: 'admins', pay: 'P-9056' });
  assert.deepStrictEqual([earlyUndoBlock(k, 'P-9056'), k.early.marks[0].done, k.creditLog.at(-1).reason], ['', 'removed', 'Early help mark removed (P-9056)'], 'nothing used: the mark is removed');
});

test('members read only what is kept and what went back lately, in fixed words, never who marked it or why', () => {
  const e = { left: 40, marks: [{ pay: 'P-9054', amount: 40, left: 40, by: 'Admin one', approvedBy: 'Admin two', why: 'Private words' }], told: { amount: 5, kind: 'back', at: ago(2) } };
  assert.deepStrictEqual(memberEarly(e), { left: 40, told: { amount: 5, kind: 'back', at: e.told.at } });
  assert.deepStrictEqual(memberEarly({ ...e, told: { amount: 5, at: ago(40) } }), { left: 40 }, 'after 30 days it is not said any more');
  assert.deepStrictEqual(['Kept for Help to finish (P-9054)', 'Early help used (P-9054)', 'Early help back to money paid ahead (P-9054)', 'Early help mark removed (P-9054)'].map((reason) => memberCreditLine({ amount: 1, reason }).reason),
    ['Kept for Help to finish: P-9054', 'Early help used: P-9054', 'Early help back: P-9054', 'Early help back: P-9054']);
});

/* ---------- the server, with a made-up store ---------- */

test('marking: a super admin checks (nothing saved) and sends it; a different full admin approves; only then it is kept', async () => {
  setup();
  early(5, 'P-9054', 115);
  const before = structuredClone(member('BP-0005'));
  const c = await adminEarly(admin({ op: 'check', no: 'P-9054', amount: 40, fams: 'L-0003, L-0004' }));
  assert.deepStrictEqual([c.dry.credit, c.dry.after, c.dry.fams], [115, 75, ['L-0003', 'L-0004']]);
  assert.deepStrictEqual(member('BP-0005'), before, 'a check saves nothing');
  await assert.rejects(adminEarly(admin({ op: 'check', no: 'P-9054', amount: 40 }, 'two@test.local')), /Only a super admin/);
  const r = await adminEarly(admin({ op: 'ask', no: 'P-9054', amount: 40, fams: 'L-0003, L-0004', why: 'The member said it is for the families' }));
  assert.strictEqual(member('BP-0005').credit, 115, 'nothing changes before a second admin approves');
  await assert.rejects(adminFixDecide(admin({ no: r.no, decision: 'confirmed' })), /You asked for this yourself/);
  await adminFixDecide(admin({ no: r.no, decision: 'confirmed' }, 'two@test.local'));
  assert.deepStrictEqual([member('BP-0005').credit, member('BP-0005').early.left, member('BP-0005').early.marks[0].by, member('BP-0005').early.marks[0].approvedBy], [75, 40, 'Admin one', 'Admin two']);
  assert.deepStrictEqual(lines('BP-0005').at(-1), [-40, 'Kept for Help to finish (P-9054)']);
  // Full admins see counts only; the super admin sees the marks.
  const seen2 = await adminEarly(admin({ op: 'see' }, 'two@test.local'));
  assert.deepStrictEqual([seen2.totals.members, seen2.totals.kept, seen2.marks], [1, 40, undefined]);
  assert.strictEqual((await adminEarly(admin({ op: 'see' }))).marks[0].pay, 'P-9054');
  await assert.rejects(adminEarly(admin({ op: 'ask', no: 'P-9054', amount: 10, why: 'Again' })), /already marked/);
  assert.deepStrictEqual(await checksFail(), [], 'the ledger, every credit and early help add up');
});

test('kept money is never eaten by credit paying what is owed (2.55.1 fix B), with a confirmed or a waiting payment', async () => {
  setup();
  early(5, 'P-9054', 115);
  await mark('P-9054');
  docs[`${S}/payments/P-9060`] = { no: 'P-9060', bp: 'BP-0006', amount: 40, status: 'to-check', items: [], paidOn: '2026-12-22', receivedAt: new Date(), method: 'EFT' };
  await mark('P-9060');
  assert.deepStrictEqual([docs[`${S}/payments/P-9060`].early.amount, member('BP-0006').credit], [40, 0], 'waiting: the mark is on the payment');
  // A new contribution opens; both members owe it.
  docs[`${S}/calls/L-0005`] = { id: 'L-0005', open: true, amount: 75, person: 'Made Up', requestNo: 'C-0005', openedAt: ago(1), due: new Date(Date.now() + 4 * DAY) };
  await adminRunHoldCheck(admin({}));
  assert.deepStrictEqual([member('BP-0005').calls['L-0005'], member('BP-0005').credit, member('BP-0005').early.left], ['credit', 0, 40], 'R75 paid ahead paid L-0005; the R40 stayed kept');
  await adminDecidePayment(admin({ no: 'P-9060', decision: 'confirmed' }, 'three@test.local'));
  const q = docs[`${S}/payments/P-9060`];
  assert.deepStrictEqual([q.applied.credit, q.applied.early, member('BP-0006').credit, member('BP-0006').early.left, member('BP-0006').calls['L-0005']], [40, 40, 0, 40, undefined], 'kept before credit pays anything');
  assert.deepStrictEqual(docs[`${S}/ledger/pay-P-9060`].parts.ahead, 40, 'in the ledger as money paid ahead');
  q.seenOnStatement = { at: new Date() };
  assert.deepStrictEqual(await checksFail(), []);
  // The member may choose: their own payments first. Then credit pays what they owe, as always (R40 is not enough for R75 here).
  await memberBoost(me('BP-0006', { op: 'unkeep' }));
  assert.deepStrictEqual([member('BP-0006').credit, member('BP-0006').early.left, member('BP-0006').early.told.kind], [40, 0, 'member']);
  await assert.rejects(memberBoost(me('BP-0006', { op: 'unkeep' })), /Nothing is kept for Help to finish now/);
});

test('when help to finish starts: each ask is paid from early help (R15 and R20 from R40), within the limits; R5 goes back', async () => {
  setup();
  early(5, 'P-9054'); early(19, 'P-9055'); early(21, 'P-9056'); early(7, 'P-9057');
  await mark('P-9054'); await mark('P-9055'); await mark('P-9056'); await mark('P-9057', 40, '');
  // Help to finish is off: nothing is used, and nothing goes back by itself.
  assert.deepStrictEqual(await earlyNightly('demo', Date.now() + 60 * DAY), { members: 0, amount: 0 });
  await adminBoost(admin(ON));
  const one = await startBoost('C-0003');
  assert.deepStrictEqual([one.each, one.early], [15, { members: 3, amount: 45 }]);
  const b3 = boost('C-0003');
  assert.deepStrictEqual(Object.entries(b3.gifts).map(([bp, g]) => [bp, g.amount, g.via, g.early]).sort(),
    [['BP-0005', 15, 'P-9054', true], ['BP-0007', 15, 'P-9057', true], ['BP-0019', 15, 'P-9055', true]], 'a member on hold gives too; the family\'s own member (BP-0021) does not');
  assert.deepStrictEqual([member('BP-0021').early.left, member('BP-0019').onHold.callId], [40, 'L-0000'], 'it changes no hold');
  assert.deepStrictEqual(lines('BP-0005').slice(-2), [[15, 'Early help used (P-9054)'], [-15, 'Help to finish L-0003 (C-0003)']]);
  assert.deepStrictEqual((await memberBoost(me('BP-0005', { op: 'see' }))).asks, [], 'not asked again');
  assert.strictEqual((await memberBoost(me('BP-0005', { op: 'see' }))).beads.length, 1, 'given from early help: the helper bead too (2.112.0)');
  const two = await startBoost('C-0004');
  assert.deepStrictEqual([two.each, two.early], [20, { members: 4, amount: 80 }], 'R15 + R20 = R35: within R50 in 30 days');
  assert.deepStrictEqual(['BP-0005', 'BP-0019', 'BP-0021', 'BP-0007'].map((bp) => [member(bp).early.left, member(bp).credit]), [[5, 0], [5, 0], [20, 0], [5, 0]]);
  assert.deepStrictEqual((await adminEarly(admin({ op: 'see' }, 'two@test.local'))).totals, { members: 4, kept: 35, given: 125, back: 0, waiting: 0 });
  assert.deepStrictEqual(await checksFail(), [], 'the ledger, credit, help to finish and early help add up');
  // Both close. R5 (and BP-0021's R20) were for these two families only: back to money paid ahead, and the member is told on Home.
  boost('C-0003').closesAt = ago(0.01); boost('C-0004').closesAt = ago(0.01);
  const back = await earlyNightly('demo');
  assert.deepStrictEqual(back, { members: 3, amount: 30 });
  assert.deepStrictEqual(['BP-0005', 'BP-0021', 'BP-0007'].map((bp) => [member(bp).early.left, member(bp).credit, (member(bp).early.told || {}).amount]), [[0, 5, 5], [0, 20, 20], [5, 0, undefined]],
    'for any family: kept until 30 days after Help to finish was switched on');
  assert.strictEqual(member('BP-0019').early.told.amount, 5, 'a member on hold is told too');
  assert.deepStrictEqual(await earlyNightly('demo', Date.now() + (EARLY_DAYS + 1) * DAY), { members: 1, amount: 5 }, 'then BP-0007\'s goes back too');
  const pot = advanceFigures({ members: Object.keys(docs).filter((k) => k.startsWith(`${S}/members/`)).map((k) => docs[k]), calls: [], payments: [], levy: 75, today: '2026-12-23' }).pot;
  assert.deepStrictEqual([pot.early, pot.helped, pot.balanced], [0, 125, true]);
  assert.deepStrictEqual(await checksFail(), []);
});

test('limits: never more than is still missing, nothing while the family can no longer be paid, and a full admin can use it now', async () => {
  setup();
  early(5, 'P-9054'); early(6, 'P-9055');
  await adminBoost(admin(ON));
  await startBoost('C-0003');
  Object.assign(boost('C-0003'), { given: 290 }); docs[`${S}/requests/C-0003`].boost.given = 290;
  await mark('P-9054'); // approved while it is open: used at once, only what is missing
  assert.deepStrictEqual([boost('C-0003').gifts['BP-0005'].amount, boost('C-0003').full, member('BP-0005').early.left], [10, true, 30]);
  await mark('P-9055');
  assert.deepStrictEqual([boost('C-0003').gifts['BP-0006'], member('BP-0006').early.left], [undefined, 40], 'the family can receive R15,000: nothing more');
  assert.deepStrictEqual(await adminBoost(admin({ op: 'early', no: 'C-0003' }, 'two@test.local')), { ok: true, members: 0, amount: 0 });
  docs[`${S}/admins/two@test.local`].bp = 'BP-0021';
  await assert.rejects(adminBoost(admin({ op: 'early', no: 'C-0003' }, 'two@test.local')), /your own membership/);
});

test('undo: a payment with early help kept waits until it is given back; one whose early help went to a family is undone by hand', async () => {
  setup();
  early(5, 'P-9054'); early(6, 'P-9055');
  await mark('P-9054'); await mark('P-9055', 40, 'L-0004');
  await assert.rejects(adminUndoPayment(admin({ no: 'P-9055', reason: 'Recorded for the wrong member' })), /R40 kept for Help to finish\. Give it back first/);
  await adminBoost(admin(ON));
  await startBoost('C-0003');
  await assert.rejects(adminUndoPayment(admin({ no: 'P-9054', dryRun: true })), /gave R15 of early help to help finish\. Undo it by hand/);
  // Two admins give P-9055's early help back: nothing was used, so the mark is removed; then the undo can be asked.
  const b = await adminEarly(admin({ op: 'back', bp: 'BP-0006', pay: 'P-9055', why: 'Marked by mistake' }));
  assert.strictEqual(member('BP-0006').early.left, 40, 'nothing before a second admin approves (it is for L-0004 only, not yet started)');
  await adminFixDecide(admin({ no: b.no, decision: 'confirmed' }, 'two@test.local'));
  assert.deepStrictEqual([member('BP-0006').early.left, member('BP-0006').credit, lines('BP-0006').at(-1)], [0, 40, [40, 'Early help mark removed (P-9055)']]);
  assert.strictEqual((await adminUndoPayment(admin({ no: 'P-9055', dryRun: true }))).took, 40, 'now it can be undone as usual');
  assert.deepStrictEqual(await checksFail(), []);
});

test('a member who leaves: early help comes back to money paid ahead before it is given back to them', async () => {
  setup();
  early(8, 'P-9054');
  await mark('P-9054');
  member('BP-0008').status = 'left';
  await adminRefundPrepare(admin({ bp: 'BP-0008', account: 'Made Up, Test Bank, 0000000000' }));
  assert.deepStrictEqual([member('BP-0008').early.left, member('BP-0008').credit, member('BP-0008').refund.amount, member('BP-0008').early.told.kind], [0, 40, 40, 'left']);
});

test('the families a mark is for, and the list Claude may read', async () => {
  setup();
  early(5, 'P-9054');
  docs[`${S}/payments/P-9061`] = { no: 'P-9061', bp: 'BP-0009', amount: 115, status: 'to-check', items: ['L-0005'], paidOn: '2026-12-22', receivedAt: new Date('2026-12-22T09:00:00+02:00') };
  const s = await adminEarlySuggest(admin({}));
  assert.deepStrictEqual(s.suggest.map((x) => [x.no, x.keep]).sort(), [['P-9054', 40], ['P-9061', 40]]);
  assert.ok(s.suggest.every((x) => !('credit' in x)), 'no balances in the suggestions');
  await assert.rejects(adminEarlySuggest(admin({}, 'two@test.local')), /Only a super admin/);
  const fams = openFamilies({ requests: [docs[`${S}/requests/C-0003`], docs[`${S}/requests/C-0004`]], calls: [docs[`${S}/calls/L-0003`], docs[`${S}/calls/L-0004`]],
    members: Object.keys(docs).filter((k) => k.startsWith(`${S}/members/`)).map((k) => docs[k]), boosts: [], limit });
  assert.deepStrictEqual(fams, [{ callId: 'L-0003', no: 'C-0003', short: 300 }, { callId: 'L-0004', no: 'C-0004', short: 400 }]);
});

test('suggestions (2.103.0): only what can be kept; the later payment that holds the money; nothing left over once every family had help', () => {
  const at = (d) => new Date(`2026-12-${d}T08:00:00+02:00`), facts = { levy: 75, callAmounts: { 'L-0009': 75 } };
  // R40 went towards L-0009, then R75 finished it and left R40 ahead: the R75 is offered, never the R40.
  const first = { no: 'P-9061', bp: 'BP-0001', amount: 40, status: 'confirmed', receivedAt: at(24), applied: { credit: 0 } };
  const then = { no: 'P-9062', bp: 'BP-0001', amount: 75, status: 'confirmed', receivedAt: at(26), applied: { credit: 40 } };
  let list = suggestions([first, then], { ...facts, members: { 'BP-0001': { credit: 40 } } });
  assert.deepStrictEqual(list.map((x) => [x.no, x.keep, x.note]), [['P-9062', 40, 'P-9061 went to a contribution. The money over is on P-9062']]);
  assert.deepStrictEqual(suggestions([first], facts), [], 'nothing of it can be kept, so it is not offered');
  assert.deepStrictEqual(suggestions([then], { ...facts }), [], 'money over on its own is only money paid ahead');
  assert.deepStrictEqual(suggestions([{ ...first, status: 'to-check', applied: null, items: ['L-0009'] }], facts), [], 'waiting: it pays the contribution first');
  // R40 that helped both families: R5 is left over, and nobody is left to help.
  const both = { no: 'P-9063', bp: 'BP-0002', amount: 40, status: 'confirmed', receivedAt: at(26), helps: ['C-0001', 'C-0002'], plan: { helps: { 'C-0001': 15, 'C-0002': 20 } }, applied: { credit: 40, boost: 35, helps: { 'C-0001': 15, 'C-0002': 20 } } };
  const open = [{ no: 'C-0001', gifts: { 'BP-0002': { amount: 15 } } }, { no: 'C-0002', gifts: { 'BP-0002': { amount: 20 } } }];
  assert.deepStrictEqual(suggestions([both], { ...facts, open }), []);
  list = suggestions([both], { ...facts, open: [...open, { no: 'C-0003', gifts: {} }] });
  assert.deepStrictEqual(list.map((x) => [x.no, x.keep]), [['P-9063', 5]], 'another family still asks');
});
