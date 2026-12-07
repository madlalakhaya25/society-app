// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// To do: the tabs, payments on a laptop, swipe to confirm with 5 seconds to undo, live counts and
// the tab title, Home charts, and keyboard shortcuts on a computer.
import { esc, R } from './format.js';
import { S, full, $ } from './state.js';
import { view, back, loadTodo, toast, empty, run, paintNavBadge } from './shell.js';
import { dblList, loadThumbs, autoReadProofs, payCard, codeCard, creditCard, reqCard, askSure, addThanks, checkingNow, appCard, checkingMarks, closeLightbox, claimFor, releaseClaim } from './todoitems.js';
import { findView } from './members.js';

/* ---------- to do ---------- */
export async function todoView(tab) {
  S.tab = !full() && tab === 'payments' ? 'approvals' : tab || S.tab;
  view(`<section>${back()}<h1>To do</h1><div class="tabs">
    <button type="button" class="fin" data-tab="payments">Payments</button><button type="button" data-tab="approvals">Family</button><button type="button" data-tab="requests">Support</button><button type="button" class="fin" data-tab="codes">Codes</button></div>
    <button class="btn alt fin hide" type="button" id="bankbtn" data-go="bank">Match bank statement</button>
    <div id="thanksbox" aria-live="polite"></div><div id="todolist"><div class="skel"><i></i><i></i><i class="s"></i></div></div></section>`);
  S.cur = 'todo';
  await loadTodo().catch((e) => toast(e.message));
  renderTodo();
}
export function renderTodo() {
  // The Credit tab is only there while credit changes wait for a second admin.
  const tabs = document.querySelector('.tabs');
  if (tabs && full() && (S.todo.credits || []).length && !tabs.querySelector('[data-tab="credits"]')) tabs.insertAdjacentHTML('beforeend', '<button type="button" class="fin" data-tab="credits">Credit</button>');
  // The Doubles tab: payments that may be the same money recorded twice, and those already dealt with.
  if (tabs && full() && ((S.todo.doubles || []).length || (S.dblDone || []).length || S.tab === 'doubles') && !tabs.querySelector('[data-tab="doubles"]')) tabs.insertAdjacentHTML('beforeend', '<button type="button" class="fin" data-tab="doubles">Doubles</button>');
  document.querySelectorAll('.tabs button').forEach((b) => {
    const k = b.getAttribute('data-tab'), n = k === 'codes' ? openCodes().length : (S.todo[k] || []).length;
    b.classList.toggle('on', k === S.tab);
    b.innerHTML = b.textContent.replace(/\d+$/, '').trim() + ` <span class="tc ${n ? '' : 'zero'}">${n}</span>`;
  });
  const list = S.todo[S.tab] || [], box = $('todolist');
  if (!box) return; // the admin moved to another page while the list was loading
  const bk = $('bankbtn'); if (bk) bk.classList.toggle('hide', S.tab !== 'payments' || !list.length);
  if (!list.length && S.tab !== 'doubles') { box.innerHTML = empty(); return; }
  if (S.tab === 'approvals') { box.innerHTML = appGroups(list); return; }
  if (S.tab === 'doubles') { box.classList.remove('splitmode'); box.innerHTML = dblList(list); return; }
  box.classList.toggle('splitmode', S.tab === 'payments' && wide());
  const onBank = S.tab === 'payments' ? seenToConfirm() : [];
  const bankBar = onBank.length ? `<div class="card onbankbar"><p><b>${onBank.length} ${onBank.length === 1 ? 'payment is' : 'payments are'} in the bank</b>: seen on the statement in the money check.</p><button class="btn" type="button" id="seen-go">Confirm the ${onBank.length} on the statement</button></div>` : '';
  if (S.tab === 'payments' && wide()) { box.innerHTML = bankBar + paySplit(list); seenWire(); loadThumbs(); autoReadProofs(); return; }
  box.innerHTML = bankBar + list.map((x, i) => (S.tab === 'payments' ? payCard(x, i) : S.tab === 'codes' ? codeCard(x, i) : S.tab === 'credits' ? creditCard(x, i) : reqCard(x, i))).join('');
  if (S.tab === 'payments') { seenWire(); loadThumbs(); autoReadProofs(); }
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
  const row = (p, i) => `<button type="button" class="srow${i === S.sel ? ' on' : ''}" data-sel="${i}" aria-current="${i === S.sel}"><b>${esc(p.no)} · ${R(p.amount)}</b><span class="muted">${esc(p.bp)} · ${esc(p.member)}</span>${p.seenOnStatement ? '<span class="chip ok">In the bank</span>' : ''}${checkingNow(p) ? `<span class="chip warn">${esc(p.checking.by)} is checking</span>` : ''}</button>`;
  return `<div class="split"><div class="slist" aria-label="Payments to check">${list.map(row).join('')}</div>
    <div class="sdetail">${payCard(x, S.sel)}<p class="muted keys">Keys: <kbd>C</kbd> confirm · <kbd>R</kbd> reject · <kbd>Z</kbd> undo · <kbd>↑</kbd> <kbd>↓</kbd> another payment</p></div></div>`;
}
/**
 * One admin, one decision (2.6.0): showing a payment on the right claims it for 10 minutes (the server refuses everyone else's
 * Confirm or Reject meanwhile); moving to another payment gives the last one back.
 */
function claimPay(x) {
  if (!x || claimPay.last === x.no) return;
  releaseClaim(claimPay.last); claimPay.last = x.no;
  claimFor(x);
}
const mineNow = (x) => ((S.mine || {})[x.no] || 0) > Date.now();
/**
 * On a phone there is no "shown on the right": touching a payment's card to decide it (the proof, Read the proof, Reject or the
 * slide) claims it, so an admin who confirms without opening the proof still holds it first.
 */
