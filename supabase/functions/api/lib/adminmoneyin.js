// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.93.0, Money out books money in with no member too (the rules are in moneyin.js). adminmoneyout.js calls these for the bookings of
// kind moneyIn; every other step (suggest, drop, check, ask, a different full admin approves) is bookOut's own, unchanged.
//   planIn   every open moneyIn booking checked again now: { ok, hand, gone, wait } as moneyout.planRows gives them.
//   makeIn   one booking, once approved, in its own save: the other money record (M-…, confirmed, with the line and the booking), its ledger
//            entry (carrying the line), the line marked booked (statementLines how 'booked') and the booking done. Everything is read again
//            and checked in the save, as bookBankLine's booking was (adminhandkinds.js applyBook).
//   inHintsFor  free money-in lines with the bank's interest wording that name nobody (hints a super admin suggests with one tap).
import { db, fail } from './core.js';
import { log, takeNo } from './adminauth.js';
import * as ledger from './ledger.js';
import { bookFacts } from './adminhandkinds.js';
import { bankFacts, peopleOf } from './adminbanktools.js';
import { depositId } from './banklines.js';
import { inCheck, inRecord, inHints, inWords, KIND } from './moneyin.js';
import { rand } from './fmt.js';

const S = (sid) => `societies/${sid}`;
const ref = (sid, path) => db().doc(`${S(sid)}/${path}`);
const short = (k) => String(k || '').slice(0, 7);
const uniq = (xs) => [...new Set(xs.filter(Boolean))];
/** The most other money records read again in one booking's save (as bookBankLine: there are a few dozen). */
const OTHERS_MAX = 2000;
export const isIn = (r) => !!r && r.kind === KIND;
const keyOf = (r) => (((r && r.items) || [])[0] || {}).key || '';

/** What inCheck reads, for one line: bookBankLine's own facts (the line, its record, deposits from it, other money, payments with no line). */
const factsOf = (sid, key) => bookFacts(sid, {}, { change: { lineKey: key, reasonCode: 'interest' } });

/** Every open moneyIn booking, checked in id order; two that name the same line: the later one is by hand (as moneyout.planRows). */
export async function planIn(sid, rows) {
  const out = { ok: [], hand: [], gone: [], wait: [] }, taken = new Map();
  for (const r of [...(rows || [])].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const key = keyOf(r);
    if (taken.has(key)) { out.hand.push({ ...r, why: `bank line ${short(key)} is also in ${taken.get(key)}: one of the two is wrong, check by hand` }); continue; }
    const c = inCheck(r, await factsOf(sid, key));
    if (c.state !== 'ok') { out[c.state].push({ ...r, why: c.why }); continue; }
    taken.set(key, r.id);
    out.ok.push({ ...r, ...c, amount: r.amount });
  }
  return out;
}

/** Hints: free money-in lines with the bank's interest wording, not named by an open booking. */
export async function inHintsFor(sid, open) {
  const bf = await bankFacts(sid);
  const [others, roster] = await Promise.all([ledger.allData(db().collection(`${S(sid)}/others`), 'no', 'other money'), ref(sid, 'stats/roster').get().then((d) => d.data() || null)]);
  const busy = new Set([...bf.lines.filter((l) => (l.payNos || []).length || l.how === 'booked').map((l) => l.id || l.key), ...bf.deposits.map((d) => d.lineKey || bf.bank.depKey.get(d.id)).filter(Boolean),
    ...others.filter((o) => o && o.line && !o.reverses && !o.reversedBy).map((o) => o.line)]);
  const named = new Set((open || []).filter(isIn).map(keyOf));
  return inHints({ lines: bf.bank.lines, busy, named, people: peopleOf(roster) });
}

/**
 * One moneyIn booking, approved (admin: the asker, "approved by" the approver, fixes.js), in its own transaction: the booking, the line,
 * its record, its deposits, every other money record (numbered up to the counter, as bookBankLine reads them) and the payments that may be
 * this money are read again, inCheck runs on them, then the record, its entry, the line's record and the booking are written.
 */
