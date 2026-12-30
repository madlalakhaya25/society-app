// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.38.0, a one-time repair in More > Repair tools (the owner, 20 December 2026): "Credit used for a contribution, missing from the
// history" (the rules are in usedline.js). A super admin checks first (a dry run: who would be fixed, the contribution and the
// amount, and who is not fixed and why), then asks for it with a reason; a different full admin approves it in To do >
// Needs your approval (fixes.js kind usedLine, the same steps as restoring a payment). Only then is one "Used for L-…" line added to
// each member's credit history, in that member's transaction, with everything checked again. member.credit, member.calls, payments
// and the money ledger are never changed. One log line per member and one summary line. Run again, it finds nothing to fix.
// Claude (the robot) can do none of it.
import { ownBps } from './alone.js'; // 2.89.1: also a BP number they took off themselves
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { log, withMember, notOwnBp } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, registerFix, waitingFix } from './fixes.js';
import * as credits from './credits.js';
import * as used from './usedline.js';

import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
/** The most members one approval fixes (fixes.js keeps at most 100 BP numbers on a fix); run it again for the rest. */
export const MAX_FIX = 100;
const KEY = 'all';
const S = (sid) => `societies/${sid}`;
const R = (n) => rand(ledger.cents(n)); // 2.58.0: as on every page

/** Every member with its whole credit history, every contribution, and the plan (pure, usedline.js). Reads every row or fails. read (2.122.1): ledger.wholeKept for Fix the money's lines only. */
async function readPlan(sid, society, own, read = ledger.wholeNow) {
  const [members, docs, calls] = await Promise.all([
    ledger.rowsOf(read(sid, 'members', 'bp')),
    ledger.rowsOf(read(sid, 'credits', 'id', 'credit lines')),
    read(sid, 'calls', 'id', 'contributions').then((ds) => ds.map((d) => ({ ...d.data(), id: d.id }))),
  ]);
  return { plan: used.usedLinePlan(credits.withFullCredit(members, docs), calls, Number(society.levy || 0), { own }), calls };
}
/** What the admin sees: each fix with its time as a date. */
const shown = (f) => ({ bp: f.bp, id: f.id, amount: f.amount, at: new Date(f.at), dated: f.dated, ...(f.putBack ? { putBack: true } : {}) });
/** How the line's date was found, in the log (2.41.0: also for a contribution put back to unpaid by a correction). */
const DATED = { credit: 'when the credit ended the hold for it', source: 'just after the credit it came from; the real time was not kept', opened: 'when the contribution opened; the real time was not kept',
  before: 'a minute before the correction that gave it back; the real time was not kept' };

/** The check (a dry run): for adminUsedLineRepair and Fix the money's overview (2.41.0). Nothing is saved. */
export async function usedLineDry(sid, admin, society, read) {
  const { plan } = await readPlan(sid, society, ownBps(admin), read);
  const fix = plan.fix.slice(0, MAX_FIX);
  const later = plan.fix.length - fix.length;
  const asked = { fix, refuse: plan.refuse };
  return { fix, dry: { fix: fix.map(shown), refuse: plan.refuse, later, summary: used.summaryOf(asked), waiting: await waitingFix(sid, used.KIND, KEY) } };
}

/**
 * Super admins: check (dryRun: true) or ask for the repair. The check saves nothing and returns { fix: [{ bp, id, amount, at, dated }],
 * refuse: [{ bp, id, why }], summary, waiting } (waiting: the number of a fix already waiting for a second admin, or ''). Asking needs
 * a reason (at least 3 letters) and at least one member to fix; nothing changes until a different full admin approves it.
 * The super admin's own membership is never in what they ask (it is listed as not fixed).
 */
export const adminUsedLineRepair = onCall(async (req) => {
  const { sid, reason, dryRun } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const { fix, dry } = await usedLineDry(sid, admin, society);
  if (dryRun) return { ok: true, dryRun: true, ...dry };
  const why = reasonOf(reason);
  if (!fix.length) fail('Nothing to fix: no member meets every rule. Any member listed as not fixed needs a check by hand.');
  const r = await askFix(sid, admin, { kind: used.KIND, data: { items: fix.map((f) => ({ bp: f.bp, id: f.id, amount: f.amount })) }, key: KEY,
    bps: fix.map((f) => f.bp), reason: why, summary: dry.summary });
  return { ...dry, ...r };
});

/**
 * The repair itself, once a different full admin approved it (admin: the asker, "approved by" the approver, fixes.js). items: what
 * was asked ({ bp, id, amount }). The plan is worked out again from the records as they are now: when any asked member no longer
 * meets every rule (or was fixed meanwhile), nothing is changed and approving fails with who, so the approver turns it down and
 * it is asked again. Then each member is checked once more in their own transaction before the line is added.
 * Returns { ok, added: [{ bp, id, amount, dated }], skipped: [{ bp, id, why }], notFixed: n }.
 */
