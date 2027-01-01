// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.22.3, To do > Possible doubles: an admin who wanted to remove the waiting copies saw only the red "Undo" on the confirmed
// payments and undid three real ones. Now the waiting payment of a pair has its own Reject button (the same rejection as Payments
// to check, with why kept in the activity log), and while the other payment is still waiting the confirmed payment's Undo is plain,
// under a warning. Both confirmed: as before. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminDoubles } from '../../supabase/functions/api/lib/admindoubles.js';
import { dblCard, dblSide, dblTable, DBL_INTRO, sameMoney, waitingWarn, undoWarnFor, rejectText } from '../../web/admin/doubles.js';

/* ---------- the card, with no page ---------- */

const side = (no, status, extra = {}) => ({ no, bp: 'BP-0103', amount: 75, paidOn: '2026-11-29', items: ['L-0007'], by: 'the member', status, at: Date.parse('2026-11-29T09:10Z'), file: 'slips/x.jpg', ...extra });
const pair = (a, b) => ({ key: `${a.no}+${b.no}`, bp: 'BP-0103', member: 'Made Up', a, b, kinds: ['double'], stops: [a, b].filter((x) => x.status === 'to-check').map((x) => x.no) });
/** The HTML of one side of the card (each side is its own .dside box). */
const sides = (html) => html.split('<div class="dside">').slice(1);

test('a confirmed and a waiting payment: Reject on the waiting one; the Undo is plain, under the warning', () => {
  const html = dblCard(pair(side('P-0431', 'confirmed'), side('P-0433', 'to-check')), 2);
  const [conf, wait] = sides(html);
  // The waiting side: its own Reject button, for this card and side, and no Undo.
  assert.match(wait, /<button class="btn bad" type="button" data-dreject="P-0433:P-0431" data-amt="75">Reject P-0433<\/button>/);
  assert.match(wait, /Waiting for a check\. If it is the same money as P-0431, reject it\./);
  assert.doesNotMatch(wait, /data-dundo/);
  // The confirmed side: the warning first, then Undo in the plain style (not red, not the first thing the eye goes to).
  const warn = 'P-0433 is still waiting. If they are the same money, reject P-0433 instead. Undo P-0431 only if it is itself wrong.';
  assert.ok(conf.includes(`<p class="msg warn dwarn">${warn}</p><button class="btn alt" type="button" data-dundo="P-0431:P-0433" data-amt="75">Undo P-0431</button>`), conf);
  assert.doesNotMatch(conf, /btn bad/);
  assert.doesNotMatch(conf, /data-dreject/);
  // The other way round (the waiting payment is a), the same.
  const [w2, c2] = sides(dblCard(pair(side('P-0430', 'to-check'), side('P-0432', 'confirmed')), 0));
  assert.match(w2, /data-dreject="P-0430:P-0432" data-amt="75">Reject P-0430</);
  assert.match(c2, /P-0430 is still waiting\. If they are the same money, reject P-0430 instead\. Undo P-0432 only if it is itself wrong\..*<button class="btn alt" type="button" data-dundo="P-0432:P-0430" data-amt="75">Undo P-0432</s);
});

test('both confirmed: the red Undo on each, as before, with no warning and no Reject', () => {
  const html = dblCard(pair(side('P-0431', 'confirmed'), side('P-0433', 'confirmed', { by: 'Admin Two', items: ['ADV1'] })), 0);
  for (const [k, s] of sides(html).entries()) {
    const no = k ? 'P-0433' : 'P-0431';
    assert.match(s, new RegExp(`<button class="btn bad" type="button" data-dundo="${no}:${k ? 'P-0431' : 'P-0433'}" data-amt="75">Undo ${no}</button>`));
    assert.doesNotMatch(s, /still waiting|dwarn|data-dreject/);
  }
  assert.match(html, /data-dkeep="P-0431:P-0433" data-amt="75">Both are real</, '"Both are real" stays');
});

