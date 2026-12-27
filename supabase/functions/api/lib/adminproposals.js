// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.0, "Claude proposes, two admins approve" (the rules are in proposals.js). Money > Fix the money > Claude's proposals.
//   adminProposalAdd     Claude (the robot) only: propose a fix of a kind it may (proposals/{Q-…}, status proposed). Checked now, with
//                        the caps; a person never makes one here (they fix by hand, or ask for a put-back).
//   adminProposals       full admins and Claude: the list, the switch and today's counts (only reads).
//                        2.85.2: op 'waiting', what To do needs for its line "Claude's proposals: N wait for you" (only reads).
//   adminProposalOpen    full admins (people): open the slip or the bank line on a card. The server keeps that this admin opened it:
//                        B's Confirm works only after B opened both (the bank line alone when there is no slip).
//   adminProposalDecide  full admins (people): accept (A), confirm (B, at most 10 at once) or turn down (with a one-tap reason).
//                        Everything is checked again at each step; a proposal whose record changed is "out of date" (stale).
//                        2.88.9: 'unaccept', the admin who accepted it takes the accept back (or a super admin, with a reason): it
//                        waits to be accepted again, by anyone.
//   adminProposalPutBack full admins (people): ask to put a confirmed change back within 30 days; the asker is A, a different full
//                        admin confirms it as B, the same steps.
//   adminProposalSwitch  super admins: Claude's proposals on or off (why, to switch off), or one kind on or off; 2.87.1: the clean-up
//                        limits on (for at most 30 days) or off.
// Never Claude for anything but proposing and reading, never a view as a member (app.js refuses every change in a view), never for an
// admin's own membership. Every step writes a line to the activity log (numbers only, never a name), and every robot call is kept
// in robotCalls (app.js).
// The security review of #327 (24 Dec 2026): a decided proposal is never marked out of date or expired (only in a save, while it waits);
// the waiting cap (100 since 2.85.5) and one proposal per payment are checked in the save (private/proposalsOpen); the switch is changed in a save and
// a kind only ever switches itself OFF; the list reads the waiting ones and the last 37 days, newest first; a put-back is not counted in
// the R2,000 a day, is checked again for its 30 days when confirmed, and stays possible while Claude's proposals are switched off (off
// freezes new changes, never undoing one).
// 2.83.0 merged in the kind topUp (accepting it asked a top-up as that admin). 2.91.7 (the owner, 26 Dec 2026): retired with
// undoInsideCopy and untieSecondLine, none ever made; declinePending and bookBankLine are no longer proposed (stopNew), and one already
// made is decided and put back as before until proposals.js STOP_NEW_UNTIL. Claude's top-up suggestion (admintopup.js) stays.
// 2.85.0, "Bank-line tools" (adminbanktools.js): kinds that change records, not money, plug in here with a few hooks on the kind:
// draft/build (what Claude sends becomes the proposal's target and change), slots (one waiting a payment, a bank line or a hand entry),
// capAmount/dayAmount (the money a proposal is about, for the R500 and the R2,000 a day), recorderNames, doneRef/isDone (a stopped
// confirm is put right) and back (how a confirmed change is put back). setAmount and putBack work as before.
// 2.86.0 (adminlinemove.js): moveToLine has two bank lines; B opens both (adminProposalOpen what 'from': the line it is on now).
// 2.87.1: a kind with its own limits (setMethod) is counted only in them (private/proposalDays madeBy, by kind); a super admin switches
// the clean-up limits on for at most 30 days (adminProposalSwitch cleanup); both are read in the save that makes a proposal.
// 2.105.0 (WO-08): evidence is required (P.cleanProof) for every kind that changes money or records; what a proposal does to the member and
// to Bank vs app is kept on it (effect, adminpropeffect.js) and worked out again when it is accepted: something else by then is not
// accepted, the new one is shown and the admin looks again. One Claude is only "likely" of is decided on its own. A proposal saved
// before 2.105.0 has neither: it opens, is decided and is put back as before.
import { onCall, fail, db, env, HttpsError } from './core.js';
import { asAdmin, log, withMember, nextNo } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as P from './proposals.js';
import { robotFor, adminsOf, bossOf } from './robot.js';
import { payOpenFromCredit, openCallsOldestFirst, waitingOf } from './admincalls.js';
import { callsInTx } from './admindoubles.js';
import { bankTies, hasSlip } from './topup.js';
import { bankOf } from './admintopup.js';
import { rand } from './fmt.js';
import { aloneOn, isAlone, isOwnBp, aloneMark, ALONE_WORDS } from './alone.js'; // 2.89.0: a super admin confirms alone while the setting is on
import { proposalCandidates } from './adminbanktools.js'; // registers removeCopy, tieHandMoney and setMethod
import { moveCandidates } from './adminlinemove.js'; // 2.86.0: registers moveToLine
import { statementsOf } from './adminhandkinds.js'; // 2.88.0: registers declinePending and bookBankLine (2.91.7: no new ones)
import { moreCandidates } from './adminmorekinds.js'; // 2.88.1: registers setPaidDate (2.91.7: undoInsideCopy and untieSecondLine retired)
import './adminundocounted.js'; // 2.105.0 (WO-09): registers undoCounted
import './adminpaircorrection.js'; // 2.105.0 (WO-09): registers pairCorrection
import { covered, statementsFor } from './handkinds.js';
import { effectOf } from './adminpropeffect.js'; // 2.105.0: what a proposal changes
import { askedClosed } from './closemonth.js'; // 2.107.0: a closed month
import { AFTER, effectLines, effectMoved, isLikely, proofLines } from './propeffect.js';

const S = (sid) => `societies/${sid}`;
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const propRef = (sid, no) => db().doc(`${S(sid)}/proposals/${no}`);
const switchRef = (sid) => db().doc(`${S(sid)}/private/proposals`);
const countRef = (sid) => db().doc(`${S(sid)}/private/proposalDays`);
const payRef = (sid, no) => db().doc(`${S(sid)}/payments/${no}`);
const ROBOT_NO = 'Claude (the robot) cannot do this. A person must do it in the app.';
/** A running confirm that has not finished after this long (the server stopped) may be confirmed again; making it twice is refused. */
const RUNNING_MS = 2 * 60e3;
const MADE = 'already made';
/** A reason inside a sentence: without its own full stop (undoPlan's words end with one). */
const bare = (x) => String(x || '').replace(/\.+$/, '');

const openRef = (sid) => db().doc(`${S(sid)}/private/proposalsOpen`);
/** 2.91.7: the candidate lists of kinds Claude no longer proposes (proposals.js RETIRED_KINDS and stopNew). */
const RETIRED_LISTS = Object.freeze(['declines', 'bookings', 'insides', 'unties']);
/** 2.91.7: the saved switches of the kinds Claude may still propose; one saved for a retired kind is never used, so never shown. */
const liveKinds = (kinds) => Object.fromEntries(Object.entries(kinds || {}).filter(([k]) => P.mayPropose(k)));
const DAY = 864e5;
/** 2.87.1: the most waiting proposals read at once (300 shared and 500 setMethod with the clean-up limits on, and put-backs). */
const WAIT_READ = 1000;
/** The limits now, for the page and for Claude: the shared ones, and each kind with its own (2.87.1). */
const capsList = (sw, now) => {
  const shared = P.capsOf('', sw, now);
  const own = Object.fromEntries(P.kinds().filter((k) => P.kindOf(k).ownCaps).map((k) => { const c = P.capsOf(k, sw, now); return [k, { waiting: c.waiting, made: c.made }]; }));
  return { each: P.CAP_EACH, day: P.CAP_DAY, waiting: shared.waiting, made: shared.made, own, confirmAtOnce: P.CONFIRM_MAX };
};
/** The clean-up limits as the page shows them: on, until; who switched them only for a person (never for Claude). */
const cleanupOf = (sw, now, admin) => {
  const c = sw.cleanup || {}, on = P.cleanupOn(sw, now);
  return { on, ...(on ? { until: P.cleanupUntil(sw, now) } : {}), days: P.CLEANUP_DAYS, ...(!admin.robot && c.by ? { by: c.by, at: c.at || null, ...(c.offBy ? { offBy: c.offBy, offAt: c.offAt || null } : {}) } : {}) };
};
const switchOf = async (sid) => (await switchRef(sid).get()).data() || {};
/** A random id for one confirm, so only that confirm gives its claim back. */
const runId = () => Math.random().toString(36).slice(2, 12);
/** What one waiting proposal holds, so two never wait for the same thing: its payment, or what its kind says (2.85.0, slots). */
const slotsOf = (v) => (v && Array.isArray(v.slots) && v.slots.length ? v.slots : [v && v.payNo].filter(Boolean));
/** The waiting proposal (its Q number) that holds any of these, or null. */
const holding = (open, slots) => Object.entries(open).find(([, v]) => v && slotsOf(v).some((x) => slots.includes(x))) || null;
/** What a slot is, in words: a payment number, a bank line or a hand entry. */
const slotWords = (x) => (/^line:/.test(x) ? `bank line ${x.slice(5, 12)}` : /^hand:/.test(x) ? 'that money added by hand' : x);
/**
 * The kind a proposal is made with. A put-back of a 2.85.0 kind (ofKind) is made with that kind's own back hooks, with the put-back's
 * rules: asked by a person, never counted in the R2,000 a day, checked again for its 30 days.
 */
function defOf(prop) {
  if (!(prop && prop.kind === 'putBack' && prop.ofKind)) return P.kindOf(prop && prop.kind);
  const k = P.kindOf(prop.ofKind), b = k && k.back, base = P.kindOf('putBack');
  if (!b) return null;
  return { ...base, doneRef: b.doneRef, isDone: b.isDone, apply: b.apply,
    facts: async (sid, society, x) => b.facts(sid, society, x, (await propRef(sid, x.of).get()).data() || null),
    plan: (x, f) => {
      const moved = f.p && x.before ? P.snapshotDiff(x.before, f.p) : '';
      if (moved) return { state: 'stale', why: `${x.target.payNo} changed since the put-back was asked: ${moved}` };
      const late = f.orig ? Date.now() - (rules.toMs((f.orig.confirmed || {}).at) || 0) > P.PUT_BACK_DAYS * DAY : true;
      if (late) return { state: 'hand', why: `${x.of} was confirmed more than ${P.PUT_BACK_DAYS} days ago` };
      return b.plan(x, f);
    },
    needSlip: (f) => hasSlip(f.p), recorders: (f) => f.recorders || [], recorderNames: () => [] };
}
/** Is this a running confirm that stopped (the server stopped)? */
const stuck = (x) => !!x && x.status === 'running' && Date.now() - (rules.toMs(x.runAt) || 0) > RUNNING_MS;
/**
 * Mark a proposal out of date or expired in a save, only while it still waits (the review of #327: a second Confirm must never turn a
 * confirmed or turned-down one into "out of date"). A running one that stopped counts as waiting. True when it was marked.
 */
