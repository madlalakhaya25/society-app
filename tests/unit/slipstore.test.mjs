// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.66.0, slip storage (the owner's decision of 24 Dec 2026): the app's copy of a payment slip is deleted 4 months after the payment
// was settled, once the owner's backup script copied it to Google Drive and checked the copy that night. Never anything else.
// Made-up data only.
import test from 'node:test';
import assert from 'node:assert';
import { memDb } from './memdb.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { archiveFor, slipsToArchive, ARCHIVE_DAYS } from '../../supabase/functions/api/lib/migrate.js';
import { removeSlipFile, backupHealth } from '../../supabase/functions/api/lib/adminstorage.js';
import { DELETE_DAYS, isSlipPath, slipKeepReason, busyReasons, deleteCheck, backupAge, storageSummary, SCRIPT_V } from '../../supabase/functions/api/lib/slipstore.js';
import { slipInDrive } from '../../web/admin/format.js';
import { moved } from '../../web/admin/adminnav.js';
import { readFileSync } from 'node:fs';

const SID = 'demo-slips', DAY = 864e5, NOW = Date.parse('2027-04-01T10:00:00Z');
const OWNER = 'owner@test.local', CLIENT = '111-made-up.apps.googleusercontent.com';
const ago = (d) => new Date(NOW - d * DAY);
const slip = (no, bp = 'BP-0042', ext = '.jpg') => `societies/${SID}/payments/${no}/${no} ${bp}${ext}`;
const DRIVE = 'DriveFileId_0123456789';
/** A settled payment whose slip was copied to Drive (archived), days after it was settled. */
const copied = (no, days, extra = {}) => ({ no, bp: 'BP-0042', amount: 75, status: 'confirmed', decidedAt: ago(days), file: slip(no),
  archived: { at: ago(days - 90), from: slip(no), by: OWNER, driveId: DRIVE + no.slice(2), size: 1000 }, driveUrl: `https://drive.google.com/file/d/${DRIVE}/view`, ...extra });

test('only a payment\'s own slip counts: never a certificate, a bank letter, a member\'s picture, a proof added later or another society\'s file', () => {
  assert.ok(isSlipPath(SID, 'P-0101', slip('P-0101')));
  assert.ok(isSlipPath(SID, 'P-0101', slip('P-0101', 'BP-0042', '.pdf')));
  for (const path of [
    `societies/${SID}/requests/C-0003/C-0003 BP-0042.jpg`, // a death certificate
    `societies/${SID}/requests/C-0003/C-0003 BP-0042 cert-1700000000000.jpg`, // a replaced certificate
    `societies/${SID}/requests/C-0003/bank-letter-1700000000000.pdf`,
    `societies/${SID}/requests/C-0003/payout-proof-1700000000000.jpg`,
    `societies/${SID}/members/BP-0042/asked-abc-1700000000000.jpg`, // proof of a day asked (an ID or birth certificate)
    `societies/${SID}/payments/P-0101/P-0101 BP-0042 proof-1700000000000.png`, // a bank statement picture added later
    `societies/${SID}/payments/P-0101/P-0101 undo proof.jpg`,
    `societies/${SID}/payments/P-0101/P-0101 pair proof-1700000000000.jpg`,
    `societies/${SID}/payments/P-0102/P-0102 BP-0042.jpg`, // another payment's folder
    `societies/other-soc/payments/P-0101/P-0101 BP-0042.jpg`,
    `societies/${SID}/payments/P-0101/../../requests/C-0003/C-0003 BP-0042.jpg`,
  ]) assert.strictEqual(isSlipPath(SID, 'P-0101', path), false, path);
});

