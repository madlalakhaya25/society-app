// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.88.0, "Claude proposes the by-hand fixes": the kinds declinePending and bookBankLine of Claude's proposals (the rules are in
// handkinds.js), registered with the 2.84.0 machinery (proposals.js, adminproposals.js): a switch for each kind that starts off, switching
// itself off, two different admins (A accepts; B opens the evidence, then confirms; never A, never the admin Claude works for, never who
// recorded the payment, never their own membership), putting it back within 30 days, the activity log and This week.
//   declinePending  made: in one save with the member, everything checked again in it, the payment is rejected as adminDecidePayment
//                   rejects one (status, the reason the member reads, a copy's bank line marked "same money as"), with declined: the
//                   proposal and the code. Never when it would put the member on hold. Records only: no rand limit (the owner).
//                   Put back: it waits for a check again, when no other payment took its bank line since.
//   bookBankLine    made: in one save, the other money record (M-…, confirmed, with the line and the proposal), its ledger entry (with
//                   the line, so Bank vs app shows the line and the entry together), and the line's statement record (how 'booked',
//                   replacing Claude's own note, kept on it). Money: the line's amount counts in the R500 and the R2,000 a day.
//                   Put back: a second other money record the other way (reverses), its own entry, and the line's note as it was.
import { db, fail } from './core.js';
import { log, withMember, takeNo } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as P from './proposals.js';
import * as H from './handkinds.js';
import { robotFor } from './robot.js';
import { bankTies, hasSlip, tieIndex } from './topup.js';
import { depositId } from './banklines.js';
import { queueLearn } from './afterpay.js';
import { payoutsOf, payoutFor, refundsOf } from './moneyout.js';
import { loadMemory, loadPayers } from './adminpayers.js';
import { whoOf } from './tiematch.js';
import { rand } from './fmt.js';
import { bankFacts, peopleOf, savedLine, memberPays } from './adminbanktools.js';

const S = (sid) => `societies/${sid}`;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
const data = async (r) => (await r.get()).data() || null;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const short = (k) => String(k || '').slice(0, 7);
const uniq = (xs) => [...new Set(xs.filter(Boolean))];
/** A plan that is not ok, thrown so adminproposals.made marks it out of date (stale) or says why it cannot be made (hand). */
const planErr = (plan) => { const e = new Error(plan.why); e.plan = plan.state; throw e; };
/** Who recorded or added the payment (as adminproposals.recordersOf and claim.js): never B. */
const recordersOf = (p) => [p && p.recordedBy, p && p.proofAddedByEmail, p && p.payLinkBy && p.payLinkBy.byEmail].filter(Boolean);
const openCallsOf = (sid) => db().collection(`${S(sid)}/calls`).where('open', '==', true).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() })));
/** The saved bank statements (bankStatements/{from_to}: count and keys of the lines saved with them). The security review of #340:
 * stats/statements is not read here: it lists statements whose dates were saved without their lines. */
export const statementsOf = (sid) => ledger.allData(db().collection(`${S(sid)}/bankStatements`), 'id', 'bank statements');

/* ---------------- declinePending ---------------- */

