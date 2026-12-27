// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.83.0, "Top up a payment" (the money check of 24 December 2026; the owner agreed to fix these). Some payments were confirmed for less
// than their bank line or slip shows (R90 paid, confirmed as R75; a slip of R150 captured as R75), and the difference was never given to
// the member. A confirmed payment's amount cannot be changed (adminFixAmount only works while it waits), credit cannot be added by hand
// (since 2.29.0), and the bank line is already used, so the difference could not be recorded either. Now:
//   - a full admin asks for a top-up of a confirmed payment, with the real amount: exactly the bank line tied to it (or a free bank line
//     that names the member or a payer known as theirs), or a slip amount with a reason. It makes a new payment for the difference
//     (topUpOf: the payment), waiting for a check, recorded by that admin;
//   - a different full admin confirms it the normal way (rules.confirmBlock: never the asker; never Claude). It then pays what the member
//     owes now, in the usual order (joining fee, oldest contribution first), and the rest is money paid ahead. It counts from when it was
//     confirmed, never earlier: no hold ends earlier and nothing counts as paid on time because of it (rules.paidInTime leaves top-ups out,
//     and adminDecidePayment sets the time it reached the app to the time it was confirmed). The first payment is never changed;
//   - the bank line of the first payment is tied to the top-up too when it is confirmed, so Bank vs app and the nightly check see one line
//     for both (what is tied to a line is never more than the line: linetotals.js);
//   - Claude may suggest a top-up (adminTopUpSuggest, the same checks); a full admin asks for it (then it is theirs) and a different full
//     admin confirms it. Claude never asks or confirms one.
// The owner's decision of 24 December 2026: up to R5 more on a cash deposit (R80 for R75, R70 for R65) is the cash deposit fee, kept by
// the society. No top-up for a difference of R5 or less on a cash or ATM deposit, and R5 is taken off once per cash line when the
// difference is more (R155 cash captured as R75: R75 more, not R80).
// The review of #326 (24 Dec 2026): a slip top-up only when a read of the slip shows the amount, once per payment; at most R1,000 in
// top-ups per payment in all; never on a parked bank line or one held for another top-up.
// Pure rules only (tested with made-up data); admintopup.js reads the records and saves.
import { refBps, lineFacts, matchPayers } from './payers.js';
import { isDepositMethod } from './depositmatch.js';
import { inGroup } from './banklines.js'; // 2.101.0: a payment in a joining fees group
import { rand } from './fmt.js'; // amounts as on every page ("R1,500", "R75.50")

/** The most all top-ups of one payment may add, together (the review of #326: not R1,000 again and again). */
export const TOPUP_MAX = 1000;
/** The cash deposit fee members add (the owner, 24 Dec 2026: kept by the society). A top-up of this much or less on a cash deposit is refused. */
export const CASH_FEE = 5;
/** A reason must have at least this many letters. */
export const WHY_MIN = 10;
/** A free bank line chosen for a payment with no line must be at most this many days from its paid date (tiematch.js LIKELY_DAYS). */
export const LINE_DAYS = 7;
const CENT = 0.005;
const LIVE = ['to-check', 'confirmed'];
const r2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const DAY = 864e5;
const saDay = (ms) => new Date(ms + 2 * 36e5).toISOString().slice(0, 10);
const msOf = (v) => (typeof v === 'number' ? v : v && v.$date ? Date.parse(v.$date) : v instanceof Date ? v.getTime() : v && typeof v.toMillis === 'function' ? v.toMillis() : v ? Date.parse(v) || 0 : 0);
const CASH_LINE = /\b(?:cash|atm)\b/i;
/** A deposit record made from a statement line (adminRecordFromStatement), not one added by hand. As adminpay.js fromStatement. */
const fromStatement = (id) => /^line[0-9a-f]{24}$/.test(String(id || ''));

/** Clean words for a reason: one line, at most 160 letters. */
export const cleanWhy = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 160);
/** Is this the top-up of payment no? */
export const isTopUpOf = (x, no) => !!x && !!no && x.topUpOf === no;
/** The top-ups of payment no among payments (any status). */
export const topUpsOf = (no, payments) => (payments || []).filter((x) => isTopUpOf(x, no));
/**
 * 2.88.2: who asked the waiting top-up, for the row's "Done · waiting for a second admin" ({} when none). Server side only: a page gets
 * it through openByFor, never the email.
 */
