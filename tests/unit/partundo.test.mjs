// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.22.4: (1) undoing a payment that finished a part-paid contribution keeps the earlier part payment (only this payment's own
// share is taken back); (2) credit finishes a part-paid open contribution (it pays the amount less the part); (3) Repair tools >
// Part payments counts a member's part payments again from her confirmed payments. All data is made up.
import test from 'node:test';
import assert from 'node:assert';
import * as r from '../../supabase/functions/api/lib/rules.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminUndoPayment, adminRecountParts } from '../../supabase/functions/api/lib/admindoubles.js';
import { payOpenFromCredit } from '../../supabase/functions/api/lib/admincalls.js';
import { adminDecidePayment } from '../../supabase/functions/api/lib/adminpay.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { advanceFigures } from '../../supabase/functions/api/lib/advance.js';
import * as robot from '../../supabase/functions/api/lib/robot.js';
import { copyDryText, keptText, recountText } from '../../web/admin/robotread.js';

const calls = [{ id: 'L-0007', open: true, amount: 75, openedAt: '2026-12-05' }, { id: 'L-0008', open: true, amount: 75, openedAt: '2026-12-06' }];
const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
const callAmounts = { 'L-0007': 75, 'L-0008': 75 };
const keep = (a, extra = {}) => ({ paid: a.paid, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts, ...extra }); // as adminDecidePayment keeps it

/**
 * Made up, the shape of the case of 13 Dec 2026: R130 for L-0007 and L-0008 (L-0007 paid, R55 kept towards L-0008), then a
 * second R130 for L-0008 (R20 finishes it, R110 becomes credit). The second is undone as a copy of the first.
 */
function twoPayments() {
  const a1 = r.allocate({ amount: 130, items: ['L-0007', 'L-0008'], levy: 75, callAmounts });
  assert.deepStrictEqual([a1.paid, a1.short, a1.part], [['L-0007'], { 'L-0008': 20 }, { 'L-0008': 55 }]);
  const a2 = r.allocate({ amount: 130, items: ['L-0008'], levy: 75, callAmounts, part: a1.part, paid: ['L-0007'] });
  assert.deepStrictEqual([a2.paid, a2.took, a2.credit, a2.parts.contrib, a2.part], [['L-0008'], { 'L-0008': 20 }, 110, 20, {}]);
  const p1 = { no: 'P-0701', bp: 'BP-0901', status: 'confirmed', amount: 130, items: ['L-0007', 'L-0008'], decidedAt: new Date('2026-12-10T08:00:00Z'), applied: keep(a1) };
  const p2 = { no: 'P-0702', bp: 'BP-0901', status: 'confirmed', amount: 130, items: ['L-0008'], decidedAt: new Date('2026-12-13T19:00:00Z'), applied: keep(a2) };
  const member = { bp: 'BP-0901', status: 'active', credit: 110, calls: { 'L-0007': 'paid', 'L-0008': 'paid' }, regFee: { status: 'paid' } };
  return { p1, p2, member };
}

test('undo: a payment that finished a part-paid contribution (kept before 2.22.4) keeps the earlier part; she owes only the rest', () => {
  const { p1, p2, member } = twoPayments();
  const u = r.undoPlan(member, p2, calls, 75, [p1, p2]);
  assert.strictEqual(u.error, undefined);
  assert.deepStrictEqual([u.credit, u.calls, u.unpay, u.back, u.took, u.part, u.kept], [0, { 'L-0007': 'paid' }, ['L-0008'], [], 110, { 'L-0008': 55 }, { 'L-0008': 55 }]);
  // What she owes afterwards: R20 for L-0008 (R55 of R75 already paid), not R75.
  const owed = r.owedItems({ regFee: 0, levy: 75 }, { ...member, calls: u.calls, credit: u.credit, part: u.part }, [calls[1]]);
  assert.deepStrictEqual(owed.map((o) => [o.no, o.amount, o.part]), [['L-0008', 20, 55]]);
  // Without her other payments the earlier part cannot be known: by hand, never a silent loss.
  assert.match(r.undoPlan(member, p2, calls, 75).error, /^P-0702 paid the rest of L-0008 after an earlier part payment, .* Undo it by hand\.$/);
  // A payment confirmed after it does not count as "before".
  assert.match(r.undoPlan(member, p2, calls, 75, [{ ...p1, decidedAt: new Date('2026-12-14T08:00:00Z') }, p2]).error, /Undo it by hand/);
  // An undone or rejected payment does not count either.
  for (const status of ['undone', 'rejected']) assert.match(r.undoPlan(member, p2, calls, 75, [{ ...p1, status }, p2]).error, /Undo it by hand/, status);
  // Evidence that does not agree with what this payment put in (R20) is by hand too.
  assert.match(r.undoPlan(member, p2, calls, 75, [{ ...p1, applied: { ...p1.applied, short: { 'L-0008': 60 } } }, p2]).error, /Undo it by hand/);
});

