// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// To do, the first screen (2.10.0): the rows of work with their counts, each list with a button to the next one, payments on a
// laptop, swipe to confirm with 5 seconds to undo, live counts and the tab title, and keyboard shortcuts on a computer.
import { esc, R, first, nameCase } from './format.js';
import { S, full, $, sp } from './state.js';
import { view, back, busy, loadTodo, loadExtras, toast, empty, run, paintNavBadge, loading } from './shell.js';
import { dblList, loadThumbs, autoReadProofs, payCard, codeCard, creditCard, cellCard, fixCard, reqCard, doneReqCard, phoneCard, askSure, addThanks, checkingNow, appCard, checkingMarks, closeLightbox, claimFor, releaseClaim, claimNow, paintClaims, beating, beatStart, beatStop, confirmBlocked } from './todoitems.js';
import { guardHtml, wireGuard, reloadSociety, sameHtml, onwardHtml, listedHtml, twiceHtml, certsNote } from './alerts.js';
import { todoRows, waitingCount, nextList, FIN_LISTS, TODO_ROWS, requestGroups } from './adminnav.js';
import { db, collection, query, where, orderBy, limit, getDocs } from './backend.js';
import { findView } from './members.js';
import { copiesHtml, copiesWire } from './copies.js';
import { icon } from './ui.js';
import { moreHtml, moreWire } from './todomore.js';
import { loadMoneyCheck, moneyLineHtml } from './nightcheck.js';

/** 2.26.0: the To do lists drawn by todomore.js (Remind today, Extra time, Payer links, Flags). */
const MORE_TABS = ['remind', 'extra', 'payerlinks', 'flags'];

/* ---------- to do ---------- */
const ICON = { payments: 'i-pay', approvals: 'i-family', requests: 'i-candle', phone: 'i-chat', remind: 'i-bell', codes: 'i-chat', credits: 'i-coins', cells: 'i-chat', fixes: 'i-check', extra: 'i-cal', doubles: 'i-dups', copies: 'i-coins', payerlinks: 'i-bank', flags: 'i-search', onward: 'i-receipt' };
const LISTS = TODO_ROWS.map((r) => r[0]);
/** The rows as this admin sees them (money rows only for full admins). */
export const rowsNow = () => todoRows(S.todo, S.extra, full(), String((S.me && S.me.email) || '').toLowerCase());
/**
 * To do. With no list: the rows of work (the first screen). With a list (payments, approvals, requests, codes, credits, doubles,
 * copies, onward): that list, then a button to the next one. An old list name (notseen, before 2.11.2) opens the rows.
 */