export async function addUsedLines(sid, admin, society, { items } = {}) {
  const asked = (Array.isArray(items) ? items : []).filter((f) => f && /^BP-\d{3,6}$/.test(String(f.bp || '')) && /^L-\d+$/.test(String(f.id || '')) && Number(f.amount) > 0);
  if (!asked.length) fail('Nothing was asked. Ask again from Repair tools.');
  const { plan, calls } = await readPlan(sid, society, ownBps(admin));
  const now = new Map(plan.fix.map((f) => [used.fixKey(f), f]));
  const gone = asked.filter((f) => !now.has(used.fixKey(f)));
  if (gone.length) {
    fail(`The records changed since this was asked: ${gone.slice(0, 10).map((f) => `${f.bp} ${f.id}`).join(', ')}${gone.length > 10 ? ` and ${gone.length - 10} more` : ''} no longer meet${gone.length === 1 ? 's' : ''} every rule (or ${gone.length === 1 ? 'was' : 'were'} fixed already). Nothing was changed. Choose Not accepted, then check again in Repair tools.`);
  }
  for (const f of asked) notOwnBp(admin, f.bp, 'this repair');
  const byId = Object.fromEntries(calls.map((c) => [c.id, c]));
  const levy = Number(society.levy || 0), at = new Date();
  const added = [], skipped = [];
  for (const a of asked) {
    // This member's credit lines as documents, read now; the member is read again in the transaction (lines from before 2.30.0 are
    // still on it), so the sum is checked on the history as it is when the line is added.
    const docs = await ledger.allData(credits.creditsCol(sid).where('bp', '==', a.bp), 'id', 'credit lines');
    const one = await withMember(sid, a.bp, async (m, tx) => {
      const p = used.memberPlan({ ...m, creditLog: credits.mergeHistory(m.creditLog, docs) }, byId, levy);
      const f = p.fix.find((x) => used.fixKey(x) === used.fixKey(a));
      if (!f) return { skip: { bp: a.bp, id: a.id, why: (p.refuse[0] && p.refuse[0].why) || 'already has its "Used for" line' } };
      addLine(m, used.repairLine(f, { by: admin.askedBy || admin.name, approvedBy: admin.approvedBy || '', at }));
      log(sid, admin, 'Credit history line added', `${f.bp}: "Used for ${f.id}" ${R(-f.amount)} added to the credit history (repair ${used.REPAIR}), dated ${rules.saShort(f.at, true, at.getUTCFullYear())}`
        + ` (${DATED[f.dated] || DATED.opened})${f.putBack ? '; it had been put back to unpaid by a correction' : ''}. Credit stays ${R(m.credit)}; contributions, payments and the ledger are not changed.`, tx);
      return { add: { bp: f.bp, id: f.id, amount: f.amount, dated: f.dated } };
    });
    if (one.add) added.push(one.add); else skipped.push(one.skip);
  }
  const left = [...new Set(plan.refuse.map((x) => x.bp))];
  await log(sid, admin, 'Repair: credit used for a contribution, missing from the history', `${added.length} "Used for" ${added.length === 1 ? 'line' : 'lines'} added (${added.map((x) => `${x.bp} ${x.id}`).join(', ') || 'none'})`
    + `${skipped.length ? `; ${skipped.length} skipped (${skipped.map((x) => `${x.bp} ${x.id}`).join(', ')})` : ''}${left.length ? `; not fixed, check by hand: ${left.join(', ')}` : ''}. Nobody's credit changed. Run the money check to see it.`);
  return { ok: true, added, skipped, notFixed: left.length };
}
registerFix(used.KIND, { label: used.LABEL, run: (sid, admin, society, d) => addUsedLines(sid, admin, society, d) });

/**
 * Add the line as every credit change does (rules.creditNote: in the member's last 20 lines and, in the same transaction, as its
 * own document, credits.saveCreditMoves), but the credit does not move: the money was taken off when the contribution was paid.
 * The line is dated in the past, so it goes in its place by time among the 20 (the pages list them in order), and its document
 * keeps no balance (the credit it left then is not known). Changes member.creditLog only (and creditKept, as any credit line does).
 */
function addLine(m, line) {
  const before = m.credit;
  rules.creditNote(m, line);
  if (m.credit !== before) fail('The credit must not change.'); // creditNote never changes it; kept here as a guard
  const moves = rules.creditMoves(m);
  delete moves[moves.length - 1].balance;
  const list = m.creditLog, e = list.pop(), t = rules.whenMs(e.at) || 0;
  let i = list.length;
  while (i > 0 && (rules.whenMs(list[i - 1] && list[i - 1].at) || 0) > t) i -= 1;
  list.splice(i, 0, e);
}
