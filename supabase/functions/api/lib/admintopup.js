// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.83.0, "Top up a payment" (the rules are in topup.js):
//   adminTopUps        full admins (and Claude, numbers only): Money > Fix the money, "Payments smaller than their bank line"; with no, the
//                      facts for one payment's Top up form (what it counts now, its bank line, free lines that name the member)
//   adminTopUp         a full admin asks for a top-up: a new payment for the difference, waiting for a check, recorded by them; a different
//                      full admin confirms it in To do (adminDecidePayment). Never Claude.
//   adminTopUpSuggest  Claude only: suggests a top-up (the same checks), kept on the payment and shown "Suggested by Claude"; a full admin
//                      asks for it (then it is theirs) and a different full admin confirms it
//   adminTopUpDismiss  a full admin takes Claude's suggestion off, with why
//   topUpInTx          adminDecidePayment, inside its save: checks again that the first payment is still confirmed and that the bank line
//                      holds both, and ties the line to the top-up when it is confirmed (topUpPre reads, before that save, which bank
//                      records name the first payment or the chosen line now, so a line tied meanwhile is caught)
// The review of #326 (24 Dec 2026): a free bank line chosen for a top-up is held from the moment it is asked for: the line's record names
// the first payment and the waiting top-up (pendingTopUp), so nobody records it again or ties it elsewhere meanwhile, and it is given
// back as it was when the top-up is rejected.
// 2.109.0: the list and the ask read what an admin already added by hand for the same money (alreadygiven.js): such a payment is under
// "Already given", one on two bank lines says to look at the ties first. For an admin it is a warning (handOk); Claude is refused.
import { onCall, fail, db } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import { isOwnBp } from './alone.js'; // 2.89.1
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { filePayment } from './adminpay.js';
import { rand } from './fmt.js';
import { topUpPlan, bankTies, copiesOf, smallerThanLine, amountNow, cleanWhy, isTopUpOf, lineOfMember, slipAmounts, hasSlip, isCashDeposit, openBy, openByFor, CASH_FEE, TOPUP_MAX, LINE_DAYS } from './topup.js';
import { depositKeys, depositIds, handTied, HAND_TIED, inGroup } from './banklines.js';
import { copyOf, copyLinesOf, takeOver, fromOf } from './undoneline.js';
import { givenMarks } from './alreadygiven.js'; // 2.109.0

const S = (sid) => `societies/${sid}`;
// 2.88.2: whole-collection reads are kept while the collection does not change (ledger.keptAll), so a page and every row of a bulk
// accept read only the collections' stamps when nothing changed (the inbox, Fix the money, Claude's candidate runs).
const all = (sid, c, key, q = (x) => x, id = 'all') => ledger.keptData(`${S(sid)}/${c}`, id, q(db().collection(`${S(sid)}/${c}`)), key, c);
const PAY = /^P-\d{4,6}$/, LINE_KEY = /^L[0-9a-f]{16}$/;
const CENT = 0.005;
/** The fields of a payment the top-up checks read for every payment (the rest stays in the database). */
export const TOPUP_FIELDS = ['no', 'bp', 'amount', 'status', 'topUpOf', 'topUp', 'topUpSuggest', 'topUpOpen', 'joinGroup', 'method', 'paidOn', 'file', 'archived', 'proofRead', 'robotRead', 'decidedAt', 'receivedAt'];
const livePays = (sid) => all(sid, 'payments', 'no', (q) => ledger.only(q.where('status', 'in', ['to-check', 'confirmed']), TOPUP_FIELDS), 'topup-live');
const withId = (sid, c, key) => ledger.keptAll(`${S(sid)}/${c}`, 'all', db().collection(`${S(sid)}/${c}`), key, c).then((d) => d.map((x) => ({ ...x.data(), id: x.id })));
/**
 * 2.84.1: the saved bank lines and which line each deposit is (banklines.depositKeys, as Bank vs app reads them), so a deposit recorded
 * before 2.56.0 and the statement line record of the same line are one money (topup.js bankRecords).
 */
export async function bankOf(sid, deposits) {
  const lines = await all(sid, 'bankLines', 'key');
  return { lines, depKey: depositKeys(deposits, lines, await depositIds(lines)) };
}
/** How the real amount is known, in words for the log and the confirm card. */
const basisWords = (plan) => (plan.basis === 'line' ? `its bank line shows ${rand(plan.line)}` : plan.basis === 'chosen' ? `the bank line chosen for it shows ${rand(plan.line)}` : `its slip shows ${rand(plan.total)}`);

