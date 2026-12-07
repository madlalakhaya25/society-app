// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Checks for full admins (2.2; warnings on Home until 2.10.0, now rows and lists in To do), worked out on the server from checks.js:
//   payments confirmed but not found on a saved bank statement (and how many each admin confirmed);
//   main members who may be the same person (same ID number, or the same names);
//   payouts made through an admin with no proof the family was paid after 7 days;
//   death certificates due to be deleted.
// Also: saving a bank statement's dates and balances (so the next one can be checked to carry on), and marking two
// members as not the same person.
import * as ledger from './ledger.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { notSeenInBank, perAdmin, samePeople, onwardLate, continuity, certsDue } from './checks.js';

const STATEMENTS = 60;
const day = (s) => (/^20\d\d-\d\d-\d\d$/.test(String(s || '')) ? String(s) : '');
const money = (v) => (v == null || v === '' || !isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100);

export async function savedStatements(sid) {
  return ((await db().doc(`societies/${sid}/stats/statements`).get()).data() || {}).list || [];
}

export const adminAlerts = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const [pays, members, requests, statements, notSame, settled] = await Promise.all([
    db().collection(`societies/${sid}/payments`).where('status', '==', 'confirmed').limit(ledger.LEDGER_MAX).get().then((q) => q.docs.map((d) => d.data())),
    db().collection(`societies/${sid}/members`).where('status', 'in', ['active', 'waiting']).limit(ledger.LEDGER_MAX).get().then((q) => q.docs.map((d) => d.data())),
    db().collection(`societies/${sid}/requests`).where('status', '==', 'paid').limit(ledger.LEDGER_MAX).get().then((q) => q.docs.map((d) => d.data())),
    savedStatements(sid),
    db().doc(`societies/${sid}/stats/samePeople`).get().then((d) => (d.data() || {}).notSame || []),
    db().collection(`societies/${sid}/statementLines`).limit(ledger.LEDGER_MAX).get().then((q) => q.docs),
  ]);
  // Payments matched to a statement line, or explained by a note on an earlier money check, count as found.
  const dealt = new Set(settled.flatMap((d) => [...(d.data().payNos || []), d.id.startsWith('pay-') ? d.id.slice(4) : '']).filter(Boolean));
  const notSeen = notSeenInBank(pays.filter((p) => !dealt.has(p.no)), statements);
  const names = Object.fromEntries(members.map((m) => [m.bp, `${m.name} ${m.surname}`.trim()]));
  return {
    notSeen: notSeen.slice(0, 100), notSeenBy: perAdmin(notSeen),
    same: samePeople(members, notSame).map((x) => ({ ...x, an: names[x.a] || '', bn: names[x.b] || '' })),
    onward: onwardLate(requests),
    certs: { months: Number(society.certMonths || 0), due: certsDue(requests, society.certMonths).length },
  };
});

/** Two main members are not the same person: not shown again. */
export const adminNotSamePerson = onCall(async (req) => {
  const { sid, a, b } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  if (!/^BP-\d{4}$/.test(String(a)) || !/^BP-\d{4}$/.test(String(b)) || a === b) fail('Choose two members.');
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  const ref = db().doc(`societies/${sid}/stats/samePeople`);
  await db().runTransaction(async (tx) => {
    const cur = ((await tx.get(ref)).data() || {}).notSame || [];
    if (!cur.includes(key)) tx.set(ref, { notSame: cur.concat([key]).slice(-500) });
    log(sid, admin, 'Not the same person', key.replace('|', ' and '), tx);
  });
  return { ok: true };
});

/**
 * Save a bank statement's dates and balances after a money check (not its lines), and say whether it carries on from the
 * statements saved before: the opening balance should be the last closing balance, with no days missing.
 */
export const adminSaveStatement = onCall(async (req) => {
  const { sid, from, to, opening, closing } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const cur = { from: day(from), to: day(to), opening: money(opening), closing: money(closing) };
  if (!cur.from || !cur.to || cur.from > cur.to) fail('Please check the statement dates.');
  const ref = db().doc(`societies/${sid}/stats/statements`);
  return db().runTransaction(async (tx) => {
    const list = ((await tx.get(ref)).data() || {}).list || [];
    const others = list.filter((s) => !(s.from === cur.from && s.to === cur.to));
    const warnings = continuity(others, cur);
    tx.set(ref, { list: others.concat([{ ...cur, by: admin.name, at: new Date() }]).sort((a, b) => (a.from < b.from ? -1 : 1)).slice(-STATEMENTS) });
    if (warnings.length) log(sid, admin, 'Statement does not carry on', `${cur.from} to ${cur.to}: ${warnings.join('; ')}`, tx);
    return { ok: true, warnings };
  });
});
