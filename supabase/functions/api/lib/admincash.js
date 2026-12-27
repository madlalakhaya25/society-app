// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.72.0, cash batches (the rules are in cashbatch.js). Full admins only; Claude (the robot) can never make, change or tie one.
//   adminCashBatches  the batches (newest first), the cash payments that can go in one, and what the statement shows for each open one
//                     (tied by the app, waiting for a check, a line that looks like it, or something to check). Read only.
//   adminCashBatch    op make    tick the cash payments being paid in: the app gives the next code (CB-1001) and the total
//                     op edit    change the payments or the day, until the batch is tied (with a reason)
//                     op delete  with a reason; the batch is kept, marked deleted, and its payments can go in another batch
//                     op ask     a line with exactly the total but no code: one full admin asks, a different full admin approves
//                                (fix kind tieBatch, fixes.js); never a batch with the asker's own membership's payment in it
// The app ties a line that shows the code and exactly the total by itself (adminbankgap.js autoTie: when a statement is saved, every
// night and with Tie now). Every change is in the activity log, with numbers only. A tie is a note: no money moves.
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { askFix, registerFix, fixReason } from './fixes.js';
import { cleanPick, batchable, CODE, FIRST, codeOf } from './cashbatch.js';
import { tieFacts, batchNow, makeBatchTie } from './adminbankgap.js';
import { rands, inGroup } from './banklines.js';
import * as rules from './rules.js';

const S = (sid) => `societies/${sid}`;
const all = (sid, c, key, q = (x) => x) => ledger.allData(q(db().collection(`${S(sid)}/${c}`)), key, c);
export const KIND = 'tieBatch';
const DAY_RE = /^20\d\d-\d\d-\d\d$/;
const KEY_RE = /^L[0-9a-f]{16}$/;
/**
 * Which live batch each payment is in ({ [P-…]: CB-… }), read and written in the same transaction as the batch, so two admins can
 * never put one payment in two batches at the same time.
 */
const payIndex = (sid) => db().doc(`${S(sid)}/private/cashBatchPays`);
/** The index with these payments taken by code (and the batch's old ones let go). Fails when one is in another live batch. */
function takePays(index, code, nos, old = []) {
  const map = { ...((index && index.pays) || {}) };
  for (const n of old) if (map[n] === code) delete map[n];
  for (const n of nos) { if (map[n] && map[n] !== code) fail(`${n} is already in ${map[n]}.`); map[n] = code; }
  return { pays: map };
}

/** 2.101.0: none of these payments was put in a joining fees group meanwhile (read in the same save as the batch). */
async function notGrouped(tx, sid, nos) {
  const g = (await tx.getAll(...nos.map((n) => db().doc(`${S(sid)}/payments/${n}`)))).map((s) => s.data()).find((p) => p && p.joinGroup);
  if (g) fail(inGroup(g, 'put it in a batch'));
}

/** What a batch looks like on the screen (numbers only, never a member's name). */
const row = (b) => ({ no: b.no, payNos: b.payNos || [], total: Math.round(Number(b.total || 0) * 100), day: b.day || '', status: b.status, by: b.by || '', at: b.at || null,
  ...(b.tie ? { tie: { key: b.tie.key, how: b.tie.how } } : {}), ...(b.deleted ? { deleted: { why: b.deleted.why, by: b.deleted.by } } : {}), edits: (b.edits || []).length });

/** The facts for the batches: every batch, the cash payments, which payment is in which live batch, and the statement's answer. */
async function batchFacts(sid) {
  const f = await tieFacts(sid);
  const cash = (await all(sid, 'payments', 'no', (q) => ledger.only(q.where('status', 'in', ['confirmed', 'to-check']), ['no', 'bp', 'amount', 'paidOn', 'method', 'source', 'status', 'joinGroup'])))
    .filter(batchable);
  const taken = new Map();
  for (const b of f.batches || []) if (b && b.status !== 'deleted') for (const n of b.payNos || []) taken.set(n, b.no);
  return { f, cash, pays: new Map(cash.map((p) => [p.no, p])), taken };
}

