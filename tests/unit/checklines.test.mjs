// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.92.6, checks made simple: the nightly checks as a few lines on Checks (2.103.0: 16 checks, 8 lines) on all records (web/admin/checklines.js), the one line on To do
// and Money (nightcheck.js moneyLine), Claude's seen marks and other money as rows in Approvals (aprows.js), and "Reject (recorded
// twice)" gone. All data is invented.
import test from 'node:test';
import assert from 'node:assert';
import { yr } from './year.mjs';
import { readFileSync } from 'node:fs';
import { CHECKS } from '../../supabase/functions/api/lib/nightcheck.js';
import { LINES, QUIET, LINE_OF, lineKey, VERDICT, NOTE, WHAT_TO_DO, MAX_SHOWN, checkLines, fineWords, fineList, itemOf, lineText, wordCount, lateCheck } from '../../web/admin/checklines.js';
import { moneyLine, withLiveSides } from '../../web/admin/checklines.js';
import { bankSub } from '../../web/admin/moneytab.js';
import { allItems, placeOf, pageCounts } from '../../web/admin/aprows.js';
import { TOOLS, HIDDEN_TOOLS } from '../../web/admin/fixtext.js';
import { fmtWhen } from '../../web/admin/format.js';

const src = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const ok = (id) => ({ id, title: id, status: 'ok', count: 0, items: [] });
const bad = (id, more) => ({ id, title: id, status: 'fail', count: 1, items: ['x'], ...more });
const BANK = [{ text: 'P-0440 R150 paid 2026-11-22: probably on bank line L1a2b3c (R300, 2026-11-23): R150 of it is not used by P-0441. Look at the slips, then use Bank lines', bps: ['BP-0101'], facts: [['Payment', 'P-0440 · R150']] },
  { text: 'P-0401 R65 paid 2026-11-02: confirmed but not seen in the bank', bps: ['BP-0103'], facts: [['Payment', 'P-0401 · R65']] }];
/** 2.103.0: when the check ran, with the time, as the pages write it. */
const AT = fmtWhen('2026-12-21T02:00:00Z');
const night = (fails = {}) => ({ day: '2026-12-21', at: '2026-12-21T02:00:00Z', by: 'System', checks: CHECKS.map((c) => (fails[c.id] ? { ...bad(c.id), ...fails[c.id] } : ok(c.id))) });

test('every one of the 17 checks shows under exactly one line; 9 lines, 5 quiet checks', () => {
  assert.strictEqual(CHECKS.length, 17);
  assert.strictEqual(LINES.length, 9);
  assert.deepStrictEqual([...QUIET].sort(), ['boost', 'early', 'robotLines', 'stopped', 'twoOpen']);
  const shown = [...LINES.flatMap(([, ids]) => ids), ...QUIET];
  assert.deepStrictEqual([...shown].sort(), CHECKS.map((c) => c.id).sort(), 'each check once');
  assert.deepStrictEqual(LINES.find(([id]) => id === 'paidMarks')[1], ['calls', 'fee', 'collected']);
  assert.deepStrictEqual(LINES.find(([id]) => id === 'family')[1], ['paidOut', 'parts']);
  assert.strictEqual(lineKey('calls'), 'c-paidMarks', 'an old link to a check opens its line');
  assert.strictEqual(lineKey('twoOpen'), 'c-twoOpen');
  for (const c of CHECKS) assert.ok(LINE_OF[c.id], c.id);
});

test('the words: a verdict of 8 words or fewer; one grey line of 15 words or fewer; what to do in full for every check', () => {
  for (const [id, v] of Object.entries(VERDICT)) assert.ok(wordCount(v) <= 8, `${id}: ${v}`);
  for (const [id, n] of Object.entries(NOTE)) assert.ok(wordCount(n) <= 11, `${id}: ${n} (11, so "N more not shown." keeps it within 15)`);
  for (const c of CHECKS) assert.ok(WHAT_TO_DO[c.id], c.id);
  const avoid = /\bbooks\b|Nightly check page|More, Super admin|at the top of this page/i;
  for (const t of [...Object.values(VERDICT), ...Object.values(NOTE), ...Object.values(WHAT_TO_DO)]) assert.doesNotMatch(t, avoid, t);
  const k = checkLines(night({ bank: { count: 60, cases: Array.from({ length: 50 }, () => BANK[1]) } }));
  assert.strictEqual(k.bad[0].items.length, MAX_SHOWN);
  assert.strictEqual(k.bad[0].note, '40 more not shown. Not in the bank? Undoing it needs a second admin.');
  assert.ok(wordCount(k.bad[0].note) <= 15);
});

