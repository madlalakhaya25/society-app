// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A member's open support requests, checked again after their holds changed: a restore (adminrestore.js), a hold repair (adminholdchain.js), and since
// 2.117.0 a hold's start put right (adminpay.js and the hold check in adminmembers.js). In a file of its own (2.117.0, it was in adminrestore.js), so the
// hold check can use it without loading the bank tools.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { db } from './core.js';
import { log } from './adminauth.js';

/**
 * The member's open support requests (waiting for a check or disputed, never approved) are checked against her holds as they are
 * now, as the past-holds rebuild did (2.23.0): a hold stop that no longer applies is taken off the card (holdClash), one that does is put on.
 * Approving reads the member's holds again anyway (admincalls). Returns how many changed. by: 'restore', 'hold repair', or 'hold date' (2.117.0:
 * a hold's start put right once a payment undone by mistake counts again, admindoubles.putHoldRight).
 */
export async function recheckRequests(sid, admin, bp, by = 'restore') {
  const m = (await db().doc(`societies/${sid}/members/${bp}`).get()).data();
  const reqs = (await db().collection(`societies/${sid}/requests`).where('bp', '==', bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
  const after = by === 'hold date' ? 'after a hold date was put right' : 'after a restore';
  let n = 0;
  for (const r of reqs) {
    if (!r || !r.no || !['pending', 'disputed'].includes(r.status) || r.approvedAt || r.callId || !/^\d{4}-\d\d-\d\d$/.test(String(r.dateOfDeath || ''))) continue;
    const lines = rules.holdStops(m, r.dateOfDeath);
    if (!lines.length && !r.holdClash) continue;
    await db().doc(`societies/${sid}/requests/${r.no}`).update({ holdClash: lines.length ? { lines, at: new Date(), by } : null, holds: rules.holdsShown(m) });
    if (!lines.length) await log(sid, admin, `Hold clash cleared ${after}`, `${r.no} ${bp} (died ${r.dateOfDeath}): no hold stop any more`);
    else if (!r.holdClash) await log(sid, admin, `Hold clash ${after}`, `${r.no} ${bp} (died ${r.dateOfDeath}): ${by === 'hold date' ? 'a hold' : 'a hold put back'} stops it`);
    n++;
  }
  return n;
}