test('undo: kept since 2.22.4 (applied.partBefore) it needs nothing else; a payment that paid the full amount is as before', () => {
  const { p2, member } = twoPayments();
  const now = { ...p2, applied: { ...p2.applied, partBefore: { 'L-0008': 55 } } };
  const u = r.undoPlan({ ...member, part: { 'L-0003': 10 } }, now, calls, 75);
  assert.deepStrictEqual([u.credit, u.unpay, u.part, u.kept], [0, ['L-0008'], { 'L-0003': 10, 'L-0008': 55 }, { 'L-0008': 55 }], 'other part payments stay');
  // Nothing paid before: nothing kept, the whole contribution is owed again (as before 2.22.4).
  const full = r.allocate({ amount: 75, items: ['L-0008'], levy: 75, callAmounts });
  const p = { no: 'P-0703', status: 'confirmed', amount: 75, items: ['L-0008'], applied: keep(full, { partBefore: {} }) };
  const v = r.undoPlan({ credit: 0, calls: { 'L-0008': 'paid' } }, p, calls, 75, []);
  assert.deepStrictEqual([v.unpay, v.part, v.kept], [['L-0008'], {}, {}]);
  // Old payment with no partBefore and no earlier part: R75 for one contribution (or R70, R5 short, which counted as paid before
  // 2.30.0) is certain without evidence.
  for (const amount of [75, 70]) {
    const a = { paid: ['L-0008'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: amount, ahead: 0, extra: 0 } }; // as kept before 2.30.0
    const w = r.undoPlan({ credit: 0, calls: { 'L-0008': 'paid' } }, { ...p, amount, applied: keep(a) }, calls, 75, []);
    assert.deepStrictEqual([w.error, w.unpay, w.part], [undefined, ['L-0008'], {}], `R${amount}`);
  }
  // Old payment for two contributions, one of them part-paid before (R30 from P-0700): only that one keeps its part.
  const before = { no: 'P-0700', status: 'confirmed', amount: 30, items: ['L-0007'], decidedAt: new Date('2026-12-08'), applied: { paid: [], short: { 'L-0007': 45 }, credit: 0, parts: { contrib: 30 } } };
  const a = r.allocate({ amount: 120, items: ['L-0007', 'L-0008'], levy: 75, callAmounts, part: { 'L-0007': 30 } });
  const two = { no: 'P-0704', status: 'confirmed', amount: 120, items: ['L-0007', 'L-0008'], decidedAt: new Date('2026-12-09'), applied: keep(a) };
  const x = r.undoPlan({ credit: 0, calls: { 'L-0007': 'paid', 'L-0008': 'paid' } }, two, calls, 75, [before, two]);
  assert.deepStrictEqual([x.unpay, x.part], [['L-0007', 'L-0008'], { 'L-0007': 30 }]);
  assert.deepStrictEqual(r.partBefore(two.applied, two, byId, 75, [before, two]), { 'L-0007': 30 });
});

