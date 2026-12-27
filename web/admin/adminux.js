// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.1 (the hands-on review of the admin site, 23 Dec 2026): small rules the admin pages follow, as plain functions with no page or
// server access, so the unit tests check them (tests/unit/adminux.test.mjs). The two-admin rules do not change here: the server checks
// every one of them again; these only say on the page what the server would say after a tap.
import * as parts from './parts.js';

/** The label of a button armed for its second tap (shell.js twoStep). Never lowercased: "Tap again: I approve this payout". */
export const tapAgain = (label) => `Tap again: ${String(label || '').trim()}`;

const ms = (v) => (!v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : Date.parse(v) || 0);
const same = (a, b) => !!a && !!b && String(a).toLowerCase() === String(b).toLowerCase();

/**
 * The family's bank letter changed after the payment was filled in: nobody approves it until it is filled in again (the server's
 * waitingBlock says the same).
 */
export const letterChanged = (x) => !!(x && x.bankLetter && x.payout && x.payout.preparedAt && ms(x.bankLetter.changedAt) > ms(x.payout.preparedAt));

/**
 * This admin may approve the payment waiting on an approved request now (the server's adminPayoutApprove): they are one of the
 * approvers, have not approved this version, it is not their own membership, not enough have approved yet, and nothing locks it
 * (a changed account before the phone call, payments stopped, a changed bank letter).
 */
export function mayApprovePayout(x, approvers, me = {}) {
  const p = x && x.payout; if (!p || !me.email) return false;
  const list = (approvers || []).filter((a) => a && a.email);
  if (!list.some((a) => same(a.email, me.email))) return false;
  if (parts.approvalOf(p, me.email)) return false; // already approved this version (payouts.js waitingHtml, the same rule)
  if (me.bp && x.bp === me.bp) return false;
  if (parts.enoughApproved(p, list) || parts.callLocked(p) || (x.partsStop || {}).stopped || letterChanged(x)) return false;
  return x.status === 'approved';
}
/** A fix about paying a family (more than the bank has shown): decided on Families to pay, with the family, never on Approvals (a door there). */
export const FAMILY_FIX = Object.freeze(['overBanked']);
export const isFamilyFix = (f) => !!f && FAMILY_FIX.includes(f.kind);
/** Item 1: the family payments waiting for this admin's approval, counted in To do > Needs your approval. */
export const payoutsForMe = (requests, approvers, me) => (requests || []).filter((x) => mayApprovePayout(x, approvers, me));

/**
 * Item 1: where one approved request stands on Families to pay, in a few words on its closed row. o: { canFill (the server's rule:
 * a part can be filled in now, payouts.js moneyNow), line (it waits its turn: adminnav.js waitsInLine) }. Returns { key, text, me } or null when nothing is to be done now.
 *   line: waits its turn (one contribution at a time) · proof: the last part was paid, its proof is missing
 *   approve: "Waiting for 2 approvals (1 of 2)", with ": you" when this admin is one of those still to approve
 *   pay: approved, to be paid at the bank · fill: a part (or the payment) can be filled in
 */
export function payoutStage(x, approvers, me = {}, o = {}) {
  if (!x || x.status !== 'approved') return null;
  if (o.line) return { key: 'line', text: 'Waits its turn', me: false };
  const p = x.payout, list = (approvers || []).filter((a) => a && a.email);
  if (p) {
    if (parts.enoughApproved(p, list)) return { key: 'pay', text: 'Ready to pay', me: false };
    const need = parts.approvalsNeeded(list) || parts.APPROVALS_NEEDED, got = parts.approvedBy(p, list).length, mine = mayApprovePayout(x, list, me);
    return { key: 'approve', text: `Waiting for ${need} approvals (${got} of ${need})${mine ? ': you' : ''}`, me: mine };
  }
  const last = parts.lastPart(x);
  if (last && !(last.proof && last.proof.file)) return { key: 'proof', text: "Add the bank's proof", me: false };
  if (o.canFill) return { key: 'fill', text: 'Fill in', me: false };
  return null;
}

