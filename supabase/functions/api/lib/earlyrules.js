// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.8, early help for Help to finish (the owner, 23 December 2026: "a way for the super admin to mark the current R40 amounts to be
// boosts when the time comes. They paid early, before implementation"). Before Help to finish (boost.js) was switched on, some members
// paid an extra R40 meaning it as help for the families whose contributions came in short. To the app it was only a payment: once
// confirmed it became money paid ahead, and money paid ahead pays what the member owes by itself (2.55.1), so it could be used up
// before Help to finish opens. These are the pure rules (tested with made-up data); early.js has the server calls.
//   Mark    a super admin marks part of one payment (waiting for a check, or confirmed) as early help, with a reason and, when the
//           member said so, the families it is for (their contribution numbers). A different full admin approves it (fixes.js kind
//           earlyHelp): money paid ahead is members' money (2.55.1, as takeCredit). At most the payment, at most R50 (the most a member
//           is asked for help to finish in any 30 days, boost.js BOOST_MONTH), and for a confirmed payment at most what the member
//           still has paid ahead.
//   Kept    the marked money leaves money paid ahead with a credit line ("Kept for Help to finish (P-…)") and is kept on the member
//           (member.early): credit never pays a contribution with it. The member's wish comes first: their own contributions are
//           paid from it only when the member taps "Use it for my own payments instead" or two admins give it back.
//   Used    when help to finish opens for a family (start, the nightly run, a full admin's "Use early help money now"), each member
//           with early help for that family gives what they are asked from it, as a gift from money paid ahead: the money comes back
//           to money paid ahead ("Early help used (P-…)") and the gift takes it at once ("Help to finish L-… (C-…)"), so every money
//           check sees it as it sees any gift. The oldest mark first. Never more than the family's ask, what is still missing, or
//           what is kept. Not for the family's own member. A member on hold may give from it (they paid it on purpose; it changes
//           no hold and no support), but a member who left may not.
//   Back    what is not used goes back to money paid ahead (where it pays what is owed, as always) and the member is told on Home:
//           at once for a member who left; when every family it was for has had its help to finish (or can no longer get it); or
//           EARLY_DAYS after the later of the mark and the day Help to finish was switched on; never while a family it can still
//           help is asking. Earlier when two admins give it back (kind earlyBack: a mark nothing was used from is removed).
//   Undo    a payment with early help kept is not undone until it was given back; one whose early help went to a family is undone
//           by hand (as a payment that gave to help finish, 2.55.1).
//   2.62.0  a payment that already gives to help finish can be marked too, but only for the money it leaves over after what it pays
//           and its help (spareOf, aheadOf): the help on it is never counted twice.
// Kept on the member as member.early = { left, marks: [{ pay, amount, left, gave: { C-…: rands }, back, fams, why, by, approvedBy,
// fix, at, done, doneAt }], told: { amount, kind, at } }. Members read only left and told (reads.js).
import * as rules from './rules.js';
import { rand } from './fmt.js'; // amounts as on every page ("R1,500")

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
const ms = rules.toMs, DAY = 864e5;
/** At most this much of one payment (boost.js BOOST_MONTH: the most a member is asked in any 30 days; a unit test keeps them equal). */
export const EARLY_MOST = 50;
/** What a super admin is offered first: the R40 members paid. */
export const EARLY_AMOUNT = 40;
/** Kept this many days after the later of the mark and the day Help to finish was switched on (unless a family it can help asks). */
export const EARLY_DAYS = 30;
/** Suggested from this day: members voted for Help to finish on 21 December 2026, and the first R40 payments came then. */
export const EARLY_FROM = '2026-12-21';
/** Home tells the member about money that went back for this many days. */
export const TOLD_DAYS = 30;