function markWaiting(sid, no, fields) {
  return db().runTransaction(async (tx) => {
    const cur = (await tx.get(propRef(sid, no))).data();
    if (!cur || !(P.WAITING.includes(cur.status) || stuck(cur))) return false;
    tx.update(propRef(sid, no), fields);
    return true;
  });
}
/** A give-back (today's count, a claim) that could not be saved is never silent: it goes to the server log and the activity log. */
async function giveBackFailed(sid, admin, prop, err) {
  const why = String((err && err.message) || err).slice(0, 200);
  console.error(`proposal ${prop.no}: give-back failed: ${why}`);
  await log(sid, admin, "Claude's proposal: give-back failed", `${prop.no} ${P.propWords(prop)}: ${why}. A stuck one is put right on the next look`).catch(() => {});
}
/**
 * The re-review of #327: a proposal left "running" for more than 2 minutes (the server stopped between the claim and the change) is
 * put right in a save, on any read, open or decision. Made already: confirmed (a change on the payment). Not made: back to how it waited
 * (runFrom: proposed or accepted), with today's count given back. Returns the proposal as it is now. (2.91.7: a top-up proposal, which
 * read "asked" when it had been made, is retired; none was ever made.)
 */
async function recoverStuck(sid, admin, prop) {
  if (!stuck(prop)) return prop;
  const payNo = prop.payNo || (prop.target || {}).payNo;
  // 2.85.0: a kind that says where its change is kept (doneRef) and how to see it was made (isDone).
  const def = defOf(prop), dRef = def && def.doneRef ? def.doneRef(sid, prop) : null;
  const out = await db().runTransaction(async (tx) => {
    const [cur0, cs0, pay0, done0] = await Promise.all([tx.get(propRef(sid, prop.no)), tx.get(countRef(sid)), payNo ? tx.get(payRef(sid, payNo)) : null, dRef ? tx.get(dRef) : null]);
    const cur = cur0.data();
    if (!stuck(cur)) return { cur, what: '' };
    const pay = (pay0 && pay0.data()) || {}, cs = cs0.data() || {}, at = new Date(), by = { by: cur.runBy || '', byEmail: cur.runByEmail || '' };
    let fields, what;
    if (dRef ? def.isDone(done0.data() || null, cur) : (pay.amountSets || []).some((x) => x && x.prop === cur.no)) {
      fields = { status: 'confirmed', confirmed: { ...by, at, ...(cur.runOverride ? { override: cur.runOverride } : {}) }, ...(cur.runAlone ? { alone: cur.runAlone } : {}), result: { already: true } }; // 2.85.2, 2.89.0: kept
      what = `it had been made: it reads confirmed; nothing was made again${cur.runAlone ? `. It was ${ALONE_WORDS}` : ''}`;
    } else {
      const back = cur.runFrom || 'accepted';
      if (cur.runDay && cs.day === cur.runDay && Number(cur.runAmount) > 0) tx.set(countRef(sid), { ...cs, confirmed: c2(Number(cs.confirmed || 0) - Number(cur.runAmount)) });
      fields = { status: back, lastTry: { by: by.by, at, error: 'the server stopped before it was made' } };
      what = `nothing had been made: it waits again (${back}), today's count given back`;
    }
    tx.update(propRef(sid, cur.no), { ...fields, runId: null });
    return { cur: { ...cur, ...fields }, what };
  });
  if (out.what) await log(sid, admin, "Claude's proposal put right after a stop", `${prop.no} ${P.propWords(prop)}: ${out.what}`).catch(() => {});
  if (out.cur && out.cur.status === 'confirmed' && prop.kind === 'putBack') await autoSwitch(sid, admin, (await propRef(sid, prop.of).get()).data()?.kind || 'setAmount');
  return out.cur || prop;
}
/**
 * The proposals still waiting, as the save sees them (the review of #327: the caps are checked inside the save, where a list cannot be
 * read): private/proposalsOpen keeps { open: { [Q-no]: { payNo, kind, of } } }; each one listed is read again and kept only while it waits.
 */
async function openInTx(tx, sid, now = Date.now()) {
  const o = (await tx.get(openRef(sid))).data() || {};
  const entries = Object.entries(o.open || {});
  const snaps = entries.length ? await tx.getAll(...entries.map(([q]) => propRef(sid, q))) : [];
  const live = {};
  snaps.forEach((sn, i) => { const d = sn.data(); if (d && (P.WAITING.includes(d.status) || d.status === 'running') && !P.isExpired(d, now)) live[entries[i][0]] = entries[i][1]; });
  return live;
}
/** The proposals an admin may still look at: every one waiting, and those made in the last 37 days (30 to put back, 7 to wait), newest first. */
async function recentProposals(sid, now = Date.now()) {
  const col = db().collection(`${S(sid)}/proposals`);
  const [waiting, recent] = await Promise.all([col.where('status', 'in', [...P.WAITING, 'running']).limit(WAIT_READ).get(),
    col.where('createdAt', '>=', new Date(now - (P.PUT_BACK_DAYS + P.EXPIRE_DAYS) * DAY)).limit(2000).get()]);
  const byNo = new Map();
  for (const d of [...recent.docs, ...waiting.docs]) { const x = d.data(); if (x && x.no) byNo.set(x.no, x); }
  const n = (x) => Number(String(x.no || '').replace(/\D/g, '')) || 0;
  return [...byNo.values()].sort((a, b) => n(b) - n(a)); // by number: Q-10000 after Q-9999
}
/** Today's counts (South African day): { day, made, madeBy (2.87.1: kinds with their own limits), confirmed (rands) }, reset each day. */
const today = (c, now = Date.now()) => { const day = rules.saDay(now); return c && c.day === day ? { day, made: Number(c.made || 0), ...(c.madeBy ? { madeBy: { ...c.madeBy } } : {}), confirmed: c2(c.confirmed) } : { day, made: 0, confirmed: 0 }; };
/** The admin as a person: never Claude, always a full admin. */
const person = (admin) => { if (!admin || admin.robot) throw new HttpsError('permission-denied', ROBOT_NO); return admin; };

/* ---------------- the kinds: setAmount and putBack ---------------- */

/** What setAmount reads to be checked (outside a save): the payment, the member, the bank line and its tie, the contributions, requests. */
async function setAmountFacts(sid, society, prop, p0 = null) {
  const t = prop.target || {}, key = (prop.change || {}).lineKey;
  const p = p0 || (await payRef(sid, t.payNo).get()).data() || null;
  const bp = (p && p.bp) || t.bp;
  // Every bank record naming the payment (the review of #327: a payment over two lines must never be set to one of them).
  const withId = (c, k) => ledger.keptAll(`${S(sid)}/${c}`, 'all', db().collection(`${S(sid)}/${c}`), k, c).then((d) => d.map((x) => ({ ...x.data(), id: x.id }))); // 2.88.2: kept while unchanged
  const [member, line, depositsAll, linesAll, calls, requests, boss, payEntry] = await Promise.all([
    bp ? db().doc(`${S(sid)}/members/${bp}`).get().then((d) => d.data() || null) : null,
    db().doc(`${S(sid)}/bankLines/${key}`).get().then((d) => (d.exists ? { ...d.data(), key } : null)),
    withId('deposits', 'id'), withId('statementLines', 'key'),
    db().collection(`${S(sid)}/calls`).get().then((x) => x.docs.map((d) => ({ id: d.id, ...d.data() }))),
    bp ? db().collection(`${S(sid)}/requests`).where('bp', '==', bp).limit(50).get().then((x) => x.docs.map((d) => d.data())) : [],
    robotFor(sid),
    p ? ledger.ledgerRef(sid, ledger.payEntryId(p.no, ledger.payRound(p))).get().then((d) => d.data() || null) : null,
  ]);
  // 2.84.1: each saved bank line once (an old deposit and its statement line are one money); a record that is no saved line is loose.
  const bank = await bankOf(sid, depositsAll);
  const { ties, loose } = p ? bankTies(p.no, depositsAll, linesAll, bank) : { ties: [], loose: [] };
  // The requests of the open contributions it could make owed again: was a family already paid from them?
  const open = calls.filter((c) => c.open).map((c) => c.id);
  const callRequests = open.length ? (await Promise.all(open.map((id) => db().collection(`${S(sid)}/requests`).where('callId', '==', id).limit(5).get()))).flatMap((x) => x.docs.map((d) => d.data())) : [];
  return { p, member, line, ties, loose, bank, payEntry, calls, requests, callRequests, levy: Number(society.levy || 0), boss: (boss && boss.bp) || '', bossEmail: (boss && boss.email) || '' };
}

