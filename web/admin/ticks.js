// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.69.0, the money fix screens (the owner: "bulk select available in money fixes?"): one "Tick all" bar above a ticked list, the
// same on Bank vs app (likely ties, and the bank lines to record), the money check (Dealt with…) and Payments recorded twice. The
// bar says how many are ticked, and the list's one button carries the count ("Tie 12 ticked"). Ticking only chooses: each ticked
// item still goes through the same call and the same approvals as when it is done on its own. The words are pure, so the unit tests
// check them; wireTicks keeps the bar and the button in step on the page.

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
export const dealtLabel = (n) => (n ? `Dealt with ${n} ticked…` : 'Dealt with the ticked…');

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
    if (paint) paint(n);
  };
  boxes().forEach((c) => c.addEventListener('change', draw));
  if (bar) bar.querySelector('[data-tickall]').onclick = () => { const all = boxes(), on = all.some((c) => !c.checked); all.forEach((c) => { c.checked = on; }); draw(); };
  draw();
  return draw;
}

/* ---------- The money check (moneycheck.js): "Dealt with…" on several lines ---------- */
/** A money check group's lines get ticks when there are 2 or more to deal with (not "waiting for a check", not "dealt with before"). */
export const mcTickable = (k, n) => !['W', 'S'].includes(k) && n > 1;
/** What "Dealt with…" saves for one line (adminSettleLines), the same for one line or for each ticked line. */
export const dealtLine = (x, note) => ({ key: x.key, d: x.date, desc: x.line, amount: x.amount, bp: x.bp, note });
/** What it says after the ticked lines were saved (ok: how many; failed: why each was not). */
export const dealtWords = (ok, failed) => `Note saved on ${ok} ${ok === 1 ? 'line' : 'lines'}.${failed.length ? ` ${failed.length} not saved: ${failed[0]}` : ''}`;
