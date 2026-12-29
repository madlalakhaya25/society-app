// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.120.0, "This was the family's final payment" on Families to pay (payouts.js): the family chose to take what it was paid as its last payment.
// A super admin sees every figure first (the server works them out, lib/finalearly.js) and says how the family was told and why; a different full
// admin approves. Nothing is paid here. Figures only, never a helper's name.
import { esc, fmtDate, R } from './format.js';
import { $ } from './state.js';
import { run, toast, kv, sentToSecond } from './shell.js';
import { reasonHtml } from './reasons.js';

const members = (n) => `${n} ${n === 1 ? 'member' : 'members'}`;
/** How the family was told: the same keys as the server's TOLD. */
export const TOLD = Object.freeze({ voice: 'WhatsApp voice note', whatsapp: 'WhatsApp message', phone: 'Phone call', person: 'In person', written: 'In writing' });
/** What goes back to the helpers. d.unused (2.121.0, the server's answer): all the help came after the last payment, so all of it goes back. */
const backRows = (d) => (d.unused ? [['Goes back to them now', d.back > 0 ? `${d.more > 0 ? '' : 'All of it: '}${R(d.back)} to ${members(d.backN)}, as money paid ahead` : 'Nothing yet: the money for this death is not seen in the bank'],
  ...(d.more > 0 ? [['Goes back to them later', `${R(d.more)}, once it is seen in the bank`]] : [])]
  : [['Goes back to them now', d.back > 0 ? `${R(d.back)} to ${members(d.backN)}, as money paid ahead` : 'Nothing: only what came in after that day, and is seen in the bank, goes back'],
    ...(d.more > 0 ? [['May still go back to them', `Up to ${R(d.more)}, when more late payments come in`]] : [])]);
/** Every figure of the dry run, as [label, words] (pure). d: the server's answer (adminFinalEarly see). */
export function finalRows(d) {
  return [['Paid to the family', `${R(d.paid)} in ${d.parts} ${d.parts === 1 ? 'part' : 'parts'}, the last on ${fmtDate(d.paidOn)}`],
    ['Here by that day, not paid out', `${R(d.notPaid)}: stays with the society fund`],
    ['Came in after that day', d.late > 0 ? `${R(d.late)} from ${members(d.lateN)}${d.lateWaits > 0 ? `; ${R(d.lateWaits)} of it is not seen in the bank yet` : ''}` : 'Nothing yet'],
    ...(d.help > 0 ? [['Help members gave', `${R(d.help)} from ${members(d.givers)}${d.unused ? ', given after the last payment, so it was not used' : ''}`], ...(d.had > 0 ? [['Given back to them already', R(d.had)]] : []), ...backRows(d)] : []),
    ['Left for the society fund', R(d.fund)]];
}
/** On the card in Needs your approval: the figures as the asker saw them, and how the family was told. */
export function finalAsk(x) {
  const d = x && x.kind === 'finalEarly' && x.data; if (!d || !d.was) return [];
  return [['The family was told', TOLD[d.how] || ''], ...finalRows(d.was)];
}
/** What the approved fix did, in a line (todoitems.js fixDoneNote). */
export const finalDone = (r) => `${r.no} is closed: the family received ${R(r.paid)}, its final payment. ${r.backLater ? 'What goes back to the helpers goes back tonight.' : r.back > 0 ? `${R(r.back)} went back to ${members(r.backN)} who helped.` : 'Nothing goes back to helpers now.'}${!r.backLater && r.more > 0 ? ` ${R(r.more)} more goes back to them once it is seen in the bank.` : ''} ${R(r.fund)} stays with the society fund.`;

/** no: the family's request; again: draw the page again. */
export async function finalEarlyAsk(no, again) {
  let d; try { d = await run('adminFinalEarly', { op: 'see', no }, 'Checking…'); } catch (e) { return toast(e); }
  const got = await new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const box = document.createElement('div'); box.id = 'ask';
    box.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">The family's final payment</h2>
      <p>${esc(d.no)}${d.callId ? ` (${esc(d.callId)})` : ''}. Nothing has changed yet.</p>${kv(finalRows(d))}
      ${d.waiting ? `<p class="msg warn">Already asked (${esc(d.waiting)}). It waits in Needs your approval.</p>` : `<p class="msg warn">After this, nothing more can be paid to this family, and it cannot be put back in the app. Tell the family first. Its page then says that this was the final payment.</p>
      <p class="muted">Members who still owe this contribution keep owing it.</p>
      <label for="fe-h">How was the family told?</label><select id="fe-h"><option value="">Choose</option>${Object.entries(TOLD).map(([k, w]) => `<option value="${k}">${esc(w)}</option>`).join('')}</select>
      ${reasonHtml('fe-r', 'finalEarly', { label: 'Why (kept in the log)', attrs: 'maxlength="160"' })}<p class="msg err hide" id="fe-e" role="alert"></p><p class="muted">A different full admin approves it. Nothing changes before.</p><button type="button" class="btn" id="ask-ok">Send for approval</button>`}<button type="button" class="btn alt" id="ask-no">${d.waiting ? 'Close' : 'Cancel'}</button></div>`;
    document.body.appendChild(box);
    const done = (v) => { box.remove(); resolve(v); }, err = (m) => { const e = box.querySelector('#fe-e'); e.textContent = m; e.classList.remove('hide'); };
    if (!d.waiting) box.querySelector('#ask-ok').onclick = () => {
      const how = $('fe-h').value, why = $('fe-r').value.trim();
      if (!how) return err('Choose how the family was told.');
      if (why.length < 3) return err('Say why (it is kept in the log).');
      done({ how, why, paid: d.paid, help: d.help });
    };
    box.querySelector('#ask-no').onclick = () => done(null);
    box.onclick = (e) => { if (e.target === box) done(null); };
    box.querySelector('select,button').focus();
  });
  if (!got) return;
  run('adminFinalEarly', { op: 'ask', no, ...got }, 'Sending…').then((r) => { if (!sentToSecond(r)) toast('Sent.', 'sent'); again(); }, (e) => toast(e));
}
