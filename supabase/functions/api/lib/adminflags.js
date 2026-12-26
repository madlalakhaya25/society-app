// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Fraud flags (2.26.0; the rules are in flags.js). The robot works the flags out from the records each time they are asked for (and
// every night, daily.js), and keeps one record per flag, flags/{kind_…}, so the admins' word on it stays:
//   { key, kind, bps, why, firstSeen, status: 'kept' | 'fine', note, by, byEmail, at, whySeen, history: [{ status, note, by, at }] }
// A flag an admin said is fine shows again when it has a new reason. Full admins only; members never see flags, and the robot
// cannot look at or close them. A flag never stops, changes or decides anything.
import { onCall, db } from './core.js';
import * as ledger from './ledger.js';
import * as codes from './codes.js';
import { asAdmin } from './adminauth.js';
import { loadPayers } from './adminpayers.js';
import { allFlags, withReview } from './flags.js';

/** A flag's record id: its key with ':' made '_' (late:BP-0001 -> late_BP-0001). */
export const flagId = (key) => String(key).replace(':', '_');

/**
 * Work out every flag now, keep a record for each new one (firstSeen, so "This week" can count them), and return them with what
 * admins said: [withReview(...)]. Reads the members, the payer register, the payments and the open support requests.
 */
export async function syncFlags(sid, now = Date.now()) {
  const col = (c) => db().collection(`societies/${sid}/${c}`);
  const [members, payers, payments, requests, kept] = await Promise.all([
    col('members').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    loadPayers(sid),
    ledger.allData(col('payments').where('status', 'in', ['to-check', 'confirmed']), 'no', 'payments'), // page by page (2.30.0)
    col('requests').where('status', 'in', ['pending', 'disputed']).limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    col('flags').limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
  ]);
  const byKey = Object.fromEntries(kept.map((f) => [f.key, f]));
  const flags = allFlags({ members, payers, payments, requests, now });
  for (const f of flags) {
    if (byKey[f.key]) continue;
    const rec = { key: f.key, kind: f.kind, bps: f.bps, why: f.why, firstSeen: new Date(now) };
    // 2.27.2: in a transaction that writes only when there is no record yet, so a sync that overlaps an admin's "Looked at: fine"
    // (both started before the record existed) never overwrites what the admin said.
    const ref = col('flags').doc(flagId(f.key));
    byKey[f.key] = await db().runTransaction(async (tx) => {
      const cur = await tx.get(ref);
      if (cur.exists) return cur.data();
      tx.set(ref, rec);
      return rec;
    });
  }
  return flags.map((f) => withReview(f, byKey[f.key]));
}

/** Full admins: the flags now ({ bp } for one member's), with what admins said about each. */
export const adminFlags = onCall(async (req) => {
  const { sid, bp } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const flags = await syncFlags(sid);
  const B = bp ? codes.normBp(bp) : '';
  return { flags: B ? flags.filter((f) => f.bps.includes(B)) : flags };
});

// 2.91.4: adminFlagReview ("Looked at: fine" or keep it) is gone: flags have been read only since 2.34.0. What admins said
// before stays on each flag record and is still shown (flags.withReview).
