// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.89.0, "Super admin confirms alone" (alone.js; the owner's decision of 26 Dec 2026: "super admin can do it alone.. or two normal
// admins... for now.. once done and everything is clean.. two admins"). Each area with the setting off (as before) and on: payments,
// Claude's proposals, Approvals, fixes, cellphone changes, and payments recorded twice (two different full admins, or a super admin alone).
// What never changes: one's own membership, Open before Confirm, the caps, the 7 days, the robot, the kinds that need two people. Every
// name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminProposalAdd } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_ACTIONS, ROBOT_EMAIL, robotMay } from '../../supabase/functions/api/lib/robot.js';
import { ACTION_NAMES } from '../../supabase/functions/api/lib/app.js';

import { mayAlone, aloneOn, isAlone, ownKnown, ownBps, isOwnBp, aloneFix, aloneMark, ALONE_NOT, ALONE_WORDS } from '../../supabase/functions/api/lib/alone.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import { adminProposalDecide, adminProposals, adminProposalOpen } from '../../supabase/functions/api/lib/adminproposals.js';
import { adminSetSuperAlone } from '../../supabase/functions/api/lib/adminsuper.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminDoubles, adminUndoRobotCopies, adminUndoPayment } from '../../supabase/functions/api/lib/admindoubles.js';
import { undoStep } from '../../supabase/functions/api/lib/undorules.js';
import { askCellChange, adminCellDecide } from '../../supabase/functions/api/lib/admincells.js';
import { askFix, adminFixDecide, approveBlock, TWO_ADMIN_FIXES } from '../../supabase/functions/api/lib/fixes.js';
import { adminSetAdmin } from '../../supabase/functions/api/lib/admin.js'; // also registers every kind of fix
import { adminOtherAdd, adminOtherDecide, adminLedger } from '../../supabase/functions/api/lib/money.js';
import { adminRefundPrepare, adminRefundPaid } from '../../supabase/functions/api/lib/refunds.js';
import { asAdmin } from '../../supabase/functions/api/lib/adminauth.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import { confirmBlock, proposalTopUpBlock, cardBlock } from '../../supabase/functions/api/lib/claim.js';
import * as site from '../../web/admin/alone.js';
import { todoRows, waitingForOther, asksOther, doorsOf } from '../../web/admin/adminnav.js';
import { waitingMine } from '../../web/admin/waitfor.js';
import { acceptWarn } from '../../web/admin/apwarn.js';
import { copiesLabel } from '../../web/admin/ticks.js';
import { copyDryText, copyResults } from '../../web/admin/robotread.js';
import { PROOF } from './evidence.mjs';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const KEY = 'L0123456789abcdef', KEY2 = 'L00000000000000aa', KEY3 = 'L00000000000000bb', KEY4 = 'L00000000000000cc';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const member = (data) => ({ auth: { uid: 'm1', token: { member: true, bp: 'BP-0001', sid: SID } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const REASON = 'bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150';
let docs;
const pay = (no) => docs[`${S}/payments/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const conf = (no, bp, extra = {}) => ({ no, bp, amount: 75, items: ['L-0001'], paidOn: '2026-12-03', status: 'confirmed', decidedBy: 'Admin a', receivedAt: t('2026-12-03T08:00:00Z'), ...extra });

/**
 * BP-0001: P-0101 R150 where the bank shows R75 (Claude proposes R75), recorded by Admin rec, with a slip. BP-0042: P-0201 and its copy
 * P-0202 (Claude suggests undoing it). BP-0050: P-0301 R50 where the bank line shows R75 (Claude suggests a top-up). A free bank line
 * Claude suggests tying to P-0401, and one of Claude's flags. Owner is the super admin Claude works for.
 */
function world() {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/admins/c@test.local`]: adm('c', { bp: 'BP-0042' }), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/private/proposals`]: { on: true },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, openedAt: t('2026-11-20') },
    [`${S}/calls/L-0002`]: { id: 'L-0002', open: true, amount: 75, openedAt: t('2026-12-10') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 75, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Also', surname: 'Invented', status: 'active', credit: 0, calls: { 'L-0001': 'paid', 'L-0002': 'credit' } },
    [`${S}/members/BP-0050`]: { bp: 'BP-0050', name: 'Third', surname: 'Pretend', status: 'active', credit: 0, calls: {} },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', source: 'statement', recordedBy: 'rec@test.local', file: `${S}/payments/P-0101/slip.jpg`, proofRead: { amounts: [75] },
      decidedBy: 'Admin a', decidedByEmail: 'a@test.local', decidedAt: t('2026-12-04'), applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
    [`${S}/payments/P-0201`]: conf('P-0201', 'BP-0042', { applied: { paid: ['L-0001'], credit: 0 }, recordedBy: 'rec@test.local' }),
    [`${S}/payments/P-0202`]: conf('P-0202', 'BP-0042', { items: ['ADV1'], applied: { paid: [], credit: 75 }, recordedBy: 'rec@test.local', file: `${S}/payments/P-0202/slip.jpg`,
      robotUndo: { copyOf: 'P-0201', line: { date: '2026-12-03', amount: 75, bal: 900 }, reason: 'Same bank line as P-0201 (3 Dec R75)', by: 'Claude for Admin owner', byEmail: 'owner@test.local', robot: true, at: t('2026-12-05') } }),
    [`${S}/ledger/pay-P-0201`]: { id: 'pay-P-0201', dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: 'P-0201' },
    [`${S}/ledger/pay-P-0202`]: { id: 'pay-P-0202', dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: 'P-0202' },
    [`${S}/payments/P-0301`]: conf('P-0301', 'BP-0050', { amount: 50, recordedBy: 'rec@test.local',
      topUpSuggest: { total: 75, diff: 25, basis: 'line', key: '', why: 'its bank line shows R75', by: 'Claude for Admin owner', byEmail: 'owner@test.local', at: t('2026-12-06') } }),
    [`${S}/bankLines/${KEY4}`]: { key: KEY4, d: '2026-12-03', desc: 'A THIRD INVENTED LINE', in: 75, out: 0, fee: 0, bal: 975 },
    [`${S}/statementLines/${KEY4}`]: { key: KEY4, d: '2026-12-03', amount: 75, payNos: ['P-0301'], how: 'admins' },
    [`${S}/payments/P-0401`]: conf('P-0401', 'BP-0050', { recordedBy: 'rec@test.local' }),
    [`${S}/bankLines/${KEY2}`]: { key: KEY2, d: '2026-12-08', desc: 'ANOTHER INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1150,
      suggest: { keys: [KEY2], payNos: ['P-0401'], by: 'Claude for Admin owner', why: 'same day and amount as P-0401', at: t('2026-12-09') } },
    [`${S}/bankLines/${KEY3}`]: { key: KEY3, d: '2026-12-09', desc: 'A LINE FROM THE MONEY CHECK', in: 75, out: 0, fee: 0, bal: 1225,
      suggest: { keys: [KEY3], payNos: ['P-0401'], by: 'The money check', why: 'one match', from: 'check', at: t('2026-12-09') } },
    [`${S}/claudeFlags/F-0001`]: { id: 'F-0001', kind: 'paid', why: 'unmatched', key: `paid:BP-0050:${KEY3}`, bp: 'BP-0050', bps: ['BP-0050'], target: { bp: 'BP-0050', lineKey: KEY3 },
      reason: 'bank line 9 Dec R75 matches no payment', status: 'open', createdAt: t('2026-12-10'), by: 'Claude for Admin owner', robot: true },
  };
  env.db = memDb(docs);
  env.files = { signedUrl: async (p) => `https://files.invalid/${encodeURIComponent(p)}`, upload: async () => {} };
}
const propose = (extra = {}) => adminProposalAdd(robot({ kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON, ...extra }));
const rowsOf = async (who) => (await adminApprovals(as(who, {})));
const row = (r, key) => r.rows.find((x) => x.key === key);

/** The setting, as the owner's tap saves it (never switched on anywhere in the code). */
const on = (v = true) => { docs[S].superAlone = { on: v, by: 'Admin owner', at: new Date(), why: 'While we balance the records' }; };
const OWNER = { email: 'owner@test.local', name: 'Admin owner', role: 'full', super: true, bp: 'BP-0009' };
const ALONE = { ...OWNER, alone: true };
const alonelogs = () => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && String(d.details).includes(ALONE_WORDS)).map(([, d]) => d);
const waiting = (no, extra = {}) => { docs[`${S}/payments/${no}`] = { no, bp: 'BP-0050', member: 'Third Pretend', amount: 75, items: ['L-0002'], paidOn: '2026-12-11', status: 'to-check', receivedAt: t('2026-12-11T08:00:00Z'), ...extra }; };
const decide = (who, no, extra = {}) => adminDecidePayment(as(who, { no, decision: 'confirmed', ...extra }));

/* ---------------- the rule ---------------- */

test('mayAlone: only while the setting is exactly on, only a super admin who is a full admin and a person', () => {
  const soc = { superAlone: { on: true } };
  assert.strictEqual(mayAlone(soc, OWNER), true);
  for (const s of [null, undefined, {}, { superAlone: null }, { superAlone: true }, { superAlone: { on: false } }, { superAlone: { on: 'yes' } }, { superAlone: { on: 1 } }]) assert.strictEqual(mayAlone(s, OWNER), false, JSON.stringify(s));
  for (const a of [null, {}, { ...OWNER, super: false }, { ...OWNER, super: 'yes' }, { ...OWNER, role: 'limited' }, { ...OWNER, role: 'robot' }, { ...OWNER, robot: true }, { ...OWNER, via: 'Claude (robot)' }, { ...OWNER, email: '' }]) assert.strictEqual(mayAlone(soc, a), false, JSON.stringify(a));
  // Their own membership must be known: a BP number, or the statement that they are not a member.
  for (const bp of ['', '  ', undefined, null]) assert.strictEqual(mayAlone(soc, { ...OWNER, bp }), false, `no BP number (${bp})`);
  assert.strictEqual(mayAlone(soc, { ...OWNER, bp: '', notMember: { by: 'Admin owner', at: new Date() } }), true);
  assert.deepStrictEqual([ownKnown(null), ownKnown({}), ownKnown({ notMember: null }), ownKnown({ bp: 'BP-0009' }), ownKnown({ notMember: true })], [false, false, false, true, true]);
  assert.deepStrictEqual([aloneOn(soc), aloneOn({})], [true, false]);
  // The answer kept on the caller is never enough by itself: a super admin, a full admin and a person as well.
  assert.strictEqual(isAlone(ALONE), true);
  for (const a of [OWNER, { ...ALONE, super: false }, { ...ALONE, robot: true }, { ...ALONE, role: 'robot' }, { ...ALONE, alone: 'yes' }, null]) assert.strictEqual(isAlone(a), false);
  assert.deepStrictEqual(Object.keys(aloneMark(OWNER)).sort(), ['at', 'by', 'byEmail']);
  assert.strictEqual(site.mayAlone(soc, OWNER), true, 'the site: the same file');
});

test('what always needs two people is one named list: a family\'s money, the next of kin, deaths and holds, family lists', () => {
  assert.deepStrictEqual([...ALONE_NOT.fixes], ['overBanked', 'stopCall', 'kinTakeover', 'kinUndo', 'closeMonth', 'reopenMonth', 'finalEarly']); // 2.107.0: closing and re-opening a month; 2.120.0: a final early payment
  assert.deepStrictEqual(Object.keys(ALONE_NOT.areas), ['payout.js', 'admincalls.js', 'adminfamily.js', 'kin.js', 'callstop.js', 'guard.js', 'banked.js']);
  // 2.92.9 (the owner, 26 Dec 2026: "seen marks always need a second admin"): Claude's seen marks; adminSeenDecide (money.js) keeps no alone path.
  // 2.93.3: its helpers too (decideMark, one mark; decideMarks, several).
  const decide = src('supabase/functions/api/lib/money.js').split('export const adminSeenDecide')[1].split('Save statement lines (or app payments')[0];
  assert.match(decide, /async function decideMarks\([\s\S]*async function decideMark\(/);
  assert.ok(!/isAlone|aloneMark|ALONE_WORDS|\.alone\b/.test(decide), 'adminSeenDecide never confirms alone');
  assert.match(src('web/admin/super.js'), /Always two people, also while it is on:[^<]*Claude's "seen in the bank" marks/, 'the settings text says so');
  for (const k of ALONE_NOT.fixes) assert.ok(TWO_ADMIN_FIXES.includes(k) && !aloneFix(k), k);
  assert.ok(!aloneFix('') && !aloneFix(undefined), 'a fix with no kind: two people');
  // The setting reaches none of those files.
  for (const f of Object.keys(ALONE_NOT.areas)) assert.ok(!/isAlone|mayAlone|\.alone\b|superAlone/.test(src(`supabase/functions/api/lib/${f}`)), f);
  // Other money in and out, and paying back credit, are covered ("for all money").
  for (const f of ['money.js', 'refunds.js']) assert.match(src(`supabase/functions/api/lib/${f}`), /if \(own && !isAlone\(admin\)\) fail\(/, f);
  // And only one place works out who may (asAdmin); nothing in the code switches it on but the owner's own tap.
  assert.match(src('supabase/functions/api/lib/adminauth.js'), /if \(mayAlone\(society, admin\)\) admin\.alone = true;/);
});

/* ---------------- the switch ---------------- */

test('the switch: only a super admin, a reason to switch it on, logged; never the robot, a normal or a limited admin, or a member', async () => {
  world();
  assert.ok(!docs[S].superAlone, 'off until it is tapped');
  await assert.rejects(adminSetSuperAlone(as('a', { on: true, reason: 'balancing' })), /super admin/i);
  await assert.rejects(adminSetSuperAlone(as('look', { on: true, reason: 'balancing' })));
  await assert.rejects(adminSetSuperAlone(robot({ on: true, reason: 'balancing' })), /Claude \(the robot\)/);
  await assert.rejects(adminSetSuperAlone(member({ on: true, reason: 'balancing' })));
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true })), /Say why/);
  await assert.rejects(adminSetSuperAlone(as('owner', { on: 'yes', reason: 'balancing' })), /Say whether/);
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'call 082 123 4567' })), /9 or more digits/);
  assert.ok(!docs[S].superAlone);
  assert.deepStrictEqual(await adminSetSuperAlone(as('owner', { on: true, reason: 'While we balance' })), { ok: true, on: true });
  assert.deepStrictEqual([docs[S].superAlone.on, docs[S].superAlone.by, docs[S].superAlone.why, docs[S].levy], [true, 'Admin owner', 'While we balance', 75], 'nothing else on the society changes');
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'again' })), /already on/);
  await adminSetSuperAlone(as('owner', { on: false }));
  assert.strictEqual(docs[S].superAlone.on, false);
  assert.deepStrictEqual(logs('Super admin confirms alone').map((l) => l.details.slice(0, 3)), ['On:', 'Off']);
  assert.ok(ACTION_NAMES.includes('adminSetSuperAlone') && !ROBOT_ACTIONS.has('adminSetSuperAlone') && !robotMay('adminSetSuperAlone'));
  assert.match(src('supabase/functions/api/lib/reads.js'), /payoutApprovers, superAlone, \.\.\.rest \} = data; return rest/, 'members never read it');
});

