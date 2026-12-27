// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.99.2, the bank line of an undone copy (undoneline.js): a payment recorded from a bank line and then undone as a copy of payment X. The
// line is X's money: only X may be tied to it or topped up from it, always by two different full admins and never by the app; Bank and
// fixes says so instead of "Bring it back"; the gap's sums do not change. All names, numbers and amounts are invented.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { saDay } from '../../supabase/functions/api/lib/rules.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { depositId } from '../../supabase/functions/api/lib/banklines.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminBankGap, adminTieAsk, adminTiePutBack, adminAutoTie } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminTopUp, adminTopUps } from '../../supabase/functions/api/lib/admintopup.js';
import { adminDecidePayment, adminRecordFromStatement } from '../../supabase/functions/api/lib/adminpay.js';
import { adminRestorePayment } from '../../supabase/functions/api/lib/adminrestore.js';
import { adminApprovals } from '../../supabase/functions/api/lib/adminapprovals.js';
import { copyOf, copyLines, sameMoneyAs } from '../../supabase/functions/api/lib/undoneline.js';
import { bankGap } from '../../supabase/functions/api/lib/bankgap.js';
import { topUpPlan } from '../../supabase/functions/api/lib/topup.js';
import { moveCheck } from '../../supabase/functions/api/lib/bankrepair.js';
import { tieMatch, payRow } from '../../supabase/functions/api/lib/tiematch.js';
import { rowFixButtons, rowNote } from '../../web/admin/bankfix.js';
import { gapWorklist } from '../../web/admin/stmttotals.js';

const S = 'societies/demo', DAY = 864e5, NOW = Date.now();
const ago = (n) => new Date(NOW - n * DAY), day = (n) => saDay(NOW - n * DAY);
const pay = (no, amount, more = {}) => ({ no, bp: 'BP-0001', amount, status: 'confirmed', method: 'EFT', paidOn: day(10), items: [], receivedAt: ago(10), decidedAt: ago(9), decidedBy: 'Admin two', ...more });
const undone = (no, amount, pair, more = {}) => pay(no, amount, { status: 'undone', undonePair: pair, undoneBy: 'Admin one, approved by Admin two', undoneAt: ago(1), undoneReason: 'the same money', ...more });

/* ---------------- the rules ---------------- */

const dep = (no, more = {}) => ({ id: `line-${no}`, status: 'assigned', payNo: no, bp: 'BP-0001', ...more });
const by = (...ps) => { const m = new Map(ps.map((p) => [p.no, p])); return (n) => m.get(n) || null; };

test('whose money the line of an undone copy is: only its pair\'s, and only when nothing on the line counts, waits or is a note', () => {
  const X = pay('P-0001', 75), Y = undone('P-0002', 90, 'P-0001'), of = by(X, Y);
  const c = copyOf({ deps: [dep('P-0002')], payOf: of });
  assert.deepStrictEqual([c.no, c.to, c.nos, c.owner.status], ['P-0002', 'P-0001', ['P-0002'], 'confirmed']);
  assert.strictEqual(copyOf({ tie: { payNos: ['P-0002'] }, payOf: of }).to, 'P-0001', 'a tie record alone too');
  // Rejected as a copy (the deposit keeps it), or by a repair (in the reason); a withdrawn payment beside it changes nothing.
  assert.strictEqual(copyOf({ deps: [dep('P-0003', { sameAs: 'P-0001' })], payOf: by(X, pay('P-0003', 90, { status: 'rejected' })) }).to, 'P-0001');
  assert.strictEqual(sameMoneyAs({ undoneReason: 'Same money as P-0001 (one bank line)' }), 'P-0001');
  assert.strictEqual(copyOf({ deps: [dep('P-0002')], tie: { payNos: ['P-0004'] }, payOf: by(X, Y, pay('P-0004', 90, { status: 'withdrawn' })) }).to, 'P-0001');
  // X does not count: still X's money, and the caller sees X's status.
  assert.strictEqual(copyOf({ deps: [dep('P-0002')], payOf: by({ ...X, status: 'undone' }, Y) }).owner.status, 'undone');
  const none = {
    'nothing on it': {}, 'a note': { tie: { payNos: [], note: 'interest' }, deps: [dep('P-0002')] }, 'a cash batch': { tie: { payNos: ['P-0002'], batch: 'CB-0001' } },
    'a top-up waits on it': { tie: { payNos: ['P-0002'], pendingTopUp: 'P-0009' } }, 'set aside': { deps: [dep('P-0002', { status: 'set aside' })] }, 'an open deposit too': { deps: [dep('P-0002'), dep('', { status: 'open' })] },
    'a payment not found': { deps: [dep('P-0099')] },
  };
  for (const [why, x] of Object.entries(none)) assert.strictEqual(copyOf({ ...x, payOf: of }), null, why);
  const no = (why, ...ps) => assert.strictEqual(copyOf({ deps: [dep('P-0002')], tie: ps.length > 2 ? { payNos: [ps[2].no] } : null, payOf: by(...ps) }), null, why);
  no('undone for another reason', X, { ...Y, undonePair: null });
  no('the copy counts', X, { ...Y, status: 'confirmed' });
  no('the copy waits', X, { ...Y, status: 'to-check' });
  no('the same as money added by hand', X, { ...Y, undonePair: null, undoneReason: 'Same money as hand credit 2026-11-20 R75 (one line)' });
  no('X is another member\'s', { ...X, bp: 'BP-0002' }, Y);
  no('X is a top-up', { ...X, topUpOf: 'P-0008' }, Y);
  no('X was not found', Y, Y);
  no('another payment on it counts', X, Y, pay('P-0004', 15));
  no('copies of two payments', X, Y, undone('P-0005', 75, 'P-0006'));
  const m = copyLines({ ties: [{ key: 'La', payNos: ['P-0002'] }, { key: 'pay-P-0002', payNos: ['P-0002'] }], deposits: [{ ...dep('P-0002'), id: 'd1' }, { ...dep('P-0001'), id: 'd2' }], depKey: new Map([['d1', 'Lb'], ['d2', 'Lc']]), payOf: of });
  assert.deepStrictEqual([...m.keys()].sort(), ['La', 'Lb']);
});

