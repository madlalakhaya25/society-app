// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.40.0, bulk bank-line repair in More > Repair tools > Advanced (the owner, 20 December 2026; the rules are in bankrepair.js).
//   adminBankRepairSuggest  Claude (the robot), or a full admin: save rows (bankRepairs/{id}, status open). Suggestions only: a row
//                           already there (in any status) is never overwritten, and the robot can never drop, apply or approve one.
//   adminBankRepair         super admins: check every open row again now (dryRun: OK, by hand, gone) or ask for the OK rows with one
//                           reason: one F-… fix of kind bankRepair, for a different full admin (fixes.js, TWO_ADMIN_FIXES).
//   adminBankRepairDrop     a full admin (a person, never the robot): drop an open row, with why. 2.88.8: also from Approvals (Dismiss
//                           on a repair row, one reason for several: each row is still dropped here, in its own save with its own log
//                           line); the reason never holds 9 or more digits in a row (approvals.js dropWhyOf, the same for both ways).
// Once a different full admin approves it in To do > Needs your approval, the plan is worked out again; when its OK
// rows are not exactly what was asked, nothing changes. Then each row is made in its own transaction: a move changes that one
// statementLines doc (payNos, bp, and its moved history, as adminMoveBankLine does); an undo is the normal undo (admindoubles.js
// undoPayment), so credit, contributions, holds and the ledger are handled as for Undo on one payment. One log line per row, one
// summary line, and each row is marked done. Nothing about the money changes for a move.
import { ownBps } from './alone.js'; // 2.89.1: also a BP number they took off themselves
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, registerFix, waitingFix, FIX_DAYS } from './fixes.js';
import { undoDry, undoPayment } from './admindoubles.js';
import * as credits from './credits.js';
import * as br from './bankrepair.js';
import { sameMoneyAs } from './undoneline.js';
import { dropWhyOf } from './approvals.js';

const KEY = 'all';
const S = (sid) => `societies/${sid}`;
const PAY_NO = /^P-\d{4,6}$/;
const rowRef = (sid, id) => db().doc(`${S(sid)}/bankRepairs/${id}`);
const payRef = (sid, no) => db().doc(`${S(sid)}/payments/${no}`);
/** A short history of moves kept on the line itself (the log has them all), as adminsuper.js keeps it. */
const keep = (list, entry) => (Array.isArray(list) ? list : []).concat([entry]).slice(-20);

/**
 * Claude (the robot) or a full admin: suggest rows. rows: up to 50 of { kind: 'move', payNo, lineKey, fromPayNo, toPayNo, shared?,
 * evidence } or { kind: 'undo', payNo, sameAs: 'P-…' | 'hand credit YYYY-MM-DD R75', evidence }. Each is checked lightly now (the
 * payments and the line exist) and fully when a super admin checks them. Returns { saved: [id], skipped: [{ id, status }] (already
 * there), refused: [{ i, id?, why }] }. Nothing else changes.
 */
export const adminBankRepairSuggest = onCall(async (req) => {
  const { sid, rows } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const list = Array.isArray(rows) ? rows : [];
  if (!list.length || list.length > br.MAX_SUGGEST) fail(`Send 1 to ${br.MAX_SUGGEST} rows.`);
  const saved = [], skipped = [], refused = [];
  for (const [i, x] of list.entries()) {
    const c = br.cleanRow(x);
    if (c.error) { refused.push({ i, why: c.error }); continue; }
    const r = c.row, why = await suggestBlock(sid, r);
    if (why) { refused.push({ i, id: r.id, why }); continue; }
    const ref = rowRef(sid, r.id);
    const was = await db().runTransaction(async (tx) => {
      const cur = await tx.get(ref);
      if (cur.exists) return cur.data().status || 'open';
      tx.create(ref, { ...r, status: 'open', by: admin.name, byEmail: admin.email, ...(admin.robot ? { robot: true } : {}), at: new Date() });
      return '';
    });
    if (was) skipped.push({ id: r.id, status: was }); else saved.push(r.id);
  }
  if (saved.length) {
    await log(sid, admin, 'Bank line repairs suggested', `${saved.length} ${saved.length === 1 ? 'row' : 'rows'} (${saved.slice(0, 12).join(', ')}${saved.length > 12 ? ` and ${saved.length - 12} more` : ''})`
      + '. Suggestions only: a super admin checks them in Repair tools and a different full admin approves');
  }
  return { ok: true, saved, skipped, refused };
});

