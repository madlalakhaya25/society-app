// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.22.0, "the robot prepares, a person approves in one tap": Claude (the robot) may say a CONFIRMED payment is a copy of another
// (adminRobotSuggestUndo), and a full admin undoes the ticked ones in one press (adminUndoRobotCopies) with the normal undo, or
// dismisses one (adminRobotUndoDismiss). The robot never undoes anything. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import { yr } from './year.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { handle } from '../../supabase/functions/api/lib/app.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { cleanUndo, copyBlock, copyRows, UNDO_REASON_MAX } from '../../supabase/functions/api/lib/robotread.js';
import { adminRobotSuggestUndo } from '../../supabase/functions/api/lib/adminrobot.js';
import { adminUndoPayment, adminUndoRobotCopies, adminRobotUndoDismiss, adminDoubles, COPIES_MAX } from '../../supabase/functions/api/lib/admindoubles.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { copyLineText, copyDryText, copyResults } from '../../web/admin/robotread.js';

const KEY = 'unit-test-robot-key-robotundo-0123456789-made-up';
const SID = 'demo';
const OWNER = 'o@test.local', B = 'b@test.local', LIM = 'l@test.local';
const LINE = { date: '2026-12-03', amount: 75, bal: 1234.5 };
const WHY = 'Same bank line as P-0101 (3 Dec R75), recorded twice';

/* ---------- the checks, with no store ---------- */

test('cleanUndo: the copy, the payment it copies, the bank line and a reason; anything else in the wrong shape is refused', () => {
  const ok = cleanUndo({ no: 'P-0102', copyOf: 'P-0101', line: { date: '2026-12-03', amount: 75.004, bal: 1234.499 }, reason: '  same\nbank   line\u0007 ' });
  assert.deepStrictEqual(ok, { no: 'P-0102', copyOf: 'P-0101', line: { date: '2026-12-03', amount: 75, bal: 1234.5 }, reason: 'same bank line' });
  assert.strictEqual(cleanUndo({ no: 'P-0102', copyOf: 'P-0101', line: { ...LINE, bal: -20 }, reason: 'overdrawn line' }).line.bal, -20, 'a balance may be below zero');
  const bad = [
    [{ no: 'P-12', copyOf: 'P-0101', line: LINE, reason: WHY }, /Payment not found/],
    [{ no: 'P-0102', copyOf: '', line: LINE, reason: WHY }, /which payment it copies/],
    [{ no: 'P-0102', copyOf: 'P-0102', line: LINE, reason: WHY }, /copy of itself/],
    [{ no: 'P-0102', copyOf: 'P-0101', reason: WHY }, /Give the bank line/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: [LINE], reason: WHY }, /Give the bank line/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: { ...LINE, date: '03/12/2026' }, reason: WHY }, /date must be YYYY-MM-DD/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: { ...LINE, date: '2099-01-01' }, reason: WHY }, /not in the future/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: { ...LINE, amount: '75' }, reason: WHY }, /amount must be a number/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: { ...LINE, amount: 0 }, reason: WHY }, /amount must be a number/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: { ...LINE, bal: NaN }, reason: WHY }, /balance after/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: { date: LINE.date, amount: 75 }, reason: WHY }, /balance after/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: LINE, reason: 'no' }, /Say why/],
    [{ no: 'P-0102', copyOf: 'P-0101', line: LINE, reason: 'x'.repeat(UNDO_REASON_MAX + 1) }, /longer than 160/],
  ];
  for (const [arg, why] of bad) assert.throws(() => cleanUndo(arg), why, JSON.stringify(arg));
});

test('copyBlock: only a confirmed copy of a confirmed payment of the same member, with the same money as the bank line', () => {
  const s = { copyOf: 'P-0101', line: LINE };
  const p = { no: 'P-0102', bp: 'BP-0042', amount: 75, status: 'confirmed' }, o = { no: 'P-0101', bp: 'BP-0042', amount: 75, status: 'confirmed' };
  assert.strictEqual(copyBlock(p, o, s), '');
  assert.strictEqual(copyBlock(p, o, { ...s, line: { ...LINE, amount: 70 } }), '', 'R5 either way, as everywhere');
  assert.match(copyBlock(null, o, s), /not found/);
  assert.match(copyBlock(p, o, null), /no suggestion/);
  assert.match(copyBlock({ ...p, status: 'undone' }, o, s), /already undone/);
  for (const status of ['to-check', 'rejected']) assert.match(copyBlock({ ...p, status }, o, s), /only a confirmed payment can be undone as a copy/);
  assert.match(copyBlock(p, null, s), /P-0101, the payment it copies, was not found/);
  for (const status of ['undone', 'to-check', 'rejected']) assert.match(copyBlock(p, { ...o, status }, s), /not confirmed/, `copy of a payment that is ${status}`);
  assert.match(copyBlock(p, { ...o, bp: 'BP-0043' }, s), /different members/);
  assert.match(copyBlock(p, o, { ...s, line: { ...LINE, amount: 150 } }), /bank line is R150 but P-0102 is R75/);
});

test('copyRows: confirmed payments with an open suggestion, with the payment they copy; dismissed and undone ones are left out', () => {
  const at = new Date('2026-12-12T20:00:00Z');
  const pays = [
    { no: 'P-0101', bp: 'BP-0042', amount: 75, status: 'confirmed', paidOn: '2026-12-03' },
    { no: 'P-0102', bp: 'BP-0042', amount: 75, status: 'confirmed', paidOn: '2026-12-03', items: ['L-0002'], robotUndo: { copyOf: 'P-0101', line: LINE, reason: WHY, by: 'Claude for Owner', at } },
    { no: 'P-0103', bp: 'BP-0042', amount: 75, status: 'undone', robotUndo: { copyOf: 'P-0101', line: LINE, reason: WHY } },
    { no: 'P-0104', bp: 'BP-0042', amount: 75, status: 'confirmed', robotUndo: { copyOf: 'P-0101', line: LINE, reason: WHY, dismissed: { by: 'Admin B' } } },
    { no: 'P-0105', bp: 'BP-0042', amount: 75, status: 'confirmed', robotUndo: { copyOf: 'P-0900', line: LINE, reason: WHY } },
  ];
  const rows = copyRows(pays);
  assert.deepStrictEqual(rows.map((r) => r.no), ['P-0102', 'P-0105']);
  assert.deepStrictEqual([rows[0].copyOf, rows[0].copy, rows[0].line, rows[0].reason, rows[0].by, rows[0].at, rows[0].block, rows[0].items],
    ['P-0101', { no: 'P-0101', amount: 75, paidOn: '2026-12-03', status: 'confirmed' }, LINE, WHY, 'Claude for Owner', at.getTime(), '', ['L-0002']]);
  assert.match(rows[1].block, /P-0900, the payment it copies, was not found/, 'shown, but it cannot be ticked');
});

