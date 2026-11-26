// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The society's rules, as plain functions with no database access, so they can be tested on their own.
import * as codes from './codes.js';

const DAY = 864e5;

/** Has the member accepted the current privacy notice, and the current rules when the society has set a rules version? */
function popiaOk(member, society) {
  const privacy = !!(member.popia && member.popia.version === (society.popiaVersion || '1'));
  const rulesOk = !society.rulesVersion || !!(member.rules && member.rules.version === society.rulesVersion);
  return privacy && rulesOk;
}

/**
 * What a member still owes: the once-off registration fee and any open contribution calls.
 * Items already paid, paid from credit, or waiting for an admin to check are left out.
 */
function owedItems(society, member, openCalls, pendingPayments) {
  const pending = new Set();
  (pendingPayments || []).forEach((p) => (p.items || []).forEach((n) => pending.add(String(n))));
  const out = [];
  const regFee = Number(society.regFee || 0);
  if (regFee > 0 && member.status === 'active' && (member.regFee || {}).status !== 'paid' && !pending.has('REG')) {
    out.push({ no: 'REG', label: 'Once-off registration fee', amount: regFee, due: (member.regFee || {}).due || null });
  }
  const paidCalls = member.calls || {};
  (openCalls || []).forEach((c) => {
    if (!c.open || paidCalls[c.id] || pending.has(c.id)) return;
    if (member.status !== 'active') return;
    out.push({ no: c.id, label: `Bereavement contribution for the late ${c.person}`, amount: Number(c.amount || society.levy || 0), due: c.due || null });
  });
  return out;
}

/** Paying contributions in advance: an item like "ADV3" means three future contributions, held as credit.
 *  At most MAX_ADVANCE contributions can be held at once (credit plus advances waiting to be checked). */
const MAX_ADVANCE = 6;
const advanceCount = (items) => {
  const m = (items || []).map((x) => /^ADV([1-6])$/.exec(String(x))).filter(Boolean);
  return m.length === 1 ? Number(m[0][1]) : 0;
};
function advanceRoom(society, member, pending) {
  const levy = Number(society.levy || 0);
  if (!(levy > 0) || member.status !== 'active' || isPaused(society, member, Date.now())) return 0;
  const held = Math.floor(Number(member.credit || 0) / levy);
  const waiting = (pending || []).reduce((t, p) => t + advanceCount(p.items), 0);
  return Math.max(0, MAX_ADVANCE - held - waiting);
}

/** Pay-by date for a member who becomes active now (the old app gave 7 days), or null when the fee is not running. */
function regDueFrom(society, now = Date.now()) {
  if (!(Number(society.regFee || 0) > 0) || society.regFeeLive === false) return null;
  return new Date(now + Math.max(1, Number(society.regDays || 7)) * DAY);
}

/** Paused: an active member whose registration fee is unpaid after the pay-by date. Worked out on the spot, so
 *  there is nothing to switch on or off: when an admin confirms the fee, the member is active again. */
function isPaused(society, member, now = Date.now()) {
  if (!(Number(society.regFee || 0) > 0) || society.regFeeLive === false) return false;
  const f = member.regFee || {};
  return member.status === 'active' && f.status !== 'paid' && !!f.due && toMs(f.due) < now;
}

/** Support is only open to fully paid-up members. Returns the reason, or '' when allowed. */
function feeBlock(society, member) {
  const regFee = Number(society.regFee || 0);
  // As in the old app, the fee only blocks support once an admin has started it.
  if (society.regFeeLive === false) return '';
  if (regFee > 0 && (member.regFee || {}).status !== 'paid') {
    if (isPaused(society, member)) return `Your membership is paused because the R${regFee} registration fee was not paid by the pay-by date. Please pay it. An admin will reactivate you once it is checked.`;
    return `Support is only open to members who have paid the once-off R${regFee} registration fee. Please pay it first, or speak to an admin.`;
  }
  return '';
}

/** The main member, shaped like a family-list person, for reporting the main member's own death. */
function mainAsPerson(member) {
  return { id: 'main', name: `${member.name} ${member.surname}`.trim(), role: 'Main member', relationship: '', requestNo: member.mainRequestNo || '', addedAt: member.joinedAt || null };
}

