// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.4, one statement, one list (the owner's order of 26 Dec 2026, release 4). This statement is the one list of a bank statement:
//   - its 22 groups in 6 action groups (Confirm, Say who paid, Match, Put right, Money out, Explained), and the statement's total the
//     same as before, to the cent;
//   - what only the line by line check had: its two hints (lib/stmthints.js), its totals and its Excel list (web/admin/stmttotals.js),
//     for any saved statement (adminRoster 'reconcile' with the statement's id), and "Dealt with…" as "Add a note";
//   - "Save this check" removed: a person cannot mark payments as seen any more; marks already saved still count.
// Checked with the server's own code and the small in-memory store (memdb.mjs). Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { GROUPS } from '../../supabase/functions/api/lib/bankgap.js';
import { lineHint, withHints, savedParsed } from '../../supabase/functions/api/lib/stmthints.js';
import { lineKey } from '../../supabase/functions/api/lib/reconcile.js';
import { adminSaveBankLines, adminBankGap } from '../../supabase/functions/api/lib/adminbankgap.js';
import { adminRoster } from '../../supabase/functions/api/lib/adminroster.js';
import { adminMarkSeen, adminSettleLines } from '../../supabase/functions/api/lib/money.js';
import { seenCounts, seenIn } from '../../supabase/functions/api/lib/banked.js';
import { ACTIONS, EXPLAINED, HINTS, sectionsOf, sectionOf, sectionName, noteKey } from '../../web/admin/bankplaces.js';
import { gapWorklist, fileWorklist, totalsHtml, WORK_HEAD, FILE_GROUPS } from '../../web/admin/stmttotals.js';
import { moved } from '../../web/admin/adminnav.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');

/* ---------------- the 6 action groups ---------------- */

/** The sections before 2.92.4 (2.90.0 to 2.91.9), to show that the total is the same. */
const BEFORE = [['confirm', ['waiting']], ['who', ['unrecorded', 'unknown', 'joinFees', 'parked']], ['match', ['certain', 'likely']], ['right', ['differs', 'dateFar']],
  ['find', ['notSeen']], ['undone', ['undone']], ['out', ['outBank']], ['twice', ['outApp']], ['again', ['notSaved']]];

/** A made-up gap: every group of the server with a net of its own (cents, some negative), or a random one (seed). */
function gap(seed = 0) {
  let x = seed || 7;
  const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x; };
  const groups = GROUPS.map(([id, title, fix, todo], i) => {
    const net = seed ? (rnd() % 900001) - 450000 : [101, -2030, 7][i % 3] * (i + 1) + i;
    return { id, title, fix, todo, count: 1, amount: Math.abs(net), net, rows: [{ keys: [`L${id}`], refs: [], d: '2026-12-01', desc: `INVENTED ${id}`, amount: net, bp: '', why: '' }] };
  });
  return { id: 's', from: '2026-12-01', to: '2026-12-20', groups, apart: groups.reduce((t, g) => t + g.net, 0) };
}

test('6 action groups: Confirm, Say who paid, Match, Put right, Money out, then Explained; each of the 22 groups in one of them, once', () => {
  assert.deepStrictEqual(ACTIONS.map((a) => a[1]), ['Confirm', 'Say who paid', 'Match', 'Put right', 'Money out']);
  const placed = [...ACTIONS.flatMap((a) => a[3]), ...EXPLAINED], ids = GROUPS.map((g) => g[0]);
  assert.strictEqual(ids.length, 22);
  assert.strictEqual(new Set(placed).size, placed.length, 'none twice');
  assert.deepStrictEqual([...placed].sort(), [...ids].sort(), 'none left out');
  // 2.101.0: the joining fees group (joinFees) is new. 2.105.0: paired is new (Explained). 2.126.2: short is new (Explained).
  // The same groups as before 2.92.4, only fewer headings: nothing moved between "to do" and Explained.
  assert.deepStrictEqual(BEFORE.flatMap((b) => b[1]).sort(), ACTIONS.flatMap((a) => a[3]).sort());
  assert.deepStrictEqual(sectionName('outApp'), 'Money out');
  assert.deepStrictEqual(sectionName('noted'), 'Explained');
});

