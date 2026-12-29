// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.8, early help for Help to finish: the server calls (the rules are in earlyrules.js, where the whole idea is written down).
//   adminEarly          full admins see how many members have early help kept and how much (counts only). A super admin also sees
//                       each mark and the payments that look like early help, checks a mark (nothing saved) and sends it for approval
//                       with why (fixes.js kind earlyHelp), or sends early help back to money paid ahead (kind earlyBack). A different
//                       full admin approves each in To do, Needs your approval. Claude (the robot) cannot use it.
//   adminEarlySuggest   a super admin, or Claude, reads only the payments that look like early help. Claude suggests; a person marks.
//   earlyNightly        every night (daily.js): what is due goes back to money paid ahead (earlyrules.dueBack).
// Using early help for a family is boost.js applyEarly (when help to finish starts, every night, and "Use early help money now").
// Why two admins (2.34.0 kept a second admin where members' money moves): marked money leaves the member's money paid ahead to go to a
// family later, decided by admins and not by the member's own tap, so it is approved like taking credit off (takeCredit, 2.55.1).
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { onCall, fail, db, HttpsError } from './core.js';
import { asAdmin, log, notOwnBp, withMember } from './adminauth.js';
import { askFix, registerFix, fixReason, fixOnce } from './fixes.js';
import { payOpenFromCredit, openCallsOldestFirst, waitingOf } from './admincalls.js';
import { boostOn, boostState, gaveAsk, giftBlock, applyEarly } from './boost.js';
import { EARLY_AMOUNT, EARLY_MOST, EARLY_DAYS, markBlock, spareOf, keepInTx, releaseInTx, earlyLeft, marksFor, famList, suggestions, dueBack } from './earlyrules.js';
import { rand } from './fmt.js'; // 2.56.1: amounts in a fix's summary as on every page ("R2,500")

const c2 = ledger.cents, ms = rules.toMs;
const SYSTEM = { name: 'System', email: '' };
const allOf = (sid, c, key) => ledger.allData(db().collection(`societies/${sid}/${c}`), key, c);
const payRef = (sid, no) => db().doc(`societies/${sid}/payments/${no}`);
const PAY = /^P-\d{4,6}$/;
const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);

/**
 * The families early help could still go to (for the super admin's check): approved requests whose contribution collected less than
 * the society's limit and that can still be paid, with no help to finish that has closed. [{ callId, no, short }], oldest first.
 */
export function openFamilies({ requests, calls, members, boosts, limit = 15000, now = Date.now(), on = true }) {
  const callBy = Object.fromEntries((calls || []).map((c) => [c.id, c])), boostBy = Object.fromEntries((boosts || []).map((b) => [b.no, b]));
  const got = (id) => c2((members || []).filter((m) => (m.calls || {})[id]).length * Number((callBy[id] || {}).amount || 0));
  return (requests || []).filter((r) => r && r.status === 'approved' && r.callId && callBy[r.callId] && !giftBlock(r) && !r.potTop)
    .filter((r) => { const b = boostBy[r.no]; if (!b) return !r.boost; const st = boostState(b, now, on); return st.open || st.why === 'waits'; })
    .map((r) => ({ callId: r.callId, no: r.no, short: c2(limit - got(r.callId)) })).filter((x) => x.short > 0)
    .sort((a, b) => (a.callId < b.callId ? -1 : 1));
}

/** A mark for the admins: the numbers, never a name. */
const markRow = (m, x) => ({ bp: m.bp, pay: x.pay, amount: c2(x.amount), left: c2(x.left), gave: c2(Object.values(x.gave || {}).reduce((t, v) => t + Number(v || 0), 0)),
  back: c2(x.back), fams: x.fams || [], at: ms(x.at), by: x.by || '', approvedBy: x.approvedBy || '', why: x.why || '', done: x.done || '' });

/** What every full admin may see: counts and totals only. */
function totals(members, pays) {
  const marks = members.flatMap((m) => ((m.early || {}).marks || []).map((x) => markRow(m, x)));
  return { members: members.filter((m) => earlyLeft(m) > 0).length, kept: c2(members.reduce((t, m) => t + earlyLeft(m), 0)),
    given: c2(marks.reduce((t, x) => t + x.gave, 0)), back: c2(marks.reduce((t, x) => t + x.back, 0)),
    waiting: pays.filter((p) => p.status === 'to-check' && p.early && Number(p.early.amount) > 0).length };
}

