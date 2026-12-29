// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.118.0, "Move help from another family" (the owner's decision of 29 December 2026). Members gave Help to finish (boost.js) to more than one
// family. A small equal amount (R5 unless the admin types another) of what each helper gave family A (from) can go to family B (no), which is still
// short. The helpers are told first and can say no: the admin takes them off the list.
//   Who     a super admin asks, with why; a different full admin approves (fixes.js kind moveHelp, as earlyMore; alone only while "Super admin
//           confirms alone" is on). Never for the asker's or the approver's own membership or either family, never Claude.
//   Family B  approved, short of R15,000 and still payable (boost.giftBlock). Its help to finish may have closed (the money was given while it was
//           open), but not when its contribution was stopped, when what members gave was settled, or once its last payment is filled in (an earlier part may be: the rest comes in a later one).
//   Family A  whatever state it is in: closed by its days, stopped by an admin, its further payments stopped, or paid (not at a final early payment). Nothing about it changes
//           but what its helpers gave it, and it must keep at least what was already paid (or filled in) for it (spareFor). Not once its own
//           contribution was stopped or its help settled: that money went back to the helpers or was written off.
//   Helper  an active member, not of family B, who still has at least that amount with family A and had nothing given back from it. Someone with
//           nothing left with family A (all of it was moved before) is not listed.
//   Amount  whole rands, the same for everyone. Never more in all than family B is short: the last one is cut to fit. All checked again in each save.
//   Money   for each member two credit lines at the same moment, together R0 (moveInTx), so money paid ahead ends as it began and nothing is
//           added to the ledger. What late members pay is then given back for each family as its gifts are now (boost.backPlan).
// Each member is one transaction and moves at most once for a fix, so a fix that stopped part way can be run again. Two moves one after the other
// between the same families are two fixes (a few helpers their whole gift, then R5 of the rest): one waits for each family at a time.
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, notOwnBp, withMember } from './adminauth.js';
import { isOwnBp } from './alone.js';
import { askFix, fixReason, registerFix, waitingFix } from './fixes.js';
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import * as parts from './parts.js';
import { boostRef, collectedOf, familyPaid, giftBlock, giftWhy, giversOf, reqRef, roomOf } from './boost.js';
import { rand } from './fmt.js';

export const MOVE_KIND = 'moveHelp';
/** What the page offers first (the owner, 29 Dec 2026). */
export const MOVE_AMOUNT = 5;
const c2 = ledger.cents, ms = rules.toMs;
const NO = /^C-\d{4,6}$/, BP = /^BP-\d{4}$/;
/** The BP numbers kept in the answer of an approved fix (fixes.js keeps at most 2,000 letters of it); the rest are counted. */
const NAMED = 60;
const count = (k) => `${k} ${k === 1 ? 'member' : 'members'}`;
const allOf = (sid, c, key) => ledger.allData(db().collection(`societies/${sid}/${c}`), key, c);
const giftOf = (b, bp) => ((b && b.gifts) || {})[bp];

/** The two credit lines of a move from family a to family b (banked.js MOVED_LINE reads them). */
export const movedToWhy = (a, b) => `${giftWhy(a)}, moved to ${b.callId} (${b.no})`;
export const movedFromWhy = (a, b) => `${giftWhy(b)}, moved from ${a.callId} (${a.no})`;

/** Why nothing can be moved to this family now, or '' (pure; b: its help to finish, r: its request). */
export function toBlock(b, r) {
  if (!b || !r || !r.boost) return b && b.callStopped ? 'The contribution for this family was stopped, so nothing can be moved to it.' : 'This family has no help to finish.';
  if (b.callStopped) return 'The contribution for this family was stopped, so nothing can be moved to it.';
  if (giftBlock(r)) return 'This family can no longer be paid, so nothing can be moved to it.';
  if (b.done || b.active === false) return 'Help to finish for this family has ended: what members gave was already settled.';
  if (r.payout && (r.payout.release || r.payout.final || !r.payout.part)) return 'The last payment to this family is filled in, so moved help could not reach it. Take that payment back first (if nobody has approved it yet), then move the help.';
  return '';
}
/** Why nothing can be moved away from this family now, or '' (pure). Its state does not matter otherwise: closed, stopped or paid in the usual way. */
export function fromBlock(a) {
  if (!a) return 'That family has no help to finish.';
  if (a.callStopped) return 'The contribution for that family was stopped: its help went back to the members.';
  if (a.finalEarly) return 'That family had its final payment: what members gave goes back to them.'; // 2.121.0 (finalearly.js)
  if (a.done || a.active === false) return 'Help to finish for that family has ended: what members gave was already settled.';
  return c2(a.given) > 0 ? '' : 'Nothing is left of what members gave that family.';
}
/**
 * How much may leave family a (rands): what it has (contributions and help) less what was paid for it already or is filled in to be paid. So
 * a family is never left with less than it received, and no family is paid with the same money twice.
 */
