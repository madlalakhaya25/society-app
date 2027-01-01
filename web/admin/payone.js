// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.126.0 (the owner's choice from drawings, 31 December 2026): how Payments to Check looks. The list in its parts, a row each; one payment
// on a phone with its number in the list and the way to the one before and after it; the slip beside the app; and the bar with the slide
// at the bottom of the screen (pinSlide). What a payment is told and what may be done with it is made by todoitems.js payCard, as before;
// which part of the list it is in, by paycheck.js. Nothing here reads or saves.
import { esc, R, nameCase } from './format.js';
import { icon } from './ui.js';
import { compareSlip } from './paycheck.js';

/* ---------- the list ---------- */
/** One row: the sign, the name, why it is here, the amount. chip: another admin has it open. sel: on a laptop, its place, beside the opened one. */
function rowHtml(r, g, { chip = '', sel = null } = {}) {
  const x = r.x, go = sel ? `data-sel="${r.i}" aria-current="${sel.cur}" data-no="${esc(x.no)}"` : `data-payno="${esc(x.no)}"`;
  return `<button type="button" class="fdoor ${g.tone} ${sel ? `srow${sel.cls}` : 'payrow'}" ${go}><span class="bdot" aria-hidden="true">${icon(g.sign)}</span><span class="t">${esc(nameCase(x.member || '') || x.bp)}<small>${esc(r.why)}</small>${chip}</span><b class="pa">${esc(R(x.amount))}${sel ? `<small>${esc(x.no)}</small>` : ''}</b>${sel ? '' : icon('chev', 'i ich')}</button>`;
}
/**
 * The parts, each under its heading in one card. row(r): { chip, sel } of a row. bank: the button for those seen on the statement, under that
 * part (above the list when the part is not there). note: said once, for payments whose history is not read yet.
 */
export function listHtml(groups, { row = () => ({}), bank = '', note = '' } = {}) {
  const at = groups.some((g) => g.key === 'bank');
  return `${bank && !at ? `<div class="flist paybank">${bank}</div>` : ''}${note ? `<p class="muted paynote" role="status">${esc(note)}</p>` : ''}${groups.map((g) => `<section class="paygrp" aria-labelledby="pg-${g.key}"><h2 class="fsec" id="pg-${g.key}">${esc(g.label)}</h2><div class="flist">${g.rows.map((r) => rowHtml(r, g, row(r))).join('')}${g.key === 'bank' ? bank : ''}</div></section>`).join('')}`;
}

/* ---------- one payment ---------- */
/** The top of the page. n: how many wait. order, no: the payment that is open and its place; hist: its history is open. */
export function headHtml({ n = 0, order = [], no = '', hist = false, x = null } = {}) {
  if (hist && x) return `<h1 tabindex="-1">Payment History</h1><p class="muted payid"><span>${esc(nameCase(x.member || ''))}</span> <span>${esc(x.bp)}</span></p>`;
  if (!no) return `<h1 tabindex="-1">Payments to Check</h1>${n ? `<p class="muted payid">${n} waiting</p>` : ''}`;
  const at = order.indexOf(no), step = (to, sign, words) => `<button type="button" class="icob" ${to ? `data-paystep="${esc(to)}"` : 'disabled'} aria-label="${words}">${icon(sign)}</button>`;
  return `<div class="paynav">${step(at > 0 ? order[at - 1] : '', 'back', 'Previous payment')}<h1 tabindex="-1">${at < 0 ? `Payment ${esc(no)}` : `Payment <span class="nw">${at + 1} of ${order.length}</span>`}</h1>${step(at < 0 ? '' : order[at + 1], 'chev', 'Next payment')}</div>`;
}
/** The payment that was open is not waiting any more: another admin decided it, or it was withdrawn or linked. Never another one in its place by itself. */
export const goneHtml = (no, next) => `<div class="card paygone"><h2>${esc(no)} Is Not Waiting Any More</h2><p>It was confirmed, rejected or taken back. You can see it on the member's page.</p>${next ? `<button class="btn" type="button" data-paystep="${esc(next)}">Next Payment</button>` : ''}<button class="btn alt" type="button" data-paylist="1">See the List</button></div>`;

