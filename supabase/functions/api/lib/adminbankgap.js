// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app (Money > Bank vs app; the rules are in banklines.js, bankgap.js and tiematch.js):
//   adminSaveBankLines  a full admin saves a statement read on the phone: it is refused unless every line was read and the lines add up
//                       from the opening to the closing balance; every line is kept once (bankLines/{key}, admins only), with one
//                       record for the statement (bankStatements/{from_to}); the "does not carry on from the last statement" warning
//                       stays; then the app ties the certain lines (autoTie) and marks the payments waiting for a check it found.
//   adminBankGap        the gap for a statement, in groups (full admins; Claude gets numbers only, never a line's words)
//   adminAutoTie        a full admin asks the app to tie the certain lines now (it also does every night, daily.js)
//   adminTieAsk         likely ties: one full admin asks for many at once; a different full admin approves them in one tap (fix kind
//                       tieLines, fixes.js, made once: fixOnce). Claude only suggests (kept on the line, shown as "Suggested by Claude"
//                       with its reason, 2.59.0); a person ticks it and sends it as the same two-admin fix. Never the asker's own BP.
// 2.59.0 (R3): the matching also knows the members' cellphone numbers, the payer memory (adminpayers.js: learned here from every tie the
// app makes and every tie two admins approve, unlearned on Put back) and what was read from the slips (tiematch.js payRow).
//   adminTiePutBack     a full admin takes a tie off a line ("Put back"); the app never ties that line by itself again. 2.109.0: a payment on
//                      two lines: dryRun with its number lists each line, and the admin puts one back by its key (paylines.js)
//   adminBankKeys       a super admin, once: adds lineKey to deposits recorded from a statement before 2.56.0 (a dry run first)
// A tie is a note that a bank line holds a payment's money (statementLines/{key} with the payment's number, as "Save this check"
// always made): it never moves money. A line is tied once: not when it already has a tie or a note, nor when a deposit recorded from
// it is another payment. Logs keep record numbers and counts only, never the words of a line.
// 2.72.0 (auto-linking): a second certain rule (tiematch.js t1: same member, same amount, in date order); every tie the app makes keeps
// how 'app', its rule, the rule version and its facts (numbers only); cash batches (cashbatch.js: the batch code and exactly its total
// tie a cash deposit to all its payments); a super admin switch "Tie certain lines automatically" (society.autoTie.on, on unless
// switched off: then the app ties nothing by itself and certain ties are only likely, for two admins); Put back also keeps which
// payments the line was put back from; the money check's "Save this check" goes through the same tiers (routeChecked); and "Ties to
// look at" (tielook.js), read only, for super admins.
// 2.99.2: a bank line recorded as a payment that two admins then undid as a copy of payment X (undoneline.js) can be tied to X, and only to
// X: likely (never by the app itself), asked by one full admin and approved by another as every tie. The approval moves the line's
// deposit to X in the same save, and Put back gives it back to the copy.
import * as ledger from './ledger.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { askFix, registerFix, fixOnce } from './fixes.js';
import { continuity } from './checks.js';
import { cleanStatement, depositIds, depositId, depositKeys, depositKeyPlan, rands, cents, STATEMENT_ID, handTied, lineInGroup } from './banklines.js';
import { bankGap, headline } from './bankgap.js';
import { bankLineNos } from './banked.js';
import { overLines } from './linetotals.js';
import { withFullCredit } from './credits.js';
import { tieMatch, payRow, cellsIn, RULE_VERSION, RULES } from './tiematch.js';
import { batchMatch, codesIn } from './cashbatch.js';
import { tiesToLook } from './tielook.js';
import { loadMemory, memoryLearnTies, memoryUnlearnTie } from './adminpayers.js';
import { cleanEvidence } from './bankrepair.js';
import { withHints } from './stmthints.js';
import { withFits } from './rowfit.js';
import { KEEP_MS, shareRead } from './kept.js';
import { keepSides, keptSides, sidesOf } from './banksides.js';
import { same } from './same.js';
import { cashFeeSync } from './admincashfee.js';
import { closeState, markShut } from './closestate.js'; // 2.107.0
import { CLOSED, askedClosed, closedKeys, closedLocks, holdsAny } from './closemonth.js'; // 2.107.0: a closed month
import { copyOf, copyLines, copyLinesOf, mayTake, takeOver, fromOf, handBack } from './undoneline.js';
import { bankTies, smallerThanLine, tieIndex } from './topup.js';
import { creditBy, creditChanges } from './admintopup.js';
import { givenMarks } from './alreadygiven.js';
import { HAND_ID } from './pairwords.js';
import { linesView } from './paylines.js'; // 2.109.0: each bank line of a payment, with its own Put back
import { bankFacts } from './adminbanktools.js';
import { joinable } from './adminhandjoin.js';

const S = (sid) => `societies/${sid}`;
const all = (sid, c, key, q = (x) => x) => ledger.allData(q(db().collection(`${S(sid)}/${c}`)), key, c);
const STATEMENTS = 60;
export const KIND = 'tieLines';
export const LABEL = 'Tie bank lines to payments';
/** The most ties one approval makes; the most lines or payments in one tie. */
export const MAX_TIES = 100;
export const MAX_IN_TIE = 4;
const LINE_KEY = /^L[0-9a-f]{16}$/, PAY = /^P-\d{4,6}$/;
const THE_APP = { name: 'The app', email: '' };
const short = (k) => String(k).slice(0, 7);
/** 2.72.0: does the app tie certain lines by itself? On unless a super admin switched it off (More > Society settings). */
export const autoOn = (society) => !(society && society.autoTie && society.autoTie.on === false);
const societyOf = async (sid) => (await db().doc(S(sid)).get()).data() || {};

/**
 * The payer register, the members' names and cellphone numbers, and the payer memory (for the matching only; never sent to Claude, never
 * in a tie, a reason or a log).
 */
export async function people(sid) {
  const [payers, roster, memory] = await Promise.all([all(sid, 'payers', 'id').catch(() => []), db().doc(`${S(sid)}/stats/roster`).get().then((d) => (d.data() || {}).list || []), loadMemory(sid)]);
  return { payers: payers.filter((p) => p && !p.removed), people: roster.map((e) => ({ bp: e.bp, n: e.n || '', s: e.s || '', c: e.c || '' })), memory };
}

/**
 * 2.68.0: the fields of a payment the ties use: tiematch.payRow (the matching), the status, buddy (the payer memory learns nothing from a
 * buddy's payment), and no and amount (linetotals.overLines, checkTies). The rest (the checks text, plan, history) was read and never used.
 */
export const TIE_FIELDS = ['no', 'bp', 'amount', 'paidOn', 'method', 'bankRef', 'proofRead', 'robotRead', 'status', 'buddy', 'topUpOf', 'joinGroup'];
/** What the ties need: the lines, ties, deposits and payments (TIE_FIELDS only), and which lines and payments are free. */
export async function tieFacts(sid) {
  const [lines, ties, deposits, payments, batches] = await Promise.all([all(sid, 'bankLines', 'key'), all(sid, 'statementLines', 'key'), all(sid, 'deposits', 'id'),
    all(sid, 'payments', 'no', (q) => ledger.only(q.where('status', 'in', ['confirmed', 'to-check']), TIE_FIELDS)), all(sid, 'cashBatches', 'no').catch(() => [])]);
  const ids = await depositIds(lines);
  const depKey = depositKeys(deposits, lines, ids);
  const tied = new Set(ties.map((t) => t.key)), viaDeposit = new Map();
  for (const d of deposits) { const k = depKey.get(d.id); if (k && (d.status === 'assigned' || d.status === 'set aside')) viaDeposit.set(k, d); }
  const lineNos = bankLineNos(deposits, ties);
  return { lines, ties, deposits, payments, ids, depKey, tied, viaDeposit, lineNos, batches };
}
/** 2.72.0: the cash batches not tied yet and not deleted (cashBatches/{CB-…}), as batchMatch takes them. */
export const openBatches = (f) => (f.batches || []).filter((b) => b && b.status === 'open').map((b) => ({ no: b.no, payNos: b.payNos || [], total: cents(b.total), day: b.day }));
/** The free money-in lines (no tie, no note, not recorded, not parked). */
export const freeLines = (f) => f.lines.filter((l) => cents(l.in) > 0 && !f.tied.has(l.key) && !f.viaDeposit.has(l.key) && !l.park && !handTied(l));
/** 2.72.0: which free lines are which cash batches (cashBatch.js). A line put back is never tied by the app again. */
export function batchNow(f) {
  const status = new Map(f.payments.map((p) => [p.no, p.status]));
  return batchMatch({ lines: freeLines(f), batches: openBatches(f), status });
}