export const openBy = (open) => (open ? { openBy: (open.topUp && open.topUp.by) || '', openByEmail: (open.topUp && open.topUp.byEmail) || '' } : {});
/**
 * What a caller may see of who asked (the security review of #343): a person gets the name and openByYou (worked out here), never an
 * email; Claude gets neither.
 */
export function openByFor(x, admin) {
  const { openBy: by, openByEmail: em, ...rest } = x || {};
  if (!rest.open || !admin || admin.robot) return rest;
  return { ...rest, openBy: by || '', openByYou: !!em && String(em).toLowerCase() === String(admin.email || '').toLowerCase() };
}
/** The one top-up of no still waiting for a check, or null (one open top-up per payment). */
export const openTopUp = (no, payments) => topUpsOf(no, payments).find((x) => x.status === 'to-check') || null;
/** The top-ups of no that count or may count (waiting or confirmed). */
export const liveTopUps = (no, payments) => topUpsOf(no, payments).filter((x) => LIVE.includes(x.status));
/**
 * The review of #326: a payment with a top-up that counts or waits is never undone, re-opened or changed on its own (its top-up would
 * keep counting money the payment no longer has). Why not, or ''.
 */
export function topUpHold(no, payments, act = 'undo') {
  const t = liveTopUps(no, payments).map((x) => x.no);
  return t.length ? `${no} has a top-up (${t.join(', ')}). Undo or reject ${t.length === 1 ? 'it' : 'them'} first, then ${act} ${no}.` : '';
}
/** What payment p counts now: its own amount and every confirmed top-up of it. */
export function amountNow(p, payments) {
  return r2(Number((p && p.amount) || 0) + topUpsOf(p && p.no, payments).filter((x) => x.status === 'confirmed').reduce((t, x) => t + Number(x.amount || 0), 0));
}
/** A payment and its top-ups are one money for the doubles checks: never "the same money" as each other (rules.possibleDoubles). */
export const sameFamily = (a, b) => !!a && !!b && ((a.topUpOf && (a.topUpOf === b.no || a.topUpOf === b.topUpOf)) || (b.topUpOf && b.topUpOf === a.no));

/**
 * 2.84.1 (the money check of 24 Dec 2026): which saved bank line each bank record is, so each bank money is counted once (pure). A
 * deposit recorded before 2.56.0 has no lineKey; when the same line was tied again as a statement line record, the two are one money,
 * and counting both made the line look twice the payment (about 65 of 106 rows in "Payments smaller than their bank line" were that, and
 * a top-up could be asked and confirmed for money already counted). Now, as Bank vs app reads them (bankgap.js, adminbankgap.js): a
 * statement line record is its own key, a deposit is the line banklines.depositKeys gives it (its lineKey, its old id, or the one line
 * of its date and amount), and the money is what the saved bank line shows. A record that is no saved line (a statement line record
 * under an old key, a deposit whose line cannot be found) is loose: it is never counted, and a payment with one is not topped up
 * (a top-up needs a real line).
 *   deposits and lines: { ...data, id }   bank: { lines: the saved bankLines [{ key, d, desc, in }], depKey: banklines.depositKeys }
 * Returns { byKey: Map(key => { key, amount, day, desc, nos, recs: [{ kind, id }] }), loose: [{ kind, id, nos }] }; only records naming a
 * payment (a statement line record with payNos, a deposit assigned to one).
 */
