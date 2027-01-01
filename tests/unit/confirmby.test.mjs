// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.103.0: "Who confirms payments" (confirmby.js; the owner's yes of 27 Dec 2026: for now only a super admin) and a deputy (admin.js
// adminSetDeputy). Every way a payment becomes confirmed is refused for another full admin while it is on; recording, rejecting and other
// work go on; Claude never switches it. A deputy waits 48 hours, never pauses a family's payout, and never becomes the admin Claude works
// for. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as C from '../../supabase/functions/api/lib/confirmby.js';
import { ROBOT_EMAIL, ROBOT_ACTIONS, robotMay, bossOf } from '../../supabase/functions/api/lib/robot.js';
import { ACTION_NAMES } from '../../supabase/functions/api/lib/app.js';
import { adminSetConfirmBy, adminSetSuperAlone } from '../../supabase/functions/api/lib/adminsuper.js';
import { adminSetAdmin, adminSetDeputy, adminRecordCash } from '../../supabase/functions/api/lib/admin.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminStopChange, adminConfirmChange, applyIfDue, checkNoWaitingChange, describe, pausesPayouts, superFields } from '../../supabase/functions/api/lib/guard.js';
import { asAdmin } from '../../supabase/functions/api/lib/adminauth.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import { waitText } from '../../web/admin/waitfor.js';
import { adminWord, deputyStep, DEPUTY_MAY } from '../../web/admin/adminux.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const as = (who, data = {}) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
let docs;
const A = (n) => docs[`${S}/admins/${n}@test.local`], pay = (no) => docs[`${S}/payments/${no}`];
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const waiting = (no, extra = {}) => ({ no, bp: 'BP-0050', member: 'Third Pretend', amount: 75, items: ['L-0002'], paidOn: '2026-12-11', status: 'to-check', receivedAt: t('2026-12-11T08:00:00Z'), ...extra });
/** owner: owner and super admin (own membership BP-0009). a, b: full admins. look: limited. BP-0050 owes L-0002. */
function world(soc = {}) {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1', owners: ['owner@test.local'], ...soc },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/a@test.local`]: adm('a'), [`${S}/admins/b@test.local`]: adm('b'), [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [] }, [`${S}/private/counters`]: { nextPay: 900 },
    [`${S}/calls/L-0002`]: { id: 'L-0002', open: true, amount: 75, openedAt: t('2026-12-10') },
    ...Object.fromEntries(['BP-0050', 'BP-0051', 'BP-0052'].map((bp) => [`${S}/members/${bp}`, { bp, name: `Made${bp.slice(-1)}`, surname: 'Pretend', status: 'active', regFee: { status: 'paid' }, credit: 0, calls: {}, family: [] }])),
    [`${S}/payments/P-0501`]: waiting('P-0501'), [`${S}/payments/P-0502`]: waiting('P-0502', { amount: 80, items: [], recordedBy: 'a@test.local' }),
  };
  env.db = memDb(docs);
  env.files = { signedUrl: async () => 'https://files.invalid/x', upload: async () => {} };
}
const SUPER = { confirmBy: 'super' };
const decide = (who, no, decision = 'confirmed', extra = {}) => adminDecidePayment(as(who, { no, decision, ...extra }));

/* ---------------- the rule ---------------- */

test('only exactly "super" switches it on; it stops every full admin who is not a super admin, and nobody else', () => {
  for (const s of [null, undefined, {}, { confirmBy: 'two' }, { confirmBy: '' }, { confirmBy: true }, { confirmBy: { to: 'super' } }]) assert.strictEqual(C.superOnly(s), false, JSON.stringify(s));
  assert.strictEqual(C.superOnly(SUPER), true);
  const full = { email: 'a@test.local', role: 'full' }, sup = { ...full, super: true };
  assert.strictEqual(C.SUPER_ONLY, 'For now only a super admin confirms payments. You can still record and reject.');
  assert.strictEqual(C.confirmByBlock({}, full), '');
  assert.strictEqual(C.confirmByBlock(SUPER, sup), '');
  for (const x of [full, null, { ...sup, super: 'yes' }, { ...sup, role: 'limited' }, { ...sup, role: 'robot', robot: true }, { ...sup, via: 'Claude (robot)' }]) assert.strictEqual(C.confirmByBlock(SUPER, x), C.SUPER_ONLY, JSON.stringify(x));
  // Fixes: only a kind that makes a payment confirmed.
  assert.strictEqual(C.confirmFixBlock(SUPER, full, 'restorePayment'), C.SUPER_ONLY);
  for (const k of ['undoPayment', 'overBanked', 'moveLine', 'stopCall', 'kinTakeover', 'tieLines', '']) assert.strictEqual(C.confirmFixBlock(SUPER, full, k), '', k);
});

