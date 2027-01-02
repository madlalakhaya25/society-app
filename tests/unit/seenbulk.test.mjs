// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.3, Claude's "seen in the bank" marks in Approvals (the owner, 26 Dec 2026: 96 rows and no way to do several at once):
//   the list leaves out a mark whose confirmed payment already has a bank line (there is nothing to decide), and never touches the mark;
//   adminSeenDecide takes several (nos), each by the same rules and in its own save: 25 to accept, 10 to confirm, a result for each;
//   the page ticks them with the inbox's rows, and never mixes accept with confirm, nor a seen mark with an inbox row in one call.
// The page itself is run here with a small stand-in for the browser. Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminSeenDecide, adminSeenPending, adminWaitingMoney, SEEN_MANY } from '../../supabase/functions/api/lib/money.js';
import { seenCounts, seenPending } from '../../supabase/functions/api/lib/banked.js';
import { timeBudget } from '../../supabase/functions/api/lib/budget.js';
import { KEY_RE } from '../../supabase/functions/api/lib/approvals.js';
import { memDb } from './memdb.mjs';
import * as batch from '../../web/admin/apbatch.js';
import { allItems, markRow, pageCounts } from '../../web/admin/aprows.js';
import { doneHere } from '../../web/admin/apdone.js';

const SID = 'demo', S = `societies/${SID}`;
const A = 'a@test.local', B = 'b@test.local', C = 'c@test.local';
const MARK = { at: new Date('2026-12-06T08:00:00Z'), from: '2026-12-01', to: '2026-12-05', by: 'Claude for Owner Person', robot: true };
const accepted = (email, by) => ({ ...MARK, accepted: { by, email, at: new Date('2026-12-07T08:00:00Z') } });
const pay = (no, bp, more) => ({ no, bp, amount: 75, status: 'confirmed', paidOn: '2026-12-02', method: 'EFT', items: ['L-0005'], seenOnStatement: MARK, ...more });
const no = (i) => `P-${1000 + i}`;

