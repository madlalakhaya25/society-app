// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The cards on To do (payments, credits, codes, approvals, support requests and payouts), possible
// doubles, reading proofs, and the small pieces they share: ask-to-confirm, person sheet, file links, lightbox.
// Claude's suggestions (2.8.0): what Claude read from a proof or certificate, and its note on a pair of possible
// doubles, shown on the cards as advice only (robotread.js). Boxes it can fill are filled only when empty.
import { esc, fmtDate, fmtWhen, R, itemText, first, methodLabel, isDeposit, depositChip, sc, wa, nameCase, slipInDrive } from './format.js';
import { familyWaMsg, certNamesOf } from './familymsg.js';
import { reportedByMe, statusList, ID_KINDS, idEnding } from './deathform.js';
import { toDate } from './fmt.js';
import { SOCIETY_NAME } from './config.js';
import { readProof, compare } from './proofread.js';
import { shrinks, shrunkSize, smaller, QUALITY } from './slipsize.js'; // 2.67.0: photos over 250 KB made smaller
import { robotPayLine, robotPayDiffs, robotReqFill, robotIdLine, robotReqDiffs, idHashFor, nameCheckLines, nameHoldView, keptText } from './robotread.js';
import { holdsList, badLines, deathHold, deathHoldWords, deathHoldHtml } from './holds.js';
import { PAY_REASONS, payReasonText } from './payreasons.js';
import { REASONS, reasonHtml, reasonPicked, reasonEl } from './reasons.js';
import { claimState, claimLook, msOf, TOUCH_IDLE_MIN, cardBlock, stuckWith, overrideTopUp, amountStop, withdrawBlock, WITHDRAW_MIN } from './claim.js';
import { OVERRIDE_MIN, OVERRIDE_TICK, overrideProblem } from './propwait.js'; // 2.85.2
import { nameWords } from './names.js';
import { waitOn, newbornNoWait, threeOn, isThree, waitLong, NEWBORN_DAYS, MAX_NEW } from './waiting.js';
import { changeCard, alsoRows, sameNameRows, noWaitNow } from './famchange.js';
import { planHtml, sourceText, topUpCardHtml } from './record.js';
import { S, $, full, superAdmin, aloneNow, confirmOff } from './state.js';
import { nobodyFor, confirmFixBlock, NOBODY } from './confirmby.js'; // 2.103.0
import { icon, clearStop } from './ui.js';
import { beadSign } from './beads.js';
import { payerCheckLine } from './flags.js';
import { fixTwo, asksOther, tapTwice, itemMark } from './adminnav.js';
import { noteDone } from './apdone.js'; // Approvals > Done: what was decided on this visit
import { run, busy, slips, toast, loadTodo, runBg, sameSlipMsg, kv, collectedNow, twoStep, sentToSecond, notLoaded, stillHere } from './shell.js';
import { renderTodo, readBehind, swipe, updateTitle, todoView, countsShown, ctxOf } from './todo.js';
import { callsView } from './calls.js';
import { payoutPanel, letterBox } from './payouts.js';
import { waitsInLine } from './adminnav.js';
import { dblCard, DBL_INTRO, sameMoney, undoWarnFor, rejectText, linkBtn, linkText } from './doubles.js';
import { runCheckBtn } from './usedline.js';
import { requestButtons, checkWords, tooManyAfter, TOO_MANY } from './adminux.js';
import { kinAsk } from './kin.js';
import { leftAsk } from './leftundo.js';
import { stopAsk, stopBox, stopDone, stoppedNote } from './callstop.js';
import { askLine, asksLine } from './lineask.js'; // 2.104.0
import { reverseAsk } from './reverseview.js'; // 2.104.0
import { joinAsk } from './handjoin.js'; // 2.109.0
import { moreAsk, moreDone } from './earlymore.js'; // 2.110.0
import { moveAsk, moveDone } from './movehelp.js'; // 2.118.0
import { finalAsk, finalDone } from './finalearly.js'; // 2.120.0
import { historyHtml, robotAskHtml, robotMatchHtml, histPointer, owesLine, dot } from './payhist.js';
import { compareHtml, pinSlide } from './payone.js'; // 2.126.0: Payments to Check
import { reasonsOf, sameAmount, whenShort } from './paycheck.js';
import { goneWords } from './sheet.js';
import { sameHtml, wireSame } from './saywhy.js'; // 2.128.0

/* ---------- possible doubles: two payments that may be the same money ---------- */
// The pair's card is built in doubles.js (no page access, so the unit tests check it); the actions on it are here.
export function dblList(list) {
  const done = S.dblDone || [];
  const row = (d) => `<div class="urow"><span><b>${esc((d.pair || []).join(' and '))}</b> · ${esc(d.bp)}<br><span class="muted">${d.decision === 'undone' ? `Undone ${esc(d.undone)}` : d.linked ? `The same payment: the slip of ${esc(d.linked.from)} is on ${esc(d.linked.to)}` : 'Both are real'}${d.reason ? ': ' + esc(d.reason) : ''}${d.line ? ` (bank: ${esc(d.line)})` : ''} · ${esc(d.by)}${d.at ? ', ' + esc(fmtDate(new Date(d.at))) : ''}</span></span><span class="dpf">${d.proof ? `<button class="link inl" type="button" data-file="${esc(d.proof)}">Proof</button>` : ''}<button class="link inl" type="button" data-dproof="${esc(d.key)}">${d.proof ? 'Replace proof' : 'Add proof'}</button></span></div>`;
  return `<p class="muted">${esc(DBL_INTRO)}</p>
    ${list.length ? list.map(dblCard).join('') : '<div class="card"><p>No possible doubles right now.</p></div>'}
    ${done.length ? `<details class="card fold"><summary><h2>Done (${done.length})</h2></summary>${done.map(row).join('')}</details>` : ''}`;
}
/**
 * The pair a button was drawn for, by its two payment numbers, never by its place in the list (2.126.0: when another admin decided one pair
 * and a new one came in the same minute, a tap acted on the pair that stood there now). no: the payment the button is about, otherNo: the
 * other one; amt: the amount on the card; status: what the button needs it to be. Looked up again after every question. Gone or different:
 * the page is drawn again, says why, and the answer is null.
 */
function pairAsSeen(no, otherNo, amt, status = '') {
  const x = ((S.todo || {}).doubles || []).find((d) => (d.a.no === no && d.b.no === otherNo) || (d.b.no === no && d.a.no === otherNo));
  const p = x && (x.a.no === no ? x.a : x.b), other = x && (p === x.a ? x.b : x.a);
  if (p && sameAmount(amt, p.amount) && (!status || p.status === status)) return { x, p, other };
  toast(!p ? pairGone(no, otherNo) : sameAmount(amt, p.amount) ? `${no} was dealt with meanwhile. Look at it again.` : changedWords(no, p.amount), 'problem'); renderTodo();
  return null;
}
export const pairGone = (a, b) => `Not saved: ${a} and ${b} are not waiting here any more.`;
/**
 * Undo one payment of a pair: the server says what changes first, then the admin gives the reason and, if they like, a screenshot.
 * "Undo it" undoes it as the double of the other payment. "Undo and check it again" (2.15.0) undoes it and sends it back to
 * Payments to check (for example to correct its amount): it is then not the double, so the pair stays on this list until decided.
 */
export async function dblUndo(no, otherNo, amt) {
  const seen = pairAsSeen(no, otherNo, amt, 'confirmed'); if (!seen) return;
  const { x, p, other } = seen;
  let r; try { r = await run('adminUndoPayment', { no: p.no, dryRun: true }, 'Checking…'); } catch (e) { return toast(e); }
  // 2.22.3: while the other one is still waiting, the question repeats the card's warning (reject that one instead).
  const got = await askUndo(p.no, r, { reason: sameMoney(other.no), pair: other.no, warn: undoWarnFor(p, other) }); if (!got) return;
  let file = null;
  if (got.file) { try { file = await fileForUpload(got.file); } catch (e) { return toast(e); } }
  if (!pairAsSeen(no, otherNo, amt, 'confirmed')) return;
  run('adminUndoPayment', { no: p.no, reason: got.reason, ...(got.again ? { again: true } : { pair: other.no, memberWhy: got.memberWhy }), file }, 'Undoing…').then((res) => {
    if (!sentToSecond(res)) toast(`${undoneWhere(p.no, res)}${res.owes && res.owes.length ? ` · ${x.bp} owes ${res.owes.join(', ')} again` : ''}`, 'done');
    return loadTodo().then(renderTodo);
  }, (e) => toast(e));
}
/**
 * Reject the waiting payment of a pair (2.22.3): the same rejection as Reject in Payments to check (adminDecidePayment, full
 * admins, refused while another admin holds the payment), after a question, with why (filled in "Same money as P-…", kept in
 * the activity log). The pair then leaves the list, and the other payment can be confirmed. 2.55.6: and the reason the member
 * reads (askReject), already on "Counted twice".
 */
export async function dblReject(no, otherNo, amt) {
  const seen = pairAsSeen(no, otherNo, amt, 'to-check'); if (!seen) return;
  const { p, other } = seen;
  const got = await askReject(p.no, { text: rejectText(p, other), note: sameMoney(other.no), key: 'double' });
  if (!got || !pairAsSeen(no, otherNo, amt, 'to-check')) return;
  if (got.withdraw) return withdrawSend(p, got.withdraw, got.sameAs).then((ok) => ok && loadTodo().then(renderTodo)); // 2.93.0: recorded by mistake
  run('adminDecidePayment', { no: p.no, decision: 'rejected', sawAmount: Number(p.amount), ...got }, 'Rejecting…').then((r) => {
    toast(`${r.already ? 'Already saved: ' : ''}${p.no} rejected. ${other.no} stays ${other.status === 'confirmed' ? 'confirmed' : 'waiting for a check'}.`, 'done');
    return loadTodo().then(renderTodo);
  }, (e) => toast(e));
}
/** 2.102.0: "Same payment: link the slip to P-0101" (a pair's card, and the slip's card in Payments to check). from, to: payment numbers. */
export async function dblLink(from, to) {
  const x = (S.todo.doubles || []).find((d) => d.link && d.link.from === from && d.link.to === to); if (!x) { toast(pairGone(from, to), 'problem'); return renderTodo(); }
  if (!(await askSure(`Is ${from} the same payment as ${to}? ${linkText(from, to, x.bp)}`, `Yes, link the slip to ${to}`))) return;
  run('adminLinkSlip', { no: from, to }, 'Linking…').then(() => {
    toast(`Slip linked to ${to}. ${from} is closed.`, 'done');
    return loadTodo().then(renderTodo);
  }, (e) => toast(e));
}
/**
 * 2.55.6: the reason the member reads, chosen from the short list (payreasons.js), with the sentence under it. What the admin types
 * is for admins only. wireWhy: shows the sentence, and returns what was chosen ('' while nothing is); then: also done
 * when another one is chosen.
 */
export const whyPick = (key = '') => `<label for="ask-w">Why? (the member reads this)</label><select id="ask-w"><option value="">Choose one</option>${PAY_REASONS.map(([k, label]) => `<option value="${k}"${k === key ? ' selected' : ''}>${esc(label)}</option>`).join('')}</select><p class="muted" id="ask-ws"></p>`;
export function wireWhy(d, then = () => {}) {
  const el = d.querySelector('#ask-w'), show = () => { d.querySelector('#ask-ws').textContent = el.value ? `The member reads: "${payReasonText(el.value)}"` : 'The member reads one short sentence, in their language.'; };
  el.onchange = () => { show(); then(); }; show();
  return () => el.value;
}
/**
 * Ask before rejecting a payment (2.55.6): the reason the member reads, and a note for the admins if they like. Resolves to
 * { memberWhy, note } or null.
 * 2.93.0 (fewer money tools): on a payment this admin recorded that still waits for its first check (canWithdraw, the server's own
 * rule), the same box offers "I recorded this by mistake": withdrawn, not rejected (only the recorder; the member sees nothing; the bank
 * line is free again), with why (at least WITHDRAW_MIN letters, kept in the log). Then it resolves to { withdraw: why }.
 * 2.128.0: with "Counted twice", and when withdrawing, it also asks which money it is the same as (optional): sameAs in the answer. Not with
 * "Counted twice" when the note says it already (Possible Doubles). later: the payment was rejected before, and only why is added (members.js, "Add Why").
 */
export const MISTAKE = 'I recorded this by mistake (only the recorder; the member sees nothing; the bank line is freed)';
export function askReject(no, { text = '', note = '', key = '', later = false } = {}) {
  const x = ((S.todo && S.todo.payments) || []).find((p) => p && p.no === no), mine = !later && !!x && canWithdraw(x);
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    const known = (/^Same money as (P-\d+)/.exec(note) || [])[1] || '';
    const how = mine ? `<fieldset class="plain"><legend class="sr-only">Reject or withdraw</legend><label class="check"><input type="radio" name="ask-how" value="reject" checked><span>Reject it: the member reads why</span></label>
      <label class="check"><input type="radio" name="ask-how" value="mine"><span>${esc(MISTAKE)}</span></label></fieldset>` : '';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${later ? `Why was ${esc(no)} rejected?` : `Reject ${esc(no)}?`}</h2>${later ? '<p>Only the reason is added. The money, the dates and any hold stay as they are.</p>' : text ? `<p>${esc(text)}</p>` : ''}${how}
      <div id="ask-rj">${whyPick(key)}
      <label for="ask-i">Note (optional, only admins see it)</label><input id="ask-i" autocomplete="off" maxlength="120" value="${esc(note)}"></div>
      ${mine ? `<div id="ask-wd" class="hide"><label for="ask-m">Why? At least ${WITHDRAW_MIN} letters (kept in the log)</label><input id="ask-m" autocomplete="off" maxlength="160"></div>` : ''}
      ${sameHtml(known)}
      <p class="msg err hide" id="ask-e" role="alert"></p>
      <button type="button" class="btn${later ? '' : ' bad'}" id="ask-ok">${later ? 'Save the Reason' : `Reject ${esc(no)}`}</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const same = wireSame(d), sameNow = () => same.show(isMine() || (why() === 'double' && !known));
    const why = wireWhy(d, () => sameNow()), keyed = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    const done = (v) => { document.removeEventListener('keydown', keyed, true); d.remove(); resolve(v); };
    document.addEventListener('keydown', keyed, true);
    const isMine = () => mine && d.querySelector('input[name="ask-how"]:checked').value === 'mine';
    const err = (m) => { const e = d.querySelector('#ask-e'); e.textContent = m; e.classList.remove('hide'); };
    d.querySelectorAll('input[name="ask-how"]').forEach((r) => { r.onchange = () => {
      d.querySelector('#ask-rj').classList.toggle('hide', isMine()); d.querySelector('#ask-wd').classList.toggle('hide', !isMine());
      d.querySelector('#ask-ok').textContent = isMine() ? `Withdraw ${no}` : `Reject ${no}`; d.querySelector('#ask-e').classList.add('hide'); sameNow();
    }; });
    same.show(why() === 'double' && !known); // it opens on "Reject it"
    d.querySelector('#ask-ok').onclick = () => {
      const s = same.read(), also = s.same ? { sameAs: s.same } : {};
      if (isMine()) {
        const w = d.querySelector('#ask-m').value.trim();
        if (w.length < WITHDRAW_MIN) { err(`Say why, in at least ${WITHDRAW_MIN} letters.`); return; }
        if (s.error) { err(s.error); return; }
        done({ withdraw: w, ...also }); return;
      }
      if (!why()) { err('Choose why. The member reads it.'); return; }
      if (s.error) { err(s.error); return; }
      const t = d.querySelector('#ask-i').value.trim();
      done({ memberWhy: why(), ...(t ? { note: t } : {}), ...also });
    };
    d.querySelector('#ask-no').onclick = () => done(null);
    d.querySelector('#ask-w').focus();
  });
}
/** Where the payment is after an undo (the server's where): back in Payments to check, or undone. */
export const undoneWhere = (no, res) => (res && res.where === 'to-check' ? `${no} is back in Payments to check. A different admin confirms it.` : `${no} is undone`);
/**
 * Ask before undoing: what changes (the dry run), why, a screenshot if there is one, and two choices: "Undo it", or "Undo and
 * check it again". Resolves to { reason, memberWhy, file, again } or null (memberWhy only for "Undo it": the reason the member
 * reads, 2.55.6). pair: the other payment of a possible double, if any. warn: shown
 * first, in a warning box (2.22.3: the other payment of the pair is still waiting, so rejecting that one is usually right).
 * 2.128.0: with no pair, "Counted twice" also asks which money it is the same as (optional): sameAs, only for "Undo it".
 */
