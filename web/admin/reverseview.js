// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.104.0, "Reverse a payment" on the member's page (Fix a payment, Should not have been confirmed): shown when the usual undo leaves a
// payment to be done by hand. The server works out what a full reverse would do (reverse.js); this only shows it. No page state here.
import { esc, R, itemText } from './format.js';

/** Did the usual undo leave it to be done by hand? Then the page asks what a full reverse would do. */
export const byHand = (message) => /\bby hand\b/i.test(String(message || ''));
const owes = (list) => ((list || []).length ? list.map((o) => `${itemText(o.no)} ${R(o.amount)}`).join(', ') : 'nothing');
/** One line of the member's money, now or after: "owes nothing. Money paid ahead R75". */
const line = (s) => `owes ${esc(owes(s && s.owes))}. Money paid ahead ${esc(R((s && s.credit) || 0))}`;
/** What adminReversePreview answered: the steps, now and after, or why it cannot be done here. */
export function reverseHtml(d) {
  if (!d) return '';
  if (!d.ok) return `<div class="revbox" role="status"><p>The app cannot reverse ${esc(d.no)} either: ${esc(d.refuse)}</p></div>`;
  return `<div class="revbox" role="status"><p><b>The app cannot undo this the usual way. This is what a full reverse would do:</b></p>
    <ul>${(d.steps || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
    <p>Now: ${line(d.before)}<br>After: ${line(d.after)}</p>${(d.familyPaid || []).map((f) => `<p class="msg warn">${esc(f.text)}</p>`).join('')}
    <p class="muted">Nothing is changed yet.</p></div>`;
}
