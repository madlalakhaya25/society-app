// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.85.0, "Bank-line tools": the three kinds of Claude's proposals in banktools.js (the rules), registered with the 2.84.0 machinery
// (proposals.js, adminproposals.js): the caps, a switch per kind (off until a super admin switches it on), switching itself off, the two
// different admins (A accepts, B opens the bank line, and the slip when there is one, then confirms; never the admin Claude works for as
// B, never who recorded or added what it corrects, never their own membership), putting a change back within 30 days, the activity log
// and This week. Here: what each kind reads, how it is made in one save, and how it is put back.
//   removeCopy    the waiting copy is withdrawn as "Withdraw my recording" (withdraw.js bankUndo) withdraws one: status withdrawn, so the
//                 member never sees it (reads.hiddenFromMember) and nothing counts it (rules GONE); its own bank record goes, so its line
//                 is backed by the payment it copied alone. Put back: it waits for a check again, its bank record as it was.
//                 A copy of money added by hand (the security review of #331): the line is tied to that hand entry in the same save (as
//                 tieHandMoney), so the line is never recorded again and the entry never used twice; put back unties both.
//   tieHandMoney  the bank line keeps handTie (which hand entry, who, when) and private/handTies keeps the entry's line, so one entry is
//                 never tied to two lines. Bank vs app counts the line with that money (bankgap.js), and recording, tying, choosing for a
//                 top-up or flagging the line is refused (banklines.handTied). Put back: the tie comes off.
//   setMethod     the payment's method is set (methodChecked: who, when, what it was, which proposal), as adminSetPayMethod does by hand.
//                 Put back: the method it had.
// Nothing here moves money: no ledger entry, no credit, no hold. Candidates (proposalCandidates) are read-only hints, numbers only.
import { db, fail, onCall } from './core.js';
import { withMember, log, asAdmin, notOwnBp } from './adminauth.js';
import { registerFix, askFix, fixOnce } from './fixes.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as P from './proposals.js';
import * as B from './banktools.js';
import { robotFor } from './robot.js';
import { AFTER } from './propeffect.js';
import { bankTies, bankRecords, hasSlip, tieIndex } from './topup.js';
import { bankOf } from './admintopup.js';
import { bankUndo } from './withdraw.js';
import { lineRest } from './bankexplain.js';
import { creditsCol, lineKey as creditKey } from './credits.js';
import { depositId, handTied } from './banklines.js';
import { rand } from './fmt.js';
import { tiedTo } from './othermatch.js'; // 2.117.0: a line may also be other money in (M-…)

const S = (sid) => `societies/${sid}`;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
const data = async (r) => (await r.get()).data() || null;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 864e5;
const short = (k) => String(k || '').slice(0, 7);
// 2.88.2: kept while the collection does not change (ledger.keptAll); the checks inside each save read their records again themselves.
const withId = (sid, c, key) => ledger.keptAll(`${S(sid)}/${c}`, 'all', db().collection(`${S(sid)}/${c}`), key, c).then((d) => d.map((x) => ({ ...x.data(), id: x.id })));
/** A plan that is not ok, thrown so adminproposals.made marks it out of date (stale) or says why it cannot be made (hand). */
const planErr = (plan) => { const e = new Error(plan.why); e.plan = plan.state; throw e; };
/** Who recorded or added what a payment kind corrects (as adminproposals.recordersOf and claim.js). */
const recordersOf = (p) => [p && p.recordedBy, p && p.proofAddedByEmail, p && p.payLinkBy && p.payLinkBy.byEmail].filter(Boolean);
const pick = (x) => ({ bp: x.bp, status: x.status, amount: Number(x.amount || 0), topUpOf: x.topUpOf || '' });
/** A deposit record made from a statement line (adminRecordFromStatement), not one added by hand. As withdraw.js. */
const fromStatement = (id) => /^line[0-9a-f]{24}$/.test(String(id || ''));
const handRef = (sid) => ref(sid, 'private/handTies');
const batchRef = (sid) => ref(sid, 'private/cashBatchPays');