/** Everything declinePending checks (handkinds.declinePlan). */
async function declineFacts(sid, society, prop) {
  const t = prop.target || {}, ch = prop.change || {};
  const p = await data(ref(sid, `payments/${t.payNo}`));
  if (!p) return { p: null };
  const [member, mine, bf, line, copy, openCalls, requests, boss, roster, statements, payers, memory] = await Promise.all([
    data(ref(sid, `members/${p.bp}`)), memberPays(sid, p.bp), bankFacts(sid), savedLine(sid, ch.lineKey), ch.copyOf ? data(ref(sid, `payments/${ch.copyOf}`)) : null,
    openCallsOf(sid), db().collection(`${S(sid)}/requests`).where('bp', '==', p.bp).limit(50).get().then((x) => x.docs.map((d) => d.data())),
    robotFor(sid), data(ref(sid, 'stats/roster')), statementsOf(sid),
    ch.code === 'someone' ? loadPayers(sid).catch(() => []) : [], ch.code === 'someone' ? loadMemory(sid) : new Map(),
  ]);
  const { ties, loose } = bankTies(p.no, bf.deposits, bf.lines, bf.bank);
  // "someone": the member the line names, and their payments (it must be their money: they have a payment of this amount).
  const other = ch.code === 'someone' && line ? H.namedOther(whoOf(String(line.desc || ''), { people: peopleOf(roster), payers, memory })) : '';
  const otherPays = other && other !== p.bp ? await memberPays(sid, other) : [];
  return { p, member, ties, loose, line, lineTie: ch.lineKey ? bf.lines.find((l) => (l.id || l.key) === ch.lineKey) || null : null,
    copy, copyTies: copy ? bankTies(copy.no, bf.deposits, bf.lines, bf.bank) : { ties: [], loose: [] }, statements, lines: bf.bank.lines,
    waiting: mine.filter((x) => x.status === 'to-check'), openCalls, society, requests, people: peopleOf(roster), payers, memory, other, otherPays,
    boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '', now: Date.now() };
}

/** declinePending, made: rejected in one save with the member, as adminDecidePayment rejects a payment. */
async function applyDecline(sid, actor, society, prop) {
  const no = prop.target.payNo;
  const f = await declineFacts(sid, society, prop);
  if (!f.p) fail(`${no} was not found.`);
  const pRef = ref(sid, `payments/${no}`);
  // Its deposits (a copy's line is marked "same money as"), the member's other waiting payments and the open contributions, read again in the save.
  const deps = (await db().collection(`${S(sid)}/deposits`).where('payNo', '==', no).limit(20).get()).docs.filter((d) => d.data().status === 'assigned').map((d) => d.id);
  const waitNos = f.waiting.filter((x) => x.no !== no).map((x) => x.no), callIds = f.openCalls.map((c) => c.id);
  return withMember(sid, f.p.bp, async (m, tx) => {
    const p = (await tx.get(pRef)).data();
    if (p && p.declined && p.declined.prop === prop.no) fail(P.MADE);
    const claimed = rules.claimBlock(actor.approvedByEmail || actor.email, p, Date.now());
    if (claimed) planErr({ state: 'hand', why: claimed });
    const refs = [...waitNos.map((n) => ref(sid, `payments/${n}`)), ...callIds.map((id) => ref(sid, `calls/${id}`)), ...(prop.change.lineKey ? [ref(sid, `statementLines/${prop.change.lineKey}`), ref(sid, `bankLines/${prop.change.lineKey}`)] : []), ...(prop.change.copyOf ? [ref(sid, `payments/${prop.change.copyOf}`)] : [])];
    const snaps = refs.length ? await tx.getAll(...refs) : [];
    const waiting = [p, ...waitNos.map((n, i) => snaps[i].data()).filter((x) => x && x.status === 'to-check')];
    const openCalls = callIds.map((id, i) => { const s = snaps[waitNos.length + i]; return s.exists && s.data().open ? { id, ...s.data() } : null; }).filter(Boolean);
    let at0 = waitNos.length + callIds.length;
    const lineTie = prop.change.lineKey ? (snaps[at0].exists ? snaps[at0].data() : null) : f.lineTie;
    const line = prop.change.lineKey ? (snaps[at0 + 1].exists ? { ...snaps[at0 + 1].data(), key: prop.change.lineKey } : null) : null;
    if (prop.change.lineKey) at0 += 2;
    const copy = prop.change.copyOf ? snaps[at0].data() || null : null;
    const plan = H.declinePlan(prop, { ...f, p, member: m, waiting, openCalls, lineTie, line, copy, now: Date.now() });
    if (plan.state !== 'ok') planErr(plan);
    // Turning it down must never put the member on hold (goneBlock checked it; checked again here as the reject would).
    if (rules.arrearsHold({ ...m }, Date.now(), { waiting: waiting.filter((x) => x.no !== no), openCalls, society }, '')) planErr({ state: 'hand', why: `turning ${no} down would put ${p.bp} on hold: a person decides it` });
    const at = new Date(), copyOf = prop.change.code === 'copy' ? prop.change.copyOf : '';
    if (copyOf) for (const id of deps) tx.update(ref(sid, `deposits/${id}`), { sameAs: copyOf });
    tx.update(pRef, { status: 'rejected', memberWhy: plan.memberWhy, decidedBy: actor.name, decidedByEmail: actor.approvedByEmail || actor.email, decidedAt: at, checking: null,
      declined: { prop: prop.no, code: prop.change.code, what: plan.what.slice(0, 120), askedBy: actor.askedBy, approvedBy: actor.approvedBy, at, ...(copyOf && deps.length ? { sameAs: deps } : {}) } });
    log(sid, actor, 'Payment rejected', `${no} ${p.bp} ${rand(p.amount)}: ${plan.what} (${prop.no}, Claude's proposal). The member reads: ${plan.memberWhy}`, tx);
    queueLearn(tx, sid, no, actor); // 2.78.0: what is learned from it, after the answer (afterpay.js)
    return { no, bp: p.bp, amount: c2(p.amount), code: prop.change.code };
  });
}

