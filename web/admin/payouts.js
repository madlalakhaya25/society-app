// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// To do > a support request > Pay the family (moved here from todoitems.js in 2.20.0, when a family can be paid in parts).
// The figures come from parts.js, the same file the server checks with (a test keeps the copies the same), so "Can pay now" here is
// what the server allows. Every part goes through the same four steps as before: one full admin fills it in, 2 of the approvers
// approve that exact version (2.42.0; before, every approver), a different full admin pays it at the bank and types the reference,
// and the bank's proof is added.
// Progress is never shown less a part; the thank-you is on the contribution card only after the final part (calls.js).
// 2.119.0: nothing is held back any more: the final part is everything collected (up to R15,000) less what was already paid, and it closes
// the request, so it waits while help to finish is open. A family with an amount held back before that (2.20.1) still gets it as one last
// payment, once no payment for the contribution was undone or rejected for 7 days after collection ended (S.held: those dates, from the server).
import { esc, fmtDate, fmtWhen, R, nameCase } from './format.js';
import { S, $, full, superAdmin } from './state.js';
import { run, toast, kv, collectedNow, twoStep, sentToSecond, pageCheck } from './shell.js';
import { boostShown } from './cards.js';
import { reopenRequests } from './todo.js';
import { payoutSeen } from './adminnav.js'; // 2.126.0: the version the admin saw goes with what is saved
import { doneTo } from './app.js';
import { fileForUpload, sameRequest } from './todoitems.js';
import { goneWords } from './sheet.js';
import { reasonHtml } from './reasons.js';
import { holderFits } from './names.js';
import * as parts from './parts.js';
import { seenStop, accountStop } from './moneystop.js';
import { payLine } from './paystages.js';
import { earlyMoreAsk } from './earlymore.js'; // 2.110.0
import { canMoveTo, moveHelpAsk } from './movehelp.js'; // 2.118.0
import { finalEarlyAsk } from './finalearly.js'; // 2.120.0

/** Paying the family: filled in by one admin, approved by 2 of the approvers (2.42.0), then recorded with the bank reference. */
export const approvers = () => (S.soc.payoutApprovers || []).filter((a) => a && a.email);
const amApprover = () => approvers().some((a) => a.email === S.me.email);
/** "2 of the 3 approvers" with a capital, to start a sentence. */
const Who = () => { const w = parts.approversWords(approvers()); return w[0].toUpperCase() + w.slice(1); };
const ENDED = { limit: 'R15,000 reached', closed: 'the contribution was closed', days: '7 days since it opened' };
const kindOf = (p) => (!p.part ? 'The payment' : p.release ? 'Release of the held amount' : p.final ? 'Final part' : `Part ${p.part} of up to ${parts.MAX_PAYMENTS}`);
/** The held amount is being held (after the final part, until the release is paid). */
const holding = (x) => !!(x.heldBack && !x.heldBack.released);

/**
 * Where the money stands for an approved request (the same rule as the server, from the figures To do loaded). After the final
 * part, room is the release of the held amount (parts.releaseRoom). hold: the 7 days of the held amount (when they end, and what
 * is held), also before the final part's finish when what is left is all held. The server checks all of it again.
 */
export function moneyNow(x) {
  const fig = (S.callFig || {})[x.callId] || {}, got = collectedNow(x.callId), limit = Number(S.soc.payout || 15000);
  const end = parts.collectionEnded({ collected: got.amount, limit, open: fig.open !== false, openedAt: fig.openedMs || 0 });
  const h = (S.held || {})[x.no] || {}, paid = parts.paidSoFar(x);
  // 2.54.0: with help from the boost pot, when it has any. 2.55.0: or what members gave for help to finish.
  const funds = parts.familyMoney({ collected: got.amount, limit, top: x.potTop, boost: (x.boost || {}).given });
  const dates = (held) => parts.releaseRoom({ collected: funds, limit, paid, held, fromMs: h.fromMs || (x.heldBack && x.heldBack.from) || end.endsMs || Date.now(), lastUndoMs: h.lastUndoMs || 0 });
  if (holding(x)) { const room = dates(x.heldBack.amount); return { got, limit, end, room, hold: room }; }
  const room = parts.partRoom({ collected: funds, limit, paid, count: parts.partsOf(x).length, ended: end.ended });
  return { got, limit, end, room, hold: end.ended && room.keep > 0 ? dates(room.keep) : null };
}
/** The admin's own family: other admins pay them (the server refuses every step), so the panel only shows how far it is. */
const ownFamily = (x) => !!S.me.bp && x.bp === S.me.bp;
/** "R500 held until 18 Dec 2026: released if no payment is undone." */
const heldLine = (hold) => parts.heldUntilText(hold, fmtDate, R);
/** The family was already paid more than was finally collected and confirmed (payments undone after they were paid): in red. */
function overNote(m) {
  const over = Math.max(0, m.room.paid - m.room.cap);
  return over > 0 ? `<p class="msg err ppover"><b>The family has already been paid ${esc(R(m.room.paid))}: ${esc(R(over))} more than was finally collected and confirmed (${esc(R(m.room.cap))}).</b> Payments were undone after the family was paid. Nothing more is paid to them; tell a super admin.</p>` : '';
}

/**
 * The family's bank confirmation letter (2.20.0), next to the bank details: View, what it says (read by Claude or typed by an
 * admin) and the red flags; or, with no letter, "phone the family to confirm the account".
 */
export function letterBox(x, i, { form } = {}) {
  const b = x.bankLetter;
  if (!b || !b.file) return `<p class="msg warn bl-none">No bank confirmation letter: phone the family to confirm the account.</p>`;
  const f = parts.letterFacts(x), people = [x.claimant, x.member];
  const head = `<p class="bl-head"><b>Bank confirmation letter</b> · added ${esc(fmtDate(b.at))}${b.by && b.by !== 'Member' ? ` by ${esc(b.by)}` : ' by the family'}${full() ? ` <button class="lnk" type="button" data-file="${esc(b.file)}">View</button>` : ''}</p>`;
  const facts = f ? `${kv([['Account holder', f.holder], ['Bank', f.bank], ['Account', f.last4 ? `••••${f.last4}` : '']])}<p class="muted">${f.by === 'admin' ? `Typed by ${esc(b.facts.by)}` : `Read by Claude (${esc(f.confidence || 'low')}): check it against the letter`}.</p>` : '<p class="muted">Not read yet. Open the letter and type what it says.</p>';
  const flag = f && f.holder && !holderFits(f.holder, people) ? `<p class="msg err bl-flag">The account holder on the letter (${esc(f.holder)}) is not the claimant (${esc(nameCase(x.claimant))}) or the member (${esc(nameCase(x.member))}).</p>` : '';
  const typeIt = form && full() && !ownFamily(x) ? `<details class="fold bl-type"><summary>${f ? 'Correct what the letter says' : 'Type what the letter says'}</summary>
    <label for="blh${i}">Account holder (as on the letter)</label><input id="blh${i}" value="${esc(f ? f.holder : '')}" autocomplete="off">
    <label for="blb${i}">Bank</label><input id="blb${i}" value="${esc(f ? f.bank : '')}" autocomplete="off">
    <label for="bl4${i}">Last 4 digits of the account</label><input id="bl4${i}" inputmode="numeric" maxlength="4" value="${esc(f ? f.last4 : '')}" autocomplete="off">
    <button class="btn alt" type="button" data-bletter="${i}">Save the letter's details</button></details>` : '';
  return `<div class="card bl">${head}${facts}${flag}${typeIt}</div>`;
}

