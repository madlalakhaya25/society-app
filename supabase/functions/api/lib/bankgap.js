// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app at a glance: the gap between the bank and the app over one saved statement, explained in plain groups, each
// with one thing to do. Before, three different "bank against the app" numbers were shown (the money check page, "since cover
// started" and the nightly check) and none of them added up to the gap. Here it is exact, by construction, to the cent:
//   bank change − app change = Σ of the groups
// where the bank change is the closing less the opening balance (the saved lines add up to it exactly: banklines.cleanStatement),
// the app change is every ledger entry dated inside the statement (in less out, a corrected paid date counted on its new day), and
// every bank line and every one of those entries is in exactly one group. A bank line and the entries tied to it (a statement line
// or deposit with the payment's number, a money-out booking, a payout or other money it is, a credit a line proves) are one bundle;
// a bundle adds bank − app to its group, so an exact tie adds nothing. The same function feeds the nightly check "The ledger matches
// the last bank statement" (nightcheck.js), so the screen and the night check always agree. Pure: it only reads what it is given.
// 2.58.0 (R2, fix buttons inside every group, web/admin/bankfix.js): a line split across members or several lines grouped into one
// payment (statementLines, how split/group) whose payments wait for a check is "waiting"; a line parked with a note (bankLines.park,
// payer not known yet) is explained as parked; a correction of other money out (ledger otherFix) is bundled with the money it
// corrects and, for a corrected amount, with the bank line it was matched to. Still exact: every item is in one bundle, as before.
// 2.99.2: a bank line whose payment was undone as a copy of payment X (undoneline.js) is X's money. While X has no bank line it is a
// likely tie to X (two admins, never the app); any other time its row under "Undone" says what is true, and Bring it back, which would
// count the money twice, is not offered. Only the group and the words of such a line change, never an amount: the sum is the same.
// 2.100.0: a cash deposit fee in the ledger (cashfees.js, kind cashFee) carries its bank line and is always in that line's bundle, so the
// line is explained and the fee is never "In the app, not seen in the bank". A line with only its fee on the app's side (its tie was put
// back) is read as a line with nothing: it can be matched and tied again.
// 2.101.0: a joining fees group (joinfees.js): its deposits and joining fees in this statement are one bundle, one row, under its own title.
// While they do not cover each other it is something to do, also when the cash deposit fees happen to hide it (R0 apart).
// 2.103.0: both sides of the difference (sides). Money the bank has more and money the app has more used to be taken off each other, so
// R1,000 each way read as R0. They are added up apart, row by row, over the groups with something to do; a line and the payment it is
// matched with (certain, likely) count as one. Always: bankMore − appMore + explained = apart.
// 2.105.0: money out that only corrects payments counted too high, paired with them by two admins (paircorrection.js), is one bundle with
// them: R0 together, or explained when a part is in another statement. Only while the pair is exact to the cent (pairsOf); otherwise both
// sides show as before. And a payment undone after the statement is not money to look for any more, only
// timing; the bank line it was tied to, if any, shows by itself under "Undone" (goneLater).
// 2.126.2 (the owner's decision of 1 January 2027): a contribution counted up to R5 above its bank line (R75 for R70) is accepted as paid
// in full: explained, in a group of its own ("short"), and on neither side. acceptedShort below says exactly when.
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { cents, rands, pureNote } from './banklines.js';
import { tieMatch, payRow, whoOf } from './tiematch.js';
import { payoutsOf, payoutFor, otherFor, inLedger, refundsOf, bookedBy, othersAfterFixes, pinnedOther } from './moneyout.js';
import { lineRest } from './bankexplain.js';
import { isCash } from './banked.js';
import { isDepositMethod } from './depositmatch.js';
import { isCashDeposit, lineFee } from './topup.js'; // 2.103.0: one test for a cash deposit and its fee
import { copyLines, sameMoneyAs } from './undoneline.js';
import { groupsOf, sumWords, overWords } from './joinfees.js';
import { pairsOf } from './paircorrection.js';
import { pairedWords } from './pairwords.js';

/** Within this many days, a paid date that differs from the bank date is only timing. */
export const TIMING_DAYS = 3;
/** A deposit may hold this much more than its payments per line: the cash deposit fee (R5) the member added, kept by the society (the owner, 24 Dec 2026). */
export const SPARE_CENTS = 500;
const DAY = 864e5;
const apart = (a, b) => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / DAY);

/**
 * The groups, in the order the screen shows them: [id, title, fix (true: something to do) or explained, what to do]. The button of
 * each group (web/admin/bankgap.js) opens the existing fix for it (R1); the fix kinds and their two-admin rules are unchanged.
 */
export const GROUPS = Object.freeze([
  ['waiting', 'In the bank, waiting for your check', true, 'These payments are in the bank. Confirm them in To do, Payments to check.'],
  ['certain', 'In the app, bank line found (certain)', true, 'The app can tie these itself: the same amount, the BP number and the dates agree, and nothing else fits.'],
  ['likely', 'In the app, bank line likely', true, 'Tick the ones that are right and tap Tie all. A different full admin approves them in one tap.'],
  ['unrecorded', 'In the bank, member known, not recorded', true, 'Money a member paid that is not in the app. Record it for the member, split one line across members, or make one payment of up to 4 lines. A different admin confirms it.'],
  ['unknown', 'In the bank, payer not known', true, 'Find who paid (the reference, the payer list, the slips). Then record it, or split it across members. Not known yet? Park it with a note.'],
  ['notSeen', 'In the app, not seen in the bank', true, 'Confirmed money with no bank line in this statement. Look at the slip, or ask the member for it.'],
  ['joinFees', 'Joining fees group, still to sort out', true, 'Which deposit is whose is not known, but the two sides do not agree. Ask the members in the group for a slip, or ask the admin who recorded it. When you find an owner, take that deposit and that payment out of the group and tie them.'],
  ['undone', 'Undone, but its money is in the bank', true, 'The payment was undone, but the bank shows its money. A super admin taps Bring it back; a different full admin approves. If it was undone as a copy, its money is the other payment\'s: never bring back the copy.'],
  ['outBank', 'Money out in the bank, not in the app', true, 'Costs and bank charges not in the ledger yet. Book them in Fix the money, Money out.'],
  ['outApp', 'Money out in the app, not in the bank', true, 'Recorded twice: Reject it. The wrong amount: Correct it to the bank line. A different full admin approves; the first entry stays.'],
  ['differs', 'Tied, but the amounts differ', true, "A bank line is tied to payments of another amount. Check the payment, or put the line back. On a transfer a few rand more is the member's own money: tap Put the amount right to top it up."],
  ['dateFar', 'Paid date far from the bank date', true, 'More than 3 days apart. Check the paid date on the slip. If it is wrong, a super admin sets it to the bank date here.'],
  ['notSaved', 'Bank lines not saved for this statement', true, 'Upload the statement again in Bank vs app, so every line is kept.'],
  ['app', 'Tied by the app', false, 'Same amount, BP number and dates, and nothing else fits. If one is wrong, tap Put back.'],
  ['timing', 'Bank date in another statement', false, 'Timing only: the paid date and the bank date are 3 days or less apart, in different statements.'],
  ['spare', 'A few rand more on a deposit', false, 'Up to R5 more than the payment on a cash or ATM deposit: the cash deposit fee (R5, kept by the society). No top-up for it.'],
  ['short', 'A few rand less, accepted as paid in full', false, 'The bank has up to R5 less than the payment, and it is accepted as paid in full, so there is nothing to fix.'],
  ['fees', 'Bank charges on deposits', false, "The bank's fee on a cash deposit, taken from the money the member paid."],
  ['joinDone', 'Joining fees group, all covered', false, 'Two admins grouped these deposits with these joining fees. Which is whose is not known. It is not proof that one payment is in the bank.'],
  ['paired', 'Corrections with their payments', false, 'Money out that only puts right payments, or money added by hand, counted too high. Two admins paired them, so the two cancel out. No money left the bank.'],
  ['noted', 'Dealt with by an admin (note kept)', false, 'An admin saved a note on these lines.'],
  ['parked', 'Parked: payer not known yet', false, 'An admin parked these with a note: who it might be and who was asked. No member is chosen and no money moves. Unpark one when you know who paid.'],
]);
const GROUP = new Map(GROUPS.map((g) => [g[0], g]));
export const FIX_GROUPS = GROUPS.filter((g) => g[2]).map((g) => g[0]);

