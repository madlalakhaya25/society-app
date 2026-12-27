// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.9, "Take back your accept, and mark an admin away". On 26 Dec 2026 at 07:07 UTC the owner accepted 18 of Claude's proposals
// (Q-0150 to Q-0167) about payments the second admin recorded. Then only the third admin could confirm them, and he is away for days; the
// warning was amber ("Only one other admin can confirm this") because he counted. Now the admin who accepted one can take the accept
// back (a super admin can take back anyone's, with a reason), one by one or in bulk in Approvals, and a super admin can mark a full admin
// away until a day, so the warnings stop counting them. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import { forgetKept } from '../../supabase/functions/api/lib/kept.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminProposalAdd, adminProposalDecide, adminProposals, adminProposalOpen } from '../../supabase/functions/api/lib/adminproposals.js';
import { adminSetAway } from '../../supabase/functions/api/lib/admin.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { batchesOf, doneNow } from '../../web/admin/apbatch.js';
import { acceptWarn, stuckNote, mineOf, YOURS_BACK } from '../../web/admin/apwarn.js';
import { awayUntil, awayLast, saToday, AWAY_MAX_DAYS } from '../../web/admin/adminux.js';
import { unacceptProblem } from '../../web/admin/propwait.js';
import { PROOF } from './evidence.mjs';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const sa = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const keyOf = (i) => `L${i.toString(16).padStart(16, '0')}`;
const payNo = (i) => `P-${String(i).padStart(4, '0')}`;
const applied = (a) => ({ paid: [], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: a, ahead: 0, extra: 0 } });
const WHY = 'he accepted by mistake, the third admin is away';

/**
 * The owner (super admin, Claude works for him), two (the second admin, who recorded the payments) and three (the third admin). n
 * confirmed R75 payments "Cash to an admin", each on its own saved R80 bank line: Claude proposes setting each one's method.
 */
