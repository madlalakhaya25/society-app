// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.76.0 (the owner, 23 December 2026: "yes two full admins can stop it"): stop a wrongly approved death request after its contribution
// opened, before the first money is paid to the family. One full admin asks with a reason, a different full admin approves it (fixes.js).
//   adminStopCall { no, op: 'see' }          can it be stopped, and what would move (nothing changes)
//   adminStopCall { no, op: 'ask', reason }  ask a different full admin
// When it is approved everything is checked again, and then:
//   1. in one transaction (stopTx, once: fixOnce): the contribution closes with stopped: { at, by, no }; the request goes back to "more
//      checks needed" (disputed) with no contribution and no approval (kept in r.stops), so admins reject it, or approve it as new, which
//      opens a new contribution; its help to finish ends; help from the boost pot goes back to the pot.
//   2. each member in their own transaction (stopOne): what they paid becomes money paid ahead, their hold for it ends void, and a hold
//      for a later one that this money would have paid on time is void too (callstoprules.js freedHolds). The member's record says
//      whether it was done, so this can be run again and never gives twice.
//   3. the gifts go back to the givers, the same way; then the next contribution in line opens.
// If the server stops part way, the regular check (adminmembers.js maybeApplyHolds, every 15 minutes) goes on with it: call.stopped.doneAt
// is empty until everyone was looked at. It keeps looking for WATCH_MS after that, for a change that was made at the same moment.
// While step 2 runs nobody owes it: everything that asks who owes a contribution looks at open ones, or at stopped.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as stop from './callstoprules.js';
import { rand } from './fmt.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log, withMember, notOwnBp } from './adminauth.js';
import { registerFix, askFix, fixOnce, waitingFix } from './fixes.js';
import { readCredits, withFullCredit, mergeHistory, creditsCol } from './credits.js';
import { payOpenFromCredit, openCallsOldestFirst, waitingOf } from './admincalls.js';
import { openNext } from './callline.js';
import { recordFault } from './errlog.js'; // 2.64.0: a step that failed is a fault on the problems list too

export const WATCH_MS = 2 * 36e5;
const SYSTEM = { name: 'System', email: '' }, c2 = ledger.cents, ms = rules.toMs;
const at = (sid, path) => db().doc(`societies/${sid}/${path}`);
const allOf = (sid, c, key) => ledger.allData(db().collection(`societies/${sid}/${c}`), key, c);
const allCalls = async (sid) => (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => ({ ...d.data(), id: d.id }));
/** A step that failed: in the function's log, and once a run on the problems list (first: the errors of this run so far). */
const failed = (sid, what, e, first) => { console.error('callstop', sid, what, e && e.message); return first.push(e) === 1 ? recordFault(sid, 'stopCall', e) : null; };
const members = (n) => `${n} ${n === 1 ? 'member' : 'members'}`;

/** Everything about stopping request no now: { r, call, block, plan, gifts, givers, waiting }. Reads only. */
async function facts(sid, no) {
  const r = (await at(sid, `requests/${no}`).get()).data();
  if (!r) fail('Request not found.');
  const [m, calls] = await Promise.all([at(sid, `members/${r.bp}`).get().then((d) => d.data()), allCalls(sid)]);
  const call = r.callId ? calls.find((c) => c.id === r.callId) : null, block = stop.stopBlock(r, call, m);
  if (block) return { r, call, block };
  const [list, payments, credits, boost] = await Promise.all([allOf(sid, 'members', 'bp'), allOf(sid, 'payments', 'no'), readCredits(sid), at(sid, `boosts/${no}`).get().then((d) => d.data())]);
  const plan = stop.stopPlan(call, withFullCredit(list, credits), payments, Object.fromEntries(calls.map((c) => [c.id, Number(c.amount || 0)])));
  const gifts = Object.entries((boost || {}).gifts || {}).map(([bp, g]) => c2(c2(g && g.amount) - c2(((boost || {}).back || {})[bp]))).filter((x) => x > 0);
  const known = new Set(list.map((x) => x.bp)), lost = Object.keys((boost || {}).gifts || {}).filter((bp) => !known.has(bp));
  const unsure = plan.unsure.concat(lost.map((bp) => ({ bp, why: 'helped to finish, but the member is not found' })));
  return { r, call, plan, gifts: c2(gifts.reduce((t, x) => t + x, 0)), givers: gifts.length,
    waiting: payments.filter((p) => p.status === 'to-check' && (p.items || []).includes(call.id)).length,
    block: unsure.length ? `${call.id} cannot be stopped yet: what was paid for it cannot be worked out for certain for ${unsure.slice(0, 8).map((x) => `${x.bp} (${x.why})`).join('; ')}${unsure.length > 8 ? ` and ${unsure.length - 8} more` : ''}. Put that right first, or speak to the owner. Do not pay the family meanwhile.` : '' };
}