test('credit finishes a part-paid open contribution: it pays the amount less the part, clears the part and lifts the hold', () => {
  const at = new Date('2026-12-14T08:00:00Z');
  const m = { bp: 'BP-0902', status: 'active', credit: 65, part: { 'L-0007': 15 }, calls: { 'L-0008': 'paid' }, onHold: { callId: 'L-0007', since: at } };
  assert.strictEqual(r.creditNeed(m, calls[0], 75), 60);
  assert.strictEqual(r.payFromCredit(m, calls[0], 75, at), 60);
  assert.deepStrictEqual([m.credit, m.calls, m.part, m.partBeforeCredit, m.onHold], [5, { 'L-0008': 'paid', 'L-0007': 'credit' }, undefined, { 'L-0007': 15 }, undefined]);
  assert.deepStrictEqual(m.creditLog, [{ amount: -60, reason: 'Used for L-0007', by: 'The app', at }]);
  assert.strictEqual(r.payFromCredit(m, calls[0], 75, at), 0, 'never twice');
  // Not enough credit for the rest: nothing changes. Other part payments stay when one is finished.
  const low = { status: 'active', credit: 59, part: { 'L-0007': 15 }, calls: {}, onHold: { callId: 'L-0007' } };
  assert.strictEqual(r.payFromCredit(low, calls[0], 75), 0);
  assert.deepStrictEqual([low.credit, low.calls, low.part, low.onHold], [59, {}, { 'L-0007': 15 }, { callId: 'L-0007' }]);
  const two = { status: 'active', credit: 60, part: { 'L-0007': 15, 'L-0008': 40 }, calls: {} };
  assert.strictEqual(r.payFromCredit(two, calls[0], 75), 60);
  assert.deepStrictEqual([two.credit, two.part], [0, { 'L-0008': 40 }]);
  // No part payment: the full amount, as before.
  const plain = { status: 'active', credit: 75, calls: {} };
  assert.strictEqual(r.payFromCredit(plain, calls[0], 75), 75);
  assert.deepStrictEqual([plain.credit, plain.part, plain.partBeforeCredit], [0, undefined, undefined]);
  // payOpenFromCredit (after a payment or a credit change is confirmed) uses the same rule, oldest first.
  const p = { bp: 'BP-0903', status: 'active', credit: 100, part: { 'L-0007': 15, 'L-0008': 30 }, calls: {}, regFee: { status: 'paid' } };
  assert.deepStrictEqual(payOpenFromCredit(p, calls, { levy: 75, regFee: 65 }), ['L-0007']);
  assert.deepStrictEqual([p.credit, p.part], [40, { 'L-0008': 30 }], 'R40 is not enough for the R45 left on L-0008');
  p.credit = 45;
  assert.deepStrictEqual(payOpenFromCredit(p, calls, { levy: 75, regFee: 65 }), ['L-0008']);
  assert.deepStrictEqual([p.credit, p.part, p.partBeforeCredit], [0, undefined, { 'L-0007': 15, 'L-0008': 30 }]);
});

test('undo of the money that gave the credit: the credit that finished a part-paid contribution comes back, and the part counts again', () => {
  const m = { bp: 'BP-0904', status: 'active', credit: 65, part: { 'L-0007': 15 }, calls: {} };
  r.payFromCredit(m, calls[0], 75);
  const adv = { no: 'P-0705', status: 'confirmed', amount: 65, items: ['ADV1'], applied: { paid: [], credit: 65, short: {}, parts: { contrib: 0, ahead: 65 } } };
  const u = r.undoPlan(m, adv, calls, 75, [adv]);
  assert.deepStrictEqual([u.credit, u.unpay, u.back, u.backAmount, u.part, u.partBeforeCredit, u.kept], [0, ['L-0007'], ['L-0007'], { 'L-0007': 60 }, { 'L-0007': 15 }, {}, { 'L-0007': 15 }]);
  // Paid from credit before 2.22.4 (the full R75, the part left on her record): R75 comes back, the part stays as it was.
  const old = { bp: 'BP-0905', credit: 0, part: { 'L-0007': 15 }, calls: { 'L-0007': 'credit' } };
  const v = r.undoPlan(old, { ...adv, amount: 75, applied: { ...adv.applied, credit: 75 } }, calls, 75, []);
  assert.deepStrictEqual([v.credit, v.backAmount, v.part], [0, { 'L-0007': 75 }, { 'L-0007': 15 }]);
});

test('advance figures count only the credit really used when it finished a part-paid contribution', () => {
  const members = [
    { bp: 'BP-0906', status: 'active', credit: 5, calls: { 'L-0007': 'credit' }, partBeforeCredit: { 'L-0007': 15 },
      creditLog: [{ amount: 65, reason: 'Paid R65 in advance (P-0706)', at: new Date('2026-12-13T10:00:00Z') }, { amount: -60, reason: 'Used for L-0007', at: new Date('2026-12-14T10:00:00Z') }] },
    { bp: 'BP-0907', status: 'active', credit: 0, calls: { 'L-0007': 'credit' },
      creditLog: [{ amount: 75, reason: 'Paid 1 contribution in advance (P-0707)', at: new Date('2026-12-13T10:00:00Z') }, { amount: -75, reason: 'Used for L-0007', at: new Date('2026-12-14T10:00:00Z') }] },
  ];
  const f = advanceFigures({ members, calls: [{ ...calls[0], openedAt: new Date('2026-12-05') }], payments: [], levy: 75, today: '2026-12-14' });
  assert.deepStrictEqual([f.calls[0].fromCredit, f.calls[0].usedAmount, f.pot.used, f.pot.expected, f.pot.creditAll, f.pot.balanced], [2, 135, 135, 5, 5, true]);
  assert.deepStrictEqual([f.today.fromAdvance, f.today.fromAdvanceAmount], [2, 135]);
});

