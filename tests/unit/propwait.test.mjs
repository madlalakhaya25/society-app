// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.85.2, Claude's proposals in To do: the counts and who sees the line (web/admin/propwait.js, pure), the card's words for an admin who
// can never confirm, and the owner's decision of 25 Dec 2026: a super admin Claude works for may be the second admin (B), with a reason
// and the tick, held responsible; nothing else is lifted (proposals.js, claim.js, adminproposals.js on the small in-memory store).
// Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import { adminProposalAdd, adminProposals, adminProposalOpen, adminProposalDecide } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { confirmBlock, overrideTopUp } from '../../supabase/functions/api/lib/claim.js';
import { weekNumbers, weekText } from '../../supabase/functions/api/lib/week.js';
import { proposalsWaiting, proposalsLine, mayOpen, cantConfirmText, OVERRIDE_MIN, OVERRIDE_TICK, overrideProblem } from '../../web/admin/propwait.js';
import { PROOF } from './evidence.mjs';

/* ---------------- the line in To do (pure) ---------------- */

test('To do counts only what this admin may do: proposed and mayAccept yes, accepted and mayConfirm yes', () => {
  const list = [
    { statusNow: 'proposed', mayAccept: 'yes' }, { statusNow: 'proposed', mayAccept: 'Q-0002 is about your own membership.' },
    { statusNow: 'accepted', mayConfirm: 'yes' }, { statusNow: 'accepted', mayConfirm: 'yes' }, { statusNow: 'accepted', mayConfirm: 'You accepted Q-0005. A different full admin must confirm it.' },
    { statusNow: 'expired', mayAccept: '', mayConfirm: '' }, { statusNow: 'confirmed', mayConfirm: '' }, null,
    { statusNow: 'proposed', mayConfirm: 'yes' }, // the wrong step: not counted
  ];
  assert.deepStrictEqual(proposalsWaiting(list), { accept: 1, confirm: 2, n: 3 });
  assert.deepStrictEqual(proposalsWaiting(undefined), { accept: 0, confirm: 0, n: 0 });
  assert.deepStrictEqual(proposalsLine(proposalsWaiting(list), true), { label: "Claude's proposals: 3 wait for you", sub: '1 to accept · 2 to confirm', n: 3 });
  assert.deepStrictEqual(proposalsLine({ accept: 0, confirm: 1, n: 1 }, true), { label: "Claude's proposals: 1 waits for you", sub: '1 to confirm', n: 1 });
  assert.deepStrictEqual(proposalsLine({ accept: 2, confirm: 0, n: 2 }, true), { label: "Claude's proposals: 2 wait for you", sub: '2 to accept', n: 2 });
});

test('who sees the line: full admins with something to do; a limited admin, or one who can act on none, sees nothing', () => {
  const w = { accept: 1, confirm: 1, n: 2 };
  assert.strictEqual(proposalsLine(w, false), null, 'a limited admin');
  assert.strictEqual(proposalsLine({ accept: 0, confirm: 0, n: 0 }, true), null, 'nothing this admin may do');
  assert.strictEqual(proposalsLine(null, true), null, 'not read yet, or the read failed');
  // Only blocks for this admin: nothing counted, nothing shown.
  const mine = proposalsWaiting([{ statusNow: 'accepted', mayConfirm: 'You recorded or added what Q-0001 corrects. A different full admin must confirm it.' }]);
  assert.strictEqual(proposalsLine(mine, true), null);
});

