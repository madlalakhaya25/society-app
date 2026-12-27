// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.100.0, the cash deposit fees in the ledger (the owner, 27 Dec 2026: "The app adds each R5 cash deposit fee to the ledger by itself").
// The society keeps the R5 a member adds on a cash or ATM deposit (R80 for R75; the owner, 24 Dec 2026). It is in the bank, but it was
// nowhere in the ledger, so "The ledger matches the last bank statement" could never settle: R5 more with every cash deposit.
// Which fee is kept on which line (pure), from the rules the app already has, never a second version of them:
//   - the money of a line, counted once, and the payments on it: topup.bankRecords; a cash or ATM line: banktools.lineSays;
//   - what is left on it after its payments (waiting ones too) and credit added by hand: bankexplain.lineRest;
//   - the fee: topup.lineFee (R5; or the whole extra, up to R10, that two admins saw when they moved a payment to the line: keptFee).
// One deposit is every line and payment tied together (one payment in two lines, two payments on one line): one fee, never more than
// what is left, only with a confirmed payment, and only when every line of it is a cash line (else the extra may be a member's own money).
// 2.101.0: a line in a joining fees group (joinfees.js) names no payment: what is over its joining fees is its fee, R5 at most, only on a cash
// or ATM line (joinfees.keptIn). Out of the group and not tied, the fee is taken back like any other.
// A fee an admin recorded by hand as other money in (the same amount, 3 days or less from the line: moneyin.js NEAR_DAYS) is not added again.
// The ledger is append-only: a line's fee is its cashFee entries added up, and a change is one more entry for the difference. The id is
// the line's key and the entry's number, so the same fee cannot be added twice, by two runs at once either (admincashfee.js saves them).
import { bankRecords, lineFee } from './topup.js';
import { lineSays, entryOf } from './banktools.js';
import { lineRest } from './bankexplain.js';
import { depositKeys, handTied } from './banklines.js';
import { NEAR_DAYS } from './moneyin.js';
import { cents, cashFeeEntry } from './ledger.js';
import { dayText } from './otherundo.js';
import { rand } from './fmt.js';
import { keptIn } from './joinfees.js';

const CENT = 0.005;
const apart = (a, b) => (a && b ? Math.abs(Date.parse(a) - Date.parse(b)) / 864e5 : Infinity);

/** The deposits: the saved lines and the payments tied to each other, in any number of steps. Returns [{ lines, nos }], oldest first. */
function depositsOf(byKey) {
  const onNo = new Map(), done = new Set(), out = [];
  for (const l of byKey.values()) for (const n of l.nos) onNo.set(n, (onNo.get(n) || []).concat([l]));
  for (const first of [...byKey.values()].sort((a, b) => (a.day + a.key < b.day + b.key ? -1 : 1))) {
    if (done.has(first.key)) continue;
    const lines = [], nos = new Set(), next = [first];
    done.add(first.key);
    while (next.length) {
      const l = next.pop();
      lines.push(l);
      for (const n of l.nos) { nos.add(n); for (const x of onNo.get(n)) if (!done.has(x.key)) { done.add(x.key); next.push(x); } }
    }
    out.push({ lines: lines.sort((a, b) => (a.day + a.key < b.day + b.key ? -1 : 1)), nos: [...nos] });
  }
  return out;
}

/** Other money in that an admin recorded by hand (no bank line of its own) and that still counts. */
const byHandIn = (entries) => {
  const gone = new Set(entries.map((e) => e.reverses).filter(Boolean));
  return entries.filter((e) => e.kind === 'other' && e.dir === 'in' && !e.line && !e.undo && !gone.has(e.id) && Number(e.amount) > 0);
};

/**
 * What the ledger still needs (pure). bankLines, statementLines, deposits, payments, entries: every one; members: with creditLog in full
 * (credits.withFullCredit); depositIds: banklines.depositIds(bankLines). Returns { fees: [{ key, day, amount }] (every fee kept now),
 * booked: { count, amount } (in the ledger now), add: [the entries to add, without who and when] }.
 */
