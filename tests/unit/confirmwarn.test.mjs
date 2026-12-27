// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.5, "Approvals says who can still confirm, before you accept" (the owner's decision of 25 Dec 2026, "yes build the warning").
// The owner accepted 17 of Claude's proposals about payments the second admin had recorded, and only the third admin could confirm them.
// The server now counts who could confirm each waiting proposal (proposals.js confirmersOf, confirmBlock's rules about who, never what
// was opened) and the Approvals page warns before accepting (web/admin/apwarn.js). Numbers only: never a name or an email. Every name,
// number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import { adminApprovals, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminProposalAdd, adminProposals } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL, bossOf } from '../../supabase/functions/api/lib/robot.js';
import { acceptWarn, stuckNote, warnedOf, bulkWarnText } from '../../web/admin/apwarn.js';
import { PROOF } from './evidence.mjs';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const KEY = 'L0123456789abcdef';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const REASON = 'bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150';
const NAMES = ['owner', 'two', 'three', 'look'];
let docs;

/**
 * Three full admins: owner (the super admin Claude works for), two (who recorded P-0101) and three; look is limited. P-0101 R150 where
 * the bank shows R75: Claude proposes R75.
 */
function world() {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true, bp: 'BP-0009' }),
    [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/private/proposals`]: { on: true },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, openedAt: t('2026-11-20') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 75, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', source: 'statement', recordedBy: 'two@test.local', file: `${S}/payments/P-0101/slip.jpg`, proofRead: { amounts: [75] },
      decidedBy: 'Admin three', decidedByEmail: 'three@test.local', decidedAt: t('2026-12-04'), applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
  };
  env.db = memDb(docs);
  env.files = { signedUrl: async (p) => `https://files.invalid/${encodeURIComponent(p)}`, upload: async () => {} };
}
const propose = () => adminProposalAdd(robot({ kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON }));
const rowFor = async (who, no) => (await adminApprovals(as(who, {}))).rows.find((x) => x.key === `prop:${no}`);
const who = (r) => [r.confirmers, !!r.onlyOverride];

/* ---------------- the count (pure) ---------------- */

const ADMINS = [adm('owner', { super: true }), adm('two'), adm('three')];
const PROP = { no: 'Q-0001', kind: 'setAmount', status: 'proposed', target: { bp: 'BP-0001', payNo: 'P-0101' }, change: { lineKey: KEY } };
const CTX = { bosses: ['owner@test.local'], recorders: ['two@test.local'] };

test('the recorder is the other admin and the boss accepts: only the third admin can confirm', () => {
  assert.strictEqual(bossOf(ADMINS).email, 'owner@test.local');
  assert.deepStrictEqual(P.confirmersOf(PROP, ADMINS, 'owner@test.local', CTX), { confirmers: 1, onlyOverride: false });
  // two accepts instead: three can, and the owner too (Claude works for them, but as a super admin with a reason): 1 plain confirmer.
  assert.deepStrictEqual(P.confirmersOf(PROP, ADMINS, 'two@test.local', CTX), { confirmers: 1, onlyOverride: false, overridable: true }, '2.88.8: overridable');
  // three accepts: two recorded it, the owner only with the override.
  assert.deepStrictEqual(P.confirmersOf(PROP, ADMINS, 'three@test.local', CTX), { confirmers: 0, onlyOverride: true, overridable: true });
  // Whatever the capitals; a limited admin, an admin marked active: false and one with no email never count.
  assert.deepStrictEqual(P.confirmersOf(PROP, [...ADMINS, adm('four', { role: 'limited' }), adm('five', { active: false }), { role: 'full', name: 'No email' }], 'OWNER@test.local', { ...CTX, recorders: ['TWO@TEST.LOCAL'] }),
    { confirmers: 1, onlyOverride: false });
  // A name kept instead of an email (credit added by hand) counts too.
  assert.deepStrictEqual(P.confirmersOf(PROP, ADMINS, 'owner@test.local', { bosses: CTX.bosses, recorderNames: ['admin three'] }), { confirmers: 1, onlyOverride: false });
});

test('with only two full admins, the same case leaves nobody; the override is never for the admin who accepted it', () => {
  const two = ADMINS.slice(0, 2);
  // The boss accepts: B is never A (the override does not lift that), and two recorded it. Nobody: "let another admin accept it".
  assert.deepStrictEqual(P.confirmersOf(PROP, two, 'owner@test.local', CTX), { confirmers: 0, onlyOverride: false });
  // two accepts it instead: only the owner, as a super admin, with a reason.
  assert.deepStrictEqual(P.confirmersOf(PROP, two, 'two@test.local', CTX), { confirmers: 0, onlyOverride: true, overridable: true });
  // An owner who is not a super admin cannot use the override at all.
  assert.deepStrictEqual(P.confirmersOf(PROP, [adm('owner'), adm('two')], 'two@test.local', CTX), { confirmers: 0, onlyOverride: false });
});