test('the statement total is unchanged, to the cent: the 6 groups add up to the gap, and to what the 9 sections of before added up to', () => {
  for (const seed of [0, 1, 2, 3, 42, 2026, 31337, 99991]) {
    const g = gap(seed), s = sectionsOf(g), by = new Map(g.groups.map((x) => [x.id, x.net]));
    const before = BEFORE.reduce((t, [, ids]) => t + ids.reduce((u, id) => u + by.get(id), 0), 0) + EXPLAINED.reduce((t, id) => t + by.get(id), 0);
    assert.strictEqual(s.ok, true, `seed ${seed}`);
    assert.strictEqual(s.all, g.apart, `seed ${seed}: the sum`);
    assert.strictEqual(s.all, before, `seed ${seed}: the same as before`);
    assert.strictEqual(s.sections.length, 5);
    assert.strictEqual(s.sections.reduce((t, x) => t + x.net, 0) + s.explained.net, g.apart);
    assert.ok(Number.isInteger(s.all), 'cents, never fractions');
  }
  // One cent out is still said.
  assert.strictEqual(sectionsOf({ ...gap(), apart: gap().apart + 1 }).ok, false);
  // Money out is one group now: only money out under the Money out chip, and Put right is both when lines of the statement are missing.
  const s = sectionsOf(gap());
  assert.deepStrictEqual(s.sections.map((x) => [x.id, x.dir]), [['confirm', 'in'], ['who', 'in'], ['match', 'in'], ['right', ''], ['out', 'out']]);
  const noMissing = sectionsOf({ ...gap(), groups: gap().groups.filter((x) => x.id !== 'notSaved') });
  assert.strictEqual(noMissing.sections.find((x) => x.id === 'right').dir, 'in');
});

test('the fixture statement of the screens check adds up the same in the 6 groups (the server\'s own bankGap)', async () => {
  const { createRequire } = await import('node:module');
  const fx = createRequire(import.meta.url)('../screens/fixture.cjs');
  const r = await fx.actions.adminBankGap(), g = r.gap, s = sectionsOf(g);
  assert.strictEqual(g.sum, g.apart, 'the server: its groups add up');
  assert.strictEqual(s.all, g.apart, 'the page: the 6 groups add up');
  const by = new Map(g.groups.map((x) => [x.id, x.net]));
  assert.strictEqual(BEFORE.reduce((t, [, ids]) => t + ids.reduce((u, id) => u + (by.get(id) || 0), 0), 0) + EXPLAINED.reduce((t, id) => t + (by.get(id) || 0), 0), g.apart);
  // Its hints: a second joining fee and an odd amount, words only.
  assert.deepStrictEqual(g.groups.find((x) => x.id === 'unrecorded').rows.map((x) => x.hint || ''), ['', 'twice', 'odd']);
});

test('old names and links open the right group: the old sections, the old check, and Back', () => {
  assert.deepStrictEqual(['find', 'undone', 'twice', 'again', 'out', 'right'].map(sectionOf), ['right', 'right', 'out', 'right', 'out', 'right']);
  assert.deepStrictEqual(['notSeen', 'outApp', 'notSaved', 'waiting', 'parked', 'likely'].map(sectionOf), ['right', 'out', 'right', 'confirm', 'who', 'match']);
  assert.deepStrictEqual(['noted', 'fees', 'app', 'explained'].map(sectionOf), ['explained', 'explained', 'explained', 'explained']);
  assert.deepStrictEqual(['reconcile', 'moneycheck', 'compare', 'totals'].map(sectionOf), ['totals', 'totals', 'totals', 'totals']);
  const FULL = { full: true, super: false };
  for (const v of ['bank', 'reconcile', 'moneycheck']) assert.deepStrictEqual(moved(v, FULL), { v: 'bankgap', at: 'totals' }, v);
  // The page opens the section of the name it was given, and an old link to the check opens the fold.
  const page = src('web/admin/bankgap.js');
  assert.match(page, /const sec = sectionOf\(at\)/);
  assert.match(page, /totals\(r, sec === 'totals'\)/);
  // Every old group name the app still links to is known.
  for (const [, at] of [...page.matchAll(/data-tab="([a-zA-Z]+)"/g)]) assert.ok(sectionOf(at) || at === '', at);
});

