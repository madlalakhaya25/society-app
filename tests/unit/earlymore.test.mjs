// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.110.0, "Add the left-over early help" (earlymore.js, boost.giveMoreInTx): members who gave a family its ask from early help and have a little
// left; a super admin asks, a different full admin approves; the same gift gets larger; every limit is checked again for each member; run twice
// nobody gives twice; what late members pay is given back up to all of it; every money check still adds up. Made-up names, numbers and data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminBoost, memberBoost, settleBoost, ungiveBlock, earlyGiven, extraOf } from '../../supabase/functions/api/lib/boost.js';
import { adminEarly } from '../../supabase/functions/api/lib/early.js';
import { adminEarlyMore, monthRoom, moreRows } from '../../supabase/functions/api/lib/earlymore.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { runMoneyCheck } from '../../supabase/functions/api/lib/nightcheck.js';
import { advanceFigures } from '../../supabase/functions/api/lib/advance.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { earlyGifts } from '../../web/member/memberux.js';
import { payGifts } from '../../web/admin/helprows.js';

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

const C = 'C-0003', PAYS = { 5: 'P-9054', 6: 'P-9055', 7: 'P-9056', 8: 'P-9057' };
const see = (email) => adminEarlyMore(admin({ op: 'see', no: C }, email));
const ask = (picks, more = {}, email) => adminEarlyMore(admin({ op: 'ask', no: C, picks, why: 'The members were told and agreed', ...more }, email));
const yes = (no, email = 'two@test.local', more = {}) => adminFixDecide(admin({ no, decision: 'confirmed', ...more }, email));
const picksOf = (rows) => rows.map((r) => ({ bp: r.bp, amount: r.can }));
const gift = (n, no = C) => boost(no).gifts[bpOf(n)];
const err = (p) => p.then(() => '', (e) => String(e.message || e));
/** R40 of each of BP-0005 to BP-0008, marked for both families: R15 went to C-0003 (R300 short) and R20 to C-0004, so R5 of each is left. */
async function world({ marks = PAYS, second = true } = {}) {
  setup();
  let i = 0;
  for (const [n, no] of Object.entries(marks)) { early(Number(n), no); await mark(no); member(bpOf(n)).early.marks[0].at = ago(9 - (i += 1)); }
  await adminBoost(admin(ON)); await startBoost('C-0003'); if (second) await startBoost('C-0004');
}

test('the left-over goes to the family: the same gift, R20; one helper; members read the new amount; every check adds up', async () => {
  await world();
  const d = await see();
  assert.deepStrictEqual([d.each, d.short, d.waiting, d.rows], [15, 240, '', [5, 6, 7, 8].map((n) => ({ bp: bpOf(n), left: 5, gave: 15, can: 5, tick: true, why: '' }))]);
  const four = boost('C-0004').given, r = await ask(picksOf(d.rows.slice(0, 3))); // BP-0008 wants to keep it
  assert.deepStrictEqual([r.waiting, boost(C).given, (await see()).waiting], [true, 60, r.no], 'nothing changes before it is approved');
  assert.strictEqual(docs[`${S}/fixes/${r.no}`].summary, 'C-0003 (L-0003): add R15 left-over early help of 3 members to what they gave. The family is R240 short, R225 after it');
  assert.match(await err(ask(picksOf(d.rows))), /already waiting for a second admin/);
  assert.match(await err(yes(r.no, 'one@test.local')), /You asked for this yourself/);
  const { result } = await yes(r.no);
  assert.deepStrictEqual(result, { earlyMore: true, no: C, members: 3, amount: 15, asked: 15, out: 0, skipped: [] });
  assert.deepStrictEqual([boost(C).given, boost(C).givers, docs[`${S}/requests/${C}`].boost.given, boost('C-0004').given], [75, 4, 75, four]);
  assert.deepStrictEqual([gift(5).amount, gift(5).via, gift(5).early, gift(5).extra.map((x) => [x.amount, x.pay, x.fix])], [20, 'P-9054', true, [[5, 'P-9054', r.no]]]);
  assert.deepStrictEqual(lines('BP-0005').slice(-2), [[5, 'Early help used (P-9054)'], [-5, 'Help to finish L-0003 (C-0003)']]);
  const m = member('BP-0005').early.marks[0];
  assert.deepStrictEqual([m.left, m.gave, m.done, member('BP-0005').early.left, member('BP-0005').credit], [0, { 'C-0003': 20, 'C-0004': 20 }, 'used', 0, 0]);
  assert.deepStrictEqual([gift(8).amount, gift(8).extra, member('BP-0008').early.left], [15, undefined, 5], 'the one who was taken off keeps it');
  assert.deepStrictEqual(await checksFail(), []);
  assert.deepStrictEqual((await memberBoost(me('BP-0005', { op: 'see' }))).mine.map((x) => [x.no, x.gave]), [['C-0003', 20], ['C-0004', 20]]);
  assert.deepStrictEqual(earlyGiven(boost(C)), { n: 4, amount: 75 });
  assert.deepStrictEqual(payGifts(docs[`${S}/payments/P-9054`], member('BP-0005')), ['Early help: R20 for L-0003 (C-0003), R20 for L-0004 (C-0004)']);
  assert.ok(!Object.keys(docs).some((k) => k.includes('/ledger/') && !/pay-P-/.test(k)), 'no ledger entry of its own, as every gift');
  const pot = advanceFigures({ members: Object.keys(docs).filter((k) => k.startsWith(`${S}/members/`)).map((k) => docs[k]), calls: [], payments: [], levy: 75, today: '2026-12-28' }).pot;
  assert.deepStrictEqual([pot.helped, pot.early, pot.balanced], [155, 5, true]);
  assert.deepStrictEqual((await see()).rows.map((x) => x.bp), ['BP-0008']);
});