test("own membership: an admin is never B for their own membership, so they do not count", () => {
  const mine = [adm('owner', { super: true }), adm('two'), adm('three', { bp: 'BP-0001' })];
  assert.deepStrictEqual(P.confirmersOf(PROP, mine, 'owner@test.local', CTX), { confirmers: 0, onlyOverride: false });
  // Several members (target.bps) count too.
  const many = { ...PROP, target: { bps: ['BP-0007', 'bp-0001'] } };
  assert.deepStrictEqual(P.confirmersOf(many, mine, 'owner@test.local', { bosses: CTX.bosses }), { confirmers: 1, onlyOverride: false });
});

/* ---------------- through the server ---------------- */

test('the inbox counts who could confirm each proposal: if you accept it now, then as it was accepted', async () => {
  world();
  const q = await propose();
  assert.deepStrictEqual(who(await rowFor('owner', q.no)), [1, false], 'the owner accepts: only three');
  assert.deepStrictEqual(who(await rowFor('two', q.no)), [1, false], 'two accepts: three (the owner only with the override)');
  assert.deepStrictEqual(who(await rowFor('three', q.no)), [0, true], 'three accepts: two recorded it, the owner only with the override');
  const acc = await adminApprovalsDecide(as('owner', { step: 'accept', keys: [`prop:${q.no}`] }));
  assert.strictEqual(acc.done, 1, JSON.stringify(acc.results));
  // Accepted by the owner: the same count for everyone who looks (the real A).
  for (const w of ['owner', 'two', 'three']) assert.deepStrictEqual(who(await rowFor(w, q.no)), [1, false], w);
  const three = await rowFor('three', q.no);
  assert.strictEqual(three.tick, 'confirm');
  assert.strictEqual(stuckNote(three), '', 'not stuck for the one who can confirm it');
  assert.strictEqual(stuckNote(await rowFor('two', q.no)), 'Waiting for the one admin who can confirm it.', '2.88.8: one admin is not stuck');
  // three leaves: nobody can confirm it now.
  delete docs[`${S}/admins/three@test.local`];
  const two = await rowFor('two', q.no);
  assert.deepStrictEqual(who(two), [0, false]);
  assert.match(stuckNote(two), /^Stuck\? No admin can confirm this now\. Please turn it down as Not sure/);
});

test('two full admins through the server: red for the boss, the override for the other admin', async () => {
  world();
  delete docs[`${S}/admins/three@test.local`];
  const q = await propose();
  const mine = await rowFor('owner', q.no);
  assert.deepStrictEqual(who(mine), [0, false]);
  assert.deepStrictEqual(acceptWarn(mine), { level: 'err', text: 'Nobody else can confirm this if you accept it. Let another admin accept it instead.' });
  const other = await rowFor('two', q.no);
  assert.deepStrictEqual(who(other), [0, true]);
  assert.strictEqual(acceptWarn(other).level, 'warn');
  assert.match(acceptWarn(other).text, /^Only a super admin can confirm this, with a reason, if you accept it\./);
  // An own-membership admin: three is BP-0001's own admin, so they never count, and the owner's row is red.
  world();
  docs[`${S}/admins/three@test.local`].bp = 'BP-0001';
  const q2 = await propose();
  assert.deepStrictEqual(who(await rowFor('owner', q2.no)), [0, false]);
});

test('no names or emails reach the page or Claude: a count and a flag only', async () => {
  world();
  const q = await propose();
  const leaks = (o) => NAMES.filter((n) => JSON.stringify(o).includes(`${n}@test.local`) || JSON.stringify(o).includes(`Admin ${n}`));
  const page = await rowFor('owner', q.no);
  assert.deepStrictEqual(leaks(page), [], 'the waiting row names nobody');
  assert.ok(Number.isInteger(page.confirmers));
  assert.deepStrictEqual(AP.whoCanConfirm({ confirmers: 2, onlyOverride: true, names: ['x'], emails: ['x@test.local'] }), { confirmers: 2, onlyOverride: true }, 'only the two fields pass');
  assert.deepStrictEqual(AP.whoCanConfirm({ confirmers: 'two@test.local' }), {});
  assert.deepStrictEqual(AP.whoCanConfirm({}), {});
  // Claude: nothing for a waiting one (it never accepts), the count for an accepted one; never who.
  const before = (await adminProposals(robot({}))).list.find((x) => x.no === q.no);
  assert.strictEqual(before.confirmers, undefined);
  await adminApprovalsDecide(as('three', { step: 'accept', keys: [`prop:${q.no}`] }));
  const after = (await adminProposals(robot({}))).list.find((x) => x.no === q.no);
  assert.deepStrictEqual([after.confirmers, after.onlyOverride], [0, true]);
  assert.deepStrictEqual(leaks(after), [], 'Claude reads no admin');
  // The page's words hold no names either.
  const words = [acceptWarn({ group: 'prop', next: 'accept', tick: 'accept', confirmers: 0 }), acceptWarn({ group: 'prop', next: 'accept', tick: 'accept', confirmers: 1 }), stuckNote(after)];
  assert.deepStrictEqual(leaks(words), []);
});

