// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.8, the old deposits list: close and retire (the owner, 26 Dec 2026; the rules are in olddeposits.js). Full admins only.
//   adminOldDeposits     the open deposits typed by hand, each with the saved line(s) it can be (certain, possible or none), and how
//                        many are closed; with closed: true, the closed ones too (read only: what happened to each, by whom and when)
//   adminOldDepositLink  one full admin links an open deposit typed by hand to its saved bank line: the deposit is closed ("on
//                        statement") and the line stays where it is, in Say who paid, to be recorded for the member there (a different
//                        admin confirms that payment, as always). No payment is filed, no ledger entry is made and no money moves.
// The permission is the old list's: Link to member and Set aside were one full admin (adminpay.js adminDepositAssign), never Claude. Set
// aside is still that call, unchanged. Linking to the line is the same one full admin; the two-admin step stays where the money becomes a
// payment (Record in Say who paid, then a different admin confirms it), exactly as Link to member filed a payment for a different admin.
// The link is kept on the deposit as onLine (not lineKey: every tool reads a deposit's lineKey as "this line is recorded", and this line
// is not yet), and on the line as oldDeposit, so two admins never link two deposits to one line. Logs keep amounts, dates and a short
// line key, never the words of a line.
import { onCall, fail, db } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { tieFacts } from './adminbankgap.js';
import { depositList, lineHolder, notHeldLine } from './adminpay.js';
import { depositId, handTied, cents, ON_LINE } from './banklines.js';
import { movedOffStop } from './linemove.js';
import { findLines, countAnswers, linkBlock } from './olddeposits.js';
import { rand } from './fmt.js';

const S = (sid) => `societies/${sid}`;
const LINE_KEY = /^L[0-9a-f]{16}$/;
/** A deposit saved by "Record from the statement" (its id is a hash of the line). The others were typed by hand. As adminpay.js. */
const fromStatement = (id) => /^line[0-9a-f]{24}$/.test(String(id || ''));
const short = (k) => String(k || '').slice(0, 7);

/**
 * What uses each saved line, in a few words (never suggested): a tie or a note (statementLines), a deposit recorded or set aside on it,
 * an old deposit already closed into it, money added by hand, a payment moved off it. f: adminbankgap.tieFacts; open: the open deposits.
 */
export function usedLines(f, open) {
  const used = new Map(), put = (k, what) => { if (k && !used.has(k)) used.set(k, what); };
  const live = new Set((f.payments || []).map((p) => p.no));
  for (const t of f.ties || []) {
    const nos = (t.payNos || []).map(String);
    if (!nos.length) put(t.key, 'a note');
    else if (nos.some((n) => live.has(n))) put(t.key, nos.filter((n) => live.has(n)).join(' and '));
  }
  for (const l of f.lines || []) {
    if (handTied(l)) put(l.key, 'money added by hand');
    else if (movedOffStop(l)) put(l.key, 'a payment moved off it');
  }
  const known = new Set((f.lines || []).map((l) => l.key)), openIds = new Set(open.map((d) => d.id));
  for (const d of f.deposits || []) {
    if (!d || openIds.has(d.id)) continue;
    if (d.status === ON_LINE) { put(d.onLine && d.onLine.key, 'another old deposit'); continue; }
    const k = (d.lineKey && known.has(d.lineKey) ? d.lineKey : '') || f.depKey.get(d.id);
    if (d.status === 'assigned') put(k, d.payNo || 'a deposit');
    else if (d.status === 'set aside') put(k, 'a deposit set aside');
  }
  return used;
}

/**
 * Why this open deposit may not be set aside now, or '' (2.92.8, the review of #365). When it is the one free line of its exact date and
 * amount (banklines.depositKeys), This statement reads a set-aside deposit as that line dealt with (bankgap.js: a note), so a member's
 * money there would leave Say who paid unrecorded. It is linked to that line instead, or the line is recorded first (then it is used,
 * and the deposit can be set aside). For adminDepositAssign's Set aside, on the server, whatever the page shows.
 */
