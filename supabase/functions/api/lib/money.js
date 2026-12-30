// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Money check (full admins): the app's own money figures for comparing with the bank statement, and a marker on
// payments that were seen on a statement. The statement's lines are compared in adminroster.js and never saved.
import * as rules from './rules.js';
import { onCall, fail, db, env, HttpsError } from './core.js';
import { asAdmin, log, nextNo } from './adminauth.js';
import * as ledger from './ledger.js';
import { advanceFigures, boostPlan, saToday } from './advance.js';
import { readCredits, withFullCredit } from './credits.js';
import { earlyLeft } from './earlyrules.js';
import { ROBOT_LINE_REASONS, robotLineReason } from './robotlines.js';
import { routeChecked } from './adminbankgap.js';
import { seenCounts, seenPending, seenStep, seenStepBlock, seenIn, bankLineNos } from './banked.js';
import { harmless } from './approvals.js'; // 2.93.3: a refusal that is expected (someone decided it already) shows neutral
import { timeBudget } from './budget.js';
import { pureNote, NOT_A_NOTE } from './banklines.js';
import { robotFor } from './robot.js'; // 2.92.6: the admin Claude works for never confirms its seen marks
import { isAlone, aloneMark, ALONE_WORDS } from './alone.js'; // 2.89.0: a super admin confirms alone while the setting is on
import { bookedAs } from './moneyin.js'; // 2.93.0: money in Money out already booked from its bank line is not recorded again
import { undoOtherBlock } from './otherundo.js'; // 2.91.1: which confirmed other money can be undone (Undo M-… on its row)

// 2.30.0: every money read here goes page by page (ledger.allData) and fails loudly if it cannot read every row: a total is
import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")
// never worked out from part of the rows. Credit history is read whole (credits.js), not only the 20 lines kept on each member.
const all = (sid, c, key, q = (x) => x) => ledger.allData(q(db().collection(`societies/${sid}/${c}`)), key, c);
// 2.122.1: the same, for the money ledger and the money paid ahead (they only show): kept while nothing in the collection changes.
const kept = (sid, c, key) => ledger.rowsOf(ledger.wholeKept(sid, c, key));

const day = (v) => { const t = rules.toMs(v); return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : ''; }; // South African date (UTC+2)
const payRow = (p) => ({ no: p.no, bp: p.bp, amount: Number(p.amount || 0), paidOn: String(p.paidOn || ''), decidedOn: day(p.decidedAt), method: p.method || '', k: kindOf(p.items), seen: seenCounts(p.seenOnStatement), // 2.72.3: Claude's mark only once a person confirmed it
  bankRef: p.bankRef || '', proofRef: (p.proofRead || {}).ref || '', proofTimes: (p.proofRead || {}).times || [], proofDates: (p.proofRead || {}).dates || [] });
const kindOf = (items) => ((items || []).includes('REG') ? 'R' : (items || []).some((i) => /^ADV[1-6]$/.test(i)) ? 'A' : 'L');

/** What the app records: confirmed payments, credit, and what each contribution call has collected. */
export const adminMoneyFigures = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true, robot: true });
  return moneyFigures(sid, society);
});
/** The figures themselves (also used by the money check in adminroster.js). */
export async function moneyFigures(sid, society) {
  const pays = await all(sid, 'payments', 'no', (q) => q.where('status', '==', 'confirmed'));
  const waiting = (await all(sid, 'payments', 'no', (q) => q.where('status', '==', 'to-check'))).map(payRow);
  // Statement lines (and app payments) an admin saved as dealt with: the money check does not show them as problems again.
  // 2.48.0: not when every payment it was tied to was rejected or undone: the money is in the bank and nobody has it.
  const live = new Set([...pays, ...waiting].map((p) => p.no)), gone = (l) => (l.payNos || []).length > 0 && !l.payNos.some((n) => live.has(n));
  const settled = Object.fromEntries((await all(sid, 'statementLines', 'key')).filter((l) => !gone(l)).map((l) => [l.key, { payNos: l.payNos || [], bp: l.bp || '', note: l.note || '', by: l.by || '' }]));
  const members = withFullCredit(await all(sid, 'members', 'bp'), await readCredits(sid));
  const calls = await all(sid, 'calls', 'id');
  const entries = [];
  let creditNow = 0, creditMembers = 0;
  const per = {};
  for (const m of members) {
    const c = Number(m.credit || 0);
    if (c > 0) { creditNow += c; creditMembers += 1; }
    for (const e of m.creditLog || []) entries.push({ at: day(e.at), amount: Number(e.amount || 0), auto: /^Paid .* in advance/.test(String(e.reason || '')), used: /^Used for |^L-\d+ was stopped\b/.test(String(e.reason || '')) }); // 2.76.0: a stopped contribution takes its own use back (callstoprules.js)
    for (const [id, how] of Object.entries(m.calls || {})) { per[id] = per[id] || { paid: 0, fromCredit: 0 }; if (how === 'credit') per[id].fromCredit += 1; else if (how === 'paid') per[id].paid += 1; }
  }
  return {
    regFee: Number(society.regFee || 0), levy: Number(society.levy || 0), coverFrom: String(society.coverFrom || ''),
    waiting, settled,
    payments: pays.map(payRow)
      .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : a.no < b.no ? -1 : 1)),
    creditEntries: entries, creditNow, creditMembers, advance: advanceFigures({ members, calls, payments: pays.map(payRow), levy: society.levy, today: saToday(), society }).pot,
    calls: calls.map((c) => ({ id: c.id, amount: Number(c.amount || 0), open: !!c.open, person: c.person || '', paid: (per[c.id] || {}).paid || 0, fromCredit: (per[c.id] || {}).fromCredit || 0 }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}

/** Contributions paid directly and from advance for each call, the advance pot (with who holds it), and today's contributors. */
export const adminAdvanceFigures = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const pays = (await kept(sid, 'payments', 'no')).filter((p) => p.status === 'confirmed').map(payRow);
  const members = withFullCredit(await kept(sid, 'members', 'bp'), await kept(sid, 'credits', 'id'));
  const calls = await kept(sid, 'calls', 'id');
  return { ...advanceFigures({ members, calls, payments: pays, levy: society.levy, today: saToday(), society }), boost: boostPlan({ members, calls, society }) };
});