/* ---------------- a payment ---------------- */

test('a payment the super admin recorded: refused while off, confirmed alone while on, with the mark and the log', async () => {
  world(); waiting('P-0501', { recordedBy: 'owner@test.local', method: 'Cash to an admin' });
  await assert.rejects(decide('owner', 'P-0501'), /different admin must confirm it/);
  on();
  const r = await decide('owner', 'P-0501');
  assert.ok(r.ok !== false);
  const p = pay('P-0501');
  assert.deepStrictEqual([p.status, p.decidedByEmail, p.alone.byEmail, p.alone.by, p.alone.at instanceof Date], ['confirmed', 'owner@test.local', 'owner@test.local', 'Admin owner', true]);
  assert.match(logs('Payment confirmed').at(-1).details, new RegExp(`${ALONE_WORDS}$`));
});

test('a payment somebody else recorded has no alone mark; a normal admin gains nothing from the setting', async () => {
  world(); on();
  waiting('P-0501', { recordedBy: 'a@test.local' }); waiting('P-0502', { recordedBy: 'a@test.local', bp: 'BP-0042' });
  await assert.rejects(decide('a', 'P-0501'), /different admin must confirm it/);
  await assert.rejects(decide('a', 'P-0501', { override: { why: 'I checked every bank line', own: true } }), (e) => !!e, 'nor by sending a reason');
  await decide('owner', 'P-0501');
  assert.ok(!pay('P-0501').alone, 'two different people: nothing was lifted');
  await decide('b', 'P-0502');
  assert.ok(!pay('P-0502').alone);
  assert.strictEqual(alonelogs().length, 0);
});

