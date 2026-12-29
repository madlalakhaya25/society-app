// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.54.0, the boost pot (off until a super admin records that members voted for it). Members' extra money, set aside to help the next
// family whose support falls short of the limit (R15,000). It is never the society fund and never joining fees. Nobody is paid back.
//   Money in:   what a contribution brought in above what its family receives (above the limit, or late money for a family already
//               paid in full), counted only from the day the pot was switched on; and R5 a member chose to add to a payment (p.pot).
//   Money out:  a top-up on one support request, once collection has ended: the smallest of what is missing, POT_MOST and half the
//               pot, and only while the pot holds POT_OPENS or more. Late contributions repay the pot first, then go to the family.
// Nothing is moved: the pot is worked out from the payments, contributions and requests each time, so an undone payment is out of it
// at once. A top-up is kept on the request ({ amount, collected, … }, potTop) and parts.familyMoney adds it to what the family can receive;
// it is paid through the same steps as every payment. The amounts are in private/pot: members must never see totals (society.pot is only { on }).
import * as ledger from './ledger.js';
import * as parts from './parts.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { bankEvidence, bankedWith, seenIn } from './banked.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

export const POT_OPENS = 1000, POT_MOST = 1000, POT_ADD = 5;
const c2 = ledger.cents, clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const potRef = (sid) => db().doc(`societies/${sid}/private/pot`);
export const potOn = (society) => !!(society && society.pot && society.pot.on);

/** The R5 of a payment that goes to the pot: only what the payment had left over after everything it paid (applied.roundup). */
export const potOf = (p) => (p && p.pot && p.status === 'confirmed' ? c2(Math.min(POT_ADD, Math.max(0, Number((p.applied || {}).roundup || 0)))) : 0);

/** One contribution: extra (above what the family receives) and out (what the pot gives its family now). */
export function potLine(c, r, limit) {
  const got = c2(c.collected), top = Number(((r || {}).potTop || {}).amount || 0);
  const gets = r && r.status === 'paid' ? c2(r.paidAmount) : parts.familyMoney({ collected: got, limit, top: r && r.potTop });
  // 2.120.0: a family that took an earlier payment as its last one (finalearly.js): what it did not get, up to the limit, is the society fund's.
  const kept = r && r.finalEarly ? Math.max(gets, Math.min(got, limit)) : gets;
  return { extra: c2(Math.max(0, got - kept)), out: c2(clamp(gets - Math.min(got, limit), 0, top)) };
}

/**
 * The pot now (pure). set: private/pot ({ on, base, off }); calls: [{ id, collected }]; requests; payments: those with pot.
 * base: each contribution's extra on the day the pot was switched on, never counted. off: while switched off, nothing new counts.
 */
export function potNow({ set, calls, requests, payments, limit }) {
  const by = new Map((requests || []).filter((r) => r && r.callId).map((r) => [r.callId, r])), s = set || {}, lines = [], extra = {};
  for (const c of calls || []) {
    const r = by.get(c.id);
    // 2.55.0: a death that had help to finish (boost.js) gives the pot nothing: its late money goes back to the members who helped,
    // then to the society fund. So the same rand is never counted by both.
    if (r && r.boost) continue;
    const x = potLine(c, r, limit), base = Number((s.base || {})[c.id] || 0);
    extra[c.id] = x.extra;
    let into = Math.max(0, x.extra - base);
    if (!s.on) into = Math.min(into, Number((s.off || {})[c.id] || 0));
    if (into > 0 || x.out > 0) lines.push({ id: c.id, no: (r || {}).no || '', in: c2(into), out: x.out });
  }
  const gifts = (payments || []).map(potOf).filter((n) => n > 0);
  const gave = c2(gifts.reduce((t, n) => t + n, 0)), into = c2(lines.reduce((t, l) => t + l.in, 0)), out = c2(lines.reduce((t, l) => t + l.out, 0));
  return { on: !!s.on, balance: c2(into + gave - out), into, gave, gifts: gifts.length, out, lines, extra };
}