/**
 * Mark payments as seen on a bank statement (a note only: nothing about the money changes). Confirmed payments, and payments still
 * waiting for a check (To do then shows that the money is in the bank, and offers to confirm them).
 * Claude (the robot) may do it too: its marks say robot, never replace a mark already there, and are left out of To do's
 * "Confirm the N on the statement", so a person opens each payment it matched.
 * 2.72.3 (the owner: Claude's "seen in the bank" marks must not count until a person confirms them): Claude's mark is a suggestion
 * (banked.js seenCounts) until a full admin taps "Yes, seen in the bank" (adminSeenDecide). Claude never marks again a payment a
 * person said was not seen (seenNot).
 * 2.92.4 (the owner's decision of 26 Dec 2026: "Save this check" is removed): a person no longer marks payments here. Bank proof for a
 * confirmed payment comes only from a tie two admins made (or the app made itself), so this call is Claude's only, and its marks still
 * wait for a person (adminSeenDecide). Marks already saved stay as they are and still count where they counted (banked.js seenCounts).
 */
export const SEEN_GONE = 'Marking payments as seen was taken away with "Save this check" (2.92.4). Tie the bank line to the payment in Bank and app, This statement: a different full admin approves it.';
export const adminMarkSeen = onCall(async (req) => {
  const { sid, nos, from, to } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  if (!admin.robot) fail(SEEN_GONE);
  const list = [...new Set((Array.isArray(nos) ? nos : []).map(String))];
  if (!list.length || list.length > 600 || !list.every((n) => /^P-\d{4,6}$/.test(n))) fail('Choose up to 600 payments.');
  if (!rules.validPastDate(String(from || ''), 2020) || !rules.validPastDate(String(to || ''), 2020)) fail('Please check the statement dates.');
  let n = 0;
  for (let i = 0; i < list.length; i += 20) {
    const done = await Promise.all(list.slice(i, i + 20).map(async (no) => {
      const ref = db().doc(`societies/${sid}/payments/${no}`);
      const cur = await ref.get();
      if (!cur.exists || !['confirmed', 'to-check'].includes(cur.data().status)) return 0;
      if (admin.robot && (cur.data().seenOnStatement || cur.data().seenNot)) return 0;
      await ref.update({ seenOnStatement: { at: new Date(), from, to, by: admin.name, ...(admin.robot ? { robot: true } : {}) } });
      return 1;
    }));
    n += done.reduce((a, b) => a + b, 0);
  }
  await log(sid, admin, 'Marked payments as seen on the bank statement', `${n} payments, statement ${from} to ${to}`);
  return { ok: true, marked: n };
});

/** The fields the list of Claude's marks needs (2.68.0 field-only reads). */
const SEEN_FIELDS = ['no', 'bp', 'amount', 'paidOn', 'method', 'source', 'status', 'seenOnStatement'];
/**
 * The payments with a mark of Claude's that waits for a person (adminSeenPending and adminWaitingMoney: the same list).
 * 2.93.3 (26 Dec 2026: 81 of the 97 marks waiting were on payments that already had a bank line): a mark whose confirmed payment
 * already has its bank line is left out. The payment counts by its line, whatever the mark says (banked.js seenIn), so there is nothing
 * to decide. Only the list: the mark stays on the payment, so it is listed again if the line is taken off. A payment still waiting for a
 * check stays listed, line or not: its Yes says to To do that a person found it on the statement. Cheap: a few fields of the lines and
 * deposits, kept while nothing in them changed (ledger.keptData), and not read at all when no confirmed payment has a mark waiting.
 */
