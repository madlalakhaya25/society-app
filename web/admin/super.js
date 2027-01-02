// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Super admin tools on a member's page (only a super admin sees them): open the member page as the member sees it (read only),
// and fix one of their payments with a reason: its paid date, its proof, which bank statement line it has, re-open it (rejected
// or undone) or undo it (confirmed), including closed payments that can return to credit or re-open for correction, or restore one undone by mistake
// as a copy of another (2.37.0, adminrestore.js: a different full admin approves it). The server checks all of it again
// (adminsuper.js, admindoubles.js) and logs every change. Nobody confirms a payment they recorded or re-opened, super
// admins included. Tidier screens part 2 (26 Dec 2026, fixpick.js): "What is wrong with P-…?" first, then only that case's tool, the
// reason box filled in with the case's words (editable, still required) and suggested reasons as chips; "Show all tools" shows them all.
import { esc, R, sc, fmtDate, fmtWhen, itemText } from './format.js';
import { $, S, sp } from './state.js';
import { db, collection, getDocs } from './backend.js';
import { run, toast, twoStep, view, backMore, sentToSecond, readFailed } from './shell.js';
import { waitOn, waitFor, threeOn, waitSay, isDay, today, addDays, dayOf, ASKED_HOW, WAIT_DAYS, NEWBORN_DAYS, MAX_NEW } from './waiting.js';
import { fileForUpload, askSure, askUndo, askText, undoneWhere, whyPick, wireWhy } from './todoitems.js';
import { reasonHtml, reasonEl } from './reasons.js';
import { extraTimeHtml, extraTimeWire } from './payers.js';
import { aloneOn, ownKnown } from './alone.js';
import { superOnly, stuckWarn } from './confirmby.js'; // 2.103.0: who confirms payments
import { noLineStop } from './claim.js'; // 2.104.0
import { payLinesAsk } from './paylines.js'; // 2.109.0
import { byHand, reverseHtml } from './reverseview.js'; // 2.104.0
import { offWhy } from './superwhy.js'; // the quick wins: why a fix is off
import { pickHtml, pickWire, topUpWhy } from './fixpick.js'; // tidier screens part 2: what is wrong first, one tool
import { backWay, backOff } from './bringback.js'; // 2.93.0: one Bring it back (Re-open or Restore)
import { autoTieHtml, autoTieWire, cashFeeHtml, cashFeeWire } from './autoties.js'; // 2.72.0: Tie certain lines automatically; 2.100.0: cash deposit fees
import { forMembersHtml, forMembersWire, claudeFold, claudeWire } from './formembers.js'; // 2.91.2: the member notice, help number and loading picture

/** The "Super admin" fold on the member page. */
export function superHtml(m, pays) {
  const list = pays.slice().sort((a, b) => (a.no < b.no ? 1 : -1));
  const opts = list.map((p) => `<option value="${esc(p.no)}">${esc(p.no)} · ${R(p.amount)} · ${esc(sc(p.status))}${p.paidOn ? ' · paid ' + esc(fmtDate(p.paidOn)) : ''}</option>`).join('');
  return `<details class="card fold fin" id="su-fold"><summary><h2>Super Admin</h2></summary>
    <p class="muted">Only a super admin sees this. Viewing is read only. Every fix needs a reason and goes in the log.</p>
    <button class="btn alt" type="button" id="su-view">View as ${esc(m.bp)} (Read Only)</button>
    ${askedHtml(m)}
    ${list.length ? `<h3 class="ch">Fix a Payment</h3>
    <label for="su-p">Payment</label><select id="su-p">${opts}</select>
    ${pickHtml(list[0].no)}
    <div data-fx="claude" hidden><button class="btn alt" type="button" id="su-ask" data-askclaude="payment" data-ref="${esc(list[0].no)}">Ask Claude to Fix This</button>
    <p class="muted">Claude reads it at its next run and answers in Approvals: a proposal two admins approve, or why it cannot.</p></div>
    <div data-fx="date" hidden><label for="su-d">Paid date</label><input id="su-d" type="date"><button class="btn alt" type="button" id="su-date">Save the Paid Date</button></div>
    <div data-fx="proof" hidden><label for="su-f">Proof (photo or PDF)</label><input id="su-f" type="file" accept="image/*,application/pdf"><button class="btn alt" type="button" id="su-proof">Add or Replace the Proof</button></div>
    <div data-fx="move" hidden><label for="su-to">Move its bank statement line to payment</label><input id="su-to" autocomplete="off" placeholder="e.g. P-0123"><button class="btn alt" type="button" id="su-move">Move the Bank Line</button>
    <p class="muted">Not another payment's line? Put it back: the tie is taken off, and the line can be tied again in Bank and app. No money moves.</p><button class="btn alt" type="button" id="su-lineback">Put the Bank Line Back</button></div>
    <div data-fx="undo" hidden><button class="btn bad" type="button" id="su-undo">Undo This Confirmed Payment</button><p class="muted offwhy" id="su-undo-why"></p><div id="su-rev" aria-live="polite"></div></div>
    <div data-fx="reopenClosed" hidden><p class="muted">Only when the payment paid a contribution that is closed now. It goes back to Payments to check: you set the right amount there, and the admin who approves this confirms it.</p>
    <button class="btn alt" type="button" id="su-reopen-closed">Undo &amp; Re-open for Correction</button><p class="muted offwhy" id="su-reopen-closed-why"></p></div>
    <div data-fx="topup" hidden><p class="muted">Its bank line shows another amount? More in the bank: a top-up of the difference. Less: the payment is set to what the bank shows. A different full admin confirms it.</p>
    <button class="btn alt" type="button" id="su-topup">Put the Amount Right</button><p class="muted offwhy" id="su-topup-why"></p></div>
    <div data-fx="back" hidden><p class="muted">Bring it back: a rejected or undone payment goes back to Payments to check (Re-open); one undone as the same money as another is restored, and a different full admin approves it. To restore, the bank line or the slip must show both amounts. If the app cannot see that, tick the box and write the slip's amount in the reason.</p>
    <label class="check"><input type="checkbox" id="su-full"><span>The slip shows the full amount</span></label>
    <button class="btn alt" type="button" id="su-back">Bring It Back</button><p class="muted offwhy" id="su-back-why"></p></div>
    <button class="link inl" type="button" id="su-all">Show All Tools</button>` : '<p class="muted">No payments to fix.</p>'}
  </details>`;
}

/**
 * "Fix the date a person was asked for" (2.21.1): the day the member asked, how, a proof note and a picture if there is one. Saved
 * as verified: the waiting period counts from that day when it is earlier than the day the person was added.
 */
