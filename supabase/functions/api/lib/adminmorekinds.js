// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.1, "More by-hand fixes as Claude's proposals": the kind setPaidDate of Claude's proposals (the rules are in morekinds.js),
// registered with the 2.84.0 machinery (proposals.js, adminproposals.js): a switch that starts off, switching itself off, two different
// admins (A accepts; B opens the evidence, then confirms; never A, never the admin Claude works for, never who recorded the payment,
// never their own membership), one waiting proposal a payment, putting it back within 30 days, the activity log (numbers only) and
// This week.
//   setPaidDate     made: in one save, the payment's paid date and an R0 correction entry in the ledger (ledger.paidDateCorrection, as
//                   adminsuper.fixPaidDate), the change kept on the payment (dateFixes). Records only. Put back: the old date and another
//                   correction entry.
// 2.91.7 (the owner, 26 Dec 2026, "tools that do the same job? ... use one"): undoInsideCopy (the normal undo of a payment counted twice
// does it) and untieSecondLine (Put back on This statement does it) are retired; none was ever made (proposals.js RETIRED_KINDS).
import { db, fail } from './core.js';
import { log } from './adminauth.js';
import * as ledger from './ledger.js';
import * as P from './proposals.js';
import * as K from './morekinds.js';
import { robotFor } from './robot.js';
import { AFTER } from './propeffect.js';
import { bankTies, hasSlip, tieIndex } from './topup.js';
import { bankFacts, savedLine, tiesAgain } from './adminbanktools.js';

const S = (sid) => `societies/${sid}`;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
const data = async (r) => (await r.get()).data() || null;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const short = (k) => String(k || '').slice(0, 7);
const keep = (list, entry) => (Array.isArray(list) ? list : []).concat([entry]).slice(-20);
/** A plan that is not ok, thrown so adminproposals.made marks it out of date (stale) or says why it cannot be made (hand). */
const planErr = (plan) => { const e = new Error(plan.why); e.plan = plan.state; throw e; };
/** Who recorded or added the payment (as adminproposals.recordersOf and claim.js): never B. */
const recordersOf = (p) => [p && p.recordedBy, p && p.proofAddedByEmail, p && p.payLinkBy && p.payLinkBy.byEmail].filter(Boolean);
const allCalls = (sid) => db().collection(`${S(sid)}/calls`).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() })));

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
  bankAfter: (sid, prop, plan, f) => (d) => AFTER.paidDate(d, { p: f.p, to: plan.now, was: plan.was }), // 2.105.0
  doneRef: dateBack.doneRef, isDone: (d, prop) => !!K.dateFixOf(d, prop.no), back: { ...dateBack, ask: askDateBack },
});

/* ---------------- the candidates Claude reads (numbers only) ---------------- */

const PAY_FIELDS = ['no', 'bp', 'amount', 'status', 'paidOn', 'receivedAt', 'topUpOf', 'topUps', 'topUpOpen', 'fileHash', 'file', 'archived', 'robotRead', 'proofRead', 'plan', 'boost', 'early', 'earlyDone', 'applied'];
/** adminProposals { op: 'candidates', what: 'dates' } (read only, numbers only). 2.91.7: insides and unties are retired. */
export async function moreCandidates(sid, what) {
  const bf = await bankFacts(sid);
  const pays = await ledger.keptData(`${S(sid)}/payments`, 'morekinds-confirmed', ledger.only(db().collection(`${S(sid)}/payments`).where('status', '==', 'confirmed'), PAY_FIELDS), 'no', 'payments');
  const lines = new Map(bf.bank.lines.map((l) => [l.key, l]));
  const tiesOf = tieIndex(bf.deposits, bf.lines, bf.bank), lineOf = (k) => lines.get(k) || null; // 2.88.2: the records gone through once
  return { what: 'dates', list: K.dateHints({ pays, tiesOf, lineOf, calls: await allCalls(sid) }) };
}