test('all fine: no line to fix, one closed line "17 of 17 fine", the quiet checks named there', () => {
  const k = checkLines(night());
  assert.deepStrictEqual([k.bad.length, k.passed, k.total, fineWords(k)], [0, 17, 17, '17 of 17 fine']);
  assert.strictEqual(k.lines.length, 9, 'the quiet checks are not lines when they pass');
  assert.deepStrictEqual(fineList(k).slice(2, 4), ['Paid marks have money (3 checks)', 'Family payments add up (2 checks)']);
  assert.match(fineList(k).at(-1), /^5 quiet checks: /);
  const l = moneyLine(night());
  assert.deepStrictEqual([l.red, l.text, l.go, l.count], [false, `17 of 17 fine (${AT})`, 'fixmoney', 0]);
});

test('example A: confirmed payments with no bank line, R215; each thing its own button, facts behind Facts; "Find them" opens the statement', () => {
  const k = checkLines(night({ bank: { count: 2, items: BANK.map((c) => c.text), cases: BANK } }));
  const l = k.bad[0];
  assert.deepStrictEqual([l.id, l.verdict, l.count, l.amount, l.go], ['bank', 'Confirmed, but no bank line', 2, 215, { label: 'Find them', go: 'bankgap', tab: 'find' }]);
  assert.deepStrictEqual(l.items.map((x) => [x.head, x.go.label]), [[`BP-0101 · P-0440 R150 paid Sun, 22 Nov${yr(2026)}`, 'Open the statement'], [`BP-0103 · P-0401 R65 paid Mon, 2 Nov${yr(2026)}`, 'Open BP-0103']]);
  assert.deepStrictEqual(l.items[1].facts, [['Payment', 'P-0401 · R65']]);
  assert.ok(l.items[0].facts.some(([f]) => f === 'Found'), 'the whole text is kept, behind Facts, when the line is cut');
  assert.strictEqual(lineText(l), 'Confirmed, but no bank line · R215');
  const m = moneyLine(night({ bank: { count: 2, cases: BANK } }));
  assert.deepStrictEqual([m.red, m.go, m.tab, m.count, m.serious], [true, 'fixmoney', 'c-bank', 1, false], "To do's line opens Checks at the failing line");
});

test('example B: "Bank +R215.00, app +R1,407.90"; the money-out line lands on Write them down', () => {
  const st = { count: 2, gap: -119290, sides: { bankMore: 21500, appMore: 140790, explained: 0 }, items: ['2026-11-03 to 2026-12-20: The bank has R215.00 more, the app has R1,407.90 more. The bank went up R3500, the ledger up R4692.90.', '4 money-out bank lines (R1192.90) not in the ledger yet: Fix the money, Money out'] };
  const l = checkLines(night({ statement: st })).bad[0];
  assert.deepStrictEqual([l.verdict, lineText(l), l.go.label], ['Bank +R215.00, app +R1,407.90', l.verdict, 'Open Bank and app']);
  assert.ok(wordCount(l.verdict) <= 8);
  assert.deepStrictEqual(l.items.map((x) => x.go.label), ['Open Bank and app', 'Write them down']);
  assert.deepStrictEqual(l.items[1].go, { label: 'Write them down', to: 't-moneyOut' });
  assert.strictEqual(l.items[1].sub, '', 'a direction in words is never a line: the button lands there');
  const m = moneyLine(night({ statement: st }));
  assert.deepStrictEqual([m.text, m.sides, m.gapTo, m.at], [`${l.verdict} (${AT})`, l.verdict, `Sun, 20 Dec${yr(2026)}`, AT]);
  // R1,000 each way is R0 apart: both sides are said, never "R0.00". Both within R50 and still red: the explained lines.
  const say = (x) => checkLines(night({ statement: { ...st, ...x } })).bad[0].verdict;
  assert.strictEqual(say({ gap: 0, sides: { bankMore: 100000, appMore: 100000, explained: 0 } }), 'Bank +R1,000.00, app +R1,000.00');
  assert.strictEqual(say({ gap: 29000, sides: { bankMore: 0, appMore: 0, explained: 29000 } }), 'Bank and app R290.00 apart, all explained');
  // A check saved before 2.103.0, or a statement with no saved lines: no old net on the rows.
  const old = moneyLine(night({ statement: { ...st, sides: undefined } }));
  assert.deepStrictEqual([old.text, old.sides], [`Bank and ledger apart (${AT})`, undefined]);
});

