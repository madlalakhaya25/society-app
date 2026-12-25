// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.1, "More by-hand fixes as Claude's proposals": the kinds undoInsideCopy, untieSecondLine and setPaidDate of Claude's proposals (the
// rules are in morekinds.js), registered with the 2.84.0 machinery (proposals.js, adminproposals.js): a switch for each kind that starts
// off, switching itself off, two different admins (A accepts; B opens the evidence, then confirms; never A, never the admin Claude works
// for, never who recorded the payment, never their own membership), one waiting proposal a payment and a bank line, putting it back within
// 30 days, the activity log (numbers only) and This week.
//   undoInsideCopy  made: the normal undo (admindoubles.undoPayment: one save with the member, the undo's ledger entry, money paid ahead
//                   taken off, anything it paid owed again), the member reading "counted twice". Inside that save the other payment, the
//                   bank line and both payments' bank records are read again (check), and what the undo would do is checked for a hold
//                   (guard). Money: its amount counts in the R500 and the R2,000 a day.
//                   Put back: the payment goes back to Payments to check (rules.reopenUndone, as "Undo and check it again"): its money
//                   counts again only when a different full admin confirms it, from then on.
//   untieSecondLine made: in one save, the records of the payment on the line to free go (its statement line record, a deposit recorded
//                   from it), a copy is kept on the payment (lineUntied), and the line is marked noAuto with the payment, so the app
//                   never ties it back by itself. Records only. Put back: the records come back as they were, noAuto as it was;
//                   refused when the line was recorded or tied since.
//   setPaidDate     made: in one save, the payment's paid date and an R0 correction entry in the ledger (ledger.paidDateCorrection, as
//                   adminsuper.fixPaidDate), the change kept on the payment (dateFixes). Records only. Put back: the old date and another
//                   correction entry.
import { db, fail } from './core.js';
import { log } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as P from './proposals.js';
import * as K from './morekinds.js';
import { robotFor } from './robot.js';
import { bankTies, bankRecords, hasSlip, tieIndex } from './topup.js';
import { depositId } from './banklines.js';
import { fromStatement } from './linemove.js';
import { undoPayment } from './admindoubles.js';
import { rand } from './fmt.js';
import { bankFacts, savedLine, memberPays, tiesAgain } from './adminbanktools.js';

const S = (sid) => `societies/${sid}`;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
const data = async (r) => (await r.get()).data() || null;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const short = (k) => String(k || '').slice(0, 7);
const uniq = (xs) => [...new Set(xs.filter(Boolean))];
const keep = (list, entry) => (Array.isArray(list) ? list : []).concat([entry]).slice(-20);
/** A plan that is not ok, thrown so adminproposals.made marks it out of date (stale) or says why it cannot be made (hand). */
const planErr = (plan) => { const e = new Error(plan.why); e.plan = plan.state; throw e; };
/** Who recorded or added the payment (as adminproposals.recordersOf and claim.js): never B. */
const recordersOf = (p) => [p && p.recordedBy, p && p.proofAddedByEmail, p && p.payLinkBy && p.payLinkBy.byEmail].filter(Boolean);
const batchRef = (sid) => ref(sid, 'private/cashBatchPays');
const allCalls = (sid) => db().collection(`${S(sid)}/calls`).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() })));
/** The records that are this bank line: its statement line record and the deposits Bank vs app reads as it (as adminlinemove.recsOf). */
const recsOf = (bf, key) => ({ ties: bf.lines.filter((l) => (l.id || l.key) === key), deps: bf.deposits.filter((d) => (d.lineKey || bf.bank.depKey.get(d.id)) === key) });
/** Deposits added by hand with no line key, of this line's day and money (as adminlinemove.fitOf): a put-back reads them again. */
const fitOf = (bf, line) => (line ? bf.deposits.filter((d) => d && !d.lineKey && !fromStatement(d.id) && !bf.bank.depKey.has(d.id) && d.date === line.d && c2(d.amount) === c2(line.in)) : []);
/**
 * What the hold rule of undoInsideCopy reads (morekinds.undoHoldBlock): the member's payments waiting for a check, the member's requests,
 * and every request of the open contributions (was a family already paid from one an undo would make owed again?). All of them, never a
 * first few (the security review of #341). With tx, each one found is read again in that save, so a change to it makes the save run again.
 */
