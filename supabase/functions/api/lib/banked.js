// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release (the owner's decision of 19 December 2026): a family's payout is capped at money a bank
// statement shows arrived. Before the final part (or the release of the held amount) is marked paid, everything paid to the family
// for a contribution may not be more than the money "banked" for it:
//   - a contribution a member paid with a confirmed payment counts when that payment (and any part paid earlier towards it) has a
//     bank line: a deposit or statement line it was recorded from or linked to (deposits payNo, statementLines payNos), or it was
//     marked as seen on a bank statement (seenOnStatement) by a person (2.72.3: Claude's mark only once a full admin confirmed it);
//   - cash handed to an admin counts only once its bank deposit is linked to the payment (a statement line saved as dealt with with
//     the payment's number, or a deposit linked to it). A "seen" mark alone is not enough for cash: the admin paid it in later;
//   - a contribution paid from money paid ahead counts for the part of that credit that came from banked payments (the credit
//     history, oldest money used first; an undo takes back its own payment's credit first, and what that had paid is then paid by
//     the member's other money: creditUse). Credit with no payment behind it (a credit change, credit added by hand before 1.48.4) is not banked, unless (2.48.0) the bank line of a payment of the same member
//     is that payment and the credit to the rand: the admin split one deposit in two (bankexplain.js), or (2.119.0) its own bank line is tied to
//     it by two admins (bankLines.handTie, handTies below), as Bank vs app counts it already (bankgap.js).
// Earlier parts are never stopped by this. To pay more anyway, a different full admin must approve it, with a reason (fixes.js
// kind overBanked, adminPayoutBankedAsk). This file only reads; nothing about the money changes.
import { isOwnBp } from './alone.js'; // 2.92.6: never your own membership (2.92.9: the alone setting never lifts these rules)
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { db } from './core.js';
import { withFullCredit } from './credits.js';
import { useBackOf } from './advance.js';
import { KEPT_LINE, USED_LINE as EARLY_USED, BACK_LINE as EARLY_BACK } from './earlyrules.js';
import { lineRest } from './bankexplain.js';
import { byHand } from './payhistory.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

const c2 = ledger.cents;
/** "Cash to an admin" (adminRecordCash), the only way money reaches the society without passing the bank first. */
export const isCash = (p) => !!p && (p.method === 'Cash to an admin' || p.source === 'cash');
/**
 * 2.72.3 (the owner: Claude's "seen in the bank" marks must not count until a person confirms them). A mark a person made counts, as
 * before. Claude's (robot: true) is only a suggestion until a full admin taps "Yes, seen in the bank" (ok: { by, at }): until then
 * it counts nowhere (the payout cap, the nightly bank list, the money check). Marks Claude made before 2.72.3 wait the same way.
 */
export const seenCounts = (mark) => !!mark && (!mark.robot || !!(mark.ok && mark.ok.by));
/** Claude's mark, not confirmed by a person yet (shown to full admins with "Yes, seen in the bank" and "Not seen"). */
export const seenPending = (mark) => !!mark && !!mark.robot && !seenCounts(mark);
/**
 * 2.92.6 (the owner's decision of 26 Dec 2026: "Claude's seen marks need a second admin"). Claude's mark on a CONFIRMED payment takes two
 * full admins, like Claude's proposals: one accepts it (mark.accepted), a different full admin confirms it (mark.ok); only the confirm makes
 * it count. Neither is about their own membership; the admin Claude works for may accept but not confirm; who accepted may not confirm.
 * "Not seen" needs one admin. A mark on a payment still waiting for a check (to-check) needs one admin, as before: the payment itself still
 * needs a second admin to confirm it. Marks already confirmed still count.
 * 2.92.9 (the owner's decision of 26 Dec 2026: "seen marks always need a second admin"): "Super admin confirms alone" (alone.js) never
 * lifts these rules: who accepted, and the admin Claude works for, never confirm, whether the setting is on or off (alone.js ALONE_NOT).
 * The review of #364: never your own membership on the one-admin step either; and a mark accepted on a confirmed payment that was then
 * undone and re-opened (to-check) keeps its accept, so its Yes is the second admin's: who accepted it, and the admin Claude works for,
 * never give it.
 *   seenStep(p)                        'accept' | 'confirm' | 'one' (to-check: one admin says yes) | '' (nothing of Claude's waiting)
 *   seenStepBlock(p, admin, step, ctx) why this admin may not take this step now, or ''. ctx: { bosses: emails Claude works for }
 */
