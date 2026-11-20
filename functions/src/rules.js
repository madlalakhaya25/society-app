// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The society's rules, as plain functions with no database access, so they can be tested on their own.
'use strict';

const DAY = 864e5;

/** Has the member accepted the current privacy notice? */
function popiaOk(member, society) {
  return !!(member.popia && member.popia.version === (society.popiaVersion || '1'));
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
    out.push({ no: 'REG', label: 'Once-off registration fee', amount: regFee });
  }
  const paidCalls = member.calls || {};
  (openCalls || []).forEach((c) => {
    if (!c.open || paidCalls[c.id] || pending.has(c.id)) return;
    if (member.status !== 'active') return;
    out.push({ no: c.id, label: `Bereavement contribution for the late ${c.person}`, amount: Number(c.amount || society.levy || 0), due: c.due || null });
  });
  return out;
}

/** Support is only open to fully paid-up members. Returns the reason, or '' when allowed. */
function feeBlock(society, member) {
  const regFee = Number(society.regFee || 0);
  if (regFee > 0 && (member.regFee || {}).status !== 'paid') {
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
function normCell(s) { return require('./codes').normCell(s); }

module.exports = { popiaOk, owedItems, feeBlock, mainAsPerson, validPastDate, requestChecks, requestStatusText, similarName, toMs };
