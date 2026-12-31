// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.79.0: the bead work (web/member/beads.js, the same file on both sites) and the contribution progress picture that uses it.
// Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { beadCount, beadColour, clothBeads, clothCols, clothSvg, bandSvg, markSvg, candleSvg, helpedCalls, ownColour } from '../../web/member/beads.js';
import { progressPictureText } from '../../web/admin/cards.js';
import { helpedOf } from '../../supabase/functions/api/lib/pledge.js';
import { read as readDocs } from '../../supabase/functions/api/lib/reads.js';
import { env } from '../../supabase/functions/api/lib/core.js';
import { memDb } from './memdb.mjs';

const read = (p) => readFileSync(new URL(`../../web/${p}`, import.meta.url), 'utf8');

test('the same bead drawing on both sites, and both service workers keep it', () => {
  assert.strictEqual(read('admin/beads.js'), read('member/beads.js'), 'copy web/member/beads.js to web/admin/beads.js');
  for (const s of ['member', 'admin']) assert.match(read(`${s}/sw.js`), /const SHELL = \[[^\]]*'beads\.js'/);
  assert.match(read('member/sw.js'), /const SHELL = \[[^\]]*'quiet\.js'/);
});

test('one bead is one contribution: 200 beads is R15,000 at R75, whole beads only, rounded down, never more than full', () => {
  const at = (got, limit = 15000, each = 75) => beadCount(got, limit, each);
  assert.deepStrictEqual(at(0), { total: 200, filled: 0 });
  assert.deepStrictEqual(at(74.99), { total: 200, filled: 0 });
  assert.deepStrictEqual(at(75), { total: 200, filled: 1 });
  assert.deepStrictEqual(at(8550), { total: 200, filled: 114 });
  assert.deepStrictEqual(at(14999.99), { total: 200, filled: 199 });
  assert.deepStrictEqual(at(15000), { total: 200, filled: 200 });
  assert.deepStrictEqual(at(16275), { total: 200, filled: 200 });
  assert.deepStrictEqual(at(-75), { total: 200, filled: 0 });
  // Another limit or amount: full exactly at the limit, also when it does not divide.
  assert.deepStrictEqual(at(14999, 15000, 70), { total: 215, filled: 214 });
  assert.deepStrictEqual(at(15000, 15000, 70), { total: 215, filled: 215 });
  assert.deepStrictEqual(at(5000, 10000, 100), { total: 100, filled: 50 });
  assert.deepStrictEqual(at(0.30000000000000004, 0.3, 0.1), { total: 3, filled: 3 }, 'worked in cents');
  assert.deepStrictEqual(at(500, 0, 75), { total: 0, filled: 0 });
  assert.deepStrictEqual(at(500, 15000, 0), { total: 0, filled: 0 });
});

test('the cloth keeps the diamond pattern: the same every ten beads across, mirrored top to bottom, filled from the first', () => {
  const COLOURS = new Set(['n', 'b', 's', 'g', 'o']);
  for (let row = 0; row < 10; row += 1) {
    for (let col = 0; col < 20; col += 1) {
      assert.ok(COLOURS.has(beadColour(col, row)));
      assert.strictEqual(beadColour(col, row), beadColour((col + 10) % 20, row));
      assert.strictEqual(beadColour(col, row), beadColour(col, 9 - row));
      assert.strictEqual(beadColour(col, row), beadColour(col, row + 10));
    }
  }
  assert.strictEqual(Array.from({ length: 10 }, (_, c) => beadColour(c, 0)).join(''), 'nbsbnnbsbn');
  const all = clothBeads(200, 114);
  assert.deepStrictEqual([all.length, clothCols(200), Math.max(...all.map((b) => b.row)) + 1], [200, 20, 10]);
  assert.ok(all.every((b, i) => b.filled === i < 114), 'left to right, top to bottom');
  const svg = clothSvg(200, 114);
  assert.strictEqual((svg.match(/class="bd-e"/g) || []).length, 86);
  assert.strictEqual((svg.match(/class="bd-hl"/g) || []).length, 114);
});