/** The free money-in lines and confirmed payments, and tiematch's answer for them. */
export async function matchNow(sid, f) {
  const { payers, people: ppl, memory } = await people(sid);
  // 2.58.0: never a parked line (payer not known yet: an admin decides), nor a payment waiting for a check already tied to its line.
  // 2.72.0: nor a line that shows a cash batch's code: it is that batch's (batchNow), never one member's payment.
  const codes = new Set((f.batches || []).filter((b) => b && b.status !== 'deleted').map((b) => b.no));
  const lines = freeLines(f).filter((l) => !codesIn(l.desc).some((k) => codes.has(k)));
  const inBatch = new Set((f.batches || []).filter((b) => b && b.status === 'open').flatMap((b) => b.payNos || []));
  // 2.83.0: never a top-up (topup.js): its money is in its first payment's bank line.
  const pays = f.payments.filter((p) => p.status === 'confirmed' && !f.lineNos.has(p.no) && !inBatch.has(p.no) && !p.topUpOf && !p.joinGroup).map(payRow); // 2.101.0: nor one in a joining fees group
  const waiting = f.payments.filter((p) => p.status === 'to-check' && !f.lineNos.has(p.no) && !inBatch.has(p.no) && !p.topUpOf).map(payRow);
  return tieMatch({ lines, pays, waiting, payers, people: ppl, memory, allLines: f.lines }); // 2.75.0: allLines, the order of a day's lines (depositmatch.js)
}

/**
 * Why a line cannot be tied to these payments now, or '' (read in the transaction that ties it): it has a tie or a note already, or a
 * deposit recorded from it is another payment (its old id, or its lineKey).
 */
export async function lineBusy(sid, tx, line, payNos) {
  // 2.85.0: the saved line itself too: a line tied to money added by hand (tieHandMoney) is used.
  const refs = [db().doc(`${S(sid)}/statementLines/${line.key}`), db().doc(`${S(sid)}/bankLines/${line.key}`)];
  const old = await depositId(line);
  if (old) refs.push(db().doc(`${S(sid)}/deposits/${old}`));
  const [st, bl, dep] = await tx.getAll(...refs);
  if (st && st.exists) return `bank line ${short(line.key)} is already tied or has a note`;
  if (bl && handTied(bl.data())) return `bank line ${short(line.key)} is tied to money added by hand`;
  const d = dep && dep.exists ? dep.data() : null;
  if (d && d.status === 'assigned' && d.payNo && !payNos.includes(d.payNo)) return `bank line ${short(line.key)} was recorded as ${d.payNo}`;
  return '';
}

/**
 * 2.99.2: the line of an undone copy (c: undoneline.copyOf, read before) read again in the save that ties it to the copy's pair: every
 * record of the line (its tie, the saved line, its deposits: depIds) and every payment they name must still say so. Returns { busy: why
 * not } or { c, was: its old tie or null, deps: [{ id, d }] }, to write once everything is read (tieCopyLine).
 */
async function copyBusy(sid, tx, line, c, depIds) {
  const L = `bank line ${short(line.key)}`, old = await depositId(line), ids = [...new Set([...depIds, ...(old ? [old] : [])])];
  const [st, bl, ...ds] = await tx.getAll(...[`statementLines/${line.key}`, `bankLines/${line.key}`, ...ids.map((id) => `deposits/${id}`)].map((x) => db().doc(`${S(sid)}/${x}`)));
  if (bl.exists && handTied(bl.data())) return { busy: `${L} is tied to money added by hand` };
  if (bl.exists && bl.data().park) return { busy: `${L} is parked: take it off the parked list first` };
  const tie = st.exists ? st.data() : null, deps = ds.map((s, i) => ({ id: ids[i], d: s.exists ? s.data() : null })).filter((x) => x.d);
  const ps = await tx.getAll(...[...new Set([...c.nos, c.to])].map((n) => db().doc(`${S(sid)}/payments/${n}`)));
  const pays = new Map(ps.filter((p) => p.exists).map((p) => [p.data().no, p.data()]));
  const now = copyOf({ tie, deps: deps.map((x) => x.d), payOf: (n) => pays.get(n) || null });
  if (!now || now.to !== c.to) return { busy: `${L} is not only the line of ${c.no}, undone as a copy of ${c.to}, any more` };
  return { c: now, was: tie, deps: deps.filter((x) => x.d.status === 'assigned') };
}
/** Write the tie of an undone copy's line (row) to its pair: its deposits are the pair's now, what it was is kept for Put back. */
function tieCopyLine(sid, tx, row, x, by) {
  const why = `The money of ${x.c.to}: ${x.c.no} was undone as its copy`;
  tx.set(db().doc(`${S(sid)}/statementLines/${row.key}`), { ...row, copyOf: x.c.no, ...(x.was ? { was: x.was } : {}), ...(x.deps.length ? { fromCopy: x.deps.map(({ id, d }) => fromOf(id, d)) } : {}) });
  for (const { id, d } of x.deps) tx.update(db().doc(`${S(sid)}/deposits/${id}`), takeOver(d, x.c, { reason: why, by: by.name, byEmail: by.email, at: row.at }));
}

/**
 * The app ties the certain lines (tiematch.js): one transaction per tie, each checked again there. by: who it is for in the log ("The
 * app" at night). Returns { tied, amount (cents) }. Never for Claude.
 * 2.72.0: nothing while a super admin has switched it off ({ tied: 0, amount: 0, off: true }); each tie keeps its rule, the rule
 * version and its facts (numbers only); and the cash batches whose code and total are on a line (autoBatches).
 */
export async function autoTie(sid, by = THE_APP) {
  if (!autoOn(await societyOf(sid))) return { tied: 0, amount: 0, off: true };
  const f = await tieFacts(sid);
  const m = await matchNow(sid, f);
  const noAuto = new Set([...f.lines.filter((l) => l.noAuto).map((l) => l.key), ...await closedKeys(sid)]), byKey = new Map(f.lines.map((l) => [l.key, l])); // 2.107.0: nor a line of a closed month
  // A query on lineKey cannot run inside a transaction: a deposit that names the line is found first.
  let tied = 0, amount = 0;
  const learn = [], rules = {};
  for (const t of m.certain.slice(0, 500)) {
    const line = byKey.get(t.keys[0]);
    if (!line || noAuto.has(line.key)) continue;
    const ok = await db().runTransaction(async (tx) => {
      if (await lineBusy(sid, tx, line, t.payNos)) return false;
      const p = (await tx.get(db().doc(`${S(sid)}/payments/${t.payNos[0]}`))).data();
      if (!p || p.status !== 'confirmed' || p.joinGroup) return false;
      tx.create(db().doc(`${S(sid)}/statementLines/${line.key}`), { key: line.key, d: line.d, desc: line.desc, amount: Number(line.in), payNos: t.payNos, bp: p.bp || '',
        note: `Tied by the app: ${t.why}`.slice(0, 160), how: 'app', rule: t.rule || 't0', ruleV: t.ruleV || RULE_VERSION, facts: t.facts || {}, by: 'The app', byEmail: '', at: new Date() });
      return p.buddy ? 'buddy' : true;
    }).catch(() => false);
    if (ok) { tied += 1; amount += t.bank; rules[t.rule || 't0'] = (rules[t.rule || 't0'] || 0) + 1; if (ok !== 'buddy') learn.push({ line, bps: t.bps }); } // a buddy helped once: not the member's payer (2.58.1)
  }
  await memoryLearnTies(sid, learn); // 2.59.0: the payer memory learns from every certain tie
  const b = await autoBatches(sid, f, noAuto, byKey);
  tied += b.tied; amount += b.amount; if (b.tied) rules.batch = b.tied;
  const how = Object.entries(rules).map(([r, n]) => `${n} ${r === 'batch' ? 'cash batch code and total' : RULES[r].toLowerCase()}`).join('; ');
  if (tied) await log(sid, by, 'Bank lines tied by the app', `${tied} ${tied === 1 ? 'line' : 'lines'} (${rands(amount)}): the amount, the BP number or a linked payer, and the dates agree, and nothing else fits (${how}; rules version ${RULE_VERSION}). Put back undoes one`);
  return { tied, amount };
}

/**
 * 2.72.0: the cash batches whose code and exact total are on a bank line (cashbatch.js), tied by the app: the line to all the batch's
 * payments, once, each checked again in its transaction (the batch still open with the same payments, all of them confirmed, the line
 * free). Never a line put back. Returns { tied, amount (cents) }.
 */
