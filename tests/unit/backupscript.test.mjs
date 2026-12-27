// Copyright (c) 2026 Khaya Madlala. All rights reserved.
// 2.105.0: the owner's backup script itself (tools/backup/backup.gs), run here with a made-up Google Drive against the server's own
// steps: the records first, then a copy of the slips and death certificates of the last 90 days, never past the time Google gives, and
// a failure said plainly without touching the saved backup. Then restore-check.mjs on the file the script saved. Invented data only.
import test from 'node:test';
import assert from 'node:assert';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { memDb } from './memdb.mjs';
import { store, kase, member, pay, call, bank, tie, eft, SID, S, at } from './cases/build.mjs';
import { env } from '../../supabase/functions/api/lib/core.js';
import { encode } from '../../supabase/functions/api/lib/store.js';
import { archiveFor } from '../../supabase/functions/api/lib/migrate.js';
import { recentFiles, fileCameIn, storageSummary } from '../../supabase/functions/api/lib/slipstore.js';
import { readBackup, checkInMemory, report, isLocal, loadLocal } from '../../tools/backup/restore-check.mjs';

/** storageHtml of the admin page, without the browser parts it imports. */
const storageHtml = new Function('esc', 'fmtWhen', `${readFileSync(new URL('../../web/admin/storage.js', import.meta.url), 'utf8').replace(/^import .*$/gm, '').replace(/^export /gm, '')}; return storageHtml;`)(String, (d) => d.toISOString().slice(0, 16));

const SRC = readFileSync(new URL('../../tools/backup/backup.gs', import.meta.url), 'utf8').replace("'busizwe-phuthuma'", `'${SID}'`);
const OWNER = 'owner@example.com', CLIENT = '111-made-up.apps.googleusercontent.com', DAY = 864e5;
const NOW = Date.parse('2026-12-27T00:30:00Z');
const ago = (d) => new Date(NOW - d * DAY);
const slip = (no, bp = 'BP-9001', more = '') => `${S}/payments/${no}/${no} ${bp}${more}.jpg`;
const cert = (no, bp = 'BP-9001', more = '') => `${S}/requests/${no}/${no} ${bp}${more}.jpg`;

/* ---------- a small made-up Google ---------- */
const files = (list) => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
class Folder {
  constructor(name) { this.name = name; this.files = []; this.folders = []; }
  getFiles() { return files([...this.files]); }
  getFilesByName(n) { return files(this.files.filter((f) => f.getName() === n && !f.isTrashed())); }
  getFoldersByName(n) { return files(this.folders.filter((f) => f.name === n)); }
  createFolder(n) { const f = new Folder(n); this.folders.push(f); return f; }
  createFile(a, text) {
    const name = typeof a === 'string' ? a : a.name, size = typeof a === 'string' ? text.length : a.size;
    let bin = false; const made = Date.now(), id = `DriveFile_${name.replace(/\W/g, '')}_${this.files.length}`;
    const f = { getName: () => name, getSize: () => size, getId: () => id, isTrashed: () => bin, setTrashed: (v) => { bin = v; }, getDateCreated: () => made, text };
    this.files.push(f); return f;
  }
  at(...path) { return path.reduce((f, n) => f && f.folders.find((x) => x.name === n), this); }
  names() { return this.files.map((f) => f.getName()); }
}

/**
 * The script with its Google services. Google's calls wait for their answer and the server's do not, so the server's answers to
 * "recent" and "recentLinks" are asked first (with the real server code) and given when the script asks. bad: links that fail.
 */