export const seenStep = (p) => (!p || !seenPending(p.seenOnStatement) ? '' : p.status === 'to-check' ? 'one' : p.status !== 'confirmed' ? ''
  : p.seenOnStatement.accepted && p.seenOnStatement.accepted.email ? 'confirm' : 'accept');
const low = (x) => String(x || '').trim().toLowerCase();
export function seenStepBlock(p, admin, step, { bosses = [] } = {}) {
  if (!admin || admin.robot || admin.via) return 'Claude (the robot) cannot do this. A person must do it in the app.';
  if (admin.role !== 'full') return 'Only full admins can do this.';
  const now = seenStep(p), no = (p && p.no) || 'This payment';
  if (!now) return `${no} has no mark from Claude waiting for a person. Someone may have decided it already: open the list again.`;
  if (step === 'no') return '';
  if (now !== 'one' && step !== now) return now === 'confirm' ? `${no}: an admin already accepted Claude's mark. A different full admin confirms it.` : `${no}: a full admin accepts Claude's mark first, then a different full admin confirms it.`;
  if (isOwnBp(admin, p.bp)) return `${no} is about your own membership. A different admin must deal with it.`;
  if (step === 'accept' && now === 'accept') return '';
  // The confirm, or the Yes on a re-opened payment whose mark was accepted before (the accept stays on the mark).
  const acc = p.seenOnStatement.accepted, me = low(admin.email);
  if (now === 'one' && !(acc && acc.email)) return '';
  if (me === low(acc.email)) return `You accepted Claude's mark on ${no}. A different full admin must confirm it.`;
  if (bosses.map(low).includes(me)) return `Claude works for you, so you can accept its marks but never confirm them. A different full admin confirms ${no}.`;
  return '';
}
/** The payment number a credit line is about (its ref, or "(P-…)" in its words). */
const payOf = (e) => (e && e.payNo) || (/^P-\d+$/.test(String((e && e.ref) || '')) ? String(e.ref) : (/\((?:more than due on )?(P-\d+)\)/.exec(String((e && e.reason) || '')) || [])[1] || '');
/** The contributions a confirmed payment paid in full (applied, since 2.22) or, for an older payment, the items it was for. */
const paidBy = (p) => (p && p.applied && Array.isArray(p.applied.paid) ? p.applied.paid : (p && p.items) || []);
/**
 * 2.55.0, help to finish (boost.js): the credit line of a gift ("Help to finish L-0007 (C-0006)") and of money given back to a helper
 * ("Given back: help to finish L-0007 (C-0006)"). A gift is counted under its own key (helpKey), never as a contribution. Money given
 * back is only ever money for that death already seen in the bank (boost.js backPlan), so it counts as banked when it pays later.
 */
export const HELP_LINE = /^Help to finish (L-\d+)\b/;
export const BACK_LINE = /^Given back: help to finish (L-\d+)\b/;
export const helpKey = (callId) => `help:${callId}`;
/**
 * 2.118.0: help moved to another family (movehelp.js) has two lines at the same moment, together R0: "Help to finish L-0007 (C-0006), moved to
 * L-0008 (C-0007)" (+) and "Help to finish L-0008 (C-0007), moved from L-0007 (C-0006)" (−). The first gives the same money back, as proven in
 * the bank as when it was given (as a stop, stopKey), and the second takes exactly that money: seen money is never counted for both families.
 */
export const MOVED_LINE = /^Help to finish (L-\d+) \((C-\d+)\), moved (to|from) (L-\d+) \((C-\d+)\)$/;
/** What a moved line's money is marked with between the two lines ("L-0007>L-0008"), or ''. */
const moveTag = (why) => { const m = MOVED_LINE.exec(why); return !m ? '' : m[3] === 'to' ? `${m[1]}>${m[4]}` : `${m[4]}>${m[1]}`; };
/**
 * 2.76.0: a contribution that was stopped (callstoprules.js) gives back what credit had paid for it ("L-0009 was stopped: paid ahead again")
 * and every gift ("Given back: help to finish L-0009 (C-0005), contribution stopped"). The same money comes back, so it is as proven in the
 * bank as when it was used: never proof by itself.
 */
