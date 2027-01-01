// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.90.0: the Money tab in four parts, and Bank and fixes as one page: every group of the statement, every repair, every nightly check
// and every tool there was before has exactly one place, and the statement's list adds up to its gap, to the cent. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { GROUPS } from '../../supabase/functions/api/lib/bankgap.js';
import { TOOLS, overview } from '../../supabase/functions/api/lib/fixmoney.js';
import { CHECKS } from '../../supabase/functions/api/lib/nightcheck.js';
import { ACTIONS, EXPLAINED, ROW_TITLE, sectionsOf, sectionOf, chipCounts, dressBtns, bankHead, todoWords } from '../../web/admin/bankplaces.js';
import { problemRows } from '../../web/admin/fixtext.js';
import { callRow, bankSub, checksSub, foldTile } from '../../web/admin/moneytab.js';
import { moved } from '../../web/admin/adminnav.js';

const src = (f) => readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8');
/** The source of one function of a page, from its name to the next closing brace at the start of a line. */
const fn = (f, name) => { const s = src(f), i = s.search(new RegExp(`(async )?function ${name}\\(`)); assert.ok(i >= 0, `${f} ${name}`); return s.slice(i, s.indexOf('\n}', i)); };
const times = (s, part) => s.split(part).length - 1;

// The pages read the browser when they load: a stand-in that answers anything, so the page's own HTML can be made here (each test file
// runs in a process of its own).
const BROWSER = ['location', 'localStorage', 'sessionStorage', 'document', 'window', 'history', 'navigator', 'addEventListener', 'matchMedia', 'getComputedStyle', 'MutationObserver'];
const timers = { setInterval: globalThis.setInterval, setTimeout: globalThis.setTimeout };
for (const k of Object.keys(timers)) globalThis[k] = (...a) => { const t = timers[k](...a); if (t.unref) t.unref(); return t; }; // the app's own timers do not keep the test open
const any = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? [][Symbol.iterator] : k === 'then' ? undefined : any()), apply: () => any(), construct: () => any(), set: () => true });
const store = { getItem: () => null, setItem() {}, removeItem() {} };
const STAND_IN = { localStorage: store, sessionStorage: store, location: { hash: '', search: '', pathname: '/', hostname: 'localhost', href: 'http://localhost/', origin: 'http://localhost' } };
for (const k of BROWSER) Object.defineProperty(globalThis, k, { value: STAND_IN[k] || any(), configurable: true, writable: true });

/** A statement with something in every group (invented), each with an amount of its own so a lost one shows in the sum. */
const statement = () => {
  const groups = GROUPS.map(([id, title, fix, todo], i) => {
    const net = [101, -2030, 7][i % 3] * (i + 1) + i;
    const rows = ['L', 'M'].map((k, n) => ({ keys: [`${k}${id}`], refs: [`P-${i}${n}0`], d: '2026-12-01', desc: `INVENTED ${id}`, amount: 7500 + n, bp: `BP-0${100 + i}`, why: 'made up', line: { in: 75, bal: 0 } }));
    return { id, title, fix, todo, count: 2, amount: net, net, rows };
  });
  const apart = groups.reduce((t, g) => t + g.net, 0);
  const ties = ['certain', 'likely'].map((tier) => ({ tier, keys: [`L${tier}`], payNos: ['P-1'], bank: 7500, why: 'made up' }));
  return { statements: [{ id: 's', from: '2026-12-01', to: '2026-12-20', lines: 9 }], suggest: [], gap: { id: 's', from: '2026-12-01', to: '2026-12-20', bank: apart, app: 0, apart, sides: { bankMore: 45600, appMore: 12300, explained: 0 }, groups, ties, head: { ok: false, left: 'x' }, byApp: [] } };
};