/** 2.116.0: the stages of the payment before (its proof, or all done), when none waits and none can be filled in now. */
function lastLine(x) {
  const p = parts.lastPart(x);
  return p ? `<div class="card"><p class="pph"><b>${p.release ? 'Held amount released' : p.final ? 'Final part' : `Part ${p.n}`}</b></p>${payLine(x, { list: approvers() })}</div>` : '';
}

/** The parts already paid (number, date, amount, who, reference, proof), with the proof upload for a part that has none. */
function partsList(x, i) {
  const list = parts.partsOf(x);
  if (!list.length) return '';
  return `<div class="card pparts"><h3>Payments to the family</h3>${list.map((p) => {
    const proof = p.proof && p.proof.file ? `proof added <button class="lnk" type="button" data-file="${esc(p.proof.file)}">View</button>`
      : `<b class="bad-t">proof missing</b>`;
    const name = p.release ? 'Held amount released' : p.final ? 'Final part' : `Part ${p.n}`;
    return `<div class="urow"><span><b>${name} · ${R(p.amount)}</b><br><span class="muted">Paid ${esc(fmtDate(p.paidAt))} by ${esc(p.paidBy)} · ref ${esc(p.bankRef)}${p.via ? ` · through ${esc(p.via.name)}` : ''} · ${proof}</span></span></div>
      ${(p.proof && p.proof.file) || ownFamily(x) ? '' : `<label for="ppf-${esc(x.no)}-${p.n}">Bank's proof for ${p.release ? 'the released amount' : p.final ? 'the final part' : `part ${p.n}`} (photo or PDF)</label><input id="ppf-${esc(x.no)}-${p.n}" type="file" accept="image/*,application/pdf"><button class="btn" type="button" data-pproof="${esc(x.no)}" data-pcall="${esc(x.no)}-${p.n}" data-ppart="${p.n}" data-pfrom="todo">Save the proof</button>`}`;
  }).join('')}</div>`;
}

/** "Stop further payments" (after part 1): two full admins stop them, and two restart them. */
function stopHtml(x, i) {
  if (!parts.partsOf(x).length) return '';
  const s = x.partsStop || {}, ask = s.ask, mine = ask && ask.byEmail === S.me.email;
  const head = s.stopped ? `<p class="msg err">Further payments are stopped${s.last ? ` (${esc(s.last.by)} and ${esc(s.last.confirmedBy)}: ${esc(s.last.reason)})` : ''}.</p>` : '';
  if (ask) {
    return `${head}<div class="card infocard"><p><b>${esc(ask.by)} asked to ${ask.op === 'stop' ? 'stop further payments' : 'restart payments'}</b>, ${esc(fmtWhen(ask.at))}: ${esc(ask.reason)}</p>
      ${mine ? '<p class="muted">A different full admin must confirm it.</p><button class="btn alt" type="button" data-pstop="' + i + '" data-op="cancel">Take back my ask</button>'
        : `<button class="btn ${ask.op === 'stop' ? 'bad' : ''}" type="button" data-pstop="${i}" data-op="${ask.op}">${ask.op === 'stop' ? 'Confirm: stop payments' : 'Confirm: restart'}</button>`}</div>`;
  }
  return `${head}<details class="fold"><summary>${s.stopped ? 'Restart payments' : 'Stop further payments'}</summary><p class="muted">${s.stopped ? 'Two full admins restart them.' : 'For a family dispute or a doubt found after a part was paid. Two full admins stop them; nothing more can be paid until two restart them.'}</p>
    ${reasonHtml('psr' + i, s.stopped ? 'restartParts' : 'stopParts', { attrs: 'maxlength="200"' })}<button class="btn ${s.stopped ? '' : 'bad'}" type="button" data-pstop="${i}" data-op="${s.stopped ? 'restart' : 'stop'}">${s.stopped ? 'Ask to restart' : 'Ask to stop'}</button></details>`;
}

/**
 * 2.120.0: the family took what it was paid as its last payment (finalearly.js): a super admin sees every figure first, then asks. Not while a
 * payment is filled in, before anything was paid, or when everything was paid (Finish). The server checks all of it again.
 */
const finalHtml = (x, i, r) => (!superAdmin() || x.payout || !parts.partsOf(x).length || (r.finish && !r.release) || (x.heldBack && !x.heldBack.released) ? ''
  : `<details class="fold ppfinal"><summary>This was the family's final payment</summary><p class="muted">For a family that chose to take what it was paid as its last payment. The request is then closed at ${esc(R(parts.paidSoFar(x)))}, and nothing more can be paid to this family.</p>
    <button class="btn alt" type="button" data-pfinal="${i}">See what happens</button></details>`);
