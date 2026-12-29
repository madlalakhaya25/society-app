// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Reverse a payment" (the owner, 26 Dec 2026): what a full reverse of a confirmed payment does, for the payments the usual undo
// leaves to be done by hand (rules.undoPlan and undoClosedPlan: it paid the joining fee, part of a contribution, a closed one, or money paid
// ahead that is used). Plain rules: nothing here reads or writes the database (adminreverse.js does). The page shows this plan before
// anything is asked, and the approved reverse makes the same plan again, so what was shown is what happens.
//   - what the payment put on the joining fee and on each contribution comes off; what other payments put there stays
//   - what it added to money paid ahead comes off; when that is less than nothing, the contributions that were paid from it since are owed
//     again, newest first, until money paid ahead is R0 or more
// Where each rand went is taken from the member's own records, and they must all agree (callstoprules.sharesOf, to the cent). When they do
// not, or money of it went to a family, the answer is refuse, with why: never a guess with a member's money.
import * as rules from './rules.js';
import { sharesOf } from './callstoprules.js';
import { creditUsed } from './nightcheck.js';
import { earlyUndoBlock } from './earlyrules.js';
import { inGroup } from './banklines.js';
import { topUpHold } from './topup.js';
import { rand } from './fmt.js';

const ms = (v) => rules.whenMs(v) || 0, r2 = (n) => Math.round(Number(n || 0) * 100) / 100, near = (a, b) => Math.abs(a - b) < 0.005;
const isCall = (id) => /^L-\d+$/.test(String(id));
const has = (o) => Object.keys(o || {}).length > 0;
const HAND = 'It stays by hand.';
/** The fields of a member a reverse may change (adminreverse.js saves these and nothing else). */
export const MEMBER_FIELDS = Object.freeze(['calls', 'part', 'partBeforeCredit', 'credit', 'regFee', 'arrears', 'holds', 'onHold']);

/**
 * 2.117.0 (the owner, 29 Dec 2026): a payment confirmed before the app kept where its money went that was only the joining fee: it is for REG and
 * nothing else, for exactly the joining fee, and the member's record says it was this payment. Then all of it was the joining fee.
 */
function oldFeeOnly(member, p, society) {
  const items = (p.items || []).map(String), fee = Number(society.regFee || 0), rec = member.regFee || {};
  return items.length === 1 && items[0] === 'REG' && fee > 0 && near(Number(p.amount), fee) && rec.status === 'paid' && !!p.no && rec.paymentNo === p.no;
}
/**
 * Where a payment confirmed before the app kept it put its money, when that is certain (rules.oldPlan), in the shape of p.applied.
 * oldFee: also when it was only the joining fee (oldFeeOnly). Here and not in rules.oldPlan, so the usual undo stays as it is.
 */
function oldApplied(member, p, calls, society, others, oldFee) {
  const levy = Number(society.levy || 0);
  if (oldFee && oldFeeOnly(member, p, society)) return { applied: { paid: ['REG'], short: {}, credit: 0, partBefore: {}, parts: { reg: r2(p.amount), contrib: 0, ahead: 0, extra: 0 } } };
  const a = rules.oldPlan(member, p, calls, levy, others);
  if (a.error) return { error: `${p.no} was confirmed before the app kept where its money went, and it cannot be worked out for certain. ${HAND}` };
  const byId = Object.fromEntries(calls.map((c) => [c.id, c])), left = r2(Number(p.amount) - a.credit);
  const contrib = Math.min(left, a.paid.reduce((t, id) => t + Number((byId[id] || {}).amount || levy), 0));
  return { applied: { ...a, partBefore: {}, parts: { reg: 0, contrib: r2(contrib), ahead: r2(a.credit), extra: r2(left - contrib) } } };
}

/** What p put on the joining fee, and what payments before it did: { take, before } or { error }. mine: the member's confirmed payments. */
function feeShare(member, p, mine) {
  const on = (q) => q.applied && ((q.applied.paid || []).includes('REG') || (q.applied.short || {}).REG != null);
  const take = r2((p.applied.parts || {}).reg), paid = (p.applied.paid || []).includes('REG');
  if (!paid && !(take > 0)) return { take: 0, before: 0 };
  const no = (why) => ({ error: `${p.no} paid towards the joining fee, but ${why}. ${HAND}` });
  const old = mine.find((q) => !q.applied && (q.items || []).map(String).includes('REG'));
  if (old) return no(`${old.no} was confirmed before the app kept where its money went`);
  const list = mine.filter((q) => q.no !== p.no && on(q) && r2((q.applied.parts || {}).reg) > 0);
  const later = list.find((q) => !(ms(q.decidedAt) < ms(p.decidedAt)));
  if (later) return { later: later.no };
  const before = r2(list.reduce((t, q) => t + Number(q.applied.parts.reg), 0)), fee = member.regFee || {};
  if (paid && (fee.status !== 'paid' || fee.paymentNo !== p.no)) return no('the member\'s record does not say it was this payment');
  if (paid && p.applied.partBefore && !near(r2(p.applied.partBefore.REG), before)) return no('the part paid before it does not match');
  if (!paid && (fee.status === 'paid' || !near(r2((member.part || {}).REG), r2(before + take)))) return no('the member\'s record does not match the payments');
  return { take, before, paid };
}

