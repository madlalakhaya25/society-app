// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The society's rules, as plain functions with no database access, so they can be tested on their own.
import * as codes from './codes.js';
import { certNameCheck, similarName, personKey } from './names.js';
import { familyPartsView, partsOf } from './parts.js';
import * as waiting from './waiting.js';
import * as claim from './claim.js';
import { deathStretch } from './holdspan.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")
import { isSlip, wantsSlip, slipFits } from './slipmatch.js'; // 2.102.0: a slip and a payment recorded from the bank

const DAY = 864e5;
/** A time as its South African date, yyyy-mm-dd (Africa/Johannesburg is UTC+2 all year: no daylight saving). */
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);

/**
 * The versions of the rules box the member page has shown ("Our updated rules" in web/member/index.html), oldest first. The last
 * one is the box the member page shows now (RULES_VERSION, also on the box as data-version). Add a new date whenever that box
 * changes, in English or in a translation: tests/unit/rulesversion.test.mjs keeps a hash of the box in every language (RULES_HASH)
 * and fails when the box changes without a new version. Members are asked again only when a super admin saves it on the society
 * (society.rulesVersion, adminSetRulesVersion), after the new member page is live.
 * 2026-11-27: the first rules box. 2026-12-17 (2.27.0): the 30-day waiting period, agreed on 30 November 2026. 2026-12-19
 * (2.28.0): the rules box the owner checked: holds and the 72-hour gap, the waiting period line by line, the same person on a second
 * list; the lines about a final notice, removal and 24 months are gone (the owner's decision of 19 December 2026).
 */
const RULES_VERSIONS = ['2026-11-27', '2026-12-17', '2026-12-19'];
const RULES_VERSION = RULES_VERSIONS[RULES_VERSIONS.length - 1];
/** The first 16 hex digits of the sha-256 of the rules box text in English, isiZulu, isiXhosa, Sesotho and Setswana (see the test). */
const RULES_HASH = '009177062fb9fedd';
/** The day the rules box says the waiting period applies from ("This applies from 30 November 2026"): society.waitFrom should match. */
const RULES_WAIT_FROM = '2026-11-30';
/**
 * 2.115.0: once a super admin gives the three months a date (society.wait3From), the member page fills it into the box (waitwords.js),
 * and those are the rules of waiting.RULES_THREE, a version of its own. Its hash is kept as RULES_HASH is: the same test, the same rule.
 * The next new date in RULES_VERSIONS must be later than RULES_THREE, and set waiting.RULES_BEFORE_THREE to it.
 */
const RULES_THREE_HASH = '9f71cf0729f2946f';
/** The version of the rules the member page shows this society's members now, and what is new in it. */
function rulesNow(society) {
  const three = waiting.threeOn(society);
  return three ? { version: waiting.RULES_THREE, isNew: `New since the rules of ${RULES_VERSION}: the waiting period is three months, not 30 days, for people added to a family list, new members, members who come back and the same person on a second list, when that is on or after ${three}. Everyone from before that day keeps 30 days. New members pay contributions during the wait too.` }
    : { version: RULES_VERSION, isNew: RULES_NEW };
}
/** What is new in RULES_VERSION, in one line for the super admin who asks members to accept it (More > Privacy and rules). */
const RULES_NEW = 'New since the first rules (2026-11-27): the waiting period (30 days for new people on a family list and for new members, from 30 November 2026; the same person on a second list waits 30 days from its own date; at most 2 new people in any 12 months; a parent’s own baby added within 60 days of birth, with the birth certificate, does not wait), holds and the 72-hour gap. Gone: the lines about a reminder, a final notice, removal and 24 months, and that money left over is used to run the group.';

/**
 * Has the member accepted the rules the society asks for, or newer ones? Versions are dates (yyyy-mm-dd), so a newer one sorts
 * after. 2.28.0: a member who accepted the rules the member page showed before a super admin asked everyone again (a newer version
 * than the society's) has accepted; before, only the society's exact version counted.
 */
function rulesAccepted(member, society) {
  const want = waiting.rulesWant(society);
  if (!want) return true;
  const v = String((member.rules && member.rules.version) || '');
  return v === want || (/^\d{4}-\d{2}-\d{2}$/.test(v) && v > want);
}

/** Has the member accepted the current privacy notice? */
const privacyOk = (member, society) => !!(member.popia && member.popia.version === (society.popiaVersion || '1'));

/** Has the member accepted the current privacy notice, and the current rules when the society has set a rules version? */
function popiaOk(member, society) {
  return privacyOk(member, society) && rulesAccepted(member, society);
}

/**
 * The rules version to record when a member accepts (2.28.0): the version of the box the member page showed them (the page sends
 * it), so a member who accepts before a super admin asks everyone again is recorded against the rules they read, not the older ones
 * the society still asks for. Only a version the member page has really shown (RULES_VERSIONS) is kept. A page from before 2.28.0
 * sends none, or an unknown one: the society's version is recorded, as before. null: the society asks for no rules. 'old': the page
 * showed rules older than the ones the society asks for (a page left open since before the update): nothing is recorded and the
 * member is asked to open the app again.
 */
function rulesSeen(sent, society) {
  const want = waiting.rulesWant(society);
  if (!want) return null;
  const v = String(sent || '');
  if (!RULES_VERSIONS.includes(v) && v !== waiting.RULES_THREE) return want;
  return v === want || v > want ? v : 'old';
}

/**
 * What a member still owes: the once-off registration fee and any open contribution calls. Left out: items already paid, paid from
 * credit, or covered by payments waiting for a check (2.55.6, stillOwed: what they really pay; the rest of an item stays owed).
 */
function owedItems(society, member, openCalls, pendingPayments) {
  const out = [];
  const regFee = Number(society.regFee || 0);
  const part = member.part || {};
  if (regFee > 0 && member.status === 'active' && (member.regFee || {}).status !== 'paid') {
    const already = Math.max(0, Number(part.REG || 0));
    out.push({ no: 'REG', label: 'Once-off registration fee', amount: Math.max(0, regFee - already), full: regFee, part: already, due: (member.regFee || {}).due || null });
  }
  const paidCalls = member.calls || {};
  // Contributions that were closed while this member still owed them, kept owing by the admins: still to pay, and older
  // than any open contribution, so they come first.
  const kept = Object.entries(member.arrears || {}).map(([id, a]) => ({ id, ...a })).sort((a, b) => (toMs(a.openedAt) - toMs(b.openedAt)) || String(a.id).localeCompare(String(b.id)));
  kept.forEach((a) => {
    if (paidCalls[a.id] || member.status !== 'active') return;
    const full = Number(a.amount || society.levy || 0), already = Math.max(0, Number(part[a.id] || 0));
    out.push({ no: a.id, label: `Bereavement contribution for the late ${a.person}`, amount: Math.max(0, full - already), full, part: already, due: a.due || null, closed: true });
  });
  // Oldest contribution first, the order money pays them in (rules.allocate follows the order of the items).
  const oldestFirst = (openCalls || []).slice().sort((a, b) => (toMs(a.openedAt) - toMs(b.openedAt)) || String(a.id).localeCompare(String(b.id)));
  oldestFirst.forEach((c) => {
    if (!c.open || paidCalls[c.id] || (member.arrears || {})[c.id]) return;
    if (member.status !== 'active' || !joinedInTime(member, c)) return;
    const full = Number(c.amount || society.levy || 0), already = Math.max(0, Number(part[c.id] || 0));
    out.push({ no: c.id, label: `Bereavement contribution for the late ${c.person}`, amount: Math.max(0, full - already), full, part: already, due: c.due || null });
  });
  return creditTowards(society, member, out, pendingPayments);
}

/**
 * The contributions a member still owes, for the reminders admins send: [{ id, person, amount }], kept owing from closed ones first
 * (2.55.2), then the open ones, oldest first. 2.55.6: the same amounts as the member sees (owedItems): less any part already paid,
 * money paid ahead and what payments waiting for a check pay (waiting; one they cover is left out).
 */
function owedCalls(society, member, openCalls, waiting = []) {
  const names = { ...Object.fromEntries((openCalls || []).map((c) => [c.id, c])), ...(member.arrears || {}) };
  return owedItems(society, member, openCalls, waiting).filter((o) => o.no !== 'REG' && o.amount > 0)
    .map((o) => ({ id: o.no, person: (names[o.no] || {}).person || '', amount: r2(o.amount) }));
}

/**
 * 2.30.0: money paid ahead that is less than an open contribution still counts towards it, so the member sees what they really
 * still owe (R70 paid ahead and a R75 contribution: R5 to pay, not R75). Credit pays what is owed oldest first and only
 * once the registration fee is paid (admincalls payOpenFromCredit), so the same here. 2.55.1: contributions kept owing from a
 * closed contribution (member.arrears) too, first, as credit now pays them. Nothing is taken off the credit now: when a
 * payment for the rest is confirmed, the credit pays what is left of the contribution (rules.payFromCredit). The item keeps
 * amount (still to pay after the credit) and credit (what the credit covers). Credit that covers a whole contribution pays it by
 * itself and is left as it is.
 */
function creditTowards(society, member, owed, waiting = []) {
  return stillOwed(owed, waiting, member && member.credit, feeInUse(society) && !regPaid(member));
}

/**
 * What is still owed once the payments waiting for a check are counted (2.55.6): each is judged by what it really pays (its plan,
 * made when it was sent), never by what it names. The money it puts on an item comes off it (sent); money it leaves over, or paid
 * ahead, counts towards the oldest contribution still owed, as credit does when it is confirmed. A payment with no plan (older ones)
 * pays everything it names. An item they cover is left out.
 *   owed: what is owed, oldest first ({ no, amount, part })   credit: the member's money paid ahead (2.30.0: less than a contribution,
 *   it counts towards the oldest one)   feeOpen: the joining fee is not paid, so credit pays nothing yet
 * Returns the items with amount (still to pay), part (with sent in it), sent (waiting for a check) and credit (from money paid ahead).
 */
function stillOwed(owed, waiting, credit, feeOpen) {
  const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
  const all = new Set(), sent = {};
  let ahead = 0, own = c2(credit), open = !!feeOpen;
  for (const p of waiting || []) {
    if (!p.plan || !Array.isArray(p.plan.paid)) { (p.items || []).forEach((n) => all.add(String(n))); continue; }
    const took = p.plan.took || {};
    p.plan.paid.forEach((n) => { if (!(n in took)) all.add(String(n)); });
    for (const n of Object.keys(took)) sent[n] = c2((sent[n] || 0) + Number(took[n]));
    ahead += Number(p.plan.credit || 0);
  }
  // Money for something that is paid by now becomes credit when it is confirmed.
  for (const n of Object.keys(sent)) {
    const o = owed.find((x) => x.no === n), fits = Math.min(sent[n], o && !all.has(n) ? Number(o.amount) : 0);
    ahead += sent[n] - fits; sent[n] = c2(fits);
  }
  ahead = c2(ahead);
  const out = [];
  for (const o of owed) {
    const s = sent[o.no] || 0, left = c2(o.amount - s);
    if (all.has(o.no) || (s > 0 && left <= CENT)) { if (o.no === 'REG') open = false; continue; }
    const row = s > 0 ? { ...o, amount: left, part: c2(Number(o.part || 0) + s), sent: s } : o;
    if (o.no === 'REG' || open) { out.push(row); continue; }
    if ((s > 0 || ahead > 0) && own + ahead >= left - CENT) { // confirming them lets credit pay the rest
      const mine = Math.min(own, left);
      own = c2(own - mine); ahead = Math.max(0, c2(ahead - (left - mine)));
      continue;
    }
    if (!(ahead > 0) && !(own > 0 && own < left)) { out.push(row); continue; }
    const got = c2(s + ahead);
    out.push({ ...row, amount: c2(left - ahead - own), ...(got > 0 ? { part: c2(Number(o.part || 0) + got), sent: got } : {}), ...(own > 0 ? { credit: own } : {}) });
    own = 0; ahead = 0;
  }
  return out;
}

/**
 * What the admin checking a payment should know when the amount is not what was due (empty when it is). 2.30.0: short is short,
 * by any amount: what it does not cover stays owed (paid ahead: the credit is the money paid). cash (2.127.0): paid in cash at a bank or ATM
 * (cashPaid), so R5 or less more is the cash deposit fee.
 */
function amountNote(amount, due, { ahead = false, keepRound = true, cash = false } = {}) {
  const a = r2(amount), d = r2(due);
  if (Math.abs(a - d) < CENT) return '';
  // 2.62.0: a payment that pays nothing owed (only money paid ahead, "ADV1") is never short: nothing stays owed. Before, R20 left
  // over after help to finish read "R20 paid, R75 due: R55 short", which looked as if the help had counted while R75 was owed.
  if (ahead && a < d) return `${rand(a)} paid, nothing owed: all of it is money paid ahead`;
  if (a > d + ROUND) return `${rand(a)} paid, ${rand(d)} due: the extra ${rand(a - d)} becomes credit`;
  if (a > d && !keepRound) return `${rand(a)} paid, ${rand(d)} due: the extra ${rand(a - d)} came by bank transfer, so it is the member's own money paid ahead`;
  if (a > d) return `${rand(a)} paid, ${rand(d)} due: the extra ${rand(a - d)} is ${cash ? 'the cash deposit fee, kept by the society' : 'a round-up kept by the fund'}`;
  if (SHORT_OK > 0 && d - a <= SHORT_OK + CENT) return `${rand(a)} paid, ${rand(d)} due: ${rand(d - a)} short, counted as paid in full (up to ${rand(SHORT_OK)} short is allowed)`;
  return `${rand(a)} paid, ${rand(d)} due: ${rand(d - a)} short, so what it does not cover stays owed (money paid ahead: ${rand(a)} credit)`;
}

/** How close in time two payments for the same member and amount must be to look like the same money entered twice. */
const DOUBLE_DAYS = 2;
/**
 * Two payments that are nothing but help to finish (boost.js), for two different families: one gift for each, so the same amount on
 * the same day is no sign of the same money. Help for the same family twice, or beside a contribution, is still looked at.
 */
const onlyHelp = (p) => helpTotal(p) > 0 && Math.abs(helpTotal(p) - Number(p.amount)) < CENT;
const twoGifts = (a, b) => onlyHelp(a) && onlyHelp(b) && !helpsOf(a).some((x) => helpsOf(b).some((y) => y.no === x.no));
/**
 * 2.83.0: a payment and its top-up (topup.js: topUpOf, the difference its bank line or slip shows, asked for after it was confirmed) are
 * one money, never "the same money" as each other: the top-up is often the same amount on the same paid date (R150 captured as R75).
 */
const topUpPair = (a, b) => !!a && !!b && ((!!a.topUpOf && (a.topUpOf === b.no || a.topUpOf === b.topUpOf)) || (!!b.topUpOf && b.topUpOf === a.no));
/** The saved bank lines a top-up was asked from (topup.js: topUp.ties for a line, topUp.key for a line chosen for it); none for a slip. */
const topUpLines = (p) => [...new Set([...((p && p.topUp && p.topUp.ties) || []).map((t) => t && t.key), p && p.topUp && p.topUp.key].filter(Boolean).map(String))];
/**
 * 2.88.2 (the owner's first use of Approvals, 25 Dec 2026): two top-ups of two different payments of the same member, each asked from its
 * own saved bank line (no line in common), are two monies, never the same money: a member who paid R80 on 29 Nov and R80 on 3 Dec, both
 * captured as R75, gets two R5 top-ups, and the second was refused as a "possible duplicate" of the first. A top-up from a slip, or one
 * whose lines are not known, is still looked at as before.
 */
const ownLineTopUps = (a, b) => {
  if (!a || !b || !a.topUpOf || !b.topUpOf || a.topUpOf === b.topUpOf) return false;
  const la = topUpLines(a), lb = topUpLines(b);
  return !!la.length && !!lb.length && !la.some((k) => lb.includes(k));
};

/**
 * 2.62.0: the help to finish a payment carries (boost.js), as [{ no: C-…, amount: rands }]. Since 2.62.0 one payment can help several
 * families: plan.helps { C-…: rands } (and helps: [C-…], the numbers). A payment sent before carries one: boost (C-…) and plan.boost.
 * Every reader goes through this, so both shapes are read the same.
 */
function helpsOf(p) {
  if (!p) return [];
  const map = p.plan && p.plan.helps && typeof p.plan.helps === 'object' ? p.plan.helps : null;
  if (map) return Object.entries(map).filter(([no, a]) => /^C-\d{4,6}$/.test(no) && Number(a) > 0).map(([no, a]) => ({ no, amount: r2(a) }));
  return p.boost && Number((p.plan || {}).boost) > 0 ? [{ no: String(p.boost), amount: r2(p.plan.boost) }] : [];
}
/** Rands of help to finish a payment carries (all families). */
const helpTotal = (p) => r2(helpsOf(p).reduce((t, h) => t + h.amount, 0));
/** What a confirmed payment gave to help finish: applied.helps { C-…: rands } since 2.62.0, else applied.boost (one family, p.boost). */
function helpsGiven(p) {
  const ap = (p && p.applied) || {};
  if (ap.helps && typeof ap.helps === 'object') return Object.entries(ap.helps).filter(([, a]) => Number(a) > 0).map(([no, a]) => ({ no, amount: r2(a) }));
  return Number(ap.boost || 0) > 0 ? [{ no: String((p && p.boost) || ''), amount: r2(ap.boost) }] : [];
}
/** "R20 to help finish for C-0005" or "R20 to help finish for C-0005 and R15 for C-0006", for admins. */
const helpWords = (list) => (list || []).map((h, i) => (i ? `${rand(h.amount)} for ${h.no}` : `${rand(h.amount)} to help finish for ${h.no}`)).join(' and ');
/** Payments that do not count (2.82.0: withdrawn too, withdraw.js): never a possible double or the same slip of another. */
const GONE = ['rejected', 'undone', 'withdrawn'];
/**
 * Payments that may be the same money as p (entered twice: a member upload and an admin, or two admins): not rejected, the same
 * member and amount, received within 2 days either side or paid on the same date. Closest first. Only a flag: never refuse money.
 */
