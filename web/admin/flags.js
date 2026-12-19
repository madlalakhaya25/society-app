// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.26.0: how the new admin lists read, as small functions with no screen and no server call, so the unit tests can check them.
//   Flags to look at (Claude's warnings: linked accounts, "Watch" for a repeat late payer, a death soon after a hold)
//   Payer links to confirm (the payer register), Remind today, Extra time to confirm, and the member page's "Paid by" and flags.
// Admins only: members never see any of this.
import { esc, R, fmtWhen } from './format.js';

/** A flag's title for the admins. */
export function flagTitle(f) {
  if (f.kind === 'linked') return `${f.bps[0]} and ${f.bps[1]} linked`;
  if (f.kind === 'late') return `${f.bps[0]} · Paid late twice (60 days)`;
  return `${f.no || f.bps[0]} · death soon after a hold`;
}
/** What a flag says on the member page: "linked to BP-0002, because same cellphone (ending 1234)", "Paid late twice (60 days): on hold 2 times …". */
export function flagLine(f, bp) {
  if (f.kind === 'linked') return `Linked to ${f.bps.find((b) => b !== bp) || f.bps[1]}, because ${f.why.join('; ')}`;
  if (f.kind === 'late') return `Paid late twice (60 days): ${f.why.join('; ')}`;
  return f.why.join('; ');
}
/** The label for what admins said: kept open, or looked at and fine (by whom, when, the note). */
export function flagSaid(f) {
  if (f.status === 'fine') return `Looked at: fine · ${f.by}${f.at ? ', ' + fmtWhen(f.at) : ''}${f.note ? ': ' + f.note : ''}`;
  if (f.status === 'kept') return `Kept open · ${f.by}${f.at ? ', ' + fmtWhen(f.at) : ''}${f.note ? ': ' + f.note : ''}`;
  return f.again ? 'New reason since an admin said it was fine' : 'Not looked at yet';
}
/** One flag card in To do, with "Looked at: fine" and "Keep it" (i: its place in the list). */
export function flagCard(f, i) {
  const bps = f.bps.map((b) => `<button class="mini alt" type="button" data-bp="${esc(b)}">${esc(b)}</button>`).join(' ');
  return `<div class="card flag" data-i="${i}"><h2 style="margin-top:0">${esc(flagTitle(f))}</h2>
    <p>${esc(f.kind === 'linked' ? 'Because ' + f.why.join('; ') : f.why.join('; '))}.</p><p class="muted">${esc(flagSaid(f))}</p><p>${bps}</p>
    <label for="fl-n${i}">Note (needed for "fine")</label><input id="fl-n${i}" maxlength="160" autocomplete="off" placeholder="e.g. Mother and son, same family">
    <div class="row tools"><button class="btn" type="button" data-flag="${i}" data-st="fine">Looked at: fine</button><button class="btn alt" type="button" data-flag="${i}" data-st="kept">Keep it open</button></div></div>`;
}
/** Warnings from Claude (2.32.0: was Flags to look at): new ones first, then the ones kept open. */
export function flagsHtml(flags) {
  const list = flags || [], open = list.map((f, i) => ({ f, i })).filter((x) => x.f.status === 'open'), kept = list.map((f, i) => ({ f, i })).filter((x) => x.f.status === 'kept');
  if (!list.length) return '';
  return `<p class="muted">Claude works these out from the records. A warning stops nothing and decides nothing: look at it, then say it is fine (with a short note) or keep it open. Members never see these.</p>`
    + open.map(({ f, i }) => flagCard(f, i)).join('')
    + (kept.length ? `<details class="acc grp"><summary><span>Kept open <span class="accn">· ${kept.length}</span></span></summary>${kept.map(({ f, i }) => flagCard(f, i)).join('')}</details>` : '');
}

/** "ABSA N PRETEND …1234" for a payer or a suggestion's payer. */
export function payerName(p) {
  const x = p || {};
  return [x.bank, (x.names || [])[0] || x.name || '', x.last4 ? `…${x.last4}` : '', !(x.names || []).length && !x.name ? (x.refs || [])[0] || x.ref || '' : ''].filter(Boolean).join(' ') || 'Payer';
}
/** Where a suggestion came from: "bank line 16 Dec R75 (P-0958, confirmed)" or "slip of P-0958 (confirmed)" (2.27.2: only confirmed payments suggest). */
export const fromText = (f) => (f.kind === 'slip' ? `slip of ${f.pay || f.ref}${f.pay ? ' (confirmed)' : ''}` : f.kind === 'admin' ? 'added by an admin' : `bank line${f.day ? ' ' + f.day : ''}${f.amount ? ' ' + R(f.amount) : ''}${f.pay ? ` (${f.pay}, confirmed)` : ''}`);
/** One suggestion in To do > Second admin needed > Who pays for whom. */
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
/** One ask in To do > Second admin needed > Extra days to confirm. mine: this admin asked it (a different full admin must confirm it). */
export function extraCard(a, i, mine) {
  return `<div class="card xtra" data-i="${i}"><h2 style="margin-top:0">${esc(a.bp)} · ${esc(a.callId)}: ${a.days} extra ${a.days === 1 ? 'day' : 'days'}</h2>
    <p>No hold until ${esc(fmtWhen(a.until))}. Why: ${esc(a.reason)}</p><p class="muted">Asked by ${esc(a.askedBy)}.${mine ? ' You asked: a different full admin must confirm it.' : ''}</p>
    <div class="row tools">${mine ? '' : `<button class="btn" type="button" data-xtra="${i}" data-d="give">Confirm extra time</button>`}<button class="btn alt" type="button" data-xtra="${i}" data-d="refuse">${mine ? 'Take it back' : 'Refuse'}</button><button class="mini alt" type="button" data-bp="${esc(a.bp)}">${esc(a.bp)}</button></div></div>`;
}
