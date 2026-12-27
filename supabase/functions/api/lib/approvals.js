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
//           that change records or notes. Turn down (reject) takes one reason chip for every ticked row. 2.88.9: Take back my accept
//           (unaccept) puts Claude's proposals this admin accepted back to proposed, at most 25 a tap.
//   never   Claude (the robot) never accepts, confirms or turns anything down here; members never read any of it.
import * as P from './proposals.js';
import { rand as R } from './fmt.js';
import { scrub } from './errlog.js'; // the security review of #343: what the log keeps is scrubbed as errors/ is
import { maskAccounts } from './checks.js';
import { isAlone, isOwnBp } from './alone.js'; // 2.89.0: a super admin confirms alone while the setting is on
import { undoAcceptBlock, undoConfirmBlock } from './undorules.js';
import { effectLines, effectShort, proofLines, isLikely } from './propeffect.js'; // 2.105.0
export { undoAcceptBlock, undoConfirmBlock, undoStep, madeBy } from './undorules.js';

const low = (e) => String(e || '').toLowerCase();
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const HOUR = 36e5;

/** Confirm at most this many in one tap when any of them moves money (proposals.js CONFIRM_MAX), and at most this many in all. */
export const MONEY_MAX = P.CONFIRM_MAX;
export const RECORDS_MAX = 25;
/** Accept, turn down and (2.88.9) take back an accept: at most this many in one tap. */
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
// 2.91.7: topUp, undoInsideCopy and untieSecondLine are retired (proposals.js RETIRED_KINDS); their words stay so an old row reads.
/** A proposal kind's short name, for a group heading that fits a 320 px phone (the kind's own label is on the card). */
const SHORT = { setAmount: 'set to the bank amount', amountDown: 'put the amount right', putBack: 'put back', topUp: 'top-ups', removeCopy: 'remove a copy', tieHandMoney: 'tie money added by hand', setMethod: 'set the method', moveToLine: 'move to its own line', declinePending: 'turn down a waiting payment', bookBankLine: 'book a bank line',
  undoInsideCopy: 'undo money counted inside another', untieSecondLine: 'untie a second line', setPaidDate: 'set the paid date', // 2.88.1
  undoCounted: 'undo money not in the bank', pairCorrection: 'pair corrections' }; // 2.105.0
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
/**
 * The inbox's total and what waits for this admin (rows they may act on now), for To do's line. 2.89.0: below: the same numbers of only
 * the rows To do counts itself in the lists under that line, so each waiting thing is counted once there (the page takes them off the
 * line, adminnav.js approvalsLeft): a fix sent from Approvals (Needs your approval, or With another admin), a top-up to confirm
 * (Payments to check), and a payment recorded twice this admin may press on (Payments recorded twice; one that waits for another admin
 * is not counted there). The kept count holds both from the same moment.
 */
export function countsOf(rows) {
  const list = rows || [];
  const may = (r) => (r.next === 'accept' && r.mayAccept === 'yes') || (r.next === 'confirm' && r.mayConfirm === 'yes') || r.next === 'dismiss';
  const four = (l) => { const mine = l.filter(may); return { n: l.length, mine: mine.length, toAccept: mine.filter((r) => r.next === 'accept').length, toConfirm: mine.filter((r) => r.next === 'confirm').length }; };
  return { ...four(list), below: four(list.filter((r) => ['fix', 'tuw'].includes(r.group) || (r.group === 'undo' && may(r)))) };
}

/**
 * Why these rows cannot be sent in one tap, or ''. step: 'accept' | 'confirm' | 'reject'. rows: [{ key, group, kind?, fixKind?, likely? }].
 * Confirm: at most MONEY_MAX that move money, and at most RECORDS_MAX in all (kinds that change records or notes). Accept and turn down: at
 * most STEP_MAX. Never none, never the same row twice.
 */
