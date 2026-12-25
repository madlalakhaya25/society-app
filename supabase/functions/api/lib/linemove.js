// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.86.0, "Move a payment to its own bank line" (the owner, 25 Dec 2026: "build the move repair, merge when green"). The money check of 24
// Dec found confirmed payments tied to the wrong bank line while their own line sits free: P-0533 is on a 29 Nov R150 line that is really
// money an admin added by hand that day, while its own 3 Dec R150 line is free; P-0254 the same with 24 Nov and 28 Nov. The bank line
// repair of 2.40.0 (bankrepair.js "move") only gives a line to a payment that has none; nothing moved a payment OFF its wrong line onto a
// FREE line that is its real money. Now Claude can propose it as a kind of its proposals (2.84.0 machinery: caps, a switch per kind that
// starts off, two different admins, put back within 30 days, the log and This week):
//   moveToLine  payment P is moved from bank line X to the free bank line Y. Only when: the same member and the same amount as Y; Y is free
//               (nothing recorded, tied, parked, noted, hand-tied, suggested for another payment, or held by a deposit or a waiting
//               [2.88.1: or a cash deposit line up to R10 more, MOVE_CASH_EXTRA, the extra kept as the deposit fee]
//               payment; a waiting copy on Y is named: "remove or reject P-… first"); Y's date is within 3 days of P's paid date or a
//               date read on its slip; Y names the member alone (their BP number, or a name that fits only them); P is on X alone (one
//               bank record, X); X's records are the app's (a statement line record, or a deposit recorded from that line), never a
//               split, a cash batch or a deposit added by hand. After the move X is free and holds nothing of P (never counted twice);
//               when X fits money that member's admin added by hand, the save ties it there (the review of #335; else X is held).
// No money moves: it changes records only, so two different admins approve (registerKind refuses one). A proposal kind fits better than
// a bankRepair row (bankrepair.js): that machinery has no put-back, no per-kind switch, no caps and no "B opens the lines" rule, and a
// super admin asks for every row; the proposals have all of those, and B opens BOTH bank lines (the old and the new) before confirming.
// These are the pure rules (tested with made-up data); adminlinemove.js reads the records, registers the kind and makes the change.
import { cleanReason, snapshotDiff, PUT_BACK_DAYS } from './proposals.js';
import { namesOnly, payDays, handHints, entryOf, takenOffBlock, handTied, lineSays } from './banktools.js';
import { byHand } from './payhistory.js';
import { useBackOf } from './advance.js';
import * as rules from './rules.js';
import { rand } from './fmt.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const CENT = 0.004;
const DAY = 864e5;
const PAY_NO = /^P-\d{4,6}$/;
const LINE_KEY = /^L[0-9a-f]{16}$/;
const short = (k) => String(k || '').slice(0, 7);
const apart = (a, b) => (a && b ? Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY) : Infinity);
/** A deposit record made from a statement line (adminRecordFromStatement), not one added by hand. As withdraw.js. */
export const fromStatement = (id) => /^line[0-9a-f]{24}$/.test(String(id || ''));
/** The new line must be this many days or less from the payment's paid date or a date read on its slip (bank-statement-check 6d). */
export const MOVE_DAYS = 3;
/**
 * 2.88.1: a payment may move to a CASH DEPOSIT line (its words say cash or ATM, not "Payment Received") that is up to this many rand more
 * than the payment; the extra is the deposit fee the member added, kept by the society (P-0777: R150 on the 8 Dec R160 cash line). The
 * owner's decision of 25 Dec 2026 ("allow R10 on moves to cash lines"), relayed through the coordinating session and to be confirmed by
 * him on the pull request. Moves only: a top-up still waits for R5 more (topup.CASH_FEE), and an EFT line must be the payment's amount.
 */
export const MOVE_CASH_EXTRA = 10;
/** How much more the new line is than the payment that may be kept as the fee: 0 for the same amount, the extra for a cash line within
 *  MOVE_CASH_EXTRA, or -1 when it does not fit (less, more than that, or more on a line that is not a cash deposit). */
export function moveExtra(line, amount) {
  const extra = c2(c2(line && line.in) - c2(amount));
  if (Math.abs(extra) <= CENT) return 0;
  if (extra > 0 && extra <= MOVE_CASH_EXTRA + CENT && lineSays(line && line.desc) === 'Cash deposit') return extra;
  return -1;
}
const hand = (why) => ({ state: 'hand', why }), stale = (why) => ({ state: 'stale', why });
const LIVE = ['to-check', 'confirmed'];