async function pendingMarks(sid) {
  const S = `societies/${sid}`;
  const marked = (await ledger.allData(ledger.only(db().collection(`${S}/payments`).where('seenOnStatement.robot', '==', true), SEEN_FIELDS), 'no', 'payments'))
    .filter((p) => p && ['confirmed', 'to-check'].includes(p.status) && seenPending(p.seenOnStatement));
  if (!marked.some((p) => p.status === 'confirmed')) return marked;
  const few = (c, key, fields, what) => ledger.keptData(`${S}/${c}`, 'seen-marks', ledger.only(db().collection(`${S}/${c}`), fields), key, what);
  const [deposits, lines] = await Promise.all([few('deposits', 'id', ['id', 'status', 'payNo', 'alsoPays'], 'bank deposits'), few('statementLines', 'key', ['key', 'payNos'], 'statement lines')]);
  const inBank = seenIn(marked, bankLineNos(deposits, lines));
  return marked.filter((p) => !inBank(p.no));
}
/**
 * 2.72.3: Claude's "seen in the bank" marks that no person has confirmed yet (full admins; read only). Each: { no, bp, amount,
 * paidOn, method, status, from, to } (the statement's dates Claude gave), oldest payment first. Numbers only, never a name.
 */
export const adminSeenPending = onCall(async (req) => {
  const { sid } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const list = (await pendingMarks(sid))
    .map((p) => ({ no: p.no, bp: p.bp || '', amount: Number(p.amount || 0), paidOn: String(p.paidOn || ''), method: p.method || '', status: p.status,
      from: String(p.seenOnStatement.from || ''), to: String(p.seenOnStatement.to || '') }))
    .sort((a, b) => (a.no < b.no ? -1 : 1));
  return { list };
});

/**
 * 2.92.6, checks made simple (the owner, 26 Dec 2026: Approvals is the one place for a yes): what waits for a yes outside the approvals
 * inbox, for Approvals' rows and the one number on To do and Money (full admins; read only; Claude is refused).
 *   seen: Claude's "seen in the bank" marks no person has decided (as adminSeenPending), read with one filtered query of a few fields;
 *   2.93.3: not those on a confirmed payment that already has its bank line (pendingMarks).
 *   others: other money waiting for a check (as the ledger's "waiting"), read with one filtered query; mine: this admin recorded it, so a
 *   different admin confirms it (2.89.0: own, when they confirm it alone).
 * Cheap reads: only the records waiting are read, and a few fields of the bank lines (never every payment or the ledger). The rules stay with each decision
 * (adminSeenDecide, adminOtherDecide). Never a member's name: a mark carries numbers (payment, BP number, amount, dates) and, once
 * accepted, the name of the admin who accepted it (acceptedBy); other money carries the name of the admin who recorded it, as the ledger.
 */
export const adminWaitingMoney = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const S = `societies/${sid}`, alone = isAlone(admin);
  const [marked, waiting, boss] = await Promise.all([
    pendingMarks(sid),
    ledger.allData(db().collection(`${S}/others`).where('status', '==', 'to-check'), 'no', 'other money'),
    robotFor(sid),
  ]);
  // 2.92.6: each mark's step (banked.js seenStep: accept, confirm, or one for a payment still waiting for a check), who accepted it
  // (an admin's name), and why this admin cannot take that step (block: they accepted it, Claude works for them, or their own membership).
  const bosses = [String((boss && boss.email) || '')].filter(Boolean);
  const seen = marked
    .map((p) => {
      const step = seenStep(p), block = seenStepBlock(p, admin, step, { bosses }), acc = p.seenOnStatement.accepted;
      return { no: p.no, bp: p.bp || '', amount: Number(p.amount || 0), paidOn: String(p.paidOn || ''), method: p.method || '', status: p.status,
        from: String(p.seenOnStatement.from || ''), to: String(p.seenOnStatement.to || ''), step, ...(acc ? { acceptedBy: String(acc.by || '') } : {}),
        ...(block ? { block, mine: true } : {}) };
    })
    .sort((a, b) => (a.no < b.no ? -1 : 1));
  const others = waiting.filter((o) => o && o.status === 'to-check')
    .map((o) => { const own = rules.sameAdmin(admin.email, o.recordedByEmail); return { ...otherRow(o), mine: own && !alone, ...(own && alone ? { own: true } : {}) }; })
    .sort((a, b) => (a.no < b.no ? -1 : 1));
  return { ok: true, seen, others, counts: { seen: seen.filter((x) => !x.mine).length, others: others.filter((o) => !o.mine).length, mine: others.filter((o) => o.mine).length + seen.filter((x) => x.mine).length } };
});

/**
 * 2.72.3: a full admin decides one of Claude's "seen in the bank" marks, after looking at the bank statement. seen: true = "Yes,
 * seen in the bank" (the mark keeps Claude's dates and gets ok: { by, email, at }; from then on it counts, for the payout cap too);
 * false = "Not seen" (the mark is taken off and seenNot kept, so Claude does not mark it again; a person still can). Any full admin
 * (Claude is not an admin); Claude itself is refused (asAdmin without robot). Logged either way. Nothing about the money changes.
 * 2.92.6 (the owner's decision of 26 Dec 2026: "Claude's seen marks need a second admin"): on a CONFIRMED payment, Yes is two steps,
 * like Claude's proposals: { seen: true, step: 'accept' } by one full admin (mark.accepted), then { seen: true, step: 'confirm' } by a
 * different full admin (mark.ok; only this makes it count). The rules are banked.js seenStepBlock: never their own membership; who
 * accepted, and the admin Claude works for, never confirm. "Not seen" and a mark on a payment still waiting for a check (to-check): one
 * full admin, as before.
 * 2.92.9 (the owner's decision of 26 Dec 2026: "seen marks always need a second admin"): "Super admin confirms alone" never lifts those
 * rules (alone.js ALONE_NOT), so a mark is never confirmed alone. Marks a super admin confirmed alone in 2.92.6 keep ok.alone and count.
 * 2.93.3: Yes on several at once: { nos: [P numbers], seen: true, step: 'accept' | 'confirm' } -> { results: [{ no, ok, step } or { no, ok:
 * false, error, harmless? }], done, stoppedForTime?, remaining? }. Each payment is its own save by the same rules (decideMark) with its own
 * log line; one refused does not stop the others. At most SEEN_MANY a call. "Not seen", and a payment still waiting for a check: one at a time.
 */
