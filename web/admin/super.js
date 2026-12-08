// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Super admin tools on a member's page (only a super admin sees them): open the member page as the member sees it (read only),
// and fix one of their payments with a reason: its paid date, its proof, which bank statement line it has, re-open it (rejected
// or undone) or undo it (confirmed; "Undo and check it again" sends it straight back to Payments). The server checks all of it
// again (adminsuper.js, admindoubles.js) and logs every change. Nobody confirms a payment they recorded or re-opened, super
// admins included.
import { esc, R, sc, fmtDate } from './format.js';
import { $ } from './state.js';
import { run, toast, twoStep } from './shell.js';
import { fileForUpload, askSure, askUndo, undoneWhere } from './todoitems.js';

/** The "Super admin" fold on the member page. */
export function superHtml(m, pays) {
  const list = pays.slice().sort((a, b) => (a.no < b.no ? 1 : -1));
  const opts = list.map((p) => `<option value="${esc(p.no)}">${esc(p.no)} · ${R(p.amount)} · ${esc(sc(p.status))}${p.paidOn ? ' · paid ' + esc(fmtDate(p.paidOn)) : ''}</option>`).join('');
  return `<details class="card fold fin" id="su-fold"><summary><h2>Super admin</h2></summary>
    <p class="muted">Only a super admin sees this. Viewing is read only. Every fix needs a reason and goes in the log.</p>
    <button class="btn alt" type="button" id="su-view">View as ${esc(m.bp)} (read only)</button>
    ${list.length ? `<h3 class="ch">Fix a payment</h3>
    <label for="su-p">Payment</label><select id="su-p">${opts}</select>
    <label for="su-r">Why (kept in the log)</label><input id="su-r" autocomplete="off" placeholder="e.g. The bank statement shows 30 Nov">
    <label for="su-d">Paid date</label><input id="su-d" type="date"><button class="btn alt" type="button" id="su-date">Save the paid date</button>
    <label for="su-f">Proof (photo or PDF)</label><input id="su-f" type="file" accept="image/*,application/pdf"><button class="btn alt" type="button" id="su-proof">Add or replace the proof</button>
    <label for="su-to">Move its bank statement line to payment</label><input id="su-to" autocomplete="off" placeholder="e.g. P-0123"><button class="btn alt" type="button" id="su-move">Move the bank line</button>
    <button class="btn alt" type="button" id="su-reopen">Re-open: back to To do</button>
    <button class="btn bad" type="button" id="su-undo">Undo this confirmed payment</button>` : '<p class="muted">No payments to fix.</p>'}
  </details>`;
}

/** Opens the member page in a new tab with a 30-minute, read-only session (the tab is opened first, so phones do not block it). */
async function viewAs(bp) {
  const w = window.open('', '_blank');
  try {
    const r = await run('adminViewAs', { bp }, 'Opening…');
    const base = r.url || new URL('../member', location.href).href; // the member site, or next to this one when testing
    const url = `${base}/#viewas=${encodeURIComponent(r.token)}`;
    if (w) { w.opener = null; w.location.href = url; } else location.assign(url);
    toast(`Viewing as ${r.bp} for ${r.minutes} minutes, read only. It is in the log.`);
  } catch (e) { if (w) w.close(); toast(e.message, 'err'); }
}

/** Buttons of the fold. again: reload the member page. */
export function superWire(bp, pays, again) {
  $('su-view').onclick = () => viewAs(bp);
  if (!$('su-p')) return;
  const sel = () => pays.find((p) => p.no === $('su-p').value) || {};
  const why = () => $('su-r').value.trim();
  const need = () => { if (why().length >= 3) return true; toast('Say why (it is kept in the log).'); $('su-r').focus(); return false; };
  const done = (msg) => () => { toast(msg); again(); };
  const paint = () => { const p = sel(); $('su-d').value = p.paidOn || ''; $('su-reopen').disabled = !['rejected', 'undone'].includes(p.status) || !!p.undonePair; $('su-undo').disabled = p.status !== 'confirmed'; };
  $('su-p').onchange = paint; paint();
  $('su-d').max = new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
  $('su-date').onclick = () => { if (!need()) return; const no = sel().no; run('adminFixPaidDate', { no, paidOn: $('su-d').value, reason: why() }, 'Saving…').then(done(`${no}: paid date corrected`), (e) => toast(e.message, 'err')); };
  $('su-proof').onclick = async () => {
    const f = $('su-f').files[0]; if (!f) return toast('Choose the proof first.');
    if (!need()) return;
    let file; try { file = await fileForUpload(f); } catch (e) { return toast(e.message, 'err'); }
    const no = sel().no, send = (allowDup) => run('adminFixProof', { no, file, reason: why(), ...(allowDup ? { allowDup: true } : {}) }, 'Saving…');
    try { await send(false); } catch (e) {
      if (!/Possible duplicate/.test(e.message)) return toast(e.message, 'err');
      if (!(await askSure(`${e.message} Save it anyway?`, 'Save it anyway'))) return;
      try { await send(true); } catch (e2) { return toast(e2.message, 'err'); }
    }
    done(`${no}: proof saved`)();
  };
  $('su-move').onclick = () => {
    const n = $('su-to').value.replace(/\D/g, ''), to = n ? 'P-' + n.padStart(4, '0') : '';
    if (!to) return toast('Type the payment number, for example P-0123.');
    if (!need()) return;
    run('adminMoveBankLine', { from: sel().no, to, reason: why() }, 'Moving…').then((r) => done(`${r.moved} bank line${r.moved === 1 ? '' : 's'} moved to ${to}`)(), (e) => toast(e.message, 'err'));
  };
  $('su-reopen').onclick = (ev) => { if (!need()) return; const no = sel().no; twoStep(ev.target, () => run('adminReopenPayment', { no, reason: why() }, 'Saving…').then(done(`${no} is back in Payments to check. A different admin confirms it.`), (e) => toast(e.message, 'err'))); };
  $('su-undo').onclick = async () => {
    if (!need()) return;
    const no = sel().no;
    let r; try { r = await run('adminUndoPayment', { no, dryRun: true }, 'Checking…'); } catch (e) { return toast(e.message, 'err'); }
    const got = await askUndo(no, r, { reason: why() }); if (!got) return;
    let file = null;
    if (got.file) { try { file = await fileForUpload(got.file); } catch (e) { return toast(e.message, 'err'); } }
    run('adminUndoPayment', { no, reason: got.reason, file, ...(got.again ? { again: true } : {}) }, 'Undoing…')
      .then((res) => { toast(`${undoneWhere(no, res)}${(res.owes || []).length ? ` · ${r.bp} owes ${res.owes.join(', ')} again` : ''}`, 'ok'); again(); }, (e) => toast(e.message, 'err'));
  };
}