/** The payments on the bank lines of a turned-down payment now (one bank line is never two payments). */
async function onItsLines(sid, no) {
  const bf = await bankFacts(sid);
  const { ties } = bankTies(no, bf.deposits, bf.lines, bf.bank);
  return uniq(ties.flatMap((x) => x.nos)).filter((n) => n !== no);
}
/** Putting a turned-down payment back: it waits for a check again. */
const declineBack = {
  facts: async (sid, society, prop, orig) => {
    const no = orig.target.payNo, [p, nos] = await Promise.all([data(ref(sid, `payments/${no}`)), onItsLines(sid, no)]);
    const others = (await Promise.all(nos.map((n) => data(ref(sid, `payments/${n}`))))).filter(Boolean);
    return { p, orig, others, recorders: recordersOf(p) };
  },
  plan: (prop, f) => H.declineBackPlan(f.orig, f),
  doneRef: (sid, prop) => ref(sid, `payments/${prop.target.payNo}`),
  isDone: (d, prop) => !!(d && d.declined && d.declined.back === prop.no),
  apply: async (sid, actor, society, prop) => {
    const no = prop.target.payNo, nos = await onItsLines(sid, no);
    return db().runTransaction(async (tx) => {
      const pRef = ref(sid, `payments/${no}`);
      const [ps, os, ...rest] = await tx.getAll(pRef, ref(sid, `proposals/${prop.of}`), ...nos.map((n) => ref(sid, `payments/${n}`)));
      const p = ps.data(), orig = os.data();
      if (p && p.declined && p.declined.back === prop.no) fail(P.MADE);
      const plan = H.declineBackPlan(orig, { p, others: rest.map((s) => s.data()).filter(Boolean) });
      if (plan.state !== 'ok') planErr(plan);
      const at = new Date(), d = p.declined;
      for (const id of d.sameAs || []) tx.update(ref(sid, `deposits/${id}`), { sameAs: null });
      tx.update(pRef, { status: 'to-check', memberWhy: '', decidedBy: null, decidedByEmail: null, decidedAt: null,
        declined: { ...d, back: prop.no, backBy: actor.name, backAt: at },
        checks: [p.checks || '', `Put back to check by ${actor.name} (${prop.no}): ${orig.no} had turned it down.`].filter(Boolean).join('; ') });
      tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: at });
      log(sid, actor, 'Payment back to check', `${prop.no} ${no} ${p.bp} ${rand(p.amount)}: ${orig.no} put back, it waits for a check again`, tx);
      return { no, bp: p.bp };
    });
  },
};
const askDeclineBack = async (sid, orig) => {
  const f = await declineBack.facts(sid, {}, null, orig);
  const plan = declineBack.plan(null, f);
  if (plan.state !== 'ok') return plan;
  return { state: 'ok', target: orig.target, before: P.paySnapshot(f.p), change: { ...orig.change, diff: 0 }, slots: orig.slots || [orig.target.payNo] };
};