test('late payments give back up to all of it (R20)', async () => {
  await world({ second: false });
  const r = await ask(picksOf((await see()).rows.slice(0, 1).map((x) => ({ ...x, can: 5 })))); await yes(r.no);
  for (const n of [21, 22]) paid(n, 735, 'L-0003', 'P-0'); // two late members: more than the family needs
  boost(C).closesAt = ago(0.01);
  const s = await settleBoost('demo', C);
  assert.deepStrictEqual([s.given, s.added, s.end, boost(C).back['BP-0005'], boost(C).back['BP-0006']], [65, 65, 'back', 20, 15]);
  assert.deepStrictEqual(lines('BP-0005').at(-1), [20, 'Given back: help to finish L-0003 (C-0003)']);
  assert.deepStrictEqual(await checksFail(), []);
});

test('a larger left-over is listed, not ticked; the admin may tick it; R50 in 30 days counts what another family still asks', async () => {
  await world({ second: false });
  assert.deepStrictEqual((await see()).rows.map((r) => [r.left, r.can, r.tick])[0], [25, 25, false]);
  const r = await ask([{ bp: 'BP-0005', amount: 25 }]); await yes(r.no);
  assert.deepStrictEqual([gift(5).amount, member('BP-0005').early.left], [40, 0]);
  assert.deepStrictEqual(await checksFail(), []);
  // Pure: what is given, and what an open family still asks; one that is closed or far apart does not count.
  const b = { no: 'C-1', opensAt: ago(1), closesAt: ago(-6), gifts: { 'BP-0001': { amount: 15 } }, each: 15 }, x = (more) => ({ no: 'C-2', opensAt: ago(2), closesAt: ago(-5), each: 20, gifts: {}, ...more });
  assert.deepStrictEqual([[x()], [x({ gifts: { 'BP-0001': { amount: 35 } } })], [x({ closesAt: ago(0.1) })], [x({ bp: 'BP-0001' })], [x({ stopped: { at: ago(1) } })]].map((near) => monthRoom(near, b, 'BP-0001')), [15, 0, 35, 35, 35]);
});

