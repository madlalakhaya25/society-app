// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.87.1, "Method fixes don't fill the proposal limits" (the owner's decisions of 25 Dec 2026): setMethod, which moves no money, is no
// longer counted in the 100 waiting and 100 made a day; it has its own 300 and 300. The money and records kinds keep 100 and 100. And
// the clean-up limits: a super admin switches them on for at most 30 days (300 and 300 for the others, 500 and 500 for setMethod); they
// end by themselves; Claude never switches them. The R500 a proposal and the R2,000 a day never change. Every name, number and amount
// is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import { adminProposalAdd, adminProposals, adminProposalSwitch } from '../../supabase/functions/api/lib/adminproposals.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { PROOF } from './evidence.mjs';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const K1 = 'L00000000000000a1', K4 = 'L00000000000000d4', KX = 'L00000000000000e1', KY = 'L00000000000000f2';
const HAND_AT = new Date(`${day(25)}T08:00:00Z`), ENTRY = `crd-BP-0002-${HAND_AT.getTime()}`;
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const applied = (amount, ahead = 0) => ({ paid: [], credit: ahead, roundup: 0, short: {}, parts: { reg: 0, contrib: amount - ahead, ahead, extra: 0 } });
const TODAY = rules.saDay(NOW);
let docs;
const sw = () => docs[`${S}/private/proposals`];
const counts = () => docs[`${S}/private/proposalDays`] || {};
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);

/**
 * BP-0001: P-0001 confirmed R75 on bank line K1, P-0002 a waiting copy from K1 (removeCopy); P-0003 confirmed R100 "Cash to an admin",
 * its bank line K4 a cash deposit (setMethod). BP-0002: P-0101 confirmed R150 on line KX, which is really R150 an admin added by hand
 * that day; its own line KY is free (moveToLine). Every kind switched on.
 */