let docs, reads;
/** A: the super admin Claude works for. C's own membership is BP-0405. */
function world(more = {}) {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${A}`]: { email: A, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', bp: 'BP-0405', popia: { version: '2' } },
    ...Object.fromEntries(Object.entries(more).map(([k, v]) => [`${S}/${k}`, v])),
  };
  const mem = memDb(docs);
  reads = [];
  env.db = { ...mem, collection: (p) => { reads.push(p.split('/').pop()); return mem.collection(p); } };
}
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: 'robot:claude' } }, data: { sid: SID, ...data } });
const P = (n) => docs[`${S}/payments/${n}`];
const logs = () => Object.entries(docs).filter(([k]) => k.startsWith(`${S}/log/`)).map(([, v]) => v);
const listed = async (who = B) => { const r = await adminWaitingMoney(as(who, {})); assert.strictEqual(r.counts.seen + r.counts.mine, r.seen.length, 'the numbers match the list'); return r.seen.map((x) => x.no); };
test.afterEach(() => { env.timeBudget = undefined; });

/* ---------------- the list ---------------- */

test('a mark on a confirmed payment that has its bank line is not listed: a statement line, or an assigned deposit (also a restored copy of it)', async () => {
  world({
    'payments/P-1001': pay('P-1001', 'BP-0401'), 'payments/P-1002': pay('P-1002', 'BP-0402'), 'payments/P-1003': pay('P-1003', 'BP-0403'), 'payments/P-1004': pay('P-1004', 'BP-0404'), 'payments/P-1005': pay('P-1005', 'BP-0406'),
    'statementLines/L1': { key: 'L1', payNos: ['P-1001'] }, 'statementLines/L2': { key: 'L2', payNos: [], note: 'About P-1005' },
    'deposits/D1': { id: 'D1', status: 'assigned', payNo: 'P-1002', alsoPays: ['P-1004'] },
    'deposits/D2': { id: 'D2', status: 'open', payNo: 'P-1003' },
  });
  const before = structuredClone(docs);
  assert.deepStrictEqual(await listed(), ['P-1003', 'P-1005'], 'a deposit not assigned, and a line that is only a note, are not a bank line of the payment');
  assert.deepStrictEqual((await adminSeenPending(as(B, {}))).list.map((x) => x.no), ['P-1003', 'P-1005'], 'the other list of the same marks says the same');
  assert.deepStrictEqual(docs, before, 'the list only: no mark is changed or taken off, nothing is logged');
});

test('the tie is taken off again: the mark is listed again, as it was', async () => {
  world({ 'payments/P-1001': pay('P-1001', 'BP-0401'), 'statementLines/L1': { key: 'L1', payNos: ['P-1001'] } });
  assert.deepStrictEqual(await listed(), []);
  docs[`${S}/statementLines/L1`].payNos = [];
  assert.deepStrictEqual(await listed(), ['P-1001']);
  await adminSeenDecide(as(B, { no: 'P-1001', seen: true, step: 'accept' }));
  assert.strictEqual(P('P-1001').seenOnStatement.accepted.email, B);
});

test('a payment still waiting for a check is listed as before, with a bank line too; then the lines are not even read', async () => {
  world({ 'payments/P-1001': pay('P-1001', 'BP-0401', { status: 'to-check' }), 'statementLines/L1': { key: 'L1', payNos: ['P-1001'] } });
  assert.deepStrictEqual(await listed(), ['P-1001']);
  assert.ok(!reads.includes('statementLines') && !reads.includes('deposits'), `no confirmed payment has a mark waiting: ${reads}`);
  world({});
  assert.deepStrictEqual(await listed(), []);
  assert.ok(!reads.includes('statementLines') && !reads.includes('deposits'));
});

/* ---------------- several in one call ---------------- */

test('several accepted, then confirmed by a different admin: each its own result and log line; one refused does not stop the others', async () => {
  world({ 'payments/P-1001': pay('P-1001', 'BP-0401'), 'payments/P-1002': pay('P-1002', 'BP-0405'), 'payments/P-1003': pay('P-1003', 'BP-0403'), 'payments/P-1004': pay('P-1004', 'BP-0404', { seenOnStatement: null }),
    'payments/P-1005': pay('P-1005', 'BP-0406', { status: 'to-check' }), 'payments/P-1006': pay('P-1006', 'BP-0407', { status: 'rejected' }) });
  const nos = ['P-1001', 'P-1002', 'P-1003', 'P-1004', 'P-1005', 'P-1006', 'P-9999', 'P-1001'];
  const r = await adminSeenDecide(as(C, { nos, seen: true, step: 'accept' }));
  assert.deepStrictEqual(r.results.map((x) => [x.no, x.ok]), [['P-1001', true], ['P-1002', false], ['P-1003', true], ['P-1004', false], ['P-1005', false], ['P-1006', false], ['P-9999', false]], 'one sent twice is done once');
  const why = Object.fromEntries(r.results.map((x) => [x.no, x.error]));
  assert.match(why['P-1002'], /about your own membership/);
  assert.match(why['P-1004'], /no mark from Claude/);
  assert.match(why['P-1005'], /still waiting for a check\. Open its row/);
  assert.ok(seenPending(P('P-1005').seenOnStatement), 'a one-step Yes is never given by a list');
  assert.deepStrictEqual([r.done, r.results.find((x) => x.no === 'P-1004').harmless, r.results.find((x) => x.no === 'P-1002').harmless], [2, true, undefined]);
  assert.deepStrictEqual(logs().map((l) => [l.action, l.details.slice(0, 6), l.admin]), [["Accepted Claude's mark: seen in the bank", 'P-1001', 'Admin C'], ["Accepted Claude's mark: seen in the bank", 'P-1003', 'Admin C']]);
  assert.ok(!seenCounts(P('P-1001').seenOnStatement), 'accepted: it does not count yet');
  assert.doesNotMatch(JSON.stringify(r), /Admin [BC]|Owner/, 'no names in the answer');
  // The accepter confirms none of them, and nor does the admin Claude works for; a different full admin confirms them.
  for (const [who, words] of [[C, /You accepted Claude's mark/], [A, /Claude works for you/]]) {
    const no2 = await adminSeenDecide(as(who, { nos: ['P-1001', 'P-1003'], seen: true, step: 'confirm' }));
    assert.deepStrictEqual([no2.done, no2.results.every((x) => !x.ok && words.test(x.error))], [0, true]);
  }
  docs[S].superAlone = { on: true, by: 'Owner Person', at: new Date() };
  docs[`${S}/admins/${A}`].bp = 'BP-0499';
  assert.strictEqual((await adminSeenDecide(as(A, { nos: ['P-1001', 'P-1003'], seen: true, step: 'confirm' }))).done, 0, 'also while "Super admin confirms alone" is on');
  assert.ok(!P('P-1001').seenOnStatement.ok && !P('P-1003').seenOnStatement.ok);
  const ok = await adminSeenDecide(as(B, { nos: ['P-1001', 'P-1003'], seen: true, step: 'confirm' }));
  assert.deepStrictEqual(ok.results, [{ no: 'P-1001', ok: true, step: 'confirmed' }, { no: 'P-1003', ok: true, step: 'confirmed' }]);
  assert.ok(seenCounts(P('P-1001').seenOnStatement) && P('P-1001').seenOnStatement.ok.email === B);
  assert.strictEqual(logs().filter((l) => /^Confirmed/.test(l.action)).length, 2);
});

test('a list never says "accept" to one already accepted, or "confirm" to one nobody accepted; your own membership is never confirmed', async () => {
  world({ 'payments/P-1001': pay('P-1001', 'BP-0401'), 'payments/P-1002': pay('P-1002', 'BP-0402', { seenOnStatement: accepted(B, 'Admin B') }), 'payments/P-1003': pay('P-1003', 'BP-0405', { seenOnStatement: accepted(B, 'Admin B') }) });
  const c = await adminSeenDecide(as(C, { nos: ['P-1001', 'P-1002', 'P-1003'], seen: true, step: 'confirm' }));
  assert.deepStrictEqual(c.results.map((x) => x.ok), [false, true, false]);
  assert.match(c.results[0].error, /accepts Claude's mark first/); assert.match(c.results[2].error, /own membership/);
  world({ 'payments/P-1001': pay('P-1001', 'BP-0401'), 'payments/P-1002': pay('P-1002', 'BP-0402', { seenOnStatement: accepted(B, 'Admin B') }) });
  const a = await adminSeenDecide(as(C, { nos: ['P-1001', 'P-1002'], seen: true, step: 'accept' }));
  assert.deepStrictEqual(a.results.map((x) => x.ok), [true, false]);
  assert.strictEqual(P('P-1002').seenOnStatement.accepted.email, B, 'the first accept stays');
});

test('the limits and what is refused before anything is read or saved: 25 to accept, 10 to confirm, a step, Yes only, never Claude', async () => {
  const many = Object.fromEntries(Array.from({ length: 26 }, (_, i) => [`payments/${no(i)}`, pay(no(i), 'BP-0401')]));
  world(many);
  const nos = Array.from({ length: 26 }, (_, i) => no(i)), before = structuredClone(docs);
  const bad = (data, words, who = B) => assert.rejects(adminSeenDecide(as(who, data)), words);
  await bad({ nos, seen: true, step: 'accept' }, /At most 25 at a time/);
  await bad({ nos: nos.slice(0, 11), seen: true, step: 'confirm' }, /At most 10 at a time/);
  for (const step of [undefined, '', 'one', 'no', 'toString']) await bad({ nos: nos.slice(0, 2), seen: true, step }, /Say which step: accept or confirm/);
  await bad({ nos: nos.slice(0, 2), seen: false }, /Not seen is one payment at a time/);
  await bad({ nos: nos.slice(0, 2), step: 'accept' }, /Not seen is one payment at a time/);
  await bad({ nos: [], seen: true, step: 'accept' }, /Tick at least one/);
  await bad({ nos: ['P-1000', 'x/../y'], seen: true, step: 'accept' }, /Unknown payment/);
  await bad({ no: 'P-1000', nos: ['P-1001'], seen: true, step: 'accept' }, /not both/);
  await assert.rejects(adminSeenDecide(robot({ nos: nos.slice(0, 2), seen: true, step: 'accept' })), { code: 'permission-denied' });
  assert.deepStrictEqual(docs, before, 'nothing was saved or logged');
  assert.strictEqual((await adminSeenDecide(as(B, { nos: nos.slice(0, 25), seen: true, step: 'accept' }))).done, 25);
  assert.strictEqual((await adminSeenDecide(as(C, { nos: nos.slice(0, 10), seen: true, step: 'confirm' }))).done, 10);
  assert.deepStrictEqual({ ...batch.SEEN_MANY }, { ...SEEN_MANY }, 'the page sends batches of what the server takes');
});

test('a call that runs out of time says which it did not reach; the page sends those next', async () => {
  world(Object.fromEntries(Array.from({ length: 5 }, (_, i) => [`payments/${no(i)}`, pay(no(i), 'BP-0401')])));
  env.timeBudget = () => { let n = 0; const b = timeBudget({ wall: () => n, cpu: () => n }); return { ...b, row() { n += 400; b.row(); } }; };
  const nos = Array.from({ length: 5 }, (_, i) => no(i));
  const r = await adminSeenDecide(as(B, { nos, seen: true, step: 'accept' }));
  assert.ok(r.stoppedForTime && r.results.length >= 1 && r.results.length < 5);
  assert.deepStrictEqual([...r.results.map((x) => x.no), ...r.remaining], nos, 'none lost');
});

/* ---------------- the page: which rows, which batches ---------------- */

const mark = (n, step, more = {}) => ({ no: `P-${n}`, bp: 'BP-0401', amount: 75, paidOn: '2026-12-02', method: 'EFT', status: 'confirmed', from: '2026-12-01', to: '2026-12-05', step, ...(step === 'confirm' ? { acceptedBy: 'Admin B' } : {}), ...more });

test('markRow: a tick only for a step this admin can take now; not for one with others, done, or still waiting for a check', () => {
  assert.deepStrictEqual([markRow(mark(1, 'accept')).tick, markRow(mark(1, 'confirm')).tick, markRow(mark(1, 'confirm')).chip], ['accept', 'confirm', 'Accepted by Admin B']);
  for (const x of [mark(1, 'one', { status: 'to-check' }), mark(1, 'accept', { block: 'about your own membership', mine: true }), mark(1, 'accept', { done: true }), {}, null]) assert.strictEqual(markRow(x), null);
  const items = allItems([], { seen: [{ x: mark(1001, 'accept'), i: 0 }, { x: mark(1002, 'one'), i: 1 }, { x: mark(1003, 'confirm', { block: 'x', mine: true }), i: 2, mine: true }] });
  assert.deepStrictEqual(items.map((x) => [x.src, x.tab, x.sec, !!x.r]), [['seen', 'me', 'records', true], ['seen', 'me', 'records', false], ['seen', 'others', 'records', false]]);
  assert.deepStrictEqual(pageCounts([], { seen: items.map((x) => x.s) }, [], [], { email: 'a@x' }), { me: 2, others: 1 }, "To do's number counts them as before");
});

test('batches: seen marks never share a call with inbox rows; 25 to accept, 10 to confirm; every row is sent once', () => {
  const L = { step: 25, money: 10, records: 25 };
  const seen = Array.from({ length: 30 }, (_, i) => ({ key: `seen:${no(i)}`, group: 'seen', changes: 'records' }));
  const inbox = Array.from({ length: 12 }, (_, i) => ({ key: `tie:L${String(i).padStart(16, '0')}`, group: 'tie', changes: 'records' }));
  assert.deepStrictEqual(batch.batchesOf('accept', seen, L).map((b) => b.length), [25, 5]);
  assert.deepStrictEqual(batch.batchesOf('confirm', seen, L).map((b) => b.length), [10, 10, 10]);
  assert.deepStrictEqual(batch.batchesOf('confirm', seen, { step: 99, money: 99, records: 99 }).map((b) => b.length), [10, 10, 10], 'their own limit, whatever the inbox\'s is');
  const mixed = [...inbox.slice(0, 6), ...seen, ...inbox.slice(6)], out = batch.batchesOf('accept', mixed, L);
  assert.ok(out.every((b) => new Set(b.map(batch.isMark)).size === 1), 'never both kinds in one call');
  assert.deepStrictEqual(out.flat(), mixed.map((r) => r.key), 'none lost, the same order');
  assert.ok(!KEY_RE.test('seen:P-1001'), 'the inbox\'s own call refuses a seen mark, should one ever be sent there');
});

/* ---------------- the page itself, with a small stand-in for the browser ---------------- */

const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
const url = (f) => new URL(`../../web/admin/${f}`, import.meta.url).href;
const bare = (f) => src(f).replace(/^import .*$/gm, '').replace(/^export \{.*$/gm, '');
/** The tags of a piece of HTML that the page looks for (by id, data- attribute or class), kept as objects its code can change. */
function parse(html) {
  return [...html.matchAll(/<(\w+)((?:\s+[\w-]+(?:="[^"]*")?)*)\s*>([^<]*)/g)].map(([, tag, attrs, text]) => {
    const at = Object.fromEntries([...attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)].map(([, k, v]) => [k, v ?? '']));
    const cls = new Set((at.class || '').split(' '));
    return { tag, at, textContent: text, hidden: 'hidden' in at, checked: 'checked' in at, value: '', dataset: Object.fromEntries(Object.entries(at).filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5), v])),
      classList: { toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)) }, setAttribute() {}, focus() {}, querySelector: () => null, querySelectorAll: () => [] };
  });
}
/** Opens Approvals with these inbox rows and seen marks; server(name, data) answers its calls. */
async function open({ rows = [], seen = [], server }) {
  let els = [], html = '', paints = 0;
  const find = (sel) => { const m = /\[([\w-]+)(?:="([^"]*)")?\](?: (\.\w+))?$/.exec(sel); return !m || m[3] ? [] : els.filter((e) => m[1] in e.at && (m[2] === undefined || e.at[m[1]] === m[2])); };
  const box = { get innerHTML() { return html; }, set innerHTML(v) { html = v; els = parse(v); paints += 1; }, querySelectorAll: find, querySelector: (s) => find(s)[0] || null };
  const calls = [], toasts = [], t = { box, S: { me: { email: 'c@x' }, todo: {}, waitMoney: null }, toasts, el: (id) => (id === 'ap' ? box : els.find((e) => e.at.id === id) || null) };
  t.run = async (name, data) => {
    if (name === 'adminApprovals') return { rows, limits: { step: 25, money: 10, records: 25 }, counts: {} };
    if (name === 'adminWaitingMoney') { if (t.down) throw new Error('No connection.'); return { seen: structuredClone(seen) }; }
    calls.push([name, structuredClone(data)]);
    return server(name, data);
  };
  globalThis.apTest = t;
  globalThis.document = { querySelector: (s) => box.querySelector(s), querySelectorAll: find };
  globalThis.CSS = { escape: (s) => s };
  const stub = `import { esc, R, nameCase, fmtDate } from '${url('format.js')}';
import { sendInBatches, summaryText, afterStopText, isMark } from '${url('apbatch.js')}';
import { acceptWarn, stuckNote, warnedOf, bulkWarnText, overrideAsk, stuckOf, skipNote, DROP_WHY, dropProblem, dropRows, dropAsk, mineOf, UNACCEPT_STEP } from '${url('apwarn.js')}';
import { TABS, SECTIONS, placeOf, allItems, familyDoors, familyFixes, doorHtml, tabCounts, rowTitle, rowCode, rowSection, othersChip, cardActs } from '${url('aprows.js')}';
import { doneHere, noteDone } from '${url('apdone.js')}';
import { newNames } from '${url('casetext.js')}';
import { OVERRIDE_MIN, OVERRIDE_TICK, overrideProblem, unacceptProblem } from '${url('propwait.js')}';
import { paneRow } from '${url('wide.js')}';
const T = globalThis.apTest, S = T.S, $ = T.el, run = T.run, icon = () => '', view = () => {}, loading = () => '', toast = (m) => T.toasts.push(m), moreWire = () => {}, moreHtml = () => '', full = () => true, paintNext = () => {}, approvers = () => [], panes = () => false, paneHtml = () => '', showPane = () => {};
const twoStep = (b, fn) => { if (b.dataset.armed) { delete b.dataset.armed; T.last = fn(b); } else b.dataset.armed = '1'; };
const loadTodo = async () => {}, loadExtras = async () => {}, roster = async () => ({ list: [] });
const loadWaitMoney = async () => { try { S.waitMoney = { seen: (await run('adminWaitingMoney')).seen }; } catch (e) { S.waitMoney = { seen: [], failed: e.message }; } };
const approvalParts = () => ({ seen: ((S.waitMoney || {}).seen || []).map((x, i) => ({ x, i, mine: !!x.mine })) });\n`;
  const page = await import(`data:text/javascript,${encodeURIComponent(`${stub}${bare('nightcheck.js')}\n${bare('approvals.js')}`)}#${Math.random()}`);
  await page.approvalsView();
  t.calls = calls;
  t.paints = () => paints;
  t.press = async (el) => { el.onclick(); el.onclick(); await t.last; }; // the page's own two taps
  t.tick = (key, on = true) => { const c = find(`[data-aptick="${key}"]`)[0]; assert.ok(c, `a tick box on ${key}`); c.checked = on; c.onchange(); };
  t.q = (sel) => find(sel)[0];
  t.txt = () => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  return t;
}
const yes = (name, data) => (name === 'adminSeenDecide' ? { results: data.nos.map((n) => ({ no: n, ok: true })) } : { results: data.keys.map((key) => ({ key, ok: true })) });
const tie = (i, tick = 'accept') => ({ key: `tie:L${String(i).padStart(16, '0')}`, group: 'tie', no: '', what: `Tie P-20${i}`, payNo: `P-20${i}`, bps: ['BP-0300'], changes: 'records', next: tick, state: tick, tick });