P.registerKind('declinePending', {
  changes: 'records', approvers: 2, defaultOff: true, putBack: true, noDayCap: true, delta: () => 0, dayAmount: () => 0, capAmount: () => 0,
  label: 'Turn down a payment waiting for its check',
  clean: H.cleanDecline,
  draft: (x) => ({ target: { payNo: x.payNo }, change: { code: x.code, ...(x.lineKey ? { lineKey: x.lineKey } : {}), ...(x.copyOf ? { copyOf: x.copyOf } : {}) }, reason: x.reason }),
  facts: declineFacts,
  // The security review of #340: "someone" is about the other member too (target.bps): an admin who is that member never confirms it.
  build: (draft, f) => (f.p ? { target: { payNo: f.p.no, bp: f.p.bp, ...(f.other && f.other !== f.p.bp ? { bps: [f.other] } : {}) }, before: P.paySnapshot(f.p),
    change: { ...draft.change, amount: c2(f.p.amount), memberWhy: H.DECLINE_CODES[draft.change.code], ...(draft.change.code === 'bank' ? { window: H.bankWindow(f.p) } : {}) } }
    : { error: `${draft.target.payNo} was not found.` }),
  slots: (prop) => [prop.target.payNo, ...(prop.change.lineKey ? [`line:${prop.change.lineKey}`] : [])],
  plan: H.declinePlan, apply: applyDecline,
  evidence: (f, x) => ({ code: x.code, ...(x.lineKey ? { lineKey: x.lineKey } : {}), ...(x.copyOf ? { copyOf: x.copyOf } : {}),
    ...(f.line ? { line: { d: f.line.d || '', in: c2(f.line.in), bal: c2(f.line.bal) } } : {}), ...(x.code === 'bank' && f.p ? { window: H.bankWindow(f.p), statements: H.statementsFor(f.statements, H.bankWindow(f.p)) } : {}),
    ...(f.p && f.p.robotRead && Number(f.p.robotRead.amount) > 0 ? { slipRead: c2(f.p.robotRead.amount) } : {}) }),
  // B opens the bank line (when there is one), the slip (when there is one), and for "no money in the bank" the statement's lines of those days.
  needSlip: (f) => hasSlip(f.p), needLine: (prop) => !!prop.change.lineKey, needStatement: (prop) => prop.change.code === 'bank',
  recorders: (f) => recordersOf(f.p), recorderNames: () => [],
  doneRef: declineBack.doneRef, isDone: (d, prop) => !!(d && d.declined && d.declined.prop === prop.no), back: { ...declineBack, ask: askDeclineBack },
});

/* ---------------- bookBankLine ---------------- */

/** The most other money records read again in one booking's save (there are a few dozen). */
const OTHERS_MAX = 2000;
const lineDeps = (bf, key) => bf.deposits.filter((d) => (d.lineKey || bf.bank.depKey.get(d.id)) === key);

/** Everything bookBankLine checks (handkinds.bookPlan). */
async function bookFacts(sid, society, prop) {
  const key = (prop.change || {}).lineKey, r = H.BOOK_REASONS[(prop.change || {}).reasonCode] || { dir: 'in' };
  const [line, bf, outLine, others, roster] = await Promise.all([savedLine(sid, key), bankFacts(sid), data(ref(sid, `bankOut/${key}`)),
    ledger.allData(db().collection(`${S(sid)}/others`), 'no', 'other money'), data(ref(sid, 'stats/roster'))]);
  const amount = line ? H.lineMoney(line, r.dir) : 0;
  const [requests, payments, refunds] = await Promise.all([
    r.dir === 'out' && line ? ledger.allData(db().collection(`${S(sid)}/requests`), 'no', 'requests') : [],
    r.dir === 'in' && line ? db().collection(`${S(sid)}/payments`).where('amount', '==', amount).limit(200).get().then((x) => x.docs.map((d) => d.data())) : [],
    // The security review of #340: money given back to members who left is money out near the line too (moneyout.refundsOf).
    r.dir === 'out' && line ? db().collection(`${S(sid)}/ledger`).where('kind', '==', 'refund').limit(2000).get().then((x) => refundsOf(x.docs.map((d) => d.data()))) : [],
  ]);
  // A payment counts only when it has no bank record at all (one with a line is that line's money).
  const tiesOf = tieIndex(bf.deposits, bf.lines, bf.bank); // 2.88.2: the records gone through once
  const loose = payments.filter((p) => { const t = tiesOf(p.no); return !t.ties.length && !t.loose.length; });
  return { line, lineTie: bf.lines.find((l) => (l.id || l.key) === key) || null, deps: line ? lineDeps(bf, key) : [], outLine, payout: line && r.dir === 'out' ? payoutFor(line, payoutsOf(requests)) : null,
    others, refunds, payments: loose, people: peopleOf(roster), bf };
}