export function spareFor(a, r, collected) {
  // A payout in one go stays on the request after it was paid (paidAmount): only one still waiting is added.
  const out = Math.max(parts.paidSoFar(r), familyPaid(r) || 0) + (r && r.status !== 'paid' ? c2((r.payout || {}).amount) : 0);
  return Math.max(0, Math.min(c2((a || {}).given), c2(c2(collected) + c2((a || {}).given) - out)));
}
/** Why this member's help cannot be moved, whatever the amount, or '' (pure; the admins' words). */
export function memberBlock(m, a, b) {
  const g = giftOf(a, m && m.bp);
  if (!m || m.status !== 'active') return 'not an active member';
  if (m.bp === b.bp) return 'the family\'s own membership';
  if (!g || !(c2(g.amount) > 0)) return 'nothing is left of what they gave';
  return c2((a.back || {})[m.bp]) > 0 ? 'some of it was already given back to them' : '';
}
/** ... and with the amount each gives. */
const amountBlock = (m, a, b, each) => memberBlock(m, a, b) || (c2(giftOf(a, m.bp).amount) < each ? `gave ${rand(giftOf(a, m.bp).amount)}, less than ${rand(each)}` : '');
/**
 * The members the page lists, the oldest gift first (pure): [{ bp, name, gave: with family a now, has: with family b now, why }]. why: they are
 * left out, whatever the amount. own(bp): the admin's own membership.
 */
export function moveRows({ members, a, b, own = () => false }) {
  const at = (m) => ms(giftOf(a, m.bp).at) || 0;
  return (members || []).filter((m) => giftOf(a, m.bp) && c2(giftOf(a, m.bp).amount) > 0).sort((x, y) => at(x) - at(y) || (x.bp < y.bp ? -1 : 1))
    .map((m) => ({ bp: m.bp, name: `${m.name || ''} ${m.surname || ''}`.trim(), gave: c2(giftOf(a, m.bp).amount), has: c2((giftOf(b, m.bp) || {}).amount),
      why: own(m.bp) ? 'your own membership: a different super admin asks for it' : memberBlock(m, a, b) }));
}
/** The amount each gives, in this order, until most is reached: the last one is cut to fit, the rest give nothing (pure). */
export function cutToFit(bps, each, most) {
  let left = c2(most);
  return bps.map((bp) => { const amount = c2(Math.max(0, Math.min(each, left))); left = c2(left - amount); return { bp, amount }; }).filter((x) => x.amount > 0);
}

/** Which of the member's own payments this help came with (P-…), or '' (money paid ahead), so their page says it on that payment's row. */
function payOf(m, g, no) {
  const early = g.early ? ((m.early || {}).marks || []).filter((x) => x && c2((x.gave || {})[no]) > 0).sort((x, y) => c2(y.gave[no]) - c2(x.gave[no]))[0] : null;
  const via = early ? early.pay : g.via === 'moved' ? ((g.extra || []).filter((x) => x && x.from).pop() || {}).pay : g.via;
  return /^P-\d+$/.test(String(via || '')) ? via : '';
}
/**
 * Move part of one member's help from family a to family b, in a transaction (reads made before; changes member; writes both help to finish
 * records and both requests). a, b: boosts; ra, rb: their requests. The money comes back from the first gift and the second takes it at once, as every
 * gift is money paid ahead first, so member.credit ends as it began. Once for each fix. Returns the rands moved.
 */
