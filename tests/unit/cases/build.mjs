// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// The builders of the money cases (cases/money.mjs, moneycases.test.mjs): a bank statement, payments, their ledger entries, members and
// the small in-memory store (memdb.mjs). A case is plain data, so a test can change a part of it and look again. Every name, number,
// date and amount is invented: member numbers and payment numbers start at 9001. Never copy a real case here.
import { memDb } from '../memdb.mjs';
import { env } from '../../../supabase/functions/api/lib/core.js';
import { bankGap } from '../../../supabase/functions/api/lib/bankgap.js';
import { lineKey } from '../../../supabase/functions/api/lib/reconcile.js';
import { bankLineNos } from '../../../supabase/functions/api/lib/banked.js';

export const SID = 'demo', S = `societies/${SID}`, LEVY = 75, JOIN = 65;
/** The invented statement: the whole of November 2026. */
export const FROM = '2026-11-01', TO = '2026-11-30', ST = `${FROM}_${TO}`;
export const at = (day, time = '10:00') => new Date(`${day}T${time}:00+02:00`);

/** Bank lines in order, each with its running balance and key: [day, words, amount in, more]. Returns { statement, lines }. */
export function bank(rows, opening = 1000) {
  let c = opening * 100;
  const lines = rows.map(([d, desc, amount, more = {}]) => { c += Math.round(amount * 100); const l = { d, desc, in: amount, out: 0, fee: 0, bal: c / 100, ...more }; return { ...l, key: lineKey(l) }; });
  return { statement: { id: ST, from: FROM, to: TO, opening, closing: c / 100 }, lines };
}
export const eft = (bp) => `PAYMENT RECEIVED ${String(bp).replace('-', '')} INVENTED`;
export const CASH = 'CASH DEPOSIT INVENTEDTOWN';

/** One payment. It is confirmed unless told otherwise; receivedAt is 10:00 on its paid date. */
export const pay = (n, bp, amount, day, more = {}) => ({ no: `P-${n}`, bp, amount, items: ['L-9001'], paidOn: day, status: 'confirmed', method: 'EFT', source: 'proof', receivedAt: at(day), ...more });
/** Its entry in the money ledger, as ledger.paymentEntry files it. */
export const entry = (p) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp });
/** A tie two admins made: this line to these payments. */
export const tie = (l, payNos, more = {}) => ({ key: l.key, d: l.d, desc: l.desc, amount: l.in, payNos, how: 'admins', ...more });
export const call = (n, day, more = {}) => ({ id: `L-${n}`, open: true, amount: LEVY, openedAt: at(day, '08:00'), ...more });
export const member = (bp, more = {}) => ({ bp, name: 'Made', surname: `Up${bp.slice(-2)}`, cell: `07200${bp.slice(-4)}0`, status: 'active', joinedAt: at('2026-09-01'), credit: 0, creditLog: [], calls: {}, family: [],
  regFee: { status: 'paid' }, popia: { version: '1', acceptedAt: at('2026-09-01') }, ...more });

/** A case with every part present: members, calls, payments, entries (one for each confirmed payment, and extra), lines and ties. */
export const kase = ({ members = [], calls = [], payments = [], extra = [], ties = [], deposits = [], ...b }) =>
  ({ members, calls, payments, entries: payments.filter((p) => p.status === 'confirmed').map(entry).concat(extra), ties, deposits, ...b });

/** What Bank vs app says of a case: { g (the whole answer), at(group): its rows, groups: { id: net in cents } of the groups with rows }. */
export function gapOf(k) {
  const g = bankGap({ ...k, depositKey: new Map((k.deposits || []).map((d) => [d.id, d.lineKey])), people: k.members.map((m) => ({ bp: m.bp, n: m.name, s: m.surname, c: m.cell })) });
  if (g.sum !== g.apart) throw new Error(`The groups do not add up to the gap: ${g.sum} and ${g.apart}`);
  const rows = (id) => g.groups.find((x) => x.id === id).rows;
  return { g, at: rows, groups: Object.fromEntries(g.groups.filter((x) => x.rows.length).map((x) => [x.id, x.net])) };
}

/** Put a case in the in-memory store, with four admins (one is a super admin) and its statement saved. Returns the documents. */
export function store(k, society = {}) {
  const adm = (n, more) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
  const docs = { [S]: { name: 'Demo', levy: LEVY, regFee: JOIN, popiaVersion: '1', ...society }, [`${S}/stats/roster`]: { list: [] } };
  for (const n of ['one', 'two', 'three']) docs[`${S}/admins/${n}@test.local`] = adm(n);
  docs[`${S}/admins/super@test.local`] = adm('super', { super: true });
  const put = (col, list, id) => { for (const x of list || []) docs[`${S}/${col}/${x[id]}`] = structuredClone(x); };
  put('members', k.members, 'bp'); put('calls', k.calls, 'id'); put('payments', k.payments, 'no'); put('ledger', k.entries, 'id');
  put('bankLines', k.lines, 'key'); put('statementLines', k.ties, 'key'); put('deposits', k.deposits, 'id'); put('others', k.others, 'no');
  if (k.statement) {
    const { from, to, opening, closing } = k.statement;
    docs[`${S}/bankStatements/${from}_${to}`] = { ...k.statement, keys: k.lines.map((l) => l.key), count: k.lines.length };
    docs[`${S}/stats/statements`] = { list: [{ from, to, opening, closing, lines: k.lines.length }] };
  }
  env.db = memDb(docs); env.secret = () => 'made-up-pepper';
  env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://example.test/x' };
  return docs;
}
/** The case as the store has it now, for gapOf. */
export function fromStore(docs, k) {
  const all = (col) => Object.entries(docs).filter(([p]) => p.startsWith(`${S}/${col}/`)).map(([p, d]) => ({ id: p.split('/').pop(), ...structuredClone(d) }));
  return { ...k, members: all('members'), calls: all('calls'), payments: all('payments'), entries: all('ledger'), ties: all('statementLines'), deposits: all('deposits'), others: all('others'), lines: all('bankLines') };
}
/** Does this payment have a bank line, as the app counts it (banked.js)? */
export const hasLine = (docs, no) => { const k = fromStore(docs, {}); return bankLineNos(k.deposits, k.ties).has(no); };

/** A call by an admin (one, two, three, super) or by a member (a member number). */
export const as = (who, data) => (/^BP-/.test(who) ? { auth: { uid: who, token: { role: 'member', sid: SID, bp: who } }, data: { sid: SID, ...data } }
  : { auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