test('nobody can confirm: said before it is switched on, and on a payment\'s card', () => {
  const owner = adm('owner', { super: true, bp: 'BP-0009' }), dep = adm('dep', { super: true, deputy: { by: 'Admin owner' }, bp: 'BP-0042' }), a = adm('a');
  const alone = { ...SUPER, superAlone: { on: true } };
  assert.match(C.stuckWarn({}, [owner, a]), /^Admin owner is the only super admin, and "Super admin confirms alone" is off/);
  assert.strictEqual(C.stuckWarn({ superAlone: { on: true } }, [owner, a]), '');
  assert.match(C.stuckWarn({ superAlone: { on: true } }, [adm('owner', { super: true }), a]), /only super admin/, 'alone does not work for them: own membership not known');
  assert.strictEqual(C.stuckWarn({}, [owner, dep, a]), '');
  assert.match(C.stuckWarn({}, [a]), /There is no super admin/);
  const byOwner = waiting('P-1', { recordedBy: 'owner@test.local' });
  assert.strictEqual(C.nobodyFor(SUPER, [owner, a], byOwner), true);
  assert.strictEqual(C.nobodyFor({}, [owner, a], byOwner), false, 'the setting is off: another full admin confirms it');
  assert.strictEqual(C.nobodyFor(alone, [owner, a], byOwner), false);
  assert.strictEqual(C.nobodyFor(SUPER, [owner, dep, a], byOwner), false, 'the deputy confirms it');
  assert.strictEqual(C.nobodyFor(SUPER, [owner, a], waiting('P-2')), false);
  assert.strictEqual(C.nobodyFor(alone, [owner, a], waiting('P-3', { bp: 'BP-0009' })), true, 'their own membership, always');
  // Re-opened by the one, its amount set by another: the super admin may confirm it with a reason, so it is not stuck.
  const both = waiting('P-4', { reopened: { by: 'Admin owner', byEmail: 'owner@test.local', at: t('2026-12-10') }, amountFixedBy: { by: 'Admin a', byEmail: 'a@test.local', at: t('2026-12-11') } });
  assert.strictEqual(C.nobodyFor(SUPER, [owner, a], both), false);
});

/* ---------------- the switch ---------------- */

test('the switch: a super admin, a reason, known when it would leave payments stuck; logged; never Claude; members never read it', async () => {
  world();
  const on = (extra) => ({ to: 'super', reason: 'While we fix the records', ...extra });
  await assert.rejects(adminSetConfirmBy(as('a', on())), /Only a super admin can do this/);
  await assert.rejects(adminSetConfirmBy(as('look', on())), /Only full admins/);
  await assert.rejects(adminSetConfirmBy(robot(on({ known: true }))), /Claude \(the robot\) cannot do this/);
  await assert.rejects(adminSetConfirmBy(as('owner', { to: 'nobody', reason: 'xxxx' })), /Choose who confirms payments/);
  await assert.rejects(adminSetConfirmBy(as('owner', { to: 'super', known: true })), /Say why/);
  await assert.rejects(adminSetConfirmBy(as('owner', on({ known: true, reason: 'call 082 123 4567' }))), /9 or more digits/);
  await assert.rejects(adminSetConfirmBy(as('owner', on())), /the only super admin.*tick that you know this/s);
  assert.ok(!docs[S].confirmBy && !logs('Who confirms payments').length, 'nothing kept');
  assert.deepStrictEqual(await adminSetConfirmBy(as('owner', on({ known: true }))), { ok: true, to: 'super' });
  assert.deepStrictEqual([docs[S].confirmBy, docs[S].confirmBySet.by, docs[S].confirmBySet.why], ['super', 'Admin owner', 'While we fix the records']);
  await assert.rejects(adminSetConfirmBy(as('owner', on({ known: true }))), /already/);
  // Members never read it, admins do.
  const m = await read({ role: 'member', sid: SID, bp: 'BP-0050' }, { path: S });
  assert.ok(m.exists && !('confirmBy' in m.data) && !('confirmBySet' in m.data));
  assert.strictEqual((await read({ email: 'a@test.local', email_verified: true }, { path: S })).data.confirmBy, 'super');
  // Off again: one tap, no reason needed.
  await adminSetConfirmBy(as('owner', { to: 'two' }));
  assert.strictEqual(docs[S].confirmBy, 'two');
  assert.deepStrictEqual(logs('Who confirms payments').map((l) => l.details.slice(0, 7)), ['For now', 'As befo']);
  assert.ok(ACTION_NAMES.includes('adminSetConfirmBy') && ACTION_NAMES.includes('adminSetDeputy'));
  for (const f of ['adminSetConfirmBy', 'adminSetDeputy']) assert.ok(!ROBOT_ACTIONS.has(f) && !robotMay(f), f);
});

