// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.1, "Undo M-…" on a confirmed other money row in the Money ledger (full admins). It opens a reason box; the server keeps the ask
// (adminOtherUndo) and a different full admin approves it in Approvals (a super admin alone while "Super admin confirms
// alone" is on). Nothing changes before that. The server says which rows can be undone (adminLedger canUndo, otherundo.js) and checks
// everything again; the reason rule here is the server's own (otherundo.js undoWhyOf), so the box says what is wrong before sending.
// The box first asks the server (dry) which saved bank lines the money explains, and says so.
import { esc } from './format.js';
import { full, aloneNow, superAdmin } from './state.js';
import { run, toast } from './shell.js';
import { askText } from './todoitems.js';
import { undoWhyError } from './otherwhy.js';

/** The button on a ledger row the server marked canUndo (full admins only). */
export const undoBtn = (e) => (e && e.canUndo && full() ? `<button class="mini alt" type="button" data-ou="${esc(e.ref)}">Undo ${esc(e.ref)}</button>` : '');

/** 2.117.0: other money in matched to its bank line ("Match it to its bank line"): the match is taken off first, by two admins. */
async function unmatch(no, key, again) {
  if (!superAdmin()) return toast(`${no} is matched to its bank line\nA super admin takes the match off first.`, 'hint');
  const reason = await askText(`Take ${no} off its bank line?`, { label: `It is matched to its bank line, so it is not undone yet. The line is free again and ${no} stays. No money moves. A different full admin approves it. Why? (kept in the log)`, reasons: 'superFix', ok: 'Send for approval' });
  if (reason) run('adminUntieHand', { key, reason }, 'Sending…').then((r) => { toast(r.note || 'Sent.', 'sent'); again(); }, (e) => toast(e));
}

/** Wires every Undo M-… button in root; again() draws the ledger again after an ask. */
export function wireOtherUndo(root, again) {
  root.querySelectorAll('[data-ou]').forEach((b) => { b.onclick = async () => {
    const no = b.dataset.ou;
    // 2.91.1, the review of #356: checked first, so the box says which bank lines it explains (or why it cannot be undone).
    let bank = '', matched = '';
    try { ({ bank = '', matched = '' } = await run('adminOtherUndo', { no, dry: true }, 'Checking…')); } catch (e) { return toast(e); }
    if (matched) return unmatch(no, matched, again);
    const why = await askText(`Undo ${no}? A new entry takes its money back out of the ledger; ${no} stays in the history as undone. ${bank ? `${bank} ` : ''}${aloneNow() ? 'You approve it next in Approvals.' : 'A different full admin approves it in Approvals. Nothing changes before that.'}`,
      { label: 'Why? (kept in the log; no phone, ID or account numbers)', reasons: 'undoOther', ok: `Ask to undo ${no}`, danger: true });
    if (why == null) return;
    const bad = undoWhyError(why);
    if (bad) return toast(bad, 'hint');
    run('adminOtherUndo', { no, reason: why }, 'Sending…').then((r) => { toast(r.note || `Asked (${r.no}).`, 'sent'); again(); }, (e) => toast(e));
  }; });
}
