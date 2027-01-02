// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.56.0, Bank vs app (bankgap.js): the gap between the bank and the app over a statement is explained exactly, to the cent, by the
// groups: bank change − ledger change = Σ groups, on many random statements, and each kind of difference lands in its own group.
// All numbers, dates, references and names are invented.
import test from 'node:test';
import assert from 'node:assert';
import { acceptedShort, bankGap, headline, groupLines, GROUPS, FIX_GROUPS } from '../../supabase/functions/api/lib/bankgap.js';
import { cleanStatement, cents, rands } from '../../supabase/functions/api/lib/banklines.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { CHECKS } from '../../supabase/functions/api/lib/nightcheck.js';
import { closeBlock } from '../../supabase/functions/api/lib/closestate.js';
import { memoryLearn, memoryMap } from '../../supabase/functions/api/lib/payers.js';
import { outLines } from '../../web/admin/bankfix.js';

/** A small seeded random generator, so a failure can be run again. */
function rng(seed) { let x = seed >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const day = (n) => new Date(Date.UTC(2026, 10, 1) + n * 864e5).toISOString().slice(0, 10);

/** A random statement with random ledger entries, ties, deposits, notes and bookings (invented). */
function world(seed) {
  const r = rng(seed), pick = (a) => a[Math.floor(r() * a.length)], amt = () => pick([75, 75, 75, 65, 150, 80, 140, 12.5, 7.5, 300, 1050.4]);
  const statement = { id: 's', from: day(2), to: day(30), opening: Math.round(r() * 1e6) / 100 };
  let bal = Math.round(statement.opening * 100);
  const lines = [], entries = [], payments = [], ties = [], deposits = [], outLines = [], requests = [], others = [];
  const n = 5 + Math.floor(r() * 40);
  for (let i = 0; i < n; i++) {
    const d = day(2 + Math.floor(r() * 29)), out = r() < 0.25, a = Math.round(amt() * 100), fee = r() < 0.2 ? 500 : 0;
    bal += out ? -a - fee : a - fee;
    // 2.59.0: some references are a member's cellphone number or a payer the memory knows, with no BP number.
    const k = 1 + Math.floor(r() * 9), who = r() < 0.15 ? `08${k} 000 000${(k - 1) % 2}` : r() < 0.2 ? pick(['T INVENTEDSON', 'N MADEUPMOM', 'Z NOBODY']) : `BP${String(1 + Math.floor(r() * 9)).padStart(4, '0')} INVENTED`;
    const l = { d, desc: `${out ? 'TRANSFER' : r() < 0.3 ? 'CASH DEPOSIT' : 'PAYMENT RECEIVED'} ${who}`, in: out ? 0 : a / 100, out: out ? a / 100 : 0, fee: fee / 100, bal: bal / 100 };
    l.key = lineKey(l); lines.push(l);
  }
  lines.sort((a, b) => (a.d < b.d ? -1 : 1));
  statement.closing = bal / 100;
  const m = 5 + Math.floor(r() * 40);
  for (let i = 0; i < m; i++) {
    const no = `P-${String(1000 + i)}`, d = day(Math.floor(r() * 36)), a = amt(), status = pick(['confirmed', 'confirmed', 'confirmed', 'undone', 'to-check']);
    // 2.59.0: some carry what was read from the slip (the phone's or Claude's read).
    const slip = r() < 0.3 ? { proofRead: { amounts: [a], dates: [day(Math.floor(r() * 36))] } } : r() < 0.2 ? { robotRead: { amount: a, date: day(Math.floor(r() * 36)), confidence: pick(['high', 'low']) } } : {};
    payments.push({ no, bp: `BP-000${1 + Math.floor(r() * 9)}`, amount: a, paidOn: d, status, method: pick(['EFT', 'Bank deposit', 'Cash to an admin']), ...slip });
    if (status !== 'to-check') entries.push({ id: `pay-${no}`, dir: 'in', kind: 'payment', amount: a, day: d, ref: no });
    if (status === 'undone') entries.push({ id: `pay-${no}-undo`, dir: 'in', kind: 'payment', amount: -a, day: day(Math.floor(r() * 36)), ref: no });
  }
  for (let i = 0; i < 6; i++) {
    const o = { no: `M-000${i}`, dir: pick(['in', 'out']), amount: amt(), day: day(Math.floor(r() * 36)), status: 'confirmed' };
    others.push(o); entries.push({ id: `oth-${o.no}`, dir: o.dir, kind: 'other', amount: o.amount, day: o.day, ref: o.no });
    // 2.58.0: money out corrected by two admins (lib/ledger.js otherFixEntry): taken back out, or set to a bank line's amount.
    if (o.dir === 'out' && r() < 0.5) {
      const ln = r() < 0.5 ? lines.find((l) => l.out && !l.used) : null;
      const now = ln ? Math.round(ln.out * 100) : 0, was = Math.round(o.amount * 100);
      if (ln) ln.used = true;
      if (now !== was) entries.push({ id: `oth-${o.no}-fix1`, dir: 'out', kind: 'otherFix', amount: (now - was) / 100, cents: true, day: o.day, ref: o.no, fixes: `oth-${o.no}`, n: 1, now: now / 100, was: was / 100, ...(ln ? { line: ln.key } : {}) });
    }
  }
  entries.push({ id: 'out-C-0001-p1', dir: 'out', kind: 'payout', amount: 1050.4, day: day(10), ref: 'C-0001', part: 1 });
  entries.push({ id: 'fix-P-1000-1', dir: 'in', kind: 'correction', amount: 0, day: day(5), ref: 'P-1000', fixes: 'pay-P-1000', field: 'day', now: day(40), at: new Date() });
  requests.push({ no: 'C-0001', parts: [{ n: 1, amount: 1050.4, fee: 0, paidAt: new Date(`${day(10)}T10:00:00Z`) }] });
  // Random ties: a line to one or two payments, a note, a deposit, a booking.
  const waiting = payments.filter((p) => p.status === 'to-check');
  for (const l of lines) {
    const x = r();
    if (l.used) continue;
    // 2.58.0: a line split across members (to-check payments with shares), and a parked line (an unknown payer with a note).
    if (x > 0.9 && l.in && waiting.length > 1) ties.push({ key: l.key, d: l.d, payNos: [waiting[0].no, waiting[1].no], shares: { [waiting[0].no]: l.in / 2, [waiting[1].no]: l.in / 2 }, how: 'split' });
    else if (x > 0.8 && l.in) l.park = { note: 'invented note', who: '', asked: '', by: 'Admin', at: new Date() };
    else if (x < 0.35 && l.in) ties.push({ key: l.key, d: l.d, payNos: [pick(payments).no, ...(r() < 0.2 ? [pick(payments).no] : [])], how: pick(['app', '', '']) });
    else if (x < 0.45) ties.push({ key: l.key, d: l.d, payNos: [], note: 'invented note' });
    else if (x < 0.55 && l.in) deposits.push({ id: `dep${deposits.length}`, lineKey: l.key, date: l.d, amount: l.in, status: pick(['assigned', 'set aside', 'open']), payNo: pick(payments).no });
    else if (x < 0.65 && (l.out || l.fee)) {
      const id = `cost-${outLines.length}`;
      outLines.push({ ...l, booked: l.out ? { out: id } : { fee: id } });
      entries.push({ id: `bank-${id}`, dir: 'out', kind: 'other', amount: l.out || l.fee, day: l.d, booking: id, ref: 'Bank statement' });
    }
  }
  ties.push({ key: 'pay-P-1001', payNos: [], note: 'invented' });
  ties.push({ key: lineKey({ d: day(40), in: 75, out: 0, fee: 0, bal: 1 }), d: day(40), payNos: ['P-1002'] }); // a line in another statement
  const depositKey = new Map(deposits.map((d) => [d.id, d.lineKey]));
  for (const l of lines) delete l.used;
  // 2.59.0: the members' cellphone numbers (two share one) and a payer memory learned from approved ties.
  const people = Array.from({ length: 9 }, (_, i) => ({ bp: `BP-000${i + 1}`, n: 'Made', s: `Up${i}`, c: `08${i + 1}000000${i % 2 ? 1 : 0}` })).concat([{ bp: 'BP-0009', c: '0810000000' }]);
  let m1 = memoryLearn(null, { text: 'INVENTEDSON T', bp: `BP-000${1 + Math.floor(r() * 9)}`, line: 'Lold1', day: day(0) });
  m1 = memoryLearn(m1, { text: 'INVENTEDSON T', bp: `BP-000${1 + Math.floor(r() * 9)}`, line: 'Lold2', day: day(1) }) || m1;
  const memory = memoryMap([m1, memoryLearn(null, { text: 'MADEUPMOM N', bp: 'BP-0004', line: 'Lold3', day: day(1) })]);
  return { statement, lines, entries, payments, ties, deposits, depositKey, outLines, requests, others, people, memory };
}

test('bank change − ledger change = Σ groups, exactly, on 300 random invented statements (2.59.0: with cellphone numbers, slips and the payer memory)', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const w = world(seed);
    const g = bankGap(w);
    const B = cents(w.statement.closing) - cents(w.statement.opening);
    const N = w.entries.filter((e) => e.kind !== 'correction' && e.day >= w.statement.from && e.day <= w.statement.to && e.id !== 'pay-P-1000').reduce((t, e) => t + (e.dir === 'out' ? -1 : 1) * cents(e.amount), 0);
    assert.strictEqual(g.bankChange, B, `seed ${seed}: bank change`);
    assert.strictEqual(g.appChange, N, `seed ${seed}: the ledger change (P-1000 is moved out of the statement by its correction)`);
    assert.strictEqual(g.apart, B - N, `seed ${seed}`);
    assert.strictEqual(g.sum, g.apart, `seed ${seed}: the groups add up to the gap exactly`);
    // 2.103.0: the two sides and what is explained are the whole gap too, and neither side is ever below nothing.
    assert.strictEqual(g.sides.bankMore - g.sides.appMore + g.sides.explained, g.apart, `seed ${seed}: the sides`);
    assert.ok(g.sides.bankMore >= 0 && g.sides.appMore >= 0, `seed ${seed}`);
    assert.strictEqual(g.groups.reduce((t, x) => t + x.net, 0), g.apart, `seed ${seed}`);
    assert.strictEqual(g.toFix + g.explained, g.apart, `seed ${seed}`);
    // Every saved line is in exactly one group (or tied with nothing left over).
    const seen = g.groups.flatMap((x) => x.rows.flatMap((row) => row.keys));
    assert.strictEqual(new Set(seen).size, seen.length, `seed ${seed}: no line in two groups`);
    for (const x of g.groups) assert.ok(GROUPS.some(([id]) => id === x.id) && x.count > 0);
  }
});

