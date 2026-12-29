// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.58.0, Bank vs app R2: the fix buttons inside every group, so admins never leave the screen (the owner's plan, "Later: R2"). What
// each row and group shows; nothing here talks to the server or the page, so the unit tests can check it (the buttons are wired in
// bankacts.js). Amounts from the server are cents; they are shown with rand(), as everywhere else.
//   In the bank, not recorded (member known or not): tick lines, then one button: one line for one member (Record), one line for
//   several members (Split), or 2 to 4 lines for one payment (one member paid in parts). Not known yet: Park it with a note.
//   Parked: Unpark. Undone, but its money is in the bank: Restore (a super admin; a different full admin approves). 2.99.2: never for a
//   copy whose pair counts (the server leaves x.undone out): its line is the pair's, in Match.
//   Money out in the app, not in the bank: Correct to the bank line (a different full admin approves); 2.92.6: to take it back, Undo M-…
//   on its ledger row (Reject, recorded twice, is gone).
//   Paid date far from the bank date: set it to the bank date (a super admin). And, for a super admin, the bank line keys once.
// 2.71.0: a row's fixes are quiet links; the ticked lines' buttons carry the count and appear once a line is ticked, and "Record each
// for its member" (each ticked line that shows a BP number, its own payment; wired in bankacts.js) sits beside them.
import { esc, R } from './format.js';
import { tickBarHtml } from './ticks.js';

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
/** The tick of a row (44 px to tap, the whole label; 2.71.0: the box alone, its words for screen readers). */
export const tickHtml = (gid, x, i) => (tickable(gid, x) ? `<label class="bgtick"><input type="checkbox" data-bgtick="${gid}:${i}"><span class="sr-only">Tick this line</span></label>` : '');
/**
 * The group's buttons for the ticked lines (2.71.0: under a "Tick all" bar, with the count; total: the group's lines that can be ticked).
 * Shown once a line is ticked (the rows have their own links before that). The first records the ticked lines as today (one line: for one member or split; 2 to 4: one payment). The second, shown only when
 * each ticked line has a member, records each line for its own member, each a payment a different admin confirms (as "Record all" in
 * the money check). Both groups' buttons count the ticks in both groups.
 */
export const tickButton = (gid, total = 0) => (TICK_GROUPS.includes(gid) ? `${tickBarHtml(gid, total)}<button class="btn hide" type="button" disabled data-bgticked="${gid}">Record the ticked lines</button>
  <p class="muted hide" data-bgwhy="${gid}"></p><button class="btn alt hide" type="button" data-bgeach="${gid}">Record each for its member</button>
  <details class="mhow"><summary>How ticking works</summary><p>Tick one line for one member, or to split it across members. Or tick 2 to ${MAX_GROUP} lines that are one payment (they can be in both "In the bank" groups).</p>
  <p>Ticked lines that each show a member: "Record each for its member" records every line for its own member, for what they owe (oldest first) and the rest paid ahead. A different admin confirms each one in To do. A line that looks like a payment already in the app is skipped, to record by hand.</p></details>` : '');
/** The ticked rows can each be recorded for their own member: 2 or more, every one a money-in line that shows a BP number. */
export const eachHasMember = (list) => (list || []).length > 1 && list.every((x) => x && /^BP-\d{4}$/.test(String(x.bp || '')) && x.line && x.line.in > 0 && x.keys.length === 1);
/** What "Record each for its member" sends for one line: the row's own Record, without items (the server pays what is owed first). */
export const eachSend = (x) => ({ bp: x.bp, amount: x.line.in, date: x.d, line: x.desc, amounts: [x.line.in, x.line.bal], key: x.keys[0], fee: x.line.fee });
/** What it says after (done: payment numbers; skipped: { bp, why }). */
export const eachWords = (done, skipped) => `${done.length} recorded${done.length ? ` (${done.join(', ')})` : ''}, each for a different admin to confirm.${skipped.length ? ` ${skipped.length} not recorded (${skipped.map((s) => s.bp).join(', ')}): ${skipped[0].why}` : ''}`;
/** The different members (BP numbers) the ticked rows show (pure); a row with no BP number adds none. */
export const tickedBps = (list) => [...new Set((list || []).map((x) => String((x && x.bp) || '')).filter((bp) => /^BP-\d{4}$/.test(bp)))];
/**
 * What the two buttons say for the ticked rows (pure): { main: { label, off, hide, why, alt }, each: { label, show, main } }.
 * 2.72.2 (a hands-on test): ticked lines that show different members' BP numbers are not "one member paid in parts", so "as one
 * payment" is off with the reason, and "Record each for its member" is the filled button (main). One member, or no BP: as before.
 */
export function tickedPlan(list) {
  const n = (list || []).length, many = n > 1 && tickedBps(list).length > 1;
  const main = !n ? { label: 'Record the ticked lines', off: true, hide: true } : n === 1 ? { label: 'Record 1 ticked line', off: false }
    : many ? { label: `Record ${n} ticked as one payment`, off: true, why: 'Lines for different members', alt: true }
      : n <= MAX_GROUP ? { label: `Record ${n} ticked as one payment`, off: false } : { label: `One payment: ${MAX_GROUP} lines at most`, off: true };
  const show = eachHasMember(list);
  return { main, each: { label: `Record each for its member (${n})`, show, ...(many && show ? { main: true } : {}) } };
}
/** The other money (M-…) of a row, when it is money out the app has and the bank does not. */
const otherNo = (x) => (x.refs || []).find((r) => /^M-\d{4,6}$/.test(r)) || '';

