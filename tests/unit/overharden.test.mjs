// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.7, the security review of #347 (2.88.6, a batch confirmed with one reason): the reason given as the admin Claude works for never
// holds a cellphone, ID or account number on any route (one shared check, proposals.js overrideBlock and longNumber; the page says the
// same before sending), and a batch's id sent back by a page is kept only when the server issued it to this admin, in this society,
// less than 15 minutes ago. Also: a full admin who is not a super admin sending a reason has only the rows that need it refused, and a
// row about the confirmer's own membership is refused even with a reason. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import { forgetKept } from '../../supabase/functions/api/lib/kept.js';
import { adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminProposalAdd, adminProposalDecide } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { overrideProblem, longNumber as pageLong, OVERRIDE_LONG as PAGE_LONG } from '../../web/admin/propwait.js';
import { PROOF } from './evidence.mjs';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const S = 'societies/demo', DAY = 864e5, MIN = 60e3, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const KEY = 'made-up-signing-key';
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const keyOf = (i) => `L${i.toString(16).padStart(16, '0')}`;
const payNo = (i) => `P-${String(i).padStart(4, '0')}`;
const applied = (a) => ({ paid: [], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: a, ahead: 0, extra: 0 } });
const WHY = 'third admin away, I checked each bank line';
const OV = { why: WHY, own: true };

