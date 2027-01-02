// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.31.0, the checks and controls release: the nightly money check (the owner's decision of 19 December 2026). Every night, after
// the hold check (daily.js), the app checks that its money records agree with each other, saves the result in stats/moneyCheck,
// writes one line in the activity log, and full admins see one line about it on To do (red when a check failed), which opens a page
// listing each failed check with its numbers. A full admin can also run it now (adminMoneyCheck, at most every 5 minutes).
// Only counts and record numbers (payments P-…, contributions L-…, requests C-…, members BP-…, ledger entries) are kept or shown:
// never a name, and never the text of a bank line (it can have a name in it). Nothing is changed: it only reads (every record,
// page by page, ledger.allData; a read that cannot get every row fails loudly). One check that cannot run is recorded as
// "could not check" and the others still run.
//   ledger     the money ledger matches confirmed payments, payouts, other money and refunds (ledger.ledgerCheck)
//   credit     each member's credit is what its whole credit history adds up to, and money paid ahead is in that history (I1)
//   calls      a contribution marked paid has a confirmed payment that paid it; "from credit" has credit used for it (I2)
//   fee        a joining fee marked paid has a confirmed payment (I3)
//   collected  what each contribution collected (as the payout counts it) is the money payments and credit put towards it (I4)
//   paidOut    2.55.13: no family received more than what its contribution collected now, with what members gave (help to finish) and the
//              pot's help, and never more than the limit (R15,000): an undo after the family was paid shows here until it is put right
//   parts      2.55.13: each member's part payments (money kept towards a contribution not paid in full) are what their confirmed
//              payments left (rules.partsFromPayments, the same rule as the repair adminRecountParts), and none is kept for one paid
//   statement  over the last bank statement saved, ledger in less out is the bank's closing less opening balance, within R50 (I5);
//              2.103.0: what the bank has more and what the app has more are each R50 or less, so money both ways never hides itself (2.127.0:
//              with its lines saved, only that: the same rule as closing the month; what is explained is said in the note);
//              2.56.0: with its lines saved, what makes up the gap in the groups of Bank vs app (bankgap.js), the screen's own function
//   bank       a confirmed payment (not cash to an admin) paid 3 days ago or more, in a statement's dates, has a bank line (I6)
//   twoOpen    one support request never has two contributions open
//   stopped    2.76.0: a contribution two full admins stopped (callstop.js) has nothing left on any member or payment, and all of it went back
//   outside    2.103.0: no record was changed outside the app in the last 7 days (the database keeps a list: migration 20261227160000)
//   backup     2.103.0: the owner's nightly backup ran in the last 36 hours (slipstore.js backupAge, as To do's own row)
//   robotLines bank lines Claude saved as dealt with without a payment (each has a reason from a fixed list; a person looks at them)
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { readCredits, withFullCredit } from './credits.js';
import { earlyProblems } from './earlyrules.js';
import { isCash, bankLineNos, seenCounts, seenPending, MOVED_LINE } from './banked.js';
import { ROBOT_LINE_REASONS } from './robotlines.js';
import { useBackOf } from './advance.js';
import { outState, refundsOf } from './moneyout.js';
import { lineRest, probableLine } from './bankexplain.js';
import { caseIndex, caseOf } from './moneycases.js';
import { familyMoney, paidSoFar } from './parts.js';
import { bankGap, groupLines, headline, sidesWords } from './bankgap.js';
import { span, movedSides } from './closemonth.js'; // 2.107.0
import { backupAge } from './slipstore.js';
import { memoryMap } from './payers.js';
import { depositKeys, depositIds, rands, handTied } from './banklines.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
import { recordFault } from './errlog.js'; // 2.64.0: a read the night check could not make is a fault too
import { cashFeeSync } from './admincashfee.js'; // 2.100.0: the cash deposit fees, before the checks
import { isDepositMethod } from './depositmatch.js'; // 2.75.0: a cash deposit is named as one

/**
 * 2.56.0: Bank vs app for a saved statement whose lines were kept (bankStatements, bankLines), or null (a statement saved before
 * 2.56.0, or records not read): the same function and the same records as the screen (adminbankgap.js).
 */
export function statementGap(d, s) {
  const rec = (d.bankStatements || []).find((x) => x && x.id === `${s.from}_${s.to}`);
  if (!rec || !Array.isArray(d.bankLines)) return null;
  const byKey = new Map(d.bankLines.map((l) => [l.key, l])), lines = (rec.keys || []).map((k) => byKey.get(k)).filter(Boolean);
  const ids = d.depositIds instanceof Map ? d.depositIds : new Map();
  return bankGap({ statement: { id: rec.id, from: s.from, to: s.to, opening: s.opening, closing: s.closing }, lines, entries: d.ledger || [], payments: d.payments || [],
    requests: d.requests || [], others: d.others || [], ties: d.statementLines || [], deposits: d.deposits || [], depositKey: depositKeys(d.deposits || [], d.bankLines, ids),
    outLines: d.bankOut || [], members: d.members || [], payers: d.payers || [], noAuto: new Set(d.bankLines.filter((l) => l.noAuto).map((l) => l.key)),
    // 2.59.0: the members (names, cellphone numbers) and the payer memory for the matching, as the screen has them (adminbankgap.js).
    people: (d.members || []).filter((m) => m && m.bp).map((m) => ({ bp: m.bp, n: m.name || '', s: m.surname || '', c: m.cell || '' })), memory: memoryMap(d.payerMemory || []),
    handLines: d.bankLines.filter(handTied) }); // 2.85.0: lines tied to money added by hand
}