export function bulkBlock(step, rows) {
  const list = rows || [];
  if (!['accept', 'confirm', 'reject', 'unaccept'].includes(step)) return 'Choose Accept, Confirm, Turn down or Take back my accept.';
  if (!list.length) return 'Tick at least one.';
  if (new Set(list.map((r) => r.key)).size !== list.length) return 'A row is ticked twice.';
  // 2.105.0: one of Claude's proposals it is not certain of is opened and decided on its own, never with others.
  const likely = list.filter((r) => r.likely).map((r) => idOfKey(r.key));
  if (likely.length && list.length > 1) return `Claude is not certain of ${likely.join(', ')}. Untick ${likely.length > 1 ? 'them: open each one' : 'it: open it'} and decide it on its own.`;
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
    prop: () => [toMs(r.createdAt), toMs((r.accepted || {}).at), ...(r.effect ? [toMs(r.effect.at)] : [])], // 2.105.0: what it does, worked out again, is shown again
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

/**
 * 2.88.8: Dismiss on Claude's bank line repairs (one or several, one reason for all) drops each row as Drop on Fix the money does
 * (adminBankRepairDrop). The reason box starts with these words; the admin can change them.
 */
export const DROP_WHY = 'No longer needed: the bank line is already in order';
export const DROP_LONG = 'The reason may not hold a cellphone, ID or account number (9 or more digits). Nothing was dropped.';
/**
 * The reason for dropping a repair row, cleaned: { why } or { error } (pure). The rule of the drop on Fix the money (adminsuper.reasonOf:
 * spaces made single, at most 160 letters, at least 3) and, as every reason the log keeps from the inbox, never 9 or more digits in a row
 * (a cellphone, ID or account number). adminBankRepairDrop uses it too, so the two ways are the same.
 */
export function dropWhyOf(v) {
  const why = String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, 160);
  if (why.length < 3) return { error: 'Say why (it is kept in the log).' };
  if (longNumber(why)) return { error: DROP_LONG };
  return { why };
}

/** The words a turned-down row keeps (the reason each route needs): the chip, and that it came from the inbox. */
export const chipWhy = (chip, note = '') => `${CHIPS[chip] || 'Not sure'} (Approvals)${String(note || '').trim() ? `: ${String(note).replace(/\s+/g, ' ').trim().slice(0, 120)}` : ''}`;

/* ---------------- who may confirm the kinds that had only one admin before ---------------- */

// 2.89.0: the rules for undoing one of Claude's copies are in undorules.js, used here and under Payments recorded twice (admindoubles.js).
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
 * here also never the admin Claude works for, as for Claude's proposals (2.89.0: unless a super admin confirms alone, alone.js).
 */
export function fixConfirmBlock(f, admin, bossEmail = '') {
  if (!f) return 'Fix not found.';
  if (!isAlone(admin) && low(admin && admin.email) && low(admin.email) === low(bossEmail)) return `Claude works for you, so you can accept its suggestions but never confirm them. A different full admin confirms ${f.no}.`;
  return '';
}

/* ---------------- "Ask Claude to fix this" ---------------- */

const PAY_NO = /^P-\d{4,6}$/, LINE_KEY = /^L[0-9a-f]{16}$/;
/** 9 or more digits in a row (a cellphone, ID or account number): 2.88.7, one helper for both, kept in proposals.js. */
export const longNumber = P.longNumber;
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
    mayAccept: p.mayAccept || '', mayConfirm: p.mayConfirm || '', ...(p.mayOverride ? { mayOverride: true } : {}), slip: !!p.needSlip, opened: !!(p.mine && p.mine.line && (!p.needSlip || p.mine.slip)),
    ...(['own', 'super'].includes(p.mayUnaccept) ? { mayUnaccept: p.mayUnaccept } : {}), ...whoCanConfirm(p), // 2.88.9: who may take the accept back
    // 2.105.0: "If you do this:" (on the row itself when it changes something), what Claude says agrees, and one it is not certain of.
    ...(p.effect ? { does: effectLines(p.effect), ...(effectShort(p.effect) ? { doesShort: effectShort(p.effect) } : {}) } : {}), ...(isLikely(p) ? { likely: true } : {}), ...(proofLines(p.evidence).length ? { proof: proofLines(p.evidence) } : {}) };
}
/**
 * 2.88.5: how many other full admins could confirm a proposal (if this admin accepts it now, or as it was accepted) and whether only a
 * super admin's override could (adminProposals works it out: proposals.js confirmersOf). Numbers and a flag only, never who.
 */
export const whoCanConfirm = (p) => (Number.isInteger(p && p.confirmers) && p.confirmers >= 0 ? { confirmers: p.confirmers, ...(p.onlyOverride === true ? { onlyOverride: true } : {}),
  ...(p.overridable === true ? { overridable: true } : {}), // 2.88.8: a super admin could confirm it with the override
  ...(p.aloneSelf === true ? { aloneSelf: true } : {}) } : {}); // 2.89.0: this admin can confirm it alone after accepting it
