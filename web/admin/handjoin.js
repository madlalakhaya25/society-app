// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.109.0, Bank and app, "Join to money added by hand" (on a free bank line) and "Join to a bank line" (on money paid ahead that an admin added
// by hand): the same money recorded twice becomes one. The server lists what fits (the same amount, near each other) and checks each
// (lib/adminhandjoin.js); a super admin picks one and says why, and a different full admin approves it. No money moves.
// 2.117.0: "Match it to its bank line" on other money in (M-…) an admin recorded by hand: the same box, and any full admin asks.
import { esc, R, fmtDate } from './format.js';
import { $ } from './state.js';
import { run, toast, sentToSecond } from './shell.js';
import { reasonHtml } from './reasons.js';

/** What one choice shows (pure): for a bank line its members' money, for money added by hand its bank lines. byLine: the row was a line. */
const choice = (r, i, byLine, on) => {
  const what = byLine ? `<b>${esc(r.bp)}</b> · ${R(r.amount)} added by hand on ${esc(fmtDate(r.day))}` : `<b>${R(r.amount)}</b> · ${esc(fmtDate(r.line.d))}<br><span class="muted">${esc(r.line.desc)}${r.line.desc ? ' · ' : ''}balance after it ${R(r.line.bal)}</span>`;
  return r.ok ? `<label class="check"><input type="radio" name="hj" value="${i}"${on ? ' checked' : ''}><span>${what}${r.note ? `<br><b>${esc(r.note)}.</b>` : ''}</span></label>` : `<p>${what}<br><span class="muted">Not possible: ${esc(r.why)}.</span></p>`;
};
/** The list to pick from (pure). d: the server's answer (adminHandJoinList). One that fits is ticked; with more, the admin must choose. */
export function handJoinHtml(d, byLine) {
  const ok = d.rows.filter((r) => r.ok).length, l = byLine && d.rows[0] && d.rows[0].line;
  return `${l ? `<p>${R(d.rows[0].amount)} · ${esc(fmtDate(l.d))}<br><span class="muted">${esc(l.desc)}${l.desc ? ' · ' : ''}balance after it ${R(l.bal)}</span></p>` : d.rows[0] ? `<p><b>${esc(d.rows[0].no || d.rows[0].bp)}</b> · ${R(d.rows[0].amount)} ${d.rows[0].no ? 'other money in' : 'added by hand'} on ${esc(fmtDate(d.rows[0].day))}</p>` : ''}
    ${ok > 1 ? `<p class="msg warn">${ok} ${byLine ? 'entries added by hand' : 'bank lines'} fit. Look at the slip before you choose, and say why it is this one.</p>` : ''}
    ${d.rows.map((r, i) => choice(r, i, byLine, r.ok && ok === 1)).join('')}${d.more ? `<p class="muted">${d.more} more not shown.</p>` : ''}
    ${ok ? '' : '<p class="msg warn">None of them can be joined.</p>'}`;
}
/** On the card in Needs your approval: the bank line as it was when it was asked, so the second admin reads the bank's own words. */
export const joinAsk = (x) => { const l = x && x.kind === 'joinHand' && (x.data || {}).before; return l ? [['Bank line', [`${fmtDate(l.d)} · ${R(l.amount)}`, l.desc, `balance after it ${R(l.bal)}`].filter(Boolean).join(' · ')]] : []; };

/** id: a bank line's key or an entry added by hand; again: draw the page again. */
export async function handJoinAsk(id, again) {
  const byLine = /^L[0-9a-f]{16}$/.test(id), other = /^oth-/.test(id);
  let d; try { d = await run('adminHandJoinList', byLine ? { key: id } : { entry: id }, 'Checking…'); } catch (e) { return toast(e); }
  if (!d.rows.length) return toast('Nothing fits any more\nThe page may be out of date. Open it again.', 'hint');
  const got = await new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const some = d.rows.some((r) => r.ok), box = document.createElement('div'); box.id = 'ask';
    box.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${byLine ? 'Join to money added by hand' : other ? 'Match it to its bank line' : 'Join to a bank line'}</h2>${handJoinHtml(d, byLine)}
      ${some ? `<p class="muted">It says that the bank line is this money, so it is not recorded again. No money moves. A different full admin approves it.</p>${reasonHtml('hj-r', 'handJoin', { label: 'Why is it this money? (kept in the log)' })}<p class="msg err hide" id="hj-e" role="alert"></p><button type="button" class="btn" id="ask-ok">Send for approval</button>` : ''}<button type="button" class="btn alt" id="ask-no">${some ? 'Cancel' : 'Close'}</button></div>`;
    document.body.appendChild(box);
    const done = (v) => { box.remove(); resolve(v); }, err = (m) => { const e = box.querySelector('#hj-e'); e.textContent = m; e.classList.remove('hide'); };
    if (some) box.querySelector('#ask-ok').onclick = () => {
      const r = box.querySelector('input[name="hj"]:checked'), reason = $('hj-r').value.trim();
      if (!r) return err('Choose one.');
      if (reason.length < 3) return err('Say why (it is kept in the log).');
      done({ key: d.rows[Number(r.value)].key, entry: d.rows[Number(r.value)].entry, reason });
    };
    box.querySelector('#ask-no').onclick = () => done(null);
    box.onclick = (e) => { if (e.target === box) done(null); };
    box.querySelector('input,button').focus();
  });
  if (!got) return;
  run('adminHandJoin', got, 'Sending…').then((r) => { if (!sentToSecond(r)) toast('Sent.', 'sent'); again(); }, (e) => toast(e));
}