async function autoBatches(sid, f, noAuto, byKey) {
  let tied = 0, amount = 0;
  for (const t of batchNow(f).certain) {
    const line = byKey.get(t.key);
    if (!line || noAuto.has(line.key)) continue;
    const ok = await makeBatchTie(sid, line, t, { how: 'app', by: 'The app', byEmail: '', note: `Tied by the app: ${t.why}` }).catch(() => false);
    if (ok) { tied += 1; amount += t.bank; }
  }
  return { tied, amount };
}

/**
 * Tie a bank line to every payment of a cash batch, in one transaction: refused (false) when the line is busy, the batch changed or
 * is not open, or a payment is not confirmed. how: 'app' or 'admins'. A note only: no money moves.
 */
export async function makeBatchTie(sid, line, t, { how, by, byEmail, note, approvedBy = '', once = null }) {
  const bref = db().doc(`${S(sid)}/cashBatches/${t.no}`);
  return db().runTransaction(async (tx) => {
    if (await lineBusy(sid, tx, line, t.payNos)) return false;
    const b = (await tx.get(bref)).data();
    if (!b || b.status !== 'open' || (b.payNos || []).slice().sort().join('+') !== t.payNos.slice().sort().join('+')) return false;
    const ps = await tx.getAll(...t.payNos.map((n) => db().doc(`${S(sid)}/payments/${n}`)));
    if (ps.some((p) => !p.exists || p.data().status !== 'confirmed' || p.data().joinGroup)) return false;
    if (Math.round(Number(line.in) * 100) !== ps.reduce((a, p) => a + Math.round(Number(p.data().amount || 0) * 100), 0)) return false;
    if (once) fixOnce(tx, sid, once); // two admins approved it (admincash.js tieBatch): made once
    tx.create(db().doc(`${S(sid)}/statementLines/${line.key}`), { key: line.key, d: line.d, desc: line.desc, amount: Number(line.in), payNos: t.payNos, bp: '', batch: t.no,
      note: String(note).slice(0, 160), how, rule: t.rule === 'code' ? 'batch-code' : 'batch-total', ruleV: RULE_VERSION,
      facts: { days: t.days, bank: t.bank, app: t.app, payments: t.payNos.length, code: t.rule === 'code' }, by, byEmail, ...(approvedBy ? { approvedBy } : {}), at: new Date() });
    tx.update(bref, { status: 'tied', tie: { key: line.key, how, by, at: new Date() } });
    return true;
  });
}

/* ---------------- save a statement ---------------- */

/**
 * The payments waiting for a check that the statement shows arrived get seenOnStatement (To do then says they are in the bank), once.
 * 2.68.0: the payments are read together (one read for up to 300), not one by one: 946 lines took 3.9 s on 24 Dec. Returns how many.
 */
export async function markSeen(sid, waiting, st, admin) {
  const nos = [...new Set(waiting.flatMap((w) => w.nos || []))];
  let marked = 0;
  for (let i = 0; i < nos.length; i += 300) {
    const refs = nos.slice(i, i + 300).map((no) => db().doc(`${S(sid)}/payments/${no}`));
    const snaps = await db().getAll(...refs);
    for (const [j, s] of snaps.entries()) {
      const cur = s.data();
      if (cur && cur.status === 'to-check' && !cur.seenOnStatement) { await refs[j].update({ seenOnStatement: { at: new Date(), from: st.from, to: st.to, by: admin.name } }); marked += 1; }
    }
  }
  return marked;
}

export const adminSaveBankLines = onCall(async (req) => {
  const { sid, statement } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const r = cleanStatement(statement);
  if (r.error) fail(r.error);
  const { st, lines } = r;
  // 2.107.0: a closed statement is not saved again. Its longer sister (the same first day, more days) is another statement and saves as always.
  if ((await closedLocks(sid)).some((l) => l.id === st.id)) fail(CLOSED);
  const refs = lines.map((l) => db().doc(`${S(sid)}/bankLines/${l.key}`));
  let saved = 0;
  for (let i = 0; i < refs.length; i += 100) {
    saved += await db().runTransaction(async (tx) => {
      const snaps = await tx.getAll(...refs.slice(i, i + 100));
      let n = 0;
      snaps.forEach((s, j) => { if (!s.exists) { tx.create(refs[i + j], { ...lines[i + j], st: st.id, by: admin.name, at: new Date() }); n += 1; } });
      return n;
    });
  }
  const t = lines.reduce((a, l) => ({ in: a.in + cents(l.in), out: a.out + cents(l.out), fee: a.fee + cents(l.fee) }), { in: 0, out: 0, fee: 0 });
  // 2.107.0: when it was closed and re-opened before stays with it (adminclosemonth.js).
  const recRef = db().doc(`${S(sid)}/bankStatements/${st.id}`), closes = ((await recRef.get()).data() || {}).closes;
  await recRef.set({ ...(closes ? { closed: null, closes } : {}), ...st, keys: lines.map((l) => l.key), count: lines.length, in: t.in / 100, out: t.out / 100, fees: t.fee / 100, by: admin.name, at: new Date() });
  // The statement's dates and balances, as before (the next statement is checked to carry on from this one).
  const ref = db().doc(`${S(sid)}/stats/statements`);
  const warnings = await db().runTransaction(async (tx) => {
    const list = ((await tx.get(ref)).data() || {}).list || [];
    const others = list.filter((s) => !(s.from === st.from && s.to === st.to));
    const w = continuity(others, st);
    tx.set(ref, { list: others.concat([{ from: st.from, to: st.to, opening: st.opening, closing: st.closing, lines: lines.length, by: admin.name, at: new Date() }]).sort((a, b) => (a.from < b.from ? -1 : 1)).slice(-STATEMENTS) });
    if (w.length) log(sid, admin, 'Statement does not carry on', `${st.from} to ${st.to}: ${w.join('; ')}`, tx);
    return w;
  });
  await log(sid, admin, 'Saved a bank statement', `${st.from} to ${st.to}: ${lines.length} lines (${saved} new), opening ${rands(cents(st.opening))}, closing ${rands(cents(st.closing))}`);
  // The certain ties, and the payments waiting for a check that the statement shows arrived (To do then says they are in the bank).
  const auto = await autoTie(sid, admin).catch(() => ({ tied: 0, amount: 0 }));
  const f = await tieFacts(sid), m = await matchNow(sid, f);
  const marked = await markSeen(sid, m.waiting.slice(0, 600), st, admin);
  await cashFeeSync(sid); // 2.100.0: the fees kept on this statement's cash lines, while a super admin has it switched on
  return { ok: true, id: st.id, lines: lines.length, saved, warnings, tied: auto.tied, marked };
});

/* ---------------- the gap ---------------- */

/** The saved statements that can be compared (newest first), and the ones whose lines were kept (bankStatements). */
export async function statementList(sid, read = ledger.wholeNow) {
  const [stats, recs] = await Promise.all([db().doc(`${S(sid)}/stats/statements`).get().then((d) => (d.data() || {}).list || []), ledger.rowsOf(read(sid, 'bankStatements', 'id'))]);
  return { list: stats.filter((s) => s && s.from && s.to && s.opening != null && s.closing != null).sort((a, b) => (a.to < b.to ? 1 : -1)), recs };
}
/** Every record bankGap reads (the same as the nightly check, nightcheck.js statementGap). 2.105.0: apart, so the effect of a proposal is worked out on them too. */
export async function gapData(sid, auto, read = ledger.wholeNow) {
  const whole = (c, key) => ledger.rowsOf(read(sid, c, key));
  const [lines, ties, deposits, payments, entries, requests, others, outLines, members, credits, ppl] = await Promise.all([
    whole('bankLines', 'key'), whole('statementLines', 'key'), whole('deposits', 'id'), whole('payments', 'no'), whole('ledger', 'id'),
    whole('requests', 'no'), whole('others', 'no'), whole('bankOut', 'key'), whole('members', 'bp'), whole('credits', 'id'), people(sid)]);
  return { lines, ties, deposits, payments, entries, requests, others, outLines, members, credits, ppl, auto, depKey: depositKeys(deposits, lines, await depositIds(lines)) };
}
/** Bank vs app for one statement (s, of statementList; rec: its lines) from these records. */
export function gapOn(d, s, rec) {
  const byKey = new Map(d.lines.map((l) => [l.key, l])), mine = rec ? (rec.keys || []).map((k) => byKey.get(k)).filter(Boolean) : [];
  return bankGap({ statement: { id: `${s.from}_${s.to}`, from: s.from, to: s.to, opening: s.opening, closing: s.closing }, lines: mine, entries: d.entries, payments: d.payments, requests: d.requests, others: d.others, ties: d.ties,
    deposits: d.deposits, depositKey: d.depKey, outLines: d.outLines, members: withFullCredit(d.members, d.credits), payers: d.ppl.payers, people: d.ppl.people,
    noAuto: new Set(d.lines.filter((l) => l.noAuto).map((l) => l.key)), memory: d.ppl.memory, autoOff: !d.auto, handLines: d.lines.filter(handTied) });
}
/** What gapData and statementList read: a change in any of them is read again. */
const READS = ['bankStatements', 'bankLines', 'statementLines', 'deposits', 'payments', 'ledger', 'requests', 'others', 'bankOut', 'members', 'credits', 'payers', 'payerMemory'];
const PATHS = ['stats/statements', 'stats/roster'];
const keptNow = new WeakMap();
/**
 * The records, with the sides of each statement as they are now: { list, recs, data, before: Map(statement id => sides) }. 2.105.0, for
 * the effect of a proposal. Bank vs app reads about ten whole collections, so what was read is used again while the database's stamp of
 * them is the same (doc_stamp, as kept.js). A stamp the store cannot give means a fresh read each time. Never change what it returns.
 * 2.106.0: the page itself and "If you do this" read it too (bankeffect.js), so opening a row does not read everything again.
 * 2.122.1: show, for a call that only shows the sides (Bank and app, the Money tab's row): it shares a read of the records already under way
 * with the same stamp (kept.js shareRead), and after a change it reads only the collections that changed (ledger.wholeKept). Closing a month
 * and accepting a proposal do not say show: they read as before.
 */
