// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.109.0: "Payments smaller than their bank line" knows what an admin already gave by hand (alreadygiven.js): the rules, the real list, ask
// and suggestion (admintopup.js) on the small in-memory store, Bank and app's rows, and what the page draws. Every number is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { smallerThanLine } from '../../supabase/functions/api/lib/topup.js';
import { givenMarks } from '../../supabase/functions/api/lib/alreadygiven.js';
import { adminTopUp, adminTopUps, adminTopUpSuggest } from '../../supabase/functions/api/lib/admintopup.js';
import { adminBankGap } from '../../supabase/functions/api/lib/adminbankgap.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';
import { rowFixButtons } from '../../web/admin/bankfix.js';
import { nextList } from '../../web/admin/banknext.js';

const K = (n) => `L${String(n).padStart(16, '0')}`, at = (d, h = 10) => new Date(`2026-12-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+02:00`), D = (d) => `2026-12-${String(d).padStart(2, '0')}`;
/** One member, BP-0101. pays: [no, amount, day, method?]; lines: [key number, amount, day, payment numbers, words]; hand: credit lines. */
function facts({ pays, lines, hand = [], changes = [], taken = [] }) {
  const payments = pays.map(([no, amount, d, method = 'EFT']) => ({ no, bp: 'BP-0101', amount, status: 'confirmed', method, paidOn: D(d), decidedAt: at(d + 1), receivedAt: at(d) }));
  const bank = { lines: lines.map(([k, amount, d, , desc = 'PAYMENT RECEIVED']) => ({ key: K(k), in: amount, out: 0, d: D(d), desc, ...(taken.includes(k) ? { handTie: { entry: `crd-BP-0101-${at(d).getTime()}` } } : {}) })), depKey: new Map() };
  const ties = lines.filter(([, , , nos]) => nos.length).map(([k, amount, d, nos]) => ({ id: K(k), key: K(k), amount, d: D(d), payNos: nos }));
  const by = new Map(payments.map((p) => [p.no, p]));
  return { rows: smallerThanLine(payments, [], ties, bank), more: { payOf: (n) => by.get(n), creditOf: () => ({ log: hand, changes }), bank, lines: ties } };
}
const marks = (x) => { const f = facts(x); return [f.rows.map((r) => r.no), givenMarks(f.rows, f.more)]; };
const added = (amount, d, more = {}) => ({ amount, at: at(d), by: 'Admin one', reason: 'Paid ahead (bank deposit)', ...more });
const off = (amount, d) => ({ amount: -amount, at: at(d, 15), by: 'Admin two', reason: 'Correction' });

test('the difference added by hand on the line\'s day, a day either side: already given, no top-up', () => {
  for (const d of [4, 5, 6]) {
    const [, m] = marks({ pays: [['P-0101', 75, 5]], lines: [[1, 100, 5, ['P-0101']]], hand: [added(25, d)] });
    assert.strictEqual(m.get('P-0101').state, 'given', `day ${d}`);
    assert.strictEqual(m.get('P-0101').say, `R25 was added by hand on ${d} Dec. Do not top up.`);
  }
});

test('a cash deposit: the difference with the R5 fee still in it is the same money', () => {
  for (const [line, hand, diff] of [[150, 75, 70], [240, 165, 160]]) {
    const f = facts({ pays: [['P-0101', 75, 5, 'Cash deposit']], lines: [[1, line, 5, ['P-0101'], 'CASH DEPOSIT']], hand: [added(hand, 5)] });
    assert.deepStrictEqual(f.rows.map((r) => r.diff), [diff]);
    assert.strictEqual(givenMarks(f.rows, f.more).get('P-0101').state, 'given');
  }
});

test('the whole line added by hand and the payment taken off again: only what stays counts', () => {
  const pays = [['P-0101', 75, 5]], lines = [[1, 100, 5, ['P-0101']]];
  const [, m] = marks({ pays, lines, hand: [added(100, 5), off(75, 9)] });
  assert.deepStrictEqual([m.get('P-0101').state, m.get('P-0101').say], ['given', 'R100 was added by hand on 5 Dec, and R25 of it stays. Do not top up.']);
  // The whole line, nothing taken off: it may be other money. The row stays, with a warning.
  assert.strictEqual(marks({ pays, lines, hand: [added(100, 5)] })[1].get('P-0101').state, 'check');
  // The difference added and taken off again: it was not given for good.
  const back = marks({ pays, lines, hand: [added(25, 5), off(25, 9)] })[1].get('P-0101');
  assert.strictEqual(back.state, 'check');
  assert.match(back.say, /^Check first: R25 was added by hand on 5 Dec, and an admin took R25/);
});