test('the setting lifts every "a different admin" rule of a payment, and only those', () => {
  const me = 'owner@test.local', ctx = { alone: true };
  const by = { byEmail: me, by: 'Admin owner', at: new Date(Date.now() - 864e5) };
  for (const [what, p] of Object.entries({
    recorded: { recordedBy: me }, proof: { proofAddedByEmail: me }, reopened: { reopened: by }, amount: { amountFixedBy: by }, topup: { topUpOf: 'P-0001', topUp: { by: 'Admin owner', byEmail: me } } })) {
    const x = { no: 'P-0501', status: 'to-check', ...p };
    if (confirmBlock(me, x)) assert.strictEqual(confirmBlock(me, x, ctx), '', what);
    assert.strictEqual(cardBlock(me, x, false), confirmBlock(me, x), `${what}: off, as before`);
    assert.strictEqual(cardBlock(me, x, true), '', what);
  }
  assert.ok(confirmBlock(me, { recordedBy: me }) && confirmBlock(me, { reopened: by }) && confirmBlock(me, { amountFixedBy: by }), 'the rules are there without it');
  // A top-up Claude proposed: the switch and opening the bank line and the slip first stay.
  const tu = { no: 'P-0502', topUpOf: 'P-0001', topUp: { proposal: 'Q-0001', byEmail: me, origBy: [me], needSlip: true } };
  assert.match(proposalTopUpBlock(me, tu, { alone: true, on: false }), /switched off/);
  assert.notStrictEqual(proposalTopUpBlock(me, tu, { alone: true, on: true, opened: [] }), '');
  assert.notStrictEqual(proposalTopUpBlock(me, tu, { alone: true }), '', 'no context: closed');
  assert.strictEqual(proposalTopUpBlock(me, tu, { alone: true, on: true, opened: [{ email: me, line: true, slip: true }] }), '');
});

test('own membership: never, setting on or off; Claude: never', async () => {
  world(); on();
  waiting('P-0501', { bp: 'BP-0009', recordedBy: 'a@test.local' }); // the owner's own membership
  docs[`${S}/members/BP-0009`] = { ...docs[`${S}/members/BP-0042`], bp: 'BP-0009' };
  await assert.rejects(decide('owner', 'P-0501'), /own membership/);
  docs[`${S}/payments/P-0202`].bp = 'BP-0009'; docs[`${S}/payments/P-0201`].bp = 'BP-0009';
  const r = await adminUndoRobotCopies(as('owner', { nos: ['P-0202'] }));
  assert.match(r.results[0].error, /own membership/);
  docs[`${S}/fixes/F-0009`] = { no: 'F-0009', kind: 'moveLine', label: 'x', data: {}, status: 'to-check', bp: 'BP-0009', askedBy: 'Admin owner', askedByEmail: 'owner@test.local', at: new Date() };
  await assert.rejects(adminFixDecide(as('owner', { no: 'F-0009', decision: 'confirmed' })), /own membership/);
  // Claude, for the owner: refused everywhere, and nothing it does is ever marked alone.
  waiting('P-0502', { recordedBy: 'a@test.local' });
  for (const [f, d] of [[adminDecidePayment, { no: 'P-0502', decision: 'confirmed' }], [adminUndoRobotCopies, { nos: ['P-0202'] }], [adminFixDecide, { no: 'F-0009', decision: 'confirmed' }], [adminProposalDecide, { no: 'Q-0001', step: 'confirm' }], [adminCellDecide, { no: 'C-0001', decision: 'confirmed' }]]) {
    await assert.rejects(f(robot(d)), /Claude|robot/i);
  }
  assert.strictEqual(pay('P-0502').status, 'to-check');
  assert.strictEqual(alonelogs().length, 0);
});

/* ---------------- Claude's proposals ---------------- */

const openQ = async (who, no) => { for (const what of ['slip', 'line']) await adminProposalOpen(as(who, { no, what })); };