/**
 * 2.55.13: what a payment waiting for a check leaves over after everything it pays (earlyrules.spareOf), as it would be shared out
 * if it were confirmed now; null for any other payment. calls: every contribution (their amounts), read once.
 */
export function spareNow(p, m, society, calls) {
  if (!p || p.status !== 'to-check') return null;
  const callAmounts = Object.fromEntries((calls || []).map((c) => [c.id, Number(c.amount || society.levy || 0)]));
  return spareOf(p, m, { regFee: society.regFee, levy: society.levy, callAmounts });
}
/** 2.62.0: what earlyrules.suggestions needs to work out a help payment's spare, and to name its contribution in the note. */
const suggestFacts = (society, calls, requests) => ({ levy: Number(society.levy || 75), regFee: Number(society.regFee || 0),
  callAmounts: Object.fromEntries((calls || []).map((c) => [c.id, Number(c.amount || society.levy || 0)])),
  callOf: Object.fromEntries((requests || []).filter((r) => r && r.callId).map((r) => [r.no, r.callId])) });
/** 2.103.0: the families early help could still go to, with who gave to each already (suggestions: open). */
const stillOpen = (society, { requests, calls, members, boosts }) => openFamilies({ requests, calls, members, boosts, limit: Number(society.payout || 15000), on: boostOn(society) })
  .map((f) => { const b = (boosts || []).find((x) => x.no === f.no) || {}; return { no: f.no, gifts: Object.fromEntries(Object.entries(b.gifts || {}).filter(([bp]) => gaveAsk(b, bp))) }; }); // 2.118.0: gaveAsk
