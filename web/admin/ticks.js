// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.71.0, the money fix screens (the owner: "bulk select available in money fixes?"): one "Tick all" bar above a ticked list, the
// same on Bank vs app (likely ties, and the bank lines to record), the money check (Dealt with…) and Payments recorded twice. The
// bar says how many are ticked, and the list's one button carries the count ("Tie 12 ticked"). Ticking only chooses: each ticked
// item still goes through the same call and the same approvals as when it is done on its own. The words are pure, so the unit tests
// check them; wireTicks keeps the bar and the button in step on the page.
// 2.92.4 (one statement, one list): the money check's own "Dealt with…" ticks and "Record all" are gone with its list; This statement
// ticks its lines to record, and "Add a note" is on each line (bankgap.js).

/** "3 of 5 ticked" (or "None ticked"). */
export const tickWords = (n, total) => (n ? `${n} of ${total} ticked` : 'None ticked');
/** The bar's link: "Untick all" once every box is ticked, else "Tick all". */
export const tickAllWord = (n, total) => (total && n === total ? 'Untick all' : 'Tick all');
/**
 * The bar above a ticked list (id: the list's name, total: how many boxes). Not drawn for one box or none: a single row is ticked by hand.
 * n: how many are ticked when it is drawn.
 */
export const tickBarHtml = (id, total, n = 0) => (total > 1 ? `<div class="tickbar" data-tickbar="${id}"><span class="tbn" role="status" aria-live="polite">${tickWords(n, total)}</span>
  <button class="link inl" type="button" data-tickall="${id}">${tickAllWord(n, total)}</button></div>` : '');

/** The main buttons' words with the count, so the admin sees what one tap does. */
export const tieLabel = (n) => (n ? `Tie ${n} ticked` : 'Tie the ticked ones');
export const undoLabel = (n) => (n ? `Undo ${n} ticked` : 'Undo the ticked ones');
/**
 * 2.89.0: the button of Payments recorded twice says what the press does (accept: how many it only accepts; undo: how many it undoes):
 * two different full admins are needed, so the first press accepts and the second one undoes.
 */
export const copiesLabel = (accept, undo) => (accept && undo ? `Accept ${accept} and undo ${undo}` : accept ? `Accept ${accept}: a second admin confirms` : undo ? undoLabel(undo) : 'Accept or undo the ticked ones');

/**
 * On the page: the boxes of one list (box: the element holding it; sel: the boxes' selector) and its bar. Tick all ticks every box that
 * can be ticked (never a disabled one); paint(n) is called with the count after every change, to set the button's words.
 */
export function wireTicks(box, id, sel, paint) {
  const boxes = () => [...box.querySelectorAll(sel)].filter((c) => !c.disabled);
  const bar = box.querySelector(`[data-tickbar="${id}"]`);
  const draw = () => {
    const all = boxes(), n = all.filter((c) => c.checked).length;
    if (bar) { bar.querySelector('.tbn').textContent = tickWords(n, all.length); bar.querySelector('[data-tickall]').textContent = tickAllWord(n, all.length); }
    // 2.72.2: every line of the list done (its tick gone): no "None ticked · Tick all" left over a list with nothing to tick.
    if (bar && bar.classList) bar.classList.toggle('hide', !all.length);
    if (paint) paint(n);
  };
  boxes().forEach((c) => c.addEventListener('change', draw));
  if (bar) bar.querySelector('[data-tickall]').onclick = () => { const all = boxes(), on = all.some((c) => !c.checked); all.forEach((c) => { c.checked = on; }); draw(); };
  draw();
  return draw;
}