test('"Accept all 27": two taps, two calls of 25 and 2, one summary, each row Done and in Done, painted once', async () => {
  doneHere.length = 0;
  const seen = Array.from({ length: 27 }, (_, i) => mark(1000 + i, 'accept'));
  const p = await open({ seen: [...seen, mark(1100, 'confirm'), mark(1101, 'confirm')], server: yes });
  const b = p.q('[data-apacceptkind="seen:accept"]');
  assert.strictEqual(b.textContent, 'Accept all 27');
  assert.match(p.txt(), /Find each on the statement first\. A different admin then confirms\./);
  assert.match(p.txt(), /Confirming makes them count for paying a family\./);
  b.onclick(); assert.strictEqual(p.calls.length, 0, 'one tap sends nothing');
  const before = p.paints();
  b.onclick(); await p.last;
  assert.deepStrictEqual(p.calls.map(([n, d]) => [n, d.nos.length, d.step, d.seen]), [['adminSeenDecide', 25, 'accept', true], ['adminSeenDecide', 2, 'accept', true]]);
  assert.ok(p.calls.flatMap(([, d]) => d.nos).every((n) => Number(n.slice(2)) < 1100), 'none of the ones to confirm went with it');
  assert.strictEqual(p.paints() - before, 1);
  assert.strictEqual(p.toasts.at(-1), '27 accepted');
  assert.strictEqual(p.S.waitMoney.seen.filter((x) => x.done).length, 27);
  assert.deepStrictEqual([doneHere.length, doneHere[0].how, doneHere[0].title], [27, 'Accepted', 'Claude saw it in the bank']);
  assert.ok(!p.q('[data-aptick="seen:P-1000"]') && p.q('[data-aptick="seen:P-1100"]'), 'a done row has no tick box; the others keep theirs');
});