// 2.56.1 (item 12 of the admin review): the sheet was taller than a phone, with its buttons out of sight. The screenshot and the
// difference between the two undos are folded, so the buttons show without scrolling.
export function askUndo(no, r, { reason = '', pair = '', warn = '' } = {}) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    const kept = keptText(r);
    const owes = (r.owes || []).length ? `<p class="msg warn">${esc(r.bp)} will owe ${esc(r.owes.join(', '))} again: the credit from ${esc(no)} already paid it.${kept ? ' ' + esc(kept) : ''}</p>` : '';
    // 2.55.13: the family for a contribution owed again was already paid (admindoubles familyPaidWarn).
    const paidFam = (r.familyPaid || []).map((x) => `<p class="msg warn">${esc(x.text)}</p>`).join('');
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Undo ${esc(no)}?</h2>${warn ? `<p class="msg warn">${esc(warn)}</p>` : ''}
      <p>${R(r.amount)} comes out of the money record. ${esc(r.bp)}'s credit goes down by ${R(r.took)} (to ${R(r.credit)}).</p>${owes}${paidFam}
      ${whyPick(pair ? 'double' : '')}${sameHtml()}
      ${reasonHtml('ask-i', 'undo', { label: 'Note for the admins (the member does not see it)', value: reason })}
      <details class="fold"><summary>Add a screenshot of the bank lines</summary><label for="ask-f">Screenshot (photo or PDF)</label><input id="ask-f" type="file" accept="image/*,application/pdf"></details>
      <details class="fold"><summary>What is the difference?</summary><p class="muted"><b>Undo it</b> takes ${esc(no)} out for good. <b>Undo and check it again</b> sends ${esc(no)} back to Payments with the same reason, so its amount can be corrected and a different admin checks it. Its money counts again only when it is confirmed. You cannot confirm it yourself.${pair ? ` It is then not the double of ${esc(pair)}, so the pair stays on this list until you decide it.` : ''}</p></details>
      <p class="msg err hide" id="ask-e" role="alert"></p>
      <button type="button" class="btn bad" id="ask-ok">Undo it</button><button type="button" class="btn alt" id="ask-re">Undo and check it again</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const off = onEscape(() => done(null)), done = (v) => { off(); d.remove(); resolve(v); };
    const same = wireSame(d), why = wireWhy(d, () => same.show(!pair && why() === 'double'));
    const go = (again) => () => {
      const t = d.querySelector('#ask-i').value.trim(), stop = (m) => { const e = d.querySelector('#ask-e'); e.textContent = m; e.classList.remove('hide'); };
      // The question can be taller than the screen: the message by the buttons stays in view.
      if (!again && !why()) { d.querySelector('#ask-w').focus({ preventScroll: true }); return stop('Choose why. The member reads it.'); }
      if (t.length < 3) { reasonEl('ask-i').focus({ preventScroll: true }); return stop('Choose a note for the admins, or type one (at least 3 letters).'); }
      const s = again ? {} : same.read();
      if (s.error) return stop(s.error);
      done({ reason: t, ...(again ? {} : { memberWhy: why() }), ...(s.same ? { sameAs: s.same } : {}), file: d.querySelector('#ask-f').files[0] || null, again });
    };
    d.querySelector('#ask-ok').onclick = go(false);
    d.querySelector('#ask-re').onclick = go(true);
    d.querySelector('#ask-no').onclick = () => done(null);
    d.querySelector('#ask-w').focus();
  });
}
/** Add or replace the proof on a pair already dealt with (for example the bank statement lines): pick a photo or PDF, then save. */
export function dblProof(key) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    let file; try { file = await fileForUpload(f); } catch (e) { return toast(e); }
    run('adminDoubleProof', { key, file }, 'Saving…').then(() => { toast('Proof saved.', 'done'); return loadTodo().then(renderTodo); }, (e) => toast(e));
  };
  inp.click();
}
export async function dblKeep(no, otherNo, amt) {
  const seen = pairAsSeen(no, otherNo, amt); if (!seen) return;
  const { x } = seen;
  // Paid ahead within 3 days of about the same amount: why, and the bank line of the second payment, are needed (the server checks).
  const got = x.line ? await askReasonLine(`${x.a.no} and ${x.b.no} are both real?`)
    : await askText(`${x.a.no} and ${x.b.no} are both real?`, { label: 'Why (if you like)', reasons: 'bothReal', ok: 'Both are real', required: false }).then((note) => (note == null ? null : { note }));
  if (got == null || !pairAsSeen(no, otherNo, amt)) return;
  run('adminDoubleKeep', { a: x.a.no, b: x.b.no, ...got }, 'Saving…').then(() => { toast('Kept both', 'done'); return loadTodo().then(renderTodo); }, (e) => toast(e));
}
/** Why both are real, and the bank statement line of the second payment. Resolves to { note, line } or null. */
function askReasonLine(title) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(title)}</h2>
      <p class="muted">One of them becomes money paid ahead within 3 days of the other. Check the bank statement: both must be on it.</p>
      ${reasonHtml('ask-i', 'bothReal', { label: 'Why both are real', attrs: 'placeholder="Member paid ahead with a second slip"' })}
      <label for="ask-l">The bank statement line of the second payment</label><input id="ask-l" autocomplete="off" placeholder="03/12/2026 BP0104 75.00">
      <p class="msg err hide" id="ask-e" role="alert"></p>
      <button type="button" class="btn" id="ask-ok">Both are real</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const off = onEscape(() => done(null)), done = (v) => { off(); d.remove(); resolve(v); };
    d.querySelector('#ask-ok').onclick = () => {
      const note = d.querySelector('#ask-i').value.trim(), line = d.querySelector('#ask-l').value.trim(), e = d.querySelector('#ask-e');
      if (note.length < 3) { e.textContent = 'Choose why, or type it (at least 3 letters).'; e.classList.remove('hide'); reasonEl('ask-i').focus(); return; }
      if (line.length < 6) { e.textContent = 'Copy the bank statement line (date, amount and reference).'; e.classList.remove('hide'); return; }
      done({ note, line });
    };
    d.querySelector('#ask-no').onclick = () => done(null);
    reasonEl('ask-i').focus();
  });
}
/* ---------- a payment is found by its number, never by its place (2.126.0) ---------- */
/** The payment with this number as it is waiting now, or null: the list is read again while a slip or a history is on its way. */
export const payNow = (no) => ((S.todo || {}).payments || []).find((p) => p.no === no && !p.gone) || null;
/** What is on the page about this payment: the card, or its history. An id on it goes by the place it was drawn with. Null: not on the screen. */
const drawn = (no) => [...document.querySelectorAll('.card.pay[data-no], .phist[data-no]')].find((c) => c.dataset.no === no) || null;
const partOf = (no, id) => { const c = drawn(no); return c && $(id + c.dataset.i); };
export const changedWords = (no, amount) => `The amount of ${no} changed to ${R(amount)}. Look at it again.`;
/**
 * The payment a slide or button was drawn for: by its number, and only while it still has the amount the admin saw on it. Otherwise the
 * page is drawn again, says why, and the answer is null: nothing is decided about another payment or another amount.
 */
export function payAsSeen(no, amount) {
  const x = payNow(no); if (x && sameAmount(amount, x.amount)) return x;
  toast(x ? changedWords(no, x.amount) : goneWords(no), 'problem'); if ($('todolist')) renderTodo();
  return null;
}
/** Has its payment history answered: 'wait' (not yet, or it is asked again after it failed), 'bad' (it could not be read) or 'ok'. */
export function histState(x) {
  const h = (S.hist || {})[x.no]; if (!h || !h.data) return 'wait';
  return h.data.error ? (h.busy ? 'wait' : 'bad') : 'ok';
}
export const HIST_WAIT = 'Checking its payment history…';
/**
 * What an admin must look at before confirming, in one box that is on the screen above the slide (2.126.0: all of it, nothing under Details
 * or in the history alone). Made from the same list as the row's reason and its part of the list (paycheck.js reasonsOf), so the two never
 * differ: the slip shows another amount, BP number or date, what Claude read that differs or was not sure of, another payment of the same
 * amount within 2 days with a button to open its proof, the notes the server kept, and the warnings of its payment history. While that
 * history is on its way it says so, and the slide is not there yet (payActions).
 */
function payWarn(x) {
  const i = ((S.todo || {}).payments || []).indexOf(x), again = `<button class="link inl" type="button" data-histload="${i}">Try Again</button>`;
  const list = reasonsOf(x, ctxOf(x)), wait = histState(x) === 'wait';
  const lines = list.flatMap((r) => (r.double ? [((d) => `Possible double of <b>${esc(d.no)}</b> (${R(d.amount)}, ${d.by === 'the member' ? 'the member' : esc(d.by)}${d.status === 'confirmed' ? ', confirmed' : ''}).${d.file ? ` <button class="link inl" type="button" data-file="${esc(d.file)}">Open Its Proof</button>` : ''}`)(r.double)]
    : r.count ? [`${histPointer(r.count, i)} in its payment history.`] : r.say.map((t, k) => (r.again && !k ? `${esc(t)} ${again}` : esc(t)))));
  // Two amounts that are not the same are the first reason, and its own sentence is the bold line: said once.
  const head = list.length && list[0].key === 'amount' ? dot(lines.shift()) : lines.length ? 'Look before you confirm' : '';
  return (head ? `<div class="msg warn pwall"><p><b>${head}</b></p>${lines.map((l) => `<p>${l.endsWith('</button>') ? l : dot(l)}</p>`).join('')}</div>` : '')
    + (wait ? `<p class="muted pwait" role="status">${HIST_WAIT}</p>` : '');
}
/** Draw the warnings of a payment again where it is on the screen, and its slide when that may be there now. Never another payment's. */
function paintWarn(x) {
  const w = partOf(x.no, 'pw'); if (w) w.innerHTML = payWarn(x);
  const c = drawn(x.no), act = c && c.querySelector('.pact'); if (!act || act.querySelector('.swipe.drag')) return;
  if (!!act.querySelector('.swipe') !== slides(x)) act.innerHTML = payActions(x, c.dataset.i);
  noted(x); pinSlide();
}
/** The notes and warnings as they were drawn, so a slide or a key never confirms past one that came in after it (todo.js decidePay). */
const noted = (x) => { S.paySeen = { no: x.no, checks: x.checks || '' }; };
/** Did the notes of this payment change since they were drawn on this page? */
export const newNote = (x) => !!S.paySeen && S.paySeen.no === x.no && S.paySeen.checks !== (x.checks || '');
/** "How much is the slip?": the amount the member typed is not what the slip shows. A full admin sets it right (adminFixAmount). */
function fixAmount(x, i) {
  if (!full() || checkingNow(x)) return '';
  const seen = [...new Set(((x.read && x.read.amounts) || []).map(Number).filter((a) => a > 0 && a !== Number(x.amount)))].slice(0, 3);
  return `<div class="fixamt" id="fx${i}" hidden><p class="muted">Typed: ${R(x.amount)}. Enter what the slip really shows. The app works out again what it pays.</p>
    ${seen.length ? `<div class="mcact">${seen.map((a) => `<button class="mini" type="button" data-fixamt="${i}" data-amt="${a}">Slip says ${R(a)}</button>`).join('')}</div>` : ''}
    <label for="fa${i}">Amount on the slip (rand)</label><input id="fa${i}" type="number" inputmode="decimal" min="1" step="1" value="${esc(x.amount)}">
    <button class="btn alt" type="button" data-fixamt="${i}">Change the Amount</button></div>`;
}
/** "Slip Shows a Different Amount?": opens fixAmount. Its spoken label names the payment, as a screen reader reads it out of the card. */
const fixOpen = (x, i) => (full() && !checkingNow(x) ? `<button class="btn alt sm fixbtn" type="button" data-fixopen="${i}" aria-controls="fx${i}" aria-expanded="false" aria-label="Slip Shows a Different Amount? Change the amount of ${esc(x.no)}">${icon('pen')}Slip Shows a Different Amount?</button>` : '');
/**
 * Why this admin cannot confirm this payment (claim.js confirmBlock, the server's two-admin rule), or '': for example the owner on a
 * payment Claude recorded for them, or the admin who changed the amount. The card says so instead of offering the slide, and since
 * 2.27.2 the payment is not held for this admin just by being shown or touched, so another admin can confirm it.
 * 2.89.0: not for a super admin who confirms alone now (state.js aloneNow): the slide shows, with a note (aloneNote).
 * 2.103.0: first "Who confirms payments" (state.js confirmOff): every payment, for a full admin who is not a super admin.
 */
export const confirmBlocked = (x) => (S.me && S.me.email ? confirmOff() || cardBlock(S.me.email, x, aloneNow()) : '');
/** 2.103.0: while only super admins confirm payments and none of them may confirm this one now (S.admins: shell.js), its card says so. */
export const nobodyNow = (x) => !!(S.admins && nobodyFor(S.soc, S.admins, x));
const nobodyNote = (x) => (nobodyNow(x) ? `<p class="msg warn">${esc(NOBODY)}</p>` : '');
/** 2.89.0: the note over the slide when only the setting lets this admin confirm it: why it would wait otherwise. */
const aloneNote = (x) => (aloneNow() && cardBlock(S.me.email, x) ? '<p class="msg infonote">You confirm this one alone: normally a different admin would. It is kept in the log as confirmed alone by a super admin.</p>' : '');
/**
 * 2.72.3: Claude's mark on the "In the bank" line. It counts only once a full admin confirmed it, so until then the card asks:
 * "Yes, seen in the bank" or "Not seen" (app.js, nightcheck.js seenDecide). Confirming the mark does not confirm the payment.
 */
export function robotSeenText(x) {
  const m = x.seenOnStatement;
  if (!m || !m.robot) return '';
  if (m.ok && m.ok.by) return `. Matched by Claude, seen in the bank by ${esc(m.ok.by)}`;
  return `. Matched by Claude: it does not count until a full admin finds it on the statement. Open the proof and check it yourself before confirming.${full() ? ` <button class="link inl" type="button" data-seenyes="${esc(x.no)}">Yes, seen in the bank</button> <button class="link inl" type="button" data-seenno="${esc(x.no)}">Not seen</button>` : ''}`;
}
/** Under the name: the BP number, when it was sent (or recorded, by an admin) and how it was paid. */
const whoLine = (x) => `<span>${esc(x.bp)}</span> <span>${x.recordedBy ? 'Recorded' : 'Sent'} ${esc(whenShort(x.receivedAt) || '?')}</span> ${x.method && !isDeposit(x.method) ? `<span>${esc(methodLabel(x.method))}</span>` : depositChip(x.method)}`;
/**
 * One payment to check. 2.126.0 (the owner's choice from drawings, 31 December 2026), .pseen: everything to see before deciding, in this
 * order: the amount and who, the slip beside what the app and the slip say (compareHtml), then every warning and note. Under it the slide,
 * or what is in its place (payActions; payone.js pinSlide puts the slide at the bottom of a phone's screen only while all of .pseen fits
 * above it). Then a line each: Payment History (a page of its own on a phone; under the card on a laptop, aside: true), Details (what it
 * pays, how it was sent, the full slip reading, the amount fix, Add Proof, Ask Claude) and Reject This Payment, never beside the slide.
 * The ids (#pw, #ro, #fx, #pl, #pk) and the buttons are as before.
 */
export function payCard(x, i, { aside = false } = {}) {
  // What a slip says is kept on the payment once read (here, or in Record a payment): show it without reading again.
  if (!x.read && x.proofRead && Array.isArray(x.proofRead.amounts)) x.read = { refs: [], dates: [], times: [], ...x.proofRead };
  const isImg = x.file && !/\.pdf(\?|$)/i.test(x.file);
  // No proof yet (recorded from the statement, or sent without one): a full admin can add it, for example a picture of the bank line.
  const addProof = !x.file && !x.driveUrl && full() ? `<details class="fold addproof"><summary>Add Proof</summary><label for="apf${i}">Photo or PDF (for example the bank statement line)</label><input id="apf${i}" type="file" accept="image/*,application/pdf"><button class="btn" type="button" data-addproof="${i}">Save the Proof</button></details>` : '';
  const slip = isImg ? `<button type="button" class="pslip" data-file="${esc(x.file)}" aria-label="See Slip of ${esc(x.no)}"><span class="pthumb" data-thumb="${esc(x.file)}"><span class="pth">Loading…</span></span><b>See Slip</b></button>`
    : x.file ? `<button type="button" class="pslip" data-file="${esc(x.file)}" aria-label="See Slip of ${esc(x.no)}, a PDF"><span class="pthumb pdf">${icon('file')}<span class="pth">PDF</span></span><b>See Slip</b></button>` : '';
  const old = x.file ? '' : slipBtn(x, 'View Proof of Payment');
  const payerWarn = !!(x.payerCheck && x.payerCheck.warn), checking = checkingNow(x);
  const reject = checking ? '' : `<button type="button" class="fdoor preject" data-pay="${i}" data-d="rejected"><span class="t">Reject This Payment</span>${icon('chev', 'i ich')}</button>`;
  noted(x);
  return `<div class="card pay payone" data-i="${i}" data-no="${esc(x.no)}" data-amt="${esc(x.amount)}"><div class="pseen">
    <div class="p1c"><p class="ptop"><b class="pamt">${R(x.amount)}</b><span class="muted">${esc(x.no)}</span></p><h2 tabindex="-1">${esc(nameCase(x.member || '') || x.bp)}</h2><p class="muted pwho">${whoLine(x)}</p></div>
    <div class="p1c"><div class="${slip ? 'pcmp' : ''}">${slip}<div class="pcmpr" id="pl${i}">${slipLineHtml(x)}</div></div>${old}
      ${x.proofAddedBy ? `<p class="muted pgrey">${x.slipLink ? 'Slip linked' : 'Proof added'} by ${esc(x.proofAddedBy)}.${x.bankPicture && x.bankPicture.file ? ` <button class="link inl" type="button" data-file="${esc(x.bankPicture.file)}">Picture of the Bank Line</button>` : ''}</p>` : ''}</div>
    <div id="pk${i}">${kindAskHtml(x, i)}</div>
    ${heldNow(x) ? `<p class="msg warn stop">Held: it may be the same money as ${esc(heldNow(x).join(', '))}. Decide on the Doubles page first.</p>` : ''}
    ${x.seenOnStatement ? `<p class="onbank iline yes">In the bank: seen on the statement ${esc(fmtDate(x.seenOnStatement.from))} to ${esc(fmtDate(x.seenOnStatement.to))}${x.seenOnStatement.by ? ` (checked by ${esc(x.seenOnStatement.by)})` : ''}${robotSeenText(x)}</p>` : ''}
    ${checking ? `<p class="msg chk" data-chk="${esc(x.no)}">${esc(claimNow(x).line)}</p>` : ''}
    <div id="pw${i}">${payWarn(x)}</div>${topUpCardHtml(x)}
    ${payerWarn ? payerCheckLine(x.payerCheck) : ''}${mayConfirm(x) ? aloneNote(x) : ''}</div>
    <div class="pact">${payActions(x, i)}</div>
    <div class="flist prows">${aside ? '' : `<button type="button" class="fdoor" data-payhist="${esc(x.no)}"><span class="t">Payment History<small id="phs${i}">${esc(owesLine(((S.hist || {})[x.no] || {}).data))}</small></span>${icon('chev', 'i ich')}</button>`}
    <details class="fold pdet"><summary>Details</summary>
    ${x.plan ? planHtml(x.plan, S.soc.levy, (S.callList || []).filter((c) => c.open === false).map((c) => c.id), x) : ''}
    ${kv([['For', x.plan ? '' : (x.items || []).map(itemText).join(', ')], ['Paid', fmtDate(x.paidOn)], ['How', methodLabel(x.method)], [x.recordedBy ? 'Recorded' : 'Sent', fmtWhen(x.receivedAt)], ['From', x.from && x.from !== x.member ? x.from : ''],
      ['By', x.recordedBy ? sourceText(x) : ''], ['Name on the bank', x.bankRef || '']])}
    ${payerWarn ? '' : payerCheckLine(x.payerCheck)}
    <div id="pr${i}">${robotPayHtml(x)}</div>
    ${x.file ? `<div class="readout" id="ro${i}">${x.read ? readoutHtml(x) : `<button class="btn alt" type="button" data-readproof="${i}">Read the Proof</button>`}</div>` : ''}
    ${fixOpen(x, i)}${fixAmount(x, i)}${addProof}${askClaudeBtn('payment', x.no)}</details>${reject}</div></div>`;
}
/** What the app and the slip say, beside the slip (2.126.0, payone.js), with what a cash deposit slip says and Claude's own note about the slip. */
function slipLineHtml(x) {
  const words = !x.file ? (x.driveUrl ? 'Nobody has read this slip here. Open it and compare it yourself.' : `${x.recordedBy ? 'Recorded without a slip.' : 'No slip was sent.'}${full() ? ' You can add one under Details.' : ''}`)
    : x.read && x.read.error ? x.read.error : x.autoTried ? 'Look at it yourself.' : 'Reading the slip…';
  const note = x.robotRead && x.robotRead.notes;
  return compareHtml(x, words, x.file && !words.endsWith('…') ? 'Slip Not Read' : '') + depositLineHtml(x) + (note ? `<p class="muted robotread">Claude's note: ${esc(note)}</p>` : '');
}
/**
 * 2.75.0: what a cash deposit slip says that helps find its bank line: the time (the order of the day's lines), the reference or the
 * depositor's name, and where it was paid. One short line, from this page's read or Claude's. '' when it is not a deposit slip.
 */
export function depositLine(x, robot = true) {
  const f = (x && (x.read && !x.read.error ? x.read : x.proofRead)) || {}, rr = (robot && x && x.robotRead) || {};
  if (!isDeposit(x && x.method) && f.kind !== 'deposit' && rr.kind !== 'deposit') return '';
  const time = f.time || (f.times || [])[0] || rr.time || '', ref = f.ref || rr.reference || '', who = f.depositor || rr.payer || '', where = f.where || rr.where || '';
  const bits = [time ? `paid at ${time}` : '', where, ref ? `ref "${ref}"` : '', who && who !== ref ? `depositor "${who}"` : ''].filter(Boolean);
  return bits.length ? `Deposit slip: ${bits.join(', ')}` : '';
}
const depositLineHtml = (x, robot) => { const t = depositLine(x, robot); return t ? `<p class="muted robotread cdline">${esc(t)}</p>` : ''; };
/**
 * 2.75.0: the slip looks like a cash deposit slip (this page's read or Claude's) but the member chose EFT: "This looks like a cash
 * deposit slip. Is it?" with two answers (adminSetPayMethod). Asked once; nothing changes until a full admin answers.
 */