export const adminCashBatches = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const { f, cash, taken } = await batchFacts(sid);
  const m = batchNow(f);
  const said = (no) => ({
    likely: m.likely.filter((t) => t.no === no).map(({ key, bank, days, why }) => ({ key, bank, days, why, d: (f.lines.find((l) => l.key === key) || {}).d || '' })),
    waiting: m.waiting.filter((t) => t.no === no).map(({ key, nos }) => ({ key, nos })),
    issues: m.issues.filter((t) => t.no === no).map(({ why }) => why),
    certain: m.certain.some((t) => t.no === no),
  });
  const batches = (f.batches || []).slice().sort((a, b) => (a.no < b.no ? 1 : -1)).slice(0, 100).map((b) => ({ ...row(b), ...(b.status === 'open' ? said(b.no) : {}) }));
  return {
    batches,
    cash: cash.filter((p) => !f.lineNos.has(p.no) && !p.joinGroup).map((p) => ({ no: p.no, bp: p.bp, amount: Math.round(Number(p.amount || 0) * 100), paidOn: p.paidOn || '', status: p.status, batch: taken.get(p.no) || '' }))
      .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : a.no < b.no ? -1 : 1)),
  };
});

/** A day for the batch: the day the cash is paid in at the bank (today by default), never in the future. */
function dayOf(v) {
  const d = String(v || '').trim() || new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
  if (!DAY_RE.test(d) || !rules.validPastDate(d, 2020)) fail('Choose the day the cash is paid in at the bank (today or before).');
  return d;
}

export const adminCashBatch = onCall(async (req) => {
  const { sid, op, no, payNos, day, reason, key } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (op === 'make') {
    const { f, pays, taken } = await batchFacts(sid);
    const p = cleanPick(payNos, { pays, taken, lineNos: f.lineNos });
    if (p.error) fail(p.error);
    const b = await makeBatch(sid, admin, p, dayOf(day));
    return { ok: true, batch: row(b) };
  }
  const n = String(no || '');
  if (!CODE.test(n)) fail('Unknown cash batch.');
  const ref = db().doc(`${S(sid)}/cashBatches/${n}`);
  if (op === 'edit') {
    const why = fixReason(reason);
    const { f, pays, taken } = await batchFacts(sid);
    const p = cleanPick(payNos, { pays, taken, lineNos: f.lineNos, mine: n });
    if (p.error) fail(p.error);
    const d = dayOf(day);
    const was = await db().runTransaction(async (tx) => {
      const [c, ix] = await tx.getAll(ref, payIndex(sid));
      await notGrouped(tx, sid, p.nos);
      const cur = c.data();
      if (!cur) fail('Unknown cash batch.');
      if (cur.status !== 'open') fail(cur.status === 'tied' ? `${n} is tied to its bank line: put the line back first (Bank vs app).` : `${n} was deleted.`);
      tx.set(payIndex(sid), takePays(ix.data(), n, p.nos, cur.payNos || []));
      tx.update(ref, { payNos: p.nos, total: p.total / 100, day: d, edits: [...(cur.edits || []), { by: admin.name, byEmail: admin.email, at: new Date(), why, was: { payNos: cur.payNos, total: cur.total, day: cur.day } }].slice(-20) });
      log(sid, admin, 'Cash batch changed', `${n}: ${(cur.payNos || []).length} payments ${rands(Math.round(Number(cur.total) * 100))} to ${p.nos.length} payments ${rands(p.total)}, day ${d}. Why: ${why}`, tx);
      return cur;
    });
    return { ok: true, batch: row({ ...was, payNos: p.nos, total: p.total / 100, day: d, edits: [...(was.edits || []), {}] }) };
  }
  if (op === 'delete') {
    const why = fixReason(reason);
    await db().runTransaction(async (tx) => {
      const [c, ix] = await tx.getAll(ref, payIndex(sid));
      const cur = c.data();
      if (!cur) fail('Unknown cash batch.');
      if (cur.status !== 'open') fail(cur.status === 'tied' ? `${n} is tied to its bank line: put the line back first (Bank vs app).` : `${n} was deleted already.`);
      tx.set(payIndex(sid), takePays(ix.data(), n, [], cur.payNos || []));
      tx.update(ref, { status: 'deleted', deleted: { why, by: admin.name, byEmail: admin.email, at: new Date() } });
      log(sid, admin, 'Cash batch deleted', `${n}: ${(cur.payNos || []).length} payments ${rands(Math.round(Number(cur.total) * 100))}. Why: ${why}. Its payments can go in another batch`, tx);
    });
    return { ok: true };
  }
  if (op === 'ask') {
    if (!KEY_RE.test(String(key || ''))) fail('Unknown bank line.');
    const { f } = await batchFacts(sid);
    const t = batchNow(f).likely.find((x) => x.no === n && x.key === key);
    if (!t) fail(`This bank line is no longer a likely match for ${n} (it was tied, or the batch changed). Open Bank vs app again.`);
    const bps = [...new Set(f.payments.filter((p) => t.payNos.includes(p.no)).map((p) => p.bp).filter(Boolean))];
    for (const b of bps) notOwnBp(admin, b, 'a bank line for this batch', 'tie');
    return askFix(sid, admin, { kind: KIND, data: { no: n, key, payNos: t.payNos }, key: n, bps, reason: reason || `Cash batch ${n}: the bank line is exactly its total`,
      summary: `Tie a cash deposit of ${rands(t.bank)} (no code in the reference) to cash batch ${n}: ${t.payNos.length} payments. A tie is a note; no money moves` });
  }
  fail('Choose make, edit, delete or ask.');
});

