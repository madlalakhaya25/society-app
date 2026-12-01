// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Where a payment's money goes, for the record form: a copy of the server's rules (supabase/functions/api/lib/rules.js:
// allocate, defaultItems, planFor), because the sites cannot import the server's files. A unit test checks they agree.
// The server works it out again when the payment is saved and confirmed; this is only to show the admin beforehand.
import { R } from './format.js';

/** Up to this many rand short of what is due still counts as paid in full; up to this much over is a round-up kept by the fund. */
const ROUND = 5;

/**
 * Where the money of a confirmed payment goes, when the amount is not exactly what was due.
 *   amount: rand paid   items: what it was for ('REG', 'L-…', 'ADVn')   regFee, levy: the society's amounts
 *   callAmounts: { callId: rand }   part: what the member already part-paid ({ callId: rand })   paid: items already paid (skipped)
 * The registration fee first, then contributions in the order given. A shortfall of R5 or less counts as paid in full.
 * A bigger shortfall is a part payment: the item stays unpaid and the money is kept towards it. Money left over becomes
 * credit (paid in advance) when the payment was for advance contributions or is more than R5; R5 or less is a round-up.
 * Returns { paid: [items now paid in full], took: { item: rand used for it }, part: { callId: rand still part-paid }, credit, roundup, short: { item: rand
 * still to pay }, parts: { reg, contrib, ahead, extra } } where the parts add up to the amount (for the ledger).
 */
function allocate({ amount, items, regFee = 0, levy = 0, callAmounts = {}, part = {}, paid = [] }) {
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
    if (need - take <= ROUND) { out.paid.push(it); delete out.part[it]; } else {
      if (take > 0) out.part[it] = before + take;
      out.short[it] = need - take;
    }
  }
  const adv = advanceCount(list);
  if (adv) {
    const want = adv * Number(levy || 0);
    // Paid ahead: the credit is what was paid; within R5 of the advance asked for, the full advance.
    if (left > want + ROUND) out.credit = left; else if (left >= want - ROUND) { out.credit = want; out.roundup = Math.max(0, left - want); } else out.credit = left;
    out.parts.ahead = left - out.roundup;
  } else if (left > ROUND) { out.credit = left; out.parts.ahead = left; } else { out.roundup = left; }
  out.parts.extra = out.roundup;
  for (const k of Object.keys(out.parts)) out.parts[k] = Math.round(out.parts[k] * 100) / 100;
  out.credit = Math.round(out.credit * 100) / 100; out.roundup = Math.round(out.roundup * 100) / 100;
  return out;
}

const MAX_ADVANCE = 6;
const advanceCount = (items) => {
  const m = (items || []).map((x) => /^ADV([1-6])$/.exec(String(x))).filter(Boolean);
  return m.length === 1 ? Number(m[0][1]) : 0;
};
/** What a payment is for when nobody chose: everything owed (oldest first), or, with nothing owed, n contributions ahead
 *  (n = amount ÷ levy, rounded, 1 to MAX_ADVANCE). Empty when there is nothing to pay and no levy is set. */
function defaultItems(owed, amount, levy) {
  if ((owed || []).length) return owed.map((o) => o.no);
  const l = Number(levy || 0);
  if (!(l > 0)) return [];
  return ['ADV' + Math.min(MAX_ADVANCE, Math.max(1, Math.round(Number(amount || 0) / l)))];
}

/** allocate() for a payment being recorded now, from the member's owed list (each item's full amount and part already paid). */
function planFor(amount, items, owed, society) {
  const callAmounts = {}, part = {};
  (owed || []).forEach((o) => { if (o.no !== 'REG') callAmounts[o.no] = o.full; if (o.part) part[o.no] = o.part; });
  const regRow = (owed || []).find((o) => o.no === 'REG');
  return allocate({ amount, items, regFee: regRow ? regRow.full : Number(society.regFee || 0), levy: Number(society.levy || 0), callAmounts, part });
}


const itemName = (it) => (it === 'REG' ? 'Registration fee' : 'Contribution ' + it);

/** Plain lines for a plan: what is paid, what stays unpaid, what is kept as credit. kind: ok | part | no | ahead | fund. */
export function planLines(plan, levy) {
  const lines = [];
  const took = plan.took || {};
  (plan.paid || []).forEach((it) => lines.push({ kind: 'ok', text: `${R(took[it] ?? 0)}  ${itemName(it)}` }));
  Object.entries(plan.short || {}).forEach(([it, rest]) => lines.push(took[it] > 0
    ? { kind: 'part', text: `${R(took[it])}  towards ${itemName(it)}: ${R(rest)} still to pay, so it stays unpaid` }
    : { kind: 'no', text: `${itemName(it)} not paid: ${R(rest)} still to pay` }));
  const l = Number(levy || 0), c = Number(plan.credit || 0);
  if (c > 0) {
    const n = l > 0 && c % l === 0 ? c / l : 0;
    lines.push({ kind: 'ahead', text: `${R(c)}  kept for ${n === 1 ? 'the next contribution' : n > 1 ? `the next ${n} contributions` : 'later contributions (credit)'}` });
  }
  if (plan.roundup > 0) lines.push({ kind: 'fund', text: `${R(plan.roundup)}  round-up kept by the fund (R${ROUND} or less)` });
  return lines;
}

/** The quick amount buttons: what is owed, then that plus 1 to 3 contributions ahead; with nothing owed, 1 to 6 ahead (as far as the credit limit allows). */
export function quickAmounts({ owed = [], levy = 0, room = 0 }) {
  const total = owed.reduce((t, o) => t + Number(o.amount || 0), 0), l = Number(levy || 0);
  const out = total > 0 ? [{ label: `What's owed ${R(total)}`, amount: total }] : [];
  const most = l > 0 ? Math.min(total > 0 ? 3 : MAX_ADVANCE, Math.floor(Number(room || 0) / l)) : 0;
  for (let n = 1; n <= most; n++) out.push({ label: total > 0 ? `+${n} ahead ${R(total + n * l)}` : `${n} ahead ${R(n * l)}`, amount: total + n * l });
  return out;
}

export { allocate, ROUND, MAX_ADVANCE, advanceCount, defaultItems, planFor };