test('the card: no Open buttons for an admin who could never confirm it; the words keep the server reason', () => {
  assert.strictEqual(mayOpen({ statusNow: 'accepted', mayConfirm: 'yes' }), true);
  assert.strictEqual(mayOpen({ statusNow: 'accepted', mayConfirm: 'You recorded or added what Q-0001 corrects. A different full admin must confirm it.' }), false);
  assert.strictEqual(mayOpen({ statusNow: 'proposed', mayConfirm: '' }), false);
  assert.strictEqual(cantConfirmText('You recorded or added what Q-0001 corrects. A different full admin must confirm it.', true),
    "Waiting for a second admin: another full admin opens the slip and the bank line on their own phone and taps Confirm. You can't confirm this one because you recorded or added what Q-0001 corrects. A different full admin must confirm it.");
  assert.match(cantConfirmText('Claude works for you, so you can accept its proposals but never confirm them. A different full admin confirms Q-0001.', false),
    /opens the bank line on their own phone and taps Confirm\. You can't confirm this one because Claude works for you, so/);
  assert.match(cantConfirmText('Q-0001 is about your own membership. A different admin must confirm it.', false), /because Q-0001 is about your own membership/);
});

/* ---------------- a super admin as B (the owner, 25 Dec 2026) ---------------- */

test('the page and the server use the same words and the same 10 letters for the reason and the tick', () => {
  assert.strictEqual(OVERRIDE_MIN, P.OVERRIDE_MIN);
  assert.strictEqual(OVERRIDE_TICK, P.OVERRIDE_TICK);
  assert.strictEqual(OVERRIDE_TICK, 'I confirm this myself and am responsible for it');
  const sup = { email: 'owner@test.local', role: 'full', super: true };
  for (const [why, own] of [['', true], ['too short', true], ['1234567890 !!', true], ['the third admin is off sick', false], ['the third admin is off sick', true]]) {
    assert.strictEqual(overrideProblem(why, own), P.overrideBlock(sup, { why, own }), `${why} ${own}`);
  }
  assert.strictEqual(P.overrideBlock(sup, { why: 'the third admin is off sick', own: true }), '');
  assert.match(P.overrideBlock({ email: 'b@test.local', role: 'full' }, { why: 'the third admin is off sick', own: true }), /Only a super admin/);
  assert.match(P.overrideBlock({ robot: true }, { why: 'the third admin is off sick', own: true }), /Claude \(the robot\) cannot do this/);
  assert.strictEqual(P.overrideAction('Admin owner'), 'Confirmed by super admin Admin owner as second admin (held responsible)');
});

test('confirmBlock: override lifts only "Claude works for you", and only for a super admin', () => {
  const who = (n, extra) => ({ email: `${n}@test.local`, name: `Admin ${n}`, role: 'full', ...extra });
  const acc = { no: 'Q-0001', kind: 'setAmount', status: 'accepted', target: { payNo: 'P-0101', bp: 'BP-0001' }, accepted: { byEmail: 'a@test.local' },
    opened: [{ email: 'owner@test.local', line: 1, slip: 1 }, { email: 'a@test.local', line: 1, slip: 1 }, { email: 'boss@test.local', line: 1, slip: 1 }] };
  const ctx = { bosses: ['owner@test.local', 'boss@test.local'], recorders: ['rec@test.local'], needSlip: true };
  const owner = who('owner', { super: true });
  assert.match(P.confirmBlock(acc, owner, ctx), /Claude works for you/);
  assert.strictEqual(P.confirmBlock(acc, owner, { ...ctx, override: true }), '');
  assert.strictEqual(P.mayOverride(acc, owner, ctx), true);
  // A full admin Claude works for who is not a super admin: refused, override or not.
  assert.match(P.confirmBlock(acc, who('boss'), { ...ctx, override: true }), /Claude works for you/);
  assert.strictEqual(P.mayOverride(acc, who('boss'), ctx), false);
  // A is still refused.
  assert.match(P.confirmBlock({ ...acc, accepted: { byEmail: 'owner@test.local' } }, owner, { ...ctx, override: true }), /You accepted Q-0001/);
  assert.strictEqual(P.mayOverride({ ...acc, accepted: { byEmail: 'owner@test.local' } }, owner, ctx), false);
  // The recorder is still refused.
  assert.match(P.confirmBlock(acc, owner, { ...ctx, recorders: ['owner@test.local'], override: true }), /You recorded or added what Q-0001 corrects/);
  assert.strictEqual(P.mayOverride(acc, owner, { ...ctx, recorders: ['owner@test.local'] }), false);
  // Their own membership, and opening first, still hold.
  assert.match(P.confirmBlock(acc, who('owner', { super: true, bp: 'BP-0001' }), { ...ctx, override: true }), /your own membership/);
  assert.match(P.confirmBlock({ ...acc, opened: [] }, owner, { ...ctx, override: true }), /Open the slip and the bank line on the card first/);
  // An admin with nothing stopping them needs no override.
  assert.strictEqual(P.mayOverride(acc, who('b'), ctx), false);
});

test("Claude's top-ups in To do: a super admin passes only \"Claude suggested this top-up for you\" (both claim.js copies are the same)", () => {
  const tu = { no: 'P-0201', topUpOf: 'P-0101', status: 'to-check', recordedBy: 'a@test.local', topUp: { suggestedByEmail: 'owner@test.local' } };
  assert.match(confirmBlock('owner@test.local', tu), /Claude suggested this top-up for you/);
  assert.strictEqual(confirmBlock('owner@test.local', tu, { override: true }), '');
  assert.strictEqual(overrideTopUp('owner@test.local', tu, true), true);
  assert.strictEqual(overrideTopUp('owner@test.local', tu, false), false, 'not a super admin');
  assert.strictEqual(overrideTopUp('b@test.local', tu, true), false, 'nothing to lift');
  // The admin who asked for it (A) is still refused.
  assert.match(confirmBlock('owner@test.local', { ...tu, recordedBy: 'owner@test.local' }, { override: true }), /You asked for this top-up/);
  assert.strictEqual(overrideTopUp('owner@test.local', { ...tu, recordedBy: 'owner@test.local' }, true), false);
  // A top-up Claude proposed: who recorded the first payment is still refused, and the bank line is still opened first.
  const prop = { ...tu, topUp: { ...tu.topUp, proposal: 'Q-0003', origBy: ['owner@test.local'] } };
  assert.strictEqual(overrideTopUp('owner@test.local', prop, true), false);
  assert.match(confirmBlock('owner@test.local', prop, { override: true, opened: [{ email: 'owner@test.local', line: 1, slip: 1 }] }), /You recorded or added what this top-up corrects/);
  const prop2 = { ...tu, topUp: { ...tu.topUp, proposal: 'Q-0003', origBy: ['rec@test.local'] } };
  assert.strictEqual(overrideTopUp('owner@test.local', prop2, true), true);
  assert.match(confirmBlock('owner@test.local', prop2, { override: true, opened: [] }), /Open the bank line on this top-up first/);
});

/* ---------------- the whole way, on the store ---------------- */

const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const KEY = 'L0123456789abcdef';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const REASON = 'bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150';
const WHY = 'the third admin is off sick today';
let docs;
const prop = (no) => docs[`${S}/proposals/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
function world({ recordedBy = 'rec@test.local' } = {}) {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/private/proposals`]: { on: true },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, openedAt: t('2026-11-20') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 75, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/members/BP-0009`]: { bp: 'BP-0009', name: 'Own', surname: 'Er', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 0, creditLog: [], calls: {} },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', source: 'statement', recordedBy,
      decidedBy: 'Admin a', decidedByEmail: 'a@test.local', decidedAt: t('2026-12-04'), applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
  };
  env.db = memDb(docs);
  env.files = { signedUrl: async (p) => `https://files.invalid/${encodeURIComponent(p)}`, upload: async () => {} };
}
const propose = () => adminProposalAdd(robot({ kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON }));
const waiting = async (who) => proposalsWaiting((await adminProposals(as(who, { op: 'waiting' }))).list);
const confirmAs = (who, override) => adminProposalDecide(as(who, { step: 'confirm', no: 'Q-0001', ...(override ? { override } : {}) }));