/**
 * The fix buttons of one row (pure): an array of button HTML. gid: the group; x: the row; i: its place; me: { super } (some fixes are
 * a super admin's, as on the member page). The R1 buttons (Record for, Put back, Open BP) stay in bankgap.js.
 */
export function rowFixButtons(gid, x, i, me = {}) {
  const b = [], code = `${gid}:${i}`;
  if (gid === 'unknown' && x.keys.length === 1 && x.line) b.push(`<button class="link inl" type="button" data-bgpark="${code}">Park it</button>`);
  // 2.93.0 (fewer money tools): money in that is no member's (bank interest) is booked with Money out, by a super admin (bookin.js).
  if (gid === 'unknown' && x.keys.length === 1 && x.line && me.super && Number(x.amount) > 0) b.push(`<button class="link inl" type="button" data-bgbookin="${code}" aria-label="No member: book it with Money out">Money out</button>`);
  // 2.109.0: a free line and money added by hand of the same amount, near each other: a super admin joins them (handjoin.js), two admins.
  // 2.117.0: other money in and its bank line: any full admin asks.
  if (x.handJoin && x.handJoin.other) b.push(`<button class="link inl" type="button" data-bgjoin="${esc(x.handJoin.entry)}">Match it to its bank line</button>`);
  else if (x.handJoin && me.super) b.push(x.handJoin.entry ? `<button class="link inl" type="button" data-bgjoin="${esc(x.handJoin.entry)}">Join to a bank line</button>` : `<button class="link inl" type="button" data-bgjoin="${esc(x.handJoin.key)}">Join to money added by hand</button>`);
  if (gid === 'parked' && x.keys.length === 1) b.push(`<button class="link inl" type="button" data-bgunpark="${esc(x.keys[0])}">Unpark</button>`);
  // 2.85.0 (the security review of #331): a line tied to money added by hand, untied by two admins (a super admin asks), at any time.
  if (x.how === 'hand' && x.keys.length === 1 && me.super) b.push(`<button class="link inl" type="button" data-bguntie="${esc(x.keys[0])}">Untie from money added by hand</button>`);
  // 2.93.0: Bring it back (bringback.js): Restore for an undone copy (super admins), Re-open for any other undone payment (full admins).
  // 2.105.0: never for one undone because its money is another member's (x.other).
  if (gid === 'undone' && x.undone && !x.other && (me.super || !x.undoneCopy)) b.push(`<button class="link inl" type="button" data-bgrestore="${esc(x.undone)}" data-copy="${x.undoneCopy ? '1' : ''}" aria-label="Bring ${esc(x.undone)} back">Bring it back</button>`);
  if (gid === 'outApp' && otherNo(x)) {
    // 2.92.6 (the owner, 26 Dec 2026): no "Reject (recorded twice)" here: Undo M-… on its ledger row is the one way to take it back.
    b.push(`<button class="link inl" type="button" data-bgcorrect="${code}">Correct</button>`);
    b.push(`<button class="link inl" type="button" data-go="ledger">Undo it in the ledger</button>`);
  }
  const pays = (x.refs || []).filter((r) => /^P-\d{4,6}$/.test(r));
  // 2.93.0 (fewer money tools): a line tied to one payment of another amount: one "Put the amount right" (amountright.js: less or more).
  // 2.109.0: none when the server found the difference given by hand already, or two bank lines on the payment (x.given, alreadygiven.js).
  if (gid === 'differs' && pays.length === 1 && !['given', 'ties'].includes(x.given)) b.push(`<button class="link inl" type="button" data-bgright="${esc(pays[0])}" aria-label="Put the amount of ${esc(pays[0])} right">Put the amount right</button>`);
  if (gid === 'dateFar' && me.super && pays.length === 1 && x.bankDay && x.bankDay !== x.paidOn) b.push(`<button class="link inl" type="button" data-bgdate="${code}" aria-label="Set the paid date to ${esc(day(x.bankDay))}">Use bank date</button>`);
  return b;
}
/** What a row's group says when the fix is someone else's (a full admin who is not a super admin sees why there is no button). */
export function rowNote(gid, x, me = {}) {
  if (gid === 'undone' && x.undone && x.undoneCopy && !me.super) return 'A super admin restores it here.'; // 2.93.0: any other undone payment a full admin re-opens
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


/**
 * Bank vs app with nothing apart (2.80.0): "Bank and app agree" with the bead diamond (mark) only when nothing is left to fix. Groups
 * that cancel each other out are still to fix, so then it is said plainly. money: the screen's own way of writing amounts.
 */
export function zeroApartHtml(g, toFix, money, mark) {
  const nums = `<p class="bgnums">Bank <b>${money(g.bank)}</b> · App <b>${money(g.app)}</b></p>`;
  return toFix ? `${nums}<p class="bgbig">R0.00 apart, ${toFix} to fix</p>`
    : `<div class="bgagree">${mark}<h2>Bank and app agree</h2><p class="bgbig">R0.00 apart</p>${nums}</div>`;
}

