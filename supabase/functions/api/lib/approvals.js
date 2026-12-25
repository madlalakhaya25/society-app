// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.87.0, "One approvals inbox" (the owner, 25 Dec 2026: "I'm just trying to minimize the manual stuff. Seems like Claude can handle most
// of it ... everything just needs to go through an approval system"). One place for full admins (To do > Approvals) with everything
// Claude left for a person to decide, grouped by kind with counts: Claude's proposals (each kind), its top-up suggestions, the top-ups
// from Claude waiting in To do, its bank-line tie suggestions, its bank-line repair suggestions, its undo suggestions (payments recorded
// twice), its flags, and what it answered when an admin asked it to fix something it could not. These are the pure rules (tested with
// made-up data); lib/adminapprovals.js reads the records and sends each decision to the route that already makes it (its own two-admin
// rules, checked there again for every item). Nothing here moves money or changes a record.
//   steps   Accept is step A (the first admin). Confirm is step B (a different admin): every ticked row must have been opened (expanded)
//           by this admin first, so its slip and bank line were shown; at most 10 a tap for kinds that move money, at most 25 for kinds
//           that change records or notes. Turn down (reject) takes one reason chip for every ticked row.
//   never   Claude (the robot) never accepts, confirms or turns anything down here; members never read any of it.
import * as P from './proposals.js';
import { rand as R } from './fmt.js';

const low = (e) => String(e || '').toLowerCase();
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const HOUR = 36e5;

/** Confirm at most this many in one tap when any of them moves money (proposals.js CONFIRM_MAX), and at most this many in all. */
export const MONEY_MAX = P.CONFIRM_MAX;
export const RECORDS_MAX = 25;
/** Accept and turn down: at most this many in one tap. */
export const STEP_MAX = 25;
/** An opened (expanded) row counts for its Confirm for this many hours. */
export const OPEN_HOURS = 12;
/** The reasons for turning down, one tap (as Claude's proposals; 'wrong' counts towards switching a kind of proposal off). */
export const CHIPS = P.CHIPS;
/** At most this many asks wait for Claude at once (requests/claudeAsk). */
export const ASK_OPEN_MAX = 50;
/** Why Claude could not fix what it was asked (its answer when it makes no proposal): fixed words, never Claude's own. */
export const CANNOT = Object.freeze({
  hand: 'An admin fixes it by hand: it is not one of the fixes Claude may propose.',
  nothing: 'Claude found nothing wrong in the records.',
  never: 'Claude may never propose this. A person does it in the app.',
  cap: 'It is over a limit (R500 a proposal, or too many waiting).',
  unclear: 'The slip, the bank line and the records do not show enough.',
  waiting: 'A proposal or fix for it is already waiting.',
});

/**
 * The groups, in the order the inbox shows them: [key, label, changes]. Claude's proposals get one group per kind (`prop:<kind>`, with the
 * kind's own label and what it changes) before these. changes: 'money' | 'records' | 'notes' (the Confirm limits).
 */
export const GROUPS = Object.freeze([
  ['tus', 'Top-ups Claude suggests', 'money'],
  ['tuw', 'Top-ups to confirm', 'money'],
  ['tie', 'Bank line ties', 'records'],
  ['rep', 'Bank line repairs', 'money'],
  ['undo', 'Recorded twice: undo', 'money'],
  ['fix', 'Sent: to confirm', 'money'],
  ['flag', "Claude's flags", 'notes'],
  ['ask', 'Claude could not fix', 'notes'],
]);
const GROUP = new Map(GROUPS.map(([k, label, changes]) => [k, { key: k, label, changes }]));
/** A proposal kind's short name, for a group heading that fits a 320 px phone (the kind's own label is on the card). */
const SHORT = { setAmount: 'set to the bank amount', putBack: 'put back', topUp: 'top-ups', removeCopy: 'remove a copy', tieHandMoney: 'tie money added by hand', setMethod: 'set the method', moveToLine: 'move to its own line', declinePending: 'turn down a waiting payment', bookBankLine: 'book a bank line',
  undoInsideCopy: 'undo money counted inside another', untieSecondLine: 'untie a second line', setPaidDate: 'set the paid date' }; // 2.88.1