const allCalls = async (sid) => (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

/** Everything a check needs about one payment and its member, read now. */
async function markFacts(sid, society, { no, amount, fams }) {
  if (!PAY.test(String(no || ''))) fail('Type the payment number, for example P-0123.');
  const p = (await payRef(sid, no).get()).data();
  if (!p) fail('Payment not found.');
  const m = (await db().doc(`societies/${sid}/members/${p.bp}`).get()).data() || null;
  const amt = Number(amount);
  const spare = p.status === 'to-check' ? spareNow(p, m || {}, society, await allCalls(sid)) : null;
  const block = markBlock({ p, m, amount: amt, spare });
  if (block) fail(block);
  return { p, m, amount: amt, fams: famList(fams), spare };
}

/**
 * op 'see' (full admins): { on, totals }; a super admin also gets { marks, waiting: payments to be checked with early help, suggest,
 *   families }.
 * op 'check' | 'ask' (super admins): { no, amount, fams, why }: what marking would do, and send it for approval (a different full
 *   admin approves; nothing changes before).
 * op 'backcheck' | 'back' (super admins): { bp, pay, why }: give early help of one payment back to money paid ahead (a mark nothing
 *   was used from is removed), checked, then sent for approval.
 */
export const adminEarly = onCall(async (req) => {
  const { sid, op, no, amount, fams, why, bp, pay } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['see', 'check', 'ask', 'backcheck', 'back'].includes(op)) fail('Choose what to do.');
  if (op !== 'see' && !admin.super) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  if (op === 'see') {
    const [members, pays] = await Promise.all([allOf(sid, 'members', 'bp'), allOf(sid, 'payments', 'no')]);
    const out = { on: boostOn(society), totals: totals(members, pays), most: EARLY_MOST, amount: EARLY_AMOUNT, days: EARLY_DAYS };
    if (!admin.super) return out;
    const [requests, calls, boosts] = await Promise.all([allOf(sid, 'requests', 'no'), allOf(sid, 'calls', 'id'), allOf(sid, 'boosts', 'no')]);
    const byBp = Object.fromEntries(members.map((m) => [m.bp, m]));
    // 2.88.2: a mark already sent for approval says so on its suggestion (no second Mark for the same payment).
    const asked = await waitingAsks(sid, 'earlyHelp', admin);
    return { ...out,
      marks: members.flatMap((m) => ((m.early || {}).marks || []).map((x) => markRow(m, x))).sort((a, b) => b.at - a.at).slice(0, 300),
      waiting: pays.filter((p) => p.status === 'to-check' && p.early && Number(p.early.amount) > 0).map((p) => ({ no: p.no, bp: p.bp, amount: c2(p.early.amount), fams: p.early.fams || [], by: p.early.by || '', approvedBy: p.early.approvedBy || '' })),
      suggest: suggestions(pays, { ...suggestFacts(society, calls, requests), open: stillOpen(society, { requests, calls, members, boosts }), members: byBp }).map((s) => (asked[s.no] ? { ...s, waiting: asked[s.no] } : s)),
      families: openFamilies({ requests, calls, members, boosts, limit: Number(society.payout || 15000), on: boostOn(society) }) };
  }
  if (op === 'check' || op === 'ask') {
    const f = await markFacts(sid, society, { no, amount, fams });
    notOwnBp(admin, f.p.bp, 'early help on its payment');
    const dry = { no: f.p.no, bp: f.p.bp, amount: f.amount, status: f.p.status, fams: f.fams, ...(f.spare != null ? { spare: c2(f.spare) } : {}), credit: f.p.status === 'confirmed' ? c2(f.m.credit) : null,
      after: f.p.status === 'confirmed' ? c2(Number(f.m.credit || 0) - f.amount) : null };
    if (op === 'check') return { ok: true, dry };
    const w = fixReason(why);
    const r = await askFix(sid, admin, { kind: 'earlyHelp', data: { no: f.p.no, amount: f.amount, fams: f.fams, why: w }, key: f.p.no, bp: f.p.bp, reason: w,
      summary: `${f.p.bp} ${f.p.no} (${rand(c2(f.p.amount))}, ${f.p.status === 'confirmed' ? 'confirmed' : 'waiting for a check'}): keep ${rand(f.amount)} for Help to finish${f.fams.length ? ` (${f.fams.join(', ')})` : ''}` });
    return { ...r, dry };
  }
  // backcheck | back
  const B = String(bp || '').toUpperCase();
  if (!/^BP-\d{4}$/.test(B) || !PAY.test(String(pay || ''))) fail('Choose the early help to give back.');
  notOwnBp(admin, B, 'its early help');
  const [m, p] = await Promise.all([db().doc(`societies/${sid}/members/${B}`).get().then((d) => d.data()), payRef(sid, pay).get().then((d) => d.data())]);
  if (!m) fail('Member not found.');
  const left = c2(marksFor(m, pay).reduce((t, x) => t + Number(x.left || 0), 0)), waits = p && p.status === 'to-check' && p.early && p.bp === B ? c2(p.early.amount) : 0;
  if (!(left > 0) && !(waits > 0)) fail(`Nothing of ${pay} is kept for Help to finish now.`);
  const dry = { bp: B, pay, left, waits, gave: c2(marksFor(m, pay).reduce((t, x) => t + Object.values(x.gave || {}).reduce((a, v) => a + Number(v || 0), 0), 0)) };
  if (op === 'backcheck') return { ok: true, dry };
  const w = fixReason(why);
  const r = await askFix(sid, admin, { kind: 'earlyBack', data: { bp: B, pay, why: w }, key: `${B}:${pay}`, bp: B, reason: w,
    summary: waits ? `${B} ${pay}: do not keep ${rand(waits)} for Help to finish when it is confirmed` : `${B} ${pay}: give ${rand(left)} early help back to money paid ahead` });
  return { ...r, dry };
});

/**
 * 2.88.2: fixes of a kind waiting for a second admin, by their key: { key: { no, by, you } } (at most 200 read). you: this admin asked
 * it (worked out here: the security review of #343, no email goes to a page).
 */
async function waitingAsks(sid, kind, admin) {
  const me = String((admin && admin.email) || '').toLowerCase();
  const snap = await db().collection(`societies/${sid}/fixes`).where('kind', '==', kind).where('status', '==', 'to-check').limit(200).get();
  return Object.fromEntries(snap.docs.map((d) => d.data()).map((f) => [String(f.key || '').slice(kind.length + 1), { no: f.no, by: f.askedBy || '', you: !!me && String(f.askedByEmail || '').toLowerCase() === me }]));
}