test('the 4-month rule: 120 days after the payment was settled, copied to Drive, the same file, nothing open', () => {
  assert.strictEqual(DELETE_DAYS, 120);
  assert.strictEqual(ARCHIVE_DAYS, 90, 'the copy to Drive stays at 90 days');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 121), NOW), '');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 119), NOW), 'settled less than 4 months ago');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 121, { status: 'rejected' }), NOW), '', 'a rejected slip goes too');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { status: 'undone' }), NOW), 'not settled', 'undone since: kept');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { status: 'to-check' }), NOW), 'not settled');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { archived: undefined }), NOW), 'not copied to Google Drive yet');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { archived: { at: ago(100), from: slip('P-0101'), by: OWNER, pendingDelete: true } }), NOW), 'not copied to Google Drive yet', '2.29.0 copies have no Drive id: kept');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { file: slip('P-0101', 'BP-0043') }), NOW), 'changed since it was copied');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { source: 'statement' }), NOW), 'a bank statement picture or receipt');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { proofAddedAt: ago(150), proofAddedVia: 'robot:claude' }), NOW), 'a proof added later');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { held: true }), NOW), 'open in the app');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { robotAsk: { by: 'X' } }), NOW), 'open in the app');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { robotUndo: { why: 'copy' } }), NOW), 'open in the app');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200, { robotUndo: { dismissed: { by: 'X' } } }), NOW), '');
  assert.strictEqual(slipKeepReason(SID, copied('P-0101', 200), NOW, 'a fix is waiting'), 'a fix is waiting');
});

test('anything open on the payment keeps the slip: a waiting fix, a pair of doubles, not seen in the bank, a refund waiting', () => {
  const pays = ['P-0101', 'P-0102', 'P-0103', 'P-0104', 'P-0105', 'P-1010'].map((no, i) => copied(no, 200, { bp: `BP-00${50 + i}` }));
  const busy = busyReasons({
    fixes: [{ kind: 'undoPayment', status: 'to-check', data: { no: 'P-0101' } }, { kind: 'tieLines', status: 'running', data: { payNos: ['P-0102'] }, summary: 'P-0102 R75' }],
    openPairs: [{ a: { no: 'P-0103' }, b: { no: 'P-0999' } }],
    bankNos: ['P-0104'],
    refundBps: ['BP-0054'],
  }, pays);
  assert.deepStrictEqual([...busy.entries()].sort(), [['P-0101', 'a fix is waiting'], ['P-0102', 'a fix is waiting'], ['P-0103', 'in an open pair of doubles'], ['P-0104', 'not seen in the bank yet'], ['P-0105', 'a refund is waiting']]);
  assert.ok(!busy.has('P-1010'), 'P-101 in a fix does not hold P-1010 (whole numbers only)');
});

test('the delete needs the script\'s check of the Drive copy: checked, the same Drive id and the same size as the app\'s file', () => {
  const p = copied('P-0101', 200);
  const item = { no: 'P-0101', driveId: p.archived.driveId, size: 1000, checked: true };
  assert.strictEqual(deleteCheck(p, item, 1000), '');
  assert.strictEqual(deleteCheck(p, { no: 'P-0101' }, 1000), 'the Drive copy was not checked', 'an old script sends nothing');
  assert.strictEqual(deleteCheck(p, { ...item, checked: undefined }, 1000), 'the Drive copy was not checked');
  assert.strictEqual(deleteCheck(p, { ...item, driveId: 'SomeOtherDriveFile1' }, 1000), 'not the Drive copy the app knows');
  assert.strictEqual(deleteCheck(p, { ...item, size: undefined }, 1000), 'the Drive copy is not the same size');
  assert.strictEqual(deleteCheck(p, { ...item, size: 999 }, 1000), 'the Drive copy is not the same size');
  assert.strictEqual(deleteCheck(p, item, 0), 'the app does not know the file size');
  assert.strictEqual(deleteCheck(p, { ...item, size: 1200 }, 1200), 'the file changed since it was copied');
});