export function cashFeePlan({ bankLines = [], statementLines = [], deposits = [], depositIds = new Map(), payments = [], members = [], entries = [] } = {}) {
  const byNo = new Map(payments.map((p) => [p.no, p]));
  const { byKey } = bankRecords(deposits, statementLines, { lines: bankLines, depKey: depositKeys(deposits, bankLines, depositIds) });
  // What each line has in the ledger already.
  const has = new Map();
  for (const e of entries) if (e.kind === 'cashFee' && e.line) { const h = has.get(e.line) || { n: 0, amount: 0 }; has.set(e.line, { n: h.n + 1, amount: cents(h.amount + Number(e.amount || 0)) }); }
  // One line for each deposit, so what is left on it is worked out once (credit by hand tied to its own line is on that line, not here).
  const ownLine = new Set(bankLines.filter(handTied).map((l) => l.handTie.entry));
  const groups = depositsOf(byKey).map((g) => ({ ...g, key: g.lines[0].key, d: g.lines[0].day, amount: cents(g.lines.reduce((t, l) => t + l.amount, 0)) }));
  // A confirmed top-up with no line of its own (from a slip) is part of its payment's deposit.
  const tied = new Set(groups.flatMap((g) => g.nos)), tops = payments.filter((p) => p.topUpOf && p.status === 'confirmed' && !tied.has(p.no));
  const { spare } = lineRest({ payments, members: members.map((m) => ({ ...m, creditLog: (m.creditLog || []).filter((e) => !ownLine.has(entryOf(m.bp, e))) })),
    lines: groups.map((g) => ({ key: g.key, d: g.d, amount: g.amount, payNos: [...g.nos, ...tops.filter((p) => g.nos.includes(p.topUpOf)).map((p) => p.no)] })) });
  const hand = byHandIn(entries), fees = [];
  const recorded = (amount, lines) => { const i = hand.findIndex((e) => Math.abs(Number(e.amount) - amount) < CENT && lines.some((l) => apart(e.day, l.day) <= NEAR_DAYS)); if (i >= 0) hand.splice(i, 1); return i >= 0; };
  for (const g of groups) {
    const left = spare.get(g.key) || 0;
    if (!(left > CENT) || !g.lines.every((l) => lineSays(l.desc) === 'Cash deposit') || !g.nos.some((n) => (byNo.get(n) || {}).status === 'confirmed')) continue;
    const amount = cents(Math.min(left, Math.max(...g.lines.map((l) => lineFee(null, l.desc, l.keptFee)))));
    if (recorded(amount, g.lines)) continue;
    // On the line that has it already, else the first: a deposit that gains a line keeps its entry.
    const on = g.lines.find((l) => has.has(l.key) && has.get(l.key).amount > CENT) || g.lines[0];
    fees.push({ key: on.key, day: on.day, amount });
  }
  const saved = new Map(bankLines.map((l) => [l.key, l])), add = [];
  for (const t of statementLines) {
    const l = t.joinGroup && saved.get(t.key), amount = l ? keptIn({ amount: l.in, desc: l.desc }, t.joinFee) / 100 : 0;
    if (amount > 0 && !recorded(amount, [{ day: l.d }])) fees.push({ key: l.key, day: l.d, amount });
  }
  const want = new Map(fees.map((f) => [f.key, f]));
  for (const key of new Set([...want.keys(), ...has.keys()])) {
    const h = has.get(key) || { n: 0, amount: 0 }, now = want.has(key) ? want.get(key).amount : 0, change = cents(now - h.amount);
    if (Math.abs(change) < CENT) continue;
    const day = String((saved.get(key) || {}).d || (entries.find((e) => e.kind === 'cashFee' && e.line === key) || {}).day || ''), of = `bank line of ${dayText(day)}`;
    add.push(cashFeeEntry({ line: key, n: h.n + 1, amount: change, day, note: !h.n || !h.amount ? `Cash deposit fee kept by the society, ${of}` : now ? `Cash deposit fee changed to ${rand(now)}, ${of}` : `Cash deposit fee taken back, ${of}` }));
  }
  const on = [...has.values()].filter((h) => h.amount > CENT);
  return { fees, booked: { count: on.length, amount: cents(on.reduce((t, h) => t + h.amount, 0)) }, add: add.sort((a, b) => (a.day + a.id < b.day + b.id ? -1 : 1)) };
}

/** What a run adds, counted: { added, addedR, back, backR } (rand). */
export function feeCounts(add) {
  const up = add.filter((e) => e.amount > 0), down = add.filter((e) => e.amount < 0), sum = (l) => cents(l.reduce((t, e) => t + Math.abs(e.amount), 0));
  return { added: up.length, addedR: sum(up), back: down.length, backR: sum(down) };
}
