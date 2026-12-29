// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Reverse a payment" on the member's page (Fix a payment, Should not have been confirmed): shown when the usual undo leaves a
// payment to be done by hand. The server works out what a full reverse would do (reverse.js); this only shows it. No page state here.
import { esc, R, itemText, fmtMonth } from './format.js';

/** Did the usual undo leave it to be done by hand? Then the page asks what a full reverse would do. */
export const byHand = (message) => /\bby hand\b/i.test(String(message || ''));
const owes = (list) => ((list || []).length ? list.map((o) => `${itemText(o.no)} ${R(o.amount)}`).join(', ') : 'nothing');
/** One line of the member's money, now or after: "owes nothing. Money paid ahead R75". */
const line = (s) => `owes ${esc(owes(s && s.owes))}. Money paid ahead ${esc(R((s && s.credit) || 0))}`;
/** On the card in Needs your approval: each step, so the second admin approves what the first one saw. */
export const reverseAsk = (x) => (x && x.kind === 'reversePayment' ? ((x.data || {}).steps || []).map((s, i) => [`Step ${i + 1}`, s]) : []);
/** "4 Nov 2026": always with the year, as it says which payment this is. */
const day = (d) => (/^\d{4}-\d\d-\d\d$/.test(String(d || '')) ? `${Number(String(d).slice(8))} ${fmtMonth(d)}` : '');
/**
 * 2.117.0: which payment it is, first and bold ("P-9001 · R150 · paid 4 Nov 2026"), and a warning when its money is in the bank: the list starts at
 * the newest payment, so a real one was picked by mistake. The admin can still go on.
 */
const which = (d) => `<p><b>${esc([d.no, d.amount > 0 ? R(d.amount) : '', d.paidOn ? `paid ${day(d.paidOn)}` : ''].filter(Boolean).join(' · '))}</b></p>${(d.lines || []).length
  ? `<p class="msg warn">This money is in the bank: ${d.lines.map((l) => `line of ${esc(day(l.d))}, ${esc(R(l.in))}`).join('; ')}. If you meant another payment, choose it above.</p>` : ''}`;
/**
 * What adminReversePreview answered: the steps, now and after, or why it cannot be done here. why: the list of reasons the member reads
 * (todoitems.js whyPick) and the button that asks for it; not when the usual undo works.
 */
export function reverseHtml(d, why = '') {
  if (!d) return '';
  if (!d.ok) return `<div class="revbox" role="status">${which(d)}<p>The app cannot reverse ${esc(d.no)} either: ${esc(d.refuse)}</p></div>`;
  return `<div class="revbox" role="status">${which(d)}<p><b>The app cannot undo this the usual way. This is what a full reverse would do:</b></p>
    <ul>${(d.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <p>Now: ${line(d.before)}<br>After: ${line(d.after)}</p>${(d.familyPaid || []).map((f) => `<p class="msg warn">${esc(f.text)}</p>`).join('')}
    <p class="muted">Nothing is changed yet.</p>${why && !d.usual ? `${why}<button class="btn bad" type="button" id="su-rev-go">Reverse this payment</button><p class="muted">Another full admin approves it. The payment can be recorded again after that.</p>` : ''}</div>`;
}