test('part 1: every group of the statement is in exactly one section, and the sections add up to the gap to the cent', () => {
  const placed = [...ACTIONS.flatMap((a) => a[3]), ...EXPLAINED], ids = GROUPS.map((g) => g[0]);
  assert.strictEqual(ids.length, 22);
  assert.deepStrictEqual([...placed].sort(), [...ids].sort(), 'each once, none left out');
  for (const [id, , fix] of GROUPS) {
    assert.ok(ROW_TITLE[id], `${id} has its words`);
    if (fix) assert.ok(!EXPLAINED.includes(id), `${id} is something to do`);
  }
  const g = statement().gap, s = sectionsOf(g);
  assert.deepStrictEqual([s.ok, s.all, s.fixNet + s.explained.net], [true, g.apart, g.apart]);
  // A group from a newer server is shown, never lost, and still counted.
  const more = { ...g, apart: g.apart + 555 + 44, groups: [...g.groups, { id: 'newOne', title: 'New', fix: true, count: 1, net: 555, rows: [] }, { id: 'newFine', title: 'Fine', fix: false, count: 1, net: 44, rows: [] }] };
  const m = sectionsOf(more);
  assert.deepStrictEqual([m.ok, m.sections.at(-1).title, m.explained.groups.at(-1).id], [true, 'Look at this', 'newFine']);
  assert.strictEqual(sectionsOf({ ...g, apart: g.apart + 1 }).ok, false, 'one cent out is said');
  const n = chipCounts(s.sections), both = s.sections.filter((x) => !x.dir).reduce((t, x) => t + x.n, 0);
  assert.strictEqual(n.in + n.out - both, n.all);
});