export async function asideBlock(sid, id) {
  const f = await tieFacts(sid);
  const k = f.depKey.get(String(id || ''));
  if (!k) return '';
  const line = (f.lines || []).find((l) => l.key === k);
  if (!line || !(cents(line.in) > 0)) return '';
  const { open } = await depositList(sid, f.deposits.map((d) => ({ ...d, id: d.id })));
  if (usedLines(f, open).has(k)) return '';
  return `This deposit is the bank line of ${line.d} (${rand(Number(line.in))}), which is not recorded yet. Setting it aside would count that line as dealt with. Link it to that line on This statement, or record the line in Say who paid first. Nothing was saved.`;
}

/** The open deposits typed by hand and the line(s) each can be, as now. */
async function rowsNow(sid) {
  const f = await tieFacts(sid);
  const { all, open: openAll } = await depositList(sid, f.deposits.map((d) => ({ ...d, id: d.id })));
  const open = openAll.filter((d) => !fromStatement(d.id));
  const found = findLines({ deposits: open, lines: f.lines, used: usedLines(f, open), depKey: f.depKey });
  return { f, all, open, found };
}

export const adminOldDeposits = onCall(async (req) => {
  const { sid, closed } = req.data || {};
  await asAdmin(req, sid, { full: true });
  const [{ all, open, found }, stats] = await Promise.all([rowsNow(sid), db().doc(`${S(sid)}/stats/statements`).get().then((d) => (d.data() || {}).list || [])]);
  // A date no saved statement covers can have no line yet: said on its row, so the admin uploads that statement first.
  const covered = (day) => stats.some((s) => s.from <= day && day <= s.to);
  const rows = open.map((d) => ({ id: d.id, date: d.date, desc: d.desc || '', amount: Number(d.amount || 0), was: d.was || '', covered: covered(d.date), ...found.get(d.id) }));
  const hand = all.filter((d) => !fromStatement(d.id) && d.status !== 'open');
  const out = { open: rows, counts: countAnswers(found), total: rows.reduce((t, d) => t + d.amount, 0), closed: hand.length };
  if (closed === true) {
    const raw = new Map((await db().collection(`${S(sid)}/deposits`).limit(5000).get()).docs.map((s) => [s.id, s.data()]));
    const when = (v) => (v && v.toDate ? v.toDate().getTime() : v ? Date.parse(v) || null : null);
    out.closedList = hand.map((d) => { const x = raw.get(d.id) || {};
      return { id: d.id, date: d.date, desc: d.desc || '', amount: Number(d.amount || 0), status: d.status, payNo: d.payNo || '', bp: d.bp || '', before: x.before || [], note: x.note || '',
        line: x.onLine ? { key: x.onLine.key, d: x.onLine.d } : null, by: x.by || x.addedBy || '', at: when(x.decidedAt) }; })
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }
  return out;
});

/**
 * Why the line cannot take this deposit in the save, or '' (the records as read there): a tie with a live payment or a note, a deposit
 * that is that line, or another old deposit linked to it meanwhile.
 */
function lineTaken(id, line, tie, tiePays, deps) {
  if (!line) return 'That bank line is not saved any more. Open the list again.';
  if (line.oldDeposit && line.oldDeposit !== id) return 'Another old deposit was linked to this bank line meanwhile. Open the list again.';
  if (tie) {
    const nos = (tie.payNos || []).map(String);
    if (!nos.length) return 'This bank line has a note now (dealt with). Open the list again.';
    const live = nos.filter((n, i) => tiePays[i] && ['confirmed', 'to-check'].includes(tiePays[i].status));
    if (live.length) return `This bank line is tied to ${live.join(' and ')} now. Open the list again.`;
  }
  for (const d of deps) {
    if (!d || d.id === id) continue;
    if (['assigned', 'set aside', 'open', ON_LINE].includes(d.status)) return `This bank line was ${d.status === 'assigned' ? `recorded as ${d.payNo || 'a deposit'}` : 'used by another deposit'} meanwhile. Open the list again.`;
  }
  return '';
}