/** Every deposit and statement line record, and the saved bank lines with which line each deposit is (2.84.1, admintopup.bankOf). */
export async function bankFacts(sid) {
  const [deposits, lines] = await Promise.all([withId(sid, 'deposits', 'id'), withId(sid, 'statementLines', 'key')]);
  return { deposits, lines, bank: await bankOf(sid, deposits) };
}
/** { [no]: { bp, status, amount, topUpOf } } for these payments. */
export async function ownersOf(sid, nos) {
  const list = [...new Set((nos || []).filter(Boolean))];
  if (!list.length) return {};
  const snaps = await db().getAll(...list.map((n) => ref(sid, `payments/${n}`)));
  return Object.fromEntries(snaps.map((s, i) => [list[i], s.exists ? pick(s.data()) : null]).filter(([, v]) => v));
}
/** The member's whole credit history (the documents and the lines on the member, each once), each with its ledger entry id. */
export async function creditsOf(sid, member) {
  const kept = (await creditsCol(sid).where('bp', '==', member.bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const seen = new Set(), out = [];
  for (const e of [...kept, ...(member.creditLog || [])]) {
    const k = creditKey(e);
    if (!e || seen.has(k)) continue;
    seen.add(k);
    out.push({ ...e, entry: B.entryOf(member.bp, e) });
  }
  return out;
}
/** The hand entries another bank line already holds, and which line: Map(entry => line key) (bankexplain.lineRest: a line split into a payment and credit added by hand). */
export function provedLines(member, credits, stLines, pays) {
  const live = (pays || []).filter((p) => p && ['confirmed', 'to-check'].includes(p.status)), nos = new Set(live.map((p) => p.no));
  const mine = (stLines || []).map((l) => ({ ...l, key: l.key || l.id })).filter((l) => /^L/.test(String(l.key)) && (l.payNos || []).some((n) => nos.has(n)));
  const { proved } = lineRest({ lines: mine, payments: live, members: [{ ...member, creditLog: credits }] });
  return new Map([...proved].map(([key, { entry: e }]) => [e.entry || B.entryOf(member.bp, e), key]));
}
export const provedOf = (...x) => new Set(provedLines(...x).keys());
/** The member's credit changes (creditChanges: credit taken off by two admins, takeCredit, and the ones asked before 2.34.0). */
export const changesOf = (sid, bp) => db().collection(`${S(sid)}/creditChanges`).where('bp', '==', bp).limit(500).get().then((x) => x.docs.map((d) => d.data()));
/** The roster as whoOf reads it (the name rule). */
export const peopleOf = (roster) => ((roster && roster.list) || []).map((e) => ({ bp: e.bp, n: e.n || '', s: e.s || '', c: e.c || '' }));
/** The last day of the newest saved statement (stats/statements), or ''. */
const statementEnd = (st) => ((st && st.list) || []).map((x) => String((x && x.to) || '')).filter(Boolean).sort().pop() || '';
/** Other money-in lines within NEAR_DAYS of the copy's line (banktools.copyPlan: a free one could be the copy's own money). */
const nearOf = (bf, line) => (line ? bf.bank.lines.filter((l) => l && l.key !== line.key && Number(l.in) > 0 && Math.abs(Date.parse(l.d) - Date.parse(line.d)) <= B.NEAR_DAYS * DAY) : []);
/** The near lines as copyPlan reads them: free when nothing is recorded, tied, noted, parked or hand-tied on them. owners: their payments. */
function nearLinesOf(bf, near, owners) {
  const { byKey } = bankRecords(bf.deposits, bf.lines, bf.bank);
  const noted = new Set(bf.lines.filter((l) => !(l.payNos || []).length).map((l) => l.id));
  const depBusy = new Set(bf.deposits.filter((d) => ['open', 'set aside'].includes(d.status)).map((d) => d.lineKey || bf.bank.depKey.get(d.id)).filter(Boolean));
  const live = (n) => owners[n] && ['to-check', 'confirmed'].includes(owners[n].status);
  return near.map((l) => ({ key: l.key, d: l.d, in: Number(l.in), free: !noted.has(l.key) && !depBusy.has(l.key) && !l.park && !B.handTied(l) && !(byKey.get(l.key) || { nos: [] }).nos.some(live) }));
}
const nearNos = (bf, near) => { const { byKey } = bankRecords(bf.deposits, bf.lines, bf.bank); return near.flatMap((l) => (byKey.get(l.key) || { nos: [] }).nos); };
export const savedLine = (sid, key) => (key ? data(ref(sid, `bankLines/${key}`)).then((l) => (l ? { ...l, key } : null)) : null);
export const memberPays = (sid, bp) => db().collection(`${S(sid)}/payments`).where('bp', '==', bp).limit(500).get().then((x) => x.docs.map((d) => d.data()));
/** The bank records of this payment's lines, read again in a save (as adminproposals.applySetAmount), so a tie changed meanwhile is caught. */
export async function tiesAgain(tx, sid, no, ties, loose, bank) {
  const recs = [...ties.flatMap((t) => t.recs || [{ kind: t.kind, id: t.id }]), ...(loose || [])];
  const snaps = recs.length ? await tx.getAll(...recs.map((x) => ref(sid, `${x.kind === 'line' ? 'statementLines' : 'deposits'}/${x.id}`))) : [];
  const read = (line) => snaps.filter((x, i) => x.exists && (recs[i].kind === 'line') === line).map((x) => ({ ...x.data(), id: x.id }));
  return bankTies(no, read(false), read(true), bank);
}
/** What a proposal shows as its evidence: the bank line (date, money in, balance after) and what the slip was read as. Numbers only. */
const evidenceOf = (f, x) => ({ lineKey: x.lineKey, ...(f.line ? { line: { d: f.line.d || '', in: c2(f.line.in), bal: c2(f.line.bal) } } : {}),
  ...(f.p && f.p.robotRead && Number(f.p.robotRead.amount) > 0 ? { slipRead: c2(f.p.robotRead.amount) } : {}),
  ...(f.p && f.p.proofRead && (f.p.proofRead.amounts || []).length ? { phoneRead: (f.p.proofRead.amounts || []).map(c2).slice(0, 4) } : {}) });

/* ---------------- removeCopy ---------------- */

/** Everything removeCopy checks (banktools.copyPlan). */
async function copyFacts(sid, society, prop) {
  const t = prop.target || {}, ch = prop.change || {};
  const p = await data(ref(sid, `payments/${t.payNo}`));
  if (!p) return { p: null };
  const [member, mine, bf, line, handTies, batchDoc, openCalls, requests, boss, roster, changes, st] = await Promise.all([
    data(ref(sid, `members/${p.bp}`)), memberPays(sid, p.bp), bankFacts(sid), savedLine(sid, ch.lineKey),
    data(handRef(sid)).then((x) => (x && x.ties) || {}), data(batchRef(sid)),
    db().collection(`${S(sid)}/calls`).where('open', '==', true).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() }))),
    db().collection(`${S(sid)}/requests`).where('bp', '==', p.bp).limit(50).get().then((x) => x.docs.map((d) => d.data())),
    robotFor(sid), data(ref(sid, 'stats/roster')), changesOf(sid, p.bp), data(ref(sid, 'stats/statements')),
  ]);
  const { ties, loose } = bankTies(p.no, bf.deposits, bf.lines, bf.bank);
  const near = nearOf(bf, line);
  const owners = await ownersOf(sid, [...ties.flatMap((x) => x.nos), ...nearNos(bf, near)]);
  const credits = member ? await creditsOf(sid, member) : [];
  return { p, member, mine, ties, loose, line, owners, credits, changes, handTies, proved: member ? provedOf(member, credits, bf.lines, mine) : new Set(),
    nearLines: nearLinesOf(bf, near, owners), people: peopleOf(roster), statementTo: statementEnd(st),
    batch: ((batchDoc || {}).pays || {})[p.no] || '', openCalls, waiting: mine.filter((x) => x.status === 'to-check'), society, requests,
    boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '', bank: bf.bank, stLines: bf.lines, now: Date.now() };
}

/**
 * The security review of #331: what removeCopy checks that can change between the facts and the save, read again inside the save
 * (before its writes): the member's waiting payments, the hand entries other lines prove, the near lines, the credit lines (the member
 * in the save, with the documents) and credit changes, and the newest statement. The documents it decides on are read in the
 * transaction, so a change to any of them before the commit makes the save try again.
 */