const c2 = ledger.cents;
/** The most numbers kept for one check (the count says how many there are in all). */
export const MAX_ITEMS = 50;
/** I5: how far apart the ledger and the bank may be over a statement (the owner's figure). */
export const STATEMENT_GAP = 50;
/**
 * 2.103.0: a change made outside the app stays on the check for this many days. Not "since the last check": an admin who taps Run it now
 * would take it off the list before anyone else saw it.
 */
export const OUTSIDE_DAYS = 7;
/** I6: a payment paid this many days ago or more should be on a bank statement by now. */
export const BANK_DAYS = 3;
/** A full admin can run it again after this long. */
export const RUN_AGAIN_MS = 5 * 60e3;
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
/** "2026-12-27 at 14:05", South African time. */
const saTime = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 16).replace('T', ' at ');
const R = (n) => rand(c2(n)); // 2.58.0: as on every page

/** The contributions a confirmed payment paid in full (applied, since 2.22) or, for an older payment, the items it was for. */
const paidBy = (p) => (p && p.applied && Array.isArray(p.applied.paid) ? p.applied.paid : (p && p.items) || []);
/**
 * Credit used for each contribution, net (less credit given back when it was owed again), from a member's whole history. 2.38.0:
 * exported for the repair of a missing "Used for" line (usedline.js), so it counts exactly as this check does.
 */
export function creditUsed(history) {
  const out = {};
  for (const e of history || []) {
    const why = String(e.reason || ''), a = c2(e.amount);
    // 2.41.0: an admin's "Correction: L-… put back to unpaid; it had been paid from credit …" gives the use back too (advance.js).
    const used = /^Used for (L-\d+)$/.exec(why), back = useBackOf(why);
    if (used) out[used[1]] = c2((out[used[1]] || 0) - a);
    else if (back && a > 0) out[back] = c2((out[back] || 0) - a);
  }
  return out;
}
const byBp = (payments) => { const o = new Map(); for (const p of payments || []) if (p && p.status === 'confirmed') (o.get(p.bp) || o.set(p.bp, []).get(p.bp)).push(p); return o; };

/**
 * I6, the rule of "Confirmed payments seen in the bank" (pure): confirmed payments, not cash to an admin, paid inside the saved
 * statements' dates and at least BANK_DAYS ago, with no bank line (a deposit or statement line tied to them), no "seen on
 * statement" mark and no line a person saved for them (pay-P-…; Claude's do not count; 2.72.3: nor Claude's "seen" marks until a person
 * confirms them). 2.40.0: shared with the robot's bank queue
 * (adminrobot.js adminRobotBankQueue), so the robot reads exactly the slips on this list. data: { payments, deposits,
 * statementLines, statements }. Returns { payments (by number), none: true when no statement is saved }.
 */
export function notSeenInBank(d, now = Date.now()) {
  const ss = (d.statements || []).filter((x) => x && x.from && x.to);
  if (!ss.length) return { payments: [], none: true };
  const from = ss.map((x) => x.from).sort()[0], to = ss.map((x) => x.to).sort().pop(), until = saDay(now - BANK_DAYS * 864e5);
  const lines = d.statementLines || [];
  const lineNos = bankLineNos(d.deposits || [], lines);
  // A person saved the app payment as dealt with in the bank statement check (key pay-P-…): they looked at it. Claude's do not count.
  const looked = new Set(lines.filter((l) => l && !l.robot && /^pay-P-\d+$/.test(String(l.key || ''))).map((l) => String(l.key).slice(4)));
  const payments = (d.payments || []).filter((p) => p && p.status === 'confirmed' && !isCash(p) && p.paidOn && p.paidOn >= from && p.paidOn <= to && p.paidOn <= until
    && !lineNos.has(p.no) && !seenCounts(p.seenOnStatement) && !looked.has(p.no)).sort((a, b) => (a.no < b.no ? -1 : 1));
  return { payments, none: false };
}

