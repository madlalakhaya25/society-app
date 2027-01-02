// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.128.0 (the owner, 2 Jan 2027, who saw "Rejected" on a payment and could not tell why): why a payment does not count, in words, for the
// member's page; "Same money as which payment?" in the boxes that reject, undo or withdraw one; and money added by hand in Credit History.
// For admins only: what the member reads is payreasons.js. Nothing here talks to the server, so the unit tests check it (saywhy.test.mjs).
import { esc, fmtDate } from './format.js';
import { PAY_REASONS, isPayReason, payReasonText } from './payreasons.js';

/** sameMoney when it is money an admin added by hand, which has no number (the server's lib/saywhy.js). */
export const HAND = 'hand';
const sameIn = (same) => (same === HAND ? ' (the money was already added by hand)' : same ? ` (the same money as ${same})` : '');
const who = (did, by, at) => `${did}${by ? ` by ${by}` : ''}${at ? `, ${fmtDate(at)}` : ''}`;
const line = (t) => `<p class="muted">${esc(t)}</p>`;
const ms = (v) => (v && v.toMillis ? v.toMillis() : v ? +new Date(v) : 0);
/** What Claude's accepted proposal said when it turned this payment down (declined.what), while that is the rejection that stands. */
const claudeSaid = (p) => (p.declined && p.declined.what && ms(p.declined.at) === ms(p.decidedAt) ? p.declined.what : '');

/** A rejected payment has no reason its member can read (before 2.55.6): "Add Why" is for these only. */
export const noReason = (p) => !!p && p.status === 'rejected' && !isPayReason(p.memberWhy);
/** A rejected payment: who, when, why, which money it is the same as, and the admin's note. rejectReason: the old free text. */
export function rejectedHtml(p) {
  if (!p || p.status !== 'rejected') return '';
  const label = (PAY_REASONS.find(([k]) => k === p.memberWhy) || [])[1] || p.rejectReason || '', note = p.rejectNote || claudeSaid(p), same = sameIn(p.sameMoney);
  const by = who('Rejected', p.decidedBy, p.decidedAt);
  return line(label || same ? `${by}: ${label || 'Counted twice'}${same}` : `${by}.${note ? '' : ' No reason was kept.'}`)
    + (note ? line(`Note: ${note}`) : '') + (p.rejectReason && p.rejectReason !== label ? line(`Old note: ${p.rejectReason}`) : '')
    + (p.whyAdded ? line(`${who('Reason added', p.whyAdded.by, p.whyAdded.at)}.`) : '');
}

/** The admins' own words that say the same as each reason, so it is not said twice. Anything else: both are shown. */
const SAME_SAID = { slip: /slip.*not.*(read|clear)/i, bank: /not (on|in) the bank/i, amount: /wrong amount|amount is wrong/i, double: /same (money|slip)|recorded twice|counted twice/i, someone: /wrong member|someone else/i, test: /bank test/i };
/** An undone payment: who, when and why as the admin typed it, and what the member reads when that says something else. */
export function undoneWho(p) {
  const why = String(p.undoneReason || ''), said = (SAME_SAID[p.memberWhy] || /^$/).test(why);
  return line(`${who('Undone', p.undoneBy, p.undoneAt)}${why ? `: ${why}` : ''}${sameIn(p.undonePair || p.sameMoney)}`)
    + (isPayReason(p.memberWhy) && !(why && said) ? line(`The member reads: "${payReasonText(p.memberWhy)}"`) : '');
}
/** A withdrawn payment (withdraw.js): who, when, why, and which money it is the same as. */
export const withdrawnWho = (p) => { const w = p.withdrawn || {}; return line(`${who('Withdrawn', w.by, w.at)}${w.why ? `: ${w.why}` : ''}${sameIn(p.sameMoney)}. The member does not see it.`); };

/* ---------- "Same money as which payment?" (optional) ---------- */
/** Out of sight until it is asked (wireSame): with "Counted twice", or when withdrawing. same: a payment number known already. */
export const sameHtml = (same = '') => `<div id="ask-sm" class="hide"><label for="ask-sn">Same money as which payment? (optional)</label><input id="ask-sn" autocomplete="off" maxlength="12" placeholder="P-0101" value="${esc(same)}"><label class="check"><input type="checkbox" id="ask-sh"><span>It was already added by hand</span></label></div>`;
/** What was filled in (pure): { same: '' | 'hand' | 'P-0101' } or { error }. "101" and "p 0101" are P-0101. */
export function sameFrom(text, hand) {
  if (hand) return { same: HAND };
  const t = String(text || '').trim(), m = /^(?:P[-\s]*)?(\d{1,6})$/i.exec(t);
  return !t ? { same: '' } : m ? { same: `P-${m[1].padStart(4, '0')}` } : { error: 'Type a payment number, for example P-0101, or leave it empty.' };
}
/** Wires it in box d. { show(on), read() }: read gives { same: '' } while it is out of sight. */
export function wireSame(d) {
  const box = d.querySelector('#ask-sm'), no = d.querySelector('#ask-sn'), hand = d.querySelector('#ask-sh');
  hand.onchange = () => { no.disabled = hand.checked; };
  return { show: (on) => { box.classList.toggle('hide', !on); }, read: () => (box.classList.contains('hide') ? { same: '' } : sameFrom(no.value, hand.checked)) };
}

/* ---------- money added by hand, in Credit History ---------- */
// The lines the app writes itself when money comes back or a payment gives credit (as reads.js memberCreditLine sorts them).
const APP_LINE = /^(Used for L-\d+$|Undone: P-\d+|L-\d+ (was stopped\b|owed again:)|Help to finish L-\d+|Given back: help to finish L-\d+|Early help |Corrected: P-\d+|Given back after leaving)/;
/** Did an admin add this money by hand? No payment brought it, and the app did not write it. */
export const addedByHand = (c) => !!c && Number(c.amount) > 0 && c.by !== 'The app' && !/^P-\d+$/.test(String(c.ref || '')) && !/\((?:more than due on |restored )?P-\d+\)/.test(String(c.reason || '')) && !APP_LINE.test(String(c.reason || ''));
/** The words of one line of Credit History: for money added by hand who added it and the reason they typed, else the line as it is. */
export const creditWords = (c) => (addedByHand(c) ? `Added by hand${c.by ? ` by ${c.by}` : ''}: ${c.reason || 'no reason was typed'}` : String(c.reason || ''));
