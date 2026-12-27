// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.86.0, "Move a payment to its own bank line": the kind moveToLine of Claude's proposals (the rules are in linemove.js), registered with
// the 2.84.0 machinery (proposals.js, adminproposals.js): the caps (the payment's amount counts in the R500 and the R2,000 a day), a switch
// that starts off (a super admin switches the kind on), switching itself off, two different admins (A accepts; B opens the old bank line,
// the new bank line and the slip when there is one, then confirms; never A, never the admin Claude works for, never who recorded the
// payment, never their own membership), putting it back within 30 days, the activity log and This week.
//   made     in one save, everything checked again in it: the old line's records of the payment go (its statement line record, a deposit
//            recorded from it), a copy of each is kept on the payment (lineMoves), the new line gets a statement line record of the
//            payment (how 'moved', with the proposal), and the old line is marked so the app never ties it to that payment by itself
//            again (noAuto, as Put back does). No money moves: no ledger entry, no credit, no hold, the payment's amount and dates stay.
//   old line the review of #335 (medium): a free old line may still be money added by hand. When it fits money that member's admin
//            added by hand (linemove.nextTie) and tieHandMoney's own rule holds for it (banktools.handTiePlan, read in the same save), it
//            is tied to that money in the same save (handTie with the move, private/handTies): no separate tieHandMoney step. Otherwise it
//            keeps movedOff, and recording it is refused while the move can be put back (linemove.movedOffStop, adminpay.js).
//   put back the new line's record goes, the old line's records come back as they were, its noAuto as it was, and a hand tie this move
//            made is taken off. The review of #335 (high): refused when the old line was recorded or tied since (every deposit that may
//            be it is read in the save: kept on the move, depositId, line key, date and amount).
import { db, fail } from './core.js';
import { log } from './adminauth.js';
import * as ledger from './ledger.js';
import * as P from './proposals.js';
import * as M from './linemove.js';
import { robotFor } from './robot.js';
import { AFTER } from './propeffect.js';
import { bankTies, bankRecords, hasSlip, tieIndex } from './topup.js';
import { depositId } from './banklines.js';
import { rand } from './fmt.js';
import { bankFacts, ownersOf, creditsOf, changesOf, peopleOf, savedLine, memberPays, tiesAgain, provedOf, looseOf } from './adminbanktools.js';
import { handTiePlan } from './banktools.js';

const S = (sid) => `societies/${sid}`;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
const data = async (r) => (await r.get()).data() || null;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const short = (k) => String(k || '').slice(0, 7);
const handRef = (sid) => ref(sid, 'private/handTies');
const batchRef = (sid) => ref(sid, 'private/cashBatchPays');
/** A plan that is not ok, thrown so adminproposals.made marks it out of date (stale) or says why it cannot be made (hand). */
const planErr = (plan) => { const e = new Error(plan.why); e.plan = plan.state; throw e; };
/** Who recorded or added what it corrects (as adminproposals.recordersOf and claim.js): never B. */
const recordersOf = (p) => [p && p.recordedBy, p && p.proofAddedByEmail, p && p.payLinkBy && p.payLinkBy.byEmail].filter(Boolean);
const uniq = (xs) => [...new Set(xs.filter(Boolean))];

/** The records that are this bank line: its statement line record (with id) and the deposits Bank vs app reads as it (depositKeys). */
function recsOf(bf, key) {
  return { ties: bf.lines.filter((l) => (l.id || l.key) === key), deps: bf.deposits.filter((d) => (d.lineKey || bf.bank.depKey.get(d.id)) === key) };
}
/** Deposits added by hand with no line key, of this line's day and money, that Bank vs app did not match to any line. */
const fitOf = (bf, line) => (line ? bf.deposits.filter((d) => d && !d.lineKey && !M.fromStatement(d.id) && !bf.bank.depKey.has(d.id) && d.date === line.d && c2(d.amount) === c2(line.in)) : []);