export async function bankNow(sid, society, { show = false } = {}) {
  const d = db(), auto = autoOn(society);
  let stamp = null;
  if (typeof d.rpc === 'function') { try { stamp = await d.rpc('doc_stamp', { parents: READS.map((c) => `${S(sid)}/${c}`), paths: PATHS.map((p) => `${S(sid)}/${p}`) }); } catch { stamp = null; } }
  const k = keptNow.get(d);
  if (stamp && k && k.sid === sid && k.auto === auto && Date.now() - k.at < KEEP_MS && same(k.stamp, stamp)) return k.now;
  const read = show ? ledger.wholeKept : ledger.wholeNow;
  const work = async () => {
    const [{ list, recs }, data] = await Promise.all([statementList(sid, read), gapData(sid, auto, read)]);
    return { list, recs, data, before: new Map() };
  };
  if (show && stamp) {
    const { value, last } = await shareRead(d, `bankNow|${sid}|${auto}`, stamp, work);
    if (last) keptNow.set(d, { sid, auto, stamp, at: Date.now(), now: value });
    return value;
  }
  const now = await work();
  if (stamp) keptNow.set(d, { sid, auto, stamp, at: Date.now(), now }); else keptNow.delete(d);
  return now;
}
/** Bank vs app for one statement, as the page shows it. */
export async function gapFor(sid, id, society = null, how = {}) {
  const soc = society || await societyOf(sid), auto = autoOn(soc);
  const bank = await bankNow(sid, soc, how), { list, recs } = bank;
  const s = id ? list.find((x) => `${x.from}_${x.to}` === id) : list[0];
  const statements = list.slice(0, 24).map((x) => ({ id: `${x.from}_${x.to}`, from: x.from, to: x.to, lines: (recs.find((r) => r.id === `${x.from}_${x.to}`) || {}).count || 0 }));
  if (!s) return { statements, gap: null };
  const d = bank.data, { lines, ties, deposits, payments, members, depKey } = d;
  const gap = gapOn(d, s, recs.find((r) => r.id === `${s.from}_${s.to}`)), byKey = new Map(lines.map((l) => [l.key, l]));
  // Claude's suggestions, kept on the lines (adminTieAsk): shown as "Suggested by Claude", with its reason, in the likely group. Only
  // while every line of the suggestion is still free (not tied, noted or recorded).
  const busy = new Set(ties.map((t) => t.key));
  for (const d of deposits) if (d.lineKey) busy.add(d.lineKey);
  // 2.99.2: the line of an undone copy is free for the payment it is a copy of, and for no other (undoneline.js).
  const payBy = new Map(payments.map((p) => [p.no, p])), copies = copyLines({ ties, deposits, depKey, payOf: (n) => payBy.get(n) || null });
  const taken = (k, nos) => busy.has(k) && !(copies.has(k) && mayTake(copies.get(k), nos, (n) => (payBy.get(n) || {}).topUpOf));
  // 2.102.0: what an admin said when recording (from 'admin') is offered once that payment is confirmed; until then the line waits with it.
  const saidWaits = (x) => x.from === 'admin' && (payBy.get(x.payNos[0]) || {}).status !== 'confirmed';
  const suggest = lines.filter((l) => l.suggest && (l.suggest.payNos || []).length && !saidWaits(l.suggest))
    .filter((l) => (l.suggest.keys || [l.key]).every((k) => !taken(k, l.suggest.payNos)) && !taken(l.key, l.suggest.payNos) && (l.suggest.keys || [l.key])[0] === l.key)
    .map((l) => ({ key: l.key, keys: l.suggest.keys || [l.key], payNos: l.suggest.payNos, by: l.suggest.by || 'Claude', why: l.suggest.why || '', ...(l.suggest.from ? { from: l.suggest.from } : {}) }));
  // 2.72.0: the money check's matches sent to the likely list (routeChecked) are suggestions too, marked "From the money check".
  return { statements, gap, suggest, byKey, noAuto: new Set(lines.filter((l) => l.noAuto).map((l) => l.key)), auto, members, bank };
}

/**
 * The answer for the screen: cents, rows capped at 300 a group, the matching's ties (a certain tie on a line put back is likely), and
 * each row's bank amounts (in, fee, balance: what Record needs to find its line). Claude gets no line words.
 */
export function forScreen(g, robot, byKey = new Map(), noAuto = new Set(), auto = true) {
  if (!g) return null;
  const { match, linked, ...rest } = g; // 2.107.0: linked is for the close only (closemonth.js)
  const bankOf = (r) => { const l = byKey.get(r.keys[0]); return l ? { in: Number(l.in || 0), fee: Number(l.fee || 0), bal: Number(l.bal || 0) } : null; };
  // 2.72.0: "N tied by the app" (the rows for "See them"; Claude gets numbers only).
  const byApp = { ...rest.byApp, rows: rest.byApp.rows.slice(0, 300).map((r) => (robot ? { ...r, desc: '' } : r)) };
  return { ...rest, byApp, head: headline(g), groups: g.groups.map((x) => ({ ...x, more: Math.max(0, x.rows.length - 300),
    rows: x.rows.slice(0, 300).map((r) => ({ ...r, ...(robot ? { desc: '', ...(r.park ? { park: { note: '', who: '', asked: '', by: '' } } : {}), ...(r.noted ? { noted: { ...r.noted, text: '' } } : {}) } : {}), line: r.keys.length === 1 ? bankOf(r) : null })) })),
    auto, // 2.72.0: false while a super admin has switched automatic tying off (then nothing is certain: two admins tie every line)
    ties: [...match.certain.map((t) => ({ ...t, tier: !auto || t.keys.some((k) => noAuto.has(k)) ? 'likely' : 'certain' })), ...match.likely.map((t) => ({ ...t, tier: 'likely' }))]
      .map(({ mem, ...t }) => (mem && !robot ? { ...t, mem } : t)) }; // 2.59.0: which payer memory made a tie: for the admins' Forget only
}

/**
 * 2.109.0: "Tied, but the amounts differ" with more in the bank: was the difference given by hand already, or is the payment tied to two
 * lines (alreadygiven.js, the same answer as Payments smaller than their bank line)? The row then says so and offers no top-up. Changes
 * the screen's rows only: the amounts are worked out as before.
 */
async function markDiffers(sid, gap, bank) {
  const g = gap.groups.find((x) => x.id === 'differs'), d = bank && bank.data;
  const payIn = (x) => { const n = (x.refs || []).filter((r) => PAY.test(r)); return x.amount > 0 && n.length === 1 ? n[0] : ''; };
  if (!g || !g.rows.some(payIn)) return;
  const facts = { bank: { lines: d.lines, depKey: d.depKey }, deposits: d.deposits, lines: d.ties }, pays = new Map(d.payments.map((p) => [p.no, p]));
  const marks = givenMarks(smallerThanLine(d.payments, facts.deposits, facts.lines, facts.bank), { ...facts, payOf: (n) => pays.get(n), creditOf: creditBy(d.members, d.credits, await creditChanges(sid)) });
  for (const x of g.rows) {
    const m = marks.get(payIn(x));
    if (!m) continue;
    x.given = m.state; x.todo = m.state === 'check' ? `${m.say} ${g.todo}` : m.say;
    if (m.state !== 'check') x.why = String(x.why || '').replace(/: a top-up is due$/, '');
  }
}

