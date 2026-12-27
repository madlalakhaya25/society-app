// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.40.0, bulk bank-line repair (the owner, 20 December 2026: "we need to find a way to bring down and work on the 81 without manually
// admin.. too tedious"). The nightly check "Confirmed payments seen in the bank" (nightcheck.js 'bank') lists confirmed payments with
// no bank line tied. Most need one of two fixes, and until now each was its own two-admin fix:
//   move  the bank line is tied to the wrong payment: move that ONE line (by its key) from one payment to another (adminMoveBankLine
//         moves every line of a payment). shared: the line paid both, so it stays on the first payment and the second is added.
//   undo  the payment is the same money as another payment of the member, or as credit an admin added by hand before the paid-ahead
//         feature: undo it with the normal undo (admindoubles.js undoPayment, rules.undoPlan), never a new one.
// Claude (the robot) suggests rows (bankRepairs/{id}); it never applies, approves, moves or undoes anything. A super admin checks
// every open row again on the server (a dry run) and asks for the OK rows with one reason; a different full admin approves them
// (fixes.js kind bankRepair), and only then is each row made, in its own transaction, everything checked again.
// These are the pure rules (tested with made-up data); lib/adminbankrepair.js reads the records, asks and applies.
import * as rules from './rules.js';
import { isCash, bankLineNos, seenCounts } from './banked.js';
import { byHand } from './payhistory.js';
import { GONE, sameMoneyAs } from './undoneline.js';

import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const R = (n) => rand(c2(n)); // 2.58.0: as on every page
/** What the second admin approves (fixes.js kind) and what Repair tools calls it. */
export const KIND = 'bankRepair';
export const LABEL = 'Bank lines: move and undo (checked again)';
/** The most rows one approval makes (fixes.js keeps at most 100 BP numbers on a fix); ask again for the rest. */
export const MAX_ROWS = 100;
/** The most rows the robot sends in one call. */
export const MAX_SUGGEST = 50;
export const STATUSES = Object.freeze(['open', 'done', 'dropped']);
const LINE_KEY = /^L[0-9a-f]{16}$/;
const PAY_NO = /^P-\d{4,6}$/;
const HAND = /^hand credit (\d{4}-\d{2}-\d{2}) R(\d{1,5}(?:\.\d{1,2})?)$/;

/**
 * The words evidence may use (besides numbers, dates, amounts, P-, BP-, L-, C-, K-, F- numbers and line keys). Evidence is for the
 * admins and is kept in the records, so it may never hold a name: a word outside this list is refused, and the refusal never
 * repeats the words that were sent (a robot call's error is kept in robotCalls).
 */
export const EVIDENCE_WORDS = new Set(('same line lines bank statement statements amount amounts date dates day days balance bal after before on of as and '
  + 'or to from for the a an is are was were not no one two three four both only also in at by with without slip slips ref reference deposit '
  + 'deposits paid pay pays payment payments credit hand added admin copy twice recorded tied wrong shared money time times member fee joining '
  + 'contribution contributions each total used left undo move moved seen matches match differs but than more less it its this that other '
  + 'another none nothing already first second earlier later same-day next previous week month cash eft ahead advance kept rest part has have had '
  + 'shows show showed found says mistake error typed captured entered instead so because then there here line\'s branch transaction number time-stamp '
  + 'immediate instant real-time transfer received receipt proof read reads hour minute minutes morning afternoon evening up down over under exactly '
  // 2.59.0: for Claude's reasons on suggested ties (adminbankgap.js cleanWhy).
  + 'payer cellphone cell phone name names before approved tie ties agree agrees likely apart unique fits fit nobody else suggested '
  + 'jan feb mar apr may jun jul aug sep oct nov dec january february march april june july august september october november december').split(' '));

/** "L0123ab" for an admin: the start of a line key (the whole key is kept on the row). */
export const shortKey = (k) => String(k || '').slice(0, 7);

