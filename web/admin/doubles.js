// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The card for a pair of possible doubles (To do > Possible doubles > Money recorded twice): the two payments side by side,
// with what an admin can do on each. Nothing here talks to the server or the page, so the unit tests can check it.
// 2.22.3 (after an admin undid three real confirmed payments while trying to remove the waiting copies): the waiting side has its
// own Reject button, and while the other side is still waiting the confirmed side's Undo is plain, with a warning above it.
// 2.58.0: when each payment has its own bank line (twoLines, from the server), they are two real payments: no Undo as a copy, the
// reason in plain words instead, and "Both are real" is the main button. The server refuses that undo too (admindoubles.js).
// 2.102.0: when one is the member's slip and the other was recorded from the bank with no slip (link, from the server), the main button is
// "Same payment: link the slip to P-0101": the slip moves there and the member never reads that a payment was not accepted (linkslip.js).
import { esc, fmtDate, fmtWhen, R, itemText, sc, slipInDrive } from './format.js';
import { VERDICT } from './robotread.js';
import { clearStop } from './ui.js';

/** What the admin is told on the list: reject the waiting one; undo a confirmed one only when both are confirmed. */
export const DBL_INTRO = 'The same member and amount within 2 days, the same proof on two payments, or money paid ahead within 3 days of about the same amount. Open both proofs and compare. The later payment cannot be confirmed until you decide here. If it is the same money and one is still waiting, reject the waiting one. If one of them was recorded from the bank and has no slip, choose "Same payment" instead: the slip moves to it and the member reads no rejection. Undo a confirmed one only when both are confirmed: its credit comes off, and anything it paid is owed again.';

/** The reason filled in when rejecting or undoing one payment of a pair (the admin can change it). */
export const sameMoney = (otherNo) => `Same money as ${otherNo}`;

/** Shown above the confirmed payment's Undo, and again in the undo question, while the other payment of the pair is still waiting. */
export const waitingWarn = (waitNo, confNo) => `${waitNo} is still waiting. If they are the same money, reject ${waitNo} instead. Undo ${confNo} only if it is itself wrong.`;

/** The warning for undoing p while other waits, or '' (both confirmed: today's undo, no warning). */
export const undoWarnFor = (p, other) => (p && other && p.status === 'confirmed' && other.status === 'to-check' ? waitingWarn(other.no, p.no) : '');

/**
 * One payment of the pair. Waiting (to-check): Reject it (data-dreject). Confirmed: Undo it (data-dundo), red as before when the
 * other one is confirmed too; plain, under the warning, when the other one is still waiting (then rejecting that one is the way).
 */
export function dblSide(p, other, two = '', link = null) {
  const pair = `"${esc(p.no)}:${esc((other || {}).no)}" data-amt="${esc(p.amount)}"`; // 2.126.0: which two payments, and the amount shown; never the place in the list
  // 2.97.0: who sent it, the paid date and a missing slip are in the table above (dblTable), so they are not said again here.
  const when = p.at ? fmtWhen(new Date(p.at)) : '', open = p.file ? `<button class="btn alt" type="button" data-file="${esc(p.file)}">Open proof</button>`
    : slipInDrive(p) ? `<a class="btn alt" href="${esc(p.driveUrl)}" target="_blank" rel="noopener noreferrer">View (Google Drive)</a>` : '';
  const warn = undoWarnFor(p, other);
  let act;
  if (p.status === 'confirmed' && two) {
    act = '<p class="muted">Not undone as a copy.</p>';
  } else if (p.status === 'confirmed') {
    act = `${warn ? `<p class="msg warn dwarn">${esc(warn)}</p>` : ''}<button class="btn ${warn ? 'alt' : 'bad'}" type="button" data-dundo=${pair}>Undo ${esc(p.no)}</button>`;
  } else if (link) {
    // 2.102.0: the slip's payment gets the main button; Reject stays beside it, plain. The recorded one is never the one to reject here.
    act = p.no === link.from ? `<p class="muted">Waiting for a check. If it is the same payment as ${esc(link.to)}, link its slip.</p>${linkBtn(link)}<button class="btn alt" type="button" data-dreject=${pair}>Reject ${esc(p.no)}</button>`
      : '<p class="muted">Recorded from the bank, waiting for a check.</p>';
  } else {
    act = `<p class="muted">Waiting for a check.${other ? ` If it is the same money as ${esc(other.no)}, reject it.` : ''}</p><button class="btn bad" type="button" data-dreject=${pair}>Reject ${esc(p.no)}</button>`;
  }
  return `<div class="dside"><p><b>${esc(p.no)}</b> <span class="chip ${p.status === 'confirmed' ? 'ok' : 'warn'}">${esc(sc(p.status))}</span></p>
    <p class="muted">${[when ? 'Received ' + esc(when) : '', esc((p.items || []).map(itemText).join(', '))].filter(Boolean).join('<br>')}</p>
    ${open}
    ${act}</div>`;
}

