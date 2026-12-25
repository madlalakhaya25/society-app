// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.3, "Bulk accept no longer runs out of time" (25 Dec 2026, 18:19 UTC: "Accept all" on 82 of Claude's "set the method" proposals;
// the server stopped with "CPU Time exceeded" after saving 23 of the first 25, and the page said "0 of 82 accepted"). A decide stops by
// itself before its time runs out and the page sends the rest; a row already done is skipped harmlessly; after a call that failed the
// page reads the inbox again and says what really happened; each bank line's old deposit id is worked out once. And the owner's decision
// of 25 Dec 2026 ("yes build the first option"): Claude's proposals that move no money show their evidence on the row, which counts as
// opened, so a second admin confirms 25 at once; rows that move money keep Open one by one. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as AP from '../../supabase/functions/api/lib/approvals.js';
import { forgetKept } from '../../supabase/functions/api/lib/kept.js';
import { timeBudget, CPU_LIMIT_MS, CPU_BUDGET_MS } from '../../supabase/functions/api/lib/budget.js';
import { depositId } from '../../supabase/functions/api/lib/banklines.js';
import { adminApprovals, adminApprovalOpen, adminApprovalsDecide } from '../../supabase/functions/api/lib/adminapprovals.js';
import { adminProposalAdd } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { batchesOf, sendInBatches, afterStopText, HEAVY } from '../../web/admin/apbatch.js';

const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const S = 'societies/demo', DAY = 864e5, NOW = Date.now(), ago = (d) => new Date(NOW - d * DAY), day = (d) => ago(d).toISOString().slice(0, 10);
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: 'demo', ...data } });
const keyOf = (i) => `L${i.toString(16).padStart(16, '0')}`;
const payNo = (i) => `P-${String(i).padStart(4, '0')}`;
const LIMITS = { step: 25, money: 10, records: 25 };
const applied = (a) => ({ paid: [], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: a, ahead: 0, extra: 0 } });

/** n confirmed R75 payments "Cash to an admin", each on its own saved bank line, a cash deposit of R80 (the R5 fee). */
function world(n) {
  const docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/admins/rec@test.local`]: adm('rec'),
    [`${S}/private/proposals`]: { on: true, kinds: { setMethod: { on: true } } },
    [`${S}/members/BP-0007`]: { bp: 'BP-0007', name: 'Made', surname: 'Up', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog: [], family: [] },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0007', n: 'Made', s: 'Up' }] },
    [`${S}/private/counters`]: { nextPay: 900 },
    [`${S}/stats/statements`]: { list: [{ from: day(40), to: day(1) }] },
  };
  for (let i = 1; i <= n; i++) {
    const k = keyOf(i), no = payNo(i), d = day(5 + (i % 20));
    docs[`${S}/payments/${no}`] = { no, bp: 'BP-0007', amount: 75, status: 'confirmed', method: 'Cash to an admin', source: 'cash', paidOn: d, items: [], recordedBy: 'rec@test.local', applied: applied(75), receivedAt: ago(9), decidedAt: ago(8) };
    docs[`${S}/bankLines/${k}`] = { key: k, d, desc: `CASH DEPOSIT BP0007 ACC 12345678901`, in: 80, out: 0, fee: 0, bal: 1000 + i };
    docs[`${S}/statementLines/${k}`] = { key: k, d, desc: 'CASH DEPOSIT BP0007', amount: 80, payNos: [no], bp: 'BP-0007', how: 'admin' };
  }
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
  env.timeBudget = undefined;
  forgetKept();
  return docs;
}
const propose = async (n) => {
  const out = [];
  for (let i = 1; i <= n; i++) out.push((await adminProposalAdd(robot({ kind: 'setMethod', payNo: payNo(i), lineKey: keyOf(i), method: 'Cash deposit', reason: 'the bank line shows a cash deposit' }))).no);
  return out;
};
const logs = (docs, action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
const errorsOf = (docs) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/errors/`)).map(([, d]) => d);
/** A budget whose clock moves 100 ms of CPU a row: with 1,100 ms it takes 10 rows (the 11th would not fit). */
const fakeBudget = (perRow = 100) => () => { let t = 0; const b = timeBudget({ wall: () => t, cpu: () => t }); return { ...b, row() { t += perRow; b.row(); } }; };

