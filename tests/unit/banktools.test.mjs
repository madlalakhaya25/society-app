// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.85.0, "Bank-line tools" (banktools.js, adminbanktools.js): three kinds of Claude's proposals that change records, never money:
// removeCopy, tieHandMoney and setMethod. Claude proposes, a full admin accepts (A), a different full admin opens the bank line (and the
// slip) and confirms (B); each kind is off until a super admin switches it on; each can be put back. Also: the 2.84.2 flags count a
// bank line once (an old deposit and its statement line record are one line). Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as B from '../../supabase/functions/api/lib/banktools.js';
import * as F from '../../supabase/functions/api/lib/claudeflags.js';
import { bankGap } from '../../supabase/functions/api/lib/bankgap.js';
import { lineBusy } from '../../supabase/functions/api/lib/bankfix.js';
import { topUpPlan } from '../../supabase/functions/api/lib/topup.js';
import { adminProposalAdd, adminProposals, adminProposalOpen, adminProposalDecide, adminProposalPutBack, adminProposalSwitch } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL, robotWhat } from '../../supabase/functions/api/lib/robot.js';
import { weekNumbers, weekText } from '../../supabase/functions/api/lib/week.js';
import { hiddenFromMember } from '../../supabase/functions/api/lib/reads.js';
import { depositKeys } from '../../supabase/functions/api/lib/banklines.js';
import { adminDepositAssign, adminDeposits, lineHeld } from '../../supabase/functions/api/lib/adminpay.js';
import { adminUntieHand } from '../../supabase/functions/api/lib/adminbanktools.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import { PROOF } from './evidence.mjs';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => rules.saDay(NOW - d * DAY); // the South African day, as the app counts it
const K1 = 'L00000000000000a1', K2 = 'L00000000000000b2', K3 = 'L00000000000000c3', K4 = 'L00000000000000d4', K5 = 'L00000000000000e5';
const HAND_AT = ago(20), ENTRY = `crd-BP-0002-${HAND_AT.getTime()}`;
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const prop = (no) => docs[`${S}/proposals/${no}`];
const of = (c) => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/${c}/`)).map(([, v]) => v);
const applied = (amount) => ({ paid: [], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: amount, ahead: 0, extra: 0 } });

/**
 * BP-0001: P-0001 confirmed R75 (EFT), its bank line K1 (R75); P-0002, R75 waiting, recorded again from the same line K1 by "rec" (a
 * copy). P-0003 confirmed R100 "Cash to an admin", its bank line K4 a cash deposit of R105. BP-0002: R150 added by hand 20 days ago
 * by Admin rec, and the free bank line K3 (R150, 19 days ago) that names BP-0002. Every kind switched on (they start off).
 */
function world() {
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/private/proposals`]: { on: true, kinds: { removeCopy: { on: true }, tieHandMoney: { on: true }, setMethod: { on: true } } },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, person: 'Invented One', openedAt: ago(40), due: ago(15) },
    [`${S}/calls/L-0002`]: { id: 'L-0002', open: true, amount: 75, person: 'Invented Two', openedAt: ago(1), due: new Date(NOW + 4 * DAY) },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: { 'L-0001': 'paid' }, credit: 0, creditLog: [], family: [] },
    [`${S}/members/BP-0002`]: { bp: 'BP-0002', name: 'Also', surname: 'Invented', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: { 'L-0001': 'paid' }, credit: 75,
      creditLog: [{ amount: 150, reason: 'Paid ahead (bank deposit)', by: 'Admin rec', at: HAND_AT }, { amount: -75, reason: 'Paid L-0001 from credit', ref: 'L-0001', by: 'The app', at: ago(15) }], family: [] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Up' }, { bp: 'BP-0002', n: 'Also', s: 'Invented' }] },
    [`${S}/ledger/${ENTRY}`]: { id: ENTRY, dir: 'in', kind: 'credit', amount: 150, day: day(20), bp: 'BP-0002', ref: 'BP-0002' },
    [`${S}/payments/P-0001`]: { no: 'P-0001', bp: 'BP-0001', amount: 75, status: 'confirmed', method: 'EFT', paidOn: day(10), items: ['L-0001'], recordedBy: 'one@test.local', decidedBy: 'Admin two',
      applied: { ...applied(75), paid: ['L-0001'] }, receivedAt: ago(10), decidedAt: ago(9), source: 'statement' },
    [`${S}/payments/P-0002`]: { no: 'P-0002', bp: 'BP-0001', amount: 75, status: 'to-check', method: 'Bank deposit', paidOn: day(10), items: [], recordedBy: 'rec@test.local', receivedAt: ago(2), source: 'statement' },
    [`${S}/payments/P-0003`]: { no: 'P-0003', bp: 'BP-0001', amount: 100, status: 'confirmed', method: 'Cash to an admin', source: 'cash', paidOn: day(8), items: [], recordedBy: 'rec@test.local',
      applied: applied(100), receivedAt: ago(8), decidedAt: ago(7) },
    [`${S}/statementLines/${K1}`]: { key: K1, d: day(10), desc: 'BP0001 PAYMENT RECEIVED', amount: 75, payNos: ['P-0001'], bp: 'BP-0001', how: 'admin' },
    [`${S}/deposits/dep-0002`]: { id: 'dep-0002', date: day(10), amount: 75, status: 'assigned', bp: 'BP-0001', payNo: 'P-0002', lineKey: K1 },
    [`${S}/bankLines/${K1}`]: { key: K1, d: day(10), desc: 'BP0001 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 75 },
    [`${S}/bankLines/${K3}`]: { key: K3, d: day(19), desc: 'BP0002 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 225 },
    [`${S}/statementLines/${K4}`]: { key: K4, d: day(8), desc: 'CASH DEPOSIT BP0001', amount: 105, payNos: ['P-0003'], bp: 'BP-0001', how: 'admin' },
    [`${S}/bankLines/${K4}`]: { key: K4, d: day(8), desc: 'CASH DEPOSIT BP0001', in: 105, out: 0, fee: 0, bal: 330 },
    [`${S}/private/counters`]: { nextPay: 10 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(1) }] },
  };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
}
const WHY = 'same line 75 recorded twice';
const proposeCopy = (extra = {}) => adminProposalAdd(robot({ kind: 'removeCopy', evidence: PROOF, payNo: 'P-0002', lineKey: K1, copyOf: 'P-0001', reason: WHY, ...extra }));
const proposeTie = (extra = {}) => adminProposalAdd(robot({ kind: 'tieHandMoney', evidence: PROOF, bp: 'BP-0002', entry: ENTRY, lineKey: K3, reason: 'bank line 150 matches money added by hand', ...extra }));
const proposeMethod = (extra = {}) => adminProposalAdd(robot({ kind: 'setMethod', evidence: PROOF, payNo: 'P-0003', lineKey: K4, method: 'Cash deposit', reason: 'bank line shows cash deposit', ...extra }));
/** A accepts, B opens what the card asks, B confirms. */
async function twoAdmins(no, a = 'one', b = 'two') {
  await adminProposalDecide(as(a, { step: 'accept', no }));
  await adminProposalOpen(as(b, { no, what: 'line' }));
  return adminProposalDecide(as(b, { step: 'confirm', no }));
}

/* ---------------- the rules (pure) ---------------- */

test('the three kinds are registered: records, two admins, off until switched on, put back possible', () => {
  for (const k of ['removeCopy', 'tieHandMoney', 'setMethod']) {
    const d = P.kindOf(k);
    assert.deepStrictEqual([d.changes, d.approvers, d.defaultOff, d.putBack], ['records', 2, true, true], k);
  }
  // "credit" is a word Claude may never propose: the tie kind is named for money, and the list is never opened.
  assert.ok(P.neverKind('tieHandCredit'));
  assert.throws(() => P.registerKind('tieHandCredit', { changes: 'records', approvers: 2 }));
  assert.throws(() => P.registerKind('fixNotes', { changes: 'records', approvers: 1 }), /needs two admins/);
  // Off until a super admin switches that kind on, even with Claude's proposals on; the 2.84 kinds stay on as before.
  assert.strictEqual(P.switchedOn({ on: true }, 'removeCopy'), false);
  assert.strictEqual(P.switchedOn({ on: true, kinds: { removeCopy: { on: true } } }, 'removeCopy'), true);
  assert.strictEqual(P.switchedOn({ on: false, kinds: { removeCopy: { on: true } } }, 'removeCopy'), false);
  assert.strictEqual(P.switchedOn({ on: true }, 'setAmount'), true);
});

