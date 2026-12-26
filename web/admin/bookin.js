// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, fewer money tools: Money out is the one path for any bank line that is no member's money, money in too (bank interest). In
// Bank and fixes, a line of money in whose payer is not known has "Money out" (no member) for a super admin: it is suggested there (a
// reason is asked), then checked and sent for approval in Checks on all records, Money out, as every money-out booking is. A different
// full admin approves; nothing changes before. No money moves here.
import { run, toast } from './shell.js';
import { askText } from './todoitems.js';

/** The suggestion for one line (pure): x is a Bank and fixes row (keys, amount in cents). null when it is not one line of money in. */
export function inRow(x, reason) {
  const key = ((x && x.keys) || [])[0], c = Math.round(Number(x && x.amount) || 0);
  if (!x || (x.keys || []).length !== 1 || !/^L[0-9a-f]{16}$/.test(String(key)) || !(c > 0)) return null;
  return { kind: 'moneyIn', lineKey: key, amount: c / 100, reason: String(reason || '').trim() };
}

/** Ask what it is, then suggest it; the page is drawn again (again) so the row shows it is suggested. */
export async function bookIn(x, again) {
  const why = await askText('Book this line in Money out, as money in with no member?', { label: 'What is it? For example: bank interest. Kept in the log.', ok: 'Suggest' });
  if (why == null) return;
  const row = inRow(x, why);
  if (!row) return toast('Only one line of money in can be booked this way.', 'hint');
  run('adminBookOutSuggest', { rows: [row] }, 'Saving…').then((r) => {
    const no = (r && r.refused) || [];
    if (no.length) return toast(no[0].why, 'problem');
    const old = ((r && r.skipped) || []).length > 0;
    toast(old ? 'Already suggested.' : 'Suggested. In Checks on all records, Money out: check it, then send it for approval.', old ? 'hint' : 'done');
    if (again) again();
  }, (e) => toast(e));
}
