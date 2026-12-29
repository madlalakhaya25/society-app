// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The common reasons an admin can choose, and "Other: type it" (the owner, 23 Dec 2026). One list for each place that asks for an
// everyday reason; to change what admins can choose, change it here. What is sent and kept is plain text in the same field as
// before: the words chosen, or the words typed, so the server's checks and limits did not change. For admins only: what a member
// reads when a payment is rejected or undone is the separate list in payreasons.js.
// No list where the typed words are the check: at least 10 letters, a super admin's confirm, an amount that differs, a death approved
// with warnings, paying more than the bank has shown, how members voted, and what one bank line is.
// Never here: a name, a BP or payment number, or a member's health (POPIA). Tests: tests/unit/reasons.test.mjs.
import { esc } from './format.js';

/** The value of "Other: type it" in every list. */
export const OTHER = 'other';
const list = (...words) => Object.freeze(words);
/** [place]: 3 to 6 reasons, the most common first. */
export const REASONS = Object.freeze({
  // The member page
  remove: list('Listed twice', 'Added by mistake', 'The member asked for it', 'No longer in the family', "Now on another member's list"),
  replace: list('The wrong person was added by mistake', 'The member wants to list someone else', 'The first person is no longer in the family'),
  putBack: list('Removed by mistake', 'The wrong person was removed', 'The member still wants them on the list'),
  addMore: list('A new baby', 'The member got married', 'Left out by mistake on the first list', 'The member now looks after more people'),
  left: list('The member asked to leave', 'Joined another society', 'Joined by mistake', 'Has a second BP number that stays'),
  kinTake: list('The family asked for it', 'The family agreed on this person', 'The next of kin already looks after the family'),
  kinUndo: list('The wrong person was chosen', 'The family chose someone else', 'The new main member does not want it'),
  leftUndo: list('The wrong member was marked', 'They never asked to leave', 'They had paid', 'We could not reach them, and they want to stay'),
  stopCall: list('The wrong request was approved', 'The death certificate was not right', 'The person was not on the family list', 'The family says it is a mistake', 'Approved twice'),
  back: list('Changed their mind', 'Explained why they could not be reached', 'Asked to come back and will pay what was missed'),
  // 2.56.1: why a family change is not approved; the admin who keyed it in sees it on To do.
  rejectFamily: list('Listed twice', 'The name is spelt wrong', 'The member did not ask for it', 'Not in the family', 'Too many people on the list', 'Sent by mistake'),
  creditOff: list('Added by mistake', 'Added twice', 'The wrong amount was added', 'It belongs to another member'),
  extra: list('Gets paid after the due date', 'Their grant comes after the due date', 'Problem with their bank or cellphone', 'A family emergency'),
  // Payments
  reopen: list('Undone by mistake', 'The money is on the bank statement', 'The member sent a clear slip', 'The amount must be corrected'),
  undo: list('Recorded twice', 'Recorded for the wrong member', 'Not on the bank statement', 'The bank took the money back', 'The amount is wrong'),
  superFix: list('The bank statement shows another date or amount', 'The proof is wrong or missing', 'The bank line is on the wrong payment', 'Recorded for the wrong member', 'Recorded twice', 'Undone or rejected by mistake'),
  handJoin: list('The slip shows this bank line', 'The member says it is this money', 'Nothing else fits this bank line', 'The payer pays for this member'), // 2.109.0
  takeOver: list('The other admin asked me to', 'The other admin is busy', 'It has waited too long'),
  bothReal: list('Both are on the bank statement', 'Paid ahead with a second slip', 'Paid for two contributions', 'Paid for two members'),
  notCopy: list('Both are on the bank statement', 'The slips are different', 'Paid for two contributions', 'Paid for two members'),
  aside: list('Not a member payment', 'Already recorded as a payment', 'Bank interest or money back from the bank', 'Sent by mistake and given back'),
  // Asks by another admin that are not accepted
  notFix: list('Not needed any more', 'The bank statement shows something else', 'The slip shows something else', 'The wrong payment or member', 'Not clear: please explain and ask again'),
  notOther: list('Not on the bank statement', 'The amount is wrong', 'The date is wrong', 'Already recorded', 'Not clear what it was for'),
  notCell: list('The member did not ask for it', 'The number is wrong', 'We could not reach the member to check', 'Not needed any more'),
  notCredit: list('Not on the bank statement', 'The amount is wrong', 'The wrong member', 'Already added', 'Not needed any more'),
  notExtra: list('The member already paid', 'The due time has passed', 'The member does not need it any more'),
  // Fix the money: dropping a suggestion, then sending each fix for approval
  drop: list('Already put right', 'The suggestion is wrong', 'Not sure: it must be checked first', 'Suggested twice'),
  bankLines: list('Checked on the bank statement', 'Checked on the slips and the bank statement', 'Found by the nightly money check'),
  moneyOut: list('On the bank statement, not in the ledger', 'Bank charges and fees only', 'Checked against the receipts'),
  // 2.91.1: undo confirmed other money (Money ledger, Undo M-…; a different admin approves it in To do).
  undoOther: list('Recorded twice', 'Not on the bank statement', 'Confirmed by mistake', 'The wrong amount: it is recorded again'),
  usedLine: list('Found by the money check', 'Missing from the credit history', 'The member asked about their credit'),
  holdChain: list('A payment was restored', 'Found by the money check', 'The member had paid in time'),
  // 2.107.0: a super admin asks to open a closed month again (a different full admin approves)
  reopenMonth: list('A payment in it is wrong', 'A bank line is on the wrong payment', 'A slip came in late', 'Closed by mistake'),
  // Who pays for whom
  unlink: list('Linked by mistake', 'Does not pay for this member any more', 'A different person with the same name'),
  notPayer: list('A different person with the same name', 'Paid only once, as a favour', 'The payment was for someone else'),
  // Support requests and paying a family. The first reason of rejectRequest is also in rules.js (HOLD_REASON, 2.94.0): only then, and only
  // when a hold stops the death, does the family see the dates of the hold. A unit test checks they are the same words.
  rejectRequest: list('On hold, or less than 72 hours after a hold', 'The death was in the waiting period', 'The death was before the person was listed', 'The family did not send a clear certificate', 'Reported twice', 'Reported by mistake'),
  namesDiffer: list('The family says it is the right certificate', 'The surname is not the same', 'No first name is the same', 'It is the certificate of someone else'),
  keepHold: list('Claude misread the certificate', 'The names do match', 'The family is sending a new certificate', 'We must speak to the family first'),
  newCert: list('The right one was sent on WhatsApp', 'The first one was not clear', 'The wrong certificate was sent first', 'The family brought the right one'),
  stopParts: list('The family does not agree who is paid', 'The bank details may be wrong', 'Something must be checked first', 'The family asked us to wait'),
  restartParts: list('The family now agrees who is paid', 'The bank details are confirmed', 'It was checked and it is right'),
  stopHelp: list('Started by mistake', 'The family asked us to stop', 'The family needs its last payment now'),
  // 2.55.8: early help for Help to finish (Society settings, Early help)
  earlyMark: list('The member said it is for the families', 'Paid extra with no contribution that size', 'The member asked on WhatsApp', 'Paid for Help to finish before it was on'),
  earlyMore: list('The members were told and agreed', 'The family is still short, and the members were told', 'The members asked to give it'), // 2.110.0
  moveHelp: list('The members were told and agreed', 'The other family is still short, and the members were told', 'The members asked to help the other family'), // 2.118.0
  finalEarly: list('The family chose to take it as the final payment', 'The family agreed when it asked for the early payment', 'The family told an admin it is finished'), // 2.120.0
  earlyBack: list('The member asked for it back', 'Marked by mistake', 'Not meant as early help', 'The member needs it for contributions'),
});