/** Asked while the member chose EFT and any reading of the slip (this browser's, the saved one or Claude's) says cash deposit: the admin decides. */
export const kindAsk = (x) => !!(x && x.method === 'EFT' && !x.methodChecked && [x.read && !x.read.error ? x.read : null, x.proofRead, x.robotRead].some((r) => r && r.kind === 'deposit'));
function kindAskHtml(x, i) {
  if (!full() || !kindAsk(x)) return '';
  return `<div class="msg warn kindask" role="group" aria-label="Cash deposit or EFT"><p><b>This looks like a cash deposit slip. Is it?</b> The member chose EFT.</p>
    <div class="mcact"><button class="mini" type="button" data-paykind="${i}" data-m="Cash deposit">Yes, Cash Deposit</button><button class="mini alt" type="button" data-paykind="${i}" data-m="EFT">No, EFT</button></div></div>`;
}
/** The answer to kindAskHtml: the payment's method is set (or kept) and the question goes, on that payment only. */
export async function payKind(no, method, btn) {
  if (!payNow(no)) return payGone(no);
  if (btn) btn.disabled = true;
  try {
    await run('adminSetPayMethod', { no, method }, 'Saving…');
    toast(method === 'EFT' ? `${no} stays EFT.` : `${no} is now a cash deposit.`, 'done');
  } catch (e) { toast(e); if (btn) btn.disabled = false; return; }
  const x = payNow(no); if (!x) return; // the list may have been read again meanwhile
  x.method = method; x.methodChecked = { by: (S.me && S.me.name) || '', was: 'EFT' };
  const k = partOf(no, 'pk'); if (k) k.innerHTML = kindAskHtml(x, drawn(no).dataset.i);
  const l = partOf(no, 'pl'); if (l) l.innerHTML = slipLineHtml(x);
  const c = drawn(no), w = c && c.querySelector('.pwho'); if (w) w.innerHTML = whoLine(x);
}
/** A button of a payment that is not waiting any more: said, and the page is drawn again. */
export function payGone(no) { toast(goneWords(no), 'problem'); if ($('todolist')) renderTodo(); }
/**
 * What Claude read from the proof (robotRead), in one line under Details; where it differs from what was captured is in the comparison and
 * the warnings at the top (2.126.0). The admin confirms or rejects the payment as it was captured.
 */
function robotPayHtml(x) {
  const rr = x.robotRead; if (!rr) return '';
  return `<p class="muted robotread">${esc(robotPayLine(rr, ', '))}</p>${robotMatchHtml(rr, robotPayDiffs(rr, x))}${rr.asked ? `<p class="muted pgrey">Asked by ${esc(rr.asked.by || 'an admin')} with Robot, read this.</p>` : ''}`;
}
/* ---------- 2.39.0: the payment's history and "Robot, read this" (payhist.js draws them; the server works them out) ---------- */
/** How many warnings this payment has: from its history once read, else from the count for the closed fold-outs, else unknown. */
export function histCount(x) {
  const h = x && (S.hist || {})[x.no];
  if (h && h.data && !h.data.error) return (h.data.warnings || []).length;
  return x ? (S.payWarn || {})[x.no] : undefined;
}
/**
 * The Payment History: a page of its own on a phone (page: true, its heading is the page's), and under the card on a laptop: what was read
 * already (kept while To do is open), or a line until it is read. On a laptop its warnings are above the slide, not here again.
 */
export function histSection(x, i, { page = false } = {}) {
  const h = (S.hist || {})[x.no];
  return `<section class="phist${page ? ' phpage' : ''}" id="ph${i}" data-i="${i}" data-no="${esc(x.no)}" aria-label="Payment History of ${esc(x.no)}">${page ? '' : '<h2 class="fsec">Payment History</h2>'}<div id="phb${i}" aria-live="polite">${h && h.data ? historyHtml(h.data, i, { warn: page }) : '<p class="muted">Loading the history…</p>'}</div><div class="phrobot" id="rb${i}">${robotAskHtml(x, i, full())}</div></section>`;
}
const HIST_MS = 2 * 60e3;
/**
 * Read one payment's history (adminPayHistory), only when its fold-out is open (or it is the one shown on a laptop). Kept for 2
 * minutes, so drawing the list again does not read it again; all: "Show all"; force: "Try again".
 */
export async function loadHist(no, { all = false, force = false } = {}) {
  const x = payNow(no); if (!x) return;
  S.hist = S.hist || {};
  const had = S.hist[no];
  if (had && had.data && !force && !had.data.error && (!all || had.all) && Date.now() - had.at < HIST_MS) return paintHist(no);
  if (had && had.busy) return;
  const n = ++asked, amount = x.amount;
  S.hist[no] = { ...(had || { data: null }), busy: true, n, at: Date.now() };
  if (!had || !had.data || had.data.error) paintWarn(x); // "Checking its payment history…", also after Try Again
  /** Keep an answer: never one from before the amount changed, and a failure never over an answer that came in the meantime. */
  const keep = (data) => {
    const now = payNow(no), cur = (S.hist || {})[no] || {}, good = cur.data && !cur.data.error;
    if (!now || !sameAmount(amount, now.amount) || (data.error ? cur.n !== n || !cur.busy : good && n < cur.n)) return;
    // What was known before a failure stays known: its warnings are still shown (paycheck.js reasonsOf).
    if (data.error && cur.data) data.before = cur.data.error ? cur.data.before : cur.data.warnings || [];
    S.hist[no] = { data, all, n: Math.max(n, cur.n || 0), at: Date.now() };
    if (!data.error) (S.payWarn = S.payWarn || {})[no] = (data.warnings || []).length;
    paintHist(no);
  };
  // No answer at all (a phone that lost its signal): not read, with Try Again, so nobody waits for ever. A late answer still takes its place.
  const late = setTimeout(() => keep({ error: 'Could not read the history: no answer yet.' }), HIST_LATE);
  try { keep(await run('adminPayHistory', { no, ...(all ? { all: true } : {}) }, false)); } catch (e) { keep({ error: `Could not read the history: ${e.message}` }); } finally { clearTimeout(late); }
}
let asked = 0; // the history calls, counted: which one was asked last
/** How long a payment history may take before it counts as not read. */
export const HIST_LATE = 15e3;
/** The amount of a payment changed (todo.js renderPays): its history and its count of warnings were worked out for the old one, so both go. */
export function forgetHist(no) { if (S.hist) delete S.hist[no]; if (S.payWarn) delete S.payWarn[no]; }
/** Draw a payment's history, its warnings on the payment and its line under Payment History again: only where that payment is on the screen. */
export function paintHist(no) {
  const x = payNow(no); if (!x) return;
  const h = (S.hist || {})[no], c = drawn(no);
  const box = partOf(no, 'phb'); if (box && h && h.data) box.innerHTML = historyHtml(h.data, c.dataset.i, { warn: !!box.closest('.phpage') });
  const l = partOf(no, 'phs'); if (l && h) l.textContent = owesLine(h.data);
  paintWarn(x); countsShown();
}
/**
 * The warning counts of the payments to check, which put a payment under Look Carefully (adminPayHistory with nos), once per list read: one
 * call for all of them. After a failed call the list says that the histories are not checked yet; opening a payment reads its own.
 */
let countsAt = 0;
export async function loadPayWarns() {
  const list = S.todo.payments || [];
  const nos = list.map((x) => x.no).filter((n) => !(n in (S.payWarn || {})) || Date.now() - countsAt > HIST_MS);
  if (!nos.length || !full()) return;
  countsAt = Date.now();
  const was = new Map(list.map((x) => [x.no, x.amount]));
  try {
    const r = await run('adminPayHistory', { nos: nos.slice(0, 60) }, false);
    // Not for one whose amount changed while it was counted: it is counted again with the next reading.
    S.payWarn = { ...(S.payWarn || {}), ...Object.fromEntries(Object.entries((r && r.counts) || {}).filter(([no]) => { const x = payNow(no); return !x || sameAmount(was.get(no), x.amount); })) };
    for (const x of S.todo.payments || []) { const h = (S.hist || {})[x.no]; if (h && h.data && !h.data.error) S.payWarn[x.no] = (h.data.warnings || []).length; }
  } catch (e) { countsAt = 0; return; }
  for (const x of S.todo.payments || []) if (drawn(x.no)) paintWarn(x);
  countsShown();
}
/**
 * "Robot, read this": the slip goes first in Claude's list for the next robot run (adminRobotAsk). One press per payment: the
 * button becomes "Waiting for the robot (asked by …, at …)". Nothing is read here and no AI service is called.
 */
export async function robotAsk(no, btn) {
  const x = payNow(no); if (!x) return payGone(no); if (x.robotAsk || x.robotRead) return;
  if (btn) { btn.disabled = true; btn.textContent = 'Asking…'; }
  try {
    const r = await run('adminRobotAsk', { no: x.no }, false);
    const now = payNow(no); if (now) now.robotAsk = r.robotAsk;
    toast(`${x.no} is first in the robot's list. Claude reads it at the next robot run.`, 'done');
  } catch (e) { toast(e); if (btn) { btn.disabled = false; btn.textContent = 'Robot, Read This'; } return; }
  const now = payNow(no), box = now && partOf(no, 'rb'); if (box) box.innerHTML = robotAskHtml(now, drawn(no).dataset.i, full());
}
/** Is the slide there for this admin on this payment? (payActions in one word: nobody else has it open, no pair holds it, no rule stops them.) */
const mayConfirm = (x) => !checkingNow(x) && !heldNow(x) && !(S.todo.doubles || []).some((d) => d.link && d.link.from === x.no) && !confirmBlocked(x) && !nobodyNow(x);
/** Is the slide there now: it may be, and the payment history has answered (or could not be read, which the warnings say). */
const slides = (x) => mayConfirm(x) && histState(x) !== 'wait';
/**
 * Slide to Confirm, or what stops it: another admin holds the payment (the owner may take it over with a reason), or it waits for a
 * decision on the Doubles page. 2.126.0: Reject is a line of its own under Details (payCard), so it is never beside the slide; it is there
 * whenever nobody else holds the payment (rejecting the double is one way to decide). The slide carries the payment's number and the amount
 * on it, and it is not there while its payment history is on its way (payWarn says so in the place of the warnings).
 */
function payActions(x, i) {
  if (checkingNow(x)) return superAdmin() ? `<button class="btn alt" type="button" data-takeover="${i}">Take It Over (Super Admin)</button>` : '';
  // 2.102.0: held because its money was recorded from the bank already: one button links the slip there.
  const l = (S.todo.doubles || []).filter((d) => d.link && d.link.from === x.no);
  if (l.length === 1) return linkBtn(l[0].link) + '<button class="btn alt" type="button" data-go="todo" data-tab="doubles">Open Doubles</button>';
  if (heldNow(x)) return '<button class="btn alt" type="button" data-go="todo" data-tab="doubles">Open Doubles</button>';
  const blocked = confirmBlocked(x);
  if (blocked) return `<p class="msg infonote">${esc(blocked)}</p>` + nobodyNote(x)
    + (superAdmin() && stuckWith(S.me.email, x) ? `<button class="btn alt" type="button" data-superpay="${i}">Confirm as Super Admin</button>` : '')
    + (superAdmin() && overrideTopUp(S.me.email, x, true) ? `<button class="btn alt" type="button" data-bosspay="${i}">Confirm as Super Admin (You Are Responsible)</button>` : ''); // 2.85.2
  // 2.103.0, nobodyNote: about this super admin's own membership, and no other super admin: no slide that fails
  return nobodyNote(x) || (histState(x) === 'wait' ? '' : swipe('pay', i, 'confirmed', `Slide to Confirm ${R(x.amount)}`, { no: x.no, amt: x.amount }));
}
/**
 * 2.82.0: "Withdraw my recording" on a payment this admin recorded (or Claude recorded for them) that still waits for its first check
 * (claim.js withdrawBlock, the server's own rule). It is never on anyone else's payment.
 * 2.93.0 (fewer money tools): no button of its own: it is a choice in the Reject box (askReject, "I recorded this by mistake").
 */
export const canWithdraw = (x) => full() && !!(S.me && S.me.email) && !withdrawBlock(S.me.email, x);
/**
 * 2.87.0: "Ask Claude to fix this" on a payment or a bank line (full admins): kept for Claude's next run (lib/adminapprovals.js
 * adminClaudeAsk). Claude answers with a proposal in Approvals, or says there why it cannot. what: 'payment' (ref P-…) or 'line' (L…).
 */
export const askClaudeBtn = (what, ref) => (full() && ref ? `<button class="btn alt sm" type="button" data-askclaude="${esc(what)}" data-ref="${esc(ref)}">${what === 'payment' ? 'Ask Claude to Fix This' : 'Ask Claude to fix this'}</button>` : '');
export async function askClaude(t) {
  const what = t.dataset.askclaude, ref = t.dataset.ref;
  const note = await askText(`Ask Claude to fix ${what === 'line' ? 'this bank line' : ref}? Claude reads it at its next run and answers in Approvals: a proposal two admins approve, or why it cannot.`,
    { label: 'What looks wrong? (optional, no phone or ID numbers)', ok: 'Ask Claude', required: false });
  if (note == null) return;
  try {
    const r = await run('adminClaudeAsk', what === 'line' ? { what, key: ref, note } : { what, no: ref, note }, 'Asking…');
    t.disabled = true; t.textContent = `Asked (${r.no})`;
    toast(`Asked (${r.no}). Claude answers in Approvals after its next run.`, 'done');
  } catch (e) { toast(e); }
}
/** 2.93.0: withdraw it, the reason already given in the Reject box ("I recorded this by mistake"). */
export async function withdrawSend(x, why, sameAs = '') {
  try {
    const r = await run('adminWithdrawPayment', { no: x.no, why, ...(sameAs ? { sameAs } : {}) }, 'Withdrawing…');
    toast(`${x.no} is withdrawn.${r.freed ? ` Its bank ${r.freed === 1 ? 'line is' : 'lines are'} free again.` : ''}`, 'done');
    return true;
  } catch (e) { toast(e); return false; }
}
/** The payments a pair on the Doubles page holds back from Confirm (adminDoubles stops), for this payment; null when none. */
export function heldNow(x) {
  const by = (S.todo.doubles || []).filter((d) => (d.stops || []).includes(x.no)).map((d) => (d.a.no === x.no ? d.b.no : d.a.no));
  return by.length ? by : null;
}
/** Confirming waits for the payment history's answer, by the slide, a button or a key: said, and true. */
export function histWaits(x) { if (histState(x) !== 'wait') return false; toast(`${HIST_WAIT} Wait a moment, then confirm ${x.no}.`, 'hint'); return true; }
/**
 * 2.46.0: a super admin confirms a payment that both admins at work are stopped from confirming (claim.js stuckWith), with a
 * reason (logged). The server checks every rule again.
 */
export async function superConfirm(no, amt) {
  const x = payAsSeen(no, amt); if (!x || histWaits(x)) return;
  const other = stuckWith(S.me.email, x); if (!other) return;
  const why = await askText(`Confirm ${x.no} (${R(x.amount)}) as super admin? You and ${other} both handled it, so neither of you can confirm it the normal way. Compare the slip and the bank line first.`, { label: 'Why, at least 10 letters (it goes in the log)', ok: 'Confirm it' });
  if (why == null) return;
  if (why.trim().length < 10) return toast('Say why, in at least 10 letters.', 'hint');
  const amountWhy = await askAmount(x); if (amountWhy == null) return;
  const line = await askBank(x); if (line == null) return;
  if (!payAsSeen(no, amt)) return;
  try { await confirmNow(x, { superWhy: why.trim(), ...(amountWhy ? { amountWhy } : {}), ...line }, 'Confirming…'); toast(`${x.no} confirmed`, 'done'); } catch (e) { toast(e); }
  await loadTodo(); renderTodo();
}
/**
 * 2.85.2 (the owner's decision of 25 Dec 2026): a super admin confirms a top-up Claude suggested for them (claim.js overrideTopUp), with a
 * reason and the tick, held responsible. Only that one rule is lifted; the server checks every other rule again (open the bank line first).
 */
export async function bossConfirm(no, amt) {
  const x = payAsSeen(no, amt); if (!x || !overrideTopUp(S.me.email, x, superAdmin()) || histWaits(x)) return;
  const why = await askText(`Confirm top-up ${x.no} (${R(x.amount)}) yourself? Claude suggested it for you, so normally a different admin confirms it. Open the bank line and the slip and compare them first. Your name and reason are kept, and you are responsible for it.`,
    { label: `Why you confirm it yourself, at least ${OVERRIDE_MIN} letters (it goes in the log)`, ok: 'Confirm it', tick: OVERRIDE_TICK });
  if (why == null) return;
  const bad = overrideProblem(why, true); if (bad) return toast(bad, 'hint');
  const amountWhy = await askAmount(x); if (amountWhy == null) return;
  const line = await askBank(x); if (line == null) return;
  if (!payAsSeen(no, amt)) return;
  try { await confirmNow(x, { override: { why: why.trim(), own: true }, ...(amountWhy ? { amountWhy } : {}), ...line }, 'Confirming…'); toast(`${x.no} confirmed`, 'done'); } catch (e) { toast(e); }
  await loadTodo(); renderTodo();
}
/**
 * 2.48.0: the slip or the bank line shows another amount (claim.js amountStop, or the server's words in said). The admin says why the
 * amount is right, or stops and corrects it. Resolves to the reason, '' when nothing differs, or null when the admin stops.
 */
export async function askAmount(x, said = '') {
  const wrong = said || amountStop(x); if (!wrong) return '';
  const why = await askText(`Check the amount of ${x.no}`, { label: `${wrong} If the slip is right, cancel and use "Slip Shows a Different Amount?" under Details on the payment. If ${R(x.amount)} is right, say why, in at least 10 letters (it goes in the log)`, ok: `${R(x.amount)} is right`, danger: true });
  if (why == null) return null;
  if (why.trim().length < 10) { toast('Say why, in at least 10 letters. Nothing was confirmed.', 'hint'); return null; }
  return why.trim();
}
/**
 * 2.104.0: a saved statement covers the paid date and the payment has no bank line (lineask.js): its line, or why there is none. From the
 * payment's history when it was read (bank); said: the server asked, so the lines are read now. Resolves to { lineKey }, { noLineWhy }, {}
 * when nothing is asked, or null when the admin stops.
 */
export async function askBank(x, said = '') {
  let b = (((S.hist || {})[x.no] || {}).data || {}).bank || null;
  if (said) b = (await run('adminPayHistory', { no: x.no }, 'Reading the bank lines…')).bank || { stop: said, lines: [] };
  return b ? askLine(x, b) : {};
}
/**
 * Confirm on the server; when it asks something this page did not know of (another amount, the bank line), ask and send it once more.
 * 2.126.0: with the amount that stood on the slide or button (sawAmount): the server refuses when the payment has another one now.
 */
export async function confirmNow(x, more = {}, busyText = false) {
  try { return await run('adminDecidePayment', { no: x.no, decision: 'confirmed', sawAmount: Number(x.amount), ...more }, busyText); } catch (e) {
    // 2.83.0, the review of #326: a top-up with credit added by hand that day for the same difference: the admin says it is not the same money.
    if (x.topUpOf && !more.handOk && /^Possible double:/.test(String(e.message))) {
      if (!await askSure(`${e.message}`, 'It is not the same money: confirm')) throw e;
      return confirmNow(x, { ...more, handOk: true }, busyText);
    }
    if (asksLine(e.message) && !more.lineKey && !more.noLineWhy) {
      const line = await askBank(x, e.message); if (!line) throw e;
      return confirmNow(x, { ...more, ...line }, busyText);
    }
    const m = String(e.message).match(/^(.*) Correct the amount, or say why it is right/);
    if (!m || more.amountWhy) throw e;
    const amountWhy = await askAmount(x, m[1]); if (!amountWhy) throw e;
    return confirmNow(x, { ...more, amountWhy }, busyText);
  }
}
/** The owner takes a payment over from another admin, with a reason (logged on the server). */
export async function takeOver(no) {
  const x = payNow(no); if (!x) return payGone(no);
  const why = await askText(`Take ${x.no} over from ${x.checking ? x.checking.by : 'the other admin'}?`, { label: 'Why (it goes in the log)', reasons: 'takeOver', ok: 'Take it over' });
  if (why == null) return;
  claimFor(x, { takeOver: true, reason: why });
}
/**
 * Claim a payment for this admin (adminChecking). Another admin holding it: the card shows who and the controls hide.
 * Resolves to true when it is this admin's. A failed call does not stop the admin: the server checks again on Confirm.
 * 2.25.0: the claim says this admin site sends heartbeats (live), and the heartbeat starts (beatStart).
 */