test('what Claude sends is cleaned: numbers and plain words only', () => {
  assert.deepStrictEqual(B.cleanRemoveCopy({ payNo: 'P-0002', lineKey: K1, copyOf: 'P-0001', reason: WHY }), { payNo: 'P-0002', lineKey: K1, copyOf: 'P-0001', reason: WHY });
  assert.match(B.cleanRemoveCopy({ payNo: 'P-0002', lineKey: K1, copyOf: 'P-0002', reason: WHY }).error, /copyOf/);
  assert.match(B.cleanRemoveCopy({ payNo: 'P-0002', lineKey: 'nope', copyOf: 'P-0001', reason: WHY }).error, /lineKey/);
  assert.match(B.cleanRemoveCopy({ payNo: 'P-0002', lineKey: K1, copyOf: 'P-0001', reason: 'Thandi paid twice' }).error, /never a name|numbers/i);
  assert.match(B.cleanTieHand({ bp: 'BP-0003', entry: ENTRY, lineKey: K3, reason: 'same amount' }).error, /not BP-0003/);
  assert.strictEqual(B.cleanTieHand({ bp: 'bp-0002', entry: ENTRY, lineKey: K3, reason: 'same amount' }).bp, 'BP-0002');
  assert.match(B.cleanSetMethod({ payNo: 'P-0003', lineKey: K4, method: 'Card', reason: 'bank line' }).error, /EFT/);
  assert.deepStrictEqual([B.lineSays('BP0001 PAYMENT RECEIVED'), B.lineSays('CASH DEPOSIT BP0001'), B.lineSays('ATM DEP 12'), B.lineSays('PAYMENT RECEIVED CASH'), B.lineSays('TRANSFER')], ['EFT', 'Cash deposit', 'Cash deposit', '', '']);
  assert.strictEqual(robotWhat('adminProposalAdd', { kind: 'tieHandMoney', bp: 'BP-0002', entry: ENTRY, lineKey: K3, reason: 'never kept' }), `tieHandMoney BP-0002 ${K3.slice(0, 7)}`);
  assert.strictEqual(robotWhat('adminProposalAdd', { kind: 'setMethod', payNo: 'P-0003', lineKey: K4, method: 'EFT' }), `setMethod P-0003 ${K4.slice(0, 7)} EFT`);
});

const copyFacts = (more = {}) => {
  const p = { no: 'P-0002', bp: 'BP-0001', amount: 75, status: 'to-check', method: 'Bank deposit', paidOn: day(10), source: 'statement' };
  return { p, member: { bp: 'BP-0001', status: 'active', calls: { 'L-0001': 'paid' }, creditLog: [] }, ties: [{ key: K1, nos: ['P-0001', 'P-0002'] }], loose: [],
    line: { key: K1, d: day(10), desc: 'BP0001 PAYMENT RECEIVED', in: 75, out: 0 }, owners: { 'P-0001': { bp: 'BP-0001', status: 'confirmed', amount: 75 }, 'P-0002': { bp: 'BP-0001', status: 'to-check', amount: 75 } },
    waiting: [p], openCalls: [], society: { levy: 75 }, now: NOW, statementTo: day(1), people: [{ bp: 'BP-0001', n: 'Made', s: 'Up' }, { bp: 'BP-0002', n: 'Also', s: 'Invented' }], ...more };
};
const copyProp = (copyOf = 'P-0001') => ({ no: 'Q-0001', kind: 'removeCopy', target: { payNo: 'P-0002', bp: 'BP-0001' }, change: { lineKey: K1, copyOf } });

