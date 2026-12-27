// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.8, "Stuck" only when nobody can confirm. On 26 Dec 2026 at 06:47 UTC the second admin accepted 18 re-proposed rows for the owner
// to confirm with the super admin's override, and 33 seconds later turned all 18 down as Not sure, because 2.88.6's "Stuck?" note and
// "Tick the stuck ones" told her to: for her one admin (the third, away) could confirm them, and the owner could with the override. Now a
// row is stuck only when nobody can confirm it, not even a super admin with the override (proposals.js confirmersOf: overridable); one
// admin or the override is a neutral "Waiting for…" with no turn-down advice, and the admin who accepted a row is never told to turn it
// down. The 2.88.5 warning before accepting treats the override as a way to confirm (amber, never red). Every name and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import { adminApprovals, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminProposalAdd } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { acceptWarn, stuckNote, stuckOf, WAIT_ONE, WAIT_SUPER, WAIT_EITHER } from '../../web/admin/apwarn.js';
import { PROOF } from './evidence.mjs';

const SID = 'demo', S = `societies/${SID}`, t = (s) => new Date(s);
const KEY = 'L0123456789abcdef';
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true, uid: 'robot' } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
const REASON = 'bank line 3 Dec R75 and slip read R75 agree; P-0101 captured as R150';
let docs;

/**
 * owner: the super admin Claude works for; two: the second admin, who accepts; three: the third admin, away (he still counts: not
 * marked away here; 2.88.9's mark is in unaccept.test.mjs). recBy: who recorded P-0101 (R150 where the bank shows R75; Claude proposes
 * R75). gone: admins not active now.
 */
function world(recBy, gone = []) {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true }), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three'),
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/private/proposals`]: { on: true },
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, openedAt: t('2026-11-20') },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Made', surname: 'Up', status: 'active', joinedAt: t('2026-10-01'), regFee: { status: 'paid' }, credit: 75, creditLog: [], calls: { 'L-0001': 'paid' } },
    [`${S}/payments/P-0101`]: { no: 'P-0101', bp: 'BP-0001', amount: 150, status: 'confirmed', items: ['L-0001', 'ADV1'], paidOn: '2026-12-03', source: 'statement', recordedBy: `${recBy}@test.local`, file: `${S}/payments/P-0101/slip.jpg`, proofRead: { amounts: [75] },
      decidedAt: t('2026-12-04'), applied: { paid: ['L-0001'], credit: 75, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 } } },
    [`${S}/ledger/pay-P-0101`]: { id: 'pay-P-0101', dir: 'in', kind: 'payment', amount: 150, cents: true, parts: { reg: 0, contrib: 75, ahead: 75, extra: 0 }, day: '2026-12-03', ref: 'P-0101', bp: 'BP-0001' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d: '2026-12-03', desc: 'INVENTED LINE', in: 75, out: 0, fee: 0, bal: 1075 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d: '2026-12-03', amount: 75, payNos: ['P-0101'], how: 'admins' },
  };
  for (const g of gone) docs[`${S}/admins/${g}@test.local`].active = false;
  env.db = memDb(docs);
  env.files = { signedUrl: async (p) => `https://files.invalid/${encodeURIComponent(p)}`, upload: async () => {} };
}
/** Claude proposes; `by` accepts it in Approvals; the key. */
async function acceptedBy(by) {
  const q = await adminProposalAdd(robot({ kind: 'setAmount', evidence: PROOF, payNo: 'P-0101', to: 75, read: 75, lineKey: KEY, reason: REASON }));
  const key = `prop:${q.no}`;
  const a = await adminApprovalsDecide(as(by, { step: 'accept', keys: [key] }));
  assert.strictEqual(a.done, 1, JSON.stringify(a.results));
  return key;
}
const rowFor = async (who, key) => (await adminApprovals(as(who, {}))).rows.find((x) => x.key === key);
const view = (r) => ({ state: r.state, tick: r.tick, stuck: !!r.stuck, confirmers: r.confirmers, over: !!(r.onlyOverride || r.overridable), note: stuckNote(r) });

