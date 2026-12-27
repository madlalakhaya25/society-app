// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.106.0 (WO-12a), "If you do this" on an opened row of Bank and app: what its main button does, before the admin taps it. The same idea
// as on Claude's proposals (propeffect.js, 2.105.0): the change is made on a copy of the records, in memory, the way the app's own save
// makes it, and the same functions read the member and the two sides before and after. Nothing is guessed: where the app cannot know what
// the admin will choose, or a save does more than is worked out here, the answer is null and the page shows no box.
//   record   a bank line recorded for the member it names (adminRecordFromStatement with nothing chosen), then confirmed
//   confirm  a payment that waits for a check, confirmed (adminDecidePayment)
//   tie      a match: these lines tied to these payments
//   date     the paid date put to the bank date (a super admin)
// Not worked out (null): a payment with help to finish or early help on it, a top-up, a payment for a contribution that was stopped, a
// line of an undone copy. And no kind at all for the rows where the admin still chooses who paid, the amount or the money out.
// Only the records Bank vs app reads are read, and they are kept while nothing changed (adminbankgap.js bankNow). It changes nothing.
import { onCall, fail, db } from './core.js';
import { asAdmin } from './adminauth.js';
import * as rules from './rules.js';
import * as ledger from './ledger.js';
import { bankNow, gapOn } from './adminbankgap.js';
import { payOpenFromCredit } from './admincalls.js';
import { AFTER, memberNow } from './propeffect.js';

const c2 = (n) => Math.round(Number(n || 0) * 100) / 100;
/** The number of a payment that is not recorded yet (never shown, never saved). */
const NEW = 'P-000000';

/**
 * A confirmed payment's money on its member (pure), as adminDecidePayment gives it: { member (a copy), applied, callAmounts }, or null
 * when the save does more than this. calls: every contribution. Holds are not worked out here, and the page does not show them.
 */
export function paidMember(member, p, society, calls) {
  const items = (p.items || []).map(String);
  if (!member || p.topUpOf || p.joinGroup || p.early || rules.helpTotal(p) > 0 || calls.some((c) => c.stopped && items.includes(c.id))) return null;
  const m = structuredClone(member), callAmounts = Object.fromEntries(calls.map((c) => [c.id, Number(c.amount || society.levy || 0)]));
  const a = rules.allocate({ amount: c2(p.amount), items, regFee: society.regFee, levy: society.levy, callAmounts, part: m.part || {}, paid: [...(rules.regPaid(m) ? ['REG'] : []), ...Object.keys(m.calls || {})], keepRound: rules.keepsRound(p) });
  for (const it of a.paid) {
    if (it === 'REG') m.regFee = { ...(m.regFee || {}), status: 'paid' };
    else { m.calls = { ...(m.calls || {}), [it]: 'paid' }; if (m.arrears && m.arrears[it]) delete m.arrears[it]; }
  }
  if (Object.keys(a.part).length) m.part = a.part; else delete m.part;
  m.credit = ledger.cents(Number(m.credit || 0) + a.credit);
  if (m.credit > 0) payOpenFromCredit(m, calls.filter((c) => c.open).sort((x, y) => rules.toMs(x.openedAt) - rules.toMs(y.openedAt)), society);
  return { member: m, applied: { paid: a.paid, credit: a.credit, roundup: a.roundup, short: a.short, parts: a.parts }, callAmounts };
}
/** The payment a bank line would be recorded as with nothing chosen (pure): adminpay.js preparePayment. null when it would be refused. */
export function lineAsPayment(member, line, society, calls, waits) {
  const amount = c2(line.in), owed = rules.owedItems(society, member, calls.filter((c) => c.open), waits);
  if (!(amount > 0) || (!owed.length && (member.status !== 'active' || !(Number(society.levy || 0) > 0)))) return null;
  return { no: NEW, bp: member.bp, items: rules.defaultItems(owed, amount, society.levy), amount, paidOn: line.d, method: 'Bank deposit', from: `Bank statement: ${line.desc || ''}`.slice(0, 120), source: 'statement', status: 'to-check' };
}

/**
 * What one row's main button does (pure): { member: { bp, before, after } or null, make: the change on the records }, or null when it is
 * not worked out. d: gapData's records; calls: every contribution; ask: { kind, key, keys, nos, bp }.
 */
