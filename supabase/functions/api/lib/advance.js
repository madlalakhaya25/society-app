// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Contributions paid in advance: who contributed to each call (paid directly or covered from advance),
// and the advance pot (received, used, left, to be returned). Pure functions, so they can be tested with made-up data.
import * as rules from './rules.js';

const r2 = (n) => Math.round(n * 100) / 100;
const day = (v) => { const t = rules.toMs(v); return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : ''; }; // South African date (UTC+2)
const isAdv = (reason) => /^Paid .* in advance/.test(String(reason || ''));
const isUsed = (reason) => /^Used for /.test(String(reason || ''));
/** 2.55.0, help to finish (boost.js): credit a member gave a family, and credit given back to a helper after late members paid. */
const isHelp = (reason) => /^Help to finish L-\d+/.test(String(reason || ''));
const isHelpBack = (reason) => /^Given back: help to finish L-\d+/.test(String(reason || ''));
/** 2.55.8: early help kept for Help to finish, used for a family, or given back (earlyrules.js): apart from money paid ahead. */
const isEarly = (reason) => /^(?:Kept for Help to finish|Early help (?:used|back to money paid ahead|mark removed)) \(P-\d+\)$/.test(String(reason || ''));
/**
 * 2.41.0: a line that gives back credit that had been used for a contribution: "L-0002 owed again: it was paid from P-…, now undone"
 * (the app, after an undo) and an admin's "Correction: L-0001 put back to unpaid; it had been paid from credit …". Each reverses a
 * "Used for" line, so it is counted as one (the use is taken back), not as credit an admin added. Before, the pot's "Held now" came
 * out R75 too high for each such member (the owner saw "a difference of R600"). 2.76.0: and "L-… was stopped: paid ahead again", the credit
 * used for a contribution two full admins stopped (callstoprules.js). Returns the contribution, or ''.
 */
export const USE_BACK = /^(?:Correction:\s*)?(L-\d+) (?:owed again\b|was stopped\b|put back to unpaid\b.*\bpaid from credit\b)/i;
export const useBackOf = (reason) => { const m = USE_BACK.exec(String(reason || '')); return m ? m[1].toUpperCase() : ''; };

/** 2.22.4: what a member had part-paid towards a contribution before credit paid the rest (rules.payFromCredit), or 0. */
const partFirst = (m, id) => Math.max(0, Number((m.partBeforeCredit || {})[id] || 0));
/** The last "Used for L-…" line in a member's credit history: credit can pay a contribution again after an undo. */
const lastUsed = (m, id) => (m.creditLog || []).filter((e) => String(e.reason || '') === `Used for ${id}`).pop();

/** Today's date in South Africa. */
export const saToday = (now = Date.now()) => new Date(now + 2 * 36e5).toISOString().slice(0, 10);

/**
 *   members:  member documents      calls: call documents      payments: confirmed payments ({ bp, k, amount, paidOn, decidedAt })
 *   levy: the contribution amount   today: 'YYYY-MM-DD'   society: { regFee, regFeeLive } (who owes a call)
 * Money in the pot: received (paid ahead by members, added by admins, less what admins took off) - used on calls = still held.
 * Members who left have their credit shown separately: it is returned to them, not counted as available.
 * Who owes a call: active members who have paid the registration fee (when the fee is in use), also those who joined after it opened, but not those who joined after it was due.
 */
