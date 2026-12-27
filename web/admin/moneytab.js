// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.90.0, the Money tab in four parts (Money in, Families, Bank and fixes, Books): the look of its rows and tiles. Pure HTML, nothing is
// read here (calls.js reads and draws the page). An open contribution is one row (who for, how many paid, the bar) that opens in place to
// its full card, with its bead cloth and every button; a tile that has more to show opens in place too.
import { esc, R, nameCase, fmtDate } from './format.js';
import { liveWords } from './checklines.js';

/** One row of a list that opens a page: its name, a grey line, a number and the arrow. */
export const listRow = (go, label, sub = '', n = 0, attrs = '') => `<button type="button" class="mrowgo" data-go="${go}"${attrs}><span class="tl">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>${n ? `<span class="badge">${n}</span>` : ''}<svg class="i chev" aria-hidden="true"><use href="#i-chev"/></svg></button>`;
/** A tile that opens a page. */
export const tile = (go, label, n = 0, attrs = '') => `<button type="button" class="mtile" data-go="${go}"${attrs}><span class="tl">${esc(label)}</span>${n ? `<span class="badge">${n}</span>` : ''}</button>`;
/** A tile that opens in place, over the whole width: its name, a number or an amount, and what is in it. */
export const foldTile = (id, label, value, body) => `<details class="mtile" id="${id}"><summary><span class="tl">${esc(label)}${value ? ` <b>${esc(value)}</b>` : ''}</span></summary><div class="mtbody">${body}</div></details>`;

/**
 * One open contribution, closed: "For the late …", how many paid, the amount (full admins only) and when it is due, and the bar. Opened:
 * card, the full card (calls.js callCard). t: { done, total } (members).
 */
export function callRow(c, t, card, money) {
  const pct = t.total ? Math.round(100 * t.done / t.total) : 0;
  const sub = c.stopped ? 'Stopped: nobody owes it' : [`${t.done} of ${t.total} paid`, money ? R(t.done * c.amount) : '', c.due ? `due ${fmtDate(c.due)}` : ''].filter(Boolean).join(' · ');
  return `<details class="mcall" data-callrow="${esc(c.id)}"><summary><span class="tl">For the late ${esc(nameCase(c.person))}<small>${esc(sub)}</small>${c.stopped ? '' : `<span class="bar" aria-hidden="true"><i style="width:${pct}%"></i></span>`}</span></summary>${card}</details>`;
}
/**
 * The grey line of the Bank and fixes row (pure): the statement's two sides (2.103.0) and the old deposits typed by hand still open (2.92.8). The page itself counts lines of
 * the statement ("15 to look at in this statement"). 2.92.6: what the nightly checks found is the Checks row's (checksSub), not this.
 */
export function bankSub(line, unlinked, now = null) {
  // The quick wins (26 Dec 2026): the numbers are the last check's, which can differ from the page (fixed since): it says when it ran.
  // 2.106.0 (WO-12b): now: the two sides as they are now (nightcheck.js loadBankSides), the numbers the page shows; else the last check's.
  const gap = now ? `${liveWords(now)} (statement to ${fmtDate(now.to) || now.to})` : line && line.sides ? `${line.sides} (${line.gapTo ? `statement to ${line.gapTo}, ` : ''}checked ${line.at})` : '';
  // 2.92.8: the open deposits typed by hand (the old list) are closed on This statement, each against its bank line.
  return [gap, unlinked ? `${unlinked} old ${unlinked === 1 ? 'deposit' : 'deposits'} to close` : ''].filter(Boolean).join(' · ') || 'The statement: match, say who paid, write down';
}
/** 2.92.6: the grey line of the Checks row (pure): the last nightly check in a few words (nightcheck.js moneyLine), as To do says it. */
export const checksSub = (line) => (line ? line.text : 'Every check on every record');