test('"Tick all" and the bar: accept and confirm are two buttons, each sends only its own; confirming says it counts for paying a family', async () => {
  const p = await open({ seen: [mark(1001, 'accept'), mark(1002, 'accept'), ...Array.from({ length: 12 }, (_, i) => mark(1100 + i, 'confirm')), mark(1200, 'one', { status: 'to-check' }), mark(1201, 'accept', { block: 'Own', mine: true })], server: yes });
  assert.ok(!p.q('[data-aptick="seen:P-1200"]') && !p.q('[data-aptick="seen:P-1201"]'), 'one at a time, or not this admin\'s: no tick box');
  p.q('[data-aptickall="seen:accept"]').onclick();
  assert.deepStrictEqual([p.el('ap-accept').textContent, p.el('ap-accept').hidden, p.el('ap-confirm').hidden, p.el('ap-downgo').hidden], ['Accept 2', false, true, true], 'never turned down here');
  p.q('[data-aptickall="seen:confirm"]').onclick();
  assert.deepStrictEqual([p.el('ap-accept').textContent, p.el('ap-confirm').textContent], ['Accept 2', 'Confirm 12']);
  assert.match(p.el('ap-n2').textContent, /Confirm makes 12 count for paying a family/);
  await p.press(p.el('ap-confirm'));
  assert.deepStrictEqual(p.calls.map(([n, d]) => [n, d.step, d.nos.length]), [['adminSeenDecide', 'confirm', 10], ['adminSeenDecide', 'confirm', 2]]);
  assert.ok(p.calls.flatMap(([, d]) => d.nos).every((n) => /^P-11/.test(n)), 'the ones ticked for Accept were not sent');
  assert.ok(!p.S.waitMoney.seen.find((x) => x.no === 'P-1001').done);
});

