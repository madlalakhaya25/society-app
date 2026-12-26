// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.71.0, the money fix screens (the owner: "bulk select available in money fixes?"): one "Tick all" bar above a ticked list, the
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
/**
 * 2.89.0: the button of Payments recorded twice says what the press does (accept: how many it only accepts; undo: how many it undoes):
 * two different full admins are needed, so the first press accepts and the second one undoes.
 */
export const copiesLabel = (accept, undo) => (accept && undo ? `Accept ${accept} and undo ${undo}` : accept ? `Accept ${accept}: a second admin confirms` : undo ? undoLabel(undo) : 'Accept or undo the ticked ones');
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
    // 2.72.2: every line of the list done (its tick gone): no "None ticked · Tick all" left over a list with nothing to tick.
    if (bar && bar.classList) bar.classList.toggle('hide', !all.length);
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

/* ---------- The money check's "Record all" (2.72.2, a hands-on test: it recorded lines just marked "Dealt with") ---------- */
/**
 * The lines "Record all" still records (pure): a member shown, not recorded yet (done), no note saved on it with "Dealt with…" (noted)
 * and not sent on with "Yes, this is it" (done too), nor refused by the server on an earlier tap (skip: recorded by hand). The server refuses a noted or tied line as well (adminRecordFromStatement).
 */
export const recallLeft = (list) => (list || []).filter((x) => x && x.bp && !x.done && !x.noted && !x.skip);
/** Its words for those lines, or '' when fewer than 2 are left (then each line's own Record is enough). money: how a rand amount is written. */
export function recallLabel(left, money = (v) => `R${v}`) {
  const list = left || [];
  if (list.length < 2) return '';
  const total = Math.round(list.reduce((t, x) => t + Math.round(Number(x.amount || 0) * 100), 0)) / 100;
  return `Record all ${list.length} (${money(total)})`;
}
/**
 * What the record-from-statement call needs for one money check line (pure). x: the money check line; l: its line on the statement as
 * read on this phone (or none). 2.72.2: with the line's key (and fee), so the server can see the line was dealt with or tied already and
 * refuse it, as Bank vs app's Record does. A line that also has money out is sent without the key (the server's key has none).
 */
export function mcRecordSend(x, l) {
  const keyed = l && Number(l.out || 0) === 0 && /^L[0-9a-f]{16}$/.test(String(x.key || ''));
  return { bp: x.bp, amount: x.amount, date: x.date, line: x.line, amounts: l ? [l.in, l.bal] : [x.amount], ...(keyed ? { key: x.key, fee: Number(l.fee || 0) } : {}) };
}