function askedHtml(m) {
  const fam = (m.family || []).filter((p) => dayOf(p.addedAt));
  if (!fam.length) return '';
  const opts = fam.map((p) => `<option value="${esc(p.id)}">${esc(p.name)} · added ${esc(fmtDate(dayOf(p.addedAt)))}${p.askedOn ? ` · asked ${esc(fmtDate(p.askedOn))}${p.askedVerified ? ' (verified)' : ' (not verified)'}` : ''}</option>`).join('');
  return `<h3 class="ch">Fix the Date a Person Was Asked For</h3>
    <p class="muted">When the member asked before the day the person was added, and you have seen the proof. The waiting period then counts from that day (a day before the start of the waiting period: no wait). Never after the day added, never before ${esc(m.bp)} joined. Kept in the log with the old values.</p>
    <label for="sa-p">Person</label><select id="sa-p">${opts}</select>
    <p class="muted" id="sa-now"></p>
    <label for="sa-d">The day the member asked</label><input id="sa-d" type="date">
    <label for="sa-h">How</label><select id="sa-h">${ASKED_HOW.map((h) => `<option value="${esc(h)}">${esc(h)}</option>`).join('')}</select>
    <label for="sa-n">Proof (at least 10 letters)</label><input id="sa-n" autocomplete="off" maxlength="300" placeholder="e.g. WhatsApp to Admin A on 25 Nov at 09:14">
    <label for="sa-f">Picture of the proof (optional)</label><input id="sa-f" type="file" accept="image/*,application/pdf">
    <button class="btn alt" type="button" id="sa-go">Save as Verified</button>`;
}
/** The buttons of "Fix the date a person was asked for". */
function askedWire(m, again) {
  if (!$('sa-p')) return;
  const sel = () => (m.family || []).find((p) => p.id === $('sa-p').value) || {};
  const paint = () => {
    const p = sel(), w = waitFor(p, S.soc);
    $('sa-d').max = dayOf(p.addedAt); $('sa-d').value = p.askedOn || dayOf(p.addedAt);
    if (p.askedHow && ASKED_HOW.includes(p.askedHow)) $('sa-h').value = p.askedHow;
    $('sa-n').value = (p.askedProof && p.askedProof.note) || '';
    $('sa-now').textContent = `Counted from: ${w.asked ? `asked on ${fmtDate(w.counted)} (verified by super admin)` : `approved on ${fmtDate(w.listed)}`}${p.askedVerified ? `. Verified by ${p.askedVerified.by}, ${fmtWhen(p.askedVerified.at)}` : ''}.${w.back ? ` The member came back on ${fmtDate(w.back)}, so support starts on ${fmtDate(w.from)}.` : ''}`;
  };
  $('sa-p').onchange = paint; paint();
  $('sa-go').onclick = async () => {
    const p = sel(), note = $('sa-n').value.trim();
    if (!$('sa-d').value) return toast('Choose the day the member asked.', 'hint');
    if (note.length < 10) { toast('Write the proof (at least 10 letters).', 'hint'); return $('sa-n').focus(); }
    const d = { bp: m.bp, personId: p.id, askedOn: $('sa-d').value, askedHow: $('sa-h').value, note }; // as it is now, before the picture is made ready
    let file = null;
    if ($('sa-f').files[0]) { try { file = await fileForUpload($('sa-f').files[0]); } catch (e) { return toast(e); } }
    run('adminFixAsked', { ...d, ...(file ? { file } : {}) }, 'Saving…')
      .then((r) => { if (sentToSecond(r)) return again(); toast(`${r.name}: the waiting period counts from ${fmtDate(r.counted)}.${r.marked ? ` ${r.marked} open support ${r.marked === 1 ? 'request is' : 'requests are'} in the waiting period.` : ''}`, 'done'); again(); }, (e) => toast(e));
  };
}

/** Opens the member page in a new tab with a 30-minute, read-only session (the tab is opened first, so phones do not block it). */
async function viewAs(bp) {
  const w = window.open('', '_blank');
  try {
    const r = await run('adminViewAs', { bp }, 'Opening…');
    const base = r.url || new URL('../member', location.href).href; // the member site, or next to this one when testing
    const url = `${base}/#viewas=${encodeURIComponent(r.token)}`;
    if (w) { w.opener = null; w.location.href = url; } else location.assign(url);
    toast(`Viewing as ${r.bp} for ${r.minutes} minutes, read only. It is in the log.`, 'done');
  } catch (e) { if (w) w.close(); toast(e); }
}