/**
 * 2.109.0: what else a row may offer: linesOf, its payments that hold two bank lines or more (each line is then put back by itself, paylines.js),
 * and handJoin, when a free line fits money added by hand on the amount and the days (adminhandjoin.js; not for Claude).
 */
async function markRows(sid, gap, bank, robot) {
  const d = bank.data, tiesOf = tieIndex(d.deposits, d.ties, { lines: d.lines, depKey: d.depKey }), can = robot ? null : await joinable(sid, d);
  for (const g of gap.groups) for (const x of g.rows) {
    const many = x.keys.length && !x.join ? (x.refs || []).filter((r) => PAY.test(r) && tiesOf(r).ties.length > 1) : [];
    if (many.length) x.linesOf = many;
    if (!can) continue;
    const hands = g.id === 'notSeen' ? (x.ids || []).filter((id) => HAND_ID.test(String(id))) : [];
    if (hands.length === 1 && can.entries.has(hands[0])) x.handJoin = { entry: hands[0] };
    else if (g.id === 'notSeen' && (x.ids || []).length === 1 && can.others.has(x.ids[0])) x.handJoin = { entry: x.ids[0], other: true }; // 2.117.0: other money in (othermatch.js)
    else if (['unknown', 'unrecorded'].includes(g.id) && x.keys.length === 1 && can.keys.has(x.keys[0])) x.handJoin = { key: x.keys[0] };
  }
}

export const adminBankGap = onCall(async (req) => {
  const { sid, id } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true, robot: true });
  if (id && !STATEMENT_ID.test(String(id))) fail('Unknown statement.');
  const r = await gapFor(sid, id ? String(id) : '', society, { show: true });
  const gap = forScreen(r.gap, admin.robot, r.byKey, r.noAuto, r.auto);
  // 2.92.4 (one statement, one list): "Paid twice?" and "Odd amount" on Say who paid rows (stmthints.js; words only, no money moves).
  if (gap) gap.groups = withHints(gap.groups, r.members, society || {});
  // 2.106.0: how sure each line is and who else it could be (rowfit.js; words only). Never to Claude: it suggests from the numbers itself.
  if (gap && !admin.robot) Object.assign(gap, withFits(gap, r.gap.match));
  if (gap) { await markDiffers(sid, gap, r.bank); await markRows(sid, gap, r.bank, admin.robot); } // 2.109.0
  // 2.88.2: a likely tie whose line or payment is already asked says so (no tick box on the page; adminTieAsk refuses it too).
  if (gap && !admin.robot) {
    const busy = await waitingTies(sid);
    if (busy.length) gap.ties = gap.ties.map((t) => { const w = tieWaiting(t, busy, admin.email); return w ? { ...t, waiting: `Done · ${w}` } : t; });
  }
  // 2.107.0: may it be closed, is it, and which rows a closed month holds (closestate.js).
  if (gap) { await markShut(sid, gap); gap.close = await closeState(sid, admin, society, r.bank, gapOn, gap.id, r.gap); }
  // 2.106.0: the two sides just worked out, for the Money tab's row and Checks (banksides.js): the newest statement only.
  if (gap && !admin.robot && r.statements[0].id === gap.id) await keepSides(sid, sidesOf(r.gap));
  return { statements: r.statements, gap, suggest: r.suggest || [] };
});

/** 2.106.0 (WO-12b): full admins: the two sides of the newest statement, at most 5 minutes old: { sides: { id, from, to, bankMore, appMore, apart (cents), age (ms) } or null }. */
export const adminBankSides = onCall(async (req) => {
  const { sid, fresh } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const had = fresh === true ? null : await keptSides(sid); // fresh: after Run it now
  if (had) return { sides: had };
  const bank = await bankNow(sid, society, { show: true }), s = bank.list[0];
  const now = s ? sidesOf(gapOn(bank.data, s, bank.recs.find((x) => x.id === `${s.from}_${s.to}`))) : null;
  await keepSides(sid, now);
  return { sides: now && { ...now, age: 0 } };
});

export const adminAutoTie = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  // 2.72.0: while automatic tying is switched off, certain ties go the two-admin way (Tie the ticked ones) like every other.
  if (!autoOn(society)) fail('Tying certain lines automatically is switched off (More > Society settings). Tick them in the likely list: a different full admin approves.');
  return { ok: true, ...(await autoTie(sid, admin)) };
});

/* ---------------- likely ties: two admins ---------------- */

/** The ties asked for, cleaned (pure): [{ keys, payNos }] or { error }. */
export function cleanTies(list) {
  const ties = Array.isArray(list) ? list : [];
  if (!ties.length || ties.length > MAX_TIES) return { error: `Choose 1 to ${MAX_TIES} ties.` };
  const out = [], keys = new Set(), nos = new Set();
  for (const t of ties) {
    const k = [...new Set((t && t.keys) || [])].map(String), n = [...new Set((t && t.payNos) || [])].map(String);
    if (!k.length || k.length > MAX_IN_TIE || !k.every((x) => LINE_KEY.test(x))) return { error: `Each tie names 1 to ${MAX_IN_TIE} bank lines.` };
    if (!n.length || n.length > MAX_IN_TIE || !n.every((x) => PAY.test(x))) return { error: `Each tie names 1 to ${MAX_IN_TIE} payments.` };
    if (k.some((x) => keys.has(x)) || n.some((x) => nos.has(x))) return { error: 'A bank line or a payment is in two ties. Each is tied once.' };
    k.forEach((x) => keys.add(x)); n.forEach((x) => nos.add(x));
    out.push({ keys: k.sort(), payNos: n.sort() });
  }
  return { ties: out };
}

/**
 * Each tie checked against the records now (outside a transaction): { ok: [tie with bank, app, bps], refused: [{ tie, why }] }. A
 * tie is refused when a line is not saved, has no money in, is tied or noted already or is another payment's deposit; when a
 * payment is not confirmed or already has a bank line; or when the payments are worth more than the lines (linetotals.js).
 * 2.99.2: the line of an undone copy (undoneline.js) is free for the payment it is a copy of (with its top-ups), and for no other (copies: those
 * lines, Map(key => copyOf)); never while it is parked.
 */
export async function checkTies(sid, ties) {
  const f = await tieFacts(sid);
  const byKey = new Map(f.lines.map((l) => [l.key, l])), byNo = new Map(f.payments.map((p) => [p.no, p]));
  const ok = [], refused = [], shut = await closedLocks(sid); // 2.107.0
  const copies = ties.some((t) => t.keys.some((k) => f.tied.has(k) || f.viaDeposit.has(k))) ? await copyLinesOf(sid, f) : new Map();
  for (const t of ties) {
    const ls = t.keys.map((k) => byKey.get(k)), ps = t.payNos.map((n) => byNo.get(n));
    const pairs = t.keys.map((k) => copies.get(k)).filter(Boolean), other = pairs.find((c) => !mayTake(c, t.payNos, (n) => (byNo.get(n) || {}).topUpOf));
    const why = shut.some((l) => holdsAny(l, [...t.keys, ...t.payNos])) ? CLOSED
      : ls.some((l) => !l) ? 'a bank line is not saved: save the statement first'
      : ls.some((l) => !(cents(l.in) > 0)) ? 'only money-in lines are tied to payments'
        : other ? `a bank line was recorded as ${other.no}, undone as a copy of ${other.to}: it is the money of ${other.to}, and only ${other.to} can be tied to it`
        : ls.some((l) => f.tied.has(l.key) && !copies.has(l.key)) ? 'a bank line is already tied or has a note'
        : ls.some(handTied) ? 'a bank line is tied to money added by hand'
          : ls.some((l) => copies.has(l.key) && l.park) ? 'a bank line is parked: take it off the parked list first'
          : ls.some((l) => f.viaDeposit.has(l.key) && !copies.has(l.key) && !t.payNos.includes(f.viaDeposit.get(l.key).payNo)) ? 'a bank line was recorded as another payment'
            : ps.some((p) => !p || p.status !== 'confirmed') ? 'a payment is not confirmed (confirm it first, in To do)'
              : ps.some((p) => p.joinGroup) ? 'a payment is in a joining fees group: take it out there first' // 2.101.0
              : ps.some((p) => f.lineNos.has(p.no)) ? 'a payment already has a bank line'
                : overLines(ls.map((l) => ({ key: l.key, amount: Number(l.in), payNos: t.payNos })), f.ties, f.payments).length ? 'the payments are worth more than the bank lines'
                  : '';
    if (why) refused.push({ tie: t, why: `${t.payNos.join(' and ')}: ${why}` });
    else ok.push({ ...t, bank: ls.reduce((a, l) => a + cents(l.in), 0), app: ps.reduce((a, p) => a + cents(p.amount), 0), bps: [...new Set(ps.map((p) => p.bp).filter(Boolean))], d: ls.map((l) => l.d).sort().pop(), ...(pairs.length ? { copies: [...new Set(pairs.map((c) => c.no))] } : {}) });
  }
  return { ok, refused, f, copies };
}
/** 2.88.2: the ties waiting for a second admin (fix kind tieLines, to-check): [{ no, by, byEmail, keys: Set, payNos: Set }]. 2.101.0: and
 * the joining fees groups and cash batches that wait (their data is one tie: the lines and the payments). */
