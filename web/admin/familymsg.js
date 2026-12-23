// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The WhatsApp message to the person who reported a death, from To do > Phone the family (2.19.1). Plain text with no page or
// server access, so it can be tested on its own. The admin can still change it in WhatsApp before sending.
// Kind and plain: sorry for the loss first, then what was found and what happens next. Only names and the request number: never
// an ID number, an amount, or a promise about the outcome (only the certificate counts).

/** The first word of a name ("Jabu Nkosi" to "Jabu"). */
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
/** Spaces tidied, so a name typed with extra spaces reads well. */
const tidy = (s) => String(s || '').replace(/\s+/g, ' ').trim();

/**
 * The names read from the death certificate, as the To do card shows them: first names, then the surname.
 * A request not accepted for the names keeps them in certNamesRead and certSurnameRead; a hold keeps them on nameHold.
 */
export function certNamesOf(x) {
  const h = (x && (x.nameHold || x.nameRejected)) || {};
  const rej = x && x.status === 'rejected';
  return tidy((rej ? [x.certNamesRead, x.certSurnameRead] : [h.certNames, h.certSurname]).filter(Boolean).join(' '));
}

/**
 * The message for the reporter of request x (claimant, person, no, status, nameHold or certNamesRead/certSurnameRead).
 *   admin: the admin's name (only the first name is used)   soc: the society's name
 * A request not accepted for the names (status 'rejected') gets the "could not accept" message; one not approved for another reason
 * asks to talk (never the reason: it is for the admins); anything else on the list
 * (a name hold) gets "we need to check the names".
 */
export function familyWaMsg(x, admin, soc = 'Busizwe Phuthuma') {
  const who = firstName(x.claimant), me = firstName(admin), person = tidy(x.person) || 'your loved one', cert = certNamesOf(x), no = tidy(x.no);
  const hello = `Good day${who ? ' ' + who : ''}. This is ${me || 'an admin'} from ${soc}. We are very sorry for the loss of ${person}.`;
  // 2.55.6: not approved for another reason: the admin's own words stay with the admins; the reason is explained when they talk.
  if (x.status === 'rejected' && x.rejectedFor !== 'name-mismatch' && x.rejectedReason) {
    return `${hello} We checked request ${no}, and we could not approve it as it is. I would like to explain why. May I phone you? You can also reply here.`;
  }
  if (x.status === 'rejected') {
    return `${hello} We checked request ${no} carefully. The names on the death certificate${cert ? ` (${cert})` : ''} are not the same as on the family list (${person}). `
      + 'Our members agreed that the surname and at least one first name must match, so we could not accept this request. '
      + 'If a wrong certificate was sent by mistake, you can report the death again in the app with the right one, or send it to us here. '
      + 'If you have any questions, please reply here.';
  }
  return `${hello} We received your report (${no}). Before we can go on, we need to check the names: `
    + (cert ? `the death certificate says ${cert}, but the family list says ${person}. ` : `the names on the death certificate are not the same as on the family list (${person}). `)
    + 'Our members agreed that the surname and at least one first name on the certificate must match the family list. '
    + 'Was a wrong or unclear certificate sent by mistake? If you have the right one, please send a clear photo of it here. '
    + 'We will let you know as soon as it is checked. Thank you.';
}