test('a statement whose lines were not saved: the whole bank change is one group, still exact', () => {
  const w = world(7);
  const g = bankGap({ ...w, lines: [] });
  assert.strictEqual(g.sum, g.apart);
  assert.strictEqual(g.groups.find((x) => x.id === 'notSaved').net, cents(w.statement.closing) - cents(w.statement.opening));
});

/* ---------------- each group, on a small made-up statement ---------------- */
const ST = { id: '2026-12-01_2026-12-20', from: '2026-12-01', to: '2026-12-20', opening: 1000 };
function build(rows) {
  let bal = 100000;
  const lines = rows.map(([d, inn, out, fee, desc]) => { bal += Math.round(inn * 100) - Math.round(out * 100) - Math.round((fee || 0) * 100); const l = { d, desc, in: inn, out, fee: fee || 0, bal: bal / 100 }; return { ...l, key: lineKey(l) }; });
  return { lines, statement: { ...ST, closing: bal / 100 } };
}
const pay = (no, bp, amount, paidOn, status = 'confirmed', more = {}) => ({ no, bp, amount, paidOn, status, method: 'EFT', ...more });
const ent = (p, day = p.paidOn) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day, ref: p.no, bp: p.bp });

test('each kind of difference is in its own group, with plain words', () => {
  const { lines, statement } = build([
    ['2026-12-02', 75, 0, 0, 'PAYMENT RECEIVED BP0001 INVENTED'], // tied by the app
    ['2026-12-03', 80, 0, 5, 'CASH DEPOSIT BP0002 TOWN'], // tied, the bank's R5 fee: nothing left
    ['2026-12-04', 80, 0, 0, 'CASH DEPOSIT BP0003 TOWN'], // tied, R5 more: spare
    ['2026-12-05', 75, 0, 0, 'PAYMENT RECEIVED BP0004'], // waiting for a check
    ['2026-12-06', 75, 0, 0, 'PAYMENT RECEIVED BP0005'], // certain, not tied yet
    ['2026-12-07', 150, 0, 0, 'PAYMENT RECEIVED BP0006'], // member known, not recorded
    ['2026-12-08', 75, 0, 0, 'PAYMENT RECEIVED INVENTED PERSON'], // payer not known
    ['2026-12-09', 0, 400, 0, 'TRANSFER PRINTING'], // money out not booked
    ['2026-12-10', 75, 0, 0, 'PAYMENT RECEIVED BP0007'], // its payment was undone
    ['2026-12-01', 75, 0, 0, 'PAYMENT RECEIVED BP0008'], // tied to a payment paid 2 days before the statement: timing
    ['2026-12-12', 90, 0, 0, 'PAYMENT RECEIVED BP0009'], // tied to R75: differs
    ['2026-12-13', 12, 0, 0, 'INTEREST'], // a note
  ]);
  const P = {
    p1: pay('P-0001', 'BP-0001', 75, '2026-12-02'), p2: pay('P-0002', 'BP-0002', 75, '2026-12-03'), p3: pay('P-0003', 'BP-0003', 75, '2026-12-04'),
    p4: pay('P-0004', 'BP-0004', 75, '2026-12-05', 'to-check'), p5: pay('P-0005', 'BP-0005', 75, '2026-12-05'), p7: pay('P-0007', 'BP-0007', 75, '2026-12-10', 'undone'),
    p8: pay('P-0008', 'BP-0008', 75, '2026-11-29'), p9: pay('P-0009', 'BP-0009', 75, '2026-12-12'), p10: pay('P-0010', 'BP-0010', 75, '2026-12-14'),
    p11: pay('P-0011', 'BP-0011', 300, '2026-12-15'),
  };
  const entries = [ent(P.p1), ent(P.p2), ent(P.p3), ent(P.p5), ent(P.p7), { ...ent(P.p7), id: 'pay-P-0007-undo', amount: -75, day: '2026-12-15' }, ent(P.p8), ent(P.p9), ent(P.p10), ent(P.p11),
    { id: 'oth-M-0001', dir: 'out', kind: 'other', amount: 120, day: '2026-12-16', ref: 'M-0001' }];
  const k = (i) => lines[i].key;
  const ties = [{ key: k(0), payNos: ['P-0001'], how: 'app' }, { key: k(1), payNos: ['P-0002'] }, { key: k(2), payNos: ['P-0003'] }, { key: k(8), payNos: ['P-0007'] },
    { key: k(9), payNos: ['P-0008'] }, { key: k(10), payNos: ['P-0009'] }, { key: k(11), payNos: [], note: 'Bank interest' }];
  const people = [{ bp: 'BP-0010', n: 'Thandeka', s: 'Inventedsurname' }];
  const g = bankGap({ statement, lines, entries, payments: Object.values(P), ties, people });
  const by = Object.fromEntries(g.groups.map((x) => [x.id, x]));
  assert.strictEqual(g.sum, g.apart);
  assert.deepStrictEqual(Object.keys(by).sort(), ['app', 'certain', 'differs', 'noted', 'notSeen', 'outApp', 'outBank', 'spare', 'timing', 'undone', 'unknown', 'unrecorded', 'waiting'].sort());
  assert.deepStrictEqual([by.app.count, by.app.net], [1, 0]);
  assert.deepStrictEqual([by.spare.net, by.waiting.net, by.waiting.rows[0].refs], [500, 7500, ['P-0004']]);
  assert.deepStrictEqual([by.certain.count, by.certain.net], [2, 0], 'the line and its payment: tying them changes nothing in the gap');
  assert.deepStrictEqual([by.unrecorded.net, by.unrecorded.rows[0].bp], [15000, 'BP-0006']);
  assert.deepStrictEqual([by.unknown.net, by.outBank.net, by.undone.net, by.differs.net, by.noted.net], [7500, -40000, 7500, 1500, 1200]);
  assert.deepStrictEqual([by.timing.net, by.timing.count, by.timing.rows[0].why], [7500, 1, 'Tied to money in another statement, 2 days away']);
  assert.deepStrictEqual([by.notSeen.count, by.notSeen.net], [2, -37500]);
  assert.deepStrictEqual([by.outApp.net], [12000]);
  // 2.93.0, the review of #366: the undone row says whether Bring it back restores it (an undone copy, super admins) or re-opens it.
  assert.deepStrictEqual([by.undone.rows[0].undone, by.undone.rows[0].undoneCopy], ['P-0007', undefined], 'not undone as a copy: Re-open');
  const copy = bankGap({ statement, lines, entries, payments: Object.values({ ...P, p7: { ...P.p7, undonePair: 'P-0005' } }), ties, people });
  assert.strictEqual(copy.groups.find((x) => x.id === 'undone').rows[0].undoneCopy, true, 'undone as a copy: Restore');
  const back = bankGap({ statement, lines, entries, payments: Object.values({ ...P, p7: { ...P.p7, undonePair: 'P-0005', restored: { by: 'Admin one' } } }), ties, people });
  assert.strictEqual(back.groups.find((x) => x.id === 'undone').rows[0].undoneCopy, undefined, 'restored already: not again');
  assert.ok(FIX_GROUPS.includes('waiting') && !FIX_GROUPS.includes('app'));
  const h = headline(g);
  // 2.103.0: both sides. The bank has more: waiting 75, recorded by nobody 150, payer not known 75, undone 75, differs 15, money out in
  // the app only 120, and the 75 of BP-0005's line and its payment cancel (one thing). The app has more: money out in the bank only 400,
  // not seen 375. Spare (5), noted (12) and timing (75) are explained.
  assert.deepStrictEqual(g.sides, { bankMore: 51000, appMore: 77500, explained: 9200 });
  assert.strictEqual(h.text, 'The bank has R510.00 more, the app has R775.00 more · Bank R1,457.00 · App R1,630.00');
  assert.match(groupLines(g)[0], /^1 in the bank, waiting for your check \(R75\.00\)$/);
  assert.ok(!/INVENTED|PRINTING|Inventedsurname|Thandeka/.test(groupLines(g).join(' ')), 'the night check lines carry numbers only');
});