/** What the pot can give one family: nothing below POT_OPENS, else the smallest of what is missing, POT_MOST and half the pot. */
export function topUp(balance, { collected, limit }) {
  if (!(balance >= POT_OPENS)) return 0;
  return Math.max(0, Math.floor(Math.min(limit - collected, POT_MOST, balance / 2)));
}

/** Everything the pot is worked out from, read whole. */
async function readPot(sid, society) {
  const col = (c) => db().collection(`societies/${sid}/${c}`);
  const [set, calls, members, requests, payments] = await Promise.all([potRef(sid).get().then((d) => d.data() || null), ledger.allData(col('calls'), 'id', 'calls'),
    ledger.allData(col('members'), 'bp', 'members'), ledger.allData(col('requests'), 'no', 'requests'), ledger.allData(col('payments').where('pot', '==', POT_ADD), 'no', 'payments')]);
  const n = {};
  for (const m of members) for (const id of Object.keys(m.calls || {})) if (m.calls[id]) n[id] = (n[id] || 0) + 1;
  const limit = Number(society.payout || 15000), list = calls.map((c) => ({ ...c, collected: (n[c.id] || 0) * Number(c.amount || 0) }));
  return { set, limit, calls: list, members, requests, payments, now: potNow({ set, calls: list, requests, payments, limit }) };
}
/** The pot as it is now, for the payout's checks (payout.js). */
export const potFor = async (sid, society) => (await readPot(sid, society)).now;

/**
 * How much of a request's top-up was seen in the bank: the pot's own money (bank evidence for the contributions and payments it came
 * from), less what the pot gave other families. So the pot never lets a payout pass the bank check on money nobody has seen.
 */
export async function potSeen(sid, society, r, ev) {
  if (!r || !r.potTop) return 0;
  const p = await readPot(sid, society), seen = seenIn(ev.payments, ev.lineNos);
  let got = p.payments.filter((x) => seen(x.no)).reduce((t, x) => t + potOf(x), 0), mine = 0;
  for (const l of p.now.lines) {
    const c = p.calls.find((x) => x.id === l.id);
    if (l.id === r.callId) mine = l.out; else got -= l.out;
    if (!(l.in > 0)) continue;
    const b = bankedWith(ev, { callId: l.id, amount: Number(c.amount || 0), members: p.members.filter((m) => (m.calls || {})[l.id]) });
    got += Math.min(l.in, Math.max(0, b.banked - (c.collected - p.now.extra[l.id])));
  }
  return c2(clamp(got, 0, mine));
}

/** Can this request get a top-up now? '' when it can, or why not. */
function topBlock(r, c, limit) {
  if (!r || r.status !== 'approved' || !c) return 'Only an approved request with a contribution can get help from the pot.';
  if (r.potTop) return 'This family already has help from the pot.';
  if (r.boost) return 'This family has help to finish from members. A family gets one or the other, never both.'; // 2.55.0, boost.js
  if (r.payout) return 'A payment is already filled in. Finish it first.';
  if (r.partsStop && r.partsStop.stopped) return 'Further payments to this family are stopped (two full admins).';
  if (c.collected >= limit) return `${rand(limit)} was collected: nothing is missing.`;
  if (!parts.collectionEnded({ collected: c.collected, limit, open: c.open !== false, openedAt: c.openedAt }).ended) return 'Members are still contributing. The pot can help once collection has ended.';
  return '';
}

/**
 * op 'see' (full admins): the pot, and what it can give each approved request (can: { no: rand }).
 * op 'on' | 'off' (super admins): why is needed; to switch on, when and how members voted.
 * op 'add' | 'remove' (full admins, not for their own family): a top-up on one request, before its payment is filled in.
 */