/** setAmount, made (a different full admin confirmed it): one save with the member, the payment and the ledger. */
async function applySetAmount(sid, actor, society, prop) {
  const no = prop.target.payNo;
  const pRef = payRef(sid, no);
  const facts = await setAmountFacts(sid, society, prop);
  if (!facts.p) fail(`${no} was not found.`);
  // 2.93.0: a person asked it ("Put the amount right", amountright.js): not Claude's, so "the admin Claude works for" is not its rule (the
  // asker's and the confirmer's own membership are refused by the ask and by confirmBlock, as for every proposal).
  if ((P.kindOf(prop.kind) || {}).person) facts.boss = '';
  return withMember(sid, facts.p.bp, async (m, tx) => {
    const p = (await tx.get(pRef)).data();
    if ((p.amountSets || []).some((s) => s && s.prop === prop.no)) fail(MADE);
    const live = await callsInTx(tx, sid, facts.calls);
    const lineSnap = await tx.get(db().doc(`${S(sid)}/bankLines/${prop.change.lineKey}`));
    const r = ledger.payRound(p);
    const payEntry = (await tx.get(ledger.ledgerRef(sid, ledger.payEntryId(no, r)))).data() || null;
    // The bank records found before the save, read again in it: a tie changed meanwhile is caught (a new record is caught by the read just before).
    // 2.84.1: every record of each line (an old deposit and its statement line), and the loose ones, read again.
    const recs = [...facts.ties.flatMap((t) => t.recs || [{ kind: t.kind, id: t.id }]), ...(facts.loose || [])];
    const tieRefs = recs.map((x) => db().doc(`${S(sid)}/${x.kind === 'line' ? 'statementLines' : 'deposits'}/${x.id}`));
    const tieSnaps = tieRefs.length ? await tx.getAll(...tieRefs) : [];
    const read = (kind) => tieSnaps.filter((x, i) => x.exists && (recs[i].kind === 'line') === (kind === 'line')).map((x) => ({ ...x.data(), id: x.id }));
    const again = bankTies(no, read('deposit'), read('line'), facts.bank);
    const plan = P.setAmountPlan(prop, { ...facts, p, member: m, calls: live, ties: again.ties, loose: again.loose, payEntry, line: lineSnap.exists ? { ...lineSnap.data(), key: prop.change.lineKey } : null, now: Date.now() });
    if (plan.state !== 'ok') { const e = new Error(plan.why); e.plan = plan.state; throw e; }
    const at = new Date();
    P.setAmountMember(m, plan); // the member: what the difference takes off
    for (const id of plan.back) rules.creditNote(m, { amount: plan.backAmount[id], reason: `${id} owed again: it was paid from ${no}, now set to its real amount`, ref: no, by: actor.name, at });
    rules.creditNote(m, { amount: -plan.diff, reason: `Corrected: ${no} (set to ${rand(plan.to)}, the bank line)`, ref: no, by: actor.name, at });
    // The payment: its amount now, what it paid, and the change kept (the first ledger entry is never changed).
    const n = ledger.setsOf(p, r).length + 1, entry = ledger.setEntryId(no, r, n);
    const ap = p.applied, ps = { ...(ap.parts || {}) };
    for (const k of ['ahead', 'extra']) if (k in ps || plan.parts[k]) ps[k] = c2(Number(ps[k] || 0) + plan.parts[k]);
    const set = { n, round: r, was: plan.from, now: plan.to, change: -plan.diff, parts: plan.parts, prop: prop.no, entry, at, by: actor.askedBy, approvedBy: actor.approvedBy, ...(plan.unpay.length ? { owes: plan.unpay } : {}) };
    tx.update(pRef, { amount: plan.to, applied: { ...ap, credit: c2(Number(ap.credit || 0) - plan.diff), parts: ps }, amountSets: (p.amountSets || []).concat([set]),
      fixes: (Array.isArray(p.fixes) ? p.fixes : []).concat([{ what: 'amount', was: plan.from, now: plan.to, reason: `set to its real amount (${prop.no})`, by: actor.name, byEmail: actor.email, at }]).slice(-20) });
    tx.create(ledger.ledgerRef(sid, entry), ledger.setEntry(p, { n, change: -plan.diff, parts: plan.parts, day: p.paidOn || payEntry.day, note: `Set to its real amount (${prop.no}): ${rand(plan.from)} to ${rand(plan.to)}`, by: actor.name, byEmail: actor.email, at }));
    log(sid, actor, 'Payment set to its real amount', `${prop.no} ${no} ${p.bp}: ${rand(plan.from)} to ${rand(plan.to)}, ${rand(plan.diff)} off money paid ahead${plan.unpay.length ? ` · owed again: ${plan.unpay.join(', ')}` : ''}`, tx);
    return { no, bp: p.bp, from: plan.from, to: plan.to, diff: plan.diff, owes: plan.unpay };
  });
}

/** A put-back, made: the payment's amount as it was before, the money back to money paid ahead (it may pay what is owed now). */
async function applyPutBack(sid, actor, society, prop) {
  const no = prop.target.payNo;
  const pRef = payRef(sid, no), oRef = propRef(sid, prop.of);
  const p0 = (await pRef.get()).data();
  if (!p0) fail(`${no} was not found.`);
  const [calls, waiting] = await Promise.all([openCallsOldestFirst(sid), waitingOf(sid, p0.bp)]);
  return withMember(sid, p0.bp, async (m, tx) => {
    const [ps, os] = await Promise.all([tx.get(pRef), tx.get(oRef)]);
    const p = ps.data(), orig = os.data();
    if ((p.amountSets || []).some((s) => s && s.prop === prop.no)) fail(MADE);
    const moved = P.snapshotDiff(prop.before, p);
    if (moved) { const e = new Error(`${no} changed since the put-back was asked: ${moved}`); e.plan = 'stale'; throw e; }
    const plan = P.putBackPlan(orig, { p });
    if (plan.state !== 'ok') { const e = new Error(plan.why); e.plan = plan.state; throw e; }
    const open = (await callsInTx(tx, sid, calls)).filter((c) => c.open);
    const r = ledger.payRound(p);
    const payEntry = (await tx.get(ledger.ledgerRef(sid, ledger.payEntryId(no, r)))).data() || {};
    const at = new Date(), back = plan.back, wasHeld = !!m.onHold;
    const parts = Object.fromEntries(Object.entries(plan.set.parts || {}).map(([k, v]) => [k, c2(-Number(v || 0))]));
    m.credit = c2(Number(m.credit || 0) + back);
    rules.creditNote(m, { amount: back, reason: `Corrected: ${no} (put back to ${rand(plan.set.was)})`, ref: no, by: actor.name, at });
    // Money paid ahead pays what is owed now, oldest first (as added credit does); a hold it ends ends now. It never starts a hold.
    const paid = payOpenFromCredit(m, open, society, { why: 'credit', at, ref: prop.no });
    if (wasHeld && rules.holdAgain(m, open, { society, waiting })) log(sid, actor, 'Support on hold', rules.holdAgainText(m), tx);
    const n = ledger.setsOf(p, r).length + 1, entry = ledger.setEntryId(no, r, n), ap = p.applied, aps = { ...(ap.parts || {}) };
    for (const k of ['ahead', 'extra']) if (k in aps || parts[k]) aps[k] = c2(Number(aps[k] || 0) + Number(parts[k] || 0));
    const set = { n, round: r, was: c2(p.amount), now: c2(p.amount + back), change: back, parts, prop: prop.no, putBackOf: orig.no, entry, at, by: actor.askedBy, approvedBy: actor.approvedBy };
    tx.update(pRef, { amount: c2(p.amount + back), applied: { ...ap, credit: c2(Number(ap.credit || 0) + back), parts: aps }, amountSets: (p.amountSets || []).concat([set]),
      fixes: (Array.isArray(p.fixes) ? p.fixes : []).concat([{ what: 'amount', was: c2(p.amount), now: c2(p.amount + back), reason: `put back (${prop.no}, ${orig.no})`, by: actor.name, byEmail: actor.email, at }]).slice(-20) });
    tx.create(ledger.ledgerRef(sid, entry), ledger.setEntry(p, { n, change: back, parts, day: p.paidOn || payEntry.day, note: `Put back (${prop.no}): ${orig.no} undone, ${rand(p.amount)} to ${rand(p.amount + back)}`, by: actor.name, byEmail: actor.email, at }));
    tx.update(oRef, { putBack: prop.no, putBackAt: at });
    log(sid, actor, 'Change put back', `${prop.no} ${no} ${p.bp}: ${orig.no} put back, ${rand(p.amount)} to ${rand(p.amount + back)}, ${rand(back)} back to money paid ahead${paid.length ? ` · it paid ${paid.join(', ')}` : ''}`, tx);
    return { no, bp: p.bp, back, paid };
  });
}

/** What the B rules need about the entry being corrected: who recorded it or added its proof. */
const recordersOf = (p) => [p && p.recordedBy, p && p.proofAddedByEmail, p && p.payLinkBy && p.payLinkBy.byEmail].filter(Boolean); // as claim.js: recorded it, added its proof, made its pay link
/** What a proposal keeps as its evidence: the bank line and what the slip was read as (numbers only). */
const evidenceOf = (facts, x) => ({ lineKey: x.lineKey, read: x.read, ...(facts.line ? { line: { d: facts.line.d || '', in: c2(facts.line.in), bal: c2(facts.line.bal) } } : {}),
  ...(facts.p && facts.p.robotRead && Number(facts.p.robotRead.amount) > 0 ? { slipRead: c2(facts.p.robotRead.amount) } : {}),
  ...(facts.p && facts.p.proofRead && (facts.p.proofRead.amounts || []).length ? { phoneRead: (facts.p.proofRead.amounts || []).map(c2).slice(0, 4) } : {}) });
P.registerKind('setAmount', {
  label: 'Set a confirmed payment to its real amount', changes: 'money', approvers: 2, putBack: true,
  clean: P.cleanSetAmount, facts: setAmountFacts, plan: P.setAmountPlan, apply: applySetAmount, delta: (plan) => -plan.diff, evidence: evidenceOf,
  needSlip: (facts) => hasSlip(facts.p), recorders: (facts) => recordersOf(facts.p), // a slip in the app or in Google Drive
  memberAfter: (f, plan) => P.setAmountMember({ ...f.member }, plan),
  bankAfter: (sid, prop, plan, f) => (d) => AFTER.amount(d, { p: f.p, plan, day: f.p.paidOn || f.payEntry.day }),
});
P.registerKind('putBack', {
  label: 'Put a change back', changes: 'money', approvers: 2, person: true, noDayCap: true,
  facts: async (sid, society, prop) => ({ p: (await payRef(sid, prop.target.payNo).get()).data() || null, orig: (await propRef(sid, prop.of).get()).data() || null }),
  plan: (prop, f) => {
    const moved = f.p ? P.snapshotDiff(prop.before, f.p) : '';
    if (moved) return { state: 'stale', why: `${prop.target.payNo} changed since the put-back was asked: ${moved}` };
    // The review of #327: the 30 days are checked again when it is confirmed, not only when it is asked.
    const late = f.orig ? Date.now() - (rules.toMs((f.orig.confirmed || {}).at) || 0) > P.PUT_BACK_DAYS * DAY : true;
    if (late) return { state: 'hand', why: `${prop.of} was confirmed more than ${P.PUT_BACK_DAYS} days ago` };
    return P.putBackPlan(f.orig, { p: f.p });
  },
  apply: applyPutBack, needSlip: (f) => hasSlip(f.p), recorders: (f) => recordersOf(f.p),
});

/* ---------------- Claude proposes ---------------- */

/**
 * Claude (the robot) only: { kind: 'setAmount', payNo, to, lineKey, read, reason, evidence } -> { ok, no, words, effect (what it does,
 * in words) }. evidence (2.105.0): { lineKey?, agrees, sure, rival } (P.cleanProof). Refused: no evidence, switched off, a kind it may never propose, over a cap, the membership of the admin it works for, the same payment already waiting, or anything the kind's own
 * check finds (with why). Nothing changes but the new proposal.
 */