/** What the list shows first for a value filled in already: nothing chosen, the same words in the list, or Other with the text. */
export const startOf = (place, value = '') => (!value ? '' : REASONS[place].includes(value) ? value : OTHER);

/**
 * The control: a list, and under "Other: type it" the text box that was there before, with its own id, so what is sent is still read
 * from that box ($(id).value): choosing a common reason puts its words in the box, which stays out of sight (reasonPicked).
 * label is HTML (escape it first); attrs: the box's own attributes (maxlength, placeholder); none: the first line of the list.
 */
export function reasonHtml(id, place, { label = 'Why', value = '', attrs = '', none = 'Choose one' } = {}) {
  const at = startOf(place, value), opt = (v, text) => `<option value="${esc(v)}"${v === at ? ' selected' : ''}>${esc(text)}</option>`;
  return `<label for="${id}-w">${label}</label><select id="${id}-w" data-why="${id}">${opt('', none)}${REASONS[place].map((w) => opt(w, w)).join('')}${opt(OTHER, 'Other: type it')}</select>`
    + `<div id="${id}-o"${at === OTHER ? '' : ' hidden'}><label for="${id}">Type the reason</label><input id="${id}" autocomplete="off"${attrs ? ' ' + attrs : ''} value="${esc(value)}"></div>`;
}

/** The list changed: the chosen words go in the text box; Other shows the box, with what was typed in it before. */
export function reasonPicked(select, input, box) {
  if (!box.hidden) input.dataset.typed = input.value;
  box.hidden = select.value !== OTHER;
  input.value = box.hidden ? select.value : input.dataset.typed || '';
}

/** What to put the cursor in when the reason is missing: the text box when it shows, else the list. */
export const reasonEl = (id, find = (x) => document.getElementById(x)) => { const box = find(id + '-o'); return find(box && box.hidden ? id + '-w' : id); };
