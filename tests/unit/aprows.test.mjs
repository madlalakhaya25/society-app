// 2.91.0: the one Approvals page (web/admin/aprows.js, approvals.js): one row for each record, in the right part, and a family payment
// that is only ever a door to Families to pay, where two people approve it (the owner, 26 Dec 2026). Invented data.
import { test } from 'node:test';
import assert from 'node:assert';
import { readFileSync, readdirSync } from 'node:fs';
import * as ap from '../../web/admin/aprows.js';
import { isFamilyFix } from '../../web/admin/adminux.js';
import { TODO_PARTS, todoTab } from '../../web/admin/adminnav.js';
import { TWO_ADMIN_FIXES } from '../../supabase/functions/api/lib/fixes.js';
import { RETIRED_KINDS } from '../../supabase/functions/api/lib/proposals.js';

const src = (f) => readFileSync(new URL('../../web/admin/' + f, import.meta.url), 'utf8');
const LIB = new URL('../../supabase/functions/api/lib/', import.meta.url);
const row = (o) => ({ key: 'prop:Q-0001', group: 'prop', kind: 'setAmount', changes: 'money', no: 'Q-0001', bps: ['BP-0101'], amount: 25, what: 'Q-0001 P-0101 BP-0101 from R100 to R75', state: 'confirm', tick: 'confirm', ...o });
const fix = (o) => ({ x: { no: 'F-0101', kind: 'moveLine', summary: 'P-0101 to P-0102', askedByEmail: 'a@example.test', ...o }, i: 0, mine: false });
const APPROVERS = [{ email: 'a@example.test', name: 'A' }, { email: 'b@example.test', name: 'B' }];
const A = { email: 'a@example.test' }, B = { email: 'b@example.test' };
const req = (payout, o = {}) => ({ no: 'C-0101', person: 'test person', status: 'approved', payout: { amount: 1150, version: 1, preparedBy: 'A', preparedByEmail: 'a@example.test', preparedAt: 1, approvals: [], ...payout }, ...o });

