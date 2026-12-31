// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Tidier admin screens, part 2 (the owner, 26 Dec 2026): the member page's "Fix a payment" (super.js) asks what is wrong first.
// "What is wrong with P-…?" picks one case; only that case's tool shows, and the reason box is filled in with the case's words (it
// stays editable and required, and it is kept in the log as before). Suggested reasons show as chips the admin can pick and change.
// "Show all tools" shows every tool, as before. Screens only: every tool is the same button with the same rules (two admins, reasons,
// tap twice, super admins only), and the server checks every fix again. Pure words and one small wiring helper; tests/unit/fixpick.test.mjs.
import { esc } from './format.js';
import { REASONS } from './reasons.js';

/** Every tool block of Fix a payment, by its data-fx name in super.js. Each one is reachable from at least one case (a test checks). */
// 2.93.0 (fewer money tools): Re-open and Restore are one 'back' (Bring it back); 'topup' is Put the amount right (less or more).
export const TOOLS = Object.freeze(['claude', 'date', 'proof', 'move', 'back', 'undo', 'reopenClosed', 'topup']);

/**
 * The cases, in the order the list shows them: [key, what is wrong (also the words put in the reason box), the tools it shows,
 * suggested reasons (chips)]. The chips come from the reasons lists (reasons.js) where one fits. No names or numbers (POPIA).
 */
export const CASES = Object.freeze([
  ['date', 'Wrong paid date', ['date'], ['The bank statement shows another date', 'The slip shows another date', 'Typed wrong when it was recorded']],
  ['proof', 'Proof missing or wrong', ['proof'], [REASONS.superFix[1], REASONS.reopen[2], 'The slip is of another payment']],
  ['line', 'On the wrong bank line', ['move'], [REASONS.superFix[2], REASONS.bankLines[0], REASONS.bankLines[2]]],
  // 2.99.4: Undo too (first): a payment that paid only money ahead, or an open contribution, has no closed one to re-open.
  ['notyet', 'Should not have been confirmed', ['undo', 'reopenClosed'], [REASONS.undoOther[2], REASONS.undo[2], 'The slip is not clear']],
  ['counted', 'Counted wrongly', ['undo', 'reopenClosed'], REASONS.undo.slice(0, 4)],
  ['back', 'Undone or rejected by mistake', ['back'], [REASONS.superFix[5], REASONS.reopen[1], REASONS.reopen[2]]],
  ['amount', 'Wrong amount', ['topup'], ['The bank statement shows another amount', 'The slip shows another amount', REASONS.reopen[3]]],
  ['claude', 'Not sure: ask Claude', ['claude'], []],
].map((c) => Object.freeze(c)));

const byKey = (key) => CASES.find((c) => c[0] === key);

/**
 * What shows for a case (pure): { tools: names of the tool blocks, why: show the reason box, chips, words: what goes in the box }.
 * all: "Show all tools" is on (every tool, the reason box and the general reasons list as chips). Nothing chosen: nothing shows.
 */
export function shownFor(key, all = false) {
  if (all) return { tools: TOOLS.slice(), why: true, chips: REASONS.superFix.slice(), words: (byKey(key) && key !== 'claude') ? byKey(key)[1] : '' };
  const c = byKey(key);
  if (!c) return { tools: [], why: false, chips: [], words: '' };
  return { tools: c[2].slice(), why: key !== 'claude', chips: c[3].slice(), words: key === 'claude' ? '' : c[1] };
}

/** The question above the list. */
export const pickLabel = (no) => `What is wrong with ${no || 'this payment'}?`;

/**
 * Why "Top up this payment" is off for this payment, or '' when it is on (pure). there: the member page shows its own Top up button
 * for it (members.js decides: full admins, a confirmed payment that is not a top-up, never the admin's own membership).
 */
export function topUpWhy(p, there) {
  const x = p || {};
  if (x.status !== 'confirmed') return 'Only for a confirmed payment.';
  if (x.topUpOf) return 'A top-up is not topped up again: top up the payment it belongs to.';
  return there ? '' : 'Not on your own membership: another full admin does it.';
}

/** The list and its question; the box for the reason, with its chips (filled in when a case is chosen). */
export function pickHtml(no) {
  return `<label for="su-case" id="su-case-l">${esc(pickLabel(no))}</label><select id="su-case"><option value="">Choose one</option>${CASES.map(([k, words]) => `<option value="${k}">${esc(words)}</option>`).join('')}</select>
    <div id="su-why" hidden><label for="su-r">Why (kept in the log)</label><div class="chips fxchips" id="su-chips"></div><input id="su-r" autocomplete="off" maxlength="160" placeholder="Pick a reason above, or type one"></div>`;
}

/** The chips of the reason box: a tap puts its words in the box (the admin can still change them). */
export const chipsHtml = (list, now = '') => list.map((w) => `<button type="button" class="chip2${w === now ? ' on' : ''}" data-fxwhy="${esc(w)}">${esc(w)}</button>`).join('');

/**
 * Wires the list, the chips and "Show all tools". $: the page's getElementById. Shows only the chosen case's tool blocks
 * ([data-fx] in root). Returns paint(no), to call when another payment is chosen (the question names it).
 */
export function pickWire($, root) {
  let all = false, auto = '';
  const box = $('su-r');
  const mark = () => $('su-chips').querySelectorAll('[data-fxwhy]').forEach((b) => b.classList.toggle('on', b.dataset.fxwhy === box.value.trim()));
  const show = () => {
    const key = $('su-case').value, s = shownFor(key, all);
    root.querySelectorAll('[data-fx]').forEach((el) => { el.hidden = !s.tools.includes(el.dataset.fx); });
    $('su-why').hidden = !s.why;
    // The case's words go in the box when it is empty or still holds words the page put there; what the admin typed stays.
    if (!box.value.trim() || box.value === auto) { box.value = s.words; auto = s.words; }
    $('su-chips').innerHTML = chipsHtml(s.chips, box.value.trim());
    $('su-all').textContent = all ? 'Show Only the Tool for This Case' : 'Show All Tools';
  };
  $('su-case').onchange = () => { if ($('su-case').value) all = false; show(); };
  $('su-all').onclick = () => { all = !all; show(); };
  $('su-chips').onclick = (ev) => { const b = ev.target.closest('[data-fxwhy]'); if (!b) return; box.value = b.dataset.fxwhy; auto = box.value; mark(); };
  box.oninput = mark;
  show();
  return (no) => { $('su-case-l').textContent = pickLabel(no); };
}