/** Everything the checks of one payment need, read once. key: a free bank line the admin chose (only when the payment has none). */
export async function topUpFacts(sid, no, key = '') {
  if (!PAY.test(String(no || ''))) fail('Payment not found.');
  if (key && !LINE_KEY.test(String(key))) fail('That bank line was not found. Choose it again.');
  const pRef = db().doc(`${S(sid)}/payments/${no}`);
  const [snap, payments, deposits, lines] = await Promise.all([pRef.get(), livePays(sid), withId(sid, 'deposits', 'id'), withId(sid, 'statementLines', 'key')]);
  if (!snap.exists) fail('Payment not found.');
  const p = snap.data();
  const owners = Object.fromEntries(payments.map((x) => [x.no, { bp: x.bp, status: x.status, topUpOf: x.topUpOf || '' }]));
  const mine = payments.filter((x) => x.bp === p.bp);
  // 2.84.1: each saved bank line once (an old deposit and its statement line are one money); records that are no saved line are loose.
  const bank = await bankOf(sid, deposits);
  const { ties, loose } = bankTies(no, deposits, lines, bank);
  let chosen = null, chosenTie = null, chosenDeps = [], payers = [];
  if (key && !ties.length) {
    const l = (await db().doc(`${S(sid)}/bankLines/${key}`).get()).data();
    if (!l) fail('That bank line was not found. Save the statement in Bank vs app first.');
    chosen = { key, d: l.d, desc: l.desc || '', in: Number(l.in || 0), park: !!l.park, hand: handTied(l) };
    chosenTie = lines.find((x) => x.id === key) || null;
    chosenDeps = deposits.filter((d) => d.lineKey === key || bank.depKey.get(d.id) === key);
    payers = (await all(sid, 'payers', 'id').catch(() => [])).filter((x) => x && !x.removed);
    // 2.99.2: the line of an undone copy: whose money it is (undoneline.js), so only that payment is topped up from it.
    chosen.copy = (await copyLinesOf(sid, { ties: chosenTie ? [{ ...chosenTie, key }] : [], deposits: chosenDeps, depKey: new Map(chosenDeps.map((d) => [d.id, key])), payments })).get(key) || null;
  }
  const copies = ties.length ? ties.flatMap((t) => copiesOf({ key: t.key || '', day: t.day, amount: t.amount }, deposits, owners, bank.depKey))
    : chosen ? copiesOf({ key, day: chosen.d, amount: chosen.in }, deposits, owners, bank.depKey) : [];
  // Its bank lines parked in Bank vs app (the review of #326: never a top-up on a parked line).
  const tieKeys = [...new Set(ties.map((t) => t.key).filter((k) => LINE_KEY.test(String(k || ''))))];
  const parked = tieKeys.length ? (await db().getAll(...tieKeys.map((k) => db().doc(`${S(sid)}/bankLines/${k}`)))).filter((x) => x.exists && x.data().park).map((x) => x.id) : [];
  return { p, pRef, payments: mine, owners, ties, loose, chosen, chosenTie, chosenDeps, payers, copies, deposits, lines, parked, bank, live: payments };
}

/**
 * A chosen free bank line, read again in the save that asks for the top-up (the review of #326): still saved, not parked, with no
 * note and no payment that counts or waits on it. Fails with why not.
 */
async function lineFree(sid, sl, bl, tx) {
  if (!bl || !bl.exists) fail('That bank line was not found. Save the statement in Bank vs app first.');
  if (bl.data().park) fail('That bank line is parked in Bank vs app. Take it off the parked list first.');
  if (handTied(bl.data())) fail(HAND_TIED); // 2.85.0
  if (!sl || !sl.exists) return;
  const nos = sl.data().payNos || [];
  if (!nos.length) fail('That bank line already has a note (dealt with). Put it back on the list in Bank vs app first if that is wrong.');
  for (const n of nos) {
    const x = (await tx.get(db().doc(`${S(sid)}/payments/${n}`))).data();
    if (x && ['to-check', 'confirmed'].includes(x.status)) fail(`That bank line is tied to ${n} now. Choose it again.`);
  }
}
/**
 * Hold a chosen bank line for a waiting top-up: its record names the first payment and the top-up (pendingTopUp), so recording it again
 * (adminRecordFromStatement), tying it (Bank vs app) or the app's own ties see it as used. What it held before is kept (pendingBefore),
 * to give it back as it was if the top-up is rejected (topUpInTx).
 */
function holdLine(tx, ref, st, bl, { o, no, admin, at }) {
  const had = st && st.exists ? st.data() : null;
  const row = { key: ref.id, d: bl.d, desc: bl.desc || '', amount: Number(bl.in), payNos: [o.no, no], bp: o.bp, how: 'topup', pendingTopUp: no,
    pendingBefore: had ? { payNos: had.payNos || [], how: had.how || '', note: had.note || '' } : null,
    note: `Held for top-up ${no} of ${o.no}, asked by ${admin.name}: waiting for a check`.slice(0, 160), by: admin.name, byEmail: admin.email, at };
  if (had) tx.update(ref, row); else tx.create(ref, row);
}

/** 2.109.0: every member's confirmed credit changes (what admins took off again), for givenMarks: kept while none changes. */
export const creditChanges = (sid) => all(sid, 'creditChanges', 'no');
/** A member's credit, as givenMarks reads it, from everyone's: (bp) => { log, docs, changes }. */
export function creditBy(members, docs, changes) {
  const by = (list) => { const m = new Map(); for (const x of list || []) m.set(x.bp, (m.get(x.bp) || []).concat([x])); return m; };
  const logs = new Map((members || []).map((m) => [m.bp, m.creditLog || []])), d = by(docs), k = by(changes);
  return (bp) => ({ log: logs.get(bp) || [], docs: d.get(bp) || [], changes: k.get(bp) || [] });
}
/** The marks of the whole list: the credit history of everyone in three reads, together (never one member after another). */
async function listMarks(sid, rows, facts) {
  if (!rows.length) return new Map();
  const [members, docs, changes] = await Promise.all([all(sid, 'members', 'bp', (q) => ledger.only(q, ['bp', 'creditLog']), 'credit-logs'), all(sid, 'credits', 'id'), creditChanges(sid)]);
  return givenMarks(rows, { ...facts, creditOf: creditBy(members, docs, changes) });
}
/**
 * 2.109.0: was the difference this top-up would give already given, or are its bank lines to be looked at first (alreadygiven.js)? Worked
 * out as for the list, with every row of the member, so a page, the list and the ask always say the same. plan: topUpPlan's. Returns the
 * mark or null. (Before 2.109.0 only the same day and exactly the same amount were looked at, topup.handCredit.)
 */