/** What a fix sent from the inbox changes (fixes.js kinds): a tie is a note, a repair can undo a payment. */
const FIX_CHANGES = { tieLines: 'records', bankRepair: 'money' };

/** A row's key: what it is and its record number ("prop:Q-0001", "tus:P-0101", "tie:L…", "rep:move-L…-P-0101", "flag:F-0001", ...). */
export const KEY_RE = /^(prop:Q-\d{4,6}|tus:P-\d{4,6}|tuw:P-\d{4,6}|tie:L[0-9a-f]{16}|rep:(move-L[0-9a-f]{16}-P-\d{4,6}|undo-P-\d{4,6})|undo:P-\d{4,6}|fix:F-\d{4,6}|flag:F-\d{4,6}|ask:A-\d{4,6})$/;
export const kindOfKey = (key) => String(key || '').split(':')[0];
export const idOfKey = (key) => String(key || '').slice(String(key || '').indexOf(':') + 1);
/** The record an opened row is kept under (approvalOpens/{id}): the key with ":" as "_". */
export const openId = (key) => String(key || '').replace(':', '_');

/** The group of a row: its key and what it changes. A proposal's from its kind (never fewer than money when the kind is unknown). */
export function groupOf(row) {
  if (row.group === 'prop') {
    const k = P.kindOf(row.kind);
    return { key: `prop:${row.kind}`, label: `Proposals: ${SHORT[row.kind] || (k && k.label) || row.kind}`, changes: (k && k.changes) || 'money' };
  }
  if (row.group === 'fix') return { ...GROUP.get('fix'), changes: FIX_CHANGES[row.fixKind] || 'money' };
  return GROUP.get(row.group) || { key: row.group, label: row.group, changes: 'money' };
}
/** What a row changes: 'money', 'records' or 'notes'. */
export const changesOf = (row) => groupOf(row).changes;

/**
 * The inbox's groups with their counts, in order: [{ key, label, changes, n, toAccept, toConfirm, toDismiss }]. A row counts in toAccept
 * when its next step is Accept, in toConfirm when it is Confirm, in toDismiss when it is only looked at and dismissed. Empty groups are
 * left out. Proposals first (by kind, in the order the kinds were registered), then GROUPS.
 */
export function groupRows(rows) {
  const out = new Map();
  const order = [...P.kinds().map((k) => `prop:${k}`), ...GROUPS.map(([k]) => k)];
  for (const r of rows || []) {
    const g = groupOf(r);
    const cur = out.get(g.key) || { key: g.key, label: g.label, changes: g.changes, n: 0, toAccept: 0, toConfirm: 0, toDismiss: 0 };
    cur.n += 1;
    if (r.next === 'accept') cur.toAccept += 1; else if (r.next === 'confirm') cur.toConfirm += 1; else cur.toDismiss += 1;
    out.set(g.key, cur);
  }
  const rank = (k) => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
  return [...out.values()].sort((a, b) => rank(a.key) - rank(b.key));
}
/** The inbox's total and what waits for this admin (rows they may act on now), for To do's line. */
export function countsOf(rows) {
  const list = rows || [];
  const mine = list.filter((r) => (r.next === 'accept' && r.mayAccept === 'yes') || (r.next === 'confirm' && r.mayConfirm === 'yes') || r.next === 'dismiss');
  return { n: list.length, mine: mine.length, toAccept: mine.filter((r) => r.next === 'accept').length, toConfirm: mine.filter((r) => r.next === 'confirm').length };
}

/**
 * Why these rows cannot be sent in one tap, or ''. step: 'accept' | 'confirm' | 'reject'. rows: [{ key, group, kind?, fixKind? }].
 * Confirm: at most MONEY_MAX that move money, and at most RECORDS_MAX in all (kinds that change records or notes). Accept and turn down: at
 * most STEP_MAX. Never none, never the same row twice.
 */