test('the drawings are code only: no images, no colour codes, hidden from screen readers; the empty mark has no colours', () => {
  for (const s of [clothSvg(200, 3), bandSvg(), markSvg(), markSvg(true), candleSvg()]) {
    assert.match(s, /^<svg [^>]*aria-hidden="true"/);
    assert.doesNotMatch(s, /<image|href|#[0-9A-Fa-f]{6}/);
  }
  assert.strictEqual((markSvg().match(/<circle class="bd-[ngo]"/g) || []).length, 13);
  assert.strictEqual((markSvg(true).match(/bd-e/g) || []).length, 13);
  assert.strictEqual([0, 1, 2, 3, 4].map(ownColour).join(''), 'nbogn');
});

test('"Your own beads": one for each family helped, the server’s own count, never a stopped contribution', () => {
  const m = { calls: { 'L-0010': 'P-3', 'L-0002': 'credit', 'L-0009': 'P-1', 'L-0004': 'P-9', 'L-0005': '' }, callStops: [{ callId: 'L-0004' }] };
  assert.deepStrictEqual(helpedCalls(m), ['L-0002', 'L-0009', 'L-0010']);
  assert.strictEqual(helpedCalls(m).length, helpedOf(m));
  assert.deepStrictEqual(helpedCalls({}), []);
  // Never the member's own relative: the contribution marked `own` is left out.
  assert.deepStrictEqual(helpedCalls(m, [{ id: 'L-0009', own: true }, { id: 'L-0002' }]), ['L-0002', 'L-0010']);
  assert.deepStrictEqual(helpedCalls({ calls: { 'L-0009': 'P-1' } }, [{ id: 'L-0009', own: true }]), []);
});

test('the progress picture: the words, the amount as the app writes it, and no names or counts of who paid', () => {
  const d = { person: 'Gladys Sample', collected: 8550, limit: 15000, each: 75, due: '2026-12-28T10:05:00Z', id: 'L-0009' };
  const t = progressPictureText(d);
  assert.deepStrictEqual([t.title, t.sub, t.big, t.after], ['Every R75 adds a bead', 'For the late Gladys Sample', 'R8,550', 'collected so far']);
  assert.deepStrictEqual(t.beads, { total: 200, filled: 114 });
  assert.strictEqual(t.note, 'The beadwork is full at R15,000. The family receives what is collected, up to R15,000.');
  assert.match(t.due, /^Monday 28 December, \d\d:05$/);
  assert.deepStrictEqual(t.how, ['Type your BP number as the reference when you pay.', 'Then send your proof in the app (Pay) or to an admin.']);
  assert.deepStrictEqual(progressPictureText({ ...d, site: 'members.example' }).how.at(-1), 'members.example');
  assert.match(read('admin/pictures.js'), /each: c\.amount, site \}\)\);/);
  const full = progressPictureText({ ...d, collected: 16275 });
  assert.deepStrictEqual([full.title, full.big, full.after, full.due, full.how], ['Together we filled it', 'R15,000', 'for the family', '', []]);
  assert.deepStrictEqual(full.beads, { total: 200, filled: 200 });
  assert.strictEqual(full.note, 'Thank you to everyone who contributed. If you have not paid yet, please still pay.');
  assert.doesNotMatch(JSON.stringify([t, full]), /16,275|members|BP-\d|guarantee|payout|claim|cover|insurance|premium/i);
});

test('one bead detail on a screen: the own beads are on My details (2.123.0); every open contribution has its own cloth (2.81.1)', () => {
  const app = read('member/app.js');
  // 2.123.0: the own beads are on My details, nothing of them on Home
  assert.match(app, /const row = \$\('me-r-beads'\), html = ME && myAcct\(\) && HOME_SEEN === ME\.bp && !QUIET \? ownBeadsCard\(\) : '';/);
  assert.strictEqual((app.match(/ownBeadsCard\(/g) || []).length, 2, 'its own definition, and My details');
  assert.match(app, /const ids = myAcct\(\) && myAcct\(\)\.closedOk !== false \? helpedCalls\(ME, myAcct\(\)\.allCalls\) : \[\];/);
  const calls = read('admin/calls.js');
  assert.doesNotMatch(calls, /beaded/);
  assert.match(calls, /\(fig\[c\.id\] \|\| \{\}\)\.liable \|\| 0, c\.open && !c\.stopped\)/);
  // The same collected total as the card showed before, and as the picture is given.
  assert.match(calls, /clothBlock\(c, done \* c\.amount\)/);
  assert.match(calls, /data-got="\$\{done \* c\.amount\}"/);
});

test('a member is told which contribution is for their own family, and nothing about whose any other one is', async () => {
  env.db = memDb({ 'societies/demo': { name: 'Demo' },
    'societies/demo/calls/L-0001': { id: 'L-0001', person: 'Gladys Sample', bp: 'BP-0101', requestNo: 'C-0001', amount: 75, open: false },
    'societies/demo/calls/L-0002': { id: 'L-0002', person: 'Sipho Sample', bp: 'BP-0102', requestNo: 'C-0002', amount: 75, open: false } });
  const { docs } = await readDocs({ role: 'member', sid: 'demo', bp: 'BP-0101' }, { parent: 'societies/demo/calls' });
  const by = Object.fromEntries(docs.map((d) => [d.id, d.data]));
  assert.strictEqual(by['L-0001'].own, true);
  assert.ok(!('own' in by['L-0002']));
  for (const c of Object.values(by)) assert.ok(!('bp' in c) && !('requestNo' in c), 'still only the member fields');
});
