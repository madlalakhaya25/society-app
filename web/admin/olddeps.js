// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.8, the old deposits list: close and retire (the owner, 26 Dec 2026). The deposits admins typed in by hand before every statement
// line was kept ("Add a deposit", now gone) are the same money as lines of the saved statement, which Say who paid already shows. On
// This statement, under Say who paid, each open one is one row with one thing to do (the server finds the lines: lib/olddeposits.js):
//   a certain line        Link to this line
//   a few possible lines  tick one and Link to the ticked line (or, where it is safe, None of these: set it aside)
//   no line               Set aside, with a reason (the old call, adminDepositAssign, unchanged)
// Linking closes the deposit; the line stays in Say who paid, where it is recorded for the member and a different admin confirms it. No
// money moves. The group is not there when nothing is open. In Checks on all records, a row counts the open ones and opens them here,
// and the closed ones stay readable (what happened to each, by whom and when). Admins only: no member text.
import { esc, fmtDate, R } from './format.js';
import { oldDepsHtml, closedWords, rr, nw } from './olddepsrows.js';
import { $ } from './state.js';
import { toast, run } from './shell.js';
import { askSure, askText } from './todoitems.js';

/** Set a deposit aside: the old call and its rule (one full admin, a reason kept in the log). */
async function aside(id, again) {
  const reason = await askText('Set this deposit aside', { label: 'Why? (kept in the activity log)', reasons: 'aside', ok: 'Set aside' });
  if (!reason) return;
  run('adminDepositAssign', { id, ignore: true, reason }, 'Saving…').then(() => { toast('Set aside.'); again(); }, (e) => toast(e.message, 'err'));
}
async function link(d, key, again) {
  const l = d.lines.find((x) => x.key === key); if (!l) return;
  if (!(await askSure(`Link the deposit typed for ${fmtDate(d.date)} (${rr(d.amount)}) to the bank line of ${fmtDate(l.d)}? The deposit is closed. The line stays in Say who paid, where you record it for the member. No money moves.`, 'Link to this line'))) return;
  run('adminOldDepositLink', { id: d.id, key }, 'Saving…').then(() => { toast('Linked. Record the line in Say who paid.'); again(); }, (e) => toast(e.message, 'err'));
}

/**
 * Draw the group on This statement, under Say who paid (or before the first group when there is none), and wire its buttons. box: the
 * page's #bg-out; open: opened and in view (an old link to the deposits list); again: draws the page again after a change.
 */
export async function oldDepsInto(box, open, again) {
  let r;
  try { r = await run('adminOldDeposits', {}, false); } catch (e) { return; }
  if (!box || !box.isConnected || !r) return;
  const html = oldDepsHtml(r);
  if (!html) return;
  const slot = document.createElement('div'); slot.innerHTML = html;
  const el = slot.firstElementChild, who = box.querySelector('[data-bxsec="who"]'), first = box.querySelector('[data-bxsec], #bg-exp, #bg-sum');
  if (who) who.after(el); else if (first) first.before(el); else box.append(el);
  const byId = new Map(r.open.map((d) => [d.id, d]));
  el.querySelectorAll('[data-odlink]').forEach((b) => { b.onclick = () => link(byId.get(b.dataset.odlink), b.dataset.key, again); });
  el.querySelectorAll('[data-odaside]').forEach((b) => { b.onclick = () => aside(b.dataset.odaside, again); });
  el.querySelectorAll('[data-odpick]').forEach((b) => {
    const id = b.dataset.odpick, pick = () => el.querySelector(`input[name="od-${CSS.escape(id)}"]:checked`);
    el.querySelectorAll(`input[name="od-${CSS.escape(id)}"]`).forEach((i) => { i.onchange = () => { b.textContent = pick() && !pick().value ? 'Set aside' : 'Link to the ticked line'; }; });
    b.onclick = () => { const p = pick(); if (!p) return toast('Tick a line first.', 'err'); return p.value ? link(byId.get(id), p.value, again) : aside(id, again); };
  });
  if (open) { el.open = true; el.scrollIntoView({ block: 'start' }); }
}

/**
 * Checks on all records (#dep): how many old deposits are open, opening them on This statement; the closed ones in a fold, read when it
 * is opened. Nothing when there were never any.
 */
export async function oldDepsBox() {
  const box = $('dep'); if (!box) return;
  let r;
  try { r = await run('adminOldDeposits', {}, false); } catch (e) { box.innerHTML = '<p class="msg err">Old deposits could not load. Please try again.</p>'; return; }
  if (!box.isConnected || !r || (!r.open.length && !r.closed)) return;
  box.innerHTML = `<h2 class="sec">Old deposits typed by hand</h2>
    ${r.open.length ? `<div class="card mlist"><button type="button" class="mrowgo" data-go="bankgap" data-tab="olddeps"><span class="tl">Find their bank lines<small>${r.open.length} open · ${esc(R(r.total))} · on This statement</small></span><span class="badge">${r.open.length}</span><svg class="i chev" aria-hidden="true"><use href="#i-chev"/></svg></button></div>` : ''}
    ${r.closed ? `<details class="acc grp" id="od-closed"><summary><span>Closed <span class="accn">· ${r.closed}</span></span></summary><div id="od-list"><p class="muted">Loading…</p></div></details>` : ''}`;
  const f = $('od-closed');
  if (f) f.addEventListener('toggle', async () => {
    if (!f.open || f.dataset.read) return;
    f.dataset.read = '1';
    let c;
    try { c = await run('adminOldDeposits', { closed: true }, false); } catch (e) { $('od-list').innerHTML = `<p class="msg err">${esc(e.message)}</p>`; f.dataset.read = ''; return; }
    $('od-list').innerHTML = `<div class="card bxlist">${(c.closedList || []).map((d) => `<div class="bxr"><p><b>${esc(rr(d.amount))}</b> · ${nw(fmtDate(d.date))} · ${esc(d.desc)}</p><p class="muted">${esc(closedWords(d))}${d.before && d.before.length ? ` · was on ${esc(d.before.join(', '))}` : ''}${d.by ? ` · ${esc(d.by)}` : ''}${d.at ? ` · ${esc(fmtDate(new Date(d.at).toISOString().slice(0, 10)))}` : ''}</p></div>`).join('')}</div>`;
  });
}