export function bulkBlock(step, rows) {
  const list = rows || [];
  if (!['accept', 'confirm', 'reject'].includes(step)) return 'Choose Accept, Confirm or Turn down.';
  if (!list.length) return 'Tick at least one.';
  if (new Set(list.map((r) => r.key)).size !== list.length) return 'A row is ticked twice.';
  if (step !== 'confirm') return list.length > STEP_MAX ? `At most ${STEP_MAX} at a time. Untick some and tap again for the rest.` : '';
  const money = list.filter((r) => changesOf(r) === 'money').length;
  if (money > MONEY_MAX) return `At most ${MONEY_MAX} that change money in one tap (${money} ticked). Untick some and tap again for the rest.`;
  if (list.length > RECORDS_MAX) return `At most ${RECORDS_MAX} in one tap (${list.length} ticked). Untick some and tap again for the rest.`;
  return '';
}

/**
 * Did this admin open (expand) this row in the last OPEN_HOURS? opened: approvalOpens/{id}.opened ([{ email, at, v }]). version (2.87.2):
 * the row's version now (versionOf); when given, an opening counts only if it was of that same version, so a suggestion that was
 * replaced under the same key after it was opened is not "opened". An opening kept before 2.87.2 has no version and does not count.
 */
export function openedFresh(opened, email, now = Date.now(), version) {
  const me = low(email);
  return (opened || []).some((o) => o && low(o.email) === me && now - toMs(o.at) <= OPEN_HOURS * HOUR && (version === undefined || o.v === version));
}
/** Why this row may not be confirmed yet because it was not opened (or changed since), or ''. */
export function openBlock(key, opened, email, now = Date.now(), version) {
  if (openedFresh(opened, email, now, version)) return '';
  if (version !== undefined && openedFresh(opened, email, now)) return `${idOfKey(key)} changed since you opened it. Open it again (tap its line), so you see it as it is now.`;
  return `Open ${idOfKey(key)} first (tap its line), so its slip and bank line are shown to you.`;
}
const toMs = (v) => (v == null ? 0 : v instanceof Date ? v.getTime() : typeof v === 'number' ? v : typeof v.toMillis === 'function' ? v.toMillis() : Date.parse(v) || 0);

/**
 * 2.87.2 (the review of 2.87.0): the version of a row, kept with "opened" and compared before Confirm. rec: the record the row comes from
 * (the proposal, the payment, the bank line, the repair row, the fix, the flag, the ask). Claude's undo suggestion: the copy it names and
 * when it was suggested; the others: their number and when they were made or last suggested (a proposal also when it was accepted).
 * Numbers and times only. '' when there is no record.
 */
export function versionOf(key, rec) {
  if (!rec) return '';
  const kind = kindOfKey(key), id = idOfKey(key), r = rec;
  const u = r.robotUndo || {}, s = r.topUpSuggest || {}, t = r.topUp || {}, g = r.suggest || {};
  const parts = {
    prop: () => [toMs(r.createdAt), toMs((r.accepted || {}).at)],
    undo: () => [u.copyOf || '', toMs(u.at)],
    tus: () => [toMs(s.at), c2(s.total)],
    tuw: () => [toMs(t.at), c2(r.amount), c2(t.total)],
    tie: () => [toMs(g.at), (g.payNos || []).join('+'), (g.keys || []).join('+')],
    rep: () => [toMs(r.at)],
    fix: () => [toMs(r.at)],
    flag: () => [toMs(r.createdAt)],
    ask: () => [toMs((r.answer || {}).at)],
  }[kind];
  return parts ? [id, ...parts()].join('|') : '';
}