/** The credit lines (nightcheck.js and the member page read them). */
export const keptWhy = (pay) => `Kept for Help to finish (${pay})`;
export const usedWhy = (pay) => `Early help used (${pay})`;
export const backWhy = (pay) => `Early help back to money paid ahead (${pay})`;
export const removedWhy = (pay) => `Early help mark removed (${pay})`;
export const KEPT_LINE = /^Kept for Help to finish \((P-\d+)\)$/;
export const USED_LINE = /^Early help used \((P-\d+)\)$/;
export const BACK_LINE = /^Early help (?:back to money paid ahead|mark removed) \((P-\d+)\)$/;
/** Any early help line (advance.js counts them apart from money paid ahead). */
export const isEarlyLine = (why) => KEPT_LINE.test(String(why || '')) || USED_LINE.test(String(why || '')) || BACK_LINE.test(String(why || ''));

const marksOf = (m) => ((m && m.early && m.early.marks) || []);
const gaveOf = (x) => c2(Object.values((x && x.gave) || {}).reduce((t, v) => t + Number(v || 0), 0));
/** Rands a member has kept for Help to finish now. */
export const earlyLeft = (m) => c2(marksOf(m).reduce((t, x) => t + Math.max(0, Number(x.left || 0)), 0));
/** The marks of one payment that are not removed (a payment is marked once). */
export const marksFor = (m, pay) => marksOf(m).filter((x) => x.pay === pay);
/** Rands a mark may give to a family's help to finish (fams empty: any family). */
const fits = (x, callId) => Number(x.left || 0) > 0 && !x.done && (!(x.fams || []).length || x.fams.includes(callId));
/** Rands kept that may go to this family (by its contribution number). */
export const earlyFor = (m, callId) => c2(marksOf(m).filter((x) => fits(x, callId)).reduce((t, x) => t + Number(x.left || 0), 0));

/** 2.110.0: when the oldest mark that may go to this family was made (ms): the left-over is used oldest mark first (earlymore.js). */
export const earlyAt = (m, callId) => Math.min(...marksOf(m).filter((x) => fits(x, callId)).map((x) => ms(x.at) || 0));

/** "L-0003, L-0004" or ['L-0003'] as a clean list of contribution numbers (at most 6). */
export function famList(v) {
  const raw = Array.isArray(v) ? v : String(v || '').split(/[\s,;]+/);
  return [...new Set(raw.map((x) => String(x || '').trim().toUpperCase()).filter((x) => /^L-\d{4,6}$/.test(x)))].sort().slice(0, 6);
}

/**
 * 2.55.13 (the review of 23 December): what a payment waiting for a check leaves over once it has paid everything it was sent to pay
 * (its items, as adminDecidePayment will share it out: the joining fee and contributions first, with any part already paid), less
 * any help to finish it gives. Only that can be kept as early help: a payment's own contributions come first. The owner's default
 * ("marked money stays kept even if the member owes") is about money paid ahead, never about money a payment was sent to pay: before,
 * R40 marked on a R75 payment for L-0005 kept R40 and paid only R35 of L-0005, and the member went on hold.
 *   facts: { regFee, levy, callAmounts: { L-…: rands }, paid: items already paid (REG, L-…) }. Returns rands (cents).
 */
export function spareOf(p, m, { regFee = 0, levy = 0, callAmounts = {}, paid = null } = {}) {
  if (!p) return 0;
  const help = Math.min(rules.helpTotal(p), Number(p.amount || 0)); // 2.62.0: every family it helps (either shape)
  const done = paid || [...(rules.regPaid(m || {}) ? ['REG'] : []), ...Object.keys((m && m.calls) || {})];
  const a = rules.allocate({ amount: c2(Number(p.amount || 0) - help), items: p.items, regFee, levy, callAmounts, part: (m && m.part) || {}, paid: done, keepRound: rules.keepsRound(p) });
  return c2(a.credit);
}

/**
 * 2.62.0: the money paid ahead a confirmed payment made, without what it gave to help finish (or kept as early help): applied.credit
 * holds the help too (it becomes credit first, then the gift takes it). Help that was not given (the family had closed) stays in it.
 */