test('a payment on two bank lines is no top-up: the ties come first', () => {
  for (const a of [75, 150]) {
    const [nos, m] = marks({ pays: [['P-0101', a, 5]], lines: [[1, a, 5, ['P-0101']], [2, a, 7, ['P-0101']]] });
    assert.deepStrictEqual(nos, ['P-0101']);
    assert.deepStrictEqual([m.get('P-0101').state, m.get('P-0101').say], ['ties', 'Tied to two bank lines. Look at the ties first.']);
  }
});

test('nothing given: no mark; unrelated money added by hand never hides a shortfall', () => {
  const pays = [['P-0101', 65, 5]], lines = [[1, 70, 5, ['P-0101']]];
  for (const hand of [[], [added(75, 5)], [added(20, 5)], [added(5, 20)], [{ amount: 5, at: at(5), by: 'The app', ref: 'P-0109', reason: 'Paid R5 in advance (P-0109)' }]]) {
    const [nos, m] = marks({ pays, lines, hand });
    assert.deepStrictEqual(nos, ['P-0101']);
    assert.strictEqual(m.size, 0);
  }
  // A few days later it may be this money: shown, never hidden.
  assert.strictEqual(marks({ pays, lines, hand: [added(5, 9)] })[1].get('P-0101').state, 'check');
});

test('one entry added by hand explains one payment only', () => {
  const [nos, m] = marks({ pays: [['P-0101', 75, 5], ['P-0102', 75, 6]], lines: [[1, 100, 5, ['P-0101']], [2, 100, 6, ['P-0102']]], hand: [added(25, 5)] });
  assert.strictEqual(nos.length, 2);
  assert.deepStrictEqual([m.get('P-0101').state, m.get('P-0102').state], ['given', 'check']);
  assert.match(m.get('P-0102').say, /counted for P-0101 here/);
  const both = marks({ pays: [['P-0101', 75, 5], ['P-0102', 75, 6]], lines: [[1, 100, 5, ['P-0101']], [2, 100, 6, ['P-0102']]], hand: [added(25, 5), added(25, 6)] })[1];
  assert.deepStrictEqual([...both.values()].map((x) => x.state), ['given', 'given']);
});

test('money added by hand that has a bank line of its own, or may have one, is not surely this difference', () => {
  const pays = [['P-0101', 75, 5]];
  assert.strictEqual(marks({ pays, lines: [[1, 100, 5, ['P-0101']], [2, 25, 5, [], 'BP0101 PAYMENT']], hand: [added(25, 5)] })[1].get('P-0101').state, 'check', 'a free line of R25 names the member');
  assert.strictEqual(marks({ pays, lines: [[1, 100, 5, ['P-0101']], [2, 25, 5, []]], taken: [2], hand: [added(25, 5)] })[1].get('P-0101').state, 'check', 'tied to a line of its own');
});

/* ---------------- on the server ---------------- */

const SID = 'demo', S = `societies/${SID}`;
const as = (who, data) => ({ auth: { token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: SID, ...data } });
const err = (p) => p.then(() => '', (e) => String(e.message || e));
const adm = (n, more = {}) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...more });
let docs;
/**
 * P-0101: the R100 of its line added by hand, and the R75 of the payment taken off again, so R25 was given. P-0102: nothing given. P-0103: on
 * two lines. All R75. (R25 added by hand by itself is no row of Bank and app: the line is then the payment and that money, bankexplain.js.)
 */