test('every row keeps its buttons: they follow the row\'s group, never its section', () => {
  const page = src('web/admin/bankgap.js') + src('web/admin/bankfix.js') + src('web/admin/bankacts.js');
  // Record (and Split, its choice for one line and several members), Park, Note, Restore, Correct, Use bank date, Untie, Put back, Ask Claude.
  // 2.92.6: money out's Reject (recorded twice) is gone (the owner's decision): "Undo it in the ledger" opens the ledger instead.
  assert.ok(!page.includes('data-bgreject') && page.includes('data-go="ledger">Undo it in the ledger'));
  for (const b of ['data-bgrec', 'value="split"', 'data-bgpark', 'data-bgnote', 'data-bgrestore', 'data-bgcorrect', 'data-bgdate', 'data-bguntie', 'data-bgback', 'data-askclaude="line"', 'data-bgunpark', 'data-bgunnote']) assert.ok(page.includes(b), b);
  assert.doesNotMatch(src('web/admin/bankgap.js'), /sec\.id === '(confirm|who|match|right|out)'[^\n]*data-bg/, 'no button keyed on a section');
  // Two to four lines that make one payment (the server's tiematch, exact sums) say so in Match, as the old check's finder did.
  assert.match(src('web/admin/bankgap.js'), /t\.keys\.length > 1 \? chip\(`\$\{t\.keys\.length\} lines, one payment`\)/);
});

/* ---------------- the hints (pure) ---------------- */

test('the hints: a second joining fee, an odd amount; contributions, fee and contributions, and the cash deposit fee are not', () => {
  const soc = { regFee: 65, levy: 75 };
  const h = (rand, feePaid) => lineHint(Math.round(rand * 100), { ...soc, feePaid });
  assert.deepStrictEqual([h(65, true), h(70, true), h(65, false), h(70, false)], ['twice', 'twice', '', ''], 'the fee (or the fee and R5 cash): twice only when it is paid already');
  assert.deepStrictEqual([h(75, true), h(150, false), h(80, true), h(455, true)], ['', '', '', ''], 'contributions, with or without the R5');
  assert.deepStrictEqual([h(140, false), h(215, false), h(140, true)], ['', '', 'odd'], 'fee and contributions in one line: only while the fee is not paid');
  assert.deepStrictEqual([h(40, true), h(100, false), h(12.5, true)], ['odd', 'odd', 'odd']);
  assert.strictEqual(lineHint(6500, { regFee: 65, levy: 0, feePaid: true }), '', 'no levy known: no hint');
  assert.strictEqual(lineHint(0, soc), '');
  const groups = [{ id: 'unrecorded', net: 10500, rows: [{ keys: ['L1'], bp: 'BP-0001', line: { in: 65 } }, { keys: ['L2'], bp: 'BP-0002', line: { in: 40 } }, { keys: ['L3', 'L4'], bp: 'BP-0001', line: { in: 65 } }, { keys: ['L5'], bp: '', line: { in: 40 } }] },
    { id: 'unknown', net: 4000, rows: [{ keys: ['L6'], bp: '', line: { in: 40 } }] }];
  const before = JSON.stringify(groups), out = withHints(groups, [{ bp: 'BP-0001', regFee: { status: 'paid' } }, { bp: 'BP-0002', regFee: { status: 'unpaid' } }], soc);
  assert.deepStrictEqual(out[0].rows.map((x) => x.hint || ''), ['twice', 'odd', '', ''], 'only one line with a member');
  assert.strictEqual(JSON.stringify(groups), before, 'the groups are copied, never changed');
  assert.deepStrictEqual(out.map((x) => x.net), groups.map((x) => x.net), 'words only: the amounts are the same');
  assert.strictEqual(out[1], groups[1]);
  for (const k of ['twice', 'odd']) assert.ok(HINTS[k][0] && HINTS[k][1], k);
});

