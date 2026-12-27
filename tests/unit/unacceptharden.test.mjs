// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.10, the security review of #350 (2.88.9, "Take back your accept"). Since a take-back exists, a proposal can stay "accepted" while
// its accept changes (taken back and accepted again). A confirm uses the accept read in its save, and refuses when it is not the one it
// checked; an opening is kept only when the proposal still waits and, when it was for B, for the same accept. Every name, number and
// amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import { forgetKept } from '../../supabase/functions/api/lib/kept.js';
import { adminProposalAdd, adminProposalDecide, adminProposalOpen } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { PROOF } from './evidence.mjs';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const KEY = 'L0000000000000001', NO = 'P-0001';

/**
 * The owner (super admin, Claude works for him), two (who recorded the payment), three and five (full admins). One confirmed R75 payment
 * "Cash to an admin" with a slip, on its own saved R80 bank line: Claude proposes setting its method. `hook` runs once, at the next save
 * (transaction) after it is set: what another admin did between this admin's read and their save.
 */
function world() {
  const d = day(5);
  const docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true }), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/admins/three@test.local`]: adm('three'), [`${S}/admins/five@test.local`]: adm('five'),
    [`${S}/private/proposals`]: { on: true, kinds: { setMethod: { on: true } } },
    [`${S}/members/BP-0007`]: { bp: 'BP-0007', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0007', n: 'Made', s: 'Up' }] },
    [`${S}/private/counters`]: { nextPay: 900 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(1) }] },
    [`${S}/payments/${NO}`]: { no: NO, bp: 'BP-0007', amount: 75, status: 'confirmed', method: 'Cash to an admin', source: 'cash', paidOn: d, items: [], recordedBy: 'two@test.local',
      applied: { paid: [], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } }, receivedAt: ago(9), decidedAt: ago(8), file: 'slips/invented.jpg' },
    [`${S}/bankLines/${KEY}`]: { key: KEY, d, desc: 'CASH DEPOSIT BP0007', in: 80, out: 0, fee: 0, bal: 1001 },
    [`${S}/statementLines/${KEY}`]: { key: KEY, d, desc: 'CASH DEPOSIT BP0007', amount: 80, payNos: [NO], bp: 'BP-0007', how: 'admin' },
  };
  const db = memDb(docs), run = db.runTransaction;
  const w = { docs, hook: null };
  db.runTransaction = async (fn) => { const h = w.hook; w.hook = null; if (h) await h(); return run(fn); };
  env.db = db; env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
  env.timeBudget = undefined;
  forgetKept();
  return w;
}
const propose = async () => (await adminProposalAdd(robot({ kind: 'setMethod', evidence: PROOF, payNo: NO, lineKey: KEY, method: 'Cash deposit', reason: 'the bank line shows a cash deposit' }))).no;
const decide = (who, step, no, extra = {}) => adminProposalDecide(as(who, { step, no, ...extra }));
const open = (who, no, what) => adminProposalOpen(as(who, { no, what }));
const prop = (w, no) => w.docs[`${S}/proposals/${no}`];
const err = async (p) => { try { await p; } catch (e) { return String(e.message); } return ''; };
const logs = (w, action) => Object.entries(w.docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
/** What another admin does between a read and its save: three's accept taken back, and `who` accepts it again (a new accept). */
const reaccept = (w, no, who) => () => {
  const x = prop(w, no);
  w.docs[`${S}/proposals/${no}`] = { ...x, status: 'accepted', accepted: { by: `Admin ${who}`, byEmail: `${who}@test.local`, at: new Date(P.acceptedAtOf(x) + 60e3) },
    unaccepted: P.unacceptedNext(x, adm('three'), new Date()) };
};

/* ---------------- pure ---------------- */

test('sameAccept and openKeepBlock (pure)', () => {
  const t = new Date('2026-12-26T08:00:00Z');
  const acc = (at, byEmail = 'three@test.local') => ({ no: 'Q-0001', kind: 'setMethod', status: 'accepted', createdAt: new Date(), accepted: { by: 'Admin three', byEmail, at } });
  const a = acc(t);
  assert.ok(P.sameAccept(a, acc(new Date(t.getTime()))));
  assert.ok(!P.sameAccept(a, acc(new Date(t.getTime() + 1000))), 'taken back and accepted again: a new time');
  assert.ok(!P.sameAccept(a, acc(t, 'five@test.local')), 'another admin');
  assert.ok(!P.sameAccept(a, { ...a, status: 'proposed', accepted: null }));
  assert.strictEqual(P.acceptedAtOf({ accepted: null }), 0);
  // An opening for B: only the same accept; an opening while it waits for a first admin: still waiting (either way).
  assert.strictEqual(P.openKeepBlock(a, acc(t)), '');
  assert.strictEqual(P.openKeepBlock(a, acc(new Date(t.getTime() + 1000))), P.changedSince('Q-0001'));
  assert.strictEqual(P.openKeepBlock(a, { ...a, status: 'proposed', accepted: null }), P.changedSince('Q-0001'));
  const p = { ...a, status: 'proposed', accepted: null };
  assert.strictEqual(P.openKeepBlock(p, p), '');
  assert.strictEqual(P.openKeepBlock(p, a), '', 'accepted meanwhile: an opening made while it waited still counts, as before');
  for (const s of ['running', 'confirmed', 'rejected', 'stale']) assert.strictEqual(P.openKeepBlock(a, { ...a, status: s }), P.changedSince('Q-0001'), s);
  assert.strictEqual(P.openKeepBlock(p, { ...p, createdAt: new Date(Date.now() - (P.EXPIRE_DAYS + 1) * DAY) }), P.changedSince('Q-0001'), 'expired meanwhile');
  // A top-up it asked: B opens it in To do while it stays asked.
  const asked = { ...a, status: 'asked' };
  assert.strictEqual(P.openKeepBlock(asked, asked), '');
  assert.strictEqual(P.openKeepBlock(asked, { ...asked, status: 'confirmed' }), P.changedSince('Q-0001'));
  assert.strictEqual(P.openKeepBlock(a, undefined), 'Proposal not found.');
  assert.match(P.changedSince('Q-0001'), /^Q-0001 changed since you opened it/);
});

/* ---------------- 1: confirm (made) ---------------- */

test('confirm: the accept used is the one read in the save; taken back and accepted again meanwhile, nothing is made', async () => {
  const w = world();
  const q = await propose();
  await decide('three', 'accept', q);
  await open('five', q, 'line');
  await open('five', q, 'slip');
  // Between five's read and the save: three's accept is taken back and three accepts it again (five's openings kept, at worst).
  w.hook = reaccept(w, q, 'three');
  assert.strictEqual(await err(decide('five', 'confirm', q)), P.changedSince(q));
  const x = prop(w, q);
  assert.deepStrictEqual([x.status, x.accepted.byEmail, w.docs[`${S}/payments/${NO}`].method], ['accepted', 'three@test.local', 'Cash to an admin'], 'nothing made, nothing counted');
  assert.strictEqual(logs(w, "Confirmed Claude's proposal").length, 0);
  // Read again (the new accept), it goes through, and the log names the accept read in the save.
  const r = await decide('five', 'confirm', q);
  assert.strictEqual(r.results[0].status, 'confirmed');
  assert.strictEqual(w.docs[`${S}/payments/${NO}`].method, 'Cash deposit');
  assert.match(logs(w, "Confirmed Claude's proposal")[0].details, new RegExp(`^${q} .*Accepted by Admin three$`));
});

test('confirm: accepted again by another admin meanwhile, the old accept is never used for who asked', async () => {
  const w = world();
  const q = await propose();
  await decide('three', 'accept', q);
  await open('five', q, 'line');
  await open('five', q, 'slip');
  // Taken back, and the owner accepts it: five read "accepted by three", so five's confirm is refused (it would have said three asked).
  w.hook = reaccept(w, q, 'owner');
  assert.strictEqual(await err(decide('five', 'confirm', q)), P.changedSince(q));
  assert.strictEqual(prop(w, q).status, 'accepted');
  const r = await decide('five', 'confirm', q);
  assert.strictEqual(r.results[0].status, 'confirmed');
  assert.match(logs(w, "Confirmed Claude's proposal")[0].details, /Accepted by Admin owner$/);
  const ch = Object.values(w.docs).filter((d) => d && d.action === "Confirmed Claude's proposal");
  assert.strictEqual(ch.length, 1);
});

test('confirm with the super admin\'s override: the same check in the save (it was decided against the accept read before)', async () => {
  const w = world();
  const q = await propose();
  await decide('three', 'accept', q);
  await open('owner', q, 'line');
  await open('owner', q, 'slip');
  w.hook = reaccept(w, q, 'three');
  assert.strictEqual(await err(decide('owner', 'confirm', q, { override: { why: 'checked the bank line myself', own: true } })), P.changedSince(q));
  assert.strictEqual(prop(w, q).status, 'accepted');
});

/* ---------------- 2: opening (adminProposalOpen) ---------------- */

test('open: an opening for B that lands after a take-back is not kept, and says it changed', async () => {
  const w = world();
  const q = await propose();
  await decide('three', 'accept', q);
  // Five opens the bank line; before the save, three takes the accept back (every opening cleared).
  w.hook = async () => { await decide('three', 'unaccept', q); };
  assert.strictEqual(await err(open('five', q, 'line')), P.changedSince(q));
  const x = prop(w, q);
  assert.deepStrictEqual([x.status, x.opened], ['proposed', []], 'nothing kept for five');
  assert.strictEqual(logs(w, "Opened for Claude's proposal").length, 0);
  // Opened again now it waits for a first admin: kept, as before.
  await open('five', q, 'line');
  assert.ok(P.openedBy(prop(w, q), 'five@test.local').line);
});

test('open: taken back and accepted again meanwhile (still "accepted"), the opening is not kept', async () => {
  const w = world();
  const q = await propose();
  await decide('three', 'accept', q);
  w.hook = reaccept(w, q, 'three');
  assert.strictEqual(await err(open('five', q, 'slip')), P.changedSince(q));
  assert.ok(!P.openedBy(prop(w, q), 'five@test.local').slip);
  // Read again: kept, and five can confirm once the bank line is open too.
  await open('five', q, 'slip');
  await open('five', q, 'line');
  assert.strictEqual((await decide('five', 'confirm', q)).results[0].status, 'confirmed');
});

test('open: decided meanwhile (confirmed or turned down), nothing is kept', async () => {
  const w = world();
  const q = await propose();
  await decide('three', 'accept', q);
  w.hook = async () => { await decide('two', 'reject', q, { chip: 'unsure' }); };
  const e = await err(open('five', q, 'line'));
  assert.strictEqual(e, P.changedSince(q));
  assert.deepStrictEqual([prop(w, q).status, (prop(w, q).opened || []).length], ['rejected', 0]);
  // An ordinary opening with nothing in between is kept, as before.
  const w2 = world();
  const q2 = await propose();
  await decide('three', 'accept', q2);
  const r = await open('five', q2, 'line');
  assert.strictEqual(r.line.key, KEY);
  assert.ok(P.openedBy(prop(w2, q2), 'five@test.local').line);
});