function possibleDoubles(p, others, days = DOUBLE_DAYS) {
  const at = whenMs(p.receivedAt) || Date.now(), amt = Number(p.amount);
  const gap = (x) => { const t = whenMs(x.receivedAt); return t ? Math.abs(t - at) : Infinity; }; // no time known: only the paid-on date counts
  return (others || []).filter((x) => x && x.no !== p.no && !GONE.includes(x.status) && x.bp === p.bp && Number(x.amount) === amt && !twoGifts(x, p) && !topUpPair(x, p) && !ownLineTopUps(x, p)
      && (gap(x) <= days * 864e5 || (p.paidOn && x.paidOn === p.paidOn)))
    .sort((a, b) => gap(a) - gap(b));
}
/**
 * Payments whose slip, as read on the phone ("Read the proof": amounts, dates and times on the picture), shows the same
 * amount on the same date at the same minute as these facts: the same slip, whoever it was filed under, even when the
 * picture was saved again (a new file) or sent to two admins. Not rejected or undone. Only a flag: never refuses money.
 */
function sameSlip(no, facts, others) {
  const f = facts || {}, has = (a, v) => (Array.isArray(a) ? a : []).some((x) => String(x) === String(v));
  const amts = (f.amounts || []).map(Number), dates = f.dates || [], times = f.times || [];
  if (!amts.length || !dates.length || !times.length) return [];
  return (others || []).filter((x) => x && x.no !== no && !GONE.includes(x.status) && x.proofRead
    && (x.proofRead.amounts || []).some((a) => amts.includes(Number(a))) && dates.some((d) => has(x.proofRead.dates, d)) && times.some((t) => has(x.proofRead.times, t)));
}
/** A time as milliseconds, also from the stored form { $date } and from a plain number. */
const whenMs = (v) => (typeof v === 'number' ? v : v && v.$date ? toMs(v.$date) : toMs(v));
/** What a payment keeps about a possible double of it, for the admin who confirms it. */
function doubleOf(x) {
  return { no: x.no, amount: Number(x.amount), by: x.recordedByName || 'the member', status: x.status || 'to-check', at: whenMs(x.receivedAt) || null, file: x.file || '' };
}
/** "Possible double of P-0527 (R75, from the member, waiting for a check)"; several joined with "; ". */
function doubleNote(list) {
  return (list || []).map((d) => `Possible double of ${d.no} (${rand(d.amount)}, ${d.by === 'the member' ? 'from the member' : 'recorded by ' + d.by}, ${d.status === 'confirmed' ? 'confirmed' : 'waiting for a check'})`).join('; ');
}

/* ---------------- one admin, one decision (2.6.0) ---------------- */

/** The key of a pair of payments on the Doubles page (doubleChecks/<key>): the two numbers, sorted, joined with "+". */
const pairKey = (a, b) => [a, b].sort().join('+');
/** Payments that still count: waiting for a check or confirmed (not rejected or undone). */
const LIVE = ['to-check', 'confirmed'];

// The claim itself (how long it lasts, the heartbeat since 2.25.0, and the words other admins read) is in claim.js, the same
// file as the admin site's: LEGACY_CLAIM_MIN, TOUCH_IDLE_MIN, CLAIM_IDLE_MIN, claimEnd, claimState, claimLook, claimBlock, and
// (2.27.2) the two-admin rule for confirming, confirmBlock, so the admin site does not hold a payment its admin cannot confirm.
const { LEGACY_CLAIM_MIN, TOUCH_IDLE_MIN, CLAIM_IDLE_MIN, claimEnd, claimState, claimLook, claimBlock, confirmBlock, proposalTopUpBlock, stuckWith, amountStop, coveredTo, bankStop, noLineStop } = claim;

/** How close in time a second payment of about the same amount must be to need a reason and its bank line (when it becomes credit). */
const SECOND_DAYS = 3;
/** Received before p (the same moment: the lower number first). A payment being saved now has no number and comes last. */
function before(x, p) {
  const a = whenMs(x.receivedAt), b = whenMs(p.receivedAt) || Date.now();
  if (a && a !== b) return a < b;
  return !!p.no && String(x.no) < String(p.no);
}
/** Days between two yyyy-mm-dd dates (Infinity when one is missing). */
const dayGap = (a, b) => (/^\d{4}-\d\d-\d\d$/.test(String(a)) && /^\d{4}-\d\d-\d\d$/.test(String(b)) ? Math.abs(Date.parse(a) - Date.parse(b)) / DAY : Infinity);
/**
 * Would this payment become (or did it become) money paid ahead? Confirmed: it gave credit. Waiting: it is for contributions in
 * advance, its plan keeps more than R5 as credit, or what it pays is already paid (so the money would become credit).
 */
function aheadNow(p, member = {}) {
  if (!p) return false;
  if (p.status === 'confirmed') return Number((p.applied || {}).credit || 0) > ROUND;
  if (advanceCount(p.items)) return true;
  if (p.plan && Number(p.plan.credit || 0) > ROUND) return true;
  const paid = (member && member.calls) || {};
  return (p.items || []).some((it) => (it === 'REG' ? regPaid(member || {}) : /^L-\d+$/.test(String(it)) && !!paid[it]));
}
/**
 * Earlier payments of the same member, of about the same amount (R5 either way), received within 3 days or paid within 3 days of
 * p, not rejected or undone. When p would become paid ahead, these are what made 11 of the 12 doubles in 2026: the second copy
 * quietly became credit. Only the earlier ones: the first payment is never the second one.
 */
function secondPayments(p, others, days = SECOND_DAYS) {
  const at = whenMs(p.receivedAt) || Date.now(), amt = Number(p.amount);
  return (others || []).filter((x) => x && x.no !== p.no && LIVE.includes(x.status) && x.bp === p.bp && Math.abs(Number(x.amount) - amt) <= ROUND && before(x, p) && !twoGifts(x, p) && !topUpPair(x, p) && !ownLineTopUps(x, p)
    && ((whenMs(x.receivedAt) && Math.abs(at - whenMs(x.receivedAt)) <= days * DAY) || dayGap(x.paidOn, p.paidOn) <= days));
}
/**
 * Why p may not be confirmed yet: earlier payments it may be the same money as, not yet decided on the Doubles page ("Both are
 * real", or one rejected or undone). A picture fingerprint alone is never here (all 4 matches in 2026 were false alarms).
 *   ctx.mine: the member's payments   ctx.sameFile: payments with p's exact file   ctx.linked: the payments p.doubles names (any member,
 *   for example the same slip read on another member's payment)   ctx.member: the member (what is already paid)
 *   ctx.done: pair keys decided "both are real"
 * Kinds: 'double' (the same member and amount within 2 days or the same paid-on date), 'file' (the same proof file), 'slip' (the
 * same slip as read on the phone), 'second' (p becomes paid ahead within 3 days of a payment of about the same amount), 'bank'
 * (2.102.0: one is a slip waiting for a check, the other was recorded from the bank with no slip, for the same money within 3 days: slipmatch.js).
 * Returns [{ no, bp, amount, kinds, line }]; line: "Both are real" needs a reason and the bank line.
 */
function doubleStops(p, { mine = [], sameFile = [], linked = [], member = {}, done = new Set() } = {}) {
  const out = new Map();
  const add = (x, kind) => {
    if (!x || !x.no || x.no === p.no || !LIVE.includes(x.status) || done.has(pairKey(p.no || '', x.no)) || topUpPair(p, x) || ownLineTopUps(p, x)) return;
    const o = out.get(x.no) || { no: x.no, bp: x.bp, amount: Number(x.amount), kinds: [] };
    if (!o.kinds.includes(kind)) o.kinds.push(kind);
    out.set(x.no, o);
  };
  possibleDoubles(p, mine).filter((x) => before(x, p)).forEach((x) => add(x, 'double'));
  if (p.fileHash) (sameFile || []).filter((x) => x.fileHash === p.fileHash && before(x, p)).forEach((x) => add(x, 'file'));
  const named = new Map((p.doubles || []).filter((d) => d && d.no).map((d) => [d.no, d]));
  (linked || []).filter((x) => x && named.has(x.no)).forEach((x) => add(x, named.get(x.no).slip ? 'slip' : p.fileHash && x.fileHash === p.fileHash ? 'file' : 'double'));
  if (aheadNow(p, member)) secondPayments(p, mine).forEach((x) => add(x, 'second'));
  // The later one stops, as above; also the slip when the recorded one is confirmed already: its money is counted. Only while the slip
  // waits for a check: a confirmed one is the other rules' (its own bank line is tied, or offered on This statement).
  const pair = (slip, rec) => slip.status === 'to-check' && isSlip(slip) && wantsSlip(rec) && slipFits(rec, slip);
  (mine || []).filter((x) => x && x.bp === p.bp && !twoGifts(x, p) && (pair(p, x) || pair(x, p)) && (x.status === 'confirmed' || before(x, p))).forEach((x) => add(x, 'bank'));
  return [...out.values()].map((o) => ({ ...o, line: o.kinds.includes('second') }));
}
/** What the confirming admin is told when doubleStops found something ('' when nothing). */
function doubleStopText(no, stops) {
  if (!(stops || []).length) return '';
  const what = { double: 'same amount', file: 'same proof file', slip: 'same slip', second: 'becomes paid ahead within 3 days', bank: 'a slip and a bank line within 3 days' };
  const list = stops.map((s) => `${s.no} (${s.bp}, ${rand(s.amount)}: ${s.kinds.map((k) => what[k] || k).join(', ')})`).join('; ');
  return `${no} may be the same money as ${list}. Decide on the Doubles page first: "Both are real"${stops.some((s) => s.line) ? ' with why and the bank line' : ''}, or reject or undo one. Then confirm.`;
}

/**
 * Undo a confirmed payment that was the same money recorded twice: what the member's record becomes.
 *   member: { bp, credit, calls }   p: the payment (status, amount, items, applied)   calls: all contributions ({ id, open, amount, openedAt })
 * Takes off the credit the payment gave and marks unpaid what it paid. Credit that was already used for an open contribution
 * comes back from it (newest first), so that contribution is owed again. Returns { credit, calls, unpay: [ids owed again],
 * back: [ids whose credit came back], took } or { error } when it must be done by hand (a part payment, the joining fee,
 * a closed contribution, or credit that is no longer there). A contribution the payment was filed against but put nothing
 * towards (applied.short, partPaid) is not a part payment: the undo leaves it as it is (owed, on hold or paid since).
 * others: the member's other payments. A payment confirmed before the app kept where its money went (no p.applied) is worked
 * out from them when that is certain (oldPlan); without them, or when it is not certain, it must be done by hand.
 * 2.22.4: a contribution the payment finished after an earlier part payment (member.part) is owed again only for this payment's
 * own share: the earlier part counts again (part, kept: { id: rand }, partBefore). Credit given back for a contribution that
 * credit finished after a part payment (member.partBeforeCredit) is what credit paid, and the part counts again too.
 * Also returns part and partBeforeCredit (the member's maps as they become; empty when none).
 */
function undoPlan(member, p, calls = [], levy = 0, others = null) {
  if (!p || p.status !== 'confirmed') return { error: 'Only a confirmed payment can be undone.' };
  let ap = p.applied;
  if (!ap) { // confirmed before the app kept where the money went
    ap = oldPlan(member, p, calls, levy, others);
    if (ap.error) return ap;
  }
  // 2.55.0: money this payment gave a family for help to finish (boost.js) has gone to that family: taking it back from the member's
  // other money paid ahead would make them pay it twice. A person decides.
  // 2.62.0: undoPayment first takes the gifts back from the families when that is safe (boost.js ungiveBlock), and then passes the
  // payment here without them; any gift still on it is undone by hand.
  if (helpsGiven({ ...p, applied: ap }).length) return { error: `${p.no} gave ${helpWords(helpsGiven({ ...p, applied: ap }))}. Undo it by hand.` };
  const byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  // A contribution the payment was filed against but put nothing towards (its money ran out first) stays as it is (2.22.2).
  const halfPaid = partPaid(ap, byId, levy);
  if (halfPaid.length) return { error: `${p.no} paid part of ${halfPaid.join(', ')}. Undo it by hand.` };
  const now = { ...(member.calls || {}) }, unpay = [], back = [];
  for (const it of ap.paid || []) {
    if (it === 'REG') return { error: `${p.no} paid the joining fee. Undo it by hand.` };
    if (!byId[it] || byId[it].open === false) return { error: `${p.no} paid ${it}, which is closed. Undo it by hand.` };
  }
  // Money from an earlier part payment towards a contribution this payment finished stays towards it (2.22.4).
  const before = partBefore(ap, p, byId, levy, others);
  if (before.error) return before;
  const part = { ...(member.part || {}) }, pbc = { ...(member.partBeforeCredit || {}) }, kept = {};
  for (const it of ap.paid || []) {
    if (!now[it]) continue;
    delete now[it]; unpay.push(it);
    if (before[it] > 0) { part[it] = before[it]; kept[it] = before[it]; }
  }
  const took = Number(ap.credit || 0);
  let credit = Number(member.credit || 0) - took;
  const used = (calls || []).filter((c) => c.open !== false && now[c.id] === 'credit').sort((a, b) => toMs(b.openedAt) - toMs(a.openedAt));
  const backAmount = {};
  for (const c of used) {
    if (credit >= 0) break;
    // Credit that finished a part-paid contribution paid only the rest: that comes back, and the part counts again.
    const had = Math.max(0, Number(pbc[c.id] || 0));
    backAmount[c.id] = r2(Number(c.amount || levy || 0) - had);
    credit += backAmount[c.id]; delete now[c.id]; unpay.push(c.id); back.push(c.id);
    if (had > 0) { part[c.id] = had; kept[c.id] = had; delete pbc[c.id]; }
  }
  credit = r2(credit);
  if (credit < 0) return { error: `${member.bp || 'The member'} does not have ${rand(took)} credit left to take off. Undo it by hand.` };
  return { credit, calls: now, unpay, back, backAmount, took, part, partBeforeCredit: pbc, kept };
}

/**
 * Super-admin undo of a confirmed payment that paid a closed contribution.
 * The closed contribution is removed from paid status and kept as arrears. The money leaves the money record with the undo, so none
 * of it becomes credit (2.48.0: before, "undo to credit" made credit that no money stood behind). The payment goes back to Payments
 * to check, where its amount is corrected. Open contributions in the payment keep the normal undo rules.
 */
function undoClosedPlan(member, p, calls = [], levy = 0, others = null, verifiedBefore = null) {
  if (!p || p.status !== 'confirmed') return { error: 'Only a confirmed payment can be undone.' };
  const ap = p.applied;
  if (!ap) return { error: `${p.no} was confirmed before the app kept where its money went. Undo it by hand.` };
  // 2.55.1: as undoPlan: money this payment gave to help finish has gone to that family; a person decides.
  if (helpsGiven(p).length) return { error: `${p.no} gave ${helpWords(helpsGiven(p))}. Undo it by hand.` };
  if ((ap.paid || []).includes('REG')) return { error: `${p.no} paid the joining fee. Undo it by hand.` };
  const byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  const paid = (ap.paid || []).map(String);
  const closed = paid.filter((id) => byId[id] && byId[id].open === false);
  if (!closed.length) return { error: `${p.no} did not pay a closed contribution. Use "Undo this confirmed payment" instead: it can also send it back to be checked again.` };
  const openPaid = paid.filter((id) => id !== 'REG' && !closed.includes(id));
  const halfPaid = partPaid(ap, byId, levy);
  if (halfPaid.length) return { error: `${p.no} paid part of ${halfPaid.join(', ')}. Undo it by hand.` };
  const inferred = partBefore(ap, p, byId, levy, others);
  let before = inferred;
  if (verifiedBefore != null) {
    const values = {};
    for (const id of paid) {
      const value = Number(verifiedBefore[id]);
      const full = Number((byId[id] || {}).amount || levy || 0);
      if (!Number.isFinite(value) || value < 0 || value >= full) {
        return { error: `Enter a verified earlier amount from R0 up to (but not including) ${rand(full)} for ${id}.` };
      }
      values[id] = r2(value);
    }
    if (Object.keys(verifiedBefore).some((id) => !paid.includes(String(id)))) {
      return { error: 'The verified earlier amounts do not match the contributions on this payment.' };
    }
    if (ap.parts && ap.parts.contrib != null) {
      const left = paid.reduce((sum, id) => sum + Number((byId[id] || {}).amount || levy || 0) - values[id], 0);
      const gap = r2(left - Number(ap.parts.contrib));
      if (gap < -0.01 || gap > ROUND * paid.length + 0.01) {
        return { error: 'Those earlier amounts do not reconcile with the contribution amount recorded for this payment. Check the payment history before continuing.' };
      }
    }
    before = values;
  } else if (inferred.error || !ap.parts || ap.parts.contrib == null) {
    return {
      ...inferred,
      error: inferred.error || `${p.no} does not have a recorded contribution allocation. Check the earlier payments and verify the amounts before continuing.`,
      needsParts: paid.map((id) => ({ id, full: r2(Number((byId[id] || {}).amount || levy || 0)) })),
    };
  }
  const now = { ...(member.calls || {}) };
  const unpay = [];
  for (const id of openPaid) {
    if (!now[id]) continue;
    delete now[id];
    unpay.push(id);
  }
  for (const id of closed) { delete now[id]; unpay.push(id); }
  const part = { ...(member.part || {}) }, pbc = { ...(member.partBeforeCredit || {}) }, kept = {};
  for (const id of paid) {
    if (before[id] > 0) { part[id] = before[id]; kept[id] = before[id]; }
  }
  const took = r2(Number(ap.credit || 0));
  let credit = r2(Number(member.credit || 0) - took);
  const back = [], backAmount = {};
  const used = (calls || []).filter((c) => c.open !== false && now[c.id] === 'credit').sort((a, b) => toMs(b.openedAt) - toMs(a.openedAt));
  for (const c of used) {
    if (credit >= 0) break;
    const had = Math.max(0, Number(pbc[c.id] || 0));
    backAmount[c.id] = r2(Number(c.amount || levy || 0) - had);
    credit = r2(credit + backAmount[c.id]);
    delete now[c.id];
    unpay.push(c.id);
    back.push(c.id);
    if (had > 0) { part[c.id] = had; kept[c.id] = had; delete pbc[c.id]; }
  }
  if (credit < 0) return { error: `${member.bp || 'The member'} would have ${rand(Math.abs(credit))} less credit after the closed undo. Undo it by hand.` };
  return {
    credit, calls: now, unpay, back, backAmount, took, closed,
    before: Object.fromEntries(paid.map((id) => [id, r2(before[id] || 0)])),
    part, partBeforeCredit: pbc, kept,
  };
}