/** 2.102.0: the button that links a slip, on the pair's card and on the slip's card in Payments to check. */
export const linkBtn = (link) => `<button class="btn" type="button" data-dlink="${esc(link.from)}:${esc(link.to)}">Same payment: link the slip to ${esc(link.to)}</button>`;
/** 2.102.0: what linking does, for the question before it. */
export const linkText = (from, to, bp) => `The slip of ${from} becomes the slip of ${to}, and ${from} is closed: its money is not counted twice. ${bp} is not told that a payment was not accepted. The amount, the dates and what ${to} paid stay as they are.`;
/** Why the pair is on the list (rules.doubleStops kinds), in plain words. */
const KIND = { double: 'same amount within 2 days', file: 'the same proof file', slip: 'the same slip', second: 'paid ahead within 3 days of about the same amount', bank: 'a slip and a payment recorded from the bank, within 3 days' };

/**
 * 2.97.0: the two payments compared, row by row; what is the same on both is one wide marked cell that says so in words. Only what the
 * server sent: the same file is said only when the server says it (sameFile, or the kind 'slip': the same slip photographed twice).
 */
export function dblTable(x) {
  const { a, b } = x, same = (text) => `<td colspan="2" class="same"><span>${esc(text)}</span></td>`, two = (f) => `<td>${esc(f(a))}</td><td>${esc(f(b))}</td>`;
  const slip = (p) => (p.file ? (x.link && p.no === x.link.to ? 'none (picture of the bank line)' : 'added') : slipInDrive(p) ? 'in Google Drive' : 'none (bank statement)');
  const rows = [
    ['Slip', x.sameFile ? same('The same file') : (x.kinds || []).includes('slip') ? same('The same slip') : two(slip)],
    ['Amount', Number(a.amount) === Number(b.amount) ? same(`${R(a.amount)} on both`) : two((p) => R(p.amount))],
    ['Paid', a.paidOn && a.paidOn === b.paidOn ? same(`${fmtDate(a.paidOn)} on both`) : two((p) => fmtDate(p.paidOn))],
    ['Sent by', two((p) => (p.by === 'the member' ? 'The member' : p.by))],
  ];
  return `<div class="hline"><table class="dcmp"><thead><tr><td></td><th scope="col">${esc(a.no)}</th><th scope="col">${esc(b.no)}</th></tr></thead><tbody>${rows.map(([k, c]) => `<tr><th scope="row">${k}</th>${c}</tr>`).join('')}</tbody></table></div>`;
}

/** One pair (adminDoubles open[i]). */
export function dblCard(x) {
  const two = x.a.bp && x.b.bp && x.a.bp !== x.b.bp, kinds = x.kinds || [];
  // Only the reasons the table does not already mark.
  const why = kinds.filter((k) => !((k === 'file' && x.sameFile) || k === 'slip' || (k === 'double' && Number(x.a.amount) === Number(x.b.amount)))).map((k) => KIND[k] || k);
  // 2.97.0: the clear stop. Red when the money looks the same; amber when each has its own bank line (two real payments) or when only
  // money paid ahead is near it (kind 'second'), because then nothing on the two is known to be the same.
  const alike = x.sameFile || kinds.some((k) => k !== 'second');
  const locked = (x.stops || []).length ? `<p class="stop"><b>${esc(x.stops.join(' and '))} cannot be confirmed until you choose.</b>${x.line ? ' "Both are real" needs why and the bank line.' : ''}</p>` : '';
  const box = clearStop(x.twoLines || !alike ? 'warn' : 'bad', x.twoLines ? 'Two payments in the bank' : alike ? 'Looks like the same money' : 'This may be the same money',
    `${dblTable(x)}${why.length ? `<p>On the list for: ${esc(why.join(', '))}.</p>` : ''}${x.twoLines ? `<p>${esc(x.twoLines)}</p>` : ''}${locked}`);
  return `<div class="card dbl"><h3>${two ? `Same proof on ${esc(x.a.bp)} and ${esc(x.b.bp)}` : `${esc(x.member || x.bp)} · ${R(x.a.amount)}${x.a.amount === x.b.amount ? ' twice' : ` and ${R(x.b.amount)}`}`}</h3>
    <p class="muted">${esc(two ? `${R(x.a.amount)} and ${R(x.b.amount)}` : x.bp)}</p>${box}
    <div class="dpair">${dblSide(x.a, x.b, x.twoLines || '', x.link)}${dblSide(x.b, x.a, x.twoLines || '', x.link)}</div>
    ${robotNoteHtml(x.robotNote)}
    <button class="btn${x.twoLines ? '' : ' alt'}" type="button" data-dkeep="${esc(x.a.no)}:${esc(x.b.no)}" data-amt="${esc(x.a.amount)}">Both are real</button></div>`;
}

/** Claude's note on a pair (adminRobotDoubleNote): advice only, the admin still opens both proofs and decides. */
function robotNoteHtml(n) {
  if (!n || !n.text) return '';
  return `<div class="msg warn robotnote"><p><b>Claude's note (advice only):</b> ${esc(n.text)}</p><p class="muted">${esc(VERDICT[n.verdict] || VERDICT.unsure)}. You decide.</p></div>`;
}

/** What rejecting the waiting payment p does, for the question before it is rejected. */
export const rejectText = (p, other) => `Only if it is the same money as ${other.no}. ${p.no} is then not counted, and ${p.bp} sees it as not accepted. ${other.no} stays ${other.status === 'confirmed' ? 'confirmed' : 'waiting for a check'}.`;