test('Claude\'s proposals: off, the super admin who accepted it is refused; on, accept, open, then confirm alone', async () => {
  world(); const { no } = await propose();
  await adminProposalDecide(as('owner', { step: 'accept', no })); await openQ('owner', no);
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no })), new RegExp(`You accepted ${no}`));
  const off = (await adminProposals(as('owner', {}))).list[0];
  assert.match(off.mayConfirm, /You accepted/);
  on();
  const x = (await adminProposals(as('owner', {}))).list[0];
  assert.deepStrictEqual([x.mayConfirm, !!x.mayOverride], ['yes', false], 'no typed reason: the setting is the reason');
  const r = await adminProposalDecide(as('owner', { step: 'confirm', no }));
  assert.strictEqual(r.done, 1);
  const q = docs[`${S}/proposals/${no}`];
  assert.deepStrictEqual([q.status, q.alone.byEmail, q.confirmed.byEmail, !!q.confirmed.override, pay('P-0101').amount], ['confirmed', 'owner@test.local', 'owner@test.local', false, 75]);
  assert.strictEqual(alonelogs().length, 1);
});

test('Claude\'s proposals, on: still opened first, still inside R500 each and R2,000 a day, and another admin\'s confirm has no mark', async () => {
  world(); on(); const { no } = await propose();
  await adminProposalDecide(as('owner', { step: 'accept', no }));
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no })), /[Oo]pen/);
  assert.strictEqual(docs[`${S}/proposals/${no}`].status, 'accepted');
  await openQ('owner', no);
  // R2,000 a day: today's count is full.
  docs[`${S}/private/proposalDays`] = { ...docs[`${S}/private/proposalDays`], confirmed: 1990 };
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no })), /R2,000/);
  assert.strictEqual(pay('P-0101').amount, 150);
  docs[`${S}/private/proposalDays`].confirmed = 0;
  await openQ('b', no);
  await adminProposalDecide(as('b', { step: 'confirm', no }));
  assert.ok(!docs[`${S}/proposals/${no}`].alone, 'a different full admin');
  assert.deepStrictEqual([P.CONFIRM_MAX], [10]);
});

test('Claude\'s proposals: who can confirm counts a super admin alone only while on, so the warning goes for them', () => {
  const p = { no: 'Q-0001', kind: 'setAmount', status: 'proposed', target: { payNo: 'P-0101', bp: 'BP-0001' }, change: {}, at: new Date(Date.now() - 864e5) };
  const admins = [{ ...OWNER, popia: 1 }, { email: 'a@test.local', name: 'Admin a', role: 'full' }];
  const ctx = { bosses: ['owner@test.local'], recorders: ['a@test.local'], recorderNames: [] };
  const off = P.confirmersOf(p, admins, 'owner@test.local', ctx), now = P.confirmersOf(p, admins, 'owner@test.local', { ...ctx, aloneOn: true });
  assert.deepStrictEqual([off.confirmers, !!off.self], [0, false]);
  assert.deepStrictEqual([now.confirmers, now.self], [1, true]);
  const noBp = [{ ...admins[0], bp: '' }, admins[1]];
  assert.strictEqual(P.confirmersOf(p, noBp, 'owner@test.local', { ...ctx, aloneOn: true }).confirmers, 0, 'their own membership is not known: not counted');
  assert.strictEqual(P.confirmersOf(p, admins, 'a@test.local', { ...ctx, aloneOn: true }).self, undefined, 'a normal admin never counts for themselves');
  const row = { group: 'prop', next: 'accept', tick: 'accept', confirmers: 1 };
  assert.strictEqual(acceptWarn({ ...row, aloneSelf: true }), null);
  assert.strictEqual(acceptWarn(row).level, 'warn');
});

/* ---------------- their own membership must be known first ---------------- */

const SOWN = `${S}/admins/owner@test.local`;
const noBp = () => { world(); docs[SOWN].bp = ''; docs[`${S}/members/BP-0009`] = { bp: 'BP-0009', name: 'Own', surname: 'Invented', status: 'active', credit: 0, calls: {} }; docs[S].owners = ['owner@test.local']; };
const caller = async () => (await asAdmin(as('owner', {}), SID)).admin;

test('switching it on is refused until the super admin has their own BP number, filled in the way every admin\'s is', async () => {
  noBp();
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'balancing' })), /Fill in your own BP number first/);
  for (const notMember of [false, 'yes', 1, null]) await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'balancing', notMember })), /Fill in your own BP number first/);
  assert.ok(!docs[S].superAlone && !docs[SOWN].notMember && !logs('Super admin confirms alone').length, 'nothing kept');
  // Also when the setting is on some other way (another super admin): nothing for one whose membership is not known.
  on(); assert.strictEqual((await caller()).alone, undefined); on(false);
  assert.deepStrictEqual(await adminSetAdmin(as('owner', { email: 'owner@test.local', name: 'Admin owner', role: 'full', bp: '9' })), { ok: true, bp: 'BP-0009' });
  assert.deepStrictEqual([docs[SOWN].bp, docs[SOWN].super], ['BP-0009', true]);
  await adminSetSuperAlone(as('owner', { on: true, reason: 'balancing' }));
  assert.strictEqual((await caller()).alone, true);
  assert.match(logs('Super admin confirms alone')[0].details, /Own membership of Admin owner: BP-0009/);
  assert.match(src('supabase/functions/api/lib/admin.js'), /bp: a\.bp \|\| '', notMember: !!a\.notMember \}\)/, 'the page knows both (tests/int/alone.test.mjs signs in)');
});

test('or states in the same step that they are not a member: kept on their record and logged; not with a BP number; asked again each time', async () => {
  noBp();
  await adminSetSuperAlone(as('owner', { on: true, reason: 'balancing', notMember: true }));
  assert.deepStrictEqual([docs[S].superAlone.on, docs[SOWN].notMember.by], [true, 'Admin owner']);
  assert.match(logs('Super admin confirms alone')[0].details, /Admin owner states: not a member of this society/);
  assert.strictEqual((await caller()).alone, true);
  await adminSetSuperAlone(as('owner', { on: false }));
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'balancing' })), /Fill in your own BP number first/, 'in the same step');
  // With a BP number the statement is untrue, and it is taken off the record.
  await adminSetAdmin(as('owner', { email: 'owner@test.local', name: 'Admin owner', role: 'full', bp: 'BP-0009' }));
  assert.strictEqual(docs[SOWN].notMember, null);
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'balancing', notMember: true })), /so you are a member/);
  assert.strictEqual(docs[S].superAlone.on, false);
});

test('the BP number cleared later: not alone any more, at once, also after an earlier statement; only a different owner lets it go', async () => {
  noBp();
  await adminSetSuperAlone(as('owner', { on: true, reason: 'balancing', notMember: true }));
  await adminSetAdmin(as('owner', { email: 'owner@test.local', name: 'Admin owner', role: 'full', bp: 'BP-0009' }));
  assert.strictEqual((await caller()).alone, true);
  await adminSetAdmin(as('owner', { email: 'owner@test.local', name: 'Admin owner', role: 'full', bp: '' }));
  assert.deepStrictEqual([docs[S].superAlone.on, docs[SOWN].bp, (await caller()).alone], [true, '', undefined]);
  waiting('P-0601', { recordedBy: 'owner@test.local' });
  await assert.rejects(decide('owner', 'P-0601'));
  assert.strictEqual(pay('P-0601').status, 'to-check');
  // It is on already: the statement alone is kept and logged, and nothing else changes.
  const was = docs[S].superAlone;
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'I left the society', notMember: true })), /You had a BP number here before/);
  docs[S].owners = ['owner@test.local', 'a@test.local'];
  await adminSetAdmin(as('a', { email: 'owner@test.local', name: 'Admin owner', role: 'full', bp: '' }));
  assert.deepStrictEqual([docs[SOWN].hadBp, (await caller()).alone], [[], undefined], 'still nothing until they state it');
  await adminSetSuperAlone(as('owner', { on: true, reason: 'I left the society', notMember: true }));
  assert.deepStrictEqual([docs[S].superAlone, (await caller()).alone], [was, true]);
  assert.ok(logs('Super admin confirms alone').some((l) => /It was on already\. Admin owner states: not a member/.test(l.details)));
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'again', notMember: true })), /already on/);
});

