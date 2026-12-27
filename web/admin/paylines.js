// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.109.0: a payment on two bank lines (R75 on two R75 lines). Each line is shown with its day, amount, words and balance, and which one fits
// the payment's paid date; an admin puts one back. The server finds the lines (lib/paylines.js) and takes the tie off (adminTiePutBack), as
// Put back in Bank and app did for one line. Opened from Bank and app, from Payments smaller than their bank line, and from the member's
// page (Repair tools, Put the bank line back). No money moves.
import { esc, R, fmtDate } from './format.js';
import { $ } from './state.js';
import { run, toast } from './shell.js';
import { askSure } from './todoitems.js';

/** The lines of a payment, each with its own Put back (pure). d: the server's answer (adminTiePutBack, dryRun). */
export const payLinesHtml = (d) => `<p>${esc(d.say)}</p>
    <p class="muted">Put back the line that is other money. It is free again: record it for its member, or join it to money added by hand. The payment stays. No money moves.</p>
    ${d.lines.map((l) => `<div class="urow"><span><b>${R(l.amount)}</b> · ${esc(fmtDate(l.d))}${l.how ? ` · ${l.fits ? `<b>${esc(l.how)}</b>` : esc(l.how)}` : ''}<br><span class="muted">${esc(l.desc)}${l.desc ? ' · ' : ''}balance after it ${R(l.bal)}${l.nos.length > 1 ? ` · on it: ${esc(l.nos.join(', '))}` : ''}</span>${l.stop ? `<br><span class="muted">${esc(l.stop)}</span>` : ''}</span>
      ${l.stop ? '' : `<span><button type="button" class="btn alt sm" data-plback="${esc(l.key)}" aria-label="Put back the line of ${esc(fmtDate(l.d))}">Put back</button></span>`}</div>`).join('')}`;

/** The lines in a bottom sheet: the line chosen, or null. */
function pickLine(d) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const box = document.createElement('div'); box.id = 'ask';
    box.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">The bank lines of ${esc(d.no)}</h2>${payLinesHtml(d)}<button type="button" class="btn alt" id="ask-no">Close</button></div>`;
    document.body.appendChild(box);
    const done = (v) => { box.remove(); resolve(v); };
    box.querySelectorAll('[data-plback]').forEach((b) => { b.onclick = () => done(d.lines.find((l) => l.key === b.dataset.plback)); });
    box.querySelector('#ask-no').onclick = () => done(null);
    box.onclick = (e) => { if (e.target === box) done(null); };
    box.querySelector('button').focus();
  });
}

/** Put back a bank line of payment no: with two lines the admin picks one. after: the page draws itself again. */
export async function payLinesAsk(no, after) {
  let d; try { d = (await run('adminTiePutBack', { no, dryRun: true }, 'Checking…')).dry; } catch (e) { return toast(e); }
  const l = d.lines ? await pickLine(d) : { ...d, nos: d.payNos };
  if (!l) return;
  if (!(await askSure(`Put back the bank line of ${fmtDate(l.d)}, ${R(l.amount)}? It is taken off ${l.nos.join(' and ')}, and the app will not tie it to ${l.nos.length > 1 ? 'them' : 'it'} by itself again. No money moves.`, 'Put back'))) return;
  run('adminTiePutBack', { key: l.key }, 'Saving…').then(() => { toast(`Put back. The line is off ${l.nos.join(' and ')} and is free in Bank and app.`, 'done'); after(); }, (e) => toast(e));
}