/** What Claude sends, cleaned: { payNo, fromKey (the line it is on now), lineKey (its own free line), reason } or { error }. */
export function cleanMove(x) {
  const r = x || {}, payNo = String(r.payNo || ''), fromKey = String(r.fromKey || ''), lineKey = String(r.lineKey || '');
  if (!PAY_NO.test(payNo)) return { error: 'payNo must be a payment number like P-0101.' };
  if (!LINE_KEY.test(fromKey)) return { error: `${payNo}: fromKey must be the key of the bank line it is tied to now (L and 16 letters or digits).` };
  if (!LINE_KEY.test(lineKey)) return { error: `${payNo}: lineKey must be the key of its own free bank line (L and 16 letters or digits).` };
  if (fromKey === lineKey) return { error: `${payNo}: fromKey and lineKey are the same bank line.` };
  const why = cleanReason(r.reason);
  if (why.error) return { error: `${payNo}: ${why.error}` };
  return { payNo, fromKey, lineKey, reason: why.reason };
}

/**
 * What holds a bank line, so it is not free (pure). line: the saved bank line; tie: its statementLines record or null; deps: deposits that
 * are this line (banklines.depositKeys, any status); fitDeps: deposits added by hand with no line key of the line's day and money (Bank vs
 * app may not have matched them when two lines fit); owners: { [no]: { bp, status } } of the payments its records name; no: the payment
 * being moved there (its own suggestion is fine). Returns why it is not free, or ''.
 */
export function heldBy(line, { tie = null, deps = [], fitDeps = [], owners = {}, no = '' } = {}) {
  const L = `bank line ${short(line && line.key)}`;
  const waitingOf = (nos) => nos.find((n) => owners[n] && owners[n].status === 'to-check');
  if (handTied(line)) return `${L} is tied to money added by hand`;
  if (line.park) return `${L} is parked in Bank vs app`;
  if (tie) {
    const nos = (tie.payNos || []).map(String);
    if (!nos.length) return `${L} is dealt with already (a note)`;
    const w = waitingOf(nos);
    if (w) return `${L} holds ${w}, waiting for a check: remove or reject ${w} first`;
    const other = nos.find((n) => owners[n] && owners[n].bp && owners[n].bp !== (owners[no] || {}).bp);
    return other ? `${L} is tied to another member's payment (${other} ${owners[other].bp})` : `${L} is tied to ${nos.join(', ')}`;
  }
  for (const d of deps || []) {
    if (!d) continue;
    // Any deposit linked to a payment holds the line (Bank vs app counts it), whatever that payment's status: a person frees it first.
    if (d.status === 'assigned') {
      if (d.payNo && owners[d.payNo] && owners[d.payNo].status === 'to-check') return `${L} holds ${d.payNo}, waiting for a check: remove or reject ${d.payNo} first`;
      return `${L} was recorded as ${d.payNo || 'a deposit'}`;
    }
    if (['open', 'set aside'].includes(d.status)) return `${L} is held by a deposit added by hand (${String(d.id || '').slice(0, 10)})`;
  }
  const dep = (fitDeps || []).find((d) => d && d.payNo !== no && ['open', 'set aside', 'assigned'].includes(d.status));
  if (dep) return `a deposit added by hand (${String(dep.id || '').slice(0, 10)}) of ${rand(dep.amount)} on ${dep.date} may be ${L}`;
  const sug = line.suggest && (line.suggest.payNos || []).map(String);
  if (sug && sug.length && !(sug.length === 1 && sug[0] === no)) return `${L} is suggested for ${sug.join(', ')}: a person decides that first`;
  return '';
}

/**
 * The records on the line the payment is on now, checked: only the app's own ties of that payment alone (a statement line record, or a
 * deposit recorded from the line), so all of them can go and come back exactly. Returns why not, or ''.
 */
export function fromBlock(no, { ties = [], deps = [] } = {}) {
  for (const t of ties) {
    if (!t) continue;
    const nos = (t.payNos || []).map(String);
    if (nos.length !== 1 || nos[0] !== no) return `bank line ${short(t.key)} is not tied to ${no} alone`;
    if (t.how === 'split' || t.batch) return `bank line ${short(t.key)} is ${t.batch ? `a cash batch's (${t.batch})` : 'split across members'}`;
    if (t.pendingTopUp) return `bank line ${short(t.key)} is held for top-up ${t.pendingTopUp}`;
  }
  for (const d of deps) {
    if (!d || d.status !== 'assigned' || d.payNo !== no) return `a deposit on that bank line is not ${no}'s (${String((d && d.id) || '').slice(0, 10)})`;
    if ((d.alsoPays || []).length) return `the deposit on that bank line also pays ${d.alsoPays.join(', ')}`;
    if (!fromStatement(d.id)) return `${no} was linked to a deposit added by hand (${String(d.id).slice(0, 10)}): a person moves it`;
  }
  return '';
}

