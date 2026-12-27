// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.109.0, on the small in-memory store: "Join to money added by hand" (adminhandjoin.js: a super admin picks a bank line and money added by hand,
// a different full admin approves), and one line taken off a payment that is on two (paylines.js, adminTiePutBack). No money moves in either.
// Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import * as B from '../../supabase/functions/api/lib/banktools.js';
import { adminHandJoin, adminHandJoinList, joinable } from '../../supabase/functions/api/lib/adminhandjoin.js';
import { adminUntieHand } from '../../supabase/functions/api/lib/adminbanktools.js';
import { adminBankGap, adminAutoTie, adminTiePutBack } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminFixDecide } from '../../supabase/functions/api/lib/fixes.js';
import { adminProposalAdd } from '../../supabase/functions/api/lib/adminproposals.js';
import { ROBOT_ACTIONS, ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { linesView } from '../../supabase/functions/api/lib/paylines.js';
import { rowFixButtons } from '../../web/admin/bankfix.js';
import { PROOF } from './evidence.mjs';

const SID = 'demo', S = `societies/${SID}`;
const K = (n) => `L${String(n).padStart(16, '0')}`, D = (d) => `2026-12-${String(d).padStart(2, '0')}`, at = (d, h = 10) => new Date(`${D(d)}T${String(h).padStart(2, '0')}:00:00+02:00`);
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: SID, ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
let docs;
const doc = (p) => docs[`${S}/${p}`], line = (n) => doc(`bankLines/${K(n)}`);

/** The world, from: lines [n, day, amount, words], hand [bp, day, amount], pays [no, bp, day, amount, [line numbers], more]. Everyone has the same name but BP-0203. */
function world({ lines = [], hand = [], pays = [] } = {}) {
  let bal = 1000;
  const tied = new Map(pays.flatMap(([no, bp, , , ks]) => ks.map((k) => [k, { no, bp }])));
  const names = { 'BP-0201': ['Nomsa', 'Madeup'], 'BP-0202': ['Nomsa', 'Madeup'], 'BP-0203': ['Sipho', 'Invented'], 'BP-0210': ['Zodwa', 'Boss'] };
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' }, [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/admins/boss@test.local`]: adm('boss', { super: true, bp: 'BP-0210' }),
    [`${S}/private/proposals`]: { on: true, kinds: { tieHandMoney: { on: true } } }, [`${S}/private/counters`]: { nextPay: 500 },
    [`${S}/stats/roster`]: { list: Object.entries(names).map(([bp, [n, s]]) => ({ bp, n, s })) },
  };
  for (const [bp, [name, surname]] of Object.entries(names)) {
    const log = hand.filter((h) => h[0] === bp).map(([, d, amount]) => ({ amount, at: at(d), by: 'Admin two', reason: 'Paid ahead (bank deposit)' }));
    docs[`${S}/members/${bp}`] = { bp, name, surname, status: 'active', joinedAt: at(1), regFee: { status: 'paid' }, calls: {}, credit: log.reduce((t, c) => t + c.amount, 0), creditLog: log, family: [] };
  }
  for (const [bp, d, amount] of hand) { const id = E(bp, d); docs[`${S}/ledger/${id}`] = { id, dir: 'in', kind: 'credit', amount, day: D(d), ref: bp, bp }; }
  for (const [no, bp, d, amount, , more] of pays) {
    docs[`${S}/payments/${no}`] = { no, bp, amount, status: 'confirmed', method: 'EFT', paidOn: D(d), items: [], applied: { paid: [], credit: amount }, receivedAt: at(d), decidedAt: at(d), ...more };
    if (docs[`${S}/payments/${no}`].status === 'confirmed') docs[`${S}/ledger/pay-${no}`] = { id: `pay-${no}`, dir: 'in', kind: 'payment', amount, day: D(d), ref: no, bp };
  }
  for (const [n, d, amount, desc] of lines) {
    bal += amount;
    docs[`${S}/bankLines/${K(n)}`] = { key: K(n), d: D(d), desc, in: amount, out: 0, fee: 0, bal };
    const t = tied.get(n); if (t) docs[`${S}/statementLines/${K(n)}`] = { key: K(n), d: D(d), desc, amount, payNos: [t.no], bp: t.bp, how: 'admins' };
  }
  docs[`${S}/stats/statements`] = { list: [{ from: D(1), to: D(25), opening: 1000, closing: bal }] };
  docs[`${S}/bankStatements/${D(1)}_${D(25)}`] = { id: `${D(1)}_${D(25)}`, from: D(1), to: D(25), keys: lines.map(([n]) => K(n)), count: lines.length };
  env.db = memDb(docs); env.secret = () => 'x'; env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
}
const E = (bp, d) => `crd-${bp}-${at(d).getTime()}`;
const gap = async () => (await adminBankGap(as('one', {}))).gap;
const rowsOf = (g, id) => (g.groups.find((x) => x.id === id) || { rows: [] }).rows;
/** What must not move: every member's money and holds, and the ledger. */
const money = () => JSON.stringify(Object.entries(docs).filter(([p]) => /\/(members|ledger|payments|deposits)\//.test(p)).sort());
const join = (k, e, more = {}) => adminHandJoin(as('boss', { key: K(k), entry: e, reason: 'The slip shows this bank line', ...more }));
const yes = (no, who = 'two') => adminFixDecide(as(who, { no, decision: 'confirmed' }));
const PLAIN = 'PAYMENT RECEIVED', NAMED = 'PAYMENT RECEIVED N MADEUP';

test('a line with no name, and a name two members share: a person joins them, and the gap falls on both sides by that amount', async () => {
  for (const desc of [PLAIN, NAMED]) {
    world({ lines: [[1, 4, 75, desc]], hand: [['BP-0201', 5, 75]] });
    const before = await gap(), was = money();
    assert.deepStrictEqual([before.sides.bankMore, before.sides.appMore], [7500, 7500]);
    const free = [...rowsOf(before, 'unknown'), ...rowsOf(before, 'unrecorded')][0], added = rowsOf(before, 'notSeen')[0];
    assert.deepStrictEqual([free.handJoin, added.handJoin], [{ key: K(1) }, { entry: E('BP-0201', 5) }]);
    // Claude still may not: the line does not name the member alone.
    assert.match(await err(adminProposalAdd(robot({ kind: 'tieHandMoney', evidence: PROOF, bp: 'BP-0201', entry: E('BP-0201', 5), lineKey: K(1), reason: 'same amount' }))), /does not point at BP-0201 alone/);
    const list = (await adminHandJoinList(as('one', { key: K(1) }))).rows;
    assert.deepStrictEqual(list.map((r) => [r.bp, r.ok, r.note]), [['BP-0201', true, 'The line does not name BP-0201 alone']]);
    const r = await join(1, E('BP-0201', 5));
    assert.deepStrictEqual([r.waiting, line(1).handTie, money()], [true, undefined, was], 'nothing changes until it is approved');
    const f = doc(`fixes/${r.no}`);
    assert.match(f.summary, /^Join bank line L000000 \(2026-12-04, R75\) to BP-0201's R75 added by hand on 2026-12-05\. The line does not name BP-0201 alone\. No money moves$/);
    assert.doesNotMatch(JSON.stringify(Object.entries(docs).filter(([p]) => p.includes('/log/')).map(([, d]) => d.details)), /MADEUP|Nomsa/, 'no name in the log');
    assert.match(await err(yes(r.no, 'boss')), /You asked for this yourself/);
    await yes(r.no);
    assert.deepStrictEqual([line(1).handTie.entry, line(1).handTie.fix, line(1).handTie.prop, doc('private/handTies').ties[E('BP-0201', 5)].key], [E('BP-0201', 5), r.no, undefined, K(1)]);
    assert.strictEqual(money(), was, 'no money, credit, hold or ledger entry moved');
    const after = await gap();
    assert.deepStrictEqual([after.sides.bankMore, after.sides.appMore, after.apart], [0, 0, before.apart]);
    // Undone as every other such tie.
    const u = await adminUntieHand(as('boss', { key: K(1), reason: 'It was other money' }));
    assert.match(doc(`fixes/${u.no}`).summary, new RegExp(`\\(${r.no}\\)`));
    await yes(u.no);
    assert.deepStrictEqual([line(1).handTie, doc('private/handTies').ties], [null, {}]);
    assert.deepStrictEqual([(await gap()).sides.bankMore, money()], [7500, was]);
  }
});

test('a line with another member\'s BP number is refused and not offered', async () => {
  world({ lines: [[1, 4, 75, 'PAYMENT RECEIVED BP0203'], [2, 4, 75, 'PAYMENT RECEIVED BP0201 BP0203']], hand: [['BP-0201', 5, 75]] });
  const g = await gap();
  assert.strictEqual(g.groups.flatMap((x) => x.rows).some((x) => x.handJoin), false);
  assert.match(await err(join(1, E('BP-0201', 5))), /These cannot be joined: bank line L000000 has the BP number of BP-0203/);
  assert.match(await err(join(2, E('BP-0201', 5))), /has the BP number of BP-0203/);
  assert.strictEqual(line(1).handTie, undefined);
});

test('two lines, or two members, fit: all are shown, and the admin who approves reads how many', async () => {
  world({ lines: [[1, 3, 75, PLAIN], [2, 4, 75, PLAIN]], hand: [['BP-0201', 5, 75], ['BP-0202', 4, 75]], pays: [['P-0301', 'BP-0203', 4, 75, []]] });
  const byEntry = await adminHandJoinList(as('one', { entry: E('BP-0201', 5) })), byLine = await adminHandJoinList(as('one', { key: K(1) }));
  assert.deepStrictEqual(byEntry.rows.map((r) => [r.key, r.ok]), [[K(2), true], [K(1), true]], 'the nearest day first');
  assert.deepStrictEqual(byLine.rows.map((r) => r.bp).sort(), ['BP-0201', 'BP-0202']);
  // Another member's payment of this amount with no bank line may be this line's money: said, for the person who decides.
  assert.match(byLine.rows[0].note, /and 1 payment of another member of R75 near that day has no bank line/);
  const r = await join(1, E('BP-0201', 5));
  assert.match(doc(`fixes/${r.no}`).summary, /1 other bank line fits and 1 other entry added by hand fits too/);
  // One of the two is asked: the other cannot be asked for the same line or the same money.
  assert.match(await err(join(1, E('BP-0202', 4))), /already waiting for a second admin/);
  assert.match(await err(join(2, E('BP-0201', 5))), /already waiting for a second admin/);
  assert.deepStrictEqual((await adminHandJoinList(as('one', { key: K(1) }))).rows.map((x) => x.ok), [false, false]);
});

test('what Claude\'s proposal is refused for, a person is too: a rival payment, a parked or tied line, money taken off, the wrong days or amount', async () => {
  const base = { lines: [[1, 4, 75, PLAIN]], hand: [['BP-0201', 5, 75]] };
  world({ ...base, pays: [['P-0302', 'BP-0201', 4, 75, []]] });
  assert.match(await err(join(1, E('BP-0201', 5))), /P-0302 .* has no bank line and may be this line's money/);
  assert.deepStrictEqual((await adminHandJoinList(as('one', { key: K(1) }))).rows.map((r) => [r.ok, /P-0302/.test(r.why)]), [[false, true]], 'shown, with why not');
  world(base); line(1).park = { note: 'asked' };
  assert.match(await err(join(1, E('BP-0201', 5))), /parked/);
  world(base); docs[`${S}/statementLines/${K(1)}`] = { key: K(1), d: D(4), amount: 75, payNos: [], note: 'other' };
  assert.match(await err(join(1, E('BP-0201', 5))), /already dealt with/);
  world(base); docs[`${S}/deposits/dep1`] = { id: 'dep1', date: D(4), amount: 75, status: 'open', desc: 'typed' };
  assert.match(await err(join(1, E('BP-0201', 5))), /deposit/);
  world(base); doc('members/BP-0201').creditLog.push({ amount: -75, at: at(6), by: 'Admin two', reason: 'Added by mistake' });
  assert.match(await err(join(1, E('BP-0201', 5))), /taken|took/);
  world({ ...base, lines: [[1, 8, 75, PLAIN]] });
  assert.match(await err(join(1, E('BP-0201', 5))), /the money comes first/);
  world({ ...base, lines: [[1, 4, 80, PLAIN]] });
  assert.match(await err(join(1, E('BP-0201', 5))), /not the same amount/);
});

test('who: a super admin asks, never for their own membership, never Claude; a reason is needed', async () => {
  world({ lines: [[1, 4, 75, PLAIN]], hand: [['BP-0201', 5, 75], ['BP-0210', 5, 75]] });
  const e = E('BP-0201', 5);
  assert.match(await err(adminHandJoin(as('one', { key: K(1), entry: e, reason: 'the slip shows it' }))), /Only a super admin/);
  assert.match(await err(join(1, E('BP-0210', 5))), /your own membership/);
  assert.match(await err(join(1, e, { reason: '' })), /Say why/);
  assert.ok(!ROBOT_ACTIONS.has('adminHandJoin') && !ROBOT_ACTIONS.has('adminHandJoinList'));
  assert.match(await err(adminHandJoin(robot({ key: K(1), entry: e, reason: 'the slip shows it' }))), /robot|cannot|Only/i);
  assert.strictEqual((await adminBankGap(robot({}))).gap.groups.flatMap((x) => x.rows).some((x) => x.handJoin), false);
  const b = (x, me) => rowFixButtons('unknown', { keys: [K(1)], refs: [], handJoin: x }, 0, me).join('');
  assert.match(b({ key: K(1) }, { super: true }), /data-bgjoin="L0{15}1">Join to money added by hand</);
  assert.match(b({ entry: e }, { super: true }), /Join to a bank line/);
  assert.doesNotMatch(b({ key: K(1) }, { super: false }), /data-bgjoin/);
  // While "Super admin confirms alone" is on, as for every other such fix.
  docs[S].superAlone = { on: true };
  const r = await join(1, e);
  await yes(r.no, 'boss');
  assert.deepStrictEqual([line(1).handTie.entry, !!doc(`fixes/${r.no}`).alone], [e, true]);
});

test('checked again when it is approved: the line, or the money, used meanwhile', async () => {
  const base = { lines: [[1, 4, 75, PLAIN], [2, 4, 75, PLAIN]], hand: [['BP-0201', 5, 75]] }, e = E('BP-0201', 5);
  world(base); let r = await join(1, e);
  docs[`${S}/statementLines/${K(1)}`] = { key: K(1), d: D(4), amount: 75, payNos: ['P-0399'], bp: 'BP-0203' };
  assert.match(await err(yes(r.no)), /already tied to P-0399/);
  assert.deepStrictEqual([line(1).handTie, doc(`fixes/${r.no}`).status], [undefined, 'to-check'], 'nothing was made; it can be turned down');
  world(base); r = await join(1, e);
  docs[`${S}/private/handTies`] = { ties: { [e]: { key: K(2), prop: 'Q-0009' } } };
  assert.match(await err(yes(r.no)), /is tied to bank line/);
  world(base); r = await join(1, e);
  docs[`${S}/payments/P-0303`] = { no: 'P-0303', bp: 'BP-0201', amount: 75, status: 'to-check', paidOn: D(4) };
  assert.match(await err(yes(r.no)), /P-0303/);
});

test('a closed month: nothing in it is joined', async () => {
  world({ lines: [[1, 4, 75, PLAIN]], hand: [['BP-0201', 5, 75]] });
  const id = `${D(1)}_${D(25)}`;
  docs[`${S}/stats/closedMonths`] = { list: [{ id, lock: 'x' }] };
  docs[`${S}/monthLocks/x`] = { id, from: D(1), to: D(25), keys: [K(1)], deps: [], sums: [], nos: [], dated: [E('BP-0201', 5)] };
  assert.deepStrictEqual((await adminHandJoinList(as('one', { entry: E('BP-0201', 5) }))).rows.map((r) => [r.ok, r.why]), [[false, 'its month is closed']]);
  assert.match(await err(join(1, E('BP-0201', 5))), /closed/);
});

/* ---------------- a payment on two lines ---------------- */

test('a payment on two lines: each is shown with which one fits its paid date, and either can be put back by itself', async () => {
  const two = { lines: [[1, 4, 75, PLAIN], [2, 6, 75, 'PAYMENT RECEIVED BP0201']], pays: [['P-0304', 'BP-0201', 6, 75, [1, 2]]] };
  for (const k of [1, 2]) {
    world(two);
    const row = rowsOf(await gap(), 'differs')[0], was = money();
    assert.deepStrictEqual([row.keys.length, row.linesOf, row.given], [2, ['P-0304'], 'ties']);
    const d = (await adminTiePutBack(as('one', { no: 'P-0304', dryRun: true }))).dry;
    assert.strictEqual(d.say, 'P-0304 is R75, paid 6 Dec, on 2 bank lines.');
    assert.deepStrictEqual(d.lines.map((l) => [l.key, l.d, l.amount, l.bal, l.fits, l.how, l.stop]), [[K(1), D(4), 75, 1075, false, '2 days from the paid date', ''], [K(2), D(6), 75, 1150, true, 'Fits the paid date', '']]);
    assert.match(await err(adminTiePutBack(as('one', { no: 'P-0304' }))), /has 2 bank lines\. Choose which one/);
    await adminTiePutBack(as('one', { key: K(k) }));
    assert.deepStrictEqual([!!doc(`statementLines/${K(k)}`), !!doc(`statementLines/${K(3 - k)}`), money()], [false, true, was]);
    assert.strictEqual(rowsOf(await gap(), 'differs').length, 0, 'the payment holds one line again');
    await adminAutoTie(as('one', {}));
    assert.strictEqual(!!doc(`statementLines/${K(k)}`), false, 'the app does not tie it by itself again');
  }
});

test('the line that came free is joined to money added by hand, by a person or by Claude\'s proposal; the two sides fall by it', async () => {
  const w = () => world({ lines: [[1, 4, 75, 'PAYMENT RECEIVED BP0201'], [2, 6, 75, 'PAYMENT RECEIVED BP0201']], pays: [['P-0305', 'BP-0201', 6, 75, [1, 2]]], hand: [['BP-0201', 5, 75]] });
  w();
  const before = await gap(), was = money();
  assert.strictEqual(before.groups.flatMap((x) => x.rows).some((x) => x.handJoin), false, 'nothing to join while both lines are the payment\'s');
  await adminTiePutBack(as('one', { key: K(1) }));
  const mid = await gap();
  assert.deepStrictEqual([mid.sides.bankMore, mid.sides.appMore, line(1).noAuto], [7500, 7500, true]);
  assert.deepStrictEqual(rowsOf(mid, 'notSeen')[0].handJoin, { entry: E('BP-0201', 5) });
  const r = await join(1, E('BP-0201', 5)); await yes(r.no);
  const after = await gap();
  assert.deepStrictEqual([after.sides.bankMore, after.sides.appMore, after.apart, money()], [0, 0, before.apart, was]);
  w(); await adminTiePutBack(as('one', { key: K(1) }));
  const p = await adminProposalAdd(robot({ kind: 'tieHandMoney', evidence: PROOF, bp: 'BP-0201', entry: E('BP-0201', 5), lineKey: K(1), reason: 'bank line 75 matches money added by hand' }));
  assert.match(p.no, /^Q-/);
});

test('which line stays: the one the payment was recorded from, a line held for a top-up, a joining fees group, a closed month', () => {
  const p = { no: 'P-0304', amount: 75, paidOn: D(5) }, t = (n, d, more = {}) => ({ key: K(n), day: D(d), desc: '', amount: 75, nos: [p.no], recs: [{ kind: 'line', id: K(n) }], rec: { payNos: [p.no] }, bal: 0, group: '', shut: '', ...more });
  const stops = (more) => linesView(p, [t(1, 4), t(2, 6, more)]).lines.map((l) => l.stop);
  assert.deepStrictEqual(stops({}), ['', '']);
  assert.match(stops({ rec: null, recs: [{ kind: 'deposit', id: 'd1' }] })[1], /P-0304 was recorded from this line, so it stays here\. Put the other one back/);
  assert.match(stops({ rec: { payNos: [p.no], pendingTopUp: 'P-0306' } })[1], /Held for top-up P-0306/);
  assert.strictEqual(stops({ group: 'In a group.' })[1], 'In a group.');
  assert.strictEqual(stops({ shut: 'Closed.' })[1], 'Closed.');
  assert.match(linesView(p, [t(1, 4), t(2, 6)]).say, /No line fits the paid date better/);
  assert.deepStrictEqual(linesView({ ...p, paidOn: '' }, [t(1, 4), t(2, 6)]).lines.map((l) => [l.fits, l.how]), [[false, ''], [false, '']]);
});

test('joinFits and joinable: the amount to the cent, the days, what is free', async () => {
  const e = { id: E('BP-0201', 5), bp: 'BP-0201', amount: 75, day: D(5) }, l = (n, d, more = {}) => ({ key: K(n), d: D(d), in: 75, desc: PLAIN, ...more });
  const fits = (lines, handTies = {}) => B.joinFits({ entries: [e], lines, handTies }).map((x) => x.key);
  assert.deepStrictEqual(fits([l(1, 5), l(2, 6), l(3, 7), l(4, 1), l(5, 5, { in: 75.5 }), l(6, 5, { park: {} }), l(7, 5, { handTie: { entry: 'x' } }), l(8, 5, { desc: 'BP0203' })]), [K(1), K(2), K(4)]);
  assert.deepStrictEqual(fits([l(1, 5)], { [e.id]: { key: K(9) } }), []);
  world({ lines: [[1, 4, 75, PLAIN], [2, 4, 90, PLAIN]], hand: [['BP-0201', 5, 75]] });
  const d = { deposits: [], ties: [], lines: [line(1), line(2)], depKey: new Map(), entries: Object.values(docs).filter((x) => x.kind === 'credit') };
  const j = await joinable(SID, d);
  assert.deepStrictEqual([[...j.keys], [...j.entries]], [[K(1)], [e.id]]);
});

test('the pages: each line has its own Put back; one that fits is ticked, with more the admin must choose', async () => {
  const pure = (f) => import(`data:text/javascript,${encodeURIComponent("const R = (n) => 'R' + n; const esc = (s) => String(s ?? ''); const fmtDate = (d) => String(d);\n" + readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8').replace(/^import .*$/gm, ''))}`);
  const { payLinesHtml } = await pure('paylines.js'), { handJoinHtml, joinAsk } = await pure('handjoin.js');
  const l = (n, more) => ({ key: K(n), d: D(n), amount: 75, desc: PLAIN, bal: 100, nos: ['P-0304'], fits: false, how: '', stop: '', ...more });
  const html = payLinesHtml({ no: 'P-0304', say: 'P-0304 is R75.', lines: [l(1), l(2, { stop: 'It stays.' })] });
  assert.deepStrictEqual([...html.matchAll(/data-plback="([^"]+)"/g)].map((m) => m[1]), [K(1)]);
  const r = (n, ok) => ({ key: K(n), entry: E('BP-0201', 5), bp: 'BP-0201', amount: 75, day: D(5), line: { d: D(n), desc: PLAIN, bal: 100 }, ok, why: ok ? '' : 'it is parked', note: '' });
  assert.match(handJoinHtml({ rows: [r(1, true), r(2, false)] }, false), /value="0" checked[\s\S]*Not possible: it is parked/);
  const many = handJoinHtml({ rows: [r(1, true), r(2, true)] }, false);
  assert.ok(!/ checked/.test(many) && /2 bank lines fit/.test(many));
  assert.deepStrictEqual(joinAsk({ kind: 'joinHand', data: { before: { d: D(4), amount: 75, bal: 1075, desc: PLAIN } } }), [['Bank line', `${D(4)} · R75 · ${PLAIN} · balance after it R1075`]]);
  assert.deepStrictEqual(joinAsk({ kind: 'untieHand', data: {} }), []);
});