export function bankRecords(deposits = [], lines = [], bank = {}) {
  const saved = new Map(((bank && bank.lines) || []).filter((l) => l && l.key).map((l) => [String(l.key), l]));
  const depKey = (bank && bank.depKey) || new Map();
  const byKey = new Map(), loose = [];
  const put = (kind, id, key, nos, kept = 0) => {
    const l = key ? saved.get(key) : null;
    if (!l) { loose.push({ kind, id, nos }); return; }
    const o = byKey.get(key) || { key, amount: r2(Math.abs(Number(l.in) || 0)), day: String(l.d || ''), desc: String(l.desc || ''), nos: [], recs: [] };
    o.nos = [...new Set([...o.nos, ...nos])];
    // 2.88.1: a payment moved to a cash line up to R10 more keeps the extra as the fee on the line's record (linemove.MOVE_CASH_EXTRA).
    if (Number(kept) > 0) o.keptFee = Math.max(Number(o.keptFee || 0), r2(Number(kept)));
    // The statement line record first: a top-up is tied to it when confirmed (topUpInTx).
    if (kind === 'line') o.recs.unshift({ kind, id }); else o.recs.push({ kind, id });
    byKey.set(key, o);
  };
  for (const l of lines || []) {
    const id = String((l && (l.id || l.key)) || ''), nos = (l && Array.isArray(l.payNos) ? l.payNos : []).filter(Boolean).map(String);
    if (/^L/.test(id) && nos.length) put('line', id, id, nos, l.keptFee);
  }
  for (const d of deposits || []) {
    if (!d || d.status !== 'assigned') continue;
    const nos = [d.payNo, ...(Array.isArray(d.alsoPays) ? d.alsoPays : [])].filter(Boolean).map(String);
    if (nos.length) put('deposit', String(d.id), depKey.get(d.id) || '', nos);
  }
  return { byKey, loose };
}

/**
 * The bank lines tied to payment no, each saved bank line once (bankRecords), and its loose records. Returns { ties: [{ kind, id, key,
 * amount (the saved line's money in), nos (every payment any of its records names), day, desc, recs }], loose: [{ kind, id, nos }] }.
 * kind and id are the record a top-up is tied to (the statement line record when there is one).
 */
export function bankTies(no, deposits = [], lines = [], bank = {}) {
  return tieIndex(deposits, lines, bank)(no);
}
/**
 * 2.88.2: bankTies for many payments over the same records: the records are gone through once, then each payment's ties are found at
 * once (Claude's candidate runs asked bankTies for every confirmed payment, each going through all 1,800 records again: the server ran
 * out of time, "CPU Time exceeded"). Returns (no) -> { ties, loose }, exactly what bankTies(no, deposits, lines, bank) gives, in the same
 * order. Build it from records read once, and again after anything changes them.
 */
export function tieIndex(deposits = [], lines = [], bank = {}) {
  const { byKey, loose } = bankRecords(deposits, lines, bank);
  const ties = new Map(), lost = new Map();
  const put = (m, n, x) => { const l = m.get(n); if (l) { if (l[l.length - 1] !== x) l.push(x); } else m.set(n, [x]); };
  for (const t of byKey.values()) {
    const row = { kind: t.recs[0].kind, id: t.recs[0].id, key: t.key, amount: t.amount, nos: t.nos, day: t.day, desc: t.desc, recs: t.recs, ...(t.keptFee ? { keptFee: t.keptFee } : {}) };
    for (const n of t.nos) put(ties, n, row);
  }
  for (const x of loose) for (const n of x.nos) put(lost, n, x);
  return (no) => ({ ties: (ties.get(no) || []).map((t) => ({ ...t })), loose: (lost.get(no) || []).slice() });
}
/** The bank lines tied to payment no, each saved line once (bankTies(...).ties). */
export const tiesOf = (no, deposits = [], lines = [], bank = {}) => bankTies(no, deposits, lines, bank).ties;
/** Why a payment with loose bank records is not topped up (bankRecords), or ''. */
export function looseWhy(no, loose = []) {
  const n = (loose || []).length;
  if (!n) return '';
  return `${no} has ${n === 1 ? 'a bank record' : `${n} bank records`} that ${n === 1 ? 'is' : 'are'} not a line of a saved bank statement (${loose.map((x) => (x.kind === 'line' ? `statement line ${String(x.id).slice(0, 7)}` : `deposit ${String(x.id).slice(0, 10)}`)).join(', ')}), so the money cannot be counted once. A top-up needs a real bank line: save that statement in Bank vs app, or put the record right, first.`;
}

/** Is this a cash or ATM deposit (the payment's method, or the bank line's words)? */
export const isCashDeposit = (p, desc = '') => isDepositMethod(p && p.method) || CASH_LINE.test(String(desc || ''));
/** The fee kept on one bank line: R5 on a cash deposit, or what a move kept there (keptFee, up to R10) when that is more (2.88.1). */
export const lineFee = (p, desc = '', kept = 0) => (Number(kept) > 0 ? Math.max(CASH_FEE, r2(Number(kept))) : isCashDeposit(p, desc) ? CASH_FEE : 0);