/** Claude's top-up suggestion kept on a confirmed payment (topUpSuggest). */
export function topUpSuggestRow(p, admin) {
  const s = p.topUpSuggest || {};
  const own = isOwnBp(admin, p.bp);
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
  const own = isOwnBp(admin, bps);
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

/* ---------------- 2.88.2: what each row shows and may be ticked for (the owner's first use, 25 Dec 2026) ---------------- */
// The owner ticked all, and rows he had already accepted (waiting for a second admin), rows he could never accept (a possible double)
// and rows refused a moment before were all sent again. Now each row says where it stands, and only rows this admin can act on now
// have a tick box: "Tick all" and "Accept all" take only those. The server checks every row again whatever the page sends.

/**
 * Who took step A of a row (accepted it, or asked for it), from its record: { name, email, verb } or null. rec: the proposal, the
 * payment (an undo suggestion, a top-up waiting), the fix.
 */
export function stepAOf(key, rec) {
  if (!rec) return null;
  const kind = kindOfKey(key);
  const a = kind === 'prop' ? rec.accepted : kind === 'undo' ? (rec.robotUndo || {}).accepted
    : kind === 'tuw' ? (rec.topUp ? { by: rec.topUp.by, byEmail: rec.topUp.byEmail } : null)
      : kind === 'fix' ? { by: rec.askedBy, byEmail: rec.askedByEmail } : null;
  if (!a || !(a.by || a.byEmail)) return null;
  return { name: String(a.by || ''), email: low(a.byEmail), verb: kind === 'tuw' || kind === 'fix' ? 'Asked' : 'Accepted' };
}
/** A first name for a chip ("Accepted by Thandi"), never an email. */
export const firstName = (n) => String(n || '').replace(/\(.*$/, '').trim().split(/[\s,]+/)[0] || 'an admin';
/** The chips' words. */
export const CHIP = Object.freeze({
  yours: (verb) => `${verb} by you · waiting for a second admin`,
  alone: (verb) => `${verb} by you · open and confirm`, // 2.89.0: a super admin confirms alone
  confirm: (verb, name) => `${verb} by ${firstName(name)} · open and confirm`,
  waiting: (verb, name) => `${verb} by ${firstName(name)} · waiting for a second admin`,
  card: (verb, name) => `${verb} by ${firstName(name)} · confirm on its card`,
  over: (verb, name) => `${verb} by ${firstName(name)} · open and confirm (as the admin Claude works for)`,
  done: 'Done',
});
/** A refusal kept for this admin on a row counts this long, and only for the version it was refused at. */
export const REFUSED_HOURS = OPEN_HOURS;
/**
 * This admin's last refusal of a row, still about the row as it is now: { step, why, at } or null. list: approvalOpens/{id}.refused
 * ([{ email, step, why, at, v }]).
 */
export function refusedFresh(list, email, version, now = Date.now()) {
  const me = low(email);
  const r = (Array.isArray(list) ? list : []).filter((x) => x && low(x.email) === me).pop();
  if (!r || now - toMs(r.at) > REFUSED_HOURS * HOUR || (version !== undefined && r.v !== version)) return null;
  return { step: r.step, why: String(r.why || ''), at: toMs(r.at) };
}
/**
 * 2.88.6 (the owner, 25 Dec 2026: 17 accepted rows only the away third admin could confirm, turned down one card at a time): one of
 * Claude's proposals, accepted, that nobody can confirm (2.88.8; 2.88.6 counted one admin as stuck too). For an admin who cannot confirm it, it may
 * be ticked for Turn down only (as Not right on its card: any full admin, P.WAITING); never for Accept or Confirm, never by "Tick all".
 */
// 2.88.8 (26 Dec 2026, 06:47 UTC: the second admin accepted 18 re-proposed rows, Q-0132 to Q-0149, for the owner to confirm with the
// override, and 33 seconds later turned all 18 down as Not sure because "Stuck?" told her to; for her one admin, the away third, could
// confirm, and the owner could with the override): stuck only when nobody can confirm it, not even a super admin with the override.
export const stuckRow = (row) => !!row && row.group === 'prop' && row.next === 'confirm' && row.confirmers === 0 && !row.onlyOverride && !row.overridable;
/** Refusals of these rows that are about who the admin is (no Dismiss for them: a different admin deals with the row). 2.88.8: also a
 * repair row's "Only a super admin accepts bank line repairs" (a super admin deals with it). */
const WHO = /your own membership|Claude works for you|You accepted|You asked|You recorded|Only a super admin|Only full admins/;
/**
 * What a row shows this admin, and what it may be ticked for: { state, tick, chip, why, dismiss, skipAll }.
 *   state   'accept' | 'confirm' | 'look' (a flag or an answer to look at) | 'yours' (step A was this admin's: waiting for a second
 *           admin) | 'waiting' (step A done; this admin may not confirm it) | 'blocked' (this admin may not accept it) | 'refused'
 *           (refused the last time this admin tried, as it is now)
 *   tick    'accept' | 'confirm' | 'dismiss' | 'reject' (2.88.6: a stuck row, for Turn down only) | 'unaccept' (2.88.9: one of Claude's
 *           proposals this admin accepted, for Take back my accept only) | '' (no tick box)
 *   chip    the status words ('' when none)
 *   whyNot  why not (the server's own reason), or the last refusal
 *   dismiss a Dismiss (turn down) button on the row: a row that cannot go ahead as it is
 *   skipAll "Tick all" and "Accept all" leave it out (it can still be ticked by itself)
 *   over    2.88.6: this super admin confirms it as the admin Claude works for (the page asks once for the reason and the tick)
 *   stuck   2.88.6: accepted, this admin cannot confirm it, and nobody can (2.88.8: not one admin, not a super admin with the override):
 *           it may be ticked to turn it down; never for the admin who accepted it
 * 2.105.0: one Claude is not certain of (likely) is always skipAll: it is opened and decided by itself.
 * a: stepAOf (or null); email: this admin; refused: refusedFresh (or null).
 */
export const rowState = (row, a, email, refused = null) => ({ ...stateOf(row, a, email, refused), ...(row.likely ? { skipAll: true } : {}) });
function stateOf(row, a, email, refused) {
  const me = low(email);
  if (row.next === 'dismiss') return { state: 'look', tick: 'dismiss', chip: '', whyNot: '', dismiss: false, skipAll: false };
  if (row.next === 'confirm') {
    const verb = (a && a.verb) || 'Accepted', name = (a && a.name) || '';
    // 2.88.8: the admin who accepted it is never told to turn it down here (no tick for it, no advice): it waits for another admin.
    // 2.88.9: but they may take their accept back (one of Claude's proposals, the server's mayUnaccept): a tick for that only, never in
    // "Tick all" ("Tick the ones you accepted" takes them).
    // 2.89.0: a super admin who confirms alone: theirs to confirm too (row.alone: adminapprovals.js collect).
    const own = !!(a && me && a.email === me);
    if (own && !(row.alone === true && row.mayConfirm === 'yes')) return { state: 'yours', tick: row.group === 'prop' && row.mayUnaccept === 'own' ? 'unaccept' : '', chip: CHIP.yours(verb), whyNot: '', dismiss: false, skipAll: true };
    // 2.88.6 (the owner's decision of 25 Dec 2026): a super admin Claude works for ticks it with the others; Confirm asks once for the
    // reason and the tick. Its own card still confirms it alone (2.85.2).
    if (row.mayOverride) {
      return refused ? { state: 'refused', tick: 'confirm', over: true, chip: CHIP.over(verb, name), whyNot: refused.why, calm: harmless(refused.why), dismiss: false, skipAll: true }
        : { state: 'confirm', tick: 'confirm', over: true, chip: CHIP.over(verb, name), whyNot: '', dismiss: false, skipAll: false };
    }
    if (row.mayConfirm === 'yes') {
      const chip = own ? CHIP.alone(verb) : CHIP.confirm(verb, name);
      return refused ? { state: 'refused', tick: 'confirm', chip, whyNot: refused.why, calm: harmless(refused.why), dismiss: false, skipAll: true }
        : { state: 'confirm', tick: 'confirm', chip, whyNot: '', dismiss: false, skipAll: false };
    }
    return { state: 'waiting', tick: stuckRow(row) ? 'reject' : '', chip: CHIP.waiting(verb, name), whyNot: row.mayConfirm || '', dismiss: false, skipAll: true, ...(stuckRow(row) ? { stuck: true } : {}) };
  }
  if (row.mayAccept !== 'yes') {
    const why = row.mayAccept || '';
    return { state: 'blocked', tick: '', chip: '', whyNot: why, dismiss: !WHO.test(why), skipAll: true };
  }
  // calm (2.88.2): the reason is expected and harmless (already done, waiting for another admin): the page shows it neutral, not red.
  // 2.88.8 (the owner, 26 Dec 2026: no Dismiss for three repairs the server refused, "Nothing to ask for: no row is OK now"): Claude's
  // bank line repairs get Dismiss as every other group does. Dismiss drops the row (adminBankRepairDrop, with a reason: dropWhyOf).
  if (refused) return { state: 'refused', tick: 'accept', chip: '', whyNot: refused.why, calm: harmless(refused.why), dismiss: !harmless(refused.why), skipAll: true };
  return { state: 'accept', tick: 'accept', chip: '', whyNot: '', dismiss: false, skipAll: false };
}

/* ---------------- 2.88.2: why rows were not done, in the Approvals log line ---------------- */

/** Record numbers in a reason (BP, P, Q, F, A, C numbers and bank line keys), for grouping the same reason. */
const RECORD_NO = /\b(?:BP|[PQFAC])-\d{4,6}\b|\bL[0-9a-f]{6,16}\b/g;
const WHY_LOG = 120;
/**
 * A refusal as the log keeps it: its first sentence, at most 120 letters, and never an admin's name ("recorded by Thandi" becomes
 * "recorded by an admin"; Claude stays Claude). Record numbers, amounts and dates stay.
 */
export function shortWhy(text) {
  let s = noNames(String(text || '').replace(/\s+/g, ' ').trim()); // names first, so "T. Mokoena" never ends the sentence early
  const cut = s.search(/\.(\s|$)/);
  if (cut > 0) s = s.slice(0, cut);
  s = scrub(s, 300);
  return s.length > WHY_LOG ? `${s.slice(0, WHY_LOG - 1)}…` : s;
}
/**
 * The security review of #343: after "by" or "for", whatever follows up to the next "(", ",", ":" or ")" is "an admin", in any case or
 * script, emails too, unless it starts with what is never a name: an amount (R5), a record number (P-0001, BP-0001, Q-0001, F-0001), a
 * date or number, "hand", "you", "the", "a", "an", "this", "that", "it", "its" or Claude. Every email anywhere is "an admin" as well.
 */
const NOT_A_NAME = /^(?:R\d|(?:BP|[PQFAC])-\d|\d|L[0-9a-f]{6,}\b|(?:hand|you|your|the|a|an|this|that|it|its|claude|help|money|more|less|now|today|each|every|all)\b)/i;
const EMAIL = /[^\s@(),:]+@[^\s@(),:]+\.[^\s@(),:]+/gu;
export function noNames(text) {
  const s = String(text || '').replace(EMAIL, 'an admin');
  let out = '', i = 0;
  const re = /(^|[^\p{L}\p{N}_])(by|for)\s+/giu;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const at = m.index + m[0].length;
    out += s.slice(i, at);
    const rest = s.slice(at);
    if (NOT_A_NAME.test(rest)) { i = at; re.lastIndex = at; continue; }
    const end = rest.search(/[(),:]/);
    const name = end < 0 ? rest : rest.slice(0, end);
    out += name.endsWith(' ') ? 'an admin ' : 'an admin';
    i = at + name.length;
    re.lastIndex = i;
  }
  return out + s.slice(i);
}
/**
 * The "not" part of the Approvals log line: the rows not done, grouped by the same reason (record numbers aside), each group with its
 * reason once: "not: P-0564, P-0644 (Possible duplicate: … already has … for R5 …); P-0378 (Possible double: …)". '' when none.
 */
export function refusalText(bad) {
  const groups = refusalGroups(bad);
  return groups.length ? `not: ${groups.map((g) => `${g.ids.join(', ')} (${g.why})`).join('; ')}` : '';
}
/**
 * The rows not done, grouped by the same reason: [{ ids: ['P-0564', ...], why }] (pure). One row: its reason in full; several with the
 * same reason: the reason once, with the record numbers left out. Also each refusal kept in errors/ (adminApprovalsDecide).
 */
export function refusalGroups(bad) {
  const groups = new Map();
  for (const r of bad || []) {
    const why = shortWhy(r.error || 'not done'), k = why.replace(RECORD_NO, '…');
    const g = groups.get(k) || { ids: [], why, k };
    g.ids.push(idOfKey(r.key));
    groups.set(k, g);
  }
  return [...groups.values()].map((g) => ({ ids: g.ids, why: g.ids.length > 1 ? g.k : g.why }));
}

/**
 * 2.88.2 (the owner, 25 Dec 2026: "so many errors"): a row that was not done because it is already done, or waits for another admin,
 * is expected and harmless. The page shows it in a neutral colour, not as an error. Anything else (a rule said no) stays red.
 */
export const HARMLESS = /\b(was|were|is|are) already (accepted|confirmed|decided|done|asked|dismissed|turned down|tied|dropped|taken back)\b|waiting for a second admin|\bYou accepted\b|\bYou asked\b|^[A-Z]{1,2}-\d{4,6} is (accepted|confirmed|rejected|dismissed|decided|turned down|undone|withdrawn) now\b|\bopen the list again\b|\b(has no|is not on the bank line) [\w -]*any more\b|\bwas already answered\b/i;
// "Out of date: P-… changed since Claude proposed this" is not harmless: the suggestion is wrong now and is turned down.
export const harmless = (text) => !/^Out of date\b/.test(String(text || '')) && HARMLESS.test(String(text || ''));
/** "18 accepted · 2 already done · 5 not done" (pure): the one line the page shows after a batch (2.88.3: rows already done apart). */
export function batchLine(word, results) {
  const res = results || [], good = res.filter((x) => x && x.ok).length, already = res.filter((x) => x && !x.ok && x.already).length;
  const bad = res.length - good - already;
  return `${good} ${word}${already ? ` · ${already} already done` : ''}${bad ? ` · ${bad} not done` : ''}`;
}

/**
 * 2.88.3: a row whose step is already done, read from its record before anything else is checked, or ''. A retry after a call that
 * stopped half way (the 25 Dec run: 23 of 25 were saved, the page never heard) sends rows that are done: each is skipped at once as
 * "already done" (neutral on the page, never kept as a refusal or a problem), so a retry is harmless and costs nothing. Only Claude's
 * proposals are read this way (rowFacts reads them anyway); every other row goes to its own route, which refuses a repeat itself.
 */
export function alreadyDone(step, row, rec, admin) {
  // 2.88.8: a bank line repair turned down (dropped) that is no longer open: dropped by someone already, or made.
  if (row && row.group === 'rep' && step === 'reject' && rec && rec.status && rec.status !== 'open') return `${idOfKey(row.key)} was already ${rec.status === 'dropped' ? 'dropped' : 'done'}.`;
  if (!row || row.group !== 'prop' || !rec || !rec.status) return '';
  const no = rec.no || idOfKey(row.key), mine = (x) => x && String(x.byEmail || '').toLowerCase() === String((admin && admin.email) || '').toLowerCase();
  const who = (x) => (mine(x) ? 'you' : (x && x.by) || 'an admin'); // as proposals.acceptBlock says it
  if (step === 'accept' && rec.status === 'accepted') return `${no} was already accepted by ${who(rec.accepted)}: waiting for a second admin to confirm it.`;
  if (step === 'accept' && rec.status === 'confirmed') return `${no} was already confirmed.`;
  if (step === 'confirm' && rec.status === 'confirmed') return `${no} was already confirmed${rec.confirmed && mine(rec.confirmed) ? ' by you' : ''}.`;
  if (step === 'reject' && rec.status === 'rejected') return `${no} was already turned down.`;
  if (step === 'unaccept' && rec.status === 'proposed') return `${no} was already taken back: it waits to be accepted.`; // 2.88.9
  return '';
}

/* ---------------- 2.88.3: the evidence on the row, for kinds that move no money ---------------- */

/**
 * The owner's decision of 25 Dec 2026 ("2nd admin has to open every single one? no bulk action?", then "yes build the first option"):
 * Claude's proposals of these kinds change a record and move no money, hide none and change no hold: their bank line, the payment as it
 * is and the change show on the row itself when the admin taps "Show these on the rows", and showing them counts as this admin opening
 * them, so a second admin can tick all and Confirm 25 at once. Every other kind (setAmount, removeCopy, moveToLine, declinePending,
 * bookBankLine, tieHandMoney, a put-back, any kind not named here) and every other row (undo suggestions, repairs, top-ups, ties) keeps
 * its own Open, one by one. 2.91.7: untieSecondLine is retired (none was made), so it is no longer one of them.
 * The kind is the stored proposal's (rowFacts), never the page's.
 */
// The review of #344: tieHandMoney is not one of them: it counts in the rand caps and decides whose money a bank line is, so it keeps Open.
export const INLINE_KINDS = Object.freeze(['setMethod', 'setPaidDate']);
/** May this row's evidence be shown on the row (by its stored kind)? */
export const inlineKind = (row) => !!row && row.group === 'prop' && !row.likely && INLINE_KINDS.includes(row.kind);

/**
 * Why this proposal's evidence cannot be shown on the row and counted as opened, or '' (pure). prop: the stored proposal; pay: its
 * payment now (or null); lines: Map(key => saved bank line) of the lines read. Only while it waits; never when it needs a bank statement
 * (opened one by one); only when every bank line it needs is saved and there is something to show (the evidence must exist: nothing is
 * counted as opened when nothing was shown). The owner's decision of 25 Dec 2026, "show slips inline too": a payment's slip no longer
 * stops it here; the server serves the slip with the row, and a slip that could not be served stops that row (adminApprovalOpen).
 */
export function inlineBlock(row, prop, pay, lines) {
  const no = (prop && prop.no) || idOfKey(row && row.key);
  if (!prop) return 'Proposal not found.';
  if (!inlineKind({ group: 'prop', kind: prop.ofKind && prop.kind === 'putBack' ? 'putBack' : prop.kind })) return `${no} is not shown on its line: open it on its own (tap Open).`;
  const st = P.statusNow(prop);
  if (!P.WAITING.includes(st)) return `${no} is ${st} now.`;
  if (isLikely(prop)) return `Claude is not certain of ${no}: open it on its own (tap Open).`; // 2.105.0
  if (prop.needStatement) return `${no} needs its bank statement: tap Open.`;
  const need = needLines(prop);
  if (!need.length && !slipOn(pay)) return `${no} has no bank line or slip to show: tap Open.`;
  const gone = need.filter((k) => !(lines && lines.get(k)));
  if (gone.length) return `${no}: bank line ${gone.map((k) => String(k).slice(0, 7)).join(', ')} is not saved any more. Fix it by hand.`;
  return '';
}
/** Has this payment a slip (in the app or in Google Drive; as topup.hasSlip)? */
export const slipOn = (pay) => !!(pay && (pay.file || (pay.archived && pay.archived.driveId)));
/** The bank lines a proposal's second admin must see: its own (unless needLine is false) and, for a move or untie, the one it is on. */
export const needLines = (prop) => [prop && prop.needLine !== false ? (prop.change || {}).lineKey : '', ((prop && prop.change) || {}).fromKey].filter(Boolean);

/**
 * What the row shows (pure): { lines: [{ key, d, in, desc }], facts: [[label, value]] }. The bank line's words with account numbers
 * masked (checks.maskAccounts), its amount and date; the payment as it is now (amount, method, paid date); the change. Never a name.
 */
export function inlineEvidence(prop, pay, lines) {
  const ch = prop.change || {}, t = prop.target || {};
  const out = { lines: [], facts: [] };
  for (const k of needLines(prop)) {
    const l = lines.get(k);
    out.lines.push({ key: k, d: String(l.d || ''), in: c2(l.in), desc: maskAccounts(String(l.desc || '')), ...(k === ch.fromKey ? { from: true } : {}) });
  }
  if (pay) out.facts.push([`${pay.no} now`, `${R(pay.amount)} · ${pay.method || 'no method'} · paid ${pay.paidOn || 'no date'}`]);
  else if (t.bp) out.facts.push(['Member', String(t.bp)]);
  const change = {
    setMethod: () => `method ${ch.was || (pay && pay.method) || ''} to ${ch.method}`,
    setPaidDate: () => `paid date ${ch.was || (pay && pay.paidOn) || ''} to ${ch.date} (${ch.lineKey ? `the bank line's date: ${(lines.get(ch.lineKey) || {}).d || ''}` : `the slip's date${(prop.evidence || {}).slipDate ? `: ${prop.evidence.slipDate}` : ''}`})`,
  }[prop.kind];
  if (change) out.facts.push(['Change', change()]);
  if (prop.reason) out.facts.push(['Why', String(prop.reason)]);
  if (prop.effect) out.facts.push(['If you do this', effectLines(prop.effect).join(' ')]); // 2.105.0
  return out;
}