test('removeCopy: only a waiting copy of money already counted, proven by its one bank line', () => {
  assert.strictEqual(B.copyPlan(copyProp(), copyFacts()).state, 'ok');
  const why = (f, pr = copyProp()) => { const r = B.copyPlan(pr, f); return `${r.state}: ${r.why || ''}`; };
  assert.match(why(copyFacts({ p: { ...copyFacts().p, status: 'confirmed' } })), /^stale: .*confirmed now/);
  assert.match(why(copyFacts({ p: { ...copyFacts().p, reopened: true } })), /^hand: .*decided before/);
  assert.match(why(copyFacts({ p: { ...copyFacts().p, topUpOf: 'P-0001' } })), /top-up/);
  assert.match(why(copyFacts({ ties: [], loose: [] })), /no bank line: a copy is removed only when a bank line proves it/);
  assert.match(why(copyFacts({ loose: [{ kind: 'deposit', id: 'x', nos: ['P-0002'] }] })), /not a line of a saved bank statement/);
  assert.match(why(copyFacts({ batch: 'CB-0001' })), /cash batch/);
  assert.match(why(copyFacts({ owners: { ...copyFacts().owners, 'P-0001': { bp: 'BP-0009', status: 'confirmed', amount: 75 } } })), /another member/);
  assert.match(why(copyFacts({ owners: { ...copyFacts().owners, 'P-0001': { bp: 'BP-0001', status: 'to-check', amount: 75 } } })), /decided first/);
  assert.match(why(copyFacts({ owners: { ...copyFacts().owners, 'P-0001': { bp: 'BP-0001', status: 'confirmed', amount: 50 } } })), /not all of it is counted/);
  assert.match(why(copyFacts({ p: { ...copyFacts().p, amount: 40 } })), /not a whole copy/);
  assert.match(why(copyFacts({ boss: 'BP-0001' })), /admin Claude works for/);
  assert.match(why(copyFacts({ line: { ...copyFacts().line, handTie: { entry: ENTRY } } })), /tied to money added by hand/);
  // Two lines of the same money near each other may be two real payments: a person decides.
  assert.match(why(copyFacts({ nearLines: [{ key: K2, d: day(9), in: 75, free: true }] })), /could be P-0002's own money/);
  assert.strictEqual(B.copyPlan(copyProp(), copyFacts({ nearLines: [{ key: K2, d: day(9), in: 75, free: false }, { key: K5, d: day(2), in: 75, free: true }] })).state, 'ok');
  // Never a hold for days already past: a payment that reached the app in time keeps the member off hold while it waits.
  const late = { id: 'L-0003', open: true, amount: 75, openedAt: ago(12), due: ago(2) };
  const p = { ...copyFacts().p, items: ['L-0003'], receivedAt: ago(5) };
  assert.match(why(copyFacts({ p, waiting: [p], openCalls: [late] })), /on hold for days already past/);
});

test('removeCopy of money added by hand: the same money on the bank line\'s day, the line holding nothing else', () => {
  const credit = { amount: 75, reason: 'Paid ahead', by: 'Admin rec', at: new Date(`${day(10)}T08:00:00Z`) }, entry = B.entryOf('BP-0001', credit);
  const f = copyFacts({ ties: [{ key: K1, nos: ['P-0002'] }], credits: [{ ...credit, entry }] });
  assert.strictEqual(B.copyPlan(copyProp(entry), f).state, 'ok');
  assert.match(B.copyPlan(copyProp(entry), { ...f, credits: [{ ...credit, at: ago(4), entry }] }).why, /not the same day/);
  assert.match(B.copyPlan(copyProp(entry), { ...f, handTies: { [entry]: { key: K3 } } }).why, /already used for bank line/);
  assert.match(B.copyPlan(copyProp(entry), { ...f, proved: new Set([entry]) }).why, /another bank line already holds/);
  assert.match(B.copyPlan(copyProp(entry), { ...f, credits: [{ ...credit, by: 'The app', entry }] }).why, /not added by hand/);
  assert.match(B.copyPlan(copyProp(entry), { ...f, ties: [{ key: K1, nos: ['P-0002', 'P-0007'] }] }).why, /tied to P-0007 too/);
});

const tieFacts = (more = {}) => ({ member: { bp: 'BP-0002' }, credit: { amount: 150, reason: 'Paid ahead', by: 'Admin rec', at: HAND_AT, entry: ENTRY }, ledgerEntry: { amount: 150 },
  line: { key: K3, d: day(19), desc: 'BP0002 PAYMENT RECEIVED', in: 150, out: 0 }, lineTie: null, lineDeps: [], handTies: {}, proved: new Set(),
  people: [{ bp: 'BP-0002', n: 'Also', s: 'Invented' }, { bp: 'BP-0001', n: 'Made', s: 'Up' }], loosePays: [], ...more });
const tieProp = { no: 'Q-0002', kind: 'tieHandMoney', target: { bp: 'BP-0002' }, change: { lineKey: K3, entry: ENTRY } };

test('tieHandMoney: the same amount, 7 days, a free line naming that member alone, nothing else tied', () => {
  assert.deepStrictEqual(B.handTiePlan(tieProp, tieFacts()), { state: 'ok', diff: 0, amount: 150, day: day(20) });
  const why = (f) => B.handTiePlan(tieProp, f).why;
  assert.match(why(tieFacts({ line: { ...tieFacts().line, in: 140 } })), /not the same amount/);
  assert.match(why(tieFacts({ line: { ...tieFacts().line, d: day(5) } })), /from 7 days before to 1 day after it/);
  assert.match(why(tieFacts({ line: { ...tieFacts().line, desc: 'BP0002 BP0001 PAYMENT' } })), /does not point at BP-0002 alone/);
  assert.match(why(tieFacts({ line: { ...tieFacts().line, desc: 'PAYMENT RECEIVED' } })), /does not point at BP-0002 alone/);
  assert.strictEqual(B.handTiePlan(tieProp, tieFacts({ line: { ...tieFacts().line, desc: 'ALSO INVENTED PAYMENT RECEIVED' } })).state, 'ok', 'a name that fits only them');
  assert.match(why(tieFacts({ lineTie: { payNos: ['P-0009'] } })), /already tied to P-0009/);
  assert.match(why(tieFacts({ lineDeps: [{ status: 'assigned' }] })), /recorded as a deposit/);
  assert.match(why(tieFacts({ line: { ...tieFacts().line, park: { note: 'x' } } })), /parked/);
  assert.match(why(tieFacts({ handTies: { [ENTRY]: { key: K1 } } })), /tied to bank line/);
  assert.match(why(tieFacts({ proved: new Set([ENTRY]) })), /another bank line already holds/);
  assert.match(why(tieFacts({ loosePays: [{ no: 'P-0011', amount: 150, paidOn: day(18) }] })), /P-0011 .* may be this line's money/);
  assert.match(why(tieFacts({ ledgerEntry: null })), /ledger entry/);
  assert.match(why(tieFacts({ credit: { ...tieFacts().credit, reason: 'L-0002 owed again: it was paid from P-0004' } })), /not added by hand for money paid in/);
  assert.match(why(tieFacts({ boss: 'BP-0002' })), /admin Claude works for/);
  assert.strictEqual(B.handTiePlan(tieProp, tieFacts({ line: { ...tieFacts().line, handTie: { entry: ENTRY } } })).state, 'stale');
});

const methodFacts = (more = {}) => ({ p: { no: 'P-0003', bp: 'BP-0001', amount: 100, status: 'confirmed', method: 'Cash to an admin' }, payments: [], ties: [{ key: K4, nos: ['P-0003'] }], loose: [],
  line: { key: K4, d: day(8), desc: 'CASH DEPOSIT BP0001', in: 105 }, owners: {}, ...more });
const methodProp = (method = 'Cash deposit') => ({ no: 'Q-0003', kind: 'setMethod', target: { payNo: 'P-0003', bp: 'BP-0001' }, change: { lineKey: K4, method } });

test('setMethod: only "Cash to an admin", one bank line tied to it alone, set to what the line shows', () => {
  assert.deepStrictEqual(B.methodPlan(methodProp(), methodFacts()), { state: 'ok', diff: 0, amount: 100, was: 'Cash to an admin' });
  const why = (f, pr = methodProp()) => B.methodPlan(pr, f).why;
  assert.match(why(methodFacts(), methodProp('EFT')), /shows a cash deposit, not EFT/);
  assert.match(why(methodFacts({ p: { ...methodFacts().p, method: 'EFT' } })), /not "Cash to an admin"/);
  assert.match(why(methodFacts({ batch: 'CB-0002' })), /cash batch/);
  assert.match(why(methodFacts({ ties: [{ key: K4, nos: ['P-0003', 'P-0004'] }] })), /tied to P-0004 too/);
  // Its own top-up on the same line is no other money: the amount now counts it.
  const top = { no: 'P-0012', bp: 'BP-0001', amount: 20, status: 'confirmed', topUpOf: 'P-0003' };
  assert.strictEqual(B.methodPlan(methodProp(), methodFacts({ ties: [{ key: K4, nos: ['P-0003', 'P-0012'] }], owners: { 'P-0012': { topUpOf: 'P-0003' } }, payments: [top], line: { ...methodFacts().line, in: 120 } })).state, 'ok');
  assert.match(why(methodFacts({ line: { ...methodFacts().line, in: 120 } })), /fix the amount first/);
  assert.match(why(methodFacts({ line: { ...methodFacts().line, desc: 'TRANSFER 0001' } })), /does not say how the money came/);
  assert.match(why(methodFacts({ ties: [] })), /no bank line/);
  assert.strictEqual(B.methodPlan(methodProp('EFT'), methodFacts({ line: { key: K4, d: day(8), desc: 'BP0001 PAYMENT RECEIVED', in: 100 } })).state, 'ok');
  assert.match(why(methodFacts({ line: { key: K4, d: day(8), desc: 'BP0001 PAYMENT RECEIVED', in: 105 } }), methodProp('EFT')), /fix the amount first/, 'an EFT has no cash fee');
});

test('the candidates (read only): copies, hand money with one line, cash payments with a telling line', () => {
  const owners = { 'P-0001': { bp: 'BP-0001', status: 'confirmed', amount: 75 } };
  const tiesOf = (no) => ({ 'P-0002': { ties: [{ key: K1, nos: ['P-0001', 'P-0002'] }], loose: [] }, 'P-0003': { ties: [{ key: K4, nos: ['P-0003'] }], loose: [] } }[no] || { ties: [], loose: [] });
  const lineOf = (k) => ({ [K1]: { key: K1, d: day(10), desc: 'X', in: 75 }, [K4]: { key: K4, d: day(8), desc: 'CASH DEPOSIT', in: 105 } }[k] || null);
  assert.deepStrictEqual(B.copyHints({ waiting: [{ no: 'P-0002', bp: 'BP-0001', amount: 75, status: 'to-check' }], tiesOf, owners, lineOf }),
    [{ kind: 'removeCopy', payNo: 'P-0002', bp: 'BP-0001', lineKey: K1, copyOf: 'P-0001', amount: 75, d: day(10) }]);
  assert.deepStrictEqual(B.methodHints({ payments: [{ no: 'P-0003', bp: 'BP-0001', amount: 100, status: 'confirmed', method: 'Cash to an admin' }], tiesOf, lineOf }),
    [{ kind: 'setMethod', payNo: 'P-0003', bp: 'BP-0001', lineKey: K4, method: 'Cash deposit', amount: 100, d: day(8) }]);
  assert.deepStrictEqual(B.methodHints({ payments: [{ no: 'P-0003', bp: 'BP-0001', amount: 100, status: 'confirmed', method: 'Cash to an admin' }], tiesOf, lineOf, inBatch: new Set(['P-0003']) }), []);
  const people = [{ bp: 'BP-0002', n: 'Also', s: 'Invented' }];
  const line = { key: K3, d: day(19), desc: 'BP0002 PAYMENT RECEIVED', in: 150 };
  const r = B.handHints({ entries: [{ id: ENTRY, bp: 'BP-0002', amount: 150, day: day(20) }], lines: [line], people });
  assert.deepStrictEqual(r.hints, [{ kind: 'tieHandMoney', bp: 'BP-0002', entry: ENTRY, lineKey: K3, amount: 150, day: day(20), d: day(19) }]);
  const two = B.handHints({ entries: [{ id: ENTRY, bp: 'BP-0002', amount: 150, day: day(20) }], lines: [line, { ...line, key: K5, d: day(21) }], people });
  assert.deepStrictEqual([two.hints.length, two.several[0].lines], [0, [K3, K5]], 'two lines fit: a person decides');
});

test('a hand-tied bank line is used: Bank vs app counts it with that money; tying, splitting and top-ups refuse it', () => {
  const line = { key: K3, d: day(19), desc: 'BP0002 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 225, handTie: { entry: ENTRY, bp: 'BP-0002', day: day(20), amount: 150 } };
  const entries = [{ id: ENTRY, dir: 'in', kind: 'credit', amount: 150, day: day(20), bp: 'BP-0002', ref: 'BP-0002' }];
  const statement = { id: 's', from: day(25), to: day(1), opening: 75, closing: 225 };
  const g = bankGap({ statement, lines: [line], entries });
  assert.strictEqual(g.apart, 0);
  assert.deepStrictEqual(g.groups.filter((x) => x.fix).map((x) => x.id), [], 'neither "added by hand, not in the bank" nor "not recorded"');
  // Without the tie, both show.
  const before = bankGap({ statement, lines: [{ ...line, handTie: null }], entries });
  assert.ok(before.groups.filter((x) => x.fix).length >= 1);
  // The line in another statement: the hand money here is only timing.
  const other = bankGap({ statement: { id: 't', from: day(30), to: day(20), opening: 75, closing: 225 }, lines: [], entries, handLines: [line] });
  assert.ok(other.groups.some((x) => x.id === 'timing' && x.rows.some((r) => r.ids.includes(ENTRY))));
  assert.match(lineBusy({ line }), /tied to money paid ahead/);
  assert.match(topUpPlan({ p: { no: 'P-0001', bp: 'BP-0002', amount: 75, status: 'confirmed' }, total: 150, chosen: { key: K3, d: day(19), in: 150, hand: true } }).stop, /added by hand/);
  assert.match(F.paidRule({ target: { bp: 'BP-0002', lineKey: K3 } }, { m: { bp: 'BP-0002', status: 'active', onHold: { since: ago(3) } }, owing: ['L-0002'], line, tie: '', people: [] }).stop, /tied to money paid ahead/);
});

test('flags count each bank line once: an old deposit and the statement line record of one line are one line (P-0904 and P-0916)', () => {
  const line = { key: K1, d: day(10), in: 150 };
  const bank = { lines: [line], depKey: new Map([['line0123456789abcdef01234567', K1]]) };
  const stLines = [{ key: K1, d: day(10), amount: 150, payNos: ['P-0904'] }];
  const deposits = [{ id: 'line0123456789abcdef01234567', status: 'assigned', payNo: 'P-0916', date: day(10), amount: 150 }];
  const lines = F.linesOf({ stLines, deposits, bank, nos: ['P-0904', 'P-0916'] });
  assert.deepStrictEqual(lines, [{ key: K1, d: day(10), amount: 150 }]);
  const check = { decision: 'both-real', bp: 'BP-0001' };
  assert.match(F.doublesRule({ target: { pair: 'P-0904+P-0916' } }, { check, lines, pays: [{ no: 'P-0904', bp: 'BP-0001' }] }).reason, /one line for them/);
  // A deposit whose line cannot be found is a line of its own (it may be other money).
  assert.strictEqual(F.linesOf({ stLines, deposits: [{ ...deposits[0], id: 'dep-x' }], bank, nos: ['P-0904', 'P-0916'] }).length, 2);
  assert.strictEqual(F.linesOf({ stLines, deposits: [{ ...deposits[0], status: 'open' }], bank, nos: ['P-0904', 'P-0916'] }).length, 1);
});

/* ---------------- the whole way, in the app's own code (an in-memory store) ---------------- */

test('removeCopy: switched off by default; Claude proposes, A accepts, B opens and confirms; the copy is withdrawn quietly; put back', async () => {
  world();
  docs[`${S}/private/proposals`] = { on: true };
  assert.match(await err(proposeCopy()), /switched off|off/i);
  world();
  const r = await proposeCopy();
  assert.match(r.words, /P-0002 BP-0001: R75 waiting, a copy of P-0001/);
  const q = prop(r.no);
  assert.deepStrictEqual([q.kind, q.change.diff, q.change.amount, q.payNo, q.recorders], ['removeCopy', 0, 75, 'P-0002', ['rec@test.local']]);
  assert.match(await err(proposeCopy()), /P-0002 already has a proposal waiting/);
  // Never a person proposing; the robot never accepts or confirms.
  assert.match(await err(adminProposalAdd(as('one', { kind: 'removeCopy', evidence: PROOF, payNo: 'P-0002', lineKey: K1, copyOf: 'P-0001', reason: WHY }))), /Only Claude/);
  assert.match(await err(adminProposalDecide(robot({ step: 'accept', no: r.no }))), /robot|cannot/i);
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  // B: never A, never the admin Claude works for, never who recorded the copy; and only after opening the bank line.
  assert.match(await err(adminProposalDecide(as('one', { step: 'confirm', no: r.no }))), /You accepted/);
  assert.match(await err(adminProposalDecide(as('boss', { step: 'confirm', no: r.no }))), /Claude works for you/);
  await adminProposalOpen(as('rec', { no: r.no, what: 'line' }));
  assert.match(await err(adminProposalDecide(as('rec', { step: 'confirm', no: r.no }))), /You recorded or added/);
  assert.match(await err(adminProposalDecide(as('two', { step: 'confirm', no: r.no }))), /Open the bank line/);
  await adminProposalOpen(as('two', { no: r.no, what: 'line' }));
  const done = await adminProposalDecide(as('two', { step: 'confirm', no: r.no }));
  assert.strictEqual(done.results[0].status, 'confirmed');
  const p = pay('P-0002');
  assert.deepStrictEqual([p.status, p.withdrawn.prop, p.withdrawn.approvedBy], ['withdrawn', r.no, 'Admin two']);
  assert.strictEqual(hiddenFromMember({ role: 'member' }, `${S}/payments/P-0002`, p), true, 'the member never sees it');
  // Its deposit (added by hand) is set aside, never open to be linked again: the line's money is P-0001's.
  assert.deepStrictEqual([docs[`${S}/deposits/dep-0002`].status, docs[`${S}/deposits/dep-0002`].payNo], ['set aside', '']);
  assert.deepStrictEqual(docs[`${S}/statementLines/${K1}`].payNos, ['P-0001'], 'the line still backs the payment it copied');
  assert.deepStrictEqual(pay('P-0001').status, 'confirmed');
  assert.strictEqual(docs[`${S}/members/BP-0001`].credit, 0, 'no money moved');
  assert.strictEqual(docs[`${S}/private/proposalDays`].confirmed, 75, 'the money it is about counts in the R2,000 a day');
  const w = weekNumbers({ payments: of('payments'), proposals: of('proposals'), now: Date.now() });
  assert.deepStrictEqual([w.bankTools.copies, w.withdrawn.length], [1, 0]);
  assert.match(weekText(w), /Bank-line tools: 1 copy removed/);
  // Put back: a person asks (A), a different admin confirms (B): it waits for a check again, with its bank record.
  const list = await adminProposals(as('one', {}));
  assert.strictEqual(list.list.find((x) => x.no === r.no).mayPutBack, 'yes');
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'it was real money' }));
  assert.deepStrictEqual([prop(pb.no).ofKind, prop(pb.no).kind], ['removeCopy', 'putBack']);
  await adminProposalOpen(as('two', { no: pb.no, what: 'line' }));
  await adminProposalDecide(as('two', { step: 'confirm', no: pb.no }));
  assert.deepStrictEqual([pay('P-0002').status, pay('P-0002').withdrawn], ['to-check', null]);
  assert.deepStrictEqual([docs[`${S}/deposits/dep-0002`].payNo, prop(r.no).putBack], ['P-0002', pb.no]);
});