test('with "Super admin confirms alone" on, or a deputy, there is nothing to warn about', async () => {
  world();
  await adminSetSuperAlone(as('owner', { on: true, reason: 'balancing' }));
  assert.ok((await adminSetConfirmBy(as('owner', { to: 'super', reason: 'fixing' }))).ok);
  world(); Object.assign(A('b'), { super: true, deputy: { by: 'Admin owner' } });
  assert.ok((await adminSetConfirmBy(as('b', { to: 'super', reason: 'fixing' }))).ok, 'a deputy may switch it too');
});

/* ---------------- every way a payment becomes confirmed ---------------- */

test('To do (the slide, the key C, "Confirm the N on the statement"): refused for another full admin; rejecting and recording still work', async () => {
  world(SUPER);
  await assert.rejects(decide('a', 'P-0501'), { message: C.SUPER_ONLY });
  await assert.rejects(decide('a', 'P-0501', 'confirmed', { superWhy: 'both of us handled it' }), { message: C.SUPER_ONLY });
  await assert.rejects(decide('a', 'P-0501', 'confirmed', { override: { why: 'I am responsible for it', own: true } }), { message: C.SUPER_ONLY });
  await assert.rejects(decide('look', 'P-0501'), /Only full admins/);
  await assert.rejects(adminDecidePayment(robot({ no: 'P-0501', decision: 'confirmed' })), /Claude \(the robot\) cannot do this/);
  assert.strictEqual(pay('P-0501').status, 'to-check');
  await decide('owner', 'P-0501');
  assert.strictEqual(pay('P-0501').status, 'confirmed');
  await decide('b', 'P-0502', 'rejected');
  assert.strictEqual(pay('P-0502').status, 'rejected');
  const r = await adminRecordCash(as('a', { bp: 'BP-0051', amount: 75, paidOn: '2026-12-12' }));
  assert.strictEqual(pay(r.payNo).status, 'to-check');
  // The rules every admin has stay for the super admin: never what they recorded themselves.
  const own = await adminRecordCash(as('owner', { bp: 'BP-0052', amount: 75, paidOn: '2026-12-13' }));
  await assert.rejects(decide('owner', own.payNo), /You recorded this cash yourself/);
  // Off: another full admin confirms again.
  docs[S].confirmBy = 'two';
  await decide('b', own.payNo);
  assert.strictEqual(pay(own.payNo).status, 'confirmed');
});

test('Approvals: a waiting top-up is not offered to another full admin, and is refused', async () => {
  world(SUPER);
  docs[`${S}/payments/P-0601`] = { no: 'P-0601', bp: 'BP-0050', amount: 50, status: 'confirmed', items: [], paidOn: '2026-12-03', file: `${S}/payments/P-0601/slip.jpg`, recordedBy: 'owner@test.local', applied: { paid: [], credit: 50 }, receivedAt: t('2026-12-03') };
  docs[`${S}/payments/P-0602`] = waiting('P-0602', { amount: 25, items: ['ADV1'], paidOn: '2026-12-03', topUpOf: 'P-0601', topUp: { of: 'P-0601', total: 75, ofFile: `${S}/payments/P-0601/slip.jpg`, by: 'Admin a', byEmail: 'a@test.local', suggestedBy: 'Claude for Admin', suggestedByEmail: 'someone@test.local' }, recordedBy: 'a@test.local' });
  const row = async (who) => (await adminApprovals(as(who, {}))).rows.find((r) => r.key === 'tuw:P-0602');
  const b = await row('b');
  assert.deepStrictEqual([b.mayConfirm, b.tick, b.whyNot], [C.SUPER_ONLY, '', C.SUPER_ONLY]);
  assert.strictEqual((await row('owner')).mayConfirm, 'yes');
  await adminApprovalOpen(as('b', { key: 'tuw:P-0602' }));
  const r = await adminApprovalsDecide(as('b', { step: 'confirm', keys: ['tuw:P-0602'] }));
  assert.ok(JSON.stringify(r).includes(C.SUPER_ONLY), JSON.stringify(r));
  assert.strictEqual(pay('P-0602').status, 'to-check');
  await assert.rejects(decide('b', 'P-0602'), { message: C.SUPER_ONLY });
  docs[S].confirmBy = 'two';
  assert.strictEqual((await row('b')).mayConfirm, 'yes', 'as before when it is off');
});