test('the 30 days are counted again when it is approved', async () => {
  await world({ second: false });
  const r = await ask([{ bp: 'BP-0005', amount: 25 }, { bp: 'BP-0006', amount: 25 }]);
  docs[`${S}/boosts/C-0009`] = { no: 'C-0009', callId: 'L-0009', each: 30, opensAt: ago(20), closesAt: ago(13), gifts: { 'BP-0005': { amount: 30 }, 'BP-0006': { amount: 35 } }, given: 65, givers: 2, back: {}, active: false };
  const { result } = await yes(r.no);
  assert.deepStrictEqual([result.members, result.amount, result.skipped], [1, 5, [{ why: 'R50 in 30 days is reached', bps: ['BP-0006'] }]]);
  assert.deepStrictEqual([gift(5).amount, member('BP-0005').early.left, gift(6).amount], [20, 20, 15]);
});

test('the family reaches the full amount half way: the oldest mark first, never more than it is short', async () => {
  await world();
  const d = await see(), r = await ask(picksOf([...d.rows].reverse()));
  // Another member's money came in meanwhile: R7 is still short.
  boost(C).gifts['BP-0001'] = { amount: 233, at: ago(0), via: 'credit' }; boost(C).given = 293; boost(C).givers = 5; docs[`${S}/requests/${C}`].boost.given = 293;
  member('BP-0001').creditLog.push({ amount: 233, reason: 'Paid R233 in advance (P-0001)', ref: 'P-0001', at: ago(1) }, { amount: -233, reason: 'Help to finish L-0003 (C-0003)', at: ago(0) });
  const { result } = await yes(r.no);
  assert.deepStrictEqual([result.members, result.amount, result.asked, result.skipped], [2, 7, 20, [{ why: 'the family can receive the full amount now', bps: ['BP-0007', 'BP-0008'] }]]);
  assert.deepStrictEqual([5, 6, 7, 8].map((n) => [gift(n).amount, member(bpOf(n)).early.left]), [[20, 0], [17, 3], [15, 5], [15, 5]]);
  assert.deepStrictEqual([boost(C).given, boost(C).full, docs[`${S}/requests/${C}`].boost.full], [300, true, true]);
  assert.match(docs[`${S}/fixes/${r.no}`].status, /done/);
});

test('used, given back or left meanwhile: that member is left out with why, the others give', async () => {
  await world();
  const r = await ask(picksOf((await see()).rows));
  await memberBoost(me('BP-0005', { op: 'unkeep' })); // they want to keep it after all
  member('BP-0006').status = 'left';
  Object.assign(member('BP-0007').early.marks[0], { left: 2, gave: { 'C-0003': 15, 'C-0004': 23 } }); member('BP-0007').early.left = 2;
  const { result } = await yes(r.no);
  assert.deepStrictEqual([result.members, result.amount, result.skipped], [2, 7, [{ why: 'not an active member', bps: ['BP-0006'] }, { why: 'nothing of their early help is left for this family', bps: ['BP-0005'] }]]);
  assert.deepStrictEqual([gift(7).amount, gift(8).amount, member('BP-0005').credit], [17, 20, 5]);
});

test('closed, stopped, switched off or paid before it is approved: nothing moves and the fix still waits', async () => {
  const cases = { 'not open for this family now': () => { boost(C).closesAt = ago(0.01); }, 'is not open': () => { boost(C).stopped = { at: ago(0), by: 'x', why: 'x' }; }, 'switched off': () => { docs[S].boost = { on: false }; }, 'can no longer be paid': () => { docs[`${S}/requests/${C}`].status = 'paid'; } };
  for (const [why, change] of Object.entries(cases)) {
    await world(); const r = await ask(picksOf((await see()).rows)); change();
    assert.match(await err(yes(r.no)), new RegExp(why));
    assert.deepStrictEqual([docs[`${S}/fixes/${r.no}`].status, gift(5).amount, member('BP-0005').early.left], ['to-check', 15, 5]);
    assert.match(await err(see()), new RegExp(why));
  }
});

