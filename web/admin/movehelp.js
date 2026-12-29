// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.118.0, "Move help from another family" on a family's Help to finish card (payouts.js): a small equal part (R5 unless the admin types another
// amount) of what each helper gave another family comes to this one. A super admin takes off anyone who said no and says why; a different full
// admin approves. The server lists the helpers and checks everything again when it is approved (lib/movehelp.js). Names only for the super admin
// who must tell them first; what is sent, approved and logged has BP numbers only.
import { esc, R } from './format.js';
import { $ } from './state.js';
import { run, toast, sentToSecond } from './shell.js';
import { reasonHtml } from './reasons.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const members = (n) => `${n} ${n === 1 ? 'member' : 'members'}`;
/** Is there anything to move to this family: still short, not settled or stopped, and another family has help (pure; the server decides). */
export const canMoveTo = (b, x, list) => x.status === 'approved' && b.room > 0 && !b.done && !b.callStopped && (list || []).some((y) => y.no !== b.no && y.given > 0 && !y.done && !y.callStopped);
/** Why a row cannot move this amount, or ''. */
const rowWhy = (r, each) => r.why || (r.gave < each ? `gave ${R(r.gave)}, less than ${R(each)}` : '');
/** What each ticked helper moves, in the order of the list: the last one is cut to what is still short, the rest nothing (as the server). */
export function movePlan(d, each, ticked) {
  let left = c2(d.most);
  return d.rows.filter((r) => ticked.has(r.bp) && !rowWhy(r, each)).map((r) => { const amount = c2(Math.max(0, Math.min(each, left))); left = c2(left - amount); return { bp: r.bp, amount }; });
}
/** The first ticks: from the oldest gift, as many as are needed. */
export function moveTicks(d, each) {
  const can = d.rows.filter((r) => !rowWhy(r, each));
  return new Set(movePlan(d, each, new Set(can.map((r) => r.bp))).filter((x) => x.amount > 0).map((x) => x.bp));
}
/** What the ticks come to, and what this family is short before and after. */
export function moveTotal(d, plan) {
  const real = plan.filter((x) => x.amount > 0), total = c2(real.reduce((t, x) => t + x.amount, 0)), none = plan.length - real.length;
  return `${R(total)} from ${members(real.length)}. This family is ${R(d.short)} short now, ${R(Math.max(0, c2(d.short - total)))} after it.${none ? ` ${members(none)} ticked too many: nothing moves for ${none === 1 ? 'that one' : 'them'}.` : ''}`;
}
/** The helpers: who can move this amount with a box, then who cannot and why (pure). */
export function moveList(d, each, ticked) {
  const amount = new Map(movePlan(d, each, ticked).map((x) => [x.bp, x.amount]));
  const what = (r) => `<b>${esc(r.bp)}</b> ${esc(r.name || '')}<small class="muted">Gave ${R(r.gave)}`;
  const can = d.rows.filter((r) => !rowWhy(r, each)), not = d.rows.filter((r) => rowWhy(r, each));
  return can.map((r) => `<label class="check"><input type="checkbox" data-mh="${esc(r.bp)}"${ticked.has(r.bp) ? ' checked' : ''}><span>${what(r)}${amount.get(r.bp) > 0 ? ` · ${R(amount.get(r.bp))} moves, ${R(c2(r.gave - amount.get(r.bp)))} stays` : ticked.has(r.bp) ? ' · nothing more is needed' : ''}${r.has > 0 ? ` · gave this family ${R(r.has)}` : ''}</small></span></label>`).join('')
    + (can.length ? '' : '<p class="muted">Nobody can move this amount.</p>')
    + (not.length ? `<details class="fold"><summary>${members(not.length)} left out</summary>${not.map((r) => `<p>${what(r)} · Not possible: ${esc(rowWhy(r, each))}</small></p>`).join('')}</details>` : '');
}
/** On the card in Needs your approval: from which family to which, and who moves how much, so the second admin can check that they were told. */
export function moveAsk(x) {
  const d = x && x.kind === 'moveHelp' && x.data; if (!d || !d.picks) return [];
  const by = new Map(); for (const p of d.picks) by.set(p.amount, [...(by.get(p.amount) || []), p.bp]);
  return [['Members', [...by].sort((a, b) => a[0] - b[0]).map(([a, bps]) => `${R(a)} each: ${bps.join(', ')}`).join('. ')]];
}
/** What the approved fix did, in a line (todoitems.js fixDoneNote). */
export const moveDone = (r) => `${R(r.amount)} moved from ${r.from} to ${r.no}, from ${members(r.members)}${r.amount < r.asked ? ` (${R(r.asked)} was asked)` : ''}.${r.out ? ` Left out: ${(r.skipped || []).map((s) => `${s.bps.join(', ')} (${s.why})`).join('; ')}${r.more ? ` and ${r.more} more` : ''}.` : ''}`;