/** 2.119.0: help to finish is still open (or waits to open) for this family: its last payment waits for it (the server checks it again, boostBusy). */
const helpOpen = (x) => ((S.boost || {}).list || []).find((y) => y.no === x.no && (y.state === 'open' || y.state === 'waits')) || null;
const helpWaits = (x, b, what) => `Help to finish is still open for this family, until ${fmtDate(b.closesAt)}. ${what} waits until it closes, so what members give can still reach the family.`;
/** Can the next payment be filled in now? The last one only once help to finish has closed. */
export const canFillNow = (x) => { const r = moneyNow(x).room; return r.can && !((r.final || r.release) && helpOpen(x)); };
/** The payment that ends the family's payments: the final part, or the release of an amount held back before 2.119.0. */
const lastWords = (r) => (r.release ? 'The release of the held amount' : 'The final part');
/** Before the family's last step (the final part, the release, or finishing), when help to finish could still start (S.boost.can, the server's answer). */
const helpFirst = (x) => (((S.boost || {}).can || {})[x.no] ? '<p class="msg warn pphelp"><b>Start help to finish first, if members should be asked.</b> Once this family has had its last payment, it can no longer start.</p>' : '');
/** The fill-in form: the next part, or the final part once collection has ended. v: a waiting payment's values when changing it. line: its stages (2.116.0). */
function form(x, i, m, v = {}, line = '') {
  const r = m.room, list = approvers();
  const ask = r.final || r.release ? '' : `<fieldset class="plain ppask"><legend>The family's ask (WhatsApp or letter, from the cellphone on file)</legend>
    ${v.ask && v.ask.file ? `<p class="muted">Kept: ${v.ask.how === 'written' ? 'a letter' : 'a WhatsApp'} <button class="lnk" type="button" data-file="${esc(v.ask.file)}">View</button>. Add a new one only to replace it.</p>` : ''}
    <label for="pah${i}">How did they ask?</label><select id="pah${i}"><option value="whatsapp">On WhatsApp</option><option value="written" ${v.ask && v.ask.how === 'written' ? 'selected' : ''}>In writing</option></select>
    <label for="paf${i}">Screenshot or photo of the ask</label><input id="paf${i}" type="file" accept="image/*,application/pdf">
    <label class="check"><input type="checkbox" id="pac${i}"><span>It came from ${esc([x.claimantCell, x.loginCell].filter(Boolean).filter((c, k, a) => a.indexOf(c) === k).join(' or '))} (the cellphone on file)</span></label></fieldset>`;
  const head = r.release ? `<b>Release of the held amount</b> · not one of the ${parts.MAX_PAYMENTS} payments, no minimum`
    : r.final ? `<b>Final part</b> · no minimum, ${r.keep > 0 ? `${esc(R(r.keep))} held back for ${parts.HOLD_DAYS} days` : 'nothing is held back'}` : `<b>Part ${r.next} of up to ${parts.MAX_PAYMENTS}</b>`;
  return `<p class="pph">${head}</p>${line}${(r.release || r.final) && !v.version ? helpFirst(x) : ''}
    <label for="pa${i}">Amount for the family (${R(r.final || r.release ? 1 : parts.PART_MIN)} to ${R(r.room)})</label><input id="pa${i}" inputmode="numeric" value="${esc(v.amount || r.room || '')}">
    ${ask}
    <label for="pt${i}">Paid to (name)</label><input id="pt${i}" value="${esc(v.paidTo || x.claimant || '')}">
    <label for="pk${i}">Bank and account number</label><input id="pk${i}" value="${esc(v.account || '')}" autocomplete="off">
    ${accountOnFileHtml(x)}
    <label for="pv${i}">How is the family paid?</label><select id="pv${i}" data-pvsel="${i}"><option value="">Straight from the society's account</option>${list.map((a) => `<option value="${esc(a.email)}" ${v.via && v.via.email === a.email ? 'selected' : ''}>Through ${esc(a.name)}</option>`).join('')}</select>
    <div id="pfw${i}" ${v.via ? '' : 'hidden'}><label for="pf${i}">Bank fees for that admin (R)</label><input id="pf${i}" inputmode="numeric" value="${esc(v.fee ?? 50)}"><p class="muted">The society pays that admin the amount plus their bank fees, and the admin pays the family and sends proof. Only the admins are on the society's bank profile, so members never see its balance.</p></div>
    ${r.release ? `<p class="muted">${esc(R(r.held))} was held back when collection ended${r.undone ? `; ${esc(R(r.undone))} less because payments were undone since then` : ''}${r.more ? `; ${esc(R(r.more))} more came in after that` : ''}. This is the last payment to the family.</p>`
      : r.final ? `<p class="muted">${r.keep > 0 ? `${esc(R(r.keep))} is held back in case a payment is undone. It is released to the family as one last payment once no payment is undone or rejected for ${parts.HOLD_DAYS} days after collection ended.`
        : 'This is everything collected, less what was already paid. Nothing is held back: once it is paid, the family is fully paid. If you type less, the rest stays to be paid in a next payment.'}</p>`
      : `<p class="muted">What is not paid now is paid in a later part, or in the final part when collection ends${m.end.endsMs ? ` (by ${esc(fmtDate(m.end.endsMs))})` : ''}.</p>`}
    <button class="btn" type="button" data-pp="${i}">${v.version ? 'Save: approvals start again' : r.release ? 'Send the release for approval' : r.final ? 'Send the final part for approval' : `Send part ${r.next} for approval`}</button>`;
}
/** The account on file (the letter's, or part 1's): another account sets off the red flag and locks approval until a call. */
function accountOnFileHtml(x) {
  const a = parts.accountOnFile(x);
  return a ? `<p class="muted ppfile">Account on file: ${a.bank ? esc(a.bank) + ' ' : ''}••••${esc(a.last4)} (${a.from === 'letter' ? 'the bank letter' : 'part 1'}). Another account needs a phone call to the claimant before anyone can approve.</p>` : '';
}

/**
 * A changed account: one red clear stop (moneystop.js, 2.97.0) for the account typed differently the time before (accountWas) and for
 * an account that is not the one on file (rule 8: every approver sees it, and a recorded phone call unlocks approval).
 */
function accountHtml(x, i, p) {
  const c = p.callCheck, iFilled = p.preparedByEmail === S.me.email, done = !!c && c.answer === 'confirmed';
  let extra = '', say;
  if (p.accountChange) {
    // Said once (2.97.0): who phones and what to record, in place of the general line of the stop.
    say = iFilled ? 'You filled this in, so a different admin phones the claimant.' : `Phone the claimant on the number on file${x.claimantCell ? ` (${x.claimantCell})` : ''} and record what they said.`;
    const said = c ? `<p class="msg ${done ? 'ok' : 'err'}">${esc(c.by)} phoned the claimant, ${esc(fmtWhen(c.at))}: <b>${esc(parts.CALL_ANSWERS[c.answer] || c.answer)}</b>${c.note ? `. "${esc(c.note)}"` : ''}</p>` : '';
    const ask = done || iFilled ? ''
      : `<label for="pcr${i}">Call result</label><select id="pcr${i}"><option value="">Not yet recorded</option>${Object.entries(parts.CALL_ANSWERS).map(([k, t]) => `<option value="${k}">${esc(t)}</option>`).join('')}</select>
      <label for="pcn${i}">What they said (the bank and the last 4 digits they gave)</label><input id="pcn${i}" maxlength="200"><button class="btn alt" type="button" data-pcallrec="${i}">Save the call</button>`;
    extra = `${said}${ask}${parts.callLocked(p) ? '<p class="lockln"><b>Locked: approval is not possible until the call is recorded.</b></p>' : ''}`;
  }
  // The admin who filled in an account that is not the one on file does not phone (a different admin does): no phone button for them.
  return accountStop(p, { onFile: parts.accountOnFile(x), cell: p.accountChange && iFilled ? '' : x.claimantCell || '', say, extra });
}