test('a fix that restores a payment is refused at once and stays waiting; turning it down works; another fix is not touched', async () => {
  world(SUPER);
  const fix = (no, kind) => { docs[`${S}/fixes/${no}`] = { no, kind, label: 'Invented', summary: 's', reason: 'r', data: {}, key: `${kind}:x`, status: 'to-check', askedBy: 'Admin owner', askedByEmail: 'owner@test.local', askedSuper: true, at: new Date() }; };
  fix('F-0001', 'restorePayment'); fix('F-0002', 'overBanked');
  await assert.rejects(adminFixDecide(as('a', { no: 'F-0001', decision: 'confirmed' })), { message: C.SUPER_ONLY });
  await assert.rejects(adminFixDecide(as('a', { no: 'F-0001', decision: 'confirmed', again: true })), { message: C.SUPER_ONLY });
  assert.strictEqual(docs[`${S}/fixes/F-0001`].status, 'to-check');
  await adminFixDecide(as('a', { no: 'F-0001', decision: 'rejected', note: 'not the same' }));
  assert.strictEqual(docs[`${S}/fixes/F-0001`].status, 'rejected');
  // Paying a family more than the bank has shown: a family's money, so the setting never stops it (the fix itself says why it cannot run here).
  await assert.rejects(adminFixDecide(as('a', { no: 'F-0002', decision: 'confirmed' })), (e) => e.message !== C.SUPER_ONLY);
});

test('only these files write a decision; a new one that confirms a payment must use the guard', () => {
  const dir = new URL('../../supabase/functions/api/lib/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.js') && /tx\.\w+\([^\n]*status: (decision|'confirmed')|^\s+status: 'confirmed'/m.test(readFileSync(new URL(f, dir), 'utf8')));
  // Cellphone changes, credit, payer links, proposals and other money: not payments. adminpay.js and adminrestore.js: payments.
  for (const f of files) assert.ok(['admincells.js', 'admindoubles.js', 'adminhandkinds.js', 'adminpay.js', 'adminpayers.js', 'adminproposals.js', 'adminrestore.js', 'money.js'].includes(f), `${f} writes status confirmed: if it is a payment, use confirmby.js confirmByBlock and add it here`);
  assert.match(src('supabase/functions/api/lib/adminpay.js'), /const only = confirmByBlock\(society, admin\); if \(only\) fail\(only\);/);
  assert.match(src('supabase/functions/api/lib/fixes.js'), /const only = confirmFixBlock\(society, admin, first\.kind\); if \(only\) fail\(only\);/);
  // Families are never slowed: none of these files reads the setting.
  for (const f of ['payout.js', 'admincalls.js', 'adminfamily.js', 'kin.js', 'callstop.js', 'guard.js', 'banked.js', 'parts.js']) assert.ok(!/confirmBy|SUPER_ONLY/.test(src(`supabase/functions/api/lib/${f}`)), f);
});

/* ---------------- the deputy ---------------- */

const MAKE = { email: 'b@test.local', on: true };
const due = () => { docs[S].pendingChange.applyAtMs = Date.now() - 1000; };