export async function todoView(tab) {
  S.tab = LISTS.includes(tab) && (full() || !FIN_LISTS.includes(tab)) ? tab : '';
  S.copyRes = null; // the results of the last "Undo the robot's copies" press show only until the list is opened again
  if (!S.tab) { S.filter = ''; return rowsView(); } // as Home did, the first screen clears the Find filter
  const label = TODO_ROWS.find((r) => r[0] === S.tab)[1];
  view(`<section>${back()}<h1>${esc(label)}</h1>
    <div id="thanksbox" aria-live="polite"></div><div id="todolist">${loading()}</div><div id="todonext"></div></section>`);
  S.cur = 'todo';
  const extras = ['doubles', 'onward', ...MORE_TABS].includes(S.tab);
  await Promise.all([loadTodo(), extras ? loadExtras() : null, S.tab === 'requests' ? loadFinished() : null]).catch((e) => toast(e.message, 'err'));
  renderTodo();
}
/** Today's date in words, for the greeting: "Monday 7 December". */
function todayWords() {
  const d = new Date();
  return `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()]} ${d.getDate()} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][d.getMonth()]}`;
}
/** The first screen: greeting, how many things wait, "Start with the next one", and a row for each list with something in it. */
async function rowsView() {
  view(`<section><h1>Hello, ${esc(first(S.me.name))}</h1><p class="muted lead0" id="todowait">${esc(todayWords())}</p><div id="todorows">${loading()}</div></section>`);
  S.cur = 'todo';
  busy(true);
  try { await Promise.all([loadTodo(), loadExtras(), reloadSociety(), loadMoneyCheck()]); } catch (e) { toast(e.message, 'err'); } finally { busy(false); }
  paintRows();
}
/** Draw the rows again (after a refresh, or when another admin dealt with something). */
function paintRows() {
  const box = $('todorows'); if (!box) return;
  const rows = rowsNow(), n = waitingCount(rows), next = nextList(rows);
  $('todowait').textContent = `${todayWords()} · ${n ? `${n} ${n === 1 ? 'thing is' : 'things are'} waiting` : 'nothing is waiting'}`;
  const row = (r) => `<button type="button" data-go="todo" data-tab="${r.key}"><span class="tic" aria-hidden="true"><svg class="i"><use href="#${ICON[r.key]}"/></svg></span><span class="tl">${esc(r.label)}${r.sub || r.hold || r.clash ? `<small>${r.clash ? `<span class="pill">Hold clash${r.clash > 1 ? ` (${r.clash})` : ''}</span> ` : ''}${r.hold ? `<span class="pill">Name hold${r.hold > 1 ? ` (${r.hold})` : ''}</span> ` : ''}${esc(r.sub || '')}</small>` : ''}</span><span class="badge">${r.n}</span></button>`;
  const a = (S.extra && S.extra.alerts) || null;
  box.innerHTML = `${guardHtml()}
    ${next ? `<button class="btn" type="button" data-go="todo" data-tab="${next}">Start with the next one ›</button>` : `<div class="card alldone"><span class="adk">${icon('celebrate')}</span><div><b>All done for today</b><p class="muted" style="margin:4px 0 0">Nothing is waiting. Thank you, ${esc(first(S.me.name))}.</p></div></div>`}
    <div class="today">${rows.filter((r) => r.n).map(row).join('')}${moneyLineHtml()}</div>
    ${full() ? certsNote(a) : ''}`;
  wireGuard(rowsView);
}
export function renderTodo() {
  const box = $('todolist');
  if (!box) return; // the admin moved to another page while the list was loading
  paintNext();
  if (S.tab === 'doubles') { box.classList.remove('splitmode'); box.innerHTML = doublesHtml(); return; }
  if (S.tab === 'copies') { box.classList.remove('splitmode'); box.innerHTML = copiesHtml(S.todo.copies || []); copiesWire(box); return; }
  if (S.tab === 'onward') { box.innerHTML = onwardHtml((S.extra && S.extra.alerts) || {}) || empty(); return; }
  if (MORE_TABS.includes(S.tab)) { box.classList.remove('splitmode'); box.innerHTML = moreHtml(S.tab); moreWire(box, S.tab); return; } // 2.26.0 (todomore.js)
  const list = S.todo[S.tab] || [];
  if (S.tab === 'requests') { box.classList.remove('splitmode'); box.innerHTML = supportHtml(list); wireFolds(box); return; }
  // A code just made stays on the list (with its WhatsApp button) even when no request is left open: it still has to be sent.
  if (!list.length) { box.innerHTML = empty(); return; }
  if (S.tab === 'approvals') { box.innerHTML = appGroups(list); return; }
  box.classList.toggle('splitmode', S.tab === 'payments' && wide());
  const onBank = S.tab === 'payments' ? seenToConfirm() : [];
  const bankBar = onBank.length ? `<div class="card onbankbar"><p><b>${onBank.length} ${onBank.length === 1 ? 'payment is' : 'payments are'} in the bank</b>: seen on the statement in the bank statement check.</p><button class="btn" type="button" id="seen-go">Confirm the ${onBank.length} on the statement</button></div>` : '';
  if (S.tab === 'payments' && wide()) { box.innerHTML = bankBar + paySplit(list); seenWire(); loadThumbs(); autoReadProofs(); return; }
  box.innerHTML = bankBar + list.map((x, i) => (S.tab === 'payments' ? payCard(x, i) : S.tab === 'codes' ? codeCard(x, i) : S.tab === 'credits' ? creditCard(x, i) : S.tab === 'cells' ? cellCard(x, i) : S.tab === 'fixes' ? fixCard(x, i) : S.tab === 'phone' ? phoneCard(x, i) : reqCard(x, i))).join('');
  if (S.tab === 'payments') { seenWire(); loadThumbs(); autoReadProofs(); }
}
/* ---------- Support requests in folds (2.20.2) ---------- */
/**
 * Paid and rejected requests, newest first, read when Support requests opens (not on every refresh, and never counted as waiting):
 * the last FINISHED_MAX, to look back on. A failed read only leaves the two groups out.
 */
