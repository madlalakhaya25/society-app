// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Claude's suggestions (2.8.0): what Claude read from a proof or a death certificate (robotRead) and its note on a pair
// of possible doubles (robotNote), in plain words for the To do cards. Only a help: the admin looks at the picture and decides.
// 2.22.0: its suggestions to undo a confirmed copy (robotUndo), and what undoing them changes (To do > Payments recorded twice).
// Nothing here talks to the server or the page, so the unit tests can check it.

// Amounts and dates as everywhere in the app (fmt.js): "R150", "R150.50", "Thu, 3 Dec".
import { rand, fmtDay } from './fmt.js';
const shortDay = (d) => (/^\d{4}-\d\d-\d\d$/.test(String(d || '')) ? fmtDay(d) : '');
/** A BP number in any form (BP0042, bp 42, BP-0042) as BP-0042, or ''. */
const bpOf = (s) => { const m = /\bBP[\s-]*0*(\d{1,6})\b/i.exec(String(s || '')); return m ? 'BP-' + m[1].padStart(4, '0') : ''; };

/** "Claude read: R150 · Thu, 3 Dec · ref BP123 (high)". sep: what is between the parts (2.126.0: a comma on Payments to Check). */
export function robotPayLine(rr, sep = ' · ') {
  if (!rr) return '';
  // 2.75.0: a cash deposit slip's time and place too ("Claude read: R75 · Thu, 3 Dec · 14:32 · ATM S1234 · cash deposit (high)").
  const bits = [rr.amount != null ? rand(rr.amount) : 'no amount', shortDay(rr.date), rr.time || '', rr.where || '', rr.reference ? 'ref ' + rr.reference : '', rr.payer ? 'from ' + rr.payer : '', rr.kind === 'deposit' ? 'cash deposit' : ''].filter(Boolean);
  return `Claude read: ${bits.join(sep)} (${rr.confidence || 'low'})`;
}

/**
 * Where what Claude read differs from what was captured on the payment: the amount, and the reference (the payment's BP number
 * is the reference members are asked to use; a reference with no BP number in it is not called different). Each line ends "check".
 */
export function robotPayDiffs(rr, pay) {
  if (!rr || !pay) return [];
  const out = [];
  if (rr.amount != null && Math.abs(Number(rr.amount) - Number(pay.amount)) >= 0.01) out.push(`Claude read ${rand(rr.amount)}, captured ${rand(pay.amount)} — check`);
  const got = bpOf(rr.reference), want = bpOf(pay.bp);
  if (got && want && got !== want) out.push(`Claude read ref ${rr.reference}, the payment is for ${want} — check`);
  return out;
}

/** What Claude read on a certificate for the approve form's boxes: { cs: surname, cn: first names, cno: certificate number }. */
export function robotReqFill(rr) {
  if (!rr) return { cs: '', cn: '', cno: '' };
  return { cs: rr.surname || '', cn: rr.names || '', cno: rr.certNo || '' };
}

/**
 * The name check on a request (2.17.0, nameCheck: kept by the server from Claude's read or an admin's "Rejected: name does not
 * match") as lines for the card: { ok, lines }. "Names match" in green; otherwise the server's words in red ("Name does not
 * match. List: … Certificate: …, …. The surname matches; no first name matches.") and, when Claude was not sure, the flag.
 */
export function nameCheckLines(nc) {
  if (!nc || !nc.result) return null;
  if (nc.result === 'match') return { ok: true, lines: ['Names match'] };
  return { ok: false, lines: [nc.flag, nc.text].filter(Boolean) };
}

/** Who holds a request when Claude's read did not match: the same words as rules.NAME_CHECK_BY on the server. */
const NAME_CHECK_BY = 'System (name check)';
/**
 * A name hold (nameHold, 2.17.0) as one small comparison for the "Names to check" panel (2.17.1), so the mismatch is shown once:
 *   { list, cert, parts: [{ ok, text }], close, robot }
 * list: the name on the family list. cert: the certificate's names as read or typed, first names then surname. parts: the
 * surname and the first names, each same or not (from the hold's diff, kept by the server). close: the server called the names
 * close ('soft'); the admins still go by the certificate only. robot: Claude's confidence when Claude read it, else ''.
 * The certificate always decides: nothing here changes what can be approved.
 */
