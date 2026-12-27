// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.6, "A super admin can confirm a batch with one reason" (the owner's decision of 25 Dec 2026, "yes build the batch confirm with
// one reason"; it changes 2.85.2's "one at a time" for this case only). The second admin recorded the payments, so she accepts and the
// owner (the super admin Claude works for) confirms with the override: now several in Approvals with one reason and one tick, each row
// checked on its own, kept with the reason and the batch's id, and logged. And stuck rows (accepted; only one admin or nobody can confirm
// them) can be ticked and turned down together as Not sure. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import { forgetKept } from '../../supabase/functions/api/lib/kept.js';
import { timeBudget } from '../../supabase/functions/api/lib/budget.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminProposalAdd, adminProposalDecide } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { sendInBatches } from '../../web/admin/apbatch.js';
import { overrideAsk, stuckOf, skipNote, stuckNote } from '../../web/admin/apwarn.js';
import { PROOF } from './evidence.mjs';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const keyOf = (i) => `L${i.toString(16).padStart(16, '0')}`;
const payNo = (i) => `P-${String(i).padStart(4, '0')}`;
const applied = (a) => ({ paid: [], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: a, ahead: 0, extra: 0 } });
const WHY = 'third admin away, I checked each bank line';
const OV = { why: WHY, own: true };

/**
 * The owner (super admin, Claude works for him), two (accepts) and rec (recorded the payments). n confirmed R75 payments "Cash to an
 * admin", each on its own saved bank line of R80 (a cash deposit): Claude proposes setting each one's method (moves no money).
 * recBy: who recorded payment i (default rec).
 */
function world(n, recBy = () => 'rec@test.local') {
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
    docs[`${S}/payments/${no}`] = { no, bp: 'BP-0007', amount: 75, status: 'confirmed', method: 'Cash to an admin', source: 'cash', paidOn: d, items: [], recordedBy: recBy(i), applied: applied(75), receivedAt: ago(9), decidedAt: ago(8) };
    docs[`${S}/bankLines/${k}`] = { key: k, d, desc: 'CASH DEPOSIT BP0007', in: 80, out: 0, fee: 0, bal: 1000 + i };
    docs[`${S}/statementLines/${k}`] = { key: k, d, desc: 'CASH DEPOSIT BP0007', amount: 80, payNos: [no], bp: 'BP-0007', how: 'admin' };
  }
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
  env.timeBudget = undefined;
  forgetKept();
  return docs;
}
const propose = async (from, to) => {
  const out = [];
  for (let i = from; i <= to; i++) out.push(`prop:${(await adminProposalAdd(robot({ kind: 'setMethod', evidence: PROOF, payNo: payNo(i), lineKey: keyOf(i), method: 'Cash deposit', reason: 'the bank line shows a cash deposit' }))).no}`);
  return out;
};
/** two accepts them; the owner shows them on their rows (opened, as Open keeps it). */
const ready = async (keys, who = 'owner') => {
  const a = await adminApprovalsDecide(as('two', { step: 'accept', keys }));
  assert.strictEqual(a.done, keys.length, JSON.stringify(a.results.filter((x) => !x.ok).slice(0, 2)));
  const r = await adminApprovalOpen(as(who, { op: 'inline', keys }));
  assert.strictEqual(r.rows.length, keys.length, JSON.stringify(r.refused));
};
const logs = (docs, action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const prop = (docs, key) => docs[`${S}/proposals/${AP.idOfKey(key)}`];
const fakeBudget = (perRow = 100) => () => { let t = 0; const b = timeBudget({ wall: () => t, cpu: () => t }); return { ...b, row() { t += perRow; b.row(); } }; };

/* ---------------- the batch confirm ---------------- */

test('the owner ticks the rows only he can confirm and confirms them with one reason: each keeps it, with own and the batch id, and a log line each', async () => {
  const docs = world(4);
  const keys = await propose(1, 4);
  await ready(keys);
  // The inbox: each row is the owner's to confirm as the admin Claude works for, with a tick (it was "confirm on its card").
  const rows = (await adminApprovals(as('owner', {}))).rows.filter((r) => keys.includes(r.key));
  assert.deepStrictEqual(rows.map((r) => [r.tick, r.state, !!r.over, r.skipAll]), keys.map(() => ['confirm', 'confirm', true, false]));
  assert.match(rows[0].chip, /^Accepted by Admin · open and confirm \(as the admin Claude works for\)$/);
  const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys, ov: OV }));
  assert.strictEqual(c.done, 4, JSON.stringify(c.results.filter((x) => !x.ok)));
  assert.match(c.batch, P.BATCH_RE);
  for (const k of keys) {
    const o = prop(docs, k).confirmed.override;
    assert.deepStrictEqual([prop(docs, k).status, o.why, o.own, o.batch, o.email], ['confirmed', WHY, true, c.batch, 'owner@test.local']);
  }
  const each = logs(docs, P.overrideAction('Admin owner'));
  assert.strictEqual(each.filter((l) => /Why: third admin away/.test(l.details) && l.details.includes(`(batch ${c.batch})`)).length, 4, 'a line for each row');
  const sum = each.filter((l) => l.details.startsWith(`${c.batch}:`));
  assert.strictEqual(sum.length, 1, 'one line for the batch');
  assert.strictEqual(sum[0].details, P.batchLogText(c.batch, keys.map(AP.idOfKey)));
  assert.doesNotMatch(sum[0].details, /BP-|Admin|third admin away/, 'Q numbers only');
  assert.ok(c.results.every((x) => x.over), 'the page hears which went through as the admin Claude works for');
});