export const aheadOf = (p) => c2(Math.max(0, Number((p && p.applied && p.applied.credit) || 0) - Number((p && p.applied && p.applied.boost) || 0) - Number((p && p.applied && p.applied.early) || 0)));

/** The items a payment was sent to pay, for the admin's words ("L-0005"; "what is owed" when none is named). */
const payItems = (p) => ((p && p.items) || []).filter((x) => /^(REG|L-\d+)$/.test(String(x))).join(', ') || 'what is owed';

/**
 * Why this payment may not be marked (the admin's words), or ''. p: the payment; m: its member; amount: whole rands; credit: for a
 * confirmed payment, the member's money paid ahead now. spare (2.55.13): for a payment waiting for a check, what it leaves over after
 * what it pays (spareOf); null when not worked out (the server always works it out).
 */
export function markBlock({ p, m, amount, spare = null }) {
  if (!p) return 'Payment not found.';
  if (!['to-check', 'confirmed'].includes(p.status)) return `${p.no} is ${p.status === 'rejected' ? 'not accepted' : p.status}. Only a payment waiting for a check, or confirmed, can be marked.`;
  if (!m || m.status !== 'active') return `${p.bp} is not an active member, so nothing can be kept for Help to finish.`;
  if (!(Number.isInteger(amount) && amount >= 1 && amount <= EARLY_MOST)) return `Type a whole amount from R1 to ${rand(EARLY_MOST)} (the most a member is asked for help to finish in any 30 days).`;
  if (amount > Number(p.amount || 0)) return `${p.no} is ${rand(p.amount)}, so at most ${rand(p.amount)} can be kept.`;
  if (p.early || marksFor(m, p.no).some((x) => x.done !== 'removed')) return `${p.no} is already marked as early help.`;
  if (p.status === 'to-check' && spare != null && amount > c2(spare)) {
    return c2(spare) >= 1 ? `${p.no} pays ${payItems(p)} first: only ${rand(spare)} of it is left over, so at most ${rand(Math.floor(c2(spare)))} can be kept.`
      : `${p.no} pays ${payItems(p)}: nothing of it is left over, so nothing can be kept for Help to finish.`;
  }
  if (p.status === 'confirmed') {
    const ahead = aheadOf(p), credit = c2(m.credit);
    if (!(ahead > 0)) return rules.helpsGiven(p).length ? `${p.no} gave ${rules.helpWords(rules.helpsGiven(p))} and paid what was owed: nothing of it is left over, so nothing can be kept.` : `${p.no} paid contributions only: none of it is money paid ahead, so nothing can be kept.`;
    if (amount > ahead) return `Only ${rand(ahead)} of ${p.no} became money paid ahead, so at most ${rand(ahead)} can be kept.`;
    if (amount > credit) return credit >= 1 ? `${p.bp} has only ${rand(credit)} paid ahead now: the rest was already used for contributions. At most ${rand(Math.floor(credit))} can be kept.` : `${p.bp} has no money paid ahead now: it was already used for contributions. Nothing can be kept.`;
  }
  return '';
}

/**
 * Keep money of a confirmed payment for Help to finish (in the member's transaction; changes m). It leaves money paid ahead with a
 * credit line, and the mark is kept on the member. mark: { pay, amount, fams, why, by, approvedBy, fix }. Returns the rands kept.
 */
export function keepInTx(m, mark, at = new Date()) {
  const amount = c2(Math.min(Number(mark.amount || 0), Number(m.credit || 0)));
  if (!(amount > 0)) return 0;
  m.credit = c2(Number(m.credit || 0) - amount);
  rules.creditNote(m, { amount: -amount, reason: keptWhy(mark.pay), ref: mark.pay, by: String(mark.by || ''), at });
  const marks = marksOf(m).concat([{ pay: mark.pay, amount, left: amount, gave: {}, back: 0, fams: famList(mark.fams), why: String(mark.why || '').slice(0, 160),
    by: String(mark.by || '').slice(0, 80), approvedBy: String(mark.approvedBy || '').slice(0, 80), ...(mark.fix ? { fix: mark.fix } : {}), at, done: '' }]);
  m.early = { ...(m.early || {}), marks, left: earlyLeft({ early: { marks } }) };
  return amount;
}