/** The checks, each a pure function of the records it needs (tested with made-up data that breaks each one). */
export const CHECKS = [
  {
    id: 'ledger', title: 'The money ledger matches payments, payouts, other money and refunds', needs: ['ledger', 'payments', 'requests', 'others', 'members', 'outBookings'],
    run: (d) => {
      const c = ledger.ledgerCheck(d.ledger, d.payments, d.requests, { others: d.others, members: d.members, bookings: d.outBookings });
      return [...c.missing.map((x) => `${x}: no ledger entry`), ...c.wrong.map((x) => `${x}: the amount is not the same as the record`), ...c.extra.map((x) => `${x}: a ledger entry with no record behind it`)];
    },
  },
  {
    id: 'credit', title: "Each member's credit adds up", needs: ['members', 'payments'],
    run: (d) => {
      const out = [], m2 = new Map(d.members.map((m) => [m.bp, m]));
      for (const m of d.members) {
        const sum = c2((m.creditLog || []).reduce((t, e) => t + c2(e.amount), 0)), have = c2(m.credit);
        if (Math.abs(sum - have) > 0.009) out.push(`${m.bp}: credit ${R(have)}, its credit history adds up to ${R(sum)}`);
      }
      for (const p of d.payments) {
        if (!p || p.status !== 'confirmed' || !p.applied || !(Number(p.applied.credit) > 0)) continue;
        const m = m2.get(p.bp);
        const has = m && (m.creditLog || []).some((e) => c2(e.amount) > 0 && (String(e.ref || '') === p.no || String(e.payNo || '') === p.no || String(e.reason || '').includes(`${p.no})`)));
        if (!has) out.push(`${p.no}: ${R(p.applied.credit)} paid ahead is not in ${p.bp}'s credit history`);
      }
      return out;
    },
  },
  {
    id: 'calls', title: 'Contributions marked paid have the money behind them', needs: ['members', 'payments'],
    run: (d) => {
      const out = [], conf = byBp(d.payments), m2 = new Map(d.members.map((m) => [m.bp, m]));
      for (const m of d.members) {
        const mine = conf.get(m.bp) || [], used = creditUsed(m.creditLog);
        for (const [id, how] of Object.entries(m.calls || {})) {
          if (!/^L-\d+$/.test(id)) continue;
          if (how === 'credit') { if (!(used[id] > 0.009)) out.push(`${m.bp} ${id}: marked paid from credit, but no credit was used for it`); }
          else if (!mine.some((p) => paidBy(p).includes(id))) out.push(`${m.bp} ${id}: marked paid, but no confirmed payment paid it`);
        }
        for (const [id, amt] of Object.entries(used)) if (amt > 0.009 && !(m.calls || {})[id]) out.push(`${m.bp} ${id}: ${R(amt)} credit was used for it, but it is not marked paid`);
      }
      for (const p of d.payments) {
        if (!p || p.status !== 'confirmed' || !p.applied) continue;
        const m = m2.get(p.bp);
        for (const id of p.applied.paid || []) if (/^L-\d+$/.test(id) && !(m && (m.calls || {})[id])) out.push(`${p.no}: paid ${id}, but ${p.bp} does not show it as paid`);
      }
      return out;
    },
  },
  {
    id: 'fee', title: 'Joining fees marked paid have a confirmed payment', needs: ['members', 'payments', 'society'],
    run: (d) => {
      if (!(Number(d.society.regFee || 0) > 0)) return [];
      const out = [], conf = byBp(d.payments), all = new Map(d.payments.map((p) => [p.no, p])), m2 = new Map(d.members.map((m) => [m.bp, m]));
      for (const m of d.members) {
        if (!rules.regPaid(m)) continue;
        const no = String((m.regFee || {}).paymentNo || ''), p = no ? all.get(no) : null;
        if (p ? p.status !== 'confirmed' : !(conf.get(m.bp) || []).some((x) => paidBy(x).includes('REG'))) out.push(`${m.bp}: joining fee marked paid, but ${no ? `${no} is ${p ? String(p.status || 'not decided').replace(/-/g, ' ') : 'not found'}` : 'no confirmed payment paid it'}`);
      }
      for (const p of d.payments) if (p && p.status === 'confirmed' && p.applied && (p.applied.paid || []).includes('REG') && !(m2.get(p.bp) && rules.regPaid(m2.get(p.bp)))) out.push(`${p.no}: paid the joining fee, but ${p.bp} does not show it as paid`);
      return out;
    },
  },
  {
    id: 'collected', title: 'What each contribution collected matches the money for it', needs: ['members', 'payments', 'calls', 'society'],
    run: (d) => {
      const out = [], conf = d.payments.filter((p) => p && p.status === 'confirmed');
      for (const c of d.calls) {
        const id = c.id, amt = c2(c.amount || d.society.levy || 0);
        let counted = 0, money = 0;
        for (const m of d.members) {
          const how = (m.calls || {})[id];
          if (how) counted += 1;
          const used = creditUsed(m.creditLog)[id] || 0;
          if (used > 0.009) money = c2(money + used + (how === 'credit' ? Math.max(0, Number((m.partBeforeCredit || {})[id] || 0)) : 0));
        }
        money = c2(money + conf.filter((p) => paidBy(p).includes(id)).length * amt);
        const collected = c2(counted * amt);
        if (Math.abs(collected - money) > 0.009) out.push(`${id}: ${R(collected)} counted for the family, ${R(money)} from confirmed payments and credit`);
      }
      return out;
    },
  },
  {
    // 2.55.13 (the review of 23 December): a family is paid at most what was collected (and given) when it is paid; a payment undone after
    // that lowers what was collected, and nothing said so. What each family received in all (the request's total once paid, else its
    // parts so far) is compared with what its contribution has collected now (members marked paid × its amount, as the payout counts
    // it), with help to finish and the pot (parts.familyMoney: never above the limit).
    id: 'paidOut', title: 'No family was paid more than was collected', needs: ['requests', 'members', 'calls', 'society'],
    run: (d) => {
      const out = [], limit = Number(d.society.payout || 15000), byCall = new Map(d.calls.map((c) => [c.id, c])), counted = {};
      for (const m of d.members) for (const [id, how] of Object.entries(m.calls || {})) if (how) counted[id] = (counted[id] || 0) + 1;
      for (const r of d.requests || []) {
        const got = c2(r && r.status === 'paid' ? Number(r.paidAmount || 0) || paidSoFar(r) : paidSoFar(r));
        if (!(got > 0)) continue;
        const c = r.callId && byCall.get(r.callId);
        if (!c) { out.push(`${r.no}: the family received ${R(got)}, but its contribution is not found`); continue; }
        const collected = c2((counted[c.id] || 0) * Number(c.amount || d.society.levy || 0));
        const can = familyMoney({ collected, limit, top: r.potTop, boost: (r.boost || {}).given }), extra = can !== collected ? ' with help' : '';
        if (got > Math.min(can, limit) + 0.009) out.push(`${r.no} (${c.id}): the family received ${R(got)}, ${got > limit + 0.009 ? `more than the limit of ${R(limit)}` : `${R(c2(got - can))} more than the ${R(can)} collected${extra} now`}`);
      }
      return out;
    },
  },
  {
    // 2.55.13 (the review of 23 December): part payments (member.part) were never checked. The same rule as the repair (rules.
    // partsFromPayments, adminRecountParts): for each contribution not paid in full, the latest confirmed payment that left it short says
    // what was paid towards it. Only confirmed payments count (one undone by hand is left out), and a part kept for a contribution that
    // is paid is wrong too.
    id: 'parts', title: 'Part payments match confirmed payments', needs: ['members', 'payments', 'calls', 'society'],
    run: (d) => {
      const out = [], conf = byBp(d.payments), levy = Number(d.society.levy || 0), calls = d.calls.slice(), known = new Set(calls.map((c) => c.id));
      for (const m of d.members) {
        for (const [id, v] of Object.entries(m.part || {})) {
          if (!/^L-\d+$/.test(id) || !(Number(v) > 0.009)) continue;
          if (!known.has(id)) out.push(`${m.bp} ${id}: ${R(v)} kept as a part payment for a contribution that is not found`);
          else if ((m.calls || {})[id]) out.push(`${m.bp} ${id}: ${R(v)} kept as a part payment, but ${id} is paid`);
        }
        const k = rules.partsFromPayments(m, conf.get(m.bp) || [], calls, levy);
        for (const x of k.changes) out.push(`${m.bp} ${x.id}: ${R(x.was)} kept as a part payment, ${R(x.now)} by its confirmed payments (${x.from})`);
        for (const x of k.unsure) out.push(`${m.bp} ${x.id}: ${x.why}`);
      }
      return out;
    },
  },
  {
    id: 'statement', title: 'Bank and ledger: each side within R50', needs: ['ledger', 'statements'],
    // 2.41.0: with the saved money-out lines (bankOut) it also says how many are booked, and which are not yet in the ledger.
    // 2.42.1: lines that together make up one other money entry (booked by hand as one) count as already recorded, and are named.
    run: (d) => {
      const s = [...d.statements].filter((x) => x && x.from && x.to && x.opening != null && x.closing != null).sort((a, b) => (a.to < b.to ? 1 : -1))[0];
      if (!s) return { items: [], note: 'No bank statement with its balances saved yet.' };
      const net = c2(ledger.withCorrections(d.ledger).filter((e) => e.day >= s.from && e.day <= s.to).reduce((t, e) => t + (e.dir === 'out' ? -1 : 1) * c2(e.amount), 0));
      const bank = c2(Number(s.closing) - Number(s.opening)), gap = c2(bank - net);
      const out = d.bankOut ? outState(d.bankOut, { requests: d.requests || [], others: (d.others || []).concat(refundsOf(d.ledger)), from: s.from, to: s.to }) : null;
      const openTotal = out ? c2(out.open.reduce((t, p) => t + p.amount, 0)) : 0;
      const note = `Statement ${s.from} to ${s.to}.${out && out.total ? ` Money out in the bank: ${out.total} saved, ${out.booked} booked, ${out.payout} paid to families, ${out.other} other money already recorded, ${out.open.length} not in the ledger yet.` : ''}`
        + `${out && out.groups.length ? ` Already in the ledger as one entry each: ${out.groups.map((g) => `${g.no} ${R(g.amount)} (${g.lines} bank lines)`).join(', ')}.` : ''}`;
      const items = Math.abs(gap) > STATEMENT_GAP ? [`${s.from} to ${s.to}: the bank went ${bank < 0 ? 'down' : 'up'} ${R(Math.abs(bank))}, the ledger ${net < 0 ? 'down' : 'up'} ${R(Math.abs(net))}: ${R(Math.abs(gap))} apart`] : [];
      // 2.56.0: a statement whose lines were saved (Bank vs app) is explained by the same function as the screen (bankgap.js): one
      // item per group with something to do, numbers only. The R50 is still the owner's figure for when the check fails.
      const gapNow = statementGap(d, s);
      if (gapNow) {
        // 2.103.0: each side on its own (sides): R1,000 each way is R0 apart, and nothing said so. 2.127.0: one rule, the one that closing a month
        // asks (closestate.js closeBlock): red only when a side is over R50. What is explained or parked is said in the note and is not red any
        // more. Lines that were not saved (unsaved) can hide money both ways, so then the whole difference still counts, as with no lines at all.
        const lines = groupLines(gapNow), head = headline(gapNow), { sides } = gapNow, most = STATEMENT_GAP * 100;
        const over = sides.bankMore > most || sides.appMore > most, unsaved = gapNow.groups.some((g) => g.id === 'notSaved'), red = over || (unsaved && items.length > 0);
        const first = `${s.from} to ${s.to}: ${over ? sidesWords(sides) : `The lines of this statement were not all saved, and bank and app are ${rands(Math.abs(gapNow.apart))} apart`}. The bank went ${bank < 0 ? 'down' : 'up'} ${R(Math.abs(bank))}, the ledger ${net < 0 ? 'down' : 'up'} ${R(Math.abs(net))}.`;
        return { items: red ? [first, ...lines] : [], gap: gapNow.apart, sides, ...(unsaved ? { unsaved } : {}), note: `${note} Bank and app: ${head.text}${lines.length ? `, ${lines.length} ${lines.length === 1 ? 'group' : 'groups'} to fix` : ''}.` };
      }
      // 2.48.0: what is already known about the difference, so nobody looks for it twice.
      if (items.length && d.statementLines && d.payments && d.members) {
        const here = d.statementLines.filter((l) => l && l.d >= s.from && l.d <= s.to), spare = lineRest({ lines: here, payments: d.payments, members: d.members }).spare, left = [...spare.values()];
        const more = c2(left.reduce((t, v) => t + v, 0)), un = notSeenInBank(d, Date.now()).payments.filter((p) => p.paidOn >= s.from && p.paidOn <= s.to), unTotal = c2(un.reduce((t, p) => t + c2(p.amount), 0));
        if (left.length) items.push({ nos: here.filter((l) => spare.has(l.key)).flatMap((l) => l.payNos), text: `Known: ${left.length} bank ${left.length === 1 ? 'line has' : 'lines have'} ${R(more)} more than the payments and credit recorded from ${left.length === 1 ? 'it' : 'them'} (mostly R5 extra on a deposit)` });
        if (un.length) items.push({ nos: un.map((p) => p.no), text: `Known: ${un.length} confirmed ${un.length === 1 ? 'payment' : 'payments'} (${R(unTotal)}) not seen in the bank yet` });
      }
      if (items.length && out && out.open.length) items.push(`${out.open.length} money-out bank ${out.open.length === 1 ? 'line' : 'lines'} (${R(openTotal)}) not in the ledger yet: Fix the money, Money out`);
      return { items, note };
    },
  },
  {
    // 2.107.0 (WO-13): a closed month is locked (closemonth.js), but its numbers can still move: a payment confirmed later with a paid date in it
    // is never stopped, nor is a change made outside the app. So its two sides now are compared with the ones kept when it was closed.
    id: 'closed', title: 'Closed months have not changed', needs: ['ledger', 'bankStatements', 'bankLines', 'statementLines', 'deposits', 'payments'],
    run: (d) => {
      const closed = (d.bankStatements || []).filter((r) => r && r.closed && r.closed.sides).sort((a, b) => (a.from < b.from ? -1 : 1)), two = (s) => `${rands(s.bankMore)} and ${rands(s.appMore)}`;
      const items = closed.map((r) => ({ r, g: statementGap(d, r) })).filter(({ r, g }) => g && movedSides(r.closed.sides, g.sides))
        .map(({ r, g }) => `The month ${span(r)} was closed at ${two(r.closed.sides)}; now it is ${two(g.sides)}.`);
      return { items, note: closed.length ? `${closed.length} closed ${closed.length === 1 ? 'month' : 'months'}. The first amount is what the bank has more, the second what the app has more.` : 'No month is closed.' };
    },
  },
  {
    id: 'bank', title: 'Confirmed payments seen in the bank', needs: ['payments', 'deposits', 'statementLines', 'statements'],
    run: (d, now) => {
      const r = notSeenInBank(d, now);
      if (r.none) return { items: [], note: 'No bank statement saved yet.' };
      // 2.48.0: the ones whose money is probably on a line already saved are named with that line, first.
      const spare = d.members ? lineRest({ lines: d.statementLines, payments: d.payments, members: d.members }).spare : new Map();
      const rows = r.payments.map((p) => ({ p, at: probableLine(p, { lines: d.statementLines, payments: d.payments, spare }) }));
      const n = rows.filter((x) => x.at).length;
      return { items: [...rows.filter((x) => x.at), ...rows.filter((x) => !x.at)].map(({ p, at }) => `${p.no} ${R(p.amount)} paid ${p.paidOn}: ${at ? at.why : p.joinGroup ? `in the joining fees group ${p.joinGroup}: which deposit is its money is not known` : seenPending(p.seenOnStatement) ? 'Claude saw it on the statement; a person must confirm it' : isDepositMethod(p.method) ? 'cash deposit, confirmed but not seen in the bank (look on the slip\'s date for a cash line of this amount)' : 'confirmed but not seen in the bank'}`),
        note: n ? `${n} of ${rows.length} ${n === 1 ? 'is' : 'are'} probably on a bank line already saved.` : '' };
    },
  },
  {
    id: 'twoOpen', title: 'One contribution per support request', needs: ['calls'],
    run: (d) => {
      const by = {};
      for (const c of d.calls) if (c && c.open !== false && c.requestNo) (by[c.requestNo] = by[c.requestNo] || []).push(c.id);
      return Object.entries(by).filter(([, ids]) => ids.length > 1).map(([no, ids]) => `${no}: ${ids.sort().join(' and ')} are both open`);
    },
  },
  {
    // 2.76.0 (callstop.js): what members paid for a stopped contribution is money paid ahead, nobody owes it or is on hold for it, and
    // the help members gave went back. Each credit line for a payment moved is looked for by "credit" above.
    id: 'stopped', title: 'Nothing is left on a stopped contribution', needs: ['calls', 'members', 'payments', 'boosts'],
    run: (d) => {
      const out = [], on = { calls: 'still counted as paid', part: 'a part payment is still kept', partBeforeCredit: 'a part payment is still kept', arrears: 'still kept owing', extra: 'still has extra time' };
      for (const { id, stopped: s } of d.calls.filter((c) => c && c.stopped)) {
        if (!s.doneAt) out.push(`${id}: stopped, but not finished${(s.stuck || []).length ? ` for ${s.stuck.map((x) => x.bp).join(', ')}` : ''}`);
        for (const m of d.members) {
          for (const [k, why] of Object.entries(on)) if ((m[k] || {})[id] !== undefined) out.push(`${m.bp} ${id}: ${why}, but it was stopped`);
          if ([m.onHold, ...(m.holds || [])].some((h) => h && !h.void && rules.holdIds(h).includes(id))) out.push(`${m.bp} ${id}: a hold for it still counts, but it was stopped`);
        }
        for (const p of d.payments) if (p && p.status === 'confirmed' && p.applied && (p.applied.paid || []).includes(id)) out.push(`${p.no}: still says it paid ${id}, but it was stopped`);
        const b = (d.boosts || []).find((x) => x && x.callId === id);
        if (b) for (const [bp, g] of Object.entries(b.gifts || {})) if (Math.abs(c2(g && g.amount) - c2((b.back || {})[bp])) > 0.009) out.push(`${bp} ${b.no}: ${R(c2(g && g.amount))} help to finish was given, ${R(c2((b.back || {})[bp]))} went back`);
      }
      return out;
    },
  },
  {
    // 2.55.0, help to finish (boost.js): what members gave adds up on the family's side and in each member's credit history, and what
    // was given back is in the helpers' credit and never more than was given.
    id: 'boost', title: 'Help to finish adds up', needs: ['boosts', 'members', 'requests'],
    run: (d) => {
      const out = [], m2 = new Map(d.members.map((m) => [m.bp, m])), r2 = new Map((d.requests || []).map((r) => [r.no, r]));
      const lines = (m, why) => (m ? (m.creditLog || []).filter((e) => String(e.reason || '') === why) : []);
      const sum = (l) => c2(l.reduce((t, e) => t + c2(e.amount), 0));
      const known = new Set();
      for (const b of d.boosts || []) {
        const gifts = Object.entries(b.gifts || {}), given = c2(gifts.reduce((t, [, g]) => t + c2(g && g.amount), 0));
        // 2.118.0: help moved to or from another family (movehelp.js) has the same words with where to or from after them.
        const giftRe = `Help to finish ${b.callId} (${b.no})`, giftLines = (m) => (m ? (m.creditLog || []).filter((e) => e.reason === giftRe || (MOVED_LINE.test(String(e.reason || '')) && e.reason.startsWith(`${giftRe}, moved `))) : []), backRe = `Given back: help to finish ${b.callId} (${b.no})`;
        known.add(`${b.callId} (${b.no})`);
        if (Math.abs(given - c2(b.given)) > 0.009) out.push(`${b.no}: ${R(c2(b.given))} given, its gifts add up to ${R(given)}`);
        const r = r2.get(b.no);
        if (r && !b.callStopped && Math.abs(c2((r.boost || {}).given) - c2(b.given)) > 0.009) out.push(`${b.no}: the request says ${R(c2((r.boost || {}).given))} given, help to finish says ${R(c2(b.given))}`);
        for (const [bp, g] of gifts) {
          const got = -sum(giftLines(m2.get(bp)));
          if (Math.abs(got - c2(g && g.amount)) > 0.009) out.push(`${bp} ${b.no}: gave ${R(c2(g && g.amount))}, the credit history shows ${R(got)}`);
        }
        for (const m of d.members) {
          const back = c2(sum(lines(m, backRe)) + sum(lines(m, `${backRe}, contribution stopped`))), want = c2((b.back || {})[m.bp]);
          if (Math.abs(back - want) > 0.009) out.push(`${m.bp} ${b.no}: ${R(want)} given back, the credit history shows ${R(back)}`);
          // 2.62.0: a gift taken back when its payment was undone has its line the other way: only what is left over counts.
          if (!(b.gifts || {})[m.bp] && Math.abs(sum(giftLines(m))) > 0.009) out.push(`${m.bp} ${b.no}: a gift in the credit history that help to finish does not have`);
        }
        const back = c2(Object.values(b.back || {}).reduce((t, a) => t + c2(a), 0));
        if (back > given + 0.009) out.push(`${b.no}: ${R(back)} given back, more than the ${R(given)} given`);
      }
      // 2.118.0: what was moved away from one family is what came to another, for each member and each approved move.
      const moved = {}, move = (bp, x, a) => { const k = `${bp} ${x.fix || ''}`; moved[k] = c2((moved[k] || 0) + a); };
      for (const b of d.boosts || []) for (const [bp, g] of Object.entries(b.gifts || {})) {
        for (const x of (g && g.out) || []) move(bp, x, -c2(x.amount));
        for (const x of ((g && g.extra) || []).filter((y) => y && y.from)) move(bp, x, c2(x.amount));
      }
      for (const [k, a] of Object.entries(moved)) if (Math.abs(a) > 0.009) out.push(`${k}: help moved from one family is not the same as what came to the other (${R(Math.abs(a))})`);
      for (const m of d.members) {
        for (const e of m.creditLog || []) {
          const x = /^(?:Given back: help|Help) to finish (L-\d+ \(C-\d+\))(?:, contribution stopped|, moved (?:to|from) L-\d+ \(C-\d+\))?$/i.exec(String(e.reason || ''));
          if (x && !known.has(x[1])) out.push(`${m.bp}: a help to finish line for ${x[1]}, which has no help to finish`);
        }
      }
      return out;
    },
  },
  {
    // 2.55.8, early help for Help to finish (earlyrules.js): what each member has kept is what their marks say, and every rand kept,
    // given to a family or given back is in their credit history.
    id: 'early', title: 'Early help adds up', needs: ['members'],
    run: (d) => earlyProblems(d.members),
  },
  {
    // 2.103.0: the database notes every change to a record that did not come through the app (outside_writes: path, what and when, never
    // what the record holds). A list that could not be read, or a trigger that is not there, is "could not check", never "fine".
    id: 'outside', title: 'No record changed outside the app', needs: ['outside'],
    run: (d) => {
      const w = d.outside;
      if (!w || !w.on) throw new Error('the database is not keeping the list');
      const did = { INSERT: 'Added', UPDATE: 'Changed', DELETE: 'Deleted' };
      return { count: Number(w.count || 0), items: (w.list || []).map((x) => `${did[x.op] || 'Changed'} ${saTime(Date.parse(x.at))}: record ${String(x.path || '').replace(/^societies\/[^/]+\//, '')}`),
        note: Number(w.count) ? `${w.count} ${Number(w.count) === 1 ? 'change' : 'changes'} outside the app in the last ${OUTSIDE_DAYS} days.` : '' };
    },
  },
  {
    // 2.103.0: a night with no backup used to show only to super admins, after 2 days.
    id: 'backup', title: 'Backup ran last night', needs: ['backup'],
    run: (d, now) => { const b = backupAge(d.backup.at, now); return b.late ? [b.at ? `No backup since ${saTime(b.at)}` : 'No backup found'] : []; },
  },
  {
    id: 'robotLines', title: 'Bank lines Claude saved as dealt with without a payment', needs: ['statementLines'],
    run: (d) => d.statementLines.filter((l) => l && l.robot && !(l.payNos || []).length && /^L[0-9a-f]{16}$/.test(String(l.key || '')))
      .sort((a, b) => (String(a.d) < String(b.d) ? -1 : 1))
      .map((l) => `Line ${String(l.key).slice(1, 7)} · ${R(l.amount)} on ${l.d || 'no date'}: ${ROBOT_LINE_REASONS[l.reasonCode] || 'no reason given'}. A person should look at it`),
  },
];