/** 2.87.2: To do's count (op 'count') is kept this long for each admin, and read again at once after anything is decided in the inbox. */
export const COUNT_MS = 2 * 60 * 1000;
/** May this admin's kept count be used? cache: approvalCounts/{email} { from, counts }; cleared: private/approvalCounts { at }. */
export function countFresh(cache, cleared, now = Date.now()) {
  if (!cache || !cache.counts) return false;
  const from = toMs(cache.from);
  return !!from && now - from < COUNT_MS && now >= from && from > toMs(cleared && cleared.at);
}

/** The words a turned-down row keeps (the reason each route needs): the chip, and that it came from the inbox. */
export const chipWhy = (chip, note = '') => `${CHIPS[chip] || 'Not sure'} (Approvals)${String(note || '').trim() ? `: ${String(note).replace(/\s+/g, ' ').trim().slice(0, 120)}` : ''}`;

/* ---------------- who may confirm the kinds that had only one admin before ---------------- */

/**
 * Claude's undo suggestion (robotUndo, a payment recorded twice), as step B in the inbox (step A, accept, is kept on the suggestion).
 * Undoing one stays one full admin's act by hand (admindoubles.js, 2.34.0); through the inbox it needs two: never the admin who accepted
 * it, never the admin Claude works for, never who recorded the copy or added its proof, never about their own membership.
 */
export function undoConfirmBlock(p, admin, bossEmail = '') {
  const no = (p && p.no) || 'This payment', u = (p && p.robotUndo) || null, me = low(admin && admin.email);
  if (!admin || admin.robot) return 'Claude (the robot) cannot do this. A person must do it in the app.';
  if (!u || u.dismissed) return `${no} has no suggestion to undo it any more.`;
  if (!u.accepted) return `${no} must be accepted by a full admin first.`;
  if (me && me === low(u.accepted.byEmail)) return `You accepted ${no}. A different full admin must confirm it.`;
  if (me && me === low(bossEmail)) return `Claude works for you, so you can accept its suggestions but never confirm them. A different full admin confirms ${no}.`;
  if (madeBy(p, admin)) return `You recorded or added ${no}. A different full admin must confirm it.`;
  if (admin.bp && String(admin.bp).toUpperCase() === String(p.bp || '').toUpperCase()) return `${no} is about your own membership. A different admin must confirm it.`;
  return '';
}
/**
 * Did this admin record the payment or add its proof? 2.87.2: by email (recordedBy, recordedByEmail, proofAddedByEmail), and by name as a
 * fallback, whatever the capitals and spaces (some records keep a name in recordedBy, or only recordedByName and proofAddedBy).
 */
export function madeBy(p, admin) {
  if (!p || !admin) return false;
  const me = low(admin.email), name = sameName(admin.name);
  if (me && [p.recordedBy, p.recordedByEmail, p.proofAddedByEmail].filter(Boolean).map(low).includes(me)) return true;
  return !!name && [p.recordedBy, p.recordedByName, p.proofAddedBy].filter((x) => x && !String(x).includes('@')).map(sameName).includes(name);
}
const sameName = (n) => String(n || '').replace(/\s+/g, ' ').trim().toLowerCase();
/** Accepting Claude's undo suggestion (step A): any full admin, a person, never for their own membership, once. */
export function undoAcceptBlock(p, admin) {
  const no = (p && p.no) || 'This payment', u = (p && p.robotUndo) || null;
  if (!admin || admin.robot) return 'Claude (the robot) cannot do this. A person must do it in the app.';
  if (!u || u.dismissed) return `${no} has no suggestion to undo it any more.`;
  if (u.accepted) return `${no} was already accepted. A different full admin confirms it.`;
  if (admin.bp && String(admin.bp).toUpperCase() === String(p.bp || '').toUpperCase()) return `${no} is about your own membership. A different admin must deal with it.`;
  return '';
}
/** Fixes the inbox asks (fixes.js kinds), marked approvals: true: only these are confirmed or turned down in the inbox. */
export const INBOX_FIXES = Object.freeze(['tieLines', 'bankRepair']);
/** 2.87.2: why the inbox may not confirm or turn down this fix (any other F- number is decided in To do), or ''. */
export function inboxFixBlock(f, no = '') {
  if (!f) return `${no || 'This fix'}: fix not found.`;
  if (f.approvals !== true || !INBOX_FIXES.includes(f.kind)) return `${f.no || no} was not asked from Approvals. Decide it in To do.`;
  return '';
}
/**
 * A fix sent from the inbox (a tie, the repairs) confirmed in the inbox: fixes.js approveBlock still decides (never the admin who asked);
 * here also never the admin Claude works for, as for Claude's proposals.
 */