test('2.106.0: Checks and Money say the two sides as they are now, the same as the page; the line stays until the check runs again', () => {
  const st = { count: 1, gap: -119290, sides: { bankMore: 21500, appMore: 140790, explained: 0 }, items: ['2026-11-03 to 2026-12-20: The bank has R215.00 more.'] }, c = night({ statement: st }), was = structuredClone(c);
  const live = (bankMore, appMore, apart = bankMore - appMore) => ({ id: 'x', from: '2026-12-01', to: '2026-12-20', bankMore, appMore, apart }), said = (l) => moneyLine(withLiveSides(c, l)).text;
  assert.strictEqual(said(live(30000, 45000)), 'Bank +R300.00, app +R450.00', 'no time of the night on numbers of now');
  assert.strictEqual(bankSub(moneyLine(withLiveSides(c, live(30000, 45000))), 0, live(30000, 45000)), `Bank +R300.00, app +R450.00 (statement to Sun, 20 Dec${yr(2026)})`);
  assert.strictEqual(said(live(5000, 0)), 'Bank and app balanced now');
  assert.strictEqual(said(live(0, 0, 29000)), 'Bank and app R290.00 apart, all explained');
  assert.strictEqual(checkLines(withLiveSides(c, live(0, 0))).bad.length, 1, 'still on the list');
  assert.deepStrictEqual([c, withLiveSides(c, null), withLiveSides(null, live(1, 1))], [was, c, null], 'the check itself is never changed');
  const fine = night(); assert.deepStrictEqual(withLiveSides(fine, live(90000, 0)), fine, 'only a line that failed says numbers');
});

test('2.103.0: a change outside the app and a missed backup are lines of their own, with a red badge on To do', () => {
  const night1 = night({ outside: { count: 2, items: ['Changed 2026-12-20 at 14:05: record members/BP-0101', 'Deleted 2026-12-20 at 14:06: record fixes/F-0001'] } }), l = checkLines(night1).bad[0];
  assert.deepStrictEqual([l.id, l.verdict, l.note, l.count], ['outside', 'Changed outside the app', 'Ask who made this change and why.', 2]);
  assert.deepStrictEqual([moneyLine(night1).serious, moneyLine(night1).tab], [true, 'c-outside']);
  const b = night({ backup: { items: ['No backup since 2026-12-19 at 02:14'] } });
  assert.deepStrictEqual([checkLines(b).bad[0].verdict, moneyLine(b).serious, moneyLine(b).text], ['No backup last night', true, `No backup last night (${AT})`]);
});

test('example D and the groups: one member opens that member; paid marks and family payments group their checks; quiet checks only when they fail', () => {
  const credit = { cases: [{ text: 'BP-0102: credit R150, its credit history adds up to R75', bps: ['BP-0102'], facts: [['Credit now', 'R150']] }] };
  const k = checkLines(night({ credit, fee: {}, collected: { count: 2 }, parts: {}, early: {} }));
  assert.deepStrictEqual(k.bad.map((l) => [l.id, l.count]), [['credit', 1], ['paidMarks', 3], ['family', 1], ['early', 1]]);
  assert.deepStrictEqual(k.bad[0].go, { label: 'Open BP-0102', bp: 'BP-0102' });
  assert.strictEqual(k.bad[0].items[0].head, 'BP-0102 · Credit R150, its credit history adds up to R75');
  assert.deepStrictEqual(k.bad[1].go, { label: 'See the 3', open: true }, 'several things: the button opens the line');
  assert.strictEqual(k.bad[2].note, NOTE.parts, 'only part payments failed: the recount in Other tools');
  assert.deepStrictEqual([k.passed, k.total, fineWords(k)], [12, 17, '12 of 17 fine']);
  const m = moneyLine(night({ credit }));
  assert.ok(m.serious, 'credit stays a serious check (red badge)');
  assert.strictEqual(moneyLine(night({ credit, early: {} })).text, `2 things to look at (${AT})`);
  const un = checkLines({ checks: [ok('ledger'), { id: 'bank', title: 'Confirmed payments seen in the bank', status: 'unchecked', count: 0, items: [] }] });
  assert.deepStrictEqual([un.unchecked, un.bad.length], [['Confirmed payments seen in the bank'], 0]);
  assert.strictEqual(moneyLine({ checks: un.lines.flatMap((l) => l.checks) }).red, true, 'a check that could not run is said');
  assert.deepStrictEqual(itemOf('robotLines', { text: 'Lab12: R75 · reason' }).go, { label: 'Open Totals and Excel', go: 'reconcile' });
});

