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
//                      holds both, and ties the line to the top-up when it is confirmed
import { onCall, fail, db } from './core.js';
import { asAdmin, log, notOwnBp } from './adminauth.js';
import * as ledger from './ledger.js';
import * as rules from './rules.js';
import { filePayment } from './adminpay.js';
import { memberCreditLine } from './reads.js';
import { creditsCol } from './credits.js';
import { rand } from './fmt.js';
import { topUpPlan, tiesOf, copiesOf, handCredit, smallerThanLine, amountNow, cleanWhy, isTopUpOf, lineOfMember, slipAmounts, hasSlip, isCashDeposit, CASH_FEE, TOPUP_MAX, LINE_DAYS } from './topup.js';

const S = (sid) => `societies/${sid}`;
const all = (sid, c, key, q = (x) => x) => ledger.allData(q(db().collection(`${S(sid)}/${c}`)), key, c);
const PAY = /^P-\d{4,6}$/, LINE_KEY = /^L[0-9a-f]{16}$/;
const CENT = 0.005;
/** The fields of a payment the top-up checks read for every payment (the rest stays in the database). */
export const TOPUP_FIELDS = ['no', 'bp', 'amount', 'status', 'topUpOf', 'topUpSuggest', 'topUpOpen', 'method', 'paidOn', 'file', 'archived', 'proofRead', 'robotRead', 'decidedAt', 'receivedAt'];
const livePays = (sid) => all(sid, 'payments', 'no', (q) => ledger.only(q.where('status', 'in', ['to-check', 'confirmed']), TOPUP_FIELDS));
const withId = (sid, c, key) => ledger.readAll(db().collection(`${S(sid)}/${c}`), key, c).then((d) => d.map((x) => ({ ...x.data(), id: x.id })));
/** How the real amount is known, in words for the log and the confirm card. */
const basisWords = (plan) => (plan.basis === 'line' ? `its bank line shows ${rand(plan.line)}` : plan.basis === 'chosen' ? `the bank line chosen for it shows ${rand(plan.line)}` : `its slip shows ${rand(plan.total)}`);

/** Everything the checks of one payment need, read once. key: a free bank line the admin chose (only when the payment has none). */
async function topUpFacts(sid, no, key = '') {
  if (!PAY.test(String(no || ''))) fail('Payment not found.');
  if (key && !LINE_KEY.test(String(key))) fail('That bank line was not found. Choose it again.');
  const pRef = db().doc(`${S(sid)}/payments/${no}`);
  const [snap, payments, deposits, lines] = await Promise.all([pRef.get(), livePays(sid), withId(sid, 'deposits', 'id'), withId(sid, 'statementLines', 'key')]);
  if (!snap.exists) fail('Payment not found.');
  const p = snap.data();
  const owners = Object.fromEntries(payments.map((x) => [x.no, { bp: x.bp, status: x.status, topUpOf: x.topUpOf || '' }]));
  const mine = payments.filter((x) => x.bp === p.bp);
  const ties = tiesOf(no, deposits, lines);
  let chosen = null, chosenTie = null, chosenDeps = [], payers = [];
  if (key && !ties.length) {
    const l = (await db().doc(`${S(sid)}/bankLines/${key}`).get()).data();
    if (!l) fail('That bank line was not found. Save the statement in Bank vs app first.');
    chosen = { key, d: l.d, desc: l.desc || '', in: Number(l.in || 0) };
    chosenTie = lines.find((x) => x.id === key) || null;
    chosenDeps = deposits.filter((d) => d.lineKey === key);
    payers = (await all(sid, 'payers', 'id').catch(() => [])).filter((x) => x && !x.removed);
  }
  const copies = ties.length ? ties.flatMap((t) => copiesOf({ key: t.key || '', day: t.day, amount: t.amount }, deposits, owners))
    : chosen ? copiesOf({ key, day: chosen.d, amount: chosen.in }, deposits, owners) : [];
  return { p, pRef, payments: mine, owners, ties, chosen, chosenTie, chosenDeps, payers, copies, deposits, lines };
}