const FINISHED_MAX = 30;
async function loadFinished() {
  const q = query(collection(db, sp() + '/requests'), where('status', 'in', ['paid', 'rejected']), orderBy('receivedAt', 'desc'), limit(FINISHED_MAX));
  S.reqDone = await getDocs(q).then((r) => r.docs.map((d) => d.data()), () => S.reqDone || []);
}
/** What is open, kept while the admin stays on the site (this tab only). A private window may refuse: then nothing is remembered. */
const FOLDS_KEY = 'bp-support-folds';
function foldsNow() { try { return JSON.parse(sessionStorage.getItem(FOLDS_KEY) || '{}') || {}; } catch { return {}; } }
function foldSave(k, open) { try { const f = foldsNow(); f[k] = open; sessionStorage.setItem(FOLDS_KEY, JSON.stringify(f)); } catch { /* not remembered */ } }
const isOpen = (k, dflt) => { const v = foldsNow()[k]; return typeof v === 'boolean' ? v : dflt; };
/** The status label on a closed row: the app's words, coloured like the rest of the site (a name hold is the red label). */
const PILL = { hold: '<span class="pill">Name hold</span>', pending: '<span class="chip warn">Pending</span>', disputed: '<span class="chip bad">Disputed</span>', approved: '<span class="chip info">Approved</span>', paid: '<span class="chip ok">Paid</span>', rejected: '<span class="chip bad">Rejected</span>' };
/**
 * Support requests (2.20.2, the owner: "the list gets long"): a fold for each group (Name hold, Pending, Disputed, Approved, then
 * Paid and Rejected, adminnav.js requestGroups) with its count, and in it one short row per request: the number, the person who
 * passed away, the member's BP number and the status. A row opens to the full card, which works as before. The groups with work
 * open at first, Paid and Rejected closed, and the rows closed; what the admin opens or closes is remembered (foldsNow).
 */
function supportHtml(list) {
  const open = new Set(list.map((x) => x.no));
  const done = (S.reqDone || []).filter((x) => x && !open.has(x.no));
  const groups = requestGroups(list.concat(done));
  if (!groups.length) return empty();
  const row = ({ x, i }, g) => {
    const k = 'r:' + x.no, card = i < list.length ? reqCard(x, i) : doneReqCard(x);
    return `<details class="acc req" data-fold="${esc(k)}"${isOpen(k, false) ? ' open' : ''}><summary><span class="srq"><span class="srqh"><b>${esc(x.no)}</b> · ${esc(nameCase(x.person))}</span>
      <small class="srqs">${x.holdClash && ['pending', 'disputed'].includes(x.status) ? '<span class="pill">Hold clash</span> ' : ''}${PILL[g.key] || `<span class="chip">${esc(g.label)}</span>`} <span>${esc(x.bp)}</span></small></span></summary>${card}</details>`;
  };
  return (list.length ? '' : empty()) + groups.map((g) => {
    const k = 'g:' + g.key;
    return `<details class="acc grp" data-fold="${esc(k)}"${isOpen(k, g.open) ? ' open' : ''}><summary><span>${esc(g.label)} <span class="accn">· ${g.items.length}</span></span></summary>
      ${g.key === 'paid' || g.key === 'rejected' ? `<p class="muted accnote">Finished${done.length >= FINISHED_MAX ? `: the last ${FINISHED_MAX} paid or rejected` : ''}. Nothing to do here.</p>` : ''}${g.items.map((it) => row(it, g)).join('')}</details>`;
  }).join('');
}
/** Remember each fold the admin opens or closes. */
function wireFolds(box) { box.querySelectorAll('details[data-fold]').forEach((d) => { d.addEventListener('toggle', () => foldSave(d.dataset.fold, d.open)); }); }
/** At the end of each list: a button to the next list with something waiting (this replaces the row of tabs). */
function paintNext() {
  const box = $('todonext'); if (!box) return;
  const rows = rowsNow(), next = nextList(rows, S.tab), r = rows.find((x) => x.key === next);
  box.innerHTML = r ? `<button class="btn alt" type="button" data-go="todo" data-tab="${r.key}">Next: ${esc(r.label)} (${r.n}) ›</button>`
    : `<p class="muted">Nothing else is waiting.</p><button class="btn alt" type="button" data-go="todo">Back to To do</button>`;
}
/**
 * Possible doubles (2.10.0): one list in three parts. Money recorded twice (full admins), people on two family lists (every
 * admin; was "Listed twice" in More) and main members who may be the same person (full admins; was a warning on Home).
 */