test('partsFromPayments: part payments counted again from confirmed payments; anything unsure is left as it is', () => {
  const { p1, p2, member } = twoPayments();
  const undone = { ...p2, status: 'undone' };
  const after = { ...member, credit: 0, calls: { 'L-0007': 'paid' } }; // as an undo before 2.22.4 left it: the R55 lost
  const k = r.partsFromPayments(after, [p1, undone], calls, 75);
  assert.deepStrictEqual(k, { part: { 'L-0008': 55 }, changes: [{ id: 'L-0008', was: 0, now: 55, from: 'P-0701' }], unsure: [] });
  // Already right: nothing to change. Paid contributions and the joining fee are never touched.
  assert.deepStrictEqual(r.partsFromPayments({ ...after, part: { 'L-0008': 55, REG: 20 } }, [p1, undone], calls, 75).changes, []);
  assert.deepStrictEqual(r.partsFromPayments({ ...after, calls: { 'L-0007': 'paid', 'L-0008': 'credit' }, part: { 'L-0008': 15 } }, [p1], calls, 75).changes, []);
  // The latest confirmed payment that left it short is what counts (R30, then R15 more: R45).
  const q1 = { no: 'P-0710', status: 'confirmed', decidedAt: new Date('2026-12-08'), applied: { short: { 'L-0008': 45 } } };
  const q2 = { no: 'P-0711', status: 'confirmed', decidedAt: new Date('2026-12-09'), applied: { short: { 'L-0008': 30 } } };
  assert.deepStrictEqual(r.partsFromPayments({ calls: {} }, [q2, q1], calls, 75).changes, [{ id: 'L-0008', was: 0, now: 45, from: 'P-0711' }]);
  // A payment that put nothing towards it (short by the full amount) means nothing was paid by then.
  assert.deepStrictEqual(r.partsFromPayments({ calls: {}, part: { 'L-0008': 30 } }, [q1, { ...q2, applied: { short: { 'L-0008': 75 } } }], calls, 75).changes, [{ id: 'L-0008', was: 30, now: 0, from: 'P-0711' }]);
  // Unsure: a part payment no longer confirmed (undone by hand), or a part no confirmed payment shows. Left as it is.
  const u1 = r.partsFromPayments({ calls: {}, part: { 'L-0008': 30 } }, [{ ...q1, status: 'undone' }, q2], calls, 75);
  assert.deepStrictEqual([u1.changes, u1.part, u1.unsure], [[], { 'L-0008': 30 }, [{ id: 'L-0008', why: 'P-0710 put money towards L-0008 and is undone now' }]]);
  const u2 = r.partsFromPayments({ calls: {}, part: { 'L-0007': 25 } }, [], calls, 75);
  assert.deepStrictEqual([u2.changes, u2.part, u2.unsure], [[], { 'L-0007': 25 }, [{ id: 'L-0007', why: 'R25 kept towards L-0007, but no confirmed payment shows it' }]]);
});

test('the admin page words: the undo question says what still counts; Repair tools says what changes', () => {
  assert.strictEqual(keptText({ kept: { 'L-0008': 55 } }), 'R55 paid before still counts towards L-0008.');
  assert.strictEqual(keptText({}), '');
  assert.strictEqual(copyDryText({ ok: true, no: 'P-0702', bp: 'BP-0901', amount: 130, took: 110, credit: 0, owes: ['L-0008'], kept: { 'L-0008': 55 } }),
    'R130 comes out of the money record. BP-0901 will owe L-0008 again. R55 paid before still counts towards L-0008. Credit goes down by R110 (to R0).');
  assert.deepStrictEqual(recountText({ bp: 'BP-0901', changes: [{ id: 'L-0008', was: 0, now: 55, from: 'P-0701' }], unsure: [{ id: 'L-0007', why: 'R25 kept towards L-0007, but no confirmed payment shows it' }] }),
    ['BP-0901: this will change', 'L-0008: R0 → R55 paid towards it (as P-0701 shows)', 'L-0007 left as it is: R25 kept towards L-0007, but no confirmed payment shows it. Check it by hand.']);
  assert.deepStrictEqual(recountText({ bp: 'BP-0901', changes: [], unsure: [] }), ['BP-0901: the part payments are already right. Nothing to change.']);
  assert.strictEqual(recountText({ bp: 'BP-0901', changes: [{ id: 'L-0008', was: 0, now: 55, from: 'P-0701' }], unsure: [] }, true)[0], 'Saved for BP-0901:');
});