/* ---------------- the time budget (budget.js) ---------------- */

test('the budget stops at about 55% of the 2 s of CPU, counting the costliest row; one row is always done', () => {
  assert.strictEqual(CPU_LIMIT_MS, 2000);
  assert.ok(CPU_BUDGET_MS >= CPU_LIMIT_MS * 0.5 && CPU_BUDGET_MS <= CPU_LIMIT_MS * 0.6);
  let w = 0, c = 0;
  const b = timeBudget({ wall: () => w, cpu: () => c });
  assert.strictEqual(b.more(), true, 'before any row');
  let rows = 0;
  while (b.more()) { w += 120; c += 90; b.row(); rows++; }
  assert.strictEqual(rows, 12, '12 x 90 ms = 1,080 ms; a 13th would pass 1,100 ms');
  // A first row that costs more than the whole budget is still done: a run always moves on.
  w = 0; c = 0;
  const big = timeBudget({ wall: () => w, cpu: () => c });
  assert.strictEqual(big.more(), true); w += 3000; c += 3000; big.row();
  assert.strictEqual(big.more(), false);
  // No CPU count: the time passed stands in (CPU is never more than that). The CPU count never counts more than the time passed.
  w = 0;
  const blind = timeBudget({ wall: () => w, cpu: () => null });
  w += 600; blind.row();
  assert.deepStrictEqual([blind.spent().cpu, blind.more()], [600, false]);
  w = 0; c = 0;
  const busy = timeBudget({ wall: () => w, cpu: () => c });
  w += 100; c += 900; busy.row(); // another isolate's work in the same process
  assert.strictEqual(busy.spent().cpu, 100);
});

test('a bank line\'s old deposit id is the same however often it is asked (worked out once)', async () => {
  const l = { d: '2026-12-01', in: 80, bal: 1234.5 };
  const a = await depositId(l), b = await depositId({ ...l });
  assert.match(a, /^line[0-9a-f]{24}$/);
  assert.strictEqual(a, b);
  assert.notStrictEqual(await depositId({ ...l, bal: 1234.51 }), a);
  assert.strictEqual(await depositId({ ...l, in: 0 }), '');
});

/* ---------------- the server stops for time; the page sends the rest ---------------- */

test('a decide that runs out of time answers what it did and what is left; the page sends the rest by itself', async () => {
  const docs = world(24);
  const nos = await propose(24);
  env.timeBudget = fakeBudget(100);
  const calls = [];
  const rows = nos.map((q) => ({ key: `prop:${q}`, changes: 'records' }));
  const out = await sendInBatches('accept', rows, LIMITS, async (keys) => {
    const r = await adminApprovalsDecide(as('one', { step: 'accept', keys }));
    calls.push({ sent: keys.length, done: r.done, left: (r.remaining || []).length, first: keys[0] });
    return r;
  });
  assert.deepStrictEqual(calls.map((c) => [c.sent, c.done, c.left]), [[24, 10, 14], [14, 10, 4], [4, 4, 0]]);
  assert.strictEqual(calls[1].first, `prop:${nos[10]}`, 'what was left goes first');
  assert.strictEqual(out.stopped, null);
  assert.strictEqual(out.results.filter((x) => x.ok).length, 24);
  assert.ok(nos.every((q) => docs[`${S}/proposals/${q}`].status === 'accepted'));
  const lines = logs(docs, 'Approvals').map((l) => l.details);
  assert.match(lines[0], /^10 of 10 accepted: .* · 14 left for the next call \(time\)$/);
  assert.strictEqual(errorsOf(docs).length, 0, 'rows left for time are not problems');
});

test('the answer says which were done and which not, and stoppedForTime with the keys left', async () => {
  world(12);
  const nos = await propose(12);
  env.timeBudget = fakeBudget(100);
  const keys = nos.map((q) => `prop:${q}`);
  const r = await adminApprovalsDecide(as('one', { step: 'accept', keys }));
  assert.strictEqual(r.done, 10);
  assert.deepStrictEqual(r.doneKeys, keys.slice(0, 10));
  assert.deepStrictEqual(r.notDone, []);
  assert.strictEqual(r.stoppedForTime, true);
  assert.deepStrictEqual(r.remaining, keys.slice(10));
});