/* ---------------- the page's words (web/admin/apwarn.js, pure) ---------------- */

test('the warnings on a row you can accept, and the note on one already accepted', () => {
  const r = (n, extra = {}) => ({ group: 'prop', next: 'accept', tick: 'accept', confirmers: n, ...extra });
  assert.deepStrictEqual(acceptWarn(r(0)), { level: 'err', text: 'Nobody else can confirm this if you accept it. Let another admin accept it instead.' });
  assert.deepStrictEqual(acceptWarn(r(0, { onlyOverride: true })), { level: 'warn', text: 'Only a super admin can confirm this, with a reason, if you accept it. Better: let another admin accept it.' });
  assert.deepStrictEqual(acceptWarn(r(1)), { level: 'warn', text: 'Only one other admin can confirm this if you accept it.' });
  assert.strictEqual(acceptWarn(r(2)), null);
  assert.strictEqual(acceptWarn(r(0, { tick: '' })), null, 'only on a row this admin can accept');
  assert.strictEqual(acceptWarn({ group: 'tus', next: 'accept', tick: 'accept', confirmers: 0 }), null, "only Claude's proposals");
  assert.strictEqual(acceptWarn(r(undefined)), null, 'no count from the server: no warning');
  const a = (n, extra = {}) => ({ group: 'prop', next: 'confirm', tick: '', confirmers: n, ...extra });
  assert.strictEqual(stuckNote(a(1)), 'Waiting for the one admin who can confirm it.', '2.88.8: neutral, no turn-down advice');
  assert.strictEqual(stuckNote(a(0)), 'Stuck? No admin can confirm this now. Please turn it down as Not sure, so Claude can propose it again for another admin to accept.');
  assert.strictEqual(stuckNote(a(0, { onlyOverride: true })), 'Waiting for a super admin to confirm it, with a reason.');
  assert.strictEqual(stuckNote(a(2)), '');
  assert.strictEqual(stuckNote(a(1, { tick: 'confirm' })), '', 'not for the admin who can confirm it');
  assert.strictEqual(acceptWarn(a(0)), null);
  assert.deepStrictEqual(warnedOf([r(0), r(1), r(2), r(0, { onlyOverride: true }), a(0)]).map((x) => x.confirmers), [0, 1, 0]);
});

test('the bulk Accept asks when some ticked rows can be confirmed by only one admin or nobody, and can leave them out', () => {
  assert.deepStrictEqual(bulkWarnText(3, 10), { title: '3 of these can be confirmed by only one admin (or nobody). Accept them anyway?', anyway: 'Accept all 10 anyway',
    leave: 'Leave those out', leaveNote: 'Leave those out: they are unticked and the other 7 are accepted.' });
  assert.strictEqual(bulkWarnText(1, 5).leaveNote, 'Leave those out: that one is unticked and the other 4 are accepted.');
  assert.strictEqual(bulkWarnText(4, 5).leaveNote, 'Leave those out: they are unticked and the other 1 is accepted.');
  assert.deepStrictEqual(bulkWarnText(1, 1), { title: 'This one can be confirmed by only one admin (or nobody). Accept it anyway?', anyway: 'Accept it anyway',
    leave: 'Leave it out', leaveNote: 'Leave it out: it is unticked and nothing is accepted.' });
  const page = src('web/admin/approvals.js');
  assert.match(page, /import \{ acceptWarn, stuckNote, warnedOf, bulkWarnText(, [\w, ]+)? \} from '\.\/apwarn\.js'/);
  assert.match(page, /if \(step === 'accept' && !asked\) \{\s*const warned = warnedOf\(rows\);/, 'Accept ticked and Accept all both ask');
  assert.match(page, /ans === 'leave'[\s\S]{0,200}ticked\.delete\(k\)/, 'Leave those out unticks them');
  assert.match(page, /\$\{esc\(warn\.text\)\}/, 'escaped');
  assert.match(page, /\$\{esc\(stuck\)\}/, 'escaped');
  assert.match(page, /\$\{esc\(w\.title\)\}[\s\S]{0,120}\$\{esc\(w\.leaveNote\)\}/, 'escaped');
  assert.match(src('web/admin/sw.js'), /'apwarn\.js'/);
});