export const adminProposalAdd = onCall(async (req) => {
  const { sid, ...data } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true, robot: true });
  if (!admin.robot) fail('Only Claude makes proposals. Fix it by hand, or accept and confirm one of Claude\'s.');
  const kind = String(data.kind || '');
  const never = P.neverKind(kind);
  if (never) fail(never);
  // 2.91.7: never a retired kind or one that stops new ones (proposals.js RETIRED_KINDS), whatever its saved switch says.
  if (!P.mayPropose(kind)) fail(P.notProposable(kind));
  const def = P.kindOf(kind);
  const sw = await switchOf(sid);
  if (!P.switchedOn(sw, kind)) fail(P.offText(sw, kind));
  const x = def.clean(data);
  if (x.error) fail(x.error);
  const draft = def.draft ? { kind, ...def.draft(x) } : { kind, target: { payNo: x.payNo }, change: { to: x.to, lineKey: x.lineKey }, reason: x.reason };
  const pf = def.changes === 'notes' ? { proof: {} } : P.cleanProof(data.evidence, [draft.change.lineKey, draft.change.fromKey].filter(Boolean));
  if (pf.error) fail(`Not proposed: ${bare(pf.error)}.`);
  const facts = await def.facts(sid, society, draft);
  let prop;
  if (def.build) {
    // 2.85.0: the kind says what its target and change are (a bank-line tool may be about a member, not a payment).
    const b = def.build(draft, facts);
    if (b.error) fail(`Not proposed: ${bare(b.error)}.`);
    prop = { ...draft, ...b };
  } else {
    if (!facts.p) fail(facts.readError ? `Not proposed: ${bare(facts.readError)}.` : `${x.payNo} was not found.`);
    prop = { ...draft, target: { payNo: x.payNo, bp: facts.p.bp }, before: P.paySnapshot(facts.p), change: { from: c2(facts.p.amount), to: x.to, lineKey: x.lineKey } };
  }
  const bp = String((prop.target || {}).bp || ''), what = (prop.target || {}).payNo || bp;
  if (facts.boss && bp.toUpperCase() === String(facts.boss).toUpperCase()) fail(`${what} is the membership of the admin Claude works for. Claude never proposes anything about it.`);
  if ((pf.proof.agrees || []).includes('slip') && !hasSlip(facts.p)) fail(`Not proposed: the evidence says the slip agrees, but ${what} has no slip.`);
  if (def.certain && pf.proof.sure !== 'certain') fail('Not proposed: Claude must be certain of this kind.');
  const plan = def.plan(prop, facts);
  if (plan.state !== 'ok') fail(`Not proposed: ${bare(plan.why)}.`);
  const slots = def.slots ? def.slots(prop) : [x.payNo];
  await askedClosed(sid, slots); // 2.107.0: nothing is proposed for a closed month
  const capAmount = def.capAmount ? def.capAmount(plan) : plan.diff;
  const now = Date.now(), at = new Date(now);
  // A first look, so a refused one takes no Q number; the save checks it all again (below).
  // 2.87.1: the limits this kind is counted in (its own, the shared, or the clean-up limits while a super admin has them on).
  const capsNow = (o, c, sw1) => P.capBlock({ amount: capAmount, ...P.capCounts(kind, o, c), caps: P.capsOf(kind, sw1, now) });
  const first = await db().runTransaction(async (tx) => ({ open: await openInTx(tx, sid, now), c: today((await tx.get(countRef(sid))).data(), now), sw: (await tx.get(switchRef(sid))).data() || {} }));
  const sameFirst = holding(first.open, slots);
  if (sameFirst) fail(`${slotWords(slotsOf(sameFirst[1]).find((s) => slots.includes(s)))} already has a proposal waiting (${sameFirst[0]}).`);
  const capFirst = capsNow(first.open, first.c, first.sw);
  if (capFirst) fail(capFirst);
  const effect = await effectOf(sid, society, def, prop, plan, facts); // 2.105.0
  const no = await nextNo(sid, 'nextProposal', 'Q-');
  const guard = def.build ? { recorders: def.recorders(facts), ...(def.recorderNames ? { recorderNames: def.recorderNames(facts) } : {}), needSlip: !!def.needSlip(facts), slots,
    // 2.88.0: what B opens besides the slip: the bank line (unless the kind has none for this one) and the bank statement of its days.
    ...(def.needLine ? { needLine: !!def.needLine(prop) } : {}), ...(def.needStatement ? { needStatement: !!def.needStatement(prop) } : {}) } : {};
  const doc = { no, kind, label: def.label, approvers: def.approvers, ...(prop.target.payNo ? { payNo: prop.target.payNo } : {}), target: prop.target, before: prop.before ?? null, change: { ...prop.change, diff: c2(def.delta(plan)) },
    evidence: { ...def.evidence(facts, x), ...pf.proof }, effect, reason: x.reason, ...((plan.unpay || []).length ? { owes: plan.unpay } : {}), ...guard, status: 'proposed', createdAt: at, expiresAt: P.expiresAt(now), by: admin.name, forEmail: admin.forEmail || admin.email };
  await db().runTransaction(async (tx) => {
    // The caps and one proposal a payment, checked in the save (the review of #327): two calls at once never make 101, or two for one payment.
    const [cs, open, sws] = await Promise.all([tx.get(countRef(sid)), openInTx(tx, sid, now), tx.get(switchRef(sid))]);
    const c = today(cs.data(), now);
    const same = holding(open, slots);
    if (same) fail(`${slotWords(slotsOf(same[1]).find((s) => slots.includes(s)))} already has a proposal waiting (${same[0]}).`);
    const cap = capsNow(open, c, sws.data() || {});
    if (cap) fail(cap);
    tx.set(countRef(sid), P.countMade(kind, c));
    tx.set(openRef(sid), { open: { ...open, [no]: { ...(prop.target.payNo ? { payNo: prop.target.payNo } : {}), kind, ...(def.slots ? { slots } : {}) } } });
    tx.create(propRef(sid, no), doc);
    log(sid, admin, "Claude proposed a fix", `${no} ${def.label}: ${P.propWords(doc)}. Reason: ${x.reason}`, tx);
  });
  return { ok: true, no, words: P.propWords(doc), effect: effectLines(effect) };
});

/* ---------------- the list ---------------- */

/** As if this admin opened the slip and the bank line: the list says whether they may confirm once they open both (the server checks it). */
/**
 * The admins Claude works for, who never confirm (B) its proposals (proposals.js confirmBlock). 2.93.0, the review of #366: none for a
 * kind a person asked on their own (ownAsk: amountDown, amountright.js): it is not Claude's, and every other confirm rule still holds.
 */
const bossesOf = (p, boss) => ((P.kindOf(p && p.kind) || {}).ownAsk ? [] : [p.forEmail, boss && boss.email].filter(Boolean));
/** Log words for a proposal: Claude's, or (ownAsk) a person's own fix. */
const wordsOf = (p) => ({ opened: "Opened for Claude's proposal", confirmed: "Confirmed Claude's proposal", stale: "Claude's proposal out of date", staleText: 'Out of date', rejected: "Turned down Claude's proposal", ...((P.kindOf(p && p.kind) || {}).words || {}) });
const asOpened = (p, admin) => ({ ...p, opened: [{ email: admin.email, slip: true, line: true, from: true, statement: true }, ...(p.opened || [])] });

/**
 * What this admin may do with one proposal now: { statusNow, needSlip, mayAccept, mayConfirm } ('yes', or why not; '' when the step is not
 * the one waiting). pay: the payment it is about (or null), boss: the admin Claude works for. The list and To do's line (2.85.2) use it.
 */
function mayOf(p, pay, admin, boss, now, admins = null, society = null) {
  const needSlip = !!(pay && pay.file) || !!p.needSlip;
  // 2.85.0: a bank-line tool keeps who recorded or added what it corrects when it is proposed (a hand entry has no payment).
  const ctx = { bosses: bossesOf(p, boss), recorders: [...recordersOf(pay), ...(p.recorders || [])], recorderNames: p.recorderNames || [], needSlip };
  const statusNow = P.statusNow(p, now);
  // 2.85.2: a super admin Claude works for may confirm with a reason, held responsible (mayOverride: the page asks for the reason and the tick).
  const mayOverride = statusNow === 'accepted' && P.mayOverride(asOpened(p, admin), admin, ctx);
  // 2.88.5: how many other full admins could confirm it: if this admin accepts it now (waiting), or as it was accepted. Numbers only.
  // 2.88.9: an admin a super admin marked away is not counted (ctx.now: the same time for every row of the list).
  const who = admins && ['proposed', 'accepted'].includes(statusNow) ? P.confirmersOf(p, admins, statusNow === 'proposed' ? admin.email : (p.accepted || {}).byEmail, { ...ctx, now, aloneOn: aloneOn(society) }) : null; // 2.89.0: aloneOn
  // 2.88.9: may this admin take the accept back: 'own' (they accepted it) or 'super' (a super admin, with a reason), or ''.
  // 2.93.0, the review of #366: never offered for a kind a person asked (P.unacceptBlock refuses it: they turn it down instead).
  const mayUnaccept = statusNow === 'accepted' && p.kind !== 'putBack' && !(P.kindOf(p.kind) || {}).person ? P.unacceptWho(p, admin) : '';
  return { statusNow, needSlip, mayOverride, who, mayUnaccept,
    mayAccept: statusNow === 'proposed' ? P.acceptBlock(p, admin) || 'yes' : '', mayConfirm: statusNow === 'accepted' ? (mayOverride ? 'yes' : P.confirmBlock(asOpened(p, admin), admin, ctx) || 'yes') : '' }; // 'yes' once this admin opens them (the page asks)
}

/**
 * 2.85.2 (the owner accepted Q-0001 and could not find where the second admin confirms it): To do's line "Claude's proposals: N wait for
 * you". Only the waiting ones are read (at most 800 wait, 2.87.1: the clean-up limits) and the payment of each accepted one; nothing is put right here (a
 * stopped confirm is put right when the page is opened). One whose kind is switched off is frozen, so it is left out (a put-back a person
 * asked for is never frozen; 2.91.7: a stopNew kind reads the main switch only, P.decideOn). { list: [{ statusNow, mayAccept, mayConfirm }] }: no number, name or amount; the page counts them.
 */
async function waitingForMe(sid, admin) {
  const now = Date.now();
  const [sw, snap, boss] = await Promise.all([switchOf(sid), db().collection(`${S(sid)}/proposals`).where('status', 'in', [...P.WAITING]).limit(WAIT_READ).get(), robotFor(sid)]);
  const live = snap.docs.map((d) => d.data()).filter((p) => { const def = p && defOf(p); return !!def && (P.decideOn(sw, p.kind) || (!!def.person && p.status === 'accepted')); });
  const list = await Promise.all(live.map(async (p) => {
    const payNo = p.status === 'accepted' ? (p.target || {}).payNo : '';
    const pay = payNo ? (await payRef(sid, payNo).get()).data() || null : null;
    const { statusNow, mayAccept, mayConfirm } = mayOf(p, pay, admin, boss, now);
    return { statusNow, mayAccept, mayConfirm };
  }));
  return { list };
}