async function holdReads(sid, bp, calls, tx = null) {
  const all = (q) => q.limit(ledger.LEDGER_MAX).get().then((x) => x.docs.map((d) => d.id));
  const open = (calls || []).filter((c) => c.open).map((c) => c.id);
  const [w, r, ...cr] = await Promise.all([all(db().collection(`${S(sid)}/payments`).where('bp', '==', bp).where('status', '==', 'to-check')),
    all(db().collection(`${S(sid)}/requests`).where('bp', '==', bp)), ...open.map((id) => all(db().collection(`${S(sid)}/requests`).where('callId', '==', id)))]);
  const paths = [...new Set([...w.map((id) => `payments/${id}`), ...r.map((id) => `requests/${id}`), ...cr.flat().map((id) => `requests/${id}`)])];
  const snaps = !paths.length ? [] : tx ? await tx.getAll(...paths.map((x) => ref(sid, x))) : await db().getAll(...paths.map((x) => ref(sid, x)));
  const at = new Map(paths.map((x, i) => [x, snaps[i] && snaps[i].exists ? snaps[i].data() : null]));
  const get = (col, ids) => ids.map((id) => at.get(`${col}/${id}`)).filter(Boolean);
  return { waiting: get('payments', w).filter((x) => x.status === 'to-check'), requests: get('requests', r).filter((x) => x.bp === bp),
    callRequests: get('requests', [...new Set(cr.flat())]).filter((x) => open.includes(x.callId)) };
}
/** Saved money-in lines no record holds (as adminlinemove.moveCandidates): one that fits a payment may be its own money. */
function freeLines(bf) {
  const { byKey } = bankRecords(bf.deposits, bf.lines, bf.bank);
  const busy = new Set([...bf.lines.map((l) => l.id || l.key), ...bf.deposits.map((d) => d.lineKey || bf.bank.depKey.get(d.id)).filter(Boolean), ...byKey.keys()]);
  return bf.bank.lines.filter((l) => l && Number(l.in) > 0 && !Number(l.out) && !busy.has(l.key) && !(l.handTie && l.handTie.entry));
}

/* ---------------- undoInsideCopy ---------------- */

/** Everything undoInsideCopy checks (morekinds.insidePlan). */
async function insideFacts(sid, society, prop) {
  const t = prop.target || {}, ch = prop.change || {};
  const p = await data(ref(sid, `payments/${t.payNo}`));
  if (!p) return { p: null };
  const [member, q, bf, line, calls, mine, boss] = await Promise.all([data(ref(sid, `members/${p.bp}`)), data(ref(sid, `payments/${ch.copyOf}`)), bankFacts(sid),
    savedLine(sid, ch.lineKey), allCalls(sid), memberPays(sid, p.bp), robotFor(sid)]);
  const pt = bankTies(p.no, bf.deposits, bf.lines, bf.bank), qt = q ? bankTies(q.no, bf.deposits, bf.lines, bf.bank) : { ties: [], loose: [] };
  return { p, q, member, bf, line, calls, others: mine, ...(await holdReads(sid, p.bp, calls)), free: freeLines(bf),
    pTies: pt.ties, pLoose: pt.loose, qTies: qt.ties, qLoose: qt.loose, society, boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '', now: Date.now() };
}