test('run twice: the one who gave before it stopped does not give again; the rest do', async () => {
  await world();
  const r = await ask(picksOf((await see()).rows.slice(0, 2)));
  const was = structuredClone([member('BP-0006'), gift(6)]), stopped = (at = ago(1)) => Object.assign(docs[`${S}/fixes/${r.no}`], { status: 'running', runBy: 'Admin two', runAt: at });
  await yes(r.no);
  // As if the server stopped after BP-0005: the fix still says it is being made, and BP-0006 has not given.
  [docs[`${S}/members/BP-0006`], boost(C).gifts['BP-0006']] = was; boost(C).given = 65; docs[`${S}/requests/${C}`].boost.given = 65; stopped();
  const five = JSON.stringify([gift(5), member('BP-0005')]);
  assert.match(await err(yes(r.no)), /This stopped while/, 'never by an ordinary approval');
  const { result } = await yes(r.no, 'two@test.local', { again: true });
  assert.deepStrictEqual([result.members, result.amount, boost(C).given, gift(6).amount, JSON.stringify([gift(5), member('BP-0005')])], [2, 10, 70, 20, five]);
  // Again, and this fix had filled it: nothing moves, and it ends.
  stopped(); boost(C).full = true;
  assert.deepStrictEqual([(await yes(r.no, 'two@test.local', { again: true })).result.amount, boost(C).given, docs[`${S}/fixes/${r.no}`].status], [10, 70, 'done']);
});

test('who: a super admin; never the asker\'s or approver\'s own membership or family; never Claude; alone only while that is on', async () => {
  await world();
  const rows = (await see()).rows;
  assert.match(await err(see('two@test.local')), /Only a super admin/);
  assert.match(await err(ask(picksOf(rows), {}, 'two@test.local')), /Only a super admin/);
  assert.ok(!robot.robotMay('adminEarlyMore'));
  assert.match(await err(ask(picksOf(rows), { why: '' })), /Say why/);
  assert.match(await err(ask([])), /Tick at least one/);
  assert.match(await err(ask([...picksOf(rows), { bp: 'BP-0005', amount: 5 }])), /once/);
  assert.match(await err(ask([{ bp: 'BP-0005', amount: 6 }])), /cannot add R6 now/);
  assert.match(await err(ask([{ bp: 'BP-0010', amount: 5 }])), /BP-0010 cannot add R5/, 'nothing kept');
  docs[`${S}/admins/one@test.local`].bp = 'BP-0005';
  assert.deepStrictEqual((await see()).rows[0], { bp: 'BP-0005', left: 5, gave: 15, can: 0, tick: false, why: 'your own membership: a different super admin asks for it' });
  assert.match(await err(ask(picksOf(rows))), /BP-0005 is your own membership/);
  const r = await ask(picksOf(rows.slice(1)));
  docs[`${S}/admins/two@test.local`].bp = 'BP-0006'; // the approver's own is left out; the others give
  const { result } = await yes(r.no);
  assert.deepStrictEqual([result.members, result.skipped, gift(6).amount], [2, [{ why: 'the membership of the admin who asked or approved', bps: ['BP-0006'] }], 15]);
  docs[`${S}/admins/one@test.local`].bp = 'BP-0021';
  assert.match(await err(see()), /your own membership/, 'their own family');
  await world(); const q = await ask(picksOf((await see()).rows)); docs[`${S}/admins/two@test.local`].bp = 'BP-0021';
  assert.match(await err(yes(q.no)), /your own membership/);
  Object.assign(docs[`${S}/admins/one@test.local`], { bp: 'BP-0001' }); docs[S].superAlone = { on: true };
  assert.strictEqual((await yes(q.no, 'one@test.local')).result.amount, 20);
});

test('undo: a payment whose gift had left-over early help added is undone by hand; the early help\'s own payment too', async () => {
  const b = { no: C, active: true, gifts: { 'BP-0001': { amount: 20, via: 'P-0300', extra: [{ amount: 5, pay: 'P-0301', fix: 'F-0001' }] } }, back: {} }, r = { status: 'approved' };
  assert.strictEqual(extraOf(b.gifts['BP-0001']), 5);
  assert.match(ungiveBlock({ b, r, bp: 'BP-0001', pay: 'P-0300', amount: 15 }), /R5 of left-over early help was added to it for C-0003/);
  assert.strictEqual(ungiveBlock({ b: { ...b, callStopped: true, back: { 'BP-0001': 20 } }, r, bp: 'BP-0001', pay: 'P-0300', amount: 15 }), '', 'it all came back when the contribution was stopped');
  assert.deepStrictEqual(earlyGiven(b), { n: 1, amount: 5 }, 'the gift itself came with a payment');
  await world(); const q = await ask(picksOf((await see()).rows)); await yes(q.no);
  assert.match(await err(adminUndoPayment(admin({ no: 'P-9054', reason: 'The slip was false' }, 'two@test.local'))), /gave R40 of early help to help finish\. Undo it by hand/);
});