/**
 * Take what this member gives one family from their early help, oldest mark first (changes m): the money comes back to money paid
 * ahead with a line for each payment it came from, so the gift (boost.js giveInTx) takes it next. Returns { amount, pay } (pay: the
 * first payment it came from, for the gift's line).
 */
export function takeEarly(m, { no, callId, want, at = new Date(), by = 'The app' }) {
  let need = c2(want), pay = '';
  const marks = marksOf(m).map((x) => ({ ...x, gave: { ...(x.gave || {}) } })).sort((a, b) => (ms(a.at) || 0) - (ms(b.at) || 0));
  for (const x of marks) {
    if (need <= 0.004) break;
    if (!fits(x, callId)) continue;
    const t = c2(Math.min(need, Number(x.left || 0)));
    x.left = c2(Number(x.left) - t); x.gave[no] = c2(Number(x.gave[no] || 0) + t); need = c2(need - t);
    if (x.left <= 0.004) { x.left = 0; x.done = 'used'; x.doneAt = at; }
    m.credit = c2(Number(m.credit || 0) + t);
    rules.creditNote(m, { amount: t, reason: usedWhy(x.pay), ref: x.pay, by, at });
    if (!pay) pay = x.pay;
  }
  m.early = { ...(m.early || {}), marks, left: earlyLeft({ early: { marks } }) };
  return { amount: c2(c2(want) - need), pay };
}

/**
 * Give early help back to money paid ahead (changes m): one payment's marks (pay), or all. kind: 'back' (time is up, or every family
 * had its help), 'left' (the member left), 'member' (the member asked), 'admins' (two admins). A mark nothing was used from that two
 * admins give back is removed ("Early help mark removed"). Returns the rands given back.
 */
export function releaseInTx(m, { kind = 'back', pay = '', at = new Date(), by = 'The app' } = {}) {
  let total = 0;
  const marks = marksOf(m).map((x) => {
    if ((pay && x.pay !== pay) || !(Number(x.left || 0) > 0)) return x;
    const left = c2(x.left), removed = kind === 'admins' && !(gaveOf(x) > 0);
    m.credit = c2(Number(m.credit || 0) + left);
    rules.creditNote(m, { amount: left, reason: removed ? removedWhy(x.pay) : backWhy(x.pay), ref: x.pay, by, at });
    total = c2(total + left);
    return { ...x, left: 0, back: c2(Number(x.back || 0) + left), done: removed ? 'removed' : kind, doneAt: at };
  });
  if (!(total > 0)) return 0;
  m.early = { ...(m.early || {}), marks, left: earlyLeft({ early: { marks } }), told: { amount: total, kind, at } };
  return total;
}

/**
 * Why a mark goes back by itself now, or ''. Pure. mark: one mark with money left; m: the member; onAt: when Help to finish was last
 * switched on (ms, 0: off: nothing goes back by itself, except for a member who left); asking(callId): a family's help to finish is
 * open or waits to open and this member has not given to it yet (and is not its own member); done(callId): that family has had its
 * help to finish (it closed) or can no longer get it.
 */
export function dueBack(mark, { m, now = Date.now(), onAt = 0, asking = () => false, done = () => false }) {
  if (!mark || !(Number(mark.left || 0) > 0) || mark.done) return '';
  if (m && m.status === 'left') return 'left';
  if (!onAt) return '';
  const fams = mark.fams || [];
  if (fams.length ? fams.some(asking) : asking('')) return '';
  if (fams.length && fams.every(done)) return 'families';
  return now >= Math.max(ms(mark.at) || 0, onAt) + EARLY_DAYS * DAY ? 'days' : '';
}

/**
 * Why a payment cannot be undone in the app because of early help, or ''. A payment whose early help went to a family is undone by hand
 * (the gift has gone to the family, as 2.55.1); one with early help still kept is undone after it was given back.
 */
