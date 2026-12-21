// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.40.0: "Bank lines: move and undo (checked again)", the bulk bank-line repair (supabase/functions/api/lib/bankrepair.js and
// adminbankrepair.js). Claude suggests rows; the check looks at every open row again on the server now (nothing is saved): OK, by
// hand (with why) or gone. Then one Why and Send for approval for all OK rows: a different full admin approves it. A row can be
// dropped (with why). Only payment, BP and line numbers, dates and amounts are shown, never names or a bank line's words.
// 2.41.0: in Fix the money > Bank lines (fixmoney.js draws the check and the send step, the same for every fix); these are its
// words. Only format.js is imported, so the words can be tested.
import { R } from './format.js';

export const TITLE = 'Bank lines: move and undo (checked again)';

/** One row in a line (pure). */
export function rowLine(x) {
  const bits = [x.id, x.words + (x.bp ? ` (${x.bp})` : '')];
  if (x.kind === 'undo' && x.took != null) bits.push(`credit down ${R(x.took)}${(x.owes || []).length ? ` · owed again: ${x.owes.join(', ')}` : ''}${(x.holdsBack || []).length ? ` · on hold again: ${x.holdsBack.join(', ')}` : ''}`);
  if (x.notSeen) bits.push(`${x.fromPayNo} is then not seen in the bank`);
  if (x.why) bits.push(x.why);
  if (x.evidence) bits.push(`Evidence: ${x.evidence}`);
  return bits.join(' · ');
}

/** What the check found, in lines (pure: tested). r: adminBankRepair's answer with dryRun. */
export function bankRepairText(r) {
  const ok = r.okRows || [], hand = r.hand || [], gone = r.gone || [];
  const moves = ok.filter((x) => x.kind === 'move').length, undos = ok.length - moves;
  return {
    ok: ok.map(rowLine), hand: hand.map(rowLine), gone: gone.map(rowLine),
    head: ok.length ? `${ok.length} ${ok.length === 1 ? 'row is' : 'rows are'} OK: ${moves} bank ${moves === 1 ? 'line' : 'lines'} to move, ${undos} ${undos === 1 ? 'payment' : 'payments'} to undo.` : 'Nothing to send: no row is OK now.',
    later: r.later ? `${r.later} more OK rows after these are approved: check again then.` : '',
  };
}