test('both waiting: Reject on each, no Undo', () => {
  const html = dblCard(pair(side('P-0433', 'to-check'), side('P-0434', 'to-check')), 1);
  assert.deepStrictEqual([...html.matchAll(/data-dreject="([^"]+)" data-amt="75">Reject (P-\d+)</g)].map((m) => [m[1], m[2]]), [['P-0433:P-0434', 'P-0433'], ['P-0434:P-0433', 'P-0434']]);
  assert.doesNotMatch(html, /data-dundo|still waiting/);
});

test('the words: the list says reject the waiting one, and undo a confirmed one only when both are confirmed', () => {
  assert.match(DBL_INTRO, /If it is the same money and one is still waiting, reject the waiting one\./);
  assert.match(DBL_INTRO, /Undo a confirmed one only when both are confirmed/);
  assert.strictEqual(sameMoney('P-0431'), 'Same money as P-0431');
  assert.strictEqual(waitingWarn('P-0433', 'P-0431'), 'P-0433 is still waiting. If they are the same money, reject P-0433 instead. Undo P-0431 only if it is itself wrong.');
  // The undo question repeats the warning only while the other one waits.
  assert.strictEqual(undoWarnFor(side('P-0431', 'confirmed'), side('P-0433', 'to-check')), waitingWarn('P-0433', 'P-0431'));
  assert.strictEqual(undoWarnFor(side('P-0431', 'confirmed'), side('P-0433', 'confirmed')), '');
  assert.strictEqual(undoWarnFor(side('P-0433', 'to-check'), side('P-0431', 'confirmed')), '');
  assert.strictEqual(rejectText(side('P-0433', 'to-check'), side('P-0431', 'confirmed')),
    'Only if it is the same money as P-0431. P-0433 is then not counted, and BP-0103 sees it as not accepted. P-0431 stays confirmed.');
  // Names and numbers are escaped like everywhere on the page.
  // 2.97.0: who recorded it stands in the table above the two, once.
  assert.match(dblTable(pair(side('P-0433', 'to-check', { by: '<b>x</b>' }), side('P-0431', 'confirmed'))), /<td>&lt;b&gt;x&lt;\/b&gt;<\/td>/);
  assert.match(dblSide(side('<b>', 'to-check'), side('P-0431', 'confirmed')), /<b>&lt;b&gt;<\/b>/);
});

test('the wiring: Reject on the card rejects through adminDecidePayment, after a question, with why; the undo question repeats the warning', () => {
  const app = readFileSync(new URL('../../web/admin/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(d\.dreject\) return dblReject\(\.\.\.d\.dreject\.split\(':'\), d\.amt\);/, '2.126.0: by the two payment numbers and the amount on the card (payseen.test.mjs)');
  const items = readFileSync(new URL('../../web/admin/todoitems.js', import.meta.url), 'utf8');
  const fn = items.slice(items.indexOf('export async function dblReject'), items.indexOf('export const undoneWhere'));
  assert.match(fn, /await askReject\(p\.no, \{ text: rejectText\(p, other\), note: sameMoney\(other\.no\), key: 'double' \}\)/, 'asked first: "Same money as P-…" for the admins, "Counted twice" for the member (2.55.6)');
  assert.match(fn, /run\('adminDecidePayment', \{ no: p\.no, decision: 'rejected', sawAmount: Number\(p\.amount\), \.\.\.got \}/, 'the same rejection as Payments to check');
  assert.match(fn, /toast\(/); assert.match(fn, /loadTodo\(\)\.then\(renderTodo\)/);
  assert.match(items, /askUndo\(p\.no, r, \{ reason: sameMoney\(other\.no\), pair: other\.no, warn: undoWarnFor\(p, other\) \}\)/);
  const sw = readFileSync(new URL('../../web/admin/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /'doubles\.js'/, 'the new page file is saved for offline use');
});

/* ---------- the rejection on the server, with a small in-memory store ---------- */

/** A tiny document store: get/set/update/create, where ==/in, limit, getAll and transactions (writes at the end). The server's
 * time (FieldValue.serverTimestamp()) is saved as a date, as the real store does. */
function memDb(docs) {
  const stamp = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === 'symbol' ? new Date() : v]));
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? structuredClone(docs[path]) : undefined), ref: { path } });
  const write = (path, d, merge) => { docs[path] = merge && docs[path] ? { ...docs[path], ...stamp(d) } : stamp(d); };
  const update = (path, d) => { if (!(path in docs)) throw new Error(`No document to update: ${path}`); docs[path] = { ...docs[path], ...stamp(d) }; };
  const create = (path, d) => { if (path in docs) throw new Error(`Already exists: ${path}`); docs[path] = stamp(d); };
  const query = (path, filters = [], n = Infinity) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], n),
    limit: (k) => query(path, filters, k),
    orderBy: () => query(path, filters, n),
    get: async () => ({ docs: Object.keys(docs).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
      .filter((p) => filters.every(([f, op, v]) => (op === 'in' ? v.includes(docs[p][f]) : docs[p][f] === v))).slice(0, n).map(snap) }),
  });
  let auto = 0;
  return {
    doc: (path) => ({ path, get: async () => snap(path), set: async (d, o) => write(path, d, o && o.merge), update: async (d) => update(path, d) }),
    collection: (path) => ({ ...query(path), add: async (d) => write(`${path}/a${++auto}`, d), doc: () => { const p = `${path}/a${++auto}`; return { path: p, set: async (d) => write(p, d) }; } }),
    getAll: async (...refs) => refs.map((r) => snap(r.path)),
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: async (r) => snap(r.path), set: (r, d, o) => writes.push(() => write(r.path, d, o && o.merge)), update: (r, d) => writes.push(() => update(r.path, d)), create: (r, d) => writes.push(() => create(r.path, d)) });
      writes.forEach((w) => w());
      return out;
    },
  };
}