/**
 * Run every check on the records (pure). data: { society, payments, members (creditLog = the whole history), ledger, requests,
 * calls, others, deposits, statementLines, statements }; missing: the names of records that could not be read. A check whose
 * records could not be read, or that fails while running, is "unchecked" (could not check); the others still run.
 * Returns { checks: [{ id, title, status: ok | fail | unchecked, count, items, cases (2.49.0: each item with the members it affects and
 * its facts, moneycases.js), note }], failed, unchecked, passed }.
 */
export function moneyChecks(data, { now = Date.now(), missing = [] } = {}) {
  const gone = new Set(missing), checks = [], ix = caseIndex(data);
  for (const c of CHECKS) {
    if (c.needs.some((n) => gone.has(n))) { checks.push({ id: c.id, title: c.title, status: 'unchecked', count: 0, items: [], note: 'Could not check: some records could not be read.' }); continue; }
    try {
      const r = c.run(data, now);
      const found = Array.isArray(r) ? r : r.items || [], items = found.map((x) => (typeof x === 'string' ? x : x.text));
      checks.push({ id: c.id, title: c.title, status: items.length ? 'fail' : 'ok', count: Math.max(items.length, Number((r && r.count) || 0)), items: items.slice(0, MAX_ITEMS), ...(r && Number.isFinite(r.gap) ? { gap: r.gap } : {}), ...(r && r.sides ? { sides: r.sides } : {}), ...(r && r.unsaved ? { unsaved: true } : {}), ...(items.length ? { cases: found.slice(0, MAX_ITEMS).map((x) => caseOf(c.id, x, ix)) } : {}), ...(r && r.note ? { note: r.note } : {}) });
    } catch (e) {
      checks.push({ id: c.id, title: c.title, status: 'unchecked', count: 0, items: [], note: 'Could not check: something went wrong while checking.' });
    }
  }
  const n = (s) => checks.filter((c) => c.status === s).length;
  return { checks, failed: n('fail'), unchecked: n('unchecked'), passed: n('ok') };
}