/**
 * The old line's own money, once it is free (adminlinemove ties it in the move's save when handTiePlan holds): the money that member's admin added by hand that the old line fits (the same rule as
 * tieHandMoney's candidates, banktools.handHints: same amount, 7 days, the line names that member alone, not used, not taken off), or
 * null. credits: the member's credit lines (with entry ids); handTies: private/handTies; people: the roster; changes: credit changes.
 */
export function nextTie(bp, from, { credits = [], handTies = {}, people = [], changes = [] } = {}) {
  if (!from) return null;
  const free = { ...from, handTie: null, park: null };
  const entries = (credits || []).filter((e) => e && byHand(e) && !useBackOf(String(e.reason || '')) && !takenOffBlock(e, { credits, changes }))
    .map((e) => ({ id: e.entry || entryOf(bp, e), bp, amount: c2(e.amount), day: rules.saDay(rules.whenMs(e.at) || 0) }));
  const { hints } = handHints({ entries, lines: [free], handTies, people });
  return hints.length === 1 ? { kind: 'tieHandMoney', bp, entry: hints[0].entry, lineKey: from.key, amount: hints[0].amount, day: hints[0].day } : null;
}

/**
 * moveToLine, checked (pure). facts: { p, member, ties, loose (topup.bankTies of p), from: the saved line it is on (bankLines), fromTies:
 * statementLines records on it, fromDeps: deposits that are it, to: its own saved line, toTie: statementLines record of it or null, toDeps,
 * fitDeps, owners: { [no]: { bp, status, amount, topUpOf } } of the payments named on the new line, people (the roster), payments: the
 * member's payments (for one of the same money with no bank line), tied: Set of payment numbers that have a bank line, batch, boss,
 * credits, handTies, changes }.
 * Returns { state: 'ok', diff: 0, amount, from: { key, d, in }, to: { key, d, in }, next } or { state: 'stale' | 'hand', why }.
 */