export function moveInTx(tx, sid, { member, a, b, ra, rb, amount, collected, limit, fix, at, by }) {
  const ga = giftOf(a, member.bp), gb = giftOf(b, member.bp), n = c2(amount), pay = payOf(member, ga, a.no), ref = pay ? { ref: pay } : {}, credit = c2(member.credit);
  member.credit = c2(credit + n);
  rules.creditNote(member, { amount: n, reason: movedToWhy(a, b), ...ref, by, at });
  member.credit = credit;
  rules.creditNote(member, { amount: -n, reason: movedFromWhy(a, b), ...ref, by, at });
  const from = { ...a.gifts, [member.bp]: { ...ga, amount: c2(c2(ga.amount) - n), out: [...(ga.out || []), { amount: n, to: b.no, pay, fix, at }] } };
  const extra = [...((gb && gb.extra) || []), { amount: n, pay, from: a.no, fix, at }];
  const to = { ...(b.gifts || {}), [member.bp]: gb ? { ...gb, amount: c2(c2(gb.amount) + n), extra } : { amount: n, at, via: 'moved', extra } };
  const gaveA = c2(c2(a.given) - n), gaveB = c2(c2(b.given) + n);
  // As an undone gift (boost.ungiveInTx): a family that could receive R15,000 only with this help is not "full" any more.
  const fullA = roomOf({ given: gaveA }, collected.a, limit) <= 0, fullB = roomOf({ given: gaveB }, collected.b, limit) <= 0, sumA = { ...(ra.boost || {}), given: gaveA };
  if (!fullA) delete sumA.full;
  tx.update(boostRef(sid, a.no), { gifts: from, given: gaveA, givers: giversOf(from), ...(a.full && !fullA ? { full: false, fullAt: null } : {}) });
  tx.update(boostRef(sid, b.no), { gifts: to, given: gaveB, givers: giversOf(to), ...(fullB ? { full: true, fullAt: at } : {}) });
  if (ra.boost) tx.update(reqRef(sid, a.no), { boost: sumA });
  tx.update(reqRef(sid, b.no), { boost: { ...(rb.boost || {}), given: gaveB, ...(fullB ? { full: true } : {}) } });
  return n;
}

/** Both families as they are now: { a, b, ra, rb }. */
async function pair(sid, from, no) {
  const [a, b, ra, rb] = await Promise.all([boostRef(sid, from), boostRef(sid, no), reqRef(sid, from), reqRef(sid, no)].map((x) => x.get().then((d) => d.data() || null)));
  return { a, b, ra, rb };
}
/** What both collected, what family b is short, what family a can spare, and the most that can move. */
async function figures(sid, { a, b, ra }, members, society) {
  const limit = Number(society.payout || 15000), [ca, cb] = await Promise.all([collectedOf(sid, a.callId, members), collectedOf(sid, b.callId, members)]);
  const short = roomOf(b, cb.collected, limit), spare = spareFor(a, ra, ca.collected);
  return { limit, collected: { a: ca.collected, b: cb.collected }, short, spare, most: Math.min(short, spare) };
}

/**
 * op 'see' { no, from }: { no, callId, person, short, amount: MOVE_AMOUNT, waiting: the fix that waits, or '', families: [{ no, callId, person,
 *   given, givers }] whose help can be moved, from: the one shown, most: the most that can move, spare, rows: moveRows }. Super admins.
 * op 'ask' { no, from, amount, picks: [{ bp, amount }], why }: send it for approval. The amounts are the ones the admin saw.
 */