function world() {
  const pay = (no, bp, d) => ({ no, bp, amount: 75, status: 'confirmed', method: 'EFT', paidOn: D(d), items: [], applied: { paid: [], credit: 75 }, receivedAt: at(d), decidedAt: at(d + 1), file: `payments/${no}/slip.jpg`, recordedBy: 'rec@test.local' });
  const member = (bp, creditLog = []) => ({ bp, name: 'Made', surname: 'Up', status: 'active', joinedAt: at(1), regFee: { status: 'paid' }, calls: {}, credit: 0, creditLog, family: [] });
  const line = (k, d, amount, no, bp, bal) => ({ [`${S}/bankLines/${K(k)}`]: { key: K(k), d: D(d), desc: `${bp.replace('-', '')} PAYMENT RECEIVED`, in: amount, out: 0, fee: 0, bal }, [`${S}/statementLines/${K(k)}`]: { key: K(k), d: D(d), desc: 'PAYMENT', amount, payNos: [no], bp, how: 'admin' } });
  const pays = [pay('P-0101', 'BP-0101', 5), pay('P-0102', 'BP-0102', 6), pay('P-0103', 'BP-0103', 7)], hand = added(100, 5), less = off(75, 9), entry = (c) => `crd-BP-0101-${c.at.getTime()}`;
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' }, [`${S}/admins/one@test.local`]: adm('one'), [`${S}/admins/two@test.local`]: adm('two'), [`${S}/admins/boss@test.local`]: adm('boss', { super: true }),
    [`${S}/members/BP-0101`]: member('BP-0101', [hand, less]), [`${S}/members/BP-0102`]: member('BP-0102'), [`${S}/members/BP-0103`]: member('BP-0103'),
    ...Object.fromEntries(pays.flatMap((p) => [[`${S}/payments/${p.no}`, p], [`${S}/ledger/pay-${p.no}`, { id: `pay-${p.no}`, dir: 'in', kind: 'payment', amount: 75, day: p.paidOn, ref: p.no, bp: p.bp }]])),
    ...Object.fromEntries([hand, less].map((c, i) => [`${S}/ledger/${entry(c)}`, { id: entry(c), dir: 'in', kind: 'credit', amount: c.amount, day: D(i ? 9 : 5), ref: 'BP-0101', bp: 'BP-0101' }])),
    ...line(1, 5, 100, 'P-0101', 'BP-0101', 1100), ...line(2, 6, 100, 'P-0102', 'BP-0102', 1200), ...line(3, 7, 75, 'P-0103', 'BP-0103', 1275), ...line(4, 8, 75, 'P-0103', 'BP-0103', 1350),
    [`${S}/stats/statements`]: { list: [{ from: D(1), to: D(20), opening: 1000, closing: 1350 }] },
    [`${S}/bankStatements/${D(1)}_${D(20)}`]: { id: `${D(1)}_${D(20)}`, from: D(1), to: D(20), keys: [1, 2, 3, 4].map(K), count: 4 },
    [`${S}/private/counters`]: { nextPay: 200 },
  };
  env.db = memDb(docs); env.files = { upload: async () => {}, remove: async () => {}, signedUrl: async () => 'https://files.invalid/x' }; env.waitUntil = null;
}

test('the list says which rows still need a top-up; asking for one already given warns, and Claude may not suggest it', async () => {
  world();
  const rows = (await adminTopUps(as('one', {}))).rows, by = Object.fromEntries(rows.map((r) => [r.no, r]));
  assert.deepStrictEqual([by['P-0101'].mark, by['P-0102'].mark || '', by['P-0103'].mark], ['given', '', 'ties']);
  assert.deepStrictEqual((await adminTopUps(robot({}))).rows.map((r) => [r.no, r.mark || '']), rows.map((r) => [r.no, r.mark || '']), 'Claude reads the same marks');
  const one = await adminTopUps(as('one', { no: 'P-0101' }));
  assert.deepStrictEqual([one.mark, /do not top up/.test(one.ask)], ['given', true]);
  const ask = (no, total, more = {}) => adminTopUp(as('one', { no, total, why: 'The bank line shows more', ...more }));
  assert.match(await err(ask('P-0101', 100)), /^Possible double: R100 was added by hand/);
  assert.match(await err(ask('P-0103', 150)), /^Possible double: P-0103 is tied to two bank lines/);
  assert.strictEqual(await err(ask('P-0102', 100)), '', 'nothing given: asked as before');
  const r = await ask('P-0101', 100, { handOk: true });
  assert.match(docs[`${S}/payments/${r.payNo}`].topUp.hand, /added by hand/, 'an honest second payment can still be asked, and the admin who confirms reads the warning');
  world();
  const s = await adminTopUpSuggest(robot({ items: [{ no: 'P-0101', total: 100, why: 'Bank line R100' }, { no: 'P-0103', total: 150, why: 'Bank lines R150' }, { no: 'P-0102', total: 100, why: 'Bank line R100' }] }));
  assert.deepStrictEqual([(s.saved || []).map((x) => x.no), (s.refused || []).map((x) => x.no)], [['P-0102'], ['P-0101', 'P-0103']]);
});