/**
 * 2.126.2 (the owner's decision of 1 January 2027): may a tied bundle with less in the bank be called explained (pure)? net: bank less
 * app, in cents; payOf: a payment by its number. This takes money off the "to fix" side, so only when all of it holds:
 *   - R5 or less short for the whole bundle, never for each line or payment (rules.js ROUND is the same R5);
 *   - the bank side is money-in lines only, with no bank fee;
 *   - the app side is confirmed payments only, coming in, each all of it for contributions (the ledger's parts). Nothing of it became money
 *     paid ahead (help to finish and early help are booked there too), a round-up or the boost pot, then or later (applied: a stopped
 *     contribution is money paid ahead afterwards, and the ledger line stays as it was), and nothing it was for is still short.
 *   - confirmed before 19 December 2026 (SHORT_UNTIL). From that day (2.30.0, rules.js SHORT_OK is 0) R70 pays R70 and R5 stays owed, so a
 *     payment confirmed since then for more than its bank line is a mistake to look at, never an old allowance.
 * Never the joining fee: the allowance was for contributions only. Only this list is changed, not what a payment pays.
 */
const SHORT_UNTIL = Date.parse('2026-12-19T00:00:00+02:00');
const confirmedAt = (p) => { const v = p.decidedAt; return !v ? NaN : typeof v.toMillis === 'function' ? v.toMillis() : Date.parse(v.$date || v); };
export function acceptedShort(b, net, payOf) {
  const none = (v) => Math.abs(cents(v)) === 0;
  const contribution = ({ amt, e }) => {
    const p = e.kind === 'payment' && e.dir !== 'out' && amt > 0 ? payOf.get(e.ref) : null, t = e.parts;
    if (!p || p.status !== 'confirmed' || !(confirmedAt(p) < SHORT_UNTIL) || !t || cents(t.contrib) !== amt || ![t.reg, t.ahead, t.extra].every(none)) return false;
    const a = p.applied, now = (a && a.parts) || {};
    return !a || (none(a.credit) && none(now.ahead) && none(now.extra) && Object.values(a.short || {}).every(none));
  };
  return net < 0 && -net <= SPARE_CENTS && !b.f.wait && !b.f.undone && b.bank.length > 0 && b.app.length > 0
    && b.bank.every((x) => !x.fee && x.amt > 0) && b.app.every(contribution);
}

/** A tiny union-find over item ids. */
function sets() {
  const up = new Map();
  const find = (x) => { let r = x; while (up.has(r) && up.get(r) !== r) r = up.get(r); let y = x; while (y !== r) { const n = up.get(y); up.set(y, r); y = n; } return r; };
  return { add: (x) => { if (!up.has(x)) up.set(x, x); }, join: (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) up.set(ra, rb); }, find, has: (x) => up.has(x) };
}

/**
 * The gap for one statement (pure).
 *   statement:  { id, from, to, opening, closing }
 *   lines:      its saved bank lines [{ key, d, desc, in, out, fee, bal }] (missing ones show as "Bank lines not saved")
 *   entries:    every ledger entry; payments: every payment (any status); requests, others: every one
 *   ties:       every statementLines doc ({ key, payNos, note, how, robot })
 *   deposits:   every deposit; depositKey: Map(deposit id => line key) (banklines.depositKeys)
 *   outLines:   every saved money-out line (bankOut, with booked), so a group of lines booked as one entry is the same in every statement
 *   members:    with creditLog, for a credit a line proves (bankexplain.lineRest); payers, people: for the matching (tiematch.js)
 *   noAuto:     line keys an admin put back (never certain again)
 *   memory:     the payer memory (payers.memoryMap, 2.59.0), for the matching only
 * Returns { id, from, to, opening, closing, bank, app, apart (cents: bank − app), bankChange, appChange, groups: [{ id, title, fix,
 * todo, count, amount, net, rows }], toFix (net of the groups with something to do), explained, done (groups with nothing left),
 * tied: { lines, amount }, sum (Σ net: always equal to apart), match (the tiematch answer for the untied lines),
 * sides: { bankMore, appMore, explained } (2.103.0) }. Amounts in cents.
 */
/** A bank line of cash paid in at a branch or an ATM. 2.103.0: topup.js's own test, so the two never disagree on what is a cash deposit. */
const isCashLine = (l) => isCashDeposit(null, l.desc);