/** Why a row cannot be saved now ('' when it can): the payments and the line must be there as the row says. */
async function suggestBlock(sid, r) {
  const p = (await payRef(sid, r.payNo).get()).data();
  if (!p) return `${r.payNo} was not found.`;
  if (p.status !== 'confirmed') return `${r.payNo} is ${p.status || 'not confirmed'}: only a confirmed payment is in the bank check.`;
  if (r.kind === 'move') {
    const line = (await db().doc(`${S(sid)}/statementLines/${r.lineKey}`).get()).data();
    if (!line) {
      // 2.99.2: recorded from the statement (a deposit): said so, with where it is done (undoneline.js: an undone copy's line).
      const d = (await db().collection(`${S(sid)}/deposits`).where('lineKey', '==', r.lineKey).limit(5).get()).docs.map((x) => x.data()).find((x) => x.status === 'assigned' && x.payNo === r.fromPayNo);
      if (d) return `${br.onlyDeposit(r, sameMoneyAs((await payRef(sid, r.fromPayNo).get()).data(), d))}.`;
      return `bank line ${br.shortKey(r.lineKey)} is not saved in the money check (save it with settle first).`;
    }
    if (!(line.payNos || []).includes(r.fromPayNo)) return `bank line ${br.shortKey(r.lineKey)} is not tied to ${r.fromPayNo}.`;
    return '';
  }
  if (PAY_NO.test(r.sameAs) && !(await payRef(sid, r.sameAs).get()).exists) return `${r.sameAs} was not found.`;
  return '';
}

/**
 * A full admin (a person, never the robot): drop an open row, with why. It stays in the records (status dropped) and can never be
 * suggested again.
 */
export const adminBankRepairDrop = onCall(async (req) => {
  const { sid, id, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^(move-L[0-9a-f]{16}-P-\d{4,6}|undo-P-\d{4,6})$/.test(String(id || ''))) fail('Row not found.');
  const w = dropWhyOf(reason);
  if (w.error) fail(w.error);
  const why = w.why;
  const ref = rowRef(sid, id);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (!cur) fail('Row not found.');
    // 2.88.8: said as "was already" so the inbox shows a row dropped meanwhile as harmless (approvals.js HARMLESS).
    if (cur.status !== 'open') fail(`${id} was already ${cur.status === 'dropped' ? 'dropped' : 'done'}.`);
    tx.update(ref, { status: 'dropped', droppedBy: admin.name, droppedByEmail: admin.email, droppedAt: new Date(), dropReason: why });
    log(sid, admin, 'Bank line repair dropped', `${id} (${br.rowWords(cur)}): ${why}`, tx);
  });
  return { ok: true, id };
});

/**
 * Every open row (suggested at or before `before`, when given), checked again with the records as they are now (bankrepair.js
 * planRows): a move with moveCheck; an undo with undoFirst, then the normal undo's dry run (undoDry, one after the other for the
 * same member, as the real undos will leave her), then undoCheck. A payment with an undo or a bank line move already waiting for a
 * second admin is left for a person. Reads every row it needs or fails. read (2.122.1): ledger.wholeKept for Fix the money's lines only.
 */
async function readPlan(sid, society, own, { before = 0, read = ledger.wholeNow } = {}) {
  const col = (c) => db().collection(`${S(sid)}/${c}`);
  const [rows, payments, lines, deposits, calls, waiting] = await Promise.all([
    ledger.allData(col('bankRepairs').where('status', '==', 'open'), 'id', 'bank line repairs'),
    ledger.rowsOf(read(sid, 'payments', 'no')),
    ledger.rowsOf(read(sid, 'statementLines', 'key', 'statement lines')),
    ledger.rowsOf(read(sid, 'deposits', 'id')),
    read(sid, 'calls', 'id', 'contributions').then((ds) => ds.map((d) => ({ ...d.data(), id: d.id }))),
    col('fixes').where('status', 'in', ['to-check', 'running']).limit(500).get().then((s) => s.docs.map((d) => d.data())),
  ]);
  const open = rows.filter((r) => r && r.id && (!before || (rules.whenMs(r.at) || 0) <= before));
  const pays = new Map(payments.map((p) => [p.no, p]));
  const busy = busyNos(waiting);
  const chain = {}, histories = new Map();
  const historyOf = async (bp) => {
    if (!histories.has(bp)) {
      const m = (await db().doc(`${S(sid)}/members/${bp}`).get()).data() || {};
      const docs = await ledger.allData(credits.creditsCol(sid).where('bp', '==', bp), 'id', 'credit lines');
      histories.set(bp, credits.mergeHistory(m.creditLog, docs));
    }
    return histories.get(bp);
  };
  const check = async (r) => {
    const held = touchesBusy(r, busy);
    if (held) return { state: 'hand', why: held };
    if (r.kind === 'move') return br.moveCheck(r, { lines, deposits, pays });
    const p = pays.get(r.payNo), history = p && br.handOf(r.sameAs) ? await historyOf(p.bp) : [];
    const first = br.undoFirst(r, { pays, history });
    if (first) return first;
    const dry = await undoDry(sid, society, r.payNo, { chain, calls }).catch((e) => ({ error: String((e && e.message) || e) }));
    return br.undoCheck(r, { pays, history, dry });
  };
  const bpsOf = (r) => br.touches(r).map((n) => (pays.get(n) || {}).bp).filter(Boolean);
  const plan = await br.planRows(open, check, { own, bpsOf });
  return { plan, lines, deposits, pays, calls, bpsOf };
}