test('every kind Claude may propose, and every fix that needs a second admin, has a title in plain words', () => {
  const kinds = readdirSync(LIB).flatMap((f) => [...readFileSync(new URL(f, LIB), 'utf8').matchAll(/registerKind\('(\w+)'/g)].map((m) => m[1]));
  assert.ok(kinds.length >= 9, kinds.join()); // 2.91.7: three kinds retired
  // 2.91.7: a retired kind keeps its title, so an old row would still read.
  for (const k of [...kinds, ...Object.keys(RETIRED_KINDS)]) assert.doesNotMatch(ap.rowTitle(row({ kind: k, what: 'Q-0009 as the server wrote it' })), /Q-0009|undefined/, k);
  for (const k of TWO_ADMIN_FIXES) assert.notStrictEqual(ap.fixTitle({ kind: k }), 'A fix', k);
  assert.strictEqual(ap.rowTitle(row({})), 'Wrong amount: R100 to R75');
  assert.strictEqual(ap.rowTitle(row({ kind: 'notKnownYet', what: 'Q-0009 as the server wrote it' })), 'Q-0009 as the server wrote it', 'never a blank row');
});

test('money and records are never in one section, and one admin is enough only where the server says so', () => {
  assert.strictEqual(ap.rowSection(row({})), 'money');
  assert.strictEqual(ap.rowSection(row({ changes: 'records', kind: 'moveToLine' })), 'records');
  assert.deepStrictEqual(ap.SECTIONS.map(([k]) => k), ['family', 'money', 'records', 'one']);
  const items = ap.allItems([row({}), row({ key: 'prop:Q-0002', no: 'Q-0002', changes: 'records' })], { fixes: [fix({})], old: [], cells: [], credits: [{ x: { no: 'K-0001', bp: 'BP-0103', amount: 65 }, i: 0 }], extra: [], payers: 0 });
  const secOf = Object.fromEntries(items.map((x) => [x.code || x.key, x.sec]));
  assert.strictEqual(new Set(items.map((x) => x.key)).size, items.length, 'no record twice');
  for (const x of items) if (x.src === 'credit') assert.strictEqual(x.sec, 'one'); else if (x.src === 'fix') assert.notStrictEqual(x.sec, 'one', JSON.stringify(secOf));
});

test('a record in the inbox and on To do is one row', () => {
  const both = ap.allItems([row({ key: 'fix:F-0101', group: 'fix', fixKind: 'moveLine', no: 'F-0101' })], { fixes: [fix({})], old: [], cells: [], credits: [], extra: [], payers: 0 });
  assert.strictEqual(both.length, 1);
  assert.strictEqual(both[0].tab, 'me', 'To do lets this admin decide it');
});

test('the old names open the right part', () => {
  assert.deepStrictEqual(['second', 'confirm', 'others', undefined].map((n) => ap.placeOf(n)[0]), ['me', 'me', 'others', 'me']);
  assert.strictEqual(ap.placeOf('confirm')[1], 'one');
  const app = src('app.js');
  // Every old list of the two groups opens here for a full admin (navTo asks todoTab); a limited admin never gets the page.
  assert.match(app, /const list = v === 'todo' && tab \? todoTab\(tab, full\(\)\) : \{\};\n\s+if \(\['second', 'confirm'\]\.includes\(list\.tab\)\)/);
  for (const [part, group] of TODO_PARTS.filter((x) => ['second', 'confirm'].includes(x[1]))) {
    assert.strictEqual(ap.placeOf(part)[0], 'me', part);
    if (part !== 'fixes') assert.ok(ap.SECTIONS.some(([k]) => k === ap.placeOf(part)[1]), `${part} opens at its section`);
    assert.strictEqual(todoTab(part, true).tab, group);
    assert.strictEqual(todoTab(part, false).tab, '');
  }
  assert.match(app, /if \(v === 'inbox'\) return approvalsView\(\);/);
});

test('a family payment is a door only: never a tick, a bulk button or an approval here', () => {
  const doors = ap.familyDoors([req({}), req({ approvals: [{ email: 'a@example.test', name: 'A', version: 1, at: 1 }] }, { no: 'C-0102' })], APPROVERS, B);
  assert.deepStrictEqual(doors.map((d) => [d.no, d.got, d.need, d.me]), [['C-0101', 0, 2, true], ['C-0102', 1, 2, true]]);
  assert.deepStrictEqual(ap.familyDoors([req({ approvals: [{ email: 'a@example.test', name: 'A', version: 1, at: 1 }] })], APPROVERS, A).map((d) => d.me), [false], 'one admin never gives both');
  for (const d of doors) {
    const html = ap.doorHtml(d);
    assert.match(html, /data-go="topay" data-open="C-010\d"/);
    assert.match(html, /\d of 2 approved/, 'two people, always');
    assert.doesNotMatch(html, /type="checkbox"|data-aptick|data-apone|data-fix|data-pa-|>Approve/);
    assert.strictEqual((html.match(/<button/g) || []).length, 1);
  }
  // It is never one of the rows that can be ticked, not even when it is asked as a fix ("pay more than the bank shows").
  const over = fix({ kind: 'overBanked', no: 'F-0102', key: 'C-0101', summary: 'C-0101: pay more than the bank shows' });
  assert.ok(isFamilyFix(over.x));
  const items = ap.allItems([row({ key: 'fix:F-0102', group: 'fix', fixKind: 'overBanked', no: 'F-0102' })], { fixes: [over], old: [], cells: [], credits: [], extra: [], payers: 0 });
  assert.deepStrictEqual(items, [], 'no row for it');
  const inInbox = row({ key: 'fix:F-0102', group: 'fix', fixKind: 'overBanked', no: 'F-0102', what: 'F-0102 C-0101: pay more' });
  assert.strictEqual(ap.familyDoors([], APPROVERS, B, ap.familyFixes([inInbox], [over])).length, 1, 'in both lists: one door');
  assert.strictEqual(ap.familyDoors([], APPROVERS, B, ap.familyFixes([inInbox], []))[0].no, 'C-0101', 'in the inbox only: still a door, never lost');
  const [d] = ap.familyDoors([], APPROVERS, B, ap.familyFixes([], [over]));
  assert.strictEqual(d.fix, 'F-0102');
  assert.match(ap.doorHtml(d), /data-go="topay"/);
  // The page asks the server for nothing about a payout, and Families to pay keeps the card.
  assert.doesNotMatch(src('approvals.js'), /adminPayout(Approve|Decide|Save)|adminApprovePayout/);
  assert.match(src('todo.js'), /isFamilyFix\(f\.x\)/);
});

test('who may accept or confirm is read from the server, not worked out here', () => {
  for (const f of ['approvals.js', 'aprows.js']) assert.doesNotMatch(src(f), /acceptedBy(Email)?\s*[!=]==|superAdmin\(\)\s*&&\s*.*(confirm|accept)/i, f);
});

test('the counts on the tabs leave out what is done', () => {
  const items = [{ tab: 'me', src: 'row' }, { tab: 'me', src: 'row', done: true }, { tab: 'me', src: 'payers', n: 3 }, { tab: 'others', src: 'row' }];
  assert.deepStrictEqual(ap.tabCounts(items, [{ me: true }, { me: false }]), { me: 5, others: 2 });
});

test('the row on the ledger and Record a payment writes its words safely', () => {
  const h = ap.moneyRow({ title: 'Payment <b>', amount: '+R75', sub: 'P-0101 · "x"', cls: 'ok' });
  assert.match(h, /Payment &lt;b&gt;/); assert.match(h, /amt ok">\+R75/); assert.doesNotMatch(h, /<b>"|"x"/);
});

test('2.91.0 review: the approvals rows never restyle the Add people form (members.js uses .aprow for its cards)', () => {
  const css = src('style.css'), block = css.slice(css.indexOf('/* ---- approvals: start'), css.indexOf('/* ---- approvals: end'));
  assert.ok(block.length > 100, 'the approvals block is there');
  assert.ok(!/\.aprow\b/.test(block), 'the approvals block styles .apline, never .aprow');
  assert.match(src('members.js'), /className = 'card aprow'/);
  assert.ok(!/class="[^"]*\baprow\b/.test(src('approvals.js') + src('aprows.js')), 'the approvals rows are .apline');
});