export const adminMoveHelp = onCall(async (req) => {
  const { sid, op, no, from, amount, picks, why } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['see', 'ask'].includes(op)) fail('Choose what to do.');
  if (!admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  if (!NO.test(String(no || '')) || (from && !NO.test(String(from)))) fail('Request not found.');
  if (from === no || (op === 'ask' && !from)) fail('Choose the other family.');
  const [members, boosts, rb] = await Promise.all([allOf(sid, 'members', 'bp'), allOf(sid, 'boosts', 'no'), reqRef(sid, no).get().then((d) => d.data() || null)]);
  const b = boosts.find((x) => x.no === no);
  if (rb) notOwnBp(admin, rb.bp, 'help to finish for its family');
  const shut = toBlock(b, rb); if (shut) fail(shut);
  const families = boosts.filter((x) => x.no !== no && !fromBlock(x) && !isOwnBp(admin, x.bp)).sort((x, y) => (x.no < y.no ? -1 : 1));
  const a = from ? boosts.find((x) => x.no === from) : families[0];
  if (from) { if (a) notOwnBp(admin, a.bp, 'help to finish for its family'); const w = fromBlock(a); if (w) fail(w); }
  const ra = a ? (await reqRef(sid, a.no).get()).data() || null : null;
  if (a && !ra) fail('Request not found.');
  const n = a ? await figures(sid, { a, b, ra }, members, society) : null, rows = a ? moveRows({ members, a, b, own: (bp) => isOwnBp(admin, bp) }) : [];
  if (op === 'see') {
    const short = n ? n.short : roomOf(b, (await collectedOf(sid, b.callId, members)).collected, Number(society.payout || 15000));
    return { no, callId: b.callId, person: b.person || '', short, amount: MOVE_AMOUNT, waiting: await waitingFix(sid, MOVE_KIND, no), families: families.map((x) => ({ no: x.no, callId: x.callId, person: x.person || '', given: c2(x.given), givers: giversOf(x.gifts) })),
      from: a ? a.no : '', most: n ? n.most : 0, spare: n ? n.spare : 0, rows };
  }
  const each = Number(amount);
  if (!(Number.isInteger(each) && each >= 1)) fail('Type the amount for each member in whole rands, R1 or more.');
  if (!(n.short > 0)) fail('The family can receive the full amount now. Nothing more is needed.');
  if (!(n.spare > 0)) fail(`Nothing can leave ${a.no}: what is there was already paid to that family, or is filled in to be paid.`);
  const list = (Array.isArray(picks) ? picks : []).map((x) => ({ bp: String((x || {}).bp || '').toUpperCase(), amount: c2((x || {}).amount) }));
  if (!list.length) fail('Tick at least one member.');
  if (new Set(list.map((x) => x.bp)).size !== list.length || list.some((x) => !BP.test(x.bp))) fail('Choose each member once.');
  const byBp = new Map(members.map((m) => [m.bp, m]));
  for (const x of list) {
    notOwnBp(admin, x.bp, 'its help');
    const bad = byBp.has(x.bp) ? amountBlock(byBp.get(x.bp), a, b, each) : 'not a member';
    if (bad) fail(`${x.bp} cannot move ${rand(each)} (${bad}). Open the list again.`);
  }
  const saw = new Map(list.map((x) => [x.bp, x.amount])), plan = cutToFit(rows.filter((x) => saw.has(x.bp)).map((x) => x.bp), each, n.most);
  if (plan.length !== list.length || plan.some((x) => Math.abs(x.amount - saw.get(x.bp)) > 0.004)) fail('What the family is short changed. Open the list again.');
  const w = fixReason(why), total = c2(plan.reduce((t, x) => t + x.amount, 0));
  return askFix(sid, admin, { kind: MOVE_KIND, key: no, bp: rb.bp, bps: [ra.bp].filter(Boolean), reason: w, data: { no, from: a.no, amount: each, picks: plan },
    summary: `Move ${rand(total)} of the help ${count(plan.length)} gave ${a.no} (${a.callId}) to ${no} (${b.callId}). ${no} is ${rand(n.short)} short, ${rand(Math.max(0, c2(n.short - total)))} after it. ${a.no} has ${rand(a.given)} of help, ${rand(c2(a.given - total))} after it` });
});

/** The members left out, by why: [{ why, bps }] (at most NAMED numbers in all; more: how many are not named). As earlymore.js. */
function leftOut(list) {
  const by = new Map();
  for (const x of list.slice(0, NAMED)) by.set(x.why, [...(by.get(x.why) || []), x.bp]);
  return { skipped: [...by].map(([why, bps]) => ({ why, bps })), ...(list.length > NAMED ? { more: list.length - NAMED } : {}) };
}