test('the live case: the third admin recorded it, the second admin accepts, the owner can confirm with the override: not stuck', async () => {
  world('three');
  const key = await acceptedBy('two');
  const two = await rowFor('two', key);
  assert.deepStrictEqual(view(two), { state: 'yours', tick: 'unaccept', stuck: false, confirmers: 0, over: true, note: WAIT_SUPER }, 'no reject tick, no advice for who accepted it (2.88.9: a take-back tick)');
  const three = await rowFor('three', key);
  assert.deepStrictEqual(view(three), { state: 'waiting', tick: '', stuck: false, confirmers: 0, over: true, note: WAIT_SUPER });
  assert.deepStrictEqual(stuckOf([two, three]), [], '"Tick the stuck ones" finds none');
  assert.ok(![two.note, three.note, stuckNote(two), stuckNote(three)].some((x) => /turn it down|Stuck\?/.test(String(x || ''))));
  const owner = await rowFor('owner', key);
  assert.deepStrictEqual([owner.tick, owner.over, owner.mayOverride], ['confirm', true, true], 'the owner confirms it with a reason');
});

test('the second admin recorded and accepted it, the away third admin is the one plain confirmer, the owner has the override: not stuck', async () => {
  world('two');
  const key = await acceptedBy('two');
  const two = await rowFor('two', key);
  assert.deepStrictEqual(view(two), { state: 'yours', tick: 'unaccept', stuck: false, confirmers: 1, over: true, note: WAIT_EITHER });
  const three = await rowFor('three', key);
  assert.strictEqual(three.tick, 'confirm', 'the third admin can confirm it when back');
  assert.strictEqual(stuckNote(three), '');
  // Accepted by the owner instead (so no override): one confirmer, a neutral note, still not stuck for anyone.
  world('two');
  const k2 = await acceptedBy('owner');
  assert.deepStrictEqual(view(await rowFor('two', k2)), { state: 'waiting', tick: '', stuck: false, confirmers: 1, over: false, note: WAIT_ONE });
});

test('nobody, not even with the override, can confirm it: still stuck (Turn down only, with the advice), never for who accepted it', async () => {
  // The owner recorded it (never B, not even with the override); the third admin is gone; the second admin accepts.
  world('owner', ['three']);
  const key = await acceptedBy('two');
  const owner = await rowFor('owner', key);
  const { note, ...rest } = view(owner);
  assert.deepStrictEqual(rest, { state: 'waiting', tick: 'reject', stuck: true, confirmers: 0, over: false });
  assert.match(note, /^Stuck\? No admin can confirm this now\. Please turn it down as Not sure/);
  assert.strictEqual(stuckOf([owner]).length, 1);
  const two = await rowFor('two', key);
  assert.deepStrictEqual([two.state, two.tick, !!two.stuck], ['yours', 'unaccept', false]);
  assert.ok(!/turn it down/.test(stuckNote(two)), 'who accepted it is never told to turn it down');
  const r = await adminApprovalsDecide(as('owner', { step: 'reject', keys: [key], chip: 'unsure' }));
  assert.strictEqual(r.done, 1, JSON.stringify(r.results));
});

test('confirmersOf (pure): overridable whenever a super admin who is not A and did not record it can confirm with the override', () => {
  const ADMINS = [adm('owner', { super: true }), adm('two'), adm('three')];
  const PROP = { no: 'Q-0001', kind: 'setAmount', status: 'proposed', target: { bp: 'BP-0001', payNo: 'P-0101' }, change: { lineKey: KEY } };
  const ctx = (rec) => ({ bosses: ['owner@test.local'], recorders: [`${rec}@test.local`] });
  assert.deepStrictEqual(P.confirmersOf(PROP, ADMINS, 'two@test.local', ctx('two')), { confirmers: 1, onlyOverride: false, overridable: true });
  assert.deepStrictEqual(P.confirmersOf(PROP, ADMINS, 'two@test.local', ctx('three')), { confirmers: 0, onlyOverride: true, overridable: true });
  assert.deepStrictEqual(P.confirmersOf(PROP, ADMINS, 'two@test.local', ctx('owner')), { confirmers: 1, onlyOverride: false }, 'the recorder never, not even with the override');
  assert.deepStrictEqual(P.confirmersOf(PROP, ADMINS, 'owner@test.local', ctx('two')), { confirmers: 1, onlyOverride: false }, 'never A');
});

test('the warning before accepting: the override is a way to confirm (amber), nobody at all stays red', () => {
  const r = (n, extra = {}) => ({ group: 'prop', next: 'accept', tick: 'accept', confirmers: n, ...extra });
  assert.strictEqual(acceptWarn(r(0, { overridable: true })).level, 'warn');
  assert.strictEqual(acceptWarn(r(0, { onlyOverride: true })).level, 'warn');
  assert.strictEqual(acceptWarn(r(0)).level, 'err');
  assert.strictEqual(acceptWarn(r(1, { overridable: true })).level, 'warn');
});