function doublesHtml() {
  const a = (S.extra && S.extra.alerts) || {}, d = (S.extra && S.extra.dups) || { pairs: [], total: 0 }, twice = d.twice || [];
  const money = S.todo.doubles || [], same = full() ? a.same || [] : [];
  const head = (t, n) => `<h2 class="sec">${esc(t)} <small>${n}</small></h2>`;
  const parts = [];
  if (full() && (money.length || (S.dblDone || []).length)) parts.push(head('Money recorded twice', money.length) + dblList(money));
  if (twice.length) parts.push(head('Listed twice on one family list', twice.length) + twiceHtml(twice));
  if (d.pairs.length) parts.push(head('People on two family lists', d.total || d.pairs.length) + listedHtml(d));
  if (same.length) parts.push(head('Possible same person', same.length) + sameHtml(same));
  return parts.join('') || empty('No possible doubles right now.');
}
/** Waiting payments the bank statement shows arrived, that this admin may confirm (not cash they recorded themselves). Payments
 * Claude (the robot) matched are left out: a person opens each of those. */
function seenToConfirm() {
  const me = String(S.me.email || '').toLowerCase();
  return (S.todo.payments || []).filter((x) => x.seenOnStatement && !x.seenOnStatement.robot && String(x.recordedBy || '').toLowerCase() !== me);
}
function seenWire() { const b = $('seen-go'); if (b) b.onclick = confirmSeen; }
/** "Confirm the N on the statement": the statement decides. One by one on the server, with the usual 5-second undo first. */
async function confirmSeen() {
  const items = seenToConfirm(); if (!items.length) return;
  if (!(await askSure(`Confirm ${items.length} ${items.length === 1 ? 'payment' : 'payments'} that the bank statement shows: ${items.map((x) => x.no).join(', ')}?`, `Confirm ${items.length}`))) return;
  const before = S.todo.payments.slice();
  S.todo.payments = before.filter((x) => !items.includes(x)); renderTodo(); updateTitle();
  queueUndo(`Confirming ${items.length}…`,
    async () => {
      let ok = 0; const bad = [];
      for (const x of items) {
        try { const r = await run('adminDecidePayment', { no: x.no, decision: 'confirmed' }, false); ok += 1; if (r && r.thanks) addThanks(r.thanks); } catch (e) { bad.push(`${x.no}: ${e.message}`); }
      }
      toast(`${ok} confirmed${bad.length ? `, ${bad.length} not done` : ''}.`);
      if (bad.length) { failNote(bad.join(' · ')); await loadTodo(); if ($('todolist')) renderTodo(); updateTitle(); }
    },
    () => { S.todo.payments = before; renderTodo(); updateTitle(); });
}
/* ---------- payments on a laptop: the list on the left, the chosen payment on the right, keys C and R ---------- */
const WIDE = typeof matchMedia === 'function' ? matchMedia('(min-width: 900px)') : null;
const wide = () => !!(WIDE && WIDE.matches);
if (WIDE && WIDE.addEventListener) WIDE.addEventListener('change', () => { if (S.cur === 'todo' && $('todolist')) renderTodo(); });
S.sel = 0;
function paySplit(list) {
  S.sel = Math.max(0, Math.min(S.sel, list.length - 1));
  const x = list[S.sel];
  claimPay(x);
  const row = (p, i) => `<button type="button" class="srow${i === S.sel ? ' on' : ''}" data-sel="${i}" aria-current="${i === S.sel}"><b>${esc(p.no)} · ${R(p.amount)}</b><span class="muted">${esc(p.bp)} · ${esc(p.member)}</span>${p.seenOnStatement ? '<span class="chip ok">In the bank</span>' : ''}${checkingNow(p) ? `<span class="chip warn" data-chk="${esc(p.no)}">${esc(claimNow(p).chip)}</span>` : ''}</button>`;
  return `<div class="split"><div class="slist" aria-label="Payments to check">${list.map(row).join('')}</div>
    <div class="sdetail">${payCard(x, S.sel)}<p class="muted keys">Keys: <kbd>C</kbd> confirm · <kbd>R</kbd> reject · <kbd>Z</kbd> undo · <kbd aria-label="Up arrow">${icon('up')}</kbd> <kbd aria-label="Down arrow">${icon('down')}</kbd> another payment</p></div></div>`;
}
/**
 * One admin, one decision (2.6.0): showing a payment on the right claims it (the server refuses everyone else's Confirm or Reject
 * meanwhile, and since 2.25.0 the heartbeat keeps it while it is on screen); moving to another payment gives the last one back.
 * 2.27.2: a payment this admin cannot confirm (confirmBlocked, for example the owner on one Claude recorded for them) is not claimed
 * by showing it, so the other admins can confirm it. Rejecting it still claims it first (decidePay).
 */