test('a mixed batch: rows that need the override use it, a row that needs none goes through as usual and keeps no override', async () => {
  const docs = world(3);
  const mine = await propose(1, 2); // made while Claude worked for the owner
  // Another super admin whose email sorts first: Claude works for aa now. Q3 is aa's; the owner needs no override for it.
  docs[`${S}/admins/aa@test.local`] = adm('aa', { super: true });
  const theirs = await propose(3, 3);
  assert.strictEqual(prop(docs, theirs[0]).forEmail, 'aa@test.local');
  const keys = [...mine, ...theirs];
  await ready(keys);
  // Q1 and Q2 were made for the owner (forEmail): he confirms them only with the override. Q3 was made for aa: he confirms it plainly.
  const rows = new Map((await adminApprovals(as('owner', {}))).rows.map((r) => [r.key, r]));
  assert.deepStrictEqual(keys.map((k) => [rows.get(k).tick, !!rows.get(k).over]), [['confirm', true], ['confirm', true], ['confirm', false]]);
  const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys, ov: OV }));
  assert.strictEqual(c.done, 3, JSON.stringify(c.results.filter((x) => !x.ok)));
  assert.deepStrictEqual(keys.map((k) => !!prop(docs, k).confirmed.override), [true, true, false], 'the override only where the row needs it');
  assert.deepStrictEqual(c.results.map((x) => !!x.over), [true, true, false]);
  assert.strictEqual(logs(docs, "Confirmed Claude's proposal").length, 1, 'the plain one is logged as a plain confirm');
  assert.strictEqual(logs(docs, P.overrideAction('Admin owner')).find((l) => l.details.startsWith(`${c.batch}:`)).details, P.batchLogText(c.batch, mine.map(AP.idOfKey)));
});

test('a row that fails another rule is refused even with the reason: the owner recorded it, or he accepted it', async () => {
  const docs = world(3, (i) => (i === 2 ? 'owner@test.local' : 'rec@test.local'));
  const keys = await propose(1, 3);
  await ready(keys);
  const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys, ov: OV }));
  const by = new Map(c.results.map((x) => [x.key, x]));
  assert.strictEqual(by.get(keys[0]).ok, true);
  assert.strictEqual(by.get(keys[1]).ok, false);
  assert.match(by.get(keys[1]).error, /You recorded or added what Q-\d+ corrects/);
  assert.strictEqual(prop(docs, keys[1]).status, 'accepted', 'nothing changed');
  // B is never A: a row the owner accepted himself is refused with the reason too.
  world(1);
  const [k] = await propose(1, 1);
  await adminApprovalsDecide(as('owner', { step: 'accept', keys: [k] }));
  await adminApprovalOpen(as('owner', { op: 'inline', keys: [k] }));
  const mine = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: [k], ov: OV }));
  assert.strictEqual(mine.done, 0);
  assert.match(mine.results[0].error, /^You accepted Q-\d+\. A different full admin must confirm it\./);
});