test('2.89.1: nobody passes "never your own membership" by taking their own BP number off (the exact steps of the review)', async () => {
  noBp(); docs[SOWN].bp = 'BP-0009'; on();
  const self = (bp) => adminSetAdmin(as('owner', { email: 'owner@test.local', name: 'Admin owner', role: 'full', bp }));
  waiting('P-0701', { bp: 'BP-0009', recordedBy: 'a@test.local' });
  await assert.rejects(decide('owner', 'P-0701'), /your own membership/);
  // 1. They clear their own number. 2. They state that they are not a member.
  await self('');
  assert.deepStrictEqual([docs[SOWN].bp, docs[SOWN].hadBp], ['', ['BP-0009']]);
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'balancing', notMember: true })), /You had a BP number here before/);
  assert.ok(!docs[SOWN].notMember);
  await adminSetSuperAlone(as('owner', { on: false }));
  await assert.rejects(adminSetSuperAlone(as('owner', { on: true, reason: 'balancing', notMember: true })), /You had a BP number here before/);
  await assert.rejects(decide('owner', 'P-0701'), /your own membership/);
  // A statement put on the record some other way counts for nothing either.
  assert.strictEqual(mayAlone({ superAlone: { on: true } }, { ...OWNER, bp: '', hadBp: ['BP-0009'], notMember: true }), false);
  // Another member's number instead: both are theirs now. Their own again: only that one, and the one in between is kept.
  await self('BP-0050');
  assert.deepStrictEqual([docs[SOWN].bp, docs[SOWN].hadBp], ['BP-0050', ['BP-0009']]);
  on();
  assert.strictEqual((await caller()).alone, true);
  await assert.rejects(decide('owner', 'P-0701'), /your own membership/);
  assert.strictEqual(pay('P-0701').status, 'to-check');
  await self('BP-0009');
  assert.deepStrictEqual(docs[SOWN].hadBp, ['BP-0050']);
  // Never sent to a page.
  const got = await read({ email: 'a@test.local', email_verified: true }, { path: SOWN });
  assert.deepStrictEqual([got.data.bp, 'hadBp' in got.data], ['BP-0009', false]);
});