async function google({ bad = [], down = '', slow = 0, exportDown = false } = {}) {
  const who = { email: OWNER, aud: CLIENT }, ask = (body) => archiveFor(who, { sid: SID, v: 2, ...body }, NOW);
  const recent = (await ask({ op: 'recent' })).body;
  const links = Object.fromEntries((await Promise.all(recent.items.map((it) => ask({ op: 'recentLinks', nos: [it.no] })))).flatMap((r) => r.body.items).map((x) => [x.no, x]));
  const old = (await ask({ op: 'list' })).body;
  const docs = Object.entries(env.docs).filter(([p]) => p === S || p.startsWith(`${S}/`)).map(([path, data]) => ({ path, data: encode(data) }));
  const drive = new Folder('Society app backups'), logs = [], sent = [];
  let clock = NOW;
  const res = (code, body, blob) => ({ getResponseCode: () => code, getContentText: () => (typeof body === 'string' ? body : JSON.stringify(body)), getBlob: () => blob });
  const answer = (b) => {
    sent.push(b);
    if (down && b.op === down) return res(500, 'Internal error');
    if (b.op === 'recent') return res(200, recent);
    if (b.op === 'recentLinks') return res(200, { items: b.nos.map((n) => links[n]).filter(Boolean) });
    if (b.op === 'list') return res(200, sent.filter((x) => x.op === 'list').length > 1 ? { items: [] } : old);
    if (b.op === 'done') return res(200, { archived: b.items.length });
    if (b.op === 'deleteList') return res(200, { items: [] });
    return res(200, { ok: true });
  };
  const ctx = vm.createContext({
    Date: class extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } },
    Logger: { log: (x) => logs.push(x) }, ScriptApp: { getIdentityToken: () => 'x.y.z' },
    Utilities: { formatDate: (d) => new Date(d).toISOString().slice(0, 10) },
    DriveApp: { getFoldersByName: () => files([drive]) },
    UrlFetchApp: { fetch: (url, o) => {
      if (/\/backup$/.test(url)) return exportDown ? res(503, 'not now') : res(200, { sid: SID, at: new Date(NOW).toISOString(), count: docs.length, docs });
      if (/\/archive$/.test(url)) return answer(JSON.parse(o.payload));
      clock += slow;
      const path = decodeURIComponent(url.split('/f/')[1]);
      return bad.includes(path) ? res(404, 'gone') : res(200, '', { setName(n) { return { name: n, size: env.sizes[path] }; } });
    } },
  });
  vm.runInContext(SRC, ctx);
  return { run: (fn = 'backupNow') => vm.runInContext(`${fn}()`, ctx), drive, logs, sent, tick: (ms) => { clock += ms; } };
}

/** The store with these payments and requests, and a file storage that knows every file's size. */
function setup(k, requests = []) {
  const docs = store(k, { owners: [OWNER], certMonths: 6 });
  for (const r of requests) docs[`${S}/requests/${r.no}`] = r;
  docs[`${S}/log/first`] = { at: at('2026-11-01'), admin: 'System', action: 'Opened', details: 'invented' };
  docs[`${S}/stats/storage`] = { backupAt: ago(1) };
  env.docs = docs;
  env.sizes = Object.fromEntries([...(k.payments || []), ...requests].filter((x) => x.file).map((x, i) => [x.file, 1000 + i]));
  env.db = { ...memDb(docs), rpc: async (fn, a) => { if (fn === 'file_sizes') return Object.fromEntries(a.names.filter((n) => n in env.sizes).map((n) => [n, env.sizes[n]])); throw new Error(fn); } };
  env.files = { signedUrl: async (p) => { if (!(p in env.sizes)) throw new Error('File not found (400).'); return `https://files.test/f/${encodeURIComponent(p)}`; } };
  env.backupClientIds = [CLIENT];
  return docs;
}

const CASE = () => {
  const b = bank([['2026-11-05', eft('BP-9001'), 75], ['2026-11-06', eft('BP-9002'), 75]]);
  const p = [pay('9101', 'BP-9001', 75, '2026-11-05', { file: slip('P-9101') }), pay('9102', 'BP-9002', 75, '2026-11-06', { file: slip('P-9102', 'BP-9002') })];
  return kase({ ...b, calls: [call('9001', '2026-11-01')], payments: p, ties: b.lines.map((l, i) => tie(l, [p[i].no])),
    members: [member('BP-9001', { calls: { 'L-9001': 'paid' } }), member('BP-9002', { calls: { 'L-9001': 'paid' } })] });
};
const REQ = (no, more = {}) => ({ no, bp: 'BP-9001', status: 'pending', person: 'Invented Person', receivedAt: at('2026-12-20'), file: cert(no), ...more });