export async function claimFor(x, extra = {}) {
  if (!x || !full()) return false;
  try {
    const r = await run('adminChecking', { no: x.no, live: true, ...extra }, extra.takeOver ? 'Taking it over…' : false);
    x = payNow(x.no) || x; // the list may have been read again meanwhile
    if (r && r.by) {
      x.checking = { by: r.by, email: '(another admin)', at: r.at, until: r.until, seen: r.seen || null }; delete (S.mine || {})[x.no];
      const line = claimNow(x).line || `${r.by} is checking it`;
      toast(`${x.no}: ${/[.!?]$/.test(line) ? line : line + '.'} Pick a different one.`, 'hint');
      if ($('todolist')) renderTodo();
      return false;
    }
    if (r && r.mine) {
      (S.mine = S.mine || {})[x.no] = msOf(r.until); x.checking = { by: S.me.name || 'You', email: S.me.email, at: new Date(), until: r.until, seen: r.seen || null };
      beatStart(x.no);
      if (r.tookOver) { toast(`${x.no} is yours now.`, 'done'); if ($('todolist')) renderTodo(); }
    }
    return true;
  } catch (e) { if (extra.takeOver) toast(e); return !extra.takeOver; }
}
/** Give back this admin's claim (moving to another payment, or leaving the list): the other admins can take it at once. */
export function releaseClaim(no) {
  if (no && B.no === no) beatStop();
  if (!no || !(S.mine || {})[no]) return;
  delete S.mine[no];
  run('adminChecking', { no, release: true }, false).catch(() => {});
}
/*
 * Still checking (2.25.0, the owner, 19 December 2026): while this admin has a payment they hold open, and the page is showing
 * (document.visibilityState 'visible'), the site tells the server once a minute (adminChecking with beat). The server then keeps
 * the claim for 3 more minutes (claim.js CLAIM_IDLE_MIN), and the other admins read "checking now". The heartbeat stops when the
 * card is closed or the admin opens another payment (releaseClaim, which also gives it back), when they decide it (beatStop),
 * and while the page is hidden (the app closed, the phone locked, another tab): then the claim is free 3 minutes later. It also
 * stops 10 minutes (TOUCH_IDLE_MIN) after the admin last touched, typed, scrolled or came back to the page (2.27.2: the page
 * shown again counts, so the heartbeat starts again after a long phone lock), so a laptop left open does not keep a payment.
 * One call a minute for the one open card; nothing is logged.
 */
const BEAT_MS = 60e3;
const B = { no: '', t: 0 };
let usedAt = Date.now();
for (const ev of ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart']) addEventListener(ev, () => { usedAt = Date.now(); }, { capture: true, passive: true });
/** The payment this admin's site is sending heartbeats for, or ''. */
export const beating = () => B.no;
export function beatStart(no) {
  if (!no || (B.no === no && B.t)) return;
  beatStop(); B.no = no; B.t = setInterval(beat, BEAT_MS);
}
export function beatStop() { clearInterval(B.t); B.t = 0; B.no = ''; }
async function beat() {
  const no = B.no;
  if (!no || document.visibilityState !== 'visible' || Date.now() - usedAt > TOUCH_IDLE_MIN * 60e3) return;
  let x = payNow(no);
  if (!x) { beatStop(); return; } // decided (here or by another admin): nothing to hold
  let r;
  try { r = await run('adminChecking', { no, beat: true }, false); } catch (e) { return; } // no connection: try again next minute
  if (B.no !== no) return; // the admin moved on meanwhile
  x = payNow(no) || x;
  if (r && r.mine) { (S.mine = S.mine || {})[no] = msOf(r.until); x.checking = { ...(x.checking || {}), seen: r.seen, until: r.until }; return; }
  beatStop(); delete (S.mine || {})[no];
  if (r && r.free) { claimFor(x); return; } // nobody holds it: it is this admin's again, as when it is opened
  if (r && r.by) {
    // Another admin took it after this admin's claim ended: it stays theirs, and this admin is told.
    x.checking = { by: r.by, email: '(another admin)', at: r.at, until: r.until, seen: r.seen || null };
    toast(`${no}: ${r.text || `${r.by} is checking this now.`} Pick a different one.`, 'hint');
    if ($('todolist')) renderTodo();
  }
}
// Back on the page (the phone unlocked, the tab shown again): say so at once, then once a minute again.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  usedAt = Date.now(); // 2.27.2: coming back to the page is the admin being there
  if (!B.no) return;
  clearInterval(B.t); B.t = setInterval(beat, BEAT_MS); beat();
});
/** "Read the proof": what the proof itself says, next to the payment (proofread.js). Only a help for the admin. */
const slipDay = (d) => fmtDate(new Date(d + 'T12:00:00'));
/**
 * The slip as this page read it, in one line ("Slip: R75 · 3 Dec · BP0042"), each part ticked or crossed against the payment.
 * 2.14.0: drawn ticks and crosses (theme.css .il, .rb), never "?": what was not found on the slip is left out of the short line,
 * and a slip with nothing read from it says so in words.
 */
function readLine(x) {
  const f = x.read, c = compare({ refs: [], ...f }, x);
  const bit = (v, t) => (v === 'none' ? '' : `<span class="rb ro-${v}">${esc(t)}<span class="sr-only">${v === 'ok' ? ' (same)' : ' (different)'}</span></span>`);
  const bits = [bit(c.amount, (f.amounts || []).map(R).join(', ')), bit(c.date, (f.dates || []).length ? slipDay(f.dates[0]) : ''), bit(c.ref, (f.refs || []).length ? f.refs[0] : '')].filter(Boolean);
  return bits.length ? `Slip: ${bits.join(' ')}` : 'Nothing found on the slip';
}
function readoutHtml(x) {
  if (x.read.error) return `<p class="muted">${esc(x.read.error)}</p>`;
  const f = x.read, c = compare({ refs: [], ...f }, x), cls = { ok: 'yes', differs: 'no', none: 'open' };
  const row = (k, v, label, found) => `<li class="ro-${v} ${cls[v]}">${label}: ${v === 'none' ? 'not found on the proof' : esc(found)}${v === 'ok' ? ' (same)' : v === 'differs' ? ' (different)' : ''}</li>`;
  const day = slipDay;
  // 2.75.0: a cash deposit slip often has no BP reference (the bank line may show a name, or nothing): not a warning for a payment
  // whose method is "Cash deposit" (only that: never "Bank deposit", nor an EFT whose slip only looks like a deposit slip).
  const dep = isDeposit(x.method) || f.kind === 'deposit';
  const refRow = isDeposit(x.method) && c.ref === 'none' ? '<li class="info">Reference: none needed for a cash deposit</li>' : row('r', c.ref, 'Reference', (f.refs || []).join(', '));
  const more = dep ? `${f.where ? `<li class="info">Paid at: ${esc(f.where)}</li>` : ''}${f.depositor ? `<li class="info">Depositor: ${esc(f.depositor)}</li>` : ''}` : '';
  // The full reading, in the card's Details (2.32.0: its one line is at the top of the card, slipLineHtml).
  const line = readLine(x);
  return `<details class="fold ro-fold"><summary>${line}</summary><ul class="ro il">${row('a', c.amount, 'Amount', f.amounts.map(R).join(', '))}${refRow}${row('d', c.date, 'Date', (f.dates || []).map(day).join(', '))}${(f.times || []).length ? `<li class="info">Time: ${esc(f.times.join(', '))}</li>` : ''}${f.ref ? `<li class="info">Reference typed by the payer: ${esc(f.ref)}</li>` : ''}${more}</ul>
    <p class="muted">Machine reading can be wrong. Always look at the proof yourself.</p></details>`;
}
/**
 * Read one slip on this phone. The reading takes seconds, and by then another payment can be open or the list read again: it is kept for
 * its own number, and drawn only where that payment is on the screen.
 */
export async function readProofFor(no, btn) {
  const x = payNow(no); if (!x || !x.file) return;
  const file = x.file; let read;
  if (btn) { btn.disabled = true; btn.textContent = 'Reading… (the first time takes longer)'; }
  /** The payment as it is now, with this slip still on it. */
  const now = () => { const n = payNow(no); return n && n.file === file ? n : null; };
  try {
    read = await readProof(await slips.bytes(file), /\.pdf(\?|$)/i.test(file)); // 2.78.0: the same bytes as the picture
    // Kept on the payment for the money check: the reference links the bank line, the time orders payments within a day.
    if (!read.error) runBg('adminSaveProofFacts', { no, facts: proofFacts(read) }, (r) => {
      const m = [sameSlipMsg(no, r), ...((r && r.flags) || [])].filter(Boolean).join('; '); if (!m) return;
      toast(m, 'problem');
      const n = now(); if (!n || String(n.checks || '').includes(m)) return;
      n.checks = [n.checks, m].filter(Boolean).join('; '); paintWarn(n); countsShown();
    });
  } catch (e) { read = { error: 'Could not read this proof. Look at it yourself.' }; }
  (S.slipReads = S.slipReads || {})[no] = { file, read };
  const n = now(); if (!n) return;
  n.read = read; n.autoTried = true;
  const box = partOf(no, 'ro'); if (!box) return;
  box.innerHTML = readoutHtml(n);
  paintWarn(n);
  const ln = partOf(no, 'pl'); if (ln) ln.innerHTML = slipLineHtml(n); // 2.126.0: beside the slip
  const k = partOf(no, 'pk'); if (k) k.innerHTML = kindAskHtml(n, drawn(no).dataset.i); // 2.75.0: "This looks like a cash deposit slip. Is it?"
}
/** What is kept on the payment from a read (adminSaveProofFacts); 2.75.0: a cash deposit slip's kind, time, place and depositor. */
export const proofFacts = (f) => ({ amounts: f.amounts, dates: f.dates, times: f.times, ref: f.ref, accounts: f.accounts, edited: f.edited,
  ...(f.time ? { time: f.time } : {}), ...(f.kind === 'deposit' ? { kind: 'deposit', where: f.where || '', depositor: f.depositor || '' } : {}) });
/** Read the proofs on the payment cards by themselves, one at a time, while the cards are showing (no tap needed). */
let autoReading = false;
export async function autoReadProofs() {
  if (autoReading) return; autoReading = true;
  try {
    for (;;) {
      const x = ((S.todo && S.todo.payments) || []).find((p) => p.file && !p.gone && !p.read && !p.autoTried && partOf(p.no, 'ro'));
      if (!x) break;
      x.autoTried = true;
      await readProofFor(x.no, partOf(x.no, 'ro').querySelector('[data-readproof]'));
    }
  } finally { autoReading = false; }
}
/** Proof-of-payment pictures on the payment cards: fetched a few at a time, tapping one opens the large view. */
export async function loadThumbs() {
  // Only the open payment has one: a payment on the list uses no data until it is opened.
  const todo = [...document.querySelectorAll('[data-thumb]:not([data-done])')];
  let n = 0;
  const worker = async () => {
    while (n < todo.length) {
      const b = todo[n++]; b.dataset.done = '1';
      try {
        const src = await slips.picture(b.dataset.thumb); // 2.78.0: downloaded once, read from the same bytes (slipkeep.js)
        if (!src || !document.body.contains(b)) { if (!src) { b.textContent = 'No picture'; b.classList.add('nothumb'); } continue; }
        const img = new Image(); img.alt = 'Proof of payment';
        img.onload = () => { b.textContent = ''; b.appendChild(img); };
        img.onerror = () => { b.textContent = 'No picture'; b.classList.add('nothumb'); };
        img.src = src;
      } catch { b.textContent = 'No picture'; b.classList.add('nothumb'); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}
/**
 * A credit change asked before 2.34.0, still waiting (adminCreditDecide). 2.34.0 (the owner's trim of 19 Dec 2026): any full admin
 * confirms it with one tap, the one who asked included; new credit changes are made at once by one full admin (members.js).
 */
export function creditCard(x) {
  return `<div class="card"><h2 style="margin-top:0">${esc(x.bp)} · ${esc(x.member || '')}</h2>${kv([['Change', `${x.amount < 0 ? 'Take off' : 'Add'} ${R(Math.abs(x.amount))}`], ['Why', x.reason], ...(x.ref ? [['Payment', x.ref]] : []), ['Asked by', `${x.recordedBy} · ${fmtWhen(x.at)}`]])}
    <p class="muted">Asked before this update. One full admin is enough now: check it, then confirm.</p>
    <button class="btn" type="button" data-credit="${esc(x.no)}" data-ok="1">Confirm</button><button class="btn alt" type="button" data-credit="${esc(x.no)}" data-ok="0">Reject</button></div>`;
}
/** One of a list of To do by its own number (2.126.0), never by its place: the list is read again behind the page. Gone: said, and drawn again. */
function byNo(list, no) { const x = (S.todo[list] || []).find((y) => y.no === no); if (!x) { toast(goneWords(no), 'problem'); renderTodo(); } return x; }
export async function decideCredit(no, ok) {
  const x = byNo('credits', no); if (!x) return;
  const note = ok ? '' : await askText('Reject this?', { label: 'Why? (kept in the log)', reasons: 'notCredit', ok: 'Reject', danger: true });
  if (note == null) return;
  run('adminCreditDecide', { no: x.no, decision: ok ? 'confirmed' : 'rejected', note }, 'Saving…').then((r) => {
    noteDone({ key: `credit:${x.no}`, title: 'Money paid ahead', amount: Math.abs(x.amount), who: x.member || x.bp, code: x.no, how: ok ? 'Confirmed' : 'Rejected' });
    S.todo.credits = S.todo.credits.filter((c) => c.no !== x.no); toast(ok ? `Done${r.usedFor && r.usedFor.length ? ': paid ' + r.usedFor.join(', ') + ' from it' : ''}` : 'Rejected', 'done'); renderTodo(); updateTitle();
  }, (e) => toast(e));
}
/** Approve (or Run again) on a fix. 2.103.0: one that makes a payment confirmed again (a restore) follows "Who confirms payments": the sentence. */
const approveBtn = (x, words) => { const off = confirmFixBlock(S.soc, S.me, x.kind); return off ? `<p class="msg infonote">${esc(off)} This would make a payment confirmed again.</p>` : `<button class="btn" type="button" data-fix="${esc(x.no)}" data-ok="1">${words}</button>`; };
/** 2.89.0: on a cellphone change or a fix this super admin asked for and may confirm alone now. */
const ALONE_ASK = '<p class="muted">You asked for this. You may confirm it alone: "Super admin confirms alone" is on. It is kept in the log.</p>';
/**
 * 2.29.0: a new cellphone number (the member's own or the next of kin's), asked by one admin, waiting for a different full admin
 * (adminCellDecide). Once confirmed, a WhatsApp message for the OLD number, so the member hears about it if they did not ask.
 */
export function cellCard(x) {
  const whose = x.who === 'main' ? 'Member\'s own number' : `Next of kin ${x.person || ''}`.trim();
  if (x.done) return `<div class="card"><h2 style="margin-top:0">${esc(x.bp)} · ${esc(x.member || '')}</h2><p class="msg ok">${x.done === 'confirmed' ? 'Changed. Tell the old number, in case the member did not ask for this.' : 'Rejected. Nothing was changed.'}</p>${x.wa ? `<a class="btn wa" href="${esc(x.wa)}" target="_blank" rel="noopener">WhatsApp the old number</a>` : ''}</div>`;
  const me = String(S.me.email || '').toLowerCase(), mine = asksOther(x, me, aloneNow()), own = !mine && asksOther(x, me); // 2.89.0: own: they asked, and confirm it alone
  return `<div class="card"><h2 style="margin-top:0">${esc(x.bp)} · ${esc(x.member || '')}</h2>${kv([['Whose', whose], ['From', x.from || 'none'], ['To', x.to], ['Asked by', `${x.askedBy} · ${fmtWhen(x.at)}`]])}
    <p class="muted">The cellphone number is used to sign in, so check with the member (phone the old number if you can) before you confirm.</p>
    ${own ? ALONE_ASK : ''}${mine ? '<p><span class="apchip wait">Asked by you · waiting for a second admin</span></p><p class="muted">A different full admin must confirm it.</p>' : `<button class="btn" type="button" data-cell="${esc(x.no)}" data-ok="1">Confirm</button><button class="btn alt" type="button" data-cell="${esc(x.no)}" data-ok="0">Reject</button>`}</div>`;
}
export async function decideCell(no, ok) {
  const x = byNo('cells', no); if (!x || x.done) return;
  const note = ok ? '' : await askText('Reject this?', { label: 'Why? (kept in the log)', reasons: 'notCell', ok: 'Reject', danger: true });
  if (note == null) return;
  run('adminCellDecide', { no: x.no, decision: ok ? 'confirmed' : 'rejected', note }, 'Saving…').then((r) => {
    x.done = ok ? 'confirmed' : 'rejected'; x.wa = (r && r.wa) || ''; noteDone({ key: `cell:${x.no}`, title: 'New cellphone number', who: x.member || x.bp, code: x.no, how: ok ? 'Confirmed' : 'Rejected' }); toast(ok ? 'Changed' : 'Rejected', 'done'); renderTodo(); updateTitle();
  }, (e) => toast(e));
}
/**
 * 2.31.0: a fix asked by one full admin, waiting for a different full admin (adminFixDecide). 2.34.0 (the owner's trim of 19 Dec
 * 2026): only undoing a confirmed payment, paying a family more than the bank has shown, moving a bank line, the day a person was
 * asked for and the start of the waiting period still need a different full admin (adminnav.js needsSecond); a fix of another kind
 * asked before 2.34.0 (Claude's copies, a paid date, a proof, marking a member as left, closing with removals) any full admin
 * approves, the one who asked included. The card shows what it does in numbers (the summary), why, and who asked.
 */
export function fixCard(x) {
  // 2.38.0: after the missing "Used for" line repair, offer to run the money check now (usedline.js runCheckBtn). 2.41.0: and after
  // money out is booked from the bank statement.
  if (x.done) return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(x.label || '')}</h2><p class="msg ok">${x.done === 'confirmed' ? 'Approved and done.' : 'Rejected. Nothing was changed.'}</p>${x.doneNote ? `<p class="muted">${esc(x.doneNote)}</p>` : ''}${x.done === 'confirmed' && ['usedLine', 'bankRepair', 'bookOut'].includes(x.kind) ? runCheckBtn() : ''}</div>`;
  const two = fixTwo(x);
  const me = String(S.me.email || '').toLowerCase(), mine = two && asksOther(x, me, aloneNow(), true), own = two && !mine && asksOther(x, me, false, true); // 2.89.0
  const tried = x.lastTry && x.lastTry.error ? `<p class="msg err">Last try by ${esc(x.lastTry.by || 'an admin')}: ${esc(x.lastTry.error)} Nothing was changed. If it cannot be made any more, choose Reject.</p>` : '';
  // 2.55.13: a fix that stopped while it was being made (the server stopped): never made again by an ordinary Approve.
  if (x.status === 'running') return stuckFixCard(x);
  const yes = approveBtn(x, 'Approve');
  return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(x.label || '')}</h2>${kv([['What', x.summary || ''], ...kinAsk(x), ...leftAsk(x), ...stopAsk(x), ...reverseAsk(x), ...joinAsk(x), ...moreAsk(x), ...moveAsk(x), ...finalAsk(x), ['Why', x.reason || ''], ['Asked by', `${x.askedBy || ''} · ${fmtWhen(x.at)}`]])}
    <p class="muted">${two ? 'Check it against the records before you approve. Nothing has changed yet; both names are kept in the log.' : 'Asked before this update. One full admin is enough now: check it against the records, then approve. Nothing has changed yet.'}</p>${tried}
    ${own ? ALONE_ASK : ''}${mine ? `<p><span class="apchip wait">Asked by you · waiting for a second admin</span></p><p class="muted">A different ${confirmFixBlock(S.soc, null, x.kind) ? 'super' : 'full'} admin must approve it.</p>` : `${yes}<button class="btn alt" type="button" data-fix="${esc(x.no)}" data-ok="0">Reject</button>`}</div>`;
}
/**
 * 2.55.13: a fix being made by an admin (status running). Under 2 minutes: someone is making it now. After that it stopped part way
 * (the server stopped): the admin looks at the activity log and the records first. "Run again" makes it again; a fix that moves money
 * keeps a record that it was made (fixes.js fixOnce), so it never moves money twice. "Reject" (2.56.1: was "Not accepted") when it was made after all.
 */
function stuckFixCard(x) {
  const at = !x.runAt ? 0 : x.runAt.toMillis ? x.runAt.toMillis() : new Date(x.runAt).getTime() || 0, busy = at && Date.now() - at < 2 * 60e3;
  return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(x.label || '')}</h2>${kv([['What', x.summary || ''], ['Why', x.reason || ''], ['Asked by', `${x.askedBy || ''} · ${fmtWhen(x.at)}`], ['Being made by', `${x.runBy || 'an admin'}${at ? ` · ${fmtWhen(x.runAt)}` : ''}`]])}
    ${busy ? '<p class="muted">Another admin is making this right now. Open To do again in a few minutes.</p>'
    : `<p class="msg warn">This stopped while it was being made. Look at the activity log and the records first. If it was made, choose Reject (nothing changes). If it was not, choose Run again.</p>
    ${approveBtn(x, 'Run again')}<button class="btn alt" type="button" data-fix="${esc(x.no)}" data-ok="0">Reject</button>`}</div>`;
}
/**
 * Approve (tap twice: it is done at once, as the asker's own action) or Reject (with why; 2.56.1: was "Not accepted"). 2.34.0: a paid date or a proof
 * asked before 2.34.0 is one tap (adminnav.js tapTwice). 2.55.13: Run again (a fix that stopped while it was being made) is two taps.
 */
export async function decideFix(no, ok, btn) {
  const x = byNo('fixes', no); if (!x || x.done) return;
  if (ok && btn && (tapTwice(x) || x.status === 'running')) return twoStep(btn, () => sendFix(x, true, ''));
  if (ok) return sendFix(x, true, '');
  const note = await askText(`Reject ${x.no}?`, { label: 'Why? (the admin who asked sees this)', reasons: 'notFix', ok: 'Reject', danger: true });
  if (note == null) return;
  if (!ok && note.trim().length < 3) return toast('Say why it is rejected.', 'hint');
  return sendFix(x, ok, note);
}
function sendFix(x, ok, note) {
  return run('adminFixDecide', { no: x.no, decision: ok ? 'confirmed' : 'rejected', note, ...(ok && x.status === 'running' ? { again: true } : {}) }, 'Saving…').then((r) => {
    x.done = ok ? 'confirmed' : 'rejected'; x.doneNote = ok ? fixDoneNote(r && r.result) : ''; noteDone({ key: `fix:${x.no}`, title: x.label || 'A fix', who: x.bp || '', code: x.no, how: ok ? 'Approved' : 'Rejected' }); toast(ok ? 'Approved and done' : 'Rejected', 'done'); renderTodo(); updateTitle();
  }, (e) => { toast(e); loadTodo().then(renderTodo, () => {}); });
}
/**
 * What an approved fix answered, in a line (contributions owed again after an undo, what was undone from Claude's copies). 2.41.0:
 * exported for Fix the money, which approves the same fixes.
 */
export function fixDoneNote(r) {
  if (!r || typeof r !== 'object') return '';
  if (r.callId && r.no && r.done != null && !Array.isArray(r.done)) return stopDone(r); // 2.76.0: a stopped contribution
  if (r.earlyMore) return moreDone(r); // 2.110.0
  if (r.moveHelp) return moveDone(r); // 2.118.0
  if (r.finalEarly) return finalDone(r); // 2.120.0
  if (r.already) return 'It had already been made before it stopped. Nothing was made again.'; // 2.55.13 (fixes.js fixOnce)
  if (Array.isArray(r.booked) && r.total != null) { // 2.41.0: money out booked from the bank statement
    return `${r.booked.length} ${r.booked.length === 1 ? 'booking' : 'bookings'} in the ledger, ${R(r.total)} in all (${r.booked.map((b) => `${b.entry} ${R(b.amount)}`).join(', ') || 'none'}).`
      + `${(r.skipped || []).length ? ` Not booked, still open: ${r.skipped.map((x) => x.id).join(', ')}.` : ''} Payments, members and payouts did not change.`;
  }
  if (Array.isArray(r.done) && Array.isArray(r.failed)) return `${r.done.length} undone${r.failed.length ? `; not undone: ${r.failed.join(', ')}` : ''}.`;
  if (Array.isArray(r.owes)) return r.owes.length ? `Owed again: ${r.owes.join(', ')}.` : 'Nothing is owed again.';
  if (Array.isArray(r.removed)) return `Closed. Kept owing: ${(r.kept || []).length}; marked as left: ${r.removed.length}.`;
  if (Array.isArray(r.added) && Array.isArray(r.skipped)) { // 2.38.0: the missing "Used for" line repair
    return `${r.added.length} "Used for" ${r.added.length === 1 ? 'line' : 'lines'} added (${r.added.map((a) => `${a.bp} ${a.id}`).join(', ') || 'none'}). Nobody's credit changed.${r.skipped.length ? ` Skipped: ${r.skipped.map((a) => `${a.bp} ${a.id}`).join(', ')}.` : ''}${r.notFixed ? ` ${r.notFixed} not fixed: check by hand (Fix the money shows why).` : ''}`;
  }
  if (Array.isArray(r.holds) && !r.restored) { // 2.39.1: the holds after a restore checked again
    return `${r.holds.length} ${r.holds.length === 1 ? 'hold' : 'holds'} changed (${r.holds.map((h) => `${h.bp} ${h.callId} ${h.how === 'void' ? 'void' : 'put back'}`).join(', ') || 'none'}). Nobody's money or credit changed.${r.requests ? ` ${r.requests} open support ${r.requests === 1 ? 'request' : 'requests'} checked again.` : ''}`;
  }
  if (Array.isArray(r.moved) && Array.isArray(r.undone)) { // 2.40.0: the bank line repair
    const seen = r.moved.filter((m) => m.notSeen).map((m) => m.from);
    return `${r.moved.length} bank ${r.moved.length === 1 ? 'line' : 'lines'} moved (${r.moved.map((m) => `${m.from} to ${m.to}`).join(', ') || 'none'}); ${r.undone.length} ${r.undone.length === 1 ? 'payment' : 'payments'} undone (${r.undone.map((u) => u.no).join(', ') || 'none'}).`
      + `${seen.length ? ` Now not seen in the bank: ${seen.join(', ')}.` : ''}${r.skipped && r.skipped.length ? ` Not done, still open: ${r.skipped.map((s) => s.id).join(', ')}.` : ''}`;
  }
  if (r.restored) { // 2.37.0: a payment undone by mistake, confirmed again
    const holds = (r.holds || []).filter((h) => h.how !== 'stays').map((h) => `${h.callId} ${h.how === 'void' ? 'void' : h.how === 'back' ? 'put back' : 'ended'}`);
    return `${r.no} is confirmed again.${(r.paid || []).length ? ` Paid: ${r.paid.join(', ')}.` : ''}${r.credit > 0 ? ` ${R(r.credit)} to credit.` : ''}${holds.length ? ` Holds: ${holds.join(', ')}.` : ''}`;
  }
  return '';
}
/**
 * A member asked for a new secret code: one tap makes a sign-in link (2.29.0: admins never see codes; the member chooses the new one
 * with it), then the admin sends it on WhatsApp to the number on file.
 */