test('backups: late after 36 hours (2.103.0; was 2 days); the storage numbers', () => {
  assert.deepStrictEqual(backupAge(ago(1), NOW), { at: NOW - DAY, days: 1, hours: 24, late: false });
  assert.deepStrictEqual(backupAge(ago(5), NOW), { at: NOW - 5 * DAY, days: 5, hours: 120, late: true });
  assert.deepStrictEqual([backupAge(ago(1.5), NOW).late, backupAge(ago(1.6), NOW).late], [false, true], 'one missed night is late');
  assert.strictEqual(backupAge(null, NOW).late, true, 'no backup known: late');
  const pays = [copied('P-0101', 121), copied('P-0102', 100), { ...copied('P-0103', 200), file: '', archived: { ...copied('P-0103', 200).archived, deletedAt: ago(1) } },
    { no: 'P-0104', status: 'confirmed', decidedAt: ago(95), file: slip('P-0104') }, { no: 'P-0105', status: 'confirmed', decidedAt: ago(20), file: slip('P-0105'), source: 'statement' }];
  const s = storageSummary(SID, pays, { count: 700, bytes: 168 * 1048576, projectBytes: 170 * 1048576 }, { backupAt: ago(5), archiveAt: ago(5), scriptV: 1 }, 1, NOW);
  assert.deepStrictEqual([s.files, s.mb, s.usedMb, s.freeMb, s.pct, s.waiting, s.copied, s.deleted, s.dueSoon, s.kept], [700, 168, 170, 1024, 17, 1, 2, 1, 3, 1]);
  assert.deepStrictEqual([s.backup.days, s.backup.late, s.oldScript], [5, true, true]);
  assert.strictEqual(storageSummary(SID, [], null, { archiveAt: ago(0), scriptV: SCRIPT_V }, 0, NOW).oldScript, false);
  assert.strictEqual(storageSummary(SID, [], null, {}, 0, NOW).usedMb, null, 'storage not readable: no number made up');
});

test('admins see "Slip in Google Drive" only for a slip the app deleted', () => {
  const p = copied('P-0101', 200);
  assert.strictEqual(slipInDrive(p), false, 'the app still has it');
  assert.strictEqual(slipInDrive({ ...p, file: '', archived: { ...p.archived, deletedAt: ago(1) } }), true);
  assert.strictEqual(slipInDrive({ no: 'P-0001', file: '', driveUrl: 'https://drive.google.com/file/d/x/view' }), false, 'an old-app link is shown as before');
});

/* ---------- the script's calls, on a small made-up store ---------- */

/** A store with one society, its owner, and payments; a fake file storage that knows sizes and records deletes. */
function setup(pays, extraDocs = {}) {
  const docs = { [`societies/${SID}`]: { name: 'Demo', owners: [OWNER] }, ...extraDocs };
  for (const p of pays) docs[`societies/${SID}/payments/${p.no}`] = p;
  const files = Object.fromEntries(pays.filter((p) => p.file).map((p) => [p.file, 1000]));
  files[`societies/${SID}/requests/C-0003/C-0003 BP-0042.jpg`] = 5000; // a death certificate: never touched
  const removed = [];
  env.db = { ...memDb(docs), rpc: async (fn, a) => {
    if (fn === 'file_sizes') return Object.fromEntries(a.names.filter((n) => n in files).map((n) => [n, files[n]]));
    if (fn === 'file_stats') return { count: Object.keys(files).length, bytes: Object.values(files).reduce((t, v) => t + v, 0), projectBytes: 1 };
    throw new Error(fn);
  } };
  env.files = { signedUrl: async (path) => { if (!(path in files)) throw new Error('File not found (400).'); return `https://files.test/${encodeURIComponent(path)}`; },
    remove: async (path) => { removed.push(path); delete files[path]; }, upload: async () => {} };
  env.backupClientIds = [CLIENT];
  return { docs, files, removed };
}
const who = { email: OWNER, aud: CLIENT };
const call = (body) => archiveFor(who, { sid: SID, ...body }, NOW);
/** What the new script does with a deleteList: opens each Drive copy (here: the fake Drive) and sends back what passed. */
const driveCheck = (items, drive) => items.filter((it) => drive[it.driveId] && !drive[it.driveId].trashed && drive[it.driveId].size === it.size)
  .map((it) => ({ no: it.no, driveId: it.driveId, size: drive[it.driveId].size, checked: true }));