test('the admin page words: the bank line, what the dry run says, and what happened to each payment', () => {
  assert.match(copyLineText(LINE), new RegExp(`^Thu, 3 Dec${yr(2026)} · R75 · balance after R1,234\\.50$`), 'the app\'s own amounts (2.55.14: a comma in thousands)');
  assert.strictEqual(copyDryText({ ok: true, no: 'P-0102', bp: 'BP-0042', amount: 75, took: 75, credit: 0, owes: ['L-0002'] }),
    'R75 comes out of the money record. BP-0042 will owe L-0002 again. Credit goes down by R75 (to R0).');
  assert.strictEqual(copyDryText({ ok: true, no: 'P-0102', bp: 'BP-0042', amount: 75, took: 0, credit: 0, owes: [] }), 'R75 comes out of the money record. Nothing is owed again.');
  assert.match(copyDryText({ ok: false, no: 'P-0301', error: 'P-0301 paid the joining fee. Undo it by hand.' }), /^Cannot be undone, so it is left out: P-0301 paid the joining fee/);
  const r = copyResults([{ no: 'P-0102', ok: true, bp: 'BP-0042', owes: ['L-0002'] }, { no: 'P-0301', ok: false, error: 'Undo it by hand.' }, { no: 'P-0202', ok: true, bp: 'BP-0043', owes: [] }]);
  assert.deepStrictEqual([r.done, r.failed, r.summary], [2, 1, '2 of 3 undone. 1 not undone: see why below.']);
  assert.deepStrictEqual(r.lines.map((l) => l.text), ['P-0102 undone · BP-0042 owes L-0002 again', 'P-0301 NOT undone: Undo it by hand.', 'P-0202 undone']);
  assert.strictEqual(copyResults([{ no: 'P-0102', ok: true, owes: [] }]).summary, '1 of 1 undone.');
});

/* ---------- the actions, with a small in-memory store ---------- */

/** A tiny document store: get/set/update/create/merge, where ==/in, limit, getAll and transactions (writes at the end). */
function memDb(docs) {
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in docs, data: () => (path in docs ? structuredClone(docs[path]) : undefined), ref: { path } });
  const write = (path, d, merge) => { docs[path] = merge && docs[path] ? { ...docs[path], ...d } : { ...d }; };
  const update = (path, d) => { if (!(path in docs)) throw new Error(`No document to update: ${path}`); docs[path] = { ...docs[path], ...d }; };
  const create = (path, d) => { if (path in docs) throw new Error(`Already exists: ${path}`); docs[path] = { ...d }; };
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

const at = (h) => new Date(Date.parse('2026-12-03T08:00:00Z') + h * 36e5);
const conf = (no, bp, extra = {}) => ({ no, bp, amount: 75, items: ['L-0001'], paidOn: '2026-12-03', status: 'confirmed', decidedBy: 'Admin B', receivedAt: at(0), ...extra });
const sugg = (copyOf, extra = {}) => ({ robotUndo: { copyOf, line: LINE, reason: `Same bank line as ${copyOf} (3 Dec R75)`, by: 'Claude for Owner', byEmail: OWNER, robot: true, at: at(200), ...extra } });
/**
 * Made-up society. BP-0042: P-0101 paid L-0001; P-0102 (the copy) became R75 credit, which then paid L-0002, so undoing it makes
 * L-0002 owed again. BP-0043: P-0201 paid L-0001; P-0202 and P-0203 (two copies) each became R75 credit, and one R75 of it paid
 * L-0002. BP-0044: P-0301 paid the joining fee (undone by hand only), a copy of P-0300. Ledger entries for each confirmed payment.
 */