test('no reason, or a short one, or no tick: the rows that need it are refused, the others go through; a row not opened is refused', async () => {
  const docs = world(3);
  const mine = await propose(1, 2);
  docs[`${S}/admins/aa@test.local`] = adm('aa', { super: true });
  const theirs = await propose(3, 3); // made for aa: the owner confirms it plainly
  const keys = [...mine, ...theirs];
  await ready(keys);
  for (const [ov, why] of [[undefined, /^Claude works for you/], [{ why: 'ok', own: true }, /: Say why you confirm it yourself, in at least 10 letters/], [{ why: WHY, own: false }, /: Tick "I confirm this myself and am responsible for it"\./]]) {
    const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: mine, ...(ov ? { ov } : {}) }));
    assert.strictEqual(c.done, 0);
    assert.ok(c.results.every((x) => why.test(x.error)), JSON.stringify(c.results));
    assert.strictEqual(c.batch, undefined);
  }
  const num = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: mine, ov: { why: `${WHY} 0821234567`, own: true } }));
  assert.ok(num.results.every((x) => /may not hold a cellphone, ID or account number/.test(x.error)), 'never a long number in the log');
  const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys, ov: { why: 'short', own: true } }));
  assert.deepStrictEqual(c.results.map((x) => x.ok), [false, false, true], 'the plain one goes through');
  assert.ok(mine.every((k) => prop(docs, k).status === 'accepted'));
  assert.strictEqual(prop(docs, theirs[0]).confirmed.override, undefined);
  // Still opened first, with or without the reason.
  world(1);
  const [k] = await propose(1, 1);
  await adminApprovalsDecide(as('two', { step: 'accept', keys: [k] }));
  const no = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: [k], ov: OV }));
  assert.match(no.results[0].error, /open/i);
});

test('the reason goes with Confirm only, at most 25 at a time; a page cannot send a batch id to a single confirm', async () => {
  world(1);
  const [k] = await propose(1, 1);
  await assert.rejects(adminApprovalsDecide(as('owner', { step: 'accept', keys: [k], ov: OV })), /Confirm only/);
  await assert.rejects(adminApprovalsDecide(as('owner', { step: 'reject', keys: [k], chip: 'unsure', ov: OV })), /Confirm only/);
  assert.strictEqual(P.OVERRIDE_BATCH_MAX, AP.RECORDS_MAX);
  const many = Array.from({ length: 26 }, (_, i) => `prop:Q-${String(i + 1).padStart(4, '0')}`);
  await assert.rejects(adminApprovalsDecide(as('owner', { step: 'confirm', keys: many, ov: OV })), /At most 25/);
  // The card's own confirm: one at a time, unchanged; a batch id sent from a page is not kept.
  const docs = world(2);
  const keys = await propose(1, 2);
  await ready(keys);
  await assert.rejects(adminProposalDecide(as('owner', { step: 'confirm', nos: keys.map(AP.idOfKey), override: OV })), /one at a time/);
  await adminProposalDecide(as('owner', { step: 'confirm', no: AP.idOfKey(keys[0]), override: { ...OV, batch: 'OV-abcdefg-1234' }, ovBatch: 'OV-abcdefg-1234' }));
  const o = prop(docs, keys[0]).confirmed.override;
  assert.deepStrictEqual([o.why, o.own, o.batch], [WHY, true, undefined]);
  assert.strictEqual(P.BATCH_RE.test(await P.newBatchId('x', 'demo', 'owner@test.local')), true);
});