async function copyAgain(tx, sid, p, m, line) {
  const [bf, mine, credits, changes] = await Promise.all([bankFacts(sid), memberPays(sid, p.bp), creditsOf(sid, m), changesOf(sid, p.bp)]);
  const near = nearOf(bf, line), nos = [...new Set(nearNos(bf, near))];
  const waitNos = mine.filter((x) => x.status === 'to-check' && x.no !== p.no).map((x) => x.no);
  const olds = (await Promise.all(near.map((l) => depositId(l)))).filter(Boolean);
  const snaps = await tx.getAll(ref(sid, 'stats/statements'), ...near.map((l) => ref(sid, `bankLines/${l.key}`)), ...near.map((l) => ref(sid, `statementLines/${l.key}`)),
    ...olds.map((id) => ref(sid, `deposits/${id}`)), ...nos.map((n) => ref(sid, `payments/${n}`)), ...waitNos.map((n) => ref(sid, `payments/${n}`)));
  const st = snaps[0].data(), base = 1 + near.length * 2 + olds.length;
  // The near lines as the save sees them (park, hand ties), and their payments.
  const fresh = new Map(near.map((l, i) => [l.key, snaps[1 + i].exists ? { ...snaps[1 + i].data(), key: l.key } : null]));
  const bank = { ...bf.bank, lines: bf.bank.lines.map((l) => (l && fresh.has(l.key) ? fresh.get(l.key) || l : l)) };
  const owners = Object.fromEntries(nos.map((n, i) => [n, snaps[base + i].exists ? pick(snaps[base + i].data()) : null]).filter(([, v]) => v));
  const waiting = [p, ...waitNos.map((n, i) => snaps[base + nos.length + i].data()).filter((x) => x && x.status === 'to-check')];
  const bf2 = { ...bf, bank };
  return { mine, waiting, credits, changes, proved: provedOf(m, credits, bf.lines, mine), nearLines: nearLinesOf(bf2, nearOf(bf2, line), owners), statementTo: statementEnd(st) };
}

/** removeCopy, made (a different full admin confirmed it): withdrawn quietly in one save with the member, as withdraw.js does. */
async function applyRemoveCopy(sid, actor, society, prop) {
  const no = prop.target.payNo, key = prop.change.lineKey;
  const f = await copyFacts(sid, society, prop);
  if (!f.p) fail(`${no} was not found.`);
  const pRef = ref(sid, `payments/${no}`), depRef = (id) => ref(sid, `deposits/${id}`), tieRef = (k) => ref(sid, `statementLines/${k}`), lineRef = (k) => ref(sid, `bankLines/${k}`);
  // As withdraw.js: the bank records that name it, read before the save and each one again in it.
  const [deposits, fixes] = await Promise.all([
    db().collection(`${S(sid)}/deposits`).where('payNo', '==', no).limit(50).get().then((x) => x.docs.map((d) => ({ ...d.data(), id: d.id }))),
    db().collection(`${S(sid)}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get().then((x) => x.docs.map((d) => d.data())),
  ]);
  const ties = f.stLines.filter((x) => (x.payNos || []).includes(no)).map((x) => ({ ...x, key: x.key || x.id }));
  const named = f.bank.lines.filter((l) => l && l.suggest && (l.suggest.payNos || []).includes(no));
  const origNos = (f.ties[0] || { nos: [] }).nos.filter((n) => n !== no);
  return withMember(sid, f.p.bp, async (m, tx) => {
    const p = (await tx.get(pRef)).data();
    if (p && p.withdrawn && p.withdrawn.prop === prop.no) fail(P.MADE);
    const claimed = rules.claimBlock(actor.approvedByEmail || actor.email, p, Date.now());
    if (claimed) planErr({ state: 'hand', why: claimed });
    const head = await tx.getAll(batchRef(sid), handRef(sid), lineRef(key), ...origNos.map((n) => ref(sid, `payments/${n}`)));
    const [batchSnap, htSnap, lineSnap, ...origSnaps] = head;
    const rest = await tx.getAll(...deposits.map((d) => depRef(d.id)), ...ties.map((x) => tieRef(x.key)), ...named.map((l) => lineRef(l.key)));
    const at = (i) => rest[i].data();
    const depsNow = deposits.map((d, i) => (at(i) ? { ...at(i), id: d.id } : null)).filter(Boolean);
    const tiesNow = ties.map((x, i) => { const v = at(deposits.length + i); return v ? { ...v, key: x.key } : null; }).filter(Boolean);
    const linesNow = named.map((l, i) => { const v = at(deposits.length + ties.length + i); return v ? { ...v, key: l.key } : null; }).filter(Boolean);
    const again = await tiesAgain(tx, sid, no, f.ties, f.loose, f.bank);
    const owners = { ...f.owners };
    origSnaps.forEach((s, i) => { if (s.exists) owners[origNos[i]] = pick(s.data()); else delete owners[origNos[i]]; });
    const batch = ((batchSnap.data() || {}).pays || {})[no] || '';
    const lineNow = lineSnap.exists ? { ...lineSnap.data(), key } : null, handTies = (htSnap.data() || {}).ties || {};
    const live = await copyAgain(tx, sid, p, m, lineNow);
    const plan = B.copyPlan(prop, { ...f, ...live, p, member: m, ties: again.ties, loose: again.loose, line: lineNow, owners, handTies, batch, now: Date.now() });
    if (plan.state !== 'ok') planErr(plan);
    const undo = bankUndo(no, { deposits: depsNow, ties: tiesNow, lines: linesNow, batch, fixes });
    if (undo.stop) planErr({ state: 'hand', why: undo.stop });
    const keep = { deposits: depsNow.filter((d) => undo.drop.includes(d.id) || undo.reopen.some((r) => r.id === d.id)), ties: tiesNow.filter((x) => undo.untie.includes(x.key)) };
    const when = new Date();
    for (const id of undo.drop) tx.delete(depRef(id));
    // A deposit added by hand is not opened again (as a withdrawal does): its money is the payment it copied, so it is set aside with
    // why, and never linked to another payment. Put back, it is the copy's again.
    for (const r of undo.reopen) tx.update(depRef(r.id), { status: 'set aside', bp: '', payNo: '', before: r.before, note: `A copy of money already counted (${prop.no})`, by: actor.name, decidedAt: when, second: null });
    for (const k of undo.untie) tx.delete(tieRef(k));
    for (const k of undo.unsuggest) tx.update(lineRef(k), { suggest: null });
    // A copy of money added by hand: the line is now that money's (as tieHandMoney), in this same save, so it is never recorded again
    // and the hand entry is never used for another copy or tie (the security review of #331).
    if (plan.hand) {
      tx.update(lineRef(key), { handTie: { entry: plan.hand.entry, bp: p.bp, amount: plan.hand.amount, day: plan.hand.day, prop: prop.no, copy: no, by: actor.askedBy || actor.name, approvedBy: actor.approvedBy || '', at: when } });
      tx.set(handRef(sid), { ...(htSnap.data() || {}), ties: { ...handTies, [plan.hand.entry]: { key, prop: prop.no, at: when } } });
    }
    tx.update(pRef, { status: 'withdrawn', checking: null,
      withdrawn: { by: actor.name, byEmail: actor.approvedByEmail || actor.email, at: when, why: `A copy of money already counted (${prop.no}): ${plan.what}`.slice(0, 160), prop: prop.no,
        askedBy: actor.askedBy, approvedBy: actor.approvedBy, ...(keep.deposits.length ? { deposits: keep.deposits } : {}), ...(keep.ties.length ? { ties: keep.ties } : {}),
        ...(undo.unsuggest.length ? { unsuggested: undo.unsuggest } : {}) } });
    const freed = undo.drop.length + undo.reopen.length + undo.untie.length;
    log(sid, actor, 'Payment withdrawn', `${no} ${p.bp} ${rand(p.amount)}: ${plan.what} on bank line ${short(key)} (${prop.no}, Claude's proposal)${freed ? ` · its bank record is gone` : ''}${plan.hand ? ' · the line is tied to the money added by hand' : ''}`, tx);
    return { no, bp: p.bp, amount: c2(p.amount), freed };
  });
}

/** Putting a removed copy back: it waits for a check again, with its bank records as they were (when nothing took their place). */
const copyBack = {
  facts: async (sid, society, prop, orig) => {
    const [p, line] = await Promise.all([data(ref(sid, `payments/${orig.target.payNo}`)), savedLine(sid, orig.change.lineKey)]);
    return { p, line, orig, recorders: recordersOf(p) };
  },
  plan: (prop, f) => B.copyBackPlan(f.orig, f),
  doneRef: (sid, prop) => ref(sid, `payments/${prop.target.payNo}`),
  isDone: (d, prop) => !!(d && (d.withdrawnBefore || []).some((x) => x && x.back === prop.no)),
  apply: (sid, actor, society, prop) => db().runTransaction(async (tx) => {
    const no = prop.target.payNo, pRef = ref(sid, `payments/${no}`);
    const p = (await tx.get(pRef)).data();
    if (p && (p.withdrawnBefore || []).some((x) => x && x.back === prop.no)) fail(P.MADE);
    const orig = (await tx.get(ref(sid, `proposals/${prop.of}`))).data();
    const key = orig.change.lineKey;
    const [ls, ht] = await tx.getAll(ref(sid, `bankLines/${key}`), handRef(sid));
    const line = ls.exists ? { ...ls.data(), key } : null;
    const plan = B.copyBackPlan(orig, { p, line });
    if (plan.state !== 'ok') planErr(plan);
    const w = p.withdrawn, deps = w.deposits || [], ties = w.ties || [];
    const snaps = await tx.getAll(...deps.map((d) => ref(sid, `deposits/${d.id}`)), ...ties.map((x) => ref(sid, `statementLines/${x.key}`)));
    deps.forEach((d, i) => {
      const s = snaps[i];
      if (fromStatement(d.id) ? s.exists : !(s.exists && s.data().status === 'set aside' && !s.data().payNo)) planErr({ state: 'hand', why: `the bank record of ${no} was used again meanwhile` });
    });
    ties.forEach((x, i) => { if (snaps[deps.length + i].exists) planErr({ state: 'hand', why: `bank line ${short(x.key)} was tied again meanwhile` }); });
    const at = new Date();
    for (const d of deps) {
      const id = d.id;
      if (fromStatement(id)) tx.create(ref(sid, `deposits/${id}`), d); // as it was (a deposit record keeps its own id)
      else tx.update(ref(sid, `deposits/${id}`), { status: 'assigned', bp: d.bp || p.bp, payNo: no, before: d.before || [], note: d.note || '', by: d.by || '', decidedAt: d.decidedAt || null, second: d.second || null });
    }
    for (const x of ties) tx.create(ref(sid, `statementLines/${x.key}`), x);
    // Its line was tied to the money added by hand when the copy went (removeCopy): the tie comes off with it, the entry is free again.
    const untie = !!(B.handTied(line) && line.handTie.prop === orig.no);
    if (untie) {
      const tie = line.handTie, hts = { ...((ht.data() || {}).ties || {}) };
      if (hts[tie.entry] && hts[tie.entry].prop === orig.no) delete hts[tie.entry];
      tx.update(ref(sid, `bankLines/${key}`), { handTie: null, handTiedBefore: (line.handTiedBefore || []).concat([{ ...tie, back: prop.no, backBy: actor.name, backAt: at }]).slice(-5) });
      tx.set(handRef(sid), { ...(ht.data() || {}), ties: hts });
    }
    tx.update(pRef, { status: 'to-check', withdrawn: null, withdrawnBefore: (p.withdrawnBefore || []).concat([{ ...w, back: prop.no, backBy: actor.name, backAt: at }]).slice(-5) });
    tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: at });
    log(sid, actor, 'Payment back after a put-back', `${prop.no} ${no} ${p.bp} ${rand(p.amount)}: ${orig.no} put back, it waits for a check again${untie ? ` · bank line ${short(key)} untied from the money added by hand` : ''}`, tx);
    return { no, bp: p.bp };
  }),
};