test('the headline: green and exact when bank and app agree', () => {
  const { lines, statement } = build([['2026-12-02', 75, 0, 0, 'PAYMENT RECEIVED BP0001']]);
  const p = pay('P-0001', 'BP-0001', 75, '2026-12-02');
  const g = bankGap({ statement, lines, entries: [ent(p)], payments: [p], ties: [{ key: lines[0].key, payNos: ['P-0001'], how: 'app' }] });
  assert.deepStrictEqual([g.apart, headline(g)], [0, { text: 'Bank and app agree (R0.00 apart)', ok: true, left: '' }]);
  assert.strictEqual(rands(3623882), 'R36,238.82');
  const h = (x) => headline({ ...g, fixGroups: 3, okGroups: 6, ...x });
  assert.strictEqual(h({ bank: 3623882, app: 3489452, apart: 134430, sides: { bankMore: 334430, appMore: 200000, explained: 0 } }).text, 'The bank has R3,344.30 more, the app has R2,000.00 more · Bank R36,238.82 · App R34,894.52');
  // 2.103.0: nothing apart, but R1,000 each way: never "Bank and app agree".
  assert.deepStrictEqual(h({ bank: 100000, app: 100000, apart: 0, sides: { bankMore: 100000, appMore: 100000, explained: 0 } }),
    { text: 'The bank has R1,000.00 more, the app has R1,000.00 more · Bank R1,000.00 · App R1,000.00', ok: false, left: '6 of 9 groups explained' });
  assert.strictEqual(h({ bank: 8000, app: 7500, apart: 500, fixGroups: 0, sides: { bankMore: 0, appMore: 0, explained: 500 } }).text, 'Bank R80.00 · App R75.00 · R5.00 apart, all explained');
});