/** Read every record the checks need; a read that fails is left out and named in missing (those checks say "could not check"). */
async function loadAll(sid, now = Date.now()) {
  const S = `societies/${sid}`, missing = [], data = {};
  const all = (c, key) => ledger.allData(db().collection(`${S}/${c}`), key, c);
  const jobs = {
    society: async () => (await db().doc(S).get()).data() || {},
    payments: () => all('payments', 'no'),
    members: async () => withFullCredit(await all('members', 'bp'), await readCredits(sid)),
    ledger: () => all('ledger', 'id'),
    requests: () => all('requests', 'no'),
    calls: () => all('calls', 'id'),
    others: () => all('others', 'no'),
    deposits: () => all('deposits', 'id'),
    statementLines: () => all('statementLines', 'key'),
    statements: async () => ((await db().doc(`${S}/stats/statements`).get()).data() || {}).list || [],
    // 2.41.0: money out booked from the bank statement, and the money-out lines saved from it (moneyout.js).
    outBookings: () => all('outBookings', 'id'),
    bankOut: () => all('bankOut', 'key'),
    boosts: () => all('boosts', 'no'), // 2.55.0, help to finish (boost.js)
    // 2.56.0, Bank vs app: the saved lines of each statement, and the payer register for the matching (bankgap.js).
    bankLines: () => all('bankLines', 'key'),
    bankStatements: () => all('bankStatements', 'id'),
    payers: () => all('payers', 'id'),
    payerMemory: () => all('payerMemory', 'key'), // 2.59.0 (payers.js memoryMap)
    // 2.103.0: changes made outside the app (the last 7 days), and when the last nightly backup was (adminstorage.js noteStorage).
    outside: () => db().rpc('outside_writes_since', { since: new Date(now - OUTSIDE_DAYS * 864e5).toISOString(), sid }),
    backup: async () => ({ at: ((await db().doc(`${S}/stats/storage`).get()).data() || {}).backupAt || null }),
  };
  await Promise.all(Object.entries(jobs).map(async ([k, f]) => {
    try { data[k] = await f(); } catch (e) { missing.push(k); console.error('moneyCheck read', sid, k, e && e.message); await recordFault(sid, `moneyCheck:${k}`, e); } // 2.64.0: kept as a fault too
  }));
  // The ids deposits recorded from a statement had before 2.56.0 (banklines.depositIds), so the night check reads both keys.
  if (Array.isArray(data.bankLines)) data.depositIds = await depositIds(data.bankLines.filter((l) => Number(l.in) > 0));
  return { data, missing };
}

