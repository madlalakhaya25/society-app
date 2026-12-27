// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0 (WO-09), "Undo money that should not count": the kind undoCounted of Claude's proposals (the rules are in undocounted.js),
// registered with the 2.84.0 machinery (proposals.js, adminproposals.js): a switch that starts off, two different admins (A accepts; B
// opens the slip when there is one, and the bank line or the bank statement of its days, then confirms), the R500 and the R2,000 a day.
//   made      release 2's reverse, in its own save (adminreverse.js reversePayment): the member as its plan says, the payment undone, and a new
//             ledger entry that takes the money back out. Everything is planned again in that save, and it must be the same steps.
//   put back  never: the payment can be recorded again.
import { db, fail } from './core.js';
import * as P from './proposals.js';
import * as U from './undocounted.js';
import { robotFor } from './robot.js';
import { AFTER } from './propeffect.js';
import { bankTies, hasSlip } from './topup.js';
import { GONE } from './undoneline.js';
import { givenBack } from './boost.js';
import { bankWindow, someoneElse, statementsFor } from './handkinds.js';
import { statementsOf } from './adminhandkinds.js';
import { loadMemory, loadPayers } from './adminpayers.js';
import { bankFacts, peopleOf, savedLine } from './adminbanktools.js';
import { reverseFacts, reversePayment, reversePlanOf } from './adminreverse.js';

const S = (sid) => `societies/${sid}`;
const data = async (path) => (await db().doc(path).get()).data() || null;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const recordersOf = (p) => [p && p.recordedBy, p && p.proofAddedByEmail, p && p.payLinkBy && p.payLinkBy.byEmail].filter(Boolean); // as adminproposals.recordersOf

/** The bank lines that are another payment's money (one that counts or waits), or that an admin booked, noted or parked. */
async function takenLines(sid, bf, no) {
  const on = new Map(); // key -> the payments its records name
  const put = (key, nos) => { if (key) on.set(key, [...(on.get(key) || []), ...nos.filter(Boolean).map(String)]); };
  for (const l of bf.lines) put(String(l.id || l.key), l.payNos || []);
  for (const d of bf.deposits) if (d.status === 'assigned') put(d.lineKey || bf.bank.depKey.get(d.id), [d.payNo, ...(d.alsoPays || [])]);
  const nos = [...new Set([...on.values()].flat())].filter((n) => n !== no);
  const gone = new Set((nos.length ? await db().getAll(...nos.map((n) => db().doc(`${S(sid)}/payments/${n}`))) : []).map((s, i) => (!s.exists || GONE.includes(s.data().status) ? nos[i] : '')).filter(Boolean));
  const out = new Set([...on].filter(([, list]) => (list.length ? list.some((n) => n !== no && !gone.has(n)) : true)).map(([k]) => k)); // a record naming no payment is a note
  for (const l of bf.bank.lines) if (l && (l.handTie || l.park)) out.add(l.key);
  return out;
}

/** Everything undoCounted checks (undocounted.countedPlan), with release 2's plan. */
async function countedFacts(sid, society, prop) {
  const { payNo } = prop.target || {}, ch = prop.change || {};
  if (!(await data(`${S(sid)}/payments/${payNo}`))) return { p: null };
  const [r, given, bf, line, boss, roster, statements, payers, memory] = await Promise.all([
    reverseFacts(sid, payNo), givenBack(sid), bankFacts(sid), savedLine(sid, ch.lineKey), robotFor(sid), data(`${S(sid)}/stats/roster`), statementsOf(sid),
    ch.code === 'someone' ? loadPayers(sid).catch(() => []) : [], ch.code === 'someone' ? loadMemory(sid) : new Map()]);
  const reverse = reversePlanOf(r, society, given), people = peopleOf(roster), { ties, loose } = bankTies(payNo, bf.deposits, bf.lines, bf.bank);
  const asked = (field, v) => db().collection(`${S(sid)}/requests`).where(field, '==', v).limit(50).get().then((x) => x.docs.map((d) => d.data()));
  const [requests, callRequests, taken] = await Promise.all([asked('bp', r.p.bp), Promise.all(reverse.owed.map((id) => asked('callId', id))).then((x) => x.flat()), ch.code === 'bank' ? takenLines(sid, bf, payNo) : new Set()]);
  return { ...r, mine: r.pays, reverse, ties, loose, line, taken, statements, lines: bf.bank.lines, noted: bf.lines.some((l) => (l.id || l.key) === `pay-${payNo}`), people, payers, memory, requests, callRequests,
    other: line ? someoneElse(line, ch.lineKey, r.p.bp, { people, payers, memory }).other || '' : '', boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '', now: Date.now() };
}