test('statement save: lines that do not add up from opening to closing are refused; the good one is kept', () => {
  const { lines, statement } = build([['2026-12-02', 75, 0, 0, 'A'], ['2026-12-03', 0, 50, 2.5, 'B']]);
  const ok = cleanStatement({ ...statement, issues: [], lines });
  assert.deepStrictEqual([ok.error, ok.lines.length, ok.st.id], [undefined, 2, '2026-12-01_2026-12-20']);
  assert.match(cleanStatement({ ...statement, lines: [{ ...lines[0], bal: lines[0].bal + 1 }, lines[1]] }).error, /^Line 1 \(2026-12-02\) does not add up/);
  assert.match(cleanStatement({ ...statement, closing: statement.closing + 0.01, lines }).error, /closing balance is R1,022\.51/);
  assert.match(cleanStatement({ ...statement, issues: ['x'], lines }).error, /1 line of the statement could not be read/);
  assert.match(cleanStatement({ ...statement, lines: [{ ...lines[0], in: 75, out: 1 }] }).error, /money in or money out, not both/);
  assert.match(cleanStatement({ ...statement, lines: [{ ...lines[0], d: '2026-12-25' }] }).error, /not inside the statement's dates/);
});

test('the nightly statement check uses the same function: its items are the groups to fix', () => {
  const { lines, statement } = build([['2026-12-02', 75, 0, 0, 'PAYMENT RECEIVED BP0001'], ['2026-12-05', 175, 0, 0, 'PAYMENT RECEIVED BP0004']]);
  const st = { ...statement, lines: lines.length };
  const p = pay('P-0001', 'BP-0001', 75, '2026-12-02');
  const data = { ledger: [ent(p)], statements: [st], bankStatements: [{ id: st.id, keys: lines.map((l) => l.key) }], bankLines: lines, statementLines: [{ key: lines[0].key, payNos: ['P-0001'] }],
    payments: [p], members: [], deposits: [], requests: [], others: [], payers: [] };
  const r = CHECKS.find((c) => c.id === 'statement').run(data);
  assert.deepStrictEqual(r.items, ['2026-12-01 to 2026-12-20: The bank has R175.00 more, the app has R0.00 more. The bank went up R250, the ledger up R75.', '1 in the bank, member known, not recorded (R175.00)']);
  assert.match(r.note, /Bank and app: The bank has R175\.00 more, the app has R0\.00 more/);
  // The gap in cents, for the calm To do row ("Bank vs app: R175.00 to explain" when it is the only thing).
  assert.strictEqual(r.gap, 17500);
  assert.deepStrictEqual(r.sides, { bankMore: 17500, appMore: 0, explained: 0 });
  // The same answer as the screen.
  const g = bankGap({ statement: st, lines, entries: data.ledger, payments: data.payments, ties: data.statementLines });
  assert.strictEqual(g.apart, 17500);
});

test('2.103.0: a few rand more: the deposit fee only on a cash or ATM line (topup.js), a top-up due on a transfer; the difference stays the same', () => {
  const p = pay('P-0001', 'BP-0001', 75, '2026-12-08');
  const at = (desc, inn, more = {}, paid = p, payments = [paid]) => { const { lines, statement } = build([['2026-12-08', inn, 0, 0, desc]]);
    const g = bankGap({ statement, lines, entries: payments.map((x) => ent(x)), payments, ties: [{ key: lines[0].key, payNos: payments.map((x) => x.no), ...more }] }); return [g.groups.map((x) => x.id).join(), g.apart, g.sides.bankMore]; };
  assert.deepStrictEqual(at('CASH DEPOSIT BP0001 TOWN', 80), ['spare', 500, 0]);
  assert.deepStrictEqual(at('ATM DEPOSIT BP0001', 77), ['spare', 200, 0]);
  assert.deepStrictEqual(at('PAYMENT RECEIVED BP0001', 80), ['differs', 500, 500]);
  assert.deepStrictEqual(at('PAYMENT RECEIVED BP0001', 77), ['differs', 200, 200]);
  assert.deepStrictEqual(at('CASH DEPOSIT BP0001 TOWN', 81), ['differs', 600, 600], 'more than the fee');
  // As topup.js: the payment's own method says cash too; for several payments on one line only the line's words count.
  assert.deepStrictEqual(at('BP0001', 80, {}, { ...p, method: 'Cash deposit' }), ['spare', 500, 0]);
  const two = [{ ...p, method: 'Cash deposit' }, pay('P-0002', 'BP-0002', 75, '2026-12-08')];
  assert.deepStrictEqual(at('PAYMENT RECEIVED', 155, {}, p, two), ['differs', 500, 500]);
  assert.deepStrictEqual(at('CASH DEPOSIT', 155, {}, p, two), ['spare', 500, 0]);
  assert.deepStrictEqual([at('CASH DEPOSIT', 85, { keptFee: 10 })[0], at('CASH DEPOSIT', 86, { keptFee: 10 })[0]], ['spare', 'differs'], 'a fee kept by a move (2.88.1), and no more than it');
});

test('2.103.0: a bank fee says it is one, so its line is not offered twice as money out', () => {
  // The fee of a transfer was booked apart, and that entry is not in the ledger any more: the transfer and its fee are two rows of one line.
  const { lines, statement } = build([['2026-12-09', 0, 375, 7.5, 'TRANSFER']]);
  const g = bankGap({ statement, lines, entries: [], payments: [], ties: [], outLines: [{ ...lines[0], booked: { fee: 'bank-fee-made-up' } }] }), rows = g.groups.find((x) => x.id === 'outBank').rows;
  assert.deepStrictEqual(rows.map((r) => [r.why, r.fee]), [['Money out not in the ledger yet', undefined], ['A bank fee not booked yet', true]]);
  assert.deepStrictEqual(outLines(g).map((x) => [x.key, x.c]), [[lines[0].key, 37500]], 'once, not once more for the fee');
});

/* ---------- 2.103.0: each side on its own ---------- */

const nightRun = (rows, payments, { ties = [], entries = payments.map((p) => ent(p)), saved = true, statement: more = {} } = {}) => {
  const { lines, statement } = build(rows), st = { ...statement, lines: saved ? lines.length : 0, ...more };
  return CHECKS.find((c) => c.id === 'statement').run({ ledger: entries, statements: [st], bankStatements: saved ? [{ id: st.id, keys: lines.map((l) => l.key) }] : [], bankLines: saved ? lines : [],
    statementLines: ties.map((t) => ({ ...t, key: lines[t.i].key })), payments, members: [], deposits: [], requests: [], others: [], payers: [] });
};

test('2.103.0: R1,000 in the bank only and R1,000 in the app only is not R0: the check fails and says both sides', () => {
  const r = nightRun([['2026-12-05', 1000, 0, 0, 'PAYMENT RECEIVED BP0004']], [pay('P-0009', 'BP-0009', 1000, '2026-12-15')]);
  assert.deepStrictEqual([r.gap, r.sides], [0, { bankMore: 100000, appMore: 100000, explained: 0 }]);
  assert.strictEqual(r.items[0], '2026-12-01 to 2026-12-20: The bank has R1,000.00 more, the app has R1,000.00 more. The bank went up R1,000, the ledger up R1,000.');
  assert.ok(r.items.length === 3, 'and every group to fix, by name');
});

test('2.103.0: R40 one way and R30 the other passes; R50 passes and one cent more does not', () => {
  const one = (inn, app) => nightRun([['2026-12-05', inn, 0, 0, 'PAYMENT RECEIVED BP0004']], [pay('P-0009', 'BP-0009', app, '2026-12-15')]);
  assert.deepStrictEqual([one(40, 30).items, one(40, 30).sides], [[], { bankMore: 4000, appMore: 3000, explained: 0 }]);
  assert.deepStrictEqual(one(50, 45).items, []);
  assert.strictEqual(one(50.01, 45).items.length, 3);
  assert.strictEqual(one(45, 50.01).items.length, 3);
});

test('2.103.0: two rows of one group that go opposite ways are not taken off each other either', () => {
  const p = [pay('P-0001', 'BP-0001', 75, '2026-12-02'), pay('P-0002', 'BP-0002', 1075, '2026-12-03')];
  const r = nightRun([['2026-12-02', 1075, 0, 0, 'PAYMENT RECEIVED BP0001'], ['2026-12-03', 75, 0, 0, 'PAYMENT RECEIVED BP0002']], p, { ties: [{ i: 0, payNos: ['P-0001'] }, { i: 1, payNos: ['P-0002'] }] });
  assert.deepStrictEqual([r.gap, r.sides.bankMore, r.sides.appMore], [0, 100000, 100000]);
  assert.ok(r.items.length > 1);
});

test('2.103.0: a line and the payment it probably is count as one thing, on neither side', () => {
  const r = nightRun([['2026-12-06', 750, 0, 0, 'PAYMENT RECEIVED BP0005']], [pay('P-0005', 'BP-0005', 750, '2026-12-05')]);
  assert.deepStrictEqual([r.items, r.sides], [[], { bankMore: 0, appMore: 0, explained: 0 }]);
});

test('2.127.0: one rule with closing a month: R290 explained and each side within R50 is not red, and the amount stays in the note', () => {
  const r = nightRun([['2026-12-13', 290, 0, 0, 'INTEREST']], [], { ties: [{ i: 0, payNos: [], note: 'Bank interest' }] });
  assert.deepStrictEqual([r.items, r.gap, r.sides], [[], 29000, { bankMore: 0, appMore: 0, explained: 29000 }]);
  assert.match(r.note, /Bank and app: .*R290\.00 apart, all explained\.$/);
  // Explained money never hides a side over R50, whichever way it goes.
  const both = nightRun([['2026-12-13', 290, 0, 0, 'INTEREST']], [pay('P-0009', 'BP-0009', 290, '2026-12-15')], { ties: [{ i: 0, payNos: [], note: 'Bank interest' }] });
  assert.deepStrictEqual([both.gap, both.sides.appMore], [0, 29000]);
  assert.match(both.items[0], /the app has R290\.00 more/);
});

test('2.127.0: lines of the statement not all saved: the sides can hide money both ways, so more than R50 apart is still red', () => {
  // R290 explained, and the closing balance says R40 more came in than the saved lines: each side is within R50, but nobody can know.
  const tie = { ties: [{ i: 0, payNos: [], note: 'Bank interest' }] }, closing = build([['2026-12-13', 290, 0, 0, 'INTEREST']]).statement.closing;
  const r = nightRun([['2026-12-13', 290, 0, 0, 'INTEREST']], [], { ...tie, statement: { closing: closing + 40 } });
  assert.deepStrictEqual([r.gap, r.sides.bankMore, r.unsaved], [33000, 4000, true]);
  assert.match(r.items[0], /The lines of this statement were not all saved, and bank and app are R330\.00 apart/);
});

test('2.103.0: a statement with no saved lines keeps the old rule (one difference, within R50) and has no sides', () => {
  const p = [pay('P-0009', 'BP-0009', 100, '2026-12-15')], far = nightRun([['2026-12-05', 400, 0, 0, 'X']], p, { saved: false }), near = nightRun([['2026-12-05', 140, 0, 0, 'X']], p, { saved: false });
  assert.match(far.items[0], /the bank went up R400, the ledger up R100: R300 apart$/);
  assert.deepStrictEqual([far.sides, near.items], [undefined, []]);
});

test('2.88.1: a payment moved to a cash deposit line up to R10 more: Bank vs app reads the R10 as the deposit fee kept, never a difference', () => {
  const { lines, statement } = build([['2026-12-08', 160, 0, 0, 'CASH DEPOSIT BP0001']]);
  const p = pay('P-0001', 'BP-0001', 150, '2026-12-08', 'confirmed', { method: 'Cash deposit' });
  const tie = { key: lines[0].key, payNos: ['P-0001'], how: 'moved', d: '2026-12-08' };
  const groupOfLine = (g) => g.groups.find((x) => x.rows.some((r) => (r.refs || []).includes('P-0001') || r.ref === 'P-0001' || JSON.stringify(r).includes('P-0001')));
  const kept = bankGap({ statement, lines, entries: [ent(p)], payments: [p], ties: [{ ...tie, keptFee: 10 }] });
  assert.strictEqual(groupOfLine(kept).id, 'spare');
  const plain = bankGap({ statement, lines, entries: [ent(p)], payments: [p], ties: [tie] });
  assert.strictEqual(groupOfLine(plain).id, 'differs', 'without the move\'s kept fee, R10 more is still a difference');
});

/* ---------- 2.126.2: a few rand less, accepted as paid in full ---------- */

/** One payment for a contribution and its ledger entry, with where its money went. parts: what is not all of it for the contribution. */
const given = (no, amount, parts = {}, more = {}) => {
  const all = { reg: 0, contrib: amount, ahead: 0, extra: 0, ...parts }, p = pay(no, `BP-${no.slice(2)}`, amount, '2026-12-08', 'confirmed', { decidedAt: new Date('2026-12-08T10:00:00Z'), applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: all }, ...more });
  return { p, e: { ...ent(p), parts: all } };
};
/** One statement: each row is a bank line [what came in, the payments on it, the line's words, its bank fee]. */
const shorts = (rows, extra = {}) => {
  const { lines, statement } = build(rows.map(([inn, , desc = 'PAYMENT RECEIVED INVENTED', fee = 0]) => ['2026-12-08', inn, 0, fee, desc])), all = rows.flatMap((r) => r[1]);
  const ties = rows.map(([, ps], i) => ({ key: lines[i].key, d: '2026-12-08', payNos: ps.map((x) => x.p.no), how: 'admins' }));
  const k = { statement, lines, entries: all.map((x) => x.e).concat(extra.entries || []), payments: all.map((x) => x.p).concat(extra.payments || []), ties: extra.ties ? extra.ties(ties, lines) : ties, members: extra.members || [] };
  const g = bankGap(k);
  assert.strictEqual(g.sum, g.apart);
  assert.strictEqual(g.sides.bankMore - g.sides.appMore + g.sides.explained, g.apart, 'the two sides and what is explained are the whole gap');
  return { ...k, g, where: g.groups.map((x) => x.id).join() };
};