export const adminSeenDecide = onCall(async (req) => {
  const { sid, no, nos, seen, step } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (nos != null) return decideMarks(sid, admin, { no, nos, seen, step });
  if (!PAY_NO.test(String(no || ''))) fail('Unknown payment.');
  if (typeof seen !== 'boolean') fail('Say whether it is in the bank.');
  // 2.92.6: on a confirmed payment, Yes is two steps (step 'accept', then 'confirm' by a different full admin; banked.js seenStepBlock).
  const want = !seen ? 'no' : step === 'confirm' ? 'confirm' : step === 'accept' ? 'accept' : '';
  const res = await decideMark(sid, admin, no, want, seen ? await bossesOf(sid) : []);
  return { ok: true, no, seen, step: res.did, counts: res.did === 'confirmed', from: res.m.from || '', to: res.m.to || '' };
});

const PAY_NO = /^P-\d{4,6}$/;
/** The admins Claude works for (emails): they never confirm its marks. */
const bossesOf = async (sid) => [String(((await robotFor(sid)) || {}).email || '')].filter(Boolean);
/**
 * 2.93.3: the most marks one call decides. Confirm is 10, as Confirm of what changes money in Approvals: a confirmed mark makes the
 * payment count as in the bank, so a family may be paid more (the payout cap, banked.js).
 */
export const SEEN_MANY = Object.freeze({ accept: 25, confirm: 10 });

/** Several marks, one after another (adminSeenDecide with nos). */
async function decideMarks(sid, admin, { no, nos, seen, step }) {
  if (no != null) fail('Send one payment or a list, not both.');
  if (seen !== true) fail('Not seen is one payment at a time: open its row.');
  if (!Object.hasOwn(SEEN_MANY, String(step))) fail('Say which step: accept or confirm.');
  const list = [...new Set((Array.isArray(nos) ? nos : []).map(String))];
  if (!list.length) fail('Tick at least one payment.');
  if (!list.every((n) => PAY_NO.test(n))) fail('Unknown payment.');
  if (list.length > SEEN_MANY[step]) fail(`At most ${SEEN_MANY[step]} at a time. Untick some and tap again for the rest.`);
  const budget = (typeof env.timeBudget === 'function' ? env.timeBudget : timeBudget)();
  const bosses = await bossesOf(sid), results = [], remaining = [];
  for (const n of list) {
    if (!budget.more()) { remaining.push(n); continue; }
    try { results.push({ no: n, ok: true, step: (await decideMark(sid, admin, n, step, bosses, { many: true })).did }); } catch (e) {
      const error = String((e && e.message) || e).slice(0, 300);
      results.push({ no: n, ok: false, error, ...(harmless(error) ? { harmless: true } : {}) });
    }
    budget.row();
  }
  return { ok: true, results, done: results.filter((r) => r.ok).length, ...(remaining.length ? { stoppedForTime: true, remaining } : {}) };
}

/**
 * One mark, in one save with its log line. want: 'no', 'accept', 'confirm' or '' (Yes without a step: only a payment still waiting for a
 * check). many: one of several, where a payment still waiting for a check is refused (its Yes is one step, and it is opened first).
 * Returns { m: the mark as it was, did: 'no' | 'accepted' | 'confirmed' }, or throws why not.
 */
async function decideMark(sid, admin, no, want, bosses, { many = false } = {}) {
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  return db().runTransaction(async (tx) => {
    const cur = await tx.get(ref);
    const p = cur.exists ? cur.data() : null;
    if (!p || !['confirmed', 'to-check'].includes(p.status)) fail(`${no} is not waiting or confirmed now.`);
    const now = seenStep({ ...p, no });
    if (many && now === 'one') fail(`${no} is still waiting for a check. Open its row to say Yes.`);
    const bad = seenStepBlock({ ...p, no }, admin, want || (now === 'one' ? 'one' : now === 'confirm' ? 'confirm-missing' : 'accept-missing'), { bosses });
    if (bad) fail(bad);
    const m = p.seenOnStatement, at = new Date(), who = { by: admin.name, email: admin.email, at };
    const where = `${no}, statement ${m.from || '?'} to ${m.to || '?'}`;
    if (want === 'no') {
      tx.update(ref, { seenOnStatement: null, seenNot: { ...who, from: m.from || '', to: m.to || '' } });
      await log(sid, admin, "Claude's mark taken off: not seen in the bank", where, tx);
      return { m, did: 'no' };
    }
    if (now === 'accept') {
      tx.update(ref, { seenOnStatement: { ...m, accepted: who } });
      await log(sid, admin, "Accepted Claude's mark: seen in the bank", `${where}. A different full admin confirms it`, tx);
      return { m, did: 'accepted' };
    }
    // Confirmed (two admins), or one admin on a payment still waiting for a check. 2.92.9: never alone (banked.js seenStepBlock).
    tx.update(ref, { seenOnStatement: { ...m, ok: who } });
    const acc = m.accepted && m.accepted.email ? `, accepted by ${m.accepted.by || 'an admin'}` : '';
    await log(sid, admin, "Confirmed Claude's mark: seen in the bank", `${where}${acc}`, tx);
    return { m, did: 'confirmed' };
  });
}