/** undoInsideCopy, made: the normal undo, with the evidence read again in its save and the hold rule checked on what it would do. */
async function applyInside(sid, actor, society, prop) {
  const no = prop.target.payNo, Q = prop.change.copyOf, key = prop.change.lineKey;
  const f = await insideFacts(sid, society, prop);
  if (!f.p) fail(`${no} was not found.`);
  // Read again in the undo's save, before anything is written: the other payment, the bank line, both payments' bank records, and what the
  // hold rule reads (the waiting payments, the member's requests, the open contributions' requests: all of them, the review of #341).
  let held = null;
  const check = async (tx, p) => {
    if (K.undoneBy(p, prop.no)) fail(P.MADE);
    const [qs, ls, ms] = await tx.getAll(ref(sid, `payments/${Q}`), ref(sid, `bankLines/${key}`), ref(sid, `members/${f.p.bp}`));
    const [pt, qt] = [await tiesAgain(tx, sid, no, f.pTies, f.pLoose, f.bf.bank), await tiesAgain(tx, sid, Q, f.qTies, f.qLoose, f.bf.bank)];
    held = await holdReads(sid, f.p.bp, f.calls, tx);
    const plan = K.insidePlan(prop, { ...f, ...held, p, q: qs.exists ? qs.data() : null, line: ls.exists ? { ...ls.data(), key } : null, member: ms.data() || null,
      pTies: pt.ties, pLoose: pt.loose, qTies: qt.ties, qLoose: qt.loose, now: Date.now() });
    if (plan.state !== 'ok') planErr(plan);
  };
  const guard = (m, u, p, live) => {
    const h = held || f;
    const why = K.undoHoldBlock(m, u, { calls: live, waiting: h.waiting, requests: h.requests, callRequests: h.callRequests, society, no, now: Date.now() });
    if (why) planErr({ state: 'hand', why });
  };
  const r = await undoPayment(sid, actor, society, { no, reason: K.insideWhy(prop), memberWhy: 'double' }, { check, guard });
  return { no, bp: f.p.bp, amount: c2(f.p.amount), copyOf: Q, owes: r.owes || [] };
}

/** Putting an undo back: the payment goes back to Payments to check (rules.reopenUndone). */
const insideBack = {
  facts: async (sid, society, prop, orig) => {
    const p = await data(ref(sid, `payments/${orig.target.payNo}`));
    return { p, orig, recorders: recordersOf(p) };
  },
  plan: (prop, f) => K.insideBackPlan(f.orig, f),
  doneRef: (sid, prop) => ref(sid, `payments/${prop.target.payNo}`),
  isDone: (d, prop) => !!(d && d.insideBack && d.insideBack.prop === prop.no),
  apply: async (sid, actor, society, prop) => db().runTransaction(async (tx) => {
    const no = prop.target.payNo, pRef = ref(sid, `payments/${no}`);
    const [ps, os] = await tx.getAll(pRef, ref(sid, `proposals/${prop.of}`));
    const p = ps.data(), orig = os.data();
    if (p && p.insideBack && p.insideBack.prop === prop.no) fail(P.MADE);
    const plan = K.insideBackPlan(orig, { p });
    if (plan.state !== 'ok') planErr(plan);
    // A top-up of it waiting or counting (topup.topUpHold): never (an undone payment gets none, read here to be sure).
    const at = new Date(), why = `${orig.no} put back (${prop.no})`;
    const back = rules.reopenUndone(p, { name: actor.name, email: actor.approvedByEmail || actor.email }, why, at);
    if (back.error) planErr({ state: 'hand', why: back.error });
    tx.update(pRef, { ...back.update, insideBack: { prop: prop.no, of: orig.no, by: actor.askedBy || actor.name, approvedBy: actor.approvedBy || '', at } });
    tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: at });
    log(sid, actor, 'Payment back to check', `${prop.no} ${no} ${p.bp} ${rand(p.amount)}: ${orig.no} put back; it waits for a check again and counts only when a different admin confirms it`, tx);
    return { no, bp: p.bp };
  }),
};
const askInsideBack = async (sid, orig) => {
  const f = await insideBack.facts(sid, {}, null, orig);
  const plan = insideBack.plan(null, f);
  if (plan.state !== 'ok') return plan;
  return { state: 'ok', target: orig.target, before: P.paySnapshot(f.p), change: { ...orig.change, diff: 0 }, slots: orig.slots || [orig.target.payNo] };
};