test('2.89.1: every own-membership rule used while alone reads the earlier numbers too', () => {
  const had = { ...ALONE, bp: '', hadBp: ['BP-0042'] }, now = { ...ALONE, bp: 'BP-0042' };
  assert.deepStrictEqual([ownBps(had), ownBps({ ...had, bp: 'bp-0009' }), ownBps(null)], [['BP-0042'], ['BP-0009', 'BP-0042'], []]);
  assert.deepStrictEqual([isOwnBp(had, 'BP-0042'), isOwnBp(had, ['BP-0001', 'bp-0042']), isOwnBp(had, 'BP-0001'), isOwnBp({}, ''), isOwnBp(had, undefined)], [true, true, false, false, false]);
  const p = { no: 'P-0202', bp: 'BP-0042', robotUndo: { copyOf: 'P-0201' } };
  const q = { no: 'Q-0001', kind: 'setAmount', status: 'accepted', accepted: { byEmail: 'a@test.local', by: 'Admin a' }, target: { payNo: 'P-0202', bp: 'BP-0042' }, change: {}, at: new Date() };
  for (const who of [had, now]) {
    assert.match(undoStep(p, who).block, /your own membership/);
    assert.match(P.confirmBlock(q, who, {}), /your own membership/);
    assert.match(P.acceptBlock({ ...q, status: 'proposed', accepted: null }, who), /your own membership/);
  }
  // No other file compares an admin's own number by itself any more.
  const lib = new URL('../../supabase/functions/api/lib/', import.meta.url);
  for (const f of readdirSync(lib).filter((x) => x.endsWith('.js'))) assert.ok(!/admin\.bp && |=== admin\.bp|own: admin\.bp|society, admin\.bp/.test(readFileSync(new URL(f, lib), 'utf8').replace(/\.\.\.\(admin\.bp \? /g, '').replace('[admin && admin.bp', '')), f);
});

test('the settings screen shows whose membership it is, saves the BP number the usual way, and has the tick', () => {
  const s = src('web/admin/super.js');
  assert.match(s, /run\('adminSetAdmin', \{ email: S\.me\.email, name: S\.me\.name, role: 'full', bp \}/);
  assert.match(s, /id="sa-nm"><span>I am not a member of this society/);
  assert.match(s, /if \(on && !S\.me\.bp && !notMember\) return err/);
  assert.match(src('web/admin/app.js'), /bp: mine\.bp \|\| '', notMember: mine\.notMember === true/);
});

/* ---------------- other money in and out, and paying back credit ---------------- */

const other = async (who) => (await adminOtherAdd(as(who, { dir: 'out', amount: 7.5, day: '2026-12-08', reason: 'Bank charges', bankRef: 'FEE 1' }))).no;

test('other money, off and on: the one who recorded it is refused, then a super admin alone; the mark, the log and the ledger', async () => {
  world();
  const no = await other('owner'), o = () => docs[`${S}/others/${no}`], okay = (who, n = no) => adminOtherDecide(as(who, { no: n, decision: 'confirmed' }));
  await assert.rejects(okay('owner'), /You recorded this yourself/);
  on();
  assert.deepStrictEqual((await adminLedger(as('owner', {}))).waiting.map((x) => [x.no, x.mine, x.own]), [[no, false, true]]);
  assert.deepStrictEqual((await adminLedger(as('a', {}))).waiting.map((x) => [x.mine, x.own]), [[false, undefined]]);
  await okay('owner');
  assert.deepStrictEqual([o().status, o().alone.byEmail, o().alone.by], ['confirmed', 'owner@test.local', 'Admin owner']);
  assert.ok(Object.values(docs).some((d) => d && d.kind === 'other' && d.ref === no), 'in the ledger');
  assert.deepStrictEqual(alonelogs().map((l) => l.action), ['Confirmed money out']);
  // Everyone else, and Claude: as before.
  const n2 = await other('a');
  await assert.rejects(okay('a', n2), /You recorded this yourself/);
  await assert.rejects(adminOtherDecide(robot({ no: n2, decision: 'confirmed' })), /Claude \(the robot\)/);
  await assert.rejects(okay('look', n2), /Only full admins/);
  await okay('owner', n2);
  assert.strictEqual(docs[`${S}/others/${n2}`].alone, undefined, 'a second admin anyway: not marked');
});

const left = (bp, extra = {}) => { docs[`${S}/members/${bp}`] = { bp, name: 'Gone', surname: 'Invented', status: 'left', leftAt: t('2026-12-01'), credit: 75, creditLog: [], calls: {}, ...extra }; };
const fill = (who, bp) => adminRefundPrepare(as(who, { bp, account: 'G Invented, Bank, 0000' }));
const paid = (who, bp) => adminRefundPaid(as(who, { bp, bankRef: 'REF-01' }));

test('paying back credit, off and on: two steps by the same super admin only while on, marked and logged; never their own membership', async () => {
  world(); left('BP-0060'); left('BP-0061'); left('BP-0009');
  await fill('owner', 'BP-0060');
  await assert.rejects(paid('owner', 'BP-0060'), /a different full admin records that it was paid/);
  on();
  await paid('owner', 'BP-0060');
  const m = docs[`${S}/members/BP-0060`];
  assert.deepStrictEqual([m.credit, m.refund.bankRef, m.refund.alone.byEmail], [0, 'REF-01', 'owner@test.local']);
  assert.deepStrictEqual(alonelogs().map((l) => l.action), ['Gave back credit']);
  await assert.rejects(paid('owner', 'BP-0061'), /no refund waiting/, 'still filled in first');
  // Their own membership: neither step, on or off.
  await assert.rejects(fill('owner', 'BP-0009'), /your own membership/);
  await fill('a', 'BP-0009');
  await assert.rejects(paid('owner', 'BP-0009'), /your own membership/);
  assert.strictEqual(docs[`${S}/members/BP-0009`].credit, 75);
  // A normal admin needs somebody else, as before; with one, nothing is marked.
  await fill('a', 'BP-0061');
  await assert.rejects(paid('a', 'BP-0061'), /a different full admin/);
  await paid('owner', 'BP-0061');
  assert.strictEqual(docs[`${S}/members/BP-0061`].refund.alone, undefined);
});

test('the pages: the member\'s page offers it only to a super admin who confirms alone; the member never sees the mark', async () => {
  const stop = { requests: [{ no: 'C-0001', status: 'approved', finishAsk: { by: 'Admin owner', byEmail: 'owner@test.local' } }] };
  assert.match(doorsOf(stop, [], 'owner@test.local')[0].sub, /A different full admin confirms/, 'a family\'s payments: always two');
  assert.match(src('web/admin/members.js'), /own = r\.preparedByEmail === S\.me\.email, mine = own && !aloneNow\(\)/);
  world(); left('BP-0001', { refund: { amount: 75, bankRef: 'REF-01', alone: { by: 'Admin owner' } } });
  const got = await read({ role: 'member', member: true, bp: 'BP-0001', sid: SID }, { path: `${S}/members/BP-0001` });
  assert.deepStrictEqual([got.data.refund.bankRef, 'alone' in got.data.refund], ['REF-01', false]);
});

/* ---------------- Approvals ---------------- */

const KEYS = async () => {
  const q = await propose();
  const keys = [`prop:${q.no}`, 'undo:P-0202', 'tus:P-0301', `tie:${KEY2}`];
  const acc = await adminApprovalsDecide(as('owner', { step: 'accept', keys }));
  assert.strictEqual(acc.done, 4, JSON.stringify(acc.results));
  const topUp = Object.values(docs).find((d) => d && d.topUpOf === 'P-0301'), fix = Object.values(docs).find((d) => d && d.kind === 'tieLines' && d.approvals);
  return { all: [`prop:${q.no}`, 'undo:P-0202', `tuw:${topUp.no}`, `fix:${fix.no}`], q: q.no, topUp: topUp.no, fix: fix.no };
};

test('Approvals, off: everything the super admin accepted waits for a different admin', async () => {
  world(); const k = await KEYS();
  for (const key of k.all) await adminApprovalOpen(as('owner', { key }));
  const r = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: k.all }));
  assert.strictEqual(r.done, 0, JSON.stringify(r.results));
  const inbox = await rowsOf('owner');
  assert.ok(k.all.every((key) => row(inbox, key).state === 'yours' && row(inbox, key).tick !== 'confirm'));
  assert.deepStrictEqual([inbox.counts.toConfirm, inbox.alone], [0, undefined]);
});

test('Approvals, on: a proposal, an undo, a top-up and a tie accepted, opened, then confirmed by the same super admin, each marked', async () => {
  world(); on(); const k = await KEYS();
  const inbox = await rowsOf('owner');
  for (const key of k.all) assert.deepStrictEqual([row(inbox, key).tick, row(inbox, key).mayConfirm], ['confirm', 'yes'], key);
  assert.match(row(inbox, 'undo:P-0202').chip, /by you · open and confirm/);
  assert.deepStrictEqual([inbox.counts.toConfirm, inbox.alone], [4, true]);
  // Not opened: nothing goes through, setting or not.
  const none = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: k.all }));
  assert.strictEqual(none.done, 0);
  for (const x of none.results) assert.match(x.error, /first \(tap its line\)/, x.key);
  for (const key of k.all) await adminApprovalOpen(as('owner', { key }));
  const r = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: k.all }));
  assert.strictEqual(r.done, 4, JSON.stringify(r.results));
  assert.deepStrictEqual([pay('P-0101').amount, pay('P-0202').status, pay(k.topUp).status, docs[`${S}/fixes/${k.fix}`].status], [75, 'undone', 'confirmed', 'done']);
  for (const m of [docs[`${S}/proposals/${k.q}`].alone, pay('P-0202').undoneAlone, pay(k.topUp).alone, docs[`${S}/fixes/${k.fix}`].alone]) assert.strictEqual(m.byEmail, 'owner@test.local');
  assert.ok(alonelogs().length >= 4);
  assert.ok(alonelogs().every((l) => l.email === 'owner@test.local' && !l.via));
});

test('Approvals, on: a normal admin\'s own accepts still wait for somebody else; the limits stay', async () => {
  world(); on();
  await adminApprovalsDecide(as('a', { step: 'accept', keys: ['undo:P-0202'] }));
  await adminApprovalOpen(as('a', { key: 'undo:P-0202' }));
  assert.match((await adminApprovalsDecide(as('a', { step: 'confirm', keys: ['undo:P-0202'] }))).results[0].error, /You accepted P-0202/);
  assert.strictEqual(pay('P-0202').status, 'confirmed');
  await assert.rejects(adminApprovalsDecide(as('owner', { step: 'confirm', keys: Array.from({ length: 11 }, (_, i) => `undo:P-${5000 + i}`) })), /At most 10 that change money/);
});

/* ---------------- payments recorded twice ---------------- */