/* ---------------- Bank and fixes: the groups ---------------- */

const ST = { id: '2026-12-01_2026-12-20', from: '2026-12-01', to: '2026-12-20', opening: 1000 };
function build(rows) {
  let bal = 100000;
  const lines = rows.map(([d, inn, desc, fee = 0]) => { bal += Math.round((inn - fee) * 100); const l = { d, desc, in: inn, out: 0, fee, bal: bal / 100 }; return { ...l, key: lineKey(l) }; });
  return { lines, statement: { ...ST, closing: bal / 100 } };
}
const at = (p, paidOn) => ({ ...p, paidOn });
const ent = (p) => ({ id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: p.amount, day: p.paidOn, ref: p.no, bp: p.bp });
const undo = (p, d) => ({ ...ent(p), id: `pay-${p.no}-undo`, amount: -p.amount, day: d });
const X = at(pay('P-0001', 75), '2026-12-02'), Y = at(undone('P-0002', 90, 'P-0001'), '2026-12-02');
/** One line of R90 recorded as P-0002, undone (on undoDay) as a copy of P-0001. */
function gapOf({ x = X, y = Y, undoDay = '2026-12-15', rows = [['2026-12-02', 90, 'PAYMENT RECEIVED BP0001 INVENTED']], ties = [], more = {}, line = {}, entries = [], pays = [] } = {}) {
  const { lines, statement } = build(rows);
  Object.assign(lines[0], line);
  const deposits = [{ id: 'd1', date: lines[0].d, amount: lines[0].in, status: 'assigned', payNo: y.no, lineKey: lines[0].key }];
  const g = bankGap({ statement, lines, payments: [x, y, ...pays], entries: [...(['confirmed', 'undone'].includes(x.status) ? [ent(x)] : []), ...(x.status === 'undone' ? [undo(x, '2026-12-16')] : []), ent(y), undo(y, undoDay), ...entries], ties: ties.map((f) => f(lines)), deposits, depositKey: new Map([['d1', lines[0].key]]), ...more });
  assert.strictEqual(g.sum, g.apart, 'the groups add up to the gap');
  assert.strictEqual(g.apart, g.bankChange - g.appChange);
  return { g, lines, by: Object.fromEntries(g.groups.map((r) => [r.id, r])), tie: g.match.likely.find((t) => t.copy) };
}