/* ---------- the server's list ---------- */

test('what counts as new: 90 days from the day the file came in, certificates first, not one the archive has copied', () => {
  const p = (n, days, more = {}) => ({ no: `P-${n}`, file: slip(`P-${n}`), receivedAt: ago(days), paidOn: '2026-11-05', ...more });
  const replaced = REQ('C-9002', { receivedAt: ago(200), file: cert('C-9002', 'BP-9001', ` cert-${ago(3).getTime()}`) });
  const out = recentFiles([p(9101, 5), p(9102, 60), p(9103, 91), p(9104, 5, { file: '' }), p(9105, 5, { archived: { driveId: 'x' } }), p(9106, 200, { proofAddedAt: ago(2), file: slip('P-9106', 'BP-9001', ` proof-${ago(2).getTime()}`) })],
    [REQ('C-9001'), replaced, REQ('C-9003', { file: null, fileDeletedAt: ago(1) })], NOW);
  assert.deepStrictEqual(out.map((f) => [f.no, f.kind]), [['C-9001', 'certificate'], ['C-9002', 'certificate'], ['P-9102', 'slip'], ['P-9101', 'slip'], ['P-9106', 'slip']]);
  assert.deepStrictEqual(out.find((f) => f.no === 'P-9101').month, '2026-11', 'the same folder as the archive: the month it was paid');
  assert.strictEqual(fileCameIn(replaced), ago(3).getTime(), 'a replaced certificate is new again');
  assert.strictEqual(fileCameIn(null), 0);
});

test('only the owner\'s script gets the list or a link; the script names a record, never a file; a file gone is counted, not offered', async () => {
  setup(CASE(), [REQ('C-9001')]);
  delete env.sizes[slip('P-9102', 'BP-9002')];
  const as = (email, aud, body) => archiveFor({ email, aud }, { sid: SID, ...body }, NOW);
  assert.strictEqual((await as('someone@example.com', CLIENT, { op: 'recent' })).status, 403);
  assert.strictEqual((await as(OWNER, 'another-client', { op: 'recentLinks', nos: ['C-9001'] })).status, 403);
  const r = await as(OWNER, CLIENT, { op: 'recent' });
  assert.deepStrictEqual([r.body.items.map((x) => x.no), r.body.missing], [['C-9001', 'P-9101'], 1]);
  assert.ok(r.body.items.every((x) => !x.url && !x.file), 'no link and no path in the list');
  const l = await as(OWNER, CLIENT, { op: 'recentLinks', nos: ['P-9101', '../members/BP-9001', slip('P-9101'), 'P-9999', 'C-9001'] });
  assert.deepStrictEqual(l.body.items.map((x) => x.no).sort(), ['C-9001', 'P-9101']);
  assert.strictEqual((await as(OWNER, CLIENT, { op: 'recentSomething' })).status, 400);
});

test('recentDone writes one log line and the time for Storage and backups; a night with nothing new writes no line', async () => {
  const docs = setup(CASE());
  const done = (b) => archiveFor({ email: OWNER, aud: CLIENT }, { sid: SID, op: 'recentDone', ...b }, NOW);
  await done({ slips: 0, certificates: 0, left: 0, failed: 0 });
  const lines = () => Object.values(docs).filter((d) => d.action === 'Copied new files to Google Drive').map((d) => d.details);
  assert.deepStrictEqual(lines(), []);
  await done({ slips: 3, certificates: 1, left: 12, failed: 2 });
  assert.deepStrictEqual(lines(), ['3 slips and 1 certificates from the last 90 days; 12 left for the next night; 2 could not be copied. The app keeps its own copy']);
  const s = storageSummary(SID, [], null, docs[`${S}/stats/storage`], 0, NOW);
  assert.deepStrictEqual(s.recent, { at: NOW, left: 12, failed: 2 });
  assert.match(storageHtml(s), /New files copied<\/span><b>2026-12-27T00:30<.*Not copied, tried again<\/span><b class="stbad">2<.*Left for tomorrow night<\/span><b>12</);
  assert.match(storageHtml({ ...s, recent: null }), /New files copied<\/span><b>not yet</);
});

