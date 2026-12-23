// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.58.0, Bank vs app R2: the fix buttons inside every group, so admins never leave the screen (the owner's plan, "Later: R2"). What
// each row and group shows; nothing here talks to the server or the page, so the unit tests can check it (the buttons are wired in
// bankacts.js). Amounts from the server are cents; they are shown with rand(), as everywhere else.
//   In the bank, not recorded (member known or not): tick lines, then one button: one line for one member (Record), one line for
//   several members (Split), or 2 to 4 lines for one payment (one member paid in parts). Not known yet: Park it with a note.
//   Parked: Unpark. Undone, but its money is in the bank: Restore (a super admin; a different full admin approves).
//   Money out in the app, not in the bank: Reject (recorded twice) or Correct to the bank line (a different full admin approves).
//   Paid date far from the bank date: set it to the bank date (a super admin). And, for a super admin, the bank line keys once.
import { esc, R } from './format.js';

/** Cents to the cent, as the bank statement and the rest of this page show them (bankgap.js rc): "R1,344.30", "R75.00". */
export const rr = (c) => { const n = Math.round(Number(c) || 0), r = R(Math.abs(n) / 100).replace(/^−/, ''); return (n < 0 ? '−' : '') + (/\.\d\d$/.test(r) ? r : `${r}.00`); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-01" as "1 Dec 2026" (short, for a phone; as bankgap.js). */
export const day = (d) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(d || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : String(d || ''); };

/** The groups whose rows can be ticked and recorded from (one line, split, or several lines as one payment). */
export const TICK_GROUPS = Object.freeze(['unrecorded', 'unknown']);
/** The most members one line is split across, and the most lines in one payment (as the server, lib/bankfix.js). */
export const MAX_SPLIT = 8;
export const MAX_GROUP = 4;
/** A row that is one money-in bank line, so it can be ticked. */
export const tickable = (gid, x) => TICK_GROUPS.includes(gid) && !!x && x.keys.length === 1 && !!x.line && x.line.in > 0;
/** The tick of a row (44 px to tap, the whole label). */
export const tickHtml = (gid, x, i) => (tickable(gid, x) ? `<label class="bgtick"><input type="checkbox" data-bgtick="${gid}:${i}"><span>Tick</span></label>` : '');
/** The group's one button for the ticked lines. */
export const tickButton = (gid) => (TICK_GROUPS.includes(gid) ? `<button class="btn" type="button" data-bgticked="${gid}">Record the ticked lines</button><p class="muted">Tick one line for one member or to split it across members, or 2 to ${MAX_GROUP} lines that are one payment (they can be in both "In the bank" groups).</p>` : '');

/** The other money (M-…) of a row, when it is money out the app has and the bank does not. */
const otherNo = (x) => (x.refs || []).find((r) => /^M-\d{4,6}$/.test(r)) || '';

/**
 * The fix buttons of one row (pure): an array of button HTML. gid: the group; x: the row; i: its place; me: { super } (some fixes are
 * a super admin's, as on the member page). The R1 buttons (Record for, Put back, Open BP) stay in bankgap.js.
 */
export function rowFixButtons(gid, x, i, me = {}) {
  const b = [], code = `${gid}:${i}`;
  if (gid === 'unknown' && x.keys.length === 1 && x.line) b.push(`<button class="mini alt" type="button" data-bgpark="${code}">Park it</button>`);
  if (gid === 'parked' && x.keys.length === 1) b.push(`<button class="mini alt" type="button" data-bgunpark="${esc(x.keys[0])}">Unpark</button>`);
  if (gid === 'undone' && x.undone && me.super) b.push(`<button class="mini" type="button" data-bgrestore="${esc(x.undone)}" aria-label="Restore ${esc(x.undone)}">Restore</button>`);
  if (gid === 'outApp' && otherNo(x)) {
    b.push(`<button class="mini alt bad" type="button" data-bgreject="${code}">Reject</button>`);
    b.push(`<button class="mini alt" type="button" data-bgcorrect="${code}">Correct</button>`);
  }
  const pays = (x.refs || []).filter((r) => /^P-\d{4,6}$/.test(r));
  if (gid === 'dateFar' && me.super && pays.length === 1 && x.bankDay && x.bankDay !== x.paidOn) b.push(`<button class="mini alt" type="button" data-bgdate="${code}" aria-label="Set the paid date to ${esc(day(x.bankDay))}">Use bank date</button>`);
  return b;
}
/** What a row's group says when the fix is someone else's (a full admin who is not a super admin sees why there is no button). */
export function rowNote(gid, x, me = {}) {
  if (gid === 'undone' && x.undone && !me.super) return 'A super admin restores it here.';
  if (gid === 'dateFar' && !me.super) return 'A super admin can set the paid date to the bank date here.';
  if (gid === 'parked' && x.park) return [x.park.note, x.park.who ? `Might be: ${x.park.who}` : '', x.park.asked ? `Asked: ${x.park.asked}` : '', x.park.by ? `Parked by ${x.park.by}` : ''].filter(Boolean).join(' · ');
  return '';
}
export { otherNo };

/** The ties of a split as typed (pure): { sum, left (cents), ok, error } against the line's money in (cents). */
export function splitSum(lineCents, parts) {
  // "R1,344.30", "1 344.30" and "75,50" (a comma for cents, as many phones type it) all read as rand and cents.
  const c = (v) => { let s = String(v ?? '').trim().replace(/^R/i, '').replace(/\s/g, ''); s = /^\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, ''); const n = Number(s); return s && Number.isFinite(n) ? Math.round(n * 100) : NaN; };
  const rows = (parts || []).filter((p) => String(p.bp || '').trim() || String(p.amount || '').trim());
  const amounts = rows.map((p) => c(p.amount));
  const sum = amounts.reduce((t, a) => t + (Number.isFinite(a) ? a : 0), 0), left = lineCents - sum;
  const error = rows.length < 2 ? 'Add at least 2 members.' : rows.length > MAX_SPLIT ? `At most ${MAX_SPLIT} members.` : amounts.some((a) => !(a > 0)) ? 'Type an amount for each member.'
    : rows.some((p) => !String(p.bp || '').trim()) ? 'Type a BP number for each amount.' : left !== 0 ? (left > 0 ? `${rr(left)} still to share.` : `${rr(-left)} too much.`) : '';
  return { sum, left, ok: !error, error, rows: rows.map((p, k) => ({ bp: String(p.bp || '').trim(), amount: amounts[k] / 100 })) };
}