async function applyCounted(sid, actor, society, prop) {
  const { payNo } = prop.target, { code, steps } = prop.change;
  if (((await data(`${S(sid)}/payments/${payNo}`)) || {}).status === 'confirmed') {
    const plan = U.countedPlan(prop, await countedFacts(sid, society, prop)); // the bank's side, just before; the member's side is planned again in the save
    if (plan.state !== 'ok') { const e = new Error(plan.why); e.plan = plan.state; throw e; }
  }
  const r = await reversePayment(sid, actor, society, { no: payNo, reason: U.COUNTED_CODES[code], memberWhy: code, steps, prop: prop.no });
  return { no: payNo, bp: prop.target.bp, amount: prop.change.amount, owes: r.owes };
}

P.registerKind('undoCounted', {
  changes: 'money', approvers: 2, defaultOff: true, putBack: false, certain: true, label: 'Undo money that should not count',
  delta: (plan) => -plan.diff, capAmount: (plan) => plan.amount,
  clean: U.cleanCounted, draft: (x) => ({ target: { payNo: x.payNo }, change: { code: x.code, ...(x.lineKey ? { lineKey: x.lineKey } : {}) }, reason: x.reason }), facts: countedFacts,
  // The other member is part of it (target.bps): an admin who is that member never confirms it.
  build: (draft, f) => (f.p ? { target: { payNo: f.p.no, bp: f.p.bp, ...(draft.change.code === 'someone' && f.other ? { bps: [f.other] } : {}) }, before: P.paySnapshot(f.p),
    change: { ...draft.change, amount: c2(f.p.amount), steps: f.reverse.steps, ...(draft.change.code === 'bank' ? { window: bankWindow(f.p) } : {}) } } : { error: `${draft.target.payNo} was not found.` }),
  slots: (prop) => [prop.target.payNo, ...(prop.change.lineKey ? [`line:${prop.change.lineKey}`] : [])],
  plan: U.countedPlan, apply: applyCounted,
  evidence: (f, x) => ({ code: x.code, ...(f.line ? { lineKey: x.lineKey, line: { d: f.line.d || '', in: c2(f.line.in), bal: c2(f.line.bal) } } : { window: bankWindow(f.p), statements: statementsFor(f.statements, bankWindow(f.p)) }),
    ...(f.p.robotRead && Number(f.p.robotRead.amount) > 0 ? { slipRead: c2(f.p.robotRead.amount) } : {}) }),
  needSlip: (f) => hasSlip(f.p), needLine: (prop) => prop.change.code === 'someone', needStatement: (prop) => prop.change.code === 'bank',
  recorders: (f) => recordersOf(f.p), recorderNames: () => [],
  memberAfter: (f, plan) => plan.member.after,
  bankAfter: (sid, prop, plan, f) => (d) => AFTER.undone(d, { p: f.p, reason: U.COUNTED_CODES[prop.change.code], memberWhy: prop.change.code }),
  doneRef: (sid, prop) => db().doc(`${S(sid)}/payments/${prop.target.payNo}`), isDone: (d, prop) => !!(d && d.reversed && d.reversed.prop === prop.no),
});