/** Credit added by hand on the payment's day for the same money (topup.handCredit): the member's credit history. */
async function handWarn(sid, p, diff) {
  const [m, kept] = await Promise.all([db().doc(`${S(sid)}/members/${p.bp}`).get(), creditsCol(sid).where('bp', '==', p.bp).limit(ledger.LEDGER_MAX).get()]);
  const lines = [...((m.data() || {}).creditLog || []), ...kept.docs.map((d) => d.data())];
  return handCredit(p, diff, lines, (c) => memberCreditLine(c).reason);
}

/** The free money-in lines that name this member near the payment's date, for its Top up form (only when it has no bank line). */
async function freeLines(sid, f, now) {
  const tied = new Set(f.lines.filter((l) => /^L/.test(l.id)).map((l) => l.id));
  const viaDeposit = new Set(f.deposits.filter((d) => d.lineKey && ['assigned', 'set aside'].includes(d.status)).map((d) => d.lineKey));
  const payers = (await all(sid, 'payers', 'id').catch(() => [])).filter((x) => x && !x.removed);
  const lines = await all(sid, 'bankLines', 'key');
  const near = (d) => f.p.paidOn && d && Math.abs(Date.parse(d) - Date.parse(f.p.paidOn)) / 864e5 <= LINE_DAYS;
  return lines.filter((l) => Number(l.in) > now + CENT && !tied.has(l.key) && !viaDeposit.has(l.key) && !l.park && near(l.d) && !lineOfMember(l, f.p.bp, payers))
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
    const rows = smallerThanLine(payments, deposits, lines).map((r) => (admin.robot && r.suggest ? { ...r, suggest: { total: r.suggest.total, at: r.suggest.at } } : r));
    return { rows, max: TOPUP_MAX, fee: CASH_FEE };
  }
  const f = await topUpFacts(sid, no);
  const p = f.p, now = amountNow(p, f.payments), open = f.payments.find((x) => isTopUpOf(x, p.no) && x.status === 'to-check');
  const line = f.ties.length ? { total: Math.round(f.ties.reduce((t, x) => t + x.amount, 0) * 100) / 100, d: f.ties[0].day } : null;
  const candidates = !line && p.status === 'confirmed' && !p.topUpOf ? await freeLines(sid, f, now) : [];
  return {
    pay: { no: p.no, bp: p.bp, amount: Number(p.amount), now, status: p.status, method: p.method || '', paidOn: p.paidOn || '', slip: hasSlip(p), slips: slipAmounts(p), cash: isCashDeposit(p), topUpOf: p.topUpOf || '' },
    line, candidates: admin.robot ? candidates.map(({ desc, ...x }) => x) : candidates, open: open ? open.no : '',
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
  const f = await topUpFacts(sid, no, key ? String(key) : '');
  const p = f.p;
  notOwnBp(admin, p.bp, 'its payments', 'top up');
  const plan = topUpPlan({ ...f, total: Number(total), why });
  if (plan.stop) fail(plan.stop);
  const hand = await handWarn(sid, p, plan.diff);
  if (hand && handOk !== true) fail(`Possible double: ${hand}`);
  const w = cleanWhy(why), at = new Date(), sug = p.topUpSuggest || null;
  const day = p.paidOn || rules.saDay(rules.whenMs(p.decidedAt) || Date.now());
  const topUp = { of: p.no, total: plan.total, was: plan.now, diff: plan.diff, basis: plan.basis, ...(plan.line != null ? { line: plan.line } : {}), ties: plan.ties, key: plan.basis === 'chosen' ? plan.key : '',
    day, why: w, by: admin.name, byEmail: admin.email, at, ...(hand ? { hand } : {}),
    ...(sug ? { suggestedBy: sug.by || 'Claude', suggestedTotal: Number(sug.total) || 0, suggestedWhy: sug.why || '' } : {}) };
  const note = `Top-up of ${p.no}: ${basisWords(plan)}; ${p.no} counts ${rand(plan.now)}, so ${rand(plan.diff)} more. Asked by ${admin.name}${sug ? ` (suggested by ${sug.by || 'Claude'})` : ''}${w ? `: ${w}` : ''}. It counts from when it is confirmed`
    + `${hand ? `. ${hand} ${admin.name} said it is not` : ''}`;
  const origRef = f.pRef;
  const r = await filePayment(sid, admin, society, { bp: p.bp, items: [], amount: plan.diff, paidOn: day, method: p.method || 'EFT', from: `Top-up of ${p.no}`, source: 'topup', note, allowDup: allowDup === true, topUp,
    claim: { refs: [origRef],
      // Checked again in the save: still confirmed, and no other top-up of it waiting (two admins at once make one, never two).
      check: async ([snap], tx) => {
        const o = snap.exists ? snap.data() : null;
        if (!o || o.status !== 'confirmed') fail(`${p.no} is not confirmed any more.`);
        if (o.topUpOpen) {
          const x = (await tx.get(db().doc(`${S(sid)}/payments/${o.topUpOpen}`))).data();
          if (x && x.status === 'to-check') fail(`${o.topUpOpen}, a top-up of ${p.no}, is waiting for a check. A different admin confirms or rejects it first.`);
        }
      },
      write: (tx, newNo) => tx.update(origRef, { topUpOpen: newNo, ...(sug ? { topUpSuggest: null, topUpSuggestDone: { ...sug, asked: newNo, askedBy: admin.name, askedAt: at } } : {}) }) } });
  await log(sid, admin, 'Top-up asked', `${r.no} ${p.bp} ${rand(plan.diff)}: top-up of ${p.no} from ${rand(plan.now)} to ${rand(plan.total)} (${basisWords(plan)})${sug ? `, suggested by ${sug.by || 'Claude'}` : ''}${w ? `: ${w}` : ''}${hand ? `; warned: ${hand}` : ''}. A different admin confirms it`);
  return { payNo: r.no, of: p.no, diff: plan.diff, items: r.items, plan: r.plan, ...(r.held ? { held: r.held } : {}) };
});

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
      if (admin.bp && f.p.bp === admin.bp) throw new Error(`${f.p.bp} is the membership of the admin Claude works for: a different admin looks at it.`);
      const why = robotWhy(it.why);
      const plan = topUpPlan({ ...f, total: Number(it.total), why });
      if (plan.stop) throw new Error(plan.stop);
      const hand = await handWarn(sid, f.p, plan.diff);
      const sug = { total: plan.total, diff: plan.diff, basis: plan.basis, key: plan.basis === 'chosen' ? plan.key : '', why, ...(hand ? { hand } : {}), by: admin.name, at: new Date() };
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