/* ---------------- tieHandMoney ---------------- */

/** Why two admins cannot join a line and money added by hand, as a sentence (2.109.0). */
export const joinWhy = (plan) => `These cannot be joined: ${plan.why}.`;
/** Everything tieHandMoney checks (banktools.handTiePlan). */
export async function handFacts(sid, society, prop) {
  const t = prop.target || {}, ch = prop.change || {};
  const [member, line, lineTie, handTies, ledgerEntry, roster, boss, mine, bf] = await Promise.all([
    data(ref(sid, `members/${t.bp}`)), savedLine(sid, ch.lineKey), data(ref(sid, `statementLines/${ch.lineKey}`)), data(handRef(sid)).then((x) => (x && x.ties) || {}),
    data(ledger.ledgerRef(sid, ch.entry)), data(ref(sid, 'stats/roster')), robotFor(sid), memberPays(sid, t.bp), bankFacts(sid),
  ]);
  const [credits, changes] = member ? await Promise.all([creditsOf(sid, member), changesOf(sid, t.bp)]) : [[], []];
  const credit = credits.find((c) => c.entry === ch.entry) || null;
  const lineDeps = line ? bf.deposits.filter((d) => d.lineKey === line.key || bf.bank.depKey.get(d.id) === line.key) : [];
  const old = line ? await depositId(line) : '';
  if (old && !lineDeps.some((d) => d.id === old)) { const d = bf.deposits.find((x) => x.id === old); if (d) lineDeps.push(d); }
  return { person: !!prop.person, member, credit, credits, changes, ledgerEntry, line, lineTie, lineDeps, oldId: old, handTies, proved: member ? provedOf(member, credits, bf.lines, mine) : new Set(),
    people: peopleOf(roster), ...looseOf(bf, mine, line), boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '' };
}
/**
 * What may be a tieHandMoney line's money instead (banktools.handTiePlan): the member's payments with no bank line (a slip or cash), and
 * deposits added by hand with no line key of the line's day and money (the security review of #331: Bank vs app may not have matched
 * them to it, when two lines fit).
 */