export function owesCall(member, call, society = {}) {
  return member.status === 'active' && !call.stopped && rules.joinedInTime(member, call) && (!rules.feeInUse(society) || rules.regPaid(member));
}
export function advanceFigures({ members, calls, payments, levy, today, society = {} }) {
  levy = Number(levy || 0);
  let receivedMember = 0, receivedAdmin = 0, removed = 0, creditAll = 0, left = 0, leftReturn = 0, helped = 0, helpBack = 0, early = 0;
  const holders = [], returning = [], per = {};
  for (const m of members) {
    const c = Number(m.credit || 0);
    creditAll += c;
    const who = { bp: m.bp, name: `${m.name || ''} ${m.surname || ''}`.trim(), credit: c };
    if (m.status === 'left') { if (c > 0) { leftReturn += c; returning.push(who); } } else if (c > 0) {
      left += c; holders.push({ ...who, whole: levy > 0 ? Math.floor(c / levy) : 0, rest: levy > 0 ? r2(c % levy) : c });
    }
    for (const e of m.creditLog || []) {
      const a = Number(e.amount || 0), why = e.reason;
      if (isUsed(why)) continue;
      if (a > 0 && useBackOf(why)) continue; // 2.41.0: the use taken back (the call is then not 'credit', so nothing was counted as used)
      if (isHelp(why)) { helped -= a; continue; } // 2.55.0: given to a family (a negative line)
      if (isHelpBack(why)) { helpBack += a; continue; }
      if (isEarly(why)) { early -= a; continue; } // 2.55.8: kept (a negative line) less what came back to be used or given back
      if (a > 0) { if (isAdv(why)) receivedMember += a; else receivedAdmin += a; } else removed += -a;
    }
    for (const [id, how] of Object.entries(m.calls || {})) {
      per[id] = per[id] || { paid: 0, fromCredit: 0, partFirst: 0 };
      if (how === 'credit') { per[id].fromCredit += 1; per[id].partFirst += partFirst(m, id); } else if (how === 'paid') per[id].paid += 1;
    }
  }
  const callList = calls.map((c) => {
    const p = per[c.id] || { paid: 0, fromCredit: 0 };
    let liable = 0, paidLiable = 0, creditLiable = 0;
    for (const m of members) {
      if (!owesCall(m, c, society)) continue;
      liable += 1;
      const how = (m.calls || {})[c.id];
      if (how === 'paid') paidLiable += 1; else if (how === 'credit') creditLiable += 1;
    }
    const covered = p.paid + p.fromCredit;
    // Credit used: the amount for each member it paid, less any part payment made before credit paid the rest (2.22.4).
    const usedAmount = r2(p.fromCredit * Number(c.amount || 0) - (p.partFirst || 0));
    return { id: c.id, amount: Number(c.amount || 0), open: !!c.open, ...(c.stopped ? { stopped: true } : {}), person: c.person || '', openedOn: day(c.openedAt), paid: p.paid, fromCredit: p.fromCredit, usedAmount, covered,
      liable, paidLiable, creditLiable, notYet: liable - paidLiable - creditLiable, others: covered - paidLiable - creditLiable };
  }).sort((a, b) => (a.id < b.id ? -1 : 1));
  const used = r2(callList.reduce((t, c) => t + c.usedAmount, 0));
  holders.sort((a, b) => b.credit - a.credit || (a.bp < b.bp ? -1 : 1));
  returning.sort((a, b) => (a.bp < b.bp ? -1 : 1));
  const expected = r2(receivedMember + receivedAdmin + helpBack - removed - helped - early - used);

  // Today: who paid today (by payment date), new advances today, and credit used today (the real date when it was logged, else worked out).
  const advDays = {};
  for (const p of payments) if (p.k === 'A') (advDays[p.bp] = advDays[p.bp] || []).push(String(p.decidedOn || p.paidOn || ''));
  const usedToday = { n: 0, amount: 0 };
  const callById = Object.fromEntries(callList.map((c) => [c.id, c]));
  for (const m of members) {
    for (const [id, how] of Object.entries(m.calls || {})) {
      if (how !== 'credit' || !callById[id]) continue;
      const logged = lastUsed(m, id);
      let d = logged ? day(logged.at) : '';
      if (!d) {
        const opened = callById[id].openedOn, ds = (advDays[m.bp] || []).filter(Boolean).sort();
        d = ds.some((x) => x <= opened) || !ds.length ? opened : (ds.find((x) => x >= opened) || opened);
      }
      if (d === today) { usedToday.n += 1; usedToday.amount += callById[id].amount - partFirst(m, id); }
    }
  }
  const direct = new Set(), advance = { n: 0, amount: 0 };
  let directAmount = 0;
  for (const p of payments) {
    if (p.paidOn !== today) continue;
    if (p.k === 'L') { direct.add(p.bp); directAmount += Number(p.amount || 0); } else if (p.k === 'A') { advance.n += levy > 0 ? Math.round(p.amount / levy) : 1; advance.amount += Number(p.amount || 0); }
  }
  return {
    levy,
    pot: {
      receivedMember: r2(receivedMember), receivedAdmin: r2(receivedAdmin), removed: r2(removed), helped: r2(helped), helpBack: r2(helpBack), early: r2(early), used, left: r2(left), leftReturn: r2(leftReturn),
      whole: holders.reduce((t, h) => t + h.whole, 0), rest: r2(holders.reduce((t, h) => t + h.rest, 0)), holders: holders.length, returning: returning.length,
      balanced: Math.abs(expected - creditAll) < 0.01, expected, creditAll: r2(creditAll),
    },
    holders, returning, calls: callList,
    today: { date: today, paidDirect: direct.size, paidDirectAmount: r2(directAmount), fromAdvance: usedToday.n, fromAdvanceAmount: usedToday.amount, newAdvance: advance.n, newAdvanceAmount: r2(advance.amount), contributed: direct.size + usedToday.n },
  };
}

/**
 * 2.47.0, Boost planning (on Money; it was on This week, where it also counted members on hold): what each open contribution is
 * short of what a family can receive, and an equal share each if every active member who is not on hold gave a little extra. An
 * estimate for the admins only: nothing is asked and nothing is recorded. Collected is counted as the payout counts it (members
 * marked paid, by a payment or from credit, times the amount).
 * Returns { asked (active, joining fee paid, not on hold), limit, open: [{ id, collected, short, share (rands and cents, up; null with nobody to ask) }] }.
 */
export function boostPlan({ members = [], calls = [], society = {} } = {}) {
  const limit = Number(society.payout || 15000);
  const asked = members.filter((m) => m && m.status === 'active' && !m.onHold && (!rules.feeInUse(society) || rules.regPaid(m))).length;
  const open = calls.filter((c) => c && c.open).sort((a, b) => (a.id < b.id ? -1 : 1)).map((c) => {
    const collected = r2(members.filter((m) => m && (m.calls || {})[c.id]).length * Number(c.amount || 0)), short = Math.max(0, r2(limit - collected));
    return { id: c.id, collected, short, share: asked ? Math.ceil(Math.round(short * 100) / asked) / 100 : null };
  });
  return { asked, limit, open };
}
