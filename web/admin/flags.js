// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: how the new admin lists read, as small functions with no screen and no server call, so the unit tests can check them.
//   Claude's warnings (linked accounts, "Watch" for a repeat late payer, a death soon after a hold): 2.34.0, on the member page
//   only, read only (no longer in To do)
//   Payer links to confirm (the payer register; 2.36.0: one card per payer), Remind today, Extra time asked before 2.34.0, and the
//   member page's "Paid by".
// Admins only: members never see any of this.
import { esc, fmtDate, R, fmtWhen } from './format.js';

/** What a flag says on the member page: "linked to BP-…, because same cellphone (ending 1234)", "Paid late twice (60 days): on hold 2 times …". */
export function flagLine(f, bp) {
  if (f.kind === 'linked') return `Linked to ${f.bps.find((b) => b !== bp) || f.bps[1]}, because ${f.why.join('; ')}`;
  if (f.kind === 'late') return `Paid late twice (60 days): ${f.why.join('; ')}`;
  return f.why.join('; ');
}
/**
 * What admins said about a warning before 2.34.0 (when it was in To do), for the member page, which shows warnings read only:
 * "Looked at: fine · Admin A, …: note" or "Kept open · …", or '' when nobody said anything.
 */
export function flagSaidRead(f) {
  if (f.status === 'fine') return `Looked at: fine · ${f.by}${f.at ? ', ' + fmtWhen(f.at) : ''}${f.note ? ': ' + f.note : ''}`;
  if (f.status === 'kept') return `Kept open · ${f.by}${f.at ? ', ' + fmtWhen(f.at) : ''}${f.note ? ': ' + f.note : ''}`;
  return '';
}

/** "ABSA N PRETEND …1234" for a payer or a suggestion's payer. */
export function payerName(p) {
  const x = p || {};
  return [x.bank, (x.names || [])[0] || x.name || '', x.last4 ? `…${x.last4}` : '', !(x.names || []).length && !x.name ? (x.refs || [])[0] || x.ref || '' : ''].filter(Boolean).join(' ') || 'Payer';
}
/** Where a suggestion came from: "bank line 16 Dec R75 (P-0958, confirmed)" or "slip of P-0958 (confirmed)" (2.27.2: only confirmed payments suggest). */
export const fromText = (f) => (f.kind === 'slip' ? `slip of ${f.pay || f.ref}${f.pay ? ' (confirmed)' : ''}` : f.kind === 'admin' ? 'added by an admin' : `bank line${f.day ? ' ' + f.day : ''}${f.amount ? ' ' + R(f.amount) : ''}${f.pay ? ` (${f.pay}, confirmed)` : ''}`);
/**
 * One payer to check in Confirm with one tap > Who pays for whom (2.36.0: one card per payer, the owner's "check the payer once, not
 * each payment"). it: an item of payers.payerReview (adminTodoMore): kind 'many' (one person, two or more BP numbers: each with its
 * member, the payments and whether it is already in the register) or 'other' (one BP number, a name that is not the member's).
 * "Yes, pays for all" confirms every waiting BP number into one payer; "Not this one" rejects one BP number (asks why).
 */
export function payerItemCard(it, i) {
  const many = it.kind === 'many', rows = it.bps || [];
  const pays = (r) => (r.pays || []).map((x) => `${x.pay} ${R(x.amount)}${x.day ? ' ' + x.day : ''}`).join(', ');
  const row = (r, j) => `<div class="urow"><span><b>${esc(r.bp)}</b>${r.who ? ` · ${esc(r.who)}` : ''}<br><span class="muted">${(r.keys || []).length ? esc(pays(r) || 'confirmed payment') : 'Already linked in the register'}</span>${(r.refSays || []).length ? `<br><span class="muted">The reference said ${esc(r.refSays.join(', '))}</span>` : ''}</span>
    <span class="row">${(r.keys || []).length && many ? `<button class="mini alt bad" type="button" data-pnot="${i}:${j}">Not this one</button>` : ''}<button class="mini alt" type="button" data-bp="${esc(r.bp)}">Open</button></span></div>`;
  const others = (it.names || []).filter((n) => n !== it.label);
  return `<div class="card plink" data-i="${i}"><h2 style="margin-top:0">${esc(it.label)}${it.last4 ? ` <span class="muted">${esc(it.bank)} …${esc(it.last4)}</span>` : ''}</h2>
    <p>${many ? `Paid for <b>${rows.length} members</b>. Check once that this person pays for each of them.` : 'The name is not the member\'s. Check that this person pays for this member.'}</p>
    ${others.length ? `<p class="muted">Also written as: ${esc(others.join(' · '))}</p>` : ''}
    <div class="card">${rows.map(row).join('')}</div>
    <div class="row tools"><button class="btn" type="button" data-pyes="${i}">${many ? `Yes, pays for all ${rows.length}` : 'Confirm'}</button>${many ? '' : `<button class="btn alt" type="button" data-pnot="${i}:0">Not this member</button>`}</div></div>`;
}
/**
 * 2.36.0: the payers waiting from before that need no check (t: adminTodoMore payerTidy { quiet, quietPayers, junk }), with one
 * button to link and close them (adminPayerTidy). '' when there are none.
 */