/** A yyyy-mm-dd date that is not in the future and not before the given year. */
function validPastDate(s, minYear) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
  const t = Date.parse(s + 'T12:00:00+02:00');
  if (isNaN(t)) return false;
  return t <= Date.now() + 14 * 36e5 && new Date(t).getFullYear() >= minYear;
}

/** Things admins should look at before approving a support request. */
function requestChecks({ member, person, dod, claimantCell }) {
  const out = [];
  const dodT = Date.parse(dod + 'T12:00:00+02:00');
  const added = toMs(person.addedAt);
  if (added && dodT < added - DAY) out.push(`Date of death is before this person was listed (${new Date(added).toISOString().slice(0, 10)})`);
  if (person.role !== 'Main member' && claimantCell !== normCell(member.cell)) out.push('Claimant cellphone differs from login cellphone');
  if (member.onHold && member.onHold.since && toMs(member.onHold.since) <= dodT + DAY) out.push(`SUPPORT WAS ON HOLD on the date of death (${member.onHold.callId || 'unpaid contribution'})`);
  return out;
}

function requestStatusText(s) {
  return ({
    pending: 'Received. Our admins are checking it and will phone you.',
    approved: 'Approved. The payment is being arranged.',
    paid: 'Paid. Please check your bank account.',
    rejected: 'Not approved. An admin will contact you to explain.',
    disputed: 'On hold. An admin will contact you.',
  })[s] || 'Received.';
}

/** Loose surname match: ignores case, spaces and one typing mistake. */
function similarName(a, b) {
  const x = String(a || '').toLowerCase().replace(/[^a-z]/g, ''), y = String(b || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!x || !y) return false;
  if (x === y) return true;
  if (Math.abs(x.length - y.length) > 1 || Math.min(x.length, y.length) < 4) return false;
  let i = 0, j = 0, edits = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (x.length > y.length) i++; else if (y.length > x.length) j++; else { i++; j++; }
  }
  return edits + (x.length - i) + (y.length - j) <= 1;
}

function toMs(v) {
  if (!v) return 0;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  const t = Date.parse(v); return isNaN(t) ? 0 : t;
}
function normCell(s) { return codes.normCell(s); }

/** Fully active: active member, registration fee paid, family list registered. */
function fullyActive(m) {
  return m.status === 'active' && (m.regFee || {}).status === 'paid' && (m.family || []).length > 0;
}

/** A South African ID number with a valid check digit (Luhn). */
function saIdOk(id) {
  const d = String(id || '').replace(/\D/g, '');
  if (d.length !== 13) return false;
  let sum = 0;
  for (let i = 0; i < 13; i++) {
    let n = Number(d[12 - i]);
    if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
    sum += n;
  }
  return sum % 10 === 0;
}

/**
 * Who should go on hold: active members who have not paid an open call 48 hours after it opened.
 * Returns { bp: callId } for members to put on hold.
 */
function holdsDue(members, openCalls, now) {
  const out = {};
  openCalls.forEach((c) => {
    const due = toMs(c.due);
    if (!due || now < due) return;
    members.forEach((m) => {
      if (m.status !== 'active' || (m.calls || {})[c.id] || out[m.bp]) return;
      if (toMs(m.joinedAt) > toMs(c.openedAt)) return; // joined after the call opened
      out[m.bp] = c.id;
    });
  });
  return out;
}

/** Thank-you WhatsApp link after a confirmed payment. */
function thanksLink(societyName, member, payment) {
  const cell = String(member.cell || '').replace(/\D/g, '');
  if (cell.length !== 10) return null;
  const first = String(member.name || '').split(' ')[0];
  const isReg = (payment.items || []).includes('REG');
  const msg = `Sawubona ${first}. Thank you! ${societyName} has confirmed your payment of R${payment.amount} (${payment.no}). ` +
    (isReg && payment.items.length === 1 ? 'Your once-off registration fee is now paid. Ngiyabonga kakhulu!' : 'Your payment is now marked as paid. Ngiyabonga kakhulu!');
  return { name: first, wa: 'https://wa.me/27' + cell.slice(1) + '?text=' + encodeURIComponent(msg) };
}

export { isPaused, regDueFrom, popiaOk, owedItems, feeBlock, mainAsPerson, validPastDate, requestChecks, requestStatusText, similarName, toMs, advanceCount, advanceRoom, MAX_ADVANCE, fullyActive, saIdOk, holdsDue, thanksLink };