test('undoStep: what a press does, for every admin, setting off and on', () => {
  const p = { no: 'P-0202', bp: 'BP-0042', recordedBy: 'rec@test.local', robotUndo: { copyOf: 'P-0201' } }, who = (n, x) => ({ email: `${n}@test.local`, name: `Admin ${n}`, role: 'full', ...x });
  const acc = (n) => ({ ...p, robotUndo: { ...p.robotUndo, accepted: { by: `Admin ${n}`, byEmail: `${n}@test.local` } } });
  const boss = 'owner@test.local', s = (x, a) => { const r = undoStep(x, a, boss); return [r.step, !!r.block, r.alone]; };
  assert.deepStrictEqual(s(p, who('a')), ['accept', false, false]);
  assert.deepStrictEqual(s(p, OWNER), ['accept', false, false], 'the setting off: a super admin too');
  assert.deepStrictEqual(s(acc('a'), who('a')), ['undo', true, false]);
  assert.deepStrictEqual(s(acc('a'), who('b')), ['undo', false, false]);
  assert.deepStrictEqual(s(acc('a'), OWNER), ['undo', true, false], 'Claude works for them');
  assert.deepStrictEqual(s(acc('a'), who('rec')), ['undo', true, false], 'recorded it');
  assert.deepStrictEqual(s(p, who('b', { alone: true })), ['accept', false, false], 'alone counts only for a super admin');
  assert.deepStrictEqual([s(p, ALONE), s(acc('owner'), ALONE), s(acc('a'), ALONE)], [['undo', false, true], ['undo', false, true], ['undo', false, true]]);
  assert.deepStrictEqual(s(p, { ...ALONE, bp: 'BP-0042' }), ['undo', true, true], 'own membership: never');
  assert.deepStrictEqual(s({ ...p, robotUndo: { copyOf: 'P-0201', dismissed: { by: 'x' } } }, ALONE)[1], true);
});

test('To do: one normal full admin never undoes a copy, however often or however it is called; a different one does; Approvals agrees', async () => {
  world();
  const call = (who, extra = {}) => adminUndoRobotCopies(as(who, { nos: ['P-0202'], ...extra }));
  const agreed = (step, x = {}) => ({ 'P-0202': { step, copyOf: 'P-0201', acceptedAt: new Date(pay('P-0202').robotUndo.accepted.at).getTime(), ...x } });
  assert.deepStrictEqual((await call('a')).accepted, ['P-0202']);
  for (const extra of [{}, { expect: agreed('undo') }, { alone: true, two: true }, { expect: agreed('accept') }, { expect: { 'P-0202': 'undo' } }]) { const r = await call('a', extra); assert.deepStrictEqual([r.done, r.failed], [[], ['P-0202']], JSON.stringify(extra)); }
  assert.strictEqual(pay('P-0202').status, 'confirmed');
  // The same accept in Approvals: waiting for somebody else for a, to confirm for b.
  assert.strictEqual(row(await rowsOf('a'), 'undo:P-0202').state, 'yours');
  assert.strictEqual(row(await rowsOf('b'), 'undo:P-0202').tick, 'confirm');
  const mine = (await adminDoubles(as('a', {}))).copies[0], theirs = (await adminDoubles(as('b', {}))).copies[0];
  assert.deepStrictEqual([mine.step, !!mine.notYou, mine.accepted.you], ['undo', true, true]);
  assert.deepStrictEqual([theirs.step, theirs.notYou, theirs.accepted.by, theirs.accepted.you], ['undo', '', 'Admin a', false]);
  assert.ok(!JSON.stringify(theirs).includes('@'), 'never an email');
  // What b agreed to must still be what happens: "Accept" on an older page never undoes it.
  assert.match((await call('b', { expect: agreed('accept') })).results[0].error, /changed a moment ago/);
  // 2.89.1: nor for another accept than the one they saw, or a copy of another payment.
  for (const x of [{ acceptedAt: 1 }, { acceptedAt: 0 }, { copyOf: 'P-0301' }, { copyOf: undefined }]) assert.match((await call('b', { expect: agreed('undo', x) })).results[0].error, /changed a moment ago/, JSON.stringify(x));
  assert.strictEqual(pay('P-0202').status, 'confirmed');
  assert.deepStrictEqual((await call('b', { expect: agreed('undo') })).done, ['P-0202']);
  assert.deepStrictEqual([pay('P-0202').status, pay('P-0202').undoneAlone, alonelogs().length], ['undone', undefined, 0]);
});

test('2.89.1: the suggestion changes to a copy of another payment between the read and the save: nothing is accepted or undone', async () => {
  for (const [who, step] of [['a', 'accept'], ['owner', 'undo']]) {
    world(); if (step === 'undo') on();
    docs[`${S}/payments/P-0203`] = conf('P-0203', 'BP-0042', { recordedBy: 'rec@test.local' });
    const dry = (await adminUndoRobotCopies(as(who, { nos: ['P-0202'], dryRun: true }))).results[0];
    assert.deepStrictEqual([dry.step, dry.copyOf, dry.acceptedAt], [step, 'P-0201', 0]);
    // Claude suggests it again, as a copy of P-0203, just before this press is saved.
    const inner = env.db.runTransaction; let once = true;
    env.db.runTransaction = async (fn) => { if (once) { once = false; docs[`${S}/payments/P-0202`].robotUndo = { ...pay('P-0202').robotUndo, copyOf: 'P-0203' }; } return inner(fn); };
    const r = await adminUndoRobotCopies(as(who, { nos: ['P-0202'], expect: { 'P-0202': { step: dry.step, copyOf: dry.copyOf, acceptedAt: dry.acceptedAt } } }));
    assert.ok(!once);
    assert.deepStrictEqual([r.done, r.accepted, r.failed], [[], [], ['P-0202']], step);
    assert.match(r.results[0].error, /changed a moment ago/);
    assert.deepStrictEqual([pay('P-0202').status, pay('P-0202').robotUndo.accepted], ['confirmed', undefined]);
  }
  assert.match(src('web/admin/copies.js'), /step: r\.step \|\| 'undo', copyOf: r\.copyOf, acceptedAt: r\.acceptedAt \|\| 0/);
});

test('2.89.1: a pair decided "Both are real" is in neither Approvals nor To do, so the line never says "counted below" for it', async () => {
  world();
  assert.deepStrictEqual([(await adminDoubles(as('a', {}))).copies.length, !!row(await rowsOf('a'), 'undo:P-0202')], [1, true]);
  docs[`${S}/doubleChecks/P-0201+P-0202`] = { key: 'P-0201+P-0202', pair: ['P-0201', 'P-0202'], bp: 'BP-0042', decision: 'both-real', by: 'Admin b', at: new Date() };
  const r = await rowsOf('a');
  assert.deepStrictEqual([(await adminDoubles(as('a', {}))).copies.length, !!row(r, 'undo:P-0202'), r.counts.below.n], [0, false, 0]);
  // Claude's note alone decides nothing.
  docs[`${S}/doubleChecks/P-0201+P-0202`] = { key: 'P-0201+P-0202', pair: ['P-0201', 'P-0202'], robotNote: { text: 'x' } };
  assert.ok(row(await rowsOf('a'), 'undo:P-0202'));
});

