// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.111.0, new statement pictures: Claude sends a new picture for one it made itself (adminNewPicture), and a super admin swaps it in and
// deletes the old file (adminSwapPictures). Only the picture may change. Checked with the server's own code and the small in-memory store
// (memdb.mjs, with the guard of a closed month). Every name, number and amount is invented.
import test from 'node:test';
import assert from 'node:assert';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { adminNewPicture, adminSwapPictures, isPicturePath, toolPicture, SWAP_MAX } from '../../supabase/functions/api/lib/adminnewpics.js';
import { confirmBlock } from '../../supabase/functions/api/lib/claim.js';
import { bankPictureOnly, wantsSlip } from '../../supabase/functions/api/lib/slipmatch.js';
import { recentFiles } from '../../supabase/functions/api/lib/slipstore.js';
import { read } from '../../supabase/functions/api/lib/reads.js';
import { ROBOT_EMAIL } from '../../supabase/functions/api/lib/robot.js';

const SID = 'demo', S = `societies/${SID}`, T = 1796000000000, copy = (x) => structuredClone(x);
const path = (no, bp = 'BP-0001', what = `proof-${T}`, ext = 'png') => `${S}/payments/${no}/${no} ${bp} ${what}.${ext}`;
const as = (who, data) => ({ auth: { uid: who, token: { email: `${who}@test.local`, email_verified: true } }, data: { sid: SID, ...data } });
const claude = (data) => ({ auth: { uid: 'robot', token: { robot: true, email: ROBOT_EMAIL, email_verified: true } }, data: { sid: SID, ...data } });
const adm = (n, extra) => ({ name: `Admin ${n}`, email: `${n}@test.local`, role: 'full', popia: { version: '1' }, ...extra });
/** A payment recorded from the statement, with the picture Claude made. */
const pic = (no, more = {}) => ({ no, bp: 'BP-0001', amount: 75, items: ['L-0001'], status: 'confirmed', source: 'statement', paidOn: '2026-11-20', receivedAt: new Date('2026-11-21'), decidedAt: new Date('2026-11-22'),
  recordedBy: 'boss@test.local', applied: { paid: ['L-0001'], credit: 0 }, seenOnStatement: { by: 'Admin two' }, file: path(no), fileHash: `old-${no}`, proofAddedBy: 'Claude for Admin', proofAddedByEmail: 'boss@test.local',
  proofAddedVia: ROBOT_EMAIL, proofAddedAt: new Date('2026-11-21'), ...more });
let docs, stored, removed, failRemove;
const pay = (no) => docs[`${S}/payments/${no}`], put = (p) => { docs[`${S}/payments/${p.no}`] = p; };
const logs = (action) => Object.entries(docs).filter(([p, d]) => p.startsWith(`${S}/log/`) && d.action === action).map(([, d]) => d);
test.beforeEach(() => {
  docs = {
    [S]: { name: 'Demo', levy: 75, regFee: 65, popiaVersion: '1' },
    [`${S}/admins/boss@test.local`]: adm('boss', { super: true, bp: 'BP-0009' }), [`${S}/admins/two@test.local`]: adm('two'),
    [`${S}/admins/look@test.local`]: adm('look', { role: 'limited' }),
    [`${S}/payments/P-0101`]: pic('P-0101'), [`${S}/payments/P-0102`]: pic('P-0102', { status: 'undone' }), [`${S}/payments/P-0103`]: pic('P-0103', { status: 'withdrawn' }),
  };
  stored = []; removed = []; failRemove = false;
  env.db = memDb(docs); env.secret = () => 'made-up-pepper';
  env.files = { upload: async (p) => { stored.push(p); }, remove: async (p) => { if (failRemove) throw new Error('Could not delete the file (500).'); removed.push(p); }, signedUrl: async () => 'https://example.test/x' };
});
let n = 0;
const png = (words = `made-up picture ${n += 1}`) => ({ type: 'image/png', data: Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from(words)]).toString('base64') });
const send = async (no, file = png()) => { await new Promise((ok) => { setTimeout(ok, 2); }); return adminNewPicture(claude({ op: 'add', no, file })); }; // a new millisecond: a new file name
const swap = (nos, who = 'boss') => adminSwapPictures(as(who, { nos }));

