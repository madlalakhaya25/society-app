// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.63.1: what else To do shows, in one call (adminTodoExtras) instead of three at once. On 23 Dec 2026 the first To do screen asked
// adminAlerts, adminDuplicates and adminTodoMore together with adminDoubles; the four read the whole member list four times and the
// database stopped them after 8 seconds ("statement timeout"). Here the three answers are worked out exactly as before (alertsOf,
// duplicatesOf, todoMoreOf), from one set of reads per request (todoreads.js): the member list once, the support requests once and
// the payments waiting for a check once. The three old calls stay for pages opened before 2.63.1, and read the same way.
// Nothing here changes anything.
import { onCall } from './core.js';
import { asAdmin } from './adminauth.js';
import { todoReads } from './todoreads.js';
import { alertsOf } from './alerts.js';
import { duplicatesOf } from './messages.js';
import { todoMoreOf } from './adminweek.js';
import { refundsWaiting } from './refunds.js';

/**
 * Every admin: { dups, alerts, more } as adminDuplicates, adminAlerts and adminTodoMore answer them. alerts and more are for full
 * admins only (null for a limited admin, as the page asked for them only for full admins). A part that fails is null, and the others
 * still come back, as when the page asked for them one by one; failed names those parts (the error is in the function's log).
 * 2.89.1: refunds (full admins, only when there are any): credit that waits to be paid back, { bp, amount } only, from the same member list.
 */
export const adminTodoExtras = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid);
  const reads = todoReads(sid), full = admin.role === 'full', failed = [], errors = [];
  const part = (name, f) => f().catch((e) => { failed.push(name); errors.push(e); console.error(`adminTodoExtras ${name}: ${e && e.message}`); return null; });
  const [dups, alerts, more, refunds] = await Promise.all([
    part('dups', () => duplicatesOf(sid, reads)),
    full ? part('alerts', () => alertsOf(sid, society, reads, admin)) : null,
    full ? part('more', () => todoMoreOf(sid, society, reads)) : null,
    full ? reads.members().then(refundsWaiting).catch(() => []) : [],
  ]);
  // Nothing came back at all: fail as one call, so the error is kept with the others (the Problems page).
  if (failed.length === (full ? 3 : 1)) throw errors[0];
  return { dups, alerts, more, ...(refunds.length ? { refunds } : {}), ...(failed.length ? { failed: failed.sort() } : {}) };
});