test('ticked together with inbox rows: each goes to its own call, none lost; Turn down never takes a seen mark', async () => {
  const p = await open({ rows: [tie(1), tie(2), tie(3, 'confirm')], seen: [mark(1001, 'accept'), mark(1002, 'accept')], server: yes });
  for (const k of [tie(1).key, 'seen:P-1001', tie(2).key]) p.tick(k);
  assert.match(p.el('ap-n2').textContent, /Turn down leaves out the 1 Claude saw in the bank/);
  await p.press(p.el('ap-accept'));
  assert.deepStrictEqual(p.calls.map(([n, d]) => [n, d.step, d.keys || d.nos]), [['adminApprovalsDecide', 'accept', [tie(1).key, tie(2).key]], ['adminSeenDecide', 'accept', ['P-1001']]]);
  assert.strictEqual(p.toasts.at(-1), '3 accepted');
  p.calls.length = 0;
  p.tick(tie(1).key); p.tick('seen:P-1002');
  await p.press(p.q('[data-apreject="unsure"]'));
  assert.deepStrictEqual(p.calls, [['adminApprovalsDecide', { step: 'reject', keys: [tie(1).key], chip: 'unsure', note: '' }]]);
});

test('some not done: the reasons are in the summary and the marks are read again; a call that fails says so and keeps the rows', async () => {
  const seen = [mark(1001, 'accept'), mark(1002, 'accept')];
  let p = await open({ seen, server: (n, d) => { seen.splice(0, 1); return { results: d.nos.map((x, i) => (i ? { no: x, ok: false, error: `${x} is about your own membership.` } : { no: x, ok: true })) }; } });
  await p.press(p.q('[data-apacceptkind="seen:accept"]'));
  assert.strictEqual(p.toasts.at(-1), '1 accepted · 1 not done');
  assert.match(p.el('ap-res').innerHTML, /<b>Claude saw it in the bank · P-1002<\/b>: P-1002 is about your own membership\./);
  assert.deepStrictEqual(p.S.waitMoney.seen.map((x) => [x.no, !!x.done]), [['P-1002', false]]);
  // No signal: read again it says none were done; when that read fails too, the page does not guess, and the rows stay.
  for (const [down, words] of [[false, /^0 of 2 accepted before the connection was lost; 2 left\./], [true, /^0 of 2 accepted, and maybe more: the answer did not reach the page\./]]) {
    p = await open({ seen: [mark(1001, 'accept'), mark(1002, 'accept')], server: () => { p.down = down; throw Object.assign(new Error('No connection.'), { network: true }); } });
    await p.press(p.q('[data-apacceptkind="seen:accept"]'));
    assert.match(p.toasts.at(-1), words);
    assert.ok(p.q('[data-aptick="seen:P-1001"]') && p.q('[data-aptick="seen:P-1002"]'));
  }
});