/* ---------- the script ---------- */

test('a night: the records, then certificates and slips in their month folders; the next night copies only what is new', async () => {
  setup(CASE(), [REQ('C-9001')]);
  const g = await google();
  assert.ok(g.run() > 5);
  assert.deepStrictEqual(g.drive.names(), [`${SID}-2026-12-27.json`]);
  assert.deepStrictEqual(g.drive.at('Death certificates', '2026-12').names(), ['C-9001 BP-9001.jpg']);
  assert.deepStrictEqual(g.drive.at('Payment slips', '2026-11').names(), ['P-9101 BP-9001.jpg', 'P-9102 BP-9002.jpg']);
  const { v, sid, ...said } = g.sent.find((b) => b.op === 'recentDone');
  assert.deepStrictEqual(said, { op: 'recentDone', slips: 2, certificates: 1, left: 0, failed: 0 });
  g.drive.at('Payment slips', '2026-11').files[0].setTrashed(true); // put in the bin by mistake
  assert.strictEqual(g.run('copyNewFiles').copied, 1, 'only the one that is not there any more');
});

test('it stops before Google\'s 6 minutes and goes on the next night, certificates first', async () => {
  const k = CASE();
  k.payments = Array.from({ length: 30 }, (_, i) => pay(String(9200 + i), 'BP-9001', 75, '2026-11-05', { file: slip(`P-${9200 + i}`) }));
  setup(k, [REQ('C-9001')]);
  const g = await google({ slow: 20000 }); // 20 seconds a file
  g.run();
  const slips = () => g.drive.at('Payment slips', '2026-11').files.length;
  assert.strictEqual(g.drive.at('Death certificates', '2026-12').files.length, 1);
  assert.ok(slips() >= 12 && slips() <= 14, `${slips()} in 4 and a half minutes`);
  assert.ok(g.logs.some((l) => /1[5-9] left for tomorrow night/.test(l)), g.logs.join('\n'));
  assert.ok(!g.sent.some((b) => b.op === 'list'), 'no time left for the old slips: tomorrow');
  g.run(); g.run();
  assert.strictEqual(slips(), 30);
  assert.strictEqual(new Set(g.drive.at('Payment slips', '2026-11').names()).size, 30, 'none twice');
});

test('a copy that fails never touches the saved backup; the error says what failed, so Google mails it', async () => {
  setup(CASE(), [REQ('C-9001')]);
  const one = await google({ bad: [slip('P-9101')] });
  assert.throws(() => one.run(), /The records were backed up \(\d+\), but the files were not all copied\..*1 new slips or certificates could not be copied/);
  assert.deepStrictEqual(one.drive.names(), [`${SID}-2026-12-27.json`]);
  assert.deepStrictEqual(one.drive.at('Payment slips', '2026-11').names(), ['P-9102 BP-9002.jpg'], 'the others are copied');
  assert.ok(one.logs.some((l) => /P-9101 was not copied: HTTP 404/.test(l)));
  const all = await google({ down: 'recent' });
  assert.throws(() => all.run(), /The records were backed up.*New slips and certificates: Archive failed \(HTTP 500\)/);
  assert.strictEqual(all.drive.files.length, 1);
  assert.ok(all.sent.some((b) => b.op === 'list'), 'the old slips are still tried');
  const none = await google({ exportDown: true });
  assert.throws(() => none.run(), /^Error: BACKUP FAILED\. No records were saved tonight\. Backup failed \(HTTP 503\)/);
  assert.ok(none.logs.some((l) => l.startsWith('BACKUP FAILED')));
  assert.strictEqual(none.drive.files.length, 0);
});

test('a slip copied when it was new is the archive\'s copy later: not a second one in Drive', async () => {
  const k = CASE();
  k.payments.forEach((p) => { p.decidedAt = ago(95); }); // settled long enough for the archive, received 52 days ago
  setup(k);
  const g = await google();
  g.run();
  assert.strictEqual(g.drive.at('Payment slips', '2026-11').files.length, 2);
  const ids = g.drive.at('Payment slips', '2026-11').files.map((f) => f.getId());
  assert.deepStrictEqual(g.sent.find((b) => b.op === 'done').items.map((x) => x.driveId).sort(), ids.sort());
});