export function looseOf(bf, mine, line) {
  const tied = new Set([...bankRecords(bf.deposits, bf.lines, bf.bank).byKey.values()].flatMap((x) => x.nos));
  const loosePays = mine.filter((p) => ['to-check', 'confirmed'].includes(p.status) && !tied.has(p.no) && !p.topUpOf);
  const fitDeps = line ? bf.deposits.filter((d) => d && !d.lineKey && !fromStatement(d.id) && d.date === line.d && c2(d.amount) === c2(line.in)) : [];
  return { loosePays, fitDeps };
}

/**
 * tieHandMoney, made: the line keeps which hand entry it is, and the entry keeps its line (private/handTies), in one save.
 * 2.109.0: also what two admins joined themselves (adminhandjoin.js): prop is then { person: true, no: the fix (F-…), target, change }, the
 * line keeps the fix instead of a proposal, and it is made once (fixOnce).
 */
export async function applyTieHand(sid, actor, society, prop) {
  const key = prop.change.lineKey, entry = prop.change.entry;
  const f = await handFacts(sid, society, prop);
  const depIds = [...new Set([...f.lineDeps.map((d) => d.id), f.oldId].filter(Boolean))];
  return db().runTransaction(async (tx) => {
    const [ls, st, ht, le, ms, ...ds] = await tx.getAll(ref(sid, `bankLines/${key}`), ref(sid, `statementLines/${key}`), handRef(sid), ledger.ledgerRef(sid, entry),
      ref(sid, `members/${prop.target.bp}`), ...depIds.map((id) => ref(sid, `deposits/${id}`)));
    const line = ls.exists ? { ...ls.data(), key } : null;
    if (!prop.person && line && line.handTie && line.handTie.prop === prop.no) fail(P.MADE);
    const ties = (ht.data() || {}).ties || {};
    // The security review of #331: read again in the save (before its writes): the payments with no bank line, deposits added by hand
    // that fit the line, and the credit lines (the member as the save reads it, with the documents) and credit changes.
    const member = ms.exists ? ms.data() : null;
    const [bf, mine, credits, changes] = await Promise.all([bankFacts(sid), memberPays(sid, prop.target.bp), member ? creditsOf(sid, member) : [], changesOf(sid, prop.target.bp)]);
    const plan = B.handTiePlan(prop, { ...f, ...looseOf(bf, mine, line), member, credits, changes, credit: credits.find((c) => c.entry === entry) || null,
      line, lineTie: st.exists ? st.data() : null, lineDeps: ds.filter((x) => x.exists).map((x) => x.data()), handTies: ties, ledgerEntry: le.exists ? le.data() : null });
    if (plan.state !== 'ok') { if (prop.person) fail(joinWhy(plan)); planErr(plan); }
    if (prop.person) fixOnce(tx, sid, actor);
    const at = new Date(), from = prop.person ? { fix: prop.no } : { prop: prop.no };
    tx.update(ref(sid, `bankLines/${key}`), { handTie: { entry, bp: prop.target.bp, amount: plan.amount, day: plan.day, ...from, by: actor.askedBy, approvedBy: actor.approvedBy, at } });
    tx.set(handRef(sid), { ...(ht.data() || {}), ties: { ...ties, [entry]: { key, ...from, at } } });
    log(sid, actor, 'Bank line tied to money added by hand', `${prop.no} bank line ${short(key)} ${line.d} ${rand(line.in)}: ${prop.target.bp} ${rand(plan.amount)} added by hand on ${plan.day}${prop.person ? '' : " (Claude's proposal)"}. No money moved`, tx);
    return { key, bp: prop.target.bp, amount: plan.amount };
  });
}

/** Taking the tie off again (a put-back): the line is free again, the hand entry too. */
const handBack = {
  facts: async (sid, society, prop, orig) => ({ line: await savedLine(sid, orig.change.lineKey), orig, recorders: [] }),
  plan: (prop, f) => B.handBackPlan(f.orig, f),
  doneRef: (sid, prop) => ref(sid, `bankLines/${prop.change.lineKey}`),
  isDone: (d, prop) => !!(d && (d.handTiedBefore || []).some((x) => x && x.back === prop.no)),
  apply: (sid, actor, society, prop) => db().runTransaction(async (tx) => {
    const key = prop.change.lineKey;
    const [ls, ht, os] = await tx.getAll(ref(sid, `bankLines/${key}`), handRef(sid), ref(sid, `proposals/${prop.of}`));
    const line = ls.exists ? { ...ls.data(), key } : null;
    if (line && (line.handTiedBefore || []).some((x) => x && x.back === prop.no)) fail(P.MADE);
    const orig = os.data();
    const plan = B.handBackPlan(orig, { line });
    if (plan.state !== 'ok') planErr(plan);
    const at = new Date(), tie = line.handTie, ties = { ...((ht.data() || {}).ties || {}) };
    if (ties[tie.entry] && ties[tie.entry].prop === orig.no) delete ties[tie.entry];
    tx.update(ref(sid, `bankLines/${key}`), { handTie: null, handTiedBefore: (line.handTiedBefore || []).concat([{ ...tie, back: prop.no, backBy: actor.name, backAt: at }]).slice(-5) });
    tx.set(handRef(sid), { ...(ht.data() || {}), ties });
    tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: at });
    log(sid, actor, 'Bank line untied from money added by hand', `${prop.no} bank line ${short(key)}: ${orig.no} put back, the line is free again. No money moved`, tx);
    return { key };
  }),
};

/* ---------------- Untie from money added by hand (a two-admin fix) ---------------- */

const LINE_KEY = /^L[0-9a-f]{16}$/;
/** The fix kind (fixes.js TWO_ADMIN_FIXES): a super admin asks, a different full admin approves; no 30-day limit, unlike a put-back. */
export const UNTIE_KIND = 'untieHand';