/**
 * The log line: counts and check names only. 2.64.0: trimmed, what the night took off the problems list (errlog.js trimIssues), said
 * only when something went.
 */
export function logLine(r, trimmed = null, tied = null) {
  const total = r.checks.length;
  const bad = r.checks.filter((c) => c.status === 'fail').map((c) => `${c.title} (${c.count})`);
  const un = r.checks.filter((c) => c.status === 'unchecked').map((c) => c.title);
  const t = trimmed && (trimmed.refusals || trimmed.faults) ? `. Problems list: ${trimmed.refusals} refusals and slow calls older than 30 days and ${trimmed.faults} faults older than 180 days removed` : '';
  // 2.72.0: how many bank lines the app tied tonight (adminbankgap.js nightAutoTie), or that automatic tying is switched off.
  const a = !tied ? '' : tied.off ? '. Tying certain bank lines automatically is switched off' : `. The app tied ${tied.tied} bank ${tied.tied === 1 ? 'line' : 'lines'} tonight (${rand((tied.amount || 0) / 100)})`;
  return `${r.passed} of ${total} checks passed${bad.length ? `. Failed: ${bad.join('; ')}` : ''}${un.length ? `. Could not check: ${un.join('; ')}` : ''}${t}${a}`;
}

/**
 * Run the money check for one society, save it (stats/moneyCheck) and log it. by: who ran it ('System' at night). Returns the result.
 */