test('2.126.2: R70 in the bank for a R75 contribution is explained as accepted, and is on neither side', () => {
  const { g, where } = shorts([[70, [given('P-0001', 75)]]]), x = g.groups[0];
  assert.deepStrictEqual([where, x.title, x.fix, x.count, x.net, x.rows[0].why], ['short', 'A few rand less, accepted as paid in full', false, 1, -500, 'R5.00 less in the bank than the app counted']);
  assert.deepStrictEqual([g.apart, g.toFix, g.sides], [-500, 0, { bankMore: 0, appMore: 0, explained: -500 }], 'the R5 never reached the bank: it stays in the sum');
  assert.ok(!FIX_GROUPS.includes('short'));
  assert.deepStrictEqual(groupLines(g), [], 'nothing for the nightly check to list');
  // Recorded before the app kept where its money went (no applied): the ledger's parts say it.
  assert.strictEqual(shorts([[70, [given('P-0001', 75, {}, { applied: undefined })]]]).where, 'short');
});

test('2.126.2: R5.00 short is accepted, R5.01 and R6 are not; it is R5 for everything on the line together, never for each payment', () => {
  const one = (inn) => { const { g, where } = shorts([[inn, [given('P-0001', 75)]]]); return [where, g.sides.appMore]; };
  assert.deepStrictEqual([70, 74.99, 69.99, 69].map(one), [['short', 0], ['short', 0], ['differs', 501], ['differs', 600]]);
  const two = (inn) => shorts([[inn, [given('P-0001', 75), given('P-0002', 75)]]]);
  assert.deepStrictEqual([two(140).where, two(140).g.sides.appMore, two(145).where], ['differs', 1000, 'short']);
  // One payment on two lines, each R5 short of its half: R10 together.
  const half = [given('P-0001', 150)];
  assert.strictEqual(shorts([[70, half], [70, []]], { ties: (t) => [t[0], { ...t[1], payNos: ['P-0001'] }] }).where, 'differs');
});