/** One row of the split form. */
export const splitRowHtml = (k) => `<div class="bgsplit" data-bgsrow="${k}"><label for="bs-b${k}">Member ${k + 1}: BP number</label><input id="bs-b${k}" autocomplete="off" autocapitalize="characters" placeholder="e.g. BP-0042">
  <label for="bs-a${k}">Amount</label><input id="bs-a${k}" inputmode="decimal" autocomplete="off" placeholder="e.g. 75"></div>`;

/** The money-out bank lines of a statement that nothing in the ledger has yet (Correct the amount chooses one). Pure. */
export function outLines(g) {
  const grp = ((g && g.groups) || []).find((x) => x.id === 'outBank');
  return grp ? grp.rows.filter((r) => r.keys.length === 1 && !r.fee && r.amount < 0).map((r) => ({ key: r.keys[0], d: r.d, desc: r.desc || '', c: -r.amount })) : [];
}

/** The super admin's one-time fold: bank line keys on deposits recorded before 2.56.0 (a dry run first). */
export const keysHtml = () => `<details class="card fold" id="bg-keys"><summary><h2>Bank line keys on old deposits</h2></summary>
  <p class="muted">Once, for a super admin. Payments recorded from a statement before 2.56.0 get their bank line's key, so a line is never used twice. Nothing about the money changes. Check first: it only counts.</p>
  <button class="btn alt" type="button" id="bg-kdry">Check (nothing changes)</button><p id="bg-kout" class="muted" role="status"></p>
  <button class="btn hide" type="button" id="bg-krun">Add the keys</button></details>`;
/** What the dry run found, in words. */
export const keysWords = (r) => `${r.add} ${r.add === 1 ? 'deposit gets its key' : 'deposits get their key'}. ${r.have} already ${r.have === 1 ? 'has it' : 'have it'}. ${r.left} ${r.left === 1 ? 'is' : 'are'} not on a saved statement yet.`;
