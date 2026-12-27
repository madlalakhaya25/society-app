// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Extra time on a contribution (2.26.0, the owner's decision of 19 Dec 2026): a full admin may give a member extra days on one open
// contribution, with a reason. The owner's limits: at most 3 extra days, once per contribution per member, given before the due
// time, and no hold during the extra days. After the new time the normal hold applies. The super admin can change the most days
// and switch it off (society.extraTime); the defaults are the owner's.
// 2.34.0 (the owner's trim of 19 Dec 2026, changing the rule of 19 Dec "a different full admin confirms it"): one full admin gives
// it at once, with the reason. An ask from before 2.34.0 still waiting may be given by any full admin, the one who asked included.
// Pure functions only: the actions are in adminextra.js, and the hold check reads member.extra through rules.memberDue.
import * as rules from './rules.js';

const DAY = 864e5;
/** The owner's limits (19 Dec 2026), used while the super admin has not changed them. */
export const EXTRA_DEFAULTS = Object.freeze({ on: true, maxDays: 3 });
/** The most a super admin can set, so a typing slip can never give weeks. */
export const EXTRA_DAYS_CAP = 7;
/** A reason needs at least this many letters. */
export const REASON_MIN = 5;

/** The society's settings: { on, maxDays }, the owner's defaults where nothing is set. */
export function extraSettings(society) {
  const x = (society && society.extraTime) || {};
  const max = Number.isInteger(x.maxDays) && x.maxDays >= 1 && x.maxDays <= EXTRA_DAYS_CAP ? x.maxDays : EXTRA_DEFAULTS.maxDays;
  return { on: x.on === undefined ? EXTRA_DEFAULTS.on : x.on === true, maxDays: max };
}

/** The new due time: the contribution's due time (rules.callDue) plus the extra days. ms. */
export const extraUntil = (call, days) => rules.callDue(call) + Number(days) * DAY;

/** The ask's document id: one per contribution per member. */
export const askId = (callId, bp) => `${callId}_${bp}`;

/** Does the member owe this open contribution now (the same members the hold check puts on hold)? */
function owes(member, call, society) {
  return member.status === 'active' && !(member.calls || {})[call.id] && rules.joinedInTime(member, call) && !(rules.feeInUse(society) && !rules.regPaid(member));
}

/**
 * Why extra time cannot be asked for, '' when it can. { member, call, days, reason, society, now, before }: before is the ask already
 * kept for this contribution and member (any status), or null. Once per contribution per member: an ask that was given, or is still
 * waiting, blocks a new one; one a second admin refused may be asked again.
 */
export function askBlock({ member, call, days, reason, society = {}, now = Date.now(), before = null }) {
  const set = extraSettings(society);
  if (!set.on) return 'Extra time is switched off. A super admin can switch it on.';
  if (!member) return 'Member not found.';
  if (!call || !call.open) return 'That contribution is not open.';
  if (!owes(member, call, society)) return `${member.bp} does not owe ${call.id}.`;
  if (member.onHold) return `${member.bp} is already on hold. Extra time is only before the due time.`;
  const due = rules.callDue(call);
  if (!due) return `${call.id} has no due time.`;
  if (now >= due) return `${call.id} was due ${rules.saShort(due, true)}. Extra time is only before the due time.`;
  if (!Number.isInteger(days) || days < 1 || days > set.maxDays) return `Choose 1 to ${set.maxDays} extra ${set.maxDays === 1 ? 'day' : 'days'}.`;
  if (String(reason || '').replace(/[^A-Za-z]/g, '').length < REASON_MIN) return 'Write the reason (a few words).';
  if (before && before.status === 'given') return `${member.bp} already had extra time on ${call.id}. It is once per contribution.`;
  if (before && before.status === 'asked') return `Extra time for ${member.bp} on ${call.id} was already asked and is waiting in Approvals, Confirm with one tap. Any full admin can give it there.`;
  if (member.extra && member.extra[call.id]) return `${member.bp} already had extra time on ${call.id}. It is once per contribution.`;
  return '';
}

/**
 * Why an ask from before 2.34.0 cannot be given now, '' when it can. { ask, member, call, society, now }: still before the due time
 * and while the member still owes it and is not on hold. 2.34.0: any full admin gives it, the one who asked included (before, a
 * different full admin than the one who asked).
 */
export function giveBlock({ ask, member, call, society = {}, now = Date.now() }) {
  if (!ask || ask.status !== 'asked') return 'This is no longer waiting.';
  if (!extraSettings(society).on) return 'Extra time is switched off. A super admin can switch it on.';
  if (!member) return 'Member not found.';
  if (!call || !call.open) return 'That contribution is not open any more.';
  if (!owes(member, call, society)) return `${member.bp} does not owe ${call.id} any more.`;
  if (member.onHold) return `${member.bp} is on hold now. Extra time is only before the due time.`;
  const due = rules.callDue(call);
  if (!due || now >= due) return `${call.id} is already due. Extra time is only before the due time.`;
  if (Number(ask.days) > extraSettings(society).maxDays) return `At most ${extraSettings(society).maxDays} extra days now.`;
  return '';
}

/** What is kept on the member when it is given: member.extra[callId] (askedBy: who asked, the giver too since 2.34.0). */
export const extraRecord = (ask, call, giver) => ({ until: new Date(extraUntil(call, ask.days)), days: Number(ask.days), reason: ask.reason, askedBy: ask.askedBy, givenBy: giver.name, givenByEmail: giver.email, at: new Date() });