export async function topUpMark(sid, f, plan) {
  const p = f.p, mine = (c) => db().collection(`${S(sid)}/${c}`).where('bp', '==', p.bp).limit(ledger.LEDGER_MAX).get().then((x) => x.docs.map((d) => d.data()));
  const [m, docs, changes] = await Promise.all([db().doc(`${S(sid)}/members/${p.bp}`).get(), mine('credits'), mine('creditChanges')]);
  const rows = smallerThanLine(f.live, f.deposits, f.lines, f.bank).filter((r) => r.bp === p.bp && r.no !== p.no);
  const its = plan.basis === 'line' ? f.ties.map((t) => ({ d: t.day, amount: t.amount })) : plan.basis === 'chosen' ? [{ d: plan.day, amount: plan.line }] : [];
  rows.push({ no: p.no, bp: p.bp, diff: plan.diff, fee: plan.fee, line: plan.total, lines: its, d: plan.day || p.paidOn || '' });
  const pays = new Map(f.live.map((x) => [x.no, x]));
  return givenMarks(rows, { payOf: (n) => (n === p.no ? p : pays.get(n)), creditOf: () => ({ log: (m.data() || {}).creditLog || [], docs, changes }), bank: f.bank, deposits: f.deposits, lines: f.lines }).get(p.no) || null;
}

/**
 * The free money-in lines that name this member near the payment's date, for its Top up form (only when it has no bank line). 2.99.2: and
 * the line of an undone copy of this payment (undoneline.js), which its records still show as used.
 */
async function freeLines(sid, f, now) {
  const tied = new Set(f.lines.filter((l) => /^L/.test(l.id)).map((l) => l.id));
  // 2.84.1: a line an old deposit (no lineKey) was recorded from is not free either (depositKeys, as Bank vs app).
  const viaDeposit = new Set(f.deposits.filter((d) => ['assigned', 'set aside'].includes(d.status)).map((d) => (d.lineKey || f.bank.depKey.get(d.id) || '')).filter(Boolean));
  const payers = (await all(sid, 'payers', 'id').catch(() => [])).filter((x) => x && !x.removed);
  const lines = f.bank.lines;
  const copies = await copyLinesOf(sid, { ties: f.lines.map((l) => ({ ...l, key: l.id })), deposits: f.deposits, depKey: f.bank.depKey, payments: f.live });
  const free = (k) => (copies.has(k) ? copies.get(k).to === f.p.no : !tied.has(k) && !viaDeposit.has(k));
  const near = (d) => f.p.paidOn && d && Math.abs(Date.parse(d) - Date.parse(f.p.paidOn)) / 864e5 <= LINE_DAYS;
  return lines.filter((l) => Number(l.in) > now + CENT && free(l.key) && !l.park && !handTied(l) && near(l.d) && !lineOfMember(l, f.p.bp, payers))
    .slice(0, 20).map((l) => ({ key: l.key, d: l.d, amount: Number(l.in), desc: String(l.desc || '').slice(0, 80) }));
}

/**
 * Full admins (and Claude, numbers only): the payments smaller than their bank line, or, with no, one payment's facts for its Top up form.
 */