const STATE = { same: ['check', 'ok', 'Same'], differs: ['x', 'bad', 'Different'], none: ['help', 'warn', 'Not Found'], unsure: ['help', 'warn', 'Not Sure'] };
/** What the app has beside what the slip says, a line each, with a sign and a word. words: what to say when nothing has read the slip, under head. */
export function compareHtml(x, words = '', head = '') {
  const rows = compareSlip(x);
  if (!rows) return `${head ? `<p class="cmpno warn"><b>${icon('warn')}${esc(head)}</b></p>` : ''}<p class="cmpno">${esc(words)}</p>`;
  return `<ul class="cmp">${rows.map((r) => { const [sign, tone, word] = STATE[r.state]; return `<li><span class="cmh">${esc(r.label)} <b class="${tone}">${icon(sign)}${word}</b></span><span class="cmv"><span><small>App</small> <b>${esc(r.app)}</b></span> <span><small>Slip</small> <b class="${r.state === 'differs' ? 'bad' : ''}">${esc(r.slip || 'Not found')}</b></span></span></li>`; }).join('')}</ul>`;
}

/* ---------- the slide at the bottom of the screen ---------- */
let watching = null, frame = 0;
const typing = () => { const f = document.activeElement; return !!f && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName) && !!f.closest('#app'); };
/**
 * Phones only: the slide is fixed above the menu when everything an admin must see first (the slip, the comparison and every warning, .pseen) is
 * on the screen above it. When it does not fit (many warnings, a small phone, big writing) the slide stays after the warnings on the page,
 * so nobody slides past one they did not see. While the warnings are scrolled away, and while an admin types, the bar is not there.
 */
export function pinSlide() {
  const card = document.querySelector('.card.payone'), act = card && card.querySelector('.pact');
  if (!act || act.querySelector('.swipe.drag')) return;
  const can = window.innerWidth < 900 && !!act.querySelector('.swipe') && !card.closest('.sdetail'), was = act.classList.contains('pin');
  if (!can) { act.classList.remove('pin', 'away'); card.style.paddingBottom = ''; return; }
  if (!was) act.classList.add('pin');
  const seen = card.querySelector('.pseen').getBoundingClientRect(), bar = act.getBoundingClientRect(), warned = [...card.querySelectorAll('.pseen .msg')].filter((m) => m.offsetHeight);
  if (seen.bottom + window.scrollY > bar.top - 4) { act.classList.remove('pin', 'away'); card.style.paddingBottom = ''; return; }
  // The page can be scrolled until Reject is well above the bar. zoom: bigger writing (theme.css html.big) makes a screen pixel smaller.
  const zoom = act.offsetHeight ? bar.height / act.offsetHeight : 1;
  card.style.paddingBottom = `${Math.ceil(bar.height / (zoom || 1)) + 24}px`;
  const head = warned.length ? warned[0].getBoundingClientRect().top : 0;
  act.classList.toggle('away', typing() || head < 0);
}
const soon = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; pinSlide(); }); };
/** After a payment is drawn: place the slide now, and again when its card grows (the slip, the history), the screen turns or the page scrolls. */
export function watchPin() {
  if (!watching) {
    watching = typeof ResizeObserver === 'function' ? new ResizeObserver(soon) : { observe() {}, disconnect() {} };
    addEventListener('resize', soon); addEventListener('scroll', soon, { passive: true }); addEventListener('focusin', soon); addEventListener('focusout', soon);
  }
  watching.disconnect();
  const s = document.querySelector('.card.payone .pseen'); if (s) watching.observe(s);
  pinSlide();
}