test('the rule: only a PNG that Claude made and added to a payment recorded from the statement, in any status', () => {
  for (const status of ['to-check', 'confirmed', 'rejected', 'undone', 'withdrawn']) assert.strictEqual(toolPicture(SID, pic('P-0101', { status })), '', status);
  const no = { nothing: null, pdf: { file: path('P-0101', 'BP-0001', `proof-${T}`, 'pdf') }, jpg: { file: path('P-0101', 'BP-0001', `proof-${T}`, 'jpg') }, 'a slip as sent': { file: path('P-0101', 'BP-0001', '').replace(' .png', '.png') },
    'added by a person': { proofAddedVia: null, proofAddedBy: 'Admin two' }, 'replaced by a super admin (proofAddedVia stays)': { proofAddedBy: 'Admin boss', oldProofs: [{ file: path('P-0101') }] },
    'an older proof is kept': { oldProofs: [{ file: 'x' }] }, 'the member\'s slip linked': { slipLink: { by: 'the member' } }, archived: { archived: { driveId: 'x' } }, 'in Drive': { driveUrl: 'https://drive.google.com/x' },
    deleted: { file: null }, 'sent by the member': { source: 'member' }, 'an old deposit': { source: 'deposit' }, 'the folder of another payment': { file: path('P-0102') }, 'another society': { file: path('P-0101').replace('demo', 'other') } };
  for (const [what, more] of Object.entries(no)) assert.notStrictEqual(toolPicture(SID, more && pic('P-0101', more)), '', what);
  assert.ok(isPicturePath(SID, 'P-0101', path('P-0101')) && !isPicturePath(SID, 'P-0101', `${path('P-0101')}/../x.png`) && !isPicturePath('', 'P-0101', path('P-0101')));
});

test('Claude sends a new picture: it waits beside the old one and nothing else changes; sent again, it replaces the one that waits', async () => {
  const before = copy(pay('P-0101'));
  await send('P-0101');
  const { newPicture, ...rest } = pay('P-0101');
  assert.deepStrictEqual(rest, before, 'the old picture stays the proof');
  assert.deepStrictEqual([newPicture.of, newPicture.file === stored[0], isPicturePath(SID, 'P-0101', newPicture.file)], [before.file, true, true]);
  const again = png(); await send('P-0101', again);
  assert.deepStrictEqual([removed, pay('P-0101').newPicture.file], [[stored[0]], stored[1]], 'the earlier waiting file goes, never the proof');
  assert.strictEqual((await send('P-0101', again)).same, true);
  assert.strictEqual(stored.length, 2, 'the same one again is not stored twice');
  await send('P-0102'); await send('P-0103'); // undone and withdrawn
  put(pic('P-0104')); put(pic('P-0105', { slipLink: { by: 'the member' } }));
  assert.deepStrictEqual(await adminNewPicture(claude({ op: 'list' })), { todo: ['P-0104'], waiting: ['P-0101', 'P-0102', 'P-0103'], swapped: [] });
  assert.ok(logs('Sent a new statement picture').length === 4 && logs('Sent a new statement picture').every((l) => /^P-\d{4} BP-0001: /.test(l.details)));
});

test('refused and nothing stored: not a PNG, the picture it has, one of another payment, a slip or a proof a person added, and a person sending one', async () => {
  const same = png(), hash = async (f) => Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(f.data, 'base64'))).toString('hex');
  put(pic('P-0101', { fileHash: await hash(same) }));
  await assert.rejects(send('P-0101', same), /has already/);
  await assert.rejects(send('P-0102', same), /Possible duplicate/);
  await assert.rejects(send('P-0101', { type: 'image/png', data: Buffer.from('%PDF-1.4 made up').toString('base64') }), /must be a PNG/);
  put(pic('P-0104', { slipLink: { by: 'the member' } })); put(pic('P-0105', { proofAddedVia: null })); put(pic('P-0106', { archived: { driveId: 'x' } }));
  for (const no of ['P-0104', 'P-0105', 'P-0106']) await assert.rejects(send(no), /only send a new picture for one it made itself/);
  assert.strictEqual(stored.length, 0);
  const twin = png(); await send('P-0101', twin);
  await assert.rejects(send('P-0102', twin), /already waits for P-0101/);
  for (const who of ['boss', 'two', 'look']) await assert.rejects(adminNewPicture(as(who, { op: 'add', no: 'P-0103', file: png() })), { code: 'permission-denied' });
  assert.deepStrictEqual([stored.length, removed.length], [1, 0]);
});