export function codeCard(x, i) {
  if (x.sent) return `<div class="card"><h2 style="margin-top:0">${esc(x.member)}</h2><p class="msg ok">The sign-in link is ready. Send it to ${esc(first(x.member))} on WhatsApp. They choose their new code with it.</p><a class="btn wa" href="${esc(x.wa)}" target="_blank" rel="noopener">WhatsApp ${esc(first(x.member))}</a></div>`;
  return `<div class="card"><h2 style="margin-top:0">${esc(x.member)}</h2>${kv([['BP number', x.bp], ['Asked', fmtWhen(x.at)]])}
    <p class="muted">Asked for a new secret code. A sign-in link goes to the WhatsApp number we have on file, and they choose their own new code with it.</p>
    <button class="btn" type="button" data-codesend="${i}">Send sign-in link</button><button class="btn alt" type="button" data-codeno="${i}">Close without sending</button></div>`;
}
export function sendCode(i) {
  const x = S.todo.codes[i]; if (!x || x.sent) return;
  run('adminMember', { bp: x.bp, op: 'link' }, 'Making a link…').then((r) => { x.sent = true; x.wa = r.wa; renderTodo(); updateTitle(); }, (e) => toast(e));
}
export function dismissCode(i) {
  const x = S.todo.codes[i]; if (!x) return;
  run('adminMember', { bp: x.bp, op: 'dismissCodeRequest' }, 'Closing…').then(() => { S.todo.codes.splice(i, 1); renderTodo(); updateTitle(); }, (e) => toast(e));
}
/** How long the member's family list would be once this change (and the ones before it for the same member) is approved. */
/**
 * 2.56.1 (item 10 of the admin review): a change that would make the list longer than 14 is never offered to approve (the server
 * refuses it): the card says what to do instead.
 */