/** Buttons of the fold. again: reload the member page. */
export function superWire(bp, pays, again, m = null) {
  $('su-view').onclick = () => viewAs(bp);
  if (m) askedWire(m, again);
  if (!$('su-p')) return;
  const fold = $('su-fold');
  const sel = () => pays.find((p) => p.no === $('su-p').value) || {};
  const why = () => $('su-r').value.trim();
  const need = () => { if (why().length >= 3) return true; toast('Say why (it is kept in the log).', 'hint'); reasonEl('su-r').focus(); return false; };
  const done = (msg) => (r) => { if (!sentToSecond(r)) toast(msg, 'done'); again(); };
  const named = pickWire($, $('su-fold')); // tidier screens part 2: the list shows only the chosen case's tool (fixpick.js)
  const topBtn = () => document.querySelector(`[data-topup="${sel().no}"]`); // members.js's own Top up button, with its own rules
  const paint = () => { const p = sel(); named(p.no); $('su-rev').innerHTML = ''; $('su-topup').disabled = !!topUpWhy(p, !!topBtn()); if ($('su-ask')) { $('su-ask').dataset.ref = p.no; $('su-ask').disabled = false; $('su-ask').textContent = 'Ask Claude to Fix This'; } $('su-d').value = p.paidOn || ''; $('su-back').disabled = !backWay(p); $('su-undo').disabled = p.status !== 'confirmed'; $('su-reopen-closed').disabled = p.status !== 'confirmed';
    $('su-full').disabled = backWay(p) !== 'restore';
    // The quick wins (26 Dec 2026): a greyed button says why, in one line under it (superwhy.js). 2.93.0: one Bring it back (bringback.js).
    const off = offWhy(p); [['su-back', backOff(p, { isSuper: true })], ['su-undo', off.undo], ['su-reopen-closed', off.reopenClosed], ['su-topup', topUpWhy(p, !!topBtn())]].forEach(([id, t]) => { const w = $(`${id}-why`); if (w) { w.textContent = $(id).disabled ? t : ''; w.hidden = !$(id).disabled; } }); };
  $('su-p').onchange = paint; paint();
  $('su-topup').onclick = () => { const b = topBtn(); if (b) b.click(); }; // the same ask as under the payment (topup.js): a different full admin confirms
  $('su-d').max = new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
  $('su-date').onclick = () => { if (!need()) return; const no = sel().no; run('adminFixPaidDate', { no, paidOn: $('su-d').value, reason: why() }, 'Saving…').then(done(`${no}: paid date corrected`), (e) => toast(e)); };
  $('su-proof').onclick = async () => {
    const f = $('su-f').files[0]; if (!f) return toast('Choose the proof first.', 'hint');
    if (!need()) return;
    const no = sel().no, reason = why(); // as it is now, before the picture is made ready
    let file; try { file = await fileForUpload(f); } catch (e) { return toast(e); }
    const send = (allowDup) => run('adminFixProof', { no, file, reason, ...(allowDup ? { allowDup: true } : {}) }, 'Saving…');
    let r; try { r = await send(false); } catch (e) {
      if (!/Possible duplicate/.test(e.message)) return toast(e);
      if (!(await askSure(`${e.message} Save it anyway?`, 'Save it anyway'))) return;
      try { r = await send(true); } catch (e2) { return toast(e2); }
    }
    done(`${no}: proof saved`)(r);
  };
  $('su-move').onclick = () => {
    const n = $('su-to').value.replace(/\D/g, ''), to = n ? 'P-' + n.padStart(4, '0') : '';
    if (!to) return toast('Type the payment number, for example P-0123.', 'hint');
    if (!need()) return;
    run('adminMoveBankLine', { from: sel().no, to, reason: why() }, 'Moving…').then((r) => done(`${r.moved} bank line${r.moved === 1 ? '' : 's'} moved to ${to}`)(r), (e) => toast(e));
  };
  // 2.99.4: Put back for a line that is in no group of This statement (a person tied it and the amounts agree). It says every payment on it.
  $('su-lineback').onclick = () => {
    const no = sel().no;
    // 2.109.0: on two lines, the admin picks which one (paylines.js; before, it only said to do it in Bank and app).
    payLinesAsk(no, () => again());
  };
  // 2.93.0 (fewer money tools): one "Bring it back": Re-open (rejected, or undone for another reason) or Restore (undone as a double).
  $('su-back').onclick = (ev) => {
    if (!need()) return;
    const p = sel(), no = p.no;
    if (backWay(p) === 'reopen') return twoStep(ev.target, () => run('adminReopenPayment', { no, reason: why() }, 'Saving…').then(done(`${no} is back in Payments to check. A different admin confirms it.`), (e) => toast(e)));
    return restoreNow(no);
  };
  // 2.104.0: the usual undo leaves it to be done by hand: what a full reverse would do (nothing is saved).
  const showReverse = async (no) => {
    let d; try { d = await run('adminReversePreview', { no }, 'Checking…'); } catch (e) { return toast(e); }
    if (!fold.isConnected || sel().no !== no) return; // another member, or another payment, meanwhile
    const box = $('su-rev'); box.innerHTML = reverseHtml(d, whyPick());
    if (!$('su-rev-go')) return;
    const memberWhy = wireWhy(box);
    $('su-rev-go').onclick = () => {
      if (!need()) return;
      if (!memberWhy()) { toast('Choose why. The member reads it.', 'hint'); return box.querySelector('#ask-w').focus(); }
      twoStep($('su-rev-go'), () => run('adminReversePayment', { no, reason: why(), memberWhy: memberWhy() }, 'Sending…').then((r) => { sentToSecond(r); again(); }, (e) => toast(e)));
    };
  };
  $('su-undo').onclick = async () => {
    if (!need()) return;
    const no = sel().no, reason = why();
    $('su-rev').innerHTML = ''; let r; try { r = await run('adminUndoPayment', { no, dryRun: true }, 'Checking…'); } catch (e) { return byHand(e.message) ? showReverse(no) : toast(e); }
    const got = await askUndo(no, r, { reason }); if (!got) return;
    let file = null;
    if (got.file) { try { file = await fileForUpload(got.file); } catch (e) { return toast(e); } }
    run('adminUndoPayment', { no, reason: got.reason, file, ...(got.again ? { again: true } : { memberWhy: got.memberWhy, ...(got.sameAs ? { sameAs: got.sameAs } : {}) }) }, 'Undoing…')
      .then((res) => { if (sentToSecond(res)) return again(); toast(`${undoneWhere(no, res)}${(res.owes || []).length ? ` · ${r.bp} owes ${res.owes.join(', ')} again` : ''}`, 'done'); again(); }, (e) => toast(e));
  };
  $('su-reopen-closed').onclick = async () => {
    if (!need()) return;
    const no = sel().no;
    let d;
    try { d = (await run('adminUndoClosedPayment', { no, reopen: true, dryRun: true }, 'Checking…')).dry || {}; } catch (e) { return toast(e); }
    let verifiedBefore = null, partRows = d.needsParts || [], error = d.error || '';
    while (partRows.length) {
      verifiedBefore = await askVerifiedParts(no, partRows, verifiedBefore, error);
      if (!verifiedBefore) return;
      try {
        d = (await run('adminUndoClosedPayment', { no, reopen: true, dryRun: true, partBefore: verifiedBefore }, 'Checking amounts…')).dry || {};
      } catch (e) { return toast(e); }
      error = d.error || '';
      if (!error) partRows = d.needsParts || [];
    }
    if (d.error) return toast(d.error, 'problem');
    const closed = (d.closed || []).join(', ') || 'closed contributions';
    const prior = Object.entries(d.before || {}).map(([id, amount]) => `${id} ${R(amount)}`).join(', ');
    const reason = await askText(`Undo and re-open ${no}?`, {
      label: `${R(d.amount)} is removed from the money record. ${closed} is owed again (credit becomes ${R(d.credit || 0)}). Earlier amounts used: ${prior || 'none'}. It will return to Payments to check so the amount can be corrected from the slip; you correct it, and the admin who approves this confirms it. Why? (kept in the log)`,
      value: why(),
      reasons: 'superFix',
      ok: 'Send for approval',
      danger: true,
    });
    if (reason == null) return;
    run('adminUndoClosedPayment', { no, reason, reopen: true, ...(verifiedBefore ? { partBefore: verifiedBefore } : {}) }, 'Sending…')
      .then((res) => { if (!sentToSecond(res)) toast(`${no} will return to Payments to check\nAfter approval. Correct the amount from the slip before a different admin confirms it.`, 'sent'); again(); }, (e) => toast(e));
  };
  const restoreNow = async (no) => {
    const args = { no, reason: why(), slipShowsAll: $('su-full').checked };
    let r; try { r = await run('adminRestorePayment', { ...args, dryRun: true }, 'Checking…'); } catch (e) { return toast(e); }
    if (r.dry.proof.error) { toast(r.dry.proof.error, 'problem'); return (r.dry.proof.needsTick && !args.slipShowsAll ? $('su-full') : reasonEl('su-r')).focus(); }
    if (!(await askRestore(r.dry))) return;
    if (r.dry.noLine) { const w = await askNoLine(r.dry); if (w == null) return; args.noLineWhy = w; }
    run('adminRestorePayment', args, 'Sending…').then((res) => { if (!sentToSecond(res)) toast(`${no} restored`, 'done'); again(); }, (e) => toast(e));
  };
}