function world(n, more = {}) {
  const docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/owner@test.local`]: adm('owner', { super: true }), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/three@test.local`]: adm('three', more.three || {}),
    [`${S}/admins/four@test.local`]: adm('four', { role: 'limited' }),
    [`${S}/private/proposals`]: { on: true, kinds: { setMethod: { on: true } } },
    [`${S}/members/BP-0007`]: { bp: 'BP-0007', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0007', n: 'Made', s: 'Up' }] },
    [`${S}/private/counters`]: { nextPay: 900 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(1) }] },
  };
  for (let i = 1; i <= n; i++) {
    const k = keyOf(i), no = payNo(i), d = day(5 + (i % 20));
    docs[`${S}/payments/${no}`] = { no, bp: 'BP-0007', amount: 75, status: 'confirmed', method: 'Cash to an admin', source: 'cash', paidOn: d, items: [], recordedBy: 'two@test.local', applied: applied(75), receivedAt: ago(9), decidedAt: ago(8) };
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
  for (let i = from; i <= to; i++) out.push((await adminProposalAdd(robot({ kind: 'setMethod', evidence: PROOF, payNo: payNo(i), lineKey: keyOf(i), method: 'Cash deposit', reason: 'the bank line shows a cash deposit' }))).no);
  return out;
};
const accept = async (who, nos) => {
  const r = await adminApprovalsDecide(as(who, { step: 'accept', keys: nos.map((q) => `prop:${q}`) }));
  assert.strictEqual(r.done, nos.length, JSON.stringify(r.results.filter((x) => !x.ok).slice(0, 2)));
};
const logs = (docs, action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const prop = (docs, no) => docs[`${S}/proposals/${no}`];
const err = async (p) => { try { await p; } catch (e) { return String(e.message); } return ''; };
const back = (who, no, extra = {}) => adminProposalDecide(as(who, { step: 'unaccept', no, ...extra }));
const rowOf = async (who, no) => (await adminApprovals(as(who, {}))).rows.find((r) => r.key === `prop:${no}`);
const away = (until) => ({ away: { until, by: 'Admin owner', at: ago(1) } });

/* ---------------- taking back an accept ---------------- */

test('take back: proposed again, the accept and every opening cleared, kept on the proposal, logged with the Q number', async () => {
  const docs = world(1);
  const [q] = await propose(1, 1);
  await accept('owner', [q]);
  // three opens the bank line on the card and in Approvals: both are cleared by the take-back.
  await adminProposalOpen(as('three', { no: q, what: 'line' }));
  await adminApprovalOpen(as('three', { op: 'inline', keys: [`prop:${q}`] }));
  assert.ok(prop(docs, q).opened.length && docs[`${S}/approvalOpens/prop_${q}`].opened.length);
  const r = await back('owner', q);
  assert.deepStrictEqual(r.results[0], { no: q, ok: true, status: 'proposed' });
  const x = prop(docs, q);
  assert.deepStrictEqual([x.status, x.accepted, x.opened], ['proposed', null, []]);
  assert.deepStrictEqual(docs[`${S}/approvalOpens/prop_${q}`].opened, []);
  assert.strictEqual(x.unaccepted.length, 1);
  assert.deepStrictEqual(Object.keys(x.unaccepted[0]).sort(), ['at', 'byEmail']);
  assert.strictEqual(x.unaccepted[0].byEmail, 'owner@test.local');
  const l = logs(docs, P.UNACCEPT_ACTION);
  assert.strictEqual(l.length, 1);
  assert.match(l[0].details, new RegExp(`${q} `));
  // It counts for nothing against Claude: no kind switched off, and autoOff finds nothing decided.
  assert.strictEqual(logs(docs, "Claude's proposals switched off by themselves").length, 0);
  assert.strictEqual(P.autoOff([x]), '');
  // Anyone may accept it again: the second admin too (she recorded it, so she may accept but never confirm).
  await accept('two', [q]);
  assert.deepStrictEqual([prop(docs, q).status, prop(docs, q).accepted.byEmail], ['accepted', 'two@test.local']);
});

test('who: the robot never, another non-super admin never, a super admin only with a reason; never once confirmed or running', async () => {
  const docs = world(3);
  const [q1, q2, q3] = await propose(1, 3);
  await accept('three', [q1, q2, q3]);
  // The robot: no route lets it (a person's step), whatever it sends.
  assert.match(await err(adminProposalDecide(robot({ step: 'unaccept', no: q1 }))), /Claude \(the robot\) cannot do this/);
  assert.strictEqual(P.unacceptBlock(prop(docs, q1), { robot: true, email: 'three@test.local', role: 'robot' }), 'Claude (the robot) cannot do this. A person must do it in the app.');
  // Another full admin who is not a super admin.
  assert.match(await err(back('two', q1)), /Only the admin who accepted Q-\d+, or a super admin with a reason, can take the accept back/);
  // A limited admin never reaches it (full admins only).
  assert.match(await err(back('four', q1)), /Only full admins/);
  // A super admin: a reason of at least 10 letters, never a long number.
  assert.match(await err(back('owner', q1)), /Say why you take back another admin's accept, in at least 10 letters/);
  assert.match(await err(back('owner', q1, { why: 'call 0821234567 about it please' })), /cellphone, ID or account number/);
  assert.strictEqual(prop(docs, q1).status, 'accepted', 'nothing changed');
  const ok = await back('owner', q1, { why: WHY });
  assert.strictEqual(ok.results[0].status, 'proposed');
  const l = logs(docs, P.UNACCEPT_ACTION).pop();
  assert.match(JSON.stringify(l), /taken back by a super admin\. Why: he accepted by mistake/);
  // Twice: harmless words.
  const twice = await err(back('three', q1));
  assert.match(twice, /was already taken back: it waits to be accepted/);
  assert.ok(AP.harmless(twice));
  // Confirmed: never. (The owner confirms q2 with the override: three accepted it, two recorded it.)
  await adminProposalOpen(as('owner', { no: q2, what: 'line' }));
  await adminProposalDecide(as('owner', { step: 'confirm', no: q2, override: { why: 'checked the bank line myself', own: true } }));
  assert.strictEqual(prop(docs, q2).status, 'confirmed');
  assert.match(await err(back('three', q2)), /is confirmed now/);
  // Running (a confirm being made): never.
  docs[`${S}/proposals/${q3}`] = { ...prop(docs, q3), status: 'running', runAt: new Date() };
  assert.match(await err(back('three', q3)), /is being confirmed now/);
  // A put-back (its asker accepted it by asking): never; Not right turns it down.
  assert.match(P.unacceptBlock({ no: 'Q-0009', kind: 'putBack', status: 'accepted', accepted: { byEmail: 'three@test.local' } }, adm('three')), /Turn it down/);
});

test('bulk in Approvals: the 18 rows he accepted get a tick for Take back only; one tap takes them all back, 25 a call', async () => {
  const docs = world(18);
  const nos = await propose(1, 18);
  await accept('owner', nos);
  const rows = (await adminApprovals(as('owner', {}))).rows.filter((r) => r.group === 'prop');
  assert.strictEqual(rows.length, 18);
  assert.ok(rows.every((r) => r.state === 'yours' && r.tick === 'unaccept' && r.skipAll && r.mayUnaccept === 'own'), JSON.stringify(rows[0]));
  assert.strictEqual(mineOf(rows).length, 18, '"Tick the ones you accepted (18)"');
  // For the second admin (she did not accept them) there is no take-back tick.
  const hers = (await adminApprovals(as('two', {}))).rows.filter((r) => r.group === 'prop');
  assert.ok(hers.every((r) => r.tick !== 'unaccept' && !mineOf([r]).length));
  // The page sends them in batches of 25 (no bank record is read for this step).
  assert.deepStrictEqual(batchesOf('unaccept', rows, {}).map((b) => b.length), [18]);
  assert.deepStrictEqual(batchesOf('accept', rows, {}).map((b) => b.length), [10, 8], 'Accept keeps 10 a batch');
  const r = await adminApprovalsDecide(as('owner', { step: 'unaccept', keys: rows.map((x) => x.key) }));
  assert.strictEqual(r.done, 18, JSON.stringify(r.results.filter((x) => !x.ok).slice(0, 2)));
  assert.ok(nos.every((q) => prop(docs, q).status === 'proposed'));
  assert.strictEqual(logs(docs, P.UNACCEPT_ACTION).length, 18);
  assert.match(logs(docs, 'Approvals').pop().details, /18 of 18 taken back/);
  // Sent again: already done, harmless.
  const again = await adminApprovalsDecide(as('owner', { step: 'unaccept', keys: rows.slice(0, 2).map((x) => x.key) }));
  assert.ok(again.results.every((x) => !x.ok && x.already && x.harmless));
  // The page reads them as done (back to Accept); the second admin can accept them all now.
  const now = (await adminApprovals(as('two', {}))).rows.filter((r) => r.group === 'prop');
  assert.ok(now.every((x) => x.state === 'accept' && x.tick === 'accept' && doneNow('unaccept', x)));
  await accept('two', nos);
  // A row that is not one of Claude's proposals has no accept to take back here; more than 25 are refused.
  assert.ok(nos.every((q) => prop(docs, q).status === 'accepted'));
  const many = Array.from({ length: 26 }, (_, i) => `prop:Q-${String(9000 + i).padStart(4, '0')}`);
  assert.match(await err(adminApprovalsDecide(as('owner', { step: 'unaccept', keys: many }))), /At most 25/);
});

test('the server re-checks in the save: a row confirmed by someone else meanwhile is refused, the others go through', async () => {
  const docs = world(2);
  const [q1, q2] = await propose(1, 2);
  await accept('three', [q1, q2]);
  await adminProposalOpen(as('owner', { no: q2, what: 'line' }));
  await adminProposalDecide(as('owner', { step: 'confirm', no: q2, override: { why: 'checked the bank line myself', own: true } }));
  const r = await adminApprovalsDecide(as('three', { step: 'unaccept', keys: [`prop:${q1}`, `prop:${q2}`] }));
  assert.strictEqual(r.done, 1);
  assert.match(r.results.find((x) => x.key === `prop:${q2}`).error, /confirmed now/);
  assert.deepStrictEqual([prop(docs, q1).status, prop(docs, q2).status], ['proposed', 'confirmed']);
});

/* ---------------- an admin marked away ---------------- */

test('the live case: the third admin marked away is not counted, so the owner sees red before accepting, and his way out after', async () => {
  // Before the mark: amber ("only one other admin").
  world(1);
  const [q0] = await propose(1, 1);
  const before = await rowOf('owner', q0);
  assert.deepStrictEqual([before.confirmers, acceptWarn(before).level], [1, 'warn']);
  // Marked away until the day after tomorrow: red, "Nobody else can confirm this".
  const docs = world(1, { three: away(sa(NOW + 2 * DAY)) });
  const [q] = await propose(1, 1);
  const r = await rowOf('owner', q);
  assert.strictEqual(r.confirmers, 0);
  assert.ok(!r.onlyOverride && !r.overridable);
  assert.deepStrictEqual(acceptWarn(r), { level: 'err', text: 'Nobody else can confirm this if you accept it. Let another admin accept it instead.' });
  // He accepts anyway: his row says so, with the way out (take it back); for the second admin it is stuck (Turn down only).
  await accept('owner', [q]);
  const mine = await rowOf('owner', q);
  assert.deepStrictEqual([mine.state, mine.tick, mine.confirmers], ['yours', 'unaccept', 0]);
  assert.strictEqual(stuckNote(mine), YOURS_BACK);
  const hers = await rowOf('two', q);
  assert.deepStrictEqual([hers.state, hers.tick, !!hers.stuck], ['waiting', 'reject', true]);
  // Only a count: the away admin still signs in and confirms (never blocked).
  await adminProposalOpen(as('three', { no: q, what: 'line' }));
  const c = await adminProposalDecide(as('three', { step: 'confirm', no: q }));
  assert.strictEqual(c.results[0].status, 'confirmed');
  assert.strictEqual(prop(docs, q).confirmed.byEmail, 'three@test.local');
});

test('the away mark ends by itself after its day (pure, the server and the page agree)', () => {
  const t0 = Date.parse('2026-12-26T10:00:00Z');
  const a = adm('three', away('2026-12-28'));
  for (const [when, is] of [['2026-12-26T10:00:00Z', true], ['2026-12-28T21:59:00Z', true], ['2026-12-28T22:00:00Z', false], ['2027-01-02T08:00:00Z', false]]) {
    assert.strictEqual(P.awayNow(a, Date.parse(when)), is, when);
    assert.strictEqual(!!awayUntil(a, Date.parse(when)), is, `page ${when}`);
  }
  assert.strictEqual(awayUntil(a, t0), '2026-12-28');
  assert.strictEqual(P.awayNow(adm('three'), t0), false);
  assert.strictEqual(P.awayNow(adm('three', { away: null }), t0), false);
  const ADMINS = [adm('owner', { super: true }), adm('two'), a];
  const PROP = { no: 'Q-0001', kind: 'setMethod', status: 'proposed', target: { bp: 'BP-0007', payNo: 'P-0001' }, change: { lineKey: keyOf(1) } };
  const ctx = (now) => ({ bosses: ['owner@test.local'], recorders: ['two@test.local'], now });
  assert.strictEqual(P.confirmersOf(PROP, ADMINS, 'owner@test.local', ctx(t0)).confirmers, 0, 'away: not counted');
  assert.strictEqual(P.confirmersOf(PROP, ADMINS, 'owner@test.local', ctx(Date.parse('2026-12-29T06:00:00Z'))).confirmers, 1, 'the day passed: counted again');
  // An away super admin is not counted for the override either.
  const owner = adm('owner', { super: true, ...away('2026-12-28') });
  assert.deepStrictEqual(P.confirmersOf(PROP, [owner, adm('two'), adm('three')], 'three@test.local', ctx(t0)), { confirmers: 0, onlyOverride: false });
});

test('marking away: a super admin only, a full admin, today to 30 days ahead; back by hand; logged; the robot never', async () => {
  const docs = world(0);
  const today = sa(NOW), last = sa(Date.parse(`${today}T00:00:00Z`) + 30 * DAY + 12 * 36e5);
  assert.match(await err(adminSetAway(as('two', { email: 'three@test.local', until: today }))), /Only a super admin can mark an admin away/);
  assert.ok(await err(adminSetAway(robot({ email: 'three@test.local', until: today }))));
  assert.match(await err(adminSetAway(as('owner', { email: 'four@test.local', until: today }))), /Only a full admin can be marked away/);
  assert.match(await err(adminSetAway(as('owner', { email: 'nobody@test.local', until: today }))), /Admin not found/);
  assert.match(await err(adminSetAway(as('owner', { email: 'three@test.local', until: sa(NOW - DAY) }))), /That day is past/);
  assert.match(await err(adminSetAway(as('owner', { email: 'three@test.local', until: sa(Date.parse(`${last}T12:00:00Z`) + DAY) }))), /At most 30 days ahead/);
  assert.match(await err(adminSetAway(as('owner', { email: 'three@test.local', until: '28 Dec' }))), /Choose the day/);
  assert.match(await err(adminSetAway(as('owner', { email: 'three@test.local', until: null }))), /is not marked away/);
  const r = await adminSetAway(as('owner', { email: 'three@test.local', until: last }));
  assert.deepStrictEqual(r, { ok: true, until: last });
  const a = docs[`${S}/admins/three@test.local`];
  assert.deepStrictEqual([a.away.until, a.away.by, a.role, a.name], [last, 'Admin owner', 'full', 'Admin three'], 'only away changed');
  assert.ok(a.away.at instanceof Date);
  assert.match(JSON.stringify(logs(docs, 'Marked an admin away')), new RegExp(`Admin three: away until ${last}`));
  await adminSetAway(as('owner', { email: 'three@test.local', until: '' }));
  assert.strictEqual(docs[`${S}/admins/three@test.local`].away, null);
  assert.strictEqual(logs(docs, 'Marked an admin back').length, 1);
  // The page's date box: today to 30 days ahead, the same as the server.
  assert.strictEqual(AWAY_MAX_DAYS, P.AWAY_MAX_DAYS);
  assert.deepStrictEqual([saToday(NOW), awayLast(NOW)], [today, last]);
  assert.deepStrictEqual(P.cleanAwayUntil(last, NOW), { until: last });
});

/* ---------------- no names to the page or the robot ---------------- */

test('the take-back history never reaches a page or Claude: a page gets a count, Claude nothing', async () => {
  const docs = world(1);
  const [q] = await propose(1, 1);
  await accept('owner', [q]);
  await back('owner', q);
  await accept('three', [q]);
  await back('owner', q, { why: WHY });
  assert.strictEqual(prop(docs, q).unaccepted.length, 2);
  const page = (await adminProposals(as('two', {}))).list.find((p) => p.no === q);
  assert.ok(!('unaccepted' in page));
  assert.strictEqual(page.unacceptedN, 2);
  const bot = await adminProposals(robot({}));
  const it = bot.list.find((p) => p.no === q);
  assert.ok(!('unaccepted' in it) && !('unacceptedN' in it) && !('mayUnaccept' in it));
  assert.ok(!/@test\.local|Admin (owner|two|three)/.test(JSON.stringify(bot.list)), 'no email or name for Claude');
  const rows = (await adminApprovals(as('two', {}))).rows;
  assert.ok(!/unaccepted|owner@test\.local|three@test\.local/.test(JSON.stringify(rows)), 'Approvals: numbers only');
  // An away mark is never in Approvals either (only its effect on the numbers).
  docs[`${S}/admins/three@test.local`].away = { until: sa(NOW + DAY), by: 'Admin owner', at: new Date() };
  assert.ok(!/away/.test(JSON.stringify((await adminApprovals(as('two', {}))).rows)));
});

test('the page checks: the reason for another admin\'s accept, and Take back never mixes with Turn down', () => {
  assert.match(unacceptProblem('short'), /at least 10 letters/);
  assert.match(unacceptProblem('call him on 082 123 4567 first'), /9 or more digits/);
  assert.strictEqual(unacceptProblem(WHY), '');
  assert.strictEqual(mineOf([{ group: 'prop', state: 'yours', tick: '' }, { group: 'prop', state: 'waiting', tick: 'reject', stuck: true }]).length, 0);
  // rowState: only one of Claude's proposals that the server says this admin may take back.
  const a = { name: 'Admin owner', email: 'owner@test.local', verb: 'Accepted' };
  const row = (more) => ({ key: 'prop:Q-0001', group: 'prop', next: 'confirm', mayConfirm: 'You accepted Q-0001.', confirmers: 0, ...more });
  assert.strictEqual(AP.rowState(row({ mayUnaccept: 'own' }), a, 'owner@test.local').tick, 'unaccept');
  assert.strictEqual(AP.rowState(row({}), a, 'owner@test.local').tick, '');
  assert.strictEqual(AP.rowState({ ...row({ mayUnaccept: 'own' }), group: 'undo' }, a, 'owner@test.local').tick, '');
  assert.notStrictEqual(AP.rowState(row({ mayUnaccept: 'super' }), a, 'two@test.local').tick, 'unaccept', 'Approvals: only your own');
});
