// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0 (WO-09), "Pair a correction with its payments": the kind pairCorrection of Claude's proposals (the rules are in
// paircorrection.js), registered with the 2.84.0 machinery (proposals.js, adminproposals.js): a switch that starts off, two different admins (A
// accepts; B opens the bank line of each payment, then confirms; never who recorded the money out or a payment, or added the money by hand, never
// about their own membership), and the caps: it moves no money, but it explains a difference away, so the money it is about counts.
//   made      one mark on the other money record: corrects { payNos, entries, prop, by, approvedBy, at }. No ledger entry, no payment, no member.
//             entries (2.108.0): the ledger entries of money paid ahead an admin added by hand; not on a mark made before that.
//   put back  within 30 days: the mark goes (kept in correctedBefore).
import { db, fail } from './core.js';
import { log } from './adminauth.js';
import * as ledger from './ledger.js';
import * as P from './proposals.js';
import * as C from './paircorrection.js';
import { robotFor } from './robot.js';
import { AFTER } from './propeffect.js';
import { bankTieNow } from './adminotherundo.js';
import { bankFacts, changesOf, creditsOf, freeIn, memberPays, peopleOf, provedLines } from './adminbanktools.js';
import { cents, handTied } from './banklines.js';
import { handBp, pairedWords } from './pairwords.js';
import { rand } from './fmt.js';

const S = (sid) => `societies/${sid}`;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const planErr = (plan) => { const e = new Error(plan.why); e.plan = plan.state; throw e; };
const uniq = (xs) => [...new Set(xs.filter(Boolean))];
const recordersOf = (o, pays) => uniq([o && o.recordedByEmail, ...pays.flatMap((p) => [p.recordedBy, p.proofAddedByEmail, p.payLinkBy && p.payLinkBy.byEmail])]);

/**
 * 2.108.0: the money added by hand of the members in a pair: { hands: Map(entry => { entry, credit }) of the entries paired, gone: the ones another
 * entry took back, lines: Map(entry => { key, amount }) of every one that is a bank line's (tied to it, or the rest of a line with a payment on
 * it, as Bank vs app reads it), credit: { [bp]: { credits, changes } } }.
 */
async function handFacts(sid, entries, bps, bf) {
  const S1 = S(sid), at = new Map(bf.bank.lines.map((l) => [l.key, l])), lines = new Map(bf.bank.lines.filter(handTied).map((l) => [l.handTie.entry, { key: l.key, amount: l.in }])), credit = {};
  await Promise.all(bps.map(async (bp) => {
    const m = (await ref(sid, `members/${bp}`).get()).data();
    if (!m) return;
    const [credits, changes, mine] = await Promise.all([creditsOf(sid, m), changesOf(sid, bp), memberPays(sid, bp)]);
    credit[bp] = { credits, changes };
    for (const [id, key] of provedLines(m, credits, bf.lines, mine)) if (!lines.has(id) && at.has(key)) lines.set(id, { key, amount: at.get(key).in });
  }));
  const [own, back] = await Promise.all([entries.length ? db().getAll(...entries.map((id) => ledger.ledgerRef(sid, id))) : [], Promise.all(entries.map((id) => db().collection(`${S1}/ledger`).where('reverses', '==', id).limit(1).get()))]);
  return { hands: new Map(entries.map((id, i) => [id, { entry: own[i].data() || null, credit: ((credit[handBp(id)] || {}).credits || []).find((c) => c.entry === id) || null }])), gone: new Set(entries.filter((id, i) => back[i].docs.length)), lines, credit };
}

