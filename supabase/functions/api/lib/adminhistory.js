// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.39.0: what an admin checking a payment sees in its fold-out (To do > Payments to check), and "Robot, read this".
//   adminPayHistory   { no, all? }: the member's payment history, credit, what they owe and the warnings for that payment, read
//                     only when the fold-out opens. { nos }: only how many warnings each payment has (for the closed fold-outs).
//                     2.104.0: bank: what a confirm asks about its bank line, with the lines to choose from (confirmline.js). { nos, lines }:
//                     the same for several payments, for "Confirm the N on the statement".
//   adminRobotAsk     { no }: put the payment's slip first in the robot's list for its next run (robotAsk). The app never calls an AI
//                     service and holds no key for one: Claude reads it when the owner runs "robot, read today's slips".
// Full admins only (they are the admins who check payments; limited admins never see payments), never Claude. Reads only, apart
// from robotAsk; warnings advise and never stop a confirm. The rules are in payhistory.js.
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import * as codes from './codes.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { mergeHistory } from './credits.js';
import { lineAsk, linesAsked } from './confirmline.js'; // 2.104.0: the bank line a confirm asks for
import { payWarnings, tiedLines, historyOf, robotAskBlock, NEAR_DAYS } from './payhistory.js';

/** The most payments one { nos } call counts warnings for (To do shows the oldest first). */
export const COUNT_MAX = 60;
const NO = /^P-\d{4,6}$/;

/** The days within NEAR_DAYS of a paid date ("YYYY-MM-DD"), for the statement lines of those days. */
function nearDays(day) {
  const t = Date.parse(String(day || ''));
  if (!/^\d{4}-\d\d-\d\d$/.test(String(day || '')) || !t) return [];
  return Array.from({ length: 2 * NEAR_DAYS + 1 }, (_, k) => new Date(t + (k - NEAR_DAYS) * 864e5).toISOString().slice(0, 10));
}
const group = (list, key) => { const o = {}; for (const x of list || []) if (x && x[key]) (o[x[key]] = o[x[key]] || []).push(x); return o; };

/** Everything one payment's warnings need, read for that payment only (when its fold-out opens). */
async function oneEvidence(sid, p) {
  const col = (c) => db().collection(`societies/${sid}/${c}`);
  const days = nearDays(p.paidOn);
  const [pays, sameFile, credits, deposits, lines] = await Promise.all([
    col('payments').where('bp', '==', p.bp).limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    p.fileHash ? col('payments').where('fileHash', '==', p.fileHash).limit(50).get().then((s) => s.docs.map((d) => d.data())) : [],
    col('credits').where('bp', '==', p.bp).limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())),
    col('deposits').where('payNo', '==', p.no).limit(20).get().then((s) => s.docs.map((d) => d.data())),
    days.length ? col('statementLines').where('d', 'in', days).limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())) : [],
  ]);
  // The same file path on another member's payment (one slip sent for two members) is found by its fileHash; the same path on
  // this member's own payments is in pays.
  return { pays, sameFile: sameFile.concat(pays.filter((x) => p.file && x.file === p.file)), credits, deposits, lines };
}
/**
 * Everything the warnings of the payments ps need (the closed fold-outs' counts). 2.63.1: read for these payments only, not whole:
 * reading every payment and every credit line at once was stopped by the database (statement timeout, 23 Dec 2026). The payments
 * of their members, the payments with one of their slips (by fileHash or by the file itself, any member), the credit lines of
 * their members, and every deposit and statement line (small; a line can be tied to a payment of any day). The payments named on
 * those lines that were not read yet are read too, so every count is the same as when everything was read.
 */
async function manyEvidence(sid, ps) {
  const col = (c) => db().collection(`societies/${sid}/${c}`);
  const uniq = (f) => [...new Set(ps.map(f).filter(Boolean))];
  const anyOf = (c, field, vals) => (vals.length ? col(c).where(field, 'in', vals).limit(ledger.LEDGER_MAX).get().then((s) => s.docs.map((d) => d.data())) : []);
  const all = (c, key) => ledger.allData(col(c), key, c);
  const bps = uniq((p) => p.bp);
  const [byBp, byHash, byFile, credits, deposits, lines] = await Promise.all([anyOf('payments', 'bp', bps), anyOf('payments', 'fileHash', uniq((p) => p.fileHash)),
    anyOf('payments', 'file', uniq((p) => p.file)), anyOf('credits', 'bp', bps), all('deposits', 'id'), all('statementLines', 'key')]);
  const byNo = new Map();
  for (const x of [...ps, ...byBp, ...byHash, ...byFile]) if (x && x.no && !byNo.has(x.no)) byNo.set(x.no, x);
  const named = [...new Set(ps.flatMap((p) => tiedLines(p, { deposits, lines }).flatMap((l) => l.nos)))].filter((n) => NO.test(n) && !byNo.has(n));
  if (named.length) (await db().getAll(...named.map((n) => db().doc(`societies/${sid}/payments/${n}`)))).forEach((g) => { if (g.exists && !byNo.has(g.data().no)) byNo.set(g.data().no, g.data()); });
  return { pays: [...byNo.values()], credits, deposits, lines };
}
/** The warnings for p from what was read. member: for the credit lines on the member that are not documents yet. */
async function warningsFor(sid, p, ev, member) {
  const mine = ev.pays.filter((x) => x.bp === p.bp);
  const files = ev.pays.filter((x) => (p.fileHash && x.fileHash === p.fileHash) || (p.file && x.file === p.file)).concat(ev.sameFile || []);
  const lines = tiedLines(p, ev);
  // The status of each payment named on a bank line; one of another member that was not read here is read now.
  const byNo = new Map(ev.pays.map((x) => [x.no, x]));
  const missing = [...new Set(lines.flatMap((l) => l.nos))].filter((n) => !byNo.has(n) && NO.test(n));
  if (missing.length) {
    const got = await db().getAll(...missing.slice(0, 20).map((n) => db().doc(`societies/${sid}/payments/${n}`)));
    got.forEach((g) => { if (g.exists) byNo.set(g.data().no, g.data()); });
  }
  const credits = mergeHistory((member && member.creditLog) || [], ev.credits.filter((e) => e.bp === p.bp));
  return payWarnings(p, { pays: mine, sameFile: files, credits, lines, statusOf: (n) => (byNo.get(n) || {}).status || '' });
}

