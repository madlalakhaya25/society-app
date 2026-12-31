// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, fewer money tools (the owner, 26 Dec 2026: "tools that do the same job? ... use one"): one "Bring it back" button on an undone
// payment, on the member's page, in the Super admin fold and in Bank and fixes (undone, but its money is in the bank). The app picks:
//   Restore   undone as the same money as another payment (undonePair), not restored yet: a super admin asks, a different full admin
//             approves (adminRestorePayment, unchanged: the bank line or the slip must show both amounts, or the slip is ticked).
//   Re-open   undone for any other reason, or rejected: back to Payments to check, and a different admin confirms it (adminReopenPayment,
//             unchanged). Its money counts again only then.
// The rules of both stay on the server; this only chooses which one to ask.
import { esc } from './format.js';
import { run, toast, sentToSecond } from './shell.js';
import { askText, askSure } from './todoitems.js';
import { askRestore, askNoLine } from './super.js';
import { superAdmin } from './state.js';

export const LABEL = 'Bring it back';

/** Which way (pure): 'restore', 'reopen', or '' (nothing to bring back). p: the payment ({ status, undonePair, restored }). */
export function backWay(p) {
  const x = p || {};
  if (x.status === 'undone' && x.undonePair && !x.restored) return 'restore';
  if (x.status === 'undone' && x.undonePair) return '';
  return ['undone', 'rejected'].includes(x.status) ? 'reopen' : '';
}
/** Why there is no button (pure), or '': restored already, a copy a super admin restores, or not undone or rejected. */
export function backOff(p, { isSuper = false } = {}) {
  const x = p || {}, way = backWay(x);
  if (way === 'restore') return isSuper ? '' : `Undone as the same money as ${x.undonePair}. A super admin can bring it back.`;
  if (way === 'reopen') return '';
  if (x.status === 'undone' && x.restored) return 'Restored already: a payment is restored only once.';
  return 'Only for a payment that was undone or rejected.';
}
/** The button (or the line that says why not) under an undone payment on the member's page. */
export function backHtml(p) {
  const off = backOff(p, { isSuper: superAdmin() });
  return off ? `<br><span class="muted">${esc(off)}</span>` : `<br><button class="btn alt" type="button" data-back="${esc(p.no)}">Bring It Back</button>`;
}
/** The server says it was not undone as a copy (restore.js restoreBlock): it is re-opened instead. */
export const notACopy = (msg) => /Only a payment undone as a copy can be restored/.test(String(msg || ''));

const reopenText = (no) => `${no} goes back to Payments to check. Its money counts again only when a different admin confirms it, not you.`;

/** Re-open, with why (reasons 'reopen'), or with the reason already given. */
async function reopen(no, again, given = '') {
  const why = given || await askText(`${LABEL}: ${no}?`, { label: `Why? ${reopenText(no)}`, reasons: 'reopen', ok: 'Re-open: back to To do' });
  if (!why) return;
  run('adminReopenPayment', { no, reason: why }, 'Saving…').then((r) => { if (!sentToSecond(r)) toast(`${no} is back in Payments to check. A different admin confirms it.`, 'done'); if (again) again(); }, (e) => toast(e));
}

/** Restore (super admins), checked first (a dry run). slipShowsAll: the tick; asked when the app cannot see both amounts itself. */
async function restore(no, again, why, slipShowsAll = false) {
  const args = { no, reason: why, slipShowsAll };
  let r; try { r = await run('adminRestorePayment', { ...args, dryRun: true }, 'Checking…'); } catch (e) {
    if (notACopy(e.message) && await askSure(`${no} was not undone as a copy of another payment. ${reopenText(no)}`, 'Re-open: back to To do')) return reopen(no, again, why);
    return toast(e);
  }
  if (r.dry.proof.error) {
    if (r.dry.proof.needsTick && !slipShowsAll && await askSure(`${r.dry.proof.error} Does the slip show the full amount? Write the slip's amount in the reason too.`, 'The slip shows the full amount')) return restore(no, again, why, true);
    return toast(r.dry.proof.error, 'problem');
  }
  if (!(await askRestore(r.dry))) return;
  if (r.dry.noLine) { const w = await askNoLine(r.dry); if (w == null) return; args.noLineWhy = w; } // 2.104.0
  run('adminRestorePayment', args, 'Sending…').then((res) => { if (!sentToSecond(res)) toast(`${no} restored`, 'done'); if (again) again(); }, (e) => toast(e));
}

/**
 * The button. p: the payment ({ no, status, undonePair }), from the member's page or the bank row (2.93.0, the review of #366: the row
 * says whether it was undone as a copy, so a full admin re-opens from there too). With only { no }, a super admin's Restore is checked
 * first, and a payment that was not undone as a copy is re-opened instead, after a question. given: a reason already typed.
 */
export async function bringBack(p, again, given = '') {
  const no = p && p.no; if (!no) return;
  const way = p.status ? backWay(p) : 'restore';
  if (!way) return toast(backOff(p, { isSuper: superAdmin() }), 'hint');
  if (way === 'reopen') return reopen(no, again, given);
  if (!superAdmin()) return toast(backOff(p, { isSuper: false }) || 'A super admin brings it back.', 'hint');
  const why = given || await askText(`${LABEL}: ${no}?`, { label: 'Why was the undo a mistake? (kept in the log) A different full admin approves it.', reasons: 'superFix', value: 'Undone or rejected by mistake', ok: 'Check it' });
  if (!why) return;
  return restore(no, again, why);
}