/** Everything pairCorrection checks (paircorrection.pairPlan). */
async function pairFacts(sid, society, prop) {
  const { no, payNos, entries: added = [] } = prop.change, entry = (field, v) => db().collection(`${S(sid)}/ledger`).where(field, '==', v).limit(50).get().then((x) => x.docs.map((d) => d.data()));
  const [others, list, bf, boss, roster] = await Promise.all([ledger.allData(db().collection(`${S(sid)}/others`), 'no', 'other money'), payNos.length ? db().getAll(...payNos.map((n) => ref(sid, `payments/${n}`))) : [], bankFacts(sid), robotFor(sid), ref(sid, 'stats/roster').get()]);
  const o = others.find((x) => x.no === no) || null, pays = new Map(list.filter((s) => s.exists).map((s) => [s.data().no, s.data()]));
  // The other payments on the same lines: whether they still count decides if the line is these payments' alone.
  const named = uniq([...bf.lines.flatMap((l) => ((l.payNos || []).some((n) => pays.has(n)) ? l.payNos : [])), ...bf.deposits.flatMap((d) => { const nos = [d.payNo, ...(d.alsoPays || [])]; return nos.some((n) => pays.has(n)) ? nos : []; })]).filter((n) => !pays.has(n));
  const more = new Map((named.length ? await db().getAll(...named.map((n) => ref(sid, `payments/${n}`))) : []).filter((s) => s.exists).map((s) => [s.data().no, s.data()]));
  const h = await handFacts(sid, added, uniq([...added.map(handBp), ...[...pays.values()].map((p) => p.bp)]), bf);
  const backing = C.lineBacking({ hands: h.lines, ties: bf.lines.map((l) => ({ ...l, key: l.id || l.key })), deposits: bf.deposits, depositKey: bf.bank.depKey, payOf: (n) => pays.get(n) || more.get(n) || null });
  const keys = uniq([...payNos, ...added].flatMap((n) => backing.keysOf(n)));
  const [mine, entries, fees, tie] = await Promise.all([entry('ref', no), Promise.all(payNos.map((n) => entry('ref', n))), Promise.all(keys.map((k) => entry('line', k))), bankTieNow(sid, o)]);
  const byNo = new Map(payNos.map((n, i) => [n, entries[i].filter((e) => e.kind === 'payment')]));
  const feeBy = new Map(keys.map((k, i) => [k, fees[i].filter((e) => e.kind === 'cashFee').reduce((t, e) => t + cents(e.amount), 0)]));
  return { o, entry: mine.find((e) => e.id === ledger.otherEntryId(no)) || null, bankLines: tie.keys, others: others.filter((x) => x.no !== no), pays, backing, entriesOf: (n) => byNo.get(n) || [], feeOf: (k) => feeBy.get(k) || 0,
    saved: new Map(bf.bank.lines.map((l) => [l.key, l])), boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '',
    hands: h.hands, gone: h.gone, credit: h.credit, free: freeIn(bf), people: peopleOf(roster.data()) };
}
/** Every payment and every entry of a proposal. */
const namesOf = (prop) => [...prop.change.payNos, ...(prop.change.entries || [])];

/** Made: the mark, in one save with the record and the payments read again. Bank vs app works the pair out again each time, so a tie changed at
 * this very moment only makes it show both sides again; it can never hide a difference. */
async function applyPair(sid, actor, society, prop) {
  const { no, payNos, entries = [] } = prop.change, f = await pairFacts(sid, society, prop);
  return db().runTransaction(async (tx) => {
    const [os, ...ps] = await tx.getAll(ref(sid, `others/${no}`), ...payNos.map((n) => ref(sid, `payments/${n}`)));
    const o = os.data() || null;
    if (o && o.corrects && o.corrects.prop === prop.no) fail(P.MADE);
    const plan = C.pairPlan(prop, { ...f, o, pays: new Map(ps.filter((s) => s.exists).map((s) => [s.data().no, s.data()])) });
    if (plan.state !== 'ok') planErr(plan);
    const moved = ps.map((s) => s.data()).find((p) => P.snapshotDiff(P.paySnapshot(f.pays.get(p.no)), p));
    if (moved) planErr({ state: 'stale', why: `${moved.no} changed meanwhile` });
    const at = new Date();
    tx.update(os.ref, { corrects: { payNos, entries, prop: prop.no, by: actor.askedBy, approvedBy: actor.approvedBy, at } });
    log(sid, actor, 'Correction paired with its payments', `${prop.no} ${no} ${rand(o.amount)} money out corrects ${pairedWords(prop.change)}, counted that much too high. No money moved`, tx);
    return { no, payNos, entries };
  });
}