/** Item 10: the most people on one family list (the member plus 14). A change that would make it longer is never offered to approve. */
export const LIST_MAX = 14;
export const tooManyAfter = (n) => Number(n) > LIST_MAX;
export const TOO_MANY = 'Too many people: reject, or remove someone first.';

/** Item 5: a cellphone number as the server takes it (codes.js normCell): 10 digits starting with 0, or 27 and 9 digits. */
export function cellOk(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.startsWith('27') && d.length === 11) d = '0' + d.slice(2);
  return d.length === 10 && d.startsWith('0');
}
export const CELL_WORDS = 'Use 10 digits, like 072 123 4567.';
/**
 * Item 5: the first problem with a form, checked on the page before anything is sent or armed. rules: [[key, value, kind, words]]
 * with kind 'text' (at least 2 letters), 'reason' (at least 3, as the server asks), 'cell', 'some' (anything), 'digits13', 'amount'
 * (more than R0), 'min:N' (at least N characters) or 'letters:N' (at least N letters, as extra time's reason).
 * Returns [{ key, words }] for every box that is wrong, in order (the page shows each under its box and puts the cursor in the first).
 */
export function formProblems(rules) {
  const bad = [];
  for (const [key, v, kind, words] of rules || []) {
    const t = String(v ?? '').trim(), n = Number(String(kind || '').split(':')[1] || 0);
    const ok = kind === 'cell' ? cellOk(t) : kind === 'reason' ? t.length >= 3 : kind === 'digits13' ? t.replace(/\D/g, '').length === 13 : kind === 'some' ? t.length > 0
      : kind === 'amount' ? Number(t.replace(/[R\s,]/gi, '')) > 0 : /^min:/.test(kind) ? t.length >= n : /^letters:/.test(kind) ? t.replace(/[^A-Za-z]/g, '').length >= n : t.length >= 2;
    if (!ok) bad.push({ key, words: words || (kind === 'cell' ? CELL_WORDS : 'Please fill this in.') });
  }
  return bad;
}

/**
 * Item 6: the question before a new member is added: "Add Thandi Mokoena, 072 123 4560?" (the sign-in link goes to that number, so it
 * is said once more). Names with spaces tidied; the number in groups of 3, 3 and 4.
 */
export function addMemberAsk(name, surname, cell) {
  const n = `${String(name || '').trim()} ${String(surname || '').trim()}`.replace(/\s+/g, ' ').trim();
  let d = String(cell || '').replace(/\D/g, ''); if (d.startsWith('27') && d.length === 11) d = '0' + d.slice(2);
  return `Add ${n}, ${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}?`;
}

/**
 * Item 3: the buttons on a death report instead of the Status list, from the statuses one admin may choose (todoitems.js
 * statusChoices, the server's rules). approve: "Approve this request" (tap twice); reject: "Reject" (opens why); dispute: "Something is
 * wrong (dispute)"; pending: "Back to pending" (a disputed one only). A name hold or a death in the waiting period never shows
 * Approve; once the contribution is open nothing but the note.
 */
export function requestButtons(status, choices) {
  const c = choices || [];
  return { approve: status !== 'approved' && c.includes('approved'), reject: status !== 'rejected' && c.includes('rejected'),
    dispute: status === 'pending' && c.includes('disputed'), pending: status === 'disputed' && c.includes('pending') };
}

/** Item 14: the grey line under To do > On hold: "3 answered, 10 not contacted yet" (answered: chose in the app and need an admin). */
export function holdsLine(rows) {
  const list = rows || [], open = list.filter((r) => !r.told);
  const answered = open.filter((r) => ['help', 'passed'].includes(r.kind)).length + list.filter((r) => r.kind === 'leave' && r.ready).length;
  const quiet = open.filter((r) => r.kind === 'silent').length;
  return [answered ? `${answered} answered` : '', quiet ? `${quiet} not contacted yet` : ''].filter(Boolean).join(', ');
}