P.registerKind('undoInsideCopy', {
  changes: 'money', approvers: 2, defaultOff: true, putBack: true, delta: (plan) => plan.diff, dayAmount: (prop) => c2((prop.change || {}).amount), capAmount: (plan) => plan.amount,
  label: 'Undo a payment whose money is inside another payment',
  clean: K.cleanInside,
  draft: (x) => ({ target: { payNo: x.payNo }, change: { copyOf: x.copyOf, lineKey: x.lineKey }, reason: x.reason }),
  facts: insideFacts,
  build: (draft, f) => (f.p ? { target: { payNo: f.p.no, bp: f.p.bp }, before: P.paySnapshot(f.p),
    change: { ...draft.change, amount: c2(f.p.amount), qAmount: c2(f.q && f.q.amount), d: (f.line && f.line.d) || '' } } : { error: `${draft.target.payNo} was not found.` }),
  // One waiting for the payment, the payment its money is in, and the bank line.
  slots: (prop) => [prop.target.payNo, prop.change.copyOf, `line:${prop.change.lineKey}`],
  plan: K.insidePlan, apply: applyInside,
  evidence: (f, x) => ({ lineKey: x.lineKey, copyOf: x.copyOf, ...(f.line ? { line: { d: f.line.d || '', in: c2(f.line.in), bal: c2(f.line.bal) } } : {}), ...(f.q ? { copyAmount: c2(f.q.amount) } : {}),
    ...(f.p && f.p.robotRead && Number(f.p.robotRead.amount) > 0 ? { slipRead: c2(f.p.robotRead.amount) } : {}) }),
  // B opens P's slip (when there is one) and the bank line.
  // Never B: who recorded or added P, or Q (the security review of #341: Q's evidence is half the proof).
  needSlip: (f) => hasSlip(f.p), needLine: () => true, recorders: (f) => [...new Set([...recordersOf(f.p), ...recordersOf(f.q)])], recorderNames: () => [],
  doneRef: insideBack.doneRef, isDone: (d, prop) => K.undoneBy(d, prop.no), back: { ...insideBack, ask: askInsideBack },
});

/* ---------------- untieSecondLine ---------------- */

/** Everything untieSecondLine checks (morekinds.untiePlan). */
async function untieFacts(sid, society, prop) {
  const t = prop.target || {}, ch = prop.change || {};
  const p = await data(ref(sid, `payments/${t.payNo}`));
  if (!p) return { p: null };
  const [bf, from, kept, batchDoc, boss] = await Promise.all([bankFacts(sid), savedLine(sid, ch.fromKey), savedLine(sid, ch.lineKey), data(batchRef(sid)), robotFor(sid)]);
  const { ties, loose } = bankTies(p.no, bf.deposits, bf.lines, bf.bank), r = recsOf(bf, ch.fromKey);
  return { p, bf, ties, loose, from, keep: kept, fromTies: r.ties, fromDeps: r.deps, batch: ((batchDoc || {}).pays || {})[p.no] || '', boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '' };
}