test('2.126.2: only a payment confirmed before 19 December 2026, when R5 short still counted as paid in full', () => {
  const at = (decidedAt) => shorts([[70, [given('P-0001', 75, {}, { decidedAt })]]]).where;
  assert.deepStrictEqual(['2026-12-18T21:59:59Z', '2026-12-18T22:00:00Z', '2027-01-02T08:00:00Z'].map((t) => at(new Date(t))), ['short', 'differs', 'differs'], 'the day starts at midnight in South Africa');
  assert.deepStrictEqual([at({ toMillis: () => Date.parse('2026-12-01T08:00:00Z') }), at({ $date: '2026-12-01T08:00:00Z' }), at('2026-12-01T08:00:00Z')], ['short', 'short', 'short'], 'however the date is stored');
  assert.deepStrictEqual([at(undefined), at(null), at('?')], ['differs', 'differs', 'differs'], 'no date: not sure, so it stays a difference');
});

test('2.126.2: money that became money paid ahead, a round-up, the joining fee or a part payment is never called explained', () => {
  const why = (x) => { const { g, where } = shorts([[x.p.amount - 5, [x]]]); return `${where} ${g.sides.appMore}`; };
  assert.strictEqual(why(given('P-0001', 75)), 'short 0');
  const out = {
    'paid ahead, and help to finish': given('P-0001', 95, { contrib: 75, ahead: 20 }),
    'a round-up, or R5 for the pot': given('P-0001', 80, { contrib: 75, extra: 5 }),
    'less than was due': given('P-0001', 70, { contrib: 75, extra: -5 }),
    'the joining fee': given('P-0001', 65, { contrib: 0, reg: 65 }),
    'the joining fee with a contribution': given('P-0001', 140, { contrib: 75, reg: 65 }),
    'paid ahead only': given('P-0001', 75, { contrib: 0, ahead: 75 }),
    'its contribution was stopped: paid ahead since': given('P-0001', 75, {}, { applied: { paid: [], credit: 75, short: {}, parts: { reg: 0, contrib: 0, ahead: 75, extra: 0 } } }),
    'a part payment: R15 is still owed': given('P-0001', 60, {}, { applied: { paid: [], credit: 0, short: { 'L-0001': 15 }, parts: { reg: 0, contrib: 60, ahead: 0, extra: 0 } } }),
  };
  for (const [what, x] of Object.entries(out)) assert.strictEqual(why(x), 'differs 500', what);
  const old = given('P-0001', 75); delete old.e.parts;
  assert.strictEqual(why(old), 'differs 500', 'an entry that does not say where its money went');
  // One of two payments on the line has money paid ahead: none of it is explained.
  assert.strictEqual(shorts([[165, [given('P-0001', 75), given('P-0002', 95, { contrib: 75, ahead: 20 })]]]).where, 'differs');
});