/* ---------------- with the server's own code ---------------- */

const SID = 'demo', S = `societies/${SID}`, B = 'b@test.local', C = 'c@test.local';
const as = (email, data) => ({ auth: { token: { email, email_verified: true } }, data: { sid: SID, ...data } });
const robot = (data) => ({ auth: { token: { robot: true, email: 'robot:claude' } }, data: { sid: SID, ...data } });
let bal = 100000;
const line = (d, inn, desc) => { bal += Math.round(inn * 100); const l = { d, in: inn, out: 0, fee: 0, bal: bal / 100, desc }; return { ...l, key: lineKey(l) }; };
const LINES = [line('2026-12-02', 75, 'PAYMENT RECEIVED BP0001 INVENTED'), line('2026-12-03', 65, 'PAYMENT RECEIVED BP0001 INVENTED'),
  line('2026-12-04', 40, 'PAYMENT RECEIVED BP0002 INVENTED'), line('2026-12-05', 140, 'PAYMENT RECEIVED BP0003 INVENTED'), line('2026-12-06', 12.5, 'INTEREST RECEIVED')];
const STATEMENT = { from: '2026-12-01', to: '2026-12-20', opening: 1000, closing: bal / 100, issues: [], lines: LINES.map(({ key, ...l }) => l) };
const member = (bp, paid) => ({ bp, name: 'Made', surname: `Up${bp.slice(-1)}`, status: 'active', joinedAt: new Date('2026-10-01'), credit: 0, creditLog: [], calls: {}, regFee: paid ? { status: 'paid' } : { status: 'unpaid' } });
const PAY = { no: 'P-0001', bp: 'BP-0001', amount: 75, status: 'confirmed', paidOn: '2026-12-02', method: 'EFT', items: ['L-0005'] };
let docs;
const P = (no) => docs[`${S}/payments/${no}`];
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '2' },
    [`${S}/admins/o@test.local`]: { email: 'o@test.local', name: 'Owner Person', role: 'full', super: true, popia: { version: '2' } }, // Claude works for a super admin
    [`${S}/admins/${B}`]: { email: B, name: 'Admin B', role: 'full', popia: { version: '2' } },
    [`${S}/admins/${C}`]: { email: C, name: 'Admin C', role: 'full', popia: { version: '2' } },
    [`${S}/stats/roster`]: { list: [{ bp: 'BP-0001', n: 'Made', s: 'Up1' }, { bp: 'BP-0002', n: 'Made', s: 'Up2' }, { bp: 'BP-0003', n: 'Made', s: 'Up3' }] },
    [`${S}/members/BP-0001`]: member('BP-0001', true), [`${S}/members/BP-0002`]: member('BP-0002', true), [`${S}/members/BP-0003`]: member('BP-0003', false),
    [`${S}/payments/P-0001`]: { ...PAY },
  };
  env.db = memDb(docs);
});

