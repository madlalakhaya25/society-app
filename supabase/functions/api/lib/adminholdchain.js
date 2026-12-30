// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.1, a one-time repair in More > Repair tools > Advanced (the owner, 20 December 2026): "Support holds after a restore, checked
// again". Members whose payment was restored with 2.37.0 (restore.js) before the restore followed the chain through their later
// payments (holdchain.js) may have a later hold that should be void, or a hold the restore voided although they were still a
// contribution short. A super admin checks first (a dry run: each hold it would change and why, and the later holds it leaves and
// why), then asks for it with a reason; a different full admin approves it in To do > Needs your approval (fixes.js
// kind holdChain, the same steps as the 2.38.0 "Used for" repair). Only then are the hold records changed, in each member's
// transaction, with everything checked again. Money, credit, contributions and payments never change; the current hold
// (onHold) is never changed (the rule only looks at past holds). Open support requests are checked against the holds again.
// One log line per hold and one summary line. Run again, it finds nothing to change. Claude (the robot) can do none of it.
import { ownBps } from './alone.js'; // 2.89.1: also a BP number they took off themselves
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { log, withMember, notOwnBp } from './adminauth.js';
import { asSuper, reasonOf } from './adminsuper.js';
import { askFix, registerFix, waitingFix } from './fixes.js';
import * as credits from './credits.js';
import * as chain from './holdchain.js';
import { recheckRequests } from './holdrecheck.js';

/** The most members one approval changes (fixes.js keeps at most 100 BP numbers on a fix); run it again for the rest. */
export const MAX_FIX = 100;
const KEY = 'all';
const S = (sid) => `societies/${sid}`;

/**
 * Which members to look at: each member with a confirmed payment that was restored (payments.restored), and the earliest time a
 * restored payment of theirs reached the app (only holds that began after it are looked at). [{ bp, after, from }], in BP order.
 */
export function restoredMembers(payments = []) {
  const by = new Map();
  for (const p of payments || []) {
    if (!p || !p.restored || p.status !== 'confirmed' || !rules.whenMs(p.receivedAt)) continue;
    const t = rules.whenMs(p.receivedAt), x = by.get(p.bp);
    if (!x || t < x.after) by.set(p.bp, { bp: p.bp, after: t, from: p.no });
  }
  return [...by.values()].sort((a, b) => (a.bp < b.bp ? -1 : 1));
}

/**
 * The repair for the whole society (pure). members: with creditLog as the whole history. own: the asking admin's own BP, or a list (never in
 * what they ask). Returns { fix: [{ bp, from, changes }], keep: [{ bp, callId, since, why }], refuse: [{ bp, why }] }.
 */
export function holdChainPlan(members, payments, calls, society, { own = '' } = {}) {
  const byBp = new Map((members || []).map((m) => [m.bp, m]));
  const mine = [own].flat().map((b) => String(b || '').toUpperCase()).filter(Boolean);
  const fix = [], keep = [], refuse = [];
  for (const r of restoredMembers(payments)) {
    const m = byBp.get(r.bp);
    if (!m) { refuse.push({ bp: r.bp, why: 'the member was not found: check by hand' }); continue; }
    const plan = memberPlan(m, payments, calls, society, r);
    keep.push(...plan.keep.map((k) => ({ bp: r.bp, callId: k.callId, ...(k.also ? { also: k.also } : {}), since: k.since, why: k.why })));
    if (!plan.changes.length) continue;
    if (mine.includes(String(r.bp).toUpperCase())) { refuse.push({ bp: r.bp, why: 'your own membership: a different super admin must ask for it' }); continue; }
    fix.push({ bp: r.bp, from: r.from, changes: plan.changes });
  }
  return { fix, keep, refuse };
}

/** One member's plan (holdchain.chainPlan) with her own payments. */
function memberPlan(m, payments, calls, society, r) {
  return chain.chainPlan(m, { payments: (payments || []).filter((p) => p && p.bp === m.bp), calls, society, after: r.after, from: r.from });
}