/* ---------- the actions, with a small in-memory store ---------- */

const SID = 'demo', A = 'a@test.local', B = 'b@test.local', LIM = 'l@test.local';
const S = `societies/${SID}`;
let docs;
function memDb(d) {
  const snap = (path) => ({ id: path.split('/').pop(), exists: path in d, data: () => (path in d ? structuredClone(d[path]) : undefined), ref: { path } });
  const write = (path, v, merge) => { d[path] = merge && d[path] ? { ...d[path], ...v } : { ...v }; };
  const update = (path, v) => { if (!(path in d)) throw new Error(`No document to update: ${path}`); d[path] = { ...d[path], ...v }; };
  const create = (path, v) => { if (path in d) throw new Error(`Already exists: ${path}`); d[path] = { ...v }; };
  const query = (path, filters = [], n = Infinity) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], n),
    limit: (k) => query(path, filters, k),
    orderBy: () => query(path, filters, n),
    get: async () => ({ docs: Object.keys(d).filter((p) => p.startsWith(path + '/') && p.split('/').length === path.split('/').length + 1)
      .filter((p) => filters.every(([f, op, v]) => (op === 'in' ? v.includes(d[p][f]) : op === '>' ? d[p][f] > v : d[p][f] === v))).slice(0, n).map(snap) }),
  });
  let auto = 0;
  return {
    doc: (path) => ({ path, get: async () => snap(path), set: async (v, o) => write(path, v, o && o.merge), update: async (v) => update(path, v) }),
    collection: (path) => ({ ...query(path), add: async (v) => write(`${path}/a${++auto}`, v), doc: () => { const p = `${path}/a${++auto}`; return { path: p, set: async (v) => write(p, v) }; } }),
    getAll: async (...refs) => refs.map((x) => snap(x.path)),
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: async (x) => snap(x.path), set: (x, v, o) => writes.push(() => write(x.path, v, o && o.merge)), update: (x, v) => writes.push(() => update(x.path, v)), create: (x, v) => writes.push(() => create(x.path, v)) });
      writes.forEach((w) => w());
      return out;
    },
  };
}
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
/** 2.31.0: undoing a confirmed payment is asked by one admin and approved by a different full admin; the undo is made then. */
async function undoApproved(asker, approver, data) {
  const asked = await adminUndoPayment(as(asker, data));
  assert.ok(asked.waiting && asked.no, 'asked, not done yet');
  return (await adminFixDecide(as(approver, { no: asked.no, decision: 'confirmed' }))).result;
}
const member = (bp) => docs[`${S}/members/${bp}`];
const logs = () => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/log/`)).map(([, x]) => x);

/** Made-up society: BP-0901 as in twoPayments (P-0702, the copy, still confirmed), with the ledger entries of both payments. */
function world() {
  const { p1, p2, member: m } = twoPayments();
  const d = {
    [S]: { name: 'Demo', levy: 75, popiaVersion: '2' },
    [`${S}/admins/${A}`]: { email: A, name: 'Admin A', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${LIM}`]: { email: LIM, name: 'Limited L', role: 'limited', popia: { version: '2' } },
    [`${S}/calls/L-0007`]: calls[0], [`${S}/calls/L-0008`]: calls[1],
    [`${S}/stats/roster`]: { list: [] },
    [`${S}/members/BP-0901`]: { ...m, name: 'Made', surname: 'Up' },
    [`${S}/payments/P-0701`]: p1, [`${S}/payments/P-0702`]: p2,
  };
  for (const p of [p1, p2]) d[`${S}/ledger/pay-${p.no}`] = { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, parts: p.applied.parts, ref: p.no };
  return d;
}

test.beforeEach(() => {
  env.secret = async () => 'unit-test-pepper';
  env.files = { upload: async () => { throw new Error('no files in these tests'); } };
  docs = world();
  env.db = memDb(docs);
});