test('tieHandMoney: two admins tie the line to the money added by hand; it is then used; the recorder by name never confirms; put back', async () => {
  world();
  const r = await proposeTie();
  assert.match(r.words, /BP-0002: R150 added by hand on .* tied to bank line/);
  assert.match(await err(proposeTie()), /already has a proposal waiting/);
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  // Admin rec added the money by hand (only a name was kept): never B.
  await adminProposalOpen(as('rec', { no: r.no, what: 'line' }));
  assert.match(await err(adminProposalDecide(as('rec', { step: 'confirm', no: r.no }))), /You recorded or added/);
  await adminProposalOpen(as('two', { no: r.no, what: 'line' }));
  assert.match(await err(adminProposalOpen(as('two', { no: r.no, what: 'slip' }))), /no slip/);
  await adminProposalDecide(as('two', { step: 'confirm', no: r.no }));
  const l = docs[`${S}/bankLines/${K3}`];
  assert.deepStrictEqual([l.handTie.entry, l.handTie.bp, l.handTie.prop, docs[`${S}/private/handTies`].ties[ENTRY].key], [ENTRY, 'BP-0002', r.no, K3]);
  assert.strictEqual(docs[`${S}/members/BP-0002`].credit, 75, 'no money moved');
  // The line is used now: never proposed again, never chosen as a free line.
  assert.match(await err(proposeTie()), /Not proposed/);
  const c = await adminProposals(robot({ op: 'candidates', what: 'ties' }));
  assert.deepStrictEqual(c.list, []);
  // Put back: the tie comes off.
  const pb = await adminProposalPutBack(as('two', { no: r.no, reason: 'other money' }));
  await adminProposalOpen(as('one', { no: pb.no, what: 'line' }));
  await adminProposalDecide(as('one', { step: 'confirm', no: pb.no }));
  assert.strictEqual(docs[`${S}/bankLines/${K3}`].handTie, null);
  assert.deepStrictEqual(docs[`${S}/private/handTies`].ties, {});
  assert.strictEqual((await adminProposals(robot({ op: 'candidates', what: 'ties' }))).list.length, 1, 'a candidate again');
});

