// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The card for a pair of possible doubles (To do > Possible doubles > Money recorded twice): the two payments side by side,
// with what an admin can do on each. Nothing here talks to the server or the page, so the unit tests can check it.
// 2.22.3 (after an admin undid three real confirmed payments while trying to remove the waiting copies): the waiting side has its
// own Reject button, and while the other side is still waiting the confirmed side's Undo is plain, with a warning above it.
// 2.58.0: when each payment has its own bank line (twoLines, from the server), they are two real payments: no Undo as a copy, the
// reason in plain words instead, and "Both are real" is the main button. The server refuses that undo too (admindoubles.js).
import { esc, fmtDate, fmtWhen, R, itemText, sc, slipInDrive } from './format.js';
import { VERDICT } from './robotread.js';

/** What the admin is told on the list: reject the waiting one; undo a confirmed one only when both are confirmed. */
export const DBL_INTRO = 'The same member and amount within 2 days, the same proof on two payments, or money paid ahead within 3 days of about the same amount. Open both proofs and compare. The later payment cannot be confirmed until you decide here. If it is the same money and one is still waiting, reject the waiting one. Undo a confirmed one only when both are confirmed: its credit comes off, and anything it paid is owed again.';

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
export function dblSide(p, i, side, other, two = '') {
  const when = p.at ? fmtWhen(new Date(p.at)) : '';
  const warn = undoWarnFor(p, other);
  let act;
  if (p.status === 'confirmed' && two) {
    act = '<p class="muted">Has its own bank line: not undone as a copy.</p>';
  } else if (p.status === 'confirmed') {
    act = `${warn ? `<p class="msg warn dwarn">${esc(warn)}</p>` : ''}<button class="btn ${warn ? 'alt' : 'bad'}" type="button" data-dundo="${i}:${side}">Undo ${esc(p.no)}</button>`;
  } else {
    act = `<p class="muted">Waiting for a check.${other ? ` If it is the same money as ${esc(other.no)}, reject it.` : ''}</p><button class="btn bad" type="button" data-dreject="${i}:${side}">Reject ${esc(p.no)}</button>`;
  }
  return `<div class="dside"><p><b>${esc(p.no)}</b> <span class="chip ${p.status === 'confirmed' ? 'ok' : 'warn'}">${esc(sc(p.status))}</span></p>
    <p class="muted">${p.by === 'the member' ? 'From the member' : 'Recorded by ' + esc(p.by)}${when ? ' · ' + esc(when) : ''}<br>Paid ${esc(fmtDate(p.paidOn))} · ${esc((p.items || []).map(itemText).join(', '))}</p>
    ${p.file ? `<button class="btn alt" type="button" data-file="${esc(p.file)}">Open proof</button>` : slipInDrive(p) ? `<p class="muted">Slip in Google Drive</p><a class="btn alt" href="${esc(p.driveUrl)}" target="_blank" rel="noopener noreferrer">View (Google Drive)</a>` : '<p class="muted">No proof (from the bank statement)</p>'}
    ${act}</div>`;
}

/** Why the pair is on the list (rules.doubleStops kinds), in plain words. */
const KIND = { double: 'same amount within 2 days', file: 'the same proof file', slip: 'the same slip', second: 'paid ahead within 3 days of about the same amount' };

/** One pair (adminDoubles open[i]). */
export function dblCard(x, i) {
  const two = x.a.bp && x.b.bp && x.a.bp !== x.b.bp;
  const why = (x.kinds || []).filter((k) => k !== 'file' || !x.sameFile).map((k) => KIND[k] || k);
  return `<div class="card dbl"><h3>${two ? `Same proof on ${esc(x.a.bp)} and ${esc(x.b.bp)}` : `${esc(x.member || x.bp)} · ${R(x.a.amount)}${x.a.amount === x.b.amount ? ' twice' : ` and ${R(x.b.amount)}`}`}</h3>
    <p class="muted">${esc(two ? `${R(x.a.amount)} and ${R(x.b.amount)}` : x.bp)}${x.sameFile ? ' · <b class="bad-t">exactly the same proof file</b>' : ''}${why.length ? ' · ' + esc(why.join(', ')) : ''}</p>
    ${(x.stops || []).length ? `<p class="msg warn stop">${esc(x.stops.join(' and '))} cannot be confirmed until this is decided.${x.line ? ' "Both are real" needs why and the bank line.' : ''}</p>` : ''}
    ${x.twoLines ? `<p class="msg warn">${esc(x.twoLines)}</p>` : ''}
    <div class="dpair">${dblSide(x.a, i, 'a', x.b, x.twoLines || '')}${dblSide(x.b, i, 'b', x.a, x.twoLines || '')}</div>
    ${robotNoteHtml(x.robotNote)}
    <button class="btn${x.twoLines ? '' : ' alt'}" type="button" data-dkeep="${i}">Both are real</button></div>`;
}

/** Claude's note on a pair (adminRobotDoubleNote): advice only, the admin still opens both proofs and decides. */
function robotNoteHtml(n) {
  if (!n || !n.text) return '';
  return `<div class="msg warn robotnote"><p><b>Claude's note (advice only):</b> ${esc(n.text)}</p><p class="muted">${esc(VERDICT[n.verdict] || VERDICT.unsure)}. You decide.</p></div>`;
}

/** What rejecting the waiting payment p does, for the question before it is rejected. */
export const rejectText = (p, other) => `Only if it is the same money as ${other.no}. ${p.no} is then not counted, and ${p.bp} sees it as not accepted. ${other.no} stays ${other.status === 'confirmed' ? 'confirmed' : 'waiting for a check'}.`;