/** One hold, in words: void, ends at a time, or stays. */
const holdLine = (h) => `${h.current ? 'Current hold' : 'Past hold'} for ${[h.callId, ...(h.also || [])].join(' and ')}: ${h.how === 'void' ? 'void (paid in time)' : h.how === 'ends' ? `ends ${fmtWhen(h.until)}` : h.how === 'back' ? `put back, ends ${fmtWhen(h.until)}` : 'stays on hold'}${h.chain && h.why ? ` (checked with all the member's payments: ${h.why})` : ''}`;
/** Before a restore is sent (2.37.0): what it pays, the credit, the holds and the proof. Resolves to true (send) or false. 2.58.0: also from Bank vs app. */
export function askRestore(d) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const box = document.createElement('div'); box.id = 'ask';
    const pays = d.paid.concat(d.byCredit || []);
    box.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Restore ${esc(d.no)}?</h2>
      <p>${R(d.amount)} is confirmed again as it reached the app on ${esc(fmtWhen(d.receivedAt))}${d.paidOn ? ` (paid ${esc(fmtDate(d.paidOn))})` : ''}. ${esc(d.pair)} stays as it is.</p>
      <p><b>Pays:</b> ${pays.length ? esc(pays.map(itemText).join(', ')) : 'nothing owed now'}${d.credit > 0 ? `. ${R(d.credit)} goes to credit (paid ahead)` : ''}. Credit after: ${R(d.creditNow)}.</p>
      <p><b>Holds:</b> ${d.holds.length ? d.holds.map((h) => esc(holdLine(h))).join('<br>') : 'no change'}</p>
      <p><b>Proof:</b> ${esc(d.proof.words)}</p>
      <p class="muted">A different full admin approves it in Approvals. Nothing changes until they do. A payment is restored only once.</p>
      <button type="button" class="btn" id="ask-ok">Send for approval</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(box);
    const done = (v) => { box.remove(); resolve(v); };
    box.querySelector('#ask-ok').onclick = () => done(true); box.querySelector('#ask-no').onclick = () => done(false);
  });
}

/** 2.104.0: a restore the slip alone shows, on days a saved statement covers: why there is no bank line. Resolves to the words, or null. */
export async function askNoLine(d) {
  const w = await askText(`No bank line for ${d.no}: say why`, { label: `${d.noLine} At least 10 letters (kept on the payment and in the log)`, ok: 'Send for approval' });
  if (w == null) return null;
  const bad = noLineStop(w); if (bad) { toast(`${bad} Nothing was sent.`, 'hint'); return null; }
  return w.trim();
}

/** Ask for the earlier part amounts that must be checked before a closed-payment undo can be previewed. */
function askVerifiedParts(no, needsParts, values = {}, error = '') {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const box = document.createElement('div'); box.id = 'ask';
    const rows = needsParts.map(({ id, full }, i) => `<label for="ask-part-${i}">Already paid on ${esc(id)} before ${esc(no)} <span class="muted">(full amount ${R(full)})</span></label>
      <input id="ask-part-${i}" data-part="${esc(id)}" type="number" min="0" max="${esc(full)}" step="0.01" value="${values[id] == null ? '' : esc(values[id])}" inputmode="decimal" required>`).join('');
    box.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t">
      <h2 id="ask-t">Check earlier part payments</h2>
      <p>Use earlier confirmed payments to verify what was already paid toward each contribution before ${esc(no)}. Enter 0 if there was no earlier part. These amounts determine what remains owing.</p>
      ${error ? `<p class="msg err" role="alert">${esc(error)}</p>` : ''}
      ${rows}
      <p class="msg err" id="ask-parts-error" role="alert"></p>
      <button type="button" class="btn" id="ask-ok">Check amounts</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(box);
    const done = (v) => { box.remove(); resolve(v); };
    box.querySelector('#ask-no').onclick = () => done(null);
    box.querySelector('#ask-ok').onclick = () => {
      const inputs = [...box.querySelectorAll('[data-part]')], out = {};
      for (const input of inputs) {
        const id = input.dataset.part, full = Number(needsParts.find((p) => p.id === id)?.full || 0);
        const value = input.value.trim() === '' ? NaN : Number(input.value);
        if (!Number.isFinite(value) || value < 0 || value >= full) {
          box.querySelector('#ask-parts-error').textContent = `Enter an amount from R0 up to (but not including) ${R(full)} for ${id}.`;
          input.focus();
          return;
        }
        out[id] = Math.round(value * 100) / 100;
      }
      done(out);
    };
    const first = box.querySelector('[data-part]'); if (first) first.focus();
  });
}

/** 2.54.0: the boost pot, off until a super admin records how members voted (pot.js). */
function potSetHtml() {
  const on = !!((S.soc.pot || {}).on);
  return `<details class="card fold" id="ss-pot"><summary><span class="fold-t"><h2>Boost pot</h2><small class="muted">${on ? 'On' : 'Off: members vote first'}</small></span></summary>
    <p class="muted">${on ? 'Its money is on the Money ledger.' : 'Switch it on only after members were told 14 days before and voted yes.'}</p>
    <label for="po-w">${on ? 'Why switch it off (kept in the log)' : 'When and how members voted (kept in the log)'}</label><input id="po-w" maxlength="200" autocomplete="off" placeholder="${on ? '' : 'e.g. WhatsApp poll, 5 to 12 January: 140 yes, 9 no'}">
    <p class="msg err" id="po-e" role="alert"></p><button class="btn ${on ? 'alt bad' : ''}" type="button" id="po-go">${on ? 'Switch off' : 'Switch on'}</button>
    <details><summary>How this works</summary><p>The pot starts at R0. It never uses the society fund or joining fees. It fills with contributions above what a family receives, and R5 a member chooses to add when paying.</p>
    <p>When collection has ended and a family's support is less than ${esc(R(Number(S.soc.payout || 15000)))}, a full admin can add from the pot: at most R1,000 and never more than half of it, once it holds R1,000. Late contributions then repay the pot first. The payment still needs the usual approvals.</p>
    <p>It helps a little. It does not promise a family the full amount, and nobody is paid back. Members never see the amounts.</p></details></details>`;
}
function potSetWire() {
  const on = !!((S.soc.pot || {}).on);
  $('po-go').onclick = (ev) => {
    const why = $('po-w').value.trim();
    if (why.length < (on ? 3 : 10)) { $('po-e').textContent = on ? 'Say why (it is kept in the log).' : 'Say when and how the members voted (at least 10 letters).'; $('po-w').focus(); return; }
    twoStep(ev.target, () => run('adminPot', { op: on ? 'off' : 'on', why }, 'Saving…').then((r) => { S.soc.pot = { on: r.on }; toast(r.on ? 'The boost pot is on.' : 'The boost pot is off.', 'done'); societyView(); }, (e) => { $('po-e').textContent = e.message; }));
  };
}