export function bankGap({ statement, lines = [], entries = [], payments = [], requests = [], others = [], ties = [], deposits = [], depositKey = new Map(),
  outLines = [], members = [], payers = [], people = [], noAuto = new Set(), memory = new Map(), autoOff = false, handLines = [] } = {}) {
  const s = statement || {}, from = s.from, to = s.to, inP = (d) => !!d && d >= from && d <= to;
  const U = sets(), items = new Map();
  const put = (id, it) => { items.set(id, it); U.add(id); };
  const lineBy = new Map(lines.map((l) => [l.key, l]));
  const tiedNos = new Set(); // 2.58.0: payments a bank line is tied to (in any statement): never matched to another line
  // Bank items: each line, and its fee apart (a fee can be booked on its own, with a month's bank charges).
  const outBy = new Map((outLines || []).filter((l) => l && l.key).map((l) => [l.key, l]));
  for (const l of lines) {
    put(l.key, { side: 'bank', amt: cents(l.in) - cents(l.out), line: l });
    if (cents(l.fee) > 0) {
      put(`${l.key}#fee`, { side: 'bank', amt: -cents(l.fee), line: l, fee: true });
      if (!bookedBy(outBy.get(l.key), 'fee')) U.join(`${l.key}#fee`, l.key);
    }
  }
  // App items: every ledger entry dated inside the statement (a correction is R0 and only moves another entry's day).
  const all = ledger.withCorrections(entries || []).filter((e) => e && e.id && e.kind !== 'correction');
  const signed = (e) => (e.dir === 'out' ? -1 : 1) * cents(e.amount);
  for (const e of all) if (inP(e.day)) put(e.id, { side: 'app', amt: signed(e), e });
  const byRef = new Map(), byBooking = new Map();
  for (const e of all) {
    if (e.kind === 'payment') byRef.set(e.ref, (byRef.get(e.ref) || []).concat([e]));
    if (e.booking) byBooking.set(e.booking, (byBooking.get(e.booking) || []).concat([e]));
  }
  // A payment's entries belong together (paid, undone, restored), and so do a payout part and its fee.
  const chain = (list) => { const ids = list.filter((e) => items.has(e.id)).map((e) => e.id); for (let i = 1; i < ids.length; i++) U.join(ids[0], ids[i]); };
  for (const list of byRef.values()) chain(list);
  const parts = new Map();
  for (const e of all) if (e.kind === 'payout') { const k = `${e.ref}|${e.part || 0}`; parts.set(k, (parts.get(k) || []).concat([e])); }
  for (const list of parts.values()) chain(list);

  // Facts kept on each bundle: who tied it, how far the other side is when it is outside the statement, an admin's note.
  const flags = new Map();
  const flag = (id, f) => { const r = U.find(id); flags.set(id, { ...(flags.get(id) || {}), ...f }); return r; };
  const far = (id, days, payout = false, day = '') => { const f = flags.get(id) || {}; flags.set(id, { ...f, outside: Math.max(f.outside || 0, days), payout: f.payout || payout, ...(day ? { farDay: day } : {}) }); };
  // 2.58.0: a bank line recorded as payments that wait for a check (a split, a group of lines, or one line recorded): "waiting".
  const waitOn = (id, no) => { const f = flags.get(id) || {}; flags.set(id, { ...f, wait: [...new Set([...(f.wait || []), no])] }); };
  const payStatus = new Map(payments.map((p) => [p.no, p.status]));
  // 2.82.0: a payment withdrawn by the admin who recorded it (withdraw.js) holds no bank line: a tie still naming it ties nothing.
  const holds = (n) => payStatus.has(n) && payStatus.get(n) !== 'withdrawn';
  // 2.105.0: a payment undone after this statement (its undo entry is outside it) and not as a copy: its line is nobody's money now, so the
  // line shows by itself under "Undone", and what the app counted here is only timing. Joined, the two hid the line: R0 apart.
  const goneLater = new Set(payments.filter((p) => p.status === 'undone' && !sameMoneyAs(p) && (byRef.get(p.no) || []).reduce((t, e) => t + (items.has(e.id) ? signed(e) : 0), 0) > 0).map((p) => p.no));
  const tieTo = (key, nos, how, day = '') => {
    const line = lineBy.get(key);
    for (const no of nos) {
      const es = (byRef.get(no) || []);
      tiedNos.add(no);
      if (goneLater.has(no)) { if (line) flag(key, { undone: no, ...(how ? { how } : {}) }); continue; }
      if (line) {
        if (payStatus.get(no) === 'to-check') waitOn(key, no);
        if (how) flag(key, { how });
        for (const e of es) {
          if (items.has(e.id)) U.join(key, e.id);
          else far(key, apart(e.day, line.d));
        }
        if (payStatus.get(no) === 'undone') flag(key, { undone: no });
      } else {
        // The line is in another statement: the payment's money is there, so only timing here.
        for (const e of es) if (items.has(e.id)) far(e.id, day ? apart(e.day, day) : TIMING_DAYS + 1, false, day);
      }
    }
  };
  for (const t of ties || []) {
    if (!t || !t.key) continue;
    if (t.joinGroup) continue; // 2.101.0: below, once every tie is known
    const nos = (t.payNos || []).filter(holds);
    if (/^L/.test(t.key)) {
      if (nos.length) {
        tieTo(t.key, nos, t.how === 'app' ? 'app' : t.robot ? 'robot' : 'admin', t.d || '');
        // 2.72.0: which rule the app used (t0, t1, or a cash batch), shown on its row.
        if (t.how === 'app' && (t.rule || t.batch) && lineBy.has(t.key)) flag(t.key, { rule: t.batch ? `cash batch ${t.batch}` : t.rule });
        // 2.88.1: a payment moved to a cash deposit line up to R10 more than it (linemove.MOVE_CASH_EXTRA, the owner's decision of 25 Dec
        // relayed for his confirmation): the extra is the deposit fee the society keeps, as two admins saw on the line.
        if (Number(t.keptFee) > 0 && lineBy.has(t.key)) flag(t.key, { kept: cents(t.keptFee) });
      } else if (lineBy.has(t.key)) flag(t.key, { note: true, ...(pureNote(t) ? { noted: { key: t.key, text: String(t.note || '') } } : {}) });
    } else if (/^pay-P-/.test(t.key)) {
      // A "pay-P-…" line with a payment named on it is bank proof (banked.js): it is never offered to be taken off as a note (pureNote,
      // the same test the server's undo makes).
      for (const e of byRef.get(t.key.slice(4)) || []) if (items.has(e.id)) flag(e.id, { note: true, ...(pureNote(t) ? { noted: { key: t.key, text: String(t.note || '') } } : {}) });
    }
  }
  for (const d of deposits || []) {
    const k = depositKey.get(d.id);
    if (!k) continue;
    if (d.status === 'assigned' && d.payNo) tieTo(k, [d.payNo, ...(d.alsoPays || [])].filter(holds), 'admin', d.date || '');
    else if (d.status === 'set aside' && lineBy.has(k)) flag(k, { note: true });
  }
  // 2.101.0: each joining fees group: its lines and its payments' entries here are one bundle.
  const joins = groupsOf(ties, payments, tiedNos);
  for (const g of joins.values()) {
    const ids = [...g.lines.map((t) => t.key).filter((k) => lineBy.has(k)), ...g.pays.flatMap((p) => (byRef.get(p.no) || []).map((e) => e.id)).filter((id) => items.has(id))];
    ids.forEach((id) => { flag(id, { join: g.no }); U.join(ids[0], id); });
  }
  // 2.85.0 (tieHandMoney, banktools.js): a bank line tied to money paid ahead an admin added by hand is that money. handLines: every
  // saved line so tied (in any statement), so a hand entry whose line is in another statement is only timing here.
  const handOf = new Map(), handLine = new Map(); // handLine (2.108.0, pairsOf): the same, and the credits a line proves: entry => { key, amount }
  for (const l of [...(handLines || []), ...lines]) if (l && l.handTie && l.handTie.entry) handOf.set(l.handTie.entry, l);
  for (const [id, l] of handOf) {
    handLine.set(id, { key: l.key, amount: l.in });
    if (lineBy.has(l.key)) {
      flag(l.key, { how: 'hand' });
      if (items.has(id)) U.join(l.key, id); else far(l.key, apart(l.handTie.day, l.d));
    } else if (items.has(id)) far(id, apart((items.get(id).e || {}).day, l.d), false, l.d);
  }
  // 2.88.0 (bookBankLine, adminhandkinds.js): other money two admins booked from a bank line carries that line: the line and its entry
  // belong together. Put back, the entry that reverses it belongs with it instead (R0 together), and the line is free again.
  const reversed = new Map(all.filter((e) => e.kind === 'other' && e.reverses).map((e) => [e.reverses, e.id]));
  for (const e of all) {
    if (e.kind !== 'other' || !items.has(e.id)) continue;
    if (e.reverses) { if (items.has(e.reverses)) U.join(e.reverses, e.id); continue; }
    if (e.line && !reversed.has(e.id) && lineBy.has(e.line)) U.join(e.line, e.id);
  }
  // 2.100.0: the cash deposit fee kept on a line, and what was taken back of it, belong with the line.
  for (const e of all) if (e.kind === 'cashFee' && items.has(e.id) && lineBy.has(e.line)) U.join(e.line, e.id);
  // A credit added by hand that a line proves (the admin split one deposit in two, before members could pay ahead).
  if (members.length) {
    const { proved } = lineRest({ lines: (ties || []).filter((t) => /^L/.test(String(t.key || ''))), payments, members });
    for (const [key, { bp, entry }] of proved) {
      const id = ledger.creditEntryId(bp, rules.toMs(entry.at));
      if (handOf.has(id)) continue; // tied to its own line by two admins
      handLine.set(id, { key }); // a payment is tied to that line, so its amount is known from the tie
      if (lineBy.has(key) && items.has(id)) U.join(key, id);
    }
  }
  // Money out: booked from the statement, a payout (its part and fee), other money or a refund already in the ledger.
  // 2.58.0: a correction of other money out is part of the money it corrects (the same bundle), and other money is matched to bank
  // lines as it is after its corrections: the amount now, and a corrected one only to the bank line it was matched to (pinned).
  for (const e of all) if (e.kind === 'otherFix' && items.has(e.id) && items.has(e.fixes)) U.join(e.id, e.fixes);
  // 2.105.0: a correction and what it corrects (payments; 2.108.0: money added by hand) are one bundle (their lines are in it already).
  const byNo = new Map(payments.map((p) => [p.no, p]));
  for (const x of pairsOf({ others, entries: all, payOf: (n) => byNo.get(n) || null, ties, deposits, depositKey, handLines: handLine })) {
    const ids = [...x.ids, ...x.keys].filter((id) => items.has(id));
    ids.forEach((id) => { flag(id, { pair: x }); U.join(ids[0], id); });
  }
  const payouts = payoutsOf(requests || []), refunds = refundsOf(entries || []), outsOthers = othersAfterFixes(others || [], ledger.otherFixes(entries || [])).concat(refunds);
  const known = inLedger([...outBy.values(), ...lines.filter((l) => cents(l.out) > 0 && !outBy.has(l.key))], { others: outsOthers, payouts });
  const joinAll = (key, es, line, payout = false) => { for (const e of es) { if (items.has(e.id)) U.join(key, e.id); else far(key, apart(e.day, line.d), payout); } };
  for (const l of lines) {
    const o = outBy.get(l.key) || l;
    const bo = bookedBy(o, 'out'), bf = bookedBy(o, 'fee');
    if (bf) joinAll(`${l.key}#fee`, byBooking.get(bf) || [], l);
    if (!(cents(l.out) > 0)) continue;
    if (bo) { joinAll(l.key, byBooking.get(bo) || [], l); continue; }
    const p = payoutFor(l, payouts);
    if (p) { joinAll(l.key, (parts.get(`${p.no}|${p.n || 0}`) || []), l, true); continue; }
    const other = pinnedOther(l.key, outsOthers) || otherFor(l.d, l.out, outsOthers) || (known.byKey.get(l.key) ? { no: known.byKey.get(l.key).no } : null);
    if (other) joinAll(l.key, all.filter((e) => e.id === `oth-${other.no}` || e.id === other.no), l);
  }

  // The bundles.
  const bundles = new Map();
  for (const [id, it] of items) {
    const r = U.find(id), b = bundles.get(r) || { bank: [], app: [], f: {} };
    (it.side === 'bank' ? b.bank : b.app).push({ id, ...it });
    const f = flags.get(id);
    if (f) b.f = { ...b.f, ...f, outside: Math.max(b.f.outside || 0, f.outside || 0), payout: b.f.payout || f.payout, ...(b.f.wait || f.wait ? { wait: [...new Set([...(b.f.wait || []), ...(f.wait || [])])] } : {}) };
    bundles.set(r, b);
  }
  // 2.100.0: does the app have more on this bundle than a cash deposit fee?
  const inApp = (b) => b.app.some((x) => x.e.kind !== 'cashFee');
  // Matching for what is not tied: money-in lines alone, confirmed payments alone (tiematch.js).
  const loneLines = [], lonePays = [], payOf = new Map(payments.map((p) => [p.no, p]));
  // 2.93.0 (fewer money tools, the review of #366): an undone payment Bring it back restores (undone as a copy, not restored yet); any
  // other undone one is re-opened, which a full admin may ask.
  const backCopy = (p) => !!(p && p.status === 'undone' && p.undonePair && !p.restored);
  // 2.99.2: the lines whose payment was undone as a copy of another one (undoneline.js); a line tied to money added by hand is that money.
  const copies = copyLines({ ties, deposits, depKey: depositKey, payOf: (n) => payOf.get(n) || null });
  for (const b of bundles.values()) {
    const ls = b.bank.filter((x) => !x.fee && cents(x.line.in) > 0).map((x) => x.line), cs = ls.map((l) => copies.get(l.key));
    if (ls.length && cs.every((c) => c && c.to === cs[0].to) && !ls.some((l) => l.handTie)) {
      // X with its top-ups that count already and have no bank line (from its slip): one money, tied to the line together.
      const tops = payments.filter((p) => p.topUpOf === cs[0].to && p.status === 'confirmed' && !tiedNos.has(p.no));
      b.copy = { ...cs[0], nos: [...new Set(cs.flatMap((c) => c.nos))], lines: ls, bank: ls.reduce((t, l) => t + cents(l.in), 0), pays: [cs[0].to, ...tops.map((p) => p.no)], worth: [cs[0].owner, ...tops].reduce((t, p) => t + cents(p.amount), 0),
        waits: (payments.find((p) => p.topUpOf === cs[0].to && p.status === 'to-check') || {}).no || '' };
    }
  }
  for (const b of bundles.values()) {
    if (b.f.join) continue;
    if (b.bank.length && !inApp(b) && !b.f.note && !b.f.wait && !b.copy) { const m = b.bank.find((x) => !x.fee && cents(x.line.in) > 0); if (m && !m.line.park && !m.line.handTie) loneLines.push(m.line); }
    if (!b.bank.length && b.app.length && !b.f.note && !b.f.pair) {
      const nos = [...new Set(b.app.filter((x) => x.e.kind === 'payment').map((x) => x.e.ref))];
      if (nos.length === 1 && b.app.reduce((t, x) => t + x.amt, 0) > 0) { const p = payOf.get(nos[0]); if (p && p.status === 'confirmed' && !p.topUpOf) lonePays.push(payRow(p)); }
    }
  }
  /**
   * 2.99.2: the likely ties of the undone copies' lines, added to the matching's answer: each to the payment X it is a copy of, while X
   * is confirmed, has no bank line in any statement and no sure match, and is not worth more than the line. One line for one payment (the
   * nearest amount). Ticked, unless it was put back from X before or its reference names another member. A weaker match of X to another
   * line stays, unticked: an admin chooses one.
   */
  function withCopies(m) {
    const by = new Map();
    for (const b of bundles.values()) {
      const c = b.copy;
      if (!c || c.owner.status !== 'confirmed' || c.lines.some((l) => l.park) || tiedNos.has(c.to) || c.bank < c.worth || m.certain.some((t) => t.payNos.includes(c.to))) continue;
      if (!by.has(c.to) || c.bank < by.get(c.to).copy.bank) by.set(c.to, b);
    }
    if (!by.size) return m;
    const mine = [...by.values()].map((b) => {
      const c = b.copy, o = c.owner, l = c.lines[0], more = c.bank - c.worth;
      const back = c.lines.some((x) => (x.noAutoWith || []).includes(o.no));
      const w = whoOf(l.desc || '', { payers, people, memory }), named = [...w.bps, ...w.pays, ...w.cells], other = named.length > 0 && !named.includes(o.bp);
      const cash = isCashDeposit(o, l.desc);
      b.offered = true;
      return { keys: c.lines.map((x) => x.key).sort(), payNos: c.pays.slice().sort(), bps: [o.bp], bank: c.bank, app: c.worth, days: Math.round(o.paidOn ? apart(l.d, o.paidOn) : 0), strong: !back && !other && !c.waits, copy: c.no,
        why: `${c.no}, recorded from this line, was ${payOf.get(c.no).status} as a copy of ${o.no}: it is the money of ${o.no}${c.waits ? `. ${c.waits}, a top-up of ${o.no}, waits for a check: decide it first` : more > (cash ? SPARE_CENTS : 0) ? `. The line is ${rands(more)} more: once tied, tap Put the amount right on ${o.no}` : ''}`
          + `${back ? `. It was put back from ${o.no} before: look again` : ''}${other ? '. The reference names another member: look again' : ''}` };
    });
    return { ...m, likely: [...mine, ...m.likely.map((t) => { const n = t.payNos.find((x) => by.has(x)); return n ? { ...t, strong: false, why: `${t.why}. ${n} also fits the line of its undone copy ${by.get(n).copy.no}: tick only one` } : t; })] };
  }
  /** 2.99.2: why an undone copy's line is not offered to X, and what to do (never Bring it back for the copy: it would count twice). */
  const copyWords = (c) => {
    const X = c.to, st = c.owner.status, was = `${c.no} was ${payOf.get(c.no).status} as a copy of ${X}`;
    if (st === 'to-check') return { why: `${was}, which waits for a check`, todo: `Confirm ${X} first (To do, Payments to check). Then this line can be tied to it.` };
    if (st === 'withdrawn') return { why: `${was}, but ${X} was withdrawn, so this money counts nowhere`, todo: `Record the payment again for ${c.owner.bp}. Then a super admin moves this line to it.` };
    // Bring it back is for X here: undone is the payment the button acts on.
    if (st !== 'confirmed') return { why: `${was}, but ${X} is ${st} too, so this money counts nowhere`, todo: `Bring ${X} back first, not ${c.no}. Then this line can be tied to ${X}.`, undone: X, ...(backCopy(c.owner) ? { undoneCopy: true } : {}) };
    if (c.bank < c.worth) return { why: `${was}, but ${X} is ${rands(c.worth)}${c.pays.length > 1 ? ' with its top-ups' : ''}, more than this line`, todo: `Look at the slip of ${X}: one of the two amounts is wrong. Do not bring ${c.no} back: its money would count twice.` };
    return { why: `${was}, but ${X} has another bank line`, todo: `Look at both lines. If ${X} is on the wrong one, put that line back, then tie this one to ${X}. If the member paid twice, tell a super admin. Do not bring ${c.no} back before that: its money would count twice.` };
  };
  // 2.83.0: never a top-up (topup.js): its money is in its first payment's bank line, never a line of its own.
  const waiting = payments.filter((p) => p && p.status === 'to-check' && !tiedNos.has(p.no) && !p.topUpOf).map(payRow);
  const match = withCopies(tieMatch({ lines: loneLines, pays: lonePays, waiting, payers, people, memory, allLines: lines })); // 2.75.0: the day order
  const inTie = new Map();
  // 2.72.0: while automatic tying is switched off (autoOff), nothing is certain: two admins tie every line.
  for (const t of match.certain) { const tier = autoOff || t.keys.some((k) => noAuto.has(k)) ? 'likely' : 'certain'; [...t.keys, ...t.payNos].forEach((x) => inTie.set(x, tier)); }
  for (const t of match.likely) [...t.keys, ...t.payNos].forEach((x) => inTie.set(x, 'likely'));
  const waitOf = new Map(match.waiting.map((w) => [w.key, w]));
  // The one member a line names, and how (2.59.0: also the member's cellphone number, or the payer memory with one member).
  const knownOf = (l) => {
    const w = match.who.get(l.key);
    if (!w) return { bp: '', why: '' };
    if (w.bps.length === 1) return { bp: w.bps[0], why: `${w.bps[0]} is named in the reference` };
    if (!w.bps.length && w.pays.length === 1) return { bp: w.pays[0], why: `${w.pays[0]} is known as this payer's member` };
    if (w.cells.length === 1) return { bp: w.cells[0], why: `The reference is ${w.cells[0]}'s cellphone number` };
    if (w.mem.length === 1) return { bp: w.mem[0].bp, why: `This payer paid for ${w.mem[0].bp} before (${w.mem[0].n} approved ${w.mem[0].n === 1 ? 'tie' : 'ties'})` };
    if (w.names.length === 1) return { bp: w.names[0], why: `${w.names[0]}'s name is in the reference` };
    return { bp: '', why: '' };
  };
  const knownBp = (l) => knownOf(l).bp;

  const out = new Map(GROUPS.map(([id, title, fix, todo]) => [id, { id, title, fix, todo, count: 0, amount: 0, net: 0, rows: [] }]));
  let tiedLines = 0, tiedAmount = 0;
  // 2.72.0: the lines of this statement the app tied (any group), for "N tied by the app" next to the headline.
  const byApp = { lines: 0, amount: 0, rows: [] };
  const moves = []; // 2.103.0: what each row to fix adds, for the two sides
  const add = (gid, b, net, row) => { const g = out.get(gid); g.count += 1; g.net += net; g.amount += Math.abs(row.amount); g.rows.push(row); if (g.fix) moves.push({ gid, net, ids: [...row.keys, ...row.refs] }); };
  const rowOf = (b, why) => {
    const bank = b.bank.reduce((t, x) => t + x.amt, 0), app = b.app.reduce((t, x) => t + x.amt, 0);
    const l = (b.bank.find((x) => !x.fee) || b.bank[0] || {}).line;
    const nos = [...new Set(b.app.filter((x) => x.e.kind === 'payment').map((x) => x.e.ref))];
    const p = nos.length ? payOf.get(nos[0]) : null;
    return { keys: [...new Set(b.bank.map((x) => x.line.key))], d: l ? l.d : (b.app[0] || {}).e?.day || '', desc: l ? l.desc : '', bank, app,
      amount: l ? cents(l.in) || -cents(l.out) || bank : app, refs: [...new Set(b.app.map((x) => x.e.ref).filter((n) => n && !(n === b.f.undone && pairHere(b))))], ids: b.app.map((x) => x.id),
      bp: (p && p.bp) || (b.app.find((x) => x.e.bp) || {}).e?.bp || (l ? knownBp(l) : ''), paidOn: p ? p.paidOn || '' : '', how: b.f.how || '', ...(b.f.rule ? { rule: b.f.rule } : {}), why,
      // 2.58.0, for the buttons in the groups: the bank's date (a paid date set to it), the payment undone, a fee line.
      bankDay: l ? l.d : b.f.farDay || '', ...(b.f.undone ? { undone: b.f.undone, ...(backCopy(payOf.get(b.f.undone)) ? { undoneCopy: true } : {}) } : {}), // 2.93.0: undoneCopy, Restore (bringback.js)
      // 2.103.0: this was behind the note above, so a bank fee was offered as money out in Correct the amount (bankfix.js outLines).
      ...(b.bank.length && b.bank.every((x) => x.fee) ? { fee: true } : {}),
      // 2.92.4: an admin's note (a statement line or "pay-P-…" with no payment: what "Dealt with…" saved), so its row shows it and can
      // take it off. Not a set-aside deposit or a tie whose payments were withdrawn: those are noted too, but have no note of their own.
      ...(b.f.noted ? { noted: b.f.noted } : {}),
      // 2.75.0: a cash deposit: the screen shows "Cash deposit" on the row. With a payment, only its method decides ("Cash deposit";
      // never "Bank deposit", what a payment recorded from a statement line is saved as); a line with no payment, by its words.
      ...((p ? isDepositMethod(p.method) : l && cents(l.in) > 0 && isCashLine(l)) ? { cash: true } : {}) };
  };
  /** 2.99.2: the row of an undone copy's line: likely (offered to X), parked, or under Undone with what is true. Nothing for R0 elsewhere. */
  const addCopy = (b, net) => {
    const c = b.copy, park = c.lines.map((l) => l.park).find(Boolean);
    const row = (why) => { const { undone, undoneCopy, ...r } = rowOf(b, why); return { ...r, bp: c.owner.bp, copy: c.no, pair: c.to }; };
    if (b.offered) add('likely', b, net, { ...row(tieWhy(match, c.lines[0].key)), refs: [] });
    else if (net && park) add('parked', b, net, { ...row(`Parked. ${c.no}, recorded from it, was undone as a copy of ${c.to}`), park: { note: park.note || '', who: park.who || '', asked: park.asked || '', by: park.by || '' } });
    else if (net) { const { why, ...more } = copyWords(c); add('undone', b, net, { ...row(why), ...more }); }
  };
  /**
   * 2.103.0: what a tied bundle's lines may hold more than its payments as the cash deposit fee, in cents (topup.js lineFee, line by line;
   * a payment's method counts only when it is the one payment there, as for a top-up), and that one payment's number.
   */
  const feeRoom = (b) => {
    const firsts = [...new Set(b.app.filter((x) => x.e.kind === 'payment').map((x) => x.e.ref))].map((n) => payOf.get(n)).filter((p) => p && !p.topUpOf);
    const p = firsts.length === 1 ? firsts[0] : null, ls = b.bank.filter((x) => !x.fee && cents(x.line.in) > 0).map((x) => x.line);
    return { room: ls.reduce((t, l) => t + cents(lineFee(p, l.desc, (flags.get(l.key) || {}).kept / 100 || 0)), 0), only: p ? p.no : '' };
  };
  /** 2.105.0: a payment undone because its money is another member's: the line is that member's, so it is never brought back. */
  const elseTodo = (no) => ((payOf.get(no) || {}).memberWhy !== 'someone' ? {} : { other: true, todo: `The line is another member's money: never bring ${no} back. Tap Put back, then record the line for the member it names, or match it to their payment.` });
  const addUndone = (b, net) => add('undone', b, net, { ...rowOf(b, `${b.f.undone} was undone, but this bank line is its money`), ...elseTodo(b.f.undone) });
  // The payment an undone copy on this bundle's line is a copy of is on the line itself (a repair moved the line): nothing is undone here.
  const pairHere = (b) => { const p = b.f.undone && payOf.get(b.f.undone), x = p && sameMoneyAs(p); return !!x && b.app.some((y) => y.e.ref === x); };
  /** 2.101.0: the one row of a joining fees group: what it holds, what is not covered, and the BP numbers to ask. */
  const addJoin = (b, net) => {
    const g = joins.get(b.f.join), s = g.sum, open = s.short || s.over, away = g.lines.filter((t) => !lineBy.has(t.key)).length + g.pays.filter((p) => !(byRef.get(p.no) || []).some((e) => items.has(e.id))).length;
    const why = [sumWords(s), overWords(s), away ? `${away} of them ${away === 1 ? 'is' : 'are'} in another statement.` : ''].filter(Boolean).join(' ');
    const { cash, ...row } = rowOf(b, why);
    add(open ? 'joinFees' : 'joinDone', b, net, { ...row, amount: open ? open * s.fee : net, desc: '', bp: '', paidOn: '', bankDay: '', refs: g.pays.map((p) => p.no), join: { no: g.no, name: g.name, ...s, bps: [...new Set(g.pays.map((p) => p.bp).filter(Boolean))].sort() } });
  };
  /** 2.105.0: a part of a pair whose other part is in another statement. */
  const addPair = (b, net) => add('paired', b, net, { ...rowOf(b, `${b.f.pair.no} corrects ${pairedWords(b.f.pair)}, counted too high. The other part is in another statement`), refs: [b.f.pair.no, ...b.f.pair.payNos] });
  for (const b of bundles.values()) {
    const bank = b.bank.reduce((t, x) => t + x.amt, 0), app = b.app.reduce((t, x) => t + x.amt, 0), net = bank - app;
    if (b.f.join) { addJoin(b, net); continue; }
    const lineCount = new Set(b.bank.map((x) => x.line.key)).size;
    const feeAll = b.bank.filter((x) => x.fee).reduce((t, x) => t - x.amt, 0);
    if (b.bank.length && inApp(b)) {
      tiedLines += lineCount; tiedAmount += Math.abs(bank);
      if (b.f.how === 'app') { byApp.lines += lineCount; byApp.amount += Math.abs(bank); byApp.rows.push(rowOf(b, 'Tied by the app')); }
      if (b.f.pair && net) { addPair(b, net); continue; }
      if (b.copy) { addCopy(b, net); continue; }
      if (net === 0) { if (b.f.how === 'app') add('app', b, 0, rowOf(b, 'Tied by the app')); continue; }
      if (b.f.wait && net > 0) { add('waiting', b, net, { ...rowOf(b, 'Recorded from this bank line; the rest waits for a different admin to confirm it'), refs: b.f.wait }); continue; }
      if (b.f.undone && net > 0 && !pairHere(b)) { addUndone(b, net); continue; }
      if (b.f.outside) { add(b.f.outside <= TIMING_DAYS || b.f.payout ? 'timing' : 'dateFar', b, net, rowOf(b, `The other side is in another statement, ${b.f.outside} ${b.f.outside === 1 ? 'day' : 'days'} away`)); continue; }
      // 2.100.0: a fee already in the ledger is part of what a deposit may hold, so a small top-up still owed is not hidden here.
      const booked = b.app.filter((x) => x.e.kind === 'cashFee').reduce((t, x) => t + x.amt, 0);
      // 2.103.0: only what topup.js keeps as the cash deposit fee (lineFee: R5 for each cash or ATM line, or what a move kept there). On a
      // transfer the extra is the member's own money (the owner, 25 Dec 2026): something to fix, a top-up is due.
      const { room, only } = feeRoom(b);
      if (net > 0 && net + booked <= room) { add('spare', b, net, rowOf(b, `${rands(net)} more in the bank than the payments`)); continue; }
      if (net > 0 && !room && net <= SPARE_CENTS * lineCount) { add('differs', b, net, rowOf(b, `${rands(net)} more in the bank than ${only || 'the app has'}. It came by transfer, so it is the member's own money, not a deposit fee: a top-up is due`)); continue; }
      if (net < 0 && -net <= feeAll) { add('fees', b, net, rowOf(b, `The bank took a ${rands(-net)} fee`)); continue; }
      if (acceptedShort(b, net, payOf)) { add('short', b, net, rowOf(b, `${rands(-net)} less in the bank than the app counted`)); continue; } // 2.126.2
      add('differs', b, net, rowOf(b, `The bank line is ${rands(bank)}, the app has ${rands(app)}`));
      continue;
    }
    if (net === 0 && !b.bank.length) continue; // a payment undone in the same statement, an R0 entry: nothing
    if (b.f.pair && net) { addPair(b, net); continue; }
    if (b.bank.length) {
      if (b.copy) { addCopy(b, net); continue; }
      if (b.f.undone && net > 0) { addUndone(b, net); continue; } // 2.105.0: goneLater
      if (b.f.note) { add('noted', b, net, rowOf(b, 'An admin saved a note')); continue; }
      if (b.f.wait) { add('waiting', b, net, { ...rowOf(b, `Recorded from this bank line as ${b.f.wait.join(' and ')}: waiting for a different admin to confirm`), refs: b.f.wait, bp: b.f.wait.length === 1 ? (payOf.get(b.f.wait[0]) || {}).bp || '' : '' }); continue; }
      if (b.f.outside) { add(b.f.outside <= TIMING_DAYS || b.f.payout ? 'timing' : 'dateFar', b, net, rowOf(b, `Tied to money in another statement, ${b.f.outside} ${b.f.outside === 1 ? 'day' : 'days'} away`)); continue; }
      const main = b.bank.find((x) => !x.fee) || b.bank[0];
      if (main.fee || cents(main.line.out) > 0) { add('outBank', b, net, rowOf(b, main.fee ? 'A bank fee not booked yet' : 'Money out not in the ledger yet')); continue; }
      if (main.line.park) { const k = main.line.park; add('parked', b, net, { ...rowOf(b, 'Parked: payer not known yet'), park: { note: k.note || '', who: k.who || '', asked: k.asked || '', by: k.by || '' } }); continue; }
      // 2.102.0: an admin said this line is a payment that waits for a check, instead of recording it again (adminLineIsPayment).
      const said = main.line.suggest && main.line.suggest.from === 'admin' && payOf.get((main.line.suggest.payNos || [])[0]);
      if (said && said.status === 'to-check') { add('waiting', b, net, { ...rowOf(b, `${main.line.suggest.by || 'An admin'} said this line is ${said.no}, which waits for a check`), refs: [said.no], bp: said.bp }); continue; }
      const key = main.line.key, tier = inTie.get(key);
      if (tier) { add(tier, b, net, rowOf(b, tieWhy(match, key))); continue; }
      const w = waitOf.get(key);
      if (w) { add('waiting', b, net, { ...rowOf(b, w.why), refs: w.nos, bp: w.bp }); continue; }
      const { bp, why: known } = knownOf(main.line);
      add(bp ? 'unrecorded' : 'unknown', b, net, { ...rowOf(b, bp ? known : isCashLine(main.line) ? 'Cash deposit with no BP number: look for a cash deposit slip of this amount and day' : 'No BP number, and the payer is not known'), bp });
      continue;
    }
    // App only.
    if (b.f.note) { add('noted', b, net, rowOf(b, 'An admin saved a note')); continue; }
    if (!inApp(b)) { add('timing', b, net, rowOf(b, 'A cash deposit fee; its bank line is not saved with this statement')); continue; }
    if (b.f.outside) { add(b.f.outside <= TIMING_DAYS || b.f.payout ? 'timing' : 'dateFar', b, net, rowOf(b, `Its bank line is in another statement, ${b.f.outside} ${b.f.outside === 1 ? 'day' : 'days'} away`)); continue; }
    const pay = b.app.find((x) => x.e.kind === 'payment');
    if (pay) {
      const tier = inTie.get(pay.e.ref);
      if (tier && net < 0) { add(tier, b, net, rowOf(b, tieWhy(match, pay.e.ref))); continue; }
      if (net > 0) { add('timing', b, net, rowOf(b, 'Undone now; it was counted in an earlier statement')); continue; }
      const p = payOf.get(pay.e.ref);
      // 2.99.2: undone in a later statement as a copy of a payment that has its bank line: only when it was undone is in another statement.
      if (p && p.status === 'undone' && tiedNos.has(sameMoneyAs(p))) { add('timing', b, net, rowOf(b, `Undone after this statement, as a copy of ${sameMoneyAs(p)}, which has its bank line`)); continue; }
      // 2.105.0: any other payment undone after the statement: nothing to look for any more.
      if (p && goneLater.has(p.no)) { add('timing', b, net, rowOf(b, 'Undone after this statement')); continue; }
      add('notSeen', b, net, rowOf(b, p && isCash(p) ? 'Cash handed to an admin: its deposit is not tied' : p && isDepositMethod(p.method) ? 'Cash deposit slip: no bank line of this amount found near its date' : 'No bank line found'));
      continue;
    }
    if (net > 0) { add('outApp', b, net, rowOf(b, 'Money out in the ledger with no bank line')); continue; }
    add('notSeen', b, net, rowOf(b, b.app.some((x) => x.e.kind === 'credit') ? 'Money paid ahead added by hand' : 'Other money in, no bank line'));
  }
  // The lines of the statement that were not saved (a statement saved before 2.56.0): the rest of the bank's change.
  const B = cents(s.closing) - cents(s.opening), bankItems = [...items.values()].filter((x) => x.side === 'bank').reduce((t, x) => t + x.amt, 0);
  if (B !== bankItems) { const g = out.get('notSaved'); g.count = 1; g.net += B - bankItems; g.amount += Math.abs(B - bankItems); g.rows.push({ keys: [], d: s.to || '', desc: '', amount: B - bankItems, why: 'The lines of this statement were not saved' }); moves.push({ gid: 'notSaved', net: B - bankItems, ids: [] }); }
  // 2.107.0 (closemonth.js lockOf): the payments and other money that stand with a line of this statement, or on a row still to fix.
  const stands = new Set();
  for (const b of bundles.values()) if (b.bank.length) { b.app.forEach((x) => stands.add(x.e.ref)); (b.f.wait || []).concat(b.f.undone || []).forEach((n) => stands.add(n)); }
  for (const g of out.values()) if (g.fix) g.rows.forEach((r) => (r.refs || []).forEach((n) => stands.add(n)));
  const appChange = [...items.values()].filter((x) => x.side === 'app').reduce((t, x) => t + x.amt, 0);
  const groups = [...out.values()];
  for (const g of groups) g.rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
  const sum = groups.reduce((t, g) => t + g.net, 0);
  const shown = groups.filter((g) => g.count), explained = shown.filter((g) => !g.fix).reduce((t, g) => t + g.net, 0);
  return {
    id: s.id || '', from, to, opening: cents(s.opening), closing: cents(s.closing), bankChange: B, appChange,
    bank: cents(s.closing), app: cents(s.opening) + appChange, apart: B - appChange, sum,
    groups: shown, toFix: shown.filter((g) => g.fix).reduce((t, g) => t + g.net, 0), explained,
    sides: { ...sidesOf(moves, [...match.certain, ...match.likely]), explained },
    fixGroups: shown.filter((g) => g.fix).length, okGroups: shown.filter((g) => !g.fix).length,
    tied: { lines: tiedLines, amount: tiedAmount }, match, linked: [...stands].filter((n) => /^[PM]-/.test(String(n || ''))),
    byApp: { lines: byApp.lines, amount: byApp.amount, rows: byApp.rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0)) },
  };
}
/**
 * 2.103.0: the two sides (pure), in cents: { bankMore, appMore }. parts: [{ gid, net, ids (its lines and payments) }] of every row with
 * something to do; ties: the matches found (tiematch.js). A bank line and the payment it probably is are two rows, one each way: they are
 * one thing still to tie, so they are added together first. Nothing else is ever taken off anything else.
 */