const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/**
 * 2.22.4: what was already paid towards each contribution a confirmed payment finished (applied.paid), from an earlier part
 * payment: { id: rand }, only those with some, or { error } when it cannot be known for certain. Undoing the payment takes back
 * only its own share; the earlier part counts again.
 * Kept on the payment when it is confirmed (applied.partBefore, 2.22.4). For a payment confirmed before that, it is worked out
 * from her other payments: the latest confirmed one before it that left the contribution short says what had been paid by then
 * (the contribution's amount less what was still to pay; a contribution's amount never changes). That is checked against what
 * this payment put towards contributions (applied.parts.contrib): what was left to pay on them must be that, or up to R5 more
 * for each (R5 short still counts as paid). If not, the undo is done by hand. A part payment is only ever made by a confirmed
 * payment that left a contribution short, so a contribution with no such payment had no earlier part.
 */
function partBefore(ap, p, byId, levy = 0, others = null) {
  const ls = (ap.paid || []).filter((id) => id !== 'REG');
  const full = (id) => Number((byId[id] || {}).amount || levy || 0);
  const out = {};
  if (ap.partBefore && typeof ap.partBefore === 'object') {
    for (const id of ls) { const v = r2(ap.partBefore[id]); if (v > 0) out[id] = v; }
    return out;
  }
  const mine = toMs(p.decidedAt);
  for (const id of ls) {
    const ev = (others || []).filter((q) => q && q.no !== p.no && q.status === 'confirmed' && q.applied && q.applied.short && q.applied.short[id] != null
      && (!mine || !toMs(q.decidedAt) || toMs(q.decidedAt) < mine)).sort((a, b) => toMs(b.decidedAt) - toMs(a.decidedAt))[0];
    if (!ev) continue;
    const had = r2(full(id) - Number(ev.applied.short[id]));
    if (had > 0) out[id] = had;
  }
  const contrib = ap.parts && ap.parts.contrib;
  if (contrib != null && ls.length) {
    const gap = ls.reduce((t, id) => t + full(id) - (out[id] || 0), 0) - Number(contrib);
    if (gap < -0.005 || gap > ROUND * ls.length + 0.005) {
      return { error: `${p.no} paid the rest of ${ls.join(', ')} after an earlier part payment, and how much was paid before cannot be worked out for certain. Undo it by hand.` };
    }
  }
  return out;
}

/**
 * The items of a confirmed payment's plan (applied) that it really part-paid: some of its money went to them, not enough to count
 * as paid, so the money is kept towards them (member.part) and the undo must be done by hand. applied.short also lists the
 * contributions the payment was filed against and put nothing towards, because its money ran out first: those are left out.
 * applied keeps what was still to pay (short), not what each item took, so "nothing" is a contribution still short by its full
 * amount (a contribution's amount is set when it opens and never changes). Anything else counts as part-paid: the joining fee,
 * a contribution not found, or one short by less than its full amount (money from this payment, or from an earlier part payment).
 */
function partPaid(ap, byId, levy = 0) {
  return Object.keys((ap && ap.short) || {}).filter((id) => {
    const c = id !== 'REG' && byId[id];
    const full = c ? Number(c.amount || levy || 0) : 0;
    return !(full > 0) || !(Number(ap.short[id]) >= full - 0.005);
  });
}

/**
 * Where the money of a payment confirmed before the app kept it (no p.applied) went, when that is certain:
 *   - only money paid ahead (ADVn): all of it became credit;
 *   - contributions (L-…), maybe with paid ahead: each contribution is marked paid on the member (not from credit), no other
 *     confirmed or waiting payment of hers is for the same contribution, and the amount covers them (R5 either way). Then it paid
 *     those, and more than R5 left over became credit (rules.allocate). Anything else (the joining fee, a part payment, two payments
 *     for one contribution) returns { error } and is done by hand.
 */
function oldPlan(member, p, calls = [], levy = 0, others = null) {
  const its = (p.items || []).map(String), amount = Number(p.amount) || 0;
  const hand = { error: `${p.no} was confirmed before the app kept where its money went, and it cannot be worked out for certain. Undo it by hand.` };
  if (its.length && its.every((x) => /^ADV\d+$/.test(x))) return { paid: [], credit: amount, short: {} };
  if (!Array.isArray(others) || !its.length || !its.every((x) => /^(L-\d+|ADV\d+)$/.test(x))) return hand;
  const ls = its.filter((x) => /^L-\d+$/.test(x));
  if (!ls.length || ls.some((id) => ((member || {}).calls || {})[id] !== 'paid')) return hand;
  if (others.some((q) => q && q.no !== p.no && LIVE.includes(q.status) && (q.items || []).some((i) => ls.includes(String(i))))) return hand;
  const byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  const need = ls.reduce((s, id) => s + Number((byId[id] || {}).amount || levy || 0), 0);
  const extra = Math.round((amount - need) * 100) / 100;
  if (extra < -ROUND) return hand;
  return { paid: ls, credit: extra > ROUND ? extra : 0, short: {} };
}

/**
 * Up to this much over what is due is a round-up kept by the fund. 2.30.0 (the money safety release, the owner's decision of
 * 19 Dec 2026): it is never used the other way any more. Before, R5 or less short counted as paid in full (R70 paid a R75
 * contribution) and R70 paid ahead became R75 credit: money that was never paid. Payments confirmed before 2.30.0 keep what
 * they were given (oldPlan and partBefore still allow it when they work out an old payment).
 */
const ROUND = 5;
/** Less than a cent: what is left to pay when an item is paid in full (amounts are kept to the cent). */
const CENT = 0.005;
/**
 * THE ONE SWITCH for a contribution paid a little short (2.30.0). How many rand short a contribution (L-…) may be and still count
 * as paid in full. 0 (strict, the money safety release, 19 Dec 2026): R70 for a R75 contribution is R70 paid and R5 still owed.
 * Set it to 5 to go back to the R5 allowance of before 2.30.0 (R70 counts as R75 paid; the fund carries the R5). Change it here
 * and in the sites' copies (web/member/money.js and web/admin/money.js, kept the same by the unit tests), nowhere else. It never
 * applies to the registration fee or to money paid ahead: credit is always exactly the money paid.
 */
const SHORT_OK = 0;

/**
 * 2.103.0 (the owner's decision of 25 Dec 2026): is R5 or less over kept by the fund? On a cash or ATM deposit yes, it is the cash
 * deposit fee. On a bank transfer no: every rand is the member's own and becomes money paid ahead, unless the member chose to add it to
 * the boost pot. A transfer is an EFT, or a bank line that says "Payment Received"; a line that says cash or ATM is a cash deposit. A
 * top-up is always the member's own money: the cash deposit fee came off before it was asked for (topup.js).
 */
const keepsRound = (p) => {
  const from = String((p && p.from) || '');
  if (!p || p.pot) return true;
  if (p.topUpOf) return false;
  return /\b(?:cash|atm)\b/i.test(from) || !(p.method === 'EFT' || /\bpayment received\b/i.test(from));
};
/** 2.127.0, for the words only: cash paid in at a bank or an ATM (how the member says they paid, or the bank line's words). */
const cashPaid = (p) => !!p && (p.method === 'Cash deposit' || /\b(?:cash|atm)\b/i.test(String(p.from || '')));

/**
 * Where the money of a confirmed payment goes, when the amount is not exactly what was due.
 *   amount: rand paid   items: what it was for ('REG', 'L-…', 'ADVn')   regFee, levy: the society's amounts
 *   callAmounts: { callId: rand }   part: what the member already part-paid ({ callId: rand })   paid: items already paid (skipped)
 * The registration fee first, then contributions in the order given. An item counts as paid only when the money covers all of
 * it (2.30.0). Less is a part payment: the item stays unpaid, the money is kept towards it, and the member owes the rest.
 * Money left over becomes credit (paid in advance) when the payment was for advance contributions or is more than R5; R5 or
 * less is a round-up kept by the fund (keepRound: not on a bank transfer, keepsRound above). Paid ahead, the credit is exactly the money left (2.30.0: R70 for one contribution
 * ahead is R70 credit, not R75); up to R5 over the advance asked for is a round-up.
 * Returns { paid: [items now paid in full], took: { item: rand used for it }, part: { callId: rand still part-paid }, credit, roundup, short: { item: rand
 * still to pay }, parts: { reg, contrib, ahead, extra } } where the parts add up to the amount (for the ledger).
 */
function allocate({ amount, items, regFee = 0, levy = 0, callAmounts = {}, part = {}, paid = [], keepRound = true }) {
  let left = Math.max(0, Math.round(Number(amount || 0) * 100) / 100);
  const done = new Set(paid), out = { paid: [], took: {}, part: { ...part }, credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 0, ahead: 0, extra: 0 } };
  const list = (items || []).map(String);
  const order = [...list.filter((x) => x === 'REG'), ...list.filter((x) => /^L-\d+$/.test(x))];
  for (const it of order) {
    if (done.has(it)) continue;
    const before = Math.max(0, Number(part[it] || 0));
    const need = Math.max(0, (it === 'REG' ? Number(regFee || 0) : Number(callAmounts[it] ?? levy ?? 0)) - before);
    const take = Math.min(left, need);
    left -= take;
    out.took[it] = Math.round(take * 100) / 100;
    out.parts[it === 'REG' ? 'reg' : 'contrib'] += take;
    if (need - take <= CENT + (it === 'REG' ? 0 : SHORT_OK)) { out.paid.push(it); delete out.part[it]; } else {
      if (take > 0) out.part[it] = Math.round((before + take) * 100) / 100;
      out.short[it] = Math.round((need - take) * 100) / 100;
    }
  }
  const adv = advanceCount(list), round = keepRound ? ROUND : 0; // 2.103.0: on a bank transfer nothing is kept (keepsRound)
  if (adv) {
    const want = adv * Number(levy || 0);
    // Paid ahead: the credit is what was paid. Up to R5 over the advance asked for is a round-up; less is never made up (2.30.0).
    if (left > want + round || left < want) out.credit = left; else { out.credit = want; out.roundup = Math.max(0, left - want); }
    out.parts.ahead = left - out.roundup;
  } else if (left > round) { out.credit = left; out.parts.ahead = left; } else { out.roundup = left; }
  out.parts.extra = out.roundup;
  for (const k of Object.keys(out.parts)) out.parts[k] = Math.round(out.parts[k] * 100) / 100;
  out.credit = Math.round(out.credit * 100) / 100; out.roundup = Math.round(out.roundup * 100) / 100;
  return out;
}

/** Paying contributions in advance: an item like "ADV3" means three future contributions, held as credit.
 *  At most MAX_ADVANCE contributions can be held at once (credit plus advances waiting to be checked). */
const MAX_ADVANCE = 6;
const advanceCount = (items) => {
  const m = (items || []).map((x) => /^ADV([1-6])$/.exec(String(x))).filter(Boolean);
  return m.length === 1 ? Number(m[0][1]) : 0;
};
function advanceRoom(society, member, pending) {
  const levy = Number(society.levy || 0);
  if (!(levy > 0) || member.status !== 'active' || isPaused(society, member, Date.now())) return 0;
  const held = Math.floor(Number(member.credit || 0) / levy);
  const waiting = (pending || []).reduce((t, p) => t + advanceCount(p.items), 0);
  return Math.max(0, MAX_ADVANCE - held - waiting);
}

/** Rand of credit a member can still take on: at most MAX_ADVANCE contributions held, counting credit already held and
 *  credit that payments waiting to be checked would add (their stored plan, or ADVn for older payments). */
function creditRoom(society, member, pending) {
  const levy = Number(society.levy || 0);
  if (!(levy > 0)) return 0;
  const waiting = (pending || []).reduce((t, p) => t + (p.plan ? Number(p.plan.credit || 0) : advanceCount(p.items) * levy), 0);
  return Math.max(0, MAX_ADVANCE * levy - Number(member.credit || 0) - waiting);
}

/**
 * 2.22.4: what credit must pay to finish a contribution: its amount less what the member already part-paid towards it
 * (member.part). Before 2.22.4 credit paid a contribution only when it covered the full amount, so a member with R15 paid
 * towards a R75 contribution and R65 credit stayed owing (and on hold) although R60 was enough.
 */
function creditNeed(member, call, levy = 0) {
  const full = Number(call.amount || levy || 0);
  const part = Math.max(0, Number(((member || {}).part || {})[call.id] || 0));
  return r2(Math.max(0, full - part));
}

/**
 * 2.30.0: every change to a member's credit is kept whole. member.creditLog keeps the last 20 lines for the pages; each line is
 * also kept for good in its own document (societies/{sid}/credits/{id}, credits.js), saved in the same transaction as the member
 * (adminauth withMember). creditNote adds the line to both: to the member's 20, and to the list of lines to save
 * (creditMoves, not stored on the member). Every place credit changes uses it. Returns the line.
 */
const CREDIT_MOVES = Symbol('creditMoves'), CREDIT_BEFORE = Symbol('creditBefore');
function creditNote(member, line) {
  const e = Object.fromEntries(Object.entries(line).filter(([, v]) => v !== undefined));
  if (!member[CREDIT_MOVES]) {
    Object.defineProperty(member, CREDIT_MOVES, { value: [], enumerable: false, configurable: true });
    // The lines the member had when it was read, before any can drop off the 20 (credits.saveCreditMoves copies them once).
    Object.defineProperty(member, CREDIT_BEFORE, { value: (member.creditLog || []).slice(), enumerable: false, configurable: true });
  }
  member.creditLog = (member.creditLog || []).concat([e]).slice(-20);
  member[CREDIT_MOVES].push({ ...e, balance: r2(member.credit) });
  return e;
}
/** The credit lines added to this member since it was read (creditNote), each with the credit it left. */
const creditMoves = (member) => (member && member[CREDIT_MOVES]) || [];
/** The credit lines the member had when it was read (all of them, also those the new lines pushed off the 20). */
const creditBefore = (member) => (member && member[CREDIT_BEFORE]) || (member && member.creditLog) || [];

/**
 * Pay one contribution from the member's credit when the credit covers what is still to pay (creditNeed). Changes member:
 * credit goes down by that amount (logged as "Used for L-…", which the money pages read), the contribution is marked 'credit',
 * a part payment towards it is cleared and kept in partBeforeCredit (so an undo gives back only what credit paid, and the part
 * counts again), and a hold for it ends (endHold, kept in member.holds; end: how, when and by what, 2.23.0). Returns the rand used, or 0 when it was not paid (already paid or credit too low).
 * Who owes it (active, joining fee paid, joined in time) is checked by the caller.
 */
function payFromCredit(member, call, levy = 0, at = new Date(), end = null) {
  if ((member.calls || {})[call.id] || !(Number(call.amount || levy || 0) > 0)) return 0;
  const need = creditNeed(member, call, levy);
  if (!(need > 0) || !(Number(member.credit || 0) >= need - 0.005)) return 0;
  const had = Math.max(0, Number((member.part || {})[call.id] || 0));
  member.credit = r2(Number(member.credit) - need);
  creditNote(member, { amount: -need, reason: `Used for ${call.id}`, by: 'The app', at });
  member.calls = { ...(member.calls || {}), [call.id]: 'credit' };
  if (had > 0) {
    const { [call.id]: _gone, ...rest } = member.part;
    if (Object.keys(rest).length) member.part = rest; else delete member.part;
    member.partBeforeCredit = { ...(member.partBeforeCredit || {}), [call.id]: r2(had) };
  }
  // 2.23.0: the hold ends and is kept (endHold): when the credit was applied, or, when this credit came with a payment that is
  // being confirmed (end: { why: 'payment', at: its receivedAt, ref }), when that payment reached the app.
  if (member.onHold && holdIds(member.onHold).includes(String(call.id)) && holdPaid(member)) {
    const e = end || {};
    endHold(member, e.why || 'credit', e.at || at, e.ref || '');
  }
  return need;
}