/**
 * 2.55.0: help to finish (boost.js), apart from the boost pot. Off until a super admin switches it on, writing down when and how the
 * members voted. Switching it off pauses any that are open; what was given stays with the families and is still given back.
 */
function boostSetHtml() {
  const on = !!((S.soc.boost || {}).on);
  return `<details class="card fold" id="ss-boost"><summary><span class="fold-t"><h2>Help to finish</h2><small class="muted">${on ? 'On' : 'Off: members vote first'}</small></span></summary>
    <p class="muted">${on ? 'A full admin starts it on a support request.' : 'Switch it on only after members were told and voted yes.'} It is not the boost pot.</p>
    <label for="bo-w">${on ? 'Why switch it off (kept in the log)' : 'When and how members voted (kept in the log)'}</label><input id="bo-w" maxlength="200" autocomplete="off" placeholder="${on ? '' : 'e.g. WhatsApp poll, 5 to 12 January: 140 yes, 9 no'}">
    <p class="msg err" id="bo-e" role="alert"></p><button class="btn ${on ? 'alt bad' : ''}" type="button" id="bo-go">${on ? 'Switch off' : 'Switch on'}</button>
    <details><summary>How this works</summary><p>When a contribution has ended below ${esc(R(Number(S.soc.payout || 15000)))}, a full admin can ask members to help the family reach it. The app works out the amount: what is missing shared by the active members not on hold, rounded up to R5, at most R30, and at most R50 in any 30 days. Once per death.</p>
    <p>It is each member's choice: never owed, never a hold. Members add it to a payment, or use money paid ahead. It stops when the family can receive ${esc(R(Number(S.soc.payout || 15000)))} or after 7 days.</p>
    <p>Late contributions for that death go to the family first, while it can still be paid, until it has R15,000. Then, or once the family has had its last payment, they are given back to the helpers as money paid ahead, in proportion, up to what each gave. After 90 days the rest is written off. It is never promised in full. A family gets help to finish or help from the boost pot, never both.</p></details></details>`;
}
function boostSetWire() {
  const on = !!((S.soc.boost || {}).on);
  $('bo-go').onclick = (ev) => {
    const why = $('bo-w').value.trim();
    if (why.length < (on ? 3 : 10)) { $('bo-e').textContent = on ? 'Say why (it is kept in the log).' : 'Say when and how the members voted (at least 10 letters).'; $('bo-w').focus(); return; }
    twoStep(ev.target, () => run('adminBoost', { op: on ? 'off' : 'on', why }, 'Saving…').then((r) => { S.soc.boost = { on: r.on }; toast(r.on ? 'Help to finish is on.' : 'Help to finish is off.', 'done'); societyView(); }, (e) => { $('bo-e').textContent = e.message; }));
  };
}

/**
 * 2.55.8: early help (early.js, earlyrules.js). Money members paid before Help to finish was switched on, meant for families whose
 * contribution came in short. A super admin marks part of a payment (Check, then Send for approval with why); a different full admin
 * approves it in To do. The list of payments that look like early help is only a suggestion (R40 since 21 December): look at each.
 */
function earlySetHtml(e) {
  const t = e.totals || {}, fams = (e.families || []).map((f) => f.callId).join(', ');
  const sug = (e.suggest || []).map((p) => `<div class="urow"><span><b>${esc(p.no)}</b> · ${esc(p.bp)} · ${R(p.amount)}<br><span class="muted">${p.status === 'to-check' ? 'Waiting for a check' : `Confirmed · ${R(p.credit)} paid ahead now`}${p.paidOn ? ` · paid ${esc(fmtDate(p.paidOn))}` : ''}${p.note ? `<br>${esc(p.note)}` : ''}</span></span>${p.waiting ? `<span class="apchip wait">${esc(`Done · ${p.waiting.no} asked by ${p.waiting.you ? 'you' : p.waiting.by || 'an admin'}, waiting for a second admin`)}</span>` : `<button class="mini" type="button" data-early="${esc(p.no)}" data-amt="${Math.min(p.keep, p.amount)}">Mark</button>`}</div>`).join('');
  const kept = (e.marks || []).filter((x) => x.left > 0), waits = e.waiting || [];
  const keptRow = (x) => `<div class="urow"><span><b>${esc(x.bp)}</b> · ${esc(x.pay)} · ${R(x.left)} kept${x.gave ? ` (${R(x.gave)} given)` : ''}<br><span class="muted">${x.fams.length ? `For ${esc(x.fams.join(', '))}` : 'For any family'} · since ${esc(fmtDate(x.at))} · ${esc(x.by)}${x.approvedBy ? `, approved by ${esc(x.approvedBy)}` : ''}</span></span><button class="mini alt" type="button" data-eback="${esc(x.bp)}|${esc(x.pay)}">Give back</button></div>`;
  const waitRow = (x) => `<div class="urow"><span><b>${esc(x.bp)}</b> · ${esc(x.no)} · ${R(x.amount)} to keep when it is confirmed<br><span class="muted">${x.fams.length ? `For ${esc(x.fams.join(', '))}` : 'For any family'} · ${esc(x.by)}${x.approvedBy ? `, approved by ${esc(x.approvedBy)}` : ''}</span></span><button class="mini alt" type="button" data-eback="${esc(x.bp)}|${esc(x.no)}">Do not keep</button></div>`;
  return `<details class="card fold" id="ss-early"><summary><span class="fold-t"><h2>Early help</h2><small class="muted">${t.members ? `${R(t.kept)} kept for ${t.members} ${t.members === 1 ? 'member' : 'members'}` : 'Nothing kept'}</small></span></summary>
    <p class="muted">Money some members paid before Help to finish was switched on, meant for the families whose contribution came in short. Marked money is kept apart: it never pays contributions. When Help to finish starts for a family, each such member's ask is taken from it. What is not needed goes back to money paid ahead: once every family it was for had its help, or ${e.days} days after Help to finish is on. A different full admin approves each mark and each give back.</p>
    ${t.given || t.back ? `<p class="muted">Given to families from it so far: ${R(t.given)}. Back to money paid ahead: ${R(t.back)}.</p>` : ''}
    <h3 class="ch">Payments that look like early help</h3><p class="muted">R40, or a contribution and R40, since 21 December, and payments with help to finish that leave money over (only that part can be marked). Only a suggestion: check what the member said first.</p>${sug || '<p class="muted">None left to look at.</p>'}
    <h3 class="ch">Mark a payment</h3>
    <label for="ea-p">Payment number</label><input id="ea-p" autocomplete="off" placeholder="e.g. P-0123">
    <label for="ea-a">Amount to keep (R, at most ${R(e.most)})</label><input id="ea-a" inputmode="numeric" value="${esc(String(e.amount))}">
    <label for="ea-f">For which families (contribution numbers; empty: any family)</label><input id="ea-f" autocomplete="off" value="${esc(fams)}">
    ${reasonHtml('ea-r', 'earlyMark', { label: 'Why (kept in the log)', attrs: 'maxlength="160"' })}
    <p class="msg err" id="ea-e" role="alert"></p><div id="ea-dry"></div><button class="btn alt" type="button" id="ea-check">Check</button>
    ${kept.length || waits.length ? `<h3 class="ch">Kept now</h3>${waits.map(waitRow).join('')}${kept.map(keptRow).join('')}
    ${reasonHtml('eb-r', 'earlyBack', { label: 'Why give it back (kept in the log)', attrs: 'maxlength="160"' })}<p class="msg err" id="eb-e" role="alert"></p>` : ''}</details>`;
}
function earlySetWire(e) {
  const err = (id) => (x) => { $(id).textContent = x.message; };
  document.querySelectorAll('[data-early]').forEach((b) => { b.onclick = () => { $('ea-p').value = b.dataset.early; $('ea-a').value = b.dataset.amt; $('ea-dry').innerHTML = ''; $('ea-p').scrollIntoView({ block: 'center' }); }; });
  const form = () => ({ no: $('ea-p').value.trim().toUpperCase(), amount: Number($('ea-a').value), fams: $('ea-f').value, why: $('ea-r').value.trim() });
  $('ea-check').onclick = () => run('adminEarly', { op: 'check', ...form() }, 'Checking…').then((r) => {
    const d = r.dry;
    $('ea-e').textContent = '';
    $('ea-dry').innerHTML = `<p class="msg ok">${esc(`${d.no} · ${d.bp}: ${d.status === 'confirmed' ? `${R(d.amount)} leaves money paid ahead (${R(d.credit)} now, ${R(d.after)} after) and is kept for Help to finish` : `${R(d.amount)} will be kept for Help to finish when the payment is confirmed`}${d.fams.length ? `, for ${d.fams.join(', ')}` : ', for any family'}. Nothing is saved yet.`)}</p><button class="btn" type="button" id="ea-ask">Send for approval</button>`;
    $('ea-ask').onclick = () => {
      if (form().why.length < 3) { $('ea-e').textContent = 'Say why (it is kept in the log).'; return; }
      run('adminEarly', { op: 'ask', ...form() }, 'Saving…').then((x) => { sentToSecond(x); societyView(); }, err('ea-e'));
    };
  }, err('ea-e'));
  document.querySelectorAll('[data-eback]').forEach((b) => {
    b.onclick = () => {
      const [bp, pay] = b.dataset.eback.split('|'), why = $('eb-r') ? $('eb-r').value.trim() : '';
      if (why.length < 3) { $('eb-e').textContent = 'Choose why first (it is kept in the log).'; return; }
      twoStep(b, () => run('adminEarly', { op: 'back', bp, pay, why }, 'Saving…').then((x) => { sentToSecond(x); societyView(); }, err('eb-e')));
    };
  });
}
async function paintEarlySet() {
  const box = $('ss-early-box'); if (!box) return;
  let e = null; try { e = await run('adminEarly', { op: 'see' }, false); } catch { return; }
  if (!$('ss-early-box') || !e) return;
  box.innerHTML = earlySetHtml(e); earlySetWire(e);
}