const stopKey = (why) => (/^(L-\d+) was stopped\b/.exec(why) || [])[1] || ((MOVED_LINE.exec(why) || [])[3] === 'to' ? helpKey(MOVED_LINE.exec(why)[1]) : '') || (/^Given back:.*, contribution stopped$/.test(why) ? helpKey((BACK_LINE.exec(why) || [])[1]) : '');

/**
 * 2.112.0: the line of an undone payment ("Undone: P-0012 (why)", the words of every undo: admindoubles.js, adminclosedundo.js,
 * adminreverse.js). Not a refund, early help kept, or a payment set to its real amount ("Corrected: P-…"): those keep the payment.
 * 2.121.0: and an admin's own words for a payment recorded for too much, "Correction: P-0012 proof shows R30, not the R75 recorded": that
 * part of its money was never there either.
 */
const UNDONE_LINE = /^(?:Undone: |Correction: (?=P-\d+ proof shows\b))(P-\d+)\b/;
/**
 * 2.121.0, corrections made by hand, so the app still knows whose money it is. Each is a narrow rule; other words change nothing.
 *   a use given back   "L-0004 owed again: …", and an admin's "Correction: L-0001 put back to unpaid; it had been paid from credit …"
 *                      (advance.useBackOf): the same money comes back, as proven as it was, as after a stop
 *   early help         "Kept for Help to finish (P-…)" sets money apart; "Early help used (P-…)" or "back" is that same money again, and
 *                      the gift written with it takes exactly that money
 *   a removal          credit an admin took off by hand, given back with "Correction: the R75 taken off on 30 Nov …": the money of one such
 *                      removal, of that amount, on that South African day, once only
 *   never there        "Correction: the R80 added as credit on 28 Nov is not on the bank statement": an undo of one such entry added by hand, of
 *                      that amount, on that day, once only: what is left of it, then what of it is in use (owed again, paid by other money)
 */
const PUT_BACK = /^(?:Correction:\s*)?L-\d+ put back to unpaid\b/i;
const REMOVED_BACK = /^Correction: the R([\d,]+(?:\.\d\d)?) taken off on (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b/;
const NOT_THERE = /^Correction: the R([\d,]+(?:\.\d\d)?) added as credit on (\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?: \d{4})? is not on the bank statement\b/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], YEAR = 366 * 864e5;
/** Credit an admin took off by hand: no payment, use, gift, refund, undo or correction in its words, and not the app's own line. */
const byHandOff = (e) => c2(e.amount) < 0 && !payOf(e) && String(e.by || '') !== 'The app' && !/^(?:Used for|Help to finish|Kept for|Early help|Given back|Undone|Refund|Correct(?:ed|ion))\b/i.test(String(e.reason || ''));
/** The entry a correction in these words (re) is about, among those not corrected yet (list: [{ key, amount, at, done }]), or null. */
function entryOf(re, e, list) {
  const m = re.exec(String(e.reason || '')), a = Math.abs(c2(e.amount)), at = rules.whenMs(e.at) || 0;
  if (!m || c2(m[1].replace(/,/g, '')) !== a) return null;
  const same = (t) => { const d = new Date(t + 2 * 36e5); return d.getUTCDate() === Number(m[2]) && MONTHS[d.getUTCMonth()] === m[3]; };
  const fits = list.filter((x) => !x.done && x.amount === a && x.at <= at && at - x.at < YEAR && same(x.at));
  return fits.find((x) => !x.sure) || fits[0] || null; // sure: a bank line proves it, so another one of that day is meant first
}
/** What came in one moment, in the order it happened (lower first): see creditUse. fed: the payments a gift or early help took from then. */
function rankOf(e, fed) {
  const why = String((e && e.reason) || '');
  if (UNDONE_LINE.test(why) || NOT_THERE.test(why) || /^Corrected: P-\d+\b/.test(why)) return 2;
  if ((MOVED_LINE.exec(why) || [])[3] === 'from') return 1;
  if (EARLY_USED.test(why) || EARLY_BACK.test(why)) return -1;
  if (KEPT_LINE.test(why)) return -2;
  return c2(e && e.amount) > 0 && /^Paid .* in advance\b/.test(why) && fed.has(`${rules.whenMs(e.at) || 0} ${payOf(e)}`) ? -3 : 0;
}