/**
 * 2.22.4, a repair: the member's part payments towards contributions she has not paid, counted again from her confirmed payments
 * (each payment keeps what was still to pay on each item it was for, applied.short). For each such contribution, the latest
 * confirmed payment that left it short says how much had been paid towards it: its amount less what was still to pay.
 *   payments: all her payments   calls: all contributions
 * Returns { part: the map as it becomes, changes: [{ id, was, now, from }], unsure: [{ id, why }] }. Never changes the joining fee,
 * a contribution marked paid or paid from credit, or one that is unsure: a part payment towards it that is no longer confirmed
 * (undone by hand), or a part on her record that no confirmed payment shows. Those are left as they are, for an admin to check.
 */
function partsFromPayments(member, payments = [], calls = [], levy = 0) {
  const part = { ...((member || {}).part || {}) }, changes = [], unsure = [];
  const done = (member || {}).calls || {};
  const short = (q, id) => q && q.applied && q.applied.short && q.applied.short[id] != null;
  for (const c of calls || []) {
    const id = c.id, full = Number(c.amount || levy || 0);
    if (!/^L-\d+$/.test(String(id)) || c.stopped || done[id] || !(full > 0)) continue; // stopped: its money is paid ahead (2.76.0)
    const was = Math.max(0, Number(part[id] || 0));
    const gone = (payments || []).find((q) => q && q.status !== 'confirmed' && short(q, id) && Number(q.applied.short[id]) < full - 0.005);
    if (gone) { unsure.push({ id, why: `${gone.no} put money towards ${id} and is ${gone.status} now` }); continue; }
    const ev = (payments || []).filter((q) => q && q.status === 'confirmed' && short(q, id)).sort((a, b) => toMs(b.decidedAt) - toMs(a.decidedAt))[0];
    if (!ev) { if (was > 0) unsure.push({ id, why: `${rand(was)} kept towards ${id}, but no confirmed payment shows it` }); continue; }
    const now = r2(Math.max(0, full - Number(ev.applied.short[id])));
    if (Math.abs(now - was) < 0.005) continue;
    if (now > 0) part[id] = now; else delete part[id];
    changes.push({ id, was, now, from: ev.no });
  }
  return { part, changes, unsure };
}

/** Money already paid is never refused for the credit limit: whatever is over it is kept as credit all the same. This is the
 *  note for the admin who checks the payment (empty when the credit fits). */
function overLimitNote(credit, room, levy) {
  const over = Math.round(Number(credit || 0) - Number(room || 0));
  if (!(over > ROUND)) return '';
  return `${rand(over)} more than the usual limit of ${MAX_ADVANCE} contributions ahead (${rand(MAX_ADVANCE * Number(levy || 0))}): kept as credit anyway`;
}

/** What a payment is for when nobody chose: everything owed (oldest first), or, with nothing owed, n contributions ahead
 *  (n = amount ÷ levy, rounded, 1 to MAX_ADVANCE). Empty when there is nothing to pay and no levy is set. */
function defaultItems(owed, amount, levy) {
  if ((owed || []).length) return owed.map((o) => o.no);
  const l = Number(levy || 0);
  if (!(l > 0)) return [];
  return ['ADV' + Math.min(MAX_ADVANCE, Math.max(1, Math.round(Number(amount || 0) / l)))];
}

/** allocate() for a payment being recorded now, from the member's owed list (each item's full amount and part already paid). */
function planFor(amount, items, owed, society, { keepRound = true } = {}) {
  const callAmounts = {}, part = {};
  // 2.30.0: credit that counts towards a contribution (owedItems) is planned as already paid towards it, as a part payment is.
  (owed || []).forEach((o) => { if (o.no !== 'REG') callAmounts[o.no] = o.full; if (o.part || o.credit) part[o.no] = Math.round((Number(o.part || 0) + Number(o.credit || 0)) * 100) / 100; });
  const regRow = (owed || []).find((o) => o.no === 'REG');
  const plan = allocate({ amount, items, regFee: regRow ? regRow.full : Number(society.regFee || 0), levy: Number(society.levy || 0), callAmounts, part, keepRound });
  // Contributions that were closed with this member kept owing: named on the payment card so admins see the old debt was paid.
  const closed = (owed || []).filter((o) => o.closed && (items || []).includes(o.no)).map((o) => o.no);
  if (closed.length) plan.closed = closed;
  return plan;
}

/**
 * 2.55.10, help to finish (boost.js): how much of the help a member added to a payment counts (0: none). It counts only when the
 * payment covers everything they owe now (owed: what is still to pay, less part payments, money paid ahead and payments waiting for
 * a check: owedItems on the server, stillOwed on the member's page) plus the help. Otherwise all of the payment is their own money:
 * what they owe first, then paid ahead. The member page has the same function (money.js), so Pay says what the server will do.
 */
function helpCounts(amount, help, owed) {
  const h = Number(help || 0), due = (owed || []).reduce((t, o) => t + Number(o.amount || 0), 0);
  return h > 0 && Number(amount || 0) - h >= due - 0.004 ? h : 0;
}

/** Pay-by date for a member who becomes active now (the old app gave 7 days), or null when the fee is not running. */
function regDueFrom(society, now = Date.now()) {
  if (!feeInUse(society)) return null;
  return new Date(now + Math.max(1, Number(society.regDays || 7)) * DAY);
}

/** Is the once-off registration fee in use for this society? (Set, and not switched off.) */
const feeInUse = (society) => Number(society.regFee || 0) > 0 && society.regFeeLive !== false;
/** Has this member's registration fee been confirmed? */
const regPaid = (member) => (member.regFee || {}).status === 'paid';
/** The two-admin rule: true when the person acting is the same admin who did the earlier step (compare emails). */
const sameAdmin = (actorEmail, earlierEmail) => actorEmail === earlierEmail;

/**
 * 2.127.0: how long the same press by the same admin is answered with "Already saved". On a weak signal the save goes through and its answer is
 * lost, so the admin presses again. After this it is a question about an old decision, and is refused as before.
 */
const AGAIN_MS = 10 * 60e3;
const justNow = (at, now = Date.now()) => { const t = toMs(at); return t > 0 && Math.abs(now - t) <= AGAIN_MS; };

/**
 * Re-open an undone payment (2.15.0): what the payment record becomes, so a different admin checks it again from the start.
 *   p: the payment as it is now, undone   admin: { name, email }   why: the reason   at: now
 *   atOnce: undone and re-opened in one go ("Undo and check it again"), by the same admin with the same reason
 * Returns { update } (the fields to save) or { error }. A payment undone as a double of another (undonePair) is never re-opened:
 * that money is already counted on the other payment, so a new payment is recorded instead.
 * Nothing about money changes here: the undo already took the money out of the ledger and the member's record (credit back,
 * contributions owed again). It counts again only when it is confirmed again, with a ledger entry of its next round (ledger.js
 * payRound: pay-P-…-r2), so its first entries stay as they are. The undo stays on the record (undoneBy, undoneAt, undoneReason)
 * and the round it ends is kept in earlier, with its amount, for the ledger check. The admin who re-opened it cannot confirm it
 * (confirmBlock: reopened); one who changed its amount cannot either (amountFixedBy, kept).
 */
function reopenUndone(p, admin, why, at = new Date(), { atOnce = false } = {}) {
  if (!p || p.status !== 'undone') return { error: 'Only an undone payment can be re-opened this way.' };
  if (p.undonePair) return { error: `This was undone as a double of ${p.undonePair}; record a new payment instead.` };
  const round = Math.floor(Number(p.round)) > 1 ? Math.floor(Number(p.round)) : 1; // as ledger.payRound
  const fixes = (Array.isArray(p.fixes) ? p.fixes : []).concat([{ what: 're-opened', was: 'undone', now: 'to-check', reason: why, by: admin.name, byEmail: admin.email, at }]).slice(-20);
  const ended = { round, amount: Number(p.amount || 0), items: p.items || [], applied: p.applied || null, confirmedBy: p.decidedBy || '', confirmedAt: p.decidedAt || null,
    undoneBy: p.undoneBy || '', undoneAt: p.undoneAt || null, undoneReason: p.undoneReason || '', undoOwes: p.undoOwes || [], ...(p.reversed ? { reversed: p.reversed } : {}) }; // 2.104.0: a full reverse, with its steps
  const say = atOnce ? `Undone and sent back to check by ${admin.name}: ${why}. Its money counts again only when a different admin confirms it. ${admin.name} cannot confirm it.`
    : `Re-opened by ${admin.name} after ${p.undoneBy || 'an admin'} undid it${p.undoneReason ? ` (${p.undoneReason})` : ''}: ${why}. Its money counts again only when a different admin confirms it. ${admin.name} cannot confirm it.`;
  return { update: {
    status: 'to-check', decidedBy: null, decidedByEmail: null, decidedAt: null, applied: null, round: round + 1, ...(p.reversed ? { reversed: null } : {}), ...(p.sameMoney ? { sameMoney: null } : {}), // 2.128.0: saywhy.js
    earlier: (Array.isArray(p.earlier) ? p.earlier : []).concat([ended]),
    reopened: { by: admin.name, byEmail: admin.email, at, reason: why, was: 'undone', wasDecidedBy: p.decidedBy || '', wasDecidedAt: p.decidedAt || null },
    fixes, checks: [p.checks || '', say].filter(Boolean).join('; '),
  } };
}

// confirmBlock (the two-admin rule for confirming a payment) is in claim.js since 2.27.2, shared with the admin site. Nobody
// confirms a payment they recorded or re-opened (a rejected one, or an undone one, 2.15.0: both set reopened). What Claude (the
// robot) did counts as done by the admin it works for (recordedVia / proofAddedVia): that admin cannot confirm a payment Claude
// recorded for them, or one whose proof Claude added for them.

/**
 * Why this proof may not be added to this payment through adminPaymentProof, or ''. A person (full admin) adds or replaces the
 * proof only while the payment waits for a check; a super admin fixes a confirmed payment's proof with a reason (adminFixProof).
 * Claude (the robot) may also add the first proof to a confirmed payment (the owner's decision, for payments recorded from the
 * bank statement that another admin confirmed before the statement picture was attached). The robot never replaces or removes a
 * proof, and never touches a rejected or undone payment.
 */
function proofAddBlock(p, robot) {
  if (!p) return 'Payment not found.';
  if (!robot) return p.status === 'to-check' ? '' : 'Proof can only be added while the payment is waiting for a check.';
  if (!['to-check', 'confirmed'].includes(p.status)) return 'Claude (the robot) can only add a proof to a payment that is waiting for a check or confirmed, not to one that was rejected or undone.';
  if (p.file) return 'Claude (the robot) can only add a proof to a payment that has none. A person can replace it.';
  return '';
}

/** Paused: an active member whose registration fee is unpaid after the pay-by date. Worked out on the spot, so
 *  there is nothing to switch on or off: when an admin confirms the fee, the member is active again. */
function isPaused(society, member, now = Date.now()) {
  if (!feeInUse(society)) return false;
  const f = member.regFee || {};
  return member.status === 'active' && f.status !== 'paid' && !!f.due && toMs(f.due) < now;
}

/** Support is only open to fully paid-up members. Returns the reason, or '' when allowed. */
function feeBlock(society, member) {
  const regFee = Number(society.regFee || 0);
  // As in the old app, the fee only blocks support once an admin has started it.
  if (society.regFeeLive === false) return '';
  if (regFee > 0 && (member.regFee || {}).status !== 'paid') {
    if (isPaused(society, member)) return `Your membership is paused because the ${rand(regFee)} registration fee was not paid by the pay-by date. Please pay it. An admin will reactivate you once it is checked.`;
    return `Support is only open to members who have paid the once-off ${rand(regFee)} registration fee. Please pay it first, or speak to an admin.`;
  }
  return '';
}

/** The main member, shaped like a family-list person, for reporting the main member's own death. */
function mainAsPerson(member) {
  return { id: 'main', name: `${member.name} ${member.surname}`.trim(), role: 'Main member', relationship: '', requestNo: member.mainRequestNo || '', addedAt: member.mainSince || member.joinedAt || null, ...(member.mainSince ? { tookOver: true } : {}),
    // A name changed shortly before (or after) the death gets a ✗, as on the family list (checks.renamedShortlyBefore).
    ...(member.mainFixedAt ? { fixedAt: member.mainFixedAt, previousName: member.previousName || '', originalName: member.mainOriginalName || '' } : {}) };
}

/** A yyyy-mm-dd date that is not in the future and not before the given year. */
function validPastDate(s, minYear) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const t = Date.parse(s + 'T12:00:00+02:00');
  if (isNaN(t)) return false;
  return t <= Date.now() + 14 * 36e5 && new Date(t).getFullYear() >= minYear;
}

/**
 * The South African date a person was put on the family list (yyyy-mm-dd), or '' when the entry has no date. addedAt is stored
 * as a timestamp ({ $date } in the database, a Timestamp when read, a Date, an ISO text or milliseconds), so whenMs reads them all.
 * 2.20.3: support for a person starts on this calendar day. A death on any earlier day is a stop (requestReview), however close
 * in hours: someone added today at 00:30 who died yesterday is never approved. 2.21.1 (the owner, 13 December): a death on the
 * same day is a stop too; support starts the day after. A merged entry keeps the earlier of its two dates (twice.js applyMerge).
 */
function listedOn(addedAt) {
  const t = whenMs(addedAt);
  return t ? saDay(t) : '';
}

/**
 * The waiting period (2.21.0, waiting.js): a death before the day a person added on or after the society's start date is
 * supported from is a stop, like a death before the person was listed. The ✓ says why there was no wait, or that it had passed.
 * Nothing is added while the start date is not set (society.waitFrom).
 */
function waitReview(person, dod, society, ok, no, warn = []) {
  const start = waiting.waitOn(society);
  if (!start) return;
  person = waiting.entryOn(person, dod); // a return after the death does not count for it
  const w = waiting.waitFor(person, society), stop = waiting.waitStop(person, dod, society), long = waiting.waitLong(w.three);
  const main = person.id === 'main', added = main && !person.kin ? (person.rejoined ? 'came back on' : 'joined on') : 'added on'; // kin: took over, their own date on the list
  // 2.21.1: the wait counts from the day the member asked, once a super admin verified it (waiting.countedDay).
  const asked = w.asked ? `asked on ${w.counted} (verified by super admin), ` : '';
  // The same person on another member's list (the owner, 13 December): this listing waits from its own date; the other is unchanged.
  const also = w.also && w.counted >= start ? ` Also on another member's list (since ${person.alsoOn.since}): this listing waits ${long} from its own date.` : '';
  // The member left and came back (the owner, 23 December): the whole family waits again.
  if (w.back) {
    if (stop) no(`Waiting period: the member came back on ${w.back}, so the whole family waits again: supported from ${stop} (${long}). The date of death is before that`);
    else ok.push(`Waiting period passed: the member came back on ${w.back}, supported from ${w.from}`);
  } else if (stop) no(`Waiting period: ${main ? 'the main member ' : ''}${asked}${added} ${w.listed}, supported from ${stop} (${long}). The date of death is before that${also ? '.' + also.replace(/\.$/, '') : ''}`);
  else if (also && w.waits) ok.push(`Waiting period passed: supported from ${w.from}.${also}`);
  else if (w.newborn && w.counted >= start) ok.push(`No waiting period: a parent added their baby within ${waiting.NEWBORN_DAYS} days of birth (born ${person.born})`);
  else if (w.waits) ok.push(`Waiting period passed: supported from ${w.from}`);
  else if (main && w.listed && w.listed < start) ok.push(`Main member joined before the waiting period started (${start}): no waiting period`);
  else if (w.asked && w.counted < start && w.listed >= start) ok.push(`Asked for on ${w.counted}, before the waiting period started (${start}), verified by super admin: no waiting period`);
  else if (w.listed && w.listed < start) ok.push(`Listed before the waiting period started (${start}): no waiting period`);
  else if (w.from < w.counted) ok.push(`Moved from another family list: supported from ${w.from}`);
  if (main || !w.listed) return;
  // What the admins are shown the wait counts from, and an asked date not (yet) verified, which does not count.
  if (!w.back) ok.push(w.asked ? `Counted from: asked on ${w.counted} (verified by super admin)` : `Counted from: approved on ${w.listed}`);
  if (!person.askedVerified && waiting.isDay(person.askedOn) && person.askedOn < w.listed) ok.push(`The member asked on ${person.askedOn} (${person.askedHow || 'how not recorded'}); not verified by a super admin, so not counted`);
  // Verified only after the death: a ✗, so a second full admin looks at it before approving.
  const at = whenMs(person.askedVerified && person.askedVerified.at);
  if (w.asked && at && saDay(at) > String(dod)) warn.push(`The day asked was verified after the death (on ${saDay(at)}, by ${person.askedVerified.by || 'a super admin'})`);
}

/**
 * A person removed by mistake and put back (adminfamily.js askPutBack): a death while they were off the list is a stop, as it was
 * when they had to be added again. The day they were taken off, a death soon after they were put back, and a relationship or date
 * of birth corrected on the day of the death or later are warnings, so two full admins look.
 */