/** The family change a slide is drawn for: by its id, not by its place in the list (2.126.0). */
const appOf = (i) => ({ no: ((S.todo.approvals || [])[i] || {}).id || '' });
const approveOrStop = (i, n) => (tooManyAfter(n) ? `<p class="msg warn">${esc(TOO_MANY)}</p>` : swipe('app', i, '1', 'Slide to approve', appOf(i)));
export function listAfter(x, i) {
  const e = (S.brief || {})[x.bp]; if (!e) return null;
  const step = (y) => (y.kind === 'remove' || y.kind === 'merge' || y.kind === 'move' ? -1 : ['fix', 'replace', 'correct'].includes(y.kind) ? 0 : 1); // a merge takes one entry off (2.19.0); a move off this list, a replacement swaps one (2.21.0)
  const before = (S.todo.approvals || []).slice(0, i).filter((y) => y.bp === x.bp).reduce((a, y) => a + step(y), 0);
  return Math.max(0, Number(e.fam || 0) + before + step(x));
}
export function appCard(x, i) {
  // 2.17.0: a protected name fix (the person died, has a support request, or had one not accepted for the names): a different
  // full admin approves it.
  if (x.kind === 'fix') return `<div class="card"><h2 style="margin-top:0">Name change: ${esc(x.person.name)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['Was', x.from], ['Becomes', x.person.name], ['Why two admins', `The person ${x.why}`], ['Asked by', x.keyedBy], ['Sent', fmtWhen(x.submittedAt)]])}
    <p class="muted">A support request is checked against this name. Approve only if the name on the list was really spelt wrong, not to make it fit a certificate. A different full admin approves it.</p>
    <button class="btn bad" type="button" data-app="${i}" data-ok="0">Reject</button>${swipe('app', i, '1', 'Slide to approve', appOf(i))}</div>`;
  const n = listAfter(x, i);
  // A corrected relationship or birth date, and a person put back on the list (famchange.js): a different full admin approves.
  const c = changeCard(x, S.soc);
  if (c) return `<div class="card"><h2 style="margin-top:0">${esc(c.title)}</h2>
    ${kv([...c.rows, ...(x.kind === 'putback' && n ? [['List after', `${n} of 14`]] : [])])}
    <p class="muted">${esc(c.note)}</p>
    <button class="btn bad" type="button" data-app="${i}" data-ok="0">Reject</button>${approveOrStop(i, n)}</div>`;
  // 2.19.0: a person listed twice on one family list (next of kin and dependant) becomes one entry. A different full admin approves.
  if (x.kind === 'merge') {
    const k = x.keep || {}, dr = x.drop || {}, ms = (v) => { const d = toDate(v); return d ? d.getTime() : 0; }, earlier = ms(dr.addedAt) && ms(dr.addedAt) < ms(k.addedAt);
    return `<div class="card"><h2 style="margin-top:0">Merge: ${esc(x.person.name)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['Keep', `Next of kin · covered · ${k.relationship || 'no relationship'} · added ${fmtDate(k.addedAt) || '(no date)'}`], ['Remove', `Dependant · ${dr.relationship || 'no relationship'} · added ${fmtDate(dr.addedAt) || '(no date)'}`],
      ...(k.relationship !== dr.relationship ? [['Relationship after', x.person.relationship || 'none', 'kvbad']] : []), ['On the list since', `${fmtDate(earlier ? dr.addedAt : k.addedAt) || '(no date)'}${earlier ? ' (the earlier date, of the dependant entry)' : ''}`],
      ['Asked by', x.keyedBy], ['Sent', fmtWhen(x.submittedAt)], ...(n ? [['List after', `${n} of 14`]] : [])])}
    <p class="muted">The same person is on the list twice. The next of kin is covered too, so the dependant entry is removed; the next of kin keeps its cellphone and the earlier date added. A different full admin approves it.</p>
    <button class="btn bad" type="button" data-app="${i}" data-ok="0">Reject</button>${approveOrStop(i, n)}</div>`;
  }
  // 2.21.0: a different person in the place of one listed (a name change that is not a spelling fix): a new date.
  if (x.kind === 'replace') return `<div class="card"><h2 style="margin-top:0">New person: ${esc(x.person.name)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['In place of', `${x.from}${x.fromAddedAt ? ' (on the list since ' + fmtDate(x.fromAddedAt) + ')' : ''}`], ['Relationship', x.person.relationship || ''], ...sameNameRows(x), ...waitKv(x), ...(x.reason ? [['Why', x.reason]] : []), ['Asked by', x.keyedBy], ['Sent', fmtWhen(x.submittedAt)]])}
    <p class="muted">Every first name is different, so this is another person, not a spelling fix. ${esc(x.from)} leaves the list (kept under Removed), and ${esc(x.person.name)} is added with today's date.</p>
    <button class="btn bad" type="button" data-app="${i}" data-ok="0">Reject</button>${approveOrStop(i, n)}</div>`;
  // 2.21.0: a baby moved to a parent's list. A different full admin approves; both lists change together.
  if (x.kind === 'move') {
    const soon = newbornNoWait({ ...x.person, addedAt: Date.now() });
    return `<div class="card"><h2 style="margin-top:0">Move: ${esc(x.person.name)}</h2>
    ${kv([['From', `${x.bp} · ${x.member}${x.fromRelationship ? ' (' + x.fromRelationship + ')' : ''}, on the list since ${fmtDate(x.fromAddedAt) || '(no date)'}`], ['To (a parent)', `${x.toBp} · ${x.toMember} (${x.person.relationship})`], ['Born', `${fmtDate(x.person.born)} · birth certificate seen`],
      ['Waiting period', soon ? `None: a parent adds their baby within ${NEWBORN_DAYS} days of birth` : `More than ${NEWBORN_DAYS} days after birth: support starts on the earlier of the two lists' dates`], ['Asked by', x.keyedBy], ['Sent', fmtWhen(x.submittedAt)]])}
    <p class="muted">One person, one entry: the baby leaves ${esc(x.bp)}'s list in the same step. A different full admin approves it.</p>
    <button class="btn bad" type="button" data-app="${i}" data-ok="0">Reject</button>${approveOrStop(i, n)}</div>`;
  }
  return `<div class="card"><h2 style="margin-top:0">${esc(x.person.name)}</h2>
    ${kv([['Member', x.bp + ' · ' + x.member], ['Relationship', x.person.relationship], ['As', x.person.role === 'next-of-kin' ? 'Next of kin' : 'Dependant'], ...(x.person.cell ? [['Cellphone', x.person.cell]] : []), ...(x.person.born ? [['Born', `${fmtDate(x.person.born)}${x.person.bornSeen ? ' · birth certificate seen' : ''}`]] : []), ...sameNameRows(x), ...waitKv(x), ['Keyed in by', x.keyedBy], ['Sent', fmtWhen(x.submittedAt)], ...(n ? [['List after', `${n} of 14${n > 14 ? ' (too many: the list holds 14)' : ''}`]] : [])])}
    ${x.overLimit ? '<p class="muted">Over the limit: only a full admin can approve it (the second of two full admins).</p>' : ''}
    <button class="btn bad" type="button" data-app="${i}" data-ok="0">Reject</button>${approveOrStop(i, n)}</div>`;
}
/** The waiting period and the limit of 2 on an addition (2.21.0), for the admin who approves it. Nothing while the rule is off. */
function waitKv(x) {
  // 2.21.1: when and how the member asked, as keyed in (shown whether or not the waiting period is on).
  const p = x.person || {}, asked = p.askedOn ? [['Member asked', `${fmtDate(p.askedOn)} · ${p.askedHow || 'how not recorded'}${p.askedProof && p.askedProof.note ? ` · Proof: ${p.askedProof.note}` : ''}`]] : [];
  if (!waitOn(S.soc)) return asked;
  const today = new Date(Date.now() + 2 * 36e5).toISOString().slice(0, 10);
  const early = p.askedOn && p.askedOn < today ? [['Counted from', 'The day of approval. The earlier day asked counts only after a super admin checks the proof (Super admin on the member page).']] : [];
  const soon = noWaitNow(x);
  return [...asked, ...early, ...alsoRows(x, S.soc), ['Waiting period', soon ? `None: a parent adds their baby within ${NEWBORN_DAYS} days of birth` : `Supported ${waitLong(isThree(today, S.soc))} after approval${threeOn(S.soc) > today ? `, or three months when approved on or after ${fmtDate(threeOn(S.soc))}` : ''}`],
    ...(x.firstList ? [['First family list', `Not counted in the limit of ${MAX_NEW} new people in 12 months`]] : []),
    ...(x.overLimit ? [['Over the limit', `New person number ${x.overLimit.n} in 12 months (the limit is ${MAX_NEW}). Why: ${x.overLimit.reason}`, 'kvbad']] : [])];
}
/** The red "Names do not match" label (2.18.0; 2.32.0: was "Name hold") beside a held request's title, on To do and in Phone the family. */
const HOLD_PILL = ' <span class="pill">Names do not match</span>';
/** The red "Support was on hold" label (2.23.0; 2.32.0: was "Hold clash"): on hold on the date of death, or the hold ended less than 72 hours before it. */
const CLASH_PILL = ' <span class="pill">Support was on hold</span>';
/** 2.94.0: on a request rejected because support was on hold (rejectedFor 'hold'): what the family can see now. */
const HOLD_SEEN = 'The dates of the hold were added to this request. The member sees them when signed in (Report a death, Your requests).';
/** The member's holds when the death was reported (2.23.0, kept on the request), compact, under the checks. 2.94.0: not the ones the red box says. */
function holdsHtml(x) {
  const d = deathHold(x), said = d ? d.said : [], list = (Array.isArray(x.holds) ? x.holds : []).filter((h) => !said.includes(h));
  return list.length ? `<div class="holdsbox"><p class="muted"><b>${d && d.of.length === 1 ? 'Other support holds' : 'Support holds'}</b> (the end is when the payment reached the app; a death up to 72 hours later is still stopped)</p>${holdsList(list, esc)}</div>` : '';
}
/**
 * The ✗ and ✓ on a request card, problems first (2.18.0). 2.94.0 (the owner, 26 Dec 2026: "the timeline thing, with clear stop"):
 *   1. one red bar "This cannot be approved" with everything that stops it (holds.js badLines, each stop said once); for a support hold
 *      its dates as a timeline (deathHold), or the server's words when the request has no times. 2.97.0: names that do not match are a
 *      stop too, but not in this bar: their own box (nameHoldHtml, always there on a name hold) says it, with the names and the steps;
 *   2. "Please check" (gold): the other ✗. They do not stop it, but two different full admins must approve it;
 *   3. the checks passed, folded ("6 checks are fine").
 * On an approved request nothing stops it any more, so there is no red bar. 2.56.1: in plain words (checkWords).
 */
function checksHtml(x) {
  const all = badLines(x, x.waitBlock ? waitBlockText(x) : ''), open = ['pending', 'disputed'].includes(x.status), d = open && deathHold(x);
  const stops = open ? all.filter((c) => c.kind) : [], bar = stops.filter((c) => c.kind !== 'names'), see = all.filter((c) => !stops.includes(c)), p = (t) => `<p>${esc(checkWords(t))}</p>`;
  const held = d ? deathHoldWords(d).map(p).join('') + deathHoldHtml(d, x.dateOfDeath, esc) : stops.filter((c) => c.kind === 'hold').map((c) => p(c.t)).join('');
  const passed = x.passed ? x.passed.split(/; (?!undone on )/) : []; // "Was marked as left … by mistake; undone on …" is one check
  return `${bar.length ? `<section class="hbox bad"><h3>${icon('stop')}<span>This cannot be approved</span></h3><div class="hbin">${held}${bar.filter((c) => c.kind !== 'hold').map((c) => p(c.t)).join('')}
      ${stops.some((c) => c.kind === 'hard') ? '<p class="muted">As it was when the death was reported. The app checks again when you save.</p>' : ''}</div></section>` : ''}
    ${see.length ? `<div class="msg warn pchk"><span class="mh">${open ? 'Please check' : 'To check when it was reported'}</span>${see.map((c) => p(c.t)).join('')}${open && !stops.length ? '<p class="muted">Two different full admins must approve this one.</p>' : ''}</div>` : ''}
    ${passed.length ? `<details class="okchk"><summary>${icon('check')}<span>${passed.length === 1 ? '1 check is fine' : `${passed.length} checks are fine`}</span></summary><ul class="checks ok il">${passed.map((c) => `<li class="yes">${esc(c)}</li>`).join('')}</ul></details>` : ''}`;
}
/**
 * A death in the waiting period (2.21.0, waitBlock): marked by the server on an open request when the start date was set. A stop:
 * the request cannot be approved; the admins decide what to do with it (Disputed or Rejected, and phone the family).
 */
const waitBlockText = (x) => `Waiting period: ${x.waitBlock.back ? 'the member came back on' : x.personId === 'main' ? 'the main member joined on' : 'added on'} ${fmtDate(x.waitBlock.back || x.waitBlock.listed)}, supported from ${fmtDate(x.waitBlock.from)}. The death is before that`;
/** 2.50.0: approved, but members still have time to pay another contribution: this one waits its turn. */
const lineText = (x) => { const at = (S.line || {})[x.no]; return `Waits its turn${at ? `, opens about ${fmtDate(at)}` : ''}`; };
const lineBox = (x) => `<p class="msg ok">${esc(lineText(x))}. Members pay one contribution at a time, so it opens by itself when the one before it has had its 5 days. Then share it with the group from Money.</p>`;
/** Who reported it, with their number: only full admins get it (2.55.6; the server leaves it out for a limited admin). */
const reporter = (x) => nameCase(x.claimant) + (x.claimantCell ? ' · ' + x.claimantCell : '');
/**
 * The statuses one admin may choose (2.55.6): never back or Rejected once the contribution was opened (callId: the server refuses it
 * too). A name hold and a death in the waiting period are never Approved, and the admin who reported the death never approves it.
 */
const statusChoices = (x) => statusList(x, reportedByMe(x, S.me));
/**
 * 2.127.1 (the owner, 2 Jan 2027, who could not find them): first on an opened request, outside any fold: the death certificate, and once
 * approved (also in line, or paid) the death notice picture. The picture goes by the request's number, as a finished request has no place in
 * the open list (app.js noticeOf). .fin: full admins only, as before; the certificate is for every admin, as before.
 */
function certFirst(x) {
  const both = slipBtn(x, 'View death certificate') + (['approved', 'paid'].includes(x.status) ? `<button class="btn alt fin" type="button" data-notice="${esc(x.no)}">Make a death notice picture</button>` : '');
  return both ? `<div class="row certrow">${both}</div>` : '';
}
export function reqCard(x, i) {
  const st = x.status;
  // The approve form's boxes are new (empty) each time the card is drawn: fill the names and certificate number from what the
  // robot read. The ID number is never filled: only its last 4 digits are kept, and the line under the box compares the typed one.
  const fill = robotReqFill(x.robotRead), idLine = robotIdLine(x.robotRead);
  const status = x.nameHold ? ['Status', 'On hold: names do not match', 'kvbad'] : ['Status', st === 'disputed' ? 'Disputed (more checks needed)' : sc(st)];
  const person = nameCase(x.person); // 2.20.2: capitals per word, as typed or not (display only)
  const details = `${kv([['Member', x.bp + ' · ' + nameCase(x.member)], ['Who passed away', `${person} (${x.role === 'Main member' ? 'main member' : x.relationship || x.role})`], ['Date of death', fmtDate(x.dateOfDeath)], ['Reported by', reporter(x)], ['Received', fmtWhen(x.receivedAt)], status, ['Approved by', x.approvedBy], ['Contribution', x.callId || (waitsInLine(x) ? lineText(x) : '')]])}
    ${checksHtml(x)}${holdsHtml(x)}
    ${x.keyedBy && x.keyedBy !== 'Member' ? `<p class="muted">Reported by ${esc(x.keyedBy)} for the member.</p>` : ''}
    ${st !== 'approved' && x.bankLetter ? letterBox(x, i) : ''}
    ${st === 'pending' || st === 'disputed' ? robotReqHtml(x) + replaceCertHtml(x, i) : ''}
    ${x.nameHold ? '' : phoneHtml(x, i)}`;
  // 2.56.1 (item 8 of the admin review): once approved, the card is about paying the family, so the request's details fold away and
  // what to do now (fill in, approve, pay) is near the top.
  return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(person)}${x.nameHold ? HOLD_PILL : ''}${x.holdClash ? CLASH_PILL : ''}</h2>
    ${certFirst(x)}${certHistoryHtml(x)}
    ${st === 'approved' ? `<details class="fold"><summary>Request details</summary>${details}</details>` : details}
    <div class="fin">
      ${stoppedNote(x)}${rejectAskHtml(x, i)}${nameHoldHtml(x, i)}${clearedHtml(x)}
      ${x.nameHold ? '<p class="msg err lock lockln">Locked: Approved is not possible while the names do not match.</p>' : ''}
      ${x.waitBlock && st !== 'approved' ? '<p class="msg err lock lockln">Locked: Approved is not possible. The death is in the waiting period.</p>' : ''}
      ${x.holdClash && st !== 'approved' ? '<p class="msg err lock lockln">Locked: Approved is not possible. Support was on hold (see the red box above). The app checks again when you save.</p>' : ''}
      ${st !== 'approved' && !x.nameHold && reportedByMe(x, S.me) ? '<p class="msg warn lock lockln">You reported this death, so a different full admin approves it.</p>' : ''}
      ${(x.parts || []).length ? '<p class="muted lockln">Part of the money was already paid, so this stays Approved until the final part. To stop further payments, use Stop further payments below.</p>' : x.callId && st === 'approved' ? `<p class="muted lockln">Members are paying ${esc(x.callId)}, so this stays Approved. If something is wrong, do not pay the family: use Approved by mistake? below.</p>` : ''}
      ${st === 'pending' && x.firstApproval && !x.nameHold ? `<div class="card infocard"><p><b>First approval by ${esc(x.firstApproval.by)}</b>${x.firstApproval.at ? ', ' + esc(fmtWhen(x.firstApproval.at)) : ''}: ${esc(x.firstApproval.reason)}</p>
        <ul class="checks bad il">${(x.firstApproval.warns || []).map((c) => `<li class="no">${esc(checkWords(c))}</li>`).join('')}</ul>
        <p class="muted">${x.firstApproval.email === S.me.email ? 'A different full admin must approve it too.' : 'Check every point in the red box yourself. Then tap Approve this request to open the contribution, or Something is wrong (dispute), or Reject.'} Certificate no. ${esc(x.firstApproval.certNo)}, ${esc(idEnding(x.firstApproval))}.</p></div>` : ''}
      ${st === 'pending' && !x.firstApproval && !x.nameHold && !reportedByMe(x, S.me) ? `${fill.cs || fill.cn || fill.cno ? '<p class="msg warn robotfill">Filled in by Claude — check it against the certificate.</p>' : ''}
        <label for="ik${i}">What the death certificate shows</label><select id="ik${i}" data-idkind="${i}">${ID_KINDS.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select>
        <p class="muted" id="ikn${i}" hidden>Two different full admins always approve this one: write why below. The certificate number still counts only once.</p>
        <div id="idb${i}"><label for="id${i}" id="idl${i}">${ID_KINDS[0][2]}</label><input id="id${i}" inputmode="numeric" maxlength="13" data-idcheck="${i}"></div>
        ${idLine ? `<p id="idr${i}" class="${idLine.bad ? 'msg err' : 'muted'} robotid">${esc(idLine.text)}</p>` : ''}
        <label for="cs${i}">Surname on the death certificate</label><input id="cs${i}" autocomplete="off" value="${esc(fill.cs)}">
        <label for="cn${i}">First names on the death certificate</label><input id="cn${i}" autocomplete="off" value="${esc(fill.cn)}">
        <p class="muted">Names must match the family list (${esc(person)}): the same surname and at least one of the first names. If they do not, the request goes on a name hold: it cannot be approved, and only two full admins can reject it.</p>
        <label for="cno${i}">Death certificate number</label><input id="cno${i}" autocomplete="off" maxlength="24" value="${esc(fill.cno)}">
        <label class="check"><input type="checkbox" id="sc${i}"><span>I checked with the member (needed if a note about the age or the ID number shows)</span></label>
        <label for="rs${i}">Why approve with the warnings above (needed if any show; then a second full admin approves too)</label><input id="rs${i}" maxlength="200">
        <p class="muted">Never approved: support on hold on the date of death, a hold that ended less than 72 hours before the death, a death before the person was listed, in the waiting period or before the group went live, or the joining fee not paid.</p>` : ''}
      ${reqButtons(x, i)}
      ${st === 'approved' ? `${waitsInLine(x) ? lineBox(x) : payoutPanel(x, i)}${stopBox(x, i)}` : ''}
    </div>
    <label for="nt${i}">Note (optional)</label><input id="nt${i}">
    <button class="btn alt" type="button" data-req="${i}" data-no="${esc(x.no)}">Save note</button></div>`;
}
/**
 * 2.56.1 (item 3 of the admin review): what a full admin decides, as buttons with plain names, in place of the Status list and one
 * Save (an admin chose Approved and then had to find Save under the note). Each sends what Save sent, with the new status; the server
 * rules are the same (adminUpdateRequest). Approve this request: the boxes above are checked on the page first, then a second tap.
 * Reject: the reason shows first, then "Reject this request" (two taps). Something is wrong (dispute): it stays open, as Disputed
 * (more checks needed), and the admins phone the family. Save note: only the note (and "I phoned the member"), the status stays.
 */
function reqButtons(x, i) {
  const b = requestButtons(x.status, statusChoices(x));
  if (!full()) return b.approve || b.reject ? '<p class="muted">A full admin approves, rejects or disputes it.</p>' : '';
  const go = (to, cls, words) => `<button class="btn ${cls}" type="button" data-reqgo="${i}" data-no="${esc(x.no)}" data-to="${to}">${words}</button>`;
  // 2.88.2 (the owner, 25 Dec 2026): the admin who gave the first approval sees it is done and waiting, not an Approve the server refuses.
  const firstMine = x.firstApproval && x.firstApproval.email && x.firstApproval.email === S.me.email;
  return `${x.status === 'disputed' ? '<p class="muted">Disputed: something needs more checks first. It stays open until a full admin approves or rejects it.</p>' : ''}
    ${b.approve && firstMine ? '<p><span class="apchip wait">Approved by you · waiting for a second admin</span></p>' : b.approve ? go('approved', '', 'Approve this request') : ''}${b.pending ? go('pending', 'alt', 'Back to pending') : ''}${b.dispute ? go('disputed', 'alt', 'Something is wrong (dispute)') : ''}
    ${b.reject ? `<button class="btn alt bad" type="button" data-reqrj="${i}" aria-expanded="false" aria-controls="rjb${i}">Reject</button>
    <div id="rjb${i}" hidden>${reasonHtml('rj' + i, 'rejectRequest', { label: 'Why it is not approved (only admins see this)', attrs: 'maxlength="200"' })}<p class="muted">${x.holdClash ? `If you choose "${esc(REASONS.rejectRequest[0])}", the family sees the dates of the hold on their request. For any other reason the` : 'The'} family reads "Not approved. An admin will contact you to explain." It then goes to Phone the family, and the death can be reported again.</p>
    ${go('rejected', 'bad', 'Reject this request')}</div>` : ''}`;
}
/**
 * A finished support request (2.20.2: Paid or Rejected, folded at the end of Support requests): what happened, to look back on.
 * Nothing can be changed here: a paid request can no longer change, and the server refuses changes to a request rejected for the
 * names. The money is under Money (the contribution), and for full admins only.
 */
export function doneReqCard(x) {
  const paid = x.status === 'paid', notes = (x.notes || []).slice(-1);
  const why = x.rejectedFor === 'name-mismatch' ? 'The names on the certificate are not the same as on the family list (two full admins)' : x.rejectedReason || ''; // 2.55.6: why, as the admin typed it (admins only)
  return `<div class="card donereq"><h2 style="margin-top:0">${esc(x.no)} · ${esc(nameCase(x.person))}</h2>
    ${certFirst(x)}
    ${kv([['Member', x.bp + ' · ' + nameCase(x.member)], ['Who passed away', `${nameCase(x.person)} (${x.role === 'Main member' ? 'main member' : x.relationship || x.role || 'family'})`], ['Date of death', fmtDate(x.dateOfDeath)], ['Reported by', nameCase(x.claimant)], ['Received', fmtWhen(x.receivedAt)],
      ['Status', sc(x.status)], ['Why', why], [paid ? 'Approved by' : 'Rejected by', paid ? x.approvedBy : x.rejectedBy], ['Contribution', x.callId],
      // Money only for full admins, as everywhere.
      ['Family received', paid && full() && Number(x.paidAmount) > 0 ? `${R(x.paidAmount)}${x.paidAt ? ' on ' + fmtDate(x.paidAt) : ''}` : ''],
      // 2.57.2: a snapshot, kept when the family was paid; members who paid later are not in it.
      ...(paid && x.finalEarly ? [['Final payment', 'The family took it as its last payment, as agreed']] : []),
      [x.finalEarly ? 'Collected when it was closed' : 'Collected when the family was paid', paid && full() && Number(x.collected) > 0 ? R(x.collected) : '']])}
    ${x.rejectedFor === 'hold' ? `<p class="muted">${HOLD_SEEN}</p>` : ''}
    ${notes.map((n) => `<p class="muted">Last note: ${esc(n)}</p>`).join('')}
    <p class="muted">Finished: nothing to do here.${paid && x.callId ? ` The payment and its proof are under Money, ${esc(x.callId)}.` : ''}</p></div>`;
}
/**
 * What Claude read from the death certificate (robotRead), with what differs from the report or the first approval in red. After
 * a first approval the ID it read is compared with the ID on the request. Only a help: every warning and the two-admin rule stay.
 */
function robotReqHtml(x) {
  const rr = x.robotRead; if (!rr) return nameCheckHtml(x);
  // 2.17.1: on a name hold the names are shown once, in the names box ("Names do not match" since 2.18.0).
  const name = x.nameHold ? '' : [rr.names, rr.surname].filter(Boolean).join(' ');
  const bits = [name, rr.certNo ? `certificate no. ${rr.certNo}` : '', rr.dateOfDeath ? `died ${fmtDate(rr.dateOfDeath)}` : ''].filter(Boolean).join(' · ');
  const f = x.firstApproval, idLine = f ? robotIdLine(rr, { onRequest: f }) : null;
  return `<p class="muted robotread">Claude read the certificate: ${esc(bits || 'nothing clear')} (${esc(rr.confidence || 'low')})${rr.notes ? '. ' + esc(rr.notes) : ''}</p>
    ${nameCheckHtml(x)}${robotReqDiffs(rr, x).map((d) => `<p class="msg err robotdiff">${esc(d)}</p>`).join('')}${idLine ? `<p class="${idLine.bad ? 'msg err' : 'muted'} robotid">${esc(idLine.text)}</p>` : ''}`;
}
/**
 * The name check (2.17.0): "Names match", or why the names may not match, in red. On a name hold nothing here: the "Names to
 * check" panel shows the mismatch once (2.17.1).
 */
function nameCheckHtml(x) {
  const n = x.nameHold ? null : nameCheckLines(x.nameCheck); if (!n) return '';
  return n.lines.map((l) => `<p class="msg ${n.ok ? 'ok' : 'err'} namecheck">${esc(l)}</p>`).join('');
}
/** Phone the person who reported it, and the tick that is saved with the request (adminUpdateRequest phoned). */
const phoneHtml = (x, i) => !full() ? '<p class="muted">A full admin phones the family.</p>' : `<a class="btn wa" href="tel:${esc(x.claimantCell)}">Phone ${esc(first(x.claimant))}</a>
  <label class="check" id="phl${i}"><input type="checkbox" id="ph${i}" ${x.phoned ? 'checked' : ''}><span>I phoned the member</span></label>`;
/**
 * The two names side by side (2.18.0), each word green when it counts as the same and red, underlined, when it does not. The words
 * are marked by names.js nameWords: the server's own name check, so the page never says a word matches that the server would not
 * count (one letter slip only in a first name of more than 3 letters; the whole surname exactly).
 */
function namesCmpHtml(listName, certSurname, certNames, listLabel, certLabel) {
  // 2.20.2: the family-list name with capitals per word; the certificate's names stay as printed (they are what is checked). The
  // marks do not change: the name check ignores capitals.
  const list = nameCase(listName), m = nameWords(list, { surname: certSurname, names: certNames });
  const words = (ws) => ws.map((x) => `<span class="${x.ok === true ? 'nw-ok' : x.ok === false ? 'nw-no' : 'nw'}">${esc(x.w)}</span>`).join(' ');
  return `<div class="nhcmp"><p><small>${esc(listLabel)}</small><b>${words(m.list) || esc(list || '(no name)')}</b></p><p><small>${esc(certLabel)}</small><b>${words(m.cert) || '(no names read)'}</b></p></div>`;
}
/** What the family said on the phone about a hold (2.18.0, To do > Phone the family), in the admins' words. */
const ANSWER = { 'new-cert': 'They will send a new certificate', differ: 'The certificate is right: names differ', 'no-answer': 'No answer' };
/** The phone calls about the hold, without the WhatsApp messages sent from Phone the family (2.19.1). */
const phoneCalls = (x) => ((x.phoneFamily && x.phoneFamily.calls) || []).filter((c) => c.answer !== 'whatsapp');
/** The last phone call about the hold, for the request card: "Phoned by Admin B, Thu, 10 Dec 08:12: No answer". */
function lastCallHtml(x) {
  const c = phoneCalls(x).slice(-1)[0]; if (!c) return '';
  return `<p class="muted nhcall">Phoned by ${esc(c.by)}${c.at ? ', ' + esc(fmtWhen(c.at)) : ''}: <b>${esc(ANSWER[c.answer] || c.answer)}</b>.</p>`;
}
/** An admin who did not agree to reject it (2.18.0, "I don't agree: keep it on hold"): who, when and why. */
function disagreedHtml(h) {
  return (h.disagreements || []).map((d) => `<p class="msg warn nhdis"><b>${esc(d.by)} did not agree to reject it</b>${d.at ? ', ' + esc(fmtWhen(d.at)) : ''}${d.ask && d.ask.by ? ` (${esc(d.ask.by)} asked)` : ''}. Why: "${esc(d.reason)}". The hold stays.</p>`).join('');
}
/**
 * A request on a name hold (2.17.0; one panel since 2.17.1; a red problem box since 2.18.0): the names on the certificate do not
 * match the family list, so it cannot be approved. The mismatch is shown once, side by side with each word marked, with what to do
 * in order: 1. phone the family, kindly, and ask whether a wrong or unclear certificate was sent (a phone call never confirms who it
 * is: only the certificate counts); 2. one of the choices, each folded until opened so the card stays short:
 *   "Claude misread it": the names as printed are checked again (adminNameHold 'misread'); if they match, the hold is cleared
 *     and a different full admin gives the final approval.
 *   "The names really differ": ask to reject (adminNameHold 'reject', with a reason for the second admin); a different full admin
 *     confirms or does not agree (rejectAskHtml). Only then is the member told. While an ask waits, this fold is not shown.
 *   "The family sent a new certificate": the card's "Replace the death certificate" fold.
 * The server rules are the same as in 2.17.0; this is how they are shown.
 */
/**
 * 2.56.1 (item 11 of the admin review): the family's answer on the phone, on the request itself (it was a second card for the same
 * request under Phone the family). The buttons work on Phone the family's list (phoneCall, familyWa), found by the request's number.
 */
function familyAnswers(x) {
  const pi = (S.todo.phone || []).findIndex((p) => p.no === x.no); if (pi < 0 || !full()) return '';
  const link = wa(x.claimantCell, familyWaMsg(x, S.me && S.me.name, S.soc.name || SOCIETY_NAME));
  return `<div class="card infocard say"><p><b>What to say</b></p>
      <p>"We are sorry for your loss. We are checking the names on the certificate, because they are not the same as on the family list. Was the right certificate sent?"</p>
      <p class="muted">Do not promise anything. Only the certificate counts.</p></div>
    ${link ? `<a class="btn wagreen" href="${esc(link)}" target="_blank" rel="noopener" data-fwa="${pi}">${icon('chat')}WhatsApp ${esc(first(x.claimant))}</a>` : ''}${triedHtml(x, false)}
    <p class="muted">What did the family say (on the phone or WhatsApp)?</p>
    <button class="btn alt" type="button" data-fcall="${pi}" data-ans="new-cert">They will send a new certificate</button>
    <button class="btn alt" type="button" data-fcall="${pi}" data-ans="differ">Right certificate: names differ</button>
    <button class="btn alt" type="button" data-fcall="${pi}" data-ans="no-answer">No answer: try again later</button>`;
}
function nameHoldHtml(x, i) {
  const h = x.nameHold, v = nameHoldView(h, x.nameCheck); if (!v) return '';
  const ask = h.rejectAsk, rf = robotReqFill(x.robotRead);
  const fill = rf.cs || rf.cn ? rf : { cs: h.certSurname || '', cn: h.certNames || '' };
  const boxes = (p) => `<label for="${p}s${i}">Surname as printed</label><input id="${p}s${i}" autocomplete="off" value="${esc(fill.cs)}">
    <label for="${p}n${i}">First names as printed</label><input id="${p}n${i}" autocomplete="off" value="${esc(fill.cn)}">`;
  const who = v.robot ? `Read by Claude (${v.robot})` : h.via === 'new certificate' ? `Held by ${h.by} after a new certificate${h.reason ? ` (${h.reason})` : ''}` : `Held by ${h.by}`;
  const misread = `<details class="nhopt"><summary>Claude misread it</summary>
      <p class="muted">Type the names exactly as printed. If they match the family list, the hold is cleared and a different full admin approves as usual.</p>
      ${boxes('h')}<button class="btn alt" type="button" data-nhmisread="${i}">Check the names</button></details>`;
  // The family's answer on the phone, for the second admin (they still look at the certificate themselves).
  const said = (phoneCalls(x).slice(-1)[0] || {}).answer === 'differ' ? 'The family says it is the right certificate. The names are different.' : '';
  const reject = ask ? '' : `<details class="nhopt" id="nhrj${i}"><summary>The names really differ</summary>
      <p class="muted">A different full admin confirms. Only then is the member told, kindly, and they can report the death again with the right certificate.</p>
      ${boxes('hr')}${reasonHtml('hrw' + i, 'namesDiffer', { label: 'Why (the second admin reads this)', value: said, attrs: 'maxlength="200" placeholder="Family says it is the right certificate"' })}
      <button class="btn bad" type="button" data-nhreject="${i}">Ask to reject</button></details>`;
  // 2.17.2: the third choice opens the card's "Replace the death certificate" fold (replaceCertHtml), so there is one form.
  const newCert = `<button class="nhpick" type="button" data-rcopen="${i}" aria-controls="rcf${i}">The family sent a new certificate</button>`;
  return clearStop('bad', 'Names do not match', `<p>It cannot be approved until this is sorted.</p>
    ${namesCmpHtml(v.list, h.certSurname, h.certNames, 'On the family list', 'On the death certificate')}
    <ul class="il nhparts">${v.parts.map((p) => `<li class="${p.ok ? 'yes' : 'no'}">${esc(p.text)}</li>`).join('')}</ul>
    <p class="muted">${esc(who)}${h.at ? ', ' + esc(fmtWhen(h.at)) : ''}. Only the certificate counts: the surname and at least one first name must match the family list.</p>
    ${v.close ? '<p class="msg warn">The names are close. Look at the certificate carefully: Claude may have misread it.</p>' : ''}
    ${disagreedHtml(h)}
    <ol class="nhsteps"><li><b>Phone ${esc(first(x.claimant))}.</b> Tell them kindly the names are being checked. Ask if a wrong or unclear certificate was sent.
      ${phoneHtml(x, i)}${lastCallHtml(x)}${familyAnswers(x)}</li>
    <li><b>Then choose one.</b>${full() ? misread + reject + newCert : '<p class="muted">A full admin decides it.</p>'}</li></ol>`, { cls: 'namehold' });
}
/**
 * An ask to reject a held request, waiting for a second full admin (2.18.0): "Reject: 1 of 2 admins", who asked, when and why,
 * three small steps (asked, a second admin confirms, the member is told), then "Confirm: names differ" or "I don't agree: keep it
 * on hold" (adminNameHold 'disagree', with a reason). The admin who asked sees it waiting, with no buttons: they can neither
 * confirm nor disagree with their own ask. The rule does not change: a rejection needs two different full admins.
 */
function rejectAskHtml(x, i) {
  const h = x.nameHold, ask = h && h.rejectAsk; if (!ask) return '';
  const mine = ask.byEmail === S.me.email, read = [ask.certNames, ask.certSurname].filter(Boolean).join(' ');
  const cert = [h.certNames, h.certSurname].filter(Boolean).join(' ');
  const why = ask.reason ? `Reason: "${esc(ask.reason)}"` : `They read: ${esc(read)}. ${esc(ask.why || '')}`;
  const act = !full() ? '<p class="muted">A full admin decides it.</p>' : mine ? '<p class="muted">You asked. A different full admin confirms it, or does not agree and keeps it on hold.</p>'
    : `<p class="muted">Look at the certificate yourself before you confirm.</p>
      <button class="btn bad" type="button" data-nhconfirm="${i}">Confirm: names differ</button>
      <div id="hdw${i}" hidden>${reasonHtml('hd' + i, 'keepHold', { label: 'Why you do not agree (needed)', attrs: 'maxlength="200" placeholder="Claude misread the first name"' })}</div>
      <button class="btn alt" type="button" data-nhdisagree="${i}">I don't agree: keep it on hold</button>`;
  return `<div class="card nhbad nhask"><div class="nhhead">${icon('warn')}<p><b>Reject: 1 of 2 admins</b><small>${esc(ask.by)} asked to reject it${ask.at ? ', ' + esc(fmtWhen(ask.at)) : ''}.</small></p></div>
    <ol class="nsteps"><li class="done"><i>${icon('check')}</i>${esc(first(ask.by))} asked</li><li class="now"><i>2</i>${mine ? 'Another admin confirms' : 'You confirm'}</li><li><i></i>Member told</li></ol>
    <p>${why}</p>${ask.reason && read && read !== cert ? `<p class="muted">They read: ${esc(read)}.</p>` : ''}
    ${act}</div>`;
}
/**
 * How a name hold ended, under the hold: "Claude misread" (2.17.0), or a new certificate whose names match (2.17.2). The admin who did
 * it is told a different full admin gives the final approval.
 */
function clearedHtml(x) {
  const c = x.nameCleared; if (!c) return '';
  const names = `${esc(c.certSurname)}, ${esc(c.certNames)}`;
  const what = c.via === 'new certificate'
    ? (c.was ? `Name hold cleared by ${esc(c.by)}: the names on the new certificate (${names}) match the family list.` : `${esc(c.by)} put a new certificate on it: the names (${names}) match the family list.`)
    : `Name hold cleared by ${esc(c.by)} (the certificate was misread: ${names}).`;
  return `<p class="muted">${what} ${c.byEmail === S.me.email ? 'A different full admin gives the final approval.' : ''}</p>`;
}
/**
 * The certificate history (2.17.2): each certificate an admin replaced, with who, when and why, and a button to open the old file
 * (it is kept until certificates are deleted, months after the family was paid). Also on the member page (members.js).
 */
export function certHistoryHtml(x) {
  const list = (x && x.certFiles) || []; if (!list.length) return '';
  const old = (c) => (c.file ? `<button class="link inl" type="button" data-file="${esc(c.file)}">Open the old certificate</button>`
    : /^https:\/\/(drive|docs)\.google\.com\//.test(String(c.driveUrl || '')) ? `<a class="link inl" href="${esc(c.driveUrl)}" target="_blank" rel="noopener noreferrer">Open the old certificate (Google Drive)</a>`
      : '<span class="muted">(old file deleted)</span>');
  return list.map((c) => `<p class="muted certhist">Certificate replaced by ${esc(c.by)}${c.at ? ', ' + esc(fmtWhen(c.at)) : ''}: ${esc(c.reason)}. ${old(c)}</p>`).join('');
}
/**
 * "Replace the death certificate" (2.17.2, adminReplaceCert) on an open request, for full admins: folded, so the card stays short.
 * The family sent a wrong or unclear certificate and the right one came another way (usually WhatsApp). The admin chooses the new
 * file and types the names exactly as printed on it; the server checks them against the family list again.
 */
function replaceCertHtml(x, i) {
  if (!full()) return '';
  return `<details class="rcfold" id="rcf${i}"><summary>Replace the death certificate</summary>
    <p class="muted">Keep the first one: it stays in the history. The names on the new certificate are checked against the family list again (${esc(nameCase(x.person))}). A different full admin gives the final approval.</p>
    <label for="rcfile${i}">New certificate (photo or PDF)</label><input id="rcfile${i}" type="file" accept="image/*,application/pdf">
    <label for="rcs${i}">Surname as printed on the new certificate</label><input id="rcs${i}" autocomplete="off">
    <label for="rcn${i}">First names as printed on the new certificate</label><input id="rcn${i}" autocomplete="off">
    ${reasonHtml('rcr' + i, 'newCert', { attrs: 'maxlength="200" placeholder="Right one sent on WhatsApp"' })}
    <button class="btn alt" type="button" data-rcsave="${i}">Save the new certificate</button></details>`;
}
/** "The family sent a new certificate" in the names box: open the card's replace fold and bring it into view. */
export function openReplace(i) {
  const d = $('rcf' + i); if (!d) return;
  d.open = true; d.scrollIntoView({ block: 'start', behavior: 'smooth' });
  const f = $('rcfile' + i); if (f) f.focus({ preventScroll: true });
}
/** Is a request still as the admin saw it (2.126.0)? Asked after a wait, before it is saved: another admin may have decided it or filled in its payment. */
export function sameRequest(x) {
  // The newest list there is: while something is typed on the page, S.todo is the one it was drawn from (todo.js holdList).
  return ((S.todoNew || S.todo || {}).requests || []).some((y) => itemMark('requests', y) === itemMark('requests', x));
}
/** Save the new certificate (adminReplaceCert), then To do again: the hold, Claude's read and the history change. */
export function replaceCert(i) {
  const x = S.todo.requests[i]; if (!x) return;
  const f = $('rcfile' + i) && $('rcfile' + i).files[0], v = (id) => ($(id + i) ? $(id + i).value.trim() : '');
  if (!f) return toast('Choose the new certificate first (a photo or PDF).', 'hint');
  if (!v('rcs') || !v('rcn')) return toast('Type the surname and the first names\nExactly as printed on the new certificate.', 'hint');
  if (v('rcr').length < 3) return toast('Say why the certificate is replaced.', 'hint');
  const data = { no: x.no, certSurname: v('rcs'), certNames: v('rcn'), reason: v('rcr') }; // 2.126.0: as it is now, before the picture is made ready
  return fileForUpload(f).then((file) => { if (!sameRequest(x)) throw new Error(goneWords(x.no)); return run('adminReplaceCert', { ...data, file }, 'Saving…'); }).then((r) => {
    toast(`${r.text}${(r.same || []).length ? ` Look: ${r.same.join('; ')}.` : ''}`, r.held || (r.same || []).length ? 'problem' : 'done');
    return loadTodo().then(() => todoView('requests'));
  }, (e) => toast(e));
}
/**
 * Reject, confirm, "Claude misread" or "I don't agree" on a name hold (adminNameHold). An ask to reject carries a reason for the
 * second admin (2.18.0); "I don't agree" needs one: the first tap shows the box, the next one saves.
 */
export function nameHoldAct(i, action) {
  const x = S.todo.requests[i]; if (!x) return;
  // The names typed under the choice that was opened: "Claude misread" (hs, hn) or "The names really differ" (hrs, hrn).
  const p = action === 'reject' ? 'hr' : 'h', box = (k) => ($(p + k + i) ? $(p + k + i).value : '');
  const certSurname = box('s'), certNames = box('n');
  const val = (id) => ($(id + i) ? $(id + i).value.trim() : '');
  if (action === 'reject' && val('hrw').length < 5) { toast('Say why, for the second admin\nFor example what the family said.', 'hint'); return $('hrw' + i) && reasonEl('hrw' + i).focus(); }
  if (action === 'disagree') {
    const w = $('hdw' + i);
    if (w && w.hidden) { w.hidden = false; return reasonEl('hd' + i).focus(); }
    if (val('hd').length < 5) { toast('Say why you do not agree.', 'hint'); return $('hd' + i) && reasonEl('hd' + i).focus(); }
  }
  const extra = action === 'reject' ? { reason: val('hrw') } : action === 'disagree' ? { reason: val('hd') } : {};
  const go = () => run('adminNameHold', { no: x.no, action, certSurname, certNames, ...extra }, 'Saving…').then((r) => {
    toast(r.rejected ? `${x.no}: not accepted (two admins). The member can report the death again. Phone the family.` : r.cleared ? `${x.no}: the hold is cleared. A different full admin gives the final approval.`
      : r.kept ? `${x.no}: kept on hold. The ask to reject is taken off.` : `${x.no}: a different full admin must confirm.`, r.rejected || r.cleared || r.kept ? 'done' : 'sent');
    return loadTodo().then(() => todoView('requests'));
  }, (e) => toast(e));
  if (action !== 'confirm') return go();
  return askSure(`Confirm that the names on ${x.no} do not match? The member is then told, and can report the death again.`, 'Confirm').then((ok) => ok && go());
}
/** "The names really differ" on a request card, opened from Phone the family (2.18.0): the fold open, its boxes in view. */
function openReject(i) {
  const d = $('nhrj' + i); if (!d) return;
  d.open = true; d.scrollIntoView({ block: 'start', behavior: 'smooth' });
  if ($('hrw' + i)) reasonEl('hrw' + i).focus({ preventScroll: true });
}
/**
 * "Phone the family" in To do (2.17.0): a name hold, or a request not accepted for the names, until an admin has phoned.
 * 2.18.0, on a hold: the names with each word marked (as on the request card), a short kind script so every admin says the same,
 * the Phone button, then what the family said, in three answers (adminNameHold 'call'). The answers decide nothing: only the
 * certificate counts. After a rejection: what to explain, and "Done: I phoned the family" as before (2.19.1: "Done: we spoke to
 * the family", as they may answer on WhatsApp).
 * 2.19.1: under the Phone button, a green "WhatsApp {first name}" with a kind message ready (familymsg.js) for the person who
 * 2.55.6: also any other request that was not approved, with why (rejectedReason). Full admins only: a limited admin has no number.
 * reported it, on both kinds of card (not shown when their number cannot be used on WhatsApp). Sending it is saved (familyWa)
 * and shown under the buttons (triedHtml); the item stays until the family has answered.
 */
export function phoneCard(x, i) {
  const h = x.nameHold || x.nameRejected || {}, rej = x.status === 'rejected';
  const link = wa(x.claimantCell, familyWaMsg(x, S.me && S.me.name, S.soc.name || SOCIETY_NAME));
  const phone = `<a class="btn wa" href="tel:${esc(x.claimantCell)}">Phone ${esc(first(x.claimant))} · ${esc(x.claimantCell)}</a>`
    + (link ? `<a class="btn wagreen" href="${esc(link)}" target="_blank" rel="noopener" data-fwa="${i}">${icon('chat')}WhatsApp ${esc(first(x.claimant))}</a>` : '')
    + triedHtml(x, rej);
  if (rej || !x.nameHold) {
    const cert = certNamesOf(x), other = rej && x.rejectedFor !== 'name-mismatch' && x.rejectedReason;
    if (other) return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(nameCase(x.person))}</h2>
      ${kv([['Member', x.bp + ' · ' + nameCase(x.member)], ['Why', `Not approved: ${x.rejectedReason}`], ['Rejected by', x.rejectedBy], ['Reported by', reporter(x)]])}
      <p class="muted">Say you are sorry for their loss, and explain kindly why it was not approved. If something can be put right, they can report the death again.${x.rejectedFor === 'hold' ? ' ' + HOLD_SEEN : ''}</p>
      ${phone}<button class="btn" type="button" data-phoned="${i}">Done: we spoke to the family</button></div>`;
    return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(nameCase(x.person))}</h2>
      ${kv([['Member', x.bp + ' · ' + nameCase(x.member)], ['Why', rej ? 'Not accepted: the names are not the same (two admins)' : 'Names to check: not the same as the family list'], ['On the family list', nameCase(x.person)], ['On the certificate', cert], ['Reported by', nameCase(x.claimant) + ' · ' + x.claimantCell]])}
      <p class="muted">${rej ? 'Explain kindly: the members agreed names must match. If a wrong file was sent, they can report the death again with the right certificate.' : 'Tell them kindly the names are being checked, and ask whether a wrong or unclear certificate was sent. Only the certificate counts: the surname and at least one first name must match the family list. Do not promise anything yet.'}</p>
      ${phone}<button class="btn" type="button" data-phoned="${i}">Done: we spoke to the family</button></div>`;
  }
  return `<div class="card"><h2 style="margin-top:0">${esc(x.no)} · ${esc(nameCase(x.person))}${HOLD_PILL}</h2>
    ${kv([['Member', x.bp + ' · ' + nameCase(x.member)], ['Reported by', nameCase(x.claimant) + ' · ' + x.claimantCell]])}
    ${namesCmpHtml(x.person, h.certSurname, h.certNames, 'On the family list', 'On the certificate')}
    <div class="card infocard say"><p><b>What to say</b></p>
      <p>"We are sorry for your loss. We are checking the names on the certificate, because they are not the same as on the family list. Was the right certificate sent?"</p>
      <p class="muted">Do not promise anything. Only the certificate counts.</p></div>
    ${phone}
    <p class="muted">What did the family say (on the phone or WhatsApp)?</p>
    <button class="btn alt" type="button" data-fcall="${i}" data-ans="new-cert">They will send a new certificate</button>
    <button class="btn alt" type="button" data-fcall="${i}" data-ans="differ">The certificate is right: names differ</button>
    <button class="btn alt" type="button" data-fcall="${i}" data-ans="no-answer">No answer: try again later</button></div>`;
}
/**
 * What was tried so far, under the buttons, oldest first: "Tried Thu, 10 Dec, 08:12 (Admin B): no answer." and (2.19.1) "WhatsApp
 * sent Thu, 10 Dec, 08:15 (Admin B).". After a rejection, only the WhatsApp messages sent since (the earlier tries were about the hold).
 */
function triedHtml(x, rej) {
  const pf = x.phoneFamily || {}, since = rej ? toDate(pf.at) : null;
  const after = (c) => !since || !toDate(c.at) || toDate(c.at) >= since;
  const when = (c) => (c.at ? esc(fmtWhen(c.at)) + ' ' : '');
  return (pf.calls || []).filter((c) => (c.answer === 'whatsapp' && after(c)) || (c.answer === 'no-answer' && !rej))
    .map((c) => `<p class="muted nhcall">${c.answer === 'whatsapp' ? `WhatsApp sent ${when(c)}(${esc(c.by)}).` : `Tried ${when(c)}(${esc(c.by)}): no answer.`}</p>`).join('');
}
/**
 * The WhatsApp button on Phone the family (2.19.1): the link opens WhatsApp in a new tab as usual, and the message is saved in the
 * background (adminNameHold 'call', answer 'whatsapp') so WhatsApp is never held up. The item stays; a failed save is a toast only.
 */
export function familyWa(i) {
  const x = (S.todo.phone || [])[i]; if (!x) return;
  runBg('adminNameHold', { no: x.no, action: 'call', answer: 'whatsapp' }, () => {
    toast(`${x.no}: WhatsApp saved. It stays here until the family answers.`, 'done');
    return S.tab === 'requests' ? readBehind() : loadTodo().catch(() => {}); // never over what was typed meanwhile
  });
}
export function phonedDone(i) {
  const x = (S.todo.phone || [])[i]; if (!x) return;
  run('adminNameHold', { no: x.no, action: 'phoned' }, 'Saving…').then(() => { toast('Done', 'done'); return loadTodo().then(() => todoView('phone')); }, (e) => toast(e));
}
/**
 * What the family said on the phone (2.18.0, adminNameHold 'call'). "No answer" keeps the item here to try again. The other two
 * end it and take a full admin to the request: "They will send a new certificate" to Replace the death certificate, "The
 * certificate is right" to "The names really differ" (ask to reject; a different full admin confirms).
 */
export function phoneCall(i, answer) {
  const x = (S.todo.phone || [])[i]; if (!x) return;
  return run('adminNameHold', { no: x.no, action: 'call', answer }, 'Saving…').then(async () => {
    if (answer === 'no-answer') { toast('Saved: no answer. It stays here to try again later.', 'done'); return loadTodo().then(() => todoView('phone')); }
    const newCert = answer === 'new-cert';
    toast(newCert ? 'Saved. When the new certificate comes, put it on the request here: Replace the death certificate.' : 'Saved. Ask to reject it here: a different full admin confirms.', 'done');
    await todoView('requests');
    const k = (S.todo.requests || []).findIndex((y) => y.no === x.no);
    if (k >= 0) { if (newCert) openReplace(k); else openReject(k); }
  }, (e) => toast(e));
}
/** A common reason chosen in any list (reasons.js): its words go in the text box, or Other shows the box to type in. */
document.addEventListener('change', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-why]'), id = el && el.dataset.why;
  if (el && $(id) && $(id + '-o')) reasonPicked(el, $(id), $(id + '-o'));
});
/** A passport or permit number, or no ID number: the box for it changes (or goes), and two full admins are always needed. */
document.addEventListener('change', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-idkind]'); if (!el) return;
  const i = el.dataset.idkind, label = (ID_KINDS.find(([v]) => v === el.value) || ID_KINDS[0])[2], box = $('id' + i), sa = el.value === 'id';
  $('ikn' + i).hidden = sa; $('idb' + i).hidden = !label;
  if (label) $('idl' + i).textContent = label;
  box.value = ''; box.maxLength = sa ? 13 : 24; box.inputMode = sa ? 'numeric' : 'text';
  if ($('idr' + i)) $('idr' + i).hidden = !sa;
});
/** As the admin types the ID number, say whether it is the one Claude read (compared by hash: only its last 4 digits are kept). */
document.addEventListener('input', async (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-idcheck]'); if (!el) return;
  const i = Number(el.dataset.idcheck), x = (S.todo.requests || [])[i], box = $('idr' + i);
  if (!x || !box || !x.robotRead) return;
  const typed = el.value;
  const hash = await idHashFor(S.sid, typed).catch(() => '');
  if (el.value !== typed) return; // typed on meanwhile
  const d = String(typed).replace(/\D/g, ''); // 2.29.0: a read kept with the server's secret is compared by its last 4 digits
  const line = robotIdLine(x.robotRead, { typedHash: hash, typedLast4: d.length === 13 ? d.slice(-4) : '' });
  if (line) { box.textContent = line.text; box.className = `${line.bad ? 'msg err' : 'muted'} robotid`; }
});
/** Paying the family moved to payouts.js in 2.20.0 (a family can be paid in parts); these stay importable from here. */
export { approvers, payoutAct } from './payouts.js';
export function addThanks(t) {
  const d = document.createElement('div'); d.className = 'card thanks';
  d.innerHTML = `<div class="tkhead"><span class="tkok">${beadSign('check')}</span><div><h2 style="margin:0">Payment confirmed</h2><p class="muted" style="margin:4px 0 0">${esc(t.name)}</p></div></div><p>Send a quick thank-you so they know their payment was received.</p><a class="btn wa" href="${esc(t.wa)}" target="_blank" rel="noopener">Send thank-you on WhatsApp</a><button class="btn alt" type="button">Close</button>`;
  d.querySelector('a').addEventListener('click', () => setTimeout(() => d.remove(), 1500));
  d.querySelector('button').onclick = () => d.remove();
  const box = $('thanksbox'); if (box) box.appendChild(d);
}
/**
 * The slip or certificate: uploaded in this app (opened with a 10-minute link), or brought over from the old app
 * (a Google Drive link, opened in Drive with the admin's own Google access, or a note such as "Cash receipt 007").
 */