const famWords = (f) => `${f.callId} (${f.no})${f.person ? `, the late ${f.person}` : ''}: ${R(f.given)} from ${members(f.givers)}`;
/** no: the family's request; again: draw the page again. */
export async function moveHelpAsk(no, again) {
  const see = (from) => run('adminMoveHelp', { op: 'see', no, ...(from ? { from } : {}) }, 'Checking…');
  let d; try { d = await see(); } catch (e) { return toast(e); }
  const some = !d.waiting && d.from && d.short > 0;
  const got = await new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const box = document.createElement('div'); box.id = 'ask';
    box.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Move help from another family</h2>
      ${d.waiting ? `<p class="msg warn">Already asked (${esc(d.waiting)}). It waits in Needs your approval. Once it is approved, you can move more.</p>` : !some ? `<p class="muted">${d.short > 0 ? 'No other family has help that can be moved.' : 'This family can receive the full amount now. Nothing more is needed.'}</p>` : `<p class="msg warn">Tell these members first. Take off anyone who says no.</p>
      <label for="mh-f">From the help for</label><select id="mh-f">${d.families.map((f) => `<option value="${esc(f.no)}"${f.no === d.from ? ' selected' : ''}>${esc(famWords(f))}</option>`).join('')}</select>
      <label for="mh-a">Rands from each member</label><input id="mh-a" inputmode="numeric" autocomplete="off" value="${esc(d.amount)}">
      <div class="row"><button type="button" class="btn alt" id="mh-need">Tick as many as needed</button><button type="button" class="btn alt" id="mh-none">Tick none</button></div>
      <div id="mh-l"></div><p id="mh-t" role="status"></p>
      ${reasonHtml('mh-r', 'moveHelp', { label: 'Why (kept in the log)', attrs: 'maxlength="160"' })}<p class="msg err hide" id="mh-e" role="alert"></p><p class="muted">A different full admin approves it. Nothing changes before.</p><button type="button" class="btn" id="ask-ok">Send for approval</button>`}<button type="button" class="btn alt" id="ask-no">${some ? 'Cancel' : 'Close'}</button></div>`;
    document.body.appendChild(box);
    const q = (s) => box.querySelector(s), done = (v) => { box.remove(); resolve(v); }, err = (m) => { q('#mh-e').textContent = m; q('#mh-e').classList.toggle('hide', !m); };
    if (some) {
      // own: the admin chose the ticks, so a new amount keeps them; before that a new amount ticks as many as are needed.
      let ticked = new Set(), own = false;
      const each = () => { const v = q('#mh-a').value.trim(); return /^[1-9]\d*$/.test(v) ? Number(v) : 0; };
      const total = () => { q('#mh-t').innerHTML = `<b>${esc(moveTotal(d, movePlan(d, each(), ticked)))}</b>${d.spare < d.short ? `<br><small class="muted">At most ${R(d.spare)} can leave the other family: the rest was paid to it already, or is filled in to be paid.</small>` : ''}`; };
      const draw = () => {
        err('');
        if (!each()) { q('#mh-l').innerHTML = '<p class="muted">Type whole rands, R1 or more.</p>'; q('#mh-t').textContent = ''; return; }
        if (!own) ticked = moveTicks(d, each());
        const at = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.mh : '', open = !!q('#mh-l details[open]');
        q('#mh-l').innerHTML = moveList(d, each(), ticked); total();
        if (open && q('#mh-l details')) q('#mh-l details').open = true;
        box.querySelectorAll('[data-mh]').forEach((b) => { b.onchange = () => { own = true; if (b.checked) ticked.add(b.dataset.mh); else ticked.delete(b.dataset.mh); draw(); }; if (b.dataset.mh === at) b.focus(); });
      };
      q('#mh-a').oninput = draw;
      q('#mh-none').onclick = () => { own = true; ticked = new Set(); draw(); };
      q('#mh-need').onclick = () => { own = false; draw(); };
      q('#mh-f').onchange = async () => { const was = d.from; try { d = { ...await see(q('#mh-f').value) }; own = false; draw(); } catch (e) { q('#mh-f').value = was; err(e.message); } };
      q('#ask-ok').onclick = () => {
        const why = $('mh-r').value.trim(), amount = each(), picks = amount ? movePlan(d, amount, ticked).filter((x) => x.amount > 0) : [];
        if (!amount) return err('Type the amount for each member in whole rands, R1 or more.');
        if (!picks.length) return err('Tick at least one member.');
        if (why.length < 3) return err('Say why (it is kept in the log).');
        done({ from: d.from, amount, picks, why });
      };
      draw();
    }
    q('#ask-no').onclick = () => done(null);
    box.onclick = (e) => { if (e.target === box) done(null); };
    q('select,button').focus();
  });
  if (!got) return;
  run('adminMoveHelp', { op: 'ask', no, ...got }, 'Sending…').then((r) => { if (!sentToSecond(r)) toast('Sent.', 'sent'); again(); }, (e) => toast(e));
}