/**
 * The security review of #331: a super admin asks to take a hand tie off a bank line (tieHandMoney, or the tie a removed copy of money
 * added by hand left), at any time; a different full admin approves it in To do (fixes.js). No money moves: the line is free again
 * (it can be recorded), and the hand entry too. Never for the asker's own membership; never Claude (askFix).
 * 2.85.1 (the review of 2.85.0): the tie a removed copy left (handTie.copy) is not untied while its proposal can be put back (put it back
 * instead, so the copy waits for a check again); after that, the summary names the copy, which stays withdrawn (banktools.copyTieUntie).
 */
export const adminUntieHand = onCall(async (req) => {
  const { sid, key, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!admin.super) fail('Only a super admin can do this.');
  const k = String(key || '');
  const line = LINE_KEY.test(k) ? await savedLine(sid, k) : null;
  if (!line) fail('That bank line was not found.');
  if (!handTied(line)) fail('That bank line is not tied to money added by hand.');
  const tie = line.handTie;
  notOwnBp(admin, tie.bp, 'a bank line tied to its money', 'untie');
  // 2.85.1: the tie a removed copy left. Refused while its proposal can be put back; after that, the approver reads which copy it was.
  const copy = B.copyTieUntie(tie, await copyProp(sid, tie), Date.now());
  if (copy.stop) fail(copy.stop);
  return askFix(sid, admin, { kind: UNTIE_KIND, data: { key: k, entry: tie.entry }, key: k, bp: tie.bp, reason,
    summary: `Untie bank line ${short(k)} (${line.d}, ${rand(line.in)}) from ${tiedTo(tie)}${tie.prop || tie.fix ? ` (${tie.prop || tie.fix})` : ''}.${copy.warn ? ` ${copy.warn}.` : ''} No money moves; the line is free again` });
});

/** The removeCopy proposal whose removed copy left this tie (handTie.copy), or null. tx: read in that save. */
async function copyProp(sid, tie, tx = null) {
  if (!tie || !tie.copy || !P.PROPOSAL_NO.test(String(tie.prop || ''))) return null;
  const r = ref(sid, `proposals/${tie.prop}`);
  return (await (tx ? tx.get(r) : r.get())).data() || null;
}

/** Approved (fixes.js): the tie is checked again and taken off in one save, once (fixOnce). */
async function untieHand(sid, admin, society, d) {
  const key = String((d && d.key) || '');
  if (!LINE_KEY.test(key)) fail('That bank line was not found.');
  return db().runTransaction(async (tx) => {
    const [ls, ht] = await tx.getAll(ref(sid, `bankLines/${key}`), handRef(sid));
    const line = ls.exists ? { ...ls.data(), key } : null;
    if (!line) fail('That bank line was not found.');
    if (!handTied(line)) fail('That bank line is not tied to money added by hand any more.');
    if (d.entry && line.handTie.entry !== d.entry) fail('That bank line is tied to other money added by hand now. Turn this down and ask again.');
    // 2.85.1: checked again in the save (a fix asked before 2.85.1 may wait in To do).
    const copy = B.copyTieUntie(line.handTie, await copyProp(sid, line.handTie, tx), Date.now());
    if (copy.stop) fail(copy.stop);
    fixOnce(tx, sid, admin);
    const at = new Date(), tie = line.handTie, ties = { ...((ht.data() || {}).ties || {}) };
    if (ties[tie.entry] && ties[tie.entry].key === key) delete ties[tie.entry];
    tx.update(ref(sid, `bankLines/${key}`), { handTie: null,
      handTiedBefore: (line.handTiedBefore || []).concat([{ ...tie, fix: admin.fix || '', backBy: admin.askedBy || admin.name, approvedBy: admin.approvedBy || '', backAt: at }]).slice(-5) });
    tx.set(handRef(sid), { ...(ht.data() || {}), ties });
    log(sid, admin, 'Bank line untied from money added by hand', `${admin.fix || ''} bank line ${short(key)} ${line.d} ${rand(line.in)}: ${tiedTo(tie)}${tie.prop ? ` (tied by ${tie.prop})` : ''}. The line is free again${tie.copy ? `; ${tie.copy}, a removed copy, stays withdrawn` : ''}. No money moved`.trim(), tx);
    return { ok: true, key, done: true };
  });
}
registerFix(UNTIE_KIND, { label: 'Untie from money added by hand', run: untieHand });

/* ---------------- setMethod ---------------- */

/** Everything setMethod checks (banktools.methodPlan). */
async function methodFacts(sid, society, prop) {
  const t = prop.target || {}, ch = prop.change || {};
  const p = await data(ref(sid, `payments/${t.payNo}`));
  if (!p) return { p: null };
  const [mine, bf, line, batchDoc, boss] = await Promise.all([memberPays(sid, p.bp), bankFacts(sid), savedLine(sid, ch.lineKey), data(batchRef(sid)), robotFor(sid)]);
  const { ties, loose } = bankTies(p.no, bf.deposits, bf.lines, bf.bank);
  return { p, payments: mine, ties, loose, line, owners: await ownersOf(sid, ties.flatMap((x) => x.nos)), batch: ((batchDoc || {}).pays || {})[p.no] || '', bank: bf.bank,
    boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '' };
}

/** setMethod, made: the method the bank line shows, kept with who, when and what it was (as adminSetPayMethod). The money does not change. */
async function applySetMethod(sid, actor, society, prop) {
  const no = prop.target.payNo, key = prop.change.lineKey;
  const f = await methodFacts(sid, society, prop);
  if (!f.p) fail(`${no} was not found.`);
  return db().runTransaction(async (tx) => {
    const pRef = ref(sid, `payments/${no}`);
    const [ps, ls, bs] = await tx.getAll(pRef, ref(sid, `bankLines/${key}`), batchRef(sid));
    const p = ps.data();
    if (p && (p.methodChecked || {}).prop === prop.no) fail(P.MADE);
    const again = await tiesAgain(tx, sid, no, f.ties, f.loose, f.bank);
    const plan = B.methodPlan(prop, { ...f, p, ties: again.ties, loose: again.loose, line: ls.exists ? { ...ls.data(), key } : null, batch: ((bs.data() || {}).pays || {})[no] || '' });
    if (plan.state !== 'ok') planErr(plan);
    const at = new Date(), method = prop.change.method;
    tx.update(pRef, { method, methodChecked: { by: actor.askedBy, approvedBy: actor.approvedBy, at, was: p.method, prop: prop.no },
      fixes: (Array.isArray(p.fixes) ? p.fixes : []).concat([{ what: 'method', was: p.method, now: method, reason: `the bank line shows it (${prop.no})`, by: actor.name, byEmail: actor.approvedByEmail || actor.email, at }]).slice(-20) });
    log(sid, actor, 'Payment method set', `${prop.no} ${no} ${p.bp}: ${p.method} to ${method} (bank line ${short(key)}, Claude's proposal). The money did not change`, tx);
    return { no, bp: p.bp, method };
  });
}