test('Claude (the robot) can never send the reason', async () => {
  world(1);
  const [k] = await propose(1, 1);
  await assert.rejects(adminApprovalsDecide(robot({ step: 'confirm', keys: [k], ov: OV })));
  assert.notStrictEqual(P.overrideBlock({ robot: true, super: true }, OV), '');
});

test('stopped for time: the rest goes in the next call with the same reason and the same batch id', async () => {
  const docs = world(14);
  const keys = await propose(1, 14);
  await ready(keys);
  env.timeBudget = fakeBudget(100); // 10 rows a call
  const sent = [];
  let bid = '';
  const out = await sendInBatches('confirm', keys.map((key) => ({ key, group: 'prop', changes: 'records' })), { step: 25, money: 10, records: 25, heavy: 25 }, async (batch) => {
    const r = await adminApprovalsDecide(as('owner', { step: 'confirm', keys: batch, ov: { ...OV, ...(bid ? { batch: bid } : {}) } }));
    sent.push([batch.length, r.done, (r.remaining || []).length, r.batch]);
    if (r.batch) bid = r.batch;
    return r;
  });
  assert.deepStrictEqual(sent.map((x) => x.slice(0, 3)), [[14, 10, 4], [4, 4, 0]]);
  assert.strictEqual(sent[0][3], sent[1][3], 'the same batch id');
  assert.strictEqual(out.results.filter((x) => x.ok).length, 14);
  assert.ok(keys.every((k) => prop(docs, k).confirmed.override.batch === bid));
  const sums = logs(docs, P.overrideAction('Admin owner')).filter((l) => l.details.startsWith(`${bid}:`));
  assert.deepStrictEqual(sums.map((l) => l.details.split(': ')[0]), [bid, bid], 'one summary line a call');
  env.timeBudget = undefined;
});

/* ---------------- stuck rows: turned down together ---------------- */

test('a stuck row (accepted, nobody can confirm it) can be ticked and turned down in bulk as Not sure', async () => {
  // The owner accepted them; rec recorded them: only two could confirm. 2.88.8: one admin is not stuck, and the owner (who accepted
  // them) is never told to turn them down.
  const docs = world(3);
  const keys = await propose(1, 3);
  const a = await adminApprovalsDecide(as('owner', { step: 'accept', keys }));
  assert.strictEqual(a.done, 3);
  const mine = (await adminApprovals(as('owner', {}))).rows.filter((r) => keys.includes(r.key));
  // 2.88.9: the owner's tick on them is for taking his accept back only (never Turn down).
  assert.deepStrictEqual(mine.map((r) => [r.state, r.tick, !!r.stuck, r.confirmers]), keys.map(() => ['yours', 'unaccept', false, 1]));
  assert.strictEqual(stuckNote(mine[0]), 'Waiting for the one admin who can confirm it.');
  // two can confirm them: not stuck for two (a Confirm tick).
  const forTwo = (await adminApprovals(as('two', {}))).rows.filter((r) => keys.includes(r.key));
  assert.ok(forTwo.every((r) => r.tick === 'confirm' && !r.stuck));
  // two is no longer an admin (active: false): nobody can confirm them now, not even with the override (the owner accepted them).
  docs[`${S}/admins/two@test.local`].active = false;
  const rows = (await adminApprovals(as('rec', {}))).rows.filter((r) => keys.includes(r.key));
  assert.deepStrictEqual(rows.map((r) => [r.state, r.tick, r.stuck, r.skipAll, r.confirmers]), keys.map(() => ['waiting', 'reject', true, true, 0]));
  assert.strictEqual(stuckOf(rows).length, 3);
  assert.match(stuckNote(rows[0]), /^Stuck\? No admin can confirm this now\./);
  const r = await adminApprovalsDecide(as('rec', { step: 'reject', keys, chip: 'unsure' }));
  assert.strictEqual(r.done, 3, JSON.stringify(r.results));
  assert.ok(keys.every((k) => prop(docs, k).status === 'rejected' && prop(docs, k).rejected.chip === 'unsure'));
  // "Not sure" never switches the kind off (only "Wrong record" counts against Claude).
  assert.notStrictEqual(((docs[`${S}/private/proposals`].kinds || {}).setMethod || {}).on, false);
  assert.strictEqual(logs(docs, "Claude's proposals switched off by themselves").length, 0);
});