export async function runMoneyCheck(sid, now = Date.now(), by = { name: 'System', email: '' }, { trimmed = null, tied = null } = {}) {
  const { data, missing } = await loadAll(sid, now);
  await cashFeeSync(sid, { data, now }); // 2.100.0: from the records just read; what it adds is in data.ledger for the checks
  const r = moneyChecks(data, { now, missing });
  const out = { day: saDay(now), at: new Date(now), by: by.name, ...r, counts: { payments: (data.payments || []).length, members: (data.members || []).length, entries: (data.ledger || []).length },
    ...(trimmed ? { trimmed } : {}) };
  await db().doc(`societies/${sid}/stats/moneyCheck`).set(out);
  await log(sid, by, 'Money check', logLine(r, trimmed, tied));
  return out;
}

/** Every night, from daily.js, once a day for each society. extra.trimmed: what the night took off the problems list (2.64.0). */
export async function nightMoneyCheck(sid, now = Date.now(), extra = {}) {
  const last = (await db().doc(`societies/${sid}/stats/moneyCheck`).get()).data() || {};
  if (last.day === saDay(now) && last.by === 'System') return null;
  return runMoneyCheck(sid, now, undefined, extra);
}

/**
 * Full admins: the last money check (stats/moneyCheck), or null when it has never run. run: true runs it now (at most every 5
 * minutes; sooner gives the last one with again: the time it can run again). Claude (the robot) cannot use it.
 */
export const adminMoneyCheck = onCall(async (req) => {
  const { sid, run } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const last = (await db().doc(`societies/${sid}/stats/moneyCheck`).get()).data() || null;
  if (!run) return { check: last };
  const at = last ? rules.toMs(last.at) : 0;
  if (at && Date.now() - at < RUN_AGAIN_MS) return { check: last, again: at + RUN_AGAIN_MS };
  try { return { check: await runMoneyCheck(sid, Date.now(), admin) }; } catch (e) { fail(`The money check could not run: ${String((e && e.message) || e).slice(0, 200)}`); }
});
