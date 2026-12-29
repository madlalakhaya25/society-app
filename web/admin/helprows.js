// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0 (the owner, 27 Dec 2026): Help to finish in the list of payments on a member's page, so an admin sees that the member helped, and
// which family. Pure, display only: no total is made from these.
//   from money paid ahead     one row each (aheadGifts): a credit line "Help to finish L-… (C-…)" with no payment in ref (boost.js giveInTx).
//                             Given back later: the row stays, and the money back is in Credit history.
//   with a payment            on that payment's own row (payGifts), never a second row; also early help kept from it and given later, which
//                             may be marked long after the payment was confirmed (then only the member's early marks say so, earlyrules.js).
import { R } from './format.js';

const GIFT = /^Help to finish (L-\d+) \((C-\d+)\)$/;
const gifts = (log) => (log || []).filter((c) => c && c.amount < 0).map((c) => ({ c, m: GIFT.exec(c.reason || '') })).filter((x) => x.m).map(({ c, m }) => ({ call: m[1], no: m[2], amount: Math.abs(c.amount), at: c.at || null, ref: c.ref || '' }));

/**
 * 2.118.0: help moved to another family (lib/movehelp.js): [{ call, no, toCall, to, amount, at, ref }], from the line of the family it left
 * (the line of the other family is the same money).
 */
const MOVED = /^Help to finish (L-\d+) \((C-\d+)\), moved to (L-\d+) \((C-\d+)\)$/;
const moves = (log) => (log || []).filter((c) => c && c.amount > 0).map((c) => ({ c, m: MOVED.exec(c.reason || '') })).filter((x) => x.m).map(({ c, m }) => ({ call: m[1], no: m[2], toCall: m[3], to: m[4], amount: c.amount, at: c.at || null, ref: c.ref || '' }));
const cent = (n) => Math.round(n * 100) / 100;

/** The gifts from money paid ahead: [{ call: 'L-…', no: 'C-…', amount, at }], newest first. 2.118.0: as they are now, and what was moved here with from. */
export function aheadGifts(log) {
  const gone = moves(log).filter((x) => !x.ref), rows = gifts(log).filter((g) => !g.ref).map(({ ref, ...g }) => g)
    .concat(gone.map((x) => ({ call: x.toCall, no: x.to, amount: x.amount, at: x.at, from: `${x.call} (${x.no})` })));
  for (const x of gone) { let left = x.amount; for (const g of rows) if (g.no === x.no && left > 0) { const off = Math.min(left, g.amount); g.amount = cent(g.amount - off); left = cent(left - off); } }
  return rows.filter((g) => g.amount > 0).reverse();
}

/** The words about help on payment p's row (each a line), or []. m: the member (creditLog, early). */
export function payGifts(p, m) {
  const calls = new Map(gifts((m || {}).creditLog).map((g) => [g.no, g.call]));
  // 2.118.0: help of this payment that was moved to another family: each amount below is what that family has of it now.
  const gone = moves((m || {}).creditLog).filter((x) => x.ref === p.no), off = {};
  for (const x of gone) { off[x.no] = cent((off[x.no] || 0) + x.amount); calls.set(x.no, x.call); calls.set(x.to, x.toCall); }
  const now = (map) => Object.fromEntries(Object.entries(map || {}).map(([no, a]) => { const less = Math.min(off[no] || 0, Number(a)); if (less > 0) off[no] = cent(off[no] - less); return [no, less > 0 ? cent(Number(a) - less) : a]; }));
  const words = (map) => Object.entries(map || {}).filter(([, a]) => Number(a) > 0).map(([no, a]) => `${R(a)} for ${calls.has(no) ? `${calls.get(no)} (${no})` : no || 'a family'}`).join(', ');
  // The payment's own help: what was given once confirmed, else what it was sent for; before 2.62.0 one family (boost), then helps.
  const nos = [p.boost, ...(p.helps || [])].filter(Boolean), done = ['confirmed', 'undone'].includes(p.status) && p.applied, from = done || p.plan || {};
  const own = words(now(from.helps || (Number(from.boost) > 0 ? { [nos.length < 2 ? nos[0] || '' : nos.join(' and ')]: from.boost } : {})));
  // Early help kept from this payment: what went to which family, and what is still kept.
  const marks = (((m || {}).early || {}).marks || []).filter((x) => x && x.pay === p.no), gave = {};
  for (const x of marks) for (const [no, a] of Object.entries(x.gave || {})) gave[no] = Math.round(((gave[no] || 0) + Number(a)) * 100) / 100;
  const left = Math.round(marks.reduce((t, x) => t + Number(x.left || 0), 0) * 100) / 100, early = words(now(gave));
  return [own && `Help to finish${done ? '' : ', when it is confirmed'}: ${own}`, (early || left > 0) && `Early help: ${[early, left > 0 ? `${R(left)} still kept` : ''].filter(Boolean).join(', ')}`,
    ...gone.map((x) => `Moved: ${R(x.amount)} from ${x.call} (${x.no}) to ${x.toCall} (${x.to})`)].filter(Boolean);
}