test('part 1 as drawn: each group once, every line of it, its amounts, and nothing of part 2', async () => {
  await import('../../web/admin/app.js'); // the entry, as in the browser: its pages import it back
  const { listHtml, rc } = await import('../../web/admin/bankgap.js');
  const r = statement(), html = listHtml(r);
  for (const [id] of GROUPS) {
    assert.strictEqual(times(html, `data-bggrp="${id}"`), 1, `${id} is drawn once`);
    if (!['certain', 'likely'].includes(id)) assert.strictEqual(times(html, `data-bgrow="${id}:`), 2, `${id}: both lines`);
  }
  assert.strictEqual(times(html, 'data-bgtie='), 1, 'the likely tie, to tick');
  // Each section is closed at first, with its count and amount on it; the count on top is the sum of theirs.
  const s = sectionsOf(r.gap, (x) => (['certain', 'likely'].includes(x.id) ? 1 : x.count));
  assert.strictEqual(times(html, '<details class="card bxlist bxsec"'), s.sections.length);
  assert.doesNotMatch(html, /bxsec"[^>]* open/);
  // 2.91.2 (the quick wins): what it does to the gap in words, the amount unsigned, and none for R0.00.
  const { gapWords } = await import('../../web/admin/bankgap.js');
  for (const x of s.sections) assert.ok(html.includes(`${x.title}<small>${[x.n ? `${x.n} to look at` : '', x.id === 'who' ? '2 parked' : '', gapWords(x.net, x.dir)].filter(Boolean).join(' · ')}</small>`), x.id);
  assert.doesNotMatch(html.slice(0, html.indexOf('id="bg-sum"')), /<b class="amt">R0\.00<\/b>/, 'no R0.00 on a closed section');
  assert.deepStrictEqual([gapWords(50000, 'in'), gapWords(-37500, 'in'), gapWords(-40000, 'out'), gapWords(20000, 'out'), gapWords(0, 'in')],
    ['in the bank only', 'in the app only', 'out in the bank only', 'out in the app only', '']);
  assert.ok(html.includes(`All<b>${chipCounts(s.sections).all}</b>`));
  assert.deepStrictEqual(['match', 'likely', 'compare', ''].map(sectionOf), ['match', 'match', 'totals', '']);
  const sum = html.slice(html.indexOf('id="bg-sum"'));
  assert.ok(sum.includes(rc(r.gap.apart)));
  assert.doesNotMatch(html, /does not add up/);
  assert.match(listHtml({ ...r, gap: { ...r.gap, apart: r.gap.apart + 1 } }), /does not add up to the gap/);
  // 2.103.0: both sides, on the sum card and at the head; an answer from an older server has none.
  assert.ok(sum.includes(`<dt>The bank has more</dt><dd>${rc(r.gap.sides.bankMore)}</dd><dt>The app has more</dt><dd>${rc(r.gap.sides.appMore)}</dd>`));
  assert.doesNotMatch(listHtml({ ...r, gap: { ...r.gap, sides: undefined } }), /<dt>The bank has more/);
  const { headHtml } = await import('../../web/admin/banknext.js'), head = headHtml({ bankMore: 5000, appMore: 5001 }, '<p>Statement</p>'); // 2.106.0: the head is banknext.js's (was bankfix.js sidesHtml)
  assert.match(head, /The bank has more<\/span><b class="bgside">R50<[\s\S]*The app has more<\/span><b class="bgside stbad">R50\.01<[\s\S]*To close this month, R50 and R50\.01 must each be R50 or less\./); // 2.107.0
  assert.doesNotMatch(fn('bankgap.js', 'bankGapView'), /adminFixMoney|topUpSection|flagsInto|depositsBox/, 'part 2 is read on its own tab only');
});

test('2.126.2: a few rand less, accepted as paid in full: under Explained with its total, and no button at all on its rows, also for a super admin', async () => {
  await import('../../web/admin/app.js');
  const { listHtml, nextHtml } = await import('../../web/admin/bankgap.js'), { S } = await import('../../web/admin/state.js'), me = S.me;
  S.me = { email: 'super@test.local', role: 'full', super: true };
  try {
    const key = `L${'a'.repeat(16)}`, row = { keys: [key], refs: ['P-9001'], ids: [], d: '2026-12-01', desc: 'INVENTED', amount: 7000, bank: 7000, app: 7500, bp: 'BP-9001', how: 'admin', why: 'made up', line: { in: 70, bal: 0 } };
    const page = (id, more = {}) => { const [gid, title, fix, todo] = GROUPS.find((g) => g[0] === id);
      const r = { statements: [], suggest: [], gap: { id: 's', from: '2026-12-01', to: '2026-12-20', bank: 7000, app: 7500, apart: -500, sides: { bankMore: 0, appMore: fix ? 500 : 0, explained: fix ? 0 : -500 }, groups: [{ id: gid, title, fix, todo, count: 1, amount: 7000, net: -500, rows: [{ ...row, ...more }] }], ties: [], head: { ok: !fix, left: 'x' }, byApp: { lines: 0, amount: 0, rows: [] } } };
      return { all: listHtml(r), next: nextHtml(r) }; };
    const rowOf = (html) => html.slice(html.indexOf('data-bgrow='), html.indexOf('id="bg-sum"'));
    // The same line as a difference has its buttons: so the test sees them when they are there.
    for (const b of ['data-bgback', 'data-bgright', 'data-askclaude', 'data-bp=']) assert.ok(rowOf(page('differs').all).includes(b), b);
    assert.ok(rowOf(page('differs', { linesOf: ['P-9001'] }).all).includes('data-bglines'));
    for (const more of [{}, { linesOf: ['P-9001'] }, { how: 'app' }]) { const html = rowOf(page('short', more).all); assert.ok(html.includes('A few rand less')); assert.doesNotMatch(html, /<button|<input|data-bgback|data-bgright|data-bglines|data-askclaude/); }
    const { all, next } = page('short');
    assert.ok(all.indexOf('id="bg-exp"') < all.indexOf('data-bggrp="short"') && all.includes('A few rand less, accepted as paid in full <small>1 · −R5.00</small>'), 'under Explained, with its total');
    assert.match(all, /nothing to fix/);
    assert.match(next, /Nothing to fix/, 'not on Do next');
  } finally { S.me = me; }
});

test('2.103.0: how long ago the last backup was: in hours while it is late and under 2 days', async () => {
  await import('../../web/admin/app.js');
  const { backupWords } = await import('../../web/admin/storage.js');
  assert.deepStrictEqual([{ at: 1, days: 1, hours: 38, late: true }, { at: 1, days: 1, hours: 26, late: false }, { at: 1, days: 5, hours: 120, late: true }, { at: 0, days: null, hours: null, late: true }].map(backupWords),
    ['Last backup: 38 hours ago', 'Last backup: 1 day ago', 'Last backup: 5 days ago', 'No backup found']);
});

test('part 2: every repair and every nightly check has one row, and each other tool one place', () => {
  assert.strictEqual(TOOLS.length, 4);
  assert.strictEqual(CHECKS.length, 17); // 2.103.0: outside and backup; 2.107.0: closed
  const dries = Object.fromEntries(TOOLS.map(([id]) => [id, { error: 'made up' }]));
  const o = overview({ dries, check: { passed: 0, failed: CHECKS.length, checks: CHECKS.map((c) => ({ id: c.id, title: c.title, status: 'fail', count: 1, items: ['x'] })) }, fixes: [], me: 'a@x' });
  const keys = problemRows(o).map((x) => x.key);
  assert.deepStrictEqual([...keys].sort(), [...TOOLS.map((t) => `t-${t[0]}`), ...CHECKS.map((c) => `c-${c.id}`)].sort());
  const page = fn('fixmoney.js', 'fixMoneyView');
  for (const part of ['topUpSection(', 'flagsInto(', 'toolsHtml(', 'runMoneyCheckNow()', "listRow('inbox'", "listRow('bankgap', 'What Claude did'"]) assert.strictEqual(times(page, part), 1, part); // 2.106.0: was Claude's proposals
  // 2.92.6: the Nightly check page is folded in (no row to it); Other tools, the bank line keys and the old ties are one fold at the end.
  assert.strictEqual(times(page, "listRow('nightcheck'"), 0);
  const tools = fn('fixmoney.js', 'toolsHtml');
  for (const part of ['lookHtml()', 'keysHtml()', 'id="t-ro"', 'id="t-hold"', 'id="t-pc"', 'id="t-cc"', 'Other tools (super admin)']) assert.strictEqual(times(tools, part), 1, part);
  assert.strictEqual(times(page, 'oldDepsBox()'), 1, '2.92.8: the old deposits typed by hand, last');
  assert.doesNotMatch(page, /Promise\.all/, 'one after another: heavy reads together timed out');
  // And nowhere else.
  for (const f of ['bankgap.js', 'calls.js', 'more.js', 'cashbatch.js']) for (const part of ['topUpSection(', 'lookHtml(', 'keysHtml(', 'oldDepsBox(', 'depositsBox(']) assert.strictEqual(times(src(f), part), 0, `${f}: ${part}`);
});

test('2.92.4: one statement, one list: the line by line check is only Totals and Excel (no groups, no save, no Record all)', () => {
  const mc = src('moneycheck.js').replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, ''); // its code, not its comments
  for (const gone of ['renderMoney', 'mc-seen', 'mc-recall', 'mcRow', 'adminMarkSeen', 'Save this check', 'data-mcdealt']) assert.ok(!mc.includes(gone), gone);
  for (const kept of ['export async function pdfRows', 'export const outLinesOf', 'export const statementOf', 'export async function saveOutLines', 'export function withSecond']) assert.ok(mc.includes(kept), kept);
  for (const gone of ['depositsBox', 'adminDepositAdd', 'dp-go']) assert.ok(!mc.includes(gone), `${gone} (2.92.8: the old deposits list is retired)`);
  const up = fn('bankgap.js', 'upload');
  assert.ok(up.indexOf("'adminSaveBankLines'") < up.indexOf('saveOutLines(parsed)'), 'kept first, then its money out');
  assert.ok(up.indexOf("'adminSaveBankLines'") < up.indexOf('fileTotals(parsed)'), 'a file that cannot be kept: its totals from the file');
  assert.match(fn('bankgap.js', 'fileTotals'), /roster\('reconcile', \{ parsed \}/);
  assert.match(fn('bankgap.js', 'totals'), /roster\('reconcile', \{ id: g\.id \}/, 'a kept statement: its totals from the saved lines');
  for (const f of ['bankgap.js', 'moneycheck.js', 'stmttotals.js', 'ticks.js']) assert.doesNotMatch(src(f), /'adminMarkSeen'|Save this check \(/, `${f}: no Save this check`);
});

test('Money: four parts, each tool once, every contribution opens its full card, and the old names still open their place', () => {
  const page = fn('calls.js', 'callsView') + fn('calls.js', 'bankRows');
  const parts = ['>Money in<', '>Families<', '>Bank and app<', '>Books<'].map((x) => page.indexOf(x));
  assert.ok(parts.every((x, i) => x > 0 && (!i || x > parts[i - 1])), parts.join());
  assert.strictEqual(times(page, "tile('cash'"), 0, '2.93.0: Cash paid in together is hidden (its page stays)');
  for (const x of ["tile('payers'", "tile('topay'", "tile('ledger'", "tile('report'", "listRow('bankgap'", "listRow('fixmoney'", "listRow('inbox'", "listRow('reftip'", 'data-go="quick"', 'data-tab="remind"']) assert.strictEqual(times(page, x), 1, x);
  assert.match(page, /open\.map\(row\)/, 'all open contributions');
  const c = { id: 'L-0001', person: 'made up', amount: 75, due: '2026-12-21' }, t = { done: 3, total: 8 };
  assert.match(callRow(c, t, '<b>CARD</b>', true), /3 of 8 paid · R225 · due [\s\S]*<b>CARD<\/b><\/details>$/);
  assert.doesNotMatch(callRow(c, t, '', false), /R225/, 'no amounts for a limited admin on the closed row');
  assert.match(callRow({ ...c, stopped: true }, t, '', true), /Stopped: nobody owes it/);
  assert.doesNotMatch(callRow({ ...c, person: '<img>' }, t, '', true), /<img>/i);
  assert.match(foldTile('ahead', 'Paid ahead', 'R255', ''), /^<details class="mtile" id="ahead">/);
  // 2.103.0: both sides, with the time of the check; a net from a check saved before 2.103.0 (gap) is never shown.
  const sides = 'Bank +R65.00, app +R20.00', at = 'Mon, 21 Dec, 00:00';
  assert.strictEqual(bankSub({ sides, at, red: true }, 2), `${sides} (checked ${at}) · 2 old deposits to close`);
  assert.strictEqual(bankSub({ gap: 'R65.00', red: true }, 1), '1 old deposit to close');
  assert.strictEqual(bankSub(null, 1), '1 old deposit to close');
  assert.strictEqual(bankSub({ sides, at, gapTo: 'Sun, 20 Dec', red: true }, 0), `${sides} (statement to Sun, 20 Dec, checked ${at})`, 'it names the statement');
  // 2.92.6: what the nightly checks found is the Checks row's, the one entry for it on Money (as on To do), not Bank and fixes'.
  assert.strictEqual(bankSub({ sides, at, red: true, count: 2 }, 0), `${sides} (checked ${at})`);
  assert.strictEqual(bankSub(null, 0), 'The statement: match, say who paid, write down');
  assert.strictEqual(checksSub({ text: 'Bank and ledger R65.00 apart (Mon, 21 Dec)' }), 'Bank and ledger R65.00 apart (Mon, 21 Dec)');
  assert.strictEqual(checksSub(null), 'Every check on every record');
  const full = { full: true };
  assert.deepStrictEqual(['bank', 'reconcile', 'deposits', 'tools', 'fixmoney', 'bankgap', 'cash', 'payers'].map((v) => moved(v, full).v), ['bankgap', 'bankgap', 'bankgap', 'fixmoney', 'fixmoney', 'bankgap', 'cash', 'payers']);
});

test('an opened row has one filled button, first; every other button stays, with the same data name', () => {
  const b = (a) => `<button class="link inl" type="button" data-${a}="x">y</button>`;
  const out = dressBtns([b('bgnote'), b('bgrec'), b('askclaude')], true);
  assert.deepStrictEqual(out.map((x) => [x.match(/data-(\w+)/)[1], / alt/.test(x)]), [['bgrec', false], ['bgnote', true], ['askclaude', true]]);
  assert.strictEqual(dressBtns([b('bgback')], false).filter((x) => !/ alt/.test(x)).length, 0, 'nothing filled where there is nothing to do');
  assert.strictEqual(times(bankHead('fixmoney'), 'aria-current="page"'), 1);
  for (const [, , , todo] of GROUPS) assert.doesNotMatch(todoWords(todo), /Fix the money|Bank vs app|Tie all/, 'the names of the pages as they are now');
});

test('2.90.0 (the review): what to look out for before ticking a likely tie is on its closed row, so Tick all never hides it', async () => {
  const { listHtml } = await import('../../web/admin/bankgap.js');
  const r = statement(), key = r.gap.groups.flatMap((g) => g.rows).find((x) => (x.keys || []).length).keys[0];
  const html = listHtml({ ...r, suggest: [{ keys: [key], payNos: ['P-9999'], from: 'check' }] });
  const row = html.split('<div class="bgtiebox').find((x) => x.includes('From the money check')) || '', closed = row.slice(0, row.indexOf('</summary>'));
  assert.match(closed, /Check it before you tick it/);
  const tied = r.gap.ties.find((t) => t.tier === 'likely'), two = listHtml({ ...r, suggest: [{ keys: tied.keys, payNos: ['P-9999'], why: 'x' }] });
  assert.ok(two.split('<div class="bgtiebox').some((x) => x.slice(0, x.indexOf('</summary>')).includes('tick only one')));
});