/**
 * Which confirmed payments have money seen in the bank. payments: every payment (any status); lineNos: payment numbers a bank line
 * points at (deposits, statement lines). Returns (no) => boolean.
 */
export function seenIn(payments, lineNos) {
  const byNo = new Map((payments || []).map((p) => [p.no, p]));
  return (no) => {
    const p = byNo.get(no);
    if (!p || p.status !== 'confirmed') return false;
    if (lineNos.has(no)) return true;
    return seenCounts(p.seenOnStatement) && !isCash(p);
  };
}

/**
 * Credit used for each contribution and how much of it came from banked money, from one member's whole credit history (oldest
 * first). seen: seenIn's function; hand: credit entries added by hand that a bank line proves (bankexplain.lineRest); tied (2.119.0): those with a
 * bank line of their own (tiedOf): entry => rands proven. Returns { [callId]: { used, banked } }.
 * The times on the lines do not always follow the order they were written: when a payment pays ahead and its credit pays an open
 * contribution at once, the "Used for" line has the time the payment reached the app, earlier than the "Paid … in advance" line.
 * So credit used before any money is there is owed, and the next money in pays that first (as if it had come first).
 * 2.112.0: an undone payment's money was never there. Its undo takes what is left of that money, then what was used of it: each use is
 * owed again, and the member's other money pays it, oldest first, then the next money in. Before, a contribution first paid by a copy
 * stayed "not seen in the bank" for good, also when the real payment was seen. The same money is still counted once only.
 * 2.121.0: money given back is the money that was taken, as proven as it was, also through corrections made by hand (PUT_BACK and the rest
 * above). used counts every use, less what a stop or an admin put back. An undo that makes a contribution owed again leaves it as it is, and what
 * came back is added to again { [callId]: rands }, so bankedFor knows how much credit the contribution has now.
 * Lines written in one moment can be read in any order, so they are put in the order they happened: a payment's money before the gift or early
 * help that took it (rankOf), and an undo after what it gave back.
 */