/**
 * Does a free bank line belong to this member? Its reference names their BP number and no other, or it names none and the payer
 * register knows the payer as paying for them. Returns '' or why not.
 */
export function lineOfMember(line, bp, payers = []) {
  const bps = refBps(String((line && line.desc) || ''));
  if (bps.length) return bps.length === 1 && bps[0] === bp ? '' : `The bank line names ${bps.filter((b) => b !== bp).join(' and ') || bps.join(' and ')}, not only ${bp}.`;
  const known = matchPayers(lineFacts(line && line.desc), payers).some((p) => (p.pays || []).includes(bp));
  return known ? '' : `The bank line does not name ${bp}: no BP number, and the payer is not known as theirs. Choose a line with their BP number or a payer linked to them.`;
}

/** Amounts read on a payment's slip: the phone's read and Claude's (unless it said low), as restore.js slipAmounts. */
export function slipAmounts(p) {
  const out = ((p && p.proofRead && p.proofRead.amounts) || []).map(Number);
  const rr = p && p.robotRead;
  if (rr && rr.confidence !== 'low' && Number(rr.amount) > 0) out.push(Number(rr.amount));
  return [...new Set(out.filter((v) => v > 0))];
}
/** Does the reason name this amount ("The slip shows R150", "150.00")? */
export function amountIn(text, amount) {
  return (String(text || '').replace(/(\d)[ ,](?=\d{3}\b)/g, '$1').match(/\d+(?:[.,]\d{1,2})?/g) || []).some((s) => Math.abs(Number(s.replace(',', '.')) - amount) < CENT);
}
/** Has the payment a slip (its file, or the copy kept in Google Drive)? */
export const hasSlip = (p) => !!(p && (p.file || (p.archived && p.archived.driveId)));

/**
 * Credit added by hand on the day of the payment for the same money (the owner, 24 Dec: some differences were added by hand as money
 * paid ahead). lines: the member's credit history; reasonOf: reads.memberCreditLine's reason ('Added by an admin' for a hand line).
 * Returns the warning, or ''.
 */
export function handCredit(p, diff, lines = [], reasonOf = () => '') {
  const days = new Set([p && p.paidOn, saDay(msOf(p && p.decidedAt) || 0), saDay(msOf(p && p.receivedAt) || 0)].filter((d) => d && d !== '1970-01-01'));
  const hit = (lines || []).find((c) => c && Math.abs(Number(c.amount) - diff) < CENT && reasonOf(c) === 'Added by an admin' && days.has(saDay(msOf(c.at))));
  return hit ? `${rand(diff)} was added by hand as money paid ahead on ${saDay(msOf(hit.at))}${hit.by ? ` by ${hit.by}` : ''}. If that was this money, do not top up: it would be counted twice.` : '';
}

/**
 * Can payment p be topped up to total, and on what? (pure). Everything the checks need, already read:
 *   p: the confirmed payment   payments: the member's payments (any status)   total: the real amount (rand)
 *   ties: tiesOf(p.no, ...)    owners: { [no]: { bp, status, topUpOf } } for every payment on those lines
 *   chosen: a free bank line { key, d, desc, in } the admin picked (only when p has no line), with chosenTie: its statement line record
 *           or null, chosenDeps: deposit records made from it, chosen.copy: whose money it is when it was an undone copy's (2.99.2)   payers: the payer register (for a chosen line with no BP number)
 *   why: the admin's (or Claude's) words   copies: to-check payments recorded from the same bank line (not p's top-ups)
 *   parked: keys of the bank lines involved that are parked in Bank vs app (bankLines park)
 *   loose: p's bank records that are no saved bank line (bankTies, 2.84.1): then no top-up at all, from a line, a chosen line or a slip
 * Returns { stop } or { diff, now, total, basis: 'line' | 'chosen' | 'slip', line: rand or null, ties: [{ kind, id }], key, cash, fee, day }.
 * diff is what the top-up gives: the real amount less what p counts now, less the cash deposit fee (R5 once per cash line).
 */