test('op waiting: each admin is counted only for what they may do; nothing but statuses and reasons is sent', async () => {
  world();
  await propose();
  for (const who of ['owner', 'a', 'b', 'rec']) assert.deepStrictEqual(await waiting(who), { accept: 1, confirm: 0, n: 1 }, who);
  await assert.rejects(adminProposals(as('look', { op: 'waiting' })), { code: 'permission-denied' });
  await adminProposalDecide(as('a', { step: 'accept', no: 'Q-0001' }));
  assert.deepStrictEqual(await waiting('a'), { accept: 0, confirm: 0, n: 0 }, 'A never confirms');
  assert.deepStrictEqual(await waiting('rec'), { accept: 0, confirm: 0, n: 0 }, 'the recorder never confirms');
  assert.deepStrictEqual(await waiting('b'), { accept: 0, confirm: 1, n: 1 }, 'before opening: they may, once they open');
  assert.deepStrictEqual(await waiting('owner'), { accept: 0, confirm: 1, n: 1 }, 'a super admin Claude works for, with a reason');
  const row = (await adminProposals(as('owner', { op: 'waiting' }))).list[0];
  assert.deepStrictEqual(Object.keys(row).sort(), ['mayAccept', 'mayConfirm', 'statusNow']);
  // The page's list says the same, and which card asks for the reason and the tick.
  const full = (await adminProposals(as('owner', {}))).list.find((p) => p.no === 'Q-0001');
  assert.strictEqual(full.mayConfirm, 'yes');
  assert.strictEqual(full.mayOverride, true);
  assert.strictEqual((await adminProposals(as('b', {}))).list.find((p) => p.no === 'Q-0001').mayOverride, undefined);
  assert.match((await adminProposals(as('rec', {}))).list.find((p) => p.no === 'Q-0001').mayConfirm, /You recorded or added what Q-0001 corrects/);
  // Switched off: frozen, so not counted.
  docs[`${S}/private/proposals`] = { on: false };
  assert.deepStrictEqual(await waiting('b'), { accept: 0, confirm: 0, n: 0 });
});

