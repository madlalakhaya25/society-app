// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// Money check (full admins): the app's own money figures for comparing with the bank statement, and a marker on
// payments that were seen on a statement. Nothing from the statement itself is sent here or saved.
import * as rules from './rules.js';
import { onCall, fail, db } from './core.js';
import { asAdmin, log } from './admin.js';
import { advanceFigures, saToday } from './advance.js';

const day = (v) => { const t = rules.toMs(v); return t ? new Date(t + 2 * 36e5).toISOString().slice(0, 10) : ''; }; // South African date (UTC+2)
const payRow = (p) => ({ no: p.no, bp: p.bp, amount: Number(p.amount || 0), paidOn: String(p.paidOn || ''), decidedOn: day(p.decidedAt), method: p.method || '', k: kindOf(p.items), seen: !!p.seenOnStatement });
const kindOf = (items) => ((items || []).includes('REG') ? 'R' : (items || []).some((i) => /^ADV[1-6]$/.test(i)) ? 'A' : 'L');

/** What the app records: confirmed payments, credit, and what each contribution call has collected. */
export const adminMoneyFigures = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const pays = (await db().collection(`societies/${sid}/payments`).where('status', '==', 'confirmed').get()).docs.map((d) => d.data());
  const members = (await db().collection(`societies/${sid}/members`).get()).docs.map((d) => d.data());
  const calls = (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => d.data());
  const entries = [];
  let creditNow = 0, creditMembers = 0;
  const per = {};
  for (const m of members) {
    const c = Number(m.credit || 0);
    if (c > 0) { creditNow += c; creditMembers += 1; }
    for (const e of m.creditLog || []) entries.push({ at: day(e.at), amount: Number(e.amount || 0), auto: /^Paid .* in advance/.test(String(e.reason || '')), used: /^Used for /.test(String(e.reason || '')) });
    for (const [id, how] of Object.entries(m.calls || {})) { per[id] = per[id] || { paid: 0, fromCredit: 0 }; if (how === 'credit') per[id].fromCredit += 1; else if (how === 'paid') per[id].paid += 1; }
  }
  return {
    regFee: Number(society.regFee || 0), levy: Number(society.levy || 0), coverFrom: String(society.coverFrom || ''),
    payments: pays.map(payRow)
      .sort((a, b) => (a.paidOn < b.paidOn ? -1 : a.paidOn > b.paidOn ? 1 : a.no < b.no ? -1 : 1)),
    creditEntries: entries, creditNow, creditMembers, advance: advanceFigures({ members, calls, payments: pays.map(payRow), levy: society.levy, today: saToday(), society }).pot,
    calls: calls.map((c) => ({ id: c.id, amount: Number(c.amount || 0), open: !!c.open, person: c.person || '', paid: (per[c.id] || {}).paid || 0, fromCredit: (per[c.id] || {}).fromCredit || 0 }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
});

/** Contributions paid directly and from advance for each call, the advance pot (with who holds it), and today's contributors. */
export const adminAdvanceFigures = onCall(async (req) => {
  const { sid } = req.data || {};
  const { society } = await asAdmin(req, sid, { full: true });
  const pays = (await db().collection(`societies/${sid}/payments`).where('status', '==', 'confirmed').get()).docs.map((d) => payRow(d.data()));
  const members = (await db().collection(`societies/${sid}/members`).get()).docs.map((d) => d.data());
  const calls = (await db().collection(`societies/${sid}/calls`).get()).docs.map((d) => d.data());
  return advanceFigures({ members, calls, payments: pays, levy: society.levy, today: saToday(), society });
});

/** Mark payments as seen on a bank statement (a note only: nothing about the money changes). */
export const adminMarkSeen = onCall(async (req) => {
  const { sid, nos, from, to } = req.data || {};
  const { admin } = await asAdmin(req, sid, { full: true });
  const list = [...new Set((Array.isArray(nos) ? nos : []).map(String))];
  if (!list.length || list.length > 600 || !list.every((n) => /^P-\d{4,6}$/.test(n))) fail('Choose up to 600 payments.');
  if (!rules.validPastDate(String(from || ''), 2020) || !rules.validPastDate(String(to || ''), 2020)) fail('Please check the statement dates.');
  let n = 0;
  for (let i = 0; i < list.length; i += 20) {
    const done = await Promise.all(list.slice(i, i + 20).map(async (no) => {
      const ref = db().doc(`societies/${sid}/payments/${no}`);
      const cur = await ref.get();
      if (!cur.exists || cur.data().status !== 'confirmed') return 0;
      await ref.update({ seenOnStatement: { at: new Date(), from, to } });
      return 1;
    }));
    n += done.reduce((a, b) => a + b, 0);
  }
  await log(sid, admin, 'Marked payments as seen on the bank statement', `${n} payments, statement ${from} to ${to}`);
  return { ok: true, marked: n };
});
