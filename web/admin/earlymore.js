// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.110.0, "Add the left-over early help" on an open Help to finish (payouts.js): the members who gave this family what it asks and still have
// early help left that may go to it. A super admin takes off anyone who wants to keep it and says why; a different full admin approves. The
// server lists them and checks everything again when it is approved (lib/earlymore.js). By BP number only, never a name.
import { esc, R } from './format.js';
import { $ } from './state.js';
import { run, toast, sentToSecond } from './shell.js';
import { reasonHtml } from './reasons.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const members = (n) => `${n} ${n === 1 ? 'member' : 'members'}`;
/** What the ticked rows come to, and what the family is short before and after (pure). */
export function moreTotal(short, rows) {
  const total = c2(rows.reduce((t, r) => t + r.can, 0));
  return `${R(total)} from ${members(rows.length)}. The family is ${R(short)} short now, ${R(Math.max(0, c2(short - total)))} after it.${total > short ? ' Only what is short is taken, the oldest first.' : ''}`;
}
/** The list (pure). d: the server's answer (adminEarlyMore see). */
export function moreHtml(d) {
  const row = (r, i) => {
    const what = `<b>${esc(r.bp)}</b> · ${R(r.left)} left<small class="muted">Gave ${R(r.gave)}${r.can > 0 && r.can < r.left ? ` · at most ${R(r.can)} now` : ''}${r.why ? ` · Not possible: ${esc(r.why)}` : ''}</small>`;
    return r.can > 0 ? `<label class="check"><input type="checkbox" data-em="${i}"${r.tick ? ' checked' : ''}><span>${what}</span></label>` : `<p>${what}</p>`;
  };
  const some = d.rows.some((r) => r.can > 0);
  return `${d.waiting ? `<p class="msg warn">Already asked (${esc(d.waiting)}). It waits in Needs your approval.</p>` : some ? '<p class="msg warn">Tell these members first. Take off anyone who wants to keep it.</p>' : '<p class="muted">No member has early help left that can go to this family now.</p>'}
    ${d.waiting ? '' : d.rows.map(row).join('')}${some && !d.waiting ? `<p id="em-t" role="status"><b>${esc(moreTotal(d.short, d.rows.filter((r) => r.can > 0 && r.tick)))}</b></p>` : ''}`;
}
/** On the card in Needs your approval: who gives how much, so the second admin can check that they were told. */
export function moreAsk(x) {
  const list = x && x.kind === 'earlyMore' && (x.data || {}).picks; if (!list) return [];
  const by = new Map(); for (const p of list) by.set(p.amount, [...(by.get(p.amount) || []), p.bp]);
  return [['Members', [...by].sort((a, b) => a[0] - b[0]).map(([a, bps]) => `${R(a)} each: ${bps.join(', ')}`).join('. ')]];
}
/** What the approved fix did, in a line (todoitems.js fixDoneNote). */
export const moreDone = (r) => `${R(r.amount)} added from ${members(r.members)}${r.amount < r.asked ? ` (${R(r.asked)} was asked)` : ''}.${r.out ? ` Left out: ${(r.skipped || []).map((s) => `${s.bps.join(', ')} (${s.why})`).join('; ')}${r.more ? ` and ${r.more} more` : ''}.` : ''}`;

/** no: the family's request; again: draw the page again. */
export async function earlyMoreAsk(no, again) {
  let d; try { d = await run('adminEarlyMore', { op: 'see', no }, 'Checking…'); } catch (e) { return toast(e); }
  const some = !d.waiting && d.rows.some((r) => r.can > 0);
  const got = await new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const box = document.createElement('div'); box.id = 'ask';
    box.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Add the left-over early help</h2>${moreHtml(d)}
      ${some ? `${reasonHtml('em-r', 'earlyMore', { label: 'Why (kept in the log)', attrs: 'maxlength="160"' })}<p class="msg err hide" id="em-e" role="alert"></p><p class="muted">A different full admin approves it. Nothing changes before.</p><button type="button" class="btn" id="ask-ok">Send for approval</button>` : ''}<button type="button" class="btn alt" id="ask-no">${some ? 'Cancel' : 'Close'}</button></div>`;
    document.body.appendChild(box);
    const done = (v) => { box.remove(); resolve(v); }, err = (m) => { const e = box.querySelector('#em-e'); e.textContent = m; e.classList.remove('hide'); };
    const on = () => [...box.querySelectorAll('[data-em]:checked')].map((b) => d.rows[Number(b.dataset.em)]);
    box.querySelectorAll('[data-em]').forEach((b) => { b.onchange = () => { box.querySelector('#em-t b').textContent = moreTotal(d.short, on()); }; });
    if (some) box.querySelector('#ask-ok').onclick = () => {
      const picks = on().map((r) => ({ bp: r.bp, amount: r.can })), why = $('em-r').value.trim();
      if (!picks.length) return err('Tick at least one member.');
      if (why.length < 3) return err('Say why (it is kept in the log).');
      done({ picks, why });
    };
    box.querySelector('#ask-no').onclick = () => done(null);
    box.onclick = (e) => { if (e.target === box) done(null); };
    box.querySelector('input,button').focus();
  });
  if (!got) return;
  run('adminEarlyMore', { op: 'ask', no, ...got }, 'Sending…').then((r) => { if (!sentToSecond(r)) toast('Sent.', 'sent'); again(); }, (e) => toast(e));
}