export function rowEffect(d, society, calls, ask) {
  const lineOf = (k) => d.lines.find((l) => l.key === k), payOf = (n) => d.payments.find((p) => p.no === n), memOf = (bp) => d.members.find((m) => m.bp === bp);
  const now = (m) => memberNow(m, society, calls);
  if (ask.kind === 'record' || ask.kind === 'confirm') {
    const line = lineOf(ask.key), rec = ask.kind === 'record', p0 = rec ? null : payOf(ask.nos[0]), m = memOf(rec ? ask.bp : (p0 || {}).bp);
    if (!m || (rec ? !line : !p0 || p0.status !== 'to-check' || ask.nos.length !== 1)) return null;
    const p = rec ? lineAsPayment(m, line, society, calls, d.payments.filter((x) => x.bp === m.bp && x.status === 'to-check')) : p0, after = p && paidMember(m, p, society, calls);
    if (!after) return null;
    return { member: { bp: m.bp, before: now(m), after: now(after.member) }, make: (x) => AFTER.confirmed(x, { p, applied: after.applied, society, callAmounts: after.callAmounts, line }) };
  }
  if (ask.kind === 'tie') {
    const lines = ask.keys.map(lineOf), pays = ask.nos.map(payOf);
    // A line that is not free is an undone copy's (undoneline.js): its tie moves more records than this.
    if (!lines.length || !pays.length || lines.some((l) => !l || d.ties.some((t) => t.key === l.key)) || pays.some((p) => !p || p.status !== 'confirmed') || d.deposits.some((x) => ['assigned', 'set aside'].includes(x.status) && ask.keys.includes(d.depKey.get(x.id)))) return null;
    return { member: null, same: [...new Set(pays.map((p) => p.bp))], make: (x) => AFTER.tied(x, { lines, payNos: ask.nos }) };
  }
  const line = lineOf(ask.key), p = payOf(ask.nos[0]);
  if (!line || !p || p.status !== 'confirmed' || ask.nos.length !== 1 || p.paidOn === line.d) return null;
  return { member: null, same: [p.bp], make: (x) => AFTER.paidDate(x, { p, to: line.d, was: p.paidOn }) };
}

const LINE = /^L[0-9a-f]{16}$/, PAY = /^P-\d{4,6}$/, BP = /^BP-\d{4}$/;
const list = (v, is) => (Array.isArray(v) ? v : []).map(String).filter((x) => is.test(x)).slice(0, 8);
/**
 * Full admins: "If you do this" for one row of the statement id. Returns { effect: { member: { bp, before: { owes, credit }, after } or null,
 * same (the members nothing changes for), sides: { before, after } (cents) } or null }. Amounts of what is owed are rand, as elsewhere.
 */
export const adminBankEffect = onCall(async (req) => {
  const { sid, id, kind, key, keys, nos, bp } = req.data || {};
  const { admin, society } = await asAdmin(req, sid, { full: true });
  if (!['record', 'confirm', 'tie', 'date'].includes(kind)) fail('Unknown row.');
  const ask = { kind, key: list([key], LINE)[0] || '', keys: list(keys, LINE), nos: list(nos, PAY), bp: list([bp], BP)[0] || '' };
  if (kind === 'date' && !admin.super) return { effect: null };
  const [bank, calls] = await Promise.all([bankNow(sid, society), db().collection(`societies/${sid}/calls`).get().then((x) => x.docs.map((d) => ({ ...d.data(), id: d.id })))]);
  const st = bank.list.find((x) => `${x.from}_${x.to}` === String(id || ''));
  const e = st && rowEffect(bank.data, society, calls, ask);
  if (!e) return { effect: null };
  const rec = bank.recs.find((r) => r.id === id), sum = (m) => ({ owes: c2(m.owes.reduce((t, o) => t + o.amount, 0)), credit: m.credit });
  if (!bank.before.has(id)) bank.before.set(id, gapOn(bank.data, st, rec).sides);
  const two = ({ bankMore, appMore }) => ({ bankMore, appMore });
  return { effect: { member: e.member ? { bp: e.member.bp, before: sum(e.member.before), after: sum(e.member.after) } : null, ...(e.same ? { same: e.same } : {}), sides: { before: two(bank.before.get(id)), after: two(gapOn(e.make(bank.data), st, rec).sides) } } };
});