test('Bank and app says the same on "Tied, but the amounts differ"; the two sides do not move', async () => {
  world();
  const g = (await adminBankGap(as('one', {}))).gap, rows = g.groups.find((x) => x.id === 'differs').rows, of = (no) => rows.find((x) => x.refs.includes(no));
  assert.deepStrictEqual([of('P-0101').given, of('P-0102').given, of('P-0103').given, of('P-0103').linesOf], ['given', undefined, 'ties', ['P-0103']]);
  assert.strictEqual(of('P-0101').todo, 'R100 was added by hand on 5 Dec, and R25 of it stays. Do not top up.');
  const btn = (x) => rowFixButtons('differs', x, 0, { super: true }).join('');
  assert.deepStrictEqual([/data-bgright/.test(btn(of('P-0101'))), /data-bgright/.test(btn(of('P-0102'))), /data-bgright/.test(btn(of('P-0103')))], [false, true, false]);
  const titles = nextList(g.groups, []).filter((x) => x.gid === 'differs').map((x) => x.title).sort();
  assert.deepStrictEqual(titles, ['Look at the bank lines of R75', 'Put the amount of R100 right', 'The rest of R100 was given']);
  assert.deepStrictEqual(g.sides, (await import('../../supabase/functions/api/lib/adminbankgap.js').then((m) => m.gapFor(SID, ''))).gap.sides, 'the amounts are worked out as before');
});

/* ---------------- the page ---------------- */

const pure = (f, pre = '') => import(`data:text/javascript,${encodeURIComponent(pre + readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8').replace(/^import .*$/gm, ''))}`);
const HELP = "const R = (n) => 'R' + n; const esc = (s) => String(s ?? ''); const fmtDate = (d) => String(d); const fmtWhen = (d) => String(d); const openChip = undefined;\n";

test('the page: only what still needs a top-up is counted; what was given is closed, with no button', async () => {
  const { topUpParts, topUpHtml } = await pure('topup.js', HELP.replace(' const openChip = undefined;', ''));
  const row = (no, more = {}) => ({ no, bp: 'BP-0101', amount: 75, line: 100, d: D(5), diff: 25, fee: 0, lines: [{ d: D(5), amount: 100 }], open: '', ...more });
  const rows = [row('P-0101', { mark: 'given', say: 'R25 was added by hand on 5 Dec. Do not top up.' }), row('P-0102'), row('P-0103', { mark: 'ties', say: 'Tied to two bank lines. Look at the ties first.', lines: [{ d: D(5), amount: 75 }, { d: D(6), amount: 75 }] }), row('P-0104', { mark: 'check', say: 'Check first: R25 was added.' })];
  const p = topUpParts(rows);
  assert.deepStrictEqual([p.todo.map((r) => r.no), p.ties.map((r) => r.no), p.given.map((r) => r.no)], [['P-0102', 'P-0104'], ['P-0103'], ['P-0101']]);
  const html = topUpHtml(rows, 5);
  assert.match(html, /<small class="chip warn">2<\/small>/);
  assert.match(html, /Already given \(1\)/);
  assert.deepStrictEqual([...html.matchAll(/data-tu="([^"]+)"/g)].map((m) => m[1]), ['P-0102', 'P-0104']);
  assert.deepStrictEqual([...html.matchAll(/data-tulines="([^"]+)"/g)].map((m) => m[1]), ['P-0103']);
  assert.ok(html.indexOf('<b>P-0102') < html.indexOf('<b>P-0103') && html.indexOf('<b>P-0103') < html.indexOf('<b>P-0101'), 'what is left to do comes first');
  const none = topUpHtml([rows[0]], 5);
  assert.match(none, /Nothing left to top up/);
  assert.match(none, /<small class="chip ok">0<\/small>/);
});