/** Payment numbers with an undo or a bank line move already waiting for a second admin: { no: 'F-…' }. */
function busyNos(fixes) {
  const out = {};
  for (const f of fixes || []) {
    const d = f.data || {};
    if (['undoPayment', 'reversePayment'].includes(f.kind) && d.no) out[d.no] = f.no;
    if (f.kind === 'undoCopies') for (const n of d.nos || []) out[n] = f.no;
    if (f.kind === 'moveLine') for (const n of [d.from, d.to]) if (n) out[n] = f.no;
  }
  return out;
}
const touchesBusy = (r, busy) => {
  const n = br.touches(r).find((x) => busy[x]);
  return n ? `${n} already has a fix waiting for a second admin (${busy[n]}): approve or turn that one down first` : '';
};

/** What the admin sees for one row: numbers, dates, amounts and statuses only (never a bank line's words, never a name). */
const shown = (r) => ({ id: r.id, kind: r.kind, payNo: r.payNo, words: br.rowWords(r), evidence: r.evidence || '', by: r.by || '', at: r.at || null,
  ...(r.kind === 'move' ? { lineKey: r.lineKey, fromPayNo: r.fromPayNo, toPayNo: r.toPayNo, ...(r.shared ? { shared: true } : {}) } : { sameAs: r.sameAs }),
  ...(r.bp ? { bp: r.bp } : {}), ...(r.line ? { line: r.line } : {}), ...(r.notSeen ? { notSeen: true } : {}),
  ...(r.kind === 'undo' && r.state === 'ok' ? { took: r.took, owes: r.owes, holdsBack: r.holdsBack } : {}), ...(r.why ? { why: r.why } : {}) });

/** The OK rows one approval makes: at most 100 rows and 100 members (fixes.js keeps 100 BP numbers on a fix); the rest later. */
function fit(okRows, bpsOf) {
  const take = [], bps = new Set();
  for (const r of okRows) {
    const next = new Set([...bps, ...bpsOf(r)]);
    if (take.length >= br.MAX_ROWS || next.size > br.MAX_ROWS) break;
    take.push(r); next.forEach((b) => bps.add(b));
  }
  return { take, bps: [...bps] };
}

/** Rows dropped in the last 7 days, shown as gone (with who and why). */
async function recentlyDropped(sid) {
  const since = Date.now() - FIX_DAYS * 864e5;
  const rows = await ledger.allData(db().collection(`${S(sid)}/bankRepairs`).where('status', '==', 'dropped'), 'id', 'bank line repairs');
  return rows.filter((r) => (rules.whenMs(r.droppedAt) || 0) >= since)
    .map((r) => ({ ...r, why: `dropped by ${r.droppedBy || 'an admin'}: ${r.dropReason || ''}` }));
}

/** The check (a dry run): for adminBankRepair and Fix the money's overview (2.41.0). Nothing is saved. */
export async function bankRepairDry(sid, admin, society, read) {
  const before = Date.now();
  const { plan, bpsOf } = await readPlan(sid, society, ownBps(admin), { read });
  const { take, bps } = fit(plan.ok, bpsOf);
  const later = plan.ok.slice(take.length);
  const asked = { ok: take, hand: plan.hand, gone: plan.gone };
  const dry = { okRows: take.map(shown), hand: plan.hand.map(shown), gone: [...plan.gone, ...(await recentlyDropped(sid))].map(shown), later: later.length,
    summary: br.summaryOf(asked), waiting: await waitingFix(sid, br.KIND, KEY) };
  return { before, take, later, bps, dry };
}

