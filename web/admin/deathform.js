// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Small parts of the support request card and the death report form, with no page or server access, so the unit tests can check them.
// The server decides everything here again (admincalls.js, rules.js).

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