/** Setting the method back (a put-back). */
const methodBack = {
  facts: async (sid, society, prop, orig) => { const p = await data(ref(sid, `payments/${orig.target.payNo}`)); return { p, orig, recorders: recordersOf(p) }; },
  plan: (prop, f) => B.methodBackPlan(f.orig, f),
  doneRef: (sid, prop) => ref(sid, `payments/${prop.target.payNo}`),
  isDone: (d, prop) => !!(d && (d.methodChecked || {}).prop === prop.no),
  apply: (sid, actor, society, prop) => db().runTransaction(async (tx) => {
    const no = prop.target.payNo, pRef = ref(sid, `payments/${no}`);
    const [ps, os] = await tx.getAll(pRef, ref(sid, `proposals/${prop.of}`));
    const p = ps.data();
    if (p && (p.methodChecked || {}).prop === prop.no) fail(P.MADE);
    const orig = os.data();
    const plan = B.methodBackPlan(orig, { p });
    if (plan.state !== 'ok') planErr(plan);
    const at = new Date();
    tx.update(pRef, { method: plan.was, methodChecked: { by: actor.askedBy, approvedBy: actor.approvedBy, at, was: p.method, prop: prop.no, back: orig.no },
      fixes: (Array.isArray(p.fixes) ? p.fixes : []).concat([{ what: 'method', was: p.method, now: plan.was, reason: `put back (${prop.no}, ${orig.no})`, by: actor.name, byEmail: actor.approvedByEmail || actor.email, at }]).slice(-20) });
    tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: at });
    log(sid, actor, 'Payment method set', `${prop.no} ${no} ${p.bp}: ${p.method} to ${plan.was} (${orig.no} put back). The money did not change`, tx);
    return { no, method: plan.was };
  }),
};

/* ---------------- the kinds ---------------- */

/** What a put-back of these kinds asks (adminProposalPutBack): its target, what it keeps to see later whether it changed, and its change. */
const askBack = (back) => async (sid, orig) => {
  const f = await back.facts(sid, {}, null, orig);
  const plan = back.plan(null, f);
  if (plan.state !== 'ok') return plan;
  return { state: 'ok', target: orig.target, before: f.p ? P.paySnapshot(f.p) : null, change: { ...orig.change, diff: 0 }, slots: orig.slots || [orig.payNo] };
};
const common = { changes: 'records', approvers: 2, defaultOff: true, putBack: true, delta: () => 0, dayAmount: (prop) => c2((prop.change || {}).amount), capAmount: (plan) => plan.amount };

P.registerKind('removeCopy', {
  ...common, label: 'Remove a waiting copy of money already counted',
  clean: B.cleanRemoveCopy, draft: (x) => ({ target: { payNo: x.payNo }, change: { lineKey: x.lineKey, copyOf: x.copyOf }, reason: x.reason }), facts: copyFacts,
  build: (draft, f) => {
    if (!f.p) return { error: `${draft.target.payNo} was not found.` };
    const e = B.ENTRY.test(draft.change.copyOf) ? (f.credits || []).find((c) => c.entry === draft.change.copyOf) : null;
    return { target: { payNo: f.p.no, bp: f.p.bp }, before: P.paySnapshot(f.p), change: { ...draft.change, amount: c2(f.p.amount), ...(e ? { day: rules.saDay(rules.whenMs(e.at)) } : {}) } };
  },
  slots: (prop) => [prop.target.payNo, ...(B.ENTRY.test(String(prop.change.copyOf || '')) ? [`hand:${prop.change.copyOf}`] : [])],
  plan: B.copyPlan, apply: applyRemoveCopy, evidence: (f, x) => ({ ...evidenceOf(f, x), copyOf: x.copyOf }),
  needSlip: (f) => hasSlip(f.p), recorders: (f) => recordersOf(f.p), recorderNames: () => [],
  bankAfter: (sid, prop, plan, f) => (d) => AFTER.withdrawn(d, { p: f.p, key: prop.change.lineKey, hand: plan.hand }), // 2.105.0
  doneRef: copyBack.doneRef, isDone: (d, prop) => !!(d && d.withdrawn && d.withdrawn.prop === prop.no), back: { ...copyBack, ask: askBack(copyBack) },
});

P.registerKind('tieHandMoney', {
  ...common, label: 'Tie a bank line to money paid ahead added by hand',
  clean: B.cleanTieHand, draft: (x) => ({ target: { bp: x.bp }, change: { lineKey: x.lineKey, entry: x.entry }, reason: x.reason }), facts: handFacts,
  build: (draft, f) => {
    if (!f.member) return { error: `${draft.target.bp} was not found.` };
    if (!f.credit) return { error: `${draft.change.entry}: that money added by hand was not found.` };
    return { target: { bp: draft.target.bp }, before: null, change: { ...draft.change, amount: c2(f.credit.amount), day: rules.saDay(rules.whenMs(f.credit.at)) } };
  },
  slots: (prop) => [`line:${prop.change.lineKey}`, `hand:${prop.change.entry}`],
  plan: B.handTiePlan, apply: applyTieHand, evidence: (f, x) => ({ lineKey: x.lineKey, entry: x.entry, ...(f.line ? { line: { d: f.line.d || '', in: c2(f.line.in), bal: c2(f.line.bal) } } : {}) }),
  // Credit added by hand keeps the admin's name only: that admin (by name or email) never confirms it.
  needSlip: () => false, recorders: (f) => [f.credit && f.credit.byEmail, f.ledgerEntry && f.ledgerEntry.byEmail].filter(Boolean), recorderNames: (f) => [f.credit && f.credit.by].filter(Boolean),
  bankAfter: (sid, prop, plan) => (d) => AFTER.handTie(d, { key: prop.change.lineKey, tie: { entry: prop.change.entry, bp: prop.target.bp, amount: plan.amount, day: plan.day } }), // 2.105.0
  doneRef: handBack.doneRef, isDone: (d, prop) => !!(d && d.handTie && d.handTie.prop === prop.no), back: { ...handBack, ask: askBack(handBack) },
});