test('2.126.2: only confirmed payments on money-in lines: never money added by hand, other money, a bank fee, or a payment not confirmed', () => {
  // Money paid ahead an admin added by hand, tied to its line.
  const { lines, statement } = build([['2026-12-08', 70, 0, 0, 'PAYMENT RECEIVED INVENTED']]), id = 'crd-BP-0001-1', parts = { reg: 0, contrib: 75, ahead: 0, extra: 0 };
  const hand = bankGap({ statement, lines: [{ ...lines[0], handTie: { entry: id, day: '2026-12-08' } }], entries: [{ id, dir: 'in', kind: 'credit', amount: 75, day: '2026-12-08', ref: 'BP-0001', bp: 'BP-0001', parts }], payments: [], ties: [] });
  assert.deepStrictEqual([hand.groups.map((x) => x.id), hand.sides.appMore], [['differs'], 500]);
  // Other money in, booked from the line.
  const other = bankGap({ statement, lines, entries: [{ id: 'oth-M-0001', dir: 'in', kind: 'other', amount: 75, day: '2026-12-08', ref: 'M-0001', line: lines[0].key }], payments: [], ties: [] });
  assert.deepStrictEqual([other.groups.map((x) => x.id), other.sides.appMore], [['differs'], 500]);
  // The bank's own fee: bank charges, as before; with more missing than the fee, still a difference.
  assert.deepStrictEqual([shorts([[75, [given('P-0001', 75)], 'CASH DEPOSIT', 5]]).where, shorts([[73, [given('P-0001', 75)], 'CASH DEPOSIT', 2]]).where], ['fees', 'differs']);
  // The rule itself, for what the groups before it take out first.
  const x = given('P-0001', 75), payOf = (p) => new Map([[p.no, p]]), b = (f = {}, e = x.e) => ({ bank: [{ amt: 7000, line: {} }], app: [{ amt: 7500, e }], f });
  assert.strictEqual(acceptedShort(b(), -500, payOf(x.p)), true);
  for (const status of ['to-check', 'undone', 'rejected', 'withdrawn']) assert.strictEqual(acceptedShort(b(), -500, payOf({ ...x.p, status })), false, status);
  for (const kind of ['cashFee', 'credit', 'other']) assert.strictEqual(acceptedShort(b({}, { ...x.e, kind }), -500, payOf(x.p)), false, kind);
  assert.strictEqual(acceptedShort(b(), -500, new Map()), false, 'no payment found');
  assert.deepStrictEqual([acceptedShort(b({ wait: ['P-0002'] }), -500, payOf(x.p)), acceptedShort(b({ undone: 'P-0002' }), -500, payOf(x.p))], [false, false]);
  assert.strictEqual(acceptedShort({ ...b(), bank: [{ amt: 7500, line: {} }, { amt: -500, line: {} }] }, -500, payOf(x.p)), false, 'money out on the bank side');
  assert.deepStrictEqual([500, 0].map((net) => acceptedShort(b(), net, payOf(x.p))), [false, false], 'only when the bank has less');
});

test('2.126.2: many accepted shorts never stop a month from closing; R50.01 of a real difference does', () => {
  const block = (k) => closeBlock({ gap: k.g, rec: { id: ST.id, from: ST.from, to: ST.to, keys: k.lines.map((l) => l.key) }, lines: k.lines, waits: 0, day: '2027-01-01' });
  const many = Array.from({ length: 12 }, (_, i) => [70, [given(`P-00${10 + i}`, 75)], `PAYMENT RECEIVED INVENTED ${i}`]);
  const ok = shorts(many);
  assert.deepStrictEqual([ok.g.groups.length, ok.g.sides, block(ok)], [1, { bankMore: 0, appMore: 0, explained: -6000 }, '']);
  const at = (inn) => shorts([...many, [inn, [given('P-0001', 150)]]]);
  assert.strictEqual(block(at(100)), '', 'R50.00 of a real difference may be closed');
  assert.strictEqual(block(at(99.99)), 'It cannot be closed yet: R0.00 and R50.01 must each be R50 or less.');
});