/** A super admin, or Claude (the robot): only the payments that look like early help. Claude suggests; a person marks. */
export const adminEarlySuggest = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true, robot: true });
  if (!admin.super && !admin.robot) throw new HttpsError('permission-denied', 'Only a super admin can do this.');
  const [members, pays, calls, requests, boosts] = await Promise.all([allOf(sid, 'members', 'bp'), allOf(sid, 'payments', 'no'), allOf(sid, 'calls', 'id'), allOf(sid, 'requests', 'no'), allOf(sid, 'boosts', 'no')]);
  return { suggest: suggestions(pays, { ...suggestFacts(society, calls, requests), open: stillOpen(society, { requests, calls, members, boosts }), members: Object.fromEntries(members.map((m) => [m.bp, m])) }).map(({ credit, ...x }) => x) };
});

/**
 * The mark, once a different full admin approved it (fixes.js; admin: the super admin who asked, "approved by" the second). Every
 * check is made again. A payment still waiting for a check carries the mark (payment.early): the money is kept when it is confirmed
 * (adminDecidePayment). A confirmed payment's money leaves money paid ahead now (earlyrules.keepInTx), and goes at once to a family
 * whose help to finish is open (applyEarly).
 */
async function markRun(sid, admin, society, d) {
  const no = String(d.no || ''), amount = Number(d.amount), fams = famList(d.fams), why = clean(d.why, 160);
  if (!PAY.test(no)) fail('Payment not found.');
  const first = (await payRef(sid, no).get()).data();
  if (!first) fail('Payment not found.');
  notOwnBp(admin, first.bp, 'early help on its payment');
  const mark = { amount, fams, why, by: admin.askedBy || admin.name, approvedBy: admin.approvedBy || '' };
  const calls = await allCalls(sid);
  const kept = await withMember(sid, first.bp, async (m, tx) => {
    const p = (await tx.get(payRef(sid, no))).data(), at = new Date();
    fixOnce(tx, sid, admin); // 2.55.13: made once, even when approving it is tried again (fixes.js)
    // 2.55.13: a waiting payment's own contributions come first: only what it leaves over can be kept (earlyrules.spareOf).
    const block = markBlock({ p, m, amount, spare: spareNow(p, m, society, calls) });
    if (block) fail(block);
    if (p.status === 'to-check') {
      tx.update(payRef(sid, no), { early: { ...mark, at } });
      log(sid, admin, 'Early help marked', `${no} ${p.bp}: ${rand(amount)} to keep for Help to finish when it is confirmed${fams.length ? ` (${fams.join(', ')})` : ''}. Why: ${why}`, tx);
      return 0;
    }
    const k = keepInTx(m, { ...mark, pay: no }, at);
    log(sid, admin, 'Early help kept for Help to finish', `${no} ${p.bp}: ${rand(k)} left money paid ahead${fams.length ? ` (${fams.join(', ')})` : ''}. Why: ${why}`, tx);
    return k;
  });
  const used = kept > 0 ? await useOpen(sid, first.bp) : 0;
  return { ok: true, no, kept, waits: kept ? 0 : amount, used };
}
registerFix('earlyHelp', { label: 'Keep early help for Help to finish', run: markRun });

/** Early help of this member goes to every family whose help to finish is open now, the one that opened first first. */
async function useOpen(sid, bp) {
  const open = (await db().collection(`societies/${sid}/boosts`).where('active', '==', true).limit(200).get()).docs.map((x) => x.data()).sort((a, b) => ms(a.opensAt) - ms(b.opensAt));
  let used = 0;
  for (const b of open) used = c2(used + (await applyEarly(sid, b.no, Date.now(), SYSTEM, bp)).amount);
  return used;
}

/**
 * Give it back, once a different full admin approved it: what is kept of that payment goes back to money paid ahead (a mark nothing
 * was used from is removed), where it pays what the member owes. A payment still waiting for a check loses its mark.
 */