/** untieSecondLine, made: one save, everything read and checked again in it. */
async function applyUntie(sid, actor, society, prop) {
  const no = prop.target.payNo, X = prop.change.fromKey;
  const f = await untieFacts(sid, society, prop);
  if (!f.p) fail(`${no} was not found.`);
  const xIds = uniq([...f.fromDeps.map((d) => d.id), f.from ? await depositId(f.from) : '']);
  const pRef = ref(sid, `payments/${no}`), depRef = (id) => ref(sid, `deposits/${id}`);
  return db().runTransaction(async (tx) => {
    const [ps, xl, kl, xt, bs, ...ds] = await tx.getAll(pRef, ref(sid, `bankLines/${X}`), ref(sid, `bankLines/${prop.change.lineKey}`), ref(sid, `statementLines/${X}`), batchRef(sid), ...xIds.map(depRef));
    const p = ps.data();
    if (p && K.untieOf(p, prop.no)) fail(P.MADE);
    const again = await tiesAgain(tx, sid, no, f.ties, f.loose, f.bf.bank);
    const from = xl.exists ? { ...xl.data(), key: X } : null, kept = kl.exists ? { ...kl.data(), key: prop.change.lineKey } : null;
    const xTie = xt.exists ? { ...xt.data(), id: X, key: X } : null, xDeps = ds.map((s) => (s.exists ? { ...s.data(), id: s.id } : null)).filter(Boolean);
    const plan = K.untiePlan(prop, { ...f, p, ties: again.ties, loose: again.loose, from, keep: kept, fromTies: xTie ? [xTie] : [], fromDeps: xDeps, batch: ((bs.data() || {}).pays || {})[no] || '' });
    if (plan.state !== 'ok') planErr(plan);
    const at = new Date(), who = { by: actor.askedBy || actor.name, approvedBy: actor.approvedBy || '' };
    if (xTie) tx.delete(ref(sid, `statementLines/${X}`));
    for (const d of xDeps) tx.delete(depRef(d.id));
    const fromWas = { noAuto: from.noAuto || false, noAutoWith: from.noAutoWith || [] };
    tx.update(ref(sid, `bankLines/${X}`), { noAuto: true, noAutoWith: uniq([...(from.noAutoWith || []), no]).slice(-20), untiedFrom: { payNo: no, prop: prop.no, at } });
    const { id: _x, ...tieCopy } = xTie || {};
    const u = { prop: prop.no, key: X, kept: prop.change.lineKey, at, ...who, ...(xTie ? { ties: [tieCopy] } : {}), ...(xDeps.length ? { deposits: xDeps } : {}), fromWas };
    tx.update(pRef, { lineUntied: (p.lineUntied || []).concat([u]).slice(-10) });
    log(sid, actor, 'Payment taken off a second bank line', `${prop.no} ${no} ${p.bp} ${rand(p.amount)}: off bank line ${short(X)} (${plan.from.d}, ${rand(plan.from.in)}), kept on bank line ${short(plan.keep.key)} (${plan.keep.d}). Bank line ${short(X)} is free and never tied again by itself. No money moved`, tx);
    return { no, bp: p.bp, freed: X, kept: plan.keep.key };
  });
}

/** Putting an untie back: the freed line's records come back as they were. */
const untieBack = {
  facts: async (sid, society, prop, orig) => {
    const p = await data(ref(sid, `payments/${orig.target.payNo}`));
    return { p, orig, recorders: recordersOf(p) };
  },
  plan: (prop, f) => K.untieBackPlan(f.orig, { p: f.p }), // a first look; the save reads the line
  doneRef: (sid, prop) => ref(sid, `payments/${prop.target.payNo}`),
  isDone: (d, prop) => !!(d && (d.lineUntied || []).some((x) => x && x.back === prop.no)),
  apply: async (sid, actor, society, prop) => {
    const X = prop.change.fromKey, [bf, xLine, p0] = await Promise.all([bankFacts(sid), savedLine(sid, X), data(ref(sid, `payments/${prop.target.payNo}`))]);
    const kept = ((K.untieOf(p0, prop.of) || {}).deposits || []).map((d) => d.id);
    const xIds = uniq([...kept, ...recsOf(bf, X).deps.map((d) => d.id), ...fitOf(bf, xLine).map((d) => d.id), xLine ? await depositId(xLine) : '']);
    return db().runTransaction(async (tx) => {
      const no = prop.target.payNo, pRef = ref(sid, `payments/${no}`);
      const [ps, os, xt, xl, ...ds] = await tx.getAll(pRef, ref(sid, `proposals/${prop.of}`), ref(sid, `statementLines/${X}`), ref(sid, `bankLines/${X}`), ...xIds.map((id) => ref(sid, `deposits/${id}`)));
      const p = ps.data(), orig = os.data();
      if (p && (p.lineUntied || []).some((x) => x && x.back === prop.no)) fail(P.MADE);
      const line = xl.exists ? xl.data() : null;
      const plan = K.untieBackPlan(orig, { p, fromTie: xt.exists ? xt.data() : null, fromLine: line, fromDeps: ds.map((s) => (s.exists ? { ...s.data(), id: s.id } : null)) });
      if (plan.state !== 'ok') planErr(plan);
      const at = new Date(), u = plan.untie;
      for (const x of u.ties || []) tx.create(ref(sid, `statementLines/${X}`), x);
      for (const d of u.deposits || []) tx.create(ref(sid, `deposits/${d.id}`), d);
      if (line) tx.update(ref(sid, `bankLines/${X}`), { noAuto: (u.fromWas || {}).noAuto || false, noAutoWith: (u.fromWas || {}).noAutoWith || [], untiedFrom: null });
      tx.update(pRef, { lineUntied: (p.lineUntied || []).map((x) => (x && x.prop === orig.no ? { ...x, back: prop.no, backBy: actor.name, backAt: at } : x)) });
      tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: at });
      log(sid, actor, 'Payment tied to its second bank line again', `${prop.no} ${no} ${p.bp}: ${orig.no} put back, bank line ${short(X)} holds it again. No money moved`, tx);
      return { no, key: X };
    });
  },
};
const askUntieBack = async (sid, orig) => {
  const f = await untieBack.facts(sid, {}, null, orig);
  const plan = untieBack.plan(null, f);
  if (plan.state !== 'ok') return plan;
  return { state: 'ok', target: orig.target, before: P.paySnapshot(f.p), change: { ...orig.change, diff: 0 }, slots: orig.slots || [orig.target.payNo] };
};