/**
 * Super admins: check (dryRun: true) or ask. The check saves nothing and returns { ok, okRows: [row], hand: [row], gone: [row], later,
 * summary, waiting } (each row: shown(); gone includes rows dropped in the last 7 days). Asking needs a reason and at least one OK
 * row; nothing changes until a different full admin approves it. The super admin's own membership is never in what they ask.
 */
export const adminBankRepair = onCall(async (req) => {
  const { sid, reason, dryRun } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const { before, take, later, bps, dry } = await bankRepairDry(sid, admin, society);
  if (dryRun) return { ok: true, dryRun: true, ...dry };
  const why = reasonOf(reason);
  if (!take.length) fail('Nothing to ask for: no row is OK now. Rows shown as by hand are put right by hand.');
  const r = await askFix(sid, admin, { kind: br.KIND, key: KEY, bps, reason: why, summary: dry.summary,
    data: { items: take.map(br.rowKey), left: later.map(br.rowKey), before, reason: why } });
  return { ...dry, ...r };
});

/**
 * The repair itself, once a different full admin approved it (admin: the asker, "approved by" the approver, fixes.js). items: the
 * OK rows asked (rowKey); left: OK rows there was no room for; before: when it was asked (rows suggested later are not looked at).
 * The plan is worked out again: when its OK rows are not exactly items and left, nothing is changed and approving fails. Then each
 * asked row is made in its own transaction, checked once more; a row that cannot be made any more is skipped (with why) and stays
 * open. Returns { ok, moved: [{ id, from, to, notSeen }], undone: [{ id, no, owes }], skipped: [{ id, why }] }.
 */
export async function makeBankRepairs(sid, admin, society, { items, left, before, reason } = {}) {
  const asked = (Array.isArray(items) ? items : []).map(String).filter((k) => /^(move|undo)-/.test(k));
  if (!asked.length) fail('Nothing was asked. Ask again from Repair tools.');
  const { plan, lines, deposits, pays, calls, bpsOf } = await readPlan(sid, society, ownBps(admin), { before: Number(before) || 0 });
  const now = plan.ok.map(br.rowKey), want = [...asked, ...(Array.isArray(left) ? left.map(String) : [])];
  if (now.slice().sort().join(',') !== want.slice().sort().join(',')) {
    const gone = want.filter((k) => !now.includes(k)), extra = now.filter((k) => !want.includes(k));
    fail(`The records changed since this was asked${gone.length ? `: ${gone.slice(0, 5).map((k) => k.split('|')[0]).join(', ')}${gone.length > 5 ? ` and ${gone.length - 5} more` : ''} ${gone.length === 1 ? 'is' : 'are'} no longer OK` : ''}`
      + `${extra.length ? `${gone.length ? ';' : ':'} ${extra.length} more ${extra.length === 1 ? 'row is' : 'rows are'} OK now` : ''}. Nothing was changed. Choose Not accepted, then check again in Repair tools.`);
  }
  const rows = plan.ok.filter((r) => asked.includes(br.rowKey(r)));
  for (const r of rows) for (const b of bpsOf(r)) notOwnBp(admin, b, 'this repair');
  const why = String(reason || '').slice(0, 160) || 'Bank line repair';
  const at = new Date(), moved = [], undone = [], skipped = [];
  for (const r of rows) {
    try {
      if (r.kind === 'move') moved.push(await makeMove(sid, admin, r, { lines, deposits, pays, at, why }));
      else undone.push(await makeUndo(sid, admin, society, r, { calls, at }));
    } catch (e) { skipped.push({ id: r.id, why: String((e && e.message) || e).slice(0, 200) }); }
  }
  const notSeen = moved.filter((m) => m.notSeen).map((m) => m.from);
  await log(sid, admin, 'Repair: bank lines moved and undone', `${moved.length} bank ${moved.length === 1 ? 'line' : 'lines'} moved (${moved.map((m) => `${m.from} to ${m.to}`).join(', ') || 'none'}); `
    + `${undone.length} ${undone.length === 1 ? 'payment' : 'payments'} undone (${undone.map((u) => u.no).join(', ') || 'none'})${skipped.length ? `; ${skipped.length} skipped (${skipped.map((s) => s.id).join(', ')})` : ''}`
    + `${notSeen.length ? `; now not seen in the bank: ${notSeen.join(', ')}` : ''}. Why: ${why}`);
  return { ok: true, moved, undone, skipped };
}
registerFix(br.KIND, { label: br.LABEL, run: (sid, admin, society, d) => makeBankRepairs(sid, admin, society, d) });