export function tidyCard(t) {
  const x = t || {}, q = Number(x.quietPayers || 0), j = Number(x.junk || 0);
  if (!q && !j) return '';
  return `<div class="card"><h2 style="margin-top:0">No check needed</h2>
    ${q ? `<p>${q} ${q === 1 ? 'payer pays' : 'payers pay'} only for their own BP number: the name on the bank line is the member's.</p>` : ''}
    ${j ? `<p>${j} ${j === 1 ? 'suggestion has' : 'suggestions have'} no payer in ${j === 1 ? 'it' : 'them'}: only a reference, a bank or one word.</p>` : ''}
    <p class="muted">One tap links each payer to their own BP number and closes the ones with no payer. Each one is kept in the activity log.</p>
    <button class="btn alt" type="button" id="py-tidy">Link and close them</button></div>`;
}
/** 2.36.0: what waits in Who pays for whom: the payers to check, and one more when the tidy card is there (adminnav counts it). */
export const payerWaiting = (m) => {
  const x = m || {}, t = x.payerTidy || {};
  return (Array.isArray(x.payerLinks) ? x.payerLinks.length : 0) + (Number(t.quietPayers || 0) + Number(t.junk || 0) > 0 ? 1 : 0);
};
/** The register's word on a payment, for the admin who checks it (payerCheck, saved when a slip was read or a bank line recorded). */
export function payerCheckLine(pc) {
  if (!pc) return '';
  if (pc.warn) return `<p class="msg err payerwarn"><b>Payer:</b> ${esc(pc.warn)}. Check which member this money is for before you confirm it.</p>`;
  if (pc.known && (pc.pays || pc.suggest || []).length) return `<p class="muted">Payer: ${esc(((pc.payers || [])[0] || {}).label || 'known payer')}, pays for ${esc((pc.suggest || []).join(', '))}.</p>`;
  return '';
}

/** Why this member is reminded today (week.js remindToday why): "day 3 of 5", "last day before the hold", "day 1 of the hold". */
export function remindWhen(r) {
  if (r.hold) return `day ${r.day} of the hold`;
  return r.why === 'last' ? 'last day before the hold' : `day ${r.day} of 5`;
}
/**
 * One row in To do > Remind today (the WhatsApp link is made by the page: it needs the message). linked (2.81.0): their own pay link
 * is in the message; otherwise "+ Pay link" makes one (paylink.js), and Remind then carries it. mayLink: full admins only.
 */
export function remindLine(r, href, linked = false, mayLink = true) {
  const pl = !href ? '' : linked ? '<span class="chip ok">Pay link in it</span>' : !mayLink ? '' : `<button class="mini alt" type="button" data-rpl="${esc(r.bp)}">+ Pay link</button>`;
  return `<div class="urow"><span>${esc(r.bp)} · ${esc(r.n)} ${esc(r.s)}<br><span class="muted">${esc(r.callId)} · ${esc(remindWhen(r))}${r.owes.length > 1 ? ` · owes ${r.owes.length}` : ''}</span>${r.hold ? clueSlot(r.bp) : ''}</span>${href ? `<span class="row">${pl}<a class="mini ${r.reminded ? 'done' : ''}" data-remind="${esc(r.callId)}|${esc(r.bp)}" target="_blank" rel="noopener" href="${esc(href)}">${r.reminded ? 'Reminded' : 'Remind'}</a></span>` : '<span class="muted">No cellphone</span>'}</div>`;
}
/**
 * One ask in To do > Confirm with one tap > Extra days asked before this update (2.34.0: any full admin confirms it with one tap,
 * the one who asked included; new extra time is given at once on the member's page).
 */
export function extraCard(a, i) {
  return `<div class="card xtra" data-i="${i}"><h2 style="margin-top:0">${esc(a.bp)} · ${esc(a.callId)}: ${a.days} extra ${a.days === 1 ? 'day' : 'days'}</h2>
    <p>No hold until ${esc(fmtWhen(a.until))}. Why: ${esc(a.reason)}</p><p class="muted">Asked by ${esc(a.askedBy)} before this update. One full admin is enough now.</p>
    <div class="row tools"><button class="btn" type="button" data-xtra="${i}" data-d="give">Confirm extra time</button><button class="btn alt" type="button" data-xtra="${i}" data-d="refuse">Refuse</button><button class="mini alt" type="button" data-bp="${esc(a.bp)}">${esc(a.bp)}</button></div></div>`;
}
/* ---------- Check first, on a member on hold (2.106.0; holdclue.js reads it and fills the places) ---------- */
/** The place for a member's note, and for the small mark on a closed row (mark). Empty until paintClues fills it. */
export const clueSlot = (bp, mark = false) => `<span class="${mark ? 'clmark' : 'clnote'}" data-clue${mark ? 'mark' : ''}="${esc(bp)}"></span>`;
/** What an admin reads (pure). c: { lines: [{ d, amount (cents) }], undone: [{ no, amount, day }] } or nothing. */
export function clueHtml(c) {
  const lines = (c || {}).lines || [], undone = (c || {}).undone || [];
  if (!lines.length && !undone.length) return '';
  const day = (d) => esc(fmtDate(d) || d);
  return `<span class="msg warn" role="note">${lines.map((l) => `<span><b>Check first: a bank line of ${esc(R(l.amount / 100))} may be theirs.</b> It came in on ${day(l.d)} and is not recorded.</span>`).join('')}
    ${undone.map((p) => `<span><b>Check first: ${esc(R(p.amount))} of theirs was undone on ${day(p.day)}</b> (${esc(p.no)}), so they owe it again. Was that right?</span>`).join('')}
    ${lines.length ? '<button class="link inl" type="button" data-go="bankgap" data-tab="unrecorded">Open Bank and app</button>' : ''}</span>`;
}