export function movePlan(prop, f = {}) {
  const t = (prop && prop.target) || {}, ch = (prop && prop.change) || {};
  const { p, member, ties = [], loose = [], from, fromTies = [], fromDeps = [], to, toTie = null, toDeps = [], fitDeps = [], owners = {}, people = [],
    payments = [], tied = new Set(), batch = '', boss = '' } = f;
  if (!p) return stale(`${t.payNo} was not found`);
  if (prop.before) { const moved = snapshotDiff(prop.before, p); if (moved) return stale(`${p.no} changed since Claude proposed this: ${moved}`); }
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || 'not confirmed').replace(/-/g, ' ')} now`);
  if (!member || member.status !== 'active') return hand(`${(member && member.bp) || p.bp} is not an active member`);
  if (boss && String(p.bp).toUpperCase() === String(boss).toUpperCase()) return hand(`${p.no} is the membership of the admin Claude works for`);
  if (p.topUpOf) return hand(`${p.no} is a top-up of ${p.topUpOf}`);
  if ((p.topUps || []).length || p.topUpOpen) return hand(`${p.no} has a top-up (${[...(p.topUps || []), p.topUpOpen].filter(Boolean).join(', ')})`);
  if (batch) return hand(`${p.no} is in cash batch ${batch}`);
  if (ch.fromKey === ch.lineKey) return hand('the two bank lines are the same');
  // Where it is now: one bank record, the old line, tied to it alone.
  if (loose.length) return hand(`${p.no} has a bank record that is not a line of a saved bank statement`);
  if (ties.length !== 1) return hand(ties.length ? `${p.no} has ${ties.length} bank lines, not one` : `${p.no} has no bank line: it is tied with a tie, not moved`);
  const T = ties[0];
  if (T.key !== ch.fromKey) return stale(`${p.no} is not on bank line ${short(ch.fromKey)} any more`);
  if (T.nos.length !== 1 || T.nos[0] !== p.no) return hand(`bank line ${short(ch.fromKey)} is not tied to ${p.no} alone (${T.nos.join(', ')})`);
  if (!from) return hand(`bank line ${short(ch.fromKey)} is not saved`);
  const fb = fromBlock(p.no, { ties: fromTies, deps: fromDeps });
  if (fb) return hand(fb);
  // Where it goes: its own saved money-in line, free, of exactly its amount.
  if (!to) return hand(`bank line ${short(ch.lineKey)} is not saved`);
  if (!(c2(to.in) > 0) || c2(to.out) > 0) return hand(`bank line ${short(ch.lineKey)} is not money in`);
  const fee = moveExtra(to, p.amount);
  if (fee < 0) return hand(`bank line ${short(ch.lineKey)} is ${rand(to.in)}, ${p.no} is ${rand(p.amount)}: ${c2(to.in) > c2(p.amount) && lineSays(to.desc) === 'Cash deposit' ? `more than ${rand(MOVE_CASH_EXTRA)} more` : c2(to.in) > c2(p.amount) ? 'more, and it is not a cash deposit line' : 'not the same amount'}`);
  const held = heldBy(to, { tie: toTie, deps: toDeps, fitDeps, owners: { ...owners, [p.no]: { bp: p.bp, status: p.status } }, no: p.no });
  if (held) return hand(held);
  // The owner's rule: the line names this member alone (their BP number and no other, or a name that fits only them).
  if (!namesOnly(to.desc, p.bp, people)) return hand(`bank line ${short(ch.lineKey)} does not point at ${p.bp} alone (their BP number and no other, or a name that fits only them)`);
  const days = payDays(p);
  if (!days.length) return hand(`${p.no} has no paid date or slip date to compare`);
  if (!days.some((x) => apart(x, to.d) <= MOVE_DAYS)) return hand(`${p.no} says ${days.join(', ')}, bank line ${short(ch.lineKey)} is ${to.d}: more than ${MOVE_DAYS} days apart`);
  // Another payment of the same member and money with no bank line may be the new line's money: a person decides.
  const rival = (payments || []).find((x) => x && x.no !== p.no && LIVE.includes(x.status) && !x.topUpOf && !tied.has(x.no)
    && moveExtra(to, x.amount) >= 0 && apart(x.paidOn, to.d) <= MOVE_DAYS);
  if (rival) return hand(`${rival.no} (${rand(rival.amount)}, ${rival.paidOn || 'no date'}) has no bank line and may be bank line ${short(ch.lineKey)}'s money`);
  const next = nextTie(p.bp, from, f);
  return { state: 'ok', diff: 0, amount: c2(p.amount), from: { key: from.key, d: from.d || '', in: c2(from.in) }, to: { key: to.key, d: to.d || '', in: c2(to.in) }, next, ...(fee > 0 ? { fee } : {}) };
}

/**
 * The review of #335 (medium): the old line is free after a move, and when it is not tied to money added by hand in the same save it may
 * still be that money, or nobody's. While the move can be put back (PUT_BACK_DAYS from the move), recording it (from the statement, or as
 * a deposit added or linked by hand) is refused: a person ties it to the right money with two admins, or puts the move back. After that
 * the mark only warns (movedOffNote). line: the saved bank line (bankLines/X). Returns the refusal, or ''.
 */
export function movedOffStop(line, now = Date.now()) {
  const m = offMark(line);
  if (!m || handTied(line)) return '';
  const at = rules.whenMs(m.at) || 0;
  if (now - at > PUT_BACK_DAYS * DAY) return '';
  return `This line had ${m.payNo} ${m.how} it${m.prop ? ` (${m.prop})` : ''}: tie it to the right money, or put the ${m.what} back.`;
}
/**
 * The mark a line keeps when a payment was taken off it: moved (moveToLine, movedOff) or untied (2.88.1 untieSecondLine, untiedFrom; the
 * security review of #341: a freed line is held the same way, so it is never recorded as new money while the untie can be put back).
 */
function offMark(line) {
  const m = line && line.movedOff, u = line && line.untiedFrom;
  if (m && m.payNo) return { ...m, how: 'moved off', what: 'move' };
  if (u && u.payNo) return { ...u, how: 'taken off', what: 'untie' };
  return null;
}
/** After the PUT_BACK_DAYS, the mark kept on the line, for the admin who checks a payment recorded from it (words only), or ''. */
export const movedOffNote = (line) => { const m = offMark(line); return m && !handTied(line) ? ` This bank line had ${m.payNo} ${m.how} it${m.prop ? ` (${m.prop})` : ''}: check it is this payment's money.` : ''; };

