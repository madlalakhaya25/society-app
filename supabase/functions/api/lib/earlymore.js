// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.110.0, "Add the left-over early help" (the owner's decision of 28 December 2026). Members who paid early help (earlyrules.js) gave a family
// what it asks, and a little of the mark is left (R40 kept, R15 and R20 given: R5). It can go to a family that is still short, on top of
// what those members gave it. The members are told first and can say no: the admin takes them off the list.
//   Who     a member with early help left that may go to this family (earlyrules.earlyFor), who gave this family what it asked already. An
//           active member, not the family's own. The common left-over (R5) is ticked; a larger one is shown, and the admin ticks it or not.
//   Steps   a super admin asks, with why; a different full admin approves (fixes.js kind earlyMore, as earlyHelp; alone only while "Super
//           admin confirms alone" is on). Never for the asker's or the approver's own membership or family, never Claude.
//   Limits  checked again for each member in the save that moves it: help to finish still open, the family can still be paid and is still
//           short (never more than that: the oldest mark first), what is still kept, and at most BOOST_MONTH in BOOST_WINDOW days.
//   Money   as every gift from early help: "Early help used (P-…)" and "Help to finish L-… (C-…)", the mark's left and gave, and the same gift
//           made larger (boost.giveMoreInTx: gift.extra has the fix), so what late members pay is given back up to all of it.
// Each member is one transaction and gives at most once for a fix, so a fix that stopped part way can be run again. A member who cannot give is
// left out and reported with why.
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, notOwnBp, withMember } from './adminauth.js';
import { isOwnBp } from './alone.js';
import { askFix, fixReason, registerFix, waitingFix } from './fixes.js';
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { BOOST_MONTH, BOOST_STEP, BOOST_WINDOW, baseOf, boostOn, boostRef, boostState, collectedOf, gaveAsk, giftBlock, giveMoreInTx, reqRef, roomOf } from './boost.js';
import { earlyAt, earlyFor, takeEarly } from './earlyrules.js';
import { rand } from './fmt.js';

export const MORE_KIND = 'earlyMore';
const c2 = ledger.cents, ms = rules.toMs, DAY = 864e5;
const NO = /^C-\d{4,6}$/, BP = /^BP-\d{4}$/;
/** The BP numbers kept in the answer of an approved fix (fixes.js keeps at most 2,000 letters of it); the rest are counted. */
const NAMED = 60;
const count = (k) => `${k} ${k === 1 ? 'member' : 'members'}`;
const allOf = (sid, c, key) => ledger.allData(db().collection(`societies/${sid}/${c}`), key, c);

/** The other families whose help to finish opens within BOOST_WINDOW days of this one (as boost.windowAsked counts them). */
export const nearBoosts = (boosts, b) => (boosts || []).filter((x) => x && x.no !== b.no && !x.callStopped && Math.abs(ms(x.opensAt) - ms(b.opensAt)) < BOOST_WINDOW * DAY);
/** What this member may still give in those days: BOOST_MONTH less what they gave, and less what an open one still asks of them. near: nearBoosts. */
export function monthRoom(near, b, bp, now = Date.now()) {
  const given = (x) => c2(((x.gifts || {})[bp] || {}).amount), asks = (x) => { const st = boostState(x, now); return x.bp !== bp && (st.open || st.why === 'waits') ? c2(x.each) : 0; };
  return Math.max(0, c2(BOOST_MONTH - given(b) - near.reduce((t, x) => t + given(x) + (gaveAsk(x, bp) ? 0 : asks(x)), 0)));
}
/** Why this member cannot add to what they gave this family, or '' (pure; the admins' words). */
export function moreBlock(m, b, { near = [], now = Date.now() } = {}) {
  const g = (b.gifts || {})[(m || {}).bp];
  if (!m || m.status !== 'active') return 'not an active member';
  if (m.bp === b.bp) return 'the family\'s own membership';
  if (!g || baseOf(g) < c2(b.each)) return 'did not give what this family asks';
  if (!(earlyFor(m, b.callId) > 0)) return 'nothing of their early help is left for this family';
  return monthRoom(near, b, m.bp, now) > 0 ? '' : `${rand(BOOST_MONTH)} in ${BOOST_WINDOW} days is reached`;
}
/** The members the page lists, oldest mark first (pure): [{ bp, left, gave, can, tick, why }]. own(bp): the admin's own membership. */
export function moreRows({ members, b, boosts, own = () => false, now = Date.now() }) {
  const near = nearBoosts(boosts, b);
  return (members || []).filter((m) => m.status === 'active' && m.bp !== b.bp && earlyFor(m, b.callId) > 0 && gaveAsk(b, m.bp) && baseOf(b.gifts[m.bp]) >= c2(b.each))
    .sort((x, y) => earlyAt(x, b.callId) - earlyAt(y, b.callId) || (x.bp < y.bp ? -1 : 1))
    .map((m) => {
      const why = own(m.bp) ? 'your own membership: a different super admin asks for it' : moreBlock(m, b, { near, now }), left = earlyFor(m, b.callId), can = why ? 0 : Math.min(left, monthRoom(near, b, m.bp, now));
      return { bp: m.bp, left, gave: c2(b.gifts[m.bp].amount), can, tick: left === BOOST_STEP && can === left, why };
    });
}

