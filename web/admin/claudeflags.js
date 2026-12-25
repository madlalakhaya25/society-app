// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.84.2, "Claude flags for admins" (the owner's decision of 24 Dec 2026: Claude only suggests and flags; people decide). Full admins
// only. A flag is a warning Claude left, "Flagged by Claude" with its reason (numbers only), on the card it is about:
//   To do > Support requests   death certificates, family additions shortly before a death, family payments with no proof
//   To do > Possible doubles   a pair kept as "both real" while the bank shows one line
//   the member's page          every open flag about that member (may have paid, family additions too)
//   Fix the money              every open flag, and the ones dismissed in the last 30 days
// A flag stops nothing and decides nothing. A full admin looks and taps Dismiss with why (kept on the flag; the activity log has only
// its numbers); Claude can never dismiss one, nor an admin whose own membership it is about. The month in numbers is on This week (monthHtml). Pure: no page and no server call (the unit tests check it); the
// loading and the Dismiss button are in todomore.js (flagsInto).
import { esc, R, fmtWhen } from './format.js';

/** Which flags belong on which card: the request list, the doubles list, or all. */
export const FLAG_PLACES = Object.freeze({ requests: ['cert', 'family', 'payout'], doubles: ['doubles'] });
/** The flags for one place: a request-list place takes the flags of its kinds that name a request (or, for doubles, a pair). */
export function flagsFor(list, { place = '', bp = '' } = {}) {
  const kinds = FLAG_PLACES[place];
  return (list || []).filter((f) => f && f.status === 'open' && (!kinds || kinds.includes(f.kind)) && (!bp || f.bp === bp || (f.bps || []).includes(bp))
    && (place !== 'requests' || !!(f.target || {}).no));
}
/** What a flag is about, in numbers: "C-0004", "BP-0001 · line 3 Dec", "P-0101+P-0102", "C-0004 part 2". */
export function flagOn(f) {
  const t = f.target || {};
  if (f.kind === 'payout') return `${t.no}${t.part ? ` part ${t.part}` : ''}`;
  if (f.kind === 'doubles') return t.pair || '';
  if (f.kind === 'cert') return t.no || '';
  return [f.bp, t.no].filter(Boolean).join(' · ');
}
/** One flag's card. mayDismiss: a full admin (the server checks again; never Claude, never about their own membership). */
export function flagCard(f, mayDismiss = true) {
  const d = f.dismissed;
  return `<div class="card cflag" data-flag="${esc(f.id)}"><p><span class="chip warn">Flagged by Claude</span> <b>${esc(f.label || 'Flag')}</b> · ${esc(flagOn(f))} <span class="muted">${esc(f.id)}</span></p>
    <p>${esc(f.reason)}</p>
    ${d ? `<p class="muted">Dismissed by ${esc(d.by)}${d.at ? `, ${esc(fmtWhen(d.at))}` : ''}${d.why ? `: ${esc(d.why)}` : ''}</p>`
      : `<p class="muted">Left ${f.createdAt ? esc(fmtWhen(f.createdAt)) : ''}. A warning only: it stops nothing and decides nothing.</p>${mayDismiss ? `<button class="mini alt" type="button" data-cfdismiss="${esc(f.id)}">Dismiss</button>` : ''}`}</div>`;
}
/** The section: a heading with how many, then the cards. '' when there are none. */
export function flagsHtml(list, title = 'Flagged by Claude') {
  if (!(list || []).length) return '';
  const open = list.filter((f) => f.status === 'open').length;
  return `<div class="cflags"><h2 class="sec">${esc(title)} (${open})</h2>${list.map((f) => flagCard(f, f.status === 'open')).join('')}</div>`;
}

/* ---------- This week: Claude's month in numbers ---------- */

/** "2026-12" for this month, and the month before it, for the month choice. */
export function monthChoices(now = Date.now()) {
  const d = new Date(now + 2 * 36e5), y = d.getUTCFullYear(), m = d.getUTCMonth();
  const one = (k) => { const x = new Date(Date.UTC(y, m - k, 1)); return `${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, '0')}`; };
  return [one(0), one(1), one(2)];
}
/** The month's numbers (adminClaudeFlags op month): counts and rands only. */
export function monthHtml(n) {
  if (!n) return '';
  const f = n.flags || {}, tu = (n.suggestions || {}).topUps || {}, un = (n.suggestions || {}).undos || {}, p = n.proposals || {};
  const kinds = Object.entries(f.byKind || {}).filter(([, v]) => v.raised || v.dismissed);
  const NAMES = { cert: 'Death certificates', paid: 'May have paid', family: 'Family additions', payout: 'Family payment proof', doubles: 'Possible doubles' };
  const row = (k, v) => `<div class="urow"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
  return [row('Flags raised', String(f.raised || 0)), row('Flags dismissed', String(f.dismissed || 0)), row('Flags open now', String(f.open || 0)),
    ...kinds.map(([k, v]) => row(`· ${NAMES[k] || k}`, `${v.raised} raised, ${v.dismissed} dismissed`)),
    row('Top-ups suggested', `${tu.sent || 0} sent, ${tu.accepted || 0} asked (${R(tu.amount || 0)}), ${tu.dismissed || 0} dismissed`),
    row('Copies to undo suggested', `${un.sent || 0} sent, ${un.accepted || 0} undone (${R(un.amount || 0)}), ${un.dismissed || 0} dismissed`),
    row('Proposals', `${p.made || 0} made, ${p.confirmed || 0} confirmed (${R(p.amount || 0)}), ${p.putBack || 0} put back, ${p.rejected || 0} turned down`)].join('');
}