/** Every member (with the whole credit history), payment and contribution. Reads every row or fails. read (2.122.1): ledger.wholeKept for Fix the money's lines only. */
async function readAll(sid, read = ledger.wholeNow) {
  const [members, docs, payments, calls] = await Promise.all([
    ledger.rowsOf(read(sid, 'members', 'bp')),
    ledger.rowsOf(read(sid, 'credits', 'id', 'credit lines')),
    ledger.rowsOf(read(sid, 'payments', 'no')),
    read(sid, 'calls', 'id', 'contributions').then((ds) => ds.map((d) => ({ ...d.data(), id: d.id }))),
  ]);
  return { members: credits.withFullCredit(members, docs), payments, calls };
}

/** What the admin sees for one change: numbers and times only. */
const shown = (c) => ({ how: c.how, callId: c.callId, ...(c.also ? { also: c.also } : {}), since: new Date(rules.whenMs(c.since)), until: new Date(rules.whenMs(c.until)),
  was: { until: c.was.until ? new Date(rules.whenMs(c.was.until)) : null, endedBy: c.was.endedBy, ref: c.was.ref, void: c.was.void }, why: c.why });

/** One line for Needs your approval and the log: BP, contribution and payment numbers only, never a name. */
export function summaryOf(plan) {
  const n = plan.fix.reduce((t, f) => t + f.changes.length, 0);
  const each = plan.fix.map((f) => `${f.bp} (restored ${f.from}): ${f.changes.map(chain.changeWords).join(', ')}`);
  const left = [...new Set(plan.refuse.map((r) => r.bp))];
  return `${n} ${n === 1 ? 'hold' : 'holds'} to change, no money or credit changes · ${each.join(' · ') || 'none'}${left.length ? ` · not changed, check by hand: ${left.join(', ')}` : ''}`;
}

/** The check (a dry run): for adminHoldChainRepair and Fix the money's overview (2.41.0). Nothing is saved. */
export async function holdChainDry(sid, admin, society, read) {
  const d = await readAll(sid, read);
  const plan = holdChainPlan(d.members, d.payments, d.calls, society, { own: ownBps(admin) });
  const fix = plan.fix.slice(0, MAX_FIX);
  const asked = { fix, keep: plan.keep, refuse: plan.refuse };
  return { fix, dry: { fix: fix.map((f) => ({ bp: f.bp, from: f.from, changes: f.changes.map(shown) })), keep: plan.keep.map((k) => ({ ...k, since: new Date(rules.whenMs(k.since)) })),
    refuse: plan.refuse, later: plan.fix.length - fix.length, summary: summaryOf(asked), waiting: await waitingFix(sid, chain.KIND, KEY) } };
}

/**
 * Super admins: check (dryRun: true) or ask for the repair. The check saves nothing and returns { fix: [{ bp, from, changes: [{ how:
 * 'void' | 'back', callId, also?, since, until, was, why }] }], keep, refuse, later, summary, waiting }. Asking needs a reason (at
 * least 3 letters) and at least one hold to change; nothing changes until a different full admin approves it.
 */
export const adminHoldChainRepair = onCall(async (req) => {
  const { sid, reason, dryRun } = req.data || {};
  const { admin, society } = await asSuper(req, sid);
  const { fix, dry } = await holdChainDry(sid, admin, society);
  if (dryRun) return { ok: true, dryRun: true, ...dry };
  const why = reasonOf(reason);
  if (!fix.length) fail('Nothing to change: every hold after a restore is already right. Any member listed as not changed needs a check by hand.');
  const items = fix.flatMap((f) => f.changes.map((c) => chain.changeKey(f.bp, c)));
  const r = await askFix(sid, admin, { kind: chain.KIND, data: { items }, key: KEY, bps: fix.map((f) => f.bp), reason: why, summary: dry.summary });
  return { ...dry, ...r };
});

/**
 * The repair itself, once a different full admin approved it (admin: the asker, "approved by" the approver, fixes.js). items: the
 * changes asked (holdchain.changeKey). The plan is worked out again from the records as they are now: when it is not exactly what
 * was asked (a hold changed meanwhile, or a new one to change), nothing is changed and approving fails, so the approver turns it
 * down and it is asked again. Then each member is checked once more in their own transaction before the holds change.
 * Returns { ok, holds: [{ bp, callId, how, since, until }], requests (open support requests whose hold stop changed) }.
 */