/**
 * The plan. member: with the whole credit history as creditLog (credits.mergeHistory)   p: the payment   calls: every contribution
 * others: the member's other payments   society: { levy, regFee, regFeeLive, regDays }   at: the day it is made
 * oldFee: an old payment that was only the joining fee may be reversed too (2.117.0): people only, never Claude's undoCounted, so off unless asked
 * Returns { ok, steps: [plain sentences], member: { before, after }, refuse, owed: [contributions owed again], closed: [those of them that are
 * closed: kept owing], notes: [the lines for the credit history], took, holds }. refuse: why it cannot be done here ('' when ok); then
 * after is the member as it is. Changes nothing it was given.
 */
export function reversePlan(member, p, calls = [], others = [], society = {}, { at = new Date(), oldFee = false } = {}) {
  const stop = (why) => ({ ok: false, refuse: why, steps: [], member: { before: member, after: member }, owed: [], closed: [], notes: [], took: 0, holds: [] });
  if (!member || !p) return stop('Payment not found.');
  if (p.status !== 'confirmed') return stop('Only a confirmed payment can be reversed.');
  if (p.bp !== member.bp) return stop(`${p.no} is not this member's payment.`);
  const no = p.no, levy = Number(society.levy || 0), byId = Object.fromEntries((calls || []).map((c) => [c.id, c]));
  const held = inGroup(p, 'undo it') || topUpHold(no, others, 'reverse');
  if (held) return stop(held);
  if (rules.helpsGiven(p).length) return stop(`Help to finish was given from it (${rules.helpWords(rules.helpsGiven(p))}). That money is with the family. ${HAND}`);
  const early = earlyUndoBlock(member, no);
  if (early) return stop(early);
  if (member.refund && !member.refund.paidAt) return stop('A refund of this member\'s money paid ahead is filled in but not paid. Pay it or take it away first.');

  let ap = p.applied;
  if (!ap) { const o = oldApplied(member, p, calls, society, others, oldFee); if (o.error) return stop(o.error); ap = o.applied; }
  const parts = ap.parts || {}, put = ['reg', 'contrib', 'ahead', 'extra'].reduce((t, k) => t + Number(parts[k] || 0), 0);
  if (!near(r2(put), r2(p.amount))) return stop(`${no} is ${rand(p.amount)}, but the app kept where ${rand(r2(put))} of it went. ${HAND}`);
  const me = { ...p, applied: ap }, mine = [me, ...(others || []).filter((q) => q && q.no !== no && q.bp === p.bp && q.status === 'confirmed')];
  const laterStop = (q, what) => stop(`${q} was confirmed after ${no} and also went towards ${what}. Reverse ${q} first, then ${no}.`);

  const m = { ...member, calls: { ...(member.calls || {}) }, part: { ...(member.part || {}) }, partBeforeCredit: { ...(member.partBeforeCredit || {}) } };
  let credit = r2(member.credit);
  const steps = [], owed = [], notes = [], history = member.creditLog || [], used = creditUsed(history);
  const amounts = Object.fromEntries((calls || []).map((c) => [c.id, Number(c.amount || levy || 0)]));
  const put0 = (id, v) => { if (v > 0) m.part[id] = v; else delete m.part[id]; };
  const stays = (v) => (v > 0 ? ` ${rand(v)} paid before it still counts.` : '');
  const shut = (id) => (byId[id].open === false && member.status === 'active' ? ' (closed: kept owing)' : '');
  /** Contribution id is owed again, and the money paid ahead that was used for it comes back. */
  const giveBack = (id, amount) => {
    credit = r2(credit + amount); delete m.partBeforeCredit[id];
    notes.push({ amount, reason: `${id} owed again: it was paid from ${no}, now undone`, ref: no });
  };

  // The joining fee.
  const fee = feeShare(member, me, mine);
  if (fee.error) return stop(fee.error);
  if (fee.later) return laterStop(fee.later, 'the joining fee');
  if (fee.take > 0 || fee.paid) {
    put0('REG', fee.before);
    if (fee.paid) {
      const { paymentNo: _no, paidAt: _at, due: _due, ...rest } = member.regFee, due = rules.regDueFrom(society, ms(at));
      m.regFee = { ...rest, status: 'unpaid', ...(due ? { due } : {}) };
      steps.push(`The joining fee is owed again.${stays(fee.before)}${due ? ` The ${Math.max(1, Number(society.regDays || 7))} days to pay it start again on the day this is approved.` : ''}`);
    } else steps.push(`${rand(fee.take)} comes off what was paid towards the joining fee.${stays(fee.before)}`);
  }

  // Each contribution it put money on: only its own share comes off.
  const ids = [...new Set([...(ap.paid || []), ...Object.keys(ap.short || {})])].filter((x) => x !== 'REG').sort();
  for (const id of ids) {
    if (!isCall(id) || !byId[id]) return stop(`${no} paid ${id}, which was not found. ${HAND}`);
    const s = sharesOf(member, id, amounts[id], mine, { amounts, used: used[id] || 0 });
    if (s.error) return stop(`What ${no} paid for ${id} cannot be worked out for certain: ${s.error}. ${HAND}`);
    const k = s.pays.findIndex((x) => x.no === no);
    if (k < 0) continue; // its money ran out before this one
    if (k < s.pays.length - 1) return laterStop(s.pays[k + 1].no, id);
    const before = r2(s.pays.slice(0, k).reduce((t, x) => t + x.amount, 0)), how = m.calls[id];
    put0(id, before);
    if (!how) { steps.push(`${rand(s.pays[k].amount)} comes off what was paid towards ${id}.${stays(before)}`); continue; }
    delete m.calls[id]; owed.push(id);
    steps.push(`${id} is owed again${shut(id)}.${stays(before)}`);
    if (how === 'credit') { giveBack(id, s.credit); steps.push(`The ${rand(s.credit)} of money paid ahead that finished ${id} goes back to money paid ahead.`); }
  }

  // What it added to money paid ahead, and then the contributions paid from that money since, newest first.
  const took = r2(ap.credit);
  if (took > 0) {
    credit = r2(credit - took);
    notes.push({ amount: -took, reason: '', ref: no }); // the reason is filled in with why (adminreverse.js)
    steps.push(`${rand(took)} comes off money paid ahead.`);
  }
  if (credit < 0) {
    // Only since it was last confirmed: a payment undone before, re-opened and confirmed again has the lines of that time too.
    const again = Math.max(0, ...history.filter((e) => String(e.ref || '') === no && /^Undone: /.test(String(e.reason || ''))).map((e) => ms(e.at)));
    const gave = history.filter((e) => Number(e.amount) > 0 && ms(e.at) >= again && !/ owed again:/.test(String(e.reason || '')) && (String(e.ref || '') === no || String(e.reason || '').includes(`${no})`)));
    if (!gave.length) return stop(`The money ${no} paid ahead was used, and the credit history does not show when it was added. ${HAND}`);
    const from = Math.min(...gave.map((e) => ms(e.at)));
    const last = (id) => Math.max(0, ...history.filter((e) => e.reason === `Used for ${id}`).map((e) => ms(e.at)));
    const since = Object.keys(m.calls).filter((id) => m.calls[id] === 'credit' && byId[id]).map((id) => ({ id, when: last(id) })).filter((x) => x.when >= from && x.when > 0)
      .sort((a, b) => b.when - a.when || ms(byId[b.id].openedAt) - ms(byId[a.id].openedAt) || b.id.localeCompare(a.id));
    for (const { id } of since) {
      if (credit >= 0) break;
      const s = sharesOf(member, id, amounts[id], mine, { amounts, used: used[id] || 0 });
      if (s.error) return stop(`What was paid for ${id} from money paid ahead cannot be worked out for certain: ${s.error}. ${HAND}`);
      const before = r2((m.partBeforeCredit || {})[id]);
      delete m.calls[id]; owed.push(id); put0(id, before); giveBack(id, s.credit);
      steps.push(`${id} was paid from that money: it is owed again${shut(id)}, and its ${rand(s.credit)} goes back to money paid ahead.${stays(before)}`);
    }
    if (credit < 0) {
      const help = history.some((e) => /^(?:Help to finish L-\d+|Kept for Help to finish)/.test(String(e.reason || '')) && ms(e.at) >= from);
      return stop(help ? `Help to finish was given from it: ${rand(-credit)} of the money it paid ahead went to a family. ${HAND}`
        : `${rand(-credit)} of the money ${no} paid ahead is no longer there, and the app cannot tell where it went. ${HAND}`);
    }
  }
  m.credit = credit;

  // A closed contribution stays owed by an active member (as adminclosedundo.js keeps it).
  const closed = owed.filter((id) => byId[id].open === false);
  if (member.status === 'active') for (const id of closed) {
    const c = byId[id], due = rules.callDue(c);
    m.arrears = { ...(m.arrears || {}), [id]: { amount: r2(amounts[id]), person: c.person || '', openedAt: c.openedAt || null, due: due ? new Date(due) : null, closedAt: c.closedAt || at, undone: no } };
  }
  for (const k of ['part', 'partBeforeCredit']) if (!has(m[k])) delete m[k];
  // A hold that ended because this money paid a contribution is on again from its first day, as after any undo (rules.holdBack).
  if (member.onHold) m.onHold = { ...member.onHold };
  const holds = rules.holdBack(m, owed, no, at).map((h) => ({ callId: h.callId, since: h.since }));
  for (const h of holds) steps.push(`Support is on hold again for ${h.callId}, from ${rules.saShort(ms(h.since), true)}.`);
  if (!steps.length) steps.push('Nothing on the member\'s record changes.');
  steps.push(`${rand(p.amount)} comes out of the money record with a new entry. The first entry stays.`);
  return { ok: true, refuse: '', steps, member: { before: member, after: m }, owed, closed, notes, took, holds };
}
