// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Checks for full admins (2.2; warnings on Home until 2.10.0, now rows and lists in To do), worked out on the server from checks.js:
//   main members who may be the same person (same ID number, or the same names);
//   payouts made through an admin with no proof the family was paid after 7 days;
//   death certificates due to be deleted.
// Until 2.11.2 it also listed payments confirmed but not found on a saved bank statement. The owner asked to drop that: a
// confirmed payment is taken as received (it may be in the bank under another name, or in a cash deposit). The bank
// statement check (reconcile.js, section E) still lists them when an admin asks for it.
// Also: saving a bank statement's dates and balances (so the next one can be checked to carry on), and marking two
// members as not the same person.
import { todoReads } from './todoreads.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log } from './adminauth.js';
import { samePeople, onwardLate, continuity, certsDue } from './checks.js';
import { backupHealth } from './adminstorage.js';

const STATEMENTS = 60;
const day = (s) => (/^20\d\d-\d\d-\d\d$/.test(String(s || '')) ? String(s) : '');
const money = (v) => (v == null || v === '' || !isFinite(Number(v)) ? null : Math.round(Number(v) * 100) / 100);

export const adminAlerts = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society, admin } = await asAdmin(req, sid, { full: true });
  return alertsOf(sid, society, todoReads(sid), admin);
});

/**
 * What adminAlerts answers, from the request's shared reads (todoreads.js; 2.63.1, so To do's one call adminTodoExtras reads the
 * members and requests once for every list): main members who are active or waiting, and paid or approved requests (2.20.0:
 * parts paid while members are still contributing). 2.66.0: for a super admin also backup, when the owner's last nightly backup
 * was (adminstorage.js backupHealth: To do shows a row when it is more than 36 hours old; a failed read leaves it out).
 */
export async function alertsOf(sid, society, reads, admin = null) {
  const backupP = admin && admin.super ? backupHealth(sid).catch(() => null) : null;
  const [members, requests, notSame] = await Promise.all([
    reads.membersIn('active', 'waiting'),
    reads.requestsIn('paid', 'approved', 'rejected'), // rejected: only for the certificates due
    db().doc(`societies/${sid}/stats/samePeople`).get().then((d) => (d.data() || {}).notSame || []),
  ]);
  const names = Object.fromEntries(members.map((m) => [m.bp, `${m.name} ${m.surname}`.trim()]));
  return {
    same: samePeople(members, notSame).map((x) => ({ ...x, an: names[x.a] || '', bn: names[x.b] || '' })),
    onward: onwardLate(requests.filter((r) => r.status !== 'rejected')),
    certs: { months: Number(society.certMonths || 0), due: certsDue(requests, society.certMonths).length },
    ...(backupP ? { backup: await backupP } : {}),
  };
}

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