/**
 * Full admins: the fold-out of one payment ({ no, all }) or the warning counts of several ({ nos }). Only what the card shows: no
 * member's name, cellphone, ID, family, file, email or what Claude read (the card already has those it may show). 2.104.0: except the words
 * of the bank lines offered (bank.lines), as Bank vs app shows them to full admins: the admin compares them with the slip.
 */
export const adminPayHistory = onCall(async (req) => {
  const { sid, no, nos, all, lines } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const pRef = (n) => db().doc(`societies/${sid}/payments/${n}`);
  if (Array.isArray(nos)) {
    const list = [...new Set(nos.map(String).filter((n) => NO.test(n)))].slice(0, COUNT_MAX);
    if (!list.length) return { counts: {} };
    const ps = (await db().getAll(...list.map(pRef))).filter((g) => g.exists).map((g) => g.data());
    if (lines === true) return { lines: await linesAsked(sid, ps) };
    const ev = await manyEvidence(sid, ps);
    const bps = [...new Set(ps.map((x) => x.bp).filter(Boolean))];
    const members = bps.length ? Object.fromEntries((await db().getAll(...bps.map((b) => db().doc(`societies/${sid}/members/${b}`)))).filter((m) => m.exists).map((m) => [m.data().bp, m.data()])) : {};
    const counts = {};
    for (const p of ps) counts[p.no] = (await warningsFor(sid, p, ev, members[p.bp])).length;
    return { counts };
  }
  if (!NO.test(String(no || ''))) fail('Payment not found.');
  const p = (await pRef(no).get()).data();
  if (!p) fail('Payment not found.');
  const B = codes.normBp(p.bp);
  const [m, ev, calls] = await Promise.all([
    db().doc(`societies/${sid}/members/${B}`).get().then((s) => s.data() || {}),
    oneEvidence(sid, p),
    db().collection(`societies/${sid}/calls`).where('open', '==', true).get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))),
  ]);
  const [warnings, bank] = await Promise.all([warningsFor(sid, p, ev, m), lineAsk(sid, p)]);
  const credits = mergeHistory(m.creditLog || [], ev.credits);
  // What they owe on the member's record now, before this payment is confirmed (the items it is for are still owed).
  const owes = rules.owedItems(society, m, calls, []);
  return { no: p.no, bp: B, bank, warnings: warnings.map(({ kind, text, no: n }) => ({ kind, text, ...(n ? { no: n } : {}) })), ...historyOf(p, { member: m, pays: ev.pays, credits, owes }, all === true) };
});

/**
 * Full admins (never Claude): "Robot, read this". Marks the payment's slip for Claude's next run (robotAsk { by, byEmail, at }); the
 * robot's list (adminRobotQueue) puts it first, and saving the read clears it (adminRobotSuggest). Once per payment. It changes
 * nothing else on the payment.
 */
export const adminRobotAsk = onCall(async (req) => {
  const { sid, no } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!NO.test(String(no || ''))) fail('Payment not found.');
  const ref = db().doc(`societies/${sid}/payments/${no}`);
  const robotAsk = { by: admin.name || 'Admin', byEmail: admin.email, at: new Date() };
  const p = await db().runTransaction(async (tx) => {
    const d = (await tx.get(ref)).data();
    const why = robotAskBlock(d);
    if (why) fail(why);
    tx.update(ref, { robotAsk });
    return d;
  });
  await log(sid, admin, 'Asked Claude to read a slip', `${p.no} ${p.bp}: first in the robot's list for its next run`);
  return { ok: true, no: p.no, robotAsk: { by: robotAsk.by, at: robotAsk.at.toISOString() } };
});