test('a saved statement: its hints on the server, and its totals and work list at any time (the same as from the file)', async () => {
  const saved = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const g = (await adminBankGap(as(B, { id: saved.id }))).gap;
  const rows = g.groups.find((x) => x.id === 'unrecorded').rows;
  const hint = (bp, c) => (rows.find((x) => x.bp === bp && x.amount === c) || {}).hint || '';
  assert.deepStrictEqual([hint('BP-0001', 6500), hint('BP-0002', 4000), hint('BP-0003', 14000), hint('BP-0001', 7500)], ['twice', 'odd', '', ''], 'the fee again; R40; fee and a contribution (fee not paid); a contribution');
  assert.strictEqual(sectionsOf(g).all, g.apart, 'the 6 groups add up to its gap');
  // Totals: from the saved lines (id), the same as from the file read on the phone (parsed).
  const byId = await adminRoster(as(B, { op: 'reconcile', id: saved.id }));
  const byFile = await adminRoster(as(B, { op: 'reconcile', parsed: STATEMENT }));
  assert.deepStrictEqual(byId.result.totals, byFile.result.totals);
  assert.deepStrictEqual(byId.result.counts, byFile.result.counts);
  assert.deepStrictEqual(Object.fromEntries(Object.entries(byId.result.groups).map(([k, v]) => [k, v.length])), Object.fromEntries(Object.entries(byFile.result.groups).map(([k, v]) => [k, v.length])));
  // Lines not kept, an unknown id, or someone not a full admin: refused.
  await assert.rejects(adminRoster(as(B, { op: 'reconcile', id: '2025-01-01_2025-01-31' })), /not kept|Unknown statement/);
  await assert.rejects(adminRoster(as(B, { op: 'reconcile', id: '../members/BP-0001' })), /Unknown statement/);
  delete docs[`${S}/bankLines/${LINES[2].key}`];
  await assert.rejects(adminRoster(as(B, { op: 'reconcile', id: saved.id })), /not kept\. Upload it again/);
  // The work list: every line of every group, the 6 names, the hint on its row.
  const list = gapWorklist(g);
  assert.strictEqual(list.length, g.groups.reduce((t, x) => t + x.rows.length, 0));
  assert.ok(list.every((r) => r.length === WORK_HEAD.length));
  assert.ok(list.every((r) => ['Confirm', 'Say who paid', 'Match', 'Put right', 'Money out', 'Explained'].includes(r[0])));
  assert.ok(list.some((r) => r[1] === 'Paid, but not recorded · Paid twice?' && r[4] === '65.00'));
  assert.ok(list.some((r) => r[1] === 'Paid, but not recorded · Odd amount' && r[4] === '40.00'));
});

test('savedParsed: the lines in the statement\'s order, or nothing when one is missing', () => {
  const byKey = new Map(LINES.map((l) => [l.key, l])), rec = { from: '2026-12-01', to: '2026-12-20', opening: '1000', closing: 1332.5, keys: LINES.map((l) => l.key).reverse() };
  const p = savedParsed(rec, byKey);
  assert.deepStrictEqual(p.lines.map((l) => l.d), LINES.map((l) => l.d).reverse());
  assert.deepStrictEqual([p.opening, p.issues], [1000, []]);
  assert.ok(p.lines.every((l) => !('key' in l)));
  assert.strictEqual(savedParsed({ ...rec, keys: [...rec.keys, 'L0000000000000000'] }, byKey), null);
  assert.strictEqual(savedParsed({ ...rec, keys: [] }, byKey), null);
  assert.strictEqual(savedParsed(null, byKey), null);
});