export async function waitingTies(sid) {
  const snap = await db().collection(`${S(sid)}/fixes`).where('kind', 'in', [KIND, 'joinFees', 'tieBatch']).where('status', '==', 'to-check').limit(100).get();
  return snap.docs.map((d) => d.data()).map((f) => {
    const x = f.data || {}, ts = x.ties || [{ keys: x.keys || (x.key ? [x.key] : []), payNos: x.payNos || [] }];
    return { no: f.no, by: f.askedBy || '', byEmail: f.askedByEmail || '', keys: new Set(ts.flatMap((t) => t.keys || [])), payNos: new Set(ts.flatMap((t) => t.payNos || [])) };
  });
}
/** 2.88.2 (pure): why a tie cannot be asked because a waiting ask already has its line or payment, or ''. */
export function tieWaiting(t, busy, email = '') {
  const w = (busy || []).find((b) => t.keys.some((k) => b.keys.has(k)) || t.payNos.some((n) => b.payNos.has(n)));
  if (!w) return '';
  return `already asked by ${w.byEmail && w.byEmail === email ? 'you' : w.by || 'an admin'} (${w.no}), waiting for a second admin`;
}

/** A short, fixed key for a set of ties (FNV-1a), so the same set is not asked twice while one waits. */
const tiesKey = (ties) => { let h = 0x811c9dc5; const s = ties.map((t) => `${t.keys.join('+')}=${t.payNos.join('+')}`).join('|'); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h.toString(16).padStart(8, '0'); };

/**
 * 2.59.0: Claude's reason for a suggested tie (up to 160 characters, numbers and plain words only, never a name: bankrepair.js
 * cleanEvidence, with words such as "cellphone", "payer" and "slip"), or { error }. A suggestion with no reason gets a plain one.
 */
export function cleanWhy(v) {
  if (v == null || String(v).trim() === '') return { why: 'Claude read the statement and the slips' };
  const e = cleanEvidence(v);
  // A member's cellphone number is compared by the app, never written down (2.59.0).
  if (!e.error && cellsIn(e.evidence).length) return { error: 'The reason may not hold a cellphone number. Nothing was saved for this tie.' };
  return e.error ? { error: 'The reason may hold only numbers, dates, amounts, P- and BP- numbers and plain words (never a name). Nothing was saved for this tie.' } : { why: e.evidence };
}