test('To do: accepted in Approvals counts here; the super admin alone only while on, and it is marked', async () => {
  world();
  await adminApprovalsDecide(as('a', { step: 'accept', keys: ['undo:P-0202'] }));
  assert.deepStrictEqual((await adminUndoRobotCopies(as('b', { nos: ['P-0202'] }))).done, ['P-0202']);
  world();
  assert.deepStrictEqual((await adminUndoRobotCopies(as('owner', { nos: ['P-0202'] }))).accepted, ['P-0202'], 'off: two, like everyone');
  world(); on();
  const c = (await adminDoubles(as('owner', {}))).copies[0];
  assert.deepStrictEqual([c.step, c.notYou, c.alone], ['undo', '', true]);
  assert.deepStrictEqual((await adminUndoRobotCopies(as('a', { nos: ['P-0202'] }))).accepted, ['P-0202'], 'a normal admin still only accepts');
  const r = await adminUndoRobotCopies(as('owner', { nos: ['P-0202'] }));
  assert.deepStrictEqual([r.done, r.results[0].alone], [['P-0202'], true]);
  assert.deepStrictEqual([pay('P-0202').undoneByEmail, pay('P-0202').undoneAlone.byEmail], ['owner@test.local', 'owner@test.local']);
  assert.match(logs('Payment undone').at(-1).details, new RegExp(ALONE_WORDS));
});

test('the words of the card: what the press does, and what happened', () => {
  assert.deepStrictEqual([copiesLabel(2, 0), copiesLabel(0, 3), copiesLabel(1, 2), copiesLabel(0, 0)], ['Accept 2: a second admin confirms', 'Undo 3 ticked', 'Accept 1 and undo 2', 'Accept or undo the ticked ones']);
  assert.match(copyDryText({ ok: true, no: 'P-0202', bp: 'BP-0042', amount: 75, owes: [], step: 'accept' }), /^You accept it now; nothing changes until a different full admin confirms it\. Then: R75 comes out/);
  assert.match(copyDryText({ ok: true, no: 'P-0202', amount: 75, step: 'undo', notYou: 'You accepted P-0202.' }), /left out: You accepted P-0202/);
  const r = copyResults([{ no: 'P-0202', ok: true, accepted: true }, { no: 'P-0203', ok: true, owes: [] }, { no: 'P-0204', ok: false, error: 'No.' }]);
  assert.deepStrictEqual([r.accepted, r.done, r.failed, r.summary], [1, 1, 1, '1 accepted: a second admin confirms. 1 undone. 1 not done: see why below.']);
  assert.match(r.lines[0].text, /P-0202 accepted\. Not undone yet/);
});

/* ---------------- fixes and cellphone changes ---------------- */

test('fixes: the super admin approves their own ask only while on, still in two steps; the four kinds never', async () => {
  world();
  const q = await adminUndoPayment(as('owner', { no: 'P-0202', reason: 'Recorded for the wrong member' }));
  assert.ok(q.waiting);
  await assert.rejects(adminFixDecide(as('owner', { no: q.no, decision: 'confirmed' })), /You asked for this yourself/);
  on();
  assert.strictEqual(pay('P-0202').status, 'confirmed', 'asking changed nothing');
  assert.ok((await adminFixDecide(as('owner', { no: q.no, decision: 'confirmed' }))).done);
  const f = docs[`${S}/fixes/${q.no}`];
  assert.deepStrictEqual([pay('P-0202').status, f.status, f.alone.byEmail], ['undone', 'done', 'owner@test.local']);
  assert.match(logs('Approved a fix').at(-1).details, new RegExp(`${ALONE_WORDS}$`));
  for (const kind of TWO_ADMIN_FIXES) {
    const x = { kind, status: 'to-check', askedByEmail: 'owner@test.local', at: new Date() }, never = ALONE_NOT.fixes.includes(kind);
    assert.strictEqual(!!approveBlock(x, ALONE), never, kind);
    assert.ok(approveBlock(x, OWNER), `${kind}: off`);
    assert.ok(approveBlock({ ...x, askedByEmail: 'a@test.local' }, { email: 'a@test.local', role: 'full', alone: true }), `${kind}: never a normal admin`);
  }
  for (const kind of ALONE_NOT.fixes) {
    const r = await askFix(SID, ALONE, { kind, data: {}, key: `k-${kind}`, summary: kind, reason: 'Made-up reason' });
    assert.match(r.note, /a different full admin approves it/, kind);
    await assert.rejects(adminFixDecide(as('owner', { no: r.no, decision: 'confirmed' })), /You asked for this yourself/, kind);
  }
});

test('a fix another admin asked for and the super admin approves has no alone mark', async () => {
  world(); on();
  const q = await adminUndoPayment(as('a', { no: 'P-0202', reason: 'Recorded for the wrong member' }));
  await adminFixDecide(as('owner', { no: q.no, decision: 'confirmed' }));
  assert.deepStrictEqual([docs[`${S}/fixes/${q.no}`].status, docs[`${S}/fixes/${q.no}`].alone, alonelogs().length], ['done', undefined, 0]);
});

test('a cellphone change: refused for the asker while off, confirmed alone while on, with the mark', async () => {
  world(); docs[`${S}/members/BP-0050`].cell = '0820000000';
  const m = structuredClone(docs[`${S}/members/BP-0050`]);
  const r = await askCellChange(SID, OWNER, m, { who: 'main', to: '0821111111' });
  await assert.rejects(adminCellDecide(as('owner', { no: r.no, decision: 'confirmed' })), /You asked for this change yourself/);
  on();
  await adminCellDecide(as('owner', { no: r.no, decision: 'confirmed' }));
  const c = docs[`${S}/cellChanges/${r.no}`];
  assert.deepStrictEqual([c.status, c.alone.byEmail, docs[`${S}/members/BP-0050`].cell], ['confirmed', 'owner@test.local', '0821111111']);
  assert.match(logs('Changed a cellphone number').at(-1).details, new RegExp(`${ALONE_WORDS}$`));
});

/* ---------------- the counts on the site ---------------- */

test('To do: what the super admin asked for is theirs to confirm while on, and with another admin while off; the four kinds stay', () => {
  const me = 'owner@test.local';
  const todo = { payments: [], fixes: [{ kind: 'moveLine', askedByEmail: me }, { kind: 'overBanked', askedByEmail: me }, { kind: 'moveLine', askedByEmail: 'a@test.local' }], cells: [{ askedByEmail: me }],
    copies: [{ no: 'P-1', notYou: '' }, { no: 'P-2', notYou: 'You accepted P-2.' }] };
  const second = (alone) => todoRows(todo, {}, true, me, { alone }).find((r) => r.key === 'second').n;
  assert.deepStrictEqual([second(false), second(true), second(undefined)], [1, 3, 1]);
  assert.deepStrictEqual([waitingForOther(todo, me), waitingForOther(todo, me, true)], [3, 1]);
  assert.strictEqual(todoRows(todo, {}, true, me, {}).find((r) => r.parts.copies !== undefined).parts.copies, 1, 'not the one that waits for somebody else');
  assert.ok(asksOther({ kind: 'kinTakeover', askedByEmail: me }, me, true, true));
  const pays = [{ status: 'to-check', amount: 75, recordedBy: me }];
  assert.deepStrictEqual([waitingMine(pays, me).n, waitingMine(pays, me, true).n], [1, 0]);
});
