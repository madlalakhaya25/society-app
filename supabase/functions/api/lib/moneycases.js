// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.49.0 (the owner, 22 December 2026: "clearly show BPs affected and drop down the details"): each thing a nightly money check found,
// with the members it affects and the facts behind it, so an admin sees who and why without looking the records up. Plain functions:
// nothing is read or changed here. Only record numbers (BP, P, L, C), dates and amounts: never a name, an admin or the words of a bank
// line or a reason (they can have a name in them).
import * as rules from './rules.js';
import { R } from './fixmoney.js';

const STATUS = { confirmed: 'Confirmed', 'to-check': 'Waiting to be checked', rejected: 'Rejected', undone: 'Undone', withdrawn: 'Withdrawn by the admin who recorded it' };
const day = (v) => { const t = rules.whenMs(v); return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : ''; };
const uniq = (l) => [...new Set(l.filter(Boolean))];
const find = (re, text) => uniq(String(text || '').match(re) || []);
/** The contributions (L-…) and the joining fee, in words. */
const items = (l) => uniq((l || []).map((i) => (i === 'REG' ? 'joining fee' : String(i)))).join(', ');
/** The most facts for one thing found (a group lists one payment or bank line each). */
export const MAX_FACTS = 30;

/** The records by number, made once for a whole check. */
export function caseIndex(d) {
  const by = (l, k) => new Map((l || []).filter(Boolean).map((x) => [x[k], x])), lines = new Map();
  const tie = (no, l) => { if (no) lines.set(no, (lines.get(no) || []).concat([l])); };
  for (const l of d.statementLines || []) if (/^L/.test(String((l && l.key) || ''))) for (const n of l.payNos || []) tie(n, { d: l.d, amount: l.amount });
  for (const x of d.deposits || []) if (x && x.status === 'assigned' && !lines.has(x.payNo)) tie(x.payNo, { d: x.date, amount: x.amount });
  const conf = new Map();
  for (const p of d.payments || []) if (p && p.status === 'confirmed') conf.set(p.bp, (conf.get(p.bp) || []).concat([p]));
  return { pays: by(d.payments, 'no'), members: by(d.members, 'bp'), requests: by(d.requests, 'no'), lines, conf };
}

function payFacts(p, ix) {
  const paid = (p.applied && p.applied.paid) || p.items || [], ahead = Number((p.applied || {}).credit || 0), read = Number((p.robotRead || {}).amount || 0), tied = ix.lines.get(p.no) || [];
  return [
    ['Payment', `${p.no} · ${R(p.amount)}`], ['Paid on', p.paidOn || ''], ['Status', p.withdrawn && p.withdrawn.linkedTo ? `Closed: its slip is on ${p.withdrawn.linkedTo}` : STATUS[p.status] || String(p.status || '')], ['Paid for', items(paid)],
    ['Kept as credit', ahead > 0 ? R(ahead) : ''], ['The slip shows', read > 0 ? R(read) : ''],
    ['Bank line', tied.length ? tied.map((l) => `${R(l.amount)} on ${l.d}`).join(', ') : 'None linked'],
  ];
}

/**
 * One thing found: { text, bps: [members affected], facts: [[label, value]] }. found: its text, or { text, nos } when it is about
 * several payments (one fact each).
 */
export function caseOf(id, found, ix) {
  const text = typeof found === 'string' ? found : found.text, group = typeof found === 'string' ? null : found.nos || [];
  if (group) {
    const pays = group.map((n) => ix.pays.get(n)).filter(Boolean);
    return { text, bps: uniq(pays.map((p) => p.bp)), facts: pays.slice(0, MAX_FACTS).map((p) => [`${p.bp} · ${p.no}`, `${R(p.amount)}, paid ${p.paidOn || 'no date'}`]) };
  }
  // The first payment number is the one the text is about; others (in "probably on…") are other payments of the same member.
  const p = ix.pays.get(find(/\bP-\d{4,6}\b/g, text)[0]), req = ix.requests.get(find(/\bC-\d{4,6}\b/g, text)[0]);
  const bps = uniq([...find(/\bBP-\d{4}\b/g, text), p && p.bp, req && req.bp]), m = ix.members.get(bps[0]), call = find(/\bL-\d{4,6}\b/g, text)[0];
  const facts = p ? payFacts(p, ix) : [];
  if (m && !p && call) {
    const how = (m.calls || {})[call], mine = (ix.conf.get(m.bp) || []).filter((x) => (((x.applied || {}).paid) || x.items || []).includes(call));
    facts.push(['Contribution', call], ['Marked', how === 'credit' ? 'Paid from credit' : how ? 'Paid' : 'Not paid'], ['Confirmed payments for it', mine.length ? mine.map((x) => `${x.no} (${R(x.amount)})`).join(', ') : 'None']);
  }
  if (m && !p && id === 'fee') facts.push(['Marked', 'Joining fee paid'], ['Its payment', String((m.regFee || {}).paymentNo || 'None')]);
  if (m && (id === 'credit' || call)) {
    facts.push(['Credit now', R(m.credit)]);
    const last = [...(m.creditLog || [])].sort((a, b) => (rules.whenMs(b.at) || 0) - (rules.whenMs(a.at) || 0)).slice(0, 3);
    if (last.length) facts.push(['Last credit changes', last.map((e) => `${Number(e.amount) < 0 ? '' : '+'}${R(e.amount)} on ${day(e.at) || 'no date'}`).join(', ')]);
  }
  return { text, bps, facts: facts.filter(([, v]) => v).slice(0, MAX_FACTS) };
}