export const adminTieAsk = onCall(async (req) => {
  const { sid, ties, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const c = cleanTies(ties);
  if (c.error) fail(c.error);
  if (!admin.robot) await askedClosed(sid, c.ties); // 2.107.0
  const { ok, refused } = await checkTies(sid, c.ties);
  // Claude only suggests: kept on the first line of each tie, with its reason, for a person to tick (never asked, never approved, never
  // tied by Claude: askFix and the tie calls refuse the robot). Sending it again replaces Claude's own earlier suggestion on the line.
  if (admin.robot) {
    const whyOf = new Map((Array.isArray(ties) ? ties : []).map((t) => [[...new Set((t && t.keys) || [])].map(String).sort().join('+'), t && t.why]));
    let n = 0;
    const good = [];
    for (const t of ok) {
      const w = cleanWhy(whyOf.get(t.keys.join('+')));
      if (w.error) { refused.push({ tie: t, why: `${t.payNos.join(' and ')}: ${w.error}` }); continue; }
      for (const k of t.keys) await db().doc(`${S(sid)}/bankLines/${k}`).update({ suggest: { keys: t.keys, payNos: t.payNos, by: admin.name, why: w.why, at: new Date() } });
      n += t.keys.length; good.push(t);
    }
    if (n) await log(sid, admin, 'Claude suggests bank line ties', `${good.length} ${good.length === 1 ? 'tie' : 'ties'} (${n} lines): ${good.slice(0, 12).map((t) => t.payNos.join('+')).join(', ')}. A person ticks them in Bank vs app; a different full admin approves`);
    return { ok: true, suggested: good.length, refused };
  }
  // 2.88.2 (the owner, 25 Dec 2026: no duplicate action for what is already done): a line or a payment already in a tie that waits for
  // a second admin is not asked again; the row says who asked. (The approval checks every line again anyway: this stops the second ask.)
  const busy = await waitingTies(sid);
  const free = [];
  for (const t of ok) { const w = tieWaiting(t, busy, admin.email); if (w) refused.push({ tie: t, why: `${t.payNos.join(' and ')}: ${w}` }); else free.push(t); }
  // A person: never a tie to their own membership's payment (the same rule as every money action; the approver is checked too).
  const mine = [], others = [];
  for (const t of free) { try { for (const b of t.bps) notOwnBp(admin, b, 'a bank line for it', 'tie'); others.push(t); } catch (e) { mine.push({ tie: t, why: `${t.payNos.join(' and ')}: ${e.message}` }); } }
  return askTies(sid, admin, others, refused.concat(mine), reason);
});

/** The payments of a tie, for the second admin and the log. 2.99.2: and the undone copy whose line it is. */
const tieWords = (t) => `${t.payNos.join('+')}${t.copies ? ` (the line of its undone copy ${t.copies.join(' and ')})` : ''}`;

/**
 * The ties checked by checkTies asked of a different full admin (fix kind tieLines): Tie the ticked ones, and since 2.58.0 bank lines
 * grouped into one payment already confirmed (adminbankfix.js adminBankGroup). Never for Claude (askFix refuses it).
 */
export async function askTies(sid, admin, ok, refused, reason) {
  if (!ok.length) fail(refused.length ? `None can be tied: ${refused.slice(0, 3).map((x) => x.why).join('; ')}.` : 'Choose the ties.');
  const bank = ok.reduce((a, t) => a + t.bank, 0), nLines = ok.reduce((a, t) => a + t.keys.length, 0), nPays = ok.reduce((a, t) => a + t.payNos.length, 0);
  const r = await askFix(sid, admin, { kind: KIND, data: { ties: ok.map(({ keys, payNos }) => ({ keys, payNos })) }, key: tiesKey(ok),
    summary: `Tie ${nLines} bank ${nLines === 1 ? 'line' : 'lines'} (${rands(bank)}) to ${nPays} ${nPays === 1 ? 'payment' : 'payments'}: ${ok.slice(0, 12).map(tieWords).join(', ')}${ok.length > 12 ? ` and ${ok.length - 12} more` : ''}. A tie is a note; no money moves`,
    reason, bps: ok.flatMap((t) => t.bps) });
  return { ...r, asked: ok.length, refused };
}

/** Approved by a different full admin (fixes.js): every tie checked again; the ones still right are made in one transaction, once. */
registerFix(KIND, {
  label: LABEL,
  run: async (sid, admin, society, data) => {
    const c = cleanTies(data && data.ties);
    if (c.error) fail(c.error);
    const { ok, refused, f, copies } = await checkTies(sid, c.ties);
    const byKey = new Map(f.lines.map((l) => [l.key, l]));
    const depsOf = (k) => f.deposits.filter((d) => f.depKey.get(d.id) === k).map((d) => d.id);
    const made = await db().runTransaction(async (tx) => {
      const good = [], from = new Map(); // 2.99.2: from, the lines of undone copies, as read in this save
      for (const t of ok) {
        let busy = '';
        for (const k of t.keys) {
          if (busy) break;
          if (!copies.has(k)) { busy = await lineBusy(sid, tx, byKey.get(k), t.payNos); continue; }
          const x = await copyBusy(sid, tx, byKey.get(k), copies.get(k), depsOf(k));
          if (x.busy) busy = x.busy; else from.set(k, x);
        }
        const ps = await tx.getAll(...t.payNos.map((n) => db().doc(`${S(sid)}/payments/${n}`)));
        if (!busy && ps.some((p) => !p.exists || p.data().status !== 'confirmed')) busy = 'a payment is no longer confirmed';
        if (!busy && ps.some((p) => p.data().joinGroup)) busy = 'a payment is in a joining fees group: take it out there first'; // 2.101.0
        if (busy) refused.push({ tie: t, why: `${t.payNos.join(' and ')}: ${busy}` }); else good.push(t);
      }
      fixOnce(tx, sid, admin);
      for (const t of good) {
        for (const k of t.keys) {
          const l = byKey.get(k), x = from.get(k);
          const row = { key: k, d: l.d, desc: l.desc, amount: Number(l.in), payNos: t.payNos, bp: t.bps.length === 1 ? t.bps[0] : '',
            note: `Tied by ${admin.askedBy || admin.name}, approved by ${admin.approvedBy || admin.name}`.slice(0, 160), how: 'admins', by: admin.name, byEmail: admin.email, approvedBy: admin.approvedBy || '', at: new Date() };
          if (x) tieCopyLine(sid, tx, row, x, admin); else tx.create(db().doc(`${S(sid)}/statementLines/${k}`), row);
        }
      }
      return good;
    });
    const n = made.reduce((a, t) => a + t.keys.length, 0);
    // 2.59.0: the payer memory learns from the ties two admins approved (each line, the members of its payments).
    // A buddy's payment (buddy.js) teaches nothing: someone who helped once is not the member's payer (as payers.backfillPlan, 2.58.1).
    const buddy = new Set(f.payments.filter((p) => p.buddy).map((p) => p.no));
    await memoryLearnTies(sid, made.filter((t) => !t.payNos.some((no) => buddy.has(no))).flatMap((t) => t.keys.map((k) => ({ line: byKey.get(k), bps: t.bps }))));
    await log(sid, admin, 'Bank lines tied', `${n} ${n === 1 ? 'line' : 'lines'} (${rands(made.reduce((a, t) => a + t.bank, 0))}) to ${made.map(tieWords).join(', ') || 'none'}${refused.length ? `; not tied: ${refused.length}` : ''}`);
    return { tied: made.length, lines: n, refused: refused.map((x) => x.why).slice(0, 50) };
  },
});

/* ---------------- put back ---------------- */

/**
 * 2.99.4: the one bank line tied to a payment, by its number: a line a person tied whose amounts agree is in no group of This statement,
 * so its Put back had no button. Fails when there is none, or more than one, or a top-up waits on it.
 */
async function tieOfPayment(sid, no) {
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const ties = (await ledger.readAll(db().collection(`${S(sid)}/statementLines`), 'key', 'statement lines')).map((x) => x.data()).filter((t) => LINE_KEY.test(String(t.key || '')) && (t.payNos || []).includes(no));
  if (!ties.length) fail(`No bank line is tied to ${no}.`);
  if (ties.length > 1) fail(`${no} has ${ties.length} bank lines. Choose which one to put back.`);
  if (ties[0].pendingTopUp) fail(`That bank line is held for top-up ${ties[0].pendingTopUp}, waiting for a check. Decide it first.`);
  return ties[0];
}

/** 2.109.0: a payment on two bank lines or more: every line, which one fits its paid date, and why a line cannot be put back (paylines.js); null for one line. */
async function linesOfPayment(sid, no) {
  if (!/^P-\d{4,6}$/.test(String(no || ''))) fail('Payment not found.');
  const f = await bankFacts(sid), ties = bankTies(no, f.deposits, f.lines, f.bank).ties;
  if (ties.length < 2) return null;
  const [p, shut] = await Promise.all([db().doc(`${S(sid)}/payments/${no}`).get().then((x) => x.data()), closedLocks(sid)]);
  if (!p) fail('Payment not found.');
  const recs = new Map(f.lines.map((l) => [l.key || l.id, l])), saved = new Map(f.bank.lines.map((l) => [l.key, l]));
  return linesView(p, ties.map((t) => ({ ...t, rec: recs.get(t.key) || null, bal: Number((saved.get(t.key) || {}).bal || 0), group: lineInGroup(recs.get(t.key)), shut: shut.some((l) => holdsAny(l, [t.key, ...t.nos])) ? CLOSED : '' })));
}

export const adminTiePutBack = onCall(async (req) => {
  const { sid, no, dryRun } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const many = no && dryRun ? await linesOfPayment(sid, no) : null; // 2.109.0: the admin picks the line
  if (many) return { dry: many };
  // no: the line is found from the payment; dryRun: only say which line and every payment on it (nothing is written).
  const t = no ? await tieOfPayment(sid, no) : null, key = t ? t.key : (req.data || {}).key;
  if (dryRun) { if (!t) fail('Payment not found.'); return { dry: { key, d: t.d || '', amount: Number(t.amount || 0), payNos: t.payNos } }; }
  if (!LINE_KEY.test(String(key || ''))) fail('Unknown bank line.');
  const ref = db().doc(`${S(sid)}/statementLines/${key}`), lref = db().doc(`${S(sid)}/bankLines/${key}`);
  const was = await db().runTransaction(async (tx) => {
    const [cur, line] = await tx.getAll(ref, lref);
    if (cur.exists && cur.data().joinGroup) fail(lineInGroup(cur.data())); // 2.101.0
    if (!cur.exists || !((cur.data().payNos || []).length)) fail('This bank line is not tied to a payment.');
    // 2.109.0: as when it is asked by the payment's number: the top-up waiting on this line is decided first.
    if (cur.data().pendingTopUp) fail(`That bank line is held for top-up ${cur.data().pendingTopUp}, waiting for a check. Decide it first.`);
    const batch = cur.data().batch ? db().doc(`${S(sid)}/cashBatches/${cur.data().batch}`) : null;
    const b = batch ? (await tx.get(batch)).data() : null;
    // 2.99.2: the line of an undone copy goes back to the copy: its deposits, and the tie it had. So it is never free for any payment.
    const own = cur.data().fromCopy || [], ds = own.length ? await tx.getAll(...own.map((x) => db().doc(`${S(sid)}/deposits/${x.id}`))) : [], at = new Date();
    if (cur.data().was) tx.set(ref, cur.data().was); else tx.delete(ref);
    own.forEach((x, i) => { const u = ds[i].exists ? handBack(ds[i].data(), x, cur.data().payNos, { by: admin.name, byEmail: admin.email, at }) : null; if (u) tx.update(db().doc(`${S(sid)}/deposits/${x.id}`), u); });
    // Never tied by the app again: a person said it is not that payment. 2.72.0: the payments it was put back from are kept on the line
    // (noAutoWith), so the pair is never tied by the app again either.
    if (line.exists) tx.update(lref, { noAuto: true, noAutoWith: [...new Set([...(line.data().noAutoWith || []), ...cur.data().payNos])].slice(-20), putBack: { by: admin.name, at: new Date(), was: cur.data().payNos } });
    // 2.72.0: a cash batch's line put back: the batch is open again (an admin ties it to the right line, or edits it).
    if (b && b.status === 'tied' && b.tie && b.tie.key === key) tx.update(batch, { status: 'open', tie: null, putBack: { key, by: admin.name, at: new Date() } });
    log(sid, admin, 'Bank line put back', `Line ${short(key)}: was tied to ${cur.data().payNos.join(' and ')}${cur.data().batch ? ` (cash batch ${cur.data().batch}, open again)` : ''}${cur.data().how === 'app' ? ` by the app${cur.data().rule ? ` (rule ${cur.data().rule}, version ${cur.data().ruleV || 1})` : ''}` : ''}${cur.data().copyOf ? `. It is the line of ${cur.data().copyOf} (undone) again` : ''}. The app will not tie it by itself again`, tx);
    return { nos: cur.data().payNos, line: line.exists ? line.data() : null, bp: cur.data().bp || '' };
  });
  // 2.59.0: the payer memory no longer counts this line for the members it was tied to.
  if (was.line) {
    const bps = was.bp ? [was.bp] : (await Promise.all(was.nos.map((no) => db().doc(`${S(sid)}/payments/${no}`).get().then((d) => (d.data() || {}).bp || '')))).filter(Boolean);
    await memoryUnlearnTie(sid, { ...was.line, key }, bps);
  }
  await cashFeeSync(sid); // 2.100.0: a fee kept with this tie is taken back
  return { ok: true, was: was.nos };
});

/* ---------------- one key per line: deposits from before 2.56.0 ---------------- */

export const adminBankKeys = onCall(async (req) => {
  const { sid, dry } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  const [lines, deposits] = await Promise.all([all(sid, 'bankLines', 'key'), all(sid, 'deposits', 'id')]);
  const plan = depositKeyPlan(deposits, await depositIds(lines));
  if (dry) return { dry: true, add: plan.add.length, have: plan.have, left: plan.left };
  let added = 0;
  for (const x of plan.add) {
    const ref = db().doc(`${S(sid)}/deposits/${x.id}`);
    added += await db().runTransaction(async (tx) => { const d = (await tx.get(ref)).data(); if (!d || d.lineKey) return 0; tx.update(ref, { lineKey: x.key }); return 1; });
  }
  await log(sid, admin, 'Bank line keys added to deposits', `${added} deposits now carry their bank line's key (${plan.have} had it, ${plan.left} not on a saved statement yet). Nothing about the money changed`);
  return { dry: false, added, have: plan.have, left: plan.left };
});

/* ---------------- 2.72.0: the switch, the money check, ties to look at ---------------- */

/** A super admin switches automatic tying on or off ("Tie certain lines automatically", on unless switched off). Logged. */
export const adminSetAutoTie = onCall(async (req) => {
  const { sid, on, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  if (typeof on !== 'boolean') fail('Say whether the app ties certain lines by itself.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!on && why.length < 3) fail('Say why (it is kept in the log).');
  await db().doc(S(sid)).set({ autoTie: { on, by: admin.name, at: new Date(), ...(why ? { why } : {}) } }, { merge: true });
  await log(sid, admin, 'Tie certain lines automatically', `${on ? 'On: the app ties certain bank lines by itself' : 'Off: every tie needs two admins'}${why ? `. Why: ${why}` : ''}`);
  return { ok: true, on };
});

/**
 * 2.72.0: the money check's "Save this check" (money.js adminSettleLines, a person, lines with payments) goes through the same tiers
 * as Bank vs app, never the old one-tap tie: a line the app already tied to these payments counts as tied; a certain tie (tiematch.js)
 * is made by the app (when automatic tying is on, and the line was not put back); anything else is kept on the line as a suggestion
 * ("From the money check") in the likely list, where one admin ticks it and a different full admin approves (tieLines).
 * lines: [{ key, payNos }]. Returns { tied, suggested, already, busy, notSaved, over }: counts, and the keys the statement must be
 * saved for first (notSaved), and the lines whose payments are worth more than the bank shows (over, linetotals.js).
 * 2.72.1 (the owner: "make claude suggest only"): when Claude (the robot) sends the lines, nothing is ever tied, not even a certain one
 * (the app still ties those itself, when a statement is saved, on Tie now and every night). Each line is kept as Claude's suggestion,
 * exactly as adminTieAsk keeps it ("Suggested by Claude", with its reason: lines [{ key, payNos, why }], cleanWhy), never over a match a
 * person sent from the money check. Also returns kept (left as a person's) and refused ([{ key, why }], a reason that was not allowed).
 */
export async function routeChecked(sid, admin, list) {
  const f = await tieFacts(sid);
  const byKey = new Map(f.lines.map((l) => [l.key, l])), tieBy = new Map(f.ties.map((t) => [t.key, t]));
  const out = { tied: 0, suggested: 0, already: 0, busy: 0, notSaved: [], over: [], kept: 0, refused: [] };
  const claude = !!admin.robot;
  let certain = null, copies = null;
  const shut = await closedLocks(sid); // 2.107.0: a line of a closed month counts as busy
  const auto = autoOn(await societyOf(sid));
  const learn = [];
  for (const x of list) {
    const line = byKey.get(x.key);
    if (!line) { out.notSaved.push(x.key); continue; }
    if (shut.some((l) => holdsAny(l, [x.key, ...x.payNos]))) { out.busy += 1; continue; }
    const had = tieBy.get(x.key);
    // 2.99.2: the line of an undone copy may be suggested for the payment it is a copy of (never tied here: two admins do it).
    const copy = (had || f.viaDeposit.has(x.key)) && x.payNos.length === 1 ? (copies = copies || await copyLinesOf(sid, f)).get(x.key) : null, free = !!copy && copy.to === x.payNos[0] && copy.owner.status === 'confirmed';
    if (had && !free) { if ((had.payNos || []).slice().sort().join('+') === x.payNos.slice().sort().join('+')) out.already += 1; else out.busy += 1; continue; }
    if ((f.viaDeposit.has(x.key) && !free) || handTied(line) || f.payments.some((p) => p.joinGroup && x.payNos.includes(p.no))) { out.busy += 1; continue; } // 2.101.0: joinGroup
    const over = overLines([{ key: x.key, amount: Number(line.in), payNos: x.payNos }], f.ties, f.payments);
    if (over.length) { out.over.push(...over); continue; }
    if (claude) {
      if (line.suggest && ['check', 'admin'].includes(line.suggest.from)) { out.kept += 1; continue; } // a person's match waits as it is
      const w = cleanWhy(x.why);
      if (w.error) { out.refused.push({ key: x.key, why: `${x.payNos.join(' and ')}: ${w.error}` }); continue; }
      await db().doc(`${S(sid)}/bankLines/${line.key}`).update({ suggest: { keys: [line.key], payNos: x.payNos, by: admin.name, why: w.why, at: new Date() } });
      out.suggested += 1;
      continue;
    }
    if (!certain) certain = (await matchNow(sid, f)).certain;
    const t = auto && !line.noAuto && x.payNos.length === 1 && certain.find((c) => c.keys.length === 1 && c.keys[0] === x.key && c.payNos[0] === x.payNos[0]);
    if (t) {
      const ok = await db().runTransaction(async (tx) => {
        if (await lineBusy(sid, tx, line, t.payNos)) return false;
        const p = (await tx.get(db().doc(`${S(sid)}/payments/${t.payNos[0]}`))).data();
        if (!p || p.status !== 'confirmed' || p.joinGroup) return false;
        tx.create(db().doc(`${S(sid)}/statementLines/${line.key}`), { key: line.key, d: line.d, desc: line.desc, amount: Number(line.in), payNos: t.payNos, bp: p.bp || '',
          note: `Tied by the app: ${t.why}`.slice(0, 160), how: 'app', rule: t.rule, ruleV: t.ruleV, facts: t.facts, by: 'The app', byEmail: '', at: new Date() });
        return p.buddy ? 'buddy' : true;
      }).catch(() => false);
      if (ok) { out.tied += 1; if (ok !== 'buddy') learn.push({ line, bps: t.bps }); continue; }
    }
    await db().doc(`${S(sid)}/bankLines/${line.key}`).update({ suggest: { keys: [line.key], payNos: x.payNos, by: admin.name, from: 'check', why: 'The money check matched it (a BP number or a name, within R5 and 10 days)', at: new Date() } });
    out.suggested += 1;
  }
  if (claude) {
    const n = out.suggested;
    await log(sid, admin, 'Claude suggests bank line ties', `${n} ${n === 1 ? 'tie' : 'ties'} from the money check, none tied${out.kept ? `, ${out.kept} left as a person sent them` : ''}${out.refused.length ? `, ${out.refused.length} not suggested (the reason was not allowed)` : ''}${out.already ? `, ${out.already} already tied` : ''}${out.busy ? `, ${out.busy} tied to something else` : ''}${out.notSaved.length ? `, ${out.notSaved.length} not on a saved statement` : ''}${out.over.length ? `, ${out.over.length} worth more than the bank shows` : ''}. A person ticks them in Bank vs app; a different full admin approves`);
    return out;
  }
  await memoryLearnTies(sid, learn);
  await log(sid, admin, 'Money check: matches sent through the tiers', `${out.tied} tied by the app, ${out.suggested} sent to the likely list for two admins, ${out.already} already tied${out.busy ? `, ${out.busy} tied to something else` : ''}${out.notSaved.length ? `, ${out.notSaved.length} not on a saved statement` : ''}${out.over.length ? `, ${out.over.length} worth more than the bank shows` : ''}`);
  return out;
}

/** 2.72.0: "Ties to look at" (tielook.js), read only, for super admins: numbers only, never a line's words. */
export const adminTiesToLook = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  const [lines, ties, deposits, payments] = await Promise.all([all(sid, 'bankLines', 'key'), all(sid, 'statementLines', 'key'), all(sid, 'deposits', 'id'),
    all(sid, 'payments', 'no', (q) => ledger.only(q, ['no', 'bp', 'amount', 'paidOn', 'status']))]);
  const depKey = depositKeys(deposits, lines, await depositIds(lines)), recorded = new Map();
  for (const d of deposits) { const k = depKey.get(d.id); if (k && d.status === 'assigned' && d.payNo) recorded.set(k, d.payNo); }
  const rows = tiesToLook({ lines, ties, payments, recorded });
  const byKey = new Map(lines.map((l) => [l.key, l]));
  return { rows: rows.map((r) => ({ ...r, tied: { ...r.tied, amount: cents((byKey.get(r.tied.key) || {}).in) }, better: { ...r.better, amount: cents((byKey.get(r.better.key) || {}).in) } })) };
});

/** For daily.js: the certain ties every night (never for a society with no saved lines). */
export async function nightAutoTie(sid) {
  const any = await db().collection(`${S(sid)}/bankLines`).limit(1).get();
  if (!any.docs.length) return null;
  return autoTie(sid, THE_APP);
}