function world() {
  const S = `societies/${SID}`;
  const docs = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${OWNER}`]: { email: OWNER, name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${LIM}`]: { email: LIM, name: 'Limited L', role: 'limited', popia: { version: '2' } },
    [`${S}/calls/L-0001`]: { id: 'L-0001', amount: 75, open: true, openedAt: at(-100) },
    [`${S}/calls/L-0002`]: { id: 'L-0002', amount: 75, open: true, openedAt: at(50) },
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0042`]: { bp: 'BP-0042', name: 'Made', surname: 'Up', status: 'active', credit: 0, calls: { 'L-0001': 'paid', 'L-0002': 'credit' } },
    [`${S}/members/BP-0043`]: { bp: 'BP-0043', name: 'Also', surname: 'Invented', status: 'active', credit: 75, calls: { 'L-0001': 'paid', 'L-0002': 'credit' } },
    [`${S}/members/BP-0044`]: { bp: 'BP-0044', name: 'Third', surname: 'Pretend', status: 'active', credit: 0, calls: {}, regFee: { status: 'paid' } },
    [`${S}/payments/P-0101`]: conf('P-0101', 'BP-0042', { applied: { paid: ['L-0001'], credit: 0 } }),
    [`${S}/payments/P-0102`]: conf('P-0102', 'BP-0042', { items: ['ADV1'], applied: { paid: [], credit: 75 }, receivedAt: at(1) }),
    [`${S}/payments/P-0201`]: conf('P-0201', 'BP-0043', { applied: { paid: ['L-0001'], credit: 0 } }),
    [`${S}/payments/P-0202`]: conf('P-0202', 'BP-0043', { items: ['ADV1'], applied: { paid: [], credit: 75 }, receivedAt: at(1) }),
    [`${S}/payments/P-0203`]: conf('P-0203', 'BP-0043', { items: ['ADV1'], applied: { paid: [], credit: 75 }, receivedAt: at(2) }),
    [`${S}/payments/P-0300`]: conf('P-0300', 'BP-0044', { items: ['REG'], applied: { paid: ['REG'], credit: 0 } }),
    [`${S}/payments/P-0301`]: conf('P-0301', 'BP-0044', { items: ['REG'], applied: { paid: ['REG'], credit: 0 }, receivedAt: at(1) }),
    [`${S}/payments/P-0400`]: { no: 'P-0400', bp: 'BP-0042', amount: 75, items: ['L-0002'], status: 'to-check', receivedAt: at(3) },
    [`${S}/payments/P-0401`]: conf('P-0401', 'BP-0042', { status: 'undone' }),
    [`${S}/payments/P-0402`]: conf('P-0402', 'BP-0042', { status: 'rejected' }),
  };
  for (const no of ['P-0101', 'P-0102', 'P-0201', 'P-0202', 'P-0203', 'P-0300', 'P-0301']) {
    docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount: 75, parts: { contrib: 75 }, ref: no };
  }
  return docs;
}

let docs;
async function call(fn, data, headers = { 'x-robot-key': KEY }) {
  const r = await handle(new Request('http://localhost/functions/v1/api', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ fn, data: { sid: SID, ...data } }) }));
  return { status: r.status, body: await r.json() };
}
/** A signed-in admin calling an action directly (the api checks admin tokens with the sign-in service). */
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const pay = (no) => docs[`societies/${SID}/payments/${no}`];
const member = (bp) => docs[`societies/${SID}/members/${bp}`];
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`societies/${SID}/log/`)).map(([, d]) => d);
/**
 * 2.31.0: undoing a confirmed payment is asked by one full admin and approved by a different one (fixes.js). Asks as asker,
 * approves as approver, and returns what the undo answered. 2.34.0: Claude's copies are undone by one full admin (no second).
 */
async function approved(fn, asker, approver, data) {
  const asked = await fn(as(asker, data));
  assert.ok(asked.waiting && /^F-\d{4}$/.test(asked.no), 'asked, nothing undone yet');
  return (await adminFixDecide(as(approver, { no: asked.no, decision: 'confirmed' }))).result;
}
const suggestUndo = (no, copyOf, extra = {}) => call('adminRobotSuggestUndo', { no, copyOf, line: LINE, reason: `Same bank line as ${copyOf} (3 Dec R75)`, ...extra });

test.beforeEach(async () => {
  env.robotKeyHash = await robot.keyHash(KEY);
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => { throw new Error('no files in these tests'); } };
  docs = world();
  env.db = memDb(docs);
});

test('the robot suggests undoing a confirmed copy: only robotUndo is kept; status, money, ledger and member do not change', async () => {
  const before = structuredClone(docs);
  const r = await suggestUndo('P-0102', 'P-0101');
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(r.body.result, { ok: true, no: 'P-0102', copyOf: 'P-0101', again: false });
  const { robotUndo, ...rest } = pay('P-0102');
  assert.deepStrictEqual(rest, before[`societies/${SID}/payments/P-0102`], 'nothing else on the payment changed');
  assert.deepStrictEqual([robotUndo.copyOf, robotUndo.line, robotUndo.reason, robotUndo.robot, robotUndo.by, robotUndo.byEmail], ['P-0101', LINE, 'Same bank line as P-0101 (3 Dec R75)', true, 'Claude for Owner', OWNER],
    'kept with the admin Claude acted for, who never approves it');
  assert.ok(robotUndo.at instanceof Date);
  // Everything else is as it was: the members, the other payments, the ledger. Only the log and the robot's call records are new.
  for (const [p, d] of Object.entries(before)) if (!p.endsWith('/payments/P-0102')) assert.deepStrictEqual(docs[p], d, `${p} unchanged`);
  const added = Object.keys(docs).filter((p) => !(p in before));
  assert.ok(added.every((p) => /\/(log|robotCalls)\/|\/private\/robot$/.test(p)), added.join(', '));
  const line = logs().find((l) => l.action === 'Robot suggested undoing a copy');
  assert.deepStrictEqual([line.admin, line.via], ['Claude for Owner', robot.ROBOT_EMAIL]);
  assert.match(line.details, /^P-0102 BP-0042 R75: copy of P-0101 \(bank line 2026-12-03 R75, balance after R1,234\.50\)\. Advice only/);
  // Sending it again while it is open replaces it.
  const again = await suggestUndo('P-0102', 'P-0101', { reason: 'Same line, corrected reason' });
  assert.strictEqual(again.body.result.again, true);
  assert.strictEqual(pay('P-0102').robotUndo.reason, 'Same line, corrected reason');
  assert.strictEqual(pay('P-0102').status, 'confirmed');
});

test('the robot is refused for payments that are not confirmed or already undone, and for copies that do not hold together', async () => {
  const cases = [
    ['P-0400', 'P-0101', {}, /P-0400 is to check: only a confirmed payment can be undone as a copy\. A payment waiting for a check is rejected in Payments/],
    ['P-0401', 'P-0101', {}, /P-0401 is already undone/],
    ['P-0402', 'P-0101', {}, /P-0402 is rejected: only a confirmed payment/],
    ['P-0999', 'P-0101', {}, /Payment not found/],
    ['P-0102', 'P-0401', {}, /P-0401, the payment it copies, is undone, not confirmed/],
    ['P-0102', 'P-0400', {}, /P-0400, the payment it copies, is to check, not confirmed/],
    ['P-0102', 'P-0201', {}, /P-0102 \(BP-0042\) and P-0201 \(BP-0043\) are for different members/],
    ['P-0102', 'P-0101', { line: { ...LINE, amount: 150 } }, /bank line is R150 but P-0102 is R75/],
    ['P-0102', 'P-0101', { line: { ...LINE, amount: '75' } }, /amount must be a number/],
    ['P-0102', 'P-0101', { reason: '' }, /Say why/],
  ];
  const before = structuredClone(docs);
  for (const [no, copyOf, extra, why] of cases) {
    const r = await suggestUndo(no, copyOf, extra);
    assert.strictEqual(r.status, 400, `${no} copy of ${copyOf}: ${JSON.stringify(r.body)}`);
    assert.match(r.body.error.message, why);
  }
  for (const p of Object.keys(before).filter((x) => x.includes('/payments/') || x.includes('/members/') || x.includes('/ledger/'))) assert.deepStrictEqual(docs[p], before[p], `${p} unchanged`);
  // A copy of a payment that is itself suggested as a copy: refused, so the two are never both undone.
  assert.strictEqual((await suggestUndo('P-0202', 'P-0201')).status, 200);
  assert.match((await suggestUndo('P-0201', 'P-0202')).body.error.message, /P-0202 is itself suggested as a copy of P-0201/);
});

test('the robot can never undo: adminUndoPayment, the ticked list and dismissing are refused before anything is read', async () => {
  docs[`societies/${SID}/payments/P-0102`] = { ...pay('P-0102'), ...sugg('P-0101') };
  const before = structuredClone(docs);
  for (const [fn, data] of [['adminUndoPayment', { no: 'P-0102', reason: 'same money', pair: 'P-0101' }], ['adminUndoPayment', { no: 'P-0102', dryRun: true }],
    ['adminUndoRobotCopies', { nos: ['P-0102'] }], ['adminUndoRobotCopies', { nos: ['P-0102'], dryRun: true }], ['adminRobotUndoDismiss', { no: 'P-0102' }]]) {
    const r = await call(fn, data);
    assert.strictEqual(r.status, 403, `${fn}: ${JSON.stringify(r.body)}`);
    assert.match(r.body.error.message, /Claude \(the robot\) cannot do this/);
  }
  for (const [p, d] of Object.entries(before)) if (!/\/(robotCalls|private)\//.test(p)) assert.deepStrictEqual(docs[p], d, `${p} unchanged`);
  assert.ok(!robot.robotMay('adminUndoPayment') && !robot.robotMay('adminUndoRobotCopies') && !robot.robotMay('adminRobotUndoDismiss'));
  assert.ok(robot.robotMay('adminRobotSuggestUndo'));
});

test('members never see the robot\'s undo suggestion on their own payment; full admins see the list with the doubles', async () => {
  docs[`societies/${SID}/payments/P-0102`] = { ...pay('P-0102'), ...sugg('P-0101') };
  const m = await read({ role: 'member', sid: SID, bp: 'BP-0042' }, { path: `societies/${SID}/payments/P-0102` });
  assert.ok(m.exists && !('robotUndo' in m.data));
  const list = await read({ role: 'member', sid: SID, bp: 'BP-0042' }, { parent: `societies/${SID}/payments`, where: [['bp', '==', 'BP-0042']] });
  assert.ok(list.docs.length && list.docs.every((d) => !('robotUndo' in d.data)));
  const d = await adminDoubles(as(B, {}));
  assert.deepStrictEqual(d.copies.map((x) => [x.no, x.copyOf, x.block]), [['P-0102', 'P-0101', '']]);
  await assert.rejects(adminDoubles(as(LIM, {})), { code: 'permission-denied' }, 'limited admins never get the list');
});

/**
 * 2.89.0 (the owner, 26 Dec 2026: "super admin can do it alone.. or two normal admins"): a copy needs two different full admins: the owner
 * accepts (Claude works for the owner, who can never be the one who confirms while the setting is off), Admin B undoes.
 */
const accept = async (...nos) => { const r = await adminUndoRobotCopies(as(OWNER, { nos })); assert.deepStrictEqual([r.done, r.accepted], [[], nos]); };

test('the ticked list uses the same undo as one payment at a time: same payment, member, ledger and log; the admin is the actor', async () => {
  // Two copies of the same world: one undone through "Undo the robot's copies", the other with Undo on one payment.
  docs[`societies/${SID}/payments/P-0102`] = { ...pay('P-0102'), ...sugg('P-0101') };
  const reason = pay('P-0102').robotUndo.reason;
  // 2.89.0: Claude's copies are accepted by one full admin and undone by another; one payment at a time is asked and approved, as before.
  await accept('P-0102');
  const r = await adminUndoRobotCopies(as(B, { nos: ['P-0102'] }));
  assert.deepStrictEqual(r.results, [{ no: 'P-0102', ok: true, bp: 'BP-0042', copyOf: 'P-0101', owes: ['L-0002'] }]);
  const batch = docs;

  docs = world(); env.db = memDb(docs);
  docs[`societies/${SID}/payments/P-0102`] = { ...pay('P-0102'), ...sugg('P-0101') };
  await accept('P-0102');
  const one = await approved(adminUndoPayment, B, OWNER, { no: 'P-0102', reason, pair: 'P-0101' });
  assert.deepStrictEqual(one, { ok: true, owes: ['L-0002'], where: 'undone' });

  // Dates differ by milliseconds; log entries have their own ids. Everything else must be the same.
  // 2.30.0: credit lines are kept as documents named after the moment they were made: compared by member and words instead.
  const named = ([p, v]) => (p.includes('/credits/') ? [`credits/${v.bp} ${v.reason}`, { ...v, id: 'ID' }] : [p, v]);
  // 2.34.0: who undid it differs only by ", approved by Owner Person" (one at a time still needs a second admin).
  const unApproved = (v) => String(v).replace(/, approved by Owner Person$/, '');
  // 2.31.0: the second-admin requests themselves (and their numbers) differ by what was asked; the undo they made must not.
  // 2.55.13: and the record that the approved fix was made once (fixRuns, fixes.js fixOnce).
  const plain = (all) => JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(all).filter(([p]) => !/\/(log|fixes|fixRuns)\/|\/private\/counters$/.test(p)).map(named)), (k, v) => (typeof v !== 'string' ? v : /^\d{4}-\d\d-\d\dT/.test(v) ? 'DATE' : unApproved(v))));
  assert.deepStrictEqual(plain(batch), plain(docs));
  const undoLogs = (all) => Object.entries(all).filter(([p]) => p.includes('/log/')).map(([, l]) => [unApproved(l.admin), l.email, l.via, l.action, l.details]).filter((l) => !["Undid the robot's copies", 'Asked a second admin', 'Approved a fix'].includes(l[3]));
  assert.deepStrictEqual(undoLogs(batch), undoLogs(docs));

  // What it is: undone by Admin B (a person, not the robot), as a double of P-0101, with Claude's reason; L-0002 owed again.
  // (One at a time it says "approved by Owner Person" too: compared without who undid it.)
  const p = batch[`societies/${SID}/payments/P-0102`];
  assert.deepStrictEqual([p.status, p.undoneBy, p.undoneByEmail, p.undoneReason, p.undonePair, p.undoOwes], ['undone', 'Admin B', B, reason, 'P-0101', ['L-0002']]);
  assert.strictEqual(docs[`societies/${SID}/payments/P-0102`].undoneBy, 'Admin B, approved by Owner Person');
  assert.deepStrictEqual([batch[`societies/${SID}/members/BP-0042`].credit, batch[`societies/${SID}/members/BP-0042`].calls], [0, { 'L-0001': 'paid' }]);
  assert.strictEqual(batch[`societies/${SID}/ledger/pay-P-0102-undo`].amount, -75);
  assert.strictEqual(batch[`societies/${SID}/doubleChecks/P-0101+P-0102`].decision, 'undone');
  const lines = Object.entries(batch).filter(([q]) => q.includes('/log/')).map(([, l]) => l);
  assert.ok(lines.every((l) => !l.via), 'people, never the robot');
  assert.deepStrictEqual(lines.map((l) => [l.action, l.admin, l.email]).sort(), [["Accepted Claude's undo suggestion", 'Owner Person', OWNER], ['Payment undone', 'Admin B', B], ["Undid the robot's copies", 'Admin B', B]]);
});

test('the dry run changes nothing and says what each member will owe again, counting two copies of one member together', async () => {
  for (const [no, of] of [['P-0102', 'P-0101'], ['P-0202', 'P-0201'], ['P-0203', 'P-0201'], ['P-0301', 'P-0300']]) docs[`societies/${SID}/payments/${no}`] = { ...pay(no), ...sugg(of) };
  const before = structuredClone(docs);
  const r = await adminUndoRobotCopies(as(B, { nos: ['P-0102', 'P-0202', 'P-0203', 'P-0301'], dryRun: true }));
  assert.deepStrictEqual(docs, before, 'nothing saved, not even a log line');
  const by = Object.fromEntries(r.results.map((x) => [x.no, x]));
  assert.deepStrictEqual([by['P-0102'].ok, by['P-0102'].owes, by['P-0102'].took, by['P-0102'].credit], [true, ['L-0002'], 75, 0]);
  // Alone, each copy of BP-0043 leaves nothing owed (R75 credit is there); after the first, the second makes L-0002 owed again.
  assert.deepStrictEqual((await adminUndoPayment(as(B, { no: 'P-0203', dryRun: true }))).owes, [], 'one at a time, it looks like nothing');
  assert.deepStrictEqual([by['P-0202'].owes, by['P-0203'].owes, by['P-0203'].credit], [[], ['L-0002'], 0]);
  assert.deepStrictEqual([by['P-0301'].ok, by['P-0301'].error], [false, 'P-0301 paid the joining fee. Undo it by hand.']);
  // The real press (2.89.0: the second admin's) leaves the same as the dry run said.
  await accept('P-0202', 'P-0203');
  const real = await adminUndoRobotCopies(as(B, { nos: ['P-0202', 'P-0203'] }));
  assert.deepStrictEqual(real.results.map((x) => [x.no, x.ok, x.owes]), [['P-0202', true, []], ['P-0203', true, ['L-0002']]]);
  assert.deepStrictEqual([member('BP-0043').credit, member('BP-0043').calls], [0, { 'L-0001': 'paid' }]);
});

test('one payment that cannot be undone does not stop the others; each is reported', async () => {
  for (const [no, of] of [['P-0102', 'P-0101'], ['P-0202', 'P-0201'], ['P-0301', 'P-0300']]) docs[`societies/${SID}/payments/${no}`] = { ...pay(no), ...sugg(of) };
  await accept('P-0102', 'P-0202');
  // P-0203 has no suggestion; P-0101 is not a copy at all; P-0999 does not exist.
  const r = await adminUndoRobotCopies(as(B, { nos: ['P-0301', 'P-0102', 'P-0203', 'P-0999', 'P-0202', 'P-0102'] }));
  assert.deepStrictEqual(r.results.map((x) => [x.no, x.ok, x.ok ? x.owes : x.error]), [
    ['P-0301', false, 'P-0301 paid the joining fee. Undo it by hand.'],
    ['P-0102', true, ['L-0002']],
    ['P-0203', false, 'P-0203 has no suggestion to undo it.'],
    ['P-0999', false, 'Payment not found.'],
    ['P-0202', true, []],
  ], 'each number once, in the order ticked');
  assert.deepStrictEqual([r.done, r.failed], [['P-0102', 'P-0202'], ['P-0301', 'P-0203', 'P-0999']]);
  // The accept is kept on the suggestion, not as a fix: nothing waits in To do's Needs your approval.
  assert.ok(!r.waiting);
  assert.deepStrictEqual(Object.keys(docs).filter((p) => p.includes('/fixes/')), [], 'nothing asked of a second admin');
  assert.deepStrictEqual(['P-0102', 'P-0202', 'P-0301', 'P-0203'].map((n) => pay(n).status), ['undone', 'undone', 'confirmed', 'confirmed']);
  assert.strictEqual(member('BP-0044').regFee.status, 'paid', 'the one that failed left its member as it was');
  const sum = logs().find((l) => l.action === "Undid the robot's copies");
  assert.strictEqual(sum.details, '2 of 5 undone: P-0102, P-0202 · not undone: P-0301, P-0203, P-0999');
  // Pressed again: the ones already undone are reported, not undone twice.
  const again = await adminUndoRobotCopies(as(B, { nos: ['P-0102'] }));
  assert.deepStrictEqual([again.results, again.waiting], [[{ no: 'P-0102', ok: false, error: 'P-0102 is already undone.' }], false]);
});

test('a copy is never undone after the payment it copies was undone (checked again in the same step)', async () => {
  // Both payments of BP-0043 were suggested as copies of P-0201 and, by mistake, P-0201 was undone first by another admin.
  docs[`societies/${SID}/payments/P-0202`] = { ...pay('P-0202'), ...sugg('P-0201') };
  docs[`societies/${SID}/payments/P-0201`] = { ...pay('P-0201'), status: 'undone' };
  const r = await adminUndoRobotCopies(as(B, { nos: ['P-0202'] }));
  assert.deepStrictEqual(r.results, [{ no: 'P-0202', ok: false, error: 'P-0201, the payment it copies, is undone, not confirmed. Undo a copy only while the payment it copies is confirmed.' }]);
  assert.strictEqual(pay('P-0202').status, 'confirmed');
  assert.strictEqual(member('BP-0043').credit, 75);
});

/**
 * 2.22.2, made up: BP-0045 paid R70 for L-0003 and L-0004 (P-0501, a copy of P-0500). L-0003 counts as paid (R5 either way);
 * the money ran out, so L-0004 got nothing and her support is on hold for it. P-0601 (R100 for both, a copy of P-0600) really
 * part-paid L-0004 (R25 kept towards it).
 */
function shortWorld() {
  const S = `societies/${SID}`;
  const plan = (paid, short, contrib) => ({ paid, credit: 0, roundup: 0, short, parts: { reg: 0, contrib, ahead: 0, extra: 0 } });
  const two = { items: ['L-0003', 'L-0004'] };
  Object.assign(docs, {
    [`${S}/calls/L-0003`]: { id: 'L-0003', amount: 75, open: true, openedAt: at(60) },
    [`${S}/calls/L-0004`]: { id: 'L-0004', amount: 75, open: true, openedAt: at(70) },
    [`${S}/members/BP-0045`]: { bp: 'BP-0045', name: 'Fourth', surname: 'Madeup', status: 'active', credit: 0, calls: { 'L-0001': 'paid', 'L-0003': 'paid' }, onHold: { callId: 'L-0004', since: at(200) } },
    [`${S}/members/BP-0046`]: { bp: 'BP-0046', name: 'Fifth', surname: 'Invented', status: 'active', credit: 0, calls: { 'L-0001': 'paid', 'L-0003': 'paid' }, part: { 'L-0004': 25 } },
    [`${S}/payments/P-0500`]: conf('P-0500', 'BP-0045', { amount: 70, ...two, applied: plan(['L-0003'], { 'L-0004': 75 }, 70) }),
    [`${S}/payments/P-0501`]: conf('P-0501', 'BP-0045', { amount: 70, ...two, applied: plan(['L-0003'], { 'L-0004': 75 }, 70), receivedAt: at(1), ...sugg('P-0500', { line: { ...LINE, amount: 70 } }) }),
    [`${S}/payments/P-0600`]: conf('P-0600', 'BP-0046', { amount: 100, ...two, applied: plan(['L-0003'], { 'L-0004': 50 }, 100) }),
    [`${S}/payments/P-0601`]: conf('P-0601', 'BP-0046', { amount: 100, ...two, applied: plan(['L-0003'], { 'L-0004': 50 }, 100), receivedAt: at(1), ...sugg('P-0600', { line: { ...LINE, amount: 100 } }) }),
  });
  for (const [no, amount] of [['P-0500', 70], ['P-0501', 70], ['P-0600', 100], ['P-0601', 100]]) {
    docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, parts: { reg: 0, contrib: amount, ahead: 0, extra: 0 }, ref: no };
  }
}

test('2.22.2: a contribution the payment put nothing towards does not stop the undo, one at a time or ticked; it is left as it was', async () => {
  shortWorld();
  const hold = structuredClone(member('BP-0045').onHold);
  // Dry runs (one payment, and the ticked list): L-0003 owed again, nothing about L-0004.
  const dry = await adminUndoPayment(as(B, { no: 'P-0501', dryRun: true }));
  assert.deepStrictEqual([dry.ok, dry.owes, dry.took, dry.credit], [true, ['L-0003'], 0, 0]);
  const list = await adminUndoRobotCopies(as(B, { nos: ['P-0501'], dryRun: true }));
  assert.deepStrictEqual(list.results.map((x) => [x.no, x.ok, x.owes, x.copyOf]), [['P-0501', true, ['L-0003'], 'P-0500']]);
  // Undo the robot's copy: undone, L-0003 owed again; L-0004 is not marked owed or paid and the hold stays.
  await accept('P-0501');
  const r = await adminUndoRobotCopies(as(B, { nos: ['P-0501'] }));
  assert.deepStrictEqual(r.results, [{ no: 'P-0501', ok: true, bp: 'BP-0045', copyOf: 'P-0500', owes: ['L-0003'] }]);
  const m = member('BP-0045');
  assert.deepStrictEqual([m.calls, m.credit, m.onHold, m.part], [{ 'L-0001': 'paid' }, 0, hold, undefined]);
  assert.deepStrictEqual([pay('P-0501').status, pay('P-0501').undoOwes, pay('P-0501').undonePair], ['undone', ['L-0003'], 'P-0500']);
  assert.deepStrictEqual([docs[`societies/${SID}/ledger/pay-P-0501-undo`].amount, docs[`societies/${SID}/ledger/pay-P-0501-undo`].parts.contrib], [-70, -70], 'the money record takes out what it put in');
  assert.strictEqual(pay('P-0500').status, 'confirmed', 'the real payment stays');
  // The same with Undo on one payment (P-0500 itself, in a fresh world).
  docs = world(); env.db = memDb(docs); shortWorld();
  const one = await approved(adminUndoPayment, B, OWNER, { no: 'P-0500', reason: 'Recorded for the wrong member' });
  assert.deepStrictEqual(one, { ok: true, owes: ['L-0003'], where: 'undone' });
  assert.deepStrictEqual([member('BP-0045').calls, member('BP-0045').onHold], [{ 'L-0001': 'paid' }, hold]);
  assert.strictEqual(docs[`societies/${SID}/ledger/pay-P-0500-undo`].amount, -70);
});

test('2.22.2: a payment that really part-paid a contribution is still undone by hand only; nothing changes', async () => {
  shortWorld();
  const before = structuredClone(docs);
  const why = 'P-0601 paid part of L-0004. Undo it by hand.';
  await assert.rejects(adminUndoPayment(as(B, { no: 'P-0601', dryRun: true })), { message: why });
  await assert.rejects(adminUndoPayment(as(B, { no: 'P-0601', reason: 'same money', pair: 'P-0600' })), { message: why });
  const dry = await adminUndoRobotCopies(as(B, { nos: ['P-0601'], dryRun: true }));
  assert.deepStrictEqual(dry.results, [{ no: 'P-0601', ok: false, error: why }]);
  for (const [p, d] of Object.entries(before)) assert.deepStrictEqual(docs[p], d, `${p} unchanged`);
  // Not even accepted: undoing it would be refused.
  const no = await adminUndoRobotCopies(as(OWNER, { nos: ['P-0601', 'P-0501'] }));
  assert.deepStrictEqual([no.accepted, no.results[0], pay('P-0601').robotUndo.accepted], [['P-0501'], { no: 'P-0601', ok: false, error: why }, undefined]);
  const r = await adminUndoRobotCopies(as(B, { nos: ['P-0601', 'P-0501'] }));
  assert.deepStrictEqual(r.results.map((x) => [x.no, x.ok, x.ok ? x.owes : x.error]), [['P-0601', false, why], ['P-0501', true, ['L-0003']]]);
  assert.deepStrictEqual([pay('P-0601').status, member('BP-0046'), docs[`societies/${SID}/ledger/pay-P-0601-undo`]], ['confirmed', before[`societies/${SID}/members/BP-0046`], undefined]);
});

test('only full admins: limited admins, members and the robot are refused; bad lists are refused', async () => {
  docs[`societies/${SID}/payments/P-0102`] = { ...pay('P-0102'), ...sugg('P-0101') };
  const before = structuredClone(docs);
  await assert.rejects(adminUndoRobotCopies(as(LIM, { nos: ['P-0102'] })), { code: 'permission-denied', message: /Only full admins/ });
  await assert.rejects(adminUndoRobotCopies(as(LIM, { nos: ['P-0102'], dryRun: true })), { code: 'permission-denied' });
  await assert.rejects(adminRobotUndoDismiss(as(LIM, { no: 'P-0102' })), { code: 'permission-denied' });
  await assert.rejects(adminUndoRobotCopies(as('nobody@test.local', { nos: ['P-0102'] })), { code: 'permission-denied' });
  await assert.rejects(adminUndoRobotCopies({ auth: { token: { role: 'member', sid: SID, bp: 'BP-0042' } }, data: { sid: SID, nos: ['P-0102'] } }), { code: 'unauthenticated' });
  await assert.rejects(adminUndoRobotCopies({ data: { sid: SID, nos: ['P-0102'] } }), { code: 'unauthenticated' });
  const member_ = await call('adminUndoRobotCopies', { nos: ['P-0102'] }, {});
  assert.strictEqual(member_.status, 401);
  const money = (all) => Object.fromEntries(Object.entries(all).filter(([p]) => /\/(payments|members|ledger|doubleChecks|log)\//.test(p)));
  assert.deepStrictEqual(money(docs), money(before), 'nothing changed (a refusal is only kept in the error list)');
  await assert.rejects(adminUndoRobotCopies(as(B, { nos: [] })), /Tick at least one/);
  await assert.rejects(adminUndoRobotCopies(as(B, { nos: ['P-12'] })), /look like P-0101/);
  await assert.rejects(adminUndoRobotCopies(as(B, { nos: Array.from({ length: COPIES_MAX + 1 }, (_, i) => `P-${String(i + 1000)}`) })), /At most 50 at a time/);
});

test('an admin dismisses a suggestion without undoing it; it leaves the list and the robot cannot suggest it again', async () => {
  docs[`societies/${SID}/payments/P-0102`] = { ...pay('P-0102'), ...sugg('P-0101') };
  const before = structuredClone(pay('P-0102'));
  assert.deepStrictEqual(await adminRobotUndoDismiss(as(B, { no: 'P-0102', note: 'Two real payments on the statement' })), { ok: true, no: 'P-0102' });
  const { robotUndo, ...rest } = pay('P-0102');
  const { robotUndo: was, ...restBefore } = before;
  assert.deepStrictEqual(rest, restBefore, 'still confirmed, nothing about the money changed');
  assert.deepStrictEqual([robotUndo.copyOf, robotUndo.dismissed.by, robotUndo.dismissed.email, robotUndo.dismissed.note], [was.copyOf, 'Admin B', B, 'Two real payments on the statement']);
  assert.deepStrictEqual(member('BP-0042'), world()[`societies/${SID}/members/BP-0042`]);
  assert.match(logs().find((l) => l.action === "Dismissed the robot's suggestion").details, /^P-0102 BP-0042 R75: not undone \(Claude said it copies P-0101\): Two real payments/);
  assert.deepStrictEqual((await adminDoubles(as(B, {}))).copies, []);
  assert.match((await suggestUndo('P-0102', 'P-0101')).body.error.message, /Admin B already said P-0102 is not to be undone/);
  assert.deepStrictEqual((await adminUndoRobotCopies(as(B, { nos: ['P-0102'] }))).results, [{ no: 'P-0102', ok: false, error: 'Admin B dismissed the suggestion on P-0102.' }]);
  await assert.rejects(adminRobotUndoDismiss(as(B, { no: 'P-0102' })), /already dismissed/);
  await assert.rejects(adminRobotUndoDismiss(as(B, { no: 'P-0101' })), /no suggestion to dismiss/);
});

test('2.89.0: two different full admins undo Claude\'s copies, by a direct call too; the owner alone cannot; the robot never can', async () => {
  for (const [no, of] of [['P-0102', 'P-0101'], ['P-0202', 'P-0201']]) docs[`societies/${SID}/payments/${no}`] = { ...pay(no), ...sugg(of) };
  assert.strictEqual(pay('P-0102').robotUndo.byEmail, OWNER, 'suggested for the owner, kept for the record');
  const before = structuredClone(docs);
  // Claude itself is refused, from the list and one at a time, and nothing changes.
  for (const [fn, data] of [['adminUndoRobotCopies', { nos: ['P-0102'] }], ['adminUndoRobotCopies', { nos: ['P-0102'], dryRun: true }], ['adminUndoPayment', { no: 'P-0102', reason: 'same money', pair: 'P-0101' }]]) {
    assert.match((await call(fn, data)).body.error.message, /Claude \(the robot\) cannot do this/, fn);
  }
  const money = (all) => Object.fromEntries(Object.entries(all).filter(([p]) => /\/(payments|members|ledger|doubleChecks|log)\//.test(p)));
  assert.deepStrictEqual(money(docs), money(before), 'the robot changed nothing');
  // The owner sees what each would change, then accepts them: nothing is undone.
  const dry = await adminUndoRobotCopies(as(OWNER, { nos: ['P-0102', 'P-0202'], dryRun: true }));
  assert.deepStrictEqual(dry.results.map((r) => [r.no, r.ok, r.copyOf]), [['P-0102', true, 'P-0101'], ['P-0202', true, 'P-0201']]);
  assert.deepStrictEqual(money(docs), money(before), 'the dry run saves nothing');
  assert.deepStrictEqual(dry.results.map((r) => [r.step, r.notYou]), [['accept', ''], ['accept', '']]);
  const acc = await adminUndoRobotCopies(as(OWNER, { nos: ['P-0102', 'P-0202'] }));
  assert.deepStrictEqual([acc.done, acc.accepted, acc.failed], [[], ['P-0102', 'P-0202'], []]);
  assert.deepStrictEqual([pay('P-0102').status, pay('P-0102').robotUndo.accepted.byEmail], ['confirmed', OWNER]);
  // Pressing again does nothing: they accepted it themselves.
  const twice = await adminUndoRobotCopies(as(OWNER, { nos: ['P-0102', 'P-0202'] }));
  assert.deepStrictEqual([twice.done, twice.failed], [[], ['P-0102', 'P-0202']]);
  assert.match(twice.results[0].error, /You accepted P-0102\. A different full admin must confirm it/);
  assert.strictEqual(pay('P-0102').status, 'confirmed');
  const seen = (await adminDoubles(as(OWNER, {}))).copies[0];
  assert.deepStrictEqual([seen.step, seen.accepted.you, /You accepted/.test(seen.notYou)], ['undo', true, true]);
  // A different full admin undoes them.
  const ok = await adminUndoRobotCopies(as(B, { nos: ['P-0102', 'P-0202'] }));
  assert.deepStrictEqual([ok.done, ok.failed, !!ok.waiting], [['P-0102', 'P-0202'], [], false]);
  assert.deepStrictEqual([pay('P-0102').undoneBy, pay('P-0102').undoneByEmail, pay('P-0202').undoneBy], ['Admin B', B, 'Admin B']);
  assert.ok(logs().filter((l) => l.action === 'Payment undone').every((l) => l.email === B && !l.via), 'a person, not the robot');
  assert.ok(!pay('P-0102').undoneAlone && !logs().some((l) => /alone/.test(l.details)), 'two people: no alone mark');
  // An older suggestion kept without byEmail: the same.
  docs[`societies/${SID}/payments/P-0203`] = { ...pay('P-0203'), ...sugg('P-0201') };
  delete docs[`societies/${SID}/payments/P-0203`].robotUndo.byEmail;
  docs[`societies/${SID}/payments/P-0201`].status = 'confirmed';
  await accept('P-0203');
  assert.deepStrictEqual((await adminUndoRobotCopies(as(B, { nos: ['P-0203'] }))).done, ['P-0203']);
});

test('a full admin never accepts or undoes a copy on their own membership; it is reported and the others are undone', async () => {
  docs[`societies/${SID}/payments/P-0102`] = { ...pay('P-0102'), ...sugg('P-0101') };
  docs[`societies/${SID}/payments/P-0202`] = { ...pay('P-0202'), ...sugg('P-0201') };
  docs[`societies/${SID}/admins/${B}`] = { ...docs[`societies/${SID}/admins/${B}`], bp: 'BP-0042' };
  assert.match((await adminUndoRobotCopies(as(B, { nos: ['P-0102'] }))).results[0].error, /own membership/, 'not accepted either');
  await accept('P-0102', 'P-0202');
  const r = await adminUndoRobotCopies(as(B, { nos: ['P-0102', 'P-0202'] }));
  assert.deepStrictEqual([r.done, r.failed], [['P-0202'], ['P-0102']]);
  assert.match(r.results[0].error, /own membership/);
  assert.deepStrictEqual([pay('P-0102').status, pay('P-0202').status], ['confirmed', 'undone']);
});

test('2.89.0: an undo of Claude\'s copies asked before 2.34.0 needs a different full admin again; until then the list waits for it', async () => {
  docs[`societies/${SID}/payments/P-0102`] = { ...pay('P-0102'), ...sugg('P-0101') };
  docs[`societies/${SID}/fixes/F-0001`] = { no: 'F-0001', kind: 'undoCopies', label: "Undo the robot's copies", data: { nos: ['P-0102'] }, key: 'undoCopies:P-0102',
    summary: 'P-0102', reason: 'Same bank line as P-0101', status: 'to-check', askedBy: 'Admin B', askedByEmail: B, askedSuper: false, at: new Date() };
  // Not undone twice: pressing Undo on the list points at the one waiting.
  await assert.rejects(adminUndoRobotCopies(as(OWNER, { nos: ['P-0102'] })), /already waiting in Approvals, Confirm with one tap \(F-0001\)/);
  assert.strictEqual(pay('P-0102').status, 'confirmed');
  // The admin who asked cannot approve it themselves; a different full admin does, and two people have decided it.
  await assert.rejects(adminFixDecide(as(B, { no: 'F-0001', decision: 'confirmed' })), /You asked for this yourself/);
  const ok = (await adminFixDecide(as(OWNER, { no: 'F-0001', decision: 'confirmed' }))).result;
  assert.deepStrictEqual(ok.done, ['P-0102']);
  assert.deepStrictEqual([pay('P-0102').status, pay('P-0102').undoneBy, docs[`societies/${SID}/fixes/F-0001`].status], ['undone', 'Admin B, approved by Owner Person', 'done']);
  assert.match((await call('adminFixDecide', { no: 'F-0001', decision: 'confirmed' })).body.error.message, /Claude \(the robot\) cannot do this/);
});

test('2.89.0: a full admin who sent a suggestion themselves may accept it; a different full admin undoes it', async () => {
  await adminRobotSuggestUndo(as(B, { no: 'P-0102', copyOf: 'P-0101', line: LINE, reason: 'Same bank line as P-0101' }));
  assert.deepStrictEqual([pay('P-0102').robotUndo.robot, pay('P-0102').robotUndo.byEmail], [false, B]);
  assert.deepStrictEqual((await adminUndoRobotCopies(as(B, { nos: ['P-0102'] }))).accepted, ['P-0102']);
  assert.deepStrictEqual((await adminUndoRobotCopies(as(B, { nos: ['P-0102'] }))).done, []);
  assert.strictEqual(pay('P-0102').status, 'confirmed');
});