export function nameHoldView(h, nc) {
  if (!h) return null;
  const cert = [h.certNames, h.certSurname].filter(Boolean).join(' ');
  const close = h.result === 'soft';
  const not = close ? 'close, not the same' : 'not the same';
  let parts;
  if (h.result === 'incomplete') parts = [{ ok: false, text: h.certSurname && h.certNames ? 'The family list needs a first name and a surname' : 'The certificate names were not read in full' }];
  else {
    const sameSurname = h.diff === 'first', sameFirst = h.diff === 'surname';
    parts = [{ ok: sameSurname, text: `Surname: ${sameSurname ? 'same' : not}` }, { ok: sameFirst, text: `First names: ${sameFirst ? 'at least one the same' : close ? not : 'none the same'}` }];
  }
  const robot = h.by === NAME_CHECK_BY ? String((nc && nc.confidence) || 'low') : '';
  return { list: h.list || '', cert: cert || '(no names read)', parts, close, robot };
}

/**
 * The hash the server kept for an ID number on a request before 2.29.0 (`${sid}|${id}`, SHA-256 hex): to compare a typed ID with
 * what Claude read before 2.29.0. Since 2.29.0 the server keeps the ID only with a server secret (idPep), which this page cannot
 * make: a typed ID is then compared by its last 4 digits.
 */
export async function idHashFor(sid, id) {
  const d = String(id || '').replace(/\D/g, '');
  if (d.length !== 13) return '';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${sid}|${d}`));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The ID line under the approve form: what Claude read, and whether it is the same ID as the one typed or the one on the request
 * (onRequest: the first approval). { text, bad } or null when Claude read no ID. 2.29.0: the server's hashes with its secret
 * (idPep) are compared as they are; one typed here (typedLast4) by its last 4 digits; hashes from before 2.29.0 (idHash) as before.
 */
export function robotIdLine(rr, { typedHash = '', typedLast4 = '', onRequest = null } = {}) {
  if (!rr || !rr.idLast4) return null;
  const head = `Claude read ID ending ${rr.idLast4}`;
  const cmp = (same, what) => (same ? { text: `${head} — matches ${what}`, bad: false } : { text: `${head} — does not match ${what}. Check the certificate.`, bad: true });
  if (onRequest && onRequest.idPep && rr.idPep) return cmp(onRequest.idPep === rr.idPep, `the ID on the request (ending ${onRequest.idLast4})`);
  if (onRequest && onRequest.idHash && rr.idHash) return cmp(onRequest.idHash === rr.idHash, `the ID on the request (ending ${onRequest.idLast4})`);
  if (typedHash && rr.idHash) return cmp(typedHash === rr.idHash, 'the ID typed here');
  if (/^\d{4}$/.test(typedLast4) && rr.idPep) return typedLast4 === rr.idLast4 ? { text: `${head} — the last 4 digits match the ID typed here`, bad: false } : cmp(false, 'the ID typed here');
  if (rr.idOnMember === 'different') return { text: `${head} — does not match the member's own ID on file. Check the certificate.`, bad: true };
  return { text: `${head}${rr.idOnMember === 'same' ? ' (the same as the member\'s own ID on file)' : ''}`, bad: false };
}

/** Where the certificate, as Claude read it, differs from the report or the first approval. */
export function robotReqDiffs(rr, x) {
  if (!rr || !x) return [];
  const f = x.firstApproval || {}, out = [];
  if (rr.dateOfDeath && x.dateOfDeath && rr.dateOfDeath !== x.dateOfDeath) out.push(`Claude read date of death ${shortDay(rr.dateOfDeath) || rr.dateOfDeath}; the report says ${shortDay(x.dateOfDeath) || x.dateOfDeath} — check`);
  if (rr.certNo && f.certNo && rr.certNo !== f.certNo) out.push(`Claude read certificate no. ${rr.certNo}; the first approval typed ${f.certNo} — check`);
  return out;
}