/* ---------- 2.89.0: Super admin confirms alone (alone.js; the server's adminSetSuperAlone) ---------- */
// It cannot be switched on, and does nothing for a super admin, until the app knows their own membership: their BP number (the same call as
// Admins and PINs, adminSetAdmin), or a tick that they are not a member (kept and logged). The server checks both again.
const aloneState = () => (!aloneOn(S.soc) ? 'Off: always two different full admins' : ownKnown(S.me) ? 'On: a super admin confirms alone' : 'On, but not for you yet: your own BP number is missing');
/** Their own membership, and the ways to fill it in: the society owner saves it here, another super admin asks the owner. */
function aloneOwnHtml() {
  if (S.me.bp) return `<p class="muted">Your own membership: <b>${esc(S.me.bp)}</b>. You never confirm anything about it.</p>`;
  return `<p class="msg warn">Your own BP number is not filled in, so the app cannot stop you from confirming something about your own membership. Fill it in, or tick that you are not a member. Without one of the two this cannot be switched on.</p>
    ${S.me.owner ? '<label for="sa-bp">Your own BP number</label><input id="sa-bp" inputmode="numeric" autocomplete="off" placeholder="For example BP-0012"><button class="btn alt" type="button" id="sa-bpgo">Save my BP number</button>' : '<p class="muted">The society owner fills it in under Admins and PINs.</p>'}
    <label class="check"><input type="checkbox" id="sa-nm"><span>I am not a member of this society (kept in the log)</span></label>`;
}
function aloneHtml(open = false) {
  const on = aloneOn(S.soc), set = (S.soc && S.soc.superAlone) || null;
  return `<details class="card fold" id="ss-alone"${open ? ' open' : ''}><summary><span class="fold-t"><h2>Super admin confirms alone</h2><small class="muted">${aloneState()}</small></span></summary>
    <p>While this is on, a super admin can confirm money and app work alone. Everyone else still needs two different full admins. Switch it off when everything is clean.</p>
    ${on && superOnly(S.soc) ? '<p class="msg infonote">Only super admins confirm payments right now. With this off, a payment one super admin recorded needs another super admin (a deputy) to confirm it.</p>' : ''}
    ${aloneOwnHtml()}
    <label for="sa-on">Super admin confirms alone</label><select id="sa-on"><option value="1"${on ? ' selected' : ''}>On</option><option value="0"${on ? '' : ' selected'}>Off</option></select>
    <label for="sa-w">Why (kept in the log)</label><input id="sa-w" maxlength="160" autocomplete="off" placeholder="e.g. While we balance the records">
    <p class="msg err" id="sa-e" role="alert"></p><button class="btn alt" type="button" id="sa-go">Save</button>
    <details><summary>How this works</summary><p>It covers payments to check (also top-ups and payments you recorded), Claude's proposals, everything else in Approvals, payments recorded twice, fixes waiting for a second admin, cellphone changes, other money in or out, and paying back the credit of a member who left. On To do, a payment recorded twice is undone in one press (you see what changes first). Everywhere else you accept or ask first, then open and confirm. Each one is kept in the log as "confirmed alone by a super admin".</p>
    <p>Always two people, also while it is on: approving and paying a family, death reports and name holds, changes to family lists, the next of kin taking over, paying a family more than the bank has shown, stopping an approved request, who is an admin, and Claude's "seen in the bank" marks (who accepted one, and the admin Claude works for, never confirm it). Nobody confirms anything about their own membership.</p>
    ${set && set.by ? `<p>Last changed by ${esc(set.by)}${set.at ? `, ${esc(fmtWhen(set.at))}` : ''}${set.why ? `. Why: ${esc(set.why)}` : ''}.</p>` : ''}</details></details>`;
}
function aloneWire() {
  if (!$('sa-go')) return;
  const err = (t) => { $('sa-e').textContent = t; }, again = () => { $('ss-alone').outerHTML = aloneHtml(true); aloneWire(); };
  if ($('sa-bpgo')) $('sa-bpgo').onclick = () => {
    const bp = $('sa-bp').value.trim();
    if (!bp) { err('Type your own BP number.'); $('sa-bp').focus(); return; }
    run('adminSetAdmin', { email: S.me.email, name: S.me.name, role: 'full', bp }, 'Saving…').then((r) => { S.me.bp = r.bp || ''; S.me.notMember = false; S.approvals = null; toast('Saved', 'done'); again(); }, (e) => err(e.message));
  };
  $('sa-go').onclick = () => {
    const on = $('sa-on').value === '1', reason = $('sa-w').value.trim(), notMember = on && !!($('sa-nm') && $('sa-nm').checked);
    if (on && !S.me.bp && !notMember) return err('Fill in your own BP number first, or tick that you are not a member of this society.');
    if (on && reason.length < 3) { err('Say why (it is kept in the log).'); $('sa-w').focus(); return; }
    run('adminSetSuperAlone', { on, reason, ...(notMember ? { notMember } : {}) }, 'Saving…').then(() => {
      if (on !== aloneOn(S.soc)) S.soc.superAlone = { on, by: S.me.name || '', at: new Date(), why: reason };
      if (notMember) S.me.notMember = true;
      S.approvals = null; toast('Saved', 'done'); again();
      const cb = $('ss-confirm'); if (cb) { cb.outerHTML = confirmByHtml(cb.open); confirmByWire(); } // 2.103.0: its warning depends on this
    }, (e) => err(e.message));
  };
}
/* ---------- 2.103.0: Who confirms payments (confirmby.js; the server's adminSetConfirmBy) ---------- */
const confirmState = () => (superOnly(S.soc) ? 'For now only a super admin' : 'Any full admin, not the one who recorded it');
function confirmByHtml(open = false) {
  const on = superOnly(S.soc), set = (S.soc && S.soc.confirmBySet) || null;
  return `<details class="card fold" id="ss-confirm"${open ? ' open' : ''}><summary><span class="fold-t"><h2>Who confirms payments</h2><small class="muted">${confirmState()}</small></span></summary>
    <p>Choose "Only a super admin" while the records are being put right. Other full admins can still record and reject payments. Switch it back when everything is clean.</p>
    <div id="cb-warn" role="status"></div>
    <label for="cb-to">Who confirms payments</label><select id="cb-to"><option value="two"${on ? '' : ' selected'}>Any full admin, not the one who recorded it</option><option value="super"${on ? ' selected' : ''}>Only a super admin, for now</option></select>
    <label for="cb-w">Why (kept in the log)</label><input id="cb-w" maxlength="160" autocomplete="off" placeholder="e.g. While we fix the records">
    <p class="msg err" id="cb-e" role="alert"></p><button class="btn alt" type="button" id="cb-go">Save</button>
    <details><summary>How this works</summary><p>It covers every payment and top-up that becomes confirmed: on To do, "Confirm the payments on the statement", Approvals, and bringing back a payment that was undone by mistake.</p>
    <p>It does not cover other work, which any full admin still does with a second admin as before: Claude's proposals (they change money that already counts), other fixes, "seen in the bank" marks, cash batches, and other money in or out.</p>
    <p>Families are never slowed by it: death reports, name holds, family lists, and approving and paying a family stay as they are.</p>
    <p>Super admins keep every other rule: never their own membership, and never a payment they recorded, unless "Super admin confirms alone" is on.</p>
    ${set && set.by ? `<p>Last changed by ${esc(set.by)}${set.at ? `, ${esc(fmtWhen(set.at))}` : ''}${set.why ? `. Why: ${esc(set.why)}` : ''}.</p>` : ''}</details></details>`;
}
function confirmByWire() {
  const box = $('ss-confirm');
  if (!box) return;
  const err = (t) => { $('cb-e').textContent = t; };
  // Before it is switched on (and while it is on): what nobody could confirm, from the admins as they are now. The server checks it again.
  const read = async () => {
    if (!box.open || box.dataset.done) return;
    box.dataset.done = '1';
    try {
      const warn = stuckWarn(S.soc, (await getDocs(collection(db, sp() + '/admins'))).docs.map((d) => d.data()));
      if ($('cb-warn')) $('cb-warn').innerHTML = warn ? `<p class="msg warn">${esc(warn)}</p>${superOnly(S.soc) ? '' : '<label class="check"><input type="checkbox" id="cb-known"><span>I know this. Switch it on anyway</span></label>'}` : '';
    } catch (e) { box.dataset.done = ''; readFailed($('cb-warn'), e, read); }
  };
  box.addEventListener('toggle', read); read();
  $('cb-go').onclick = () => {
    const to = $('cb-to').value, reason = $('cb-w').value.trim(), known = !!($('cb-known') && $('cb-known').checked);
    if (to === 'super' && $('cb-known') && !known) return err('Read the warning above and tick that you know it, or make a deputy first.');
    if (to === 'super' && reason.length < 3) { err('Say why (it is kept in the log).'); $('cb-w').focus(); return; }
    run('adminSetConfirmBy', { to, reason, ...(known ? { known } : {}) }, 'Saving…').then(() => {
      S.soc.confirmBy = to; S.soc.confirmBySet = { by: S.me.name || '', at: new Date(), why: reason };
      S.approvals = null; toast('Saved', 'done'); box.outerHTML = confirmByHtml(true); confirmByWire();
    }, (e) => { err(e.message); box.dataset.done = ''; read(); });
  };
}
/** The owner's start date for the waiting period (30 November 2026, when the rule was agreed): suggested, never saved by itself. */
const SUGGESTED_START = '2026-11-30';
/** The owner's date for three months (28 December 2026): suggested while it is still today or later, never saved by itself. */
const SUGGESTED_THREE = '2027-01-01';
/**
 * 2.115.0: the day the waiting period becomes three months (society.wait3From), under the start date. Only while the waiting period is
 * on. Today or later; once that day has come it cannot be changed (the server checks both, also when it is approved).
 */
