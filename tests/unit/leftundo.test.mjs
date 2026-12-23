// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A member marked as left by mistake (leftundo.js): two different full admins, as if they never left, what they owed stays owed, and a
// real return still waits 30 days. In-memory store; all data is made up.
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as rules from '../../supabase/functions/api/lib/rules.js';
import * as waiting from '../../supabase/functions/api/lib/waiting.js';
import { adminLeftUndo } from '../../supabase/functions/api/lib/leftundo.js';
import { adminMember, maybeApplyHolds } from '../../supabase/functions/api/lib/adminmembers.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { fileDeathRequest } from '../../supabase/functions/api/lib/member.js';
import { read } from '../../supabase/functions/api/lib/reads.js';

const S = 'societies/demo', DAY = 864e5, ago = (d) => new Date(Date.now() - d * DAY), day = (d) => new Date(Date.now() - d * DAY + 2 * 36e5).toISOString().slice(0, 10);
const admin = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', active: true, popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (n, data) => ({ auth: { uid: n, token: { email: `${n}@test.local`, email_verified: true } }, data: { sid: 'demo', bp: 'BP-0001', ...data } });
const FILE = { type: 'application/pdf', data: Buffer.from('%PDF-1.4 made up').toString('base64') };
const call = (id, opened, more = {}) => ({ id, amount: 75, person: 'Gogo M.', open: true, openedAt: ago(opened), due: ago(opened - 5), ...more });
let docs;
const M = () => docs[`${S}/members/BP-0001`];
function world(member = {}, calls = []) {
  docs = {
    [S]: { levy: 75, payout: 15000, waitFrom: day(150), maxMembers: 400, popiaVersion: '1' }, [`${S}/stats/roster`]: { list: [] },
    [`${S}/admins/one@test.local`]: admin('one'), [`${S}/admins/two@test.local`]: admin('two'), [`${S}/admins/view@test.local`]: admin('view', { role: 'limited' }),
    [`${S}/admins/kid@test.local`]: admin('kid', { bp: 'BP-0001' }),
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Sipho', surname: 'Madeup', cell: '0710000001', status: 'left', leftAt: ago(20), leftReason: 'Asked to leave', joinedAt: ago(200), regFee: { status: 'paid' }, popia: { version: '1' }, calls: {}, removed: [],
      family: [{ id: 'k1', name: 'Nomsa Madeup', role: 'next-of-kin', relationship: 'Spouse', cell: '0720000003', addedAt: ago(200) }], ...member },
    ...Object.fromEntries(calls.map((c) => [`${S}/calls/${c.id}`, c])),
  };
  env.db = memDb(docs); env.secret = async () => 'made-up-pepper'; env.files = { upload: async () => {}, remove: async () => {} };
}
const ask = (n = 'one', reason = 'The wrong member was marked') => adminLeftUndo(as(n, { reason }));
const ok = (n, no) => adminFixDecide(as(n, { no, decision: 'confirmed' }));
const undo = async () => ok('two', (await ask()).no);
const back = () => adminMember(as('one', { op: 'back', data: { reason: 'Changed their mind' } }));
const report = (personId, dateOfDeath) => fileDeathRequest('demo', 'BP-0001', { personId, dateOfDeath, claimant: 'Zola Madeup', claimantCell: '0730000004', consent: true, file: FILE }, 'Admin: Admin one');
const review = (dod, p = M().family[0]) => rules.requestReview({ member: M(), person: p, dod, claimant: 'Zola Madeup', claimantCell: '0710000001', society: docs[S] });
const supported = () => waiting.supportedFrom(M().family[0], docs[S].waitFrom);