/**
 * Save statement lines (or app payments, key "pay-P-…") as dealt with, so the money check does not show them again.
 * lines: [{ key, d, desc, amount, payNos, bp, note, reason }]. A note only: nothing about the money changes. undo: remove one key.
 * Claude (the robot) may save lines too, but never undo one and never overwrite a line already saved (those are skipped).
 * 2.31.0: a line Claude saves without a payment needs a reason from a fixed list (robotlines.js, reason: the code), kept as
 * reasonCode with its words as the note; the nightly money check lists every such line until a person saves it themselves.
 * 2.48.0: a line tied to payments worth more than the bank shows is not saved and comes back in over (linetotals.js). A person can
 * send rest, saying where the rest came in; Claude cannot (it sends every line of the payment together).
 * 2.72.0 (auto-linking): a person's bank line with payments (the money check's "Save this check" and "Yes, this is it") is no longer
 * tied with one tap. It goes through the same tiers as Bank vs app (adminbankgap.js routeChecked): a certain tie is made by the app,
 * anything else waits in the likely list for two admins. Notes (no payment) and app payments ("pay-P-…") are saved as before.
 * 2.72.1 (the owner: "make claude suggest only"): Claude never ties a bank line here either. Its lines with payments are kept as its
 * suggestions in the likely list ("Suggested by Claude", with its reason why: routeChecked), for one admin to tick and a different full
 * admin to approve; nothing is tied, not even a certain line (the app ties those itself). Claude may not name a payment on an app
 * payment's line ("pay-P-…"): that would count the payment as seen in the bank. Its notes (no payment, a reason from the list) are
 * saved as before: they move no money and the nightly money check lists each one for a person.
 * 2.92.4 (one statement, one list; the review of #362): only notes. A person never names a payment here any more ("Save this check"
 * is gone: ties are made in This statement, two admins), nobody names one on an app payment's line, a note never writes over a tie, a
 * booking or a link, and undo takes off a pure note only (banklines.js pureNote); anything else is "Use Put back (two admins)".
 */
