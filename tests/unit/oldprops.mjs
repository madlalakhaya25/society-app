// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.91.7 (the owner, 26 Dec 2026, "tools that do the same job? ... use one"): Claude no longer proposes declinePending or bookBankLine
// (proposals.js stopNew), but one made before still waits for its two admins and can be put back until proposals.js STOP_NEW_UNTIL.
// The tests make one as adminProposalAdd made it before 2.91.7: the kind's own checks (clean, facts, build, plan), the same record, the
// waiting list (private/proposalsOpen) and today's count, so accepting, confirming and putting it back are tested as they run today.
// Not used by the app; goes with the two kinds after 24 Jan 2027. Made-up data only.
import { db } from '../../supabase/functions/api/lib/core.js';
import { nextNo } from '../../supabase/functions/api/lib/adminauth.js';
import { robotFor, robotName } from '../../supabase/functions/api/lib/robot.js';
import * as P from '../../supabase/functions/api/lib/proposals.js';
import { saDay } from '../../supabase/functions/api/lib/rules.js';
import '../../supabase/functions/api/lib/adminproposals.js'; // registers every kind

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const bare = (x) => String(x || '').replace(/\.+$/, '');

/** One proposal of a kind that stops new ones, as Claude made it before 2.91.7: { kind, ...what Claude sent } -> { no, words }. */
export async function madeBefore(sid, data) {
  const kind = String((data && data.kind) || ''), def = P.kindOf(kind);
  if (!def || !def.stopNew) throw new Error(`${kind} is not a kind that stopped new ones.`);
  const x = def.clean(data);
  if (x.error) throw new Error(x.error);
  const draft = { kind, ...def.draft(x) };
  const S = `societies/${sid}`;
  const society = (await db().doc(S).get()).data() || {};
  const facts = await def.facts(sid, society, draft);
  const b = def.build(draft, facts);
  if (b.error) throw new Error(`Not proposed: ${bare(b.error)}.`);
  const prop = { ...draft, ...b };
  const boss = await robotFor(sid), bp = String(prop.target.bp || '');
  if (facts.boss && bp.toUpperCase() === String(facts.boss).toUpperCase()) throw new Error('The membership of the admin Claude works for.');
  const plan = def.plan(prop, facts);
  if (plan.state !== 'ok') throw new Error(`Not proposed: ${bare(plan.why)}.`);
  const slots = def.slots(prop);
  const open = (await db().doc(`${S}/private/proposalsOpen`).get()).data() || {};
  const same = Object.entries(open.open || {}).find(([, v]) => (v.slots || [v.payNo]).some((s) => slots.includes(s)));
  if (same) throw new Error(`already has a proposal waiting (${same[0]})`);
  const no = await nextNo(sid, 'nextProposal', 'Q-');
  const now = Date.now(), at = new Date(now);
  const doc = { no, kind, label: def.label, approvers: def.approvers, ...(prop.target.payNo ? { payNo: prop.target.payNo } : {}), target: prop.target, before: prop.before ?? null,
    change: { ...prop.change, diff: c2(def.delta(plan)) }, evidence: def.evidence(facts, x), reason: x.reason, ...((plan.unpay || []).length ? { owes: plan.unpay } : {}),
    recorders: def.recorders(facts), recorderNames: def.recorderNames(facts), needSlip: !!def.needSlip(facts), slots, needLine: !!def.needLine(prop),
    ...(def.needStatement ? { needStatement: !!def.needStatement(prop) } : {}),
    status: 'proposed', createdAt: at, expiresAt: P.expiresAt(now), by: robotName(boss && boss.name), forEmail: String((boss && boss.email) || '').toLowerCase() };
  await db().doc(`${S}/proposals/${no}`).set(doc);
  const c0 = (await db().doc(`${S}/private/proposalDays`).get()).data(), day = saDay(now);
  await db().doc(`${S}/private/proposalDays`).set(P.countMade(kind, c0 && c0.day === day ? c0 : { day, made: 0, confirmed: 0 }));
  await db().doc(`${S}/private/proposalsOpen`).set({ open: { ...(open.open || {}), [no]: { ...(prop.target.payNo ? { payNo: prop.target.payNo } : {}), kind, slots } } });
  return { ok: true, no, words: P.propWords(doc) };
}