export function earlyUndoBlock(m, no) {
  const marks = marksFor(m, no), gave = c2(marks.reduce((t, x) => t + gaveOf(x), 0)), kept = c2(marks.reduce((t, x) => t + Number(x.left || 0), 0));
  if (gave > 0) return `${no} gave ${rand(gave)} of early help to help finish. Undo it by hand.`;
  if (kept > 0) return `${no} has ${rand(kept)} kept for Help to finish. Give it back first (More, Society settings, Early help), then undo the payment.`;
  return '';
}

/**
 * Payments that look like early help, for a super admin to look at (Claude may read these too, and never marks one): R40, or a
 * contribution and R40 (for example R115 with R75 contributions), sent on or after EARLY_FROM, waiting for a check or confirmed, and
 * not marked. There is no R40 contribution or fee. members: { bp: member } (to leave out marked payments). Newest first, at most 100.
 * 2.62.0: also a payment that already gives to help finish but leaves money over after what it pays and its help (spare, at least
 * R5: a payment can help only the families ticked, so R40 meant for two families of R20 gave R20 and kept R20 as money paid ahead).
 * Only that spare is offered (keep), never the help already on it, with a note for the admin. facts: { regFee, callAmounts } for a
 * payment waiting for a check (spareOf); callOf: { C-…: L-… } (the note names the contribution).
 * 2.103.0: only what can really be kept is offered (markBlock). A R40 that went to a contribution is left out; when the same member's next
 * payment finished that contribution and left money over, that later payment is offered instead, with a note. And what is left over
 * after help is not offered once the member gave to every family still collecting (open: [{ no, gifts: { BP: … } }]): it stays theirs.
 */
export function suggestions(payments, { levy = 75, members = {}, from = EARLY_FROM, regFee = 0, callAmounts = {}, callOf = {}, open = [] } = {}) {
  const fromMs = Date.parse(`${from}T00:00:00+02:00`);
  const looks = (a) => a === EARLY_AMOUNT || (levy > 0 && a > EARLY_AMOUNT && Math.abs((a - EARLY_AMOUNT) / levy - Math.round((a - EARLY_AMOUNT) / levy)) < 1e-9);
  const spare = (p) => (p.status === 'confirmed' ? aheadOf(p) : spareOf(p, members[p.bp] || {}, { regFee, levy, callAmounts }));
  const helped = (p) => (p.status === 'confirmed' ? rules.helpsGiven(p) : rules.helpsOf(p));
  const when = (p) => ms(p.receivedAt) || Date.parse(`${p.paidOn}T12:00:00+02:00`) || 0;
  const gaveAll = (p) => open.length > 0 && open.every((f) => (f.gifts || {})[p.bp] || rules.helpsOf(p).some((h) => h.no === f.no));
  const list = (payments || []).filter((p) => p && ['to-check', 'confirmed'].includes(p.status) && (ms(p.receivedAt) || Date.parse(`${p.paidOn}T12:00:00+02:00`) || 0) >= fromMs)
    .filter((p) => !p.early && !marksFor(members[p.bp], p.no).some((x) => x.done !== 'removed'));
  // A R40 with nothing left over: the member's next payment with money over, when that is not a R40 itself: { its number: the R40's }.
  const instead = {};
  for (const p of list) {
    if (rules.helpsOf(p).length || !looks(c2(p.amount)) || spare(p) >= 5) continue;
    const next = list.filter((x) => x.bp === p.bp && x.no !== p.no && when(x) >= when(p) && !rules.helpsOf(x).length && !looks(c2(x.amount)) && spare(x) >= 5).sort((a, b) => when(a) - when(b))[0];
    if (next) instead[next.no] = p.no;
  }
  return list.map((p) => {
      const h = rules.helpsOf(p).length ? helped(p) : null, left = spare(p);
      if (left < 5 || (h ? gaveAll(p) : !looks(c2(p.amount)) && !instead[p.no])) return null;
      const note = instead[p.no] ? `${instead[p.no]} went to a contribution. The money over is on ${p.no}` : h && !h.length ? `${rand(left)} is money paid ahead (the help on it was not given)` : h ? `${h.map((x) => `${rand(x.amount)}`).join(' and ')} already goes to help for ${h.map((x) => callOf[x.no] || x.no).join(' and ')}; ${rand(left)} more may be for another family` : '';
      return { no: p.no, bp: p.bp, amount: c2(p.amount), status: p.status, paidOn: p.paidOn || '', at: ms(p.receivedAt) || 0, keep: Math.min(h ? EARLY_MOST : EARLY_AMOUNT, Math.floor(left)),
        credit: p.status === 'confirmed' ? c2((members[p.bp] || {}).credit) : null, ...(note ? { note } : {}) };
    }).filter(Boolean)
    .sort((a, b) => b.at - a.at || (a.no < b.no ? 1 : -1)).slice(0, 100);
}