test('the page: usedLine and holdChain rows hidden (the server keeps them); the Nightly check page and Other tools folded in; old names kept', () => {
  assert.deepStrictEqual([...HIDDEN_TOOLS], ['usedLine', 'holdChain']);
  for (const id of HIDDEN_TOOLS) assert.ok(TOOLS.some((t) => t[0] === id), `${id} stays a fix the server knows`);
  const app = src('supabase/functions/api/lib/app.js');
  for (const fnName of ['adminUsedLineRepair', 'adminHoldChainRepair', 'adminMoneyCheck', 'adminRebuildRoster', 'adminRunHoldCheck', 'adminRecountParts', 'adminCreditHistory']) assert.match(app, new RegExp(`\\b${fnName}\\b`), fnName);
  const fm = src('web/admin/fixmoney.js');
  for (const call of ['adminRebuildRoster', 'adminRunHoldCheck', 'adminRecountParts', 'adminCreditHistory']) assert.ok(fm.includes(`'${call}'`), call);
  assert.match(src('web/admin/sw.js'), /'checklines\.js'/);
});

test("Approvals: Claude's seen marks (two admins) and other money waiting (a different admin) are rows; counted with the rest", () => {
  const seen = [{ x: { no: 'P-0452', bp: 'BP-0108', amount: 75, step: 'accept' }, i: 0 }];
  const others = [{ x: { no: 'M-0003', dir: 'out', amount: 40, reason: 'Bank charges' }, i: 0, mine: false }, { x: { no: 'M-0004', dir: 'in', amount: 120, reason: 'Printing' }, i: 1, mine: true }];
  const items = allItems([], { seen, others });
  assert.deepStrictEqual(items.map((x) => [x.key, x.src, x.tab, x.sec, x.title, x.amount]), [
    ['seen:P-0452', 'seen', 'me', 'records', 'Claude saw it in the bank', 75],
    ['other:M-0003', 'other', 'me', 'money', 'Money out to confirm', 40],
    ['other:M-0004', 'other', 'others', 'money', 'Money in to confirm', 120]]);
  assert.strictEqual(items[1].code, 'M-0003 · Bank charges');
  assert.deepStrictEqual(pageCounts([], { seen, others }, [], [], { email: 'a@x' }), { me: 2, others: 1 }, "To do's and Money's one number count them");
  seen[0].x.done = true;
  assert.deepStrictEqual(pageCounts([], { seen, others }, [], [], { email: 'a@x' }), { me: 1, others: 1 }, 'decided: not counted');
  assert.deepStrictEqual([placeOf('seen'), placeOf('othermoney')], [['me', 'records'], ['me', 'money']]);
  // 2.92.6 (the owner, 26 Dec 2026: Claude's seen marks need a second admin): never in One admin is enough; who cannot take the next step
  // finds it under With others.
  assert.deepStrictEqual(allItems([], { seen: [{ x: { no: 'P-0453', amount: 75, step: 'confirm', mine: true }, i: 0, mine: true }] }).map((x) => [x.tab, x.sec]), [['others', 'records']]);
  // The ledger keeps a link; its Confirm and Reject moved (the rules are the server's, unchanged).
  const more = src('web/admin/more.js'), ap = src('web/admin/approvals.js');
  assert.doesNotMatch(more, /data-oc=|data-or=/);
  assert.match(more, /data-go="inbox" data-tab="othermoney">Confirm or reject in Approvals</);
  assert.match(ap, /run\('adminOtherDecide', \{ no, decision: 'confirmed' \}/);
  assert.match(ap, /reasons: 'notOther', ok: 'Reject', danger: true/);
  assert.match(ap, /seenDecide\(b\.dataset\.apseen, yes, yes \? b\.dataset\.step : ''\)/);
  assert.match(ap, /accept: 'Accept: seen in the bank', confirm: 'Confirm: seen in the bank'/);
});

test('Reject (recorded twice) is gone from the page: Correct and Undo in the ledger stay', () => {
  const bf = src('web/admin/bankfix.js'), acts = src('web/admin/bankacts.js');
  assert.doesNotMatch(bf + acts, /data-bgreject/);
  assert.match(bf, /data-bgcorrect="\$\{code\}">Correct</);
  assert.match(bf, /data-go="ledger">Undo it in the ledger</);
  assert.doesNotMatch(src('web/admin/reasons.js'), /otherCorrect:/);
});

test('2.92.9 (the review of #364): the bank check says the buttons Approvals has: Accept and Confirm on a confirmed payment, Yes on one waiting', () => {
  assert.match(WHAT_TO_DO.bank, /one full admin taps Accept and a different full admin taps Confirm/);
  assert.match(WHAT_TO_DO.bank, /still waiting for a check, tap Yes/);
  assert.doesNotMatch(WHAT_TO_DO.bank, /Yes, seen in the bank/);
});

test('2.127.0: bank and app apart but explained is fine, with the amount; lines not saved say so', () => {
  const c = night(), st = c.checks.find((x) => x.id === 'statement');
  const words = (x) => { Object.assign(st, x); return fineList(checkLines(c)).find((t) => t.startsWith('Bank and ledger agree')); };
  assert.strictEqual(words({ gap: 500, sides: { bankMore: 0, appMore: 0, explained: 500 } }), 'Bank and ledger agree');
  assert.strictEqual(words({ gap: 29000, sides: { bankMore: 0, appMore: 0, explained: 29000 } }), 'Bank and ledger agree: each side is R50 or less, R290.00 is explained');
  const red = night({ statement: { count: 1, gap: 33000, unsaved: true, sides: { bankMore: 4000, appMore: 0, explained: 29000 }, items: ['x'] } });
  assert.strictEqual(checkLines(red).bad[0].verdict, 'Bank lines not all saved');
});

test('2.127.0: the nightly check is late after 36 hours, never before, and not when it has never run', () => {
  const now = Date.parse('2026-12-23T12:00:00Z'), at = (h) => ({ at: new Date(now - h * 36e5).toISOString() });
  assert.deepStrictEqual([0, 24, 36].map((h) => lateCheck(at(h), now)), ['', '', '']);
  assert.deepStrictEqual([37, 50, 72].map((h) => lateCheck(at(h), now)), ['Last nightly check: 37 hours ago', 'Last nightly check: 2 days ago', 'Last nightly check: 3 days ago']);
  assert.deepStrictEqual([lateCheck(null, now), lateCheck({}, now)], ['', '']);
});

test('2.127.0: To do shows a late check in red to full admins only, also when nothing failed; a check that could not be read says nothing', async () => {
  const src = readFileSync(new URL('../../web/admin/nightcheck.js', import.meta.url), 'utf8').replace(/^import [^\n]*\n/gm, '').replace(/^export \{[^\n]*\n/gm, '');
  const lib = new URL('../../web/admin/checklines.js', import.meta.url).href;
  const page = await import(`data:text/javascript,${encodeURIComponent(`import { moneyLine, withLiveSides, lateCheck } from '${lib}';\nexport const T = { full: true }; export const S = {}; const full = () => T.full, esc = (x) => String(x), beadIcon = () => '', run = async () => ({}), toast = () => {};\n${src}`)}`);
  const show = (check, more = {}) => { page.S.moneyCheck = { check, at: Date.now(), ...more }; return page.moneyLineHtml(); };
  const old = { ...night(), at: new Date(Date.now() - 60 * 36e5).toISOString() };
  assert.match(show(old), /data-go="fixmoney"[^]*Last nightly check: 2 days ago[^]*badge red/);
  assert.strictEqual(show({ ...night(), at: new Date().toISOString() }), '');
  assert.strictEqual((show({ ...night({ bank: { count: 2, cases: BANK } }), at: old.at }).match(/class="mcline"/g) || []).length, 2, 'what failed is still there as well');
  assert.strictEqual(show(old, { failedToLoad: true }), '');
  page.T.full = false;
  assert.strictEqual(show(old), '');
});