test('setMethod: two admins; method set with who, when and what it was; put back; the caps hold', async () => {
  world();
  const c = await adminProposals(robot({ op: 'candidates', what: 'methods' }));
  assert.deepStrictEqual(c.list.map((x) => [x.payNo, x.method]), [['P-0003', 'Cash deposit']]);
  assert.match(await err(proposeMethod({ method: 'EFT' })), /Not proposed: .*not EFT/);
  const r = await proposeMethod();
  assert.match(r.words, /P-0003 BP-0001: Cash to an admin to Cash deposit/);
  // rec recorded the payment: never B.
  await adminProposalDecide(as('one', { step: 'accept', no: r.no }));
  await adminProposalOpen(as('rec', { no: r.no, what: 'line' }));
  assert.match(await err(adminProposalDecide(as('rec', { step: 'confirm', no: r.no }))), /You recorded or added/);
  await adminProposalOpen(as('two', { no: r.no, what: 'line' }));
  await adminProposalDecide(as('two', { step: 'confirm', no: r.no }));
  const p = pay('P-0003');
  assert.deepStrictEqual([p.method, p.amount, p.source, p.methodChecked.was, p.methodChecked.prop], ['Cash deposit', 100, 'cash', 'Cash to an admin', r.no]);
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'wrong line' }));
  await adminProposalOpen(as('two', { no: pb.no, what: 'line' }));
  await adminProposalDecide(as('two', { step: 'confirm', no: pb.no }));
  assert.strictEqual(pay('P-0003').method, 'Cash to an admin');
  // 2.85.5 (the owner, 25 Dec 2026): a method change moves no money, so neither the R500 a proposal nor the R2,000 a day holds it:
  // a R600 payment is proposed and confirmed on a day with R2,000 already confirmed, and the day's count does not grow.
  world();
  pay('P-0003').amount = 600; pay('P-0003').applied = applied(600); docs[`${S}/bankLines/${K4}`].in = 600; docs[`${S}/statementLines/${K4}`].amount = 600;
  const big = await proposeMethod();
  docs[`${S}/private/proposalDays`] = { day: new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10), made: 1, confirmed: 2000 };
  await adminProposalDecide(as('one', { step: 'accept', no: big.no }));
  await adminProposalOpen(as('two', { no: big.no, what: 'line' }));
  assert.strictEqual((await adminProposalDecide(as('two', { step: 'confirm', no: big.no }))).results[0].status, 'confirmed');
  assert.deepStrictEqual([pay('P-0003').method, docs[`${S}/private/proposalDays`].confirmed], ['Cash deposit', 2000], 'not counted in the R2,000 a day');
  assert.deepStrictEqual([P.kindOf('setMethod').capAmount({ amount: 600 }), P.kindOf('setMethod').dayAmount({ change: { amount: 600 } }), P.kindOf('setMethod').noDayCap], [0, 0, true]);
  // The kinds that move or hide money still count the money they are about.
  for (const k of ['removeCopy', 'tieHandMoney']) {
    assert.deepStrictEqual([P.kindOf(k).capAmount({ amount: 600 }), P.kindOf(k).dayAmount({ change: { amount: 600 } }), !!P.kindOf(k).noDayCap], [600, 600, false], k);
  }
  // A super admin switches one kind off: waiting ones are frozen.
  world();
  const q = await proposeMethod();
  await adminProposalSwitch(as('boss', { on: false, kind: 'setMethod', reason: 'checking' }));
  assert.match(await err(adminProposalDecide(as('one', { step: 'accept', no: q.no }))), /off/i);
  const kinds = (await adminProposals(as('one', {}))).kinds;
  // 2.91.7: the switch lists only the kinds Claude may still propose (declinePending, bookBankLine no longer; three kinds retired).
  assert.deepStrictEqual(kinds.filter((k) => k.defaultOff).map((k) => [k.kind, k.on]), [['removeCopy', true], ['tieHandMoney', true], ['setMethod', false], ['moveToLine', false], ['setPaidDate', false],
    ['undoCounted', false], ['pairCorrection', false]]); // 2.105.0
});

test('the candidates for copies, and one proposal at a time for each bank line and hand entry', async () => {
  world();
  const c = await adminProposals(robot({ op: 'candidates', what: 'copies' }));
  assert.deepStrictEqual(c.list.map((x) => [x.payNo, x.copyOf]), [['P-0002', 'P-0001']]);
  assert.match(await err(adminProposals(robot({ op: 'candidates', what: 'names' }))), /copies, ties or methods/);
  await proposeTie();
  // Another member's entry on the same line: the line is held by the waiting one.
  assert.match(await err(proposeTie()), /bank line L000000 already has a proposal waiting|already has a proposal waiting/);
});

/* ---------------- The security review of #331 (25 Dec 2026): each attack, refused ---------------- */