test('the line of an undone copy is a likely tie to its pair, ticked, with why and the top-up after it; nothing says Bring it back', () => {
  const { g, by: b, tie, lines } = gapOf();
  assert.deepStrictEqual([tie.keys, tie.payNos, tie.bps, tie.bank, tie.app, tie.strong, tie.copy], [[lines[0].key], ['P-0001'], ['BP-0001'], 9000, 7500, true, 'P-0002']);
  assert.strictEqual(tie.why, 'P-0002, recorded from this line, was undone as a copy of P-0001: it is the money of P-0001. The line is R15.00 more: once tied, tap Put the amount right on P-0001');
  assert.deepStrictEqual(Object.keys(b), ['likely'], 'the line and the payment, both under Match');
  assert.deepStrictEqual([b.likely.count, b.likely.net, g.apart], [2, 1500, 1500]);
  const row = b.likely.rows.find((r) => r.keys.length);
  assert.deepStrictEqual([row.undone, row.bp, row.pair], [undefined, 'BP-0001', 'P-0001']);
  assert.ok(!g.match.certain.length, 'never certain: the app never ties it by itself');
  // The undo is in a later statement: the line and the copy are R0 together there, and it is offered all the same.
  const later = gapOf({ undoDay: '2027-01-05' });
  assert.ok(later.tie.strong);
  assert.deepStrictEqual([later.g.apart, later.by.likely.net], [-7500, -7500]);
  // R5 more on a cash deposit is the deposit fee: no top-up is spoken of.
  const cash = gapOf({ rows: [['2026-12-02', 80, 'CASH DEPOSIT BP0001 TOWN']], y: { ...Y, amount: 80 } });
  assert.doesNotMatch(cash.tie.why, /Put the amount right/);
});

test('not ticked when it was put back from the pair before, or when the line names another member; a weaker match of the pair is not ticked either', () => {
  const back = gapOf({ line: { noAutoWith: ['P-0001'] } }).tie;
  assert.strictEqual(back.strong, false);
  assert.match(back.why, /put back from P-0001 before: look again$/);
  const other = gapOf({ rows: [['2026-12-02', 90, 'PAYMENT RECEIVED BP0007 INVENTED']] }).tie;
  assert.strictEqual(other.strong, false);
  assert.match(other.why, /The reference names another member: look again$/);
  const two = gapOf({ rows: [['2026-12-02', 90, 'PAYMENT RECEIVED BP0001 INVENTED'], ['2026-12-07', 75, 'PAYMENT RECEIVED BP0001 INVENTED']] });
  const weak = two.g.match.likely.find((t) => !t.copy);
  assert.deepStrictEqual([two.tie.strong, weak.payNos, weak.strong], [true, ['P-0001'], false]);
  assert.match(weak.why, /also fits the line of its undone copy P-0002: tick only one$/);
});

test('a copy that cannot be linked now says what is true, and Bring it back is only ever for the pair', () => {
  const under = (o) => { const r = gapOf(o); assert.ok(!r.tie, 'not offered'); assert.strictEqual(r.by.undone.count, 1); return r.by.undone.rows[0]; };
  const btns = (x) => rowFixButtons('undone', x, 0, { super: true }).join('');
  // The pair waits for a check.
  const wait = under({ x: { ...X, status: 'to-check' } });
  assert.match(wait.todo, /^Confirm P-0001 first/);
  assert.strictEqual(btns(wait), '');
  // The pair was undone too: the money counts nowhere. The button brings back the pair, never the copy.
  const gone = under({ x: { ...X, status: 'undone' } });
  assert.match(gone.why, /P-0001 is undone too, so this money counts nowhere/);
  assert.deepStrictEqual([gone.undone, gone.undoneCopy], ['P-0001', undefined]);
  assert.match(btns(gone), /data-bgrestore="P-0001" data-copy=""/);
  // The pair is worth more than the line, or has a sure match of its own, or a bank line of its own.
  const less = under({ x: { ...X, amount: 150 } });
  assert.match(less.todo, /slip of P-0001.*Do not bring P-0002 back: its money would count twice/);
  const sure = under({ rows: [['2026-12-02', 90, 'PAYMENT RECEIVED BP0001 INVENTED'], ['2026-12-03', 75, 'PAYMENT RECEIVED BP0001 INVENTED']] });
  assert.match(sure.why, /P-0001 has another bank line/);
  const own = under({ rows: [['2026-12-02', 90, 'PAYMENT RECEIVED BP0001 INVENTED'], ['2026-12-03', 75, 'PAYMENT RECEIVED BP0001 INVENTED']], ties: [(l) => ({ key: l[1].key, payNos: ['P-0001'] })] });
  assert.match(own.todo, /^Look at both lines\./);
  for (const x of [less, sure, own]) { assert.strictEqual(btns(x), ''); assert.strictEqual(rowNote('undone', x, {}), ''); }
  // A parked line stays parked.
  const park = gapOf({ line: { park: { note: 'invented note', by: 'Admin one' } } });
  assert.deepStrictEqual([park.tie, park.by.parked.count, park.by.undone], [undefined, 1, undefined]);
  // The words of the row, not of its group, are on the Excel work list.
  const list = gapWorklist(gapOf({ x: { ...X, status: 'to-check' } }).g);
  assert.ok(list.some((r) => /^Confirm P-0001 first/.test(r[r.length - 1])));
});