/** Everything moveToLine checks (linemove.movePlan). */
async function moveFacts(sid, society, prop) {
  const t = prop.target || {}, ch = prop.change || {};
  const p = await data(ref(sid, `payments/${t.payNo}`));
  if (!p) return { p: null };
  const [member, mine, bf, from, to, batchDoc, boss, roster, handTies] = await Promise.all([
    data(ref(sid, `members/${p.bp}`)), memberPays(sid, p.bp), bankFacts(sid), savedLine(sid, ch.fromKey), savedLine(sid, ch.lineKey),
    data(batchRef(sid)), robotFor(sid), data(ref(sid, 'stats/roster')), data(handRef(sid)).then((x) => (x && x.ties) || {}),
  ]);
  const { ties, loose } = bankTies(p.no, bf.deposits, bf.lines, bf.bank);
  const fromR = recsOf(bf, ch.fromKey), toR = recsOf(bf, ch.lineKey), fitDeps = fitOf(bf, to);
  const named = uniq([...toR.ties.flatMap((x) => x.payNos || []), ...toR.deps.map((d) => d.payNo), ...fitDeps.map((d) => d.payNo)]);
  const { byKey, loose: allLoose } = bankRecords(bf.deposits, bf.lines, bf.bank);
  const tied = new Set([...[...byKey.values()].flatMap((x) => x.nos), ...allLoose.flatMap((x) => x.nos)]);
  const [owners, credits, changes] = await Promise.all([ownersOf(sid, named), member ? creditsOf(sid, member) : [], changesOf(sid, p.bp)]);
  return { p, member, payments: mine, tied, ties, loose, bank: bf.bank, bf, from, fromTies: fromR.ties, fromDeps: fromR.deps, to, toTie: toR.ties[0] || null, toDeps: toR.deps, fitDeps,
    owners, people: peopleOf(roster), batch: ((batchDoc || {}).pays || {})[p.no] || '', credits, changes, handTies,
    boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '' };
}

/**
 * The old line's hand money, checked in the move's save with tieHandMoney's own rule (banktools.handTiePlan), as if the line were already
 * free (its records go in this save): the ledger entry, the member's credit lines and credit changes read again, the hand ties as the save
 * reads them (next: linemove.nextTie's hint, from the plan), the payments with no bank line and deposits added by hand that fit it. Returns { tie: { entry, amount, day } } or { why }.
 */
async function handTieOf(sid, tx, { prop, p, member, from, handTies, f, next }) {
  if (!next || !member) return { tie: null, why: '' };
  const le = await tx.get(ledger.ledgerRef(sid, next.entry));
  const [credits, changes] = await Promise.all([creditsOf(sid, member), changesOf(sid, p.bp)]);
  const hp = handTiePlan({ no: prop.no, target: { bp: p.bp }, change: { entry: next.entry, lineKey: from.key } }, {
    member, credit: credits.find((c) => c.entry === next.entry) || null, credits, changes, ledgerEntry: le.exists ? le.data() : null,
    line: from, lineTie: null, lineDeps: [], handTies, proved: provedOf(member, credits, f.bf.lines, f.payments), people: f.people,
    ...looseOf(f.bf, f.payments, from), boss: f.boss });
  return hp.state === 'ok' ? { tie: { entry: next.entry, amount: hp.amount, day: hp.day }, why: '' } : { tie: null, why: hp.why };
}