export function sidesOf(parts, ties = []) {
  const U = sets(), at = new Map(), sum = new Map();
  parts.forEach((p, i) => { U.add(i); if (p.gid === 'certain' || p.gid === 'likely') for (const id of p.ids) at.set(id, i); });
  for (const t of ties) { const is = [...t.keys, ...t.payNos].map((x) => at.get(x)).filter((i) => i != null); for (let j = 1; j < is.length; j++) U.join(is[0], is[j]); }
  parts.forEach((p, i) => { const r = U.find(i); sum.set(r, (sum.get(r) || 0) + p.net); });
  let bankMore = 0, appMore = 0;
  for (const net of sum.values()) if (net > 0) bankMore += net; else appMore -= net;
  return { bankMore, appMore };
}
/** "The bank has R175.00 more, the app has R0.00 more" (2.103.0). */
export const sidesWords = (s) => `The bank has ${rands(s.bankMore)} more, the app has ${rands(s.appMore)} more`;
function tieWhy(match, x) {
  const t = [...match.certain, ...match.likely].find((y) => y.keys.includes(x) || y.payNos.includes(x));
  return t ? `${t.payNos.join(' and ')} ↔ ${t.keys.length} bank ${t.keys.length === 1 ? 'line' : 'lines'}: ${t.why}` : '';
}