test('the script never deletes a slip or a certificate: only its own old backup files go to the bin', () => {
  const code = SRC.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.strictEqual((code.match(/setTrashed\(true\)/g) || []).length, 2);
  const save = code.slice(code.indexOf('function saveRecords_'), code.indexOf('function copyNewFiles'));
  assert.strictEqual((save.match(/setTrashed\(true\)/g) || []).length, 2, 'both in saveRecords_, on the .json files');
});

/* ---------- restore-check.mjs on the file the script saved ---------- */

const saved = async (requests) => { setup(CASE(), requests); const g = await google(); g.run(); return g.drive.files[0].text; };

test('the saved file is read whole, and the money check runs on it as on the night of the backup', async () => {
  const b = readBackup(await saved());
  assert.deepStrictEqual([b.sid, b.at, b.kinds.payments, b.kinds.members], [SID, NOW, 2, 2]);
  const r = await checkInMemory(b);
  const by = Object.fromEntries(r.checks.map((c) => [c.id, c.status]));
  assert.deepStrictEqual([by.ledger, by.statement, by.outside, by.backup], ['ok', 'ok', 'unchecked', 'ok'], JSON.stringify(r.checks.filter((c) => c.status !== 'ok')));
  const lines = report(b, r);
  assert.match(lines.join('\n'), /Backup of 2026-12-27T00:30:00\.000Z: \d+ records\./);
  assert.ok(!/BP-\d|P-\d|Made|test\.local/.test(lines.join('\n')), 'counts and check names only');
});

test('a file with a payment\'s ledger entry missing fails the money check, marked LOOK when the app had it green', async () => {
  const f = JSON.parse(await saved());
  f.docs = f.docs.filter((d) => d.path !== `${S}/ledger/pay-P-9101`); f.count = f.docs.length;
  f.docs.push({ path: `${S}/stats/moneyCheck`, data: { checks: [{ id: 'ledger', status: 'ok' }] } }); f.count++;
  const b = readBackup(JSON.stringify(f)), r = await checkInMemory(b);
  assert.strictEqual(r.checks.find((c) => c.id === 'ledger').status, 'fail');
  assert.ok(report(b, r).some((l) => l.includes('LOOK') && l.includes(r.checks.find((c) => c.id === 'ledger').title)));
});

test('a file that is cut off, not ours, short, doubled or without its main parts is refused', async () => {
  const text = await saved(), f = JSON.parse(text);
  const bad = (change) => { const x = structuredClone(f); change(x); return () => readBackup(JSON.stringify(x)); };
  assert.throws(() => readBackup(text.slice(0, -50)), /cut off/);
  assert.throws(() => readBackup('{}'), /not a file made by backup\.gs/);
  assert.throws(bad((x) => x.docs.pop()), /holds/);
  assert.throws(bad((x) => { x.docs.push(x.docs[1]); x.count++; }), /twice/);
  assert.throws(bad((x) => { x.docs.push({ path: 'societies/another/members/BP-9001', data: {} }); x.count++; }), /another society/);
  assert.throws(bad((x) => { x.docs = x.docs.filter((d) => !d.path.includes('/ledger/')); x.count = x.docs.length; }), /Missing from the file: ledger/);
});

test('--local only ever writes to this computer', async () => {
  for (const u of ['http://127.0.0.1:54321', 'http://localhost:54321']) assert.ok(isLocal(u), u);
  for (const u of ['https://abc.supabase.co', 'http://127.0.0.1.evil.test', 'http://localhost@evil.test', 'http://127.0.0.1:54321/x', '', undefined]) assert.ok(!isLocal(u), String(u));
  const b = readBackup(await saved());
  await assert.rejects(loadLocal(b, { url: 'https://abc.supabase.co', key: 'k' }), /Only the local Supabase stack/);
});