test('once the line is the pair\'s: the amounts differ (Put the amount right on the pair alone), and an old record of the copy changes nothing', () => {
  const { by: b, g } = gapOf({ ties: [(l) => ({ key: l[0].key, payNos: ['P-0001'], how: 'admins' })] });
  assert.deepStrictEqual([Object.keys(b), g.apart, b.differs.rows[0].refs], [['differs'], 1500, ['P-0001']]);
  assert.match(rowFixButtons('differs', b.differs.rows[0], 0, {}).join(''), /data-bgright="P-0001"/);
  // The copy counted in this statement and was undone in the next one, its pair has the line: timing, not "no bank line found".
  const late = gapOf({ undoDay: '2027-01-05', ties: [(l) => ({ key: l[0].key, payNos: ['P-0001'], how: 'admins' })], more: { deposits: [], depositKey: new Map() } });
  assert.deepStrictEqual([late.by.timing.count, late.by.timing.net, late.by.notSeen], [1, -9000, undefined]);
});

test('the headline and the sums are the same as without the pair on the copy, on many invented statements', () => {
  let x = 7; const r = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  let offered = 0;
  for (let i = 0; i < 200; i++) {
    const rows = [], pays = [], entries = [], deposits = [], ties = [];
    for (let k = 0; k < 6; k++) rows.push([`2026-12-${String(2 + Math.floor(r() * 17)).padStart(2, '0')}`, [75, 90, 150, 80][Math.floor(r() * 4)], `${r() < 0.2 ? 'CASH DEPOSIT' : 'PAYMENT RECEIVED'} BP000${1 + Math.floor(r() * 3)} INVENTED`, r() < 0.2 ? 5 : 0]);
    const { lines, statement } = build(rows);
    lines.forEach((l, k) => {
      const bp = `BP-000${1 + Math.floor(r() * 3)}`, a = { ...pay(`P-1${k}00`, [75, 75, 90, 150][Math.floor(r() * 4)]), bp, paidOn: l.d, status: r() < 0.8 ? 'confirmed' : r() < 0.5 ? 'undone' : 'to-check' };
      const b = { ...undone(`P-1${k}01`, l.in, a.no), bp, paidOn: l.d };
      pays.push(a, b);
      if (a.status !== 'to-check') entries.push(ent(a));
      if (a.status === 'undone') entries.push(undo(a, '2026-12-19'));
      entries.push(ent(b), undo(b, r() < 0.5 ? '2026-12-20' : '2027-01-04'));
      if (r() < 0.8) deposits.push({ id: `d${k}`, date: l.d, amount: l.in, status: 'assigned', payNo: b.no, lineKey: l.key }); else ties.push({ key: l.key, payNos: [b.no] });
    });
    const depositKey = new Map(deposits.map((d) => [d.id, d.lineKey]));
    const g = bankGap({ statement, lines, payments: pays, entries, ties, deposits, depositKey });
    const was = bankGap({ statement, lines, payments: pays.map((p) => ({ ...p, undonePair: null })), entries, ties, deposits, depositKey });
    offered += g.match.likely.filter((t) => t.copy).length;
    assert.deepStrictEqual([g.bank, g.app, g.apart, g.sum], [was.bank, was.app, was.apart, was.apart], `statement ${i}`);
    const seen = g.groups.flatMap((y) => y.rows.flatMap((row) => row.keys));
    assert.strictEqual(new Set(seen).size, seen.length, 'no line in two groups');
    const nos = g.match.likely.filter((t) => t.copy).flatMap((t) => t.payNos);
    assert.strictEqual(new Set(nos).size, nos.length, 'one line for one payment');
  }
  assert.ok(offered > 200, `${offered} offered`);
});

/* ---------------- two admins: the real actions ---------------- */