/**
 * 2.31.0: the final part, the release, or a payout in one go is never more in all than the money seen in the bank (the server
 * checks it again when it is recorded as paid; S.banked comes from adminPayoutBanked). Calm words: the money is still on its way to
 * the bank statement, nothing is wrong with the family. Cash counts once its bank deposit is linked. Earlier parts are never stopped.
 * over: true when this payment would pay more than banked and no second admin allowed it, so it must not be paid at the bank yet.
 */
export function bankedFor(x) {
  const b = (S.banked || {})[x.no];
  if (!b || !b.capped) return null;
  return { ...b, stop: !!b.over && !b.bypass };
}
function bankedHtml(x, i) {
  const b = bankedFor(x); if (!b) return '';
  const line = `${R(b.banked)} of the ${R(b.collected)} collected has been seen in the bank${b.notSeen > 0 ? `; ${R(b.notSeen)} is still to be seen there` : ''}.`;
  const cash = b.cash > 0 ? ` ${R(b.cash)} of that is cash given to an admin: cash counts once its bank deposit is linked.` : '';
  if (!b.over) return `<p class="muted ppbank">${esc(line)}${esc(cash)}</p>`;
  if (b.bypass) return `<p class="msg ok ppbank">${esc(line)} ${esc(b.bypass.approvedBy || 'A second admin')} allowed paying more than that${b.bypass.askedBy ? ` (asked by ${esc(b.bypass.askedBy)})` : ''}: ${esc(b.bypass.reason || '')}</p>`;
  // 2.97.0: the amber clear stop with the bar (moneystop.js); the payments not seen yet are behind one line.
  const unseen = b.unseen || [];
  return seenStop(b, `<p>What to do: upload the newest bank statement in Money, Bank and app, and link its lines.${esc(cash)}</p>
    ${unseen.length ? `<details class="fold ppunseen"><summary>Payments not seen yet</summary><p>${esc(unseen.join(', '))}${unseen.length >= 30 ? ' (the first 30)' : ''}.</p></details>` : ''}
    <p>To pay it anyway, a different full admin must agree, with the reason.</p>
    <label for="pbr${i}">Why pay more than the bank has shown</label><input id="pbr${i}" maxlength="160"><button class="btn alt" type="button" data-pbank="${i}">Ask to pay more than banked</button>`);
}

/** A payment waiting for approval or to be paid: the same steps as before, for each part. */
function waitingHtml(x, i, m, p) {
  // 2.42.0: any 2 different approvers on the list are enough (parts.enoughApproved, the server's rule); only approvals of this
  // version count. Once 2 have approved, the others are not asked (their row says "Not needed").
  const list = approvers();
  const has = (a) => parts.approvalOf(p, a.email);
  const agreed = parts.enoughApproved(p, list), locked = parts.callLocked(p);
  const who = parts.approversWords(list), got = parts.approvedBy(p, list).length;
  const okLine = `${Who()} approved.`;
  const changed = x.bankLetter && p.preparedAt && toMs(x.bankLetter.changedAt) > toMs(p.preparedAt);
  const mine = amApprover() && !has({ email: S.me.email }) && !agreed && !locked && !changed && !(x.partsStop || {}).stopped;
  const viaTxt = p.via ? `${p.via.name}: the society pays ${R(p.amount + Number(p.fee || 0))} (${R(p.amount)} + ${R(p.fee || 0)} bank fees)` : 'Straight from the society\'s account';
  const iFilled = p.preparedByEmail === S.me.email;
  const flags = (p.flags || []).filter((f) => f !== p.accountChange);
  const flagHtml = flags.length ? `<div class="msg warn">${flags.map((f) => esc(f)).join('<br>')}<br><span class="muted">Phone the family and check before you approve.</span></div>` : '';
  const ask = p.ask && p.ask.file ? `The family asked ${p.ask.how === 'written' ? 'in writing' : 'on WhatsApp'} · <button class="lnk" type="button" data-file="${esc(p.ask.file)}">View</button>` : '';
  const bk = bankedFor(x);
  // 2.119.0: more was confirmed after the final part was filled in: said before it is paid, so it can be filled in again with all of it.
  const more = p.final && m.room.final ? Math.max(0, m.room.room - p.amount) : 0;
  const moreHtml = more > 0 ? `<p class="msg warn ppmore">${esc(R(more))} more can be paid to the family than this payment. Paid as it is, the request stays open and ${esc(R(more))} is paid in a next payment. To pay it all at once, fill it in again (Change the payout): the approvals then start again.</p>` : '';
  const hb = p.final || p.release || !p.part ? helpOpen(x) : null; // the server refuses the last payment while help to finish is open
  const pay = agreed && hb ? `<p class="muted">${esc(okLine)} ${esc(helpWaits(x, hb, p.release ? 'The release of the held amount' : 'The final part'))}</p>`
    : agreed && bk && bk.stop ? `<p class="muted">${esc(okLine)} The step to pay it comes here once it may be paid.</p>`
    : agreed && iFilled ? `<p class="msg ok">${esc(okLine)}</p><p class="muted">You filled in this payout, so a different full admin pays it at the bank and records the reference.</p>`
    : agreed ? (p.via ? `<p class="msg ok">${esc(okLine)} Pay ${esc(R(p.amount + Number(p.fee || 0)))} to ${esc(p.via.name)} at the bank (${esc(R(p.amount))} for the family + ${esc(R(p.fee || 0))} bank fees), then type the reference here. ${esc(p.via.name)} then pays the family and sends the proof.</p>
      <label for="br${i}">Bank payment reference</label><input id="br${i}"><button class="btn" type="button" data-ppd="${i}">The society has paid ${esc(p.via.name)}</button>`
      : `<p class="msg ok">${esc(okLine)} Pay ${esc(R(p.amount))} at the bank, then type the reference here.</p>
      <label for="br${i}">Bank payment reference</label><input id="br${i}" placeholder="e.g. BP ${esc(x.callId || x.no)} P${p.part || 1}"><button class="btn" type="button" data-ppd="${i}">I paid it at the bank</button>`)
      : `<p class="muted">Money is sent only after ${esc(who)} have approved (${got} so far).</p>`;
  return `<div class="card"><p class="pph"><b>${esc(kindOf(p))}</b> · ${esc(x.no)}</p>${payLine(x, { list, stop: !!(bk && bk.stop) || !!hb || !!(x.partsStop || {}).stopped })}${kv([['Amount', R(p.amount)], ['Paid to', p.paidTo], ['Account', p.account], ['Paid through', viaTxt], ['Filled in by', `${p.preparedBy}, ${fmtWhen(p.preparedAt)}`]])}
    ${ask ? `<p class="muted">${ask}</p>` : ''}${moreHtml}${bankedHtml(x, i)}${accountHtml(x, i, p)}${flagHtml}
    ${changed ? '<p class="msg err">The family\'s bank letter changed after this was filled in. Fill it in again so the approvers see it.</p>' : ''}
    <p class="muted ppneed">${esc(`${Who()} must approve this exact payment.`)}</p>
    ${list.map((a) => { const y = has(a), skip = !y && agreed; return `<div class="urow"><span class="iline ${y ? 'yes' : 'open'}"><b>${esc(a.name)}</b><span class="sr-only">${y ? ' (approved)' : skip ? ' (not needed)' : ' (not yet)'}</span></span><span class="${y ? 'chip ok' : skip ? 'chip info' : 'chip warn'}">${y ? 'Approved ' + esc(fmtDate(y.at)) : skip ? 'Not needed' : 'Waiting'}</span></div>`; }).join('')}</div>
    ${mine ? `<button class="btn ok" type="button" data-pap="${i}">I approve this payout</button>` : has({ email: S.me.email }) && !agreed ? '<p><span class="apchip wait">Approved by you · waiting for the other approvers</span></p>' : ''}
    ${pay}
    ${p.part && !p.final && !p.release ? `<p class="muted">Part ${p.part + 1} can only be filled in after this part's proof is uploaded.</p>` : ''}
    <details class="card fold"><summary><h2>Change the payout</h2></summary>${m.room.can ? form(x, i, m, p) : `<p class="muted">${esc(quietLine(x, m))}</p>`}</details>
    ${(p.approvals || []).length || x.bp === S.me.bp ? '' : `<p class="muted">Nobody has approved it yet, so it can be taken back. Nothing is paid, and it can be filled in again.</p><button class="btn alt" type="button" data-pback="${i}">Take this payment back</button>`}`;
}
const toMs = (v) => (!v ? 0 : typeof v === 'number' ? v : v.toMillis ? v.toMillis() : v.seconds ? v.seconds * 1000 : Date.parse(v) || 0);

/** When nothing can be filled in now: a quiet line, not a red job (2.20.0). */
function quietLine(x, m) {
  const r = m.room, last = parts.lastPart(x);
  if (last && !(last.proof && last.proof.file)) return `${last.final ? 'The final part' : `Part ${last.n}`} was paid. Add the bank's proof above before the next payment.`;
  if (r.release && r.finish) return `Nothing is left to release: ${R(r.held)} was held back, and payments were undone after collection ended. Two full admins finish it.`;
  if (r.release) return `The release can be filled in from ${fmtDate(r.untilMs)}, if no payment is undone or rejected before then.`;
  if (r.why === 'held') return `Collection ended and ${R(r.keep)} is left: all of it is held back. Two full admins finish the final part (nothing to pay now); ${m.hold ? heldLine(m.hold) : 'it is released after 7 days if no payment is undone.'}`;
  if (r.why === 'max') return `Two parts paid. The final part can be filled in when collection ends${m.end.endsMs ? ` (by ${fmtDate(m.end.endsMs)})` : ''} or ${R(m.limit)} is reached.`;
  if (r.why === 'small') return `${parts.partsOf(x).length ? `Part ${parts.partsOf(x).length} paid. ` : ''}${R(r.room)} can be paid now. A part must be at least ${R(parts.PART_MIN)}. Next part possible when ${R(parts.PART_MIN - r.room)} more is collected, or when collection ends.`;
  if (r.finish) return 'Everything collected was paid in parts. Two full admins finish it, so the thank-you can be sent.';
  if (r.paid > 0) return 'Everything collected so far was already paid to the family. The next part can be filled in when more members have paid.';
  return 'Nothing has been collected and confirmed yet.';
}