export function creditUse(history, seen, hand = new Set(), tied = new Map(), again = {}) {
  const pot = [], owed = [], out = {}, off = [], added = [], when = (e) => rules.whenMs(e && e.at) || 0;
  const fed = new Set((history || []).filter((e) => c2(e && e.amount) < 0 && (HELP_LINE.test(String(e.reason || '')) || KEPT_LINE.test(String(e.reason || '')))).map((e) => `${when(e)} ${payOf(e)}`));
  const lines = [...(history || [])].sort((a, b) => when(a) - when(b) || rankOf(a, fed) - rankOf(b, fed));
  const offBack = lines.some((e) => REMOVED_BACK.test(String(e.reason || ''))); // else what was taken off by hand is not followed
  // call: a contribution, a gift (helpKey), or money set apart or taken off by hand (kept:…, off:…), which is followed but not in the answer.
  const add = (call, banked) => { if (out[call] && banked) out[call].banked = c2(out[call].banked + banked); };
  const spent = {}, uses = []; // the money each use took, for what gives it back; and all of them in the order they were used, for an undo
  const took = (call, s, amount) => {
    if (!call || !(amount > 0)) return;
    const u = { call, left: amount, ref: s.ref, banked: s.banked };
    (spent[call] = spent[call] || []).push(u); uses.push(u);
  };
  /** Pay need for call from this money, in this order. Returns what is still short. */
  const payFrom = (list, call, need) => {
    for (const s of list) {
      if (need <= 0.004) break;
      const t = Math.min(s.left, need);
      s.left = c2(s.left - t); need = c2(need - t); took(call, s, t);
      if (s.banked) add(call, t);
    }
    return need;
  };
  const comeIn = (s) => {
    for (const o of owed) {
      if (s.left <= 0.004) break;
      if (o.need <= 0.004) continue;
      const t = Math.min(s.left, o.need);
      s.left = c2(s.left - t); o.need = c2(o.need - t); took(o.call, s, t);
      if (s.banked) add(o.call, t);
    }
    if (s.left > 0.004) pot.push(s);
  };
  /** Up to a rands that call took come back: the same money, as proven as it was. Returns what it did not take (rands). */
  const giveBack = (call, a, tag, list = (spent[call] || []).slice().reverse()) => {
    let back = a;
    for (const o of owed) if (o.call === call && back > 0.004) { const t = Math.min(o.need, back); o.need = c2(o.need - t); back = c2(back - t); } // used before any money was there
    for (const s of list) {
      const t = Math.min(s.left, back);
      if (!(t > 0.004)) continue;
      s.left = c2(s.left - t); back = c2(back - t);
      if (s.banked) add(call, -t);
      comeIn({ left: t, ref: s.ref, banked: s.banked, tag });
    }
    return back;
  };
  for (const e of lines) {
    const a = c2(e.amount);
    if (!a) continue;
    const why = String(e.reason || ''), gone = a < 0 ? entryOf(NOT_THERE, e, added) : null;
    if (gone) gone.done = true;
    const undone = gone ? gone.key : a < 0 ? (UNDONE_LINE.exec(why) || [])[1] || '' : '', ref = undone || payOf(e), help = HELP_LINE.exec(why);
    // The gift written in the same moment as "Early help used" takes that money (as the two lines of moved help do).
    const used = EARLY_USED.exec(why), tag = moveTag(why) || (used || (a < 0 && help) ? `early ${when(e)}` : '');
    if (a > 0) {
      const stopped = stopKey(why), u = out[stopped];
      if (stopped && u) {
        u.used = c2(u.used - a);
        const back = giveBack(stopped, a, tag);
        if (back > 0.004) comeIn({ left: back, ref: '', banked: false });
        continue;
      }
      const early = used || EARLY_BACK.exec(why), call = stopped ? '' : useBackOf(why);
      if (early) { // set apart before: that same money, and nothing is proven that was not then
        const back = giveBack(`kept:${early[1]}`, a, tag, spent[`kept:${early[1]}`] || []);
        if (back > 0.004) comeIn({ left: back, ref: early[1], banked: false, tag });
        continue;
      }
      let rest = a;
      if (call && out[call]) {
        rest = giveBack(call, a);
        if (PUT_BACK.test(why)) out[call].used = c2(out[call].used - (a - rest)); else again[call] = c2((again[call] || 0) + a - rest);
      } else if (help && !stopped && out[helpKey(help[1])]) rest = giveBack(helpKey(help[1]), a); // a gift taken back, before an undo
      else if (!hand.has(e) && !tied.has(e)) { const r = entryOf(REMOVED_BACK, e, off); if (r) { r.done = true; rest = giveBack(r.key, a); } }
      if (!(rest > 0.004)) continue;
      // Added by hand: its money has a name of its own, so a correction can take back exactly that (NOT_THERE).
      let own = ref;
      if (rest === a && !ref && !stopped && !call && !help && !BACK_LINE.test(why) && byHand(e)) { own = `hand:${added.length}`; added.push({ key: own, amount: a, at: when(e), done: false, sure: hand.has(e) || tied.has(e) }); }
      // 2.119.0: tied to its own bank line, up to the tied amount. Proven by lineRest too: it is still one entry, counted once.
      const sure = ref || stopped || hand.has(e) || BACK_LINE.test(why) ? 0 : Math.min(rest, c2(tied.get(e)));
      if (sure > 0) comeIn({ left: sure, ref: own, banked: true });
      if (rest - sure > 0.004) comeIn({ left: c2(rest - sure), ref: own, banked: ref ? seen(ref) : !stopped && (hand.has(e) || BACK_LINE.test(why)) });
      continue;
    }
    const kept = KEPT_LINE.exec(why);
    let call = (/^Used for (L-\d+)$/.exec(why) || [])[1] || (help ? helpKey(help[1]) : null);
    if (call) { const u = out[call] || (out[call] = { used: 0, banked: 0 }); u.used = c2(u.used - a); }
    else if (kept) call = `kept:${kept[1]}`;
    else if (offBack && byHandOff(e)) { call = `off:${off.length}`; off.push({ key: call, amount: -a, at: when(e), done: false }); }
    // An undo (or a refund naming a payment) takes back that payment's own credit first; anything else, the oldest money first.
    let need = tag ? payFrom(pot.filter((s) => s.tag === tag), call, -a) : -a; // 2.118.0: moved help takes the money that was moved
    need = payFrom(ref ? pot.filter((s) => s.ref === ref) : [], call, need);
    const short = [];
    for (const s of undone ? [...uses] : []) { // its money still in use: those are owed again
      const t = s.ref === ref ? Math.min(s.left, need) : 0;
      if (!(t > 0.004)) continue;
      s.left = c2(s.left - t); need = c2(need - t);
      if (s.banked) add(s.call, -t);
      short.push({ call: s.call, need: t });
    }
    need = payFrom(ref ? pot.filter((s) => s.ref !== ref) : pot, call, need);
    if (need > 0.004) owed.push({ call, need });
    for (const o of short) { const left = payFrom(pot, o.call, o.need); if (left > 0.004) owed.push({ call: o.call, need: left }); }
  }
  return out;
}

