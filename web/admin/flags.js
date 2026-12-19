// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: how the new admin lists read, as small functions with no screen and no server call, so the unit tests can check them.
//   Claude's warnings (linked accounts, "Watch" for a repeat late payer, a death soon after a hold): 2.34.0, on the member page
//   only, read only (no longer in To do)
//   Payer links to confirm (the payer register), Remind today, Extra time asked before 2.34.0, and the member page's "Paid by".
// Admins only: members never see any of this.
import { esc, R, fmtWhen } from './format.js';

/** What a flag says on the member page: "linked to BP-0002, because same cellphone (ending 1234)", "Paid late twice (60 days): on hold 2 times …". */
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
/** One suggestion in To do > Confirm with one tap > Who pays for whom (2.34.0: Confirm is one tap). */
export function linkCard(s, i) {
  return `<div class="card plink" data-i="${i}"><h2 style="margin-top:0">${esc(payerName(s.payer))} pays for ${esc(s.bp)}?</h2>
    <p class="muted">Suggested by ${esc(s.by || 'Claude')} from ${esc((s.from || []).map(fromText).join(', ') || 'the records')}${s.payerId ? ` · adds ${esc(s.bp)} to ${esc(s.payerId)}` : ' · a new payer'}.</p>
    ${(s.refSays || []).length ? `<p class="msg warn">The reference says ${esc(s.refSays.join(', '))}, but the money was confirmed for ${esc(s.bp)}.</p>` : ''}
    ${(s.from || []).filter((f) => f.kind === 'statement' && f.ref).slice(0, 2).map((f) => `<p class="muted mono">${esc(f.ref)}</p>`).join('')}
    <div class="row tools"><button class="btn" type="button" data-plink="${i}" data-d="confirm">Confirm</button><button class="btn alt" type="button" data-plink="${i}" data-d="reject">Not this member</button><button class="mini alt" type="button" data-bp="${esc(s.bp)}">${esc(s.bp)}</button></div></div>`;
}
/** The register's word on a payment, for the admin who checks it (payerCheck, saved when a slip was read or a bank line recorded). */
export function payerCheckLine(pc) {
  if (!pc) return '';
  if (pc.warn) return `<p class="msg err payerwarn"><b>Payer:</b> ${esc(pc.warn)}. Check which member this money is for before you confirm it.</p>`;
  if (pc.known && (pc.pays || pc.suggest || []).length) return `<p class="muted">Payer: ${esc(((pc.payers || [])[0] || {}).label || 'known payer')}, pays for ${esc((pc.suggest || []).join(', '))}.</p>`;
  return '';
}

/** One row in To do > Remind today (the WhatsApp link is made by the page: it needs the message). */
export function remindLine(r, href) {
  return `<div class="urow"><span>${esc(r.bp)} · ${esc(r.n)} ${esc(r.s)}<br><span class="muted">${esc(r.callId)} · day ${r.day} of 5${r.owes.length > 1 ? ` · owes ${r.owes.length}` : ''}</span></span>${href ? `<a class="mini ${r.reminded ? 'done' : ''}" data-remind="${esc(r.callId)}|${esc(r.bp)}" target="_blank" rel="noopener" href="${esc(href)}">${r.reminded ? 'Reminded' : 'Remind'}</a>` : '<span class="muted">No cellphone</span>'}</div>`;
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
