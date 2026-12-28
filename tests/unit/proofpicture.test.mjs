// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.55.3: tools/money/proof.py (the proof pictures from the bank statement) says how each contribution stands. One that was paid from
// money paid ahead (member.calls 'credit') read "not paid yet". Made-up numbers only.
import test from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../../tools/money/', import.meta.url));
const state = (...a) => {
  const r = spawnSync('python3', ['-I', '-B', '-c', 'import sys, json; sys.path.insert(0, sys.argv[1]); import proof; print(proof.claim_state(*json.loads(sys.argv[2])))', dir, JSON.stringify(a)], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || String(r.error));
  return r.stdout.trim();
};

test('the proof picture: paid, paid from money paid ahead, this payment, still owed, not paid yet', () => {
  assert.strictEqual(state('paid', 'L-0001', [], []), 'paid');
  assert.strictEqual(state('credit', 'L-0001', [], []), 'paid from money paid ahead');
  assert.strictEqual(state(null, 'L-0002', ['L-0002'], ['L-0002']), 'this payment');
  assert.strictEqual(state(null, 'L-0003', ['L-0002'], ['L-0002', 'L-0003']), 'still owed');
  assert.strictEqual(state(null, 'L-0004', ['L-0002'], ['L-0002']), 'not paid yet');
});

// The owner, 28 Dec 2026: the picture never shows the account's balance or another person's bank line.
test('the proof picture shows the one bank line: not the balance, not the rows above and below', () => {
  const py = `import sys; sys.path.insert(0, sys.argv[1]); import proof, datetime as dt
row = lambda y, d, name, amt, bal: [(40, y, 90, y + 8, d), (100, y, 160, y + 8, name), (400, y, 430, y + 8, amt), (520, y, 530, y + 8, bal[0]), (532, y, 560, y + 8, bal[1])]
page = row(100, '01/12/2026', 'Above', '75.00', ('1', '075.00')) + row(112, '02/12/2026', 'Mine', '65.00', ('1', '140.00')) + row(124, '02/12/2026', 'Below', '150.00', ('1', '290.00'))
p, y0, y1, bx, nxt = proof.find_row([page], {'date': dt.date(2026, 12, 2), 'bal': 1140.0})
a, b = proof.crop_box(y0, y1, nxt)
print(p, bx, nxt, [w[4] for w in page if w[3] > a and w[1] < b and w[2] < bx])
print(proof.crop_box(700, 708, None))`;
  const r = spawnSync('python3', ['-I', '-B', '-c', py, dir], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || String(r.error));
  assert.deepStrictEqual(r.stdout.trim().split('\n'), ["1 520 124 ['02/12/2026', 'Mine', '65.00']", '(696, 722)']);
});

test('a member never receives the picture of a payment, or where it is kept', () => {
  const src = readFileSync(new URL('../../supabase/functions/api/lib/reads.js', import.meta.url), 'utf8');
  const fields = JSON.parse(src.match(/const MEMBER_PAY_FIELDS = (\[[^\]]*\])/)[1].replace(/'/g, '"'));
  for (const k of ['file', 'fileHash', 'driveUrl', 'archived', 'oldProofs', 'undoProof', 'from', 'doubles', 'proofAddedBy', 'newPicture', 'pictureSwapped', 'bankPicture']) assert.ok(!fields.includes(k), k);
  const fn = src.slice(src.indexOf('function memberPayment('), src.indexOf('export function memberCreditLine'));
  assert.doesNotMatch(fn, /data\.(?:file|fileHash|driveUrl|archived|oldProofs|undoProof|from|newPicture|pictureSwapped|bankPicture)\b/);
  const link = readFileSync(new URL('../../supabase/functions/api/lib/adminmembers.js', import.meta.url), 'utf8');
  assert.match(link, /asAdmin\(req, sid, \{ full: isPay \}\)/); // the link to a slip: full admins only
});

test('the proof picture: the foot of the row above is painted out, and this row keeps the tops of its letters', () => {
  const py = `import sys; sys.path.insert(0, sys.argv[1]); import proof
from PIL import Image, ImageDraw
img = Image.new('RGB', (60, 30), (244, 244, 244)); d = ImageDraw.Draw(img)
d.rectangle((5, 0, 40, 2), fill=(0, 0, 0)); d.rectangle((5, 6, 40, 20), fill=(0, 0, 0))
print(proof.clear_above(img, 12), proof.clear_above(img, 1))`;
  const r = spawnSync('python3', ['-I', '-B', '-c', py, dir], { encoding: 'utf8' });
  if (/No module named 'PIL'/.test(r.stderr)) return; // the picture tools are not on every computer
  assert.strictEqual(r.status, 0, r.stderr || String(r.error));
  assert.strictEqual(r.stdout.trim(), '5 -1'); // between the two rows; nothing free above: nothing painted
});