/** moveToLine, made: one save, everything read and checked again in it. */
async function applyMove(sid, actor, society, prop) {
  const no = prop.target.payNo, X = prop.change.fromKey, Y = prop.change.lineKey;
  const f = await moveFacts(sid, society, prop);
  if (!f.p) fail(`${no} was not found.`);
  const [oldX, oldY] = await Promise.all([f.from ? depositId(f.from) : '', f.to ? depositId(f.to) : '']);
  // The deposits each side may have, read again in the save: the ones found before, and the id a recording from the line would get.
  const xIds = uniq([...f.fromDeps.map((d) => d.id), oldX]), yIds = uniq([...f.toDeps.map((d) => d.id), oldY]), fitIds = f.fitDeps.map((d) => d.id);
  const named = Object.keys(f.owners), others = f.payments.filter((x) => x.no !== no).map((x) => x.no);
  const pRef = ref(sid, `payments/${no}`), tieRef = (k) => ref(sid, `statementLines/${k}`), lineRef = (k) => ref(sid, `bankLines/${k}`), depRef = (id) => ref(sid, `deposits/${id}`);
  return db().runTransaction(async (tx) => {
    const head = await tx.getAll(pRef, ref(sid, `members/${f.p.bp}`), lineRef(X), lineRef(Y), tieRef(X), tieRef(Y), batchRef(sid), handRef(sid));
    const [ps, ms, xl, yl, xt, yt, bs, hs] = head;
    const p = ps.data();
    if (p && M.moveOf(p, prop.no)) fail(P.MADE);
    const refs = [...xIds.map(depRef), ...yIds.map(depRef), ...fitIds.map(depRef), ...named.map((n) => ref(sid, `payments/${n}`)), ...others.map((n) => ref(sid, `payments/${n}`))];
    const rest = refs.length ? await tx.getAll(...refs) : [];
    const at0 = (i) => (rest[i].exists ? { ...rest[i].data(), id: rest[i].id } : null);
    const xDeps = xIds.map((id, i) => at0(i)).filter(Boolean), yDeps = yIds.map((id, i) => at0(xIds.length + i)).filter(Boolean);
    const fitDeps = fitIds.map((id, i) => at0(xIds.length + yIds.length + i)).filter(Boolean);
    const base = xIds.length + yIds.length + fitIds.length;
    const owners = {};
    named.forEach((n, i) => { const s = rest[base + i]; if (s.exists) owners[n] = { bp: s.data().bp, status: s.data().status, amount: Number(s.data().amount || 0), topUpOf: s.data().topUpOf || '' }; });
    const payments = others.map((n, i) => rest[base + named.length + i].data()).filter(Boolean);
    const again = await tiesAgain(tx, sid, no, f.ties, f.loose, f.bank);
    const from = xl.exists ? { ...xl.data(), key: X } : null, to = yl.exists ? { ...yl.data(), key: Y } : null;
    const xTie = xt.exists ? { ...xt.data(), id: X, key: X } : null, yTie = yt.exists ? { ...yt.data(), id: Y, key: Y } : null;
    // An old deposit of the new line with a status or payment it did not have before (a recording made meanwhile) holds it too.
    const plan = M.movePlan(prop, { ...f, p, member: ms.data() || null, ties: again.ties, loose: again.loose, from, to, fromTies: xTie ? [xTie] : [], fromDeps: xDeps,
      toTie: yTie, toDeps: yDeps, fitDeps, owners, payments: [p, ...payments], batch: ((bs.data() || {}).pays || {})[no] || '', handTies: (hs.data() || {}).ties || {} });
    if (plan.state !== 'ok') planErr(plan);
    // The review of #335: the old line fits money added by hand: tied to it here when tieHandMoney's own rule holds, read in this save.
    const handTies = (hs.data() || {}).ties || {};
    const hand = plan.next ? await handTieOf(sid, tx, { prop, p, member: ms.data() || null, from, handTies, f, next: plan.next }) : { tie: null, why: '' };
    const at = new Date(), who = { by: actor.askedBy || actor.name, approvedBy: actor.approvedBy || '' };
    // The old line: every record of this payment goes (kept on the payment), so it is free and never counted twice.
    if (xTie) tx.delete(tieRef(X));
    for (const d of xDeps) tx.delete(depRef(d.id));
    const fromWas = { noAuto: from.noAuto || false, noAutoWith: from.noAutoWith || [] };
    tx.update(lineRef(X), { noAuto: true, noAutoWith: uniq([...(from.noAutoWith || []), no]).slice(-20), movedOff: { payNo: no, to: Y, prop: prop.no, at },
      ...(hand.tie ? { handTie: { entry: hand.tie.entry, bp: p.bp, amount: hand.tie.amount, day: hand.tie.day, prop: prop.no, move: no, by: who.by, approvedBy: who.approvedBy, at } } : {}) });
    if (hand.tie) tx.set(handRef(sid), { ...(hs.data() || {}), ties: { ...handTies, [hand.tie.entry]: { key: X, prop: prop.no, at } } });
    // The new line: the payment's record, as two admins tie one (adminbankgap tieLines), with the proposal that made it.
    tx.create(tieRef(Y), { key: Y, d: to.d, desc: to.desc || '', amount: Number(to.in), payNos: [no], bp: p.bp, how: 'moved', prop: prop.no, movedFrom: X,
      // 2.88.1: a cash deposit line up to R10 more (linemove.MOVE_CASH_EXTRA): the extra is the deposit fee the society keeps (bankgap reads it).
      ...(plan.fee > 0 ? { keptFee: plan.fee } : {}),
      note: `Moved from bank line ${short(X)} by ${who.by}, approved by ${who.approvedBy || who.by} (${prop.no})${plan.fee > 0 ? `; ${rand(plan.fee)} more is the cash deposit fee, kept by the society` : ''}`.slice(0, 160), by: actor.name, byEmail: actor.approvedByEmail || actor.email, approvedBy: who.approvedBy, at });
    if (to.suggest) tx.update(lineRef(Y), { suggest: null }); // a suggestion for this same payment (any other stops it: heldBy)
    const { id: _x, ...tieCopy } = xTie || {};
    const move = { prop: prop.no, from: X, to: Y, at, ...who, ...(xTie ? { ties: [tieCopy] } : {}), ...(xDeps.length ? { deposits: xDeps } : {}), fromWas, ...(hand.tie ? { handTie: hand.tie } : {}) };
    tx.update(pRef, { lineMoves: (p.lineMoves || []).concat([move]).slice(-10) });
    log(sid, actor, 'Payment moved to its own bank line', `${prop.no} ${no} ${p.bp} ${rand(p.amount)}: from bank line ${short(X)} (${plan.from.d}) to bank line ${short(Y)} (${plan.to.d}), Claude's proposal. `
      + (plan.fee > 0 ? `Bank line ${short(Y)} is ${rand(plan.to.in)}: ${rand(plan.fee)} is the cash deposit fee, kept by the society. ` : '')
      + (hand.tie ? `Bank line ${short(X)} is tied to ${rand(hand.tie.amount)} added by hand on ${hand.tie.day} in the same save (no tieHandMoney step needed)`
        : `Bank line ${short(X)} is free but cannot be recorded for ${P.PUT_BACK_DAYS} days: tie it to the right money (two admins), or put the move back${hand.why ? ` (not tied to the money added by hand: ${hand.why})` : ''}`) + '. No money moved', tx);
    return { no, bp: p.bp, from: X, to: Y, ...(hand.tie ? { tied: hand.tie } : { held: { days: P.PUT_BACK_DAYS, ...(hand.why ? { why: hand.why } : {}) } }) };
  });
}