function offListReview(person, dod, no, warn) {
  for (const x of person.offList || []) {
    const off = listedOn(x.removedAt), back = listedOn(x.backAt);
    if (back && dod <= back && (!off || dod > off)) no(`Date of death is while this person was off the family list (taken off on ${off || 'a day not kept'}, put back on ${back})`);
    else if (off && dod === off) warn.push(`Date of death is the day this person was taken off the family list (${off}); they were put back on ${back}`);
    else if (back && dod > back && Date.parse(dod) - Date.parse(back) < 91 * DAY) warn.push(`Put back on the family list on ${back} (taken off on ${off || 'a day not kept'}), less than 3 months before the death`);
  }
  const fixed = listedOn(person.correctedAt);
  if (fixed && fixed >= dod) warn.push(`The relationship or birth date was corrected ${fixed === dod ? 'on the day of the death' : `after the death (on ${fixed})`}`);
}

/** Things admins should look at before approving a support request. */
function requestChecks(a) { return requestReview(a).warn; }

/**
 * Everything the organiser should know about a death report, as warnings (✗) and passed checks (✓).
 * society.coverFrom ('YYYY-MM-DD'): the day the group went live; feePaidAt: when the joining fee was confirmed.
 * stop (2.7.0): the warnings no admin can approve past (also in warn): support on hold on the date of death, a death before the
 * person was on the list or before the group went live, and the joining fee not paid. Every other warning needs two admins.
 * 2.21.0: also a death in the waiting period (waitReview), once the society's start date is set.
 * 2.23.0: support on hold means any hold in the member's history too, up to HOLD_GAP_HOURS after it ended (holdStops); those stops
 * are also returned on their own as hold.
 * A death while the member had left is a stop too, also after they came back, and so is a main member's death on or before the day
 * they joined (the owner, 23 December 2026). On a request approved before (society.approvedBefore) these two are warnings.
 */
function requestReview({ member, person, dod, claimant = '', claimantCell, society = {}, feePaidAt = 0, now = Date.now() }) {
  const warn = [], ok = [], stop = [];
  const no = (t) => { warn.push(t); stop.push(t); };
  const day = saDay; // dates in the messages are South African dates, as the admins know them
  const dodT = Date.parse(dod + 'T12:00:00+02:00');
  const listed = listedOn(person.addedAt);
  if (member.status && member.status !== 'active') warn.push(member.status === 'waiting' ? 'Member is on the waiting list, not the main list' : `Member status is "${member.status}"`);
  const noNew = society.approvedBefore ? (t) => warn.push(t) : no;
  const away = waiting.awayOn(member, dod), back = toMs(member.rejoinedAt);
  for (const x of member.leftByMistake || []) ok.push(`Was marked as left on ${day(toMs(x.leftAt))} by mistake; undone on ${day(toMs(x.undoneAt))} by ${x.by}, so it counts as if they never left`);
  if (away && away.sure) noNew(`Date of death is while the member had left (left on ${away.left}${away.back ? `, came back on ${away.back}` : ''}), so it is never supported`);
  else if (away && away.left) warn.push(`Date of death is the day the member left (${away.left}): check that they had not left yet`);
  else if (away) warn.push(away.back ? `Member came back on ${away.back}, and the day they left was not kept: check that the death was not while they were away` : 'Member left, and the day they left was not kept: check that the death was before it');
  else if (back && String(dod) <= day(back)) warn.push(`Member left and came back after the death (on ${day(back)})`);
  else if (back && dodT < back + 91 * DAY) warn.push(`Member came back after leaving on ${day(back)}, less than 3 months before the death`);
  else if (back) ok.push(`Member came back after leaving on ${day(back)}`);
  if (person.role === 'Main member') {
    ok.push(member.mainSince ? 'The main member themself (was next of kin, took over)' : 'The main member themself');
    // Took over from a main member who died: their own day on the list counts, as before.
    const since = member.mainSince ? listedOn(member.mainSince) : '';
    if (since && String(dod) <= since) no(`Date of death is on or before the day this person was listed (${since})`);
    // 2.21.0 (the owner, 13 December): a main member who joined, or came back, on or after the start date waits 30 days too.
    const joined = listedOn(member.joinedAt);
    if (joined && String(dod) <= joined) {
      // Moved from the old app with no joining date: the day of the move was kept (migrate.js), so the admins check.
      if (joined === listedOn(member.migratedAt)) warn.push(`Date of death is on or before ${joined}, the day the main member was moved from the old app: check when they joined`);
      else noNew(`Date of death is on or before the day the main member joined (${joined})`);
    } else waitReview(waiting.mainEntry(member, dod), dod, society, ok, no);
  }
  // 2.20.3: calendar dates in South African time, not hours (until 2.20.2 a death the day before the person was listed got
  // through with a day of slack and only a warning two admins could approve past). Both are yyyy-mm-dd, so text order is date order.
  // 2.21.1: on the same day too (the owner, 13 December): a person added on the day they died is never approved.
  else if (listed && String(dod) <= listed) no(`Date of death is on or before the day this person was listed (${listed})`);
  else if (listed) {
    ok.push(`On the family list since ${listed}`);
    waitReview(person, dod, society, ok, no, warn);
    offListReview(person, dod, no, warn);
  }
  const from = String(society.coverFrom || '');
  if (from) { if (dod < from) no(`Date of death is before the group went live (${from})`); else ok.push(`Died after the group went live (${from})`); }
  if (Number(society.regFee || 0) > 0) {
    if ((member.regFee || {}).status !== 'paid') no('Joining fee not paid');
    else if (feePaidAt && feePaidAt > dodT + DAY) warn.push(`Joining fee was confirmed after the date of death (${day(feePaidAt)})`);
    else if (feePaidAt) ok.push(`Member fully active since ${day(feePaidAt)} (joining fee confirmed)`);
  }
  const daysLate = Math.floor((now - dodT) / DAY);
  if (daysLate > 90) warn.push(`Reported ${daysLate} days after the death (more than 90)`); else if (daysLate >= 0) ok.push(`Reported ${daysLate} day${daysLate === 1 ? '' : 's'} after the death`);
  if (person.role !== 'Main member' && claimantCell !== normCell(member.cell)) warn.push('Claimant cellphone differs from login cellphone');
  // The main member died, so somebody else reports it: their own name or number here means an admin would phone the person who died.
  if (person.role === 'Main member') {
    if (personKey(claimant) && personKey(claimant) === personKey(person.name)) warn.push("The name of the person reporting is the late main member's own name: ask who reported it");
    if (claimantCell && claimantCell === normCell(member.cell)) warn.push("The number to phone is the late main member's own number: ask the family for another number");
  }
  // 2.23.0 (the owner, 16 Dec): a hold that has ended counts too, up to 72 hours after the money reached the app (holdStops;
  // 48 hours in 2.23.0, 72 since 2.24.0, both the owner's decision of 16 Dec).
  // hold: these stops on their own, so a report that has one is marked at once (fileDeathRequest: "Hold clash").
  const hold = holdStops(member, dod, now);
  hold.forEach(no);
  // 2.26.0: a death soon after a hold ended, but past the 72-hour stop, is a warning (never a stop), so two full admins approve it.
  const soon = deathSoonAfterHold(member, dod);
  if (soon && !hold.length) warn.push(soon);
  return { warn, ok, stop, hold };
}

// The name check itself (certNameCheck, similarName) is in names.js since 2.18.0: the admin and member sites keep a copy of it.
/** Does the name on the death certificate fit the name on the list? (certNameCheck, as true or false.) */
const certNameFits = (listName, cert) => certNameCheck(listName, cert).fits;
/**
 * The name check in words for the admins: "Names match", or "Name does not match. List: <list>. Certificate: <surname>, <first
 * names>. The surname matches; no first name matches." (or "The surname does not match."). A soft difference says the names are
 * close and to look at the certificate (2.17.1: only the certificate counts, not the family's word).
 */
function nameCheckText(k) {
  if (k.fits) return 'Names match';
  const where = `List: ${k.list || '(no name)'}. Certificate: ${k.certSurname || '(no surname)'}, ${k.certNames || '(no first names)'}.`;
  if (k.result === 'incomplete') return `Name cannot be checked. ${where} ${k.why === 'list' ? 'The family list gives no first name and surname for this person.' : 'Both the surname and the first names on the certificate are needed.'}`;
  if (k.result === 'soft') return `Names are close, but do not match exactly (${k.why}). ${where} Look at the certificate carefully: it may have been misread.`;
  return `Name does not match. ${where} ${k.surname ? 'The surname matches; no first name matches.' : 'The surname does not match.'}`;
}
/** What differs, for the member: 'surname', 'first' (none of the first names) or 'both'. */
const nameDiff = (k) => (k.surname ? 'first' : k.first ? 'surname' : 'both');
/** Why a request was not accepted, kept as rejectedFor: the name on the certificate does not match the family list. */
const NAME_MISMATCH = 'name-mismatch';
/**
 * 2.94.0 (the owner, 26 Dec 2026): the other reason kept as rejectedFor, for a request rejected because support was on hold on the day
 * of the death (or in the 72-hour gap after). Only then does the family see the hold's dates on their own request, and only after the
 * rejection. HOLD_REASON is the reason an admin chooses for it (web/admin/reasons.js rejectRequest, the first one; a unit test checks
 * they are the same words): a request with a hold stop can also be rejected as a double or a mistake, and then the family is not told
 * it was the hold. rejectedForHold: chosen, and the hold still stops this death at that moment (holdStops).
 */
const REJECTED_HOLD = 'hold';
const HOLD_REASON = 'On hold, or less than 72 hours after a hold';
const rejectedForHold = (member, dod, reason) => reason === HOLD_REASON && !!holdDates(member, dod);
/** Who held a request when the robot's read did not match (nameHold.by). */
const NAME_CHECK_BY = 'System (name check)';
/**
 * A name hold on a request (2.17.0): the names on the certificate do not match the family list, so it can never be approved as
 * it is. Only two full admins can turn it into a rejection; an admin who finds the certificate was misread can clear it with names
 * that match. k: certNameCheck; by: NAME_CHECK_BY or the admin's name.
 */
function nameHoldFor(k, by, byEmail = '') {
  return { list: k.list, certSurname: k.certSurname, certNames: k.certNames, result: k.result, why: nameCheckText(k), diff: nameDiff(k), by, byEmail, at: new Date() };
}
/**
 * What the family said when an admin phoned about a name hold (2.18.0, To do > Phone the family). Three answers replace "Done: I
 * phoned the family"; the rule does not change (only the certificate counts, and a phone call never settles who it is):
 *   'new-cert'   they will send a new certificate: the phone item ends; a full admin puts it on the request (Replace the certificate).
 *   'differ'     the certificate is right and the names differ: the phone item ends; a full admin can ask to reject it, and a
 *                different full admin confirms (nothing is rejected by the answer itself).
 *   'no-answer'  nobody answered: the try is kept with its time, and the item stays in To do to try again.
 *   'whatsapp'   (2.19.1) an admin sent the person who reported the death a WhatsApp message from the card: kept with who and when,
 *                and, like 'no-answer', the item stays in To do, because the family still has to answer. Also on a request not
 *                accepted for the names, where "Done: we spoke to the family" still ends the item.
 */
const CALL_ANSWERS = { 'new-cert': 'They will send a new certificate', differ: 'The certificate is right: the names differ', 'no-answer': 'No answer: try again later', whatsapp: 'Sent a WhatsApp message' };
/** The answers that keep "Phone the family" open: nobody has answered yet. */
const KEEPS_OPEN = ['no-answer', 'whatsapp'];
/** At most this many calls are kept on one request (phoneFamily.calls); the log keeps every one. */
const MAX_CALLS = 20;
/**
 * The request's phone fields after a call (2.18.0): every call (who, when, the answer) goes into phoneFamily.calls. An answer ends
 * the phone item (phoneOpen false, phoneFamily.done as "Done: I phoned the family" kept it), except "No answer" and a WhatsApp
 * message (KEEPS_OPEN), which keep it open.
 *   r: the request as stored   who: { name, email } of the admin   answer: a key of CALL_ANSWERS
 */
function phoneCallUpdate(r, who, answer, at = new Date()) {
  const pf = (r && r.phoneFamily) || {}, call = { by: who.name, byEmail: who.email, at, answer };
  const calls = [...(pf.calls || []), call].slice(-MAX_CALLS);
  if (KEEPS_OPEN.includes(answer)) return { phoneOpen: true, phoneFamily: { ...pf, calls } };
  return { phoneOpen: false, phoneFamily: { ...pf, calls, done: call } };
}
/**
 * "I don't agree: keep it on hold" (2.18.0): a different full admin does not confirm another admin's ask to reject. The ask is
 * taken off, the hold stays (it is still never approved), and who did not agree, when and why is kept on the hold
 * (nameHold.disagreements, the last 10; the log keeps every one) with the ask they did not agree with. Anyone may ask to reject
 * again later; a rejection still needs two different full admins.
 */
function disagreeHold(h, who, reason, at = new Date()) {
  const { rejectAsk, ...rest } = h || {};
  return { ...rest, disagreements: [...((h && h.disagreements) || []), { by: who.name, byEmail: who.email, at, reason, ask: rejectAsk || null }].slice(-10) };
}
/**
 * What the robot's read of a certificate (rr: { names, surname, confidence }) means for a support request r (2.17.0):
 *   { nameCheck, hold }. nameCheck goes on the request for the admins (result, text, what was compared). hold: a name hold to put
 *   on it now (nameHoldFor), or null. Any result but a match holds a request that is still open (pending or disputed), at any
 *   confidence, unless it is held already or an admin cleared an earlier hold (the certificate was misread). The robot never
 *   rejects or approves anything.
 */
function robotNameCheck(r, rr) {
  const k = certNameCheck(r && r.person, { surname: rr && rr.surname, names: rr && rr.names });
  const nameCheck = { result: k.result, text: nameCheckText(k), list: k.list, surname: k.certSurname, names: k.certNames, surnameMatches: k.surname, firstMatches: k.first,
    confidence: (rr && rr.confidence) || 'low', by: 'robot' };
  if (!k.fits) nameCheck.flag = k.result === 'soft' ? 'Names are close — check the certificate' : 'Name may not match — check the certificate';
  const open = !!r && ['pending', 'disputed'].includes(r.status) && !r.nameHold && !r.nameCleared;
  return { nameCheck, hold: !k.fits && open ? nameHoldFor(k, NAME_CHECK_BY) : null };
}

/** The start of the warning that the same certificate file is on another request (member.js, admincalls.js). */
const SAME_CERT = 'Same certificate file as ';
/** How a name hold ended, or why it began, when an admin put a new death certificate on the request (nameCleared.via, nameHold.via). */
const NEW_CERT = 'new certificate';
/** At most this many certificates are kept in one request's history (certFiles): more is a request to look at, not to replace again. */
const MAX_CERT_FILES = 10;
/**
 * A new death certificate on an open support request (2.17.2, adminReplaceCert): what changes on the request. The family sent a
 * wrong or unclear certificate and an admin received the right one (often on WhatsApp). Only the documents count: the names the
 * admin typed from the NEW certificate are checked against the family list with the same rule as everywhere (certNameCheck).
 *   r: the request as stored   k: certNameCheck(r.person, the new certificate's names)   who: { name, email } of the admin
 *   f: { path, certHash, reason, same, at }: the new file, its hash, why, and the "Same certificate file as …" warnings for it
 * The old file is never deleted: it goes into certFiles (the request's certificate history) with who, when and why, and with
 * everything that was about it: the robot's read and name check, a first approval, a hold with any "ask to reject", an earlier
 * "misread" clearance. Those are cleared on the request, so nothing about the old file is shown as if it were about the new one
 * (the robot reads the new file in its next queue).
 *   Names match: any hold ends, kept as nameCleared (via 'new certificate', as "Robot misread" does), and "Phone the family" closes.
 *   No match: the request is (still) on a name hold with the new names and the reason, and "Phone the family" opens.
 * Either way the admin who replaced it cannot give the final approval (admincalls.js), as after "Robot misread".
 */
function certReplaceUpdate(r, k, who, f) {
  const at = f.at || new Date();
  const old = { robotRead: r.robotRead || null, nameCheck: r.nameCheck || null, nameHold: r.nameHold || null, nameCleared: r.nameCleared || null, firstApproval: r.firstApproval || null };
  const entry = { file: r.file || null, ...(r.driveUrl ? { driveUrl: r.driveUrl } : {}), certHash: r.certHash || '', by: who.name, byEmail: who.email, at, reason: f.reason,
    newFile: f.path, certSurname: k.certSurname, certNames: k.certNames, result: k.result, old };
  // The "same file" warnings were about the old file: the new file's own take their place.
  const checks = String(r.checks || '').split('; ').filter((c) => c && !c.startsWith(SAME_CERT)).concat(f.same || []).join('; ');
  const up = { file: f.path, certHash: f.certHash, checks, certFiles: [...(r.certFiles || []), entry], robotRead: null, nameCheck: null, firstApproval: null };
  if (k.fits) {
    Object.assign(up, { nameHold: null, nameCleared: { by: who.name, byEmail: who.email, at, certSurname: k.certSurname, certNames: k.certNames, was: r.nameHold || null, via: NEW_CERT, reason: f.reason } });
    if (r.phoneOpen) Object.assign(up, { phoneOpen: false, phoneFamily: { ...(r.phoneFamily || {}), ended: { by: who.name, byEmail: who.email, at, why: 'A new certificate: the names match' } } });
  } else {
    Object.assign(up, { nameHold: { ...nameHoldFor(k, who.name, who.email), at, via: NEW_CERT, reason: f.reason }, nameCleared: null, phoneOpen: true, phoneFamily: { kind: 'hold', at } });
  }
  return up;
}
/** Did this admin put a new certificate on the request (certFiles)? Then a different full admin gives the final approval. */
const replacedCert = (r, email) => ((r && r.certFiles) || []).some((c) => c && sameAdmin(c.byEmail, email));
/** Did this admin report the death for the member? They never approve it. A request from before keyedByEmail kept only the name. */
const reportedByAdmin = (r, admin) => !!(r && admin) && (r.keyedByEmail ? sameAdmin(r.keyedByEmail, admin.email) : !!r.keyedBy && r.keyedBy === `Admin: ${admin.name}`);