/** bookBankLine, made: the other money record, its ledger entry and the line's record, in one save, checked again in it. */
async function applyBook(sid, actor, society, prop) {
  const key = prop.change.lineKey;
  const f = await bookFacts(sid, society, prop);
  if (!f.line) fail(`Bank line ${short(key)} is not saved.`);
  const depIds = uniq([...f.deps.map((d) => d.id), await depositId(f.line)]);
  const payNos = f.payments.map((p) => p.no);
  return db().runTransaction(async (tx) => {
    // The security review of #340: every other money record is read again in the save. They are numbered M-0001 up to the counter, so
    // reading the counter and each number sees one recorded meanwhile (a new one moves the counter, and the save tries again). Ten
    // numbers past the counter too (a counter out of step, as adminauth.takeNo skips).
    const cs = await tx.get(ref(sid, 'private/counters'));
    const top = Math.floor(Number((cs.data() || {}).nextOther || 0)) + 10;
    if (top > OTHERS_MAX) planErr({ state: 'hand', why: `more than ${OTHERS_MAX} other money records: book it by hand` });
    const otherNos = Array.from({ length: top }, (_, i) => `M-${String(i + 1).padStart(4, '0')}`);
    const [ls, ts, os, ...rest] = await tx.getAll(ref(sid, `bankLines/${key}`), ref(sid, `statementLines/${key}`), ref(sid, `bankOut/${key}`),
      ...depIds.map((id) => ref(sid, `deposits/${id}`)), ...otherNos.map((n) => ref(sid, `others/${n}`)), ...payNos.map((n) => ref(sid, `payments/${n}`)));
    const line = ls.exists ? { ...ls.data(), key } : null, lineTie = ts.exists ? ts.data() : null;
    if (lineTie && lineTie.prop === prop.no) fail(P.MADE);
    const deps = rest.slice(0, depIds.length).filter((s) => s.exists && s.data().status !== 'rejected').map((s) => ({ ...s.data(), id: s.id }));
    // Any record under another number (made before the counter) is kept from the first read.
    const fresh = rest.slice(depIds.length, depIds.length + otherNos.length).map((s) => s.data()).filter(Boolean);
    const others = [...fresh, ...f.others.filter((o) => o && !otherNos.includes(o.no)), ...f.refunds];
    const payments = rest.slice(depIds.length + otherNos.length).map((s) => s.data()).filter(Boolean);
    const plan = H.bookPlan(prop, { ...f, line, lineTie, deps, outLine: os.exists ? os.data() : null, others, payments });
    if (plan.state !== 'ok') planErr(plan);
    const taken = await takeNo(tx, sid, 'nextOther', 'M-', (n) => ref(sid, `others/${n}`)), no = taken.no;
    taken.save();
    const at = new Date(), byEmail = actor.approvedByEmail || actor.email;
    const o = { no, dir: plan.dir, amount: plan.amount, day: plan.day, reason: plan.words, bankRef: `bank line ${short(key)}`, status: 'confirmed',
      recordedBy: actor.askedBy, decidedBy: actor.approvedBy, decidedByEmail: byEmail, decidedAt: at, note: `Claude's proposal ${prop.no}`, line: key, prop: prop.no, at };
    tx.create(ref(sid, `others/${no}`), o);
    tx.create(ledger.ledgerRef(sid, ledger.otherEntryId(no)), { ...ledger.otherEntry(o, { by: actor.name, byEmail, at }), line: key, prop: prop.no });
    const { robot: _r, ...was } = lineTie || {};
    tx.set(ref(sid, `statementLines/${key}`), { key, d: line.d, desc: line.desc || '', amount: plan.amount, dir: plan.dir, payNos: [], how: 'booked', other: no, prop: prop.no,
      note: `${plan.words} · ${no} (${prop.no})`.slice(0, 160), by: actor.name, byEmail, approvedBy: actor.approvedBy, at, ...(lineTie ? { was: { ...was, robot: !!lineTie.robot } } : {}) });
    log(sid, actor, plan.dir === 'in' ? 'Confirmed money in' : 'Confirmed money out', `${no} ${rand(plan.amount)} ${plan.words}: booked from bank line ${short(key)} (${plan.day}), Claude's proposal ${prop.no}`, tx);
    return { other: no, amount: plan.amount, dir: plan.dir, lineKey: key };
  });
}