test('2.92.9 (the review of #364): a seen mark with others says the real reason on its row, the same words as its panel', () => {
  const seen = (x) => ap.allItems([], { seen: [{ x: { no: 'P-0101', bp: 'BP-0101', amount: 75, step: 'confirm', ...x }, mine: !!x.block }] }).find((it) => it.src === 'seen');
  for (const block of ["You accepted Claude's mark on P-0101. A different full admin must confirm it.",
    'Claude works for you, so you can accept its marks but never confirm them. A different full admin confirms P-0101.',
    'P-0101 is about your own membership. A different admin must deal with it.']) {
    const it = seen({ block });
    assert.strictEqual(it.tab, 'others');
    assert.strictEqual(ap.othersChip(it), block);
  }
  // Other money this admin recorded keeps its words.
  const other = ap.allItems([], { others: [{ x: { no: 'M-0101', dir: 'out', amount: 40, reason: 'Bank charges' }, mine: true }] }).find((it) => it.src === 'other');
  assert.strictEqual(ap.othersChip(other), 'Asked by you · waiting for a second admin');
  assert.match(src('approvals.js'), /it\.tab === 'others' \? `<span class="apchip wait">\$\{esc\(othersChip\(it\)\)\}<\/span>`/, 'the row uses it, escaped');
});