async function backRun(sid, admin, society, d) {
  const B = String(d.bp || '').toUpperCase(), pay = String(d.pay || ''), why = clean(d.why, 160);
  notOwnBp(admin, B, 'its early help');
  const [open, waiting] = await Promise.all([openCallsOldestFirst(sid), waitingOf(sid, B)]);
  return withMember(sid, B, async (m, tx) => {
    const p = PAY.test(pay) ? (await tx.get(payRef(sid, pay))).data() : null, at = new Date();
    fixOnce(tx, sid, admin); // 2.55.13: made once, even when approving it is tried again (fixes.js)
    if (p && p.status === 'to-check' && p.early && p.bp === B) {
      tx.update(payRef(sid, pay), { early: null, earlyRemoved: { ...p.early, removedBy: admin.name, removedAt: at, why } });
      log(sid, admin, 'Early help mark removed', `${pay} ${B}: ${rand(p.early.amount)} will not be kept when it is confirmed. Why: ${why}`, tx);
      return { ok: true, back: 0, removed: c2(p.early.amount) };
    }
    const wasHeld = !!m.onHold, back = releaseInTx(m, { kind: 'admins', pay, at, by: admin.name });
    if (!(back > 0)) fail(`Nothing of ${pay} is kept for Help to finish now.`);
    const paid = payOpenFromCredit(m, open, society, null);
    if (wasHeld && rules.holdAgain(m, open, { society, waiting })) log(sid, admin, 'Support on hold', rules.holdAgainText(m), tx);
    log(sid, admin, 'Early help back to money paid ahead', `${pay} ${B}: ${rand(back)}${paid.length ? ` · used for ${paid.join(', ')}` : ''}. Why: ${why}`, tx);
    return { ok: true, back, paid };
  });
}
registerFix('earlyBack', { label: 'Give early help back to money paid ahead', run: backRun });

/**
 * Every night (daily.js, after help to finish): early help that is due goes back to money paid ahead (earlyrules.dueBack: a member who
 * left; every family it was for had its help; or EARLY_DAYS after the later of the mark and the day Help to finish was switched on,
 * never while a family it can help is asking). Each member is one transaction; a failure for one does not stop the others.
 */
export async function earlyNightly(sid, now = Date.now()) {
  const members = (await allOf(sid, 'members', 'bp')).filter((m) => earlyLeft(m) > 0);
  if (!members.length) return { members: 0, amount: 0 };
  const [society, set, boosts, requests, open] = await Promise.all([db().doc(`societies/${sid}`).get().then((x) => x.data() || {}), db().doc(`societies/${sid}/private/boost`).get().then((x) => x.data() || null),
    allOf(sid, 'boosts', 'no'), allOf(sid, 'requests', 'no'), openCallsOldestFirst(sid)]);
  const on = boostOn(society), onAt = on && set ? ms(set.at) : 0, reqBy = Object.fromEntries(requests.map((r) => [r.no, r]));
  const live = (b) => { const st = boostState(b, now, on); return (st.open || st.why === 'waits') && !giftBlock(reqBy[b.no]); };
  const reqOfCall = (id) => requests.find((r) => r.callId === id && r.status !== 'rejected');
  const done = (id) => {
    const r = reqOfCall(id);
    if (!r) return true; // no family for it (a typing slip): nothing to wait for
    const b = boosts.find((x) => x.callId === id);
    if (b) return !live(b);
    return !!(giftBlock(r) || r.potTop || r.boost);
  };
  let n = 0, total = 0;
  for (const m0 of members) {
    const asking = (id) => boosts.some((b) => (!id || b.callId === id) && live(b) && !gaveAsk(b, m0.bp) && b.bp !== m0.bp);
    const due = ((m0.early || {}).marks || []).map((x) => [x.pay, dueBack(x, { m: m0, now, onAt, asking, done })]).filter(([, why]) => why);
    if (!due.length) continue;
    try {
      const waiting = await waitingOf(sid, m0.bp);
      const back = await withMember(sid, m0.bp, async (m, tx) => {
        const wasHeld = !!m.onHold;
        let got = 0;
        for (const [pay, why] of due) got = c2(got + releaseInTx(m, { kind: why === 'left' ? 'left' : 'back', pay, at: new Date(now), by: 'The app' }));
        if (!(got > 0)) return 0;
        const paid = payOpenFromCredit(m, open, society, null);
        if (wasHeld && rules.holdAgain(m, open, { society, waiting, now })) log(sid, SYSTEM, 'Support on hold', rules.holdAgainText(m), tx);
        log(sid, SYSTEM, 'Early help back to money paid ahead', `${m.bp}: ${rand(got)} (${due.map(([p, w]) => `${p}: ${w === 'days' ? `${EARLY_DAYS} days` : w === 'families' ? 'every family it was for had its help' : 'left the society'}`).join('; ')})${paid.length ? ` · used for ${paid.join(', ')}` : ''}`, tx);
        return got;
      });
      if (back > 0) { n += 1; total = c2(total + back); }
    } catch (e) { console.error('early: back', sid, m0.bp, e && e.message); }
  }
  return { members: n, amount: total };
}