/** Full admins and Claude: { on, kinds, today: { made, confirmed }, caps, list: [proposal + statusNow, mayAccept, mayConfirm, needSlip, opened] }. */
export const adminProposals = onCall(async (req) => {
  const { sid, op, what } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true, robot: true });
  // 2.85.0: the records that look like a bank-line tool's kind (read only, numbers only), for Claude to check before it proposes.
  const w = String(what || '');
  // 2.91.7: no candidates for the kinds Claude no longer proposes (declines, bookings, insides, unties).
  if (op === 'candidates' && RETIRED_LISTS.includes(w)) fail("Claude no longer proposes these. The admins use the app's own tool for them.");
  if (op === 'candidates') return { ok: true, ...(w === 'moves' ? await moveCandidates(sid) : w === 'dates' ? await moreCandidates(sid, w) : await proposalCandidates(sid, w)) }; // 2.86.0: moves; 2.88.1: dates
  if (op === 'waiting') return { ok: true, ...(await waitingForMe(sid, admin)) }; // 2.85.2: To do's line
  const now = Date.now();
  // 2.88.5: the admin records are read once: the admin Claude works for, and who could confirm each waiting proposal (mayOf).
  const [sw, count, list, admins] = await Promise.all([switchOf(sid), countRef(sid).get().then((d) => d.data()), recentProposals(sid, now), adminsOf(sid)]);
  const boss = bossOf(admins);
  const recent = [];
  // 2.87.1: every waiting one is shown (more than 200 can wait now), and the 200 newest of the rest.
  for (const [i, p] of list.entries()) if (i < 200 || P.WAITING.includes(p.status) || p.status === 'running') recent.push(stuck(p) ? await recoverStuck(sid, admin, p) : p);
  const payNos = [...new Set(recent.map((p) => (p.target || {}).payNo).filter(Boolean))];
  const pays = new Map((payNos.length ? await db().getAll(...payNos.map((no) => payRef(sid, no))) : []).map((d, i) => [payNos[i], d.data() || null]));
  const rows = recent.map((p) => {
    const pay = pays.get((p.target || {}).payNo) || null, { statusNow, needSlip, mayAccept, mayConfirm, mayOverride, who, mayUnaccept } = mayOf(p, pay, admin, boss, now, admins, society);
    // 2.88.5: a count and a flag, never who. Claude (which never accepts) gets it only for accepted ones, so it sees one that is stuck.
    const confirmers = who && (!admin.robot || statusNow === 'accepted') ? { confirmers: who.confirmers, ...(who.onlyOverride ? { onlyOverride: true } : {}), ...(who.overridable ? { overridable: true } : {}), ...(who.self && statusNow === 'proposed' ? { aloneSelf: true } : {}) } : {}; // 2.88.8: overridable; 2.89.0: aloneSelf (this admin can confirm it alone after accepting it)
    // Claude reads numbers and statuses: never who opened, accepted or decided (no admin's email or name).
    // A put-back's reason is a person's own words: never sent to Claude (the review of #327).
    // 2.88.9: the take-backs a proposal keeps (unaccepted: when, and whose email) never go to a page or to Claude: a page gets a count.
    const { unaccepted, ...kept } = p;
    const shown = admin.robot ? { no: p.no, kind: p.kind, ...(p.ofKind ? { ofKind: p.ofKind } : {}), label: p.label, target: p.target, change: p.change, evidence: p.evidence, ...(p.effect ? { effect: p.effect } : {}), ...(p.kind !== 'putBack' && !(P.kindOf(p.kind) || {}).person ? { reason: p.reason } : {}) /* 2.93.0: never a person's words */, status: p.status, ...(p.asked ? { asked: { topUpNo: p.asked.topUpNo } } : {}), createdAt: p.createdAt, expiresAt: p.expiresAt, ...(p.of ? { of: p.of } : {}), ...(p.staleWhy ? { staleWhy: p.staleWhy } : {}), ...(p.rejected ? { rejected: { chip: p.rejected.chip } } : {}), ...(p.putBack ? { putBack: p.putBack } : {}), ...(p.result && p.result.tied ? { tied: p.result.tied } : {}), ...(p.result && p.result.held ? { held: p.result.held } : {}) } : { ...kept, ...(Array.isArray(unaccepted) && unaccepted.length ? { unacceptedN: unaccepted.length } : {}) }; // 2.86.0: what a move did with the old line
    return { ...shown, statusNow, needSlip, ...((p.change || {}).fromKey ? { needFrom: true } : {}), ...(p.needLine === false ? { needLine: false } : {}), ...(p.needStatement ? { needStatement: true } : {}), words: P.propWords(p), mine: P.openedBy(p, admin.email), does: effectLines(p.effect), proof: proofLines(p.evidence), ...(isLikely(p) ? { likely: true } : {}),
      mayAccept, mayConfirm, ...(mayOverride ? { mayOverride: true } : {}), ...(mayUnaccept ? { mayUnaccept } : {}), ...confirmers, // mayOf: 'yes' once this admin opens them (the page asks)
      mayPutBack: p.status === 'confirmed' && (P.kindOf(p.kind) || {}).putBack ? P.putBackBlock(p, now) || 'yes' : '' };
  });
  return { ok: true, on: P.switchedOn(sw), sw: admin.robot ? { on: sw.on === true, kinds: Object.fromEntries(Object.entries(liveKinds(sw.kinds)).map(([k, v]) => [k, { on: v.on, auto: !!v.auto }])) } : { on: sw.on === true, by: sw.by || '', at: sw.at || null, why: sw.why || '', kinds: liveKinds(sw.kinds) }, kinds: P.kinds().filter(P.mayPropose).map((k) => ({ kind: k, label: P.kindOf(k).label, on: P.switchedOn(sw, k), changes: P.kindOf(k).changes, ...(P.kindOf(k).defaultOff ? { defaultOff: true } : {}) })),
    today: today(count, now), caps: capsList(sw, now), cleanup: cleanupOf(sw, now, admin), super: !!admin.super, list: rows };
});

/* ---------------- opening the slip and the bank line ---------------- */

/**
 * Full admins (people): { no, what: 'slip' | 'line' | 'from' } -> { url } or { line: { d, in, bal, desc }, more, facts }. Kept as opened by this admin.
 * 2.86.0: 'from' is the bank line a move takes the payment off (change.fromKey); 'line' is always the line the change is about.
 */
export const adminProposalOpen = onCall(async (req) => {
  const { sid, no, what } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  person(admin);
  if (!P.PROPOSAL_NO.test(String(no || ''))) fail('Proposal not found.');
  if (!['slip', 'line', 'from', 'statement'].includes(what)) fail('Open the slip or the bank line.');
  const found = (await propRef(sid, no).get()).data();
  if (!found) fail('Proposal not found.');
  const prop = await recoverStuck(sid, admin, found);
  // Waiting, or (2.84.0) a top-up it asked: B opens them here or on the To do card before confirming the top-up.
  if (!P.WAITING.includes(P.statusNow(prop)) && prop.status !== 'asked') fail(`${no} is ${P.statusNow(prop)} now.`);
  const p = prop.target.payNo ? (await payRef(sid, prop.target.payNo).get()).data() : null;
  let out;
  if (what === 'slip') {
    if (!hasSlip(p)) fail(`${prop.target.payNo || 'This proposal'} has no slip. Open the bank line.`);
    // A slip moved to Google Drive (2.66.0) opens there; opening it counts the same.
    const drive = /^https:\/\/drive\.google\.com\//.test(String(p.driveUrl || '')) ? String(p.driveUrl) : '';
    if (p.file) { try { out = { url: await env.files.signedUrl(p.file, 600) }; } catch (e) { if (!drive) throw e; out = { drive }; } } else if (drive) out = { drive };
    else fail(`The slip of ${prop.target.payNo} is not in the app or Google Drive any more. Fix it by hand.`);
  } else if (what === 'statement') {
    // 2.88.0 (declinePending, "no money in the bank"): the saved statements and every money-in line of those days, so B sees no line fits.
    const w = (prop.change || {}).window;
    if (!prop.needStatement || !w) fail('This proposal has no bank statement to open. Open the bank line or the slip.');
    // The security review of #340: the statements whose lines were saved (bankStatements), each with its number of lines, so B sees
    // what holds those days; a window they do not hold is refused (the save checks it again).
    const [recs, snap] = await Promise.all([statementsOf(sid), db().collection(`${S(sid)}/bankLines`).where('d', '>=', w.from).limit(2000).get()]);
    if (!covered(recs, w)) fail(`The saved bank statements with their lines do not hold every day from ${w.from} to ${w.to}. Turn this down as not sure.`);
    const lines = snap.docs.map((d) => ({ ...d.data(), key: d.id })).filter((l) => l.d <= w.to && Number(l.in) > 0).sort((a, b) => String(a.d).localeCompare(String(b.d)))
      .map((l) => ({ key: l.key, d: l.d || '', in: c2(l.in), bal: c2(l.bal), desc: String(l.desc || '') }));
    out = { statement: { from: w.from, to: w.to, saved: statementsFor(recs, w), lines } };
  } else {
    const key = what === 'from' ? (prop.change || {}).fromKey : (prop.change || {}).lineKey, kind = P.kindOf(prop.ofKind || prop.kind) || {};
    // 2.108.0 (pairCorrection): what it is about, said with its bank lines, or on its own when none of it has one.
    const facts = what === 'line' && kind.shows ? await kind.shows(sid, prop) : [];
    if (!key && !facts.length) fail(what === 'from' ? 'This proposal has one bank line. Open the bank line.' : 'This proposal has no bank line. Open the slip or the bank statement.');
    const l = key ? (await db().doc(`${S(sid)}/bankLines/${key}`).get()).data() : null;
    if (key && !l) fail('The bank line is not saved any more.');
    out = !key ? {} : { line: { key, d: l.d || '', in: c2(l.in), bal: c2(l.bal), desc: String(l.desc || '') }, ...(what === 'from' ? { old: true } : {}) };
    if (facts.length) out.facts = facts;
    // 2.105.0 (pairCorrection): the bank line of each payment, all shown at once.
    const more = what === 'line' ? ((prop.change || {}).lineKeys || []).filter((k) => k !== key) : [];
    if (more.length) out.more = (await db().getAll(...more.map((k) => db().doc(`${S(sid)}/bankLines/${k}`)))).map((s, i) => ({ s, key: more[i] })).map(({ s, key: k }) => { if (!s.exists) fail('A bank line is not saved any more.'); const x = s.data(); return { key: k, d: x.d || '', in: c2(x.in), bal: c2(x.bal), desc: String(x.desc || '') }; });
  }
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(propRef(sid, no))).data();
    // 2.88.10 (the security review of #350): checked again in the save. Still waiting, and an opening for B (it was accepted) only for
    // the same accept: one taken back meanwhile cleared every opening, and this one must not land after it. Otherwise nothing is kept.
    const moved = P.openKeepBlock(prop, cur);
    if (moved) fail(moved);
    const list = Array.isArray(cur.opened) ? cur.opened.slice() : [];
    const i = list.findIndex((x) => x && String(x.email).toLowerCase() === admin.email);
    const row = { ...(i >= 0 ? list[i] : { email: admin.email, name: admin.name }), [what]: new Date() };
    if (i >= 0) list[i] = row; else list.push(row);
    tx.update(propRef(sid, no), { opened: list });
    log(sid, admin, wordsOf(prop).opened, `${no}: the ${what === 'slip' ? 'slip' : what === 'from' ? 'old bank line' : what === 'statement' ? 'bank statement' : 'bank line'} of ${prop.target.payNo || prop.target.bp || (prop.target.lineKey ? `bank line ${String(prop.target.lineKey).slice(0, 7)}` : (prop.change || {}).no || '')}`, tx);
  });
  return { ok: true, ...out };
});

