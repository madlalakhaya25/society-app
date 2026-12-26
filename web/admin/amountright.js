// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, fewer money tools (the owner, 26 Dec 2026: "tools that do the same job? ... use one"): one "Put the amount right" button on a
// confirmed payment, on the member's page, in Bank and fixes (tied, but the amounts differ) and in Checks. The bank line decides:
//   less in the bank than the payment   the payment is set to the bank line's amount (lib/amountright.js, Claude's setAmount shape and
//                                       rules): a full admin asks with a reason, a different full admin opens the slip and the line and
//                                       confirms it in Approvals.
//   more in the bank, no line, a slip   a top-up, its own payment for the difference (topup.js topUpAsk, unchanged).
import { R } from './format.js';
import { run, toast } from './shell.js';
import { askText } from './todoitems.js';
import { topUpAsk } from './topup.js';

export const LABEL = 'Put the amount right';
const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/** Which way (pure): 'less' when the payment's one bank line shows less than it counts, else 'more' (a top-up decides the rest). */
export const wayOf = (f) => (f && f.line && f.pay && c2(f.line.total) > 0 && c2(f.line.total) < c2(f.pay.amount) ? 'less' : 'more');

/** The question for less (pure). */
export const lessText = (no, f) => `Put ${no} right: ${R(f.pay.amount)} to ${R(f.line.total)}, what its bank line${f.line.d ? ` (${f.line.d})` : ''} shows? `
  + `The difference comes off money paid ahead. A different full admin opens the slip and the bank line and confirms it in Approvals.`;

/** The button: reads the payment once, then asks the right way. after(r) runs once something was asked. */
export async function amountRightAsk(no, after = () => {}) {
  let f;
  try { f = await run('adminTopUps', { no }); } catch (e) { toast(e.message, 'err'); return; }
  const p = (f && f.pay) || {};
  if (p.status !== 'confirmed') { toast('Only a confirmed payment is put right.', 'err'); return; }
  if (wayOf(f) === 'more') { topUpAsk(no, after, f); return; }
  const why = await askText(lessText(no, f), { label: 'Why? (kept in the log)', value: `The bank line shows ${R(f.line.total)}`, ok: 'Ask' });
  if (why == null) return;
  try {
    const r = await run('adminAmountRight', { no, to: c2(f.line.total), why }, 'Asking…');
    toast(`${r.no}: ${no} to ${R(f.line.total)}. A different full admin confirms it in Approvals.`, 'info');
    after(r);
  } catch (e) { toast(e.message, 'err'); }
}