function world() {
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/private/proposals`]: { on: true, kinds: { removeCopy: { on: true }, tieHandMoney: { on: true }, setMethod: { on: true }, moveToLine: { on: true } } },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, person: 'Invented One', openedAt: ago(40), due: ago(15) },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: { 'L-0001': 'paid' }, credit: 0, creditLog: [], family: [] },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 300, family: [],
      creditLog: [{ amount: 150, reason: 'Paid ahead (bank deposit)', by: 'Admin rec', at: HAND_AT }] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Up' }, { bp: 'BP-0002', n: 'Also', s: 'Invented' }] },
    [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, status: 'confirmed', method: 'EFT', paidOn: day(10), items: ['L-0001'], recordedBy: 'one@test.local', decidedBy: 'Admin two',
      applied: { ...applied(75), paid: ['L-0001'] }, receivedAt: ago(10), decidedAt: ago(9), source: 'statement' },
    [`${S}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0001', amount: 75, status: 'to-check', method: 'Bank deposit', paidOn: day(10), items: [], recordedBy: 'rec@test.local', receivedAt: ago(2), source: 'statement' },
    [`${S}/payments/P-0003`]: { no: 'P-0003', bp: 'BP-0001', amount: 100, status: 'confirmed', method: 'Cash to an admin', source: 'cash', paidOn: day(8), items: [], recordedBy: 'rec@test.local',
      applied: applied(100), receivedAt: ago(8), decidedAt: ago(7) },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0002', amount: 150, status: 'confirmed', method: 'EFT', paidOn: day(21), items: [], recordedBy: 'rec@test.local', decidedBy: 'Admin two',
      applied: applied(150, 150), receivedAt: ago(21), decidedAt: ago(20), source: 'proof', file: 'payments/P-0101 BP-0002.jpg', proofRead: { amounts: [150], dates: [day(21)] } },
    [`${S}/statementLines/${K1}`]: { key: K1, d: day(10), desc: 'BP0001 PAYMENT RECEIVED', amount: 75, payNos: ['P-0001'], bp: 'BP-0001', how: 'admin' },
    [`${S}/deposits/dep-0002`]: { id: 'dep-0002', date: day(10), amount: 75, status: 'assigned', bp: 'BP-0001', payNo: 'P-0002', lineKey: K1 },
    [`${S}/bankLines/${K1}`]: { key: K1, d: day(10), desc: 'BP0001 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 75 },
    [`${S}/statementLines/${K4}`]: { key: K4, d: day(8), desc: 'CASH DEPOSIT BP0001', amount: 105, payNos: ['P-0003'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${K4}`]: { key: K4, d: day(8), desc: 'CASH DEPOSIT BP0001', in: 105, out: 0, fee: 0, bal: 330 },
    [`${S}/bankLines/${KX}`]: { key: KX, d: day(25), desc: 'BP0002 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 480 },
    [`${S}/statementLines/${KX}`]: { key: KX, d: day(25), desc: 'BP0002 PAYMENT RECEIVED', amount: 150, payNos: ['P-0101'], bp: 'BP-0002', how: 'app' },
    [`${S}/bankLines/${KY}`]: { key: KY, d: day(21), desc: 'BP0002 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 630 },
    [`${S}/ledger/${ENTRY}`]: { id: ENTRY, dir: 'in', kind: 'credit', amount: 150, day: day(25), bp: 'BP-0002', ref: 'BP-0002' },
    [`${S}/private/counters`]: { nextPay: 300 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(1) }] },
  };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
}
const proposeCopy = () => adminProposalAdd(robot({ kind: 'removeCopy', evidence: PROOF, payNo: 'P-0002', lineKey: K1, copyOf: 'P-0001', reason: 'same line 75 recorded twice' }));
const proposeMethod = () => adminProposalAdd(robot({ kind: 'setMethod', evidence: PROOF, payNo: 'P-0003', lineKey: K4, method: 'Cash deposit', reason: 'bank line shows cash deposit' }));
const proposeMove = () => adminProposalAdd(robot({ kind: 'moveToLine', evidence: PROOF, payNo: 'P-0101', fromKey: KX, lineKey: KY, reason: `P-0101 sits on bank line ${day(25)} R150, money added by hand; its own line ${day(21)} R150 is free, slip read R150` }));
/** n waiting proposals of a kind, made up (each its own invented payment), as the save sees them (private/proposalsOpen). */
function waiting(kind, n, from) {
  const open = { ...((docs[`${S}/private/proposalsOpen`] || {}).open || {}) };
  for (let i = 0; i < n; i++) {
    const q = `Q-${from + i}`, payNo = `P-${from + i}`;
    docs[`${S}/proposals/${q}`] = { no: q, kind, status: i % 2 ? 'accepted' : 'proposed', createdAt: ago(1), target: { payNo, bp: 'BP-0009' } };
    open[q] = { payNo, kind, slots: [payNo] };
  }
  docs[`${S}/private/proposalsOpen`] = { open };
}

/* ---------------- the rules (pure) ---------------- */

test('setMethod has its own limits (300 waiting, 300 made a day); every money and records kind keeps the 100s', () => {
  assert.deepStrictEqual([P.CAP_WAITING, P.CAP_MADE, P.METHOD_WAITING, P.METHOD_MADE, P.CAP_EACH, P.CAP_DAY], [100, 100, 300, 300, 500, 2000]);
  assert.deepStrictEqual(P.capsOf('setMethod'), { waiting: 300, made: 300, own: true });
  for (const k of ['setAmount', 'setPaidDate', 'removeCopy', 'tieHandMoney', 'moveToLine']) assert.deepStrictEqual(P.capsOf(k), { waiting: 100, made: 100, own: false }, k);
  // Waiting: setMethod counts only itself; the others never count it (a put-back counts in neither).
  const open = { 'Q-0001': { kind: 'setMethod' }, 'Q-0002': { kind: 'setMethod' }, 'Q-0003': { kind: 'moveToLine' }, 'Q-0004': { kind: 'setAmount' }, 'Q-0005': { kind: 'putBack', of: 'Q-0009' } };
  assert.deepStrictEqual(P.capCounts('setMethod', open, {}).waiting, 2);
  assert.deepStrictEqual(P.capCounts('moveToLine', open, {}).waiting, 2);
  assert.deepStrictEqual(P.capCounts('removeCopy', open, {}).waiting, 2);
  // Made today, by kind: setMethod in madeBy, the others in made.
  let c = { day: TODAY, made: 4, confirmed: 75 };
  c = P.countMade('setMethod', c); c = P.countMade('setMethod', c); c = P.countMade('moveToLine', c);
  assert.deepStrictEqual(c, { day: TODAY, made: 5, confirmed: 75, madeBy: { setMethod: 2 } });
  assert.deepStrictEqual([P.capCounts('setMethod', {}, c).made, P.capCounts('removeCopy', {}, c).made], [2, 5]);
  // The messages name the limit it is counted in.
  assert.match(P.capBlock({ waiting: 300, caps: P.capsOf('setMethod') }), /^300 proposals of this kind are already waiting/);
  assert.match(P.capBlock({ made: 300, caps: P.capsOf('setMethod') }), /already made 300 proposals of this kind today/);
  assert.strictEqual(P.capBlock({ waiting: 299, made: 299, caps: P.capsOf('setMethod') }), '');
  assert.match(P.capBlock({ waiting: 100, caps: P.capsOf('moveToLine') }), /^100 proposals are already waiting/);
  // Own limits only for a kind that moves no money, whole numbers.
  assert.throws(() => P.registerKind('fooMoney', { changes: 'money', approvers: 2, ownCaps: { waiting: 300, made: 300 } }), /shared limits/);
  assert.throws(() => P.registerKind('fooRecords', { changes: 'records', approvers: 2, ownCaps: { waiting: 0.5, made: 300 } }), /whole numbers/);
  assert.throws(() => P.registerKind('fooRecords', { changes: 'records', approvers: 2, ownCaps: { waiting: 300, made: 300, cleanup: { waiting: 5000, made: 1 } } }), /whole numbers/);
  assert.strictEqual(P.kindOf('fooMoney'), null);
});

test('clean-up limits (pure): on until the day set, never more than 30 days, off at once; the R500 never changes', () => {
  const on = (at, until) => ({ on: true, cleanup: { on: true, at, until, by: 'Admin boss' } });
  const sw1 = on(ago(1), new Date(NOW + 29 * DAY));
  assert.strictEqual(P.cleanupOn(sw1, NOW), true);
  assert.deepStrictEqual(P.capsOf('moveToLine', sw1, NOW), { waiting: 300, made: 300, own: false });
  assert.deepStrictEqual(P.capsOf('setAmount', sw1, NOW), { waiting: 300, made: 300, own: false });
  assert.deepStrictEqual(P.capsOf('setMethod', sw1, NOW), { waiting: 500, made: 500, own: true });
  assert.match(P.capBlock({ amount: 500.01, caps: P.capsOf('setAmount', sw1, NOW) }), /more than R500/, 'R500 a proposal stays');
  assert.strictEqual(P.cleanupUntil(sw1, NOW).getTime(), sw1.cleanup.until.getTime());
  // Ended by itself: until passed.
  assert.strictEqual(P.cleanupOn(on(ago(31), ago(1)), NOW), false);
  assert.deepStrictEqual(P.capsOf('moveToLine', on(ago(31), ago(1)), NOW), { waiting: 100, made: 100, own: false });
  assert.deepStrictEqual(P.capsOf('setMethod', on(ago(31), ago(1)), NOW), { waiting: 300, made: 300, own: true });
  // Never more than 30 days after it was switched on, whatever until says.
  assert.strictEqual(P.cleanupOn(on(ago(31), new Date(NOW + 100 * DAY)), NOW), false);
  assert.strictEqual(P.cleanupUntil(on(ago(10), new Date(NOW + 100 * DAY)), NOW).getTime(), ago(10).getTime() + 30 * DAY);
  // Off, or never switched on (no time it was switched on): the normal limits.
  assert.strictEqual(P.cleanupOn({ cleanup: { on: false, at: ago(1), until: new Date(NOW + DAY) } }, NOW), false);
  assert.strictEqual(P.cleanupOn({ cleanup: { on: true, until: new Date(NOW + DAY) } }, NOW), false);
  assert.strictEqual(P.cleanupOn({}, NOW), false);
});

/* ---------------- Claude proposes (the save) ---------------- */

test('100 setMethod waiting do not fill the 100s: a moveToLine and a removeCopy are still proposed; setMethod counts in its own', async () => {
  world();
  waiting('setMethod', 100, 5000);
  docs[`${S}/private/proposalDays`] = { day: TODAY, made: 0, madeBy: { setMethod: 100 }, confirmed: 0 };
  const m = await proposeMove();
  assert.match(m.no, /^Q-\d{4}$/);
  assert.strictEqual(docs[`${S}/proposals/${m.no}`].status, 'proposed');
  await proposeCopy();
  const s = await proposeMethod();
  assert.strictEqual(docs[`${S}/proposals/${s.no}`].kind, 'setMethod');
  assert.deepStrictEqual([counts().made, counts().madeBy.setMethod], [2, 101], 'made counted by kind');
  // Still one proposal a payment.
  assert.match(await err(proposeMethod()), /P-0003 already has a proposal waiting/);
});

test('the 301st setMethod waiting is refused; the 300 made a day too; 100 others made do not stop setMethod', async () => {
  world();
  waiting('setMethod', 300, 5000);
  assert.match(await err(proposeMethod()), /^300 proposals of this kind are already waiting for the admins/);
  assert.ok(await proposeMove(), 'the others are not held by setMethod');
  world();
  waiting('setMethod', 299, 5000);
  assert.ok((await proposeMethod()).no, 'the 300th is proposed');
  world();
  docs[`${S}/private/proposalDays`] = { day: TODAY, made: 0, madeBy: { setMethod: 300 }, confirmed: 0 };
  assert.match(await err(proposeMethod()), /Claude already made 300 proposals of this kind today/);
  world();
  docs[`${S}/private/proposalDays`] = { day: TODAY, made: 100, confirmed: 0 };
  assert.ok((await proposeMethod()).no, '100 made of the others: setMethod is counted on its own');
  assert.match(await err(proposeMove()), /Claude already made 100 proposals today/);
  // Yesterday's counts are not today's.
  world();
  docs[`${S}/private/proposalDays`] = { day: day(2), made: 100, madeBy: { setMethod: 300 }, confirmed: 0 };
  assert.ok((await proposeMethod()).no);
  assert.deepStrictEqual(counts(), { day: TODAY, made: 0, madeBy: { setMethod: 1 }, confirmed: 0 });
});

test('the money and records kinds keep the 100s: the 101st waiting is refused', async () => {
  world();
  waiting('tieHandMoney', 60, 5000); waiting('setAmount', 40, 6000); waiting('putBack', 20, 7000); waiting('setMethod', 50, 8000);
  assert.match(await err(proposeMove()), /^100 proposals are already waiting for the admins/);
  assert.match(await err(proposeCopy()), /^100 proposals are already waiting for the admins/);
  assert.ok((await proposeMethod()).no);
});

/* ---------------- the clean-up limits ---------------- */

test('clean-up limits on: 300 for the others, 500 for setMethod, read in the save; shown with their end; logged', async () => {
  world();
  const r = await adminProposalSwitch(as('boss', { cleanup: true }));
  assert.strictEqual(r.cleanup, true);
  const c = sw().cleanup;
  assert.deepStrictEqual([c.on, c.by, Math.round((c.until.getTime() - c.at.getTime()) / DAY)], [true, 'Admin boss', 30]);
  assert.deepStrictEqual([sw().on, sw().kinds.setMethod.on], [true, true], 'nothing else changed');
  assert.ok(of('log').some((x) => x.action === "Claude's proposals: clean-up limits" && /^On until \d{4}-\d{2}-\d{2} \(300 waiting and 300 made a day, 500 and 500/.test(x.details)));
  waiting('tieHandMoney', 150, 5000); waiting('setMethod', 450, 6000);
  docs[`${S}/private/proposalDays`] = { day: TODAY, made: 250, madeBy: { setMethod: 450 }, confirmed: 0 };
  assert.ok((await proposeMove()).no, 'past 100 waiting and 100 made');
  assert.ok((await proposeMethod()).no, 'past 300 waiting and 300 made');
  // The page: on, until when; the limits now.
  const page = await adminProposals(as('one', {}));
  assert.deepStrictEqual([page.cleanup.on, page.cleanup.by, page.caps.waiting, page.caps.made, page.caps.own.setMethod.waiting, page.caps.each, page.caps.day], [true, 'Admin boss', 300, 300, 500, 500, 2000]);
  assert.strictEqual(new Date(page.cleanup.until).getTime(), c.until.getTime());
  assert.ok(page.list.filter((p) => ['proposed', 'accepted'].includes(p.statusNow)).length > 600, 'every waiting one is listed, not only 200');
  // Claude reads that they are on, never who switched them.
  const seen = await adminProposals(robot({}));
  assert.deepStrictEqual([seen.cleanup.on, 'by' in seen.cleanup, seen.caps.waiting], [true, false, 300]);
  // At the clean-up limit itself it is refused.
  world();
  await adminProposalSwitch(as('boss', { cleanup: true, days: 7 }));
  assert.strictEqual(Math.round((sw().cleanup.until.getTime() - sw().cleanup.at.getTime()) / DAY), 7);
  waiting('removeCopy', 300, 5000);
  assert.match(await err(proposeMove()), /^300 proposals are already waiting/);
  assert.match(await err(adminProposalSwitch(as('boss', { cleanup: true, days: 31 }))), /1 to 30 days/);
  assert.match(await err(adminProposalSwitch(as('boss', { cleanup: true, days: 0 }))), /1 to 30 days/);
});

test('clean-up limits off: back to the normal limits at once; expired: normal by themselves', async () => {
  world();
  await adminProposalSwitch(as('boss', { cleanup: true }));
  await adminProposalSwitch(as('boss', { cleanup: false }));
  assert.deepStrictEqual([sw().cleanup.on, sw().cleanup.offBy], [false, 'Admin boss']);
  assert.ok(of('log').some((x) => x.action === "Claude's proposals: clean-up limits" && x.details === 'Off: the normal limits again'));
  waiting('tieHandMoney', 100, 5000);
  assert.match(await err(proposeMove()), /^100 proposals are already waiting/);
  assert.strictEqual((await adminProposals(as('one', {}))).caps.waiting, 100);
  // Expired: until passed, or 30 days after it was switched on (an until written further out is never kept).
  for (const cleanup of [{ on: true, at: ago(31), until: ago(1), by: 'Admin boss' }, { on: true, at: ago(31), until: new Date(NOW + 60 * DAY), by: 'Admin boss' }]) {
    world();
    sw().cleanup = cleanup;
    waiting('tieHandMoney', 100, 5000); waiting('setMethod', 300, 6000);
    assert.match(await err(proposeMove()), /^100 proposals are already waiting/);
    assert.match(await err(proposeMethod()), /^300 proposals of this kind are already waiting/);
    const page = await adminProposals(as('one', {}));
    assert.deepStrictEqual([page.cleanup.on, page.caps.waiting, page.caps.own.setMethod.waiting], [false, 100, 300]);
  }
});

test('only a super admin switches the clean-up limits: Claude and a full admin are refused, and nothing is saved', async () => {
  world();
  assert.notStrictEqual(await err(adminProposalSwitch(robot({ cleanup: true }))), '');
  assert.match(await err(adminProposalSwitch(as('one', { cleanup: true }))), /Only a super admin can do this/);
  assert.strictEqual(sw().cleanup, undefined);
  assert.ok(!of('log').some((x) => x.action === "Claude's proposals: clean-up limits"));
  assert.match(await err(adminProposalSwitch(as('boss', { cleanup: 'yes' }))), /Say whether the clean-up limits are on/);
});

/* ---------------- the approvals inbox (2.87.0) ---------------- */

test('the inbox: accepted and confirmed several at once, each by its own route; the counts by kind are kept; it lists past 200 waiting', async () => {
  world();
  waiting('setMethod', 250, 5000);
  docs[`${S}/private/proposalDays`] = { day: TODAY, made: 7, madeBy: { setMethod: 250 }, confirmed: 0 };
  const m = await proposeMethod(), v = await proposeMove();
  const keys = [`prop:${m.no}`, `prop:${v.no}`];
  const inbox = await adminApprovals(as('one', {}));
  assert.ok(['Q-5000', m.no, v.no].every((q) => JSON.stringify(inbox).includes(`"prop:${q}"`)), 'the oldest of 252 waiting is listed too');
  const acc = await adminApprovalsDecide(as('one', { step: 'accept', keys }));
  assert.deepStrictEqual(acc.results.map((r) => r.ok), [true, true]);
  for (const key of keys) await adminApprovalOpen(as('two', { key }));
  const conf = await adminApprovalsDecide(as('two', { step: 'confirm', keys }));
  assert.deepStrictEqual(conf.results.map((r) => [r.ok, r.status]), [[true, 'confirmed'], [true, 'confirmed']], JSON.stringify(conf.results));
  assert.strictEqual(docs[`${S}/payments/P-0003`].method, 'Cash deposit');
  // A confirm never loses the counts by kind; the method change adds nothing to the R2,000 a day (the move counts its R150, as before).
  assert.deepStrictEqual([counts().made, counts().madeBy, counts().confirmed], [8, { setMethod: 251 }, 150]);
});