/** Putting a booking back: the same money the other way, and the line's note as it was. */
const bookBack = {
  facts: async (sid, society, prop, orig) => {
    const no = ((orig && orig.result) || {}).other;
    const [other, lineTie] = await Promise.all([no ? data(ref(sid, `others/${no}`)) : null, data(ref(sid, `statementLines/${orig.change.lineKey}`))]);
    return { p: null, orig, other, lineTie, recorders: [] };
  },
  plan: (prop, f) => H.bookBackPlan(f.orig, f),
  doneRef: (sid, prop) => ref(sid, `proposals/${prop.of}`),
  isDone: (d, prop) => !!(d && d.putBack === prop.no),
  apply: async (sid, actor, society, prop) => db().runTransaction(async (tx) => {
    const os = await tx.get(ref(sid, `proposals/${prop.of}`));
    const orig = os.data();
    if (orig.putBack === prop.no) fail(P.MADE);
    const key = orig.change.lineKey, first = (orig.result || {}).other;
    const [xs, ts] = await tx.getAll(ref(sid, `others/${first || 'M-0000'}`), ref(sid, `statementLines/${key}`));
    const other = xs.exists ? xs.data() : null, lineTie = ts.exists ? ts.data() : null;
    const plan = H.bookBackPlan(orig, { other, lineTie });
    if (plan.state !== 'ok') planErr(plan);
    const taken = await takeNo(tx, sid, 'nextOther', 'M-', (n) => ref(sid, `others/${n}`)), no = taken.no;
    taken.save();
    const at = new Date(), byEmail = actor.approvedByEmail || actor.email, dir = other.dir === 'in' ? 'out' : 'in';
    // The security review of #340: the put-back is dated the day it is made (the ledger never goes back in time); it points at the booking.
    const o = { no, dir, amount: c2(other.amount), day: rules.saDay(at.getTime()), reason: `Put back: ${other.reason}`.slice(0, 120), bankRef: other.bankRef, status: 'confirmed',
      recordedBy: actor.askedBy, decidedBy: actor.approvedBy, decidedByEmail: byEmail, decidedAt: at, note: `${prop.no} puts back ${orig.no}`, line: key, reverses: other.no, prop: prop.no, at };
    tx.create(ref(sid, `others/${no}`), o);
    tx.create(ledger.ledgerRef(sid, ledger.otherEntryId(no)), { ...ledger.otherEntry(o, { by: actor.name, byEmail, at }), reverses: ledger.otherEntryId(other.no), prop: prop.no });
    tx.update(ref(sid, `others/${other.no}`), { reversedBy: no });
    if (lineTie.was) tx.set(ref(sid, `statementLines/${key}`), lineTie.was); else tx.delete(ref(sid, `statementLines/${key}`));
    tx.update(ref(sid, `proposals/${orig.no}`), { putBack: prop.no, putBackAt: at });
    log(sid, actor, dir === 'in' ? 'Confirmed money in' : 'Confirmed money out', `${no} ${rand(o.amount)}: puts back ${other.no} (${orig.no}), bank line ${short(key)} is as it was (${prop.no})`, tx);
    return { other: no, reverses: other.no };
  }),
};
const askBookBack = async (sid, orig) => {
  const f = await bookBack.facts(sid, {}, null, orig);
  const plan = bookBack.plan(null, f);
  if (plan.state !== 'ok') return plan;
  return { state: 'ok', target: orig.target, before: null, change: { ...orig.change, diff: plan.diff }, slots: orig.slots || [`line:${orig.change.lineKey}`] };
};