/* ---------------- accept, confirm, turn down ---------------- */

/** The checks of the kind, now: { facts, plan }. Marks it out of date (stale) when its record changed, and fails with why; or fails with why it cannot be done. */
async function checkNow(sid, admin, society, prop, def) {
  const facts = await def.facts(sid, society, prop);
  const plan = def.plan(prop, facts);
  if (plan.state === 'stale') {
    if (await markWaiting(sid, prop.no, { status: 'stale', staleWhy: String(plan.why).slice(0, 200), staleAt: new Date() })) await log(sid, admin, wordsOf(prop).stale, `${prop.no} ${P.propWords(prop)}: ${plan.why}`);
    fail(`${wordsOf(prop).staleText}: ${bare(plan.why)}. Nothing changed.`);
  }
  if (plan.state === 'wait') fail(`${prop.no} could not be checked now: ${bare(plan.why)}. Nothing changed; try again.`);
  if (plan.state !== 'ok') fail(`${prop.no} cannot be made now: ${bare(plan.why)}. Fix it by hand, or turn it down.`);
  return { facts, plan };
}
/**
 * 2.105.0: what it does, worked out again before it is accepted: the effect as it is now, kept with the accept. When it would do something
 * else than the admin was shown (propeffect.effectMoved), it is not accepted: the new one is kept on it, so the admin sees it and decides again.
 */
async function effectNow(sid, society, prop, def, { facts, plan }) {
  if (!prop.effect) return null; // proposed before 2.105.0: nothing was shown
  const now = await effectOf(sid, society, def, prop, plan, facts), moved = effectMoved(prop.effect, now);
  if (!moved) return now;
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(propRef(sid, prop.no))).data();
    if (cur && cur.status === 'proposed') tx.update(propRef(sid, prop.no), { effect: now });
  });
  return fail(`${prop.no} would do something else now than it showed: ${moved} changed. Nothing changed. Open it again, read "If you do this", then accept it or turn it down.`);
}
/** Marks an expired proposal and fails. */
async function expire(sid, admin, prop) {
  if (await markWaiting(sid, prop.no, { status: 'expired', expiredAt: new Date() })) await log(sid, admin, "Claude's proposal expired", `${prop.no} ${P.propWords(prop)}: more than ${P.EXPIRE_DAYS} days old`);
  fail(`${prop.no} is more than ${P.EXPIRE_DAYS} days old. It has expired; nothing changed.`);
}

async function acceptOne(sid, admin, society, no) {
  const found = (await propRef(sid, no).get()).data();
  if (!found) fail('Proposal not found.');
  const prop = await recoverStuck(sid, admin, found);
  const def = defOf(prop);
  if (!def) fail('This proposal can no longer be made. Turn it down.');
  if (def.person) fail(`${no} was accepted by the admin who asked for it. A different full admin confirms it.`);
  const sw = await switchOf(sid);
  if (!P.decideOn(sw, prop.kind)) fail(P.offText(sw, P.kindFor(prop.kind))); // 2.91.7: a stopNew kind reads the main switch only
  const block = P.acceptBlock(prop, admin);
  if (block) fail(block);
  if (P.isExpired(prop)) await expire(sid, admin, prop);
  const effect = await effectNow(sid, society, prop, def, await checkNow(sid, admin, society, prop, def));
  // A kind that only changes notes needs one admin (the owner, 24 Dec): accepting it makes it.
  if (P.approversOf(prop) === 1) return made(sid, admin, society, prop, def, { one: true });
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(propRef(sid, no))).data();
    const again = P.acceptBlock(cur, admin);
    if (again) fail(again);
    tx.update(propRef(sid, no), { status: 'accepted', accepted: { by: admin.name, byEmail: admin.email, at: new Date() }, ...(effect ? { effect } : {}) });
    log(sid, admin, "Accepted Claude's proposal", `${no} ${P.propWords(prop)}. ${isAlone(admin) ? 'A super admin, or a different full admin,' : 'A different full admin'} confirms it`, tx);
  });
  return { no, ok: true, status: 'accepted' };
}

async function confirmOne(sid, admin, society, no, ov = null, batch = '') {
  const found = (await propRef(sid, no).get()).data();
  if (!found) fail('Proposal not found.');
  // A claim that stopped more than 2 minutes ago is put right first (made: confirmed; not made: it waits again).
  const prop = await recoverStuck(sid, admin, found);
  const def = defOf(prop);
  if (!def) fail('This proposal can no longer be made. Turn it down.');
  // The review of #327: the status first, before anything is checked or marked: a second Confirm changes nothing.
  if (prop.status === 'asked') fail(`${no} was asked as top-up ${(prop.asked || {}).topUpNo || ''}. A different full admin confirms that payment in To do.`);
  if (prop.status === 'proposed') fail(`${no} must be accepted by a full admin first.`);
  if (prop.status === 'running') fail(`${no} is being confirmed now.`);
  if (prop.status !== 'accepted') fail(`${no} is ${prop.status} now.`);
  // Switched off: Claude's proposals wait (frozen). A put-back a person asked for is not Claude's, so it is never frozen.
  const sw = await switchOf(sid);
  // 2.91.7, the review of #360: a stopNew kind (no switch of its own any more) reads the main switch only.
  if (!def.person && !P.decideOn(sw, prop.kind)) fail(P.offText(sw, P.kindFor(prop.kind)));
  if (P.isExpired(prop)) await expire(sid, admin, prop);
  const { facts } = await checkNow(sid, admin, society, prop, def);
  const boss = await robotFor(sid);
  const ctx = { bosses: bossesOf(prop, boss), recorders: [...def.recorders(facts), ...(prop.recorders || [])],
    recorderNames: [...(def.recorderNames ? def.recorderNames(facts) : []), ...(prop.recorderNames || [])], needSlip: def.needSlip(facts) || !!prop.needSlip };
  const asAccepted = (x) => (stuck(x) ? { ...x, status: 'accepted' } : x);
  // 2.85.2 (the owner, 25 Dec 2026): a super admin Claude works for confirms with a reason, held responsible. Only that one rule is lifted,
  // and only when it is the one stopping them: everything else in confirmBlock still holds, and is checked again in the save.
  // With override asked, what still stops them is said (A, the recorder, their own membership, open the line first), never the lifted rule.
  const plain = P.confirmBlock(asAccepted(prop), admin, ctx), first = ov ? P.confirmBlock(asAccepted(prop), admin, { ...ctx, override: true }) : plain;
  if (first) fail(first);
  // 2.88.6: own (the tick) is kept too, and the batch's id when it was one of several confirmed in Approvals with one reason.
  const over = ov && plain ? { by: admin.name, email: admin.email, why: String(ov.why).replace(/\s+/g, ' ').trim().slice(0, 160), own: true, at: new Date(), ...(batch ? { batch } : {}) } : null;
  const ctx2 = over ? { ...ctx, override: true } : ctx;
  return made(sid, admin, society, prop, def, { ctx: ctx2, asAccepted, over });
}

/**
 * Make it: claim it (running) with today's R2,000 counted, make the change as the admin who accepted it ("approved by" this admin), then
 * mark it confirmed. When making fails nothing changed: it waits again (or is out of date) and today's count is given back.
 */
async function made(sid, admin, society, prop, def, { one = false, ctx = {}, asAccepted = (x) => x, over = null } = {}) {
  // A put-back undoes a change: it is not counted in the R2,000 a day (the review of #327).
  // 2.85.0: a kind that moves no money counts the money it is about (dayAmount), so the R2,000 a day still holds it.
  await askedClosed(sid, slotsOf(prop)); // 2.107.0: accepted before the month was closed: it waits, and is refused before it is started
  const amount = def.noDayCap ? 0 : def.dayAmount ? c2(def.dayAmount(prop)) : c2(Math.abs(Number((prop.change || {}).diff ?? ((prop.change || {}).to - (prop.change || {}).from)) || 0));
  let counted = null, acc = null, alone = null;
  const rid = runId();
  await db().runTransaction(async (tx) => {
    const [cur, cs] = await Promise.all([tx.get(propRef(sid, prop.no)), tx.get(countRef(sid))]);
    const x = cur.data();
    const block = one ? P.acceptBlock(x, admin) : P.confirmBlock(asAccepted(x), admin, ctx);
    if (block) fail(block);
    // 2.88.10 (the security review of #350): since a take-back exists, the accept can change while the status stays "accepted". The
    // accept used (who asked, in the change and the log) is the one read here, in the save, and it must be the one this confirm checked
    // (who may confirm, the override): taken back and accepted again meanwhile, nothing is made.
    if (!one && !P.sameAccept(prop, x)) fail(P.changedSince(prop.no));
    acc = x.accepted || {};
    // 2.89.0: confirmed alone only when a two-person rule would have stopped them (as the save reads it), so the mark is exactly those.
    alone = !one && isAlone(admin) && P.confirmBlock(asAccepted(x), { ...admin, alone: false }, ctx) ? aloneMark(admin) : null;
    const c = today(cs.data());
    if (amount) {
      const cap = P.dayCapBlock(amount, c.confirmed);
      if (cap) fail(cap);
      counted = c.day;
      tx.set(countRef(sid), { ...c, confirmed: c2(c.confirmed + amount) });
    }
    // What a stuck claim needs to be put right (recoverStuck): how it waited, and what was counted today.
    tx.update(propRef(sid, prop.no), { status: 'running', runBy: admin.name, runByEmail: admin.email, runAt: new Date(), runId: rid, runFrom: one ? 'proposed' : 'accepted', runDay: counted || '', runAmount: amount, runOverride: over || null, runAlone: alone, ...(one ? { accepted: { by: admin.name, byEmail: admin.email, at: new Date(), one: true } } : {}) });
  });
  const a = one ? { by: admin.name } : acc || {};
  const actor = { email: admin.email, name: one || String(a.byEmail || '').toLowerCase() === admin.email ? admin.name : `${a.by}, approved by ${admin.name}`.slice(0, 80), role: 'full', askedBy: a.by || admin.name, approvedBy: admin.name, approvedByEmail: admin.email };
  let result;
  try {
    result = await def.apply(sid, actor, society, prop);
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (msg !== MADE) {
      // Give back only this confirm's claim (runId), and today's count when it was counted today.
      await db().runTransaction(async (tx) => {
        const [cs0, cur0] = await Promise.all([tx.get(countRef(sid)), tx.get(propRef(sid, prop.no))]);
        const cs = cs0.data() || {}, cur = cur0.data() || {};
        if (cur.status !== 'running' || cur.runId !== rid) return;
        if (counted && cs.day === counted) tx.set(countRef(sid), { ...cs, confirmed: c2(Number(cs.confirmed || 0) - amount) });
        tx.update(propRef(sid, prop.no), e && e.plan === 'stale' ? { status: 'stale', staleWhy: msg.slice(0, 200), staleAt: new Date() } : { status: one ? 'proposed' : 'accepted', lastTry: { by: admin.name, at: new Date(), error: msg.slice(0, 200) } });
      }).catch((x) => giveBackFailed(sid, admin, prop, x));
      if (e && e.plan === 'stale') { await log(sid, admin, wordsOf(prop).stale, `${prop.no} ${P.propWords(prop)}: ${msg}`); fail(`${wordsOf(prop).staleText}: ${bare(msg)}. Nothing changed.`); }
      if (e && e.plan) fail(`${prop.no} cannot be made now: ${bare(msg)}. Fix it by hand, or turn it down.`);
      throw e;
    }
    result = { already: true };
  }
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(propRef(sid, prop.no))).data() || {};
    if (cur.status !== 'running') return;
    tx.update(propRef(sid, prop.no), { status: 'confirmed', confirmed: { by: admin.name, byEmail: admin.email, at: new Date(), ...(over ? { override: over } : {}) }, ...(alone ? { alone } : {}), result: result || null });
  });
  await log(sid, admin, one ? "Accepted Claude's proposal (one admin)" : over ? P.overrideAction(admin.name) : wordsOf(prop).confirmed,
    `${prop.no} ${P.propWords(prop)}${one ? '' : `. Accepted by ${a.by || 'an admin'}`}${over ? `. Claude works for them. Why: ${over.why}${over.batch ? ` (batch ${over.batch})` : ''}` : ''}${alone ? ` · ${ALONE_WORDS}` : ''}`);
  if (prop.kind === 'putBack') await autoSwitch(sid, admin, (await propRef(sid, prop.of).get()).data()?.kind || 'setAmount');
  return { no: prop.no, ok: true, status: 'confirmed', result, ...(over ? { override: true } : {}), ...(alone ? { alone: true } : {}) };
}