test('an old script (no Drive check) never causes a delete; the panel says the script is old', async () => {
  const { removed, docs } = setup([copied('P-0101', 200)]);
  for (const body of [{ op: 'delete' }, { op: 'delete', v: 1, items: [{ no: 'P-0101', driveId: DRIVE + '0101', size: 1000, checked: true }] }]) {
    const r = await call(body);
    assert.deepStrictEqual([r.status, r.body.deleted], [200, 0]);
    assert.match(r.body.refused, /does not check the Google Drive copy/);
  }
  assert.deepStrictEqual(removed, []);
  assert.strictEqual(docs[`societies/${SID}/payments/P-0101`].file, slip('P-0101'));
  assert.ok(docs[`societies/${SID}/stats/storage`].oldScriptAt);
  assert.strictEqual(docs[`societies/${SID}/stats/storage`].scriptV, 1);
});

test('copy, then delete at 4 months: list, done with the Drive size, deleteList, the Drive check, delete; the record keeps its Drive link', async () => {
  const fresh = { no: 'P-0201', bp: 'BP-0042', amount: 75, status: 'confirmed', decidedAt: ago(125), file: slip('P-0201'), paidOn: '2026-11-25' };
  const { docs, removed } = setup([fresh, { no: 'P-0202', bp: 'BP-0043', amount: 75, status: 'confirmed', decidedAt: ago(30), file: slip('P-0202', 'BP-0043') }]);
  const list = await call({ op: 'list', v: 2 });
  assert.deepStrictEqual(list.body.items.map((x) => [x.no, x.size, x.month]), [['P-0201', 1000, '2026-11']]);
  // A Drive copy of the wrong size is not kept as a copy.
  const bad = await call({ op: 'done', v: 2, items: [{ no: 'P-0201', driveId: 'DriveCopyWrong12345', size: 10 }] });
  assert.deepStrictEqual([bad.body.archived, bad.body.wrong], [0, 1]);
  const done = await call({ op: 'done', v: 2, items: [{ no: 'P-0201', driveId: 'DriveCopyGood123456', size: 1000 }] });
  assert.strictEqual(done.body.archived, 1);
  const p = docs[`societies/${SID}/payments/P-0201`];
  assert.deepStrictEqual([p.archived.driveId, p.archived.size, p.file, p.driveUrl], ['DriveCopyGood123456', 1000, slip('P-0201'), 'https://drive.google.com/file/d/DriveCopyGood123456/view']);
  // The Drive copy is in the bin: nothing is sent, nothing deleted.
  const dl = await call({ op: 'deleteList', v: 2 });
  assert.deepStrictEqual(dl.body.items, [{ no: 'P-0201', driveId: 'DriveCopyGood123456', size: 1000 }]);
  assert.deepStrictEqual(driveCheck(dl.body.items, { DriveCopyGood123456: { size: 1000, trashed: true } }), []);
  // The Drive copy is there and the same size: deleted.
  const r = await call({ op: 'delete', v: 2, items: driveCheck(dl.body.items, { DriveCopyGood123456: { size: 1000 } }) });
  assert.deepStrictEqual([r.body.deleted, removed], [1, [slip('P-0201')]]);
  const after = docs[`societies/${SID}/payments/P-0201`];
  assert.deepStrictEqual([after.file, after.status, after.amount, after.driveUrl, !!after.archived.deletedAt, after.archived.checkedSize], ['', 'confirmed', 75, 'https://drive.google.com/file/d/DriveCopyGood123456/view', true, 1000]);
  assert.ok(slipInDrive(after), 'admins see "Slip in Google Drive"');
  const logs = Object.entries(docs).filter(([k]) => k.startsWith(`societies/${SID}/log/`)).map(([, v]) => v.action);
  assert.ok(logs.includes('Deleted slips kept in Google Drive') && logs.includes('Copied slips to Google Drive'));
  assert.strictEqual((await call({ op: 'deleteList', v: 2 })).body.items.length, 0, 'nothing left to delete');
});