// 2.85.5 (the owner's decision of 25 Dec 2026): a method change moves no money and hides none (the payment was already confirmed and
// counted), so it is not counted in the R500 a proposal or the R2,000 a day. removeCopy and tieHandMoney still count.
// 2.87.1 (the owner, 25 Dec 2026): nor in the 100 waiting and 100 made a day: its own 300 and 300 (500 and 500 with the clean-up limits
// on). It still holds its payment, so there is still one proposal a payment.
P.registerKind('setMethod', {
  ...common, label: 'Set how a cash payment came, from its bank line', noDayCap: true, dayAmount: () => 0, capAmount: () => 0,
  ownCaps: { waiting: P.METHOD_WAITING, made: P.METHOD_MADE, cleanup: { waiting: P.CLEANUP_METHOD_WAITING, made: P.CLEANUP_METHOD_MADE } },
  clean: B.cleanSetMethod, draft: (x) => ({ target: { payNo: x.payNo }, change: { lineKey: x.lineKey, method: x.method }, reason: x.reason }), facts: methodFacts,
  build: (draft, f) => (f.p ? { target: { payNo: f.p.no, bp: f.p.bp }, before: P.paySnapshot(f.p), change: { ...draft.change, was: f.p.method || '', amount: c2(f.p.amount) } } : { error: `${draft.target.payNo} was not found.` }),
  slots: (prop) => [prop.target.payNo],
  plan: B.methodPlan, apply: applySetMethod, evidence: evidenceOf,
  needSlip: (f) => hasSlip(f.p), recorders: (f) => recordersOf(f.p), recorderNames: () => [],
  // 2.105.0: the method only matters to Bank vs app when the line is more than the payment (deposit fee, or the member's own money). Equal:
  // null, the sides stay the same without working them out again (an admin accepts many of these at a time).
  bankAfter: (sid, prop, plan, f) => (f.line && c2(f.line.in) === c2(f.p.amount) ? null : (d) => AFTER.method(d, { p: f.p, method: prop.change.method })),
  doneRef: methodBack.doneRef, isDone: methodBack.isDone, back: { ...methodBack, ask: askBack(methodBack) },
});

/* ---------------- the candidates Claude reads ---------------- */

/** The saved money-in lines nothing is recorded, tied or noted on, not parked and not tied to money added by hand. */
export function freeIn(bf) {
  const { byKey } = bankRecords(bf.deposits, bf.lines, bf.bank);
  const busy = new Set([...bf.lines.map((l) => l.id), ...bf.deposits.map((d) => d.lineKey || bf.bank.depKey.get(d.id)).filter(Boolean), ...byKey.keys()]);
  return bf.bank.lines.filter((l) => Number(l.in) > 0 && !Number(l.out) && !busy.has(l.key) && !l.park && !handTied(l));
}

const LIVE_FIELDS = ['no', 'bp', 'amount', 'status', 'method', 'paidOn', 'topUpOf', 'applied', 'reopened', 'decidedAt', 'undoneAt', 'restored', 'round', 'earlier', 'source'];
/**
 * Read only, numbers only (adminProposals { op: 'candidates', what }): the records that look like each kind, for Claude to check against
 * the statement and the slips before it proposes. what: 'copies' | 'ties' | 'methods'. The server checks everything again on propose.
 */
export async function proposalCandidates(sid, what) {
  if (!['copies', 'ties', 'methods'].includes(what)) fail('Choose copies, ties or methods.');
  const bf = await bankFacts(sid);
  const lineBy = new Map(bf.bank.lines.map((l) => [l.key, l]));
  const tiesOf = tieIndex(bf.deposits, bf.lines, bf.bank); // 2.88.2: the records gone through once
  const strip = (l) => (l ? { key: l.key, d: l.d, in: Number(l.in || 0), out: Number(l.out || 0), desc: l.desc || '', park: l.park || null, handTie: l.handTie || null } : null);
  if (what === 'copies') {
    const waiting = await ledger.allData(ledger.only(db().collection(`${S(sid)}/payments`).where('status', '==', 'to-check'), LIVE_FIELDS), 'no', 'payments');
    const all = waiting.map((p) => ({ p, ...tiesOf(p.no) })).filter((x) => !x.loose.length && x.ties.length === 1);
    const owners = await ownersOf(sid, all.flatMap((x) => x.ties[0].nos));
    const bps = [...new Set(all.filter((x) => x.ties[0].nos.length === 1).map((x) => x.p.bp))];
    const credits = new Map();
    for (const bp of bps) { const m = await data(ref(sid, `members/${bp}`)); credits.set(bp, m ? await creditsOf(sid, m) : []); }
    return { what, list: B.copyHints({ waiting: all.map((x) => x.p), tiesOf, owners, creditsOf: (bp) => credits.get(bp) || [], lineOf: (k) => strip(lineBy.get(k)) }) };
  }
  if (what === 'ties') {
    const [entries, handTies, roster] = await Promise.all([
      ledger.allData(db().collection(`${S(sid)}/ledger`).where('kind', '==', 'credit'), 'id', 'ledger'), data(handRef(sid)).then((x) => (x && x.ties) || {}), data(ref(sid, 'stats/roster'))]);
    const free = freeIn(bf).map(strip), people = peopleOf(roster);
    const hand = entries.filter((e) => e && B.ENTRY.test(String(e.id || ''))).map((e) => ({ id: e.id, bp: e.bp, amount: Number(e.amount || 0), day: e.day }));
    const r = B.handHints({ entries: hand, lines: free, handTies, people });
    return { what, list: r.hints, several: r.several };
  }
  const [cash, batchDoc] = await Promise.all([
    ledger.allData(ledger.only(db().collection(`${S(sid)}/payments`).where('method', '==', B.CASH_ADMIN), LIVE_FIELDS), 'no', 'payments'), data(batchRef(sid))]);
  // The top-ups of those payments, so a hint counts what each counts now (amountNow), as methodPlan does (the security review of #331).
  const nos = cash.filter((p) => p && p.status === 'confirmed' && !p.topUpOf).map((p) => p.no), ups = [];
  for (let i = 0; i < nos.length; i += 30) {
    ups.push(...(await db().collection(`${S(sid)}/payments`).where('topUpOf', 'in', nos.slice(i, i + 30)).limit(500).get()).docs.map((d) => d.data()));
  }
  const all = [...cash, ...ups.filter((u) => !cash.some((c) => c.no === u.no))];
  return { what, list: B.methodHints({ payments: cash, all, tiesOf, lineOf: (k) => strip(lineBy.get(k)), inBatch: new Set(Object.keys((batchDoc || {}).pays || {})) }) };
}
