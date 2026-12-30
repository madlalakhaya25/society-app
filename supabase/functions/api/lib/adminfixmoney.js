// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.41.0, Fix the money (More > Fix the money; the rules are in fixmoney.js). adminFixMoney: full admins. For a super admin it runs
// every repair's own check (a dry run, nothing saved) and says in a line what each found; for every full admin it lists the fixes
// waiting for a second admin and the failed nightly money checks, grouped by what an admin sees. It only reads. Each repair keeps its
// own server call for Check and Send for approval (adminBankRepair, adminBookOut, adminUsedLineRepair, adminHoldChainRepair), with
// its own rules; approving is adminFixDecide (fixes.js), in To do > Needs your approval. Claude (the robot) cannot use it.
import { onCall, db } from './core.js';
import { asAdmin } from './adminauth.js';
import { bankRepairDry } from './adminbankrepair.js';
import { bookOutDry } from './adminmoneyout.js';
import { usedLineDry } from './adminusedline.js';
import { holdChainDry } from './adminholdchain.js';
import { overview } from './fixmoney.js';
import { wholeKept } from './ledger.js';

/**
 * Each repair's dry run, by tool id (fixmoney.js TOOLS). One that fails says so; the others still run. 2.122.1: the four share one read of each
 * collection, kept while nothing in it changes (ledger.wholeKept): before, they read the payments, the members, the credit lines and the
 * contributions two or three times at the same moment. Only here: Send for approval and approving read everything themselves.
 */
const READ = wholeKept;
const DRIES = {
  bankLines: (sid, admin, society) => bankRepairDry(sid, admin, society, READ).then((x) => x.dry),
  moneyOut: (sid, admin) => bookOutDry(sid, admin, READ).then((x) => x.dry),
  usedLine: (sid, admin, society) => usedLineDry(sid, admin, society, READ).then((x) => x.dry),
  holdChain: (sid, admin, society) => holdChainDry(sid, admin, society, READ).then((x) => x.dry),
};

export const adminFixMoney = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const S = `societies/${sid}`;
  const dries = {};
  if (admin.super) {
    await Promise.all(Object.entries(DRIES).map(async ([id, f]) => {
      try { dries[id] = await f(sid, admin, society); } catch (e) { dries[id] = { error: `Could not check: ${String((e && e.message) || e).slice(0, 160)}` }; }
    }));
  }
  const [check, fixes] = await Promise.all([
    db().doc(`${S}/stats/moneyCheck`).get().then((d) => d.data() || null),
    db().collection(`${S}/fixes`).where('status', 'in', ['to-check', 'running']).limit(500).get().then((s) => s.docs.map((d) => d.data())),
  ]);
  return { ok: true, super: !!admin.super, ...overview({ dries, check, fixes, me: admin.email }) };
});