test('the delete step refuses what is not a deletable slip, whatever the script sends', async () => {
  const cert = `societies/${SID}/requests/C-0003/C-0003 BP-0042.jpg`;
  const pays = [
    copied('P-0301', 119), // too early
    copied('P-0302', 200, { source: 'statement', proofAddedAt: ago(150) }), // a statement picture (recorded from the bank statement)
    copied('P-0303', 200, { file: cert, archived: { ...copied('P-0303', 200).archived, from: cert } }), // a record pointing at a certificate
    copied('P-0304', 200), // a fix is waiting on it
    copied('P-0305', 200), // fine, but the script sends the wrong size
  ];
  const { removed, files } = setup(pays, { [`societies/${SID}/fixes/F-0001`]: { no: 'F-0001', kind: 'undoPayment', status: 'to-check', data: { no: 'P-0304' } } });
  const items = pays.map((p) => ({ no: p.no, driveId: p.archived.driveId, size: p.no === 'P-0305' ? 999 : 1000, checked: true }));
  const r = await call({ op: 'delete', v: 2, items });
  assert.strictEqual(r.body.deleted, 0);
  assert.deepStrictEqual(r.body.kept, { 'settled less than 4 months ago': 1, 'a bank statement picture or receipt': 1, 'not a payment slip': 1, 'a fix is waiting': 1, 'the Drive copy is not the same size': 1 });
  assert.deepStrictEqual(removed, []);
  assert.ok(cert in files, 'the death certificate is still there');
  assert.deepStrictEqual((await call({ op: 'deleteList', v: 2 })).body.items.map((x) => x.no), ['P-0305'], 'only P-0305 is offered');
});

test('the only delete function refuses every file that is not a payment\'s own slip', async () => {
  const { removed } = setup([]);
  for (const path of [`societies/${SID}/requests/C-0003/C-0003 BP-0042.jpg`, `societies/${SID}/members/BP-0042/asked-x-1.jpg`, `societies/${SID}/payments/P-0101/P-0101 BP-0042 proof-1.png`, `societies/${SID}/payments/P-0101/P-0101 undo proof.jpg`]) {
    await assert.rejects(removeSlipFile(SID, 'P-0101', path), /Not a payment slip/, path);
  }
  assert.deepStrictEqual(removed, []);
  await removeSlipFile(SID, 'P-0101', slip('P-0101'));
  assert.deepStrictEqual(removed, [slip('P-0101')]);
});

test('the last backup: from the backup call, or once from the log for backups before 2.66.0', async () => {
  const { docs } = setup([], { [`societies/${SID}/log/l1`]: { at: new Date(Date.now() - 5 * DAY), action: 'Nightly backup', admin: 'System', details: '10 records' } });
  const h = await backupHealth(SID);
  assert.deepStrictEqual([h.days, h.late], [5, true]);
  assert.ok(docs[`societies/${SID}/stats/storage`].backupAt, 'kept, so the log is read once');
  assert.strictEqual(slipsToArchive([copied('P-0101', 200, { archived: undefined })], NOW).length, 1);
});

test('Storage and backups is for super admins, next to Errors and slow calls (2.91.2: in App health); To do\'s Backup row opens it', () => {
  assert.deepStrictEqual(moved('storage', { full: true, super: true }), { v: 'health', at: 'storage' });
  assert.deepStrictEqual(moved('storage', { full: true }), { v: 'more' });
  assert.match(readFileSync(new URL('../../web/admin/health.js', import.meta.url), 'utf8'), /sup && \['storage', 'Storage and backups'/);
  assert.match(readFileSync(new URL('../../web/admin/storage.js', import.meta.url), 'utf8'), /data-go="storage"/);
});