/* ---------------- a retry is harmless ---------------- */

test('a row already accepted is skipped as already done: neutral, not a refusal, not in errors/, nothing changed', async () => {
  const docs = world(3);
  const nos = await propose(3);
  const keys = nos.map((q) => `prop:${q}`);
  await adminApprovalsDecide(as('one', { step: 'accept', keys: keys.slice(0, 2) })); // the call that "failed" had saved these
  const before = JSON.stringify(docs[`${S}/proposals/${nos[0]}`]);
  const r = await adminApprovalsDecide(as('one', { step: 'accept', keys }));
  assert.deepStrictEqual(r.results.map((x) => [x.ok, !!x.already, !!x.harmless]), [[false, true, true], [false, true, true], [true, false, false]]);
  assert.match(r.results[0].error, new RegExp(`^${nos[0]} was already accepted by you: waiting for a second admin`));
  assert.strictEqual(JSON.stringify(docs[`${S}/proposals/${nos[0]}`]), before, 'the proposal is untouched');
  assert.strictEqual(errorsOf(docs).length, 0);
  assert.ok(!Object.entries(docs).some(([p, d]) => p.startsWith(`${S}/approvalOpens/`) && (d.refused || []).length), 'no refusal kept on the row');
  const line = logs(docs, 'Approvals').pop().details;
  assert.match(line, new RegExp(`^1 of 3 accepted: ${nos[2]} · already done: ${nos[0]}, ${nos[1]}$`));
  assert.strictEqual(AP.batchLine('accepted', r.results), '1 accepted · 2 already done');
  // Another admin's repeat names who did it, and is harmless too.
  const two = await adminApprovalsDecide(as('two', { step: 'accept', keys: [keys[0]] }));
  assert.match(two.results[0].error, /already accepted by Admin one: waiting/);
  assert.strictEqual(two.results[0].harmless, true);
});

/* ---------------- after a call that failed ---------------- */