/**
 * Save a new batch under the next code (private/counters nextCashBatch, from FIRST: CB-1001, CB-1002, …; a code is never reused, and
 * never starts with a 0, so it is never read as a BP number).
 */
async function makeBatch(sid, admin, p, d) {
  const cref = db().doc(`${S(sid)}/private/counters`);
  return db().runTransaction(async (tx) => {
    const [cs, ix] = await tx.getAll(cref, payIndex(sid));
    await notGrouped(tx, sid, p.nos);
    const n = Math.max(Number((cs.data() || {}).nextCashBatch) || 0, FIRST) + 1;
    const code = codeOf(n), ref = db().doc(`${S(sid)}/cashBatches/${code}`);
    if (!CODE.test(code) || (await tx.get(ref)).exists) fail('The batch code could not be made. Please try again.');
    const index = takePays(ix.data(), code, p.nos);
    const b = { no: code, payNos: p.nos, total: p.total / 100, day: d, status: 'open', by: admin.name, byEmail: admin.email, at: new Date(), edits: [] };
    tx.set(cref, { nextCashBatch: n }, { merge: true });
    tx.set(payIndex(sid), index);
    tx.create(ref, b);
    log(sid, admin, 'Cash batch made', `${code}: ${p.nos.length} cash payments, ${rands(p.total)}, to be paid in on ${d}`, tx);
    return b;
  });
}

/** Approved by a different full admin (fixes.js): checked again, then the line is tied to all the batch's payments, once. */
registerFix(KIND, {
  label: 'Tie a cash deposit to a cash batch',
  run: async (sid, admin, society, data) => {
    const n = String((data && data.no) || ''), key = String((data && data.key) || '');
    if (!CODE.test(n) || !KEY_RE.test(key)) fail('Unknown cash batch or bank line.');
    const f = await tieFacts(sid);
    const t = batchNow(f).likely.find((x) => x.no === n && x.key === key);
    if (!t) fail(`The bank line is no longer a likely match for ${n} (it was tied, or the batch changed). Turn this down.`);
    const line = f.lines.find((l) => l.key === key);
    // Made once (fixOnce, in the tie's own transaction, which checks everything again: makeBatchTie).
    const ok = await makeBatchTie(sid, line, t, { how: 'admins', by: admin.name, byEmail: admin.email, approvedBy: admin.approvedBy || '', once: admin,
      note: `Cash batch ${n}: tied by ${admin.askedBy || admin.name}, approved by ${admin.approvedBy || admin.name}` });
    if (!ok) fail('The bank line or the batch changed meanwhile: nothing was tied. Turn this down and ask again.');
    await log(sid, admin, 'Cash batch tied', `${n}: bank line ${key.slice(0, 7)} (${rands(t.bank)}) to ${t.payNos.length} payments`);
    return { tied: 1, payments: t.payNos.length };
  },
});