export function phoneClaim(x) { if (x && S.cur === 'todo' && S.tab === 'payments' && !wide() && !mineNow(x) && !checkingNow(x)) claimFor(x); }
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
  return `<div class="swipe" role="button" tabindex="0" aria-label="${esc(label)}. Or press Enter." data-sw="${kind}" data-i="${i}" data-v="${esc(val)}"><span class="swt">${esc(label)}</span><span class="swk" aria-hidden="true">›</span></div>`;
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
/** A failed action stays on screen until closed, so nobody thinks it worked when the item comes back. */
function failNote(m) {
  let b = $('failnote');
  if (!b) { b = document.createElement('div'); b.id = 'failnote'; b.setAttribute('role', 'alert'); document.body.appendChild(b); }
  b.innerHTML = `<b>Not saved.</b> ${esc(m)} <button type="button" id="failnote-x">Close</button>`;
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
  phoneClaim(x);
  S.todo.payments.splice(i, 1); if ($('todolist')) renderTodo(); updateTitle();
  queueUndo(`${x.no} ${d === 'confirmed' ? 'confirmed' : 'rejected'}`,
    () => run('adminDecidePayment', { no: x.no, decision: d }, false).then((r) => { if (r.thanks) addThanks(r.thanks); }),
    () => { S.todo.payments.splice(i, 0, x); if ($('todolist')) renderTodo(); updateTitle(); if (onUndo) onUndo(); });
}
export function decideApp(i, ok) {
  const x = S.todo.approvals[i]; if (!x) return;
  S.todo.approvals.splice(i, 1); renderTodo(); updateTitle();
  queueUndo(ok ? 'Approving…' : 'Rejecting…',
    () => run('adminDecideApproval', { id: x.id, approve: ok }, false),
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
export const todoCount = () => S.todo.payments.length + S.todo.approvals.length + S.todo.requests.length + openCodes().length + (S.todo.credits || []).length;
export function updateTitle() { const n = S.me ? todoCount() : 0; document.title = (n ? `(${n}) ` : '') + (S.name || 'Admin') + ' · Admin'; paintNavBadge(); }
function paintBadges() {
  document.querySelectorAll('.today [data-tab]').forEach((b) => {
    const n = b.dataset.tab === 'codes' ? openCodes().length : (S.todo[b.dataset.tab] || []).length, g = b.querySelector('.badge'); if (!g) return;
    g.textContent = n; g.classList.toggle('zero', !n); b.classList.toggle('is-zero', !n);
  });
}
setInterval(async () => {
  if (!S.me || document.hidden || U || drag || !['home', 'todo'].includes(S.cur)) return;
  try {
    const before = todoCount(), marks = checkingMarks();
    await loadTodo();
    if (S.cur === 'home') paintBadges();
    else if (S.cur === 'todo' && !($('todolist') && $('todolist').contains(document.activeElement))) {
      // Redraw when new items arrive, or when another admin starts or stops checking a payment.
      if (todoCount() !== before) { renderTodo(); toast('New items to check'); } else if (checkingMarks() !== marks) renderTodo();
    }
  } catch (e) { /* try again next minute */ }
}, 60000);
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
/** The registration-fee ring in the Numbers strip on the home page. */
export function homeCharts(s) {
  const pct = s.all ? Math.round(100 * s.fee / s.all) : 0;
  return `<div class="stat chartcard wide" id="charts"><div class="ring-row" style="margin:0">${ring(pct)}<div><div class="n">${s.fee}</div><div class="l">Registration fee paid (of ${s.all})</div></div></div></div>`;
}

/* ---------- keyboard shortcuts (computer) ---------- */
document.addEventListener('keydown', (ev) => {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const t = ev.target, typing = t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName);
  if (ev.key === 'Escape') { closeLightbox(); const h = $('kbhelp'); if (h) h.remove(); return; }
  if (typing || !S.me) return;
  if (ev.key === '/') { ev.preventDefault(); if ($('hq')) $('hq').focus(); else if ($('fq')) $('fq').focus(); else findView(''); return; }
  if (ev.key === '?') { const h = $('kbhelp'); if (h) return h.remove(); const d = document.createElement('div'); d.id = 'kbhelp'; d.className = 'card';
    d.innerHTML = '<h2 style="margin-top:0">Keyboard shortcuts</h2><p><kbd>/</kbd> Find a member</p><p><kbd>C</kbd> Confirm or approve (on a laptop: the payment shown)</p><p><kbd>R</kbd> Reject</p><p><kbd>↑</kbd> <kbd>↓</kbd> Another payment (laptop)</p><p><kbd>Z</kbd> Undo</p><p><kbd>Esc</kbd> Close this or a picture</p><p><kbd>?</kbd> Show or hide this</p>'; document.body.appendChild(d); return; }
  const k = ev.key.toLowerCase();
  if (k === 'z') return doUndo();
  if (!$('todolist') || (S.tab !== 'payments' && S.tab !== 'approvals')) return;
  const at = S.tab === 'payments' && wide() ? S.sel : 0; // on a laptop, the payment shown on the right; on a phone, the first one
  if (k === 'c') { if (S.tab === 'payments') { if (full()) decidePay(at, 'confirmed'); } else decideApp(0, true); }
  if (k === 'r') { if (S.tab === 'payments') { if (full()) decidePay(at, 'rejected'); } else decideApp(0, false); }
});