/** Step 1: everything about the request and the contribution at once, or nothing. Returns the contribution's number. */
async function stopTx(sid, admin, { no, callId, why }, now) {
  return db().runTransaction(async (tx) => {
    const get = async (path) => (await tx.get(at(sid, path))).data();
    const r = await get(`requests/${no}`);
    if (!r || r.callId !== callId) fail('This request changed after this was asked. Turn this down, and look at the request again.');
    const [call, m, boost] = [await get(`calls/${callId}`), await get(`members/${r.bp}`), await get(`boosts/${no}`)];
    const block = stop.stopBlock(r, call, m); if (block) fail(block);
    fixOnce(tx, sid, admin);
    tx.update(at(sid, `calls/${callId}`), { open: false, closedAt: call.open === false ? call.closedAt || now : now, ...(call.open === false ? {} : { closedBy: admin.name }), stopped: { at: now, by: admin.name, no, doneAt: null } });
    tx.delete(at(sid, `private/calls/requests/${no}`)); // so a new approval opens a new contribution (approveOnce)
    if (boost) tx.update(at(sid, `boosts/${no}`), { active: false, callStopped: true, ...((boost.done || {}).kind === 'off' ? { done: null } : {}), stopped: boost.stopped || { at: now, by: admin.name } });
    tx.update(at(sid, `requests/${no}`), {
      status: 'disputed', callId: null, inLine: null, updatedAt: now, phoned: false,
      approvedAt: null, approvedBy: null, approvedByEmail: null, secondApprovalBy: null, firstApproval: null, potTop: null, boost: null, payAccountKey: null, payoutBack: null,
      ...(boost || r.boost ? { boostEnded: true } : {}), // help to finish stays once per death
      stops: [...(r.stops || []), { callId, at: now, by: admin.name, why, approvedBy: r.approvedBy || '', approvedAt: r.approvedAt || null, ...(r.firstApproval ? { firstApproval: r.firstApproval } : {}), ...(r.potTop ? { potTop: r.potTop } : {}) }].slice(-5),
    });
    log(sid, admin, 'Stopped a contribution', `${callId} (${no}): ${why}. No money was paid to the family. What members paid for it becomes money paid ahead; the request needs more checks`, tx);
    return callId;
  });
}

const onIt = (m, id) => ['calls', 'part', 'partBeforeCredit', 'arrears', 'extra'].some((k) => (m[k] || {})[id] !== undefined) || [m.onHold, ...(m.holds || [])].some((h) => h && !h.void && rules.holdIds(h).includes(id));

/** After money came back to a member as money paid ahead: what else is late keeps them on hold, and the money pays what they owe. */
function payOn(m, { byId, open, society, waiting, now }) {
  if (m.status !== 'active') return;
  const ctx = { waiting, openCalls: open, society };
  // Kept owing from another closed contribution, late already, with no hold of its own (one hold is kept at a time): from its own due time.
  if (!m.onHold) for (const [id, a] of Object.entries(m.arrears || {})) if (!(m.calls || {})[id] && !a.extraUntil && !a.undone && byId[id] && rules.memberDue(m, byId[id])) m.arrears[id] = { ...a, extraUntil: new Date(rules.memberDue(m, byId[id])) };
  const hold = () => { if (!m.onHold && !rules.arrearsHold(m, now, ctx)) rules.holdAgain(m, open, { society, waiting, now }); };
  hold();
  if (payOpenFromCredit(m, open, society, null).length) hold();
}