test('a proof that changes while the new picture is saved: refused, and the new file is taken away again', async () => {
  const up = env.files.upload;
  env.files.upload = async (p) => { await up(p); put({ ...pay('P-0101'), slipLink: { by: 'the member' }, file: path('P-0101', 'BP-0001', `slip-${T}`) }); };
  await assert.rejects(send('P-0101'), /member's own slip/);
  assert.deepStrictEqual([removed, pay('P-0101').newPicture], [stored, undefined]);
});

test('only a super admin swaps: never Claude, a full admin or a limited admin, and never for their own membership', async () => {
  await send('P-0101'); put(pic('P-0109', { bp: 'BP-0009', file: path('P-0109', 'BP-0009') })); await send('P-0109');
  const before = copy(docs);
  await assert.rejects(adminSwapPictures(claude({ nos: ['P-0101'] })), { code: 'permission-denied' });
  for (const who of ['two', 'look']) { await assert.rejects(swap(['P-0101'], who), { code: 'permission-denied' }); await assert.rejects(adminSwapPictures(as(who, {})), { code: 'permission-denied' }); }
  const r = await swap(['P-0109']);
  assert.match(r.left[0].why, /your own membership/);
  assert.deepStrictEqual([docs, removed], [before, []]);
  assert.match((await adminSwapPictures(as('boss', {}))).rows.find((x) => x.no === 'P-0109').why, /your own membership/);
  for (const bad of [[], 'P-0101', ['x'], Array.from({ length: SWAP_MAX + 1 }, (_, i) => `P-${1000 + i}`)]) await assert.rejects(swap(bad), /Choose 1 to 25/);
});

test('the swap: the new picture is the proof, the old file is deleted, and nothing else on the payment changes; run twice, nothing more happens', async () => {
  // P-0110 (of another member) keeps where the picture of P-0101 is, and a second possible double that stays as it is.
  const other = { no: 'P-0099', amount: 75, file: path('P-0099') };
  put({ no: 'P-0110', bp: 'BP-0002', status: 'to-check', source: 'member', amount: 75, file: path('P-0110', 'BP-0002', '').replace(' .png', '.png'), doubles: [{ no: 'P-0101', amount: 75, slip: true, file: path('P-0101') }, other] });
  await send('P-0101'); await send('P-0102'); await send('P-0103');
  const was = Object.fromEntries(['P-0101', 'P-0102', 'P-0103', 'P-0110'].map((no) => [no, copy(pay(no))])), money = copy(Object.entries(docs).filter(([p]) => !/\/(log|payments)\//.test(p)));
  const list = await adminSwapPictures(as('boss', {}));
  assert.deepStrictEqual(list.rows.map((r) => [r.no, r.old, r.fresh, r.why]), ['P-0101', 'P-0102', 'P-0103'].map((no) => [no, was[no].file, was[no].newPicture.file, undefined]));
  const r = await swap(['P-0101', 'P-0102', 'P-0103']);
  assert.deepStrictEqual([r.swapped, r.deleted, r.left], [['P-0101', 'P-0102', 'P-0103'], ['P-0101', 'P-0102', 'P-0103'], []]);
  assert.deepStrictEqual(removed.sort(), ['P-0101', 'P-0102', 'P-0103'].map((no) => was[no].file));
  for (const no of ['P-0101', 'P-0102', 'P-0103']) {
    const { pictureSwapped, ...now } = pay(no);
    assert.deepStrictEqual(now, { ...was[no], file: was[no].newPicture.file, fileHash: was[no].newPicture.fileHash, newPicture: null });
    assert.deepStrictEqual([Object.keys(pictureSwapped).sort(), pictureSwapped.by, pictureSwapped.oldHash], [['at', 'by', 'oldHash'], 'Admin boss', `old-${no}`]);
  }
  assert.deepStrictEqual(pay('P-0110'), { ...was['P-0110'], doubles: [{ no: 'P-0101', amount: 75, slip: true, file: pay('P-0101').file }, other] });
  assert.deepStrictEqual(Object.entries(docs).filter(([p]) => !/\/(log|payments)\//.test(p)), money, 'no member, ledger or other record');
  assert.ok(!Object.entries(docs).some(([p, d]) => JSON.stringify(d).includes(was['P-0101'].file)), 'the old path is nowhere any more');
  assert.strictEqual(logs('Swapped the statement picture of a payment').length, 3);
  // The rules that look at who added the proof say the same as before.
  assert.strictEqual(confirmBlock('boss@test.local', pay('P-0101')), confirmBlock('boss@test.local', was['P-0101']));
  assert.ok(bankPictureOnly(pay('P-0101')) && wantsSlip(pay('P-0101')));
  const after = copy(docs), again = await swap(['P-0101', 'P-0102', 'P-0103']);
  assert.deepStrictEqual([again.swapped, again.deleted, again.left, docs, removed.length], [[], [], [], after, 3]);
  assert.deepStrictEqual([(await adminSwapPictures(as('boss', {}))).rows, (await adminNewPicture(claude({ op: 'list' }))).swapped], [[], ['P-0101', 'P-0102', 'P-0103']]);
});

test('left alone: the proof changed meanwhile, a fix that waits for the payment, and a payment with no new picture', async () => {
  await send('P-0101'); await send('P-0102');
  put({ ...pay('P-0101'), file: path('P-0101', 'BP-0001', `proof-${T + 5}`) });
  docs[`${S}/proposals/Q-0001`] = { no: 'Q-0001', status: 'accepted', target: { payNo: 'P-0102' }, before: { file: 'old-P-0102' } };
  const before = copy(docs), r = await swap(['P-0101', 'P-0102', 'P-0103', 'P-0999']);
  assert.deepStrictEqual(r.left.map((x) => x.no), ['P-0101', 'P-0102', 'P-0103', 'P-0999']);
  assert.match(r.left[0].why, /changed after/); assert.match(r.left[1].why, /decide that first/); assert.match(r.left[2].why, /no new picture/);
  assert.deepStrictEqual([docs, removed], [before, []]);
  docs[`${S}/proposals/Q-0001`].status = 'done';
  assert.deepStrictEqual((await swap(['P-0102'])).deleted, ['P-0102']);
});

test('the old file cannot be deleted: the trace keeps it, the list shows it, and pressing again deletes it', async () => {
  await send('P-0101'); const old = pay('P-0101').file, fresh = pay('P-0101').newPicture.file;
  failRemove = true;
  const r = await swap(['P-0101']);
  assert.deepStrictEqual([r.swapped, r.deleted, r.left.length], [['P-0101'], [], 1]); assert.match(r.left[0].why, /Press again/);
  assert.deepStrictEqual([pay('P-0101').file, pay('P-0101').pictureSwapped.oldFile], [fresh, old]);
  assert.deepStrictEqual((await adminSwapPictures(as('boss', {}))).rows, [{ no: 'P-0101', bp: 'BP-0001', old, fresh, again: true }]);
  failRemove = false;
  // Never a file that is in use again: another payment has it as its proof.
  put(pic('P-0104', { file: old }));
  assert.deepStrictEqual((await swap(['P-0101'])).deleted, []); delete docs[`${S}/payments/P-0104`];
  assert.deepStrictEqual([(await swap(['P-0101'])).deleted, removed, 'oldFile' in pay('P-0101').pictureSwapped], [['P-0101'], [old], false]);
  assert.strictEqual(logs('Swapped the statement picture of a payment').length, 1, 'swapped once');
});

test('a payment in a closed month may get its new picture: the lock is about money', async () => {
  docs[`${S}/stats/closedMonths`] = { list: [{ id: '2026-11-01_2026-11-30', from: '2026-11-01', to: '2026-11-30', lock: 'newpics-lock' }] };
  docs[`${S}/monthLocks/newpics-lock`] = { id: '2026-11-01_2026-11-30', from: '2026-11-01', to: '2026-11-30', keys: [], deps: [], sums: [], nos: ['P-0101'], waits: [], dated: [] };
  await assert.rejects(env.db.doc(`${S}/payments/P-0101`).update({ amount: 80 }), 'the month is closed');
  await send('P-0101');
  assert.deepStrictEqual((await swap(['P-0101'])).deleted, ['P-0101']);
});

test('the nightly copy to Google Drive takes the new picture by itself, and never the one that waits', async () => {
  await send('P-0101'); const old = pay('P-0101').file, now = 1796000000000 + 864e5 /* the day after its slip came in: only recent files are copied */, names = () => recentFiles([pay('P-0101')], [], now).map((f) => [f.file, f.month]);
  assert.deepStrictEqual(names(), [[old, '2026-11']]);
  await swap(['P-0101']);
  assert.deepStrictEqual(names(), [[pay('P-0101').file, '2026-11']]);
  assert.notStrictEqual(pay('P-0101').file, old, 'another name, so it is copied; the old copy in Drive stays');
});

test('a member reads nothing of it: not a picture, not that one waits or was swapped', async () => {
  await send('P-0101'); await send('P-0102'); await swap(['P-0102']);
  for (const no of ['P-0101', 'P-0102']) {
    const r = await read({ role: 'member', sid: SID, bp: 'BP-0001' }, { path: `${S}/payments/${no}` }), text = JSON.stringify(r);
    assert.ok(text.includes(no), 'their own payment is read');
    assert.doesNotMatch(text, /newPicture|pictureSwapped|proof-|\.png|oldHash|Claude/);
  }
});

test('the page: how many, the old and the new to open, a tick each, and an ask that says the old ones are deleted for good', async () => {
  const load = (f, pre) => import('data:text/javascript,' + encodeURIComponent(pre + readFileSync(new URL(`../../web/admin/${f}`, import.meta.url), 'utf8').replace(/^import .*$/gm, '')));
  const { newPicsHtml, swapAsk, swapWords } = await load('newpics.js', 'const esc = (s) => String(s).replace(/</g, "&lt;");');
  const h = newPicsHtml([{ no: 'P-0101', bp: 'BP-0001', old: 'a/old.png', fresh: 'a/new.png' }, { no: 'P-0102', bp: 'BP-0001', old: 'b/old.png', fresh: 'b/new.png', again: true }, { no: 'P-0109', bp: 'BP-0009', old: 'c', fresh: 'd', why: 'your own membership' }]);
  assert.match(h, /New statement pictures \(3\)/); assert.match(h, /Swap all \(2\)/);
  assert.strictEqual([...h.matchAll(/data-np="/g)].length, 2, 'no tick on one that cannot be swapped');
  for (const f of ['a/old.png', 'a/new.png']) assert.ok(h.includes(`data-file="${f}"`));
  assert.strictEqual(newPicsHtml([]), ''); assert.strictEqual(newPicsHtml(undefined), '');
  assert.strictEqual(swapAsk(1), 'Swap 1 picture? The old picture is deleted for good and cannot be brought back. No money or status changes.');
  assert.match(swapAsk(2), /The old pictures are deleted for good/);
  assert.deepStrictEqual([swapWords(0, 3), swapWords(2, 3), swapWords(3, 3)], ['Tick at least one', 'Swap 2', 'Swap all (3)']);
});

test('proof.py --line-only: the title and the one bank line, no history and no contributions', () => {
  const dir = fileURLToPath(new URL('../../tools/money/', import.meta.url));
  const r = spawnSync('python3', ['-I', '-B', '-c', 'import sys; sys.path.insert(0, sys.argv[1]); import proof; print(proof.page_html("P-0101 title", "AAAA").split("<body>")[1])', dir], { encoding: 'utf8' });
  assert.strictEqual(r.status, 0, r.stderr || String(r.error));
  assert.strictEqual(r.stdout.replace(/\s+/g, ' ').trim(), "<div class='w'> <h1>P-0101 title</h1> <img src='data:image/png;base64,AAAA'> </div></body></html>");
  assert.match(readFileSync(`${dir}proof.py`, 'utf8'), /below = '' if a\.line_only else f"""<h2>Why it is for this claim/);
});