/** Marks a row done: who asked, who approved, when. */
const doneBy = (admin, at) => ({ status: 'done', doneAt: at, doneBy: String(admin.askedBy || admin.name).slice(0, 80), approvedBy: String(admin.approvedBy || '').slice(0, 80) });

/**
 * One move, in its own transaction: the line, the row and both payments are read again and moveCheck runs on them; then only that
 * statementLines doc changes (payNos, bp, moved) and the row is marked done. Nothing about the money changes.
 */
async function makeMove(sid, admin, r, { lines, deposits, pays, at, why }) {
  const lineRef = db().doc(`${S(sid)}/statementLines/${r.lineKey}`), ref = rowRef(sid, r.id);
  return db().runTransaction(async (tx) => {
    const [l, s, to, from] = await Promise.all([lineRef, ref, payRef(sid, r.toPayNo), payRef(sid, r.fromPayNo)].map((x) => tx.get(x)));
    if (!s.exists || s.data().status !== 'open') fail(`${r.id} is not open any more.`);
    // 2.83.0, the re-review of #326: never a line held for a top-up waiting for a check.
    if (l.exists && l.data().pendingTopUp) fail(`${r.id}: the bank line is held for top-up ${l.data().pendingTopUp}, waiting for a check. Decide it first.`);
    const now = new Map(pays);
    for (const [n, d] of [[r.toPayNo, to], [r.fromPayNo, from]]) { if (d.exists) now.set(n, d.data()); else now.delete(n); }
    const c = br.moveCheck(r, { lines: [...lines.filter((x) => x.key !== r.lineKey), ...(l.exists ? [l.data()] : [])], deposits, pays: now });
    if (c.state !== 'ok') fail(`${r.id}: ${c.why}.`);
    const line = l.data();
    const entry = { from: r.fromPayNo, to: r.toPayNo, ...(r.shared ? { shared: true } : {}), reason: `${why} (${r.id})`.slice(0, 160), by: admin.name, byEmail: admin.email, at, repair: r.id };
    // A shared line paid two members' payments: it keeps the BP number it had; otherwise it belongs to the payment it is moved to.
    tx.update(lineRef, { payNos: c.after, bp: r.shared && c.fromBp && c.fromBp !== c.bp ? (line.bp || c.fromBp) : c.bp, moved: keep(line.moved, entry) });
    tx.update(ref, doneBy(admin, at));
    log(sid, admin, r.shared ? 'Bank statement line shared with another payment' : 'Moved a bank statement line to another payment',
      `${r.id}: ${br.rowWords({ ...r, line: c.line })} (${c.bp})${c.notSeen ? `; ${r.fromPayNo} is now not seen in the bank` : ''}. Evidence: ${r.evidence}`, tx);
    return { id: r.id, from: r.fromPayNo, to: r.toPayNo, ...(r.shared ? { shared: true } : {}), notSeen: c.notSeen };
  });
}

/**
 * One undo: the normal undo (admindoubles.js undoPayment), as the admin who asked, approved by the second admin, with the row's
 * reason and, when it is the same money as another payment, that payment as the pair. In the undo's own transaction the row must
 * still be open (and the other payment still confirmed); the row is marked done in the same transaction, so it is done exactly
 * when the payment is undone. Its log line ("Payment undone", with the row in the reason) is the row's line.
 */
async function makeUndo(sid, admin, society, r, { calls, at }) {
  const ref = rowRef(sid, r.id), pair = PAY_NO.test(r.sameAs) ? r.sameAs : '';
  const check = async (tx) => {
    const [s, o] = await Promise.all([tx.get(ref), pair ? tx.get(payRef(sid, pair)) : Promise.resolve(null)]);
    if (!s.exists || s.data().status !== 'open') fail(`${r.id} is not open any more.`);
    if (o && (!o.exists || o.data().status !== 'confirmed')) fail(`${pair} is not confirmed any more.`);
    tx.update(ref, doneBy(admin, at));
  };
  const u = await undoPayment(sid, admin, society, { no: r.payNo, reason: br.undoReason(r), pair }, { check, calls });
  return { id: r.id, no: r.payNo, owes: u.owes || [] };
}