/**
 * The nightly check (pure, nightcheck.js "Early help adds up"): for each member, what is kept is what the marks say, each mark adds up
 * (kept = left + given + back), and the credit history has the same: the lines that kept, used and gave back each payment's money.
 */
export function earlyProblems(members) {
  const out = [];
  for (const m of members || []) {
    const marks = marksOf(m), lines = (m.creditLog || []).filter((e) => isEarlyLine(e.reason));
    if (!marks.length && !lines.length) continue;
    if (Math.abs(c2((m.early || {}).left) - earlyLeft(m)) > 0.009) out.push(`${m.bp}: ${rand((m.early || {}).left)} kept for Help to finish, its marks add up to ${rand(earlyLeft(m))}`);
    const pays = new Set([...marks.map((x) => x.pay), ...lines.map((e) => (String(e.reason).match(/\((P-\d+)\)$/) || [])[1])]);
    for (const pay of pays) {
      const mk = marksFor(m, pay), sum = (re) => c2(lines.filter((e) => re.test(e.reason) && String(e.reason).endsWith(`(${pay})`)).reduce((t, e) => t + c2(e.amount), 0));
      const amount = c2(mk.reduce((t, x) => t + Number(x.amount || 0), 0)), gave = c2(mk.reduce((t, x) => t + gaveOf(x), 0)), back = c2(mk.reduce((t, x) => t + Number(x.back || 0), 0));
      const left = c2(mk.reduce((t, x) => t + Number(x.left || 0), 0));
      if (mk.some((x) => Number(x.left || 0) < -0.004)) out.push(`${m.bp} ${pay}: less than nothing kept`);
      if (Math.abs(amount - left - gave - back) > 0.009) out.push(`${m.bp} ${pay}: ${rand(amount)} kept, but ${rand(left)} left, ${rand(gave)} given and ${rand(back)} back`);
      if (Math.abs(-sum(KEPT_LINE) - amount) > 0.009) out.push(`${m.bp} ${pay}: ${rand(amount)} kept, the credit history shows ${rand(-sum(KEPT_LINE))}`);
      if (Math.abs(sum(USED_LINE) - gave) > 0.009) out.push(`${m.bp} ${pay}: ${rand(gave)} given to families, the credit history shows ${rand(sum(USED_LINE))}`);
      if (Math.abs(sum(BACK_LINE) - back) > 0.009) out.push(`${m.bp} ${pay}: ${rand(back)} back to money paid ahead, the credit history shows ${rand(sum(BACK_LINE))}`);
    }
  }
  return out;
}

/** What a member reads of their early help: only what is kept now and what went back lately (never who marked it, or why). */
export function memberEarly(e, now = Date.now()) {
  if (!e || typeof e !== 'object') return undefined;
  const told = e.told && now - (ms(e.told.at) || 0) <= TOLD_DAYS * DAY ? { amount: c2(e.told.amount), kind: e.told.kind, at: e.told.at } : null;
  return { left: earlyLeft({ early: e }), ...(told ? { told } : {}) };
}