export const adminTopUps = onCall(async (req) => {
  const { sid, no } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  if (!no) {
    const [payments, deposits, lines] = await Promise.all([livePays(sid), withId(sid, 'deposits', 'id'), withId(sid, 'statementLines', 'key')]);
    const bank = await bankOf(sid, deposits), found = smallerThanLine(payments, deposits, lines, bank), pays = new Map(payments.map((x) => [x.no, x]));
    // 2.109.0: what was given by hand already, or is tied to two lines (alreadygiven.js): days and amounts only, so Claude reads it too.
    const marks = await listMarks(sid, found, { payOf: (n) => pays.get(n), bank, deposits, lines });
    const rows = found.map((r) => (marks.has(r.no) ? { ...r, mark: marks.get(r.no).state, say: marks.get(r.no).say } : r)).map((r) => (admin.robot && r.suggest ? { ...r, suggest: { total: r.suggest.total, at: r.suggest.at } } : r))
      .map((r) => openByFor(r, admin)); // never an email to a page; no name to Claude
    return { rows, max: TOPUP_MAX, fee: CASH_FEE };
  }
  const f = await topUpFacts(sid, no);
  const p = f.p, now = amountNow(p, f.payments), open = f.payments.find((x) => isTopUpOf(x, p.no) && x.status === 'to-check');
  const line = f.ties.length ? { total: Math.round(f.ties.reduce((t, x) => t + x.amount, 0) * 100) / 100, d: f.ties[0].day } : null;
  const candidates = !line && !f.loose.length && p.status === 'confirmed' && !p.topUpOf ? await freeLines(sid, f, now) : [];
  const plan = line || f.loose.length ? topUpPlan({ ...f, total: line ? line.total : 0, named: !admin.robot }) : null;
  const mark = line && plan && !plan.stop ? await topUpMark(sid, f, plan) : null;
  return {
    pay: { no: p.no, bp: p.bp, amount: Number(p.amount), now, status: p.status, method: p.method || '', paidOn: p.paidOn || '', slip: hasSlip(p), slips: slipAmounts(p), cash: isCashDeposit(p), topUpOf: p.topUpOf || '' },
    line, candidates: admin.robot ? candidates.map(({ desc, ...x }) => x) : candidates, ...openByFor({ open: open ? open.no : '', ...openBy(open) }, admin),
    // What a top-up to its bank line would give (after the cash deposit fee), or why not.
    // 2.84.1: with a bank record that is no saved line, why not (no line, no chosen line and no slip is offered).
    ...(plan ? { preview: plan.stop ? { stop: plan.stop } : { diff: plan.diff, fee: plan.fee } } : {}),
    ...(mark ? { mark: mark.state, say: mark.say, ask: mark.ask } : {}), // 2.109.0: the page asks with these words, not as a plain top-up
    ...(p.topUpSuggest ? { suggest: admin.robot ? { total: p.topUpSuggest.total } : p.topUpSuggest } : {}), max: TOPUP_MAX, fee: CASH_FEE,
  };
});

/**
 * A full admin asks for a top-up of a confirmed payment: { no, total (the real amount), key (a free bank line, only for a payment with
 * none), why (needed for a slip), handOk (after the hand-credit warning), allowDup (after a possible duplicate) }. Makes the top-up
 * payment for the difference, waiting for a check; a different full admin confirms it. Never Claude, never for the admin's own membership.
 */
export const adminTopUp = onCall(async (req) => {
  const { sid, no, total, key, why, handOk, allowDup } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  return askTopUp(sid, admin, society, { no, total, key, why, handOk, allowDup });
});

/**
 * Ask for a top-up as this full admin (adminTopUp, and 2.84.0 a top-up Claude proposed and a full admin accepted, adminproposals.js).
 * suggestion: Claude's, when it comes from a proposal ({ by, byEmail: the admin Claude works for, total, why, proposal }): kept on the
 * top-up as "suggested by Claude", so the admin Claude works for never confirms it (rules.confirmBlock), as for a suggestion on the payment.
 */