function claimPay(x) {
  if (!x || claimPay.last === x.no) return;
  releaseClaim(claimPay.last); claimPay.last = x.no;
  if (!confirmBlocked(x)) claimFor(x);
}
const mineNow = (x) => ((S.mine || {})[x.no] || 0) > Date.now();
/**
 * On a phone there is no "shown on the right": touching a payment's card to decide it (the proof, Read the proof, Reject or the
 * slide) claims it, so an admin who confirms without opening the proof still holds it first. 2.27.2: touching a payment this admin
 * cannot confirm does not claim it; rejecting it does (reject: true).
 */
export function phoneClaim(x, reject = false) {
  if (!x || S.cur !== 'todo' || S.tab !== 'payments' || wide()) return;
  // 2.25.0: one payment at a time. Touching another one gives the last one back (as moving on a laptop does).
  if (beating() && beating() !== x.no) releaseClaim(beating());
  if (!reject && confirmBlocked(x)) return;
  if (mineNow(x)) beatStart(x.no); // still this admin's (for example after Undo): the heartbeat goes on
  else if (!checkingNow(x)) claimFor(x);
}
/**
 * The card was closed (2.25.0): the admin left Payments to check, or the payment is no longer on the list. Its claim is given back
 * at once and the heartbeat stops. Called after every page change (shell.js view) and after each refresh of the list.
 */
export function claimCheck() {
  const no = beating(); if (!no) return;
  const open = S.cur === 'todo' && S.tab === 'payments' && (S.todo.payments || []).some((p) => p.no === no) && (!wide() || claimPay.last === no);
  if (open) return;
  releaseClaim(no);
  if (claimPay.last === no) claimPay.last = '';
}
document.addEventListener('pointerdown', (ev) => {
  const c = ev.target.closest && ev.target.closest('.card.pay[data-i]');
  if (c && !wide()) phoneClaim((S.todo.payments || [])[Number(c.dataset.i)]);
}, true);
export function selPay(i) {
  const n = S.todo.payments.length; if (!n) return;
  S.sel = Math.max(0, Math.min(i, n - 1)); renderTodo();
  const r = document.querySelector('.srow.on'); if (r) r.scrollIntoView({ block: 'nearest' });
}
document.addEventListener('keydown', (ev) => {
  if (S.cur !== 'todo' || S.tab !== 'payments' || !wide() || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  if (ev.target.closest && ev.target.closest('input, textarea, select, [contenteditable], #ask, #lb')) return;
  if (document.querySelector('#ask, #lb')) return;
  const k = ev.key.toLowerCase();
  if (k === 'arrowdown' || k === 'j') { ev.preventDefault(); selPay(S.sel + 1); }
  else if (k === 'arrowup' || k === 'k') { ev.preventDefault(); selPay(S.sel - 1); }
});
/** Waiting family changes, grouped by member; a group of two or more gets one "Approve all N" swipe. */
function appGroups(list) {
  const order = [], by = {};
  list.forEach((x, i) => { if (!by[x.bp]) { by[x.bp] = []; order.push(x.bp); } by[x.bp].push(i); });
  return order.map((bp) => {
    const idx = by[bp], first = list[idx[0]];
    const head = idx.length > 1 ? `<div class="card appall"><h2 style="margin-top:0">${esc(bp)} · ${esc(first.member)}</h2><p class="muted">${idx.length} changes are waiting for this member.</p>${swipe('appall', 0, bp, 'Approve all ' + idx.length)}</div>` : '';
    return head + idx.map((i) => appCard(list[i], i)).join('');
  }).join('');
}
/* ---------- swipe to confirm, and 5 seconds to undo ---------- */
export function swipe(kind, i, val, label) {
  return `<div class="swipe" role="button" tabindex="0" aria-label="${esc(label)}. Or press Enter." data-sw="${kind}" data-i="${i}" data-v="${esc(val)}"><span class="swt">${esc(label)}</span><span class="swk" aria-hidden="true">${icon('chev')}</span></div>`;
}
function swipeDone(el) {
  if (el.dataset.sw === 'pay') return decidePay(Number(el.dataset.i), el.dataset.v);
  if (el.dataset.sw === 'appall') return decideAppGroup(el.dataset.v);
  return decideApp(Number(el.dataset.i), el.dataset.v === '1');
}
let drag = null;
document.addEventListener('pointerdown', (ev) => {
  const k = ev.target.closest('.swk'); if (!k) return;
  const el = k.parentElement; drag = { el, k, x0: ev.clientX, max: el.clientWidth - k.offsetWidth - 8 };
  k.setPointerCapture(ev.pointerId); el.classList.add('drag'); ev.preventDefault();
});
document.addEventListener('pointermove', (ev) => {
  if (!drag) return;
  const dx = Math.max(0, Math.min(drag.max, ev.clientX - drag.x0));
  drag.dx = dx; drag.k.style.transform = `translateX(${dx}px)`; drag.el.style.setProperty('--p', dx / drag.max);
});
const endDrag = () => {
  if (!drag) return;
  const { el, k, dx = 0, max } = drag; drag = null; el.classList.remove('drag');
  if (dx >= max * 0.85) { k.style.transform = `translateX(${max}px)`; if (navigator.vibrate) navigator.vibrate(30); swipeDone(el); }
  else { k.style.transform = ''; el.style.setProperty('--p', 0); }
};
document.addEventListener('pointerup', endDrag); document.addEventListener('pointercancel', endDrag);
document.addEventListener('keydown', (ev) => { if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.classList && ev.target.classList.contains('swipe')) { ev.preventDefault(); swipeDone(ev.target); } });