/** The headline in plain words (pure): { text, ok, left } from bankGap's answer. 2.103.0: both sides, never only what is left of them. */
export function headline(g) {
  if (!g) return { text: 'No bank statement saved yet.', ok: false, left: '' };
  const { bankMore, appMore } = g.sides, two = !!(bankMore || appMore);
  if (g.apart === 0 && !two) return { text: 'Bank and app agree (R0.00 apart)', ok: true, left: '' };
  const left = g.fixGroups ? `${g.okGroups} of ${g.okGroups + g.fixGroups} groups explained` : 'All explained';
  const nums = `Bank ${rands(g.bank)} · App ${rands(g.app)}`;
  return { text: two ? `${sidesWords(g.sides)} · ${nums}` : `${nums} · ${rands(Math.abs(g.apart))} ${g.fixGroups ? 'to explain' : 'apart, all explained'}`, ok: !g.fixGroups, left };
}

/** One line per group with something to do, numbers only (the nightly check and the log): "7 in the bank, waiting for your check (R525.00)". */
export const groupLines = (g) => (g ? g.groups.filter((x) => x.fix).map((x) => `${x.count} ${x.title.charAt(0).toLowerCase()}${x.title.slice(1)} (${rands(Math.abs(x.net) || x.amount)})`) : []);
export const groupOf = (id) => GROUP.get(id);