/**
 * Inside adminDecidePayment's save, for a top-up (p.topUpOf), before anything is written: reads the first payment, the bank line records
 * and the payments on them. Confirming: the first payment must still be confirmed, and what is tied to the line with the top-up may never
 * be more than the line (a slip: never more than the slip's amount). Returns write(tx), which ties the line to the top-up (confirmed) and
 * clears the first payment's open top-up (either way).
 */
export async function topUpInTx(tx, sid, p, decision) {
  const t = p.topUp || {}, oRef = db().doc(`${S(sid)}/payments/${p.topUpOf}`);
  const o = (await tx.get(oRef)).data();
  if (!o) fail(`${p.topUpOf}, the payment this tops up, was not found. Reject this top-up.`);
  const clear = (tx2, more = {}) => tx2.update(oRef, { ...(o.topUpOpen === p.no ? { topUpOpen: null } : {}), ...more });
  if (decision !== 'confirmed') return { write: (tx2) => clear(tx2) };
  if (o.status !== 'confirmed') fail(`${o.no}, the payment this tops up, is ${String(o.status || '').replace(/-/g, ' ')} now. Reject this top-up.`);
  const refs = (t.ties || []).map((x) => db().doc(`${S(sid)}/${x.kind === 'deposit' ? 'deposits' : 'statementLines'}/${x.id}`));
  const chosenRefs = t.basis === 'chosen' && t.key ? [db().doc(`${S(sid)}/statementLines/${t.key}`), db().doc(`${S(sid)}/bankLines/${t.key}`)] : [];
  const snaps = [];
  for (const r of [...refs, ...chosenRefs]) snaps.push(await tx.get(r));
  const tieDocs = snaps.slice(0, refs.length).map((s) => (s.exists ? s.data() : null));
  if (tieDocs.some((d) => !d)) fail(`The bank line of ${o.no} is no longer tied to it. Reject this top-up, or ask again.`);
  if (chosenRefs.length && snaps[refs.length].exists && !(snaps[refs.length].data().payNos || []).length) fail('The bank line chosen for this top-up was dealt with in the meantime (it has a note). Reject this top-up.');
  const nos = [...new Set([o.no, ...(o.topUps || []), ...tieDocs.flatMap((d) => [d.payNo, ...(d.alsoPays || []), ...(d.payNos || [])].filter(Boolean)), ...(chosenRefs.length && snaps[refs.length].exists ? snaps[refs.length].data().payNos || [] : [])])].filter((n) => n !== p.no);
  const pays = [];
  for (const n of nos) { const s = await tx.get(db().doc(`${S(sid)}/payments/${n}`)); if (s.exists) pays.push(s.data()); }
  const counted = pays.filter((x) => x.status === 'confirmed' && (x.no === o.no || isTopUpOf(x, o.no)));
  const others = pays.filter((x) => ['to-check', 'confirmed'].includes(x.status) && x.no !== o.no && !isTopUpOf(x, o.no));
  if (others.length) fail(`The bank line of ${o.no} is also tied to ${others.map((x) => x.no).join(' and ')} now. Reject this top-up, or put the line right in Bank vs app first.`);
  const sum = Math.round((counted.reduce((s, x) => s + Number(x.amount || 0), 0) + Number(p.amount || 0)) * 100) / 100;
  let line = null;
  if (refs.length) line = Math.round(tieDocs.reduce((s, d) => s + Math.abs(Number(d.amount || 0)), 0) * 100) / 100;
  else if (chosenRefs.length) {
    const bl = snaps[refs.length + 1].exists ? snaps[refs.length + 1].data() : null;
    if (!bl) fail('The bank line chosen for this top-up was not found. Reject it, or ask again.');
    line = Math.round(Number(bl.in || 0) * 100) / 100;
  } else line = Number(t.total || 0);
  if (sum > line + CENT) fail(`${o.no} and its top-ups would be ${rand(sum)}, more than the ${t.basis === 'slip' ? 'slip shows' : 'bank line holds'} (${rand(line)}). Reject this top-up.`);
  return {
    write: (tx2, by) => {
      const at = new Date(), note = { no: p.no, why: 'top-up', by: by.name, at };
      refs.forEach((r, i) => {
        const d = tieDocs[i];
        if (/\/deposits\//.test(r.path)) tx2.update(r, { alsoPays: [...new Set([...(d.alsoPays || []), p.no])], tied: (d.tied || []).concat([note]).slice(-20) });
        else tx2.update(r, { payNos: [...new Set([...(d.payNos || []), p.no])], tied: (d.tied || []).concat([note]).slice(-20) });
      });
      if (chosenRefs.length) {
        const st = snaps[refs.length], bl = snaps[refs.length + 1].data();
        const nosNow = [...new Set([...((st.exists && st.data().payNos) || []), o.no, p.no])];
        const row = { key: t.key, d: bl.d, desc: bl.desc || '', amount: Number(bl.in), payNos: nosNow, bp: o.bp, note: `Top-up of ${o.no} (${p.no}): asked by ${t.by || 'an admin'}, confirmed by ${by.name}`.slice(0, 160),
          how: 'topup', by: by.name, byEmail: by.email || '', at };
        if (st.exists) tx2.update(chosenRefs[0], row); else tx2.create(chosenRefs[0], row);
      }
      clear(tx2, { topUps: [...new Set([...(o.topUps || []), p.no])] });
    },
  };
}