test('a deputy: the owner only, an existing full admin; 48 hours; every full admin can stop it; payouts are not paused', async () => {
  world();
  await assert.rejects(adminSetDeputy(as('a', MAKE)), /Only the society owner/);
  A('a').super = true; await assert.rejects(adminSetDeputy(as('a', MAKE)), /Only the society owner/, 'a super admin who is not the owner'); A('a').super = false;
  await assert.rejects(adminSetDeputy(robot(MAKE)), /Claude \(the robot\) cannot do this/);
  await assert.rejects(adminSetDeputy(as('owner', { email: 'look@test.local', on: true })), /Only a full admin can be a deputy/);
  await assert.rejects(adminSetDeputy(as('owner', { email: 'nobody@test.local', on: true })), /Admin not found/);
  for (const on of [true, false]) await assert.rejects(adminSetDeputy(as('owner', { email: 'Owner@test.local', on })), /You are the owner/);
  await assert.rejects(adminSetDeputy(as('owner', { email: 'b@test.local' })), /Say whether/);
  await assert.rejects(adminSetDeputy(as('owner', { email: 'b@test.local', on: false })), /is not a deputy/);
  const r = await adminSetDeputy(as('owner', MAKE));
  assert.ok(r.waiting && r.applyAtMs - Date.now() > 47 * 36e5);
  assert.ok(!A('b').super, 'nothing yet');
  assert.match(describe(docs[S].pendingChange), /^Admin owner asked to make Admin b \(b@test\.local\) a deputy \(super admin\)$/);
  await applyIfDue(SID); assert.ok(!A('b').super, 'not before the 48 hours');
  assert.ok((await checkNoWaitingChange(SID)).name, 'a family is paid meanwhile');
  assert.deepStrictEqual([pausesPayouts({ kind: 'admin' }), pausesPayouts({ kind: 'approvers' }), pausesPayouts({}), pausesPayouts(null)], [true, true, true, false]);
  await assert.rejects(adminConfirmChange(as('owner', { id: docs[S].pendingChange.id })), /A different owner must confirm/);
  await assert.rejects(adminConfirmChange(as('b', { id: docs[S].pendingChange.id })), /Only an owner/);
  await adminStopChange(as('a', { id: docs[S].pendingChange.id }));
  assert.ok(!docs[S].pendingChange && !A('b').super);
  assert.match(docs[S].recentChange.text, /^Stopped by Admin a: Admin owner asked to make Admin b/);
});

test('after 48 hours a deputy is a super admin, never the owner nor the admin Claude works for; stopping is at once', async () => {
  world(SUPER);
  await adminSetDeputy(as('owner', MAKE)); due();
  await applyIfDue(SID);
  assert.strictEqual((await asAdmin(as('b'), SID, { full: true })).admin.super, true);
  assert.deepStrictEqual([A('b').super, A('b').deputy.by, A('b').deputy.byEmail], [true, 'Admin owner', 'owner@test.local']);
  assert.ok(logs('Change took effect').length === 1 && logs('Asked for a change (waits 48 hours)').length === 1);
  // b sorts before owner by email: Claude still works for the owner.
  assert.strictEqual(bossOf([A('a'), A('b'), A('owner')]).email, 'owner@test.local');
  assert.strictEqual(bossOf([A('b')]), null, 'never for a deputy, even with no other super admin');
  // The deputy confirms what the owner recorded, while only super admins confirm.
  pay('P-0501').recordedBy = 'owner@test.local';
  await decide('b', 'P-0501');
  assert.strictEqual(pay('P-0501').status, 'confirmed');
  // Still no owner: no admins, no other deputy.
  await assert.rejects(adminSetAdmin(as('b', { email: 'new@test.local', name: 'New', role: 'full' })), /Only the society owner/);
  await assert.rejects(adminSetDeputy(as('b', { email: 'a@test.local', on: true })), /Only the society owner/);
  await assert.rejects(adminSetDeputy(as('owner', MAKE)), /super admin already/);
  await adminSetDeputy(as('owner', { email: 'b@test.local', on: false }));
  assert.deepStrictEqual([A('b').super, A('b').deputy, A('b').role], [false, null, 'full']);
  await assert.rejects(decide('b', 'P-0502'), { message: C.SUPER_ONLY });
  assert.strictEqual(logs('Stopped a deputy').length, 1);
});