/**
 * 2.119.0: this member's credit entries added by hand whose own bank line is tied to them (pure). handTies: { [ledger entry id]: { bp, amount } }
 * (bankEvidence). Returns Map(the entry, the same object => rands proven). Each tie is used for one entry only.
 */
export function tiedOf(m, handTies) {
  const out = new Map(), used = new Set();
  for (const e of (m && m.creditLog) || []) {
    const id = byHand(e) && !useBackOf(String(e.reason || '')) ? ledger.creditEntryId(m.bp, rules.toMs(e.at)) : '', t = id && (handTies || {})[id];
    if (!t || t.bp !== m.bp || !(c2(t.amount) > 0) || used.has(id)) continue;
    used.add(id); out.set(e, c2(t.amount));
  }
  return out;
}

/**
 * How much of one contribution's money was seen in the bank (pure: tested with made-up data).
 *   callId, amount: the contribution and what each member pays   members: the members counted for it (calls[callId] set), each with
 *   creditLog as the whole credit history   payments: every payment (any status)   lineNos: Set of payment numbers a bank line points at
 * lines: the statement lines, for credit added by hand (2.48.0). handTies: credit added by hand tied to its own bank line (2.119.0, tiedOf).
 * Returns { collected, banked, notSeen, cash, members, unseen: [payment numbers with no bank line yet], noPayment: n }.
 */
export function bankedFor({ callId, amount, members, payments, lineNos, lines = [], handTies = {} }) {
  const amt = c2(amount), seen = seenIn(payments, lineNos), { hand } = lineRest({ lines, payments: payments || [], members: (members || []).filter(Boolean) });
  const conf = new Map();
  for (const p of payments || []) if (p && p.status === 'confirmed') (conf.get(p.bp) || conf.set(p.bp, []).get(p.bp)).push(p);
  let banked = 0, cash = 0, noPayment = 0;
  const unseen = new Set();
  const counted = (members || []).filter((m) => m && (m.calls || {})[callId]);
  for (const m of counted) {
    const mine = conf.get(m.bp) || [];
    // Every confirmed payment that put money towards it: the one that finished it, and any part paid before.
    const towards = mine.filter((p) => paidBy(p).includes(callId) || (p.items || []).includes(callId));
    const how = m.calls[callId];
    let got = 0;
    if (how === 'credit') {
      const again = {}, u = creditUse(m.creditLog, seen, hand, tiedOf(m, handTies), again)[callId] || { used: 0, banked: 0 };
      // A part paid by a payment before credit finished it (partBeforeCredit). 2.121.0: a use that came back since is not credit it has now, so the part counts.
      const now = c2(Math.max(0, u.used - (again[callId] || 0))), before = Math.max(0, c2(amt - now));
      const partSeen = towards.length > 0 && towards.every((p) => seen(p.no));
      got = c2(Math.min(amt, u.banked + (partSeen ? before : 0)));
      if (u.banked < now) for (const e of m.creditLog || []) { const r = payOf(e); if (r && c2(e.amount) > 0 && !seen(r)) unseen.add(r); }
    } else if (towards.length) {
      if (towards.every((p) => seen(p.no))) got = amt;
      else towards.filter((p) => !seen(p.no)).forEach((p) => { unseen.add(p.no); if (isCash(p)) cash = c2(cash + amt); });
    } else noPayment += 1;
    banked = c2(banked + got);
  }
  const collected = c2(counted.length * amt);
  banked = Math.min(banked, collected);
  return { collected, banked, notSeen: c2(collected - banked), cash: Math.min(cash, collected), members: counted.length, unseen: [...unseen].sort(), noPayment };
}