P.registerKind('untieSecondLine', {
  changes: 'records', approvers: 2, defaultOff: true, putBack: true, noDayCap: true, delta: () => 0, dayAmount: () => 0, capAmount: () => 0,
  label: 'Take a payment off its second bank line',
  clean: K.cleanUntie, draft: (x) => ({ target: { payNo: x.payNo }, change: { fromKey: x.fromKey, lineKey: x.lineKey }, reason: x.reason }), facts: untieFacts,
  build: (draft, f) => (f.p ? { target: { payNo: f.p.no, bp: f.p.bp }, before: P.paySnapshot(f.p), change: { ...draft.change, amount: c2(f.p.amount), fromD: (f.from && f.from.d) || '', toD: (f.keep && f.keep.d) || '' } }
    : { error: `${draft.target.payNo} was not found.` }),
  slots: (prop) => [prop.target.payNo, `line:${prop.change.lineKey}`, `line:${prop.change.fromKey}`],
  plan: K.untiePlan, apply: applyUntie,
  evidence: (f, x) => ({ lineKey: x.lineKey, fromKey: x.fromKey, ...(f.keep ? { line: { d: f.keep.d || '', in: c2(f.keep.in), bal: c2(f.keep.bal) } } : {}), ...(f.from ? { from: { d: f.from.d || '', in: c2(f.from.in), bal: c2(f.from.bal) } } : {}) }),
  // B opens both bank lines (proposals.confirmBlock: change.fromKey is the line to free), and the slip when there is one.
  needSlip: (f) => hasSlip(f.p), needLine: () => true, recorders: (f) => recordersOf(f.p), recorderNames: () => [],
  doneRef: untieBack.doneRef, isDone: (d, prop) => !!K.untieOf(d, prop.no), back: { ...untieBack, ask: askUntieBack },
});

/* ---------------- setPaidDate ---------------- */

/** Everything setPaidDate checks (morekinds.paidDatePlan). */
async function dateFacts(sid, society, prop) {
  const t = prop.target || {}, ch = prop.change || {};
  const p = await data(ref(sid, `payments/${t.payNo}`));
  if (!p) return { p: null };
  const [bf, line, calls, payEntry, boss] = await Promise.all([bankFacts(sid), savedLine(sid, ch.lineKey), allCalls(sid), data(ledger.ledgerRef(sid, ledger.payEntryId(p.no, ledger.payRound(p)))), robotFor(sid)]);
  const { ties, loose } = bankTies(p.no, bf.deposits, bf.lines, bf.bank);
  return { p, bf, ties, loose, line, calls, payEntry, boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '', now: Date.now() };
}

/** The paid date and its R0 correction entry, in one save (as adminsuper.fixPaidDate). */
function writeDate(tx, sid, actor, p, { to, was, reason, entry, extra }) {
  const at = new Date();
  tx.update(ref(sid, `payments/${p.no}`), { paidOn: to, fixes: keep(p.fixes, { what: 'paid date', was, now: to, reason, by: actor.name, byEmail: actor.approvedByEmail || actor.email, at }), ...extra(at) });
  const c = ledger.paidDateCorrection(p, entry.id, { day: to, was: entry.day || was, reason, by: actor.name, byEmail: actor.approvedByEmail || actor.email, at });
  tx.create(ledger.ledgerRef(sid, c.id), c);
  return { at, correction: c.id };
}