test('"Add a note" (was "Dealt with…"): a bank line moves to Explained; Take the note off puts it back; a tie is never taken off', async () => {
  const saved = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  const gid = (g, key) => g.groups.find((x) => x.rows.some((r) => r.keys.includes(key)))?.id;
  const interest = LINES[4];
  let g = (await adminBankGap(as(B, { id: saved.id }))).gap;
  const before = g.apart;
  assert.strictEqual(gid(g, interest.key), 'unknown');
  await adminSettleLines(as(B, { lines: [{ key: interest.key, d: interest.d, desc: interest.desc, amount: 12.5, note: 'Bank interest, invented' }] }));
  g = (await adminBankGap(as(B, { id: saved.id }))).gap;
  const row = g.groups.find((x) => x.id === 'noted').rows.find((r) => r.keys.includes(interest.key));
  assert.deepStrictEqual(row.noted, { key: interest.key, text: 'Bank interest, invented' }, 'Explained, with its note and the key to take it off');
  assert.strictEqual(g.apart, before, 'a note moves no money: the gap is the same');
  assert.strictEqual(sectionsOf(g).all, g.apart);
  await adminSettleLines(as(B, { undo: interest.key }));
  g = (await adminBankGap(as(B, { id: saved.id }))).gap;
  assert.strictEqual(gid(g, interest.key), 'unknown', 'back on the list');
  // A tie (a line with a payment) is noted as tied, never offered as a note to take off.
  const tied = g.groups.flatMap((x) => x.rows).filter((r) => r.noted);
  assert.deepStrictEqual(tied, []);
  // The page offers the note on the rows the old check had "Dealt with…" on, and never on a tie.
  assert.strictEqual(noteKey('unknown', { keys: ['L1'] }), 'L1');
  assert.strictEqual(noteKey('unrecorded', { keys: ['L1'] }), 'L1');
  assert.strictEqual(noteKey('unrecorded', { keys: ['L1', 'L2'] }), '', 'two lines: one note each, from each line');
  assert.strictEqual(noteKey('notSeen', { keys: [], refs: ['P-0001', 'BP-0001'] }), 'pay-P-0001');
  assert.strictEqual(noteKey('notSeen', { keys: ['L1'], refs: ['P-0001'] }), '', 'a payment with a bank line: tie or put it right');
  for (const g of ['likely', 'certain', 'waiting', 'differs', 'outApp', 'app']) assert.strictEqual(noteKey(g, { keys: ['L1'], refs: ['P-0001'] }), '', g);
});

test('"Save this check" is removed: a person cannot mark payments as seen; Claude\'s marks still wait for a person; old marks still count', async () => {
  await assert.rejects(adminMarkSeen(as(B, { nos: ['P-0001'], from: '2026-12-01', to: '2026-12-05' })), /taken away with "Save this check"/);
  assert.strictEqual(P('P-0001').seenOnStatement, undefined, 'nothing marked');
  const r = await adminMarkSeen(robot({ nos: ['P-0001'], from: '2026-12-01', to: '2026-12-05' }));
  assert.strictEqual(r.marked, 1);
  assert.strictEqual(seenCounts(P('P-0001').seenOnStatement), false, "Claude's mark waits for a person's Yes");
  // A mark a person saved before 2.92.4 still counts, in the family payment amount (seenIn) as before.
  const old = { ...PAY, seenOnStatement: { at: new Date('2026-12-06'), from: '2026-12-01', to: '2026-12-05', by: 'Admin B' } };
  assert.strictEqual(seenCounts(old.seenOnStatement), true);
  assert.strictEqual(seenIn([old], new Set())('P-0001'), true);
  // The pages no longer call it.
  for (const f of ['web/admin/bankgap.js', 'web/admin/moneycheck.js', 'web/admin/stmttotals.js', 'web/admin/ticks.js', 'web/admin/bankfix.js']) assert.doesNotMatch(src(f), /'adminMarkSeen'/, f);
});

/* ---------------- Totals and Excel (pure) ---------------- */

test('Totals and Excel: the society\'s words, and a file not kept as a work list in the same names', async () => {
  const x = await adminRoster(as(B, { op: 'reconcile', parsed: STATEMENT }));
  const html = totalsHtml(x.result, x.figures).replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(html, /\b(cover|claims?|advances?|calls)\b/i, 'never cover, claim, advance or calls');
  for (const w of ['Joining fees', 'Everything received', 'Balance when the society went live']) assert.match(html, new RegExp(w));
  const rows = fileWorklist(x.result);
  assert.ok(rows.length > 0);
  assert.ok(rows.every((r) => r.length === WORK_HEAD.length));
  assert.ok(rows.every((r) => ['Confirm', 'Say who paid', 'Put right', 'Explained'].includes(r[0])));
  assert.deepStrictEqual([...new Set(FILE_GROUPS.map((g) => g[0]))].sort(), ['A', 'B', 'C', 'D', 'E', 'S', 'W'], 'every group of the old check has its place');
});

/* ---------------- the review of #362: what one admin may do with adminSettleLines (called on the server directly) ---------------- */