export async function askTopUp(sid, admin, society, { no, total, key, why, handOk, allowDup, suggestion = null } = {}) {
  if (!admin || admin.robot) fail('Claude (the robot) cannot do this. A person must do it in the app.');
  const f = await topUpFacts(sid, no, key ? String(key) : '');
  const p = f.p;
  notOwnBp(admin, p.bp, 'its payments', 'top up');
  const plan = topUpPlan({ ...f, total: Number(total), why, named: true }); // a person (Claude is refused above)
  if (plan.stop) fail(plan.stop);
  const hand = ((await topUpMark(sid, f, plan)) || {}).ask || ''; // 2.109.0: given by hand already, or two bank lines
  if (hand && handOk !== true) fail(`Possible double: ${hand}`);
  const w = cleanWhy(why), at = new Date(), sug = suggestion || p.topUpSuggest || null;
  const day = p.paidOn || rules.saDay(rules.whenMs(p.decidedAt) || Date.now());
  const topUp = { of: p.no, total: plan.total, was: plan.now, diff: plan.diff, basis: plan.basis, ...(plan.line != null ? { line: plan.line } : {}), ties: plan.ties, key: plan.basis === 'chosen' ? plan.key : '',
    day, why: w, by: admin.name, byEmail: admin.email, at, ...(hand ? { hand } : {}), ...(plan.fee ? { fee: plan.fee } : {}),
    // For the admin who confirms it (the review of #326): the first payment's slip and what was read on it.
    ofFile: p.file || '', slips: slipAmounts(p),
    // The admin Claude works for may ask for it, never confirm it (rules.confirmBlock, the owner's decision on the review of #326).
    ...(sug ? { suggestedBy: sug.by || 'Claude', suggestedByEmail: String(sug.byEmail || '').toLowerCase(), suggestedTotal: Number(sug.total) || 0, suggestedWhy: sug.why || '', ...(sug.proposal ? { proposal: sug.proposal, origBy: [p.recordedBy, p.proofAddedByEmail, p.payLinkBy && p.payLinkBy.byEmail].filter(Boolean).map((e) => String(e).toLowerCase()), needSlip: hasSlip(p) } : {}) } : {}) };
  const note = `Top-up of ${p.no}: ${basisWords(plan)}; ${p.no} counts ${rand(plan.now)}${plan.fee ? `, less the cash deposit fee (${rand(plan.fee)}, kept by the society)` : ''}, so ${rand(plan.diff)} more. Asked by ${admin.name}${sug ? ` (suggested by ${sug.by || 'Claude'})` : ''}${w ? `: ${w}` : ''}. It counts from when it is confirmed`
    + `${hand ? `. ${hand} ${admin.name} said it is not` : ''}`;
  const origRef = f.pRef;
  // A free bank line chosen for it (the review of #326): held in the same save, so nobody records or ties it meanwhile.
  const slRef = plan.basis === 'chosen' ? db().doc(`${S(sid)}/statementLines/${plan.key}`) : null;
  const blRef = plan.basis === 'chosen' ? db().doc(`${S(sid)}/bankLines/${plan.key}`) : null;
  const r = await filePayment(sid, admin, society, { bp: p.bp, items: [], amount: plan.diff, paidOn: day, method: p.method || 'EFT', from: `Top-up of ${p.no}`, source: 'topup', note, allowDup: allowDup === true, topUp,
    claim: { refs: slRef ? [origRef, slRef, blRef] : [origRef],
      // Checked again in the save: still confirmed, and no other top-up of it waiting (two admins at once make one, never two).
      check: async ([snap, sl, bl], tx) => {
        const o = snap.exists ? snap.data() : null;
        if (!o || o.status !== 'confirmed') fail(`${p.no} is not confirmed any more.`);
        if (o.joinGroup) fail(inGroup(o, 'top it up')); // 2.101.0
        if (o.topUpOpen) {
          const x = (await tx.get(db().doc(`${S(sid)}/payments/${o.topUpOpen}`))).data();
          if (x && x.status === 'to-check') fail(`${o.topUpOpen}, a top-up of ${p.no}, is waiting for a check: already asked by ${(x.topUp && x.topUp.by) || 'an admin'}, waiting for a second admin to confirm or reject it.`);
        }
        if (slRef) await lineFree(sid, sl, bl, tx);
      },
      write: (tx, newNo, mbp, snaps) => {
        tx.update(origRef, { topUpOpen: newNo, ...(sug && (p.topUpSuggest || !suggestion) ? { topUpSuggest: null, topUpSuggestDone: { ...sug, asked: newNo, askedBy: admin.name, askedAt: at } } : {}) });
        if (slRef) holdLine(tx, slRef, snaps[1], snaps[2].data(), { o: p, no: newNo, admin, at });
      } } });
  await log(sid, admin, 'Top-up asked', `${r.no} ${p.bp} ${rand(plan.diff)}: top-up of ${p.no} from ${rand(plan.now)} to ${rand(plan.total)} (${basisWords(plan)})${sug ? `, suggested by ${sug.by || 'Claude'}` : ''}${w ? `: ${w}` : ''}${hand ? `; warned: ${hand}` : ''}. A different admin confirms it`);
  return { payNo: r.no, of: p.no, diff: plan.diff, items: r.items, plan: r.plan, ...(r.held ? { held: r.held } : {}) };
}

/** Claude's words on a suggestion: numbers and plain words only (no line words, no names), as adminbankgap.js cleanWhy. */
const robotWhy = (s) => String(s || '').replace(/[^A-Za-z0-9 .,:;()\-/R]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);

/**
 * Claude only (2.83.0, the owner: "give Claude more permission but two admins approve"): suggests top-ups, { items: [{ no, total, key?,
 * why }] } (at most 50). The same checks as asking for one; each one that passes is kept on the payment (topUpSuggest) and shown in Fix
 * the money as "Suggested by Claude". Nothing else changes: a full admin asks for it and a different full admin confirms it.
 */
export const adminTopUpSuggest = onCall(async (req) => {
  const { sid, items } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true, robot: true });
  if (!admin.robot) fail('Only Claude suggests top-ups this way. An admin taps "Top up this payment".');
  const list = (Array.isArray(items) ? items : []).slice(0, 50);
  if (!list.length) fail('Nothing to suggest.');
  const saved = [], refused = [];
  for (const it of list) {
    const no = String((it && it.no) || '');
    try {
      const f = await topUpFacts(sid, no, it.key ? String(it.key) : '');
      if (isOwnBp(admin, f.p.bp)) throw new Error(`${f.p.bp} is the membership of the admin Claude works for: a different admin looks at it.`);
      const why = robotWhy(it.why);
      const plan = topUpPlan({ ...f, total: Number(it.total), why });
      if (plan.stop) throw new Error(plan.stop);
      // 2.109.0: Claude never suggests one that was given by hand already or whose ties come first; not sure: suggested with the warning.
      const mark = await topUpMark(sid, f, plan), hand = (mark || {}).ask || '';
      if (mark && mark.state !== 'check') throw new Error(hand);
      // byEmail: the admin Claude works for, who may ask for it but never confirm it (rules.confirmBlock).
      const sug = { total: plan.total, diff: plan.diff, basis: plan.basis, key: plan.basis === 'chosen' ? plan.key : '', why, ...(hand ? { hand } : {}), by: admin.name, byEmail: String(admin.forEmail || admin.email || '').toLowerCase(), at: new Date() };
      await f.pRef.update({ topUpSuggest: sug });
      await log(sid, admin, 'Top-up suggested by Claude', `${no} ${f.p.bp}: ${rand(plan.now)} to ${rand(plan.total)}, ${rand(plan.diff)} more (${basisWords(plan)})${why ? `: ${why}` : ''}${hand ? `; ${hand}` : ''}. A full admin asks for it, a different one confirms it`);
      saved.push({ no, diff: plan.diff });
    } catch (e) { refused.push({ no, why: String((e && e.message) || e).slice(0, 300) }); }
  }
  return { saved, refused };
});