/** Putting a move back: the new line's record goes, the old line's records come back as they were. */
const moveBack = {
  facts: async (sid, society, prop, orig) => {
    const p = await data(ref(sid, `payments/${orig.target.payNo}`));
    return { p, orig, recorders: recordersOf(p) };
  },
  plan: (prop, f) => {
    const move = f.p ? M.moveOf(f.p, f.orig.no) : null;
    return M.moveBackPlan(f.orig, { p: f.p, toTie: move ? { prop: f.orig.no, payNos: [f.p.no] } : null }); // a first look; the save reads the lines
  },
  doneRef: (sid, prop) => ref(sid, `payments/${prop.target.payNo}`),
  isDone: (d, prop) => !!(d && (d.lineMoves || []).some((x) => x && x.back === prop.no)),
  apply: async (sid, actor, society, prop) => {
    // The review of #335 (high): every deposit that may be the old line now, found before the save and read again in it.
    const X = prop.change.fromKey, [bf, xLine, p0] = await Promise.all([bankFacts(sid), savedLine(sid, X), data(ref(sid, `payments/${prop.target.payNo}`))]);
    const kept = ((M.moveOf(p0, prop.of) || {}).deposits || []).map((d) => d.id);
    const xIds = uniq([...kept, ...recsOf(bf, X).deps.map((d) => d.id), ...fitOf(bf, xLine).map((d) => d.id), xLine ? await depositId(xLine) : '']);
    return db().runTransaction(async (tx) => {
      const no = prop.target.payNo, pRef = ref(sid, `payments/${no}`);
      const [ps, os, hs] = await tx.getAll(pRef, ref(sid, `proposals/${prop.of}`), handRef(sid));
      const p = ps.data(), orig = os.data();
      if (p && (p.lineMoves || []).some((x) => x && x.back === prop.no)) fail(P.MADE);
      const move = M.moveOf(p, orig.no) || { from: orig.change.fromKey, to: orig.change.lineKey, deposits: [], ties: [] };
      const deps = move.deposits || [], ties = move.ties || [];
      const snaps = await tx.getAll(ref(sid, `statementLines/${move.to}`), ref(sid, `statementLines/${move.from}`), ref(sid, `bankLines/${move.from}`), ...xIds.map((id) => ref(sid, `deposits/${id}`)));
      const [yt, xt, xl, ...ds] = snaps;
      const line = xl.exists ? xl.data() : null;
      const plan = M.moveBackPlan(orig, { p, toTie: yt.exists ? yt.data() : null, fromTie: xt.exists ? xt.data() : null, fromLine: line,
        fromDeps: ds.map((s) => (s.exists ? { ...s.data(), id: s.id } : null)) });
      if (plan.state !== 'ok') planErr(plan);
      const at = new Date();
      tx.delete(ref(sid, `statementLines/${move.to}`));
      for (const x of ties) tx.create(ref(sid, `statementLines/${move.from}`), x);
      for (const d of deps) tx.create(ref(sid, `deposits/${d.id}`), d); // as it was (a deposit record keeps its own id)
      // A hand tie this move made on the old line is taken off with it (its money is the old line's payment's again).
      const mine = !!(line && line.handTie && line.handTie.prop === orig.no);
      if (mine) {
        const hts = { ...((hs.data() || {}).ties || {}) };
        if (hts[line.handTie.entry] && hts[line.handTie.entry].prop === orig.no) delete hts[line.handTie.entry];
        tx.set(handRef(sid), { ...(hs.data() || {}), ties: hts });
      }
      if (line) tx.update(ref(sid, `bankLines/${move.from}`), { noAuto: (move.fromWas || {}).noAuto || false, noAutoWith: (move.fromWas || {}).noAutoWith || [], movedOff: null,
        ...(mine ? { handTie: null, handTiedBefore: (line.handTiedBefore || []).concat([{ ...line.handTie, back: prop.no, backBy: actor.name, backAt: at }]).slice(-5) } : {}) });
      tx.update(pRef, { lineMoves: (p.lineMoves || []).map((x) => (x && x.prop === orig.no ? { ...x, back: prop.no, backBy: actor.name, backAt: at } : x)) });
      tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: at });
      log(sid, actor, 'Payment moved back to its first bank line', `${prop.no} ${no} ${p.bp}: ${orig.no} put back, from bank line ${short(move.to)} to bank line ${short(move.from)} again${mine ? ', untied from the money added by hand' : ''}. No money moved`, tx);
      return { no, from: move.to, to: move.from };
    });
  },
};