/** Why nothing can be added for this family now, or ''. */
function closedWhy(society, b, r, now = Date.now()) {
  if (!b || !r) return 'This family has no help to finish.';
  if (!boostOn(society)) return 'Help to finish is switched off.';
  if (b.callStopped || giftBlock(r)) return 'This family can no longer be paid, so nothing can be added.';
  return boostState(b, now).open ? '' : 'Help to finish is not open for this family now, so nothing can be added.';
}
async function facts(sid, society, no) {
  if (!NO.test(String(no || ''))) fail('Request not found.');
  const [b, r] = await Promise.all([boostRef(sid, no).get().then((d) => d.data()), reqRef(sid, no).get().then((d) => d.data())]);
  return { b, r, why: closedWhy(society, b, r) };
}

/**
 * op 'see' (super admins): { no, callId, each, short: what the family is still short, rows: moreRows, waiting: the fix that waits, or '' }.
 * op 'ask' { picks: [{ bp, amount }], why }: send it for approval. The amounts are the ones the admin saw; nothing changes before.
 */
export const adminEarlyMore = onCall(async (req) => {
  const { sid, op, no, picks, why } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['see', 'ask'].includes(op)) fail('Choose what to do.');
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  const f = await facts(sid, society, no);
  if (f.r) notOwnBp(admin, f.r.bp, 'help to finish for its family');
  if (f.why) fail(f.why);
  const [members, boosts] = await Promise.all([allOf(sid, 'members', 'bp'), allOf(sid, 'boosts', 'no')]);
  const { collected } = await collectedOf(sid, f.b.callId, members), short = roomOf(f.b, collected, Number(society.payout || 15000));
  const rows = moreRows({ members, b: f.b, boosts, own: (bp) => isOwnBp(admin, bp) });
  if (op === 'see') return { no: f.b.no, callId: f.b.callId, each: c2(f.b.each), short, rows, waiting: await waitingFix(sid, MORE_KIND, no) };
  if (!(short > 0)) fail('The family can receive the full amount now. Nothing more is needed.');
  const list = (Array.isArray(picks) ? picks : []).map((x) => ({ bp: String((x || {}).bp || '').toUpperCase(), amount: c2((x || {}).amount) }));
  if (!list.length) fail('Tick at least one member.');
  if (new Set(list.map((x) => x.bp)).size !== list.length || list.some((x) => !BP.test(x.bp))) fail('Choose each member once.');
  const by = new Map(rows.map((x) => [x.bp, x]));
  for (const x of list) {
    notOwnBp(admin, x.bp, 'its early help');
    const row = by.get(x.bp);
    if (!row || !(x.amount > 0) || x.amount > row.can) fail(`${x.bp} cannot add ${rand(x.amount)} now${row && row.why ? ` (${row.why})` : ''}. Open the list again.`);
  }
  const w = fixReason(why), total = c2(list.reduce((t, x) => t + x.amount, 0));
  return askFix(sid, admin, { kind: MORE_KIND, key: no, bp: f.r.bp, reason: w, data: { no, picks: list },
    summary: `${no} (${f.b.callId}): add ${rand(total)} left-over early help of ${count(list.length)} to what they gave. The family is ${rand(short)} short, ${rand(Math.max(0, c2(short - total)))} after it` });
});