/** Turn down with a one-tap reason (Wrong record, Already fixed, Not sure) and an optional note. Any full admin (a person). */
async function rejectOne(sid, admin, no, chip, note) {
  if (!(chip in P.CHIPS)) fail('Choose why: Wrong record, Already fixed or Not sure.');
  const why = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  let kind = '';
  const found = (await propRef(sid, no).get()).data();
  if (found) await recoverStuck(sid, admin, found);
  await db().runTransaction(async (tx) => {
    const cur = (await tx.get(propRef(sid, no))).data();
    if (!cur) fail('Proposal not found.');
    if (!(P.WAITING.includes(cur.status) || stuck(cur))) fail(`${no} is ${cur.status} now.`);
    kind = cur.kind;
    tx.update(propRef(sid, no), { status: 'rejected', rejected: { by: admin.name, byEmail: admin.email, at: new Date(), chip, ...(why ? { note: why } : {}) } });
    log(sid, admin, wordsOf(cur).rejected, `${no} ${P.propWords(cur)}: ${P.CHIPS[chip]}${why ? `. ${why}` : ''}`, tx);
  });
  if (chip === 'wrong' && kind !== 'putBack') await autoSwitch(sid, admin, kind);
  return { no, ok: true, status: 'rejected' };
}

/**
 * 2.88.9, "Take back your accept" (26 Dec 2026: the owner accepted Q-0150 to Q-0167, which only the away third admin could then confirm).
 * The admin who accepted one of Claude's proposals that is still accepted (not running, confirmed or turned down) puts it back to
 * proposed, or a super admin does it for another admin's accept, with a reason. Checked again in the save: the accept and every opening
 * kept for it are cleared (on the proposal, and the row's openings in Approvals), the take-back is kept on the proposal (unaccepted:
 * when, and whose email; never sent to a page or to Claude) and logged with the Q number. Any full admin may accept it again, the one
 * who took it back too. Nothing is made or turned down, so it never counts towards a kind switching itself off (autoOff), and the 7
 * days it may wait still count from when Claude proposed it. Allowed while Claude's proposals are switched off, as turning one down is.
 */