export function topUpPlan({ p, payments = [], total, ties = [], owners = {}, chosen = null, chosenTie = null, chosenDeps = [], payers = [], why = '', copies = [], parked = [], loose = [], named = false } = {}) {
  if (!p) return { stop: 'Payment not found.' };
  if (p.topUpOf) return { stop: `${p.no} is a top-up of ${p.topUpOf}. Top up ${p.topUpOf} instead.` };
  if (p.status !== 'confirmed') return { stop: `Only a confirmed payment can be topped up. ${p.no} is ${String(p.status || 'not decided').replace(/-/g, ' ')}.` };
  if (p.joinGroup) return { stop: inGroup(p, 'top it up') }; // 2.101.0
  const open = openTopUp(p.no, payments);
  // 2.88.2: who asked it, so a second tap (or a second admin) reads that it is already done and waiting, not a fault.
  // named: only for a person's own call (the security review of #343: Claude, and anything it can read, gets "an admin").
  if (open) return { stop: `${open.no}, a top-up of ${p.no}, is waiting for a check: already asked by ${(named && open.topUp && open.topUp.by) || 'an admin'}, waiting for a second admin to confirm or reject it.` };
  // 2.84.1: a bank record that is no saved line may be the same money as the line counted here, or as a line chosen for it.
  const lw = looseWhy(p.no, loose);
  if (lw) return { stop: lw };
  const amt = r2(total), now = amountNow(p, payments), more = r2(amt - now);
  if (!(amt > 0) || !Number.isFinite(amt)) return { stop: 'Type the real amount: what the bank line or the slip shows.' };
  if (!(more > CENT)) return { stop: `The real amount must be more than ${rand(now)}, what ${p.no} counts now.` };
  const family = (n) => n === p.no || isTopUpOf(owners[n], p.no);
  const live = (n) => owners[n] && LIVE.includes(owners[n].status);
  let basis, line = null, key = '', desc = '', day = '';
  if (ties.length) {
    for (const t of ties) {
      const other = t.nos.filter((n) => live(n) && !family(n));
      const theirs = other.filter((n) => owners[n].bp !== p.bp);
      if (theirs.length) return { stop: `The bank line of ${p.no} is tied to another member's payment too (${theirs.map((n) => `${n} of ${owners[n].bp}`).join(', ')}). A top-up is not possible on it.` };
      if (other.length) return { stop: `The bank line of ${p.no} is also tied to ${other.join(' and ')}. Put that right in Bank vs app first.` };
    }
    if (chosen && !ties.some((t) => t.key === chosen.key)) return { stop: `${p.no} is already tied to a bank line. The real amount is what that line shows.` };
    const park = ties.filter((t) => t.key && (parked || []).includes(t.key));
    if (park.length) return { stop: `The bank line of ${p.no} is parked in Bank vs app. Take it off the parked list first.` };
    line = r2(ties.reduce((s, t) => s + t.amount, 0));
    if (Math.abs(line - amt) >= CENT) return { stop: `The bank line of ${p.no} shows ${rand(line)}. The real amount must be exactly that.` };
    basis = 'line'; desc = ties.map((t) => t.desc).join(' '); key = (ties.find((t) => t.key) || {}).key || ''; day = ties[0].day;
  } else if (chosen) {
    const inAmt = r2(chosen.in);
    if (!(inAmt > 0)) return { stop: 'That bank line is not money in.' };
    // 2.99.2: the line of an undone copy is the money of the payment it is a copy of, and of no other (undoneline.js copyOf).
    if (chosen.copy && chosen.copy.to !== p.no) return { stop: `That bank line was recorded as ${chosen.copy.no}, undone as a copy of ${chosen.copy.to}: it is the money of ${chosen.copy.to}, not of ${p.no}.` };
    if (chosen.park || (parked || []).includes(chosen.key)) return { stop: 'That bank line is parked in Bank vs app. Take it off the parked list first.' };
    if (chosen.hand) return { stop: 'That bank line is tied to money paid ahead that an admin added by hand, so it is already counted.' }; // 2.85.0
    if (chosen.pendingTopUp && chosen.pendingTopUp !== p.no) return { stop: `That bank line is held for top-up ${chosen.pendingTopUp}, waiting for a check.` };
    if (Math.abs(inAmt - amt) >= CENT) return { stop: `The bank line shows ${rand(inAmt)}. The real amount must be exactly that.` };
    const tied = ((chosenTie && chosenTie.payNos) || []).filter(live);
    const theirs = tied.filter((n) => owners[n].bp !== p.bp);
    if (theirs.length) return { stop: `That bank line is tied to another member's payment (${theirs.map((n) => `${n} of ${owners[n].bp}`).join(', ')}).` };
    if (tied.length) return { stop: `That bank line is already tied to ${tied.join(' and ')}.` };
    if (chosenTie && !(chosenTie.payNos || []).length) return { stop: 'That bank line already has a note (dealt with). Put it back on the list in Bank vs app first if that is wrong.' };
    const used = (chosenDeps || []).filter((d) => d && d.status === 'assigned' && live(d.payNo) && owners[d.payNo].status === 'confirmed');
    if (used.length) return { stop: `That bank line was recorded as ${used.map((d) => d.payNo).join(' and ')}.` };
    const notTheirs = lineOfMember(chosen, p.bp, payers);
    if (notTheirs) return { stop: notTheirs };
    const gap = p.paidOn && chosen.d ? Math.round(Math.abs(Date.parse(chosen.d) - Date.parse(p.paidOn)) / DAY) : 0;
    if (gap > LINE_DAYS) return { stop: `That bank line is ${gap} days from ${p.no}'s paid date (${p.paidOn}). Choose its own line (at most ${LINE_DAYS} days apart).` };
    basis = 'chosen'; line = inAmt; key = chosen.key; desc = chosen.desc || ''; day = chosen.d || '';
  } else {
    if (!hasSlip(p)) return { stop: `${p.no} has no bank line and no slip, so nothing shows the larger amount. Choose its bank line, or tie it in Bank vs app first.` };
    // The review of #326: a slip top-up only when a read of the slip (the phone's, or Claude's when it was sure) shows the amount; what an
    // admin types is not enough. Once per payment: a second one needs its bank line.
    if (!slipAmounts(p).some((v) => Math.abs(v - amt) < CENT)) return { stop: `No read of the slip of ${p.no} shows ${rand(amt)}. Tie its bank line first (Bank vs app), then top up from the line.` };
    const slipDone = liveTopUps(p.no, payments).filter((x) => x.topUp && x.topUp.basis === 'slip');
    if (slipDone.length) return { stop: `${p.no} already had a top-up from its slip (${slipDone.map((x) => x.no).join(', ')}). Tie its bank line first, then top up from the line.` };
    const w = cleanWhy(why);
    if (w.length < WHY_MIN) return { stop: `Say what the slip of ${p.no} shows, in at least ${WHY_MIN} letters (it is kept in the log).` };
    basis = 'slip';
  }
  // The owner's decision of 24 Dec 2026: up to R5 more on a cash deposit is the cash deposit fee, kept by the society. When it is more, R5
  // is taken off once per cash line (a top-up already confirmed on that line counts in what p counts now, so the fee is never taken twice).
  // The security review of #341: a line a payment was moved to with a fee kept (keptFee, up to R10) never tops that fee up again.
  const lineFees = basis === 'line' ? ties.map((t) => lineFee(p, t.desc, t.keptFee)) : [isCashDeposit(p, desc) ? CASH_FEE : 0];
  const cash = lineFees.some((x) => x > 0), fee = r2(lineFees.reduce((t, x) => t + x, 0));
  if (cash && more <= fee + CENT) return { stop: `${rand(more)} more on a cash deposit is the cash deposit fee (${rand(fee > CASH_FEE ? fee : CASH_FEE)}, kept by the society). There is no top-up for ${rand(fee > CASH_FEE ? fee : CASH_FEE)} or less on ${fee > CASH_FEE ? 'this' : 'a cash or ATM'} deposit.` };
  const diff = r2(more - fee);
  const before = r2(liveTopUps(p.no, payments).reduce((t, x) => t + Number(x.amount || 0), 0));
  if (before + diff > TOPUP_MAX + CENT) return { stop: `That is ${rand(diff)} more${before ? `, after ${rand(before)} in top-ups already` : ''}. Top-ups of one payment give at most ${rand(TOPUP_MAX)} in all: ask a super admin to look at ${p.no}.` };
  const waiting = (copies || []).filter((x) => x && x.status === 'to-check' && x.no !== p.no && !isTopUpOf(x, p.no));
  if (waiting.length) return { stop: `${waiting.map((x) => x.no).join(' and ')} ${waiting.length === 1 ? 'was' : 'were'} recorded from this bank line and ${waiting.length === 1 ? 'waits' : 'wait'} for a check. It is the same money: withdraw it (the admin who recorded it) or reject it first, then top up.` };
  return { diff, now, total: amt, basis, line, ties: basis === 'line' ? ties.map((t) => ({ kind: t.kind, id: t.id, ...(t.key ? { key: t.key } : {}) })) : [], key, cash, fee, day };
}