test('Accept and Confirm skip a stuck row; the robot cannot turn one down', async () => {
  const docs = world(2);
  const keys = await propose(1, 2);
  await adminApprovalsDecide(as('owner', { step: 'accept', keys }));
  // The server refuses them for the owner whatever a page sends (he accepted them).
  const c = await adminApprovalsDecide(as('owner', { step: 'confirm', keys, ov: OV }));
  assert.strictEqual(c.done, 0);
  const acc = await adminApprovalsDecide(as('owner', { step: 'accept', keys }));
  assert.strictEqual(acc.done, 0);
  assert.ok(keys.every((k) => prop(docs, k).status === 'accepted'));
  await assert.rejects(adminApprovalsDecide(robot({ step: 'reject', keys, chip: 'unsure' })));
  // The page: Accept and Confirm send only rows ticked for them, and say the stuck ones were left out.
  assert.strictEqual(skipNote(0), '');
  assert.strictEqual(skipNote(1), '1 stuck row was left out: only Turn down takes it.');
  assert.strictEqual(skipNote(17), '17 stuck rows were left out: only Turn down takes them.');
  const page = src('web/admin/approvals.js');
  assert.match(page, /r\.key === k && r\.tick === 'accept'\)\), note = skipped\(\);/);
  assert.match(page, /r\.key === k && r\.tick === 'confirm'\)\);\s*const notOpen = keys\.filter\(unopened\), note = skipped\(\);/);
  assert.match(page, /data-aptickstuck/);
  assert.match(page, /Tick the stuck ones \(\$\{stuck\}\)/);
  // "Tick all" takes only rows that go now (skipAll false): never a stuck row.
  assert.match(page, /const goesNow = \(r\) => tickable\(r\) && !r\.skipAll;/);
});

test('rowState (pure): a stuck row only when nobody can confirm it (2.88.8); an override row ticks for Confirm; the words of the question', () => {
  const row = (extra) => ({ key: 'prop:Q-0001', group: 'prop', next: 'confirm', mayConfirm: 'Claude works for you…', ...extra });
  const a = { name: 'Admin two', email: 'two@test.local', verb: 'Accepted' };
  assert.deepStrictEqual([AP.rowState(row({ confirmers: 0 }), a, 'owner@test.local').tick, AP.rowState(row({ confirmers: 1 }), a, 'owner@test.local').tick], ['reject', '']);
  assert.deepStrictEqual([AP.rowState(row({ confirmers: 0, onlyOverride: true }), a, 'owner@test.local').tick, AP.rowState(row({ confirmers: 0, overridable: true }), a, 'owner@test.local').tick], ['', '']);
  assert.strictEqual(AP.rowState(row({ confirmers: 0 }), a, 'two@test.local').tick, '', 'never for the admin who accepted it');
  assert.strictEqual(AP.rowState(row({ confirmers: 2 }), a, 'owner@test.local').tick, '');
  assert.strictEqual(AP.rowState(row({}), a, 'owner@test.local').tick, '', 'no count: no tick');
  assert.strictEqual(AP.rowState({ ...row({ confirmers: 0 }), group: 'undo' }, a, 'owner@test.local').tick, '', "only Claude's proposals");
  const over = AP.rowState(row({ mayConfirm: 'yes', mayOverride: true, confirmers: 0 }), a, 'owner@test.local');
  assert.deepStrictEqual([over.tick, over.over, over.stuck], ['confirm', true, undefined]);
  assert.deepStrictEqual(overrideAsk(4, 6), { title: 'Confirm these 6?', text: 'You confirm 4 of these as the super admin Claude works for, held responsible for each. The same reason is kept on every one.' });
  assert.strictEqual(overrideAsk(1, 1).title, 'Confirm this one yourself?');
  assert.match(src('web/admin/approvals.js'), /confirmOver\(keys, k, conf\)/);
  assert.match(src('web/admin/approvals.js'), /tick: OVERRIDE_TICK/);
});