test('after a call that failed, the inbox read again says what really happened: "23 of 82 accepted before the server stopped; 59 left"', async () => {
  const rows = Array.from({ length: 82 }, (_, i) => ({ key: `prop:Q-${String(65 + i).padStart(4, '0')}`, group: 'prop', changes: 'records' }));
  const big = { step: 25, money: 10, records: 25, heavy: 25 };
  const out = await sendInBatches('accept', rows, big, async () => { const e = new Error('Something went wrong on our side.'); e.network = true; e.status = 546; throw e; });
  assert.deepStrictEqual([out.sent, out.stopped.from, out.stopped.to, out.stopped.keys.length, out.stopped.left.length], [0, 1, 25, 25, 82]);
  // The inbox now: 23 of the first 25 are accepted by this admin (waiting for a second admin); the other 59 still to accept.
  const now = rows.map((r, i) => ({ key: r.key, next: i < 23 ? 'confirm' : 'accept', state: i < 23 ? 'yours' : 'accept' }));
  const a = afterStopText('accept', out, now);
  assert.strictEqual(a.text, '23 of 82 accepted before the server stopped; 59 left. Tick them again and tap to send the rest.');
  assert.deepStrictEqual([a.done.length, a.left.length], [23, 59]);
  // No signal: the same, in its own words. The inbox could not be read again: never "0 of 82", it says to look.
  const off = await sendInBatches('accept', rows, big, async () => { const e = new Error('We could not reach the system.'); e.network = true; throw e; });
  assert.match(afterStopText('accept', off, now).text, /^23 of 82 accepted before the connection was lost; 59 left/);
  assert.match(afterStopText('accept', out, null).text, /^0 of 82 accepted, and maybe more: the answer did not reach the page\. Open Approvals again/);
  // A batch the server refused with a reason (it answered) keeps the plain summary.
  const no = await sendInBatches('accept', rows, big, async () => { throw new Error('At most 25 at a time.'); });
  assert.match(afterStopText('accept', no, now).text, /^0 of 82 accepted\. Stopped at 1–25: At most 25 at a time\./);
  // The page uses it after reading the inbox again, and keeps the call's status on the error.
  const page = src('web/admin/approvals.js');
  assert.match(page, /const fresh = await load\(\);/);
  assert.match(page, /afterStopText\(step, out, fresh \?/);
  assert.match(src('web/admin/shell.js'), /if \(e\.status\) x\.status = e\.status;/);
  assert.match(src('web/admin/backend.js'), /e\.network = true; e\.status = r\.status; throw e;/);
});

test('Claude\'s proposals go 10 at a time; other rows keep the server\'s limits', () => {
  assert.strictEqual(HEAVY, 10);
  const props = Array.from({ length: 82 }, (_, i) => ({ key: `prop:Q-${1000 + i}`, group: 'prop', changes: 'records' }));
  assert.deepStrictEqual(batchesOf('accept', props, LIMITS).map((b) => b.length), [10, 10, 10, 10, 10, 10, 10, 10, 2]);
  const tops = Array.from({ length: 30 }, (_, i) => ({ key: `tus:P-${1000 + i}`, group: 'tus', changes: 'money' }));
  assert.deepStrictEqual(batchesOf('accept', tops, LIMITS).map((b) => b.length), [25, 5]);
  assert.deepStrictEqual(batchesOf('confirm', tops, LIMITS).map((b) => b.length), [10, 10, 10]);
});

/* ---------------- the owner's decision of 25 Dec 2026: evidence on the row for kinds that move no money ---------------- */

test('inline open keeps as opened only the rows it served; a money kind or an unknown kind is never opened inline', async () => {
  const docs = world(4);
  const nos = await propose(3);
  await adminApprovalsDecide(as('one', { step: 'accept', keys: nos.map((q) => `prop:${q}`) }));
  // A money kind and a kind nobody knows, waiting for a second admin (made here as records; the server reads their stored kind).
  const base = { status: 'accepted', target: { payNo: payNo(4), bp: 'BP-0007' }, change: { lineKey: keyOf(4), from: 75, to: 80, diff: 5 }, createdAt: ago(1), expiresAt: new Date(NOW + 5 * DAY), accepted: { by: 'Admin one', byEmail: 'one@test.local', at: ago(0.5) }, reason: 'invented' };
  docs[`${S}/proposals/Q-0901`] = { ...base, no: 'Q-0901', kind: 'setAmount' };
  docs[`${S}/proposals/Q-0902`] = { ...base, no: 'Q-0902', kind: 'mystery' };
  // One setMethod payment has a slip whose link cannot be made now: it is not shown and keeps Open.
  docs[`${S}/payments/${payNo(3)}`].file = 'slips/broken.jpg';
  env.files.signedUrl = async (f) => { if (/broken/.test(f)) throw new Error('store down'); return `https://files.invalid/${f}`; };
  const keys = [...nos, 'Q-0901', 'Q-0902'].map((q) => `prop:${q}`);
  const r = await adminApprovalOpen(as('two', { op: 'inline', keys }));
  assert.deepStrictEqual(r.rows.map((x) => x.key), keys.slice(0, 2));
  assert.deepStrictEqual(r.refused.map((x) => x.key).sort(), keys.slice(2).sort());
  assert.match(r.refused.find((x) => x.key === keys[2]).why, new RegExp(`^Could not load the slip of ${payNo(3)}; try again\\.`));
  assert.match(r.refused.find((x) => x.key === 'prop:Q-0901').why, /not shown on its line: open it on its own/);
  // What the row shows: the bank line (account digits masked), the payment as it is, the change. No name.
  const ev = r.rows[0];
  assert.deepStrictEqual(ev.lines.map((l) => [l.key, l.in]), [[keyOf(1), 80]]);
  assert.ok(!/12345678901/.test(ev.lines[0].desc) && /••••8901/.test(ev.lines[0].desc), ev.lines[0].desc);
  assert.deepStrictEqual(ev.facts.slice(0, 2).map(([k]) => k), [`${payNo(1)} now`, 'Change']);
  assert.match(ev.facts[1][1], /method Cash to an admin to Cash deposit/);
  assert.ok(!JSON.stringify(r).includes('Admin '), 'no admin name');
  // Kept: on the proposal (its line) and in approvalOpens with the version; nothing for the rows refused.
  const kept = (q) => docs[`${S}/approvalOpens/${AP.openId(`prop:${q}`)}`];
  assert.ok(kept(nos[0]).opened.some((o) => o.email === 'two@test.local' && o.inline && o.v));
  assert.ok(docs[`${S}/proposals/${nos[0]}`].opened.some((o) => o.email === 'two@test.local' && o.line && o.inline));
  for (const q of [nos[2], 'Q-0901', 'Q-0902']) {
    assert.ok(!kept(q) || !(kept(q).opened || []).some((o) => o.email === 'two@test.local'), q);
    assert.ok(!(docs[`${S}/proposals/${q}`].opened || []).some((o) => o && o.email === 'two@test.local'), q);
  }
  assert.match(logs(docs, 'Opened in Approvals').pop().details, new RegExp(`^2 shown on their lines: ${nos[0]}, ${nos[1]}$`));
  // The inbox marks those rows inline and opened; the money kinds are not inline.
  const rows = (await adminApprovals(as('two', {}))).rows;
  const of = (q) => rows.find((x) => x.key === `prop:${q}`);
  assert.deepStrictEqual([of(nos[0]).inline, of(nos[0]).opened], [true, true]);
  assert.ok(!of('Q-0901') || !of('Q-0901').inline);
  // Confirm of the two served works; the slip one is refused until it is opened.
  const c = await adminApprovalsDecide(as('two', { step: 'confirm', keys: keys.slice(0, 3) }));
  assert.deepStrictEqual(c.results.map((x) => x.ok), [true, true, false], JSON.stringify(c.results));
  assert.match(c.results[2].error, /Open .* first/);
  assert.ok(['Cash deposit'].includes(docs[`${S}/payments/${payNo(1)}`].method));
});

test('a row that changed after it was shown on its line says "changed since you opened it" at Confirm', async () => {
  const docs = world(2);
  const nos = await propose(2);
  await adminApprovalsDecide(as('one', { step: 'accept', keys: nos.map((q) => `prop:${q}`) }));
  const r = await adminApprovalOpen(as('two', { op: 'inline', keys: nos.map((q) => `prop:${q}`) }));
  assert.strictEqual(r.rows.length, 2);
  docs[`${S}/proposals/${nos[0]}`].accepted = { ...docs[`${S}/proposals/${nos[0]}`].accepted, at: new Date(NOW + 1000) }; // accepted again since
  const c = await adminApprovalsDecide(as('two', { step: 'confirm', keys: nos.map((q) => `prop:${q}`) }));
  assert.deepStrictEqual(c.results.map((x) => x.ok), [false, true]);
  assert.match(c.results[0].error, new RegExp(`^${nos[0]} changed since you opened it`));
  assert.strictEqual(docs[`${S}/payments/${payNo(1)}`].method, 'Cash to an admin', 'nothing changed');
});

test('a second admin confirms 25 setMethod rows shown on their lines in one tap, within the time budget', async () => {
  const docs = world(25);
  const nos = await propose(25);
  const keys = nos.map((q) => `prop:${q}`);
  await adminApprovalsDecide(as('one', { step: 'accept', keys }));
  const r = await adminApprovalOpen(as('two', { op: 'inline', keys }));
  assert.strictEqual(r.rows.length, 25);
  let spent = null;
  env.timeBudget = () => { const b = timeBudget(); spent = b; return b; };
  const c = await adminApprovalsDecide(as('two', { step: 'confirm', keys }));
  assert.strictEqual(c.done, 25, JSON.stringify(c.results.filter((x) => !x.ok).slice(0, 2)));
  assert.ok(!c.stoppedForTime);
  assert.ok(spent.spent().cpu < CPU_BUDGET_MS, `CPU ${spent.spent().cpu} ms`);
  assert.ok(nos.every((q) => docs[`${S}/proposals/${q}`].status === 'confirmed'));
  assert.ok(Array.from({ length: 25 }, (_, i) => docs[`${S}/payments/${payNo(i + 1)}`].method).every((m) => m === 'Cash deposit'));
  env.timeBudget = undefined;
});

test('"show slips inline too" (the owner, 25 Dec 2026): a slip row is opened inline only when its slip was served; a money kind with a slip is still refused', async () => {
  const docs = world(4);
  docs[`${S}/payments/${payNo(1)}`].file = 'slips/one.jpg'; // a picture: shown small on the row
  docs[`${S}/payments/${payNo(2)}`].file = 'slips/two.pdf'; // a PDF: a link
  docs[`${S}/payments/${payNo(3)}`].archived = { driveId: 'drive-invented' }; // moved to Google Drive: counts the same as on Open
  docs[`${S}/payments/${payNo(3)}`].driveUrl = 'https://drive.google.com/file/d/invented/view';
  docs[`${S}/payments/${payNo(4)}`].file = 'slips/four.jpg';
  const nos = await propose(3);
  await adminApprovalsDecide(as('one', { step: 'accept', keys: nos.map((q) => `prop:${q}`) }));
  const signed = [];
  env.files.signedUrl = async (f, secs) => { signed.push([f, secs]); return `https://files.invalid/${f}?for=${secs}`; };
  docs[`${S}/proposals/Q-0901`] = { no: 'Q-0901', kind: 'setAmount', status: 'accepted', target: { payNo: payNo(4), bp: 'BP-0007' }, change: { lineKey: keyOf(4), from: 75, to: 80, diff: 5 },
    createdAt: ago(1), expiresAt: new Date(NOW + 5 * DAY), accepted: { by: 'Admin one', byEmail: 'one@test.local', at: ago(0.5) }, reason: 'invented' };
  const keys = [...nos, 'Q-0901'].map((q) => `prop:${q}`);
  const r = await adminApprovalOpen(as('two', { op: 'inline', keys }));
  assert.deepStrictEqual(r.rows.map((x) => x.key), keys.slice(0, 3));
  assert.deepStrictEqual(r.rows.map((x) => x.slips[0]), [
    { payNo: payNo(1), url: 'https://files.invalid/slips/one.jpg?for=600', image: true },
    { payNo: payNo(2), url: 'https://files.invalid/slips/two.pdf?for=600', image: false },
    { payNo: payNo(3), drive: 'https://drive.google.com/file/d/invented/view' }]);
  assert.deepStrictEqual(signed, [['slips/one.jpg', 600], ['slips/two.pdf', 600]], 'links for 10 minutes, as Open; the money kind\'s slip is never signed');
  assert.deepStrictEqual(r.refused.map((x) => x.key), ['prop:Q-0901']);
  for (const q of nos) {
    const o = docs[`${S}/proposals/${q}`].opened.find((x) => x.email === 'two@test.local');
    assert.ok(o.slip && o.line && o.inline, q);
    assert.strictEqual(docs[`${S}/approvalOpens/${AP.openId(`prop:${q}`)}`].opened.find((x) => x.email === 'two@test.local').slips, 1);
  }
  assert.ok(!(docs[`${S}/proposals/Q-0901`].opened || []).length, 'nothing kept for the money kind');
  // Confirm needs the slip opened (proposals.confirmBlock): the inline opening counts.
  const c = await adminApprovalsDecide(as('two', { step: 'confirm', keys: keys.slice(0, 3) }));
  assert.deepStrictEqual(c.results.map((x) => x.ok), [true, true, true], JSON.stringify(c.results));
  // The page shows a picture small, loaded when it scrolls into view, full size on tap; a PDF or Drive slip as a link.
  const page = src('web/admin/approvals.js');
  assert.match(page, /<a class="pthumb" href="\$\{esc\(url\)\}" target="_blank" rel="noopener"[^>]*><img src="\$\{esc\(url\)\}"[^>]*loading="lazy"/);
  assert.match(page, /pthumb nothumb/);
});

test('a slip whose link could not be made: that row is not shown and nothing is kept for it; the others are', async () => {
  const docs = world(2);
  docs[`${S}/payments/${payNo(1)}`].file = 'slips/one.jpg';
  docs[`${S}/payments/${payNo(2)}`].file = 'slips/two.jpg';
  const nos = await propose(2);
  await adminApprovalsDecide(as('one', { step: 'accept', keys: nos.map((q) => `prop:${q}`) }));
  env.files.signedUrl = async (f) => { if (/one/.test(f)) throw new Error('store down'); return `https://files.invalid/${f}`; };
  const r = await adminApprovalOpen(as('two', { op: 'inline', keys: nos.map((q) => `prop:${q}`) }));
  assert.deepStrictEqual([r.rows.map((x) => x.key), r.refused.map((x) => x.key)], [[`prop:${nos[1]}`], [`prop:${nos[0]}`]]);
  assert.ok(!(docs[`${S}/proposals/${nos[0]}`].opened || []).some((o) => o && o.email === 'two@test.local'));
  assert.ok(!docs[`${S}/approvalOpens/${AP.openId(`prop:${nos[0]}`)}`]);
  const c = await adminApprovalsDecide(as('two', { step: 'confirm', keys: nos.map((q) => `prop:${q}`) }));
  assert.deepStrictEqual(c.results.map((x) => x.ok), [false, true]);
  assert.match(c.results[0].error, /Open .* first/);
});

/* ---------------- the review of #344 ---------------- */

/** A proposal record as the store keeps it, waiting for a second admin (accepted by Admin one). The inline call reads its stored kind. */
const waitingProp = (no, kind, target, change, more = {}) => ({ no, kind, status: 'accepted', target, change, createdAt: ago(1), expiresAt: new Date(NOW + 5 * DAY),
  accepted: { by: 'Admin one', byEmail: 'one@test.local', at: ago(0.5) }, reason: 'invented', ...more });

test('Claude (the robot) cannot show rows inline; a put-back, tieHandMoney and a row whose bank line is gone are refused', async () => {
  const docs = world(4);
  await assert.rejects(adminApprovalOpen(robot({ op: 'inline', keys: ['prop:Q-0001'] })), /Claude \(the robot\) cannot do this\. A person must do it in the app\./);
  docs[`${S}/proposals/Q-0801`] = waitingProp('Q-0801', 'putBack', { payNo: payNo(1), bp: 'BP-0007' }, { lineKey: keyOf(1), method: 'Cash to an admin', diff: 0 }, { ofKind: 'setMethod', of: 'Q-0001' });
  docs[`${S}/proposals/Q-0802`] = waitingProp('Q-0802', 'tieHandMoney', { bp: 'BP-0007' }, { lineKey: keyOf(2), entry: 'crd-BP-0007-1', amount: 80 });
  docs[`${S}/proposals/Q-0803`] = waitingProp('Q-0803', 'setMethod', { payNo: payNo(3), bp: 'BP-0007' }, { lineKey: 'L00000000000000ff', method: 'Cash deposit', was: 'Cash to an admin', amount: 75 });
  const r = await adminApprovalOpen(as('two', { op: 'inline', keys: ['prop:Q-0801', 'prop:Q-0802', 'prop:Q-0803'] }));
  assert.deepStrictEqual(r.rows, []);
  const why = Object.fromEntries(r.refused.map((x) => [x.key, x.why]));
  assert.match(why['prop:Q-0801'], /not shown on its line: open it on its own/);
  assert.match(why['prop:Q-0802'], /not shown on its line: open it on its own/);
  assert.match(why['prop:Q-0803'], /bank line L000000 is not saved any more/);
  assert.ok(!Object.keys(docs).some((p) => p.startsWith(`${S}/approvalOpens/`)), 'nothing kept');
  assert.deepStrictEqual(AP.INLINE_KINDS, ['setMethod', 'setPaidDate', 'untieSecondLine']);
});

test('untieSecondLine shows both bank lines and keeps "line" and "from" opened; a line gone before the save keeps nothing', async () => {
  const docs = world(3);
  docs[`${S}/proposals/Q-0811`] = waitingProp('Q-0811', 'untieSecondLine', { payNo: payNo(1), bp: 'BP-0007' }, { lineKey: keyOf(1), fromKey: keyOf(2), amount: 75 });
  const r = await adminApprovalOpen(as('two', { op: 'inline', keys: ['prop:Q-0811'] }));
  assert.deepStrictEqual(r.rows[0].lines.map((l) => [l.key, !!l.from]), [[keyOf(1), false], [keyOf(2), true]]);
  assert.match(r.rows[0].facts.find(([k]) => k === 'Change')[1], new RegExp(`take ${payNo(1)} off bank line ${keyOf(2).slice(0, 7)}`));
  const o = docs[`${S}/proposals/Q-0811`].opened.find((x) => x.email === 'two@test.local');
  assert.ok(o.line && o.from && o.inline && !o.slip, JSON.stringify(o));
  // setMethod's own line only: "line", never "from".
  docs[`${S}/proposals/Q-0812`] = waitingProp('Q-0812', 'setMethod', { payNo: payNo(3), bp: 'BP-0007' }, { lineKey: keyOf(3), method: 'Cash deposit', was: 'Cash to an admin', amount: 75 });
  // The bank line is deleted while it is being shown (between the read and the save): nothing is kept.
  const real = env.db.runTransaction;
  env.db.runTransaction = (fn) => { delete docs[`${S}/bankLines/${keyOf(3)}`]; env.db.runTransaction = real; return real(fn); };
  const gone = await adminApprovalOpen(as('two', { op: 'inline', keys: ['prop:Q-0812'] }));
  assert.deepStrictEqual([gone.rows.length, gone.refused[0].why], [0, 'Q-0812 changed while it was being shown. Tap Open.']);
  assert.ok(!(docs[`${S}/proposals/Q-0812`].opened || []).length);
});

test('a slip archived to Google Drive with no Drive link is not shown and not opened; links never go in the log', async () => {
  const docs = world(2);
  docs[`${S}/payments/${payNo(1)}`].archived = { driveId: 'drive-invented' }; // no driveUrl
  docs[`${S}/payments/${payNo(2)}`].file = 'slips/two.jpg';
  const nos = await propose(2);
  await adminApprovalsDecide(as('one', { step: 'accept', keys: nos.map((q) => `prop:${q}`) }));
  env.files.signedUrl = async (f) => `https://files.invalid/${f}?token=secret-invented`;
  const r = await adminApprovalOpen(as('two', { op: 'inline', keys: nos.map((q) => `prop:${q}`) }));
  assert.deepStrictEqual([r.rows.map((x) => x.key), r.refused.map((x) => x.key)], [[`prop:${nos[1]}`], [`prop:${nos[0]}`]]);
  assert.ok(!(docs[`${S}/proposals/${nos[0]}`].opened || []).some((o) => o && o.email === 'two@test.local'));
  assert.ok(!JSON.stringify(r.rows).includes('"file"'), 'the storage path is not sent as a field');
  const text = JSON.stringify([logs(docs, 'Opened in Approvals'), errorsOf(docs)]);
  assert.ok(!/files\.invalid|token|slips\//.test(text), text);
});

test('alreadyDone: a proposal already turned down or confirmed is skipped on a repeat; other rows go to their route', () => {
  const row = { key: 'prop:Q-0007', group: 'prop' }, me = { email: 'two@test.local' };
  assert.strictEqual(AP.alreadyDone('reject', row, { no: 'Q-0007', status: 'rejected' }, me), 'Q-0007 was already turned down.');
  assert.strictEqual(AP.alreadyDone('reject', row, { no: 'Q-0007', status: 'accepted' }, me), '');
  assert.strictEqual(AP.alreadyDone('confirm', row, { no: 'Q-0007', status: 'confirmed', confirmed: { byEmail: 'two@test.local' } }, me), 'Q-0007 was already confirmed by you.');
  assert.strictEqual(AP.alreadyDone('accept', { key: 'tus:P-0001', group: 'tus' }, { status: 'accepted' }, me), '');
  for (const t of ['Q-0007 was already turned down.', 'Q-0007 was already confirmed by you.']) assert.ok(AP.harmless(t), t);
});

test('the page keeps nothing as opened when it loads: the admin taps "Show these on the rows", 25 at a time; only https links go in', () => {
  const page = src('web/admin/approvals.js');
  const load = page.slice(page.indexOf('async function load()'), page.indexOf('async function load()') + 600);
  assert.ok(!/showInline|op: 'inline'/.test(load), 'load() shows nothing inline');
  assert.match(page, /Show these on the rows \(\$\{show\}\)/);
  assert.match(page, /inlineWaiting\(gkey\)\.slice\(0, 25\)/);
  assert.match(page, /const https = \(u\) => \(\/\^https:/);
});