/** Step 2 for one member, in one transaction with their payments. Returns the rands that became money paid ahead, or { error }. */
async function stopOne(sid, bp, { call, calls, society, now }) {
  const byId = Object.fromEntries(calls.map((c) => [c.id, c])), waiting = await waitingOf(sid, bp);
  return withMember(sid, bp, async (m, tx) => {
    if (!onIt(m, call.id)) return 0;
    const nos = (await db().collection(`societies/${sid}/payments`).where('bp', '==', bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data().no);
    const pays = (await Promise.all(nos.map((no) => tx.get(at(sid, `payments/${no}`))))).map((d) => d.data()).filter(Boolean);
    const lines = (await creditsCol(sid).where('bp', '==', bp).limit(ledger.LEDGER_MAX).get()).docs.map((d) => d.data());
    const history = mergeHistory(m.creditLog || [], lines), x = stop.stopMember(m, call, pays, { calls, history, now, society });
    if (x.error) return x;
    for (const { no, ...upd } of x.pays) tx.update(at(sid, `payments/${no}`), upd);
    payOn(m, { byId, open: calls.filter((c) => c.open).sort((a, b) => ms(a.openedAt) - ms(b.openedAt)), society, waiting, now });
    // A hold the money that came back has just ended (payOn) counts as if it never happened too, when it would have paid it on time.
    for (const h of [...x.freed, ...stop.freedHolds(m, call.id, x.owedIt, { calls, payments: pays, history, society })]) {
      log(sid, SYSTEM, 'Support on hold', `${bp}: the hold for ${h.callId} counts as if it never happened: what was paid for ${call.id} would have paid it on time (on hold from ${rules.saShort(rules.whenMs(h.since), true)})`, tx);
    }
    if (m.onHold) log(sid, SYSTEM, 'Support on hold', `${bp}: still on hold for ${rules.holdIds(m.onHold).join(', ')} after ${call.id} was stopped (on hold from ${rules.saShort(rules.whenMs(m.onHold.since), true)})`, tx);
    return x.amount;
  });
}

/** Step 3 for one giver: what they gave and did not have back yet. boosts/{no}.back is the running total, saved with the member. */
async function giftBack(sid, no, bp, { society, now }) {
  const waiting = await waitingOf(sid, bp), open = await openCallsOldestFirst(sid);
  return withMember(sid, bp, async (m, tx) => {
    const b = (await tx.get(at(sid, `boosts/${no}`))).data(), gave = c2(((b.gifts || {})[bp] || {}).amount), add = c2(gave - c2((b.back || {})[bp]));
    if (!b.callStopped || !(add > 0)) return 0;
    m.credit = c2(Number(m.credit || 0) + add);
    rules.creditNote(m, { amount: add, reason: stop.giftBackWhy(b.callId, no), by: 'The app', at: new Date(now) });
    payOn(m, { byId: {}, open, society, waiting, now });
    // stopBack: what the stop itself gave back (back also counts what went back before it, from late members): the card's figures.
    tx.update(at(sid, `boosts/${no}`), { back: { ...(b.back || {}), [bp]: gave }, stopBack: { ...(b.stopBack || {}), [bp]: c2(c2((b.stopBack || {})[bp]) + add) }, backAt: new Date(now) });
    return add;
  });
}

/**
 * Steps 2 and 3 for a stopped contribution, for everyone not done yet. Safe to run again at any time. A member whose money cannot be worked
 * out (something changed since it was approved) is left as they are and named on the contribution (stopped.stuck), never guessed.
 * Returns { members, total, givers, gifts, stuck, done }.
 */
export async function runStop(sid, callId, now = Date.now()) {
  const calls = await allCalls(sid), call = calls.find((c) => c.id === callId), s = call && call.stopped;
  if (!s) return null;
  const society = (await db().doc(`societies/${sid}`).get()).data() || {}, stuck = [], errors = [];
  let n = 0, total = 0, givers = 0, gifts = 0;
  for (const m0 of (await allOf(sid, 'members', 'bp')).filter((m) => onIt(m, callId))) {
    try {
      const got = await stopOne(sid, m0.bp, { call, calls, society, now });
      if (got && got.error) stuck.push({ bp: m0.bp, why: got.error });
      else if (got > 0) { n += 1; total = c2(total + got); }
    } catch (e) { await failed(sid, `${callId} ${m0.bp}`, e, errors); stuck.push({ bp: m0.bp, why: 'it could not be saved: it is tried again' }); }
  }
  const b = (await at(sid, `boosts/${s.no}`).get()).data();
  // Also what was written off after 90 days (boost.js): the family gets nothing, so it goes back. boosts.back says what each still has to get.
  const out = (x) => Object.keys(x.gifts || {}).filter((bp) => c2(c2((x.gifts[bp] || {}).amount) - c2((x.back || {})[bp])) > 0);
  if (b && b.callStopped && b.callId === callId && (!b.done || b.done.kind === 'off' || out(b).length)) {
    for (const bp of out(b)) {
      try { const got = await giftBack(sid, s.no, bp, { society, now }); if (got > 0) { givers += 1; gifts = c2(gifts + got); } } catch (e) { await failed(sid, `${callId} gift ${bp}`, e, errors); stuck.push({ bp, why: 'their help could not be given back: it is tried again' }); }
    }
    const f = (await at(sid, `boosts/${s.no}`).get()).data(), back = c2(Object.values(f.back || {}).reduce((t, a) => t + c2(a), 0)), given = c2(Object.values(f.gifts || {}).reduce((t, g) => t + c2(g && g.amount), 0));
    if (Math.abs(back - given) < 0.005) await at(sid, `boosts/${s.no}`).update({ done: { at: new Date(now), kind: given > 0 ? 'back' : 'none', back, off: 0 } });
  }
  // Extra time asked for before 2.34.0 and still waiting: nothing is owed any more.
  for (const d of (await db().collection(`societies/${sid}/extraTime`).where('callId', '==', callId).limit(ledger.LEDGER_MAX).get()).docs) if (d.data().status === 'asked') await at(sid, `extraTime/${callId}_${d.data().bp}`).update({ status: 'refused', decidedBy: 'The app', decidedAt: new Date(now), note: `${callId} was stopped` });
  const done = !stuck.length, { next, saved } = await saveFigures(sid, callId, { stuck, done, now });
  if (n || givers || saved.done || saved.stuck) {
    await log(sid, SYSTEM, 'Stopped contribution: money paid ahead', `${callId}: ${rand(total)} of ${members(n)} is money paid ahead now${givers ? `, and ${rand(gifts)} help to finish went back to ${members(givers)}` : ''}${done ? '' : `. Not done yet for ${stuck.slice(0, 8).map((x) => `${x.bp} (${x.why})`).join('; ')}`}`);
  } else if (saved.figures) await log(sid, SYSTEM, 'Stopped contribution: money paid ahead', `${callId}: the figures worked out again from what each member got back (${rand(next.total)} of ${members(next.members)})`);
  return { members: next.members, total: next.total, givers: next.givers, gifts: next.gifts, stuck, done };
}

/**
 * The figures on the stopped contribution's card, worked out every time from what each member got back (member.callStops) and what each
 * giver got back from the stop (boosts.stopBack), never added up from one run: a run the server stopped before it saved them, or two
 * checks at once, showed R0 or too little (the money itself was right). Saved in a transaction with the contribution and the help, so a
 * later run's save is never overwritten by an older one. Returns { next, saved: { figures, done, stuck } (what changed) }.
 */
async function saveFigures(sid, callId, { stuck, done, now }) {
  return db().runTransaction(async (tx) => {
    const c = (await tx.get(at(sid, `calls/${callId}`))).data() || {}, s = c.stopped || {}, b = s.no ? (await tx.get(at(sid, `boosts/${s.no}`))).data() || {} : {};
    const got = (await ledger.allData(ledger.only(db().collection(`societies/${sid}/members`), ['bp', 'callStops']), 'bp', 'members'))
      .map((m) => c2(((m.callStops || []).find((x) => x && x.callId === callId) || {}).amount)).filter((x) => x > 0);
    const gave = b.callStopped && b.callId === callId ? Object.values(b.stopBack || {}).map(c2).filter((x) => x > 0) : [];
    const sum = (list) => c2(list.reduce((t, x) => t + x, 0));
    const next = { ...s, members: got.length, total: sum(got), givers: gave.length, gifts: sum(gave), stuck, doneAt: done ? s.doneAt || new Date(now) : null };
    const saved = { figures: ['members', 'total', 'givers', 'gifts'].some((k) => Number(s[k] || 0) !== next[k]), done: done && !s.doneAt, stuck: JSON.stringify(stuck) !== JSON.stringify(s.stuck || []) };
    if (saved.figures || saved.done || saved.stuck) tx.update(at(sid, `calls/${callId}`), { stopped: next });
    return { next, saved };
  });
}

/**
 * The regular check: go on with a stop that did not finish, and look again for a while at one that did. Never stops the check itself.
 * calls: every contribution, as the check read them. Returns { ran: something was looked at, left: how many are not finished yet }.
 */
export async function finishStops(sid, now = Date.now(), calls = null) {
  let ran = false, left = 0;
  for (const c of calls || await allCalls(sid)) {
    if (!c.stopped || (c.stopped.doneAt && now - ms(c.stopped.doneAt) > WATCH_MS)) continue;
    ran = true;
    try { if (!((await runStop(sid, c.id, now)) || {}).done) left += 1; } catch (e) { left += 1; await failed(sid, c.id, e, []); }
  }
  return { ran, left };
}

async function run(sid, admin, d) {
  // The server stopped after it was stopped, and an admin tapped Run again: go on with what is left, and say it was made (never "it changed").
  if (admin.fix && (await at(sid, `fixRuns/${admin.fix}`).get()).exists) return { ok: true, no: d.no, callId: d.callId, already: true, ...((await runStop(sid, d.callId)) || {}) };
  const f = await facts(sid, d.no);
  if (f.r.callId !== d.callId) fail('This request changed after this was asked. Turn this down, and look at the request again.');
  notOwnBp(admin, f.r.bp, 'its support request');
  if (f.block) fail(f.block);
  await stopTx(sid, admin, d, new Date());
  // From here it is stopped. What is left is finished now, or by the regular check when the server stops here.
  let out = null;
  try { out = await runStop(sid, d.callId); await openNext(sid); } catch (e) { await failed(sid, d.callId, e, []); }
  return { ok: true, no: d.no, callId: d.callId, ...(out || { done: false }) };
}
registerFix('stopCall', { label: 'Stop a wrongly approved request', run: (sid, admin, society, d) => run(sid, admin, d) });

export const adminStopCall = onCall(async (req) => {
  const { sid, op, reason } = req.data || {}, no = String((req.data || {}).no || '');
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^C-\d{4,6}$/.test(no)) fail('Request not found.');
  if (op !== 'see' && op !== 'ask') fail('Choose see or ask.');
  const f = await facts(sid, no);
  notOwnBp(admin, f.r.bp, 'its support request');
  const figures = f.plan ? { members: f.plan.members, total: f.plan.total, givers: f.givers, gifts: f.gifts, waiting: f.waiting, pot: c2((f.r.potTop || {}).amount || f.r.potTop || 0) || 0 } : {};
  if (op === 'see') return { ok: true, no, callId: f.r.callId || '', block: f.block, asked: await waitingFix(sid, 'stopCall', no), ...figures };
  if (f.block) fail(f.block);
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 160), callId = f.r.callId;
  return askFix(sid, admin, { kind: 'stopCall', bp: f.r.bp, key: no, reason: why,
    summary: `${no}: stop ${callId}. ${members(figures.members)} paid ${rand(figures.total)} for it, which becomes their money paid ahead${figures.givers ? `; ${rand(figures.gifts)} help to finish goes back to ${members(figures.givers)}` : ''}. Nobody owes it any more, and the request needs more checks`,
    data: { no, callId, why, ...figures } });
});