const SL = (k) => docs[`${S}/statementLines/${k}`];
const KL = 'L00000000000000c1', KP = 'pay-P-0001';
const RECORDS = {
  'a tie (two admins)': { key: KL, d: '2026-12-02', amount: 75, payNos: ['P-0001'], bp: 'BP-0001', note: 'Tied', how: 'admin', by: 'Admin B', byEmail: B, at: new Date() },
  'an app tie': { key: KL, d: '2026-12-02', amount: 75, payNos: ['P-0001'], how: 'app', rule: 't0', by: 'The app', at: new Date() },
  'a tie whose payment was withdrawn': { key: KL, d: '2026-12-02', amount: 75, payNos: [], how: 'admin', note: 'Tied', by: 'Admin B', at: new Date() },
  'a booked money-out line': { key: KL, d: '2026-12-02', amount: 7.5, dir: 'out', payNos: [], how: 'booked', other: 'M-0001', prop: 'Q-0001', by: 'Admin B', at: new Date() },
  'a cash batch tie': { key: KL, d: '2026-12-02', amount: 150, payNos: ['P-0001'], batch: 'CB-1001', how: 'app', by: 'The app', at: new Date() },
  'a line tied to money added by hand': { key: KL, d: '2026-12-02', amount: 75, payNos: [], handTie: { entry: 'e1' }, by: 'Admin B', at: new Date() },
  'a seen mark': { key: KL, d: '2026-12-02', amount: 75, payNos: [], seen: true, note: 'x', by: 'Admin B', at: new Date() },
};