P.registerKind('bookBankLine', {
  changes: 'money', approvers: 2, defaultOff: true, putBack: true, delta: (plan) => plan.diff, dayAmount: (prop) => c2((prop.change || {}).amount), capAmount: (plan) => plan.amount,
  label: 'Book a bank line that is no member\'s money',
  clean: H.cleanBook, draft: (x) => ({ target: { lineKey: x.lineKey }, change: { lineKey: x.lineKey, reasonCode: x.reasonCode }, reason: x.reason }), facts: bookFacts,
  build: (draft, f) => (f.line ? { target: { lineKey: f.line.key }, before: null,
    change: { ...draft.change, amount: H.lineMoney(f.line, (H.BOOK_REASONS[draft.change.reasonCode] || {}).dir), dir: (H.BOOK_REASONS[draft.change.reasonCode] || {}).dir || '', d: f.line.d || '' } }
    : { error: `bank line ${short(draft.target.lineKey)} is not saved` }),
  slots: (prop) => [`line:${prop.change.lineKey}`],
  plan: (prop, f) => H.bookPlan(prop, { ...f, others: [...(f.others || []), ...(f.refunds || [])] }), apply: applyBook,
  evidence: (f, x) => ({ lineKey: x.lineKey, reasonCode: x.reasonCode, ...(f.line ? { line: { d: f.line.d || '', in: c2(f.line.in), out: c2(f.line.out), fee: c2(f.line.fee), bal: c2(f.line.bal) } } : {}) }),
  needSlip: () => false, needLine: () => true, recorders: () => [], recorderNames: () => [],
  // Made: the line's record is this booking's (written in the same save as the money record and its entry).
  doneRef: (sid, prop) => ref(sid, `statementLines/${prop.change.lineKey}`), isDone: (d, prop) => !!(d && d.how === 'booked' && d.prop === prop.no), back: { ...bookBack, ask: askBookBack },
});

/* ---------------- the candidates Claude reads (numbers only) ---------------- */

/** adminProposals { op: 'candidates', what: 'declines' | 'bookings' } (read only, numbers only). */
export async function handCandidates(sid, what) {
  const bf = await bankFacts(sid);
  const [roster, statements] = await Promise.all([data(ref(sid, 'stats/roster')), statementsOf(sid)]);
  const people = peopleOf(roster);
  if (what === 'declines') {
    const waiting = await ledger.allData(db().collection(`${S(sid)}/payments`).where('status', '==', 'to-check'), 'no', 'payments');
    return { what, list: H.declineHints({ waiting, tiesOf: tieIndex(bf.deposits, bf.lines, bf.bank), statements, lines: bf.bank.lines, people }) };
  }
  const others = await ledger.allData(db().collection(`${S(sid)}/others`), 'no', 'other money');
  const busy = new Set([...bf.lines.filter((l) => (l.payNos || []).length || !l.robot).map((l) => l.id || l.key), ...bf.deposits.map((d) => d.lineKey || bf.bank.depKey.get(d.id)).filter(Boolean),
    ...others.filter((o) => o && o.line && !o.reverses && !o.reversedBy).map((o) => o.line)]);
  return { what: 'bookings', list: H.bookHints({ lines: bf.bank.lines, busy, people }) };
}