/** The members left out, by why: [{ why, bps }] (at most NAMED numbers in all; more: how many are not named). */
function leftOut(list) {
  const by = new Map();
  for (const x of list.slice(0, NAMED)) by.set(x.why, [...(by.get(x.why) || []), x.bp]);
  return { skipped: [...by].map(([why, bps]) => ({ why, bps })), ...(list.length > NAMED ? { more: list.length - NAMED } : {}) };
}

/** Approved by a different full admin (fixes.js). admin.fix: its number; admin.approverBps: the approver's own membership. */
async function moreRun(sid, admin, society, d) {
  const no = String((d && d.no) || ''), fix = String(admin.fix || ''), f = await facts(sid, society, no);
  if (!/^F-\d{4,6}$/.test(fix)) fail('Unknown fix.');
  if (f.r) notOwnBp(admin, f.r.bp, 'help to finish for its family');
  const mine = (b, bp) => (((b.gifts || {})[bp] || {}).extra || []).find((x) => x.fix === fix);
  // Run again after it stopped part way: it may have closed since because this very fix filled it. Then it only reports.
  if (f.why && !(f.b && Object.keys(f.b.gifts || {}).some((bp) => mine(f.b, bp)))) fail(f.why);
  const [members, boosts] = await Promise.all([allOf(sid, 'members', 'bp'), allOf(sid, 'boosts', 'no')]), byBp = new Map(members.map((m) => [m.bp, m]));
  const { collected } = await collectedOf(sid, f.b.callId, members), limit = Number(society.payout || 15000), nearNos = nearBoosts(boosts, f.b).map((x) => x.no);
  const age = (x) => { const m = byBp.get(x.bp), t = m ? earlyAt(m, f.b.callId) : Infinity; return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER; };
  const picks = [...((d && d.picks) || [])].sort((x, y) => age(x) - age(y) || (x.bp < y.bp ? -1 : 1)), out = [], gave = [];
  for (const x of picks) {
    if (isOwnBp({ bp: admin.bp, hadBp: [...(admin.hadBp || []), ...(admin.approverBps || [])] }, x.bp)) { out.push({ bp: x.bp, why: 'the membership of the admin who asked or approved' }); continue; }
    try {
      const got = await withMember(sid, x.bp, async (m, tx) => {
        const [b, r, ...near] = await Promise.all([boostRef(sid, no), reqRef(sid, no), ...nearNos.map((k) => boostRef(sid, k))].map((ref) => tx.get(ref).then((s) => s.data())));
        const had = b && mine(b, m.bp), now = Date.now(), at = new Date(now);
        if (had) return { amount: c2(had.amount) }; // given by this fix before it stopped: never twice
        const room = b ? roomOf(b, collected, limit) : 0;
        if (b && (b.full || !(room > 0))) return { why: 'the family can receive the full amount now' };
        if (closedWhy(society, b, r, now)) return { why: 'help to finish closed' };
        const why = moreBlock(m, b, { near: near.filter(Boolean), now });
        if (why) return { why };
        const want = c2(Math.min(c2(x.amount), room, earlyFor(m, b.callId), monthRoom(near.filter(Boolean), b, m.bp, now)));
        const { amount, pay } = takeEarly(m, { no, callId: b.callId, want, at, by: 'The app' });
        const added = giveMoreInTx(tx, sid, { member: m, b, r, want: amount, room, pay, fix, at, by: 'The app' });
        if (!(added > 0) || Math.abs(added - amount) > 0.004) fail('Early help: the amounts do not agree. Nothing was saved.'); // never half a gift
        return { amount: added };
      });
      if (got.why) out.push({ bp: x.bp, why: got.why });
      else gave.push(got.amount);
    } catch (e) { console.error('early help: more', sid, no, x.bp, e && e.message); out.push({ bp: x.bp, why: 'it could not be saved: ask again for this one' }); }
  }
  const amount = c2(gave.reduce((t, a) => t + a, 0)), left = leftOut(out);
  await log(sid, admin, 'Help to finish: left-over early help added', `${no}: ${rand(amount)} from ${count(gave.length)} (${fix})${out.length ? `. Left out: ${left.skipped.map((s) => `${s.bps.join(', ')} (${s.why})`).join('; ')}` : ''}`);
  return { earlyMore: true, no, members: gave.length, amount, asked: c2(picks.reduce((t, x) => t + c2(x.amount), 0)), out: out.length, ...left };
}
registerFix(MORE_KIND, { label: 'Add left-over early help', run: moreRun });