/** 2.54.0: help from the boost pot on this request: what it has, or what the pot can give (S.pot, adminPot). Nothing when neither. */
function potHtml(x, i, m) {
  const t = x.potTop, can = Number((((S.pot || {}).can) || {})[x.no] || 0);
  if (t) {
    const now = Math.max(0, parts.familyMoney({ collected: m.got.amount, limit: m.limit, top: t }) - Math.min(m.limit, m.got.amount));
    return `<div class="card infocard pppot"><p><b>${esc(R(now))} from the boost pot</b>, added by ${esc(t.by)}, ${esc(fmtWhen(t.at))}.${now < t.amount ? ` It was ${esc(R(t.amount))}: late contributions repay the pot first.` : ''}</p>
      ${x.heldBack ? '' : `<button class="btn alt" type="button" data-ppot="${i}" data-op="remove">Take it off</button>`}</div>`;
  }
  if (!can || x.payout) return '';
  return `<div class="card infocard pppot"><p><b>The boost pot can add ${esc(R(can))}.</b> ${esc(R(m.limit - m.got.amount))} is missing for this family. Add it before you fill in the payment.</p>
    <button class="btn" type="button" data-ppot="${i}" data-op="add">Add ${esc(R(can))}</button></div>`;
}

/** "R20 each from 600 members": what help to finish asks (adminBoost check, or a boost already started). */
const askWords = (b) => `${R(b.each)} each from ${b.asked} members`;
const BOOST_STATE = { open: 'Open', waits: 'Opens with the next contribution', full: 'Closed: the family can receive the full amount', days: 'Closed: its days are over', stopped: 'Stopped', final: 'Closed: the family had its final payment', off: 'Paused: help to finish is switched off' };
/**
 * 2.61.0: how far the family is, like the contribution card (calls.js): what members contributed (gold) and the help given (navy)
 * toward the limit, "Help given R… · still missing R… · open until …", and the progress picture (pictures.js boostProgressView).
 * The figures are the server's (adminBoost 'see': collected, given, limit); an older server without collected falls back to To do's.
 * How many members helped is in the rows below (admins only); the picture never shows it. No picture while it waits or is paused:
 * members cannot give then.
 */