/** What a put-back asks (adminProposalPutBack): the same target, the payment as it is now, the same lines. */
const askBack = async (sid, orig) => {
  const f = await moveBack.facts(sid, {}, null, orig);
  const plan = moveBack.plan(null, f);
  if (plan.state !== 'ok') return plan;
  return { state: 'ok', target: orig.target, before: P.paySnapshot(f.p), change: { ...orig.change, diff: 0 }, slots: orig.slots || [orig.payNo] };
};

P.registerKind('moveToLine', {
  changes: 'records', approvers: 2, defaultOff: true, putBack: true, delta: () => 0, dayAmount: (prop) => c2((prop.change || {}).amount), capAmount: (plan) => plan.amount,
  label: 'Move a payment to its own bank line',
  clean: M.cleanMove, draft: (x) => ({ target: { payNo: x.payNo }, change: { fromKey: x.fromKey, lineKey: x.lineKey }, reason: x.reason }), facts: moveFacts,
  build: (draft, f) => (f.p ? { target: { payNo: f.p.no, bp: f.p.bp }, before: P.paySnapshot(f.p), change: { ...draft.change, amount: c2(f.p.amount), fromD: (f.from && f.from.d) || '', toD: (f.to && f.to.d) || '', ...(f.to && M.moveExtra(f.to, f.p.amount) > 0 ? { fee: M.moveExtra(f.to, f.p.amount) } : {}) } }
    : { error: `${draft.target.payNo} was not found.` }),
  // One waiting a payment, and one a bank line (the new one, and the old one: another tool may want it once it is free).
  slots: (prop) => [prop.target.payNo, `line:${prop.change.lineKey}`, `line:${prop.change.fromKey}`],
  plan: M.movePlan, apply: applyMove,
  evidence: (f, x) => ({ lineKey: x.lineKey, fromKey: x.fromKey, ...(f.to ? { line: { d: f.to.d || '', in: c2(f.to.in), bal: c2(f.to.bal) } } : {}), ...(f.from ? { from: { d: f.from.d || '', in: c2(f.from.in), bal: c2(f.from.bal) } } : {}),
    ...(f.p && f.p.robotRead && Number(f.p.robotRead.amount) > 0 ? { slipRead: c2(f.p.robotRead.amount) } : {}) }),
  // B opens both bank lines (proposals.confirmBlock: change.fromKey), and the slip when there is one.
  needSlip: (f) => hasSlip(f.p), recorders: (f) => recordersOf(f.p), recorderNames: () => [],
  // 2.105.0: the old line may be tied to money added by hand in the same save, by the save's own rule (handTieOf).
  bankAfter: async (sid, prop, plan, f) => {
    const { tie } = await handTieOf(sid, { get: (r) => r.get() }, { prop, p: f.p, member: f.member, from: f.from, handTies: f.handTies, f, next: plan.next });
    return (d) => AFTER.moved(d, { p: f.p, from: f.from, to: f.to, fee: plan.fee, tie, deposits: f.fromDeps.map((x) => x.id) });
  },
  doneRef: moveBack.doneRef, isDone: (d, prop) => !!M.moveOf(d, prop.no), back: { ...moveBack, ask: askBack },
});