test('who is listed (pure), and what the pages show', async () => {
  const mk = (bp, left, more = {}) => ({ bp, status: 'active', early: { marks: [{ pay: 'P-0001', amount: 40, left, gave: {}, fams: ['L-0003'], at: ago(3), done: '', ...more }] } });
  const b = { no: C, bp: 'BP-0009', callId: 'L-0003', each: 15, opensAt: ago(1), closesAt: ago(-6), gifts: Object.fromEntries(['BP-0001', 'BP-0002', 'BP-0003', 'BP-0004', 'BP-0009'].map((x) => [x, { amount: 15 }])) };
  const rows = moreRows({ b, boosts: [], members: [mk('BP-0001', 5), mk('BP-0002', 5, { fams: ['L-0004'] }), mk('BP-0003', 5, { done: 'back' }), mk('BP-0004', 10, { fams: [], at: ago(5) }), mk('BP-0005', 5), mk('BP-0009', 5)] });
  assert.deepStrictEqual(rows.map((r) => [r.bp, r.can, r.tick]), [['BP-0004', 10, false], ['BP-0001', 5, true]], 'another family\'s mark, one that is done, one who did not give and the family\'s own are not listed');
  const pre = "const R = (n) => 'R' + n; const esc = (s) => String(s ?? '');\n", { moreHtml, moreTotal, moreAsk, moreDone } = await import(`data:text/javascript,${encodeURIComponent(pre + readFileSync(new URL('../../web/admin/earlymore.js', import.meta.url), 'utf8').replace(/^import .*$/gm, ''))}`);
  const html = moreHtml({ short: 240, waiting: '', rows: [...rows, { bp: 'BP-0007', left: 5, gave: 15, can: 0, tick: false, why: 'R50 in 30 days is reached' }] });
  assert.match(html, /Tell these members first\. Take off anyone who wants to keep it\./);
  assert.deepStrictEqual([...html.matchAll(/data-em="(\d)"( checked)?/g)].map((m) => [m[1], !!m[2]]), [['0', false], ['1', true]]);
  assert.match(html, /R5 from 1 member\. The family is R240 short now, R235 after it\./);
  assert.match(moreTotal(3, rows), /R15 from 2 members\. The family is R3 short now, R0 after it\. Only what is short is taken/);
  assert.match(moreHtml({ short: 1, waiting: 'F-0001', rows }), /Already asked \(F-0001\)/);
  assert.match(moreHtml({ short: 1, waiting: '', rows: [] }), /No member has early help left/);
  assert.deepStrictEqual(moreAsk({ kind: 'earlyMore', data: { picks: [{ bp: 'BP-0001', amount: 5 }, { bp: 'BP-0004', amount: 10 }, { bp: 'BP-0002', amount: 5 }] } }), [['Members', 'R5 each: BP-0001, BP-0002. R10 each: BP-0004']]);
  assert.strictEqual(moreDone({ amount: 7, asked: 20, members: 2, out: 1, skipped: [{ why: 'full', bps: ['BP-0003'] }] }), 'R7 added from 2 members (R20 was asked). Left out: BP-0003 (full).');
  // The member's payment names the family once, with all of it.
  const T = (d) => new Date(`2026-12-${d}T10:00:00Z`), log = [[15, 'Early help used: P-9004', 20], [-15, 'Help to finish: L-9001', 20], [5, 'Early help used: P-9004', 28], [-5, 'Help to finish: L-9001', 28]].map(([amount, reason, d]) => ({ amount, reason, at: { toMillis: () => T(d).getTime() } }));
  assert.deepStrictEqual(earlyGifts(log, 'P-9004'), [{ no: 'L-9001', amount: 20 }]);
});