function boostBar(x, b, i) {
  const limit = Number(b.limit || S.soc.payout || 15000), sh = boostShown(b.collected != null ? b.collected : collectedNow(x.callId).amount, b.given, limit);
  const pc = limit ? Math.round(1000 * sh.collected / limit) / 10 : 0, ph = limit ? Math.max(0, Math.round(1000 * sh.has / limit) / 10 - pc) : 0;
  const when = b.state === 'open' ? ` · open until ${fmtDate(b.closesAt)}` : b.state === 'waits' ? ` · opens ${fmtDate(b.opensAt)}` : '';
  return `<span class="ccn"><b>${R(sh.has)} of ${R(limit)}</b> for the family</span>
    <span class="bar big" style="display:flex" role="img" aria-label="${esc(`${R(sh.collected)} contributed and ${R(sh.given)} help given, of ${R(limit)}`)}"><i style="width:${pc}%"></i><i style="width:${ph}%;background:var(--navy)"></i></span>
    <p class="muted ppbline">Help given ${R(sh.given)} · still missing ${R(sh.missing)}${when}</p>
    ${b.state === 'waits' || b.state === 'off' ? '' : `<div style="margin-bottom:16px"><button class="btn alt" type="button" data-bprog="${esc(x.no)}">Make a progress picture</button></div>`}`;
}
/**
 * 2.55.0: help to finish on this request (S.boost, adminBoost; full admins). Started: asked, given, given back, written off, and
 * Stop. Not started but it can: Check first (the server works out every figure), then Start. Nothing otherwise.
 */
function boostHtml(x, i, m) {
  const all = S.boost || {}, b = (all.list || []).find((y) => y.no === x.no), can = (all.can || {})[x.no], ck = (S.boostCheck || {})[x.no];
  // 2.76.0: it was for a contribution that was stopped (callstop.js), and this request was approved again: nothing of it is for the family.
  if (b && b.callStopped) return `<div class="card infocard ppboost"><h3>Help to finish</h3><p class="muted">Members gave ${R(b.given)} for ${esc(b.callId)}, which was stopped. ${b.done ? 'All of it went back to them.' : `${R(b.back)} went back to them so far; the app goes on by itself.`} It is once per death, so it cannot start again for this family.</p></div>`;
  if (b) {
    const rows = kv([['Asked', `${askWords(b)} (${R(b.short)} was missing)`], ['Open', `${fmtDate(b.opensAt)} to ${fmtDate(b.closesAt)}`], ['Now', BOOST_STATE[b.state] || b.state],
      ['Given', `${R(b.given)} by ${b.givers} ${b.givers === 1 ? 'member' : 'members'}`], ['Still missing', R(b.room)],
      // 2.118.0: help moved between families (movehelp.js): it is in what was given above, or no longer.
      ...(b.movedIn > 0 ? [['Moved here from another family', `${R(b.movedIn)} of what was given`]] : []), ...(b.movedOut > 0 ? [['Moved to another family', `${R(b.movedOut)}, not in what was given any more`]] : []),
      ['Given back', `${R(b.back)}${b.done === 'back' ? ' (everything)' : b.done ? '' : ` (late payments, until ${fmtDate(b.backUntil)})`}`], ...(b.off ? [['Written off', R(b.off)]] : []),
      // 2.55.8: part of what was given came from early help (members who paid before it was switched on): counts only.
      ...(b.early && b.early.n ? [['From early help', `${R(b.early.amount)} by ${b.early.n} ${b.early.n === 1 ? 'member' : 'members'}`]] : [])]);
    const open = b.state === 'open' || b.state === 'waits';
    return `<div class="card infocard ppboost"><h3>Help to finish</h3>${boostBar(x, b, i)}${rows}
      <p class="muted">Started by ${esc(b.by)}, ${esc(fmtWhen(b.at))}.${b.stopped ? ` Stopped by ${esc(b.stopped.by)}: ${esc(b.stopped.why)}.` : ''} What members gave is paid to the family with the next payment, only as far as it is seen in the bank.${open ? ` ${esc(lastWords(m.room))} waits until it closes.` : ''}</p>
      ${open && !b.stopped ? `${reasonHtml('pbsr' + i, 'stopHelp', { label: 'Why stop asking?', attrs: 'maxlength="200"' })}<button class="btn alt" type="button" data-pboost="${i}" data-op="stop">Stop help to finish</button>` : ''}
      ${b.done ? '' : `<button class="btn alt" type="button" data-pboost="${i}" data-op="back">Give back what late members paid now</button>`}
      ${b.state === 'open' && !b.stopped && x.bp !== S.me.bp ? `<button class="btn alt" type="button" data-pboost="${i}" data-op="early">Use early help money now</button><p class="muted">Members who paid early help give their ask from it by themselves when this starts and every night. This does it now.</p>${superAdmin() ? `<button class="btn alt" type="button" data-pboost="${i}" data-op="more">Add the left-over early help</button><p class="muted">Members who gave their ask and still have a little early help left. Tell them first; a different full admin approves it.</p>` : ''}` : ''}
      ${superAdmin() && x.bp !== S.me.bp && canMoveTo(b, x, all.list) ? `<button class="btn alt" type="button" data-pboost="${i}" data-op="move">Move help from another family</button><p class="muted">A small equal part of what each helper gave another family comes to this one. Tell the helpers first; a different full admin approves it.</p>` : ''}</div>`;
  }
  if (x.bp === S.me.bp) return '';
  const why = (all.why || {})[x.no]; // approved, money is missing, but it cannot start now: the server's reason
  if (!can) return why ? `<div class="card infocard ppboost"><h3>Help to finish</h3><p class="muted">${esc(why)}</p></div>` : '';
  if (!ck) {
    return `<div class="card infocard ppboost"><p><b>${R(can.short)} is missing for this family.</b> Members can be asked to help finish: about ${R(can.each)} each from ${can.asked} members, their own choice. What late members pay goes to the family first; once the family has R15,000 or has had its last payment, it is given back to them, up to what they gave.</p>
      <button class="btn alt" type="button" data-pboost="${i}" data-op="check">Check help to finish</button></div>`;
  }
  return `<div class="card infocard ppboost"><h3>Help to finish: check</h3>${kv([['Missing', R(ck.short)], ['Members asked', `${ck.asked} (active, not on hold)`], ['Each is asked', `${R(ck.each)} (at most ${R(30)}; their choice)`],
    ['At most', R(ck.most)], ['Open', `${fmtDate(ck.opensAt)} to ${fmtDate(ck.closesAt)}${ck.waits ? ` (with ${ck.waits}'s contribution)` : ''}`]])}
    <p class="muted">It is never owed and never puts anyone on hold. Members see it on Home and Pay. It stops when the family can receive ${R(Number(S.soc.payout || 15000))}. Once per death.</p>
    <button class="btn" type="button" data-pboost="${i}" data-op="start">Start help to finish</button></div>`;
}