export async function makeIn(sid, admin, r, at) {
  const key = keyOf(r);
  const f = await factsOf(sid, key);
  if (!f.line) fail(`${r.id}: bank line ${short(key)} is not saved.`);
  const depIds = uniq([...(f.deps || []).map((d) => d.id), await depositId(f.line)]);
  const payNos = (f.payments || []).map((p) => p.no);
  return db().runTransaction(async (tx) => {
    const cs = await tx.get(ref(sid, 'private/counters'));
    const top = Math.floor(Number((cs.data() || {}).nextOther || 0)) + 10;
    if (top > OTHERS_MAX) fail(`${r.id}: more than ${OTHERS_MAX} other money records: book it by hand.`);
    const otherNos = Array.from({ length: top }, (_, i) => `M-${String(i + 1).padStart(4, '0')}`);
    const [bs, ls, ts, ...rest] = await tx.getAll(ref(sid, `outBookings/${r.id}`), ref(sid, `bankLines/${key}`), ref(sid, `statementLines/${key}`),
      ...depIds.map((id) => ref(sid, `deposits/${id}`)), ...otherNos.map((n) => ref(sid, `others/${n}`)), ...payNos.map((n) => ref(sid, `payments/${n}`)));
    if (!bs.exists || bs.data().status !== 'open') fail(`${r.id} is not open any more.`);
    const row = bs.data(), line = ls.exists ? { ...ls.data(), key } : null, lineTie = ts.exists ? ts.data() : null;
    const deps = rest.slice(0, depIds.length).filter((s) => s.exists).map((s) => ({ ...s.data(), id: s.id }));
    const fresh = rest.slice(depIds.length, depIds.length + otherNos.length).map((s) => s.data()).filter(Boolean);
    const others = [...fresh, ...(f.others || []).filter((o) => o && !otherNos.includes(o.no))];
    const payments = rest.slice(depIds.length + otherNos.length).map((s) => s.data()).filter(Boolean);
    const c = inCheck(row, { line, lineTie, deps, others, payments, people: f.people });
    if (c.state !== 'ok') fail(`${r.id}: ${c.why}.`);
    const taken = await takeNo(tx, sid, 'nextOther', 'M-', (n) => ref(sid, `others/${n}`)), no = taken.no;
    taken.save();
    const byEmail = admin.approvedByEmail || admin.email;
    const o = inRecord(row, c, { no, fix: admin.fix || '', askedBy: admin.askedBy || admin.name, approvedBy: admin.approvedBy || '', approvedByEmail: byEmail, at });
    tx.create(ref(sid, `others/${no}`), o);
    // The entry carries the line (Bank and fixes ties the two, as bookBankLine's); never "booking", which the ledger check keeps for money out.
    tx.create(ledger.ledgerRef(sid, ledger.otherEntryId(no)), { ...ledger.otherEntry(o, { by: admin.name, byEmail, at }), line: key, bookedAs: r.id });
    const { robot: _r, ...was } = lineTie || {};
    tx.set(ref(sid, `statementLines/${key}`), { key, d: line.d, desc: line.desc || '', amount: c.amount, dir: 'in', payNos: [], how: 'booked', other: no, booking: r.id,
      note: `${row.reason} · ${no} (${r.id})`.slice(0, 160), by: admin.name, byEmail, approvedBy: admin.approvedBy || '', at, ...(lineTie ? { was: { ...was, robot: !!lineTie.robot } } : {}) });
    tx.update(ref(sid, `outBookings/${r.id}`), { status: 'done', other: no, doneAt: at, doneBy: String(admin.askedBy || admin.name).slice(0, 80), approvedBy: String(admin.approvedBy || '').slice(0, 80) });
    log(sid, admin, 'Confirmed money in', `${no} ${rand(o.amount)}: ${inWords({ ...row, day: c.day })} · booked from bank line ${short(key)} (${c.day}) with Money out`, tx);
    return { id: r.id, other: no, entry: ledger.otherEntryId(no), amount: c.amount, kind: KIND, dir: 'in' };
  });
}