/** Putting it back: the mark goes, and both sides show in Bank vs app again. */
const pairBack = {
  facts: async (sid, society, prop, orig) => ({ orig, o: (await ref(sid, `others/${orig.change.no}`).get()).data() || null, recorders: orig.recorders || [] }),
  plan: (prop, f) => C.pairBackPlan(f.orig, f),
  doneRef: (sid, prop) => ref(sid, `others/${prop.change.no}`), isDone: (d, prop) => !!(d && (d.correctedBefore || []).some((x) => x && x.back === prop.no)),
  apply: (sid, actor, society, prop) => db().runTransaction(async (tx) => {
    const [os, qs] = await tx.getAll(ref(sid, `others/${prop.change.no}`), ref(sid, `proposals/${prop.of}`)), o = os.data() || null, orig = qs.data();
    if (pairBack.isDone(o, prop)) fail(P.MADE);
    const plan = C.pairBackPlan(orig, { o });
    if (plan.state !== 'ok') planErr(plan);
    const at = new Date();
    tx.update(os.ref, { corrects: null, correctedBefore: (o.correctedBefore || []).concat([{ ...o.corrects, back: prop.no, backBy: actor.name, backAt: at }]).slice(-5) });
    tx.update(qs.ref, { putBack: prop.no, putBackAt: at });
    log(sid, actor, 'Correction and its payments apart again', `${prop.no} ${o.no}: ${orig.no} put back. No money moved`, tx);
    return { no: o.no };
  }),
  ask: async (sid, orig) => {
    const plan = C.pairBackPlan(orig, await pairBack.facts(sid, {}, null, orig));
    return plan.state !== 'ok' ? plan : { state: 'ok', target: orig.target, before: null, change: { ...orig.change, diff: 0 }, slots: orig.slots };
  },
};

P.registerKind('pairCorrection', {
  changes: 'records', approvers: 2, defaultOff: true, putBack: true, delta: () => 0, dayAmount: (prop) => c2((prop.change || {}).amount), capAmount: (plan) => plan.amount,
  label: 'Pair a correction with its payments',
  clean: C.cleanPairing, draft: (x) => ({ target: {}, change: { no: x.no, payNos: x.payNos, entries: x.entries }, reason: x.reason }), facts: pairFacts,
  build: (draft, f) => {
    if (!f.o) return { error: `${draft.change.no} was not found.` };
    const { entries } = draft.change, bps = uniq([...[...f.pays.values()].map((p) => p.bp), ...entries.map(handBp)]), keys = uniq(namesOf(draft).flatMap((n) => f.backing.keysOf(n))).sort();
    return { target: bps.length === 1 ? { bp: bps[0] } : { bps }, change: { ...draft.change, hands: C.handsOf(entries, (id) => f.hands.get(id).entry), amount: c2(f.o.amount), day: f.o.day || '', lineKeys: keys, lineKey: keys[0] || '' } };
  },
  // One waiting for the correction, for each payment and for each money added by hand (hand:… as tieHandMoney).
  slots: (prop) => [prop.change.no, ...prop.change.payNos, ...(prop.change.entries || []).map((id) => `hand:${id}`)],
  plan: C.pairPlan, apply: applyPair,
  evidence: (f) => ({ lines: uniq([...f.pays.keys(), ...f.hands.keys()].flatMap((n) => f.backing.keysOf(n))).map((k) => ({ d: (f.saved.get(k) || {}).d || '', in: c2((f.saved.get(k) || {}).in) })), ...(f.hands.size ? { notes: C.offNotes([...f.hands.keys()], f.hands, f.credit) } : {}) }),
  // 2.108.0: what the admin sees with the bank lines, worked out when they open it: each payment and each money added by hand, and its line or that it has none.
  shows: async (sid, prop) => C.pairShows(prop.change, await pairFacts(sid, null, prop)),
  needSlip: () => false, recorders: (f) => uniq([...recordersOf(f.o, [...f.pays.values()]), ...[...f.hands.values()].flatMap((h) => [h.credit && h.credit.byEmail, h.entry && h.entry.byEmail])]),
  // Money added by hand keeps the admin's name only (as tieHandMoney).
  recorderNames: (f) => uniq([...f.hands.values()].map((h) => h.credit && h.credit.by)),
  bankAfter: (sid, prop) => (d) => AFTER.paired(d, { no: prop.change.no, corrects: { payNos: prop.change.payNos, entries: prop.change.entries || [], prop: prop.no || '' } }),
  doneRef: pairBack.doneRef, isDone: (d, prop) => !!(d && d.corrects && d.corrects.prop === prop.no), back: pairBack,
});
