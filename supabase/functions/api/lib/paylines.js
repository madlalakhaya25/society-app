// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.109.0: a payment tied to two bank lines or more (R75 on two R75 lines). One of them may be another payment's, or money an admin added by
// hand, so an admin takes one line off. Which line is the payment's own is a person's choice: the app only says how each fits (pure rules;
// adminbankgap.js adminTiePutBack reads the records, and puts one line back by its key as before).
import * as rules from './rules.js';
import { rand } from './fmt.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const apart = (a, b) => { const t = Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 864e5); return Number.isNaN(t) ? null : t; };
const short = (d) => rules.saShort(Date.parse(`${d}T12:00:00+02:00`));

/**
 * p: the payment; ties: its bank lines (topup.bankTies: { key, day, desc, amount, nos, recs }), each with rec (its statement line record, or null),
 * bal, group and shut (why a joining fees group or a closed month holds it, or '').
 * Returns { no, amount, paidOn, say, lines: [{ key, d, amount, desc, bal, nos, fits, how, stop }] }, the oldest line first. fits: the one line
 * nearest the paid date; how: that in words; stop: why this line cannot be put back here, or ''.
 */
export function linesView(p, ties) {
  const gap = (t) => apart(t.day, p.paidOn), known = ties.map(gap).filter((x) => x !== null), best = known.length ? Math.min(...known) : null;
  const near = ties.filter((t) => best !== null && gap(t) === best), one = near.length === 1 ? near[0].key : '';
  const how = (t) => { const g = gap(t); return g === null ? '' : t.key === one ? (g ? `Nearest the paid date: ${g} ${g === 1 ? 'day' : 'days'} from it` : 'Fits the paid date') : g ? `${g} ${g === 1 ? 'day' : 'days'} from the paid date` : 'On the paid date'; };
  const stop = (t) => (t.shut ? t.shut : t.group ? t.group : t.rec && t.rec.pendingTopUp ? `Held for top-up ${t.rec.pendingTopUp}, waiting for a check. Decide it first.`
    : !t.rec || !(t.rec.payNos || []).includes(p.no) || (t.recs || []).some((r) => r.kind === 'deposit') ? `${p.no} was recorded from this line, so it stays here. Put the other one back.` : '');
  return { no: p.no, amount: c2(p.amount), paidOn: p.paidOn || '', say: `${p.no} is ${rand(p.amount)}${p.paidOn ? `, paid ${short(p.paidOn)}` : ''}, on ${ties.length} bank lines.${one ? '' : ' No line fits the paid date better than the other: look at the slip.'}`,
    lines: ties.slice().sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.key < b.key ? -1 : 1)).map((t) => ({ key: t.key, d: t.day, amount: t.amount, desc: t.desc || '', bal: c2(t.bal), nos: t.nos, fits: t.key === one, how: how(t), stop: stop(t) })) };
}