let U = null;
function queueUndo(msg, commit, undo) {
  flushUndo();
  U = { commit, undo, t: setTimeout(flushUndo, 5000) };
  let b = $('undo'); if (!b) { b = document.createElement('div'); b.id = 'undo'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
  b.innerHTML = `<span>${esc(msg)}</span><button type="button" data-undo="1">Undo</button>`;
}
/**
 * A failed action stays on screen until closed, so nobody thinks it worked when the item comes back. The two-admin rule ("a
 * different admin must confirm") is not a failure: it is how the app works, so it shows as a calm blue notice in the same place.
 * Only real problems are red and say "Not saved.". m may hold several messages joined with " · " (confirming several at once).
 */
const TWO_ADMIN = /different admin must confirm/i;
// The payment card itself says "You changed the amount, so a different admin must confirm this payment." (todoitems.js): when
// To do is on screen (it loads again and shows the card), the same words are not shown again at the top.
const ON_CARD = /You changed the amount, so a different admin must confirm/i;
function failNote(m) {
  const parts = String(m || '').split(' · ').filter((p) => p && !($('todolist') && ON_CARD.test(p)));
  let b = $('failnote');
  if (!parts.length) { if (b) b.remove(); return; }
  const calm = parts.every((p) => TWO_ADMIN.test(p));
  if (!b) { b = document.createElement('div'); b.id = 'failnote'; document.body.appendChild(b); }
  b.className = calm ? 'calm' : '';
  b.setAttribute('role', calm ? 'status' : 'alert');
  b.innerHTML = `${icon(calm ? 'info' : 'alert')}<p>${calm ? '' : '<b>Not saved.</b> '}${esc(parts.join(' · '))}</p><button type="button" class="xbtn" id="failnote-x" aria-label="Close">${icon('x')}</button>`;
  $('failnote-x').onclick = () => b.remove();
}
export function flushUndo() {
  if (!U) return; const u = U; U = null; clearTimeout(u.t);
  const b = $('undo'); if (b) b.remove();
  S.inflight = Promise.resolve(u.commit()).catch((e) => { failNote(e.message); if ($('todolist')) todoView(S.tab); });
}
export function doUndo() {
  if (!U) return; const u = U; U = null; clearTimeout(u.t);
  const b = $('undo'); if (b) b.remove();
  u.undo(); toast('Undone. Nothing was saved.');
}
export function decidePay(i, d, onUndo) {
  const x = S.todo.payments[i]; if (!x) return;
  // Another admin holds it: the server would refuse, so say so now and keep the card.
  if (checkingNow(x)) { toast(`${x.checking.by} is checking ${x.no}. Pick a different one.`); if ($('todolist')) renderTodo(); return; }
  phoneClaim(x, d === 'rejected');
  // 2.27.2: on a laptop a payment this admin cannot confirm was not claimed when shown; rejecting it claims it first.
  if (wide() && d === 'rejected' && confirmBlocked(x) && !mineNow(x)) claimFor(x);
  if (beating() === x.no) beatStop(); // decided: nothing more to say "still checking" about
  S.todo.payments.splice(i, 1); if ($('todolist')) renderTodo(); updateTitle();
  queueUndo(`${x.no} ${d === 'confirmed' ? 'confirmed' : 'rejected'}`,
    () => run('adminDecidePayment', { no: x.no, decision: d }, false).then((r) => { if (r.thanks) addThanks(r.thanks); }),
    () => { S.todo.payments.splice(i, 0, x); if ($('todolist')) renderTodo(); updateTitle(); if (onUndo) onUndo(); });
}
export function decideApp(i, ok) {
  const x = S.todo.approvals[i]; if (!x) return;
  S.todo.approvals.splice(i, 1); renderTodo(); updateTitle();
  queueUndo(ok ? 'Approving…' : 'Rejecting…',
    // A merge (2.19.0) also ends a pair in Possible doubles: read that list again next time.
    () => run('adminDecideApproval', { id: x.id, approve: ok }, false).then((r) => { if (x.kind === 'merge' && S.extra) S.extra.at = 0; return r; }),
    () => { S.todo.approvals.splice(i, 0, x); renderTodo(); updateTitle(); });
}

/** Approve every waiting change for one member at once (up to 30), with the same 5-second undo for the whole batch. */
function decideAppGroup(bp) {
  const before = S.todo.approvals.slice(), items = before.filter((x) => x.bp === bp).slice(0, 30); if (!items.length) return;
  S.todo.approvals = before.filter((x) => !items.includes(x)); renderTodo(); updateTitle();
  queueUndo(`Approving ${items.length}…`,
    async () => {
      const r = await run('adminDecideApproval', { ids: items.map((x) => x.id), approve: true }, false);
      const res = r.results || [], other = res.filter((x) => !x.ok && /different admin/.test(x.reason || '')).length, bad = res.filter((x) => !x.ok && !/different admin/.test(x.reason || ''));
      toast(`${r.done == null ? items.length : r.done} approved${other ? `, ${other} needs a different admin` : ''}${bad.length ? `, ${bad.length} not done` : ''}`);
      if (bad.length) failNote(bad[0].reason);
      if (r.skipped) { await loadTodo(); if ($('todolist')) renderTodo(); updateTitle(); }
    },
    () => { S.todo.approvals = before; renderTodo(); updateTitle(); });
}

/* ---------- live counts, tab title, dark-mode-safe charts ---------- */
export const openCodes = () => S.todo.codes.filter((c) => !c.sent);
/** Everything waiting: the same sum as the rows on To do (the bottom-bar number and the tab title). */
export const todoCount = () => (S.me ? waitingCount(rowsNow()) : 0);
export function updateTitle() { const n = todoCount(); document.title = (n ? `(${n}) ` : '') + (S.name || 'Admin') + ' · Admin'; paintNavBadge(); }
/**
 * Every 30 seconds while To do is open. Every other time (once a minute, as before) the whole of To do is read again. In between
 * (2.25.0), only when another admin holds a payment on the list, just the payments to check are read again (one small read), so
 * "checking now (active 20 s ago)", "has not been active for 2 min" and the chip going away when it is free stay right.
 */
let tick = 0;
setInterval(async () => {
  if (!S.me || document.hidden || U || drag || S.cur !== 'todo') return;
  tick += 1;
  try {
    const before = todoCount(), marks = checkingMarks();
    if (tick % 2) {
      if (S.tab !== 'payments' || !(S.todo.payments || []).some(checkingNow)) return;
      await loadClaims();
    } else await loadTodo();
    if (!S.tab) paintRows();
    else if (!($('todolist') && $('todolist').contains(document.activeElement))) {
      // Redraw when new items arrive, or when another admin starts or stops checking a payment.
      if (todoCount() !== before) { renderTodo(); toast('New items to check'); } else if (checkingMarks() !== marks) renderTodo(); else paintClaims();
    } else paintClaims();
    claimCheck();
  } catch (e) { /* try again next time */ }
}, 30000);
/** Who is checking which payment, read again on its own: the claim marks of the payments to check (2.25.0). */
async function loadClaims() {
  const snap = await getDocs(query(collection(db, sp() + '/payments'), where('status', '==', 'to-check')));
  const marks = Object.fromEntries(snap.docs.map((d) => { const p = d.data(); return [p.no, p.checking || null]; }));
  for (const x of S.todo.payments || []) if (x.no in marks) x.checking = marks[x.no];
}
export const mLabel = (k) => new Date(k + '-01T00:00:00').toLocaleDateString('en-ZA', { month: 'short' });
export function ring(pct) {
  const r = 26, c = 2 * Math.PI * r;
  return `<svg class="ring" viewBox="0 0 64 64" role="img" aria-label="${pct}%"><circle cx="32" cy="32" r="${r}" class="rbg"/><circle cx="32" cy="32" r="${r}" class="rfg" stroke-dasharray="${(c * pct / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 32 32)"/><text x="32" y="37" text-anchor="middle">${pct}%</text></svg>`;
}
export function barsSvg(items, fmt = (v) => String(v)) {
  if (!items.length) return '';
  const W = 320, H = 150, pad = 22, max = Math.max(...items.map((x) => x.v), 1), bw = Math.min(34, (W - 2 * pad) / items.length - 6);
  const step = (W - 2 * pad) / items.length;
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bar chart">${items.map((x, i) => {
    const h = Math.round((H - 44) * x.v / max), cx = pad + step * i + step / 2;
    return `<rect x="${cx - bw / 2}" y="${H - 24 - h}" width="${bw}" height="${Math.max(h, 1)}" rx="4" class="bar1"/><text x="${cx}" y="${H - 8}" text-anchor="middle" class="ax">${esc(x.l)}</text><text x="${cx}" y="${H - 28 - h}" text-anchor="middle" class="val">${esc(fmt(x.v))}</text>`;
  }).join('')}</svg>`;
}
/* ---------- keyboard shortcuts (computer) ---------- */
document.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const t = ev.target, typing = t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
  if (ev.key === 'Escape') { closeLightbox(); const h = $('kbhelp'); if (h) h.remove(); return; }
  if (typing || !S.me) return;
  if (ev.key === '/') { // Find a member: opens Find (through the bottom bar, so Back works) and puts the cursor in the search box
    ev.preventDefault(); if (!$('fq')) { const nb = document.querySelector('#botnav [data-go="find"]'); if (nb) nb.click(); else findView(''); }
    if ($('fq')) $('fq').focus(); return;
  }
  if (ev.key === '?') { const h = $('kbhelp'); if (h) return h.remove(); const d = document.createElement('div'); d.id = 'kbhelp'; d.className = 'card';
    d.innerHTML = `<h2 style="margin-top:0">Keyboard shortcuts</h2><p><kbd>/</kbd> Find a member</p><p><kbd>C</kbd> Confirm or approve (on a laptop: the payment shown)</p><p><kbd>R</kbd> Reject</p><p><kbd aria-label="Up arrow">${icon('up')}</kbd> <kbd aria-label="Down arrow">${icon('down')}</kbd> Another payment (laptop)</p><p><kbd>Z</kbd> Undo</p><p><kbd>Esc</kbd> Close this or a picture</p><p><kbd>?</kbd> Show or hide this</p>`; document.body.appendChild(d); return; }
  const k = ev.key.toLowerCase();
  if (k === 'z') return doUndo();
  if (!$('todolist') || (S.tab !== 'payments' && S.tab !== 'approvals')) return;
  const at = S.tab === 'payments' && wide() ? S.sel : 0; // on a laptop, the payment shown on the right; on a phone, the first one
  if (k === 'c') { if (S.tab === 'payments') { if (full()) decidePay(at, 'confirmed'); } else decideApp(0, true); }
  if (k === 'r') { if (S.tab === 'payments') { if (full()) decidePay(at, 'rejected'); } else decideApp(0, false); }
});