function threeHtml() {
  if (!waitOn(S.soc)) return '';
  const cur = isDay(S.soc.wait3From) ? S.soc.wait3From : '', set = S.soc.wait3Set || null, now = today(), hint = !cur && SUGGESTED_THREE >= now;
  const last = set ? `<p class="muted">Last changed by ${esc(set.by)}, ${esc(fmtWhen(set.at))}${set.was ? ` (it was ${esc(fmtDate(set.was))})` : ''}.</p>` : '';
  if (cur && cur <= now) return `<h3 class="ch">Three months instead of ${WAIT_DAYS} days</h3><p class="msg ok">Three months since ${esc(fmtDate(cur))}. People have been told their dates, so this cannot be changed.</p>${last}`;
  return `<h3 class="ch">Three months instead of ${WAIT_DAYS} days</h3>
    <p class="muted">${cur ? `Three months from ${esc(fmtDate(cur))}.` : `Not set: everyone waits ${WAIT_DAYS} days.`}</p>
    <label for="w3-d">Three months from</label><input id="w3-d" type="date" min="${now}" max="${addDays(now, 365)}" value="${esc(cur || (hint ? SUGGESTED_THREE : ''))}">
    ${hint ? `<p class="muted">Suggested: ${esc(fmtDate(SUGGESTED_THREE))}. It is not saved until you tap Save and a second admin approves.</p>` : ''}
    <label for="w3-r">Why (kept in the log)</label><input id="w3-r" maxlength="200" placeholder="e.g. The date members were told">
    <p class="muted">For people added to a family list, new members, members who come back and the same person on a second list, on or after this day. Everyone from before it keeps ${WAIT_DAYS} days. An addition counts from the day it is approved, so approve the ones waiting in To do before this day.</p>
    <p class="muted">Best approved the day before: anyone already added on the day itself is told a new, later date. A different full admin approves it${aloneOn(S.soc) ? ' (or a super admin alone, while that is on)' : ''}, at the latest on this day. Once the day has come it cannot be changed.</p>
    <p class="msg err" id="w3-e" role="alert"></p><button class="btn" type="button" id="w3-go">Save</button>${cur ? `<button class="btn alt bad" type="button" id="w3-off">Clear (stay on ${WAIT_DAYS} days)</button>` : ''}${last}`;
}
function threeWire() {
  if (!$('w3-go')) return;
  const cur = S.soc.wait3From || null, err = (m) => { $('w3-e').textContent = m; };
  const save = (d) => run('adminSetWait3From', { wait3From: d, reason: $('w3-r').value.trim() }, 'Saving…').then((r) => {
    if (sentToSecond(r)) return err('');
    S.soc.wait3From = r.wait3From; S.soc.wait3Set = { by: S.me.name || '', at: new Date(), was: cur };
    toast(r.wait3From ? `Saved. Three months from ${fmtDate(r.wait3From)}.` : `Cleared. Everyone waits ${WAIT_DAYS} days.`, 'done'); societyView();
  }, (e) => err(e.message));
  const why = () => { if ($('w3-r').value.trim().length >= 3) return true; err('Say why (it is kept in the log).'); $('w3-r').focus(); return false; };
  $('w3-go').onclick = () => { const d = $('w3-d').value; if (!d) return err('Choose a date.'); if (why()) save(d); };
  if ($('w3-off')) $('w3-off').onclick = (ev) => { if (why()) twoStep(ev.target, () => save('')); };
}
/**
 * More > Society settings (2.32.0, super admins only): the waiting period and extra time on one page.
 * Waiting period (2.21.0): the day it starts (society.waitFrom). Until a super admin saves it, nothing waits. Saving checks the open
 * support requests again: one with a death in the waiting period is marked on To do and cannot be approved (requests already
 * approved, paid or closed are never touched). Extra time (2.26.0, was in Repair tools): on or off, and the most days (payers.js).
 */