/** Evidence cleaned (up to 160 characters), or { error } when it holds anything but numbers and the allowed words. */
export function cleanEvidence(v) {
  const w = String(v || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (w.length < 3) return { error: 'Give the evidence (numbers only: the line, its date, amount and balance after, and the payment numbers).' };
  const tokens = w.split(/[\s,;:()[\]+=/·|"'?!]+/).map((t) => t.replace(/^[.-]+|[.-]+$/g, '')).filter(Boolean);
  const okToken = (t) => /^R?\d[\d.,:-]*%?$/.test(t) || /^(BP|P|L|C|K|F)-\d{3,6}$/i.test(t) || /^L[0-9a-f]{6,16}$/.test(t) || EVIDENCE_WORDS.has(t.toLowerCase());
  if (!tokens.every(okToken)) return { error: 'Evidence may hold only numbers, dates, amounts, P-, BP- and L- numbers, line keys and plain words such as "same line", "balance after", "credit added by hand" (never a name). Nothing was saved for this row.' };
  return { evidence: w };
}

/**
 * One suggestion from the robot, cleaned (pure). Returns { row } or { error }. row: { id, kind, payNo, lineKey?, fromPayNo?,
 * toPayNo?, shared?, sameAs?, evidence }. A move fixes payNo, the payment with no bank line, so toPayNo is payNo.
 */
export function cleanRow(x) {
  const r = x || {};
  const kind = r.kind === 'move' || r.kind === 'undo' ? r.kind : '';
  if (!kind) return { error: 'kind must be "move" or "undo".' };
  const payNo = String(r.payNo || (kind === 'move' ? r.toPayNo : '') || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  const ev = cleanEvidence(r.evidence);
  if (ev.error) return ev;
  if (kind === 'move') {
    const lineKey = String(r.lineKey || ''), from = String(r.fromPayNo || ''), to = String(r.toPayNo || payNo);
    if (!LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be a bank line key like L0123456789abcdef.` };
    if (!PAY_NO.test(from) || !PAY_NO.test(to)) return { error: `${payNo}: fromPayNo and toPayNo must be payment numbers.` };
    if (to !== payNo) return { error: `${payNo}: a move ties the line to payNo, so toPayNo must be ${payNo}.` };
    if (from === to) return { error: `${payNo}: fromPayNo and toPayNo are the same payment.` };
    const row = { kind, payNo, lineKey, fromPayNo: from, toPayNo: to, evidence: ev.evidence, ...(r.shared === true ? { shared: true } : {}) };
    return { row: { id: rowId(row), ...row } };
  }
  const sameAs = String(r.sameAs || '').replace(/\s+/g, ' ').trim();
  if (!PAY_NO.test(sameAs) && !HAND.test(sameAs)) return { error: `${payNo}: sameAs must be a payment number (P-0101) or "hand credit 2026-11-20 R75".` };
  if (sameAs === payNo) return { error: `${payNo}: a payment cannot be the same money as itself.` };
  const row = { kind, payNo, sameAs, evidence: ev.evidence };
  return { row: { id: rowId(row), ...row } };
}

/**
 * The suggestion's id: one per line and payment for a move, one per payment for an undo. The robot can never send the same row
 * twice (an existing id, in any status, is left as it is), so it can never overwrite one, a dropped one included.
 */
export const rowId = (r) => (r.kind === 'move' ? `move-${r.lineKey}-${r.toPayNo}` : `undo-${r.payNo}`);
/** The same row, for comparing what was asked with what the rules give when it is approved. */
export const rowKey = (r) => (r.kind === 'move' ? [r.id, 'move', r.lineKey, r.fromPayNo, r.toPayNo, r.shared ? 'shared' : ''] : [r.id, 'undo', r.payNo, r.sameAs]).join('|');
/** "hand credit 2026-11-20 R75" as { day, amount }, or null for a payment number. */
export function handOf(sameAs) {
  const m = HAND.exec(String(sameAs || ''));
  return m ? { day: m[1], amount: c2(m[2]) } : null;
}
/** Every payment number a row is about (for whose membership it is). */
export const touches = (r) => (r.kind === 'move' ? [r.fromPayNo, r.toPayNo] : [r.payNo, ...(PAY_NO.test(r.sameAs) ? [r.sameAs] : [])]);
/** The payments a row changes: a move changes the line of both payments, an undo changes the payment it undoes. */
const changes = (r) => (r.kind === 'move' ? [r.fromPayNo, r.toPayNo] : [r.payNo]);

const ok = (more) => ({ state: 'ok', ...more });
const hand = (why) => ({ state: 'hand', why });
const gone = (why) => ({ state: 'gone', why });

/** 2.99.2: why a line that only a deposit holds is not moved here, and where it is done. pair: whose money it is when an undone copy's. */
export const onlyDeposit = (r, pair = '') => `bank line ${shortKey(r.lineKey)} was recorded as ${r.fromPayNo}, not saved in the money check: ${pair === r.toPayNo ? `tie it to ${r.toPayNo} in Bank and fixes (Match)` : 'a super admin moves it (Move a bank statement line)'}`;

/**
 * A move, checked again (pure). facts: { lines: every statementLines doc, deposits: every deposit, pays: Map(no => payment) }.
 * OK when: the line is saved and tied to fromPayNo; toPayNo is confirmed and has no bank line of its own; the line's amount covers
 * every payment tied to it afterwards (both, when it is shared). Then says whether fromPayNo is "now not seen in the bank" (it
 * keeps no other line, no "seen on statement" mark and no line a person saved for it).
 * Returns { state: 'ok', after, bp, line: { d, amount }, notSeen } or { state: 'hand' | 'gone', why }.
 */
export function moveCheck(r, { lines = [], deposits = [], pays = new Map() } = {}) {
  const line = lines.find((l) => l && l.key === r.lineKey);
  const L = `bank line ${shortKey(r.lineKey)}`;
  const from = pays.get(r.fromPayNo), pair = GONE.includes((from || {}).status) ? sameMoneyAs(from) : '';
  // 2.99.2: the line of an undone copy (undoneline.js) is the money of the payment it is a copy of, and of no other.
  if (pair && pair !== r.toPayNo) return hand(`${r.fromPayNo} was ${from.status} as the same money as ${pair}, so ${L} is not the money of ${r.toPayNo}`);
  // Recorded from the statement, not saved in the money check: a tie of two admins moves the deposit too, a repair does not.
  if (!line && deposits.some((d) => d && d.status === 'assigned' && d.lineKey === r.lineKey && d.payNo === r.fromPayNo)) return hand(onlyDeposit(r, pair));
  if (!line) return gone(`${L} is not saved any more`);
  const on = (line.payNos || []).map(String);
  if (!on.includes(r.fromPayNo)) return gone(`${L} is not tied to ${r.fromPayNo} any more (now ${on.join(', ') || 'no payment'})`);
  if (on.includes(r.toPayNo)) return gone(`${L} is already tied to ${r.toPayNo}`);
  const to = pays.get(r.toPayNo);
  if (!to) return gone(`${r.toPayNo} was not found`);
  if (to.status !== 'confirmed') return gone(`${r.toPayNo} is ${to.status || 'not confirmed'} now`);
  if (to.joinGroup) return hand(`${r.toPayNo} is in the joining fees group ${to.joinGroup}: take it out there first`); // 2.101.0
  const others = lines.filter((l) => l && l.key !== r.lineKey);
  const tied = bankLineNos(deposits, others);
  if (tied.has(r.toPayNo)) return gone(`${r.toPayNo} has a bank line of its own now`);
  const after = [...new Set(r.shared ? [...on, r.toPayNo] : on.map((n) => (n === r.fromPayNo ? r.toPayNo : n)))];
  const sum = c2(after.reduce((t, n) => t + c2((pays.get(n) || {}).amount), 0)), amount = c2(line.amount);
  if (sum > amount + 0.009) {
    return hand(`${L} is ${R(amount)}, less than the ${after.map((n) => `${n} ${R((pays.get(n) || {}).amount)}`).join(' and ')} it would be tied to${r.shared ? '' : ' (if it paid both, it is shared)'}`);
  }
  let notSeen = false;
  if (!r.shared) {
    const p = pays.get(r.fromPayNo);
    const looked = others.some((l) => !l.robot && l.key === `pay-${r.fromPayNo}`);
    notSeen = !!p && p.status === 'confirmed' && !isCash(p) && !tied.has(r.fromPayNo) && !seenCounts(p.seenOnStatement) && !looked; // 2.72.3: Claude's mark counts only once confirmed
  }
  return ok({ after, bp: to.bp || '', fromBp: (pays.get(r.fromPayNo) || {}).bp || '', line: { d: line.d || '', amount }, notSeen });
}

/**
 * What an undo needs before the undo itself is worked out (pure): the payment is confirmed; sameAs is a confirmed payment of the
 * same member and the same amount, or credit of the same amount added by hand on that day (in the member's whole credit history,
 * as Payment history counts it: payhistory.byHand). Returns null when all of that holds, else { state: 'hand' | 'gone', why }.
 */
export function undoFirst(r, { pays = new Map(), history = [] } = {}) {
  const p = pays.get(r.payNo);
  if (!p) return gone(`${r.payNo} was not found`);
  if (p.status !== 'confirmed') return gone(`${r.payNo} is ${p.status || 'not confirmed'} now`);
  const amount = c2(p.amount), h = handOf(r.sameAs);
  if (!h) {
    const o = pays.get(r.sameAs);
    if (!o) return gone(`${r.sameAs} was not found`);
    if (o.status !== 'confirmed') return gone(`${r.sameAs} is ${o.status || 'not confirmed'} now, so ${r.payNo} may be the only one`);
    if (o.bp !== p.bp) return hand(`${r.sameAs} is another member's payment (${o.bp}; ${r.payNo} is ${p.bp})`);
    if (c2(o.amount) !== amount) return hand(`${r.sameAs} is ${R(o.amount)} and ${r.payNo} is ${R(amount)}: not the same money`);
    return null;
  }
  if (h.amount !== amount) return hand(`the credit added by hand is ${R(h.amount)} and ${r.payNo} is ${R(amount)}: not the same money`);
  const found = (history || []).some((e) => byHand(e) && c2(e.amount) === h.amount && rules.saDay(rules.whenMs(e.at) || 0) === h.day);
  if (!found) return hand(`no credit of ${R(h.amount)} added by hand on ${h.day} in ${p.bp}'s credit history`);
  return null;
}

/**
 * An undo, checked again (pure): undoFirst, then what the normal undo would do (dry: admindoubles.js undoDry, rules.undoPlan) or
 * { error } when it refuses. The undo plan decides exactly as it does for Undo on one payment: when it refuses, the row is "by hand"
 * with its words ("BP-… does not have R75 credit left to take off. Undo it by hand.").
 * Returns { state: 'ok', bp, amount, took, owes, holdsBack } or { state: 'hand' | 'gone', why }.
 */
export function undoCheck(r, { pays = new Map(), history = [], dry = null } = {}) {
  const first = undoFirst(r, { pays, history });
  if (first) return first;
  if (!dry || dry.error) return hand((dry && dry.error) || 'the undo could not be worked out');
  const p = pays.get(r.payNo);
  return ok({ bp: p.bp, amount: c2(p.amount), took: c2(dry.took), owes: dry.owes || [], holdsBack: dry.holdsBack || [] });
}

/**
 * Every row, checked in id order (pure apart from check, which the caller gives: moveCheck or undoCheck with the records). Two rows
 * cannot both be right, so the later one is left for a person, without being checked (an undo it would have made never counts in
 * the member's later rows), when: both change the same payment (a move changes both its payments, an undo the one it undoes), both
 * move the same bank line, or one undoes the payment another says is the same money. own: the asking admin's own BP number, or a list: a row
 * about it is "by hand" (a different super admin asks); bpsOf(row): the BP numbers of the payments it is about.
 * Returns { ok: [row+check], hand: [row+why], gone: [row+why] }.
 */
export async function planRows(rows, check, { own = '', bpsOf = () => [] } = {}) {
  const out = { ok: [], hand: [], gone: [] };
  const changed = new Map(), undone = new Map(), sameAs = new Map(), lines = new Map(), mine = [own].flat().map((b) => String(b || '').toUpperCase()).filter(Boolean);
  const clashOf = (r) => {
    const n = changes(r).find((x) => changed.has(x));
    if (n) return `${n} is also changed by ${changed.get(n)}`;
    if (r.kind === 'move' && lines.has(r.lineKey)) return `bank line ${shortKey(r.lineKey)} is also in ${lines.get(r.lineKey)}`;
    if (r.kind === 'undo' && undone.has(r.sameAs)) return `${r.sameAs} is undone by ${undone.get(r.sameAs)}`;
    if (r.kind === 'undo' && sameAs.has(r.payNo)) return `${sameAs.get(r.payNo)} says ${r.payNo} is the money to keep`;
    return '';
  };
  for (const r of [...(rows || [])].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const clash = clashOf(r);
    if (clash) { out.hand.push({ ...r, why: `${clash}: one of the two is wrong, check by hand` }); continue; }
    if (bpsOf(r).some((b) => mine.includes(String(b || '').toUpperCase()))) { out.hand.push({ ...r, why: 'your own membership: a different super admin must ask for it' }); continue; }
    const c = await check(r);
    if (c.state !== 'ok') { out[c.state].push({ ...r, why: c.why }); continue; }
    changes(r).forEach((n) => changed.set(n, r.id));
    if (r.kind === 'move') lines.set(r.lineKey, r.id);
    else { undone.set(r.payNo, r.id); if (PAY_NO.test(r.sameAs)) sameAs.set(r.sameAs, r.id); }
    out.ok.push({ ...r, ...c });
  }
  return out;
}

/** What the row does, in a few words (numbers only). */
export function rowWords(r) {
  if (r.kind === 'move') return `${r.shared ? 'add' : 'move'} bank line ${shortKey(r.lineKey)}${r.line ? ` (${R(r.line.amount)}${r.line.d ? `, ${r.line.d}` : ''})` : ''} ${r.shared ? `to ${r.toPayNo}, kept on ${r.fromPayNo} (shared)` : `from ${r.fromPayNo} to ${r.toPayNo}`}`;
  return `undo ${r.payNo}: the same money as ${r.sameAs}`;
}

/** One line for Needs your approval and the log: payment numbers only, never a name. */
export function summaryOf(plan) {
  const moves = plan.ok.filter((r) => r.kind === 'move'), undos = plan.ok.filter((r) => r.kind === 'undo');
  const list = (rs, f) => `${rs.slice(0, 8).map(f).join(', ')}${rs.length > 8 ? ` and ${rs.length - 8} more` : ''}`;
  const parts = [];
  if (moves.length) parts.push(`${moves.length} bank ${moves.length === 1 ? 'line' : 'lines'} moved (${list(moves, (r) => `${r.fromPayNo} to ${r.toPayNo}`)})`);
  if (undos.length) parts.push(`${undos.length} ${undos.length === 1 ? 'payment' : 'payments'} undone (${list(undos, (r) => `${r.payNo} as ${PAY_NO.test(r.sameAs) ? r.sameAs : 'hand credit'}`)})`);
  return `${plan.ok.length} ${plan.ok.length === 1 ? 'row' : 'rows'} · ${parts.join(' · ') || 'none'}${plan.hand.length ? ` · ${plan.hand.length} by hand` : ''}`;
}

/** The reason the normal undo gets (kept on the payment and in the log): the row and what it is the same money as. */
export const undoReason = (r) => `Same money as ${r.sameAs} (bank line repair ${r.id})`.slice(0, 160);