/** As batchover.test.mjs: the owner (super admin, Claude works for him), two (accepts), rec (recorded); n "Cash to an admin" payments. */
function world(n) {
  const docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true }), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/private/proposals`]: { on: true, kinds: { setMethod: { on: true } } },
    [`${S}/members/BP-0007`]: { bp: 'BP-0007', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0007', n: 'Made', s: 'Up' }] },
    [`${S}/private/counters`]: { nextPay: 900 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(1) }] },
  };
  for (let i = 1; i <= n; i++) {
    const k = keyOf(i), no = payNo(i), d = day(5 + (i % 20));
    docs[`${S}/payments/${no}`] = { no, bp: 'BP-0007', amount: 75, status: 'confirmed', method: 'Cash to an admin', source: 'cash', paidOn: d, items: [], recordedBy: 'rec@test.local', applied: applied(75), receivedAt: ago(9), decidedAt: ago(8) };
    docs[`${S}/bankLines/${k}`] = { key: k, d, desc: 'CASH DEPOSIT BP0007', in: 80, out: 0, fee: 0, bal: 1000 + i };
    docs[`${S}/statementLines/${k}`] = { key: k, d, desc: 'CASH DEPOSIT BP0007', amount: 80, payNos: [no], bp: 'BP-0007', how: 'admin' };
  }
  env.db = memDb(docs); env.secret = async () => KEY; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
  env.timeBudget = undefined;
  forgetKept();
  return docs;
}
const propose = async (from, to) => {
  const out = [];
  for (let i = from; i <= to; i++) out.push(`prop:${(await adminProposalAdd(robot({ kind: 'setMethod', evidence: PROOF, payNo: payNo(i), lineKey: keyOf(i), method: 'Cash deposit', reason: 'the bank line shows a cash deposit' }))).no}`);
  return out;
};
const ready = async (keys, who = 'owner') => {
  const a = await adminApprovalsDecide(as('two', { step: 'accept', keys }));
  assert.strictEqual(a.done, keys.length, JSON.stringify(a.results.filter((x) => !x.ok).slice(0, 2)));
  const r = await adminApprovalOpen(as(who, { op: 'inline', keys }));
  assert.strictEqual(r.rows.length, keys.length, JSON.stringify(r.refused));
};
const prop = (docs, key) => docs[`${S}/proposals/${AP.idOfKey(key)}`];
const logs = (docs, action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);

/* ---------------- a long number in the reason: one check, every route ---------------- */

test('one shared check: overrideBlock refuses a reason with 9 or more digits, and the page says the same words before sending', () => {
  const sup = { email: 'owner@test.local', role: 'full', super: true };
  assert.strictEqual(AP.longNumber, P.longNumber, 'one helper');
  for (const n of ['call 0821234567', 'ID 800101 5009 087', 'acc 1234.5678.90', '082-123-4567']) {
    const why = `third admin away, ${n}`;
    assert.strictEqual(P.overrideBlock(sup, { why, own: true }), P.OVERRIDE_LONG, n);
    assert.strictEqual(overrideProblem(why, true), P.overrideBlock(sup, { why, own: true }), n);
    assert.strictEqual(pageLong(n), true, n);
  }
  for (const n of ['R150 on 12 Dec 2026', 'Q-0012 and Q-0013', 'P-0642 R150', '12345678']) {
    assert.strictEqual(P.longNumber(n), false, n);
    assert.strictEqual(pageLong(n), false, n);
  }
  assert.strictEqual(PAGE_LONG, P.OVERRIDE_LONG);
  assert.strictEqual(P.OVERRIDE_LONG, 'The reason may not hold a cellphone, ID or account number (9 or more digits).');
  // The page's batch confirm checks it before anything is sent (overrideProblem, then send).
  assert.match(src('web/admin/approvals.js'), /const bad = overrideProblem\(why, true\); if \(bad\) return toast\(bad, 'hint'\);\s*send\('confirm'/);
});

test("a long number in the reason is refused on the proposal's own card too (adminProposalDecide), and nothing changes", async () => {
  const docs = world(1);
  const [k] = await propose(1, 1);
  await ready([k]);
  for (const n of ['0821234567', '800101 5009 087']) {
    await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no: AP.idOfKey(k), override: { why: `${WHY} ${n}`, own: true } })), (e) => e.message === P.OVERRIDE_LONG);
  }
  assert.strictEqual(prop(docs, k).status, 'accepted');
  assert.strictEqual(logs(docs, P.overrideAction('Admin owner')).length, 0);
  // Without it, the same confirm goes through.
  const ok = await adminProposalDecide(as('owner', { step: 'confirm', no: AP.idOfKey(k), override: OV }));
  assert.strictEqual(ok.done, 1);
  assert.strictEqual(prop(docs, k).confirmed.override.why, WHY);
});

/* ---------------- the batch's id ---------------- */

test('batchIssued (pure): only this server, this admin, this society, less than 15 minutes old', async () => {
  const id = await P.newBatchId(KEY, 'demo', 'Owner@Test.local', NOW);
  assert.match(id, P.BATCH_RE);
  assert.strictEqual(await P.batchIssued(id, KEY, 'demo', 'owner@test.local', NOW + 14 * MIN), true, 'the email in any case');
  assert.strictEqual(await P.batchIssued(id, KEY, 'demo', 'owner@test.local', NOW + 15 * MIN), false, 'old');
  assert.strictEqual(await P.batchIssued(id, KEY, 'demo', 'two@test.local', NOW), false, 'another admin');
  assert.strictEqual(await P.batchIssued(id, KEY, 'other', 'owner@test.local', NOW), false, 'another society');
  assert.strictEqual(await P.batchIssued(id, 'another-key', 'demo', 'owner@test.local', NOW), false, 'another key');
  assert.strictEqual(await P.batchIssued(id, '', 'demo', 'owner@test.local', NOW), false, 'no key: never kept');
  assert.strictEqual(await P.batchIssued(await P.newBatchId(KEY, 'demo', 'owner@test.local', NOW + 5 * MIN), KEY, 'demo', 'owner@test.local', NOW), false, 'from the future');
  const [, t, r] = P.BATCH_RE.exec(id);
  for (const forged of [`OV-${t}-${r}-0123456789abcdef`, `OV-${(NOW + 1).toString(36)}-${r}-${id.slice(-16)}`, `OV-${t}-${r === 'ffff' ? '0000' : 'ffff'}-${id.slice(-16)}`, `OV-${t}-${r}`, `${id}0`, '']) {
    assert.strictEqual(await P.batchIssued(forged, KEY, 'demo', 'owner@test.local', NOW), false, forged);
  }
  // Without a key, a new id is still made (with a throwaway key) and is never kept.
  const loose = await P.newBatchId('', 'demo', 'owner@test.local', NOW);
  assert.match(loose, P.BATCH_RE);
  assert.strictEqual(await P.batchIssued(loose, '', 'demo', 'owner@test.local', NOW), false);
});

test('a forged, old, other-admin or other-society batch id sent by a page is not kept: the call gets a new one; its own fresh id is kept', async () => {
  const docs = world(6);
  const keys = await propose(1, 6);
  await ready(keys);
  const shaped = 'OV-abcdefg-1234-0123456789abcdef';
  const sent = [shaped, await P.newBatchId(KEY, 'demo', 'owner@test.local', NOW - 16 * MIN), await P.newBatchId(KEY, 'demo', 'aa@test.local'),
    await P.newBatchId(KEY, 'other', 'owner@test.local'), await P.newBatchId('a-made-up-key', 'demo', 'owner@test.local')];
  for (let i = 0; i < sent.length; i++) {
    const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: [keys[i]], ov: { ...OV, batch: sent[i] } }));
    assert.strictEqual(c.done, 1, JSON.stringify(c.results));
    assert.notStrictEqual(c.batch, sent[i], sent[i]);
    assert.strictEqual(await P.batchIssued(c.batch, KEY, 'demo', 'owner@test.local'), true, 'the new one is the server\'s own');
    assert.strictEqual(prop(docs, keys[i]).confirmed.override.batch, c.batch);
    assert.ok(logs(docs, P.overrideAction('Admin owner')).every((l) => !l.details.includes(sent[i])), 'never in the log');
  }
  // The id this server gave the owner a minute ago is kept (the rest of one run, after a stop).
  const mine = await P.newBatchId(KEY, 'demo', 'owner@test.local', Date.now() - MIN);
  const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: [keys[5]], ov: { ...OV, batch: mine } }));
  assert.strictEqual(c.batch, mine);
  assert.strictEqual(prop(docs, keys[5]).confirmed.override.batch, mine);
});

/* ---------------- the other rules still hold ---------------- */

test('a full admin who is not a super admin sends a reason: only the rows that need it are refused, the others go through plainly', async () => {
  const docs = world(3);
  const theirs = await propose(1, 2); // made while Claude worked for the owner
  // The owner is no longer a super admin; aa is. Q3 is made for aa: the owner confirms it as any full admin.
  docs[`${S}/admins/owner@test.local`] = adm('owner');
  docs[`${S}/admins/aa@test.local`] = adm('aa', { super: true });
  const plain = await propose(3, 3);
  const keys = [...theirs, ...plain];
  await ready(keys);
  const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys, ov: OV }));
  assert.deepStrictEqual(c.results.map((x) => x.ok), [false, false, true], JSON.stringify(c.results));
  for (const x of c.results.slice(0, 2)) assert.strictEqual(x.error, `${AP.idOfKey(x.key)}: Only a super admin can confirm as the admin Claude works for.`);
  assert.ok(theirs.every((k) => prop(docs, k).status === 'accepted'));
  assert.strictEqual(prop(docs, plain[0]).status, 'confirmed');
  assert.strictEqual(prop(docs, plain[0]).confirmed.override, undefined, 'no override kept');
  assert.strictEqual(c.batch, undefined);
  assert.strictEqual(logs(docs, P.overrideAction('Admin owner')).length, 0);
  // The card's own route refuses it at once.
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no: AP.idOfKey(theirs[0]), override: OV })), /Only a super admin/);
});

test("a row about the confirmer's own membership is refused even with the reason, on both routes", async () => {
  // The owner is the member these are about. Claude works for him now: the proposal's own check stops it first.
  let docs = world(2);
  let keys = await propose(1, 2);
  await ready(keys);
  docs[`${S}/admins/owner@test.local`] = adm('owner', { super: true, bp: 'BP-0007' });
  const ownWords = /about your own membership|is the membership of the admin Claude works for/;
  let c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys, ov: OV }));
  assert.strictEqual(c.done, 0);
  for (const x of c.results) assert.match(x.error, ownWords);
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no: AP.idOfKey(keys[0]), override: OV })), ownWords);
  assert.ok(keys.every((k) => prop(docs, k).status === 'accepted' && !prop(docs, k).confirmed));
  // They were made for him, and Claude works for aa now: the reason lifts "Claude works for you", and confirmBlock's own-membership rule
  // still refuses them.
  docs = world(2);
  keys = await propose(1, 2);
  await ready(keys);
  docs[`${S}/admins/aa@test.local`] = adm('aa', { super: true });
  docs[`${S}/admins/owner@test.local`] = adm('owner', { super: true, bp: 'BP-0007' });
  c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys, ov: OV }));
  assert.strictEqual(c.done, 0);
  for (const x of c.results) assert.match(x.error, /^Q-\d+ is about your own membership\. A different admin must confirm it\./);
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', no: AP.idOfKey(keys[0]), override: OV })), /Q-\d+ is about your own membership\./);
  assert.ok(keys.every((k) => prop(docs, k).status === 'accepted' && !prop(docs, k).confirmed));
});