export function societyView() {
  const cur = waitOn(S.soc), set = S.soc.waitSet || null;
  view(`<section>${backMore()}<h1>Society settings</h1>${forMembersHtml()}
    <details class="card fold" id="ss-wait"><summary><span class="fold-t"><h2>Waiting period</h2><small class="muted">${cur ? `On from ${esc(fmtDate(cur))}, ${esc(waitSay(S.soc, Date.now(), fmtDate))}` : 'Off: nobody waits'}</small></span></summary>
    <label for="wf-d">Start date</label><input id="wf-d" type="date" value="${esc(cur || SUGGESTED_START)}">
    ${cur ? '' : `<p class="muted">Suggested: ${esc(fmtDate(SUGGESTED_START))}, the day the rule was agreed. It is not saved until you tap Save.</p>`}
    <label for="wf-r">Why (kept in the log)</label><input id="wf-r" maxlength="200" placeholder="e.g. The date agreed at the meeting">
    <p class="muted">A different full admin approves the change in Approvals. Nothing changes until they do.</p>
    <p class="msg err" id="wf-e" role="alert"></p><button class="btn" type="button" id="wf-go">Save</button>${cur ? '<button class="btn alt bad" type="button" id="wf-off">Switch off (nobody waits)</button>' : ''}
    ${threeHtml()}
    <details><summary>How this works</summary><p>People added to a family list on or after this date are supported ${WAIT_DAYS} days after the day they are added${threeOn(S.soc) ? ` (three months from ${esc(fmtDate(threeOn(S.soc)))})` : ''}, for every cause of death. People added before it are supported as before.</p>
    <p>A baby added by a parent or step-parent within ${NEWBORN_DAYS} days of birth (birth certificate seen) does not wait. At most ${MAX_NEW} new people per member in 12 months, counted from this date; more needs two full admins and a reason. A member's first family list is not counted in that limit (it still waits).</p>
    <p>Saving checks the open support requests again. A death in the waiting period is marked on the request and it cannot be approved. Requests already approved, paid or closed are not changed.</p>
    ${set ? `<p>Last changed by ${esc(set.by)}, ${esc(fmtWhen(set.at))}${set.was ? ` (it was ${esc(fmtDate(set.was))})` : ''}.</p>` : ''}</details></details>
    ${confirmByHtml()}${aloneHtml()}${extraTimeHtml()}${autoTieHtml()}${cashFeeHtml()}${potSetHtml()}${boostSetHtml()}<div id="ss-early-box"></div>${claudeFold()}</section>`);
  threeWire(); forMembersWire(); confirmByWire(); aloneWire(); extraTimeWire(); autoTieWire(); cashFeeWire(); potSetWire(); boostSetWire(); paintEarlySet(); claudeWire();
  const save = (d) => run('adminSetWaitFrom', { waitFrom: d, reason: $('wf-r').value.trim() }, 'Saving…').then((r) => {
    if (sentToSecond(r)) { $('wf-e').textContent = ''; return; }
    S.soc.waitFrom = r.waitFrom; S.soc.waitSet = { by: S.me.name || '', at: new Date(), was: cur || null };
    toast(r.waitFrom ? `Saved. ${r.marked} open support ${r.marked === 1 ? 'request is' : 'requests are'} in the waiting period (see To do).` : 'Switched off. Nobody waits.', 'done');
    societyView();
  }, (e) => { $('wf-e').textContent = e.message; });
  const why = () => { if ($('wf-r').value.trim().length >= 3) return true; $('wf-e').textContent = 'Say why (it is kept in the log).'; $('wf-r').focus(); return false; };
  $('wf-go').onclick = () => { const d = $('wf-d').value; if (!d) { $('wf-e').textContent = 'Choose a date.'; return; } if (why()) save(d); };
  if ($('wf-off')) $('wf-off').onclick = (ev) => { if (why()) twoStep(ev.target, () => save('')); };
}