test('not made when they are no longer a full admin; stopping also stops one that still waits', async () => {
  world();
  await adminSetDeputy(as('owner', MAKE));
  await adminSetAdmin(as('owner', { email: 'b@test.local', name: 'Admin b', role: 'limited' }));
  due(); await applyIfDue(SID);
  assert.deepStrictEqual([!!A('b').super, docs[S].pendingChange], [false, null]);
  assert.match(docs[S].recentChange.text, /^Not made:.*no longer a full admin/);
  world(); await adminSetDeputy(as('owner', MAKE)); await adminSetAdmin(as('owner', { email: 'b@test.local', role: null }));
  due(); await applyIfDue(SID);
  assert.ok(!A('b'), 'a removed admin does not come back');
  world(); await adminSetDeputy(as('owner', MAKE)); await adminSetDeputy(as('owner', { email: 'b@test.local', on: false }));
  assert.ok(!docs[S].pendingChange && !A('b').super);
});

test('changing an admin: a new name keeps a deputy; limited takes super off, and full again does not bring it back', async () => {
  world(); Object.assign(A('b'), { super: true, deputy: { by: 'Admin owner' } });
  await adminSetAdmin(as('owner', { email: 'b@test.local', name: 'Admin bee', role: 'full' }));
  assert.deepStrictEqual([A('b').name, A('b').super, !!A('b').deputy], ['Admin bee', true, true]);
  await adminSetAdmin(as('owner', { email: 'owner@test.local', name: 'Admin owner', role: 'full' }));
  assert.strictEqual(A('owner').super, true, 'the owner keeps their own');
  await adminSetAdmin(as('owner', { email: 'b@test.local', name: 'Admin bee', role: 'limited' }));
  assert.deepStrictEqual([A('b').role, A('b').super, A('b').deputy], ['limited', false, null]);
  await adminSetAdmin(as('owner', { email: 'b@test.local', name: 'Admin bee', role: 'full' }));
  due(); await applyIfDue(SID);
  assert.deepStrictEqual([A('b').role, A('b').super], ['full', false]);
  // A record made limited before 2.103.0 still has super on it: taken off when they are made full.
  world(); Object.assign(A('look'), { super: true });
  await adminSetAdmin(as('owner', { email: 'look@test.local', name: 'Admin look', role: 'full' })); due(); await applyIfDue(SID);
  assert.deepStrictEqual([A('look').role, A('look').super], ['full', false]);
  assert.deepStrictEqual(superFields(undefined, 'full'), {});
});

/* ---------------- the admin site ---------------- */

test('the pages: the plain sentence in place of every confirm button, and what a deputy may do before it is asked', () => {
  const items = src('web/admin/todoitems.js'), todo = src('web/admin/todo.js');
  assert.match(items, /confirmBlocked = \(x\) => \(S\.me && S\.me\.email \? confirmOff\(\) \|\| cardBlock/);
  assert.strictEqual(items.match(/data-fix="\$\{esc\(x\.no\)\}" data-ok="1"/g).length, 1, 'one place makes the Approve button (approveBtn)');
  assert.match(todo, /if \(!items\.length \|\| confirmOff\(\)\) return;/);
  assert.match(todo, /if \(d === 'confirmed' && confirmOff\(\)\)/);
  assert.match(waitText({ n: 2, cents: 15000 }, '', (c) => `R${c / 100}`, 'super'), /^2 payments \(R150\) wait for a super admin to check\./);
  const calls = src('web/admin/calls.js'), sup = src('web/admin/super.js');
  for (const w of ['confirm payments, also while only super admins confirm them', 'confirm alone, while "Super admin confirms alone" is on', 'change the society settings', 'cannot add, change or remove an admin', 'takes effect after 48 hours']) assert.ok(calls.includes(w), w);
  for (const w of ["Claude's proposals", 'Families are never slowed by it', 'Only a super admin, for now']) assert.ok(sup.includes(w), w);
  assert.match(DEPUTY_MAY, /confirm payments, confirm alone while that switch is on, and change the society settings/);
  const owners = ['owner@test.local'];
  assert.deepStrictEqual([adm('a'), adm('b', { super: true }), adm('look', { role: 'limited', super: true }), adm('owner', { super: true })].map((a) => deputyStep(a, owners)), ['make', 'stop', '', '']);
  assert.deepStrictEqual([adm('a'), adm('b', { super: true, deputy: {} }), adm('o', { super: true }), adm('l', { role: 'limited', super: true })].map(adminWord), ['Full admin', 'Full admin, deputy', 'Super admin', 'Limited admin']);
});