/**
 * Item 15: the checks on a death report in plain words. Older requests keep the server's words (rules.js requestReview), so they are
 * put in plain words where they are shown.
 */
const CHECK_WORDS = { 'Claimant cellphone differs from login cellphone': "Reported from a cellphone that is not the member's" };
export const checkWords = (t) => CHECK_WORDS[String(t || '').trim()] || t;
/** Item 15: one word for each admin role ("limited admin", never "Helper"). */
export const roleWord = (role) => (role === 'full' ? 'Full admin' : 'Limited admin');
/**
 * 2.103.0: the words next to an admin on Admins and PINs: a deputy (a super admin the owner made, admin.js adminSetDeputy), the super admin
 * set by data, or the plain role. a: the admin's record.
 */
export const adminWord = (a) => (a && a.role === 'full' && a.super === true ? (a.deputy ? 'Full admin, deputy' : 'Super admin') : roleWord(a && a.role));
/** What a deputy may do, in one line (the waiting change at the top of To do). */
export const DEPUTY_MAY = 'a super admin, who can confirm payments, confirm alone while that switch is on, and change the society settings';
/** What the owner may do with this admin: 'make' a deputy, 'stop' it, or '' (a limited admin, an owner). owners: society.owners. */
export function deputyStep(a, owners = []) {
  if (!a || a.role !== 'full' || (owners || []).some((x) => String(x).toLowerCase() === String(a.email || '').toLowerCase())) return '';
  return a.super === true ? 'stop' : 'make';
}

/** Item 19: closing removed members only before 23 Dec 2026 (2.55.6): an old closed contribution says so, next to "removed". */
export const REMOVE_ENDED = '2026-12-23';
export const removedLabel = (n) => `${n} ${n === 1 ? 'member' : 'members'} removed (before 23 Dec 2026)`;

/**
 * Item 9: the family changes this admin keyed in that another admin rejected in the last 7 days and that they have not marked as seen,
 * newest first: To do says each once, with why ("Not approved by Admin B: Listed twice").
 */
export const REJ_DAYS = 7;
export function rejectedForMe(list, seen = [], now = Date.now()) {
  return (list || []).filter((a) => a && a.status === 'rejected' && !seen.includes(a.id) && now - ms(a.decidedAt) < REJ_DAYS * 864e5)
    .sort((a, b) => ms(b.decidedAt) - ms(a.decidedAt));
}
export const rejectedLine = (a) => `${a.bp}: ${a.person && a.person.name ? a.person.name : 'a family change'} was not approved by ${a.decidedBy || 'another admin'}${a.rejectedWhy ? `: ${a.rejectedWhy}` : '.'}`;

/*
 * 2.88.9, "Mark an admin away" (26 Dec 2026: the third admin is away for days, and Approvals counted him as one who could confirm). A
 * super admin marks a full admin away until a day (at most 30 days ahead) on More > Admins, or back now; the server keeps it on the
 * admin's record (away: { until, by, at }) and stops counting them as one who could confirm (proposals.js confirmersOf). It is only a
 * count: they still sign in and act. Only the admins page shows it ("(away until Mon, 28 Dec)"); Approvals shows only the numbers.
 */
export const AWAY_MAX_DAYS = 30;
/** Today in South Africa (yyyy-mm-dd), as the server counts the days. */
export const saToday = (now = Date.now()) => new Date(now + 2 * 36e5).toISOString().slice(0, 10);
/** The day an admin is marked away until (yyyy-mm-dd), while that day is not past (the server's proposals.awayNow), or ''. */
export function awayUntil(a, now = Date.now()) {
  const u = String((a && a.away && a.away.until) || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(u) && saToday(now) <= u ? u : '';
}
/** The last day a super admin may choose (today and AWAY_MAX_DAYS more), for the date box's max. */
export const awayLast = (now = Date.now()) => new Date(Date.parse(`${saToday(now)}T00:00:00Z`) + AWAY_MAX_DAYS * 864e5).toISOString().slice(0, 10);
