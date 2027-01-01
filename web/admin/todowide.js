// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.98.0, To do on a laptop (from 1100 px; the owner's drawing of 26 Dec 2026): two columns. On the left the next thing to do, with what is
// known of it in a small table, and what else waits; on the right Approvals and Checks, then the open contribution. The same rows, chips,
// warnings and numbers as on a phone (todo.js paintRows gives them); only their place is different. Payments to check's row that is only
// shown (not opened yet) is here too. Pure HTML: nothing is read or saved.
import { esc, R, fmtDate, fmtWhen, itemText, nameCase } from './format.js';

/** Rows of a small table: a grey name, and the words beside it. */
const table = (rows) => `<dl class="wtab">${rows.filter(([, v]) => v).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
const facts = (x) => [['Member', `${nameCase(x.member || '')} · ${x.bp}`], ['Amount', R(x.amount)], ['Sent', x.receivedAt ? fmtWhen(x.receivedAt) : ''], ['Pays', (x.items || []).map(itemText).join(', ')]];

/**
 * The next payment to check: who, how much, when and what for, and the slip as a box to click. The slip is not read here: the server
 * writes down who opened a slip, so it is only opened when the admin does. n: how many wait. chip: another admin is on it. pic: the slip icon.
 */
export function nextPayHtml(x, { n, top, chip = '', chev = '', pic = '' }) {
  const slip = x.file ? `<button type="button" class="wslip" data-file="${esc(x.file)}">${pic}<b>The slip</b><span>Click to see it</span></button>` : `<div class="wslip none">${pic}<b>No slip</b><span>${x.driveUrl ? 'It is in Google Drive' : 'Recorded without one'}</span></div>`;
  return `<div class="card nextup nxwide"><div class="nxl">${top}${chip}${table(facts(x))}
      <div class="wacts"><button class="btn nxgo" type="button" data-go="todo" data-tab="payments" data-openpay="${esc(x.no)}">Open this payment${chev}</button>${n > 1 ? '<button class="btn alt" type="button" id="nx-skip">Skip</button>' : ''}</div></div>${slip}</div>`;
}
/** One open contribution on the right: R so far of what a family can receive, the bar, how many paid, and its two buttons. */
export function openCallHtml(c, limit) {
  const got = Number(c.done || 0) * Number(c.amount || 0), pct = limit > 0 ? Math.min(100, Math.round(100 * got / limit)) : 0;
  return `<div class="card wcall"><h2 class="sec">${c.person ? `For the late ${esc(nameCase(c.person))}` : esc(c.id)}</h2>
    <p class="wnum"><b>${esc(R(got))}</b> of ${esc(R(limit))}</p><span class="bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
    <p class="muted">${esc([c.liable != null ? `${c.done} of ${c.liable} paid` : '', `${c.owe} still owe`, c.due ? `due ${fmtDate(c.due)}` : ''].filter(Boolean).join(' · '))}</p>
    <div class="wacts"><button class="btn sm" type="button" data-go="quick">Record a payment</button><button class="btn alt sm" type="button" data-go="todo" data-tab="remind">Remind</button></div></div>`;
}
/** The two columns. above: what is never hidden (a change that waits); left and right: the parts, in order. */
export const twoCols = ({ above = '', left, side, calls = '' }) => `${above}<div class="wcols"><div class="wleft">${left}</div><div class="wright">${side ? `<div class="card wside"><h2 class="sec">Approvals and checks</h2><div class="today tdtop">${side}</div></div>` : ''}${calls}</div></div>`;

/**
 * Payments to Check, the payment beside the list that is only shown (it came first by itself): who and how much, and one button. Its slip
 * is not read and it is not claimed for this admin until they open it, so another admin can still take it.
 */
export function shownPayHtml(x, i, chip = '') {
  return `<div class="card pshown" data-no="${esc(x.no)}"><h2 tabindex="-1">${esc(nameCase(x.member || '') || x.bp)}, ${esc(R(x.amount))}</h2>${chip}${table(facts(x).filter(([k]) => k !== 'Amount' && k !== 'Member').concat([['BP Number', x.bp], ['Payment', x.no]]))}
    <button class="btn" type="button" id="pay-open" data-sel="${i}">Open This Payment</button><p class="muted">Opening it shows the slip and keeps it for you while you check it.</p></div>`;
}