export const adminOldDepositLink = onCall(async (req) => {
  const { sid, id, key } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true }); // as Link to member and Set aside (adminDepositAssign): one full admin, never Claude
  const did = String(id || '').replace(/[^A-Za-z0-9]/g, ''), k = String(key || '');
  if (!did || !LINE_KEY.test(k) || fromStatement(did)) fail('Choose an old deposit typed by hand and its bank line.');
  const now = await rowsNow(sid);
  const d = now.open.find((x) => x.id === did);
  const why = linkBlock(d, k, now.found.get(did));
  if (why) fail(why);
  const ref = db().doc(`${S(sid)}/deposits/${did}`), lref = db().doc(`${S(sid)}/bankLines/${k}`), tref = db().doc(`${S(sid)}/statementLines/${k}`);
  const saved = (await lref.get()).data();
  if (!saved) fail('That bank line is not saved any more. Open the list again.');
  notHeldLine(saved); // money added by hand, or a payment moved off it (as linking to a member: adminpay.js)
  // A query cannot run inside a save: the deposits that may be this line are found first and read again there.
  const old = await depositId({ ...saved, key: k });
  const named = (await db().collection(`${S(sid)}/deposits`).where('lineKey', '==', k).limit(20).get()).docs.map((s) => s.id);
  const depRefs = [...new Set([...named, ...(old ? [old] : [])])].filter((x) => x !== did).map((x) => db().doc(`${S(sid)}/deposits/${x}`));
  const r = await db().runTransaction(async (tx) => {
    const [ds, ls, ts, ...others] = await tx.getAll(ref, lref, tref, ...depRefs);
    const x = ds.exists ? ds.data() : null;
    if (!x) fail('That deposit was not found.');
    // Still open, as adminDepositAssign checks it: open, or linked to a payment that was rejected or undone (not as the same money).
    const again = x.status === 'assigned' && !(await lineHolder(sid, x, tx));
    if (x.status !== 'open' && !again) fail(`That deposit has already been dealt with${x.payNo ? ` (recorded as ${x.payNo})` : ''}.`);
    const line = ls.exists ? ls.data() : null;
    if (line && cents(line.in) !== cents(x.amount)) fail('That bank line is not the amount of this deposit.');
    if (line) notHeldLine(line);
    const tie = ts.exists ? ts.data() : null;
    const tiePays = tie && (tie.payNos || []).length ? (await tx.getAll(...tie.payNos.map((n) => db().doc(`${S(sid)}/payments/${n}`)))).map((s) => (s.exists ? s.data() : null)) : [];
    const taken = lineTaken(did, line, tie, tiePays, others.map((s) => (s.exists ? { ...s.data(), id: s.id } : null)));
    if (taken) fail(taken);
    const was = (x.before || []).concat(x.payNo || []); // the payments it was on before, kept
    const at = new Date();
    tx.update(ref, { status: ON_LINE, bp: '', payNo: '', onLine: { key: k, d: line.d, amount: Number(line.in), how: now.found.get(did).answer, by: admin.name || 'Admin', byEmail: admin.email, at },
      by: admin.name || 'Admin', decidedAt: at, ...(was.length ? { before: [...new Set(was)] } : {}) });
    tx.update(lref, { oldDeposit: did });
    return { amount: Number(x.amount), date: x.date, lineDay: line.d };
  });
  await log(sid, admin, 'Linked an old deposit to its bank line', `${rand(r.amount)} typed for ${r.date}, bank line of ${r.lineDay} (${short(k)}): the deposit is closed, the line waits in Say who paid. No money moved`);
  return { ok: true, key: k };
});