/** The move this proposal made, as the payment keeps it (lineMoves), or null. */
export const moveOf = (p, propNo) => ((p && p.lineMoves) || []).find((x) => x && x.prop === propNo) || null;

/**
 * Putting a move back (pure): the payment is still confirmed and this move is its last, not put back; the new line still holds this move
 * alone; the old line is free again (nothing recorded, tied, hand-tied or parked on it meanwhile). facts: { p, toTie, fromTie, fromLine,
 * fromDeps: every deposit that may be the old line now, read in the save (the ones kept on the move, depositId of the line, those Bank vs
 * app maps to it by line key or by date and amount); null when gone }. The review of #335 (high): a deposit recorded or added on the old
 * line since the move, put back beside the old records, would count the line twice. Only a hand tie this move made itself is taken off
 * by the put-back. Returns { state: 'ok', diff: 0, amount, move } or why not.
 */
export function moveBackPlan(orig, { p, toTie = null, fromTie = null, fromLine = null, fromDeps = [] } = {}) {
  if (!p) return stale('the payment was not found');
  if (p.status !== 'confirmed') return stale(`${p.no} is ${String(p.status || '').replace(/-/g, ' ')} now`);
  const moves = (p.lineMoves || []).filter(Boolean), last = moves[moves.length - 1];
  if (!last || last.prop !== orig.no || last.back) return stale(`${p.no} was moved again after ${orig.no}`);
  if (!toTie || toTie.prop !== orig.no || (toTie.payNos || []).length !== 1 || toTie.payNos[0] !== p.no) return hand(`bank line ${short(last.to)} was changed after ${orig.no}`);
  const since = (what) => hand(`bank line ${short(last.from)} was recorded or tied since the move (${what}): put that back first`);
  if (fromTie) return since((fromTie.payNos || []).length ? `tied to ${fromTie.payNos.join(', ')}` : 'a note');
  const dep = (fromDeps || []).find((d) => d && (!d.status || ['assigned', 'open', 'set aside'].includes(d.status)));
  if (dep) return since(dep.payNo ? `recorded as ${dep.payNo}` : `a deposit ${String(dep.id || '').slice(0, 10)}`);
  if (handTied(fromLine) && fromLine.handTie.prop !== orig.no) return since(`tied to money added by hand${fromLine.handTie.prop ? ` by ${fromLine.handTie.prop}` : ''}`);
  if (fromLine && fromLine.park) return hand(`bank line ${short(last.from)} is parked now`);
  return { state: 'ok', diff: 0, amount: c2(p.amount), move: last };
}

/**
 * Candidates for Claude (pure, numbers only): confirmed payments on one bank line alone, of another day than their own, where one free
 * money-in line of the same amount, naming that member alone, is within 3 days of their paid or slip date. A hint, never proof: Claude
 * checks the statement and the slip before it proposes. pays: confirmed payments; tiesOf(no) -> { ties, loose }; free: the free lines;
 * people: the roster. Returns [{ kind: 'moveToLine', payNo, bp, fromKey, lineKey, amount, fromD, d }].
 */
export function moveHints({ pays = [], tiesOf = () => ({ ties: [], loose: [] }), free = [], people = [] } = {}) {
  const out = [];
  for (const p of pays) {
    if (!p || p.status !== 'confirmed' || p.topUpOf) continue;
    const { ties, loose } = tiesOf(p.no);
    if (loose.length || ties.length !== 1 || ties[0].nos.length !== 1) continue;
    const days = payDays(p), T = ties[0];
    // The shape of 24 Dec: the line it is on is more than 3 days from every date the payment says (P-0533: 29 Nov, its slip 3 Dec).
    if (!days.length || days.some((x) => apart(x, T.day) <= MOVE_DAYS)) continue;
    const fit = free.filter((l) => l && l.key !== T.key && moveExtra(l, p.amount) >= 0 && days.some((x) => apart(x, l.d) <= MOVE_DAYS) && namesOnly(l.desc, p.bp, people));
    if (fit.length === 1) out.push({ kind: 'moveToLine', payNo: p.no, bp: p.bp, fromKey: T.key, lineKey: fit[0].key, amount: c2(p.amount), fromD: T.day, d: fit[0].d, ...(moveExtra(fit[0], p.amount) > 0 ? { fee: moveExtra(fit[0], p.amount) } : {}) });
  }
  return out;
}
