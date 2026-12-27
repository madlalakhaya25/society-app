// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Where a payment's money goes: a copy of the server's rules (supabase/functions/api/lib/rules.js: allocate, defaultItems,
// planFor, stillOwed, helpCounts), because the sites cannot import the server's files. The same file is in web/member and
// web/admin; unit tests check both copies are the same and agree with the server. The server works it out again when a payment is saved and confirmed:
// this is only to show the split beforehand.

/** Up to this much over what is due is a round-up kept by the fund. 2.30.0: never the other way: short is short, by any amount. */
const ROUND = 5;
/** Less than a cent: what is left to pay when an item is paid in full. */
const CENT = 0.005;
/** How much short a contribution may be and still count as paid in full: the same as the server's rules.SHORT_OK (0: none). */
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

/**
 * Where the money of a confirmed payment goes, when the amount is not exactly what was due.
 *   amount: rand paid   items: what it was for ('REG', 'L-…', 'ADVn')   regFee, levy: the society's amounts
 *   callAmounts: { callId: rand }   part: what the member already part-paid ({ callId: rand })   paid: items already paid (skipped)
 * The registration fee first, then contributions in the order given. An item counts as paid only when the money covers all of
 * it (2.30.0). Less is a part payment: the item stays unpaid, the money is kept towards it, and the member owes the rest.
 * Money left over becomes credit (paid in advance) when the payment was for advance contributions or is more than R5; R5 or
 * less is a round-up kept by the fund. Paid ahead, the credit is exactly the money left (2.30.0: R70 for one contribution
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
 * 2.55.10, help to finish (boost.js): how much of the help a member added to a payment counts (0: none). It counts only when the
 * payment covers everything they owe now (owed: what is still to pay, less part payments, money paid ahead and payments waiting for
 * a check: owedItems on the server, stillOwed on the member's page) plus the help. Otherwise all of the payment is their own money:
 * what they owe first, then paid ahead. The member page has the same function (money.js), so Pay says what the server will do.
 */
function helpCounts(amount, help, owed) {
  const h = Number(help || 0), due = (owed || []).reduce((t, o) => t + Number(o.amount || 0), 0);
  return h > 0 && Number(amount || 0) - h >= due - 0.004 ? h : 0;
}

/**
 * Quick amounts: what is owed (n = 0), then that plus 1 to 3 contributions ahead; with nothing owed, 1 to 6 ahead (as far as room allows).
 * first (24 Dec 2026): more than one contribution is owed: what one costs, offered before everything. late: something is late, so
 * nothing ahead is offered until it is paid.
 */
function quickSteps({ owed = [], levy = 0, room = 0, first = 0, late = false }) {
  const total = owed.reduce((t, o) => t + Number(o.amount || 0), 0), l = Number(levy || 0);
  const out = total > 0 ? [...(first > 0 && first < total ? [{ n: 0, one: true, amount: first }] : []), { n: 0, amount: total }] : [];
  const most = late ? 0 : l > 0 ? Math.min(total > 0 ? 3 : MAX_ADVANCE, Math.floor(Number(room || 0) / l)) : 0;
  for (let n = 1; n <= most; n++) out.push({ n, amount: total + n * l, owed: total > 0 });
  return out;
}

/**
 * 2.83.0, a top-up (the server's topup.js): the difference of a confirmed payment smaller than its bank line or slip, confirmed by a
 * second admin. What the member reads under it: which sentence (the key, English; the page translates it) and its values. paid: some of it
 * paid what they owed (the joining fee, a contribution, or money paid ahead that paid a contribution at once); ahead: the rest stays money
 * paid ahead. Returns { key, vars: { amount, paid (the real amount), date (the first payment's day) } }, or null when it is not a
 * confirmed top-up.
 */
function topUpWords(p) {
  if (!p || p.status !== 'confirmed' || !p.topUp) return null;
  const a = p.applied || {}, parts = a.parts || {}, byCredit = (p.paidByCredit || []).length > 0;
  const paid = Number(parts.reg || 0) + Number(parts.contrib || 0) > CENT || byCredit;
  const ahead = Number(a.credit || 0) > CENT && !byCredit;
  const key = paid && ahead ? 'R{amount} paid what you owed, and the rest was added to your money paid ahead (your R{paid} payment on {date}).'
    : paid ? 'R{amount} paid what you owed (your R{paid} payment on {date}).' : 'R{amount} added to your money paid ahead (your R{paid} payment on {date}).';
  return { key, vars: { amount: Number(p.amount), paid: Number(p.topUp.total), date: p.topUp.day || p.paidOn || '' } };
}

export { allocate, keepsRound, ROUND, SHORT_OK, MAX_ADVANCE, advanceCount, defaultItems, planFor, helpCounts, quickSteps, stillOwed, topUpWords };