export async function changeHolds(sid, admin, society, { items } = {}) {
  const asked = (Array.isArray(items) ? items : []).map(String).filter((k) => /^BP-\d{3,6}\|(void|back)\|L-\d+\|\d+$/.test(k));
  if (!asked.length) fail('Nothing was asked. Ask again from Repair tools.');
  const d = await readAll(sid);
  const plan = holdChainPlan(d.members, d.payments, d.calls, society, { own: ownBps(admin) });
  const now = plan.fix.flatMap((f) => f.changes.map((c) => chain.changeKey(f.bp, c)));
  if (now.slice().sort().join(',') !== asked.slice().sort().join(',')) {
    const gone = asked.filter((k) => !now.includes(k)), extra = now.filter((k) => !asked.includes(k));
    fail(`The records changed since this was asked${gone.length ? `: ${gone.slice(0, 5).map((k) => k.split('|').slice(0, 3).join(' ')).join(', ')} no longer ${gone.length === 1 ? 'needs' : 'need'} it` : ''}${extra.length ? `${gone.length ? ';' : ':'} ${extra.length} more to change` : ''}. Nothing was changed. Choose Not accepted, then check again in Repair tools.`);
  }
  for (const f of plan.fix) notOwnBp(admin, f.bp, 'this repair');
  const at = new Date(), done = [];
  let requests = 0;
  for (const f of plan.fix) {
    const r = restoredMembers(d.payments).find((x) => x.bp === f.bp);
    const docs = await ledger.allData(credits.creditsCol(sid).where('bp', '==', f.bp), 'id', 'credit lines');
    const mine = await ledger.allData(db().collection(`${S(sid)}/payments`).where('bp', '==', f.bp), 'no', 'payments');
    const changed = await withMember(sid, f.bp, async (m, tx) => {
      const p = memberPlan({ ...m, creditLog: credits.mergeHistory(m.creditLog, docs) }, mine, d.calls, society, r);
      const keys = p.changes.map((c) => chain.changeKey(f.bp, c)).sort().join(','), want = f.changes.map((c) => chain.changeKey(f.bp, c)).sort().join(',');
      if (keys !== want) fail(`${f.bp}'s holds changed while this was being made. Nothing more was changed. Check again in Repair tools.`);
      chain.applyChain(m, p, r.from, { at, by: admin.askedBy || admin.name, approvedBy: admin.approvedBy || '', repair: chain.REPAIR });
      for (const c of p.changes) {
        log(sid, admin, 'Support hold put right after a restore', `${f.bp}: ${[c.callId, ...(c.also || [])].join(', ')}, on hold from ${rules.saShort(rules.whenMs(c.since), true)}: `
          + `${c.how === 'void' ? 'void, paid in time' : `put back, ends ${rules.saShort(rules.whenMs(c.until), true)}`} (checked again with all the member's payments after restoring ${r.from}: ${c.why})`
          + `${c.was.until ? `; it was ${c.was.void ? 'void' : `until ${rules.saShort(rules.whenMs(c.was.until), true)}`}` : ''} (repair ${chain.REPAIR}). Money, credit and contributions are not changed.`, tx);
      }
      return p.changes.map((c) => ({ bp: f.bp, callId: c.callId, how: c.how, since: c.since, until: c.until }));
    });
    done.push(...changed);
    requests += await recheckRequests(sid, admin, f.bp, 'hold repair');
  }
  const left = [...new Set(plan.refuse.map((x) => x.bp))];
  await log(sid, admin, `Repair: ${chain.LABEL.toLowerCase()}`, `${done.length} ${done.length === 1 ? 'hold' : 'holds'} changed (${done.map((x) => `${x.bp} ${x.callId} ${x.how === 'void' ? 'void' : 'put back'}`).join(', ') || 'none'})`
    + `${left.length ? `; not changed, check by hand: ${left.join(', ')}` : ''}${requests ? `; ${requests} open support ${requests === 1 ? 'request' : 'requests'} checked again` : ''}. Nobody's money or credit changed.`);
  return { ok: true, holds: done, requests };
}
registerFix(chain.KIND, { label: chain.LABEL, run: (sid, admin, society, d) => changeHolds(sid, admin, society, d) });
