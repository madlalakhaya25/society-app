// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1, undo other money (the owner, 26 Dec 2026: "build undo for other money"). Other money in or out (M-…, money.js) that a second
// admin confirmed by mistake: a full admin asks, with a reason, and a different full admin approves it in To do > Needs your approval
// (fixes.js, kind undoOther; a super admin alone while "Super admin confirms alone" is on, as for undoPayment). In one save the record is
// read again and must still be confirmed; it becomes undone (never deleted) and a new ledger entry takes its money back out
// (ledger.otherUndoEntry). Claude (the robot) can never ask, approve or make it. The calls are in adminotherundo.js.
//
// Never when undoing would leave a bank line or a booking pointing at nothing (the safe choice: refuse, never free a line here):
//   line, prop       booked from a bank line by Claude's proposal (bookBankLine): put it back from the proposal, which frees the line
//                    in the same save as its own entry.
//   reverses,        a put-back of such a booking, or a booking already put back: those two belong together.
//   reversedBy
//   fixes, amountNow, corrected in Bank and fixes (otherCorrect): its amount was changed or it was matched to a bank line there; it is
//   bankLine         put right there.
//   corrects         (2.105.0) paired with the payments it corrects (paircorrection.js): the pair is put back first.
// 2.91.1, the review of #356: money out with no line of its own can still explain saved money-out bank lines, by amount and date
// (moneyout.otherFor) or as the sum of several lines (moneyout.inLedger groups). One or more lines matched one by one: the ask and the
// approval row say which, because after the undo they show as money out not in the app. A sum of several lines: refused (the safe
// choice; those lines are real money that only this record explains together, so they are looked at in Bank and fixes first).
// Pure rules, no store access: the unit tests check them.
import { partAmount } from './moneyout.js';
import { pairedWords } from './pairwords.js';

/** The fix kind (fixes.js TWO_ADMIN_FIXES; web/admin/adminnav.js keeps the same list). */
export const KIND = 'undoOther';
export const LABEL = 'Undo confirmed other money';
export const WHY_MIN = 3;
export const WHY_MAX = 160;

/** The reason: 3 to 160 letters, never a number of 9 or more digits (a cellphone, ID or account number). { why } or { error }. */
export function undoWhyOf(v) {
  const why = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  if (why.length < WHY_MIN) return { error: `Say why, in at least ${WHY_MIN} letters (it is kept in the log).` };
  if (why.length > WHY_MAX) return { error: `Say why in at most ${WHY_MAX} letters.` };
  if (/\d{9,}/.test(why.replace(/[\s-]/g, ''))) return { error: 'Never a cellphone, ID or account number in the reason. Say it in words.' };
  return { why };
}

/**
 * Why this other money record cannot be undone now, or ''. o: the others record (M-…); entry: its ledger entry (oth-M-…) or null.
 */
export function undoOtherBlock(o, entry) {
  if (!o || !/^M-\d{4,6}$/.test(String(o.no || ''))) return 'Entry not found.';
  if (o.status === 'undone') return `${o.no} was already undone.`;
  if (o.status !== 'confirmed') return `Only confirmed other money is undone. ${o.no} is ${o.status === 'to-check' ? 'still waiting for a second admin: reject it there' : 'not confirmed'}.`;
  // 2.93.0: money in with no member booked with Money out (moneyin.js) keeps its bank line, as a money-out booking does: not undone here.
  if (o.booking) return `${o.no} was booked from a bank line with Money out (${o.booking}). It stays with its bank line, as money out booked there does, so it is not undone here: ask a developer if it is wrong.`;
  if (o.line || o.prop) return `${o.no} was booked from a bank line by Claude's proposal${o.prop ? ` ${o.prop}` : ''}. Put it back from that proposal instead: the bank line is then free again in the same save.`;
  if (o.reverses) return `${o.no} puts back ${o.reverses}. The two belong together, so it is not undone on its own.`;
  if (o.reversedBy) return `${o.no} was already put back by ${o.reversedBy}.`;
  if ((Array.isArray(o.fixes) && o.fixes.length) || o.amountNow != null || o.bankLine) return `${o.no} was corrected in Bank and app. Put it right there, so its bank line and its corrections stay together.`;
  if (o.corrects) return `${o.no} is paired with ${pairedWords(o.corrects)}, which it corrects (${o.corrects.prop}). Put that back first: Bank and app, What Claude did.`; // 2.105.0
  if (!entry) return `${o.no} has no entry in the money ledger. Look at the ledger check first.`;
  if (entry.dir !== o.dir || Math.abs(Number(entry.amount) - Number(o.amount)) >= 0.005) return `${o.no}'s ledger entry does not match it. Look at the ledger check first.`;
  return '';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-03" -> "3 Dec 2026" (the day as written, no time zone). */
export const dayText = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : ''; };

/**
 * The saved money-out bank lines this record explains now. known: moneyout.inLedger(every saved line, …); lines: Map(key => line).
 * -> { keys: [line keys, sorted], lines: [{ key, d, amount }], group: true when it is the sum of several lines }.
 */
export function bankTie(no, known, lines) {
  const g = ((known && known.groups) || []).find((x) => x && x.no === no);
  const keys = g ? [...g.keys] : [...((known && known.single) || new Map())].filter(([, o]) => o && o.no === no).map(([k]) => k);
  keys.sort();
  const by = lines instanceof Map ? lines : new Map();
  return { keys, group: !!g, lines: keys.map((key) => { const l = by.get(key) || {}; return { key, d: l.d || '', amount: partAmount(l, 'out') }; }) };
}

const lineList = (t, rand) => t.lines.slice(0, 4).map((l) => `${dayText(l.d) || 'a day not known'} ${rand(l.amount)}`).join(', ') + (t.lines.length > 4 ? ` and ${t.lines.length - 4} more` : '');

/** For the ask box and the approval row: '' when no bank line is matched to it. */
export function bankNote(t, rand) {
  if (!t || !t.lines.length || t.group) return '';
  const n = t.lines.length;
  return `This explains bank line${n === 1 ? '' : 's'} on ${lineList(t, rand)}. After the undo ${n === 1 ? 'it shows' : 'they show'} as money out not in the app.`;
}

/** A record that is the sum of several bank lines: why it is not undone here, or ''. */
export function bankBlock(no, t, rand) {
  if (!t || !t.group) return '';
  return `${no} is the money of ${t.lines.length} bank lines together (${lineList(t, rand)}). It is not undone here: undone, none of those lines would be explained. Look at those lines in Bank and app first.`;
}

/**
 * One line for Needs your approval (and the ask's log line): the M number, in or out, the day, the amount and what it was for (never
 * who recorded or confirmed it), then the bank lines it explains, if any. The undo's own log line keeps the M number, amount and reason.
 */
export function undoSummary(o, rand, note = '') {
  const what = String(o.reason || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  return [`${o.no} · money ${o.dir === 'in' ? 'in' : 'out'}`, dayText(o.day), rand(o.amount), what].filter(Boolean).join(' · ') + (note ? `. ${note}` : '');
}