test('the review of #362 (1): a payment is never named by a person here, nor on an app payment\'s line by anyone: no bank proof from one admin', async () => {
  await assert.rejects(adminSettleLines(as(B, { lines: [{ key: KP, payNos: ['P-0001'], note: 'In the bank' }] })), /cannot be named on an app payment's line/);
  await assert.rejects(adminSettleLines(robot({ lines: [{ key: KP, payNos: ['P-0001'] }] })), /cannot be named on an app payment's line/);
  await assert.rejects(adminSettleLines(as(B, { lines: [{ key: LINES[0].key, payNos: ['P-0001'], bp: 'BP-0001' }] })), /Tie a bank line to a payment in Bank and app/);
  // Mixed with a note: nothing is saved.
  await assert.rejects(adminSettleLines(as(B, { lines: [{ key: LINES[4].key, note: 'Bank interest' }, { key: KP, payNos: ['P-0001'] }] })), /Nothing was saved/);
  assert.strictEqual(SL(KP), undefined);
  assert.strictEqual(SL(LINES[0].key), undefined);
  assert.strictEqual(SL(LINES[4].key), undefined);
  // So P-0001 has no bank proof: not seen.
  const { bankLineNos } = await import('../../supabase/functions/api/lib/banked.js');
  const nos = bankLineNos([], Object.entries(docs).filter(([p]) => p.startsWith(`${S}/statementLines/`)).map(([, d]) => d));
  assert.strictEqual(seenIn([P('P-0001')], nos)('P-0001'), false);
});

test('the review of #362 (2): one admin takes off a pure note only; a tie, a booking, a batch, other money, a hand tie or a seen mark is refused', async () => {
  for (const [what, rec] of Object.entries(RECORDS)) {
    docs[`${S}/statementLines/${KL}`] = structuredClone(rec);
    await assert.rejects(adminSettleLines(as(B, { undo: KL })), /Use Put back \(two admins\)/, what);
    assert.deepStrictEqual(Object.keys(SL(KL)).sort(), Object.keys(rec).sort(), `${what}: kept as it was`);
  }
  // An old "pay-P-…" proof with the payment on it: refused too.
  docs[`${S}/statementLines/${KP}`] = { key: KP, payNos: ['P-0001'], note: 'Seen', by: 'Admin B', at: new Date() };
  await assert.rejects(adminSettleLines(as(B, { undo: KP })), /Use Put back/);
  assert.ok(SL(KP));
  // A pure note (a person's, or Claude's with its reason) is taken off; nothing there: said so.
  docs[`${S}/statementLines/${KL}`] = { key: KL, d: '2026-12-02', desc: 'INVENTED', amount: 12.5, payNos: [], bp: '', note: 'Bank interest', by: 'Admin B', byEmail: B, at: new Date() };
  assert.strictEqual((await adminSettleLines(as(B, { undo: KL }))).removed, 1);
  assert.strictEqual(SL(KL), undefined);
  docs[`${S}/statementLines/${KL}`] = { key: KL, d: '2026-12-02', amount: 7.5, payNos: [], note: 'Bank charges or fees', reasonCode: 'bank-charges', robot: true, by: 'Claude for Owner Person', at: new Date() };
  assert.strictEqual((await adminSettleLines(as(C, { undo: KL }))).removed, 1);
  await assert.rejects(adminSettleLines(as(B, { undo: KL })), /no note on this line any more/);
  await assert.rejects(adminSettleLines(robot({ undo: KL })), /Claude \(the robot\) cannot do this/);
});

test('the review of #362 (3): a note never writes over a tie, a booking or a link; it replaces only a note', async () => {
  for (const [what, rec] of Object.entries(RECORDS)) {
    docs[`${S}/statementLines/${KL}`] = structuredClone(rec);
    await assert.rejects(adminSettleLines(as(B, { lines: [{ key: KL, note: 'Kept by the fund, invented' }] })), /Use Put back \(two admins\)/, what);
    assert.deepStrictEqual(SL(KL).payNos, rec.payNos, `${what}: not written over`);
    assert.strictEqual(SL(KL).note, rec.note, what);
  }
  // With a free line in the same call: the free one is saved, the tied one is named and kept.
  docs[`${S}/statementLines/${KL}`] = structuredClone(RECORDS['a tie (two admins)']);
  const r = await adminSettleLines(as(B, { lines: [{ key: KL, note: 'Kept by the fund' }, { key: LINES[4].key, note: 'Bank interest, invented' }] }));
  assert.deepStrictEqual([r.saved, r.notNotes], [1, [KL]]);
  assert.deepStrictEqual(SL(KL).payNos, ['P-0001']);
  assert.strictEqual(SL(LINES[4].key).note, 'Bank interest, invented');
  // A note replaces a note.
  await adminSettleLines(as(C, { lines: [{ key: LINES[4].key, note: 'Interest from the bank, invented' }] }));
  assert.strictEqual(SL(LINES[4].key).note, 'Interest from the bank, invented');
  // Claude never writes over anything.
  const c = await adminSettleLines(robot({ lines: [{ key: LINES[4].key, reason: 'interest' }] }));
  assert.deepStrictEqual([c.saved, c.skipped], [0, 1]);
});

test('the review of #362: This statement offers "Take the note off" only on a pure note (the same rule as the server)', async () => {
  const { pureNote } = await import('../../supabase/functions/api/lib/banklines.js');
  for (const [what, rec] of Object.entries(RECORDS)) assert.strictEqual(pureNote(rec), false, what);
  assert.strictEqual(pureNote({ key: KL, payNos: [], note: 'Bank interest', by: 'Admin B', byEmail: B, at: new Date() }), true);
  assert.strictEqual(pureNote({ key: KL, payNos: [], note: 'x', reasonCode: 'interest', robot: true }), true);
  assert.strictEqual(pureNote(null), false);
  const saved = await adminSaveBankLines(as(B, { statement: STATEMENT }));
  docs[`${S}/statementLines/${LINES[4].key}`] = { key: LINES[4].key, d: LINES[4].d, amount: 12.5, payNos: [], how: 'admin', note: 'Tied', by: 'Admin B', at: new Date() };
  const g = (await adminBankGap(as(B, { id: saved.id }))).gap;
  const row = g.groups.flatMap((x) => x.rows).find((r) => r.keys.includes(LINES[4].key));
  assert.ok(row && !row.noted, 'a tie whose payment was withdrawn has no "Take the note off"');
});