test('adminUndoPayment: undoing the copy keeps the first payment\'s R55 towards L-0008; the dry run and the log say so', async () => {
  const dry = await adminUndoPayment(as(A, { no: 'P-0702', dryRun: true }));
  assert.deepStrictEqual([dry.owes, dry.kept, dry.took, dry.credit], [['L-0008'], { 'L-0008': 55 }, 110, 0]);
  await undoApproved(A, B, { no: 'P-0702', reason: 'Copy of P-0701: same slip', pair: 'P-0701' });
  const m = member('BP-0901');
  assert.deepStrictEqual([m.calls, m.part, m.credit], [{ 'L-0007': 'paid' }, { 'L-0008': 55 }, 0]);
  assert.match(logs().find((l) => l.action === 'Payment undone').details, /owed again: L-0008 · R55 paid before still counts towards L-0008$/);
});

test('adminRecountParts: an undo that lost a part payment is put right by one full admin, after a check; never by others', async () => {
  // As the undo before 2.22.4 left it: the copy undone, L-0008 owed in full.
  docs[`${S}/payments/P-0702`] = { ...docs[`${S}/payments/P-0702`], status: 'undone' };
  docs[`${S}/members/BP-0901`] = { ...member('BP-0901'), credit: 0, calls: { 'L-0007': 'paid' }, onHold: { callId: 'L-0008' } };
  const before = structuredClone(member('BP-0901'));
  const dry = await adminRecountParts(as(A, { bp: '901', dryRun: true }));
  assert.deepStrictEqual([dry.bp, dry.changes, dry.unsure, dry.seen], ['BP-0901', [{ id: 'L-0008', was: 0, now: 55, from: 'P-0701' }], [], 'L-0008:0>55']);
  assert.deepStrictEqual(member('BP-0901'), before, 'the check saves nothing');
  await assert.rejects(adminRecountParts(as(A, { bp: 'BP-0901', seen: '' })), /Something changed since you checked/);
  await assert.rejects(adminRecountParts(as(LIM, { bp: 'BP-0901', dryRun: true })), { code: 'permission-denied' });
  assert.ok(!robot.robotMay('adminRecountParts'), 'not on Claude\'s list');
  assert.deepStrictEqual(member('BP-0901'), before);
  const saved = await adminRecountParts(as(A, { bp: 'BP-0901', seen: dry.seen }));
  assert.deepStrictEqual(saved.changes, dry.changes);
  // Only the part payment changes: contributions, credit and the hold stay (she still owes R20, so the hold stays).
  assert.deepStrictEqual(member('BP-0901'), { ...before, part: { 'L-0008': 55 } });
  assert.strictEqual(logs().find((l) => l.action === 'Part payments counted again').details, 'BP-0901: L-0008 R0 → R55 (from P-0701)');
  // Again: nothing to change, nothing logged.
  const again = await adminRecountParts(as(A, { bp: 'BP-0901', dryRun: true }));
  assert.deepStrictEqual(again.changes, []);
  await adminRecountParts(as(A, { bp: 'BP-0901', seen: '' }));
  assert.strictEqual(logs().filter((l) => l.action === 'Part payments counted again').length, 1);
  await assert.rejects(adminRecountParts(as(A, { bp: '', dryRun: true })), /Type the member number/);
});

test('adminDecidePayment keeps what was paid before (applied.partBefore), so a later undo needs nothing else', async () => {
  docs[`${S}/members/BP-0901`] = { ...member('BP-0901'), credit: 0, calls: { 'L-0007': 'paid' }, part: { 'L-0008': 55 } };
  delete docs[`${S}/payments/P-0702`]; delete docs[`${S}/ledger/pay-P-0702`];
  docs[`${S}/payments/P-0709`] = { no: 'P-0709', bp: 'BP-0901', status: 'to-check', amount: 20, items: ['L-0008'], recordedBy: B, paidOn: '2026-12-14' };
  await adminDecidePayment(as(A, { no: 'P-0709', decision: 'confirmed' }));
  const p = docs[`${S}/payments/P-0709`];
  assert.deepStrictEqual([p.status, p.applied.paid, p.applied.partBefore], ['confirmed', ['L-0008'], { 'L-0008': 55 }]);
  assert.deepStrictEqual([member('BP-0901').calls, member('BP-0901').part], [{ 'L-0007': 'paid', 'L-0008': 'paid' }, undefined]);
  docs[`${S}/payments/P-0709`] = { ...p, decidedAt: new Date('2026-12-14T09:00:00Z') }; // the store's time (this little store keeps a placeholder)
  await undoApproved(B, A, { no: 'P-0709', reason: 'Recorded on the wrong member' });
  assert.deepStrictEqual([member('BP-0901').calls, member('BP-0901').part], [{ 'L-0007': 'paid' }, { 'L-0008': 55 }]);
});