function slipBtn(x, label) {
  if (x.file) return `<button class="btn alt" type="button" data-file="${esc(x.file)}">${esc(label)}</button>`;
  if (slipInDrive(x)) return `<p class="muted">Slip in Google Drive</p><a class="btn alt" href="${esc(x.driveUrl)}" target="_blank" rel="noopener noreferrer">View (Google Drive)</a>`;
  const old = String(x.driveUrl || '');
  if (/^https:\/\/(drive|docs)\.google\.com\//.test(old)) return `<a class="btn alt" href="${esc(old)}" target="_blank" rel="noopener noreferrer">${esc(label)} (Google Drive)</a>`;
  return old ? `<p class="muted">Slip: ${esc(old)}</p>` : '';
}
export function slipLink(x) {
  if (x.file) return ` · <button class="lnk" type="button" data-file="${esc(x.file)}">View</button>`;
  if (slipInDrive(x)) return ` · <span class="muted">Slip in Google Drive</span> <a class="lnk" href="${esc(x.driveUrl)}" target="_blank" rel="noopener noreferrer">View (Google Drive)</a>`;
  if (x.fileDeletedAt) return ` · <span class="muted">Certificate deleted ${esc(fmtDate(x.fileDeletedAt))}${x.fileDeletedAfter ? ` (kept ${esc(x.fileDeletedAfter)} months)` : ''}</span>`;
  const old = String(x.driveUrl || '');
  if (/^https:\/\/(drive|docs)\.google\.com\//.test(old)) return ` · <a class="lnk" href="${esc(old)}" target="_blank" rel="noopener noreferrer">View</a>`;
  return old ? ` · ${esc(old)}` : '';
}
/** A chosen photo or PDF as { type, data } (base64). Photos over 250 KB are made smaller like on the member page (slipsize.js). */
/** What the shared record form (record.js) needs from this page. */
export const recDeps = { run: (...a) => run(...a), toast: (...a) => toast(...a), askSure: (...a) => askSure(...a), fileForUpload: (f) => fileForUpload(f) };
export function fileForUpload(f) {
  return new Promise((ok, bad) => {
    if (!/^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(f.type)) return bad(new Error('Please use a photo or a PDF file.'));
    const r = new FileReader();
    r.onerror = () => bad(new Error('The file could not be read. Please try again.'));
    r.onload = () => {
      const data = String(r.result).split(',')[1];
      if (!shrinks(f.type, f.size)) return ok({ type: f.type, data });
      const img = new Image();
      img.onerror = () => ok({ type: f.type, data });
      img.onload = () => {
        const { w, h } = shrunkSize(img.width, img.height), c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, 0, 0, w, h);
        const made = c.toDataURL('image/jpeg', QUALITY).split(',')[1];
        ok(smaller(made, data) === made ? { type: 'image/jpeg', data: made } : { type: f.type, data });
      };
      img.src = String(r.result);
    };
    r.readAsDataURL(f);
  });
}
/** Which payments other admins are checking now (to notice a change). */
export const checkingMarks = () => S.todo.payments.filter(checkingNow).map((x) => x.no + ':' + x.checking.by).join(',');
/** Another admin's claim as the admins read it now (claim.js): "Ntombi is checking now (active 20 s ago)", or idle, or opened. */
export const claimNow = (x) => claimLook(x && x.checking, S.me && S.me.email);
/**
 * The claim words on screen again (every 30 seconds while To do is open, todo.js), without drawing the list again: the row chip
 * and the card line of each payment another admin holds. Drawing again is only needed when one becomes free (checkingMarks).
 */
export function paintClaims() {
  document.querySelectorAll('[data-chk]').forEach((el) => {
    const x = (S.todo.payments || []).find((p) => p.no === el.dataset.chk), k = claimNow(x);
    const t = el.classList.contains('chip') ? k.chip : k.line;
    if (t && el.textContent !== t) el.textContent = t;
  });
}
/** Another admin holds this payment: they opened it and their claim has not ended (claim.js: heartbeats, or 10 minutes). */
export function checkingNow(x) {
  const c = x && x.checking; if (!c || !c.by) return false;
  return claimState(c, S.me.email) === 'other';
}
export async function openFile(path) {
  // Opening a payment's proof on To do claims it (app.js: phoneClaim; on a laptop the payment shown is claimed already).
  // 2.78.0: the link and the picture this page already has are used (slipkeep.js); a link near its end is asked again.
  const here = stillHere();
  busy(true, 'Opening…');
  try {
    const r = await slips.link(path);
    if (r.drive) return driveNote(r.drive); // 2.66.0: the app's copy was deleted; the slip is in Google Drive
    if (/\.pdf(\?|$)/i.test(path)) { window.open(r.url, '_blank', 'noopener'); return; }
    const src = await slips.picture(path);
    if (!src) { window.open(r.url, '_blank', 'noopener'); return; } // dropped while it was downloading
    openLightbox(src, path, r.url);
  } catch (e) { notLoaded(here, e, () => openFile(path)); } finally { busy(false); }
}
/** 2.66.0: a slip kept only in Google Drive: say so, with the link (a new tab opened after a wait is often blocked by the phone). */
function driveNote(url) {
  const old = $('ask'); if (old) old.remove();
  const d = document.createElement('div'); d.id = 'ask';
  d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">Slip in Google Drive</h2><p class="muted">The app deleted its own copy 4 months after the payment was settled. The slip is kept in the society's Google Drive.</p><a class="btn" href="${esc(url)}" target="_blank" rel="noopener noreferrer" id="ask-ok">View (Google Drive)</a><button type="button" class="btn alt" id="ask-no">Close</button></div>`;
  document.body.appendChild(d);
  const close = () => { off(); d.remove(); };
  const off = onEscape(close);
  d.querySelector('#ask-no').onclick = close;
  d.querySelector('#ask-ok').addEventListener('click', () => setTimeout(close, 300));
}
/** Escape closes an open question: fn runs. Returns what takes it off again. */
function onEscape(fn) {
  const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); fn(); } };
  document.addEventListener('keydown', key, true);
  return () => document.removeEventListener('keydown', key, true);
}
/**
 * A short question that opens inside the app (never the browser's pop-up box). Resolves to the text, or null if cancelled. reasons:
 * a place in reasons.js, so the common reasons are shown first and "Other: type it" opens the text box; without it, typing only.
 */