/** To do > an approved request > Pay the family. */
export function payoutPanel(x, i) {
  const m = moneyNow(x), r = m.room, list = approvers(), p = x.payout;
  const paid = parts.paidSoFar(x), n = parts.partsOf(x).length;
  const box = kv([['Collected and confirmed', `${R(m.got.amount)} from ${m.got.n} members`], ['Paid to the family so far', `${R(paid)}${n ? ` (${n} ${n === 1 ? 'part' : 'parts'})` : ''}`],
    ...(r.release ? [['Held back (in case a payment is undone)', R(r.held)], ['Release', R(r.amount)]] : r.final && r.keep > 0 ? [['Held back (in case a payment is undone)', R(r.keep)]] : []),
    ['Can pay now', R(r.room)]]);
  const when = r.release ? `<p class="msg ${r.ready && !r.finish ? 'ok' : 'warn'} ppheld">${r.finish ? `Nothing is left to release: payments were undone after collection ended.` : r.ready ? `The ${parts.HOLD_DAYS} days are up: the held amount can be released.` : esc(heldLine(r))}</p>`
    : m.end.ended ? `<p class="msg ok">Collection ended (${esc(ENDED[m.end.why] || 'closed')}): ${r.keep <= 0 ? `${r.finish ? 'everything was paid.' : 'the final part is due.'}` : `${r.why === 'held' ? `what is left (${esc(R(r.keep))}) is all held back` : `the final part is due, and ${esc(R(r.keep))} is held back`} for ${parts.HOLD_DAYS} days in case a payment is undone.`}</p>`
    : `<p class="muted">The family may ask for what has come in so far. Up to ${parts.MAX_PAYMENTS} payments; each part at least ${R(parts.PART_MIN)}. Collection ends when ${R(m.limit)} is reached${m.end.endsMs ? `, or on ${esc(fmtDate(m.end.endsMs))}` : ''}. Then the final part pays the family what is left${parts.KEEP_BACK > 0 ? `, less ${R(parts.KEEP_BACK)} held back for ${parts.HOLD_DAYS} days in case a payment is undone` : ': nothing is held back'}.</p>`;
  const head = `<h2 class="sec">Pay the family</h2><div class="card infocard ppbox">${box}${when}</div>${ownFamily(x) ? '' : potHtml(x, i, m)}${boostHtml(x, i, m)}${overNote(m)}${letterBox(x, i, { form: true })}${partsList(x, i)}`;
  if (ownFamily(x)) return head + `<p class="muted ppquiet">This is your own family, so other full admins do the payments.${p ? ` ${esc(kindOf(p))} of ${esc(R(p.amount))} is filled in.` : ''}</p>`;
  if (list.length < 2) return head + `<p class="msg err">${S.me.owner ? 'First choose who approves payouts, under Admins and PINs.' : 'The owner must first choose who approves payouts.'}</p>`;
  const stop = finalHtml(x, i, r) + stopHtml(x, i), stopped = (x.partsStop || {}).stopped;
  // 2.56.1 (item 8 of the admin review): while a payment waits, what to do comes first (approve, or pay at the bank); the figures
  // and the parts paid before are folded under it.
  if (p) return `<h2 class="sec">Pay the family</h2>${waitingHtml(x, i, m, p)}<details class="fold"><summary>Money so far, and parts paid</summary><div class="card infocard ppbox">${box}${when}</div>${letterBox(x, i, { form: true })}${partsList(x, i)}</details>${potHtml(x, i, m)}${boostHtml(x, i, m)}${overNote(m)}` + stop;
  if (stopped) return head + lastLine(x) + stop;
  const last = parts.lastPart(x);
  if (last && !(last.proof && last.proof.file)) return head + `${lastLine(x)}<p class="muted ppquiet">${esc(quietLine(x, m))}</p>` + stop;
  // The family's last payment waits while help to finish is open (the server refuses it too).
  const hb = helpOpen(x);
  if (r.can && !canFillNow(x)) return head + `${lastLine(x)}<p class="muted ppquiet">${esc(helpWaits(x, hb, lastWords(r)))}</p>` + stop;
  if (r.can) return head + `<div class="card">${form(x, i, m, {}, payLine(x, { list, canFill: true }))}</div>` + stop;
  if (r.finish) {
    // Nothing held: finishing is the family's end, so it waits while help to finish is open (the server refuses it too).
    if (hb && r.why !== 'held') return head + `<p class="muted ppquiet">${esc(helpWaits(x, hb, 'Finishing'))}</p>` + stop;
    const ask = x.finishAsk, word = r.why === 'held' ? 'the final part has nothing to pay' : r.release ? 'nothing is left to release' : 'the family has received everything';
    return head + `${lastLine(x)}<p class="muted ppquiet">${esc(quietLine(x, m))}</p>${r.why === 'held' ? '' : helpFirst(x)}${ask ? `<p class="muted">${esc(ask.by)} asked to finish, ${esc(fmtWhen(ask.at))}.</p>` : ''}
      ${ask && ask.byEmail === S.me.email ? '<p class="muted">A different full admin must confirm it.</p>' : `<button class="btn" type="button" data-pfinish="${i}">${ask ? `Confirm: ${word}` : `Finish: ${word}`}</button>`}` + stop;
  }
  return head + `${lastLine(x)}<p class="muted ppquiet">${esc(quietLine(x, m))}</p>` + stop;
}

document.addEventListener('change', (ev) => { const s = ev.target.closest && ev.target.closest('[data-pvsel]'); if (s) { const w = $('pfw' + s.dataset.pvsel); if (w) w.hidden = !s.value; } });