/**
 * Waiting payments recorded from the same bank line (pure): deposit records with its key (their lineKey, or the line depositKeys gives
 * them, 2.84.1), or made from it (same day and amount).
 */
export function copiesOf({ key = '', day = '', amount = 0 } = {}, deposits = [], owners = {}, depKey = new Map()) {
  const hit = (d) => d && d.status === 'assigned' && d.payNo && ((key && (d.lineKey === key || depKey.get(d.id) === key)) || (fromStatement(d.id) && d.date === day && Math.abs(Number(d.amount) - amount) < CENT));
  return [...new Set((deposits || []).filter(hit).map((d) => d.payNo))].map((no) => ({ no, ...(owners[no] || {}) })).filter((x) => x.status === 'to-check');
}

/**
 * Confirmed payments whose bank line holds more than they count (pure), for Money > Fix the money, "Payments smaller than their bank
 * line". payments: every to-check and confirmed payment; deposits and lines: { ...data, id }; bank: the saved bank lines and depositKeys
 * (bankRecords, 2.84.1: each saved line counted once, at what the bank shows). Only lines whose payments are one member's one payment and
 * its top-ups. Left out: R5 or less on a cash deposit (the cash deposit fee), a payment that is itself a top-up, and a payment with a bank
 * record that is no saved line (a top-up needs a real line; topUpPlan refuses it too).
 * Returns [{ no, bp, amount (what it counts now), line, diff, d, cash, open (a waiting top-up), suggest (Claude's) }], oldest first.
 */