export const adminSettleLines = onCall(async (req) => {
  const { sid, lines, undo } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  const KEY = /^(L[0-9a-f]{16}|pay-P-\d{4,6})$/;
  if (undo && admin.robot) throw new HttpsError('permission-denied', 'Claude (the robot) cannot do this. A person must do it in the app.');
  // 2.92.4 (the review of #362): one admin takes off a note only ("Take the note off"). A tie (a payment on it), a booked line, a cash
  // batch, other money, a hand tie or a seen mark is refused: Put back (two admins) or its own undo is the way. In a transaction, so a
  // tie made at the same moment is never deleted.
  if (undo) {
    if (!KEY.test(String(undo))) fail('Unknown line.');
    const ref = db().doc(`societies/${sid}/statementLines/${undo}`);
    const was = await db().runTransaction(async (tx) => {
      const s = await tx.get(ref);
      if (!s.exists) return 'gone';
      if (!pureNote(s.data())) return 'tied';
      tx.delete(ref);
      return 'ok';
    });
    if (was === 'gone') fail('There is no note on this line any more.');
    if (was === 'tied') fail(NOT_A_NOTE);
    await log(sid, admin, 'Money check: line back on the list', String(undo));
    return { ok: true, removed: 1 };
  }
  const list = Array.isArray(lines) ? lines : [];
  if (!list.length || list.length > 600) fail('Choose up to 600 lines.');
  const clean = list.map((l) => ({
    key: String(l.key || ''), d: rules.validPastDate(String(l.d || ''), 2020) ? String(l.d) : '', desc: String(l.desc || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    amount: Math.round(Number(l.amount || 0) * 100) / 100, payNos: (Array.isArray(l.payNos) ? l.payNos : []).map(String).filter((n) => /^P-\d{4,6}$/.test(n)).slice(0, 5),
    bp: /^BP-\d{4}$/.test(String(l.bp || '')) ? String(l.bp) : '', note: String(l.note || '').replace(/\s+/g, ' ').trim().slice(0, 160),
    ...(admin.robot && !(Array.isArray(l.payNos) && l.payNos.length) ? { reasonCode: robotLineReason(l.reason) } : {}),
    ...(admin.robot && Array.isArray(l.payNos) && l.payNos.length && l.why != null ? { why: String(l.why).slice(0, 400) } : {}), // checked in routeChecked (cleanWhy)
    ...(!admin.robot && String(l.rest || '').trim().length >= 10 ? { rest: String(l.rest).replace(/\s+/g, ' ').trim().slice(0, 160) } : {}),
  }));
  if (!clean.every((l) => KEY.test(l.key))) fail('Unknown line.');
  // 2.92.4 (the review of #362): a payment on an app payment's line ("pay-P-…") would count as bank proof (banked.js bankLineNos):
  // refused for everyone, as it already was for Claude. And since "Save this check" was removed, a person never names a payment here at
  // all: a bank line is tied in Bank and fixes, This statement, where a different full admin approves (adminTieAsk). Claude may still
  // send its matches, which are only ever suggestions (routeChecked).
  const pk = clean.filter((l) => l.payNos.length && !l.key.startsWith('L'));
  if (pk.length) fail(`A payment cannot be named on an app payment's line (${pk.slice(0, 5).map((l) => l.key).join(', ')}): that would count it as seen in the bank. Nothing was saved.`);
  if (!admin.robot && clean.some((l) => l.payNos.length)) fail('Tie a bank line to a payment in Bank and app, This statement: a different full admin approves it. Nothing was saved.');
  // 2.31.0: Claude says why with a reason from the list (its words become the note, with Claude's own note after them).
  if (admin.robot) {
    const bad = clean.filter((l) => !l.payNos.length && !l.reasonCode);
    if (bad.length) fail(`Claude must give a reason from the list for a line without a payment (${bad.slice(0, 5).map((l) => l.key).join(', ')}): ${Object.keys(ROBOT_LINE_REASONS).join(', ')}.`);
    clean.forEach((l) => { if (l.reasonCode) l.note = `${ROBOT_LINE_REASONS[l.reasonCode]}${l.note ? ` · ${l.note}` : ''}`.slice(0, 160); });
  }
  if (clean.some((l) => !l.payNos.length && l.note.length < 3)) fail('Say what the line is, for example "BP-… extra R125, kept by the fund".');
  let saved = 0, skipped = 0, over = [], routed = null;
  const tiedKeys = []; // a person's note on a line that is more than a note: not saved
  // Every bank line with payments (a person's or Claude's) goes through the tiers; for Claude that means a suggestion only.
  if (clean.some((l) => l.payNos.length && l.key.startsWith('L'))) {
    const go = clean.filter((l) => l.payNos.length && l.key.startsWith('L'));
    routed = await routeChecked(sid, admin, go.map((l) => ({ key: l.key, payNos: l.payNos, ...(admin.robot ? { why: l.why } : {}) })));
    over = routed.over;
    for (let i = clean.length - 1; i >= 0; i -= 1) if (go.includes(clean[i])) clean.splice(i, 1);
  }
  const tiers = routed ? { tied: routed.tied, suggested: routed.suggested, already: routed.already, busy: routed.busy, notSaved: routed.notSaved.length,
    ...(routed.kept ? { kept: routed.kept } : {}), ...(routed.refused.length ? { refused: routed.refused } : {}) } : {};
  if (!clean.length) return { ok: true, saved: 0, ...tiers, ...(over.length ? { over } : {}) };
  // Left now: notes (no payment) and a person's app payment lines ("pay-P-…"). Bank lines with payments were checked against what
  // the bank shows in routeChecked (linetotals.js), so nothing here can tie a line to more money than it holds.
  for (let i = 0; i < clean.length; i += 20) {
    const done = await Promise.all(clean.slice(i, i + 20).map(async (l) => {
      const ref = db().doc(`societies/${sid}/statementLines/${l.key}`);
      const row = { ...l, by: admin.name, byEmail: admin.email, at: new Date(), ...(admin.robot ? { robot: true } : {}) };
      // 2.92.4 (the review of #362): a person's note replaces only a note (pureNote); a line that is tied, booked or linked is never
      // written over (refused below, with the others saved). Claude never writes over anything (as before).
      return db().runTransaction(async (tx) => {
        const s = await tx.get(ref);
        if (s.exists && (admin.robot || !pureNote(s.data()))) return admin.robot ? 0 : -1;
        tx.set(ref, row); return 1;
      });
    }));
    saved += done.filter((n) => n === 1).length;
    tiedKeys.push(...clean.slice(i, i + 20).filter((l, j) => done[j] === -1).map((l) => l.key));
  }
  if (tiedKeys.length && !saved) fail(`${NOT_A_NOTE} (${tiedKeys.slice(0, 5).join(', ')})`);
  skipped = clean.length - saved - tiedKeys.length;
  const notes = clean.filter((l) => l.note);
  await log(sid, admin, 'Money check: lines dealt with', `${saved} line(s)${skipped ? `, ${skipped} already saved` : ''}${notes.length === 1 ? `: ${rand(notes[0].amount)} ${notes[0].desc}: ${notes[0].note}` : ''}`);
  return { ok: true, saved, ...tiers, ...(skipped ? { skipped } : {}), ...(over.length ? { over } : {}), ...(tiedKeys.length ? { notNotes: tiedKeys } : {}) };
});

/* ---------------- the money ledger ---------------- */

const entryRow = (e) => ({ id: e.id, dir: e.dir, kind: e.kind, amount: Number(e.amount || 0), day: e.day || day(e.at), ref: e.ref || '', bp: e.bp || '',
  method: e.method || '', parts: e.parts || null, note: e.note || '', by: e.by || '', recordedBy: e.recordedBy || '', ...(e.dayWas ? { dayWas: e.dayWas } : {}), ...(e.undo ? { undo: true } : {}),
  ...(ledger.takesBack(e) ? { of: ledger.takesBack(e) } : {}) }); // 2.106.0: the entry this one takes back, so the page shows the two together
const otherRow = (o) => ({ no: o.no, dir: o.dir, amount: Number(o.amount || 0), day: o.day, reason: o.reason || '', bankRef: o.bankRef || '', status: o.status,
  recordedBy: o.recordedBy || '', mine: false, decidedBy: o.decidedBy || '', note: o.note || '' });

/** Every ledger entry (newest first), the totals and balance, a check against payments and requests, and other money waiting for a second admin. */
export const adminLedger = onCall(async (req) => {
  const { sid } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const [pays, reqs, members, others, entries, bookings] = await Promise.all([
    // Every payment, not only confirmed ones: an undone payment keeps its entries, and so do the earlier rounds of a re-opened one.
    kept(sid, 'payments', 'no'), kept(sid, 'requests', 'no'), kept(sid, 'members', 'bp'), kept(sid, 'others', 'no'),
    kept(sid, 'ledger', 'id'), // 2.30.0: every entry, page by page (before, the first 5,000 only, and the page did not say so)
    kept(sid, 'outBookings', 'id'), // 2.41.0: money out booked from the bank statement
  ]);
  const held = ledger.cents(members.reduce((t, m) => t + Math.max(0, Number(m.credit || 0)), 0));
  // 2.55.8: members' money kept for Help to finish (earlyrules.js) is held for them too, apart from money paid ahead.
  const early = ledger.cents(members.reduce((t, m) => t + earlyLeft(m), 0));
  // 2.31.0: an entry whose paid date was corrected shows on its new day (the correction is its own R0 entry; nothing is edited).
  // 2.91.1: a confirmed other money entry that can be undone (otherundo.js) has its Undo button on the page (canUndo).
  const othersBy = new Map(others.map((o) => [o.no, o])), undoable = (r) => r.kind === 'other' && !r.undo && !undoOtherBlock(othersBy.get(r.ref), r);
  const rows = ledger.withCorrections(entries).map(entryRow).map((r) => (undoable(r) ? { ...r, canUndo: true } : r)).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.id < b.id ? 1 : -1));
  return {
    totals: ledger.ledgerTotals(entries), held, early, check: ledger.ledgerCheck(entries, pays, reqs, { others, members, bookings }), complete: true,
    entries: rows,
    // 2.89.0: mine: they recorded it, so another admin confirms; own: they recorded it and confirm it alone (alone.js).
    waiting: others.filter((o) => o.status === 'to-check').map((o) => { const own = rules.sameAdmin(admin.email, o.recordedByEmail), alone = isAlone(admin); return { ...otherRow(o), mine: own && !alone, ...(own && alone ? { own: true } : {}) }; })
      .sort((a, b) => (a.no < b.no ? -1 : 1)),
    rejected: others.filter((o) => o.status === 'rejected').map(otherRow).sort((a, b) => (a.no < b.no ? 1 : -1)).slice(0, 20),
  };
});