export function fixConfirmBlock(f, admin, bossEmail = '') {
  if (!f) return 'Fix not found.';
  if (low(admin && admin.email) && low(admin.email) === low(bossEmail)) return `Claude works for you, so you can accept its suggestions but never confirm them. A different full admin confirms ${f.no}.`;
  return '';
}

/* ---------------- "Ask Claude to fix this" ---------------- */

const PAY_NO = /^P-\d{4,6}$/, LINE_KEY = /^L[0-9a-f]{16}$/;
/** 9 or more digits in a row, also with spaces, dots, commas or dashes between them: a cellphone, ID or account number. */
export const longNumber = (s) => /\d{9,}/.test(String(s == null ? '' : s).replace(/(\d)[\s.,-]+(?=\d)/g, '$1'));
/** 2.87.2: a turn-down note (the inbox) is held to the same rule as an ask's note. '' or why not. */
export const noteBlock = (note) => (longNumber(note) ? 'The note may not hold a cellphone, ID or account number (9 or more digits). Nothing was turned down.' : '');
/**
 * An admin's ask, cleaned: { what: 'payment', ref: 'P-…' } or { what: 'line', ref: 'L…' }, with a short note (at most 160 characters, never
 * 9 or more digits in a row: a cellphone, ID or account number). Or { error }.
 */
export function cleanAsk({ what, no, key, note } = {}) {
  const w = what === 'line' ? 'line' : what === 'payment' ? 'payment' : '';
  if (!w) return { error: 'Ask about a payment or a bank line.' };
  const ref = w === 'payment' ? String(no || '') : String(key || '');
  if (w === 'payment' && !PAY_NO.test(ref)) return { error: 'Payment not found.' };
  if (w === 'line' && !LINE_KEY.test(ref)) return { error: 'Unknown bank line.' };
  const n = String(note == null ? '' : note).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (longNumber(n)) return { error: 'The note may not hold a cellphone, ID or account number (9 or more digits). Nothing was saved.' };
  return { what: w, ref, note: n };
}
/**
 * Claude's answer to an ask, checked (pure): by 'proposal' (a Q-… it made after the ask, about the same payment or bank line), 'flag' (an
 * F-… it left after the ask, about the same thing) or 'cannot' (why, one of CANNOT). found: the proposal or flag read. Returns '' or why
 * not. Claude only marks an ask answered: it never acts on one beyond proposing.
 */
export function answerBlock(ask, { by, ref, why } = {}, found = null) {
  if (!ask) return 'Ask not found.';
  if (ask.status !== 'open') return `${ask.no} was already answered.`;
  if (by === 'cannot') return why in CANNOT ? '' : `Say why with one of: ${Object.keys(CANNOT).join(', ')}.`;
  if (by === 'proposal') {
    if (!/^Q-\d{4,6}$/.test(String(ref || ''))) return 'Name the proposal (Q-…).';
    if (!found) return `${ref} was not found.`;
    if (toMs(found.createdAt) < toMs(ask.at)) return `${ref} was made before ${ask.no} was asked.`;
    const t = found.target || {}, ch = found.change || {};
    const same = ask.what === 'payment' ? t.payNo === ask.ref || found.payNo === ask.ref : ch.lineKey === ask.ref;
    return same ? '' : `${ref} is not about ${ask.ref}.`;
  }
  if (by === 'flag') {
    if (!/^F-\d{4,6}$/.test(String(ref || ''))) return 'Name the flag (F-…).';
    if (!found) return `${ref} was not found.`;
    if (!found.robot) return `${ref} was not left by Claude.`;
    if (toMs(found.createdAt) < toMs(ask.at)) return `${ref} was left before ${ask.no} was asked.`;
    const t = found.target || {};
    const same = ask.what === 'payment' ? t.no === ask.ref || t.pair === ask.ref || String(t.pair || '').split('+').includes(ask.ref) : t.lineKey === ask.ref;
    return same ? '' : `${ref} is not about ${ask.ref}.`;
  }
  return 'Answer with a proposal, a flag, or why Claude cannot.';
}

