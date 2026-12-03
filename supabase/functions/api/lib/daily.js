// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// A once-a-night check (run by the database at midnight, South African time). Being paused is worked out from
// the pay-by date each time a page opens, so this changes nobody's record. It writes one line in the activity log
// so there is a record of who was paused and when, and it is safe to run again: it does nothing twice in a day.
import { env } from './core.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';

const dayKey = (now) => new Date(now + 2 * 3600e3).toISOString().slice(0, 10); // South African date

export async function dailyCheck(now = Date.now()) {
  const done = [];
  const socs = await env.db.collection('societies').get();
  for (const s of socs.docs) {
    const sid = s.id, society = s.data();
    if (!rules.feeInUse(society)) continue;
    const ref = env.db.doc(`societies/${sid}/stats/daily`);
    const last = (await ref.get()).data() || {};
    if (last.day === dayKey(now)) continue;
    const snap = await env.db.collection(`societies/${sid}/members`).where('status', '==', 'active').limit(ledger.LEDGER_MAX).get();
    const paused = snap.docs.map((d) => d.data()).filter((m) => rules.isPaused(society, m, now));
    const since = Number(last.at || 0);
    const fresh = paused.filter((m) => rules.toMs((m.regFee || {}).due) > since);
    await ref.set({ day: dayKey(now), at: now, paused: paused.length });
    if (paused.length) {
      await env.db.collection(`societies/${sid}/log`).add({
        at: new Date(now), admin: 'System', email: '', action: 'Registration fee deadline',
        details: `${paused.length} members are paused (fee unpaid after the pay-by date)${since ? `, ${fresh.length} new since the last check` : ''}`,
      });
    }
    done.push({ sid, paused: paused.length });
  }
  return done;
}