// 2.85.2: tick, a box the admin must tick before OK works (for example "I confirm this myself and am responsible for it").
export function askText(title, { label = '', value = '', ok = 'Save', required = true, danger = false, reasons = '', tick = '' } = {}) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(title)}</h2>${reasons ? reasonHtml('ask-i', reasons, { label: esc(label), value, none: required ? 'Choose one' : 'No reason' }) : `${label ? `<label for="ask-i">${esc(label)}</label>` : ''}<input id="ask-i" autocomplete="off" value="${esc(value)}">`}${tick ? `<label class="check"><input type="checkbox" id="ask-c"><span>${esc(tick)}</span></label>` : ''}<p class="msg err hide" id="ask-e" role="alert"></p><button type="button" class="btn${danger ? ' bad' : ''}" id="ask-ok">${esc(ok)}</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const input = d.querySelector('#ask-i'), field = () => (reasons ? reasonEl('ask-i') : input);
    const done = (v) => { document.removeEventListener('keydown', key, true); d.remove(); resolve(v); };
    const submit = () => {
      const t = input.value.trim(); if (required && t.length < 3) { const e = d.querySelector('#ask-e'); e.textContent = field() === input ? 'Please type at least 3 letters.' : 'Please choose a reason.'; e.classList.remove('hide'); field().focus(); return; }
      if (tick && !d.querySelector('#ask-c').checked) { const e = d.querySelector('#ask-e'); e.textContent = `Tick "${tick}".`; e.classList.remove('hide'); return; }
      done(t);
    };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } else if (e.key === 'Enter' && document.activeElement === input) { e.preventDefault(); submit(); } };
    document.addEventListener('keydown', key, true);
    d.querySelector('#ask-ok').onclick = submit;
    d.querySelector('#ask-no').onclick = () => done(null);
    d.onclick = (e) => { if (e.target === d) done(null); };
    field().focus(); if (field() === input) input.select();
  });
}
/** One family person: what can be done, in a bottom sheet. Resolves to 'fix' | 'correct' | 'nok' | 'cell' | 'move' | 'rm' or null. */
export function personSheet(p, { move = false } = {}) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    const nok = p.role === 'next-of-kin';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(p.name)}</h2><p class="muted">${nok ? 'Next of kin' : 'Dependant'}${p.relationship ? ' · ' + esc(p.relationship) : ''}</p>
      <button type="button" class="btn alt" data-a="fix">Fix name</button>${p.deceasedAt || p.requestNo ? '' : '<button type="button" class="btn alt" data-a="correct">Correct relationship or birth date</button>'}${nok || p.deceasedAt ? '' : '<button type="button" class="btn alt" data-a="nok">Make next of kin</button>'}${nok ? '<button type="button" class="btn alt" data-a="cell">Change cellphone</button>' : ''}${move ? '<button type="button" class="btn alt" data-a="move">Move to a parent\'s list</button>' : ''}<button type="button" class="btn alt bad" data-a="rm">Remove</button><button type="button" class="btn alt" id="ask-no" data-a="">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { document.removeEventListener('keydown', key, true); d.remove(); resolve(v || null); };
    const key = (e) => { if (e.key === 'Escape') { e.preventDefault(); done(null); } };
    document.addEventListener('keydown', key, true);
    d.querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => done(b.dataset.a); });
    d.onclick = (e) => { if (e.target === d) done(null); };
  });
}
/** Choose one of a few answers in the same bottom sheet. options: [[value, label]]. Resolves to the value, or null if cancelled. */
export function askChoice(title, options, ok) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(title)}</h2>${options.map(([v, label], k) => `<label class="check"><input type="radio" name="ask-c" value="${esc(v)}" data-k="${k}"><span>${esc(label)}</span></label>`).join('')}<p class="msg err hide" id="ask-e" role="alert"></p><button type="button" class="btn" id="ask-ok">${esc(ok)}</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); resolve(v); };
    d.querySelector('#ask-ok').onclick = () => {
      const c = d.querySelector('input[name="ask-c"]:checked');
      if (!c) { const e = d.querySelector('#ask-e'); e.textContent = 'Please choose one.'; e.classList.remove('hide'); return; }
      done(options[Number(c.dataset.k)][0]);
    };
    d.querySelector('#ask-no').onclick = () => done(null); d.onclick = (e) => { if (e.target === d) done(null); };
  });
}
/** A plain yes/no question in the same bottom sheet. */
export function askSure(title, ok) {
  return new Promise((resolve) => {
    const old = $('ask'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'ask';
    d.innerHTML = `<div class="askbox" role="dialog" aria-modal="true" aria-labelledby="ask-t"><h2 id="ask-t">${esc(title)}</h2><button type="button" class="btn" id="ask-ok">${esc(ok)}</button><button type="button" class="btn alt" id="ask-no">Cancel</button></div>`;
    document.body.appendChild(d);
    const done = (v) => { d.remove(); resolve(v); };
    d.querySelector('#ask-ok').onclick = () => done(true); d.querySelector('#ask-no').onclick = () => done(false); d.onclick = (e) => { if (e.target === d) done(false); };
  });
}
/** The slip opens large on this page. Pinch to zoom on a phone, or tap the picture to zoom in and out. */
let LB_PATH = ''; // the slip in the large view
function openLightbox(url, path, link) {
  if (LB_PATH === path) LB_PATH = '';
  closeLightbox();
  LB_PATH = path;
  const d = document.createElement('div'); d.id = 'lb'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Proof of payment');
  d.innerHTML = `<div class="lbbar"><button type="button" class="btn" data-lbclose="1">Close</button><button type="button" class="btn alt" data-zoom="1">Zoom</button><a class="btn alt" href="${esc(link)}" target="_blank" rel="noopener">Open in new tab</a></div><div class="lbbox"><img alt="Proof of payment" src="${esc(url)}"></div>`;
  d.querySelector('img').onerror = () => { closeLightbox(); window.open(link, '_blank', 'noopener'); }; // the server's link: the copy here may be freed
  d.querySelector('img').onclick = zoomToggle;
  document.body.appendChild(d);
  d.querySelector('button').focus();
}
export function zoomToggle() { const i = document.querySelector('#lb img'); if (i) i.classList.toggle('big'); }
export function closeLightbox() {
  const d = $('lb'); if (d) d.remove();
  // 2.79.0: a slip opened from a member page does not stay in memory (slipkeep.js shut).
  const path = LB_PATH; LB_PATH = '';
  const box = document.querySelector('.wslip[data-file]'); if (d && box && box.dataset.file === path) box.focus({ preventScroll: true }); // 2.98.0: To do on a laptop, back on the slip's box
  slips.shut(path, ((S.todo || {}).payments || []).map((x) => x.file));
}