test('two different full admins, with a reason, never their own membership; nothing changes before the second one', async () => {
  world();
  const before = structuredClone(M());
  await assert.rejects(ask('view'), /full/i);
  await assert.rejects(ask('kid'), /own membership/);
  await assert.rejects(ask('one', ''), /Say why/);
  const r = await ask();
  assert.doesNotMatch(docs[`${S}/fixes/${r.no}`].summary, /Sipho/, 'numbers only');
  await assert.rejects(ok('one', r.no), /You asked for this yourself/);
  await assert.rejects(ok('kid', r.no), /own membership/);
  assert.deepStrictEqual(M(), before);
  await ok('two', r.no);
  assert.deepStrictEqual([M().status, M().leftAt, M().leftReason, M().rejoinedAt, M().pastLeaving], ['active', undefined, undefined, undefined, undefined]);
  const x = M().leftByMistake[0];
  assert.deepStrictEqual([x.reason, x.why, /Admin one, approved by Admin two/.test(x.by)], ['Asked to leave', 'The wrong member was marked', true]);
  assert.ok(Object.entries(docs).some(([k, d]) => k.includes('/log') && /Undid a wrong/.test(d.action || '')), 'in the activity log');
});

test('as if they never left: no new 30 days, and a death in between can be reported and approved', async () => {
  world();
  await undo();
  assert.strictEqual(supported(), day(200));
  assert.strictEqual(waiting.awayOn(M(), day(10)), null);
  const r = review(day(10));
  assert.deepStrictEqual([r.stop, r.warn], [[], []]);
  assert.ok(r.ok.some((t) => /by mistake; undone on .* by Admin one, approved by Admin two/.test(t)));
  await report('k1', day(10));
  // A real return stays as it was: the whole family waits, and that death is refused.
  world();
  await back();
  assert.strictEqual(supported(), waiting.addDays(day(0), 30));
  await assert.rejects(report('k1', day(10)), /while this membership had ended/);
});

test('what they owed stays owed; what they could not pay gets 5 days from the undo', async () => {
  // L-0001 late before the mark, L-0002 closed and L-0003 opened while marked as left.
  world({ onHold: { since: ago(25), callId: 'L-0001', fromDue: true }, arrears: { 'L-0001': { amount: 75, due: ago(25) } } },
    [call('L-0001', 30, { open: false, closedAt: ago(22) }), call('L-0002', 18, { open: false, closedAt: ago(12) }), call('L-0003', 8)]);
  await undo();
  const soon = Date.now() + rules.PAY_MS;
  assert.deepStrictEqual(Object.keys(M().arrears).sort(), ['L-0001', 'L-0002']);
  assert.deepStrictEqual([M().onHold.callId, rules.toMs(M().onHold.since) < Date.now() - 24 * DAY, M().arrears['L-0001'].extraUntil], ['L-0001', true, undefined], 'late before the mark: still on hold');
  for (const t of [M().arrears['L-0002'].extraUntil, M().extra['L-0003'].until]) assert.ok(Math.abs(rules.toMs(t) - soon) < 60e3);
});

test('not on hold for them until the 5 days are over, also for one closed long ago', async () => {
  world({ leftAt: ago(60) }, [call('L-0002', 50, { open: false, closedAt: ago(43) })]);
  await undo();
  await maybeApplyHolds('demo', Date.now(), 0);
  assert.strictEqual(M().onHold, undefined);
  await maybeApplyHolds('demo', Date.now() + 5.5 * DAY, 0);
  assert.strictEqual(M().onHold.callId, 'L-0002');
  assert.ok(Math.abs(rules.toMs(M().onHold.since) - Date.now() - rules.PAY_MS) < 60e3, 'from the end of the 5 days');
});

test('a contribution late before the mark, closed while marked as left: the normal hold, from its own due time', async () => {
  world({}, [call('L-0001', 30, { open: false, closedAt: ago(12) })]);
  await undo();
  await maybeApplyHolds('demo', Date.now(), 0);
  assert.strictEqual(Math.round((Date.now() - rules.toMs(M().onHold.since)) / DAY), 25);
});