/** A full admin takes Claude's suggestion off a payment, with why (kept on the payment and in the log). Never Claude. */
export const adminTopUpDismiss = onCall(async (req) => {
  const { sid, no, why } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const w = cleanWhy(why);
  if (w.length < 3) fail('Say why (it is kept in the log).');
  if (!PAY.test(String(no || ''))) fail('Payment not found.');
  const ref = db().doc(`${S(sid)}/payments/${no}`);
  const s = await db().runTransaction(async (tx) => {
    const p = (await tx.get(ref)).data();
    if (!p || !p.topUpSuggest) fail('There is no suggestion on this payment any more.');
    tx.update(ref, { topUpSuggest: null, topUpSuggestDone: { ...p.topUpSuggest, dismissed: true, dismissedBy: admin.name, why: w, at: new Date() } });
    log(sid, admin, 'Top-up suggestion dismissed', `${no} ${p.bp}: Claude suggested ${rand(p.topUpSuggest.total)}: ${w}`, tx);
    return p.topUpSuggest;
  });
  return { ok: true, total: s.total };
});

/** A deposit record made from a statement line (adminRecordFromStatement), not one added by hand. As adminpay.js fromStatement. */
const fromStatement = (id) => /^line[0-9a-f]{24}$/.test(String(id || ''));

/**
 * Before adminDecidePayment's save, for a top-up (the review of #326; a save reads records, never lists): which bank records name its
 * first payment now, and, for a chosen line, which deposit records were made from that line. topUpInTx reads each of them again in the
 * save. 2.84.1: also which saved bank line each deposit is (banklines.depositKeys; a deposit from before 2.56.0 has no lineKey), so the
 * confirm counts each bank money once. Returns { paths: { [path]: 'tie' | 'copy' }, depKey: { [deposit id]: line key } } or null for any
 * other payment.
 */
export async function topUpPre(sid, p) {
  if (!p || !p.topUpOf) return null;
  const t = p.topUp || {}, o = p.topUpOf;
  const [deposits, lines] = await Promise.all([withId(sid, 'deposits', 'id'), withId(sid, 'statementLines', 'key')]);
  const bank = await bankOf(sid, deposits);
  const b = t.basis === 'chosen' && LINE_KEY.test(String(t.key || '')) ? bank.lines.find((l) => l.key === t.key) || null : null;
  const paths = {}, depKey = {};
  for (const l of lines) if ((l.payNos || []).includes(o)) paths[`${S(sid)}/statementLines/${l.id}`] = 'tie';
  for (const d of deposits) if (d.status === 'assigned' && (d.payNo === o || (d.alsoPays || []).includes(o))) paths[`${S(sid)}/deposits/${d.id}`] = 'tie';
  if (b) {
    for (const d of deposits) if (d.lineKey === t.key || bank.depKey.get(d.id) === t.key || (fromStatement(d.id) && d.date === b.d && Math.abs(Number(d.amount) - Number(b.in)) < CENT)) paths[`${S(sid)}/deposits/${d.id}`] ||= 'copy';
  }
  for (const d of deposits) if (bank.depKey.has(d.id)) depKey[d.id] = bank.depKey.get(d.id);
  return { paths, depKey };
}

/**
 * 2.84.1: which saved bank line a bank record read in the save is, or '' (pure, given the bank lines read in the save). A statement line
 * record is its own key; a deposit is its lineKey, or the line depositKeys gave it before the save when that line still has the deposit's
 * day and amount. bankLine: (key) => the saved line's data or null.
 */