export const adminPot = onCall(async (req) => {
  const { sid, op, no, why } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  const said = String(why || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!['see', 'on', 'off', 'add', 'remove'].includes(op)) fail('Choose what to do.');
  if ((op === 'on' || op === 'off') && !admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  const p = await readPot(sid, society), set = p.set || {}, v = Number(set.v || 0);
  /** Saves with the pot's own version, so two admins can never use the same money. */
  const save = (fn) => db().runTransaction(async (tx) => {
    const cur = (await tx.get(potRef(sid))).data() || {};
    if (Number(cur.v || 0) !== v) fail('Another admin just used the pot. Please try again.');
    return fn(tx, new Date());
  });
  const callOf = (r) => p.calls.find((c) => c.id === (r || {}).callId);
  if (op === 'see') {
    const can = {};
    if (p.now.on) for (const r of p.requests) { const c = callOf(r), n = topBlock(r, c, p.limit) ? 0 : topUp(p.now.balance, { ...c, limit: p.limit }); if (n > 0) can[r.no] = n; }
    const { extra, ...now } = p.now;
    return { ...now, can, vote: set.vote || '', by: set.by || '', at: set.at || null, everOn: !!p.set };
  }
  if (op === 'on') {
    if (set.on) fail('The boost pot is already on.');
    if (said.length < 10) fail('Say when and how the members voted (at least 10 letters).');
    // The first time, everything there is today stays out. After a break, so does what came in during the break.
    const base = Object.fromEntries(p.calls.map((c) => { const was = Number((set.base || {})[c.id] || 0), kept = Math.min(Math.max(0, p.now.extra[c.id] - was), Number((set.off || {})[c.id] || 0));
      return [c.id, p.set ? c2(Math.max(was, p.now.extra[c.id] - kept)) : p.now.extra[c.id]]; }).filter(([, n]) => n > 0));
    return save(async (tx, at) => {
      tx.set(potRef(sid), { ...set, on: true, base, off: null, vote: said, by: admin.name, byEmail: admin.email, at, v: v + 1 });
      tx.set(db().doc(`societies/${sid}`), { pot: { on: true } }, { merge: true });
      log(sid, admin, 'Switched the boost pot on', said, tx);
      return { ok: true, on: true };
    });
  }
  if (op === 'off') {
    if (!set.on) fail('The boost pot is already off.');
    if (said.length < 3) fail('Say why (it is kept in the log).');
    const off = Object.fromEntries(p.now.lines.filter((l) => l.in > 0).map((l) => [l.id, l.in]));
    return save(async (tx, at) => {
      tx.set(potRef(sid), { ...set, on: false, off, offWhy: said, by: admin.name, byEmail: admin.email, at, v: v + 1 });
      tx.set(db().doc(`societies/${sid}`), { pot: { on: false } }, { merge: true });
      log(sid, admin, 'Switched the boost pot off', said, tx);
      return { ok: true, on: false };
    });
  }
  const ref = db().doc(`societies/${sid}/requests/${/^C-\d{4,6}$/.test(String(no || '')) ? no : 'none'}`);
  if (op === 'add' && !set.on) fail('The boost pot is off.');
  return save(async (tx, at) => {
    const r = (await tx.get(ref)).data();
    if (!r) fail('Request not found.');
    notOwnBp(admin, r.bp, 'help from the pot for its family');
    const c = callOf(r);
    if (op === 'add') {
      const block = topBlock(r, c, p.limit); if (block) fail(block);
      const amount = topUp(p.now.balance, { ...c, limit: p.limit });
      if (!(amount > 0)) fail(`The pot opens at ${rand(POT_OPENS)}. It holds ${rand(p.now.balance)} now.`);
      tx.update(ref, { potTop: { amount, collected: c.collected, by: admin.name, byEmail: admin.email, at }, updatedAt: at });
      tx.set(potRef(sid), { ...set, v: v + 1 });
      log(sid, admin, 'Added help from the boost pot', `${no} ${rand(amount)} (${rand(c.collected)} collected; the pot held ${rand(p.now.balance)})`, tx);
      return { ok: true, amount };
    }
    if (!r.potTop) fail('This family has no help from the pot.');
    if (r.status !== 'approved') fail('The family was already paid.');
    if (parts.paidSoFar(r) > Math.min(p.limit, c ? c.collected : 0)) fail('The family already received it.');
    // A payment already filled in was worked out with this money: it is cleared, and the approvals start again.
    tx.update(ref, { potTop: null, payout: null, updatedAt: at });
    tx.set(potRef(sid), { ...set, v: v + 1 });
    log(sid, admin, 'Took off help from the boost pot', `${no} ${rand(r.potTop.amount)}${r.payout ? ' (the payment filled in was cleared)' : ''}`, tx);
    return { ok: true };
  });
});