/** The buttons on the Pay the family panel. */
export async function payoutAct(d, t) {
  const i = Number(d.pp ?? d.pap ?? d.ppd ?? d.pcallrec ?? d.pstop ?? d.pfinish ?? d.pfinal ?? d.bletter ?? d.pbank ?? d.ppot ?? d.pboost ?? d.pback), x = S.todo.requests[i]; if (!x) return;
  const back2 = (msg, kind = 'done') => () => { toast(msg, kind); reopenRequests(); };
  const err = (e) => toast(e);
  if (d.pp != null) {
    // 2.56.1: the amount, who is paid and the account are checked here first, with the words under each box (the server again).
    if (!pageCheck([['pa' + i, 'amount', 'Type the amount for the family.'], ['pt' + i, 'reason', 'Type the name of the person who receives the money.'], ['pk' + i, 'min:6', 'Type the bank and the account number.']])) return;
    // 2.126.0: every box is read now, before the picture is made ready. Before, the amount and the account were read after it, by the place in the
    // list: when the page was drawn again in between, one family's payment was saved with the next family's amount and bank account.
    const f = $('paf' + i) && $('paf' + i).files[0], via = $('pv' + i).value, asked = f && { how: $('pah' + i).value, fromCell: $('pac' + i).checked };
    const data = { no: x.no, amount: Number($('pa' + i).value), paidTo: $('pt' + i).value, account: $('pk' + i).value, ...payoutSeen(x), ...(via ? { via, fee: Number($('pf' + i).value || 0) } : {}) };
    if (f) {
      try { data.ask = { file: await fileForUpload(f), ...asked }; } catch (e) { return err(e); }
    }
    if (!sameRequest(x)) return toast(goneWords(x.no), 'problem');
    return run('adminPayoutPrepare', data, 'Saving…')
      .then((r) => back2(r.locked ? 'Sent. The account is not the account on file: a different admin must phone the claimant before anyone can approve.' : 'Sent to the approvers', 'sent')(), err);
  }
  if (d.pap != null) return twoStep(t, () => run('adminPayoutApprove', { no: x.no, version: x.payout.version, part: x.payout.part || undefined }, 'Saving…').then((r) => back2(r.agreed ? `Approved. ${Who()} have approved: it can be paid.` : 'Approved')(), err));
  if (d.pback != null) return twoStep(t, () => run('adminPayoutWithdraw', { no: x.no, version: x.payout.version }, 'Saving…').then(back2('Taken back. Nothing is waiting on this request now.'), err));
  if (d.pcallrec != null) return run('adminPayoutCall', { no: x.no, version: x.payout.version, answer: $('pcr' + i).value, note: $('pcn' + i).value }, 'Saving…').then((r) => back2(r.unlocked ? 'Saved. Approval is unlocked.' : 'Saved. Approval stays locked.')(), err);
  if (d.pstop != null) return twoStep(t, () => run('adminPartsStop', { no: x.no, op: d.op, reason: $('psr' + i) ? $('psr' + i).value : '' }, 'Saving…').then((r) => back2(r.asked ? 'Asked. A different full admin must confirm it.' : r.stopped === true ? 'Further payments are stopped.' : r.stopped === false ? 'Payments can start again.' : 'Saved', r.asked ? 'sent' : 'done')(), err));
  if (d.pfinish != null) return twoStep(t, () => run('adminPayoutFinish', { no: x.no }, 'Saving…').then((r) => back2(r.asked ? 'Asked. A different full admin must confirm it.' : r.held > 0 ? `Finished. ${R(r.held)} is held back for ${parts.HOLD_DAYS} days, then released to the family.` : 'Finished. The thank-you can now be sent from Money.', r.asked ? 'sent' : 'done')(), err));
  if (d.pfinal != null) return finalEarlyAsk(x.no, reopenRequests); // 2.120.0
  if (d.ppot != null) return twoStep(t, () => run('adminPot', { op: d.op, no: x.no }, 'Saving…').then((r) => back2(r.amount ? `${R(r.amount)} added from the boost pot.` : 'Taken off.')(), err));
  if (d.pboost != null) { // 2.55.0, help to finish
    if (d.op === 'check') return run('adminBoost', { op: 'check', no: x.no }, 'Checking…').then((r) => { S.boostCheck = { ...(S.boostCheck || {}), [x.no]: r }; reopenRequests(); }, err);
    if (d.op === 'start') return twoStep(t, () => run('adminBoost', { op: 'start', no: x.no }, 'Saving…').then((r) => { delete (S.boostCheck || {})[x.no]; back2(`Started: ${r.asked} members are asked ${R(r.each)} each.${r.early && r.early.amount > 0 ? ` ${R(r.early.amount)} came from the early help of ${r.early.members} ${r.early.members === 1 ? 'member' : 'members'}.` : ''}`)(); }, err));
    if (d.op === 'back') return run('adminBoost', { op: 'back', no: x.no }, 'Saving…').then((r) => back2(r.added > 0 ? `${R(r.added)} given back to ${r.members} members.` : 'Nothing new to give back yet.', r.added > 0 ? 'done' : 'hint')(), err);
    if (d.op === 'early') return run('adminBoost', { op: 'early', no: x.no }, 'Saving…').then((r) => back2(r.amount > 0 ? `${R(r.amount)} given from the early help of ${r.members} ${r.members === 1 ? 'member' : 'members'}.` : 'No early help to use for this family now.', r.amount > 0 ? 'done' : 'hint')(), err);
    if (d.op === 'more') return earlyMoreAsk(x.no, reopenRequests); // 2.110.0
    if (d.op === 'move') return moveHelpAsk(x.no, reopenRequests); // 2.118.0
    const why = $('pbsr' + i) ? $('pbsr' + i).value.trim() : '';
    if (!pageCheck([['pbsr' + i, 'reason', 'Choose why, or type it (it is kept in the log).']])) return;
    return twoStep(t, () => run('adminBoost', { op: 'stop', no: x.no, why }, 'Saving…').then(back2('Stopped. What members gave stays with the family.'), err));
  }
  if (d.pbank != null) {
    const why = $('pbr' + i) ? $('pbr' + i).value.trim() : '';
    if (!pageCheck([['pbr' + i, 'reason', 'Say why (it is kept in the log).']])) return;
    return run('adminPayoutBankedAsk', { no: x.no, reason: why }, 'Saving…').then((r) => { sentToSecond(r); reopenRequests(); }, err);
  }
  if (d.bletter != null) return run('adminBankLetterFacts', { no: x.no, holder: $('blh' + i).value, bank: $('blb' + i).value, last4: $('bl4' + i).value }, 'Saving…').then(back2('Saved: the letter\'s account is the account on file.'), err);
  // 2.56.1: the bank reference first, before the button is armed for its second tap.
  if (!t.dataset.armed && !pageCheck([['br' + i, 'reason', "Type the bank's payment reference first."]])) return;
  return twoStep(t, () => run('adminPayoutPaid', { no: x.no, bankRef: $('br' + i).value, ...(x.payout ? { part: x.payout.part, amount: x.payout.amount } : {}) }, 'Saving…').then((r) => {
    // 2.127.0: the same press again (its answer was lost): it was saved the first time, and nothing was done now.
    toast(r.already ? `Already saved: part ${r.part} is paid. Nothing was recorded twice.` : x.payout && x.payout.via ? `Saved: the society paid ${x.payout.via.name}. Add the proof the family was paid.` : r.release ? 'Paid: the held amount was released. It is in the money ledger. Add the bank\'s proof under Money.'
      : r.final ? `Paid. It is in the money ledger. Add the bank's proof under Money.${r.held > 0 ? ` ${R(r.held)} is held back for ${parts.HOLD_DAYS} days.` : ''}` : r.rest > 0 ? `Paid. ${R(r.rest)} is still to be paid to the family. Add the bank's proof here, then fill in the next payment.` : `Part ${r.part} paid. Add the bank's proof here before the next part.`, 'done');
    return r.final || r.release ? doneTo('calls') : reopenRequests();
  }, err));
}