export function savedKeyOf(path, d, bankLine, depKey = {}) {
  if (!d) return '';
  const id = String(path).split('/').pop();
  if (/\/statementLines\//.test(path)) return bankLine(id) ? id : '';
  if (d.lineKey && bankLine(d.lineKey)) return d.lineKey;
  const k = depKey[id], l = k ? bankLine(k) : null;
  return l && String(d.date || '') === String(l.d || '') && Math.abs(Math.abs(Number(d.amount) || 0) - Math.abs(Number(l.in) || 0)) < CENT ? k : '';
}

/**
 * Inside adminDecidePayment's save, for a top-up (p.topUpOf), before anything is written: reads the first payment, the bank records that
 * name it (pre: topUpPre) and the payments on them. Confirming: the first payment must still be confirmed, tied to the same bank records
 * as when the top-up was asked (a line tied meanwhile: ask again on that line), with no other payment on them, and what is tied to the
 * line with the top-up may never be more than the line less the cash deposit fee (a slip: never more than the slip shows). Returns
 * write(tx), which ties the line to the top-up (confirmed), gives a held line back as it was (rejected), and clears the first payment's
 * open top-up either way.
 */
export async function topUpInTx(tx, sid, p, decision, pre = null) {
  const t = p.topUp || {}, oRef = db().doc(`${S(sid)}/payments/${p.topUpOf}`);
  const o = (await tx.get(oRef)).data();
  if (!o) fail(`${p.topUpOf}, the payment this tops up, was not found. Reject this top-up.`);
  const clear = (tx2, more = {}) => tx2.update(oRef, { ...(o.topUpOpen === p.no ? { topUpOpen: null } : {}), ...more });
  const heldRef = t.basis === 'chosen' && LINE_KEY.test(String(t.key || '')) ? db().doc(`${S(sid)}/statementLines/${t.key}`) : null;
  const held = heldRef ? await tx.get(heldRef) : null;
  const holding = !!(held && held.exists && held.data().pendingTopUp === p.no);
  if (decision !== 'confirmed') {
    return { write: (tx2) => { if (holding) giveBack(tx2, heldRef, held.data(), o.no, p.no); clear(tx2); } };
  }
  if (o.status !== 'confirmed') fail(`${o.no}, the payment this tops up, is ${String(o.status || '').replace(/-/g, ' ')} now. Reject this top-up.`);
  if (heldRef && !holding) fail(`The bank line chosen for ${p.no} is not held for it any more. Reject this top-up, or ask again.`);
  // Every bank record that named the first payment, or was made from the chosen line, read again in this save.
  const prePaths = Object.keys((pre && pre.paths) || {});
  const tieRefs = (t.ties || []).map((x) => db().doc(`${S(sid)}/${x.kind === 'deposit' ? 'deposits' : 'statementLines'}/${x.id}`));
  const want = new Set([...tieRefs.map((r) => r.path), ...(heldRef ? [heldRef.path] : [])]);
  const paths = [...new Set([...tieRefs.map((r) => r.path), ...prePaths])].filter((x) => !heldRef || x !== heldRef.path);
  const docs = {};
  for (const path of paths) { const x = await tx.get(db().doc(path)); docs[path] = x.exists ? x.data() : null; }
  if (heldRef) docs[heldRef.path] = held.data();
  const names = (d) => !!d && ((d.payNos || []).includes(o.no) || ((d.status === 'assigned') && (d.payNo === o.no || (d.alsoPays || []).includes(o.no))));
  const tieDocs = tieRefs.map((r) => docs[r.path]);
  // The review of #326: the tie records must still name the first payment.
  if (tieDocs.some((d) => !names(d))) fail(`The bank line of ${o.no} is no longer tied to it. Reject this top-up, or ask again.`);
  // 2.84.1: which saved bank line each record naming the first payment is, read in this save, so each bank money counts once.
  const bankDocs = {};
  const keyOf = async (path, d) => {
    const cand = [/\/statementLines\//.test(path) ? path.split('/').pop() : '', d && d.lineKey, d && (pre && pre.depKey || {})[path.split('/').pop()]].filter((k) => LINE_KEY.test(String(k || '')));
    for (const k of cand) if (!(k in bankDocs)) { const x = await tx.get(db().doc(`${S(sid)}/bankLines/${k}`)); bankDocs[k] = x.exists ? x.data() : null; }
    return savedKeyOf(path, d, (k) => bankDocs[k] || null, (pre && pre.depKey) || {});
  };
  const tieKeys = new Map(); // key => the record a top-up is tied to (the statement line record when there is one)
  for (const r of tieRefs) {
    const k = await keyOf(r.path, docs[r.path]);
    if (!k) fail(`A bank record of ${o.no} (${r.id.slice(0, 10)}) is not a line of a saved bank statement, so its money cannot be counted once. Reject this top-up: a top-up needs a real bank line.`);
    if (!tieKeys.has(k) || /\/statementLines\//.test(r.path)) tieKeys.set(k, r);
  }
  // The first payment tied to another bank record meanwhile (a slip top-up whose line was found, or a second line): ask again on it.
  // A record of the same saved line (an old deposit and its statement line) is the same money, not another tie.
  const extra = [];
  for (const [path, d] of Object.entries(docs)) {
    if (!names(d) || want.has(path)) continue;
    const k = await keyOf(path, d);
    if (!k) fail(`${o.no} has a bank record that is not a line of a saved bank statement (${path.split('/').pop().slice(0, 10)}), so its money cannot be counted once. Reject this top-up: a top-up needs a real bank line.`);
    if (!tieKeys.has(k)) extra.push(path);
  }
  if (extra.length) fail(`${o.no} was tied to a bank line meanwhile. Reject this top-up and ask again from that line.`);
  // Payments on those records, and records made from the chosen line.
  const onThem = [...new Set([...tieDocs, ...(heldRef ? [held.data()] : []), ...Object.entries(docs).filter(([path]) => (pre && pre.paths || {})[path] === 'copy').map(([, d]) => d)]
    .filter(Boolean).flatMap((d) => [...(d.payNos || []), ...((d.pendingBefore && d.pendingBefore.payNos) || []), ...(d.status === 'assigned' ? [d.payNo, ...(d.alsoPays || [])] : [])]).filter(Boolean))];
  const nos = [...new Set([o.no, ...(o.topUps || []), ...onThem])];
  const pays = [];
  for (const n of nos) { if (n === p.no) continue; const x = await tx.get(db().doc(`${S(sid)}/payments/${n}`)); if (x.exists) pays.push(x.data()); }
  const counted = pays.filter((x) => x.status === 'confirmed' && (x.no === o.no || isTopUpOf(x, o.no)));
  const others = pays.filter((x) => ['to-check', 'confirmed'].includes(x.status) && x.no !== o.no && !isTopUpOf(x, o.no));
  if (others.length) fail(`The bank line of ${o.no} is also tied to ${others.map((x) => x.no).join(' and ')} now. Reject this top-up, or put the line right in Bank vs app first.`);
  const sum = Math.round((counted.reduce((s2, x) => s2 + Number(x.amount || 0), 0) + Number(p.amount || 0)) * 100) / 100;
  let line;
  // 2.84.1: each saved bank line once, at what the bank shows (an old deposit and its statement line are one money).
  if (tieRefs.length) line = Math.round([...tieKeys.keys()].reduce((s2, k) => s2 + Math.abs(Number(bankDocs[k].in || 0)), 0) * 100) / 100;
  else if (heldRef) line = Math.round(Number(held.data().amount || 0) * 100) / 100;
  else line = Number(t.total || 0);
  const fee = Number(t.fee || 0);
  // A top-up asked while the same bank money was counted twice (before 2.84.1): it was worked out from more than the line holds.
  if (tieRefs.length && t.line != null && Number(t.line) > line + CENT) fail(`This top-up was worked out from ${rand(Number(t.line))}, but the bank line of ${o.no} holds ${rand(line)}: the same bank money was counted twice (an old deposit record and its statement line are one bank line). Reject this top-up.`);
  // 2.99.2: a chosen line that was an undone copy's: its deposits are the first payment's from now, as when two admins tie the line.
  const before = heldRef && held.data().pendingBefore, byNo = new Map([...pays, o].map((x) => [x.no, x]));
  const deps = !heldRef ? [] : Object.entries(docs).filter(([path, d]) => d && /\/deposits\//.test(path) && d.status === 'assigned' && d.payNo !== o.no && (d.lineKey === t.key || (pre && pre.depKey || {})[path.split('/').pop()] === t.key));
  const copy = heldRef ? copyOf({ tie: before && before.payNos.length ? { payNos: before.payNos } : null, deps: deps.map(([, d]) => d), payOf: (n) => byNo.get(n) || null }) : null;
  if (copy && copy.to !== o.no) fail(`That bank line was recorded as ${copy.no}, undone as a copy of ${copy.to}: it is the money of ${copy.to}. Reject this top-up.`);
  if (sum > line - fee + CENT) fail(`${o.no} and its top-ups would be ${rand(sum)}, more than the ${t.basis === 'slip' ? 'slip shows' : 'bank line holds'} (${rand(line)}${fee ? `, less the cash deposit fee of ${rand(fee)}` : ''}). Reject this top-up.`);
  return {
    write: (tx2, by) => {
      const at = new Date(), note = { no: p.no, why: 'top-up', by: by.name, at };
      // One record per saved bank line (2.84.1: never both an old deposit and its statement line).
      for (const r of tieKeys.values()) {
        const d = docs[r.path];
        if (/\/deposits\//.test(r.path)) tx2.update(r, { alsoPays: [...new Set([...(d.alsoPays || []), p.no])], tied: (d.tied || []).concat([note]).slice(-20) });
        else tx2.update(r, { payNos: [...new Set([...(d.payNos || []), p.no])], tied: (d.tied || []).concat([note]).slice(-20) });
      }
      if (heldRef) tx2.update(heldRef, { pendingTopUp: null, pendingBefore: null, note: `Top-up of ${o.no} (${p.no}): asked by ${t.by || 'an admin'}, confirmed by ${by.name}`.slice(0, 160), by: by.name, byEmail: by.email || '', at,
        ...(copy ? { copyOf: copy.no, ...(before ? { was: { key: t.key, d: held.data().d, desc: held.data().desc || '', amount: held.data().amount, bp: o.bp, ...before } } : {}), fromCopy: deps.map(([path, d]) => fromOf(path.split('/').pop(), d)) } : {}) });
      if (copy) for (const [path, d] of deps) tx2.update(db().doc(path), takeOver(d, copy, { reason: `The money of ${o.no}: ${copy.no} was undone as its copy`, by: by.name, byEmail: by.email || '', at }));
      clear(tx2, { topUps: [...new Set([...(o.topUps || []), p.no])] });
    },
  };
}

/**
 * A line held for a top-up that was not accepted, given back (the re-review of #326): only what the hold added comes off it, the top-up
 * and the first payment (unless the line named it before), so a tie made meanwhile (a line moved to another payment) stays. The record
 * is deleted only when the hold made it and nothing else is on it.
 */
function giveBack(tx, ref, d, oNo, tNo) {
  const b = d.pendingBefore || null, had = new Set((b && b.payNos) || []);
  // What it named before the hold, and anything tied to it since, without the hold's own two.
  const left = [...new Set([...had, ...(d.payNos || []).filter((n) => n !== tNo && (n !== oNo || had.has(n)))])];
  if (!b && !left.length) { tx.delete(ref); return; }
  tx.update(ref, { payNos: left, how: b ? b.how || '' : d.how === 'topup' ? 'admin' : d.how || '', pendingTopUp: null, pendingBefore: null, note: b ? b.note || '' : '' });
}