async function applyDate(sid, actor, society, prop) {
  const no = prop.target.payNo;
  const f = await dateFacts(sid, society, prop);
  if (!f.p) fail(`${no} was not found.`);
  return db().runTransaction(async (tx) => {
    const ps = await tx.get(ref(sid, `payments/${no}`)), p = ps.data();
    if (p && K.dateFixOf(p, prop.no)) fail(P.MADE);
    const eid = ledger.payEntryId(no, ledger.payRound(p));
    const key = prop.change.lineKey || '';
    const [es, ls] = await tx.getAll(ledger.ledgerRef(sid, eid), ...(key ? [ref(sid, `bankLines/${key}`)] : []));
    const again = await tiesAgain(tx, sid, no, f.ties, f.loose, f.bf.bank);
    const plan = K.paidDatePlan(prop, { ...f, p, ties: again.ties, loose: again.loose, line: key && ls && ls.exists ? { ...ls.data(), key } : null, payEntry: es.exists ? es.data() : null, now: Date.now() });
    if (plan.state !== 'ok') planErr(plan);
    const why = `the ${plan.source === 'line' ? `bank line ${short(prop.change.lineKey)}` : 'slip'} is ${plan.now} (${prop.no})`;
    const w = writeDate(tx, sid, actor, p, { to: plan.now, was: plan.was, reason: why, entry: { id: eid, day: es.data().day },
      extra: (at) => ({ dateFixes: (p.dateFixes || []).concat([{ prop: prop.no, was: plan.was, now: plan.now, source: plan.source, at, by: actor.askedBy || actor.name, approvedBy: actor.approvedBy || '' }]).slice(-10) }) });
    log(sid, actor, 'Corrected the paid date of a payment', `${prop.no} ${no} ${p.bp}: ${plan.was} to ${plan.now}, the date of its ${plan.source === 'line' ? `bank line ${short(prop.change.lineKey)}` : 'slip'}, Claude's proposal (a correction entry of R0 was added to the ledger)`, tx);
    return { no, bp: p.bp, was: plan.was, now: plan.now, correction: w.correction };
  });
}

/** Putting a date back: the old date and another R0 correction entry. */
const dateBack = {
  facts: async (sid, society, prop, orig) => {
    const p = await data(ref(sid, `payments/${orig.target.payNo}`));
    const payEntry = p ? await data(ledger.ledgerRef(sid, ledger.payEntryId(p.no, ledger.payRound(p)))) : null;
    return { p, orig, payEntry, recorders: recordersOf(p) };
  },
  plan: (prop, f) => K.paidDateBackPlan(f.orig, f),
  doneRef: (sid, prop) => ref(sid, `payments/${prop.target.payNo}`),
  isDone: (d, prop) => !!(d && (d.dateFixes || []).some((x) => x && x.back === prop.no)),
  apply: async (sid, actor, society, prop) => db().runTransaction(async (tx) => {
    const no = prop.target.payNo, [ps, os] = await tx.getAll(ref(sid, `payments/${no}`), ref(sid, `proposals/${prop.of}`));
    const p = ps.data(), orig = os.data();
    if (p && (p.dateFixes || []).some((x) => x && x.back === prop.no)) fail(P.MADE);
    const eid = ledger.payEntryId(no, ledger.payRound(p)), es = await tx.get(ledger.ledgerRef(sid, eid));
    const plan = K.paidDateBackPlan(orig, { p, payEntry: es.exists ? es.data() : null });
    if (plan.state !== 'ok') planErr(plan);
    const fx = plan.fix;
    writeDate(tx, sid, actor, p, { to: fx.was, was: fx.now, reason: `${orig.no} put back (${prop.no})`, entry: { id: eid, day: es.data().day },
      extra: (at) => ({ dateFixes: (p.dateFixes || []).map((x) => (x && x.prop === orig.no ? { ...x, back: prop.no, backBy: actor.name, backAt: at } : x)) }) });
    tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: new Date() });
    log(sid, actor, 'Corrected the paid date of a payment', `${prop.no} ${no} ${p.bp}: ${fx.now} back to ${fx.was} (${orig.no} put back; a correction entry of R0 was added to the ledger)`, tx);
    return { no, was: fx.now, now: fx.was };
  }),
};
const askDateBack = async (sid, orig) => {
  const f = await dateBack.facts(sid, {}, null, orig);
  const plan = dateBack.plan(null, f);
  if (plan.state !== 'ok') return plan;
  return { state: 'ok', target: orig.target, before: P.paySnapshot(f.p), change: { ...orig.change, diff: 0 }, slots: orig.slots || [orig.target.payNo] };
};