export function smallerThanLine(payments = [], deposits = [], lines = [], bank = {}) {
  const by = new Map(payments.filter((p) => p && LIVE.includes(p.status)).map((p) => [p.no, p]));
  const { byKey, loose } = bankRecords(deposits, lines, bank);
  // A payment (or its top-up) named by a loose record is never listed.
  const firstOf = (n) => { const x = by.get(n); return x && x.topUpOf ? x.topUpOf : n; };
  const out = new Map(), skip = new Set(loose.flatMap((x) => x.nos).map(firstOf));
  const add = (nos, amount, day, desc, kept) => {
    const ps = [...new Set(nos)].map((n) => by.get(n)).filter(Boolean);
    const firsts = ps.filter((x) => !x.topUpOf);
    if (firsts.length !== 1) return;
    const p = firsts[0];
    if (skip.has(p.no) || p.status !== 'confirmed' || ps.some((x) => x !== p && !isTopUpOf(x, p.no))) return;
    const o = out.get(p.no) || { p, line: 0, day, desc: '', fee: 0 };
    o.line = r2(o.line + amount); o.desc += ` ${desc}`; o.fee = r2(o.fee + lineFee(p, desc, kept));
    out.set(p.no, o);
  };
  for (const t of byKey.values()) add(t.nos, t.amount, t.day, t.desc, t.keptFee);
  const all = [...by.values()];
  const rows = [];
  for (const { p, line, day, fee } of out.values()) {
    const now = amountNow(p, all), diff = r2(line - now - fee), cash = fee > 0;
    if (!(diff > CENT)) continue;
    const open = openTopUp(p.no, all);
    rows.push({ no: p.no, bp: p.bp, amount: now, line, diff, d: day || p.paidOn || '', cash, open: open ? open.no : '', ...openBy(open), ...(p.topUpSuggest ? { suggest: p.topUpSuggest } : {}) });
  }
  // Claude's suggestions on a slip (no bank line) are listed too.
  for (const p of all) if (p.topUpSuggest && p.status === 'confirmed' && !out.has(p.no) && !skip.has(p.no)) {
    const now = amountNow(p, all), open = openTopUp(p.no, all);
    rows.push({ no: p.no, bp: p.bp, amount: now, line: null, diff: r2(Number(p.topUpSuggest.total) - now), d: p.paidOn || '', cash: isCashDeposit(p), open: open ? open.no : '', ...openBy(open), suggest: p.topUpSuggest });
  }
  return rows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.no < b.no ? -1 : 1));
}