/** Payment numbers a bank line points at: deposits recorded from or linked to a payment, and statement lines saved with payments. */
export function bankLineNos(deposits, lines) {
  const s = new Set();
  for (const d of deposits || []) if (d && d.payNo && d.status === 'assigned') { s.add(d.payNo); for (const n of d.alsoPays || []) s.add(n); } // alsoPays: 2.37.0, a restored payment
  for (const l of lines || []) for (const n of (l && l.payNos) || []) s.add(n);
  return s;
}

/**
 * 2.119.0: the money added by hand whose own bank line two admins tied to it: { [ledger entry id]: { bp, amount } }. private/handTies says which
 * lines (one small document), and each of those lines must still say the same: a tie put back leaves both in one save, so it stops counting
 * at once. Never more than the line's own money. Other money in matched to its line (oth-…, othermatch.js) is not credit, so it is left out.
 */
async function handTiesOf(sid) {
  const ties = ((await db().doc(`societies/${sid}/private/handTies`).get()).data() || {}).ties || {};
  const list = Object.entries(ties).filter(([id, t]) => /^crd-/.test(id) && t && t.key), out = {};
  if (!list.length) return out;
  const lines = (await db().getAll(...list.map(([, t]) => db().doc(`societies/${sid}/bankLines/${t.key}`)))).map((d) => d.data() || {});
  list.forEach(([id], i) => {
    const l = lines[i], h = l.handTie;
    if (h && h.entry === id && h.bp) out[id] = { bp: h.bp, amount: Math.min(c2(h.amount), c2(l.in)) };
  });
  return out;
}

/**
 * What bankedFor needs that does not change in a transaction: payments, bank lines and the credit history (read whole). read (2.122.1):
 * ledger.wholeKept only for the figures a page shows; every payout, approval and give-back reads them now, as before.
 */
export async function bankEvidence(sid, read = ledger.wholeNow) {
  const all = (c, key) => ledger.rowsOf(read(sid, c, key));
  const [payments, deposits, lines, credits, handTies] = await Promise.all([all('payments', 'no'), all('deposits', 'id'), all('statementLines', 'key'), all('credits', 'id'), handTiesOf(sid)]);
  return { payments, lineNos: bankLineNos(deposits, lines), lines, credits, handTies };
}

/** bankedFor for a contribution, with the counted members (read in the caller's transaction when it has one). */
export function bankedWith(ev, { callId, amount, members }) {
  return bankedFor({ callId, amount, members: withFullCredit(members, ev.credits), payments: ev.payments, lineNos: ev.lineNos, lines: ev.lines, handTies: ev.handTies });
}

/** The words for an admin when a payout would be more than the money banked (the paid step refuses with them). */
export function overBankedText({ banked, collected, notSeen, cash }, { paidSoFar, amount }) {
  const most = Math.max(0, c2(banked - paidSoFar));
  return `This would pay the family ${rand(paidSoFar + amount)} in all, but only ${rand(banked)} of the ${rand(collected)} collected has been seen in the bank (${rand(notSeen)} still to be seen${cash ? `, of which ${rand(cash)} is cash handed to an admin` : ''}). `
    + `${most > 0 ? `Up to ${rand(most)} can be paid now. ` : ''}Upload a newer bank statement in the bank statement check and link its lines, then try again. To pay it anyway, ask a second admin (Pay more than banked).`;
}