P.registerKind('setPaidDate', {
  changes: 'records', approvers: 2, defaultOff: true, putBack: true, noDayCap: true, delta: () => 0, dayAmount: () => 0, capAmount: () => 0,
  label: 'Set a payment\'s paid date to its bank line or slip',
  clean: K.cleanPaidDate, draft: (x) => ({ target: { payNo: x.payNo }, change: { date: x.date, ...(x.lineKey ? { lineKey: x.lineKey } : {}) }, reason: x.reason }), facts: dateFacts,
  build: (draft, f) => (f.p ? { target: { payNo: f.p.no, bp: f.p.bp }, before: P.paySnapshot(f.p), change: { ...draft.change, amount: c2(f.p.amount), was: String(f.p.paidOn || '') } }
    : { error: `${draft.target.payNo} was not found.` }),
  slots: (prop) => [prop.target.payNo],
  plan: K.paidDatePlan, apply: applyDate,
  evidence: (f, x) => ({ date: x.date, ...(x.lineKey ? { lineKey: x.lineKey } : {}), ...(f.line ? { line: { d: f.line.d || '', in: c2(f.line.in), bal: c2(f.line.bal) } } : {}),
    ...(f.p && !x.lineKey ? { slipDate: K.slipDate(f.p) } : {}) }),
  // B opens the bank line, or the slip when the date is the slip's.
  needSlip: (f) => hasSlip(f.p), needLine: (prop) => !!(prop.change || {}).lineKey, recorders: (f) => recordersOf(f.p), recorderNames: () => [],
  doneRef: dateBack.doneRef, isDone: (d, prop) => !!K.dateFixOf(d, prop.no), back: { ...dateBack, ask: askDateBack },
});

/* ---------------- the candidates Claude reads (numbers only) ---------------- */

const PAY_FIELDS = ['no', 'bp', 'amount', 'status', 'paidOn', 'receivedAt', 'topUpOf', 'topUps', 'topUpOpen', 'fileHash', 'file', 'archived', 'robotRead', 'proofRead', 'plan', 'boost', 'early', 'earlyDone', 'applied'];
/** adminProposals { op: 'candidates', what: 'insides' | 'unties' | 'dates' } (read only, numbers only). */
export async function moreCandidates(sid, what) {
  const bf = await bankFacts(sid);
  const pays = await ledger.keptData(`${S(sid)}/payments`, 'morekinds-confirmed', ledger.only(db().collection(`${S(sid)}/payments`).where('status', '==', 'confirmed'), PAY_FIELDS), 'no', 'payments');
  const lines = new Map(bf.bank.lines.map((l) => [l.key, l]));
  const tiesOf = tieIndex(bf.deposits, bf.lines, bf.bank), lineOf = (k) => lines.get(k) || null; // 2.88.2: the records gone through once
  if (what === 'insides') return { what, list: K.insideHints({ pays, tiesOf, lineOf, free: freeLines(bf) }) };
  if (what === 'unties') return { what, list: K.untieHints({ pays, tiesOf, lineOf, recsOf: (k) => recsOf(bf, k) }) };
  return { what: 'dates', list: K.dateHints({ pays, tiesOf, lineOf, calls: await allCalls(sid) }) };
}