/** A removal reason that means the person died: those must be reported, never removed. */
function deathReason(reason) {
  return /deceas|\bdied\b|\bdead\b|death|passed|\blate\b|\brip\b|r\.i\.p|ushonil|wadlula|udlulil|ufile|wafa/i.test(String(reason || ''));
}

/**
 * What a signed-in member may see of one of their own support requests (2.11.0, Report a death > Your requests): the number,
 * where it is, the date of each step, what the family received, and the first name of the person who passed away. Nothing
 * else: never the ID number, the certificate, the cellphone numbers, the admins' notes and checks, or the payout's bank details.
 * 2.20.0: while the family is paid in parts (the request is still approved), what was sent so far, the date of the last part and
 * the last 4 digits of the account it went to; never what is still to come (it is not certain). Whether the family's bank
 * confirmation letter is on the request and when it was added (never the file), and whether the member may still add or replace it.
 *   x: the request as stored   call: its contribution (for the date members must pay by), or null
 *   opensMs (2.50.0): approved and waiting in line: when its contribution is expected to open (callline.js)
 *   member (2.94.0): the member's record, for the dates of the hold a request was rejected for (worked out now, so they are gone when
 *   that hold was our mistake). Never a contribution's number or an amount, and never before the request is rejected.
 */
const MEMBER_REQUEST_STATUSES = ['pending', 'approved', 'paid', 'rejected', 'disputed'];
function memberRequestView(x, call, opensMs = 0, member = null) {
  const iso = (v) => { const ms = typeof v === 'number' ? v : toMs(v); return ms ? new Date(ms).toISOString() : ''; };
  const status = MEMBER_REQUEST_STATUSES.includes(x && x.status) ? x.status : 'pending';
  const checked = status === 'approved' || status === 'paid';
  const hold = status === 'rejected' && x.rejectedFor === REJECTED_HOLD ? holdDates(member, x.dateOfDeath) : null;
  return {
    no: /^C-\d+$/.test(String((x && x.no) || '')) ? x.no : '',
    status,
    person: String((x && x.person) || '').trim().split(/\s+/)[0].slice(0, 40),
    received: iso(x && x.receivedAt),
    checked: checked ? iso(x.approvedAt) : '',
    due: checked && call ? iso(call.due) : '',
    ...(status === 'approved' && !call && opensMs ? { opens: new Date(opensMs).toISOString() } : {}),
    paid: status === 'paid' ? iso(x.paidAt) : '',
    amount: status === 'paid' ? Math.max(0, Math.round(Number(x.paidAmount || 0))) : 0,
    // 2.120.0: the family took an earlier payment as its last one (finalearly.js): it reads that this was the final payment. Never why or who.
    ...(status === 'paid' && x.finalEarly ? { final: true } : {}),
    ...(status === 'approved' && familyPartsView(x) ? { sent: familyPartsView(x).sent, sentAt: familyPartsView(x).lastAt, last4: familyPartsView(x).last4 } : {}),
    // 2.20.1: collection ended and an amount is held back (never shown, never promised): the family is not told members are still
    // contributing any more.
    ...(status === 'approved' && x.heldBack ? { ended: true } : {}),
    letter: x && x.bankLetter && x.bankLetter.file ? iso(x.bankLetter.at) || 'yes' : '',
    canLetter: ['pending', 'approved', 'disputed'].includes(status),
    // 2.76.0: approved, and then its contribution was stopped (callstop.js): the family reads only that it is being checked again.
    ...(status === 'disputed' && x.stops && x.stops.length ? { again: true } : {}),
    // 2.17.0: the names on the certificate are being checked (a name hold), or did not match the family list. Then, and only
    // then, the member also sees the name on their list and the certificate's names as read, and what differs.
    // 2.18.0: on a hold the member also sees the name on their list and the certificate's names as read (first names, then the
    // surname), so a family can see a wrong file for themselves. Only their own request: memberRequests sends nothing else.
    ...(status === 'pending' && x.nameHold ? { why: 'name-hold', listName: String(x.person || '').slice(0, 80),
      certName: [x.nameHold.certNames, x.nameHold.certSurname].filter(Boolean).join(' ').slice(0, 120) } : {}),
    ...(status === 'rejected' && x.rejectedFor === NAME_MISMATCH ? { why: 'name', listName: String(x.person || '').slice(0, 80),
      certName: [x.certNamesRead, x.certSurnameRead].filter(Boolean).join(' ').slice(0, 120), diff: ['surname', 'first', 'both'].includes(x.nameDiff) ? x.nameDiff : 'both' } : {}),
    ...(hold ? { why: 'hold', died: x.dateOfDeath, hold: { since: iso(hold.since), until: iso(hold.until), again: iso(hold.again) } } : {}),
  };
}

/** 2.76.0: a request whose contribution was stopped (callstop.js). Never why, or who. */
const CHECK_AGAIN_TEXT = 'We are checking this request again. We are sorry for the wait. An admin will phone you.';

/**
 * "Check a request with its number" while the names are checked, and when they did not match ({no}: the request number). The
 * member app shows the same hold sentence in Your requests (web/member/app.js), so one translation serves both. 2.17.1: kinder,
 * and what to do; only the certificate counts (the owner, 9 December).
 */
const NAME_HOLD_TEXT = 'We are checking the names on request {no}. The names on the death certificate must match your family list: the surname and at least one first name. An admin will phone you soon. If a wrong or unclear file was sent, please tell the admin. You can then send the right certificate.';
const NAME_MISMATCH_TEXT = 'We are sorry for your loss. Request {no} could not be accepted because the name on the death certificate is not the same as the name on your family list. If a wrong file was sent, you can report the death again with the right certificate. Questions? WhatsApp an admin.';
/** Where a request is, for "Check a request with its number". x: the request, for a name hold or why it was not accepted. */
/** 2.20.0: part of the money was sent and members are still contributing (no amounts: anyone with the number can see this). */
const PART_SENT_TEXT = 'Approved. Part of the money has been sent. Members are still contributing.';
/** 2.20.1: collection ended and money was sent; an amount may still be held back, but that is never promised. */
const MONEY_SENT_TEXT = 'Approved. Money has been sent.';
/** 2.55.6: approved, but members pay one contribution at a time and another one comes first; and approved while members are paying. */
const WAITS_TURN_TEXT = 'Approved. Members pay one contribution at a time, so this one waits its turn. An admin will phone you when the money is sent.';
const MEMBERS_PAYING_TEXT = 'Approved. Members are paying now. An admin will phone you when the money is sent.';
/** call (2.55.6): the request's contribution, or null. */
function requestStatusText(s, x, call = null, now = Date.now()) {
  if (s === 'pending' && x && x.nameHold) return NAME_HOLD_TEXT;
  if (s === 'approved' && x && partsOf(x).length) return x.heldBack ? MONEY_SENT_TEXT : PART_SENT_TEXT;
  if (s === 'approved' && x && x.inLine && !x.callId) return WAITS_TURN_TEXT;
  if (s === 'approved' && call && call.open !== false && toMs(call.due) > now) return MEMBERS_PAYING_TEXT;
  if (s === 'rejected' && x && x.rejectedFor === NAME_MISMATCH) return NAME_MISMATCH_TEXT;
  if (s === 'disputed' && x && (x.stops || []).length) return CHECK_AGAIN_TEXT;
  return ({
    pending: 'Received. Our admins are checking it and will phone you.',
    approved: 'Approved. The payment is being arranged.',
    paid: 'Paid. Please check your bank account.',
    rejected: 'Not approved. An admin will contact you to explain.',
    disputed: 'On hold. An admin will contact you.',
  })[s] || 'Received.';
}

function toMs(v) {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  const t = Date.parse(v); return isNaN(t) ? 0 : t;
}
function normCell(s) { return codes.normCell(s); }

/** Fully active: active member, registration fee paid, family list registered. */
function fullyActive(m) {
  return m.status === 'active' && regPaid(m) && (m.family || []).length > 0;
}