const HAND_DAY = rules.saDay(HAND_AT.getTime());
/** A copy of money added by hand: BP-0002's R150 added on HAND_DAY, and P-0005 (R150, waiting) recorded from the line of that day. */
function handWorld() {
  world();
  delete docs[`${S}/bankLines/${K3}`];
  docs[`${S}/bankLines/${K5}`] = { key: K5, d: HAND_DAY, desc: 'BP0002 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 400 };
  docs[`${S}/payments/P-0005`] = { no: 'P-0005', bp: 'BP-0002', amount: 150, status: 'to-check', method: 'Bank deposit', paidOn: HAND_DAY, items: [], recordedBy: 'rec@test.local', receivedAt: ago(3), source: 'statement' };
  docs[`${S}/deposits/dep-0005`] = { id: 'dep-0005', date: HAND_DAY, amount: 150, status: 'assigned', bp: 'BP-0002', payNo: 'P-0005', lineKey: K5 };
}
const proposeHandCopy = () => adminProposalAdd(robot({ kind: 'removeCopy', evidence: PROOF, payNo: 'P-0005', lineKey: K5, copyOf: ENTRY, reason: 'same line 150 added by hand' }));
async function confirmed(no) {
  await adminProposalDecide(as('one', { step: 'accept', no }));
  await adminProposalOpen(as('two', { no, what: 'line' }));
  return adminProposalDecide(as('two', { step: 'confirm', no }));
}
/** Change the records at the start of the save that reads path (as another admin could, between the checks and the save). */
function midSave(path, change) {
  const real = env.db.runTransaction;
  let done = false;
  env.db.runTransaction = (fn) => real((tx) => {
    const hit = (rs) => { if (!done && rs.some((r) => r.path === `${S}/${path}`)) { done = true; change(); } };
    const g = tx.get, ga = tx.getAll;
    tx.get = async (r) => { hit([r]); return g(r); };
    tx.getAll = async (...rs) => { hit(rs); return ga(...rs); };
    return fn(tx);
  });
}

test('review 1: money added by hand that an admin took off later is not whole: no copy of it removed, no line tied to it', () => {
  const credit = { amount: 75, reason: 'Paid ahead', by: 'Admin rec', at: new Date(`${day(10)}T08:00:00Z`) }, entry = B.entryOf('BP-0001', credit);
  const f = copyFacts({ ties: [{ key: K1, nos: ['P-0002'] }], credits: [{ ...credit, entry }] });
  const off = { amount: -75, reason: 'Added by mistake', by: 'Admin one', at: ago(5) };
  assert.match(B.copyPlan(copyProp(entry), { ...f, credits: [{ ...credit, entry }, off] }).why, /took R75 .* off/);
  assert.match(B.copyPlan(copyProp(entry), { ...f, changes: [{ no: 'K-0001', amount: -20, status: 'confirmed', at: ago(5) }] }).why, /took R20 of money paid ahead off on .* \(K-0001\)/);
  // Used for a contribution (the app), or taken off before it was added: not this money.
  assert.strictEqual(B.copyPlan(copyProp(entry), { ...f, credits: [{ ...credit, entry }, { amount: -75, reason: 'Used for L-0002', by: 'The app', at: ago(5) }] }).state, 'ok');
  assert.strictEqual(B.copyPlan(copyProp(entry), { ...f, credits: [{ ...credit, entry }, { ...off, at: ago(30) }] }).state, 'ok');
  assert.match(B.handTiePlan(tieProp, tieFacts({ credits: [tieFacts().credit, { ...off, at: ago(2) }] })).why, /took R75 .* off/);
  assert.match(B.handTiePlan(tieProp, tieFacts({ changes: [{ no: 'K-0002', amount: -10, at: ago(2) }] })).why, /took R10 .* off on .* \(K-0002\)/);
});

/* ---------------- 2.85.3: the taken-off rule, narrowed (the owner, 25 Dec 2026) ---------------- */

/** BP-0001's R75 added by hand 10 days ago, as copyPlan and handTiePlan read it, and takenOffBlock on it with these other lines. */
const HAND = { amount: 75, reason: 'Paid ahead', by: 'Admin rec', at: new Date(`${day(10)}T08:00:00Z`) };
const HAND_E = { ...HAND, entry: B.entryOf('BP-0001', HAND) };
const offWhy = (lines = [], changes = []) => B.takenOffBlock(HAND_E, { credits: [HAND_E, ...lines], changes });
const at = (d) => new Date(`${day(d)}T09:00:00Z`);

test('2.85.3: a Help to finish gift (or early help) after the entry does not stop a copy or a tie', () => {
  assert.strictEqual(offWhy([{ amount: -15, reason: 'Help to finish L-0007 (C-0003)', by: 'Admin one', at: at(6) }]), '');
  assert.strictEqual(offWhy([{ amount: -15, reason: 'Help to finish L-0007 (C-0003)', ref: 'P-0040', by: 'BP-0001', at: at(6) }]), '');
  assert.strictEqual(offWhy([{ amount: -30, reason: 'Kept for Help to finish (P-0041)', ref: 'P-0041', by: 'Admin one', at: at(6) }]), '');
  const f = copyFacts({ ties: [{ key: K1, nos: ['P-0002'] }], credits: [HAND_E, { amount: -15, reason: 'Help to finish L-0007 (C-0003)', by: 'Admin one', at: at(6) }] });
  assert.strictEqual(B.copyPlan(copyProp(HAND_E.entry), f).state, 'ok', JSON.stringify(B.copyPlan(copyProp(HAND_E.entry), f)));
  // Words alone never make a take-off a gift: a credit change (takeCredit) with those words still counts.
  const k = { no: 'K-0005', amount: -15, reason: 'Help to finish L-0007 (C-0003)', status: 'confirmed', at: at(6), decidedAt: at(6) };
  assert.match(offWhy([{ amount: -15, reason: k.reason, by: 'Admin two, confirmed by Admin one', at: at(6) }], [k]), /took R15 of money paid ahead off on .* \(K-0005\)/);
});

test('2.85.3: the undo of a different payment (it names that payment) does not stop it; an admin\'s reference to a payment does', () => {
  assert.strictEqual(offWhy([{ amount: -75, reason: 'Undone: P-0050 (counted twice)', ref: 'P-0050', by: 'Admin one', at: at(5) }]), '');
  assert.strictEqual(offWhy([{ amount: -5, reason: 'Corrected: P-0051 (set to R150, the bank line)', ref: 'P-0051', by: 'Admin one', at: at(5) }]), '');
  const tie = tieFacts();
  assert.strictEqual(B.handTiePlan(tieProp, tieFacts({ credits: [tie.credit, { amount: -75, reason: 'Undone: P-0050 (counted twice)', ref: 'P-0050', by: 'Admin one', at: ago(2) }] })).state, 'ok');
  // The words without the matching ref, or a take-off by credit change that only mentions a payment: counted (it could be this money).
  assert.match(offWhy([{ amount: -75, reason: 'Undone: P-0050 (counted twice)', by: 'Admin one', at: at(5) }]), /took R75 .* off/);
  const k = { no: 'K-0006', amount: -75, reason: 'added twice, see P-0050', ref: 'P-0050', status: 'confirmed', at: at(5), decidedAt: at(5) };
  assert.match(offWhy([{ amount: -75, reason: k.reason, ref: 'P-0050', by: 'Admin one', at: at(5) }], [k]), /\(K-0006\)/);
});

test('2.85.3: a take-off put back (the same amount, within 7 days or naming it) nets out; a late or different put-back does not', () => {
  const off = { amount: -75, reason: 'Added by mistake', by: 'Admin one', at: at(6) };
  // Put back the next day: by a confirmed credit change (and its line), a line that names the take-off, or a correction line.
  const k0 = { no: 'K-0010', amount: -75, reason: 'Added by mistake', status: 'confirmed', at: at(6), decidedAt: at(6) };
  const kBack = { no: 'K-0011', amount: 75, reason: 'It was right after all', status: 'confirmed', at: at(5), decidedAt: at(5) };
  assert.strictEqual(offWhy([off, { amount: 75, reason: kBack.reason, by: 'Admin two, confirmed by Admin one', at: at(5) }], [k0, kBack]), '', 'a credit change the next day');
  assert.strictEqual(offWhy([off, { amount: 75, reason: 'Put back K-0010: it was right', by: 'Admin one', at: at(5) }], [k0]), '', 'a line naming it');
  assert.strictEqual(offWhy([off, { amount: 75, reason: 'Correction: taken off by mistake', by: 'Admin one', at: at(5) }]), '', 'a correction line, not money added by hand');
  // A credit change and its credit line are one take-off; a reversal record naming it puts it back, also after 7 days.
  const k = { no: 'K-0007', amount: -75, reason: 'Added by mistake', status: 'confirmed', at: at(6), decidedAt: at(6) };
  const back = { no: 'K-0008', amount: 75, reason: 'Reverses K-0007', status: 'confirmed', at: at(-5), decidedAt: at(-5) };
  assert.strictEqual(offWhy([{ ...off }, { amount: 75, reason: 'Reverses K-0007', by: 'Admin one', at: at(-5) }], [k, back]), '');
  assert.strictEqual(offWhy([], [k, { ...back, reason: 'put back', ref: 'K-0007' }]), '', 'the change named in its ref');
  // Too late and not naming it, another amount, the app's line, or a payment's money: still stopped.
  assert.match(offWhy([off, { amount: 75, reason: 'Correction: added again', by: 'Admin one', at: at(-3) }]), /took R75 of money paid ahead off on .* not put back/);
  assert.match(offWhy([off, { amount: 50, reason: 'Put back part', by: 'Admin one', at: at(5) }]), /took R75/);
  assert.match(offWhy([off, { amount: 75, reason: 'Given back: help to finish L-0007 (C-0003)', by: 'The app', at: at(5) }]), /took R75/);
  assert.match(offWhy([off, { amount: 75, reason: 'Paid R75 in advance (P-0060)', ref: 'P-0060', by: 'Admin one', at: at(5) }]), /took R75/, 'a payment\'s money is no put-back');
  // One put-back nets one take-off (the earliest it can): the other is still named.
  assert.match(offWhy([off, { ...off, at: at(4) }, { amount: 75, reason: 'Correction: put back', by: 'Admin one', at: at(3) }]), new RegExp(`took R75 of money paid ahead off on ${day(4)}`));
});

test('2.85.3: a real take-off of the hand money is still stopped, and the reason says which take-off', () => {
  const off = { amount: -75, reason: 'Added by mistake', by: 'Admin one', at: at(6) };
  assert.strictEqual(offWhy([off]), `an admin took R75 of money paid ahead off on ${day(6)} after it was added by hand, and it was not put back: it could be this money`);
  const k = { no: 'K-0009', amount: -20, reason: 'part was wrong', status: 'confirmed', at: at(4), decidedAt: at(4) };
  assert.strictEqual(offWhy([off, { amount: -20, reason: 'part was wrong', by: 'Admin two, confirmed by Admin one', at: at(4) }], [k]),
    `admins took R95 of money paid ahead off after it was added by hand, and it was not put back (R75 on ${day(6)}, R20 on ${day(4)} (K-0009)): it could be this money`);
  // Among unrelated lines (a gift, an undo, a take-off put back), the real one is the one named.
  const why = offWhy([{ amount: -15, reason: 'Help to finish L-0007 (C-0003)', by: 'Admin one', at: at(8) }, { amount: -75, reason: 'Undone: P-0050 (x)', ref: 'P-0050', by: 'Admin one', at: at(7) },
    { amount: -40, reason: 'oops', by: 'Admin one', at: at(7) }, { amount: 40, reason: 'Correction: oops undone', by: 'Admin one', at: at(6) }, { ...off, amount: -30, at: at(3) }]);
  assert.strictEqual(why, `an admin took R30 of money paid ahead off on ${day(3)} after it was added by hand, and it was not put back: it could be this money`);
  // Both plans refuse with it.
  const f = copyFacts({ ties: [{ key: K1, nos: ['P-0002'] }], credits: [HAND_E, off] });
  assert.match(B.copyPlan(copyProp(HAND_E.entry), f).why, new RegExp(`took R75 of money paid ahead off on ${day(6)}`));
  assert.match(B.handTiePlan(tieProp, tieFacts({ credits: [tieFacts().credit, { ...off, at: ago(2) }] })).why, /it could be this money/);
  // A change not confirmed, or before the entry: not counted.
  assert.strictEqual(offWhy([], [{ ...k, status: 'to-check' }]), '');
  assert.strictEqual(offWhy([], [{ ...k, at: at(12), decidedAt: at(12) }]), '');
});

test('2.85.3 (review of #333): a separate hand entry of the same amount is new money, never a put-back of an earlier take-off', () => {
  // E1 R150 added by hand on day 0, R150 taken off on day 2 (K-0001), then a different, real hand entry E2 R150 on day 5.
  const e1 = { amount: 150, reason: 'Paid ahead', by: 'Admin rec', at: at(10) }, E1 = { ...e1, entry: B.entryOf('BP-0003', e1) };
  const take = { amount: -150, reason: 'Added by mistake', by: 'Admin two, confirmed by Admin one', at: at(8) };
  const k = { no: 'K-0001', amount: -150, reason: 'Added by mistake', status: 'confirmed', at: at(8), decidedAt: at(8) };
  const e2 = { amount: 150, reason: 'Paid ahead', by: 'Admin rec', at: at(5) }, E2 = { ...e2, entry: B.entryOf('BP-0003', e2) };
  const credits = [E1, take, E2];
  // E1 stays stopped (its take-off is named), so E1 and E2 cannot both be tied to a line and hide a real R150.
  assert.strictEqual(B.takenOffBlock(E1, { credits, changes: [k] }), `an admin took R150 of money paid ahead off on ${day(8)} (K-0001) after it was added by hand, and it was not put back: it could be this money`);
  assert.strictEqual(B.takenOffBlock(E1, { credits: [E1, { ...take, by: 'Admin one' }, E2] }).length > 0, true, 'also with no credit change record');
  // E2 itself is whole: the take-off was before it.
  assert.strictEqual(B.takenOffBlock(E2, { credits, changes: [k] }), '');
  // The same E2 with a reference to K-0001 is a put-back the admins named.
  assert.strictEqual(B.takenOffBlock(E1, { credits: [E1, take, { ...e2, ref: 'K-0001' }], changes: [k] }), '');
});

test('2.85.3: a bank line for money added by hand comes first: from 7 days before the entry to 1 day after, never later', () => {
  // The entry is day(20); the line 7 days before it, the same day, and the next day fit; 2 or 4 days after (the live case) and 8 before do not.
  for (const d of [27, 20, 19]) assert.strictEqual(B.handTiePlan(tieProp, tieFacts({ line: { ...tieFacts().line, d: day(d) } })).state, 'ok', `line ${d} days ago`);
  for (const d of [28, 18, 16]) assert.match(B.handTiePlan(tieProp, tieFacts({ line: { ...tieFacts().line, d: day(d) } })).why, /from 7 days before to 1 day after it \(the money comes first\)/);
  assert.deepStrictEqual([B.tieWindow('2026-11-24', '2026-11-28'), B.tieWindow('2026-11-24', '2026-11-25'), B.tieWindow('2026-11-24', '2026-11-17'), B.tieWindow('2026-11-24', 'x')], [false, true, true, false]);
  // The candidates list the same window: a line 4 days after the entry is no hint.
  const people = [{ bp: 'BP-0002', n: 'Also', s: 'Invented' }], line = { key: K3, d: day(16), desc: 'BP0002 PAYMENT RECEIVED', in: 150 };
  assert.deepStrictEqual(B.handHints({ entries: [{ id: ENTRY, bp: 'BP-0002', amount: 150, day: day(20) }], lines: [line], people }), { hints: [], several: [] });
  assert.strictEqual(B.handHints({ entries: [{ id: ENTRY, bp: 'BP-0002', amount: 150, day: day(20) }], lines: [{ ...line, d: day(24) }], people }).hints.length, 1);
});

test('review 1: credit taken off after the facts were read, before the save: the tie is refused in the save', async () => {
  world();
  const r = await proposeTie();
  midSave(`bankLines/${K3}`, () => {
    const m = docs[`${S}/members/BP-0002`];
    m.creditLog = [...m.creditLog, { amount: -75, reason: 'Added by mistake', by: 'Admin one', at: new Date() }];
    m.credit = 0;
  });
  assert.match(await err(confirmed(r.no)), /cannot be made now: an admin took R75 of money paid ahead off/);
  assert.strictEqual(docs[`${S}/bankLines/${K3}`].handTie, undefined, 'not tied');
});

test('review 2: a removed copy of money added by hand ties its line to that money in the same save; the entry is used once; put back unties', async () => {
  handWorld();
  const r = await proposeHandCopy();
  const out = await confirmed(r.no);
  assert.strictEqual(out.results[0].status, 'confirmed', JSON.stringify(out.results[0]));
  assert.strictEqual(pay('P-0005').status, 'withdrawn');
  const l = docs[`${S}/bankLines/${K5}`];
  assert.deepStrictEqual([l.handTie.entry, l.handTie.prop, l.handTie.copy, docs[`${S}/private/handTies`].ties[ENTRY].key], [ENTRY, r.no, 'P-0005', K5]);
  // The line is used: never linked again from a deposit typed by hand, and the hand entry never tied to another line.
  docs[`${S}/deposits/dep0099`] = { id: 'dep0099', date: HAND_DAY, desc: 'BP0002 PAYMENT RECEIVED', amount: 150, status: 'open', addedBy: 'Admin one' };
  assert.match(await err(adminDepositAssign(as('one', { id: 'dep0099', bp: 'BP-0002', items: ['L-0002'] }))), /tied to money paid ahead/);
  delete docs[`${S}/deposits/dep0099`];
  docs[`${S}/bankLines/${K3}`] = { key: K3, d: day(19), desc: 'BP0002 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 225 };
  assert.match(await err(proposeTie()), /already used for bank line|tied to bank line/);
  // Put back: the copy waits again and the line and the entry are untied in the same save.
  const pb = await adminProposalPutBack(as('one', { no: r.no, reason: 'it was real money' }));
  await adminProposalOpen(as('two', { no: pb.no, what: 'line' }));
  await adminProposalDecide(as('two', { step: 'confirm', no: pb.no }));
  assert.deepStrictEqual([pay('P-0005').status, docs[`${S}/bankLines/${K5}`].handTie, docs[`${S}/private/handTies`].ties[ENTRY]], ['to-check', null, undefined]);
});

test('review 2: the hand path needs the line to name the member; a put-back is refused when the line is tied by something else', () => {
  const credit = { amount: 75, reason: 'Paid ahead', by: 'Admin rec', at: new Date(`${day(10)}T08:00:00Z`) }, entry = B.entryOf('BP-0001', credit);
  const f = copyFacts({ ties: [{ key: K1, nos: ['P-0002'] }], credits: [{ ...credit, entry }] });
  assert.deepStrictEqual(B.copyPlan(copyProp(entry), f).hand, { entry, day: day(10), amount: 75 });
  assert.match(B.copyPlan(copyProp(entry), { ...f, line: { ...f.line, desc: 'PAYMENT RECEIVED' } }).why, /does not point at BP-0001 alone/);
  assert.match(B.copyPlan(copyProp(entry), { ...f, line: { ...f.line, desc: 'BP0001 BP0002 PAYMENT' } }).why, /does not point at BP-0001 alone/);
  assert.strictEqual(B.copyPlan(copyProp(), copyFacts()).hand, undefined, 'a copy of a payment ties nothing');
  const orig = { no: 'Q-0001' }, p = { no: 'P-0002', status: 'withdrawn', withdrawn: { prop: 'Q-0001' }, amount: 75 };
  assert.strictEqual(B.copyBackPlan(orig, { p, line: { key: K1, handTie: { entry, prop: 'Q-0001' } } }).state, 'ok');
  assert.match(B.copyBackPlan(orig, { p, line: { key: K1, handTie: { entry, prop: 'Q-0009' } } }).why, /would count it twice/);
  assert.match(B.copyBackPlan(orig, { p, line: { key: K1, handTie: { entry } } }).why, /would count it twice/);
});

test('review 3: removeCopy checks the copy\'s dates: within 3 days of the line, never after the newest saved statement', () => {
  const why = (more) => B.copyPlan(copyProp(), copyFacts(more)).why || 'ok';
  const p = copyFacts().p;
  assert.match(why({ p: { ...p, paidOn: day(15) } }), /more than 3 days apart/);
  assert.match(why({ p: { ...p, robotRead: { date: day(4) } } }), /more than 3 days apart/);
  assert.match(why({ p: { ...p, proofRead: { dates: [day(20)] } } }), /more than 3 days apart/);
  assert.strictEqual(why({ p: { ...p, paidOn: day(8), robotRead: { date: day(11) } } }), 'ok');
  assert.match(why({ p: { ...p, paidOn: day(8) }, statementTo: day(9) }), /after the newest saved statement ends/);
  assert.match(why({ statementTo: '' }), /no bank statement is saved/);
  assert.deepStrictEqual(B.payDays({ paidOn: day(3), robotRead: { date: 'not a day' }, proofRead: { dates: [day(3), day(4)] } }), [day(3), day(4)]);
});

test('review 4: a hand-tied line is never recorded by hand: deposits by date and amount skip it; linking one is refused', async () => {
  const tied = { key: K3, d: day(19), in: 150, handTie: { entry: ENTRY } }, free = { key: K2, d: day(19), in: 150 };
  assert.strictEqual(depositKeys([{ id: 'd1', date: day(19), amount: 150 }], [tied]).size, 0);
  assert.strictEqual(depositKeys([{ id: 'd1', date: day(19), amount: 150 }], [tied, free]).get('d1'), K2, 'the free line of that day');
  world();
  docs[`${S}/bankLines/${K3}`].handTie = { entry: ENTRY, bp: 'BP-0002', prop: 'Q-0009' };
  docs[`${S}/deposits/dep0009`] = { id: 'dep0009', date: day(19), desc: 'BP0002 PAYMENT RECEIVED', amount: 150, status: 'open', addedBy: 'Admin one' };
  assert.match(await err(adminDepositAssign(as('one', { id: 'dep0009', bp: 'BP-0002', items: ['L-0002'] }))), /tied to money paid ahead/);
  // Tied while the link was being saved: refused in the save.
  docs[`${S}/bankLines/${K3}`].handTie = null;
  midSave('deposits/dep0009', () => { docs[`${S}/bankLines/${K3}`].handTie = { entry: ENTRY, bp: 'BP-0002', prop: 'Q-0009' }; });
  assert.match(await err(adminDepositAssign(as('one', { id: 'dep0009', bp: 'BP-0002', items: ['L-0002'] }))), /tied to money paid ahead/);
  assert.strictEqual(docs[`${S}/deposits/dep0009`].status, 'open');
});

test('review 5: "Untie from money added by hand": a super admin asks, a different full admin approves, at any time; no money moves', async () => {
  world();
  docs[`${S}/bankLines/${K3}`].handTie = { entry: ENTRY, bp: 'BP-0002', amount: 150, day: HAND_DAY, prop: 'Q-0009', at: ago(90) };
  docs[`${S}/private/handTies`] = { ties: { [ENTRY]: { key: K3, prop: 'Q-0009' } } };
  assert.match(await err(adminUntieHand(as('one', { key: K3, reason: 'other money' }))), /Only a super admin/);
  assert.match(await err(adminUntieHand(robot({ key: K3, reason: 'other money' }))), /robot|cannot|Only/i);
  assert.match(await err(adminUntieHand(as('boss', { key: K1, reason: 'other money' }))), /not tied to money added by hand/);
  const r = await adminUntieHand(as('boss', { key: K3, reason: 'the line was other money' }));
  assert.strictEqual(r.waiting, true);
  assert.ok(docs[`${S}/bankLines/${K3}`].handTie, 'nothing changes until approved');
  assert.match(await err(adminFixDecide(as('boss', { no: r.no, decision: 'confirmed' }))), /asked|different/i);
  await adminFixDecide(as('two', { no: r.no, decision: 'confirmed' }));
  const l = docs[`${S}/bankLines/${K3}`];
  assert.deepStrictEqual([l.handTie, l.handTiedBefore[0].fix, docs[`${S}/private/handTies`].ties[ENTRY]], [null, r.no, undefined]);
  assert.strictEqual(docs[`${S}/members/BP-0002`].credit, 75, 'no money moved');
  assert.ok(of('log').some((x) => x.action === 'Bank line untied from money added by hand'));
});

/* ---------------- 2.85.1, the review of 2.85.0: the tie a removed copy left ---------------- */

test('2.85.1: copyTieUntie refuses a copy\'s tie while its proposal can be put back, then warns', () => {
  const tie = { entry: ENTRY, bp: 'BP-0002', prop: 'Q-0003', copy: 'P-0005', at: ago(2) };
  const q = (days, more = {}) => ({ no: 'Q-0003', kind: 'removeCopy', status: 'confirmed', confirmed: { at: ago(days) }, ...more });
  assert.deepStrictEqual(B.copyTieUntie({ ...tie, copy: undefined }, q(2), NOW), {}, 'a tie by tieHandMoney: nothing to say');
  assert.deepStrictEqual(B.copyTieUntie(null, null, NOW), {});
  assert.strictEqual(B.copyTieUntie(tie, q(2), NOW).stop, 'This line holds a removed copy (P-0005): put back Q-0003 instead.');
  assert.ok(B.copyTieUntie(tie, q(29.9), NOW).stop, 'still within the 30 days');
  for (const r of [B.copyTieUntie(tie, q(31), NOW), B.copyTieUntie(tie, q(2, { putBack: 'Q-0004' }), NOW), B.copyTieUntie(tie, null, NOW)]) {
    assert.strictEqual(r.stop, undefined);
    assert.match(r.warn, /holds P-0005, a copy two admins removed \(Q-0003\)\. P-0005 stays withdrawn and the line can be recorded again/);
  }
  // The same time rule as a put-back: when one is refused for its age, the other is allowed.
  assert.ok(P.putBackBlock(q(31), NOW) && !B.copyTieUntie(tie, q(31), NOW).stop);
  assert.ok(!P.putBackBlock(q(29), NOW) && B.copyTieUntie(tie, q(29), NOW).stop);
});

test('2.85.1: lineHeld holds a line that still has a removed copy\'s tie, whatever its payment says', () => {
  const d = { id: 'dep-0007', payNo: 'P-0007', lineKey: K5 }, gone = { no: 'P-0007', status: 'withdrawn' };
  assert.strictEqual(lineHeld(d, gone), '', 'withdrawn frees the line (2.82.0)');
  assert.strictEqual(lineHeld(d, gone, { handTie: { entry: ENTRY, prop: 'Q-0003', copy: 'P-0005' } }),
    'This bank line holds P-0005, a copy two admins removed (Q-0003): its money is counted already.');
  assert.match(lineHeld(d, { status: 'rejected' }, { handTie: { copy: 'P-0005' } }), /holds P-0005, a copy two admins removed:/, 'also without an entry');
  assert.strictEqual(lineHeld(d, gone, { handTie: { entry: ENTRY, prop: 'Q-0009' } }), '', 'a tie with no copy is the hand tie checks\' business');
  assert.match(lineHeld(d, { status: 'confirmed' }, { handTie: { copy: 'P-0005' } }), /already recorded as P-0007/);
});

test('2.85.1: a deposit whose line holds a removed copy is not linked again, nor listed as free', async () => {
  world();
  // Two R150 lines that day, so the date-and-amount check (oneLineOf) finds no single line: only lineHeld stops it.
  docs[`${S}/bankLines/${K2}`] = { key: K2, d: day(19), desc: 'BP0002 PAYMENT RECEIVED', in: 150, out: 0, fee: 0, bal: 375, handTie: { copy: 'P-0007', prop: 'Q-0003' } };
  docs[`${S}/payments/P-0007`] = { no: 'P-0007', bp: 'BP-0002', amount: 150, status: 'rejected', items: [], recordedBy: 'rec@test.local' };
  docs[`${S}/deposits/dep0012`] = { id: 'dep0012', date: day(19), desc: 'BP0002 PAYMENT RECEIVED', amount: 150, status: 'assigned', bp: 'BP-0002', payNo: 'P-0007', lineKey: K2 };
  assert.match(await err(adminDepositAssign(as('one', { id: 'dep0012', bp: 'BP-0002', items: ['L-0002'] }))), /already been dealt with \(recorded as P-0007\)/);
  assert.ok(!(await adminDeposits(as('one', {}))).open.some((x) => x.id === 'dep0012'));
  delete docs[`${S}/bankLines/${K2}`].handTie;
  assert.ok((await adminDeposits(as('one', {}))).open.some((x) => x.id === 'dep0012' && x.was === 'P-0007'), 'without the copy it is free again');
});

test('2.85.1: "Untie from money added by hand" on a removed copy\'s tie: put it back within 30 days; after, the approver is told', async () => {
  handWorld();
  const r = await proposeHandCopy();
  await confirmed(r.no);
  assert.strictEqual(docs[`${S}/bankLines/${K5}`].handTie.copy, 'P-0005');
  assert.strictEqual(await err(adminUntieHand(as('boss', { key: K5, reason: 'the line was other money' }))), `This line holds a removed copy (P-0005): put back ${r.no} instead.`);
  assert.ok(!of('fixes').length, 'nothing asked');
  // After the 30 days: it may be asked, and the summary the approver reads names the copy.
  prop(r.no).confirmed.at = ago(31);
  const f = await adminUntieHand(as('boss', { key: K5, reason: 'the line was other money' }));
  const summary = docs[`${S}/fixes/${f.no}`].summary;
  assert.match(summary, new RegExp(`This line holds P-0005, a copy two admins removed \\(${r.no}\\)\\. P-0005 stays withdrawn and the line can be recorded again: never as that copy\\. No money moves`));
  assert.ok(summary.length <= 300, `kept whole (${summary.length})`);
  // Checked again when approved: a fix asked while the copy could be put back (as before 2.85.1) is refused then.
  prop(r.no).confirmed.at = ago(5);
  assert.match(await err(adminFixDecide(as('two', { no: f.no, decision: 'confirmed' }))), /This line holds a removed copy \(P-0005\): put back Q-/);
  assert.strictEqual(docs[`${S}/bankLines/${K5}`].handTie.copy, 'P-0005', 'still tied');
  prop(r.no).confirmed.at = ago(31);
  await adminFixDecide(as('two', { no: f.no, decision: 'confirmed' }));
  assert.deepStrictEqual([docs[`${S}/bankLines/${K5}`].handTie, pay('P-0005').status], [null, 'withdrawn']);
  assert.ok(of('log').some((x) => x.action === 'Bank line untied from money added by hand' && /P-0005, a removed copy, stays withdrawn/.test(x.details)));
});

test('review 6: removeCopy reads near lines and waiting payments again in the save; tieHandMoney its loose payments and hand deposits', async () => {
  world();
  const r = await proposeCopy();
  // A free line of the same money lands next to the copy's line between the checks and the save: it could be the copy's own money.
  midSave('members/BP-0001', () => { docs[`${S}/bankLines/${K2}`] = { key: K2, d: day(9), desc: 'BP0001 PAYMENT RECEIVED', in: 75, out: 0, fee: 0, bal: 150 }; });
  assert.match(await err(confirmed(r.no)), /another bank line of R75 .* could be P-0002's own money/);
  assert.strictEqual(pay('P-0002').status, 'to-check');
  world();
  const t = await proposeTie();
  midSave(`bankLines/${K3}`, () => { docs[`${S}/deposits/dep0011`] = { id: 'dep0011', date: day(19), amount: 150, status: 'open', desc: 'x', addedBy: 'Admin one' }; });
  assert.match(await err(confirmed(t.no)), /a deposit added by hand .* may be this bank line/);
  assert.strictEqual(docs[`${S}/bankLines/${K3}`].handTie, undefined);
  assert.match(B.handTiePlan(tieProp, tieFacts({ fitDeps: [{ id: 'dep0011', date: day(19), amount: 150 }] })).why, /deposit added by hand .* may be this bank line/);
});

test('review 7: methodHints counts confirmed top-ups, as methodPlan does', () => {
  const p = { no: 'P-0003', bp: 'BP-0001', amount: 100, status: 'confirmed', method: 'Cash to an admin' };
  const up = { no: 'P-0004', bp: 'BP-0001', amount: 5, status: 'confirmed', topUpOf: 'P-0003' };
  const line = { key: K4, d: day(8), desc: 'EFT BP0001 PAYMENT RECEIVED', in: 105 };
  const hints = (payments) => B.methodHints({ payments, all: payments, tiesOf: (no) => (no === 'P-0003' ? { ties: [{ key: K4, nos: payments.map((x) => x.no) }], loose: [] } : { ties: [], loose: [] }), lineOf: () => line });
  assert.deepStrictEqual(hints([p, up]).map((h) => [h.payNo, h.method]), [['P-0003', 'EFT']], 'R100 + R5 top-up is the R105 EFT');
  assert.deepStrictEqual(hints([p]).length, 0, 'without its top-up R100 is not a R105 EFT');
});