/** Approved by a different full admin (fixes.js). admin.fix: its number; admin.approverBps: the approver's own membership. */
async function moveRun(sid, admin, society, d) {
  const no = String((d && d.no) || ''), from = String((d && d.from) || ''), fix = String(admin.fix || ''), each = Number((d && d.amount) || 0);
  if (!/^F-\d{4,6}$/.test(fix) || !NO.test(no) || !NO.test(from) || no === from || !(Number.isInteger(each) && each >= 1)) fail('Unknown fix.');
  const f = await pair(sid, from, no);
  for (const r of [f.ra, f.rb]) if (r) notOwnBp(admin, r.bp, 'help to finish for its family');
  const mine = (b, bp) => ((giftOf(b, bp) || {}).extra || []).find((x) => x.fix === fix);
  // Run again after it stopped part way: a family may be full, or empty, because of this very fix. Then it goes on, or only reports.
  const began = !!f.a && !!f.b && !!f.ra && !!f.rb && Object.keys(f.b.gifts || {}).some((bp) => mine(f.b, bp)), shut = toBlock(f.b, f.rb) || (f.ra ? fromBlock(f.a) : 'Request not found.');
  if (shut && !began) fail(shut);
  const members = await allOf(sid, 'members', 'bp'), { limit, collected, most, short } = await figures(sid, f, members, society);
  if (!(most > 0) && !began) fail(short > 0 ? `Nothing can leave ${from}: what is there was already paid to that family, or is filled in to be paid.` : 'The family can receive the full amount now. Nothing more is needed.');
  const out = [], moved = [];
  for (const x of (d && d.picks) || []) {
    if (isOwnBp({ bp: admin.bp, hadBp: [...(admin.hadBp || []), ...(admin.approverBps || [])] }, x.bp)) { out.push({ bp: x.bp, why: 'the membership of the admin who asked or approved' }); continue; }
    try {
      const got = await withMember(sid, x.bp, async (m, tx) => {
        const [a, b, ra, rb] = await Promise.all([boostRef(sid, from), boostRef(sid, no), reqRef(sid, from), reqRef(sid, no)].map((ref) => tx.get(ref).then((s) => s.data() || null)));
        const had = b && mine(b, m.bp);
        if (had) return { amount: c2(had.amount) }; // moved by this fix before it stopped: never twice
        if (!a || !b || !ra || !rb) return { why: 'help to finish was not found' };
        const room = roomOf(b, collected.b, limit);
        if (!(room > 0)) return { why: 'the family can receive the full amount now' };
        if (toBlock(b, rb)) return { why: 'the family can no longer get it' };
        const why = amountBlock(m, a, b, each); if (why) return { why };
        const spare = spareFor(a, ra, collected.a);
        if (!(spare > 0) || fromBlock(a)) return { why: 'nothing more can leave the other family' };
        // Not cut because of family A: only to what family B still needs.
        const want = c2(Math.min(c2(x.amount), room)); if (want > spare) return { why: 'nothing more can leave the other family' };
        return { amount: moveInTx(tx, sid, { member: m, a, b, ra, rb, amount: want, collected, limit, fix, at: new Date(), by: 'The app' }) };
      });
      if (got.why) out.push({ bp: x.bp, why: got.why });
      else moved.push(got.amount);
    } catch (e) { console.error('move help', sid, from, no, x.bp, e && e.message); out.push({ bp: x.bp, why: 'it could not be saved: ask again for this one' }); }
  }
  const amount = c2(moved.reduce((t, a) => t + a, 0)), left = leftOut(out);
  await log(sid, admin, 'Help to finish: moved to another family', `${from} to ${no}: ${rand(amount)} from ${count(moved.length)} (${fix})${out.length ? `. Left out: ${left.skipped.map((s) => `${s.bps.join(', ')} (${s.why})`).join('; ')}` : ''}`);
  return { moveHelp: true, no, from, members: moved.length, amount, asked: c2(((d && d.picks) || []).reduce((t, x) => t + c2(x.amount), 0)), out: out.length, ...left };
}
registerFix(MOVE_KIND, { label: 'Move help to another family', run: moveRun });