/** A South African ID number with a valid check digit (Luhn). */
function saIdOk(id) {
  const d = String(id || '').replace(/\D/g, '');
  if (d.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    let n = Number(d[12 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

/**
 * How long members have to pay a death contribution: 5 days (the owner's decision of 9 Dec 2026, up from 2 days, 48 hours).
 * The one place it is set. A new contribution is due PAY_DAYS after it opens, the hold check uses it (callDue), and the
 * member pages say "within 5 days" (a unit test checks that they match this number).
 */
const PAY_DAYS = 5;
const PAY_MS = PAY_DAYS * DAY;

/**
 * When an open contribution must be paid by: PAY_DAYS after it opened, but never earlier than the due time saved on it. So a
 * contribution opened while members had 48 hours gets the 5 days too (2.16.0), and a later change can only give more time.
 * Returns ms, or 0 when it has no due time saved (as before: no due time, nobody goes on hold for it).
 */
function callDue(call) {
  const saved = toMs(call && call.due), opened = toMs(call && call.openedAt);
  return saved ? Math.max(saved, opened ? opened + PAY_MS : 0) : 0;
}

/**
 * When this member must pay this contribution (2.26.0): its due time (callDue), or later when two different full admins gave the
 * member extra time on it (member.extra[callId].until, adminextra.js; the owner's decision of 19 Dec 2026: at most 3 days, once).
 * Only ever later than callDue, never earlier. The hold check (holdsDue) uses it, so the member is not put on hold for that
 * contribution until the new time; after it the normal hold applies. Returns ms (0 when the contribution has no due time).
 */
function memberDue(member, call) {
  const base = callDue(call);
  const x = member && member.extra && call && member.extra[call.id];
  const until = whenMs(x && x.until);
  return base && until > base ? until : base;
}

/**
 * The due time that decides who owes a contribution: the one it had when it opened. A contribution given more time later
 * (2.16.0) keeps its first due time as firstDue, so members who joined after that do not start owing it.
 */
function joinBy(call) {
  return toMs(call && (call.firstDue || call.due));
}

/**
 * Only members who joined before a contribution was due owe it (decided 2 Dec): someone who joins after the due time does not.
 * With no due time or no join date, they owe it.
 */
function joinedInTime(member, call) {
  const due = joinBy(call), joined = toMs(member && member.joinedAt);
  return !due || !joined || joined < due;
}

/**
 * A member owes a call when they are active and (while the registration fee is in use) have paid the registration fee, also when
 * they joined after it opened (but before it was due): the same members the admins' counts and reminders use (decided 1 and 2 Dec).
 * Nobody goes on hold before callDue (PAY_DAYS after it opened). Returns { bp: callId } for members to put on hold.
 * waiting (2.30.0): payments waiting for a check. A member whose payment for the contribution reached the app before their own
 * due time (paidInTime) is never put on hold for it while it waits: they paid in time, the admins were only slower. If it is
 * rejected, or covers less than all of it, the next check puts them on hold from their due time (holdStart).
 */
function holdsDue(members, openCalls, now, society = {}, waiting = []) {
  const out = {};
  openCalls.forEach((c) => {
    const due = callDue(c);
    if (!due || now < due) return;
    members.forEach((m) => {
      if (m.status !== 'active' || (m.calls || {})[c.id] || out[m.bp]) return;
      if (now < memberDue(m, c)) return; // 2.26.0: extra time two full admins gave this member on this contribution (extratime.js)
      if (feeInUse(society) && !regPaid(m)) return; // registration not paid: does not owe contributions yet
      if (!joinedInTime(m, c)) return; // joined after it was due: does not owe it
      if (paidInTime(m, c, waiting, openCalls, society)) return; // 2.30.0: paid before the due time, waiting for an admin to check it
      out[m.bp] = c.id;
    });
  });
  return out;
}

/**
 * 2.30.0: did this member send a payment that pays all of this contribution before their own due time (memberDue, with any extra
 * time), now waiting for a check? 2.55.6: the payments that reached the app by then must leave nothing of it owed (stillOwed: what
 * their plans pay, and money paid ahead, for the oldest contribution first). The time is when the payment reached the app (receivedAt,
 * set by the server), never the date typed on it.
 */
function paidInTime(member, call, waiting = [], openCalls = [], society = {}) {
  const due = memberDue(member, call);
  // 2.83.0: never a top-up (topup.js): it counts from when it is confirmed, so it never keeps a member off hold while it waits.
  const mine = due ? (waiting || []).filter((p) => p && p.bp === member.bp && p.status === 'to-check' && !p.topUpOf && whenMs(p.receivedAt) && whenMs(p.receivedAt) < due) : [];
  if (!mine.length) return false;
  const calls = (openCalls || []).filter((c) => c.id !== call.id).concat([{ ...call, open: true }]);
  return !owedItems(society, member, calls, mine).some((o) => o.no === call.id);
}

/**
 * 2.30.0 (the owner's decision of 19 Dec 2026): a hold starts at the member's own due time (memberDue: the contribution's due time,
 * or the end of extra time two full admins gave), not when the check happened to run (that could be hours or days later, and a death
 * in between was not stopped). Never earlier than that. Returns the hold for member.onHold: { since, callId, fromDue: true }.
 * fromDue marks holds that start at the due time: a payment that reached the app before it makes such a hold void (endHold).
 * 2.55.2: only when they owed it then. A member who paid the joining fee (while it is in use) after that due time owed no contribution
 * until the fee was paid (holdsDue), so their hold starts now, when it is put on, and has no fromDue: never back-dated over days when
 * nothing was late (it could wrongly stop a death then). society: for whether the joining fee is in use.
 */
function holdStart(member, call, now = Date.now(), society = {}) {
  const due = memberDue(member, call);
  if (due && feeInUse(society) && whenMs((member.regFee || {}).paidAt) > due) return { since: new Date(now), callId: call.id };
  return { since: new Date(due && due <= now ? due : now), callId: call.id, fromDue: true };
}

/**
 * The contribution kept owing from a closed one (member.arrears) that puts this member on hold now, or '' (not when on hold already).
 *   extraUntil (2.27.2): closed while they were inside extra time (admindoubles adminCloseCall keeps no hold). Once that time is over
 *     and it is still not paid, the normal hold applies, as it would have for the open contribution (holdsDue). 2.55.6: also set, to
 *     their own due time, when a payment that reached the app in time was waiting for a check at closing (closeRun).
 *   undone (2.55.6): owed again after that payment, for a closed contribution, was undone (adminclosedundo.js); not while it waits.
 * 2.55.6: never while a payment that reached the app in time waits for a check (paidInTime); after an undo, never while any does.
 */
function arrearsLate(member, now, { waiting = [], openCalls = [], society = {} } = {}) {
  if (!member || member.status !== 'active' || member.onHold) return '';
  const mine = (waiting || []).filter((p) => p && p.bp === member.bp);
  return Object.keys(member.arrears || {}).sort().find((k) => {
    const a = member.arrears[k] || {}, t = whenMs(a.extraUntil);
    if ((member.calls || {})[k]) return false;
    if (t) return now >= t && !paidInTime(member, { ...a, id: k, due: a.extraUntil }, mine, openCalls, society);
    return !!a.undone && !mine.some((p) => p.no === a.undone) && owedItems(society, member, openCalls, mine).some((o) => o.no === k);
  }) || '';
}
/**
 * 2.124.0: the contribution the next hold check would put this member on hold for now, or '' (also when on hold already). The check's own
 * two rules in its order (adminmembers applyHolds): what they were kept owing, then the open contributions. waiting: their payments that wait
 * for a check: one sent after the due time does not keep them off hold. Money paid ahead that covers it is not counted here (applyHolds uses it first), so this errs on the careful side. For the member page (adminOwed); it changes nothing.
 */
function holdNext(member, openCalls, now, { society = {}, waiting = [] } = {}) {
  if (!member || member.onHold) return '';
  return arrearsLate(member, now, { waiting, openCalls, society }) || holdsDue([member], openCalls || [], now, society, waiting)[member.bp] || '';
}
/** Members to put on hold for one now: { bp: callId } (arrearsLate). */
function extraArrearsDue(members, now, ctx = {}) {
  return Object.fromEntries((members || []).map((m) => [m && m.bp, arrearsLate(m, now, ctx)]).filter(([, id]) => id));
}
/**
 * Put the member on hold for what they were kept owing, when it is late (arrearsLate): from their own due time (2.30.0, holdStart), or
 * from now when it is owed again after an undo (never back-dated: until then it was paid). why: what was decided just now, for the
 * log. Changes member (onHold). Returns the log line, or ''.
 */
function arrearsHold(member, now, ctx = {}, why = '') {
  const id = arrearsLate(member, now, ctx);
  if (!id) return '';
  const a = member.arrears[id], t = whenMs(a.extraUntil), more = why ? ` (${why})` : '';
  if (!t) { member.onHold = { since: new Date(now), callId: id }; return `${member.bp}: ${id} is owed again and not paid${more}`; }
  member.onHold = holdStart(member, { ...a, id, due: a.extraUntil }, now, ctx.society);
  return `${member.bp}: ${id} not paid ${t > whenMs(a.due) ? 'by the end of the extra time' : `in ${PAY_DAYS} days`}${more}`;
}

/**
 * Should this member's hold end because the contribution it is for is not due yet (2.16.0: members now have PAY_DAYS days, so a
 * hold put on after 48 hours comes off)? Only when the hold is for an open contribution in openCalls that is not paid and whose
 * due time (callDue) has not come, and nothing else would keep them on hold: no other open contribution past its due time that
 * they owe, and nothing kept owing from a closed contribution. A hold for any other reason stays.
 */
function holdEndsEarly(member, openCalls, now, society = {}) {
  const h = member && member.onHold, paid = (member && member.calls) || {};
  const c = h && (openCalls || []).find((x) => x.id === h.callId);
  if (!c || paid[c.id] || !callDue(c) || now >= callDue(c)) return false;
  if (Object.keys(member.arrears || {}).some((id) => !paid[id])) return false; // kept owing a closed contribution
  const { onHold, ...free } = member;
  return !holdsDue([free], openCalls, now, society)[member.bp];
}

/**
 * Who still owes a contribution when it is being closed: active members who have not paid it and, while the registration
 * fee is in use, have paid the fee (the same members holdsDue would put on hold).
 */
function owesAtClose(member, call, society = {}) {
  return member.status === 'active' && joinedInTime(member, call) && !(member.calls || {})[call.id] && !(feeInUse(society) && !regPaid(member));
}

/**
 * A member who left and is brought back (rejoins with the same BP number) pays every contribution they missed (decided
 * 4 Dec): the closed calls they did not pay that were closed while they were away, or closed with them removed for not paying.
 * Open calls need nothing here: owedItems lists them once the member is active again. Calls they joined after, calls already
 * kept owing, and (while the registration fee is in use) everything when the fee was never paid are left out.
 * Returns the calls, oldest first.
 */
function missedWhileAway(member, calls, society = {}) {
  if (feeInUse(society) && !regPaid(member)) return [];
  const left = toMs(member.leftAt), paid = member.calls || {}, kept = member.arrears || {};
  return (calls || []).filter((c) => !c.open && !c.stopped && !paid[c.id] && !kept[c.id] && joinedInTime(member, c) && // stopped (2.76.0, callstop.js): owed by nobody
    ((c.removedAtClose || []).includes(member.bp) || (left && toMs(c.closedAt) >= left)))
    .sort((a, b) => (toMs(a.openedAt) - toMs(b.openedAt)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * What a member who left still owed on the day they left, in rands (0 when nothing, or R5 or less): what was kept owing, and every
 * contribution opened by then that they had not paid, less part payments. The owner, 23 December 2026: someone who left owing money
 * comes back on the old BP number and pays it, so they are never added as a new member (adminmembers.js createMember).
 */
function owedWhenLeft(member, calls, society = {}) {
  const left = toMs(member.leftAt), paid = member.calls || {}, kept = member.arrears || {}, levy = Number(society.levy || 0), fee = !feeInUse(society) || regPaid(member);
  const then = (calls || []).filter((c) => fee && !c.stopped && !paid[c.id] && !kept[c.id] && joinedInTime(member, c) && ((c.removedAtClose || []).includes(member.bp) || (left && toMs(c.openedAt) <= left)));
  const rows = Object.entries(kept).filter(([id]) => !paid[id]).map(([id, a]) => ({ id, amount: (a || {}).amount })).concat(then);
  const owed = r2(rows.reduce((n, c) => n + Math.max(0, Number(c.amount || levy) - Number((member.part || {})[c.id] || 0)), 0));
  return owed > ROUND ? owed : 0;
}

/* ---------------- 2.23.0: every support hold is kept, and the 72-hour gap after it ---------------- */

/**
 * The owner's decision of 16 Dec 2026: a death while support was on hold, or on any day up to HOLD_GAP_HOURS after the hold ended,
 * is a hard stop (requestReview: no admin can approve past it). The one place the number is set. "A clear gap between the last hold
 * and the date of death, so there is nothing to investigate about timelines." The owner first set 48 hours (2.23.0), then 72 hours
 * the same day (2.24.0, 16 Dec 2026). Holds keep only their start and end (member.holds), so the window is always worked out from
 * this number and nothing stored needs changing when it changes.
 */
const HOLD_GAP_HOURS = 72;
const HOLD_GAP_MS = HOLD_GAP_HOURS * 36e5;

/**
 * How a hold ended (member.holds[].endedBy). 'payment' and 'credit' are real ends. The other two are the app correcting itself
 * (adminmembers.js applyHolds): the member joined after the contribution was due, or the contribution was not due yet once
 * members had 5 days (2.16.0). Those holds should never have been on, so they are kept marked void and never stop a death.
 */
const HOLD_ENDS = ['payment', 'credit', 'joined-late', 'not-due', 'paid-in-time', 'left-mistake', 'stopped']; // left-mistake: our own wrong "Mark as left" (leftundo.js); stopped: the contribution was stopped (callstop.js)
/** 2.30.0: 'paid-in-time': the payment that paid it reached the app before the hold began (its due time), so it was never late. */
const VOID_ENDS = ['joined-late', 'not-due', 'paid-in-time', 'left-mistake', 'stopped'];

/** The contributions a hold is for: its own, and any put back on it after an undo (holdBack: also). */
const holdIds = (h) => (h ? [h.callId, ...(Array.isArray(h.also) ? h.also : [])].filter(Boolean).map(String) : []);
/**
 * Is every contribution the member's current hold is for paid now (so the hold ends)? 2.51.0: and nothing kept owing from a closed
 * contribution (member.arrears) is left, so support never comes back while something late is owed. An open contribution past its
 * due time puts the member on hold again at once (2.55.2, holdAgain), from its own due time (holdsDue, holdStart).
 */
function holdPaid(member) {
  const h = member && member.onHold, paid = (member && member.calls) || {};
  return !!h && holdIds(h).length > 0 && holdIds(h).every((id) => paid[id]) && Object.entries(member.arrears || {}).every(([id, a]) => paid[id] || whenMs((a || {}).extraUntil) > Date.now());
}

/**
 * End the member's current hold and keep it in member.holds (2.23.0). Every place a hold ends uses this, so no hold is ever lost.
 *   why: one of HOLD_ENDS   ref: the payment (P-…) or credit change (K-…) that ended it, or ''
 *   at:  when it ended. For a payment, when the payment REACHED THE APP (its receivedAt, set by the server), never when an admin
 *        confirmed it (that can be days later) and never the date the member typed on the slip (that can be backdated). For credit,
 *        when the credit was applied. Never before the hold began.
 * Changes member: onHold is gone, and { callId, since, until, endedBy, ref, void? } is added to holds (all of them are kept: a
 * few small objects for each member). Returns that record, or null when there was no hold.
 */
function endHold(member, why, at, ref = '') {
  const h = member && member.onHold;
  if (!h) return null;
  const since = whenMs(h.since), end = whenMs(at) || Date.now();
  // 2.30.0: a hold that starts at the due time (holdStart), ended by a payment that reached the app before that time: the member paid
  // in time (it waited for a check), so the hold is kept marked void and never stops a death. Older holds started at the check.
  if (why === 'payment' && h.fromDue && since && end < since) why = 'paid-in-time';
  const rec = { callId: String(h.callId || ''), since: since ? new Date(since) : null, until: new Date(Math.max(end, since || 0)), endedBy: HOLD_ENDS.includes(why) ? why : 'payment', ref: String(ref || '') };
  if (Array.isArray(h.also) && h.also.length) rec.also = h.also.slice();
  if (Array.isArray(h.again) && h.again.length) rec.again = h.again.slice(-5);
  if (VOID_ENDS.includes(why)) rec.void = true;
  member.holds = (Array.isArray(member.holds) ? member.holds : []).concat([rec]);
  delete member.onHold;
  return rec;
}

/**
 * 2.55.6: when a hold that payment p ends, ended: when the last payment that cleared what was late reached the app, whatever order
 * admins confirm them in (before, the end was the arrival of the payment confirmed last, so support could show as back too early).
 * That is p, or a payment of theirs confirmed before it that arrived later, after the hold began, and put money on a contribution the
 * hold is for or one that was late when it arrived (their own due time, memberDue). One paid in time does not move the end.
 *   mine: the member's payments   calls: all contributions   member: as they were before p pays anything
 * Returns { at, ref } for endHold.
 */
function holdEndAt(member, p, mine, calls) {
  const last = { at: whenMs(p.receivedAt) || Date.now(), ref: p.no }, h = member && member.onHold;
  if (h) {
    const ids = holdIds(h), since = whenMs(h.since);
    const late = (id, t) => { const c = (calls || []).find((x) => x.id === id), due = c ? memberDue(member, c) : 0; return ids.includes(id) || (due > 0 && t > due); };
    for (const x of mine || []) {
      const t = whenMs(x.receivedAt), a = x.applied || {};
      if (x.no === p.no || x.status !== 'confirmed' || !(t > last.at && t > since)) continue;
      const to = [...(a.paid || []), ...(Number((a.parts || {}).contrib) > 0 ? Object.keys(a.short || {}) : []), ...(x.paidByCredit || [])].filter((id) => id !== 'REG');
      if (to.some((id) => late(id, t))) { last.at = t; last.ref = x.no; }
    }
  }
  return { at: new Date(last.at), ref: last.ref };
}

/**
 * 2.55.13 (the review of 23 December): confirming a payment that reached the app after the member's own due time (memberDue) for an
 * open contribution they owed, before the hold check (every 15 minutes) had put them on hold. The member goes on hold here first, from
 * that due time (holdStart), exactly as the check would have done, so the payment then ends that hold when it reached the app and the
 * 72 hours count from there: two members who paid equally late are treated the same whether or not the check ran in between. The
 * same rules as the check (holdsDue: active, joined in time, the joining fee, extra time, and a payment that reached the app in time
 * and waits for a check; p counts as waiting, so a payment in time never makes a hold), and not when money paid ahead already covers
 * the contribution (the check pays it from that first, admincalls applyCredit). Not while on hold already. Changes member (onHold).
 *   p: the payment being confirmed   openCalls: the open contributions   waiting: the member's other payments waiting for a check
 * Returns the hold, or null.
 */
function lateAtConfirm(member, p, openCalls, { society = {}, waiting = [], now = Date.now() } = {}) {
  if (!member || member.onHold || member.status !== 'active' || !p) return null;
  const got = whenMs(p.receivedAt), calls = openCalls || [];
  const id = holdsDue([member], calls, now, society, [...(waiting || []), { ...p, status: 'to-check' }])[member.bp];
  const c = id && calls.find((x) => x.id === id);
  if (!c || !(got > memberDue(member, c))) return null;
  if (Number(member.credit || 0) >= creditNeed(member, c, Number(society.levy || 0)) - 0.005) return null;
  member.onHold = holdStart(member, c, now, society);
  return member.onHold;
}

/**
 * 2.55.13: when the member's money paid ahead from before (its credit history, newest first, as it stood: oldCredit) last came to
 * need rands or more: the line that brought it there, at the time its payment reached the app (mine: the member's payments) or the
 * line's own time. 0 when it was that much since before the lines kept.
 */
function creditEnoughAt(lines, oldCredit, need, mine = []) {
  let bal = r2(oldCredit);
  for (const e of [...(lines || [])].sort((a, b) => (whenMs(b && b.at) || 0) - (whenMs(a && a.at) || 0))) {
    const a = r2(e && e.amount);
    if (a > 0 && r2(bal - a) < need - CENT) {
      const pay = /^P-\d+$/.test(String(e.ref || '')) ? String(e.ref) : (/\((?:more than due on )?(P-\d+)\)/.exec(String(e.reason || '')) || [])[1];
      const q = pay && (mine || []).find((x) => x && x.no === pay);
      return whenMs(q && q.receivedAt) || whenMs(e.at) || 0;
    }
    bal = r2(bal - a);
  }
  return 0;
}

/**
 * 2.55.13 (the review of 23 December): a confirm's money paid ahead finished a contribution a hold was for (admincalls
 * payOpenFromCredit, with the payment's end). When money paid ahead from BEFORE this payment was needed for it (used: credit used
 * now; own: what this payment added), the contribution was paid only once that money was there too, so the hold ends at the later of
 * the payment's arrival (endAt) and when the old credit came to what was needed (creditEnoughAt), never at the payment alone: before,
 * a payment that reached the app before the hold began, finished by credit that came later, ended the hold "before it began" and
 * made it void as paid in time. Changes the hold record payOpenFromCredit just added (after held0, with ref). Returns it, or null.
 */
function creditEnd(member, { held0 = 0, ref = '', endAt = 0, used = 0, own = 0, oldCredit = 0, log = [], mine = [] } = {}) {
  const need = r2(r2(used) - Math.max(0, r2(own)));
  if (!(need > CENT)) return null;
  const rec = (Array.isArray(member && member.holds) ? member.holds : []).slice(held0).find((h) => h && h.ref === ref && ['payment', 'paid-in-time'].includes(h.endedBy));
  if (!rec) return null;
  const was = whenMs(endAt), at = Math.max(was, creditEnoughAt(log, oldCredit, need, mine));
  if (!(at > was)) return null;
  const since = whenMs(rec.since);
  rec.until = new Date(Math.max(at, since || 0));
  rec.creditAt = new Date(at);
  if (rec.endedBy === 'paid-in-time' && (!since || at >= since)) { rec.endedBy = 'payment'; delete rec.void; }
  return rec;
}

/**
 * 2.55.2: a hold just ended because what it was for is paid, but the member may owe another open contribution that is late too (one
 * hold is kept, for the oldest). They go on hold for it here, in the same save, as the next hold check would do up to 30 minutes
 * later (support showed as back until then). The same rules decide (holdsDue: their own due time with any extra time, joined in time,
 * the joining fee, a payment that reached the app in time and waits for a check) and the same start (holdStart), so the history is
 * the same as before: the first hold ended when its money came, and the next one began when its contribution was due.
 *   openCalls: the open contributions, oldest first   waiting: the member's payments waiting for a check (not the one being confirmed)
 * Call it only when a hold ended just now. Changes member (onHold). Returns the new hold, or null.
 */
function holdAgain(member, openCalls, { society = {}, waiting = [], now = Date.now() } = {}) {
  if (!member || member.onHold) return null;
  const id = holdsDue([member], openCalls || [], now, society, waiting)[member.bp];
  if (!id) return null;
  member.onHold = holdStart(member, openCalls.find((c) => c.id === id), now, society);
  return member.onHold;
}
/** The log line for it (holdAgain). */
const holdAgainText = (member) => `${member.bp}: ${member.onHold.callId} is late too, so support stays on hold (on hold from ${saDay(whenMs(member.onHold.since))})`;

/**
 * A payment was undone (2.23.0), so the contributions it paid are owed again (owedAgain, from rules.undoPlan's unpay). A hold that
 * ended because they were paid did not really end: its record is taken out of member.holds and the member is on hold again from
 * when that hold first began (onHold.since as it was), so the history never says the hold ended at money that does not count. If
 * the member is already on hold for another contribution, it stays one hold, from the earlier of the two starts, for both (also).
 * 2.117.0: that hold then keeps its own start (own), so it is right again when the payment is brought back (holdSplit). A hold put
 * together before 2.117.0 has none: when it was its own is not kept, so nothing is written for it here.
 * A void hold (lifted by the app) is never put back. Returns [{ callId, since }] for the log. Changes member.
 */
function holdBack(member, owedAgain, ref, at = new Date()) {
  const back = [];
  for (const id of owedAgain || []) {
    const list = Array.isArray(member.holds) ? member.holds : [];
    let k = -1;
    for (let j = list.length - 1; j >= 0; j--) if (list[j] && !list[j].void && holdIds(list[j]).includes(String(id))) { k = j; break; }
    if (k < 0) continue;
    const h = list[k];
    const rest = list.filter((_, j) => j !== k);
    if (rest.length) member.holds = rest; else delete member.holds;
    const since = new Date(whenMs(h.since) || whenMs(at) || Date.now());
    const again = (Array.isArray(h.again) ? h.again : []).concat([{ ref: String(ref || ''), at, was: h.until || null }]).slice(-5);
    const ids = holdIds(h);
    if (!member.onHold) {
      member.onHold = { since, callId: h.callId, ...(ids.length > 1 ? { also: ids.slice(1) } : {}), again };
    } else {
      const cur = member.onHold;
      if (!cur.own && whenMs(cur.since) && !(cur.also || []).length) cur.own = new Date(whenMs(cur.since));
      if (!whenMs(cur.since) || since.getTime() < whenMs(cur.since)) cur.since = since;
      const also = [...new Set([...(cur.also || []), ...ids])].filter((x) => x !== cur.callId);
      if (also.length) cur.also = also;
      cur.again = (Array.isArray(cur.again) ? cur.again : []).concat(again).slice(-5);
    }
    back.push({ callId: h.callId, since });
  }
  return back;
}

/** 2.117.0: is the current hold two holds put together after an undo (holdBack)? Only then holdSplit has anything to look at. */
const holdMerged = (m) => ['also', 'again'].every((k) => Array.isArray(((m && m.onHold) || {})[k]) && m.onHold[k].length > 0);

/**
 * 2.117.0: when the current hold (put together, holdMerged) began for its own contribution (call), as holdStart gives it: { since, fromDue? },
 * or null when that is not known. holdBack keeps it since 2.117.0 (own). For a hold from before, it is the member's own due time, with any extra
 * time; not when the hold could have begun later than that: they owed it only once the joining fee was paid (holdStart), after they came
 * back, or again after an undo.
 */
function holdOwnStart(member, call, now, society) {
  const h = member.onHold, own = whenMs(h.own), due = call ? memberDue(member, call) : 0;
  if (own) return { since: new Date(own), ...(h.fromDue ? { fromDue: true } : {}) };
  if (!due || due > now || (feeInUse(society) && !regPaid(member))) return null;
  const kept = (member.arrears || {})[h.callId] || {};
  if (!h.fromDue && (kept.undone || kept.whileAway || whenMs(member.rejoinedAt) > due)) return null;
  const start = holdStart(member, call, now, society);
  return start.fromDue ? { since: start.since, fromDue: true } : null;
}

/**
 * 2.117.0: a payment was undone by mistake while the member was on hold for another contribution, so holdBack made one hold of the two, from the
 * earlier start; now that payment is brought back. The older hold did end at that money after all, so there are two again: the past one, as it
 * was, and the current one from its own start. Left as one, a death between the two would be stopped although support was not on hold.
 * Only when it is certain, else null and the hold stays as it is:
 *   - everything the older hold was for is paid by a confirmed payment (not from money paid ahead: when that was there is not known here), and the
 *     current hold's own contribution is not paid;
 *   - every payment that was undone (again) is confirmed now, and they ended one and the same hold (one end: was);
 *   - nothing else late could belong to the current hold: nothing else kept owing, and no other open contribution due before its own start;
 *   - the older hold ended before the current one began by itself (holdOwnStart). It ended when the last payment for it reached the app, or, when
 *     its own record says later (was), at the payment that reached the app then (holdEndAt: also one for another late contribution); a time at
 *     which none did can be when an admin confirmed it: not certain. Nor when a payment for it came after that end: it was paid another way.
 *   payments: the member's, as they are now   calls: every contribution
 * Returns { onHold, holds, past (the record put back in holds), from (the start the hold had until now) }. Changes nothing.
 */
function holdSplit(member, { payments = [], calls = [], society = {}, now = Date.now() } = {}) {
  if (!holdMerged(member)) return null;
  const { also, again, own: _own, since: from, fromDue: _due, ...rest } = member.onHold, paid = member.calls || {}, ids = also.map(String), callId = String(rest.callId || '');
  if (!callId || paid[callId] || !ids.every((id) => paid[id] === 'paid') || again.length >= 5) return null; // again keeps the last 5: an older one may be gone
  if (Object.keys(member.arrears || {}).some((id) => id !== callId && !paid[id])) return null;
  const mine = (payments || []).filter((p) => p && p.bp === member.bp && p.status === 'confirmed'), refs = again.map((a) => String((a && a.ref) || ''));
  const ends = new Set(again.map((a) => whenMs(a && a.was))), was = [...ends][0];
  if (ends.size !== 1 || !refs.every((no) => mine.some((p) => p.no === no))) return null;
  const pays = (p, id) => (p.applied ? (p.applied.paid || []).includes(id) : (p.items || []).map(String).includes(id));
  const put = (p, id) => pays(p, id) || (!!p.applied && (p.applied.short || {})[id] != null);
  if (!ids.every((id) => mine.some((p) => pays(p, id)))) return null;
  const theirs = mine.filter((p) => refs.includes(p.no) || ids.some((id) => put(p, id)));
  if (!theirs.every((p) => whenMs(p.receivedAt))) return null;
  const last = theirs.reduce((a, p) => (whenMs(p.receivedAt) > whenMs(a.receivedAt) ? p : a)), got = whenMs(last.receivedAt);
  const start = holdOwnStart(member, (calls || []).find((c) => c && c.id === callId), now, society), began = whenMs(from), end = Math.max(was || got, began), by = mine.find((p) => whenMs(p.receivedAt) === end) || (end === began ? last : null);
  if (!start || !began || !by || got > end || !(end < whenMs(start.since))) return null;
  if ((calls || []).some((c) => c && c.open !== false && !c.stopped && c.id !== callId && !paid[c.id] && joinedInTime(member, c) && memberDue(member, c) && memberDue(member, c) < whenMs(start.since))) return null;
  // The record as endHold keeps it, in its place: oldest first. again stays on it, so the history shows it was undone and brought back.
  const old = { onHold: { callId: ids[0], also: ids.slice(1), since: from, again } };
  const past = endHold(old, 'payment', end, by.no);
  const holds = Array.isArray(member.holds) ? member.holds : [], k = holds.findIndex((x) => x && whenMs(x.since) > began), i = k < 0 ? holds.length : k;
  return { onHold: { ...rest, ...start }, holds: [...holds.slice(0, i), past, ...holds.slice(i)], past, from };
}
/** The log line for it, after the member's number: "on hold for L-9003 from 12 Nov, not 1 Nov; L-9001 was paid 4 Nov (P-9001)". */
const holdSplitText = (bp, s) => `${bp}: on hold for ${s.onHold.callId} from ${saShort(whenMs(s.onHold.since))}, not ${saShort(whenMs(s.from))}; ${holdIds(s.past).join(' and ')} ${holdIds(s.past).length > 1 ? 'were' : 'was'} paid ${saShort(whenMs(s.past.until))} (${s.past.ref})`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "12 Dec", or "16 Dec 09:08" with the time, in South African time (UTC+2), with the year when it is not `year`. */
function saShort(ms, time = false, year = 0) {
  const d = new Date(ms + 2 * 36e5), hm = (n) => String(n).padStart(2, '0');
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}${year && d.getUTCFullYear() !== year ? ' ' + d.getUTCFullYear() : ''}${time ? ` ${hm(d.getUTCHours())}:${hm(d.getUTCMinutes())}` : ''}`;
}

/**
 * The first date of death a hold stops: the South African day it began (yyyy-mm-dd). The owner, 16 Dec 2026: "as long as the
 * member is fully active, it's fine; the death is blocked from the minute a person is placed on hold." A date of death has no time,
 * so a death dated on the day the hold began is stopped (as a person added on the day they died is never approved); a death the
 * day before is not, even while the hold is still on. Until 2.23.0 a hold put on up to noon the next day also stopped it.
 */
function holdFrom(sinceMs) {
  return saDay(sinceMs);
}

/**
 * The days a past hold stops a death: from the first date it stops (holdFrom) to the South African day of its end plus HOLD_GAP_HOURS,
 * both included, as yyyy-mm-dd ({ from, to }), or null for a void hold or one without both times. Example: on hold 12 Dec 20:21,
 * the payment reached the app 16 Dec 09:08: from 2026-12-12 to 2026-12-19 (19 Dec 09:08 is 72 hours later); 20 Dec is fine.
 */
function holdWindow(h) {
  const s = whenMs(h && h.since), u = whenMs(h && h.until);
  if (!h || h.void || !s || !u) return null;
  return { from: holdFrom(s), to: saDay(Math.max(u, s) + HOLD_GAP_MS) };
}

/**
 * The hold stops for a death on dod (yyyy-mm-dd), as the admins read them (requestReview puts each in stop and warn):
 *   - the current hold (member.onHold): from the day it began (holdFrom), open-ended;
 *   - any past hold in member.holds (not void) whose window (holdWindow) holds the date of death.
 */
function holdStops(member, dod, now = Date.now()) {
  const out = [], year = new Date(now + 2 * 36e5).getUTCFullYear();
  const h = member && member.onHold;
  if (h && whenMs(h.since) && String(dod) >= holdFrom(whenMs(h.since))) {
    out.push(`SUPPORT WAS ON HOLD on the date of death (${holdIds(h).join(', ') || 'unpaid contribution'}: on hold since ${saShort(whenMs(h.since), true, year)}, still on hold)`);
  }
  for (const p of (member && Array.isArray(member.holds) ? member.holds : [])) {
    const w = holdWindow(p);
    if (!w || String(dod) < w.from || String(dod) > w.to) continue;
    out.push(`SUPPORT WAS ON HOLD on the date of death, or the hold ended less than ${HOLD_GAP_HOURS} hours before the death (${holdIds(p).join(', ') || 'unpaid contribution'}: on hold ${saShort(whenMs(p.since), false, year)} to ${saShort(whenMs(p.until), true, year)})`);
  }
  return out;
}

/**
 * 2.94.0: when support was on hold, for the family of a death a hold stopped (the same deaths as holdStops), or null when none did.
 * { since, until, again } in ms: until 0 while it is still on; again: when support went on hold again before it was back (else 0).
 * Holds that overlap or touch count as one stretch (holdspan.js), so a hold's end is never shown as the day support came back while
 * another hold was on.
 */
function holdDates(member, dod) {
  const past = (member && Array.isArray(member.holds) ? member.holds : []).filter((h) => holdWindow(h)).map((h) => ({ since: whenMs(h.since), until: whenMs(h.until) }));
  const s = deathStretch(member && member.onHold ? [...past, { since: whenMs(member.onHold.since), until: 0 }] : past, dod, HOLD_GAP_MS);
  return s && { since: s.since, until: s.until, again: s.again };
}

/** How many days after a hold ended a death still gets a second look (2.26.0). */
const SOON_DAYS = 14;
/**
 * "Hold ended 16 Dec, death 9 days later: second look" (2.26.0, the owner's list of 19 Dec 2026): the date of death is within
 * SOON_DAYS days after the member's last hold ended, but after its 72-hour stop (holdWindow). The hold that ended last before the
 * death counts; void holds (the app lifted them itself) never do. A warning only: the usual two-admin approval applies. '' when not.
 */
function deathSoonAfterHold(member, dod) {
  const d = String(dod || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return '';
  let last = null;
  for (const h of (member && Array.isArray(member.holds) ? member.holds : [])) {
    const w = holdWindow(h);
    if (!w || w.to >= d) continue; // void, or the date of death is inside the stop (holdStops says so)
    if (!last || whenMs(h.until) > whenMs(last.until)) last = h;
  }
  if (!last) return '';
  const ended = saDay(whenMs(last.until));
  const n = Math.round((Date.parse(d + 'T00:00:00Z') - Date.parse(ended + 'T00:00:00Z')) / DAY);
  if (n < 1 || n > SOON_DAYS) return '';
  return `Hold ended ${saShort(whenMs(last.until), false)}, death ${n} days later: second look`;
}

/**
 * The member's holds, small, for a support request (kept on it when it is reported, so the admins see them on the card): the past
 * ones (void ones marked) and the current one (until: null, now: true). At most the last `max`.
 */
function holdsShown(member, max = 12) {
  const at = (v) => (whenMs(v) ? new Date(whenMs(v)) : null);
  const past = (member && Array.isArray(member.holds) ? member.holds : []).map((h) => ({ callId: h.callId || '', ...(h.also ? { also: h.also } : {}), since: at(h.since), until: at(h.until), endedBy: h.endedBy || '', ref: h.ref || '', ...(h.void ? { void: true } : {}) }));
  const h = member && member.onHold;
  const now = h ? [{ callId: h.callId || '', ...(h.also ? { also: h.also } : {}), since: at(h.since), until: null, now: true }] : [];
  return past.concat(now).slice(-max);
}

/** "Sawubona Thandi", the start of a WhatsApp message to a member; without the name when the main member died and nobody took over yet. */
const hello = (m) => (m && m.mainDeceasedAt ? 'Sawubona' : `Sawubona ${String((m && m.name) || '').split(' ')[0]}`);
/** Thank-you WhatsApp link after a confirmed payment. */
function thanksLink(societyName, member, payment) {
  const cell = String(member.cell || '').replace(/\D/g, '');
  if (cell.length !== 10) return null;
  const first = String(member.name || '').split(' ')[0];
  const isReg = (payment.items || []).includes('REG');
  const msg = `${hello(member)}. Thank you! ${societyName} has confirmed your payment of ${rand(payment.amount)} (${payment.no}). ` +
    (isReg && payment.items.length === 1 ? 'Your once-off registration fee is now paid. Ngiyabonga kakhulu!' : 'Your payment is now marked as paid. Ngiyabonga kakhulu!');
  const ap = payment.applied;
  if (ap) {
    const short = Object.entries(ap.short || {}).map(([k, v]) => `${rand(v)} for ${k === 'REG' ? 'the registration fee' : k}`);
    const bits = [`${hello(member)}. Thank you! ${societyName} has confirmed your payment of ${rand(payment.amount)} (${payment.no}).`];
    if (short.length) bits.push(`It is kept towards what you owe: ${short.join(' and ')} is still to pay.`);
    else bits.push(isReg && payment.items.length === 1 ? 'Your once-off registration fee is now paid.' : 'Your payment is now marked as paid.');
    // Help to finish becomes credit first and is taken from it at once (adminDecidePayment): it is the family's, not the member's credit.
    // 2.55.8: early help two admins marked is kept for Help to finish, not for contributions (earlyrules.js).
    const credit = r2(Number(ap.credit || 0) - Number(ap.boost || 0) - Number(ap.early || 0));
    if (credit > 0) bits.push(`${rand(credit)} is kept as credit for your next contributions.`);
    if (ap.boost > 0) bits.push(`${rand(ap.boost)} went to help finish for the ${Object.values(ap.helps || {}).filter((v) => Number(v) > 0).length > 1 ? 'families' : 'family'}.`); // 2.62.0: ap.boost is all of it
    if (ap.early > 0) bits.push(`${rand(ap.early)} is kept for Help to finish, as you asked.`);
    bits.push('Ngiyabonga kakhulu!');
    return { name: first, wa: 'https://wa.me/27' + cell.slice(1) + '?text=' + encodeURIComponent(bits.join(' ')) };
  }
  return { name: first, wa: 'https://wa.me/27' + cell.slice(1) + '?text=' + encodeURIComponent(msg) };
}

/** The looks a society can choose as its default (the app's colours and pattern). Sunrise went in 2.14.0: a society or phone
 *  that still has 'sunrise' saved gets Shweshwe navy (ui.js), and it can no longer be chosen. */
export { owedCalls, stillOwed, SOON_DAYS, deathSoonAfterHold, memberDue, paidInTime, holdNext, holdStart, extraArrearsDue, arrearsHold, holdEndAt, HOLD_GAP_HOURS, HOLD_GAP_MS, holdFrom, HOLD_ENDS, VOID_ENDS, holdIds, holdPaid, holdAgain, holdAgainText, endHold, holdBack, holdMerged, holdSplit, holdSplitText, holdWindow, holdStops, holdDates, rejectedForHold, REJECTED_HOLD, HOLD_REASON, holdsShown, saShort };
/*  2.63.0: Shweshwe indigo, Night ember and Big and clear added beside the first three (ui.js LOOKS on both sites). */
/*  2.91.6: Evening (warm, dim paper for after sunset), chosen by a person, never by itself. */
export const LOOKS = ['shweshwe', 'shweshwe-gold', 'indigo', 'night', 'evening', 'ember', 'clear'];
/** 2.60.0: the loaders a super admin can choose for the society (the moving picture while a page loads, ui.js LOADERS on both
 *  sites). Bead ring is the one the app always had, so nothing changes until one is chosen. */
/*  2.63.0: Community circle, Gathering gold and Motto ring added beside the six. */
export const LOADERS = ['beads', 'comet', 'draw', 'ripple', 'hands', 'shine', 'circle', 'gold', 'motto'];
export const DEFAULT_LOADER = 'beads';
export { ownLineTopUps, amountStop, coveredTo, bankStop, noLineStop, pairKey, LIVE, LEGACY_CLAIM_MIN, TOUCH_IDLE_MIN, CLAIM_IDLE_MIN, claimEnd, claimState, claimLook, claimBlock, SECOND_DAYS, aheadNow, secondPayments, doubleStops, doubleStopText };
export { cashPaid, CHECK_AGAIN_TEXT, hello, lateAtConfirm, creditEnoughAt, creditEnd, RULES_VERSION, RULES_VERSIONS, RULES_HASH, RULES_WAIT_FROM, RULES_NEW, RULES_THREE_HASH, rulesNow, rulesAccepted, rulesSeen, privacyOk, undoPlan, undoClosedPlan, partPaid, partBefore, creditNeed, payFromCredit, partsFromPayments, oldPlan, reopenUndone, whenMs, saDay, listedOn, possibleDoubles, sameSlip, doubleOf, doubleNote, DOUBLE_DAYS, PAY_DAYS, PAY_MS, callDue, joinBy, holdEndsEarly, joinedInTime, owesAtClose, feeInUse, regPaid, sameAdmin, justNow, confirmBlock, proposalTopUpBlock, stuckWith, proofAddBlock, isPaused, regDueFrom, popiaOk, owedItems, feeBlock, mainAsPerson, validPastDate, requestChecks, requestReview, certNameFits, certNameCheck, nameCheckText, nameDiff, nameHoldFor, robotNameCheck, CALL_ANSWERS, KEEPS_OPEN, MAX_CALLS, phoneCallUpdate, disagreeHold, certReplaceUpdate, replacedCert, reportedByAdmin, SAME_CERT, NEW_CERT, MAX_CERT_FILES, NAME_MISMATCH, NAME_CHECK_BY, NAME_MISMATCH_TEXT, NAME_HOLD_TEXT, PART_SENT_TEXT, MONEY_SENT_TEXT, WAITS_TURN_TEXT, MEMBERS_PAYING_TEXT, deathReason, requestStatusText, memberRequestView, similarName, toMs, advanceCount, advanceRoom, creditRoom, overLimitNote, defaultItems, planFor, helpCounts, helpsOf, helpTotal, helpsGiven, helpWords, MAX_ADVANCE, allocate, keepsRound, ROUND, CENT, SHORT_OK, amountNote, creditTowards, creditNote, creditMoves, creditBefore, fullyActive, saIdOk, holdsDue, thanksLink, missedWhileAway, owedWhenLeft };