/* ---------------- the rows (one line each: what, numbers, rands, why) ---------------- */

/** A proposal from adminProposals' list (this admin's mayAccept and mayConfirm already worked out by the server's own rules). */
export function propRow(p) {
  const t = p.target || {}, ch = p.change || {};
  const amount = c2(Math.abs(Number(ch.diff ?? ch.amount ?? ((ch.from || 0) - (ch.to || 0))) || 0));
  return { key: `prop:${p.no}`, group: 'prop', kind: p.kind, no: p.no, bps: [t.bp, ...(t.bps || [])].filter(Boolean), payNo: t.payNo || '', amount,
    what: `${p.no} ${p.words || P.propWords(p)}`, why: String(p.reason || ''), next: p.statusNow === 'proposed' ? 'accept' : 'confirm',
    mayAccept: p.mayAccept || '', mayConfirm: p.mayConfirm || '', ...(p.mayOverride ? { mayOverride: true } : {}), slip: !!p.needSlip, opened: !!(p.mine && p.mine.line && (!p.needSlip || p.mine.slip)) };
}
/** Claude's top-up suggestion kept on a confirmed payment (topUpSuggest). */
export function topUpSuggestRow(p, admin) {
  const s = p.topUpSuggest || {};
  const own = admin && admin.bp && String(admin.bp).toUpperCase() === String(p.bp).toUpperCase();
  return { key: `tus:${p.no}`, group: 'tus', no: p.no, bps: [p.bp], payNo: p.no, amount: c2(s.diff), what: `${p.no} ${p.bp}: top-up of ${R(s.diff)} to ${R(s.total)}`,
    why: String(s.why || ''), next: 'accept', mayAccept: own ? `${p.no} is about your own membership. A different admin must deal with it.` : s.hand ? `Possible double: ${s.hand} Ask for it on the payment's Top up form, where you say it is not the same money.` : 'yes', mayConfirm: '', slip: !!(p.file || p.driveUrl) };
}
/** A top-up Claude suggested or proposed, asked by an admin, waiting in To do for a different full admin (topUp.suggestedBy). */
export function topUpWaitRow(p, mayConfirm) {
  const t = p.topUp || {};
  return { key: `tuw:${p.no}`, group: 'tuw', no: p.no, bps: [p.bp], payNo: p.no, amount: c2(p.amount), what: `${p.no} ${p.bp}: top-up of ${t.of || p.topUpOf} by ${R(p.amount)} to ${R(t.total)}, asked by ${t.by || 'an admin'}`,
    why: String(t.suggestedWhy || t.why || ''), next: 'confirm', mayAccept: '', mayConfirm: t.hand ? `Possible double: ${t.hand} Confirm it in To do, where you say it is not the same money.` : mayConfirm || 'yes', slip: !!t.ofFile };
}
/** Claude's tie suggestion kept on a bank line (bankLines.suggest, its first line). bps: the members of its payments. */
export function tieSuggestRow(l, bps = [], admin = null) {
  const s = l.suggest || {};
  const own = admin && admin.bp && bps.map((b) => String(b).toUpperCase()).includes(String(admin.bp).toUpperCase());
  return { key: `tie:${l.key}`, group: 'tie', no: l.key.slice(0, 7), bps, keys: s.keys || [l.key], payNos: s.payNos || [], amount: c2(l.in),
    what: `Bank line ${l.d || ''} ${R(l.in)}${(s.keys || []).length > 1 ? ` and ${s.keys.length - 1} more` : ''} to ${(s.payNos || []).join(' and ')}`, why: String(s.why || ''), next: 'accept',
    mayAccept: own ? 'It is about your own membership. A different admin must deal with it.' : 'yes', mayConfirm: '', slip: false };
}
/** A row of Claude's bank-line repairs (bankRepairs, open). Accepting is a super admin's (one fix of all the rows that are right now). */
export function repairRow(r, admin) {
  return { key: `rep:${r.id}`, group: 'rep', no: r.id, bps: [r.bp].filter(Boolean), payNo: r.payNo, amount: c2((r.line || {}).amount || 0),
    what: r.kind === 'move' ? `Move bank line ${String(r.lineKey || '').slice(0, 7)} from ${r.fromPayNo} to ${r.toPayNo}` : `Undo ${r.payNo}: the same money as ${r.sameAs}`,
    why: String(r.evidence || ''), next: 'accept', mayAccept: admin && admin.super ? 'yes' : 'Only a super admin accepts bank line repairs (all the rows that are right now, as one fix).', mayConfirm: '', slip: true };
}
/** Claude's undo suggestion on a confirmed payment (robotUndo): step A first, then B. */
export function undoRow(p, admin, bossEmail = '') {
  const u = p.robotUndo || {};
  const next = u.accepted ? 'confirm' : 'accept';
  return { key: `undo:${p.no}`, group: 'undo', no: p.no, bps: [p.bp], payNo: p.no, amount: c2(p.amount), what: `Undo ${p.no} ${p.bp} ${R(p.amount)}: a copy of ${u.copyOf}${u.accepted ? `, accepted by ${u.accepted.by || 'an admin'}` : ''}`,
    why: String(u.reason || ''), next, mayAccept: next === 'accept' ? undoAcceptBlock(p, admin) || 'yes' : '', mayConfirm: next === 'confirm' ? undoConfirmBlock(p, admin, bossEmail) || 'yes' : '', slip: !!(p.file || p.driveUrl) };
}
/** A fix asked from the inbox (a tie or the repairs), waiting for a different full admin. block: fixes.js approveBlock etc., or ''. */
export function fixRow(f, block = '') {
  return { key: `fix:${f.no}`, group: 'fix', fixKind: f.kind, no: f.no, bps: [f.bp, ...(f.bps || [])].filter(Boolean), amount: 0, what: `${f.no} ${f.summary || f.label || ''}`.slice(0, 220),
    why: `Asked by ${f.askedBy || 'an admin'}: ${f.reason || ''}`, next: 'confirm', mayAccept: '', mayConfirm: block || 'yes', slip: false };
}
/** One of Claude's flags (open): looked at and dismissed with a reason. */
export function flagRow(f) {
  return { key: `flag:${f.id}`, group: 'flag', no: f.id, bps: f.bps || [f.bp].filter(Boolean), amount: 0, what: `${f.id} ${f.label || f.kind}${f.target && f.target.no ? ` ${f.target.no}` : ''}${f.bp ? ` ${f.bp}` : ''}`,
    why: String(f.reason || ''), next: 'dismiss', mayAccept: '', mayConfirm: '', slip: false };
}
/** An ask Claude answered "cannot" (with why): looked at and dismissed. */
export function askRow(a) {
  return { key: `ask:${a.no}`, group: 'ask', no: a.no, bps: [a.bp].filter(Boolean), payNo: a.what === 'payment' ? a.ref : '', amount: 0,
    what: `${a.no}: ${a.what === 'payment' ? a.ref : `bank line ${String(a.ref).slice(0, 7)}`}, asked by ${a.askedBy || 'an admin'}`, why: CANNOT[(a.answer || {}).why] || '', next: 'dismiss', mayAccept: '', mayConfirm: '', slip: false };
}