async function unacceptOne(sid, admin, no, why) {
  const found = (await propRef(sid, no).get()).data();
  if (!found) fail('Proposal not found.');
  const prop = await recoverStuck(sid, admin, found); // a confirm that stopped is put right first (made: confirmed; not made: accepted)
  const first = P.unacceptBlock(prop, admin, why);
  if (first) fail(first);
  if (P.isExpired(prop)) await expire(sid, admin, prop);
  const w = String(why || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  await db().runTransaction(async (tx) => {
    const aRef = db().doc(`${S(sid)}/approvalOpens/prop_${no}`);
    const [cur0, open0] = await Promise.all([tx.get(propRef(sid, no)), tx.get(aRef)]);
    const cur = cur0.data();
    const block = P.unacceptBlock(cur, admin, why);
    if (block) fail(block);
    const other = P.unacceptWho(cur, admin) === 'super', a = cur.accepted || {}, at = new Date();
    tx.update(propRef(sid, no), { status: 'proposed', accepted: null, opened: [], unaccepted: P.unacceptedNext(cur, admin, at) });
    // The row's openings in Approvals (approvalOpens) are cleared too; a refusal kept there stays (it is for the version it was about).
    if (open0.exists) tx.set(aRef, { ...(open0.data() || {}), opened: [] });
    log(sid, admin, P.UNACCEPT_ACTION, `${no} ${P.propWords(cur)}${other ? `. Accepted by ${a.by || 'an admin'}; taken back by a super admin. Why: ${w}` : ''}. Any full admin may accept it again`, tx);
  });
  return { no, ok: true, status: 'proposed' };
}

/** A kind switches itself off when too many of its changes were put back or turned down as wrong (proposals.js autoOff). Logged. */
async function autoSwitch(sid, admin, kind) {
  if (!kind || kind === 'putBack' || !P.mayPropose(kind)) return; // 2.91.7: never a switch for a kind Claude no longer proposes (2.93.0: nor one a person asks, amountDown)
  const all = await recentProposals(sid);
  const mine = all.filter((p) => p.kind === kind), puts = all.filter((p) => p.kind === 'putBack' && mine.some((m) => m.no === p.of));
  const why = P.autoOff(mine, puts);
  if (!why) return;
  // In a save, and only ever OFF (the review of #327): it never turns on what a super admin turned off, nor touches the main switch.
  const done = await db().runTransaction(async (tx) => {
    const sw = (await tx.get(switchRef(sid))).data() || {};
    if (((sw.kinds || {})[kind] || {}).on === false) return false;
    tx.set(switchRef(sid), { ...sw, kinds: { ...(sw.kinds || {}), [kind]: { on: false, auto: true, why, at: new Date() } } });
    return true;
  });
  if (!done) return;
  await log(sid, admin, "Claude's proposals switched off by themselves", `${P.kindOf(kind) ? P.kindOf(kind).label : kind}: ${why}. A super admin can switch it on again`);
}

/**
 * Full admins (people): { step: 'accept' | 'confirm' | 'reject' | 'unaccept', no or nos (confirm: at most 10), chip, note, why (2.88.9:
 * a super admin taking back another admin's accept) } -> { results: [{ no, ok, status } or { no, ok: false, error }] }. Each one on its
 * own: one that fails says why and the others go on.
 */
export const adminProposalDecide = onCall(async (req) => {
  const { sid, step, no, nos, chip, note, override, why } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  person(admin);
  const list = [...new Set((Array.isArray(nos) ? nos : [no]).map(String))].filter(Boolean);
  if (!list.length || !list.every((n) => P.PROPOSAL_NO.test(n))) fail('Proposal not found.');
  if (!['accept', 'confirm', 'reject', 'unaccept'].includes(step)) fail('Choose Accept, Confirm, Not right or Take back my accept.');
  if (list.length > (step === 'confirm' ? P.CONFIRM_MAX : 1)) fail(step === 'confirm' ? `Confirm at most ${P.CONFIRM_MAX} at a time.` : 'One at a time.');
  // 2.85.2: a super admin Claude works for confirms one at a time, with a reason and the tick (P.overrideBlock), held responsible.
  // 2.89.0: while "Super admin confirms alone" is on, the setting is the standing reason: a typed one (an older page) is not needed.
  const ov = override != null && !isAlone(admin) ? { why: String((override && override.why) || ''), own: !!override && override.own === true } : null;
  if (ov && (step !== 'confirm' || list.length !== 1)) fail('Confirm one at a time as the admin Claude works for.');
  if (ov) { const bad = P.overrideBlock(admin, ov); if (bad) fail(bad); }
  // 2.88.6: the batch's id comes only from Approvals (adminapprovals.js sets req.ovBatch on its own call): a page cannot send it here.
  const batch = ov && P.BATCH_RE.test(String(req.ovBatch || '')) ? String(req.ovBatch) : '';
  // 2.105.0: one Claude is only "likely" of is confirmed on its own (also checked for a press in Approvals: adminapprovals.js).
  if (list.length > 1) { const alone = P.likelyBlock((await db().getAll(...list.map((n) => propRef(sid, n)))).map((d) => d.data()).filter(Boolean)); if (alone) fail(alone); }
  const results = [];
  for (const n of list) {
    try {
      results.push(step === 'accept' ? await acceptOne(sid, admin, society, n) : step === 'confirm' ? await confirmOne(sid, admin, society, n, ov, batch)
        : step === 'unaccept' ? await unacceptOne(sid, admin, n, why) : await rejectOne(sid, admin, n, chip, note));
    } catch (e) {
      if (list.length === 1) throw e;
      results.push({ no: n, ok: false, error: String((e && e.message) || e).slice(0, 300) });
    }
  }
  return { ok: true, results, done: results.filter((r) => r.ok).length };
});

/* ---------------- putting a change back ---------------- */

/** Full admins (people): { no: the confirmed proposal, reason } -> { ok, no }. The asker is A; a different full admin confirms it as B. */
export const adminProposalPutBack = onCall(async (req) => {
  const { sid, no, reason } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  person(admin);
  if (!P.PROPOSAL_NO.test(String(no || ''))) fail('Proposal not found.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (why.length < 3) fail('Say why it goes back (it is kept in the log).');
  const orig = (await propRef(sid, no).get()).data();
  const block = P.putBackBlock(orig);
  if (block) fail(block);
  if (isOwnBp(admin, P.touchesBps(orig))) fail(`${no} is about your own membership. A different admin must ask.`);
  const back = (P.kindOf(orig.kind) || {}).back;
  let made0;
  if (back) {
    // 2.85.0: a bank-line tool says itself how it is put back (adminbanktools.js); nothing moves money.
    const ask = await back.ask(sid, orig);
    if (ask.state !== 'ok') fail(`${no} cannot be put back in the app: ${bare(ask.why)}. Fix it by hand.`);
    made0 = { ofKind: orig.kind, before: ask.before, change: ask.change, slots: ask.slots };
  } else {
    const p = (await payRef(sid, orig.target.payNo).get()).data();
    const plan = P.putBackPlan(orig, { p });
    if (plan.state !== 'ok') fail(`${no} cannot be put back in the app: ${bare(plan.why)}. Fix it by hand.`);
    made0 = { before: P.paySnapshot(p), change: { from: c2(p.amount), to: c2(p.amount + plan.back), diff: plan.back, lineKey: (orig.change || {}).lineKey }, slots: [orig.target.payNo] };
  }
  await askedClosed(sid, made0.slots); // 2.107.0
  const q = await nextNo(sid, 'nextProposal', 'Q-');
  const at = new Date(), payNo = orig.target.payNo, slots = made0.slots;
  const doc = { no: q, kind: 'putBack', ...(made0.ofKind ? { ofKind: made0.ofKind, slots } : {}), label: P.kindOf('putBack').label, approvers: 2, of: no, ...(payNo ? { payNo } : {}), target: orig.target, before: made0.before,
    change: made0.change, reason: why, ...(made0.ofKind && orig.recorders ? { recorders: orig.recorders, recorderNames: orig.recorderNames || [], needSlip: !!orig.needSlip } : {}),
    ...(made0.ofKind && orig.needLine === false ? { needLine: false } : {}), ...(made0.ofKind && orig.needStatement ? { needStatement: true } : {}),
    status: 'accepted', accepted: { by: admin.name, byEmail: admin.email, at }, createdAt: at, expiresAt: P.expiresAt(at.getTime()), by: admin.name, forEmail: orig.forEmail || '' };
  await db().runTransaction(async (tx) => {
    // One waiting a payment (2.85.0: or a bank line, or a hand entry), checked in the save (the review of #327): never two put-backs, nor one next to a waiting proposal.
    const [open, o] = await Promise.all([openInTx(tx, sid), tx.get(propRef(sid, no))]);
    const same = Object.entries(open).find(([, v]) => v && v.of === no) || holding(open, slots);
    if (same) fail(same[1].of === no ? `Putting ${no} back is already waiting (${same[0]}).` : `${slotWords(slotsOf(same[1]).find((s) => slots.includes(s)))} has a proposal waiting (${same[0]}). Decide it first.`);
    const again = P.putBackBlock(o.data());
    if (again) fail(again);
    tx.set(openRef(sid), { open: { ...open, [q]: { ...(payNo ? { payNo } : {}), kind: 'putBack', of: no, ...(made0.ofKind ? { slots } : {}) } } });
    tx.create(propRef(sid, q), doc);
    log(sid, admin, 'Asked to put a change back', `${q}: ${P.propWords(doc)}. Why: ${why}. A different full admin confirms it`, tx);
  });
  return { ok: true, no: q };
});

/**
 * 2.93.0 (fewer money tools): a proposal a person asks, as a put-back is asked: accepted by them at once, a different full admin confirms it
 * in Approvals (Open before Confirm, the recorder, their own membership, the R2,000 a day: confirmOne and made, unchanged). doc: the
 * proposal without its number and status; slots: what it holds (one proposal waiting a payment). Returns { ok, no }.
 */
export async function askAsPerson(sid, admin, doc, slots, action) {
  person(admin);
  await askedClosed(sid, slots); // 2.107.0
  const q = await nextNo(sid, 'nextProposal', 'Q-'), at = new Date();
  const full = { ...doc, no: q, status: 'accepted', accepted: { by: admin.name, byEmail: admin.email, at }, createdAt: at, expiresAt: P.expiresAt(at.getTime()), by: admin.name, forEmail: '' };
  await db().runTransaction(async (tx) => {
    const open = await openInTx(tx, sid);
    const same = holding(open, slots);
    if (same) fail(`${slotWords(slotsOf(same[1]).find((s) => slots.includes(s)))} already has a fix waiting (${same[0]}). Decide it first.`);
    tx.set(openRef(sid), { open: { ...open, [q]: { ...(full.payNo ? { payNo: full.payNo } : {}), kind: full.kind, slots } } });
    tx.create(propRef(sid, q), full);
    log(sid, admin, action, `${q}: ${P.propWords(full)}. Why: ${full.reason}. A different full admin confirms it`, tx);
  });
  return { ok: true, no: q };
}

/* ---------------- the switch ---------------- */

/** Super admins (people): { on, kind?, reason } -> { ok, on }. Off needs a reason; waiting proposals are frozen while it is off. */
export const adminProposalSwitch = onCall(async (req) => {
  const { sid, on, kind, reason, cleanup, days } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  person(admin);
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  if (cleanup !== undefined) return cleanupSwitch(sid, admin, cleanup, days);
  if (typeof on !== 'boolean') fail("Say whether Claude's proposals are on.");
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!on && why.length < 3) fail('Say why (it is kept in the log).');
  if (kind && !P.mayPropose(kind)) fail(P.notProposable(kind)); // 2.91.7: never a switch for a kind Claude no longer proposes
  const stamp = { by: admin.name, at: new Date(), ...(why ? { why } : {}) };
  // In a save, changing only what was asked (the review of #327): one kind, or the main switch, never both.
  await db().runTransaction(async (tx) => {
    const sw = (await tx.get(switchRef(sid))).data() || {};
    tx.set(switchRef(sid), kind ? { ...sw, kinds: { ...(sw.kinds || {}), [kind]: { on, ...stamp } } } : { ...sw, on, by: stamp.by, at: stamp.at, why: why || '' });
  });
  await log(sid, admin, "Claude's proposals switched", `${kind ? `${P.kindOf(kind).label}: ` : ''}${on ? 'On' : 'Off: waiting ones are frozen'}${why ? `. Why: ${why}` : ''}`);
  return { ok: true, on };
});

/**
 * 2.87.1, the clean-up limits (the owner, 25 Dec 2026): a super admin (a person) switches them on for 1 to 30 days (30 unless fewer are
 * asked) or off at once. Saved in private/proposals as cleanup: { on, until, by, at }, in a save that changes nothing else, and logged.
 * They end by themselves at until (P.cleanupOn); nothing else ever switches them on.
 */
async function cleanupSwitch(sid, admin, on, days) {
  if (typeof on !== 'boolean') fail('Say whether the clean-up limits are on.');
  const n = days === undefined || days === null || days === '' ? P.CLEANUP_DAYS : Number(days);
  if (on && !(Number.isInteger(n) && n >= 1 && n <= P.CLEANUP_DAYS)) fail(`The clean-up limits run for 1 to ${P.CLEANUP_DAYS} days.`);
  const at = new Date(), until = new Date(at.getTime() + n * DAY);
  await db().runTransaction(async (tx) => {
    const sw = (await tx.get(switchRef(sid))).data() || {};
    tx.set(switchRef(sid), { ...sw, cleanup: on ? { on: true, until, by: admin.name, at } : { ...(sw.cleanup || {}), on: false, offBy: admin.name, offAt: at } });
  });
  const shared = `${P.CLEANUP_WAITING} waiting and ${P.CLEANUP_MADE} made a day, ${P.CLEANUP_METHOD_WAITING} and ${P.CLEANUP_METHOD_MADE} for setting a method`;
  await log(sid, admin, "Claude's proposals: clean-up limits", on ? `On until ${rules.saDay(until.getTime())} (${shared}; R${P.CAP_EACH} a proposal and R${P.CAP_DAY} a day stay)` : 'Off: the normal limits again');
  return { ok: true, cleanup: on, ...(on ? { until } : {}) };
}

/* ---------------- a top-up Claude proposed, decided in To do (adminpay.js) ---------------- */
// 2.91.7: Claude no longer proposes top-ups (the kind topUp is retired; none was ever asked from one). These two read only a top-up
// that names a proposal (topUp.proposal), so they change nothing today; they go with the stopNew kinds after proposals.js STOP_NEW_UNTIL.

/**
 * The context of claim.js proposalTopUpBlock for a top-up Claude proposed (the re-review of #327): whether top-up proposals are
 * switched on, who opened the bank line and the slip (kept on the proposal by adminProposalOpen), and whether there is a slip to open.
 * null for any other payment.
 */
export async function proposalTopUpCtx(sid, p) {
  const q = p && p.topUpOf && p.topUp && p.topUp.proposal;
  if (!q) return null;
  const [sw, prop] = await Promise.all([switchOf(sid), propRef(sid, q).get().then((d) => d.data() || {})]);
  // 2.91.7, the review of #360: topUp is retired and has no switch any more, so only the main switch counts (a saved kinds.topUp is never read).
  return { on: P.switchedOn(sw), opened: Array.isArray(prop.opened) ? prop.opened : [], needSlip: !!p.topUp.needSlip };
}

/**
 * After To do decided a top-up Claude proposed. Rejected: the proposal reads turned down (as wrong, so the switch counts it), and
 * today's R2,000 count is given back when it was counted today. Confirmed: nothing more (it already reads asked). Never fails the
 * payment's decision, which is already saved: a problem goes to the log.
 */
export async function proposalTopUpDecided(sid, admin, p, decision) {
  const q = p && p.topUpOf && p.topUp && p.topUp.proposal;
  if (!q || decision !== 'rejected') return;
  try {
    let kind = '';
    await db().runTransaction(async (tx) => {
      const [cur0, cs0] = await Promise.all([tx.get(propRef(sid, q)), tx.get(countRef(sid))]);
      const cur = cur0.data(), cs = cs0.data() || {}, a = (cur && cur.asked) || {};
      if (!cur || cur.status !== 'asked' || a.topUpNo !== p.no) return;
      if (a.day && cs.day === a.day && Number(a.amount) > 0) tx.set(countRef(sid), { ...cs, confirmed: c2(Number(cs.confirmed || 0) - Number(a.amount)) });
      tx.update(propRef(sid, q), { status: 'rejected', rejected: { by: admin.name, byEmail: admin.email, at: new Date(), chip: 'wrong', note: `top-up ${p.no} rejected in To do` } });
      log(sid, admin, "Turned down Claude's proposal", `${q} ${P.propWords(cur)}: top-up ${p.no} rejected in To do`, tx);
      kind = cur.kind;
    });
    if (kind) await autoSwitch(sid, admin, kind);
  } catch (e) { await giveBackFailed(sid, admin, { no: q, kind: 'topUp', target: { payNo: p.topUpOf, bp: p.bp }, change: {} }, e); }
}