/** Claude's word on a pair, in plain words. */
export const VERDICT = { 'same-money': 'Probably the same money', 'both-real': 'Probably both real', unsure: 'Not sure' };

/* ---------- 2.22.0: Payments recorded twice ---------- */
/** The bank line Claude gave for a copy: "Thu, 3 Dec · R75 · balance after R1 234.50". */
export function copyLineText(l) {
  if (!l) return '';
  const bal = Number(l.bal);
  return [shortDay(l.date) || String(l.date || ''), Number(l.amount) > 0 ? rand(l.amount) : '', Number.isFinite(bal) ? `balance after ${rand(bal)}` : ''].filter(Boolean).join(' · ');
}

/**
 * What undoing one copy changes, from the server's dry run (the same as "Undo" on one payment): "R75 comes out of the money record.
 * BP-… will owe L-0007 again. Credit goes down by R75 (to R0)." Or, when it cannot be undone, why: it is then left out.
 */
export function copyDryText(r) {
  if (!r) return '';
  if (!r.ok) return `Cannot be undone, so it is left out: ${r.error || 'unknown reason'}`;
  if (r.notYou) return `Not for you, so it is left out: ${r.notYou}`; // 2.89.0: it waits for a different admin
  const owes = r.owes || [];
  return [r.step === 'accept' ? 'You accept it now; nothing changes until a different full admin confirms it. Then:' : '', `${rand(r.amount)} comes out of the money record.`, owes.length ? `${r.bp} will owe ${owes.join(', ')} again.` : 'Nothing is owed again.',
    keptText(r), Number(r.took) ? `Credit goes down by ${rand(r.took)} (to ${rand(r.credit)}).` : ''].filter(Boolean).join(' ');
}

/** 2.22.4: money an earlier part payment put towards a contribution the undo makes owed again still counts: "R55 paid before still counts towards L-0004." */
export const keptText = (r) => Object.entries((r && r.kept) || {}).map(([id, v]) => `${rand(v)} paid before still counts towards ${id}.`).join(' ');

/**
 * After the button: one line per payment, undone or not, and a summary. results: the server's ({ no, ok, bp, owes, error }).
 * 2.89.0: accepted: only accepted by this press; a different full admin undoes it.
 * Returns { done, accepted, failed, summary, lines: [{ no, ok, text }] }.
 */
export function copyResults(results) {
  const list = results || [];
  const lines = list.map((r) => ({ no: r.no, ok: !!r.ok,
    text: r.ok && r.accepted ? `${r.no} accepted. Not undone yet: a different full admin confirms it` : r.ok ? `${r.no} undone${(r.owes || []).length ? ` · ${r.bp} owes ${r.owes.join(', ')} again` : ''}` : `${r.no} NOT undone: ${r.error || 'unknown reason'}` }));
  const accepted = list.filter((r) => r.ok && r.accepted).length, done = lines.filter((l) => l.ok).length - accepted, failed = lines.length - done - accepted;
  if (accepted) return { done, accepted, failed, lines, summary: `${accepted} accepted: a second admin confirms${done ? `. ${done} undone` : ''}${failed ? `. ${failed} not done: see why below` : ''}.` };
  return { done, accepted, failed, lines, summary: `${done} of ${lines.length} undone${failed ? `. ${failed} not undone: see why below` : ''}.` };
}

/**
 * 2.22.4, Repair tools > Part payments: what counting a member's part payments again changes (adminRecountParts' check), in
 * words, one line each: "L-0004: R0 → R55 paid towards it (as P-0820 shows)", then what is left as it is and why. saved: after saving.
 */
export function recountText(r, saved = false) {
  if (!r) return [];
  const ch = (r.changes || []).map((c) => `${c.id}: ${rand(c.was)} → ${rand(c.now)} paid towards it (as ${c.from} shows)`);
  const un = (r.unsure || []).map((u) => `${u.id} left as it is: ${u.why}. Check it by hand.`);
  const head = ch.length ? (saved ? `Saved for ${r.bp}:` : `${r.bp}: this will change`) : `${r.bp}: the part payments are already right. Nothing to change.`;
  return [head, ...ch, ...un];
}