test('after "Bring back" for the same mistake: the 30 days go, and the hold it put on does not count', async () => {
  world({}, [call('L-0002', 18, { open: false, closedAt: ago(12) })]);
  await back();
  assert.strictEqual(M().onHold.callId, 'L-0002');
  await undo();
  assert.deepStrictEqual([M().rejoinedAt, M().pastLeaving, M().family[0].backAt, M().onHold], [undefined, undefined, undefined, undefined]);
  assert.deepStrictEqual([supported(), M().holds[0].void, M().holds[0].endedBy], [day(200), true, 'left-mistake']);
  assert.deepStrictEqual(review(day(10)).stop, []);
  await assert.rejects(ask(), /was not marked as left/);
});

test('brought back long ago: only the 5 days after that are ours, a later hold is real', async () => {
  const at = ago(40), hold = (until) => ({ callId: 'L-0002', since: at, until, endedBy: 'payment', ref: 'P-0001' });
  const m = { status: 'active', leftAt: undefined, leftReason: undefined, rejoinedAt: at, pastLeaving: [{ leftAt: ago(60), backAt: ago(60 - 5) }, { leftAt: ago(50), reason: 'x', backAt: at, familyWaits: true }],
    family: [{ id: 'k1', name: 'Nomsa Madeup', role: 'next-of-kin', addedAt: ago(200), backAt: at, backWas: [ago(55)] }] };
  const c = [call('L-0002', 48, { open: false, closedAt: ago(42) })];
  world({ ...m, calls: { 'L-0002': 'paid' }, holds: [hold(ago(30))] }, c);
  await undo();
  assert.deepStrictEqual([M().holds[0].void, Math.round((Date.now() - rules.toMs(M().holds[0].since)) / DAY)], [undefined, 35]);
  assert.deepStrictEqual([day(55), day(55), 1], [waiting.dayOf(M().rejoinedAt), waiting.dayOf(M().family[0].backAt), M().pastLeaving.length], 'the real return before it stays');
  world({ ...m, calls: { 'L-0002': 'paid' }, holds: [hold(ago(38))] }, c);
  await undo();
  assert.strictEqual(M().holds[0].void, true);
  world({ ...m, onHold: { since: at, callId: 'L-0002' }, arrears: { 'L-0002': { amount: 75, whileAway: true } } }, c);
  await undo();
  await maybeApplyHolds('demo', Date.now(), 0);
  assert.strictEqual(Math.round((Date.now() - rules.toMs(M().onHold.since)) / DAY), 35, 'never paid: on hold from the end of the 5 days');
});

test('it stops when the records changed, for a second BP number, a refund that waits, or no date', async () => {
  world();
  const r = await ask();
  await back();
  await assert.rejects(ok('two', r.no), /changed after this was asked/);
  world();
  docs[`${S}/members/BP-0002`] = { bp: 'BP-0002', name: 'Sipho', surname: 'Madeup', cell: '0719999999', status: 'active' };
  await assert.rejects(ask(), /is on BP-0002 now/);
  world({ refund: { amount: 40 } });
  await assert.rejects(ask(), /refund/);
  world({ leftAt: null });
  await assert.rejects(ask(), /was not kept/);
});

test('the member never sees who made the mistake or why', async () => {
  world();
  await undo();
  M().cv = 1;
  const r = await read({ role: 'member', sid: 'demo', bp: 'BP-0001', cv: 1, sub: 'demo_BP-0001' }, { path: `${S}/members/BP-0001` });
  assert.deepStrictEqual([r.data.status, r.data.leftByMistake], ['active', undefined]);
  assert.doesNotMatch(JSON.stringify(r), /Admin one|wrong member/);
});

test('the card is offered only for a mark that can be undone, and a second admin sees who it is about', () => {
  const page = (f) => fs.readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
  assert.match(page('members.js'), /\$\{leftCard\(m, own\)\}/);
  assert.match(page('members.js'), /leftWire\(m, \(\) => memberView\(bp\)\)/);
  assert.match(page('todoitems.js'), /\.\.\.leftAsk\(x\)/);
});
