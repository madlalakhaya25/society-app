// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Small parts of the support request card and the death report form, with no page or server access, so the unit tests can check them.
// The server decides everything here again (admincalls.js, rules.js).
import { personKey } from './names.js';

/** Did this admin report the death for the member? They never approve it (the same as the server's rules.reportedByAdmin). */
export const reportedByMe = (x, me) => !!(x && me) && (x.keyedByEmail
  ? String(x.keyedByEmail).toLowerCase() === String(me.email || '').toLowerCase()
  : !!x.keyedBy && x.keyedBy === `Admin: ${me.name}`);

/** The statuses one admin may choose on a request (todoitems.js reqCard has the why). mine: this admin reported the death. */
export const statusList = (x, mine) => ((x.parts || []).length || (x.callId && x.status === 'approved') ? ['approved']
  : (x.nameHold ? ['pending', 'disputed'] : (x.waitBlock || mine) && x.status !== 'approved' ? ['pending', 'disputed', 'rejected'] : ['pending', 'approved', 'disputed', 'rejected']).filter((s) => s !== 'rejected' || !x.callId));

/** What the certificate shows to say who it is: [what is sent (idKind), the words, the label of the box ('' for no box)]. */
export const ID_KINDS = Object.freeze([
  ['id', 'South African ID number', 'ID number on the death certificate'],
  ['other', 'Passport or permit number', 'Passport or permit number on the death certificate'],
  ['none', 'No ID number', ''],
]);
/** "ID ending 0086", "passport or permit number ending 4567" or "no ID number", for a first approval. */
export const idEnding = (f) => (f.idKind === 'none' ? 'no ID number' : `${f.idKind === 'other' ? 'passport or permit number' : 'ID'} ending ${f.idLast4}`);

/** What the page checks before "Approve this request" is armed (adminux.js formProblems), for what the certificate shows. */
export const idChecks = (kind, i) => (kind === 'none' || kind === 'other' ? [...(kind === 'other' ? [['id' + i, 'min:5', 'Type the passport or permit number from the death certificate.']] : []),
  ['rs' + i, 'reason', 'Write why. Two different full admins approve this one.']] : [['id' + i, 'digits13', 'Type the 13-digit ID number from the death certificate.']]);

/**
 * "our member X has lost Y, who passed away on 1 Jan 2027", or "our member X passed away on 1 Jan 2027" when the main member died
 * (c.main; a contribution opened before this was kept has the same name twice). name: how names are written; on: the date in words.
 */
export const lostWords = (c, name, on) => (c.main === true || (c.main == null && !!personKey(c.member) && personKey(c.member) === personKey(c.person))
  ? `our member ${name(c.member)} passed away on ${on}` : `our member ${name(c.member)} has lost ${name(c.person)}, who passed away on ${on}`);
/**
 * The two boxes "Who is reporting" for a death: filled in with the member's own details, but empty when the main member died (now, or
 * before): nobody phones the person who passed away. v: what is in the box now; own: the member's own detail.
 */
export const reporterBox = (v, own, late) => (late ? (v === own ? '' : v) : v || own);
