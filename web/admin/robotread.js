// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Robot suggestions (2.8.0): what Claude (the robot) read from a proof or a death certificate (robotRead) and its note on a pair
// of possible doubles (robotNote), in plain words for the To do cards. Only a help: the admin looks at the picture and decides.
// Nothing here talks to the server or the page, so the unit tests can check it.

// Amounts and dates as everywhere in the app (fmt.js): "R150", "R150.50", "Thu, 3 Dec".
import { rand, fmtDay } from './fmt.js';
const shortDay = (d) => (/^\d{4}-\d\d-\d\d$/.test(String(d || '')) ? fmtDay(d) : '');
/** A BP number in any form (BP0042, bp 42, BP-0042) as BP-0042, or ''. */
const bpOf = (s) => { const m = /\bBP[\s-]*0*(\d{1,6})\b/i.exec(String(s || '')); return m ? 'BP-' + m[1].padStart(4, '0') : ''; };

/** "Robot read: R150 · Thu, 3 Dec · ref BP123 (high)". */
export function robotPayLine(rr) {
  if (!rr) return '';
  const bits = [rr.amount != null ? rand(rr.amount) : 'no amount', shortDay(rr.date), rr.reference ? 'ref ' + rr.reference : '', rr.payer ? 'from ' + rr.payer : ''].filter(Boolean);
  return `Robot read: ${bits.join(' · ')} (${rr.confidence || 'low'})`;
}

/**
 * Where what the robot read differs from what was captured on the payment: the amount, and the reference (the payment's BP number
 * is the reference members are asked to use; a reference with no BP number in it is not called different). Each line ends "check".
 */
export function robotPayDiffs(rr, pay) {
  if (!rr || !pay) return [];
  const out = [];
  if (rr.amount != null && Math.abs(Number(rr.amount) - Number(pay.amount)) >= 0.01) out.push(`Robot read ${rand(rr.amount)}, captured ${rand(pay.amount)} — check`);
  const got = bpOf(rr.reference), want = bpOf(pay.bp);
  if (got && want && got !== want) out.push(`Robot read ref ${rr.reference}, the payment is for ${want} — check`);
  return out;
}

/** What the robot read on a certificate for the approve form's boxes: { cs: surname, cn: first names, cno: certificate number }. */
export function robotReqFill(rr) {
  if (!rr) return { cs: '', cn: '', cno: '' };
  return { cs: rr.surname || '', cn: rr.names || '', cno: rr.certNo || '' };
}

/**
 * The name check on a request (2.17.0, nameCheck: kept by the server from the robot's read or an admin's "Rejected: name does not
 * match") as lines for the card: { ok, lines }. "Names match" in green; otherwise the server's words in red ("Name does not
 * match. List: … Certificate: …, …. The surname matches; no first name matches.") and, when the robot was not sure, the flag.
 */
export function nameCheckLines(nc) {
  if (!nc || !nc.result) return null;
  if (nc.result === 'match') return { ok: true, lines: ['Names match'] };
  return { ok: false, lines: [nc.flag, nc.text].filter(Boolean) };
}

/** The same hash the server keeps for an ID number on a request (`${sid}|${id}`, SHA-256 hex): to compare without the number. */
export async function idHashFor(sid, id) {
  const d = String(id || '').replace(/\D/g, '');
  if (d.length !== 13) return '';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${sid}|${d}`));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The ID line under the approve form: what the robot read, and whether it is the same ID as the one typed (typedHash) or the one
 * on the request (onRequest: { idHash, idLast4 } from the first approval). { text, bad } or null when the robot read no ID.
 */
export function robotIdLine(rr, { typedHash = '', onRequest = null } = {}) {
  if (!rr || !rr.idLast4) return null;
  const head = `Robot read ID ending ${rr.idLast4}`;
  const cmp = (hash, what) => (hash === rr.idHash ? { text: `${head} — matches ${what}`, bad: false } : { text: `${head} — does not match ${what}. Check the certificate.`, bad: true });
  if (onRequest && onRequest.idHash && rr.idHash) return cmp(onRequest.idHash, `the ID on the request (ending ${onRequest.idLast4})`);
  if (typedHash && rr.idHash) return cmp(typedHash, 'the ID typed here');
  if (rr.idOnMember === 'different') return { text: `${head} — does not match the member's own ID on file. Check the certificate.`, bad: true };
  return { text: `${head}${rr.idOnMember === 'same' ? ' (the same as the member\'s own ID on file)' : ''}`, bad: false };
}

/** Where the certificate, as the robot read it, differs from the report or the first approval. */
export function robotReqDiffs(rr, x) {
  if (!rr || !x) return [];
  const f = x.firstApproval || {}, out = [];
  if (rr.dateOfDeath && x.dateOfDeath && rr.dateOfDeath !== x.dateOfDeath) out.push(`Robot read date of death ${shortDay(rr.dateOfDeath) || rr.dateOfDeath}; the report says ${shortDay(x.dateOfDeath) || x.dateOfDeath} — check`);
  if (rr.certNo && f.certNo && rr.certNo !== f.certNo) out.push(`Robot read certificate no. ${rr.certNo}; the first approval typed ${f.certNo} — check`);
  return out;
}

/** The robot's word on a pair, in plain words. */
export const VERDICT = { 'same-money': 'Probably the same money', 'both-real': 'Probably both real', unsure: 'Not sure' };
