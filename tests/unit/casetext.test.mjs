// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.49.0: what a money check found, each as one closed line with the members it affects and its facts (moneycases.js on the server,
// web/admin/casetext.js on the page). Made-up records only.
import test from 'node:test';
import assert from 'node:assert';
import { caseIndex, caseOf, MAX_FACTS } from '../../supabase/functions/api/lib/moneycases.js';
import { caseView, affected, affectedHtml, casesHtml, bpsIn } from '../../web/admin/casetext.js';

const P = { payNo: 'P-0101', bp: 'BP-0101', amount: 150, status: 'confirmed', paidOn: '2026-12-01', items: ['L-0001'], name: 'Secret Name', cell: '0820000000' };
const M = { bp: 'BP-0102', name: 'Secret Name', cell: '0820000000', credit: 75, calls: { 'L-0001': 'paid' }, creditLog: [] };
const D = { payments: [{ ...P, no: 'P-0101' }], members: [M], entries: [], calls: [], lines: [], requests: [], other: [] };

test('a payment not seen in the bank: its member and its facts, never a name or a cellphone', () => {
  const c = caseOf('bank', 'P-0101 R150 paid 2026-12-01: confirmed but not seen in the bank', caseIndex(D));
  assert.deepStrictEqual(c.bps, ['BP-0101']);
  assert.ok(c.facts.length && c.facts.length <= MAX_FACTS);
  assert.doesNotMatch(JSON.stringify(c), /Secret|0820000000/);
});

test('one line: the BP number apart, then what it is about; open: what is wrong and the facts, with dates in words', () => {
  const v = caseView({ text: 'BP-0101 L-0007: marked paid on 2026-12-01, but nothing pays it', bps: ['BP-0101'], facts: [['Due', '2026-12-05']] });
  assert.deepStrictEqual([v.bps, v.head], [['BP-0101'], 'L-0007']);
  assert.match(v.why, /^Marked paid on .*1 Dec/);
  assert.match(v.facts[0][1], /5 Dec/);
});

test('a check saved before 2.49.0 has only the words: the BP numbers are read from them', () => {
  assert.deepStrictEqual(bpsIn('BP-0101 and BP-0102, BP-0101 again'), ['BP-0101', 'BP-0102']);
  assert.deepStrictEqual(caseView({ text: 'BP-0103: credit R20, its credit history adds up to R0' }).bps, ['BP-0103']);
});

test('a fix\'s own row: the member and the first two parts closed, every part inside', () => {
  const v = caseView({ text: 'BP-0101 · L-0001 · R75 · Evidence: P-0101' });
  assert.deepStrictEqual([v.bps, v.head, v.lines], [['BP-0101'], 'L-0001 · R75', ['L-0001', 'R75', 'Evidence: P-0101']]);
});

test('a long line is cut at a word and said in full inside; a record number is inside only', () => {
  const t = '4 money-out bank lines (R1192.90) not in the ledger yet: Fix the money, Money out', v = caseView({ text: t });
  assert.ok(v.head.length <= 45 && v.head.endsWith('…'), v.head);
  assert.strictEqual(v.why, '4 money-out bank lines (R1192.90) not in the ledger yet: Checks on all records, Money out not in the ledger', '2.91.2: today\'s page names');
  const f = caseView({ text: 'cost-1a2b3c4d · bank charges R42.90 · Evidence: 2 lines' });
  assert.strictEqual(f.head, 'bank charges R42.90 · Evidence: 2 lines');
  assert.strictEqual(f.lines[0], 'cost-1a2b3c4d');
});

test('members affected: counted once each; tap one to open the member; everything is escaped', () => {
  const list = [{ text: 'x', bps: ['BP-0102'], facts: [['a', 'b']] }, { text: 'y', bps: ['BP-0101', 'BP-0102'], facts: [['a', 'b']] }];
  assert.deepStrictEqual(affected(list), ['BP-0101', 'BP-0102']);
  const h = affectedHtml(affected(list));
  assert.match(h, /2 members affected/); assert.match(h, /data-bp="BP-0101"/);
  assert.match(affectedHtml(['BP-0101'], 3), /1 member affected so far/);
  assert.match(affectedHtml([]), /No member is affected/);
  const c = casesHtml([{ text: '<b>bad</b>: <i>', bps: ['BP-0101'], facts: [['<u>', '<s>']] }]);
  assert.doesNotMatch(c, /<b>bad|<i>|<u>|<s>/);
  assert.ok(!/<details[^>]* open/.test(c), 'closed at first');
});