const SID = 'demo';
const A = 'a@test.local', B = 'b@test.local', LIM = 'l@test.local';
const S = `societies/${SID}`;
const at = (h) => new Date(Date.parse('2026-11-29T09:00:00Z') + h * 36e5);
/** BP-0103: P-0431 (R75 for L-0007) confirmed; P-0433, the same R75 a few minutes later, waits: a possible double. */
function world() {
  return {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${LIM}`]: { email: LIM, name: 'Limited L', role: 'limited', popia: { version: '2' } },
    [`${S}/calls/L-0007`]: { id: 'L-0007', amount: 75, open: true, openedAt: at(-48) },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0103`]: { bp: 'BP-0103', name: 'Made', surname: 'Up', status: 'active', credit: 0, regFee: { status: 'paid' }, calls: { 'L-0007': 'paid' } },
    [`${S}/payments/P-0431`]: { no: 'P-0431', bp: 'BP-0103', amount: 75, items: ['L-0007'], paidOn: '2026-11-29', status: 'confirmed', applied: { paid: ['L-0007'], credit: 0 }, decidedBy: 'Admin B', receivedAt: at(0) },
    [`${S}/payments/P-0433`]: { no: 'P-0433', bp: 'BP-0103', amount: 75, items: ['L-0007'], paidOn: '2026-11-29', status: 'to-check', receivedAt: at(0.1) },
  };
}
let docs;
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const pay = (no) => docs[`${S}/payments/${no}`];
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, d]) => d);

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  docs = world();
  env.db = memDb(docs);
});

test('rejecting the waiting payment of a pair: the same rejection, why kept in the log only, and the pair leaves the list', async () => {
  assert.deepStrictEqual((await adminDoubles(as(A, {}))).open.map((x) => [x.a.no, x.b.no, x.stops]), [['P-0431', 'P-0433', ['P-0433']]], 'a pair to decide');
  // Confirming the waiting one is still refused while the pair is open (unchanged).
  await assert.rejects(adminDecidePayment(as(A, { no: 'P-0433', decision: 'confirmed' })), /Decide on the Doubles page first/);
  const member = structuredClone(docs[`${S}/members/BP-0103`]);
  const r = await adminDecidePayment(as(A, { no: 'P-0433', decision: 'rejected', note: '  Same money as\n P-0431 ' }));
  assert.deepStrictEqual(r, { ok: true, thanks: null });
  const p = pay('P-0433');
  assert.deepStrictEqual([p.status, p.decidedBy, p.decidedByEmail], ['rejected', 'Admin A', A]);
  assert.ok(!('note' in p) && !JSON.stringify(p).includes('Same money'), 'why is not kept on the payment, which the member can read');
  const line = logs().find((l) => l.action === 'Payment rejected');
  assert.strictEqual(line.details, 'P-0433 BP-0103 R75: Same money as P-0431');
  assert.deepStrictEqual(docs[`${S}/members/BP-0103`], member, 'the member, credit and contributions do not change');
  assert.strictEqual(pay('P-0431').status, 'confirmed', 'the confirmed payment stays');
  assert.deepStrictEqual((await adminDoubles(as(A, {}))).open, [], 'the pair leaves the list');
  await assert.rejects(adminDecidePayment(as(B, { no: 'P-0433', decision: 'rejected', note: 'again' })), /already dealt with/);
});

test('rejecting keeps every rule: full admins only, not while another admin holds it, a confirmed payment is not rejected; why is optional', async () => {
  await assert.rejects(adminDecidePayment(as(LIM, { no: 'P-0433', decision: 'rejected', note: 'Same money as P-0431' })), { code: 'permission-denied' });
  pay('P-0433').checking = { by: 'Admin B', email: B, at: new Date() };
  await assert.rejects(adminDecidePayment(as(A, { no: 'P-0433', decision: 'rejected', note: 'Same money as P-0431' })), /Admin B is checking this payment/);
  assert.strictEqual(pay('P-0433').status, 'to-check');
  await assert.rejects(adminDecidePayment(as(A, { no: 'P-0431', decision: 'rejected', note: 'Same money as P-0433' })), /already dealt with/, 'a confirmed payment is undone, never rejected');
  // Payments to check sends no reason: the log reads as before.
  await adminDecidePayment(as(B, { no: 'P-0433', decision: 'rejected' }));
  assert.strictEqual(logs().find((l) => l.action === 'Payment rejected').details, 'P-0433 BP-0103 R75');
  // A long reason is cut to 120 letters.
  docs = world(); env.db = memDb(docs);
  await adminDecidePayment(as(B, { no: 'P-0433', decision: 'rejected', note: 'x'.repeat(300) }));
  assert.strictEqual(logs()[0].details, 'P-0433 BP-0103 R75: ' + 'x'.repeat(120));
});