/** Record other money in or out of the fund (a cost, bank charges, a correction). A different full admin must confirm it before it counts. */
export const adminOtherAdd = onCall(async (req) => {
  const { sid, dir, amount, day: on, reason, bankRef } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!['in', 'out'].includes(dir)) fail('Choose money in or money out.');
  // 2.30.0: to the cent (bank charges are often R7.50); before, whole rands only.
  const amt = ledger.cents(amount);
  if (!(amt >= 0.01 && amt <= 100000) || Math.abs(Number(amount) - amt) > 1e-9) fail('Type the amount in rands and cents, from R0.01 to R100,000.');
  if (!rules.validPastDate(String(on || ''), 2020)) fail('Please check the date.');
  const why = String(reason || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (why.length < 3) fail('Say what the money was for, for example "Admin costs".');
  const ref = String(bankRef || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (ref.length < 2) fail('Type the reference on the bank statement.');
  const booked = bookedAs(dir, amt, on, dir === 'in' ? await inOthers(sid) : []);
  if (booked) fail(booked);
  const no = await nextNo(sid, 'nextOther', 'M-');
  await db().doc(`societies/${sid}/others/${no}`).create({ no, dir, amount: amt, day: on, reason: why, bankRef: ref, status: 'to-check',
    recordedBy: admin.name, recordedByEmail: admin.email, at: new Date() });
  await log(sid, admin, dir === 'out' ? 'Recorded money out' : 'Recorded money in', `${no} ${rand(amt)} ${why} (${ref}), waiting for a second admin`);
  return { no };
});

/** Other money in (2.93.0: to see whether Money out already booked the same money from its bank line, moneyin.js bookedAs). */
const inOthers = (sid) => ledger.allData(db().collection(`societies/${sid}/others`).where('dir', '==', 'in'), 'no', 'other money');

/** A different full admin confirms other money (it then goes into the ledger) or turns it down. 2.89.0: or a super admin alone (alone.js), kept as alone. */
export const adminOtherDecide = onCall(async (req) => {
  const { sid, no, decision, note } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!['confirmed', 'rejected'].includes(decision)) fail('Choose Confirm or Not accepted.');
  if (!/^M-\d{4,6}$/.test(String(no || ''))) fail('Unknown entry.');
  const why = String(note || '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (decision === 'rejected' && why.length < 3) fail('Say why it is not accepted.');
  const ref = db().doc(`societies/${sid}/others/${no}`);
  const inList = decision === 'confirmed' ? await inOthers(sid) : []; // 2.93.0: read before the save (a booking adds one, never takes one away)
  const o = await db().runTransaction(async (tx) => {
    const cur = (await tx.get(ref)).data();
    if (!cur) fail('Entry not found.');
    if (cur.status !== 'to-check') fail('Another admin already dealt with this entry.');
    const own = rules.sameAdmin(admin.email, cur.recordedByEmail);
    if (own && !isAlone(admin)) fail('You recorded this yourself. A different admin must confirm it.');
    if (decision === 'confirmed') { const booked = bookedAs(cur.dir, cur.amount, cur.day, inList); if (booked) fail(`${no}: ${booked} Turn ${no} down instead.`); }
    tx.update(ref, { status: decision, decidedBy: admin.name, decidedByEmail: admin.email, decidedAt: new Date(), note: why, ...(own && decision === 'confirmed' ? { alone: aloneMark(admin) } : {}) });
    if (decision === 'confirmed') tx.create(ledger.ledgerRef(sid, ledger.otherEntryId(no)), ledger.otherEntry(cur, { by: admin.name, byEmail: admin.email, at: new Date() }));
    log(sid, admin, decision === 'confirmed' ? 'Confirmed money ' + cur.dir : 'Did not accept money ' + cur.dir, `${no} ${rand(cur.amount)} ${cur.reason}${why ? ': ' + why : ''}${own && decision === 'confirmed' ? ` · ${ALONE_WORDS}` : ''}`, tx);
    return cur;
  });
  return { ok: true, no: o.no };
});

// 2.91.8: adminLedgerCredits (the one-off "Money added as credit", run on 1 Dec 2026; its button went in 2.32.0) is gone. The
// crd-… entries it made stay in the ledger and are read as before (ledger.creditEntryId, isCreditMoneyIn).

/**
 * Owners, once: put the money from before the ledger into it (confirmed payments and paid requests that have no entry yet).
 * With dry: true nothing is saved; it only says what would be added. Entries are created, never overwritten, so running it again adds nothing.
 */
export const adminLedgerBackfill = onCall(async (req) => {
  const { sid, dry } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!(society.owners || []).includes(admin.email)) throw new HttpsError('permission-denied', 'Only the society owner can do this.');
  // Payments and requests first, then the ledger: anything confirmed after the first read already has its entry.
  const [pays, reqs, calls] = await Promise.all([
    all(sid, 'payments', 'no', (q) => q.where('status', '==', 'confirmed')),
    all(sid, 'requests', 'no', (q) => q.where('status', '==', 'paid')),
    all(sid, 'calls', 'id'),
  ]);
  const have = new Set((await all(sid, 'ledger', 'id')).map((e) => e.id));
  const callAmounts = Object.fromEntries(calls.map((c) => [c.id, Number(c.amount || society.levy || 0)]));
  const add = [], skipped = [];
  for (const p of pays) {
    const id = ledger.payEntryId(p.no, ledger.payRound(p));
    if (!have.has(id)) add.push(ledger.paymentEntry(p, society, callAmounts, { by: p.decidedBy || '', byEmail: p.decidedByEmail || '', at: p.decidedAt || p.receivedAt || new Date(`${p.paidOn}T10:00:00Z`) }));
  }
  for (const r of reqs) {
    // 2.20.0: a request paid in parts already has an entry for every part, made when each part was paid.
    if (Array.isArray(r.parts) && r.parts.length) continue;
    const id = ledger.payoutEntryId(r.no);
    if (have.has(id)) continue;
    if (!(Number(r.paidAmount) > 0)) { skipped.push(r.no); continue; }
    add.push(ledger.payoutEntry(r, { amount: r.paidAmount, bankRef: r.bankRef, by: r.paidBy || '', byEmail: r.paidByEmail || '', at: r.paidAt || r.updatedAt || new Date() }));
  }
  const totals = ledger.ledgerTotals(add);
  if (!dry) {
    for (let i = 0; i < add.length; i += 100) {
      const b = db().batch();
      add.slice(i, i + 100).forEach((e) => b.create(ledger.ledgerRef(sid, e.id), e));
      await b.commit();
    }
    await log(sid, admin, 'Added earlier money to the ledger', `${add.length} entries: in ${rand(totals.in)}, out ${rand(totals.out)}${skipped.length ? `; paid requests without an amount: ${skipped.join(', ')}` : ''}`);
  }
  return { dry: !!dry, added: add.length, payments: add.filter((e) => e.kind === 'payment').length, payouts: add.filter((e) => e.kind === 'payout').length, totals, skipped };
});