test('a super admin Claude works for confirms as B with a reason and the tick; it is kept, logged and counted in This week', async () => {
  world();
  await propose();
  await adminProposalDecide(as('a', { step: 'accept', no: 'Q-0001' }));
  await assert.rejects(confirmAs('owner'), /Claude works for you, so you can accept its proposals but never confirm them/);
  await assert.rejects(confirmAs('owner', { why: 'sick', own: true }), /at least 10 letters/, 'a missing or short reason');
  await assert.rejects(confirmAs('owner', { why: '', own: true }), /at least 10 letters/);
  await assert.rejects(confirmAs('owner', { why: WHY, own: false }), /Tick "I confirm this myself and am responsible for it"/);
  await assert.rejects(confirmAs('b', { why: WHY, own: true }), /Only a super admin/, 'a full admin who is not a super admin');
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', nos: ['Q-0001', 'Q-0002'], override: { why: WHY, own: true } })), /one at a time/);
  await assert.rejects(confirmAs('owner', { why: WHY, own: true }), /Open the bank line on the card first/, 'B still opens the line first');
  assert.strictEqual(prop('Q-0001').status, 'accepted');
  await adminProposalOpen(as('owner', { no: 'Q-0001', what: 'line' }));
  const done = await confirmAs('owner', { why: WHY, own: true });
  assert.strictEqual(done.results[0].status, 'confirmed');
  const c = prop('Q-0001').confirmed;
  assert.strictEqual(c.by, 'Admin owner');
  assert.deepStrictEqual({ by: c.override.by, email: c.override.email, why: c.override.why }, { by: 'Admin owner', email: 'owner@test.local', why: WHY });
  assert.ok(c.override.at);
  const line = logs('Confirmed by super admin Admin owner as second admin (held responsible)');
  assert.strictEqual(line.length, 1);
  assert.match(line[0].details, /^Q-0001 P-0101 BP-0001: R150 to R75 .*\. Accepted by Admin a\. Claude works for them\. Why: the third admin is off sick today$/);
  assert.strictEqual(logs("Confirmed Claude's proposal").length, 0);
  assert.strictEqual(docs[`${S}/payments/P-0101`].amount, 75);
  const w = weekNumbers({ proposals: [prop('Q-0001')], payments: [{ no: 'P-0201', status: 'confirmed', override: { at: new Date() } }, { no: 'P-0202', status: 'confirmed' }], now: Date.now() });
  assert.strictEqual(w.overrides, 2);
  assert.match(weekText(w, 'Demo'), /Confirmed by a super admin as second admin \(held responsible\): 2\./);
  assert.ok(!/held responsible/.test(weekText({ ...w, overrides: 0 }, 'Demo')));
});

test('a super admin who accepted it (A), or recorded what it corrects, is still refused with a reason', async () => {
  world();
  await propose();
  await adminProposalDecide(as('owner', { step: 'accept', no: 'Q-0001' }));
  await adminProposalOpen(as('owner', { no: 'Q-0001', what: 'line' }));
  await assert.rejects(confirmAs('owner', { why: WHY, own: true }), /You accepted Q-0001/);
  assert.strictEqual(prop('Q-0001').status, 'accepted');

  world({ recordedBy: 'owner@test.local' });
  await propose();
  await adminProposalDecide(as('a', { step: 'accept', no: 'Q-0001' }));
  await adminProposalOpen(as('owner', { no: 'Q-0001', what: 'line' }));
  await assert.rejects(confirmAs('owner', { why: WHY, own: true }), /You recorded or added what Q-0001 corrects/);
  assert.deepStrictEqual(await waiting('owner'), { accept: 0, confirm: 0, n: 0 });
  assert.strictEqual(prop('Q-0001').status, 'accepted');
  assert.strictEqual(logs('Confirmed by super admin Admin owner as second admin (held responsible)').length, 0);
});