const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1', acceptedAt: ago(30) }, ...more });
const as = (data, who = 'one') => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: 'demo', ...data } });
const asRobot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL } }, data: { sid: 'demo', ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
let docs, L, D;
const get = (p) => docs[`${S}/${p}`];
/** P-0001 (R75, no bank line); P-0002 (R90) recorded from a R90 line and undone as its copy; P-0003 (R75), another payment of the member. */
test.beforeEach(async () => {
  L = { d: day(10), desc: 'PAYMENT RECEIVED BP0001 INVENTED', in: 90, out: 0, fee: 0, bal: 1090 };
  L.key = lineKey(L); D = await depositId(L);
  docs = {
    [S]: { name: 'Invented Society', levy: 75, regFee: 65, payout: 15000, popiaVersion: '1' },
    [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/calls/L-0001`]: { id: 'L-0001', open: false, amount: 75, person: 'Invented One', openedAt: ago(20), due: ago(15) },
    [`${S}/members/BP-0001`]: { bp: 'BP-0001', name: 'Thandi', surname: 'Inventedson', cell: '0710000001', status: 'active', joinedAt: ago(200), regFee: { status: 'paid' }, calls: { 'L-0001': 'paid' }, credit: 0, creditLog: [], family: [] },
    [`${S}/payments/P-0001`]: { ...pay('P-0001', 75), items: ['L-0001'], applied: { paid: ['L-0001'], credit: 0, roundup: 0, short: {}, parts: { reg: 0, contrib: 75, ahead: 0, extra: 0 } } },
    [`${S}/payments/P-0002`]: undone('P-0002', 90, 'P-0001'),
    [`${S}/payments/P-0003`]: pay('P-0003', 75, { paidOn: day(8) }),
    ...Object.fromEntries([[75, 'P-0001', 10], [75, 'P-0003', 8], [90, 'P-0002', 10]].map(([amount, ref, n]) => [`${S}/ledger/pay-${ref}`, { id: `pay-${ref}`, dir: 'in', kind: 'payment', amount, day: day(n), ref, bp: 'BP-0001' }])),
    [`${S}/ledger/pay-P-0002-undo`]: { id: 'pay-P-0002-undo', dir: 'in', kind: 'payment', amount: -90, day: day(1), ref: 'P-0002', bp: 'BP-0001' },
    [`${S}/bankLines/${L.key}`]: { ...L },
    [`${S}/deposits/${D}`]: { id: D, date: L.d, desc: L.desc, amount: 90, status: 'assigned', bp: 'BP-0001', payNo: 'P-0002', lineKey: L.key },
    [`${S}/stats/statements`]: { list: [{ from: day(20), to: day(0), opening: 1000, closing: 1090 }] },
    [`${S}/bankStatements/${day(20)}_${day(0)}`]: { id: `${day(20)}_${day(0)}`, keys: [L.key], count: 1 },
    [`${S}/stats/roster`]: { list: [] }, [`${S}/private/counters`]: { nextPay: 100 },
  };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {} }; env.waitUntil = null;
});
const ask = (payNos = ['P-0001'], who = 'one') => adminTieAsk(as({ ties: [{ keys: [L.key], payNos }], reason: 'Bank statement' }, who));

test('one admin ticks it, a different one approves: the line and its deposit are the pair\'s, no money moves, and then the top-up is offered', async () => {
  assert.strictEqual((await adminAutoTie(as({}))).tied, 0, 'the app never ties it by itself');
  const before = (await adminBankGap(as({}))).gap;
  const t = before.ties.find((x) => x.copy);
  assert.deepStrictEqual([t.tier, t.strong, t.payNos], ['likely', true, ['P-0001']]);
  const ledger = JSON.stringify(Object.entries(docs).filter(([k]) => /\/(ledger|members)\//.test(k)));
  const q = await adminTieAsk(as({ ties: [{ keys: t.keys, payNos: t.payNos }], reason: 'Bank statement' }));
  assert.match(get(`fixes/${q.no}`).summary, /P-0001 \(the line of its undone copy P-0002\)/, 'the second admin reads whose line it is');
  assert.ok(!get(`statementLines/${L.key}`), 'nothing until a different admin approves');
  assert.match(await err(adminFixDecide(as({ no: q.no, decision: 'confirmed' }))), /You asked for this yourself/);
  await adminFixDecide(as({ no: q.no, decision: 'confirmed' }, 'two'));
  const st = get(`statementLines/${L.key}`), d = get(`deposits/${D}`);
  assert.deepStrictEqual([st.payNos, st.how, st.copyOf, st.fromCopy], [['P-0001'], 'admins', 'P-0002', [{ id: D, no: 'P-0002', bp: 'BP-0001' }]]);
  assert.deepStrictEqual([d.payNo, d.status, d.lineKey, d.moved.map((m) => [m.from, m.to])], ['P-0001', 'assigned', L.key, [['P-0002', 'P-0001']]]);
  assert.strictEqual(JSON.stringify(Object.entries(docs).filter(([k]) => /\/(ledger|members)\//.test(k))), ledger, 'no money moved');
  assert.deepStrictEqual([get('payments/P-0001').status, get('payments/P-0002').status], ['confirmed', 'undone']);
  const after = (await adminBankGap(as({}))).gap;
  assert.deepStrictEqual([after.bank, after.app, after.apart, after.sum], [before.bank, before.app, before.apart, before.apart], 'the headline is the same');
  assert.deepStrictEqual(after.groups.find((x) => x.id === 'differs').rows.map((x) => x.refs), [['P-0001']]);
  // The dead end is open: Put the amount right on P-0001 offers R15 from its own line, and a different admin confirms it.
  const f = await adminTopUps(as({ no: 'P-0001' }));
  assert.deepStrictEqual([f.line.total, f.preview], [90, { diff: 15, fee: 0 }]);
  const r = await adminTopUp(as({ no: 'P-0001', total: 90 }));
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'));
  assert.strictEqual((await adminBankGap(as({}))).gap.groups.some((x) => x.rows.some((y) => y.keys.includes(L.key))), false, 'the line is explained to the cent');
});

test('refused: any other payment, two payments, a parked line, a line tied to money added by hand, a payment not confirmed or with a line of its own', async () => {
  assert.match(await err(ask(['P-0003'])), /recorded as P-0002, undone as a copy of P-0001: it is the money of P-0001, and only P-0001 can be tied to it/);
  assert.match(await err(ask(['P-0001', 'P-0003'])), /only P-0001 can be tied/);
  get(`bankLines/${L.key}`).park = { note: 'invented' };
  assert.match(await err(ask()), /parked/);
  delete get(`bankLines/${L.key}`).park;
  get(`bankLines/${L.key}`).handTie = { entry: 'hand-1' };
  assert.match(await err(ask()), /money added by hand/);
  delete get(`bankLines/${L.key}`).handTie;
  get('payments/P-0001').status = 'undone';
  assert.match(await err(ask()), /not confirmed/);
  get('payments/P-0001').status = 'confirmed';
  get('payments/P-0001').amount = 95;
  assert.match(await err(ask()), /worth more than the bank lines/);
  get('payments/P-0001').amount = 75;
  docs[`${S}/statementLines/L${'1'.repeat(16)}`] = { key: `L${'1'.repeat(16)}`, d: day(9), amount: 75, payNos: ['P-0001'] };
  assert.match(await err(ask()), /already has a bank line/);
  delete docs[`${S}/statementLines/L${'1'.repeat(16)}`];
  // A line whose payment was undone for another reason stays as it was: not a copy.
  Object.assign(get('payments/P-0002'), { undonePair: null, undoneReason: 'wrong member' });
  assert.match(await err(ask()), /recorded as another payment/);
  // Never the admin's own membership.
  get('payments/P-0002').undonePair = 'P-0001';
  get('admins/one@test.local').bp = 'BP-0001';
  assert.match(await err(ask()), /own/);
});

test('the approval reads it all again: the copy brought back, the line parked or the pair undone meanwhile ties nothing', async () => {
  const cases = { 'brought back': () => { get('payments/P-0002').status = 'confirmed'; }, parked: () => { get(`bankLines/${L.key}`).park = { note: 'invented' }; }, 'pair undone': () => { get('payments/P-0001').status = 'undone'; },
    'moved on': () => { get(`deposits/${D}`).payNo = 'P-0003'; } };
  const q = await ask(), keep = structuredClone(docs);
  for (const [why, change] of Object.entries(cases)) {
    for (const k of Object.keys(docs)) delete docs[k];
    Object.assign(docs, structuredClone(keep));
    change();
    const r = await adminFixDecide(as({ no: q.no, decision: 'confirmed' }, 'two'));
    assert.strictEqual(r.result.tied, 0, why);
    assert.ok(!get(`statementLines/${L.key}`), why);
  }
});

test('changed between the check and the save: the save itself refuses it', async () => {
  const q = await ask(), db = env.db;
  env.db = { ...db, runTransaction: (fn) => { if (get(`fixes/${q.no}`).status === 'running') get('payments/P-0002').status = 'confirmed'; return db.runTransaction(fn); } };
  const r = await adminFixDecide(as({ no: q.no, decision: 'confirmed' }, 'two'));
  assert.strictEqual(r.result.tied, 0);
  assert.match(r.result.refused.join(), /not only the line of P-0002, undone as a copy of P-0001, any more/);
  assert.deepStrictEqual([get(`statementLines/${L.key}`), get(`deposits/${D}`).payNo], [undefined, 'P-0002']);
});

test('once the line is the pair\'s, the copy is never brought back, nor recorded again; Put back makes it the copy\'s line again', async () => {
  const line = () => adminRecordFromStatement(as({ bp: 'BP-0001', amount: 90, date: L.d, line: `${L.desc} 90.00 1090.00`, amounts: [90, 1090], key: L.key }));
  const tie = { key: L.key, d: L.d, amount: 90, payNos: ['P-0002'], how: 'admins', by: 'Admin two', note: 'Tied by Admin two' };
  docs[`${S}/statementLines/${L.key}`] = structuredClone(tie); // the copy had a tie of its own too
  const q = await ask();
  await adminFixDecide(as({ no: q.no, decision: 'confirmed' }, 'two'));
  assert.deepStrictEqual(get(`statementLines/${L.key}`).payNos, ['P-0001']);
  const restore = await err(adminRestorePayment(as({ no: 'P-0002', reason: 'Slip shows R165', slipShowsAll: true }, 'boss')));
  assert.match(restore, /The bank line of P-0001 \(R90 on .*\) cannot also hold P-0002/);
  assert.match(await err(line()), /already (tied to|recorded as) P-0001/);
  await adminTiePutBack(as({ key: L.key }, 'two'));
  assert.deepStrictEqual(get(`statementLines/${L.key}`), tie, 'the tie it had');
  assert.strictEqual(get(`deposits/${D}`).payNo, 'P-0002');
  assert.deepStrictEqual(get(`bankLines/${L.key}`).noAutoWith, ['P-0001']);
  assert.match(await err(line()), /P-0002/, 'still never recorded as new money');
  const t = (await adminBankGap(as({}))).gap.ties.find((x) => x.copy);
  assert.deepStrictEqual([t.tier, t.strong], ['likely', false], 'offered again, not ticked');
});

test('Claude may suggest the pair (never another payment, never a tie); it shows on the page and in Approvals', async () => {
  const no = await adminTieAsk(asRobot({ ties: [{ keys: [L.key], payNos: ['P-0003'] }] }));
  assert.deepStrictEqual([no.suggested, no.refused.length], [0, 1]);
  const ok = await adminTieAsk(asRobot({ ties: [{ keys: [L.key], payNos: ['P-0001'], why: 'the line of P-0002, same money as P-0001' }] }));
  assert.strictEqual(ok.suggested, 1);
  assert.ok(!get(`statementLines/${L.key}`) && !Object.keys(docs).some((k) => k.startsWith(`${S}/fixes/`)));
  const r = await adminBankGap(as({}));
  assert.deepStrictEqual(r.suggest.map((x) => x.payNos), [['P-0001']]);
  // The same lines and payment as the app's own offer: the page shows one tie, marked as Claude's too (web/admin/bankgap.js likelyTies).
  assert.deepStrictEqual(r.suggest.map((x) => [x.keys, x.payNos]), r.gap.ties.filter((t) => t.copy).map((t) => [t.keys, t.payNos]));
  assert.ok((await adminApprovals(as({}))).rows.some((x) => String(x.key).includes(L.key)), 'in Approvals');
  // A suggestion for another payment (kept from before) is never shown.
  get(`bankLines/${L.key}`).suggest.payNos = ['P-0003'];
  assert.deepStrictEqual((await adminBankGap(as({}))).suggest, []);
  assert.ok(!(await adminApprovals(as({}))).rows.some((x) => String(x.key).includes(L.key)));
});

/* ---------------- the top-up from the line at once ---------------- */

test('Put the amount right on the pair offers the line itself; a different admin confirms, and the line is the pair\'s; no other payment may', async () => {
  const f = await adminTopUps(as({ no: 'P-0001' }));
  assert.deepStrictEqual(f.candidates.map((c) => [c.key, c.amount]), [[L.key, 90]]);
  assert.deepStrictEqual((await adminTopUps(as({ no: 'P-0003' }))).candidates, []);
  assert.match(await err(adminTopUp(as({ no: 'P-0003', total: 90, key: L.key }))), /undone as a copy of P-0001: it is the money of P-0001, not of P-0003/);
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, key: L.key }));
  assert.strictEqual(r.diff, 15);
  assert.strictEqual(get(`deposits/${D}`).payNo, 'P-0002', 'nothing moves while it waits');
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }))), /You asked for this top-up/);
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'));
  assert.deepStrictEqual([get(`statementLines/${L.key}`).payNos, get(`statementLines/${L.key}`).copyOf, get(`deposits/${D}`).payNo], [['P-0001', r.payNo], 'P-0002', 'P-0001']);
  assert.match(await err(adminRestorePayment(as({ no: 'P-0002', reason: 'by mistake', dryRun: false }, 'boss'))), /cannot also hold P-0002/);
  // A rejected one leaves the line as it was.
  const plan = topUpPlan({ p: pay('P-0009', 75), total: 90, chosen: { ...L, copy: { no: 'P-0002', to: 'P-0001' } } });
  assert.match(plan.stop, /the money of P-0001/);
});

test('the pair topped up from its slip first: the line is tied to both, and holds them to the cent; a top-up that waits is decided first', async () => {
  Object.assign(get('payments/P-0001'), { file: 'payments/P-0001/slip.jpg', proofRead: { amounts: [90] } });
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, why: 'The slip shows R90' }));
  const wait = (await adminBankGap(as({}))).gap.ties.find((t) => t.copy);
  assert.strictEqual(wait.strong, false);
  assert.match(wait.why, new RegExp(`${r.payNo}, a top-up of P-0001, waits for a check: decide it first`));
  // 2.104.0: a top-up from the slip has no bank line, and the statement covers its date: the confirm asks why.
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))), /has no bank line/);
  await adminDecidePayment(as({ no: r.payNo, decision: 'confirmed', noLineWhy: 'the line is still tied to the copy' }, 'two'));
  const t = (await adminBankGap(as({}))).gap.ties.find((x) => x.copy);
  assert.deepStrictEqual([t.payNos, t.bank, t.app, t.strong], [['P-0001', r.payNo].sort(), 9000, 9000, true]);
  assert.match(await err(ask([r.payNo])), /only P-0001 can be tied/, 'never the top-up alone');
  assert.match(await err(ask(['P-0001', r.payNo, 'P-0003'])), /only P-0001 can be tied/);
  const q = await ask(t.payNos);
  await adminFixDecide(as({ no: q.no, decision: 'confirmed' }, 'two'));
  assert.strictEqual((await adminBankGap(as({}))).gap.groups.some((x) => x.rows.some((y) => y.keys.includes(L.key) || y.refs.includes(r.payNo))), false, 'explained to the cent');
  assert.match(await err(adminTopUp(as({ no: 'P-0001', total: 90 }))), /must be more than R90/, 'never topped up twice');
});

test('the copy brought back while the top-up waits: the confirm is refused; rejected, the line is as it was', async () => {
  const r = await adminTopUp(as({ no: 'P-0001', total: 90, key: L.key }));
  get('payments/P-0002').status = 'confirmed';
  assert.match(await err(adminDecidePayment(as({ no: r.payNo, decision: 'confirmed' }, 'two'))), /also tied to P-0002 now/);
  get('payments/P-0002').status = 'undone';
  await adminDecidePayment(as({ no: r.payNo, decision: 'rejected', memberWhy: 'other' }, 'two'));
  assert.deepStrictEqual([get(`statementLines/${L.key}`), get(`deposits/${D}`).payNo], [undefined, 'P-0002']);
  assert.ok((await adminBankGap(as({}))).gap.ties.some((t) => t.copy), 'offered again');
});

/* ---------------- repairs, and a line that names another member ---------------- */

test('a repair move: an undone copy\'s line goes to its pair only; a line only a deposit holds says where it is done', () => {
  const pays = new Map([pay('P-0001', 75), undone('P-0002', 90, 'P-0001'), pay('P-0003', 75), pay('P-0004', 75)].map((p) => [p.no, p])), key = `L${'a'.repeat(16)}`;
  const move = (from, to) => ({ id: 'x', kind: 'move', lineKey: key, fromPayNo: from, toPayNo: to });
  const tied = { lines: [{ key, d: day(10), amount: 90, payNos: ['P-0002'] }], pays };
  assert.deepStrictEqual([moveCheck(move('P-0002', 'P-0003'), tied).state, moveCheck(move('P-0002', 'P-0001'), tied).state], ['hand', 'ok']);
  const only = { deposits: [{ id: 'd', status: 'assigned', payNo: 'P-0002', lineKey: key }], pays };
  assert.match(moveCheck(move('P-0002', 'P-0001'), only).why, /tie it to P-0001 in Bank and fixes \(Match\)$/);
  assert.match(moveCheck(move('P-0003', 'P-0004'), { ...only, deposits: [{ id: 'd', status: 'assigned', payNo: 'P-0003', lineKey: key }] }).why, /a super admin moves it/);
  assert.match(moveCheck(move('P-0003', 'P-0004'), { pays }).why, /is not saved any more/);
});

test('the slip alone never ticks a line that names another member (their BP number or cellphone number)', () => {
  const p = payRow(pay('P-0001', 40, { paidOn: '2026-12-26', proofRead: { amounts: [40], dates: ['2026-12-26'] } }));
  const of = (desc) => tieMatch({ lines: [{ key: 'La', d: '2026-12-24', desc, in: 40 }], pays: [p], people: [{ bp: 'BP-0007', n: 'Made', s: 'Up', c: '0820000007' }] }).likely[0];
  for (const desc of ['PAYMENT RECEIVED BP0007', 'PAYMENT RECEIVED 0820000007']) {
    const t = of(desc);
    assert.strictEqual(t.strong, false, desc);
    assert.match(t.why, /but the line names another member: look at the slip and the line$/);
  }
  assert.strictEqual(of('PAYMENT RECEIVED INVENTED').strong, true, 'a line that names nobody: as before');
});