/**
 * Read only, numbers only (adminProposals { op: 'candidates', what: 'moves' }): confirmed payments on one bank line alone, more than 3
 * days from their own dates, with exactly one free line of their money naming them within 3 days (linemove.moveHints).
 */
const PAY_FIELDS = ['no', 'bp', 'amount', 'status', 'paidOn', 'topUpOf', 'robotRead', 'proofRead'];
export async function moveCandidates(sid) {
  const bf = await bankFacts(sid);
  const [pays, roster] = await Promise.all([
    ledger.keptData(`${S(sid)}/payments`, 'linemove-confirmed', ledger.only(db().collection(`${S(sid)}/payments`).where('status', '==', 'confirmed'), PAY_FIELDS), 'no', 'payments'), data(ref(sid, 'stats/roster'))]);
  const { byKey } = bankRecords(bf.deposits, bf.lines, bf.bank);
  const busy = new Set([...bf.lines.map((l) => l.id || l.key), ...bf.deposits.map((d) => d.lineKey || bf.bank.depKey.get(d.id)).filter(Boolean), ...byKey.keys()]);
  const free = bf.bank.lines.filter((l) => l && Number(l.in) > 0 && !Number(l.out) && !busy.has(l.key) && !l.park && !l.handTie && !(l.suggest && (l.suggest.payNos || []).length));
  return { what: 'moves', list: M.moveHints({ pays, tiesOf: tieIndex(bf.deposits, bf.lines, bf.bank), free, people: peopleOf(roster) }) };
}
